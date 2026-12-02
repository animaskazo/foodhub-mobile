export const LOGO_TILT = { maxX: 18, maxY: 24, gain: 1.35, smoothing: 0.28 };

const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
const delta = (angle, origin) => Math.atan2(Math.sin(angle - origin), Math.cos(angle - origin));

// Calibrate to the way the person is holding the phone, filter sensor noise,
// and bound the tilt so shaking never throws the logo outside its circle.
export function createLogoTiltFilter() {
  let origin = null;
  let x = 0;
  let y = 0;
  return measurement => {
    const rotation = measurement?.rotation;
    if (!Number.isFinite(rotation?.beta) || !Number.isFinite(rotation?.gamma)) return null;
    const orientation = measurement.orientation ?? 0;
    if (!origin || origin.orientation !== orientation) {
      origin = { ...rotation, orientation }; x = 0; y = 0;
    }
    const horizontal = delta(rotation.gamma, origin.gamma) * 180 / Math.PI;
    const vertical = delta(rotation.beta, origin.beta) * 180 / Math.PI;
    const targetX = clamp(-vertical * LOGO_TILT.gain, LOGO_TILT.maxX);
    const targetY = clamp(horizontal * LOGO_TILT.gain, LOGO_TILT.maxY);
    x += (targetX - x) * LOGO_TILT.smoothing;
    y += (targetY - y) * LOGO_TILT.smoothing;
    return { x, y };
  };
}

export function createLogoMotionController(sensor, onTilt) {
  let generation = 0;
  let subscription = null;
  const stop = () => {
    generation += 1;
    subscription?.remove();
    subscription = null;
    onTilt({ x: 0, y: 0 });
  };
  return {
    stop,
    async start({ askPermission = false } = {}) {
      stop();
      const current = generation;
      try {
        const available = await sensor.isAvailableAsync();
        if (current !== generation) return 'cancelled';
        if (!available) return 'unavailable';
        let permission = await sensor.getPermissionsAsync();
        if (current !== generation) return 'cancelled';
        if (!permission.granted && askPermission && permission.canAskAgain !== false) {
          permission = await sensor.requestPermissionsAsync();
        }
        if (current !== generation) return 'cancelled';
        if (!permission.granted) return permission.status || 'denied';
        const filter = createLogoTiltFilter();
        sensor.setUpdateInterval(33);
        subscription = sensor.addListener(measurement => {
          if (current !== generation) return;
          const tilt = filter(measurement);
          if (tilt) onTilt(tilt);
        });
        return 'granted';
      } catch {
        return current === generation ? 'unavailable' : 'cancelled';
      }
    },
  };
}
