const crypto = require('crypto');
// Neon/Postgres via DATABASE_URL; in-memory fallback for local demo (data resets).
let pool = null, ready = null;
const mem = global.__fm || (global.__fm = { messages: [], lines: [], reports: new Set(), visitors: new Set() });
if (!mem.reports) mem.reports = new Set();
if (!mem.visitors) mem.visitors = new Set();
const PEPPER = process.env.CODE_PEPPER || '';
function normalizeCode(s){ return String(s||'').replace(/[^a-zA-Z0-9]/g,'').toUpperCase(); }
function hashCode(code){
  const c = normalizeCode(code);
  return PEPPER ? crypto.createHmac('sha256', PEPPER).update(c).digest('hex')
                : crypto.createHash('sha256').update(c).digest('hex');
}
function legacyHash(code){ return crypto.createHash('sha256').update(normalizeCode(code)).digest('hex'); }
function id(){ return crypto.randomUUID(); }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(s){ return UUID_RE.test(String(s||'')); }
async function db(){
  if(!process.env.DATABASE_URL) return null;
  if(!pool){ const { Pool } = require('pg'); pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: true }, max: 3,
    statement_timeout: 5000, query_timeout: 5000,
    idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000 });
    pool.on('error', e => console.error('pg pool error:', e && e.message)); }
  if(!ready) ready = pool.query(`
    CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, body TEXT NOT NULL, mode TEXT NOT NULL, deliver_at TIMESTAMPTZ NOT NULL, code_hash TEXT NOT NULL, hidden BOOLEAN DEFAULT FALSE, reports INT DEFAULT 0, created_at TIMESTAMPTZ DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, message_id TEXT REFERENCES messages(id), body TEXT NOT NULL, hidden BOOLEAN DEFAULT FALSE, reports INT DEFAULT 0, created_at TIMESTAMPTZ DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS abuse_reports(kind TEXT NOT NULL, target_id TEXT NOT NULL, reporter_hash TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(), PRIMARY KEY(kind,target_id,reporter_hash));
    CREATE TABLE IF NOT EXISTS visitors(visitor_hash TEXT PRIMARY KEY, first_seen TIMESTAMPTZ DEFAULT NOW());
    CREATE INDEX IF NOT EXISTS idx_msg_deliver ON messages(deliver_at) WHERE hidden=FALSE;
    CREATE INDEX IF NOT EXISTS idx_lines_msg ON lines(message_id) WHERE hidden=FALSE;`)
    // A failed cold-start DDL (e.g. concurrent CREATE TABLE race) must not
    // poison this instance forever: clear the cached promise so the next
    // request retries instead of re-throwing the same rejection.
    .catch(e => { ready = null; throw e; });
  await ready; return pool;
}
// Per-IP + per-endpoint sliding window: hourly cap plus per-minute burst cap.
// Best-effort on serverless (per instance); platform firewall for strict global limits.
const hits = global.__fmHits || (global.__fmHits = new Map());
function clientIp(req){
  const xff = String(req.headers['x-forwarded-for'] || '');
  return (xff.split(',')[0] || req.headers['x-real-ip'] || 'local').trim().slice(0,64);
}
function rateLimit(req, bucket, limit){
  const key = bucket + ':' + clientIp(req);
  const now = Date.now();
  const arr = (hits.get(key) || []).filter(t => now - t < 3600e3);
  const burst = arr.filter(t => now - t < 60e3).length;
  if (arr.length >= limit || burst >= Math.max(3, Math.ceil(limit/3))) { hits.set(key, arr); return false; }
  arr.push(now); hits.set(key, arr);
  if (hits.size > 10000) hits.clear();
  return true;
}
// Strip control/bidi-override/zero-width chars (spoofing), cap length, strings only.
function clean(s, max){
  if (typeof s !== 'string') return '';
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g,'')
          .trim().slice(0, max);
}
function looksSpam(s){
  const urls = (s.match(/https?:\/\/|www\./gi) || []).length;
  return urls > 2 || /(.)\1{30,}/.test(s);
}
async function createMessage(body, mode, days){
  // 80-bit secret code (20 hex chars grouped); only its hash is stored
  // (HMAC-SHA256 when CODE_PEPPER is set). Brute force is infeasible.
  const raw = crypto.randomBytes(10).toString('hex').toUpperCase();
  const code = raw.match(/.{4}/g).join('-');
  const m = { id:id(), body, mode, deliver_at:new Date(Date.now()+days*86400e3).toISOString(),
              code_hash:hashCode(raw), hidden:false, reports:0, created_at:new Date().toISOString() };
  const p = await db();
  if(p) await p.query('INSERT INTO messages(id,body,mode,deliver_at,code_hash) VALUES($1,$2,$3,$4,$5)',[m.id,m.body,m.mode,m.deliver_at,m.code_hash]);
  else mem.messages.push(m);
  return { id:m.id, code, deliver_at:m.deliver_at };
}
async function listMessages(){
  const p = await db(); const now = Date.now();
  let rows;
  if(p){ rows = (await p.query(`SELECT m.id,m.body,m.mode,m.deliver_at,m.created_at,(SELECT COUNT(*)::int FROM lines l WHERE l.message_id=m.id AND l.hidden=FALSE) lines_count FROM messages m WHERE m.hidden=FALSE ORDER BY m.created_at DESC LIMIT 100`)).rows; }
  else rows = mem.messages.filter(m=>!m.hidden).slice(-100).reverse().map(m=>({...m, lines_count: mem.lines.filter(l=>l.message_id===m.id&&!l.hidden).length}));
  const transit = rows.filter(m=>new Date(m.deliver_at)>now).map(m=>({id:m.id,mode:m.mode,deliver_at:m.deliver_at,created_at:m.created_at,lines_count:m.lines_count, preview: m.mode==='open'? m.body.slice(0,140):null}));
  // Sealed bodies are NEVER listed, even after delivery — only the code opens them.
  const delivered = rows.filter(m=>new Date(m.deliver_at)<=now).map(m=>({id:m.id,mode:m.mode,deliver_at:m.deliver_at,lines_count:m.lines_count, body: m.mode==='open'? m.body : null}));
  return { transit, delivered };
}
async function addLine(messageId, body){
  if(!isUuid(messageId)) return {error:'الرسالة غير موجودة'};
  const p = await db(); let msg;
  if(p) msg = (await p.query('SELECT id,mode,deliver_at,(SELECT COUNT(*)::int FROM lines WHERE message_id=messages.id AND hidden=FALSE) AS n FROM messages WHERE id=$1 AND hidden=FALSE',[messageId])).rows[0];
  else { const m = mem.messages.find(x=>x.id===messageId&&!x.hidden); msg = m && {...m, n: mem.lines.filter(l=>l.message_id===m.id&&!l.hidden).length}; }
  if(!msg) return {error:'الرسالة غير موجودة'};
  if(msg.mode!=='open') return {error:'هذه الرسالة مختومة'};
  if(new Date(msg.deliver_at)<=new Date()) return {error:'وصلت الرسالة، انتهت الرحلة'};
  if(msg.n>=100) return {error:'اكتملت أسطر هذه الرسالة'};
  const l={id:id(),message_id:messageId,body,hidden:false,reports:0,created_at:new Date().toISOString()};
  if(p) await p.query('INSERT INTO lines(id,message_id,body) VALUES($1,$2,$3)',[l.id,l.message_id,l.body]); else mem.lines.push(l);
  return {ok:true};
}
async function getLines(messageId){
  const p=await db();
  if(p) return (await p.query('SELECT id,body,created_at FROM lines WHERE message_id=$1 AND hidden=FALSE ORDER BY created_at LIMIT 100',[messageId])).rows;
  return mem.lines.filter(l=>l.message_id===messageId&&!l.hidden).slice(0,100);
}
// Public lines: only open messages that already arrived; no early/sealed leak.
async function getPublicLines(messageId){
  if(!isUuid(messageId)) return null;
  const p=await db(); let msg;
  if(p) msg=(await p.query('SELECT mode,deliver_at FROM messages WHERE id=$1 AND hidden=FALSE',[messageId])).rows[0];
  else msg=mem.messages.find(m=>m.id===messageId&&!m.hidden);
  if(!msg || msg.mode!=='open' || new Date(msg.deliver_at)>new Date()) return null;
  return getLines(messageId);
}
async function retrieve(code){
  const c = normalizeCode(code);
  if(c.length<12 || c.length>32) return null;
  const p=await db(); let msg;
  const hashes = [...new Set([hashCode(c), legacyHash(c)])];
  if(p) msg=(await p.query('SELECT * FROM messages WHERE code_hash = ANY($1)',[hashes])).rows[0];
  else msg=mem.messages.find(m=>hashes.includes(m.code_hash));
  if(!msg || msg.hidden) return null;
  const arrived = new Date(msg.deliver_at)<=new Date();
  const lines = await getLines(msg.id);
  return { id:msg.id, mode:msg.mode, deliver_at:msg.deliver_at, arrived,
           body: arrived?msg.body:null, lines: arrived?lines:[], lines_count: lines.length };
}
// One report per reporter per target (hashed IP only); 3 distinct reporters hide it.
async function report(kind, targetId, req){
  if(!isUuid(targetId)) return null;
  const reporter = crypto.createHash('sha256').update(clientIp(req)+':'+(PEPPER||'future-message')).digest('hex');
  const p=await db(); const table = kind==='line'?'lines':'messages';
  if(p){
    const ins = await p.query('INSERT INTO abuse_reports(kind,target_id,reporter_hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1',[kind,targetId,reporter]);
    if(!ins.rows.length){ const cur=await p.query(`SELECT hidden FROM ${table} WHERE id=$1`,[targetId]); return cur.rows[0]||null; }
    const r=await p.query(`UPDATE ${table} SET reports=reports+1, hidden=(reports+1>=3) WHERE id=$1 RETURNING hidden`,[targetId]);
    return r.rows[0]||null;
  }
  const arr = kind==='line'?mem.lines:mem.messages; const o=arr.find(x=>x.id===targetId); if(!o) return null;
  const key = kind+':'+targetId+':'+reporter;
  if(!mem.reports.has(key)){ mem.reports.add(key); o.reports++; if(o.reports>=3)o.hidden=true; }
  return {hidden:o.hidden};
}
// Anonymous unique-visitor count: the browser keeps a random UUID in
// localStorage; only its salted hash is stored (no IP, no user-agent,
// no timestamps beyond first_seen, no cross-site tracking). Clearing
// site data counts as a new visitor — that is the honest limit.
async function registerVisitor(rawId){
  if(!isUuid(rawId)) return null;
  const hash = PEPPER
    ? crypto.createHmac('sha256', PEPPER).update('visitor:'+String(rawId).toLowerCase()).digest('hex')
    : crypto.createHash('sha256').update('future-message-visitor:'+String(rawId).toLowerCase()).digest('hex');
  const p=await db();
  if(p) await p.query('INSERT INTO visitors(visitor_hash) VALUES($1) ON CONFLICT DO NOTHING',[hash]);
  else mem.visitors.add(hash);
  return { ok:true };
}
async function stats(){
  const p=await db();
  if(p){ return (await p.query(`SELECT (SELECT COUNT(*)::int FROM visitors) users,(SELECT COUNT(*)::int FROM messages WHERE hidden=FALSE) total,(SELECT COUNT(*)::int FROM messages WHERE hidden=FALSE AND deliver_at>NOW()) transit,(SELECT COUNT(*)::int FROM messages WHERE hidden=FALSE AND deliver_at<=NOW()) delivered,(SELECT COUNT(*)::int FROM lines WHERE hidden=FALSE) lines`)).rows[0]; }
  const now=new Date(); return { users:mem.visitors.size, total:mem.messages.filter(m=>!m.hidden).length, transit:mem.messages.filter(m=>!m.hidden&&new Date(m.deliver_at)>now).length, delivered:mem.messages.filter(m=>!m.hidden&&new Date(m.deliver_at)<=now).length, lines:mem.lines.filter(l=>!l.hidden).length };
}
module.exports={createMessage,listMessages,addLine,getLines,getPublicLines,retrieve,report,stats,registerVisitor,rateLimit,clean,looksSpam,isUuid};
