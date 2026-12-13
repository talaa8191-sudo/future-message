// Local dev server (Vercel uses api/ functions + public/ static)
const http=require('http'),fs=require('fs'),path=require('path');
const routes={'/api/messages':require('./api/messages'),'/api/lines':require('./api/lines'),'/api/retrieve':require('./api/retrieve'),'/api/report':require('./api/report'),'/api/stats':require('./api/stats')};
http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x'); req.query=Object.fromEntries(u.searchParams);
  res.json=o=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(o));};
  res.status=c=>{res.statusCode=c;return res;};
  if(routes[u.pathname]){ let b=''; req.on('data',c=>b+=c); req.on('end',()=>{try{req.body=b?JSON.parse(b):{};}catch{req.body={};} routes[u.pathname](req,res);}); return; }
  const f=path.join(__dirname,'public',u.pathname==='/'?'index.html':u.pathname);
  if(fs.existsSync(f)&&fs.statSync(f).isFile()){res.setHeader('Content-Type',f.endsWith('.html')?'text/html; charset=utf-8':'text/plain');return res.end(fs.readFileSync(f));}
  res.statusCode=404;res.end('not found');
}).listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
