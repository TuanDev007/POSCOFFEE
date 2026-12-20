const test = require('node:test');
const assert = require('node:assert/strict');
const { adminPlan, runPlan } = require('./adminPlan');
const { requirements, validatePlan, campaignDraft } = require('./campaign');
const first = 'So sánh doanh thu 30 ngày qua, 5 món bán chạy và 5 món bán chậm nhất. Lập kế hoạch marketing 4 tuần, ngân sách 3 triệu đồng, giảm tối đa 15%, tăng doanh thu 20%, đề xuất 3 mã giảm giá.';
const next = 'Giữ các điều kiện nhưng giảm ngân sách xuống còn 1,5 triệu, chỉ tập trung vào sinh viên.';
const history = [{role:'user',content:first}];
const plan = {
  assessment:'Chưa đủ dữ liệu để xác định nguyên nhân.',
  weeks:Array.from({length:4},()=>({action:'Khảo sát sinh viên',kpi:'10 sinh viên',weight:25})),
  coupons:[10,12,15].map(percent=>({code:'SV'+percent,percent,minQuantity:2})),
};
test('campaign keeps earlier limits and blocks invalid offers',()=>{
  const rules = requirements(next,history);
  assert.equal(rules.budget,1500000);
  assert.equal(rules.cap,15);
  assert.equal(rules.student,true);
  assert.equal(rules.growth,20);
  assert.ok(validatePlan(plan,rules));
  for(const patch of [{percent:16},{gift:'Bánh'},{percent:0},{startTime:'20:00'},{studentOnly:false}]) {
    assert.equal(validatePlan({...plan,coupons:[{...plan.coupons[0],...patch},...plan.coupons.slice(1)]},rules),false);
  }
  assert.equal(requirements('Doanh thu hôm nay?',history),null);
  assert.equal(requirements(first + ' Lập bảng phân bổ ngân sách, đưa ra KPI từng tuần.',[]).budget,3000000);
  for (const kpi of ['3/9 khách cũ quay lại','Doanh thu tuần 400.000đ','Giảm 25%']) {
    assert.equal(validatePlan({...plan,weeks:plan.weeks.map(w=>({...w,kpi}))},rules),false);
  }
  assert.equal(validatePlan({...plan,assessment:'Kỳ trước tăng 20% so với 0 đồng.'},rules),false);
});
test('a validated campaign uses one model pass, ties and unsold counts are preserved across follow-up',async()=>{
  let reads=0, calls=0;
  const products = Array.from({length:10},(_,i)=>({id:String(i),name:'Món '+i,isActive:i!==0,category:{isActive:true}}));
  const db = {
    order:{findMany:async()=>{reads++;return [{createdAt:new Date(Date.now()-1000),total:100000}]},aggregate:async()=>({_sum:{total:0},_count:{_all:0}})},
    orderLine:{groupBy:async()=>products.slice(0,6).map(p=>({productId:p.id,_sum:{quantity:2,lineTotal:20000}}))},
    product:{findMany:async({where})=>where.isActive ? products.filter(p=>p.isActive) : products},coupon:{findMany:async()=>[]}
  };
  const ask=(message,context)=>runPlan({db,task:adminPlan(message,context,{reports:true}),user:{id:'u',organizationId:'c'},remaining:50000,deadline:Date.now()+60000,charge:()=>{},invoke:async options=>{
    calls++;
    assert.equal(options.thinking,false);
    assert.equal(options.model,'deepseek-flash');
    const response = message === first ? {...plan, weeks:plan.weeks.map(w=>({...w,action:'Khảo sát',kpi:'10 phản hồi'}))} : plan;
    return {text:JSON.stringify(response),inputTokens:300,outputTokens:500};
  }});
  const initial=await ask(first,[]);
  assert.match(initial.text,/ngừng bán/);
  assert.match(initial.text,/4\/9/);
  assert.match(initial.text,/120.000/);
  assert.equal(validatePlan(plan,requirements(first,[])),false);
  assert.match(initial.text,/đồng hạng/);
  const result=await ask(next,[...history,{role:'assistant',content:initial.text}]);
  assert.equal(reads,1);
  assert.equal(calls,2);
  assert.match(result.text,/1\.500\.000/);
  assert.equal(result.text.split('\n').filter(x=>x.includes('SV') && x.includes('thẻ sinh viên')).length,3);
  const saved = [{role:'assistant',content:result.text}];
  const user = {id:'u',organizationId:'c'};
  const draft = campaignDraft('Tạo mã SV10',saved,user);
  assert.deepEqual(draft.args.conditions,{studentOnly:true,minQuantity:2,maxDiscountPercent:15});
  assert.equal(draft.args.discountValue,10);
  assert.equal(campaignDraft('Không tạo mã SV10',saved,user),null);
  assert.equal(campaignDraft('Tạo mã KHAC',saved,user),null);
  assert.equal(campaignDraft('Tạo mã SV10',saved,{...user,id:'someone-else'}),null);
});
