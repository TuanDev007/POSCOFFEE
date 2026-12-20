const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { changes, visible, credential } = require('./settings');
const { prepare, validateDraft } = require('./assistant');

process.env.AI_MASTER_KEY = randomBytes(32).toString('hex');
const key = 'fake-key-' + randomUUID();
const config = { enabled: true, provider: 'openai', key, budget: 200000, features: visible({}).features };

test('encrypted credentials are bound to provider and organization', () => {
  const row = { organizationId: 'one', ...changes({ organizationId: 'one' }, config) };
  assert.equal(credential({}, row), key);
  assert.throws(() => credential({}, { ...row, organizationId: 'two' }));
  assert.throws(() => credential({ provider: 'gemini' }, row));
  assert.ok(!JSON.stringify(visible(row)).includes(key));
  assert.throws(() => changes(row, { ...config, budget: -1 }));
  assert.throws(() => changes(row, { ...config, provider: 'constructor' }));
});

test('model cannot supply prices, unknown IDs, excess removal or payment', () => {
  const parse = fields => validateDraft(JSON.stringify({ items: [{ id:'tea', action:'add', quantity:1, ...fields }] }),
    [{ id:'tea' }], [{ id:'tea', quantity:1 }]);
  assert.deepEqual(parse({ price: 1 }).items[0], { id:'tea', action:'add', quantity:1, note:'' });
  for (const invalid of [{ id:'other' }, { action:'remove', quantity:2 }, { action:'pay' }, { quantity:1.2 }]) {
    assert.throws(() => parse(invalid));
  }
});

test('POS preserves clarification turns and only sends necessary menu fields', async () => {
  const history = [{role:'user',content:'hai cà phê sữa'}, {role:'assistant',content:'Đá hay lạnh?'}];
  const task = await prepare({product:{findMany: async () => [{id:'a',name:'Cà phê sữa đá',price:25000}]}},
    {enabled:true,secret:'dummy',organizationId:'test'},
    {scope:'pos',message:'đá nha',history:[{role:'system',content:'ignored'},...history]});
  const prompt = JSON.parse(task.prompt);
  assert.deepEqual(prompt.context,history);
  assert.deepEqual(prompt.menu,[{id:'a',name:'Cà phê sữa đá'}]);
});

test('POS advice keeps menu prices, ranked choices, longer answers and the unconfirmed draft', async () => {
  const menu = [{id:'a',name:'Trà đào',price:32000},{id:'b',name:'Latte',price:40000}];
  const pending = [{id:'a',quantity:2,action:'add',note:'ít đá'}];
  const task = await prepare({product:{findMany:async()=>menu}}, {enabled:true,secret:'dummy',organizationId:'test'},
    {scope:'pos',message:'Đổi một ly sang món dưới 45k nhé',pending,history:[{role:'user',content:'2 trà đào ít đá'}]});
  const prompt = JSON.parse(task.prompt);
  assert.deepEqual(prompt.pending,pending);
  assert.equal(prompt.menu[1].price,40000);
  const text = 'Dạ, em gợi ý Latte ạ. '.repeat(25);
  const result = task.parse(JSON.stringify({text,items:[],choices:['b','unknown','b','a']}));
  assert.equal(result.text,text.trim());
  assert.deepEqual(result.choices,['Latte','Trà đào']);
  assert.deepEqual(result.items,[]);
});

test('simple POS drafts skip the provider but still check menu and permissions', async () => {
  const db = {product:{findMany:async () => [{id:'tea',name:'Trà'}]}};
  const row = {enabled:true,secret:'dummy',organizationId:'demo'};
  const body = {scope:'pos',message:'hai trà',draft:[{id:'tea',action:'add',quantity:2}]};
  const answer = (await prepare(db,row,body)).local;
  assert.equal(answer.items[0].quantity,2);
  assert.match(answer.text,/2 Trà/);
  assert.match(answer.text,/nháp/);
  await assert.rejects(prepare(db,{...row,features:{pos:false}},body),{status:403});
  await assert.rejects(prepare(db,row,{...body,draft:[{id:'unknown',action:'add',quantity:1}]}));
});

test('POS asks before removing a line when its note is unclear', () => {
  const cart = [{id:'tea',quantity:2,note:'ít đá'},{id:'tea',quantity:1,note:'ít đường'}];
  const parse = note => validateDraft(JSON.stringify({items:[{id:'tea',quantity:1,action:'remove',note}]}),
    [{id:'tea',name:'Trà'}],cart);
  assert.deepEqual(parse('').items,[]);
  assert.match(parse('').text,/ít đá.*ít đường/);
  assert.equal(parse('Ít đá').items[0].note,'ít đá');
});

test('social chat keeps Vietnamese wording and history without requesting sales, tables or menu', async () => {
  const row = {organizationId:'test',secret:'mock',enabled:true};
  const history = [{role:'user',content:'hi'},{role:'assistant',content:'Chào bạn!'}];
  for (const message of ['hi','hôm nay bạn thế nào?', 'Hôm nay BẠN sao rồi?', 'Bạn đang làm gì?',
    'Bạn bao nhiêu tuổi?', 'Còn bạn thì sao?', 'hom nay ban the nao?', 'hôm nay bạn thế nào?'.normalize('NFD')]) {
    const task = await prepare({},row,{scope:'admin',message,history});
    assert.equal(task.local,undefined,message);
    const prompt = JSON.parse(task.prompt);
    assert.equal(prompt.message,message);
    assert.deepEqual(prompt.context,history);
    assert.ok(!prompt.menu?.length);
    assert.deepEqual(await task.parse('Mình ổn, cảm ơn bạn!'),{text:'Mình ổn, cảm ơn bạn!'});
  }
});

test('Vietnamese sales and tables still work when addressing the assistant', async () => {
  const db = {order:{findMany:async()=>[]},table:{findMany:async()=>[]}};
  const ask = async message => (await prepare(db,{organizationId:'test',enabled:true,secret:'mock'},{scope:'admin',message})).local.text;
  assert.match(await ask('Hôm nay bán thế nào?'),/đơn đã thanh toán/);
  assert.match(await ask('Bạn xem giúp hôm nay bán được bao nhiêu tiền?'),/đơn đã thanh toán/);
  assert.match(await ask('Bạn cho xem bàn trống'),/bàn trống/);
  assert.match(await ask('Bạn ơi, doanh thu hôm qua?'),/Hôm qua/);
});

test('admin user activity never needs the provider or menu, even after greeting', async () => {
  const db = { product:{findMany:async()=>[]}, user:{
    groupBy:async()=>[{role:'ADMIN',isActive:true,_count:1},{role:'EMPLOYEE',isActive:false,_count:1}],
    count:async()=>1,
  }};
  const row = {organizationId:'shop',secret:'mock',enabled:true};
  const body = {scope:'admin',message:'cho tôi xem lượng người dùng thực tế',history:[{role:'user',content:'hi'}]};
  const task = await prepare(db,row,body);
  assert.equal(task.local?.offline,true);
  assert.match(task.local.text,/2 tài khoản.*1 đang bật.*1 đã tắt/);
  assert.match(task.local.text,/1 tài khoản.*mở ca hoặc tạo đơn/);
  assert.match((await prepare(db,row,{...body,message:'bao nhieu user dang online'})).local.text,/chưa theo dõi.*trực tuyến/i);
  await assert.rejects(prepare(db,{...row,features:{reports:false}},body),{status:403});
});

test('attachments and alerts do not misrepresent an unqueried menu as empty', async () => {
  const row = {organizationId:'test',secret:'mock',enabled:true};
  const db = {order:{count:async()=>0},kdsTicket:{count:async()=>0}};
  for (const input of [
    {message:'Phân tích cảnh báo pha chế'},
    {message:'Đọc món trong tệp',document:'Trà đào,2,35000'},
    {message:'Đọc món trong ảnh',image:'data:image/png;base64,AAAA'},
  ]) {
    const task = await prepare(db,row,{scope:'admin',...input});
    const payload = JSON.parse(task.prompt);
    assert.equal(payload.menu,undefined);
    assert.equal(payload.menuSummary,undefined);
    if (!input.document && !input.image) assert.deepEqual(payload.warnings,[]);
  }
});

test('revenue advice retains the chart period, provides actions on timeout and respects a new period', async () => {
  const db = {order:{findMany:async()=>[]},orderLine:{groupBy:async()=>[]}};
  const row = {organizationId:'test',secret:'mock',enabled:true};
  const body = {scope:'admin',message:'đưa cho tôi hướng giải quyết để tăng doanh thu',history:[
    {role:'user',content:'Biểu đồ doanh thu 7 ngày qua'}, {role:'assistant',content:'Số liệu cũ 999999'}
  ]};
  const task = await prepare(db,row,body);
  assert.ok(task.system);
  assert.doesNotMatch(task.prompt,/999999/);
  assert.equal(JSON.parse(task.prompt).goal,body.message);
  assert.match(task.fallback.text,/7 ngày gần nhất/);
  assert.match(task.fallback.text,/kiểm tra/i);
  assert.equal(task.fallback.chart,undefined);
  const reply = await task.parse('Thử giới thiệu món kèm khi khách đặt nước.');
  assert.match(reply.text,/7 ngày gần nhất/);
  assert.match(reply.text,/giới thiệu món kèm/);
  const other = await prepare(db,{organizationId:'test'}, {...body,message:'Làm sao để cải thiện doanh số tháng này?'});
  assert.match(other.local.text,/Tháng này/);
  assert.match((await prepare(db,row,{...body,message:'Doanh thu hôm nay tăng bao nhiêu?'})).local.text,/Hôm nay/);
  await assert.rejects(prepare(db,{...row,features:{reports:false}},body),{status:403});
});

test('no key keeps local POS available and disabled features block requests', async () => {
  const input = { scope:'pos', message:'hai trà đào' };
  assert.ok((await prepare({}, {}, input)).local.offline);
  await assert.rejects(prepare({}, { features: { pos:false } }, input), { status:403 });
  await assert.rejects(prepare({}, { enabled:false, secret:'cipher' }, input), { status:403 });
});

test('local Postgres with mock provider and rollback', { skip: !process.env.AI_TEST_DB }, async () => {
  require('dotenv').config({ quiet:true });
  assert.equal(new URL(process.env.DATABASE_URL).hostname, '127.0.0.1');
  process.env.JWT_SECRET = randomUUID();
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  const { createRouter } = require('../../routes/ai');
  const jwt = require('jsonwebtoken');
  const express = require('express');
  const rollback = Error('rollback fixtures');
  try {
    await db.$transaction(async tx => {
      const org = await tx.organization.create({ data:{ name:'Test AI' } });
      const category = await tx.productCategory.create({ data:{ organizationId:org.id, name:'Trà' } });
      const tea = await tx.product.create({ data:{ organizationId:org.id, categoryId:category.id, name:'Trà đào', unitOfMeasure:'ly', price:35000 } });
      const token = async (role, organizationId = org.id) => {
        const user = await tx.user.create({ data:{ name:'Test', password:'unused', email:randomUUID()+'@example.invalid', organizationId, role } });
        return jwt.sign({ id:user.id, organizationId, role:'ADMIN' }, process.env.JWT_SECRET);
      };
      const admin = await token('ADMIN'), staff = await token('EMPLOYEE');
      const second = await token('ADMIN', (await tx.organization.create({ data:{ name:'Other' } })).id);
      let calls = 0;
      const app = express();
      app.use(createRouter({ ...tx, $transaction: fn => fn(tx) }, async request => {
        assert.equal(request.key, request.provider === 'mirai' ? 'sk-' + key :
          request.provider === 'hhtech' ? 'sk-hh-' + key : key);
        calls++;
        return { text:JSON.stringify({ text:'OK', items:[{ id:tea.id, quantity:2, action:'add' }] }), inputTokens:100, outputTokens:50 };
      }));
      const server = app.listen(0, '127.0.0.1');
      await once(server, 'listening');
      async function call(path, actor, body, expected = 200, method = body ? 'POST' : 'GET') {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
          headers:{ Authorization:'Bearer ' + actor, 'Content-Type':'application/json' }, method, body:JSON.stringify(body)
        });
        const data = await response.json();
        assert.equal(response.status, expected, JSON.stringify(data));
        assert.ok(!JSON.stringify(data).includes(key));
        return data;
      }
      try {
        await call('settings',staff,undefined,403);
        await call('ask',staff,{ scope:'admin', message:'doanh thu' },403);
        assert.equal((await call('ask',admin,{ scope:'admin', message:'Doanh thu 7 ngày qua' })).chart.length,7);
        await call('history', staff, undefined, 403);
        assert.deepEqual((await call('history',second)).messages, []);
        const reader = await token('ADMIN',jwt.verify(second,process.env.JWT_SECRET).organizationId);
        await call('ask',reader,{scope:'admin',message:'Doanh thu 7 ngày qua'});
        assert.deepEqual((await call('history',second)).messages, []);
        const savedHistory = (await call('history',reader)).messages;
        assert.equal(savedHistory.length,2);
        assert.equal(savedHistory[0].content,'Doanh thu 7 ngày qua');
        await call('history',reader,undefined,200,'DELETE');
        assert.deepEqual((await call('history',reader)).messages, []);
        await call('ask',admin,{ scope:'admin', message:'Món bán chạy hôm nay' });
        await call('alerts',admin);
        const ask = async (message,history=[]) => call('ask',admin,{scope:'admin',message,history});
        const couponQuestion = 'cho tôi xem các mã giảm giá đang hoạt động';
        await tx.coupon.createMany({data:[
          {organizationId:org.id,code:'WELCOME20',discountType:'PERCENTAGE',discountValue:20,isActive:true},
          {organizationId:org.id,code:'NEVER_ACTIVE',discountType:'FIXED',discountValue:9000,isActive:false},
          {organizationId:jwt.verify(second,process.env.JWT_SECRET).organizationId,code:'OTHER_ORG',discountType:'FIXED',discountValue:5000,isActive:true}
        ]});
        await tx.promotion.create({data:{organizationId:org.id,name:'Combo Sáng',applyTo:'ORDER',discountType:'FIXED',discountValue:10000,minOrderAmount:50000}});
        const reply = await ask(couponQuestion,[{role:'user',content:'hi'}]);
        assert.match(reply.text,/WELCOME20/);
        assert.match(reply.text,/20\s*%/);
        assert.doesNotMatch(reply.text,/NEVER_ACTIVE|OTHER_ORG|Combo Sáng/);
        assert.match((await ask('còn các mã đã tắt thì sao?', [{role:'user',content:couponQuestion}])).text,/NEVER_ACTIVE/);
        assert.match((await ask('khuyến mãi nào đang áp dụng?')).text,/Combo Sáng/);
        await call('ask',staff,{scope:'admin',message:couponQuestion},403);
        const floor = await tx.floor.create({data:{organizationId:org.id,name:'Trệt'}});
        await tx.table.create({data:{organizationId:org.id,floorId:floor.id,tableNumber:'T1',seats:4}});
        assert.match((await ask('Bao nhiêu bàn trống?')).text,/1 bàn trống/);
        assert.match((await ask('Quán có mấy nhân viên?')).text,/1 nhân viên/);
        assert.match((await ask('Quán có bao nhiêu món?')).text,/1 món/);
        assert.match((await ask('Hôm nay có bao nhiêu đơn hủy?')).text,/0 đơn đã hủy/);
        assert.match((await ask('Còn hôm qua thì sao?', [{role:'user',content:'Món nào được gọi nhiều nhất hôm nay?'}])).text,/Hôm qua.*món/);
        const userId = jwt.verify(staff, process.env.JWT_SECRET).id;
        const session = await tx.posSession.create({ data:{ organizationId:org.id, openedById:userId } });
        assert.match((await ask('lượng người dùng thực tế hôm nay')).text,/Hôm nay.*1 tài khoản.*mở ca hoặc tạo đơn/);
        assert.match((await ask('còn hôm qua thì sao',[{role:'user',content:'lượng người dùng thực tế hôm nay'}])).text,/Hôm qua.*0 tài khoản/);
        const order = await tx.order.create({ data:{
          organizationId:org.id, orderNumber:'TEST', sessionId:session.id, createdById:userId,
          status:'SENT_TO_KITCHEN', kdsTicket:{ create:{} },
          lines:{ create:['Ít đá','Không đá'].map(note => ({
            note, productId:tea.id, quantity:1, unitPrice:35000, lineTotal:35000
          })) }
        } });
        const ticket = await tx.kdsTicket.findUniqueOrThrow({
          where:{ orderId:order.id }, include:{ order:{ include:{ lines:true } } }
        });
        assert.deepEqual(ticket.order.lines.map(line => line.note).sort(), ['Không đá','Ít đá']);
        assert.match((await ask('Bữa nay bán được bao nhiêu ly?')).text,/0 ly/);
        await tx.order.update({where:{id:order.id},data:{status:'PAID',total:70000}});
        assert.match((await ask('Bữa nay bán được bao nhiêu ly?')).text,/2 ly/);
        assert.match((await ask('Món nào được gọi nhiều nhất?')).text,/Trà đào/);
        const advice = await ask('Vậy nên làm gì?', [{role:'user',content:'Biểu đồ doanh thu 7 ngày qua'}]);
        assert.match(advice.text,/7 ngày gần nhất.*70\.000/);
        assert.match(advice.text,/Trà đào \(2 phần đã bán\)/);
        assert.equal(advice.chart,undefined);
        assert.match((await ask('Trà đào bán được bao nhiêu ly hôm nay?')).text,/2 ly/);
        const task = await prepare(tx,{organizationId:org.id,secret:'mock',enabled:true},
          {scope:'admin',message:'Món gì khách chuộng vậy?'});
        assert.match((await task.parse(JSON.stringify({lookup:'popular',period:'today',organizationId:'other'}))).text,/Trà đào/);
        assert.match((await task.parse('{"lookup":"delete","period":"today"}')).text,/chưa xác định/);
        await call('settings',admin,config,200,'PUT');
        assert.equal((await call('settings',second)).configured,false);
        await call('test',admin,{ provider:'openai' });
        assert.equal((await call('ask',staff,{ scope:'pos',message:'Hai trà đào' })).items[0].quantity,2);
        assert.ok((await call('settings',admin)).spent > 0);
        await call('settings',admin,{ ...config,budget:1 },200,'PUT');
        await call('test',admin,{ provider:'openai' },429);
        assert.equal(calls,2);
        await call('settings',admin,{ ...config,key:undefined },200,'PUT');
        await call('test',admin,{ provider:'mirai',key:'MR-redeem-only' },400);
        await call('test',admin,{ provider:'mirai' },400);
        const mirai = { ...config, provider:'mirai', key:'sk-' + key };
        await call('test',admin,mirai);
        assert.equal((await call('settings',admin)).provider,'openai');
        const activated = await call('settings',admin,mirai,200,'PUT');
        assert.equal(activated.enabled,true);
        assert.equal(activated.model,'claude-sonnet-5');
        await call('test',admin,{ provider:'mirai' });
        assert.equal((await call('ask',staff,{ scope:'pos',message:'Hai trà đào' })).items[0].quantity,2);
        assert.equal(calls,5);
        const previous = await call('settings',admin);
        await call('test',admin,{provider:'hhtech'},400);
        const hh = { ...config, provider:'hhtech', key:'sk-hh-' + key, budget:50000 };
        await call('test',admin,hh);
        assert.equal((await call('settings',admin)).provider,previous.provider);
        const updated = await call('settings',admin,hh,200,'PUT');
        assert.equal(updated.model,'claude-opus-5-5');
        assert.equal(updated.budget,50000);
        assert.ok(updated.spent > previous.spent);
        await call('test',admin,{provider:'deepseek'},400);
        await call('ask',staff,{scope:'pos', message:'Hai trà đào'});
        assert.equal(calls,7);
        assert.match((await ask(couponQuestion)).text,/WELCOME20/);
        assert.equal(calls,7);
        const lookup = await prepare(tx,{organizationId:org.id,secret:'mock',enabled:true},
          {scope:'admin',message:'Các quyền lợi hiện giờ của quán là gì?'});
        assert.match(lookup.system,/coupons/);
        const combined = await lookup.parse('{"lookups":["coupons","promotions"],"organizationId":"other"}');
        assert.match(combined.text,/WELCOME20/);
        assert.match(combined.text,/Combo Sáng/);
        assert.doesNotMatch(combined.text,/OTHER_ORG/);
        await tx.product.create({data:{name:'Trà sữa Masala',price:18000,unitOfMeasure:'tách',categoryId:category.id,organizationId:org.id}});
        await tx.product.create({data:{name:'Trà sữa trân châu',price:45000,unitOfMeasure:'ly',categoryId:category.id,organizationId:org.id}});
        const before = await tx.product.count({where:{organizationId:org.id}});
        const editor = await token('ADMIN');
        const {productDraft:draft} = await call('ask',editor,{scope:'admin',message:'thêm món trà sữa chân trâu giá 35k'});
        assert.equal(draft.name,'Trà sữa chân trâu');
        assert.equal(draft.price,35000);
        assert.equal(draft.categoryId,category.id);
        assert.equal(draft.unitOfMeasure,'ly');
        assert.equal(draft.similar[0].name,'Trà sữa trân châu');
        assert.equal(await tx.product.count({where:{organizationId:org.id}}),before);
        const body = {...draft,confirmed:true};
        await call('products',staff,body,403);
        await call('products',second,body,400);
        await call('products',editor,draft,400);
        await call('products',editor,{...body,price:-1},400);
        const saved = await call('products',editor,body,201);
        assert.equal(saved.organizationId,org.id);
        assert.equal(saved.name,draft.name);
        assert.equal(Number(saved.price),35000);
        await call('products',editor,{...body,name:'  TRÀ SỮA  CHÂN TRÂU '},409);
        assert.equal(await tx.product.count({where:{organizationId:org.id}}),before+1);
        assert.equal(calls,7);
        const manager = await token('ADMIN');
        async function proposal(message,kind) {
          const {actionDraft} = await call('ask',manager,{scope:'admin',message});
          assert.equal(actionDraft?.kind,kind,message);
          assert.ok(actionDraft.token);
          const values = Object.fromEntries(actionDraft.fields.map(f=>[f.name,f.value]));
          return {kind,confirmed:true,token:actionDraft.token,values};
        }
        const price = await proposal('Đổi giá Trà đào thành 39k','productPrice');
        assert.equal(Number(price.values.price),39000);
        assert.equal(price.values.productId,tea.id);
        assert.equal(Number((await tx.product.findUnique({where:{id:tea.id}})).price),35000);
        await call('actions',staff,price,403);
        await call('actions',second,price,403);
        await call('actions',manager,{...price,confirmed:false},400);
        await call('actions',manager,{...price,kind:'productStop'},409);
        await call('actions',manager,price);
        await call('actions',manager,price,409);
        assert.equal(Number((await tx.product.findUnique({where:{id:tea.id}})).price),39000);
        await call('actions',manager,await proposal('Ngừng bán món Trà đào','productStop'));
        assert.equal((await tx.product.findUnique({where:{id:tea.id}})).isActive,false);
        assert.ok(await tx.orderLine.count({where:{productId:tea.id}}));
        const coupon = await proposal('Tạo mã giảm giá HENLAI giảm 15%','couponCreate');
        await call('actions',manager,coupon);
        const savedCoupon = () => tx.coupon.findFirstOrThrow({where:{organizationId:org.id,code:'HENLAI'}});
        assert.equal(Number((await savedCoupon()).discountValue),15);
        for (const [verb,enabled] of [['Tắt',false],['Bật',true]]) {
          await call('actions',manager,await proposal(verb+' mã HENLAI','couponToggle'));
          assert.equal((await savedCoupon()).isActive,enabled);
        }
        await call('actions',manager,await proposal('Thêm tầng Sân vườn','floorCreate'));
        const garden = await tx.floor.findFirstOrThrow({where:{organizationId:org.id,name:'Sân vườn'}});
        const table = await proposal('Thêm bàn SV1 ở tầng Sân vườn 6 chỗ','tableCreate');
        assert.equal(table.values.floorId,garden.id);
        await call('actions',manager,table);
        assert.equal((await tx.table.findFirstOrThrow({where:{floorId:garden.id,tableNumber:'SV1'}})).seats,6);
        const employee = await proposal('Thêm nhân viên Nguyễn An','staffCreate');
        await call('actions',manager,await proposal('Tạo mã GIAM15 giảm 15k','couponCreate'));
        const bulk = await proposal('Tắt hết những mã giảm giá trên 10% cho tôi','couponToggle');
        await call('actions',manager,bulk);
        assert.equal((await savedCoupon()).isActive,false);
        assert.equal(await tx.coupon.count({where:{organizationId:org.id,isActive:true,discountType:'PERCENTAGE',discountValue:{gt:10}}}),0);
        assert.equal(await tx.coupon.count({where:{organizationId:org.id,isActive:true,discountType:'FIXED'}}),1);
        const email = randomUUID()+'@example.invalid';
        const password = randomUUID();
        assert.equal(employee.values.name,'Nguyễn An');
        const response = await call('actions',manager,{...employee,values:{...employee.values,email,password}});
        assert.ok(!JSON.stringify(response).includes(password));
        const user = await tx.user.findUniqueOrThrow({where:{email}});
        assert.equal(user.role,'EMPLOYEE');
        assert.equal(user.organizationId,org.id);
        assert.ok(await require('bcryptjs').compare(password,user.password));
        assert.equal(calls,7);
        assert.equal((await call('settings',admin,undefined,200,'DELETE')).configured,false);
      } finally { server.close(); }
      throw rollback;
    }, { timeout:90000 });
  } catch (error) { if (error !== rollback) throw error; }
  finally { await db.$disconnect(); }
});
