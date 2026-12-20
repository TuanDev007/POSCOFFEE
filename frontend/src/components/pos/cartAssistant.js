const numbers = {
  mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6,
  bay: 7, tam: 8, chin: 9, muoi: 10,
};

function normalize(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd').replace(/\s+/g, ' ').trim();
}

// Keep the original character offsets so choosing a variant edits only that phrase.
export function menuChoices(message, products) {
  const menu = products.filter(p => p.isActive !== false && p.category?.isActive !== false);
  if (!message.trim()) return menu.map(product => ({ product, message: product.name }));
  const words = [...message.matchAll(/[\p{L}\p{M}\d]+/gu)];
  const catalog = menu.map(product => ({ product, name: normalize(product.name) }));
  for (let i = 0; i < words.length; i++) {
    const start = words[i].index;
    let best;
    for (let j = i; j < words.length; j++) {
      const end = words[j].index + words[j][0].length;
      const phrase = normalize(message.slice(start,end)).replace(/^(cf|cafe|caphe)\b/, 'ca phe');
      const matches = catalog.filter(p => p.name === phrase || p.name.startsWith(phrase + ' '));
      if (!matches.length) break;
      best = { end, matches, phrase, last:j };
    }
    if (!best) continue;
    if (best.matches.some(p => p.name === best.phrase)) {
      i = best.last;
      continue;
    }
    return best.matches.map(({product}) => ({
      product, message:message.slice(0,start) + product.name + message.slice(best.end),
    }));
  }
  return [];
}

export function parseVoiceOrder(message, products) {
  const catalog = products.filter(product => product.isActive !== false);
  const normalized = normalize(message).replace(/[.!]$/, '');
  if (/[?;]/.test(normalized)) return [];
  const parts = normalized.split(/\s*,\s*|\s+va\s+/);
  if (parts.length > 20) return [];
  let action = 'add';
  const suggestions = [];

  for (const part of parts) {
    const match = /^(?:(them|bo|bot|giam|cho(?: toi| minh| anh| chi| em)?) )?(?:(\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) )?(?:(?:ly|coc|phan|cai|suat|chai|lon) )?(.+)$/.exec(part);
    if (!match) return [];
    const [, verb, count, name] = match;
    if (verb) action = ['bo', 'bot', 'giam'].includes(verb) ? 'remove' : 'add';
    const quantity = count ? (numbers[count] ?? Number(count)) : 1;
    const matches = catalog.filter(product => normalize(product.name) === name);
    if (matches.length !== 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return [];
    suggestions.push({ id: matches[0].id, action, quantity });
  }
  return suggestions;
}

export function parseQuantity(value) {
  if (!/^[0-9]+$/.test(value)) return null;
  return Math.max(1, Math.min(99, Number(value)));
}

export function changeCartQuantity(items, product, delta, note = '') {
  if (!Number.isInteger(delta) || delta > 99) return items;
  const existingIndex = items.findIndex(item => item.productId === product.id && (item.note ?? '') === note);
  if (existingIndex === -1) {
    if (delta < 1) return items;
    return [...items, {
      productId: product.id,
      name: product.name,
      price: parseFloat(product.price),
      quantity: delta,
      ...(note ? { note } : {}),
      color: product.category?.color,
      tax: parseFloat(product.tax || 0),
    }];
  }
  const quantity = Number(items[existingIndex].quantity) + delta;
  if (quantity > 99) return items;
  return quantity > 0
    ? items.map((item, index) => index === existingIndex ? { ...item, quantity } : item)
    : items.filter((_, index) => index !== existingIndex);
}

export function planVoiceOrder(items, products, suggestions) {
  if (!Array.isArray(suggestions) || !suggestions.length || suggestions.length > 20) return null;
  let cart = items;
  const changes = [];
  for (const item of suggestions) {
    if (!item || !['add', 'remove'].includes(item.action)
      || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) return null;
    const product = products.find(product => String(product.id) === String(item.id) && product.isActive !== false);
    if (!product) return null;
    const matchingLines = cart.filter(line => line.productId === product.id);
    let note = typeof item.note === 'string' ? item.note.trim().slice(0, 160) : '';
    if (item.action === 'remove' && !note) {
      if (matchingLines.length !== 1) return null;
      note = matchingLines[0].note ?? '';
    }
    const matchingNotes = matchingLines.filter(line => (line.note ?? '') === note);
    const before = Number(matchingNotes[0]?.quantity ?? 0);
    if (matchingNotes.length > 1 || (item.action === 'remove' && before < item.quantity)) return null;
    const delta = item.action === 'add' ? item.quantity : -item.quantity;
    if (before + delta > 99) return null;
    cart = changeCartQuantity(cart, product, delta, note);
    changes.push({ name: product.name, delta, before, after: before + delta, note });
  }
  return { cart, changes };
}

export function serializeCartLines(items) {
  return items.map(({ productId, quantity, note }) => ({ productId, quantity, ...(note ? { note } : {}) }));
}
