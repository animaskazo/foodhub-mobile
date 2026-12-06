import { Platform } from 'react-native';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { supabase } from './supabase';
import { getMyStore } from './store';
import { refreshTodayWidget } from './todayWidget';

// Actualiza el widget "Hoy en FoodHub" con la app en segundo plano o cerrada.
// iOS despierta la app (BGTaskScheduler) cada 15 min como mínimo; la frecuencia
// real la decide el sistema según el uso de la app, la batería y la red. Si el
// usuario cierra la app deslizándola, iOS deja de despertarla hasta que la abra.
export const WIDGET_TASK = 'foodhub-widget-refresh';

// Debe definirse al cargar el bundle (index.js), antes que cualquier pantalla:
// en un despertar en segundo plano no se monta la interfaz.
if (Platform.OS === 'ios' && !TaskManager.isTaskDefined(WIDGET_TASK)) {
  TaskManager.defineTask(WIDGET_TASK, async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data?.session) return BackgroundTask.BackgroundTaskResult.Success;
      const { branchIds, org } = await getMyStore({ forceRefresh: true });
      await refreshTodayWidget({ branchIds, business: org?.name });
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function startWidgetBackgroundRefresh() {
  if (Platform.OS !== 'ios') return;
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (!(await TaskManager.isTaskRegisteredAsync(WIDGET_TASK))) {
      await BackgroundTask.registerTaskAsync(WIDGET_TASK, { minimumInterval: 15 });
    }
  } catch {
    // Sin tareas en segundo plano (p. ej. desactivadas en Ajustes): el widget se
    // sigue actualizando al abrir la app.
  }
}

export async function stopWidgetBackgroundRefresh() {
  if (Platform.OS !== 'ios') return;
  try {
    if (await TaskManager.isTaskRegisteredAsync(WIDGET_TASK)) await BackgroundTask.unregisterTaskAsync(WIDGET_TASK);
  } catch {}
}
