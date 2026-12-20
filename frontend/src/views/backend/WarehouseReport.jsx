import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, FileSpreadsheet, Printer, RefreshCw, Sparkles } from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { formatVND } from '../../utils/currency';
import { searchText } from '../../utils/search';
import { exportWorkbook, printWarehouse } from './warehouseReportExport';
import './WarehouseReport.css';

const periods = {
  today: 'Hôm nay', yesterday: 'Hôm qua', '7d': '7 ngày qua',
  '30d': '30 ngày qua', thisMonth: 'Tháng này', lastMonth: 'Tháng trước', custom: 'Tùy chọn',
};
const modeLabels = { actual: 'Thực tế', estimated: 'Ước tính', mixed: 'Thực tế + ước tính', missing: 'Thiếu dữ liệu' };
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const money = value => value == null || !Number.isFinite(+value) ? '—' : formatVND(Math.round(+value));
const count = value => value == null ? '—' : number.format(value);
const percent = value => value == null ? '—' : count(value) + '%';
const panel = 'wr-panel';
const button = 'wr-control font-semibold hover:bg-brand-tint disabled:opacity-50';
const compact = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const shortDate = d => String(d ?? '').slice(5,10).split('-').reverse().join('/');
const fullDate = d => String(d ?? '').slice(0,10).split('-').reverse().join('/');
const periodText = period => period ? fullDate(period.from) + ' – ' + fullDate(period.to) : '—';

const metricRows = [
  ['stockValue','Giá trị tồn kho',money], ['received','Nhập kho',money],
  ['issued','Xuất kho',money], ['waste','Hao hụt',money],
  ['materials','Nguyên liệu',count], ['recipes','Công thức hiệu lực',count],
  ['paidOrders','Đơn đã thanh toán',count], ['actualOrders','Đơn có giá vốn thực tế',count],
  ['estimatedOrders','Đơn có giá vốn ước tính',count], ['missingOrders','Đơn thiếu dữ liệu',count],
  ['mixedOrders','Đơn có cả hai nguồn vốn',count],
  ['revenue','Doanh thu trước thuế',money], ['actualCost','Giá vốn thực tế',money],
  ['estimatedCost','Giá vốn ước tính',money], ['gross','Lãi gộp gồm ước tính',money], ['profit','Lãi sau chi phí mô phỏng',money],
];

function Card({ title, children, note }) {
  return <section className={panel} aria-label={title}>
    <h3 className="mb-3 text-base font-black">{title}</h3>
    {children}
    {note && <p className="mt-3 text-xs text-brand-muted-fg">{note}</p>}
  </section>;
}

function DataTable({ columns, rows, label, empty = 'Chưa có dữ liệu trong kỳ.' }) {
  return <div className="wr-table-scroll" tabIndex={0} role="region" aria-label={label}>
    <table className="wr-table">
      <thead><tr>{columns.map((name,i) => <th key={i} scope="col">{name}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((row,i) => <tr key={row.key ?? i}>
        {row.cells.map((cell,j) => j ? <td key={j}>{cell}</td> : <th key={j} scope="row">{cell}</th>)}
      </tr>) : <tr><td colSpan={columns.length} className="wr-empty">{empty}</td></tr>}</tbody>
    </table>
  </div>;
}

function MetricGrid({ summary }) {
  return <dl className="wr-metrics">
    {metricRows.map(([key,label,format]) => <div key={key} className="wr-metric">
      <dt>{label}</dt><dd>{format(summary[key])}</dd>
      {key === 'stockValue' && <small>Giá trị hiện tại</small>}
    </div>)}
  </dl>;
}

const chartColors = ['var(--brand-quaternary)', 'var(--brand-secondary)', '#d97757'];
const summarySeries = [
  ['received','Nhập kho'],['issued','Xuất kho'],['waste','Hao hụt'],
];
const revenueSeries = [
  ['revenue','Doanh thu'],['actualCost','Vốn thực tế'],['estimatedCost','Vốn ước tính'],
];

function Timeline({ rows, series, lines = false, showDate = true }) {
  if (!rows.length) return <p className="wr-empty">Chưa có dữ liệu trong kỳ.</p>;
  const Chart = lines ? LineChart : BarChart;
  const Series = lines ? Line : Bar;
  return <div className="wr-chart" aria-label={series.map(([,label])=>label).join(', ')}>
    <ResponsiveContainer width="100%" height="100%">
      <Chart data={rows} margin={{ top: 5,right: 6,left: 0,bottom: 0 }}>
        <CartesianGrid stroke="var(--brand-border)" vertical={false} strokeDasharray="3 3"/>
        <XAxis dataKey={showDate ? 'date' : 'name'} tickFormatter={showDate ? shortDate : undefined} minTickGap={18}
          tick={{fontSize:11,fill:'var(--brand-muted-fg)'}} tickLine={false}/>
        <YAxis width={48} tick={{fontSize:11,fill:'var(--brand-muted-fg)'}} tickFormatter={value=>compact.format(value)} tickLine={false}/>
        <Tooltip labelFormatter={showDate ? fullDate : undefined} formatter={value=>money(value)}
          contentStyle={{background:'var(--brand-card)',color:'var(--brand-fg)',border:'1px solid var(--brand-border)',borderRadius:12}}
          labelStyle={{color:'var(--brand-fg)'}}/>
        <Legend wrapperStyle={{fontSize:12}}/>
        {series.map(([key,label],i)=><Series key={key} dataKey={key} name={label}
          {...(lines ? {stroke:chartColors[i],dot:true,strokeWidth:2} : {fill:chartColors[i],radius:[4,4,0,0]})}
          isAnimationActive={false}/>)}
      </Chart>
    </ResponsiveContainer>
  </div>;
}

function Rankings({ rows, byValue = true }) {
  const max = Math.max(1,...rows.map(row=>Math.abs(row.value || 0)));
  return rows.length ? <ul className="wr-rank">
    {rows.map((row,i)=><li key={row.name+i}>
      <div className="flex flex-wrap justify-between gap-1 text-sm">
        <span className="min-w-0 break-words">{row.name}</span>
        <strong className="tabular-nums">{money(row.value)}</strong>
      </div>
      <div className="wr-rank-track"><span style={{width:Math.max(0,Math.min(100,100*(row.value||0)/max))+'%'}}/></div>
      {!byValue && <small className="text-brand-muted-fg">{count(row.quantity)} {row.unit}</small>}
    </li>)}
  </ul> : <p className="wr-empty">Chưa có dữ liệu trong kỳ.</p>;
}

function PriceTrend({ rows }) {
  const available = rows.filter(row=>row.points?.length);
  const [chosen,setChosen] = useState('');
  const current = available.find(row=>row.name===chosen) || available[0];
  return current ? <>
    <label className="block text-sm">Nguyên liệu
      <select className={'mt-1 w-full '+button} value={current.name} onChange={event=>setChosen(event.target.value)}>
        {available.map(row=><option key={row.name} value={row.name}>{row.name} ({row.unit})</option>)}
      </select>
    </label>
    <Timeline rows={current.points} series={ [['cost','Đơn giá / '+current.unit]] } lines/>
  </> : <p className="wr-empty">Chưa có đơn giá nhập trong khoảng đã chọn.</p>;
}

function Products({ report }) {
  const [mode,setMode]=useState('all');
  const [query,setQuery]=useState('');
  const [sort,setSort]=useState('revenue');
  const matches = row => searchText(row.name).includes(searchText(query));
  const products = report.products.filter(row=>(mode==='all'||row.mode===mode)&&matches(row))
    .sort((a,b)=>(b[sort] ?? -Infinity)-(a[sort] ?? -Infinity));
  const orders=report.orders.filter(row=>(mode==='all'||row.mode===mode));
  const badge = mode => <span className="wr-badge" data-mode={mode}>{modeLabels[mode]??mode}</span>;
  return <div className="space-y-4">
    <Card title="Lãi gộp và lợi nhuận theo món"
      note="Doanh thu sau giảm giá và trước thuế. Lợi nhuận sau bao bì, hao hụt và vận hành là mô phỏng theo giả định BOM hiện hành.">
      <div className="wr-filters mb-3">
        <label>Loại giá vốn<select className={button} value={mode} onChange={e=>setMode(e.target.value)}>
          <option value="all">Tất cả</option>{Object.entries(modeLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Tìm món<input className={button} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tên sản phẩm" type="search"/></label>
        <label>Xếp hạng<select className={button} value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="revenue">Doanh thu cao</option><option value="quantity">Bán nhiều</option>
          <option value="profit">Lợi nhuận cao</option><option value="ratio">Tỷ lệ vốn cao</option>
        </select></label>
      </div>
      <DataTable label="Lãi gộp và lợi nhuận từng món" columns={['Món','Nguồn giá vốn','SL','Doanh thu','Vốn nguyên liệu','Lãi gộp','Tỷ lệ vốn','Bao bì','Hao hụt','Vận hành','Lãi ước tính']}
        rows={products.map(row=>({key:row.productId+row.mode+row.name,cells:[row.name,badge(row.mode),count(row.quantity),money(row.revenue),money(row.cost),
          money(row.gross),percent(row.ratio),money(row.packaging),money(row.loss),money(row.overhead),money(row.profit)]}))}/>
    </Card>
    <Card title="Đối chiếu đơn hàng thanh toán" note="Đơn trước triển khai BOM được tính thử bằng giá vốn và công thức hiện tại.">
      <DataTable label="Đơn hàng thanh toán" columns={['Đơn hàng','Ngày','Nguồn giá vốn','SL món','Doanh thu','Giá vốn']}
        rows={orders.map((row,i)=>({key:row.number+i,cells:[row.number,fullDate(row.date),badge(row.mode),count(row.quantity),money(row.revenue),money(row.cost)]}))}/>
    </Card>
  </div>;
}

export default function WarehouseReport({ data }) {
  const [preset,setPreset]=useState('30d');
  const [from,setFrom]=useState(today);
  const [to,setTo]=useState(today);
  const [query,setQuery]=useState({preset:'30d'});
  const [response,setResponse]=useState({report:null,pending:true,error:null});
  const [refresh,setRefresh]=useState(0);
  const [exporting,setExporting]=useState(false);
  const useDefault=query.preset==='30d'&&refresh===0&&Boolean(data.warehouse);
  useEffect(()=>{
    if(useDefault)return;
    const controller=new AbortController();
    api.get('/inventory/report',{params:query,signal:controller.signal})
      .then(report=>{if(!controller.signal.aborted)setResponse({report,pending:false,error:null});})
      .catch(error=>{if(!controller.signal.aborted)setResponse(previous=>({...previous,pending:false,error:error?.error||error?.message||'Không tải được báo cáo.'}));});
    return ()=>controller.abort();
  },[query,refresh,data,useDefault]);
  function request(params){
    setResponse(previous=>({...previous,pending:true,error:null}));
    setQuery(params);
    setRefresh(old=>old+1);
  }
  function changePreset(value){
    setPreset(value);
    if(value!=='custom')request({preset:value});
  }
  async function excel(){
    setExporting(true);
    try { await exportWorkbook(report); }
    catch { toast.error('Không thể xuất báo cáo Excel.'); }
    finally { setExporting(false); }
  }
  const report=useDefault?data.warehouse:response.report;
  const grossByDate=new Map();
  for(const row of report?.orders??[]){
    if(row.cost==null)continue;
    grossByDate.set(row.date,(grossByDate.get(row.date)??0)+row.revenue-row.cost);
  }
  const grossTrend=report?.daily.map(day=>({date:day.date,gross:grossByDate.get(day.date)??null}))??[];
  const pending=!useDefault&&response.pending;
  const unavailable=pending||Boolean(response.error)||!report;
  return <section className="warehouse-report space-y-4" aria-label="Báo cáo kho">
    <header className={panel+' space-y-4'}>
      <div className="flex flex-wrap justify-between items-start gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black"><BarChart3 size={22}/> Báo cáo kho nguyên vật liệu</h2>
          <p className="mt-1 text-sm text-brand-muted-fg">{report?periodText(report.period):'Báo cáo theo kỳ'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={button} onClick={()=>request(query)} disabled={pending}><RefreshCw size={16}/> Làm mới</button>
          <button className={button} onClick={excel} disabled={unavailable||exporting}><FileSpreadsheet size={16}/> Excel</button>
          <button className={button} onClick={()=>printWarehouse(report)} disabled={unavailable}><Printer size={16}/> In / Lưu PDF</button>
          <Link className={button} to="?ai=1"><Sparkles size={16}/> Hỏi AI</Link>
        </div>
      </div>
      <form className="wr-filters" onSubmit={e=>{e.preventDefault();request({preset:'custom',from,to});}}>
        <label>Kỳ báo cáo<select className={button} value={preset} onChange={e=>changePreset(e.target.value)}>
          {Object.entries(periods).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></label>
        {preset==='custom'&&<>
          <label>Từ ngày<input type="date" required max={to} value={from} className={button} onChange={e=>setFrom(e.target.value)}/></label>
          <label>Đến ngày<input type="date" required min={from} max={today()} value={to} className={button} onChange={e=>setTo(e.target.value)}/></label>
          <button type="submit" className={button}>Áp dụng</button>
        </>}
      </form>
      {pending&&<p className="text-sm text-brand-muted-fg" role="status">Đang cập nhật báo cáo…</p>}
      {response.error&&<p className="wr-error" role="alert">{response.error}</p>}
    </header>
    {report&&<div aria-busy={pending} className="space-y-4">
      <MetricGrid summary={report.summary}/>
      <Card title="Đối chiếu kỳ trước" note="Các chỉ số tồn kho, nguyên liệu và công thức là số liệu tại thời điểm tải báo cáo.">
        <DataTable label="So sánh kỳ hiện tại và kỳ trước" columns={['Chỉ số',periodText(report.period),periodText(report.previous?.period),'Chênh lệch']}
          rows={metricRows.filter(([key])=>!['stockValue','materials','recipes'].includes(key)).map(([key,label,format])=>{
            const current=report.summary[key],previous=report.previous?.summary?.[key];
            return {key,cells:[label,format(current),format(previous),current==null||previous==null?'—':format(current-previous)]};
          })}/>
      </Card>
      <div className="wr-charts">
        <Card title="Nhập, xuất và hao hụt theo ngày"><Timeline rows={report.daily} series={summarySeries}/></Card>
        <Card title="Doanh thu và vốn theo ngày"><Timeline rows={report.daily} series={revenueSeries}/></Card>
        <Card title="Lãi gộp theo ngày" note="Gồm các đơn đủ thông tin giá vốn thực tế hoặc ước tính.">
          <Timeline rows={grossTrend} series={ [['gross','Lãi gộp có giá vốn']] } lines/>
        </Card>
        <Card title="Cơ cấu giá trị tồn kho"><Rankings rows={report.categories}/></Card>
        <Card title="Top 10 nguyên liệu tồn kho theo giá trị"><Rankings rows={report.topStock} byValue={false}/></Card>
        <Card title="Top 10 nguyên liệu tiêu hao theo giá trị"><Rankings rows={report.topUsage} byValue={false}/></Card>
        <Card title="Tiêu hao ước tính từ đơn hàng cũ" note="Tính theo công thức hiện hành và đơn giá kho, chỉ dùng để tham khảo."><Rankings rows={report.estimatedUsage.slice(0,10)} byValue={false}/></Card>
        <Card title="Biến động đơn giá nhập"><PriceTrend rows={report.priceTrends}/></Card>
      </div>
      <Card title="Nhận định từ dữ liệu kho">
        {report.insights.length?<ul className="list-disc pl-5 space-y-2 text-sm">{report.insights.map((text,i)=><li key={i}>{text}</li>)}</ul>:
          <p className="wr-empty">Chưa có cảnh báo trong kỳ.</p>}
      </Card>
      <Products report={report}/>
    </div>}
  </section>;
}

