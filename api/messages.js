const db=require('../lib/db');
module.exports=async(req,res)=>{
  try{
    if(req.method==='GET'){ return res.json(await db.listMessages()); }
    if(req.method==='POST'){
      if(!db.rateLimit(req,10)) return res.status(429).json({error:'رسائل كثيرة، انتظر شوي'});
      const body=db.clean(req.body?.body,1000); const mode=req.body?.mode==='sealed'?'sealed':'open';
      const days=Math.min(365,Math.max(1,parseInt(req.body?.days)||30));
      if(body.length<3) return res.status(400).json({error:'اكتب رسالة أطول'});
      return res.status(201).json(await db.createMessage(body,mode,days));
    }
    res.status(405).json({error:'method'});
  }catch(e){ console.error(e); res.status(500).json({error:'خطأ بالخادم'}); }
};
