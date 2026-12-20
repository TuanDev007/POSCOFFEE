const test = require('node:test');
const assert = require('node:assert/strict');
const { prepare } = require('./assistant');
const row = { organizationId:'cafe', provider:'deepseek', secret:'mock', enabled:true };
const ask = (message, history=[]) => prepare({table:{findMany:async()=>[]}}, row, {scope:'admin',message,history});

test('combined request is not swallowed by the first matching query',async()=>{
  const task = await ask('Cho biết còn bao nhiêu bàn trống, sau đó viết hai mẫu lời chào cho khách đi nhóm và giải thích khi nào dùng mỗi mẫu.');
  assert.ok(task.agent);
  assert.match(task.prompt,/hai mẫu/);
});

test('long message and constraints older than 8 messages survive, secrets do not',async()=>{
  const history = [{role:'user',content:'x'.repeat(2200)+'Giảm tối đa 12%'}, {role:'user',content:'secret@example.org'},
    ...Array.from({length:10},()=>({role:'assistant',content:'đã ghi nhận'}))];
  const task = await ask('Hãy phân tích. '+ 'a'.repeat(3200)+' Kết thúc bằng bảng.', history);
  assert.match(task.prompt,/12%/);
  assert.match(task.prompt,/Kết thúc bằng bảng/);
  assert.doesNotMatch(task.prompt,/example.org/);
  await assert.rejects(ask('a'.repeat(20001)),/20.000/);
});

const {runPlan} = require('./adminPlan');
test('tool loop keeps scope server-side, deduplicates reads and counts every inference', async()=>{
  const task = await ask('Phân tích bàn trống và viết lời chào.');
  let reads = 0;
  const db = {table:{findMany:async ({where})=>{
    assert.equal(where.organizationId,'cafe');
    reads++;
    return [];
  }}};
  const charges = [];
  const output = await runPlan({task,db,user:{organizationId:'cafe'},remaining:50000,deadline:Date.now()+60000,
    charge:cost=>charges.push(cost),invoke:async ({conversation,thinking,model,maxTokens})=>{
      assert.equal(model,'deepseek-flash');
      assert.equal(thinking,false);
      assert.equal(maxTokens,4096);
      const usage = {inputTokens:100,outputTokens:50};
      if (conversation.length===2) return {...usage,turn:{role:'assistant',tool_calls:['a','b'].map(id=>({
        id,function:{name:'lookup_shop',arguments:JSON.stringify({topic:'tables',period:'today'})}
      }))}};
      assert.match(conversation.at(-1).content,/0 bàn trống/);
      return {...usage,text:'Không còn bàn trống.'};
    }});
  assert.equal(reads,1);
  assert.equal(charges.length,2);
  assert.equal(output.text,'Không còn bàn trống.');
});

test('budget and disabled tools stop requests before unauthorized reads',async()=>{
  const task = await prepare({}, {...row,features:{reports:false}}, {scope:'admin',message:'Kiểm tra bàn'});
  const opts = {task,user:{organizationId:'a'},db:{},deadline:Date.now()+10000,charge:()=>{}};
  await assert.rejects(runPlan({...opts,remaining:0}),{status:429});
  await assert.rejects(runPlan({...opts,remaining:50000,invoke:async()=>({
    turn:{tool_calls:[{function:{name:'lookup_shop',arguments:'{}'}}]},inputTokens:1,outputTokens:1
  })}),{status:403});
});
