// Reglas del PIN (puras, sin React Native, para poder probarlas con node --test).
export const PIN_LENGTH = 6;

export const isPinFormat = value => typeof value === 'string' && /^\d{6}$/.test(value);

// Fáciles de adivinar: todos iguales (111111) o correlativos (123456, 654321).
export const isWeakPin = value => /^(\d)\1{5}$/.test(value) || '0123456789'.includes(value) || '9876543210'.includes(value);

// Primer paso de "Crea tu PIN": null si es válido, o el motivo.
export function newPinProblem(value) {
  if (!isPinFormat(value)) return 'El PIN debe tener 6 dígitos.';
  if (isWeakPin(value)) return 'Ese PIN es muy fácil de adivinar. Elige otro.';
  return null;
}

export function loginErrorMessage(message, pin) {
  const text = String(message || '');
  if (text === 'Invalid login credentials') return pin ? 'PIN incorrecto.' : 'Correo, contraseña o PIN incorrectos.';
  if (/email not confirmed/i.test(text)) return 'Tu cuenta aún no está activada. Habla con tu administrador.';
  if (/rate limit|too many/i.test(text)) return 'Demasiados intentos. Espera un momento e inténtalo de nuevo.';
  if (/fetch failed|failed to fetch|hostname could not be found|getaddrinfo|network request failed|load failed/i.test(text)) {
    return 'No se pudo conectar con FoodHub. Revisa la conexión del iPhone e inténtalo de nuevo.';
  }
  return text || 'No se pudo iniciar sesión.';
}

export function savePinErrorMessage(message) {
  const text = String(message || '');
  if (/different from the old/i.test(text)) return 'Elige un PIN distinto al temporal que te dieron.';
  if (/weak|at least|characters/i.test(text)) return 'El servidor rechazó ese PIN. Elige otro.';
  if (/fetch failed|network request failed|load failed/i.test(text)) return 'Sin conexión. Revisa internet e inténtalo de nuevo.';
  if (/session|jwt|expired/i.test(text)) return 'Tu sesión expiró. Vuelve a ingresar con el PIN temporal.';
  return 'No se pudo guardar el PIN. Inténtalo de nuevo.';
}

// Cómo entró el usuario en este inicio de sesión: decide si la próxima vez se le
// muestra el teclado de PIN. Se decide por la credencial real, no solo por el rol:
// un encargado o una cuenta antigua pueden tener contraseña aunque no sean admin.
let lastLoginWithPin = null;
export const noteLoginCredential = secret => { lastLoginWithPin = isPinFormat(secret); };
export const notePinLogin = () => { lastLoginWithPin = true; };
export const takeLoginMethod = () => { const value = lastLoginWithPin; lastLoginWithPin = null; return value; };
