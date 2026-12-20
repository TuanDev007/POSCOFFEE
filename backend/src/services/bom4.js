const quotes = [...require('./bomSupplyA.json'), ...require('./bomSupplyB.json')];

// Trial portions only. Never overwrite a customized quantity or a size variant.
const menu = new Map([
  ['Americano đá',27,'350 ml','Thử 20 g hạt cho khoảng 40 g cốt nếu giỏ lọc phù hợp.',{'Cà phê hạt':[18,20]}],
  ['Espresso',22,'30–40 ml','Cân 18 g hạt và 36 g cốt cho một phần đôi.'],
  ['Cappuccino',35,'180 ml','Đánh 130 ml sữa, kiểm tra thể tích bọt.'],
  ['Latte nóng',39,'250 ml','Thử 200 ml sữa với lớp bọt mỏng.',{'Sữa tươi':[180,200]}],
  ['Macchiato caramel',45,'250 ml','Giữ lượng xốt, thử 170 ml sữa cho ly 250 ml.',{'Sữa tươi':[150,170]}],
  ['Cà phê sữa lạnh',39,'400 ml','Giữ siro, tăng sữa tươi để vị béo rõ hơn.',{'Sữa tươi':[100,120]}],
  ['Cà phê sữa đá',27,'350 ml','Thử phin 22 g, giữ nguyên lượng sữa đặc.',{'Cà phê phin xay':[20,22]}],
  ['Bạc xỉu',30,'350 ml','Thử 140 ml sữa tươi, kiểm tra dung tích khi thêm đá.',{'Sữa tươi':[120,140]}],
  ['Cà phê muối',35,'350 ml','Giữ lượng kem muối, kiểm tra độ mặn sau khi khuấy.'],
  ['Cà phê ủ lạnh cam sả',42,'400 ml','Thử 100 g hạt/lít nước. Đo lượng sau lọc để tính giá 120 ml cốt.'],
  ['Trà vải hoa hồng',45,'400 ml','Cân 50 g quả ráo nước, giữ lượng siro.'],
  ['Trà đào cam sả',39,'400 ml','Mẻ 10 ly dùng 70 g trà và 1,5 lít nước. Thử 60 g đào ráo nước mỗi ly.',{'Đào ngâm':[50,60]}],
  ['Latte matcha',42,'400 ml','Thử 5 g matcha với 180 ml sữa, kiểm tra độ đắng.',{'Bột matcha':[4,5],'Sữa tươi':[170,180]}],
  ['Trà sữa trân châu',35,'500 ml','Thử 80 g trà với 1,5 lít nước cho 10 ly. Cân 75 g trân châu đã nấu mỗi ly.',{'Nước lọc':[120,150],'Hồng trà khô':[6,8],'Trân châu đường đen đã nấu':[60,75],'Sữa tươi':[120,140]}],
  ['Trà sữa Masala',32,'250 ml','Giữ công thức, kiểm tra độ ngọt sau khi đun.'],
  ['Sô cô la nóng',39,'250 ml','Kiểm tra độ sánh với 20 g ca cao và 180 ml sữa.'],
  ['Sinh tố bơ',45,'350 ml','Cân 120 g thịt bơ sau bỏ vỏ và hạt.'],
  ['Sinh tố dâu tây',49,'350 ml','Giữ 120 g dâu, cân sau khi bỏ cuống.'],
  ['Lassi xoài',39,'350 ml','Cân 120 g thịt xoài đã gọt và bỏ hạt.'],
  ['Nước ép cam tươi',39,'200 ml','Ép thử 450 g quả, đo lượng nước thực thu theo mùa.'],
  ['Sandwich rau củ',35,'2 lát','Giữ lượng xốt, để rau ráo trước khi kẹp.'],
  ['Sandwich nhiều tầng',49,'3 lát','Chia 80 g rau cho hai lớp.'],
  ['Bánh mì nướng phô mai',35,'1 ổ','Giữ 40 g phô mai, phủ đều trước khi nướng.'],
  ['Khoai tây chiên',35,'150 g','Cân khoai trước chiên, đo lượng dầu hao theo mẻ.'],
  ['Gà rán popcorn',49,'150 g','Cân thịt trước tẩm, kiểm tra bột và dầu còn dư.'],
  ['Mì Ý phô mai paneer',65,'90 g mì khô','Cân 60 g paneer riêng trước khi trộn.'],
  ['Mì Ý sốt bò bằm',69,'90 g mì khô','Một mẻ 1,2 kg xốt chia 10 phần.'],
  ['Bánh sừng bò bơ',35,'1 cái','Đối chiếu bánh đã nướng với quy cách giao.'],
  ['Bánh sô cô la',42,'1 lát','Chia giá bánh nguyên cho số lát bán được.'],
  ['Bánh phô mai quả mọng',52,'1 lát','Kiểm tra quả trang trí đã gồm trong giá bánh.'],
  ['Tiramisu',49,'1 phần','Kiểm tra khối lượng và hộp đi kèm.'],
  ['Bánh sữa Gulab Jamun',29,'2 viên','Đong riêng 30 ml siro.'],
].map(([name,price,size,note,changes])=>[name,{price:price*1000,size,note,changes}]));

function materialReview({id,name,unit,cost}) {
  const offers=quotes.filter(q=>q.name===name).map(q=>({...q,
    unitCost:q.unit===unit && q.usable>0 && q.price>0 ? Number((q.price/q.usable).toFixed(6)) : null,
  }));
  const reference=['wholesale','list'].map(kind=>offers.find(q=>q.kind===kind && q.url && q.available!==false &&
    q.unitCost>cost && q.unitCost<=cost*1.6)).find(Boolean);
  return {id,name,unit,cost:Number(cost),quotes:offers,reference:reference||null,newCost:reference?.unitCost??Number(cost)};
}

function report(book) {
  const materials=book.materials.map(materialReview);
  const byId=new Map(materials.map(m=>[m.id,m]));
  const products=new Map(book.products.map(p=>[p.id,p]));
  const overhead=34300000/3000, target=15;
  const fees={discount:5,platform:5,payment:1,tax:2};
  const discounted=1-fees.discount/100, net=1-(fees.platform+fees.payment+fees.tax)/100;
  const dishes=[];
  for(const recipe of book.recipes) {
    const p=products.get(recipe.productId);
    if(!recipe.active || !p) continue;
    const guide=!recipe.variant && menu.get(p.name);
    const lines=recipe.lines.map(({materialId,qty})=>{
      const m=byId.get(materialId);
      const change=guide?.changes?.[m?.name];
      return {materialId,name:m?.name,unit:m?.unit,qty,newQty:change && qty===change[0]?change[1]:qty,
        cost:m?.cost,newCost:m?.newCost};
    });
    const complete=lines.length>0 && lines.every(l=>l.cost>0 && l.qty>0);
    const cost=complete?lines.reduce((s,l)=>s+l.cost*l.qty,0):null;
    const newCost=complete?lines.reduce((s,l)=>s+l.newCost*l.newQty,0):null;
    const cold=lines.some(l=>l.name==='Đá viên');
    const packaging=cold?1640:2200, lossPercent=lines.length===1 && lines[0].qty===1?2:3;
    const full=newCost/(1-lossPercent/100)+packaging+overhead;
    const breakEven=complete?Math.ceil(full/(discounted*net)):null;
    const floor=complete?Math.ceil(full/(discounted*(net-target/100))/1000)*1000:null;
    const price=Number(p.price);
    const newPrice=guide && complete?Math.max(guide.price,floor):price;
    const margin=complete && newPrice>0?100*(net-full/(discounted*newPrice)):null;
    dishes.push({recipeId:recipe.id,productId:p.id,name:p.name,variant:recipe.variant,active:p.isActive,
      size:guide?.size||'1 phần',note:guide?.note||'Cần cân lại khẩu phần.',price,newPrice,lines,cost,newCost,
      packaging,lossPercent,breakEven,floor,margin});
  }
  return {materials,dishes,overhead,fees,target};
}
module.exports={report};
