import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectDir = fileURLToPath(new URL('..', import.meta.url));
try {
  const envFile = await readFile(join(projectDir, '.env'), 'utf8');
  for (const line of envFile.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
} catch {}
const root = join(projectDir, 'public');
const port = Number(process.env.PORT || 8787);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
const database = process.env.CLICKHOUSE_DATABASE || 'ara54';
const chUrl = process.env.CLICKHOUSE_URL;
const mime = { '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.gif':'image/gif','.json':'application/json' };
const memory = [];

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}
function send(res, status, data, type='application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-store' });
  res.end(typeof data === 'string' ? data : JSON.stringify(data));
}
async function clickhouseInsert(event) {
  if (!chUrl) { memory.push(event); if (memory.length > 10000) memory.shift(); return; }
  const query = `INSERT INTO ${database}.rum_events FORMAT JSONEachRow`;
  const u = new URL(chUrl); u.searchParams.set('query', query);
  const auth = process.env.CLICKHOUSE_USER ? 'Basic ' + Buffer.from(`${process.env.CLICKHOUSE_USER}:${process.env.CLICKHOUSE_PASSWORD || ''}`).toString('base64') : '';
  const response = await fetch(u, { method:'POST', headers:{ 'Content-Type':'application/json', ...(auth ? {Authorization:auth}: {}) }, body: JSON.stringify(event)+'\n' });
  if (!response.ok) throw new Error(`ClickHouse insert failed: ${response.status}`);
}
async function bodyJson(req) {
  let raw=''; for await (const chunk of req) { raw += chunk; if (raw.length > 16384) throw new Error('payload too large'); }
  return JSON.parse(raw || '{}');
}
function cleanEvent(input, req) {
  const number = (x, max=1e7) => Number.isFinite(Number(x)) ? Math.min(max, Math.max(0, Number(x))) : 0;
  const str = (x, max=160) => typeof x === 'string' ? x.slice(0,max).replace(/[\r\n\0]/g,'') : '';
  const dimensions = input.dimensions || {};
  const countryHeader = process.env.GEO_COUNTRY_HEADER || 'cf-ipcountry';
  const regionHeader = process.env.GEO_REGION_HEADER || 'x-visitor-region';
  return {
    event_id: str(input.eventId, 64) || crypto.randomUUID(),
    project_id: str(input.projectId, 80),
    occurred_at: new Date(Number.isFinite(Number(input.timestamp)) && Number(input.timestamp) > 0 ? Number(input.timestamp) : Date.now()).toISOString().replace('T',' ').replace('Z',''),
    page_path: str(input.path, 512).split('?')[0].split('#')[0] || '/',
    event_type: ['pageview','vitals','leave'].includes(input.type) ? input.type : 'vitals',
    country: str(req.headers[countryHeader.toLowerCase()] || 'Unknown', 2).toUpperCase(),
    region: str(req.headers[regionHeader.toLowerCase()] || 'Unknown', 80),
    device: ['mobile','tablet','desktop'].includes(dimensions.device) ? dimensions.device : 'desktop',
    browser: str(dimensions.browser || 'other', 40),
    connection: str(dimensions.connection || 'unknown', 32),
    lcp_ms: number(input.metrics?.lcp), cls: number(input.metrics?.cls, 10), inp_ms: number(input.metrics?.inp),
    load_ms: number(input.metrics?.load), session_id: str(input.sessionId, 64),
    engaged_ms: number(input.engagedMs, 86400000), viewport: str(dimensions.viewport, 24),
    referrer_host: str(input.referrerHost, 160)
  };
}
async function dashboardData(url) {
  const project = url.searchParams.get('project') || 'demo-store';
  if (!chUrl) {
    const events = memory.filter(e => e.project_id === project);
    const views=events.filter(e=>e.event_type==='pageview');
    const leaves=events.filter(e=>e.event_type==='leave'&&e.engaged_ms<10000);
    const ordered=[...events].map(e=>e.load_ms).filter(Boolean).sort((a,b)=>a-b);
    return { source:'memory', events:events.length, visits:views.length, p75_load:ordered[Math.floor(ordered.length*.75)]||null, quick_leave_pct:views.length?Math.round(leaves.length/views.length*1000)/10:null, note:'Configure ClickHouse to persist incoming events.' };
  }
  const q = `SELECT count() events, round(quantile(0.75)(load_ms)) p75_load, round(quantile(0.75)(lcp_ms)) p75_lcp, round(avg(cls),3) avg_cls, countIf(event_type='leave' AND engaged_ms<10000) quick_leaves, countIf(event_type='pageview') pageviews, round(100*countIf(event_type='leave' AND engaged_ms<10000)/nullIf(countIf(event_type='pageview'),0),1) quick_leave_pct FROM ${database}.rum_events WHERE project_id={project:String} AND occurred_at >= now()-INTERVAL 7 DAY FORMAT JSON`;
  const u = new URL(chUrl); u.searchParams.set('query', q); u.searchParams.set('param_project', project);
  const auth = process.env.CLICKHOUSE_USER ? 'Basic '+Buffer.from(`${process.env.CLICKHOUSE_USER}:${process.env.CLICKHOUSE_PASSWORD||''}`).toString('base64') : '';
  const r = await fetch(u,{headers:auth?{Authorization:auth}:{}}); if(!r.ok) throw new Error('ClickHouse query failed');
  const data=await r.json(); return { source:'clickhouse', ...(data.data?.[0]||{}) };
}
const server = http.createServer(async (req,res) => {
  cors(req,res);
  if (req.method==='OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname==='/v1/collect' && req.method==='POST') {
      const payload = await bodyJson(req);
      const events = Array.isArray(payload.events) ? payload.events.slice(0,20) : [payload];
      for (const item of events) { const event=cleanEvent(item,req); if (!event.project_id) continue; await clickhouseInsert(event); }
      return send(res,204,'');
    }
    if (url.pathname==='/api/health') return send(res,200,{ok:true,storage:chUrl?'clickhouse':'memory',time:new Date().toISOString()});
    if (url.pathname==='/api/summary') return send(res,200,await dashboardData(url));
    if (url.pathname.startsWith('/api/')) return send(res,404,{error:'not_found'});
    const safePath = normalize(decodeURIComponent(url.pathname)).replace(/^([.][.][/\\])+/, '');
    let path = join(root, safePath === '/' ? 'index.html' : safePath);
    if (!path.startsWith(root)) return send(res,403,{error:'forbidden'});
    try { await stat(path); } catch { path=join(root,'index.html'); }
    const contents=await readFile(path); res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream','X-Content-Type-Options':'nosniff'}); res.end(contents);
  } catch (error) { send(res, error.message==='payload too large'?413:400,{error:'request_failed'}); }
});
server.listen(port,()=>console.log(`ARA 54 listening on http://localhost:${port}`));
