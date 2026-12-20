import { formatVND } from '../../utils/currency';

const labels = {actual:'Thực tế',estimated:'Ước tính',mixed:'Thực tế + ước tính',missing:'Thiếu dữ liệu'};
const summaryFields = {
  stockValue:'Giá trị tồn kho hiện tại',received:'Nhập kho',issued:'Xuất kho',waste:'Hao hụt',
  materials:'Nguyên liệu hiện tại',recipes:'Công thức hiệu lực',paidOrders:'Đơn thanh toán',
  actualOrders:'Đơn có giá vốn thực tế',estimatedOrders:'Đơn có giá vốn ước tính',missingOrders:'Đơn thiếu dữ liệu',mixedOrders:'Đơn có cả hai nguồn vốn',
  revenue:'Doanh thu trước thuế',actualCost:'Giá vốn thực tế',estimatedCost:'Giá vốn ước tính',gross:'Lãi gộp gồm ước tính',profit:'Lãi sau chi phí mô phỏng'
};
const period = value => value ? value.from+' – '+value.to : '';
const note='Doanh thu sau giảm giá, trước thuế. Giá vốn ước tính của đơn hàng cũ dựa trên công thức hiện tại. Lợi nhuận sau chi phí chỉ là mô phỏng theo giả định BOM.';
const sheets = report=>[
  ['Tổng hợp',[
    ['BÁO CÁO KHO NGUYÊN VẬT LIỆU'],
    [period(report.period)], [note],
    ['Chỉ số','Kỳ hiện tại','Kỳ trước','Chênh lệch'],
    ...Object.entries(summaryFields).map(([key,label])=>{
      const current=report.summary[key],previous=report.previous?.summary?.[key];
      return [label,current,previous??null,previous==null||current==null?null:current-previous];
    })
  ]],
  ['Biến động theo ngày',[
    ['Ngày','Nhập kho','Xuất kho','Hao hụt','Doanh thu','Giá vốn thực tế','Giá vốn ước tính'],
    ...report.daily.map(row=>[row.date,row.received,row.issued,row.waste,row.revenue,row.actualCost,row.estimatedCost])
  ]],
  ['Cơ cấu tồn kho',[['Nhóm','Giá trị'],...report.categories.map(row=>[row.name,row.value])]],
  ['Top tồn kho',[['Nguyên liệu','ĐVT','Số lượng','Giá trị'],...report.topStock.map(row=>[row.name,row.unit,row.quantity,row.value])]],
  ['Tiêu hao',[['Nguyên liệu','ĐVT','Số lượng','Giá trị'],...report.topUsage.map(row=>[row.name,row.unit,row.quantity,row.value])]],
  ['Tiêu hao ước tính',[['Nguyên liệu','ĐVT','Số lượng','Giá trị'],...(report.estimatedUsage??[]).map(row=>[row.name,row.unit,row.quantity,row.value])]],
  ['Lịch sử đơn giá',[['Nguyên liệu','ĐVT','Ngày','Đơn giá'],...report.priceTrends.flatMap(row=>row.points.map(point=>[row.name,row.unit,point.date,point.cost]))]],
  ['Sản phẩm',[['Món','Nguồn giá vốn','SL','Doanh thu','Vốn nguyên liệu','Lãi gộp','Tỷ lệ vốn (%)','Bao bì','Hao hụt','Vận hành','Lãi ước tính'],
    ...report.products.map(row=>[row.name,labels[row.mode],row.quantity,row.revenue,row.cost,row.gross,row.ratio,row.packaging,row.loss,row.overhead,row.profit])]],
  ['Đơn hàng',[['Đơn hàng','Ngày','Nguồn giá vốn','SL','Doanh thu','Giá vốn'],...report.orders.map(row=>[row.number,row.date,labels[row.mode],row.quantity,row.revenue,row.cost])]],
  ['Nhận định',[['Nhận định'],...report.insights.map(text=>[text])]],
];

export async function exportWorkbook(report){
  const XLSX=await import('xlsx');
  const workbook=XLSX.utils.book_new();
  for(const [name,rows] of sheets(report)){
    const worksheet=XLSX.utils.aoa_to_sheet(rows);
    const widths=Array.from({length:Math.max(...rows.map(row=>row.length))},(_,index)=>({
      wch: Math.max(14,Math.min(65,Math.max(...rows.map(row=>String(row[index]??'').length))+2))
    }));
    worksheet['!cols']=widths;
    XLSX.utils.book_append_sheet(workbook,worksheet,name);
  }
  XLSX.writeFile(workbook,'Bao-cao-kho-'+report.period.from+'_'+report.period.to+'.xlsx');
}

const escape = value => String(value??'—').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function printWarehouse(report){
  const iframe = document.createElement('iframe');
  iframe.style.cssText='position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0;';
  iframe.title='Bản in báo cáo kho';
  document.body.appendChild(iframe);
  const doc=iframe.contentDocument;
  const content=sheets(report).map(([name,rows])=>{
    const headerIndex=name==='Tổng hợp'?3:0;
    const cells=rows.slice(headerIndex).map((row,index)=>'<tr>'+row.map(value=>{
      const tag=index===0?'th':'td';
      const rendered=typeof value==='number' ? (Number.isInteger(value)&&Math.abs(value)>1000?formatVND(value).replace(/\s*₫/,''):value.toLocaleString('vi-VN',{maximumFractionDigits:2})):value;
      return '<'+tag+'>'+escape(rendered)+'</'+tag+'>';
    }).join('')+'</tr>').join('');
    return '<section><h2>'+escape(name)+'</h2><table>'+cells+'</table></section>';
  }).join('');
  doc.open();
  doc.write('<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Báo cáo kho '+escape(period(report.period))+'</title><style>@page{size:A4 landscape;margin:13mm}body{font:12px Arial,sans-serif;color:#231b16}h1{font-size:24px}h2{font-size:15px;break-after:avoid;margin:18px 0 7px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cfcbc8;padding:6px;text-align:left}th{background:#e9ded1}tr{break-inside:avoid}section{margin-bottom:14px}thead{display:table-header-group}</style></head><body><h1>Báo cáo kho nguyên vật liệu</h1><strong>'+escape(period(report.period))+'</strong><p>'+escape(note)+'</p>'+content+'</body></html>');
  doc.close();
  iframe.contentWindow.addEventListener('afterprint',()=>iframe.remove(),{once:true});
  iframe.contentWindow.focus();
  iframe.contentWindow.print();
}

