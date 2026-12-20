const {check}=require('./settings');
const {recipeCatalog}=require('../inventory');
const {report}=require('../bom4');
const {previewPlan}=require('./stockPlan');

async function preview(db,org,input) {
  check(typeof input?.recipeId==='string' && ['price','recipe','costs'].every(k=>input[k]==null||typeof input[k]==='boolean'),'Lựa chọn không hợp lệ.');
  const book=await recipeCatalog(db,org);
  const dish=report(book).dishes.find(d=>d.recipeId===input.recipeId);
  check(dish?.active && dish.floor,'Món đã thay đổi hoặc thiếu giá vốn. Hãy tải lại kho.',409);
  const items=input.costs?dish.lines.filter(l=>l.cost!==l.newCost).map(l=>({
    type:'material',materialName:l.name,unit:l.unit,cost:l.newCost,
  })):[];
  const lines=dish.lines.filter(l=>l.qty!==l.newQty).map(l=>({op:'set',materialName:l.name,qty:l.newQty,unit:l.unit}));
  if(input.recipe && lines.length) items.push({type:'recipe',productName:dish.name,variant:dish.variant,lines});
  const price=input.price && dish.price!==dish.newPrice;
  if(!price && !items.length) return {text:'Không có thay đổi trong các mục đã chọn.'};
  const draft=items.length?previewPlan(book,{items}):{kind:'stockPlan',fields:[],groups:[],snapshot:{items},confirmLabel:'Xác nhận đổi giá'};
  draft.title='Duyệt BOM 4.0 · '+dish.name;
  draft.warning=[draft.warning,'Giá tham khảo và định lượng thử. Đổi giá vốn dùng chung ảnh hưởng các món cùng nguyên liệu. Giá bán đề xuất dựa trên toàn bộ kịch bản mặc định.'].filter(Boolean).join(' ');
  draft.snapshot.marketRecipe={id:dish.recipeId,productId:dish.productId};
  if(price) {
    draft.snapshot.priceItem={id:dish.productId,name:dish.name,price:dish.price};
    draft.fields.push({name:'price',label:'Giá mới (₫)',type:'number',min:1,step:1,value:dish.newPrice});
    draft.groups.push({title:'Giá bán · '+dish.name,fieldNames:['price'],details:[dish.price+' → '+dish.newPrice+' ₫']});
  }
  return {text:'Kiểm tra trước khi xác nhận.',actionDraft:draft};
}
module.exports={preview};
