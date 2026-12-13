// Local dev server (Vercel uses api/ functions + public/ static)
const http=require('http'),fs=require('fs'),path=require('path');
const routes={'/api/messages':require('./api/messages'),'/api/lines':require('./api/lines'),'/api/retrieve':require('./api/retrieve'),'/api/report':require('./api/report'),'/api/stats':require('./api/stats'),'/api/visit':require('./api/visit')};
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
const PUB=path.join(__dirname,'public');
http.createServer((req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  const u=new URL(req.url,'http://x'); req.query=Object.fromEntries(u.searchParams);
  req.headers['x-forwarded-for']=req.socket.remoteAddress||'local';
  res.json=o=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(o));};
  res.status=c=>{res.statusCode=c;return res;};
  if(routes[u.pathname]){
    let b='',size=0;
    req.on('data',c=>{size+=c.length; if(size>16384){res.statusCode=413;res.end('{"error":"too large"}');req.destroy();return;} b+=c;});
    req.on('end',()=>{ if(res.writableEnded)return;
      try{req.body=b?JSON.parse(b):{};}catch{req.body=null;}
      routes[u.pathname](req,res); });
    return;
  }
  if(req.method!=='GET'){res.statusCode=405;return res.end('method');}
  const rel=u.pathname==='/'?'index.html':decodeURIComponent(u.pathname).replace(/^\/+/,'');
  const f=path.resolve(PUB,rel);
  if(!f.startsWith(PUB+path.sep)||!MIME[path.extname(f)]||!fs.existsSync(f)||!fs.statSync(f).isFile()){
    res.statusCode=404;return res.end('not found');
  }
  res.setHeader('Content-Type',MIME[path.extname(f)]);
  res.end(fs.readFileSync(f));
}).listen(process.env.PORT||3000,'127.0.0.1',()=>console.log('http://localhost:'+(process.env.PORT||3000)));
