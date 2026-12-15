import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Chip, Divider, KV, ReportCard, Unavailable } from '../reports/ReportUI';
import SegmentedControl from '../SegmentedControl';
import { BUTTON_PRIMARY, BUTTON_RADIUS } from '../../lib/buttonTheme';
import { CONTROL_FILL } from '../../lib/surfaces';
import { fmtMoney } from '../../lib/store';
import { COURTESY_ACTIONS, courtesyEndsAt, courtesyState, subscriptionState } from '../../lib/platformData';
import { manageCourtesy } from '../../lib/superAdmin';

const DATE = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDate = iso => (iso ? DATE.format(new Date(iso)).replace(/\./g, '') : '—');
// Intervalos de los planes de Flow: 1 día, 2 semana, 3 mes, 4 año.
const INTERVALS = { 1: ['día', 'días'], 2: ['semana', 'semanas'], 3: ['mes', 'meses'], 4: ['año', 'años'] };
const PAYMENT_STATUS = { 1: ['Pendiente', 'warning'], 2: ['Pagado', 'ok'], 3: ['Rechazado', 'danger'], 4: ['Anulado', 'neutral'] };
const DURATIONS = [7, 15, 30, 90];

function planText(sub) {
  if (!sub?.flow_plan_name && !sub?.flow_plan_amount) return null;
  const words = INTERVALS[sub.flow_plan_interval];
  const count = Number(sub.flow_plan_interval_count) || 1;
  const every = words ? (count === 1 ? ` / ${words[0]}` : ` cada ${count} ${words[1]}`) : '';
  const amount = sub.flow_plan_amount ? `${fmtMoney(sub.flow_plan_amount)}${every}` : '';
  return [sub.flow_plan_name, amount].filter(Boolean).join(' · ');
}

// Suscripción de Flow: estado (con la misma lógica que la web), plan, tarjeta, fechas y
// los últimos cobros.
export function SubscriptionCard({ result, payments, loading }) {
  const sub = result?.data;
  const state = subscriptionState(sub || null);
  const rows = sub ? [
    ['Plan', planText(sub)],
    ['Tarjeta', sub.flow_card_last4 ? `${sub.flow_card_type || 'Tarjeta'} •••• ${sub.flow_card_last4}` : null],
    ['Suscrita desde', sub.subscribed_at && fmtDate(sub.subscribed_at)],
    ['Prueba hasta', ['trialing', 'pending_card', 'pending_payment'].includes(sub.status) && sub.trial_ends_at && fmtDate(sub.trial_ends_at)],
    ['Próximo cobro', sub.status === 'active' && !sub.cancel_at_period_end && sub.next_payment_at && fmtDate(sub.next_payment_at)],
    ['Fin del período', sub.current_period_end && fmtDate(sub.current_period_end)],
    ['Último pago', sub.last_payment_at && fmtDate(sub.last_payment_at)],
    ['Cambio de plan', sub.scheduled_plan_name && `${sub.scheduled_plan_name}${sub.scheduled_plan_change_at ? ` el ${fmtDate(sub.scheduled_plan_change_at)}` : ''}`],
    ['Cancelación', sub.cancel_at_period_end && sub.cancellation_effective_at && `Programada para el ${fmtDate(sub.cancellation_effective_at)}`],
  ].filter(([, value]) => value) : [];
  const paymentRows = payments?.data || [];

  return <ReportCard loading={loading} title="Suscripción" accessory={result?.error ? null : <Chip tone={state.tone} label={state.label} />}>
    {result?.error ? <Unavailable /> : <>
      {state.detail ? <Text style={[s.detail, state.tone === 'danger' && { color: '#C4161C' }]}>{state.detail}</Text> : null}
      {!sub ? <Text style={s.muted}>No tiene registro de suscripción; la web lo trata como prueba.</Text> : null}
      {rows.length ? <View style={s.kv}>{rows.map(([label, value]) => <KV key={label} label={label} value={value} />)}</View> : null}
      {sub?.flow_morose && sub.status !== 'past_due' ? <Text style={[s.detail, { color: '#C4161C' }]}>Flow lo marca como moroso.</Text> : null}
      {paymentRows.length ? <>
        <Divider />
        <Text style={s.subhead}>Últimos cobros</Text>
        {paymentRows.map(payment => {
          const [label, tone] = PAYMENT_STATUS[payment.flow_status] || ['Desconocido', 'neutral'];
          const when = payment.paid_at || payment.received_at;
          return <View key={payment.id} style={s.line} accessible accessibilityLabel={`${fmtDate(when)}: ${fmtMoney(payment.amount)}, ${label}`}>
            <Text style={s.lineText}>{fmtDate(when)}</Text>
            <Text style={s.lineValue}>{payment.amount != null ? fmtMoney(payment.amount) : '—'}</Text>
            <Chip tone={tone} label={label} />
          </View>;
        })}
      </> : null}
    </>}
  </ReportCard>;
}

// Cortesía: acceso temporal sin tarjeta ni cobros. Se otorga, extiende o revoca con la
// misma Edge Function de la web, que exige super-admin y deja el historial.
export function CourtesyCard({ organizationId, businessName, result, history, loading, onChanged }) {
  const sub = result?.data || null;
  const state = courtesyState(sub);
  const [editing, setEditing] = useState(false);
  const [days, setDays] = useState(30);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { tone, text }
  const events = history?.data || [];
  const endsAt = courtesyEndsAt(sub, days);

  const run = (action, payload) => {
    setSaving(true);
    setMessage(null);
    manageCourtesy({ organizationId, action, ...payload })
      .then(() => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setEditing(false);
        setNote('');
        setMessage({ tone: 'ok', text: action === 'revoke' ? 'Cortesía revocada.' : state.active ? `Cortesía extendida hasta el ${fmtDate(payload.endsAt)}.` : `Cortesía activa hasta el ${fmtDate(payload.endsAt)}.` });
        onChanged?.();
      }, error => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setMessage({ tone: 'danger', text: error.message });
      })
      .finally(() => setSaving(false));
  };

  const confirmRevoke = () => Alert.alert('¿Revocar la cortesía?', `${businessName || 'El negocio'} pierde el acceso gratuito de inmediato.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Revocar', style: 'destructive', onPress: () => run('revoke', { note }) },
  ]);

  return <ReportCard loading={loading} title="Cortesía"
    accessory={result?.error ? null : state.active ? <Chip tone="info" label="Vigente" /> : state.expired ? <Chip tone="neutral" label="Vencida" /> : null}>
    {result?.error ? <Unavailable /> : <>
      {state.active ? <>
        <Text style={s.big}>{state.endsAt ? `Hasta el ${fmtDate(state.endsAt)}` : 'Sin vencimiento'}</Text>
        <Text style={s.muted}>{[state.daysLeft != null && (state.daysLeft === 1 ? 'Queda 1 día' : `Quedan ${state.daysLeft} días`), state.startsAt && `desde el ${fmtDate(state.startsAt)}`].filter(Boolean).join(' · ')}</Text>
        {state.note ? <Text style={s.note}>“{state.note}”</Text> : null}
      </> : <Text style={s.muted}>{state.expired ? `Venció el ${fmtDate(state.endsAt)}. ` : ''}Acceso temporal sin registrar tarjeta ni cobrar en Flow.</Text>}

      {!state.active && !state.canGrant && state.blockedReason ? <Text style={[s.muted, { marginTop: 8 }]}>{state.blockedReason}</Text> : null}

      {editing ? <View style={s.form}>
        <Text style={s.subhead}>{state.active ? 'Días adicionales' : 'Duración'}</Text>
        <SegmentedControl fill={CONTROL_FILL} value={days} onChange={setDays}
          options={DURATIONS.map(value => ({ key: value, label: `${value} días` }))} />
        <Text style={s.preview}>Vence el {fmtDate(endsAt)}</Text>
        <TextInput value={note} onChangeText={setNote} placeholder="Nota interna (opcional)" placeholderTextColor="#AEAEB2"
          maxLength={500} multiline style={s.input} editable={!saving} accessibilityLabel="Nota interna" />
        <View style={s.actions}>
          <Pressable onPress={() => { setEditing(false); setMessage(null); }} disabled={saving} accessibilityRole="button"
            style={({ pressed }) => [s.button, s.secondary, pressed && s.pressed]}>
            <Text style={s.secondaryText}>Cancelar</Text>
          </Pressable>
          <Pressable onPress={() => run('grant', { endsAt, note })} disabled={saving} accessibilityRole="button"
            accessibilityLabel={`${state.active ? 'Extender' : 'Otorgar'} cortesía hasta el ${fmtDate(endsAt)}`}
            style={({ pressed }) => [s.button, s.primary, pressed && s.pressed]}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{state.active ? 'Extender' : 'Otorgar'}</Text>}
          </Pressable>
        </View>
      </View> : <View style={s.actions}>
        {state.active ? <Pressable onPress={confirmRevoke} disabled={saving} accessibilityRole="button"
          style={({ pressed }) => [s.button, s.secondary, pressed && s.pressed]}>
          {saving ? <ActivityIndicator color="#C4161C" /> : <Text style={[s.secondaryText, { color: '#C4161C' }]}>Revocar</Text>}
        </Pressable> : null}
        {state.active || state.canGrant ? <Pressable onPress={() => { setEditing(true); setMessage(null); }} disabled={saving} accessibilityRole="button"
          style={({ pressed }) => [s.button, s.primary, pressed && s.pressed]}>
          <Text style={s.primaryText}>{state.active ? 'Extender' : 'Otorgar cortesía'}</Text>
        </Pressable> : null}
      </View>}

      {message ? <Text style={[s.message, { color: message.tone === 'ok' ? '#1E7B34' : '#C4161C' }]} accessibilityLiveRegion="polite">{message.text}</Text> : null}

      {events.length ? <>
        <Divider />
        <Text style={s.subhead}>Historial</Text>
        {events.map(event => <View key={event.id} style={s.line}>
          <Text style={s.lineText} numberOfLines={2}>
            <Text style={{ fontWeight: '600' }}>{COURTESY_ACTIONS[event.action] || event.action}</Text>
            {event.ends_at && event.action !== 'revoke' ? ` · hasta el ${fmtDate(event.ends_at)}` : ''}
            {event.note ? ` · ${event.note}` : ''}
          </Text>
          <Text style={s.lineDate}>{fmtDate(event.created_at)}</Text>
        </View>)}
      </> : null}
    </>}
  </ReportCard>;
}

const s = StyleSheet.create({
  detail: { fontSize: 15, lineHeight: 20, color: '#3C3C43', marginTop: 4 },
  muted: { fontSize: 14, lineHeight: 19, color: '#8E8E93', marginTop: 4 },
  big: { fontSize: 20, lineHeight: 25, fontWeight: '700', color: '#000', marginTop: 4, letterSpacing: -0.3 },
  note: { fontSize: 14, lineHeight: 19, color: '#3C3C43', marginTop: 8, fontStyle: 'italic' },
  kv: { marginTop: 8 },
  subhead: { fontSize: 13, fontWeight: '600', color: '#8E8E93', marginTop: 4, marginBottom: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  lineText: { flex: 1, fontSize: 15, lineHeight: 20, color: '#000' },
  lineValue: { fontSize: 15, fontWeight: '600', color: '#000', fontVariant: ['tabular-nums'] },
  lineDate: { fontSize: 14, color: '#8E8E93', fontVariant: ['tabular-nums'] },
  form: { marginTop: 12, gap: 10 },
  preview: { fontSize: 15, fontWeight: '600', color: '#000', fontVariant: ['tabular-nums'] },
  input: { minHeight: 44, maxHeight: 120, borderRadius: 12, backgroundColor: CONTROL_FILL, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 11, fontSize: 16, color: '#000' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  button: { flex: 1, minHeight: 44, borderRadius: BUTTON_RADIUS, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  primary: { backgroundColor: BUTTON_PRIMARY },
  primaryText: { fontSize: 16, fontWeight: '600', color: '#fff' },
  secondary: { backgroundColor: CONTROL_FILL },
  secondaryText: { fontSize: 16, fontWeight: '600', color: '#000' },
  pressed: { opacity: 0.7 },
  message: { fontSize: 14, lineHeight: 19, marginTop: 10 },
});
