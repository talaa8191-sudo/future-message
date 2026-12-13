// Shared API guard: security headers, method + JSON body validation.
function guard(req,res,methods){
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  if(!methods.includes(req.method)){ res.setHeader('Allow',methods.join(',')); res.status(405).json({error:'method'}); return false; }
  if(req.method==='POST'){
    const ct=String(req.headers['content-type']||'');
    if(!ct.includes('application/json')){ res.status(415).json({error:'content-type'}); return false; }
    if(!req.body || typeof req.body!=='object' || Array.isArray(req.body)){ res.status(400).json({error:'bad body'}); return false; }
    if(JSON.stringify(req.body).length>8192){ res.status(413).json({error:'too large'}); return false; }
  }
  return true;
}
module.exports={guard};
