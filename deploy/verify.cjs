// Runs only on ephemeral loopback ports with a new database and test-only keys.
const { spawnSync } = require('node:child_process');
const { randomBytes, createHash } = require('node:crypto');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const assert = require('node:assert/strict');
const https = require('node:https');
const { io } = require('../frontend/node_modules/socket.io-client');

const random = () => randomBytes(32).toString('hex');
const project = 'poscoffee-check-' + random().slice(0, 12);
const env = { ...process.env, DOMAIN:'pos.test', EMAIL:'qa@example.invalid',
  JWT_SECRET:random(), JWT_REFRESH_SECRET:random(), AI_MASTER_KEY:random(),
  ADMIN_SETUP_TOKEN:random(), POSTGRES_PASSWORD:random(), ALLOW_SIGNUP:'first', POS_STARTER_CATALOG:'1',
  EMAIL_USER:'', EMAIL_PASS:'' };
const args = ['compose','-p',project,'--env-file','.env.example','-f','docker-compose.yml','-f','compose.test.yml'];
function compose(cmd, input) {
  const parts = Array.isArray(cmd) ? cmd : cmd.split(' ');
  const r = spawnSync('docker', [...args,...parts], {
    cwd: __dirname, env, input, maxBuffer: 16 * 1024 * 1024, timeout: 600000,
    stdio: ['pipe','pipe',parts[0]==='build' ? 'inherit' : 'pipe']
  });
  if (r.status !== 0) {
    const details = String(r.stderr || r.error || '').slice(-1200).replace(/[a-f0-9]{64}/gi,'[redacted]');
    throw new Error(cmd + ' failed. ' + details);
  }
  return r.stdout;
}
const db = (cmd, input) => compose('exec -T db ' + cmd, input);
const sql = query => db('psql -X -U postgres -d cafe_pos -v ON_ERROR_STOP=1 -At',query).toString().trim();
const count = table => Number(sql('SELECT count(*) FROM "' + table + '";'));
const published = port => Number(String(compose('port frontend '+port)).trim().split(':').at(-1));
const lookup = (_host, options, done) => options.all ?
  done(null, [{address:'127.0.0.1', family:4}]) : done(null, '127.0.0.1', 4);
let tls, token;
function request(path, {method='GET', body, status=200, headers={}, auth=true}={}) {
  const data = body ? JSON.stringify(body) : undefined;
  return new Promise((resolve, reject) => {
    const req = https.request({ ...tls, path, method, timeout:15000,
      headers:{'Content-Type':'application/json', Origin:'https://pos.test',
        ...(auth && token ? {Authorization:'Bearer '+token} : {}), ...headers}
    }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', part => { text += part; });
      res.on('error', reject);
      res.on('end', () => {
        try {
          assert.equal(res.statusCode,status,method+' '+path+' returned '+res.statusCode+', expected '+status);
          resolve({headers:res.headers, data:path.startsWith('/api/') ? JSON.parse(text) : text});
        } catch (err) { reject(err); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout '+path)));
    req.on('error', reject);
    req.end(data);
  });
}
const get = async path => (await request('/api/'+path)).data;
const post = async (path,body,status=200,method='POST') =>
  (await request('/api/'+path,{method,body,status})).data;
async function waitReady() {
  for (let i=0; i<40; i++) {
    try { assert.equal((await get('ready')).status,'ok'); return; }
    catch (err) { if(i===39) throw err; await delay(750); }
  }
}
async function checkout() {
  const account = {email:'owner@example.invalid',password:random(),businessName:'QA Coffee',name:'QA Admin'};
  assert.equal((await post('auth/signup',account,403)).setupTokenRequired,true);
  account.setupToken = env.ADMIN_SETUP_TOKEN;
  const signup = await post('auth/signup',account,201);
  assert.equal(signup.user.role,'ADMIN');
  await post('auth/signup',account,403);
  const login = await request('/api/auth/login',{method:'POST',body:{email:account.email,password:account.password}});
  const cookie = login.headers['set-cookie'][0];
  assert.ok(cookie.includes('Secure') && cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax'));
  const refresh = await request('/api/auth/refresh',{method:'POST',headers:{Cookie:cookie.split(';')[0]}});
  token = refresh.data.accessToken;
  assert.ok(token);
  const products = await get('products');
  assert.equal(products.length,31);
  assert.equal(count('Product'),32);
  assert.equal(count('Material'),53);
  assert.equal(count('Recipe'),32);
  assert.equal(count('User'),1);
  assert.equal(count('Order'),0);
  for (const role of ['EMPLOYEE','WAITER']) {
    const credentials={email:role.toLowerCase()+'@example.invalid',password:random()};
    const worker=await post('users',{...credentials,name:'QA '+role,role},201);
    const session=await post('auth/login',credentials);
    const headers={Authorization:'Bearer '+session.accessToken};
    await request('/api/products',{headers});
    await request('/api/users',{headers,status:403});
    await post('users/'+worker.id+'/archive',{},200,'PUT');
    await request('/api/products',{headers,status:401});
  }
  console.log('Cashier and waiter permissions and account deactivation OK');
  const session = await post('session/open',{},201);
  const product = products.find(p=>p.name==='Americano đá') || products[0];
  const order = await post('orders',{sessionId:session.id,lines:[{productId:product.id, quantity:2}]},201);
  const socket = io('https://127.0.0.1:'+tls.port, { autoConnect:false, transports:['websocket'],
    ca:tls.ca, reconnection:false, auth:{token}, extraHeaders:{Host:'pos.test',Origin:'https://pos.test'} });
  const abort = new AbortController();
  const timer = setTimeout(()=>abort.abort(),30000);
  socket.on('connect_error', error=>{ console.error('Socket failed:',error.message); abort.abort(); });
  const event = name => once(socket,name,{signal:abort.signal});
  try {
    const connected = event('connect');
    socket.connect();
    await connected;
    const [sent,[ticket]] = await Promise.all([post('orders/'+order.id+'/send-kitchen',{},200,'PUT'),event('new-order')]);
    assert.equal(sent.status,'SENT_TO_KITCHEN');
    assert.equal(ticket.orderId,order.id);
    const [paid,[notice]] = await Promise.all([post('orders/'+order.id+'/pay',{paymentMethod:'CASH'},200,'PUT'),event('order-paid')]);
    assert.equal(paid.status,'PAID');
    assert.equal(notice.orderId,order.id);
    assert.equal(Number(paid.total),Number(order.total));
    await post('orders/'+order.id+'/pay',{paymentMethod:'CASH'},409,'PUT');
  } finally { clearTimeout(timer); socket.close(); }
  assert.equal(count('Order'),1);
  console.log('First owner, cookie refresh, catalog 32/53/32, order, WebSocket and payment OK');
  return order.id;
}
async function loadTest() {
  const times = [], paths = ['session/current','orders','inventory/availability','kds/tickets','products'];
  const start = performance.now();
  await Promise.all(Array.from({length:10},async (_,n)=>{
    for(let i=0;i<20;i++) {
      const t=performance.now();
      const result=await get(paths[(i+n)%paths.length]);
      assert.ok(result && typeof result==='object');
      times.push(performance.now()-t);
    }
  }));
  times.sort((a,b)=>a-b);
  const elapsed=performance.now()-start;
  console.log('10 concurrent clients, '+times.length+' successful API reads in '+Math.round(elapsed)+' ms, p95 '+Math.ceil(times[189])+' ms');
}
function compareRestore() {
  const dump = db('pg_dump -U postgres -Fc --no-owner --no-privileges cafe_pos');
  db('pg_restore --exit-on-error --file=/dev/null',dump);
  db('createdb -U postgres -T template0 qa_restore');
  db('pg_restore -U postgres -d qa_restore --exit-on-error --single-transaction --no-owner --no-privileges',dump);
  function digest(name) {
    const text = db('pg_dump -U postgres --data-only -n public '+name).toString();
    const rows = [...text.matchAll(/^COPY (.+?) FROM stdin;\n([\s\S]*?)^\\\.$/gm)]
      .map(([,table,data])=>[table,data.split('\n').sort()]).sort();
    assert.ok(rows.length>30);
    return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  }
  assert.equal(digest('cafe_pos'),digest('qa_restore'));
  console.log('Verified pg_dump and restore, all public table rows matched');
}
async function verify() {
  console.log('Isolated deployment '+project);
  compose('config --quiet');
  compose('build backend frontend');
  compose(['run','--rm','--no-deps','-T','backend','node','-e',"require('./src/config/production').validateProductionEnv()"]);
  compose('up -d --wait db');
  compose('run --rm --no-deps migrate');
  compose('up -d --no-deps frontend');
  compose('run --rm --no-deps cert');
  compose('exec -T frontend sh /docker-entrypoint.d/40-poscoffee.sh');
  compose('exec -T frontend nginx -s reload');
  compose('up -d --wait backend frontend');
  for (const [service,root] of [['backend','/app'],['frontend','/usr/share/nginx/html']]) {
    const unsafe=compose(['exec','-T',service,'find',root,'-name','.env*','-o','-name','*.dump','-o','-name','.local-pos']).toString();
    assert.equal(unsafe,'');
  }
  tls = {hostname:'pos.test',port:published(443),lookup,
    ca:compose('exec -T frontend cat /etc/letsencrypt/live/pos.test/fullchain.pem')};
  await waitReady();
  const redirect = await fetch('http://127.0.0.1:'+published(80)+'/pos',{redirect:'manual'});
  assert.equal(redirect.status,308);
  assert.equal(redirect.headers.get('location'),'https://pos.test/pos');
  const index=(await request('/')).data;
  assert.ok(index.includes('/assets/'));
  for(const url of ['/pos','/service','/backend/inventory','/kitchen','/login','/signup']) {
    assert.equal((await request(url)).data,index);
  }
  assert.ok((await request('/intro/index.html')).data.includes('/landing/index.html'));
  assert.ok((await request('/landing/index.html')).data.includes('/login'));
  await request('/api/products',{status:401});
  const orderId=await checkout();
  await loadTest();
  compareRestore();
  compose('stop db');
  await request('/api/ready',{status:503});
  await get('health');
  console.log('Readiness 503 and liveness 200 with database offline');
  compose('up -d --wait db');
  compose('run --rm --no-deps migrate');
  compose('restart backend frontend');
  // Docker may reassign ephemeral host ports on restart.
  tls.port = published(443);
  await waitReady();
  assert.equal((await get('orders/'+orderId)).status,'PAID');
  console.log('Readiness during DB outage, migration retry and restart persistence OK');
}
process.exitCode = 1;
verify().then(()=>{ process.exitCode=0; }).catch(error=>{console.error(error.stack);}).finally(()=>{
  // Only this randomly named project and its anonymous test data are removed.
  compose('down --volumes');
});
