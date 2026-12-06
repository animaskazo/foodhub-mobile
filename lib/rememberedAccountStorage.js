const KEY = 'foodhub:last-login:v1';

const httpUrl = value => (typeof value === 'string' && /^https?:\/\//i.test(value) ? value : null);
// Dueño y admin entran con contraseña; el resto del equipo, con PIN de 6 dígitos (igual que el POS web).
const PASSWORD_ROLES = ['owner', 'admin'];

function profile(value) {
  if (!value || ![1, 2].includes(value.version) || typeof value.userId !== 'string' || !value.userId
    || typeof value.email !== 'string' || !value.email.trim().includes('@')) return null;
  return {
    version: 2,
    userId: value.userId,
    email: value.email.trim(),
    storeName: typeof value.storeName === 'string' ? value.storeName.trim() : '',
    logoUrl: httpUrl(value.logoUrl),
    fullName: typeof value.fullName === 'string' ? value.fullName.trim() : '',
    avatarUrl: httpUrl(value.avatarUrl),
    pin: value.pin === true,
  };
}

// Independent from the session/cache: signing out preserves the selected account,
// while changing accounts explicitly removes it. Passwords/tokens are never copied.
export function createRememberedAccountStorage(storage) {
  let pending = Promise.resolve();
  const enqueue = operation => {
    pending = pending.then(operation, operation).catch(() => {});
    return pending;
  };
  return {
    async read() {
      await pending;
      try { return profile(JSON.parse(await storage.getItem(KEY))); }
      catch { return null; }
    },
    // `pin`: cómo entró realmente (true/false). Si no se sabe (sesión restaurada), se deduce del rol.
    save({ user, org, staff, pin }) {
      const usesPin = typeof pin === 'boolean' ? pin : !!staff?.role && !PASSWORD_ROLES.includes(staff.role);
      const saved = profile({ version: 2, userId: user?.id, email: user?.email, storeName: org?.name, logoUrl: org?.logo_url,
        fullName: staff?.full_name, avatarUrl: staff?.avatar_url, pin: usesPin });
      if (!saved) return Promise.resolve(null);
      return enqueue(() => storage.setItem(KEY, JSON.stringify(saved))).then(() => saved);
    },
    forget() { return enqueue(() => storage.removeItem(KEY)); },
  };
}
