const db=require('../lib/db');
module.exports=async(req,res)=>{ try{res.json(await db.stats());}catch(e){res.status(500).json({error:'خطأ'});} };
