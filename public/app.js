'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(u,o){const r=await fetch(u,o);const d=await r.json();if(!r.ok)throw new Error(d.error||'خطأ');return d}
const post=(u,b)=>api(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
// Anonymous unique-visitor id: random, kept only in this browser's
// localStorage; the server stores just its hash. No IP, no tracking.
function visitorId(){
 let v=localStorage.getItem('fm-visitor');
 if(!v||!/^[0-9a-f-]{36}$/i.test(v)){
  v=(crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16)}));
  localStorage.setItem('fm-visitor',v);
 }
 return v;
}
async function pingVisit(){
 if(sessionStorage.getItem('fm-visited'))return;
 try{await post('/api/visit',{visitor_id:visitorId()});sessionStorage.setItem('fm-visited','1');}catch(e){}
}
async function load(){
 const s=await api('/api/stats');
 $('st-users').textContent=Number(s.users)||0;
 $('st-total').textContent=Number(s.total)||0;
 $('st-transit').textContent=Number(s.transit)||0;
 $('st-delivered').textContent=Number(s.delivered)||0;
 $('st-lines').textContent=Number(s.lines)||0;
 const d=await api('/api/messages');
 $('transit').innerHTML=d.transit.length?d.transit.map(m=>`<div class="msg"><div>${m.preview?esc(m.preview):'🔒 رسالة مختومة'}</div><div class="meta">تصل ${new Date(m.deliver_at).toLocaleDateString('ar')} · ${Number(m.lines_count)||0} سطر</div>${m.mode==='open'?`<div class="row"><input id="l-${esc(m.id)}" maxlength="200" placeholder="أضف سطرك كغريب…"><button class="ghost" data-act="line" data-id="${esc(m.id)}">أضف</button></div>`:''}<button class="ghost" data-act="report" data-id="${esc(m.id)}">إبلاغ</button></div>`).join(''):'لا رسائل في الطريق بعد، كن أول من يرسل.';
 $('delivered').innerHTML=d.delivered.length?d.delivered.map(m=>`<div class="msg">${m.body?esc(m.body):'🔒 رسالة مختومة وصلت، تنفتح برمزها فقط'}<div class="meta">${Number(m.lines_count)||0} سطر من الغرباء</div></div>`).join(''):'لا شيء وصل بعد.';
}
async function send(){try{const r=await post('/api/messages',{body:$('body').value,days:+$('days').value,mode:$('mode').value});
 localStorage.setItem('fm-code',r.code);
 $('sent').innerHTML=`<p>انطلقت! تصل ${new Date(r.deliver_at).toLocaleDateString('ar')}. رمزك السري (احفظه، ما يظهر مرة ثانية):</p><div class="code">${esc(r.code)}</div>`;
 $('body').value='';load();}catch(e){alert(e.message)}}
async function open_(){try{const r=await post('/api/retrieve',{code:$('code').value});
 $('opened').innerHTML=r.arrived?`<div class="msg">${esc(r.body)}${r.lines.map(l=>`<div class="meta">✍️ ${esc(l.body)}</div>`).join('')}</div>`
  :`<p>لسا في الطريق… تصل ${new Date(r.deliver_at).toLocaleDateString('ar')}، وجمعت ${Number(r.lines_count)||0} سطر حتى الآن.</p>`;}catch(e){alert(e.message)}}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button'); if(!b)return;
 try{
  if(b.id==='send')await send();
  else if(b.id==='open')await open_();
  else if(b.dataset.act==='line'){await post('/api/lines',{message_id:b.dataset.id,body:$('l-'+b.dataset.id).value});load();}
  else if(b.dataset.act==='report'){await post('/api/report',{kind:'message',id:b.dataset.id});load();}
 }catch(err){alert(err.message)}
});
if(localStorage.getItem('fm-code'))$('code').value=localStorage.getItem('fm-code');
pingVisit().then(()=>load().catch(()=>{}));
setInterval(()=>load().catch(()=>{}),30000);
