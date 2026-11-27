// API KCD Fashion : Cloudflare Pages Functions + D1 (binding "DB"), variable secrète ADMIN_PASSWORD
const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
const enc=new TextEncoder(),hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function mac(key,msg){const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(msg)))}
const same=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
async function authed(req,env){const[e,s]=(req.headers.get('authorization')||'').replace('Bearer ','').split('.');return !!(e&&s&&+e>Date.now()&&same(await mac(env.ADMIN_PASSWORD,'t'+e),s))}
const STAT=['En attente','Confirmée','En livraison','Livrée','Annulée'],str=(v,n)=>String(v??'').slice(0,n);
async function getCat(db){const r=await db.prepare("SELECT v FROM kv WHERE k='catalogue'").first();return r?JSON.parse(r.v):{products:[]}}
const putCat=(db,c)=>db.prepare("INSERT INTO kv(k,v) VALUES('catalogue',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(JSON.stringify(c)).run();
async function stock(db,items,sign){const c=await getCat(db);items.forEach(x=>{const p=c.products.find(p=>p.id===x.pid);if(p)p.stock=Math.max(0,(+p.stock||0)+sign*x.qty)});await putCat(db,c)}

async function handle({request:req,env,params}){
 const p=[].concat(params.path||[]).join('/'),m=req.method,db=env.DB;
 if(!db||!env.ADMIN_PASSWORD)return J({error:'config'},500);
 try{
  if(p==='catalogue'&&m==='GET')return J(await getCat(db));
  if(p==='login'&&m==='POST'){const b=await req.json().catch(()=>({}));
   if(same(await mac('c',str(b.password,200)),await mac('c',env.ADMIN_PASSWORD))){const e=Date.now()+12*36e5;return J({token:e+'.'+await mac(env.ADMIN_PASSWORD,'t'+e)})}
   await new Promise(r=>setTimeout(r,700));return J({error:'bad'},401)}
  if(p.startsWith('img/')&&m==='GET'){const r=await db.prepare('SELECT mime,data FROM images WHERE id=?').bind(p.slice(4)).first();if(!r)return new Response('',{status:404});
   return new Response(Uint8Array.from(atob(r.data),c=>c.charCodeAt(0)),{headers:{'content-type':r.mime,'cache-control':'public,max-age=31536000,immutable'}})}
  if(p==='track'&&m==='GET'){const r=await db.prepare('SELECT json,status FROM orders WHERE lower(no)=lower(?)').bind(str(new URL(req.url).searchParams.get('no'),30)).first();
   if(!r)return J({error:'nf'},404);const o=JSON.parse(r.json);return J({no:o.no,total:o.total,status:r.status})}
  if(p==='orders'&&m==='POST'){const b=await req.json().catch(()=>null);
   if(!b||!Array.isArray(b.items)||!b.items.length||b.items.length>30||!/^[\w-]{4,24}$/.test(b.no||''))return J({error:'bad'},400);
   const o={no:b.no,date:str(b.date,40),total:Math.max(0,+b.total||0),status:'En attente',client:str(b.client,80),tel:str(b.tel,30),ville:str(b.ville,80),adr:str(b.adr,300),ship:str(b.ship,60),pay:str(b.pay,40),
    items:b.items.map(x=>({pid:str(x.pid,40),name:str(x.name,100),size:str(x.size,20),color:str(x.color,20),qty:Math.min(99,Math.max(1,+x.qty||1)),unit:Math.max(0,+x.unit||0)}))};
   const r=await db.prepare('INSERT OR IGNORE INTO orders(no,created,status,json) VALUES(?,?,?,?)').bind(o.no,Date.now(),o.status,JSON.stringify(o)).run();
   if(r.meta.changes)await stock(db,o.items,-1);return J({ok:1})}
  if(!await authed(req,env))return J({error:'auth'},401);
  if(p==='catalogue'&&m==='PUT'){const b=await req.json().catch(()=>null);if(!b||!Array.isArray(b.products)||b.products.length>500)return J({error:'bad'},400);
   const s=JSON.stringify({products:b.products});if(s.length>900000)return J({error:'big'},413);await putCat(db,{products:b.products});return J({ok:1})}
  if(p==='img'&&m==='POST'){const b=await req.json().catch(()=>({})),x=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(b.data||'');
   if(!x||x[2].length>600000)return J({error:'bad'},400);const id=crypto.randomUUID();await db.prepare('INSERT INTO images(id,mime,data) VALUES(?,?,?)').bind(id,x[1],x[2]).run();return J({url:'/api/img/'+id})}
  if(p==='orders'&&m==='GET'){const r=await db.prepare('SELECT json,status FROM orders ORDER BY created DESC LIMIT 500').all();return J({orders:r.results.map(x=>({...JSON.parse(x.json),status:x.status}))})}
  if(p==='orders'&&m==='PATCH'){const b=await req.json().catch(()=>({}));if(!STAT.includes(b.status))return J({error:'bad'},400);
   const r=await db.prepare('SELECT json,status FROM orders WHERE no=?').bind(str(b.no,30)).first();if(!r)return J({error:'nf'},404);
   if(b.status==='Annulée'&&r.status!=='Annulée')await stock(db,JSON.parse(r.json).items,1);
   await db.prepare('UPDATE orders SET status=? WHERE no=?').bind(b.status,b.no).run();return J({ok:1})}
  return J({error:'nf'},404);
 }catch(e){return J({error:'server'},500)}
}

// Point d'entrée Worker : seules les routes /api/* arrivent ici, le reste est servi par les fichiers statiques
export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    if (!u.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    return handle({ request, env, params: { path: u.pathname.slice(5).split('/').filter(Boolean) } });
  }
};
