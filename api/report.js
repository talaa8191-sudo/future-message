const db=require('../lib/db'); const {guard}=require('../lib/http');
module.exports=async(req,res)=>{
  if(!guard(req,res,['POST']))return;
  if(!db.rateLimit(req,'report',20)) return res.status(429).json({error:'بلاغات كثيرة'});
  try{ const r=await db.report(req.body.kind==='line'?'line':'message',String(req.body.id||''),req);
    if(!r) return res.status(404).json({error:'غير موجود'});
    res.json({ok:true,hidden:r.hidden});
  }catch(e){ console.error(e); res.status(500).json({error:'خطأ بالخادم'}); }
};
