const { month } = require('./settings');

// A question can require several tool rounds or a retry. Never infer missing usage.
function meter() {
  let calls = 0;
  const totals = { inputTokens: 0, outputTokens: 0 };
  return {
    add(output) {
      calls++;
      for (const field of Object.keys(totals)) {
        if (totals[field] == null || !Number.isSafeInteger(output[field]) || output[field] < 0) totals[field] = null;
        else totals[field] += output[field];
      }
    },
    read() {
      return calls ? { calls, ...totals } : { calls, inputTokens: null, outputTokens: null };
    },
  };
}

async function usageReport(db, organizationId, query) {
  const where = { organizationId, month: month() };
  const page = Math.min(100000, Math.max(0, Number.parseInt(query.page, 10) || 0));
  const filter = { ...where };
  if (typeof query.userId === 'string' && query.userId) filter.userId = query.userId;
  if (['ADMIN','EMPLOYEE','WAITER'].includes(query.role)) filter.role = query.role;
  const [groups, entries] = await Promise.all([
    db.aiUsage.groupBy({ by:['userId','role'], where,
      _count:{ _all:true, inputTokens:true, outputTokens:true },
      _sum:{ inputTokens:true, outputTokens:true, cost:true, calls:true } }),
    db.aiUsage.findMany({where:filter, orderBy:[{at:'desc'},{id:'desc'}], skip:page*10, take:11}),
  ]);
  const users = await db.user.findMany({
    where:{ organizationId, id:{ in:groups.map(g=>g.userId) } }, select:{id:true,name:true},
  });
  return { month:where.month, users, groups:groups.map(g=>({
    userId:g.userId, role:g.role, questions:g._count._all, ...g._sum,
    incomplete:g._count.inputTokens !== g._count._all || g._count.outputTokens !== g._count._all,
  })), entries:entries.slice(0,10), more:entries.length>10 };
}

module.exports = { meter, usageReport };
