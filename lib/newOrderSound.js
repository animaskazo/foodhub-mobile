import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

// Aviso corto (sol → do, las mismas notas del aviso de pedidos online del POS web).
// Respeta el interruptor de silencio del iPhone y no corta la música de otras apps.
// Varias llegadas seguidas suenan una sola vez.
let player = null;
let ready = null;
let lastPlayed = 0;

export function playNewOrderSound() {
  const now = Date.now();
  if (now - lastPlayed < 2000) return;
  lastPlayed = now;
  try {
    ready = ready || setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    ready.then(() => {
      if (!player) player = createAudioPlayer(require('../assets/new-order.wav'));
      player.seekTo(0);
      player.play();
    }).catch(() => {});
  } catch {
    // Sin audio disponible: el aviso visual basta.
  }
}

// Pedidos que nadie del local ingresó: tienda online y WhatsApp (mismo criterio que el POS web).
export const isRemoteChannel = order => order?.order_type === 'online' || order?.order_type === 'whatsapp';
