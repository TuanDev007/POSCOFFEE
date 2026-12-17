const { privateMessage } = require('./adminActions');

const maxMessages = 40;
const maxRecentChars = 48_000;
const maxSummaryChars = 8_000;

function identity(db, user) {
  if (!db?.aiAdminHistory || user?.role !== 'ADMIN' ||
    typeof user.id !== 'string' || !user.id || typeof user.organizationId !== 'string' || !user.organizationId) return null;
  return { organizationId: user.organizationId, userId: user.id };
}

function rowKey(scope) {
  return { organizationId_userId: scope };
}

async function readMemory(db, user) {
  const scope = identity(db, user);
  const row = scope ? await db.aiAdminHistory.findUnique({
    where: rowKey(scope), select: { messages: true, summary: true },
  }) : null;
  return { messages: row?.messages ?? [], summary: row?.summary ?? '' };
}

async function editMemory(db, scope, edit) {
  return db.$transaction(async tx => {
    // Per-user lock serializes append and delete, including before the first row exists.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${scope.organizationId}), hashtext(${scope.userId}))::text`;
    return edit(tx.aiAdminHistory);
  });
}

function excerpt(content) {
  const compact = content.replace(/\s+/g, ' ').trim();
  return compact.length <= 800 ? compact : compact.slice(0, 465) + ' … ' + compact.slice(-330);
}

function compactMemory(messages, oldSummary) {
  const older = [];
  let size = messages.reduce((sum, entry) => sum + entry.content.length, 0);
  while (messages.length > maxMessages || size > maxRecentChars) {
    const [user, assistant] = messages.splice(0, 2);
    size -= user.content.length + assistant.content.length;
    older.push('Người dùng: ' + excerpt(user.content), 'Trợ lý: ' + excerpt(assistant.content));
  }
  const summary = [oldSummary, ...older].filter(Boolean).join('\n');
  if (summary.length <= maxSummaryChars) return { messages, summary };
  return { messages, summary: summary.slice(summary.indexOf('\n', summary.length - maxSummaryChars) + 1) };
}

function canStore(text) {
  return typeof text === 'string' && text.trim() && !privateMessage(text) &&
    !/\b(?:api[ _-]?key|bearer)\s*[:=]?\s*[a-z0-9_.-]{8,}|\bsk-[a-z0-9_-]{12,}|\beyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+/i.test(text);
}

async function appendMemory(db, user, message, answer) {
  const scope = identity(db, user);
  if (!scope || !canStore(message) || !canStore(answer)) return;
  const where = rowKey(scope);
  await editMemory(db, scope, async history => {
    const row = await history.findUnique({ where });
    const data = compactMemory([
      ...(row?.messages ?? []),
      { role: 'user', content: message.slice(0, 20_000) },
      { role: 'assistant', content: answer.slice(0, 20_000) },
    ], row?.summary ?? '');
    await history.upsert({ where, create: { ...scope, ...data }, update: data });
  });
}

async function clearMemory(db, user) {
  const scope = identity(db, user);
  if (scope) await editMemory(db, scope, history => history.deleteMany({ where: scope }));
}

module.exports = { readMemory, appendMemory, clearMemory };
