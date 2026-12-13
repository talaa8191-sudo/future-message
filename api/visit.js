const db=require('../lib/db'); const {guard}=require('../lib/http');
// Registers an anonymous visitor (random id from localStorage, hashed
// server-side; no IP or user-agent stored) so the header can show a real
// unique-user count. Idempotent: repeat visits change nothing.
module.exports=async(req,res)=>{
  if(!guard(req,res,['POST']))return;
  try{
    if(!db.rateLimit(req,'visit',30)) return res.status(429).json({error:'طلبات كثيرة'});
    const r=await db.registerVisitor(req.body.visitor_id);
    if(!r) return res.status(400).json({error:'معرّف غير صالح'});
    return res.json(r);
  }catch(e){ console.error(e); res.status(500).json({error:'خطأ بالخادم'}); }
};
