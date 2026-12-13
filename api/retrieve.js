const db=require('../lib/db'); const {guard}=require('../lib/http');
module.exports=async(req,res)=>{
  if(!guard(req,res,['POST']))return;
  if(!db.rateLimit(req,'retrieve',10)) return res.status(429).json({error:'محاولات كثيرة، انتظر شوي'});
  try{ const r=await db.retrieve(String(req.body.code||''));
    if(!r) return res.status(404).json({error:'الرمز غير صحيح'});
    res.json(r);
  }catch(e){ console.error(e); res.status(500).json({error:'خطأ بالخادم'}); }
};
