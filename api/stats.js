const db=require('../lib/db'); const {guard}=require('../lib/http');
module.exports=async(req,res)=>{ if(!guard(req,res,['GET']))return;
  try{res.json(await db.stats());}catch(e){console.error('stats error:',e&&e.message);res.status(500).json({error:'خطأ'});} };
