const db=require('../lib/db'); const {guard}=require('../lib/http');
module.exports=async(req,res)=>{
  if(!guard(req,res,['GET','POST']))return;
  try{
    if(req.method==='GET') return res.json(await db.listMessages());
    if(!db.rateLimit(req,'messages',5)) return res.status(429).json({error:'رسائل كثيرة، انتظر شوي'});
    const body=db.clean(req.body.body,1000);
    const mode=req.body.mode==='sealed'?'sealed':'open';
    const days=[1,7,30,90,365].includes(+req.body.days)?+req.body.days:30;
    if(body.length<3) return res.status(400).json({error:'اكتب رسالة أطول'});
    if(db.looksSpam(body)) return res.status(400).json({error:'الرسالة تشبه السبام'});
    return res.status(201).json(await db.createMessage(body,mode,days));
  }catch(e){ console.error(e); res.status(500).json({error:'خطأ بالخادم'}); }
};
