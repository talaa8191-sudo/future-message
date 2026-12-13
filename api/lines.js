const db=require('../lib/db'); const {guard}=require('../lib/http');
module.exports=async(req,res)=>{
  if(!guard(req,res,['GET','POST']))return;
  try{
    if(req.method==='GET'){ const lines=await db.getPublicLines(req.query.id);
      if(!lines) return res.status(404).json({error:'غير متاح'}); return res.json({lines}); }
    if(!db.rateLimit(req,'lines',15)) return res.status(429).json({error:'أسطر كثيرة، انتظر شوي'});
    const body=db.clean(req.body.body,200);
    if(body.length<2) return res.status(400).json({error:'اكتب سطراً'});
    if(db.looksSpam(body)) return res.status(400).json({error:'السطر يشبه السبام'});
    const r=await db.addLine(req.body.message_id,body);
    return res.status(r.error?400:201).json(r);
  }catch(e){ console.error(e); res.status(500).json({error:'خطأ بالخادم'}); }
};
