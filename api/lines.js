const db=require('../lib/db');
module.exports=async(req,res)=>{
  try{
    if(req.method==='GET') return res.json({lines:await db.getLines(req.query.id)});
    if(req.method==='POST'){
      if(!db.rateLimit(req,30)) return res.status(429).json({error:'أسطر كثيرة، انتظر شوي'});
      const body=db.clean(req.body?.body,200);
      if(body.length<2) return res.status(400).json({error:'اكتب سطراً'});
      const r=await db.addLine(req.body?.message_id,body);
      return res.status(r.error?400:201).json(r);
    }
    res.status(405).json({error:'method'});
  }catch(e){ console.error(e); res.status(500).json({error:'خطأ بالخادم'}); }
};
