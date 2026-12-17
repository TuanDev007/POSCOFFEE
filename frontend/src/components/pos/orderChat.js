export function orderChatKey(user, tableId) {
  if (!user?.organizationId || !user.id) return null;
  return 'pos-chat:v1:' + JSON.stringify([user.organizationId, user.id, tableId ?? null]);
}

export function readChat(key) {
  if (!key) return [];
  try {
    const entries = JSON.parse(window.localStorage.getItem(key) || '[]');
    return entries.slice(-200).filter(entry =>
      ['user', 'assistant', 'receipt'].includes(entry?.role) &&
      typeof entry.content === 'string' && entry.content.length <= 2400);
  } catch {
    return [];
  }
}

export function writeChat(key, entries) {
  if (!key) return false;
  try {
    if (entries.length) window.localStorage.setItem(key, JSON.stringify(entries.slice(-200)));
    else window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

// Only completed exchanges from the current shift, after the last cart
// confirmation, can inform a follow-up. Never replay saved cart actions.
export function chatContext(entries, shift) {
  const context = [];
  for (const entry of entries) {
    if (entry.role === 'receipt' || entry.shift !== shift) context.length = 0;
    else if (entry.complete) context.push({ role: entry.role, content: entry.content });
  }
  return context.slice(-8);
}
