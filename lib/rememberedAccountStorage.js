const KEY = 'foodhub:last-login:v1';

function profile(value) {
  if (!value || value.version !== 1 || typeof value.userId !== 'string' || !value.userId
    || typeof value.email !== 'string' || !value.email.trim().includes('@')) return null;
  return {
    version: 1,
    userId: value.userId,
    email: value.email.trim(),
    storeName: typeof value.storeName === 'string' ? value.storeName.trim() : '',
    logoUrl: typeof value.logoUrl === 'string' && /^https?:\/\//i.test(value.logoUrl) ? value.logoUrl : null,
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
    save({ user, org }) {
      const saved = profile({ version: 1, userId: user?.id, email: user?.email, storeName: org?.name, logoUrl: org?.logo_url });
      if (!saved) return Promise.resolve(null);
      return enqueue(() => storage.setItem(KEY, JSON.stringify(saved))).then(() => saved);
    },
    forget() { return enqueue(() => storage.removeItem(KEY)); },
  };
}
