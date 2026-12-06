const nameKey = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
const newestFirst = (a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0) || String(a.id || '').localeCompare(String(b.id || ''));
const money = value => Math.round(Number(value) || 0);

// Repeated imports can create copies with different IDs and slightly different
// prices. Match by group/option names; use the most recent record's prices.
export function normalizeVariantGroups(rows = []) {
  const bySignature = new Map();
  const result = [];
  for (const row of [...rows].sort(newestFirst)) {
    const byName = new Map();
    for (const option of [...(row.variant_options || [])].filter(option => option.is_active !== false).sort(newestFirst)) {
      const key = nameKey(option.name);
      if (!key) continue;
      const existing = byName.get(key);
      if (existing) { if (option.id) existing.aliases.push(option.id); continue; }
      byName.set(key, { id: option.id, name: option.name, price: money(option.price_modifier), aliases: option.id ? [option.id] : [], sort: Number(option.sort_order) || 0 });
    }
    const options = [...byName.values()].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
    if (!options.length) continue;
    const signature = JSON.stringify([nameKey(row.name), [...byName.keys()].sort()]);
    const existing = bySignature.get(signature);
    if (existing) {
      if (row.id) existing.aliases.push(row.id);
      for (const option of options) {
        existing.options.find(current => nameKey(current.name) === nameKey(option.name)).aliases.push(...option.aliases);
      }
      continue;
    }
    // Las variantes siempre son de elección obligatoria (el producto no se vende sin una).
    const group = { id: row.id, name: row.name || 'Opciones', required: true,
      aliases: row.id ? [row.id] : [], sort: Number(row.sort_order) || 0, options };
    bySignature.set(signature, group);
    result.push(group);
  }
  return result.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
}

// Por defecto se elige la variante más barata; si empatan, la primera del orden.
export const cheapestOption = group => group.options.reduce((best, option) => (option.price < best.price ? option : best), group.options[0]);

export function mergeVariantSelection(previous = {}, groups = []) {
  const next = {};
  for (const group of groups) {
    const choices = [group.id, ...(group.aliases || [])].map(id => previous[id]).filter(Boolean);
    const option = group.options.find(option => choices.includes(option.id) || (option.aliases || []).some(id => choices.includes(id)));
    if (option) next[group.id] = option.id;
    else if (group.options.length) next[group.id] = cheapestOption(group).id;
  }
  return next;
}

// Show the whole product price for this choice, excluding optional extras.
export function variantProductPrice(basePrice, groups, selected, groupId, option) {
  const otherOptions = groups.filter(group => group.id !== groupId).reduce((sum, group) =>
    sum + money(group.options.find(item => item.id === selected[group.id])?.price), 0);
  return Math.max(0, money(basePrice) + otherOptions + money(option.price));
}
