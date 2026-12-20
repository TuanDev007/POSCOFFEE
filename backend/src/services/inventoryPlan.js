const materialFields=['cost','min','supplierId'];
const materialValue=(row,key)=>key==='supplierId'?row[key]??null:row[key]??0;

function prepareMaterial(book,item,{num,requireValue}) {
  const material=book.materials.find(row=>row.id===item.materialId);
  requireValue(material,'Nguyên liệu không còn trong kho. Hãy lập lại bản nháp.',409);
  const title=material.name;
  const keys=Object.keys(item.patch||{});
  requireValue(keys.length&&keys.every(key=>materialFields.includes(key)),
    'Thay đổi nguyên liệu không hợp lệ cho '+title+'.');
  requireValue(item.before&&keys.every(key=>Object.hasOwn(item.before,key)
    && item.before[key]===materialValue(material,key)),
    'Thông tin nguyên liệu '+title+' đã thay đổi. Hãy lập lại bản nháp.',409);
  const patch=Object.fromEntries(keys.map(key=>{
    const value=item.patch[key];
    if(key!=='supplierId') return [key,num(value)];
    requireValue(value===null||book.suppliers.some(row=>row.id===value),
      'Nhà cung cấp không còn trong kho. Hãy lập lại bản nháp cho '+title+'.',409);
    return [key,value];
  }));
  requireValue(keys.some(key=>patch[key]!==materialValue(material,key)),
    'Thông tin nguyên liệu '+title+' chưa thay đổi.');
  return {item,material,patch,title};
}

function prepareRecipe(book,item,products,{num,requireValue}) {
  const previous=book.recipes.find(row=>row.id===item.recipeId&&row.productId);
  const product=products.get(previous?.productId);
  const title=product ? product.name+' · '+(previous.variant||'tiêu chuẩn') : 'công thức BOM';
  requireValue(previous?.active&&product,
    'Phiên bản '+title+' đã đổi hoặc món không còn trong quán. Hãy lập lại bản nháp.',409);
  if(item.expectedPrice!=null) {
    requireValue(Number(product.price)===item.expectedPrice,
      'Giá bán của '+title+' đã đổi. Hãy tính lại bản nháp.',409);
  }
  if(item.expectedCosts) {
    requireValue(Object.entries(item.expectedCosts).every(([id,cost])=>
      book.materials.some(row=>row.id===id&&(row.cost??0)===cost)),
      'Giá vốn nguyên liệu của '+title+' đã đổi. Hãy tính lại bản nháp.',409);
  }
  requireValue(Array.isArray(item.lines)&&item.lines.length>0&&item.lines.length<=100,
    'Công thức '+title+' cần từ 1 đến 100 dòng nguyên liệu.');
  const lines=item.lines.map(line=>{
    requireValue(line&&book.materials.some(material=>material.id===line.materialId),
      'Công thức '+title+' có nguyên liệu không thuộc kho của quán.');
    return {materialId:line.materialId,qty:num(line.qty,0.000001)};
  });
  requireValue(new Set(lines.map(line=>line.materialId)).size===lines.length,
    'Công thức '+title+' có nguyên liệu bị lặp.');
  const quantities=new Map(previous.lines.map(line=>[line.materialId,line.qty]));
  requireValue(lines.length!==previous.lines.length||lines.some(line=>quantities.get(line.materialId)!==line.qty),
    'Định lượng của '+title+' chưa thay đổi.');
  return {item,previous,lines,title};
}

async function apply(db,book,items,helpers) {
  const {requireValue,recipe}=helpers;
  requireValue(Array.isArray(items)&&items.length>0&&items.length<=60,
    'Nhóm thay đổi kho cần từ 1 đến 60 mục.');
  const keys=items.map(item=>{
    requireValue(item&&(item.type==='recipe'&&item.recipeId||item.type==='material'&&item.materialId),
      'Có thao tác kho không hợp lệ.');
    return item.type+':'+(item.recipeId||item.materialId);
  });
  requireValue(new Set(keys).size===keys.length,'Công thức hoặc nguyên liệu bị lặp trong bản nháp.');
  const recipeIds=new Set(items.filter(item=>item.type==='recipe').map(item=>item.recipeId));
  const productIds=book.recipes.filter(row=>recipeIds.has(row.id)&&row.productId).map(row=>row.productId);
  const productRows=productIds.length?await db.product.findMany({
    where:{organizationId:book.org,id:{in:productIds}},select:{id:true,name:true,price:true},
  }):[];
  const products=new Map(productRows.map(product=>[product.id,product]));
  // All optimistic checks use the same locked baseline before any planned change is applied.
  const prepared=items.map(item=>item.type==='recipe'
    ?prepareRecipe(book,item,products,helpers)
    :prepareMaterial(book,item,helpers));
  return prepared.map(({item,previous,lines,material,patch,title})=>{
    if(item.type==='material') {
      Object.assign(material,patch);
      return {type:item.type,title,materialId:material.id,patch};
    }
    recipe(book,{productId:previous.productId,variant:previous.variant,lines});
    const next=book.recipes[0];
    return {type:item.type,title,recipeId:previous.id,nextRecipeId:next.id,version:next.version,lines};
  });
}

function verify(book,results,requireValue) {
  const changes=[];
  const materials=new Map(book.materials.map(material=>[material.id,material]));
  for(const row of results) {
    if(row.type==='material') {
      const material=materials.get(row.materialId);
      requireValue(material&&Object.entries(row.patch).every(([key,value])=>materialValue(material,key)===value),
        'Không xác minh được '+row.title+'.',409);
      const details=[];
      if(Object.hasOwn(row.patch,'cost')) details.push('giá vốn '+material.cost+' đ/'+material.unit);
      if(Object.hasOwn(row.patch,'min')) details.push('tồn tối thiểu '+material.min+' '+material.unit);
      if(Object.hasOwn(row.patch,'supplierId')) {
        const supplier=book.suppliers.find(candidate=>candidate.id===material.supplierId);
        requireValue(!material.supplierId||supplier,'Không xác minh được nhà cung cấp của '+row.title+'.',409);
        details.push(supplier?'nhà cung cấp '+supplier.name:'đã bỏ nhà cung cấp mặc định');
      }
      changes.push('- '+material.name+' · '+details.join(', '));
      continue;
    }
    const next=book.recipes.find(candidate=>candidate.id===row.nextRecipeId&&candidate.active);
    const previous=book.recipes.find(candidate=>candidate.id===row.recipeId&&!candidate.active);
    requireValue(next&&previous&&next.version===row.version&&next.productId===previous.productId
      && next.variant===previous.variant&&next.lines.length===row.lines.length
      && next.lines.every((line,index)=>line.materialId===row.lines[index].materialId&&line.qty===row.lines[index].qty),
      'Không xác minh được '+row.title+'.',409);
    const priorQuantities=new Map(previous.lines.map(line=>[line.materialId,line.qty]));
    const nextIds=new Set(next.lines.map(line=>line.materialId));
    const details=next.lines.filter(line=>line.qty!==priorQuantities.get(line.materialId)).map(line=>{
      const material=materials.get(line.materialId);
      return material.name+' '+line.qty+' '+material.unit;
    });
    for(const line of previous.lines) {
      if(!nextIds.has(line.materialId)) details.push('bỏ '+materials.get(line.materialId)?.name);
    }
    changes.push('- '+row.title+' · BOM v'+row.version+' · '+details.join(', '));
  }
  return {text:'Đã lưu và kiểm tra '+results.length+' mục trong kho.\n'+changes.join('\n'),results};
}

module.exports={apply,verify};
