const db=require('../lib/db');
module.exports=async(req,res)=>{
  if(req.method!=='POST') return res.status(405).json({error:'method'});
  if(!db.rateLimit(req,30)) return res.status(429).json({error:'بلاغات كثيرة'});
  const r=await db.report(req.body?.kind==='line'?'line':'message',String(req.body?.id||''));
  if(!r) return res.status(404).json({error:'غير موجود'});
  res.json({ok:true,hidden:r.hidden});
};
