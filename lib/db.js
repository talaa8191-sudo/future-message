const crypto = require('crypto');
// Neon/Postgres via DATABASE_URL; in-memory fallback for local demo (data resets).
let pool = null, ready = null;
const mem = global.__fm || (global.__fm = { messages: [], lines: [] });
function hash(s){ return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function id(){ return crypto.randomUUID(); }
async function db(){
  if(!process.env.DATABASE_URL) return null;
  if(!pool){ const { Pool } = require('pg'); pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 }); }
  if(!ready) ready = pool.query(`CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, body TEXT NOT NULL, mode TEXT NOT NULL, deliver_at TIMESTAMPTZ NOT NULL, code_hash TEXT NOT NULL, hidden BOOLEAN DEFAULT FALSE, reports INT DEFAULT 0, created_at TIMESTAMPTZ DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, message_id TEXT REFERENCES messages(id), body TEXT NOT NULL, hidden BOOLEAN DEFAULT FALSE, reports INT DEFAULT 0, created_at TIMESTAMPTZ DEFAULT NOW());
    CREATE INDEX IF NOT EXISTS idx_msg_deliver ON messages(deliver_at) WHERE hidden=FALSE;
    CREATE INDEX IF NOT EXISTS idx_lines_msg ON lines(message_id) WHERE hidden=FALSE;`);
  await ready; return pool;
}
// Rate limit: per-IP sliding window (best-effort on serverless; use Upstash for strict global limits)
const hits = global.__fmHits || (global.__fmHits = new Map());
function rateLimit(req, limit=20, windowMs=3600e3){
  const ip = (req.headers['x-forwarded-for']||'local').split(',')[0].trim();
  const now = Date.now(); const arr = (hits.get(ip)||[]).filter(t=>now-t<windowMs);
  if(arr.length>=limit) return false; arr.push(now); hits.set(ip,arr); return true;
}
function clean(s,max){ return String(s||'').trim().slice(0,max); }
async function createMessage(body, mode, days){
  const code = crypto.randomBytes(6).toString('hex').toUpperCase();
  const m = { id:id(), body, mode, deliver_at:new Date(Date.now()+days*86400e3).toISOString(), code_hash:hash(code), hidden:false, reports:0, created_at:new Date().toISOString() };
  const p = await db();
  if(p) await p.query('INSERT INTO messages(id,body,mode,deliver_at,code_hash) VALUES($1,$2,$3,$4,$5)',[m.id,m.body,m.mode,m.deliver_at,m.code_hash]);
  else mem.messages.push(m);
  return { id:m.id, code, deliver_at:m.deliver_at };
}
async function listMessages(){
  const p = await db(); const now = new Date().toISOString();
  let rows;
  if(p){ rows = (await p.query(`SELECT m.id,m.body,m.mode,m.deliver_at,m.created_at,(SELECT COUNT(*)::int FROM lines l WHERE l.message_id=m.id AND l.hidden=FALSE) lines_count FROM messages m WHERE m.hidden=FALSE ORDER BY m.created_at DESC LIMIT 100`)).rows; }
  else rows = mem.messages.filter(m=>!m.hidden).slice(-100).reverse().map(m=>({...m, lines_count: mem.lines.filter(l=>l.message_id===m.id&&!l.hidden).length}));
  const transit = rows.filter(m=>new Date(m.deliver_at)>new Date(now)).map(m=>({id:m.id,mode:m.mode,deliver_at:m.deliver_at,created_at:m.created_at,lines_count:m.lines_count, preview: m.mode==='open'? m.body.slice(0,140):null}));
  const delivered = rows.filter(m=>new Date(m.deliver_at)<=new Date(now)).map(m=>({id:m.id,mode:m.mode,deliver_at:m.deliver_at,lines_count:m.lines_count, body:m.body}));
  return { transit, delivered };
}
async function addLine(messageId, body){
  const p = await db();
  let msg;
  if(p) msg = (await p.query('SELECT * FROM messages WHERE id=$1 AND hidden=FALSE',[messageId])).rows[0];
  else msg = mem.messages.find(m=>m.id===messageId&&!m.hidden);
  if(!msg) return {error:'الرسالة غير موجودة'};
  if(msg.mode!=='open') return {error:'هذه الرسالة مختومة'};
  if(new Date(msg.deliver_at)<=new Date()) return {error:'وصلت الرسالة، انتهت الرحلة'};
  const l={id:id(),message_id:messageId,body,hidden:false,reports:0,created_at:new Date().toISOString()};
  if(p) await p.query('INSERT INTO lines(id,message_id,body) VALUES($1,$2,$3)',[l.id,l.message_id,l.body]); else mem.lines.push(l);
  return {ok:true};
}
async function getLines(messageId){
  const p=await db();
  if(p) return (await p.query('SELECT id,body,created_at FROM lines WHERE message_id=$1 AND hidden=FALSE ORDER BY created_at',[messageId])).rows;
  return mem.lines.filter(l=>l.message_id===messageId&&!l.hidden);
}
async function retrieve(code){
  const p=await db(); let msg;
  if(p) msg=(await p.query('SELECT * FROM messages WHERE code_hash=$1',[hash(code.trim().toUpperCase())])).rows[0];
  else msg=mem.messages.find(m=>m.code_hash===hash(code.trim().toUpperCase()));
  if(!msg) return null;
  const arrived = new Date(msg.deliver_at)<=new Date();
  return { id:msg.id, mode:msg.mode, deliver_at:msg.deliver_at, arrived, body: arrived?msg.body:null, lines: arrived?await getLines(msg.id):[], lines_count:(await getLines(msg.id)).length };
}
async function report(kind, targetId){
  const p=await db(); const table = kind==='line'?'lines':'messages';
  if(p){ const r=await p.query(`UPDATE ${table} SET reports=reports+1, hidden=(reports+1>=3) WHERE id=$1 RETURNING hidden`,[targetId]); return r.rows[0]||null; }
  const arr = kind==='line'?mem.lines:mem.messages; const o=arr.find(x=>x.id===targetId); if(!o) return null; o.reports++; if(o.reports>=3)o.hidden=true; return {hidden:o.hidden};
}
async function stats(){
  const p=await db();
  if(p){ const r=(await p.query(`SELECT (SELECT COUNT(*)::int FROM messages WHERE hidden=FALSE) total,(SELECT COUNT(*)::int FROM messages WHERE hidden=FALSE AND deliver_at>NOW()) transit,(SELECT COUNT(*)::int FROM messages WHERE hidden=FALSE AND deliver_at<=NOW()) delivered,(SELECT COUNT(*)::int FROM lines WHERE hidden=FALSE) lines`)).rows[0]; return r; }
  const now=new Date(); return { total:mem.messages.filter(m=>!m.hidden).length, transit:mem.messages.filter(m=>!m.hidden&&new Date(m.deliver_at)>now).length, delivered:mem.messages.filter(m=>!m.hidden&&new Date(m.deliver_at)<=now).length, lines:mem.lines.filter(l=>!l.hidden).length };
}
module.exports={createMessage,listMessages,addLine,getLines,retrieve,report,stats,rateLimit,clean};
