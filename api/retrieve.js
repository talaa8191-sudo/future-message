const db=require('../lib/db');
module.exports=async(req,res)=>{
  if(req.method!=='POST') return res.status(405).json({error:'method'});
  if(!db.rateLimit(req,30)) return res.status(429).json({error:'محاولات كثيرة'});
  const r=await db.retrieve(String(req.body?.code||''));
  if(!r) return res.status(404).json({error:'الرمز غير صحيح'});
  res.json(r);
};
