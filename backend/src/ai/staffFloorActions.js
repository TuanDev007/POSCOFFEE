const bcrypt = require('bcryptjs');
const { check } = require('./settings');
const { normalized } = require('./reports');

const clean = value => typeof value === 'string'
  ? value.normalize('NFC').trim().replace(/\s+/g, ' ')
  : '';

function parse(message) {
  const source = clean(message).replace(/[.!?]+$/, '');
  const q = normalized(source);
  if (message.includes('?')) return null;
  const prefix = q.match(/^(?:(?:hay|vui long|nho ban|ban oi|ban),? )*(?:them|tao|lap)(?: moi)?(?: (?:cho|giup) (?:toi|minh|anh|chi))?(?: (?:mot|1))? (?:tai khoan(?: cho)? (?:nhan vien|thu ngan)|nhan vien|thu ngan|tang|khu vuc|ban)(?: moi)?(?=[: ]|$)[: ]*/);
  if (!prefix) return null;
  const rest = source.slice(prefix[0].length);
  const command = prefix[0].trim();
  if (/\b(nhan vien|thu ngan)\b/.test(command)) {
    const email = rest.match(/[^\s,;<>]+@[^\s,;<>]+\.[^\s,;<>]+/)?.[0] || '';
    const end = normalized(rest).search(/(?:^|[ ,;])(?:email|mat khau|password|pass|mk)\b/);
    const name = (end < 0 ? rest : rest.slice(0, end)).replace(email || /$^/,'').replace(/[,;]\s*$/,'').trim();
    return { kind:'staffCreate', args:{ name,email } };
  }
  if (/\b(tang|khu vuc)\b/.test(command)) {
    const name = rest.replace(/^(?:tên(?: là)?|ten(?: la)?)\s+/i,'');
    return { kind:'floorCreate', args:{ name } };
  }
  const tail = normalized(rest);
  const tableNumber = rest.match(/^[\p{L}\d_-]+/u)?.[0] || '';
  const seats = Number(tail.match(/\b(\d+)\s*(?:cho|ghe)\b/)?.[1]) || null;
  const floor = tail.match(/\b(?:o|tai|vao|tren)\s+(.+)$/);
  let floorName = floor ? rest.slice(floor.index + floor[0].length - floor[1].length) : '';
  floorName = floorName.replace(/\s+\d+\s*(?:chỗ|ghế|cho|ghe)(?:\s+ngồi)?\s*$/iu,'').trim();
  return { kind:'tableCreate', args:{ tableNumber,seats,floorName } };
}

const textField = (name,label,value,type = 'text') => ({ name,label,type,value:value ?? '' });

async function preview(db, organizationId, kind, args = {}) {
  check(organizationId, 'Thiếu cơ sở.',403);
  if (kind === 'staffCreate') return {
    kind,title:'Tạo tài khoản nhân viên',confirmLabel:'Xác nhận tạo nhân viên',
    fields:[textField('name','Tên nhân viên',args.name),textField('email','Email',args.email,'email'),
      textField('password','Mật khẩu', '', 'password')],
    warning:'Tài khoản có vai trò Nhân viên. Nhập mật khẩu tối thiểu 8 ký tự trong biểu mẫu.',
  };
  if (kind === 'floorCreate') return {
    kind,title:'Thêm tầng hoặc khu vực',confirmLabel:'Xác nhận thêm tầng',
    fields:[textField('name','Tên tầng hoặc khu vực',args.name)],
  };
  check(kind === 'tableCreate','Thao tác chưa được hỗ trợ.');
  const floors = await db.floor.findMany({
    where:{ organizationId,isActive:true },select:{ id:true,name:true },orderBy:{ name:'asc' },
  });
  const matches = args.floorName ? floors.filter(floor =>
    normalized(floor.name).replace(/^tang /,'') === normalized(args.floorName).replace(/^tang /,'')) : [];
  const floorId = matches.length === 1 ? matches[0].id : !args.floorName && floors.length === 1 ? floors[0].id : '';
  return {
    kind,title:'Thêm bàn',confirmLabel:'Xác nhận thêm bàn',
    fields:[textField('tableNumber','Số bàn',args.tableNumber),
      {name:'floorId',label:'Tầng',type:'select',value:floorId,options:floors.map(floor => ({value:floor.id,label:floor.name}))},
      {name:'seats',label:'Số chỗ ngồi',type:'number',value:args.seats ?? '',min:1,max:2147483647}],
    ...(!floors.length ? { warning:'Tạo tầng hoặc khu vực trước khi thêm bàn.' } : {}),
  };
}

async function execute(tx, organizationId, kind, values = {}) {
  check(organizationId, 'Thiếu cơ sở.',403);
  const name = clean(values.name);
  if (kind === 'staffCreate') {
    const email = clean(values.email).toLowerCase();
    const password = values.password;
    check(name.length >= 2 && name.length <= 150,'Tên nhân viên cần từ 2 đến 150 ký tự.');
    check(email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email không hợp lệ.');
    check(typeof password === 'string' && password.trim() && password.length >= 8 && Buffer.byteLength(password) <= 72,
      'Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.');
    check(!await tx.user.findUnique({where:{email},select:{id:true}}),'Email này đã được đăng ký.',409);
    try {
      const user = await tx.user.create({
        data:{name,email,password:await bcrypt.hash(password,12),role:'EMPLOYEE',organizationId},
        select:{name:true},
      });
      return {text:'Đã tạo tài khoản nhân viên ' + user.name + '.'};
    } catch (error) {
      if (error.code === 'P2002') check(false,'Email này đã được đăng ký.',409);
      throw error;
    }
  }
  if (kind === 'floorCreate') {
    check(name && name.length <= 120,'Nhập tên tầng không quá 120 ký tự.');
    const existing = await tx.floor.findFirst({
      where:{organizationId,isActive:true,name:{equals:name,mode:'insensitive'}},select:{id:true},
    });
    check(!existing, 'Tên tầng đã được dùng trong quán.',409);
    await tx.floor.create({data:{name,organizationId},select:{id:true}});
    return {text:'Đã thêm tầng ' + name + '.'};
  }
  check(kind === 'tableCreate','Thao tác chưa được hỗ trợ.');
  const tableNumber = clean(values.tableNumber).toUpperCase();
  const { seats,floorId } = values;
  check(tableNumber && tableNumber.length <= 50,'Nhập số bàn không quá 50 ký tự.');
  check(Number.isInteger(seats) && seats >= 1 && seats <= 2147483647,'Số chỗ ngồi phải là số nguyên dương hợp lệ.');
  check(typeof floorId === 'string' && floorId,'Chọn tầng hợp lệ.');
  const floor = await tx.floor.findFirst({where:{id:floorId,organizationId,isActive:true},select:{name:true}});
  check(floor,'Tầng không tồn tại hoặc đã tắt.');
  const existing = await tx.table.findFirst({
    where:{organizationId,floorId,isActive:true,tableNumber:{equals:tableNumber,mode:'insensitive'}},select:{id:true},
  });
  check(!existing,'Số bàn đã tồn tại trên tầng này.',409);
  const tables = await tx.table.findMany({where:{organizationId,floorId,isActive:true},select:{x:true,y:true,shape:true}});
  const position = freePosition(tables);
  check(position,'Tầng đã hết chỗ đặt bàn. Hãy sắp xếp lại sơ đồ trước.',409);
  await tx.table.create({data:{tableNumber,seats,floorId,organizationId,...position},select:{id:true}});
  return {text:'Đã thêm bàn ' + tableNumber + ' tại ' + floor.name + ' với ' + seats + ' chỗ ngồi.'};
}

// The floor editor uses a 24 by 16 grid. A new square table occupies 2 by 2 cells.
function freePosition(tables) {
  for (let y=0;y<=14;y++) for (let x=0;x<=22;x++) {
    const occupied = tables.some(t => x < t.x+(t.shape==='rectangle_h'?3:2) && x+2 > t.x &&
      y < t.y+(t.shape==='rectangle_v'?3:2) && y+2 > t.y);
    if (!occupied) return {x,y};
  }
}

module.exports = { parse, preview, execute };
