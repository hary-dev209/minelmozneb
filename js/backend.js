/* طبقة الحسابات والسيرفر — Firebase Realtime Database عبر REST (بدون مكتبات).
   الحجز الذري للاسم والـ ID يتم بطلب شرطي: PUT مع if-match: null_etag (ينجح فقط لو المكان فاضي). */
(function(root){
'use strict';
const B={};
const IS_NODE=typeof window==='undefined';
/* رابط Firebase لازم يبدأ بـ https وينتهي بـ firebasedatabase.app. أي رابط غيره يتجاهل (ومفيش طلب يتبني نسبي). */
const DB_URL_RE=/^https:\/\/[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*\.firebasedatabase\.app$/i;
function base(){
  const cfg=root.GAME_CONFIG||{};
  const u=String(cfg.databaseURL||'').trim().replace(/\/+$/,'');
  if(DB_URL_RE.test(u)) return u;
  if(IS_NODE&&cfg.testURL) return String(cfg.testURL).replace(/\/+$/,''); /* للاختبارات خارج المتصفح فقط */
  return '';
}
B.configured=()=>!!base();
function buildUrl(path){
  const b=base(); if(!b) throw new Error('nodb');
  const segs=String(path).split('/').filter(Boolean).map(encodeURIComponent);
  if(!segs.length) throw new Error('badpath');
  const url=b+'/'+segs.join('/')+'.json';
  if(!url.startsWith(b+'/')) throw new Error('badurl');
  return url;
}

/* ---------- تفاصيل الخطأ الحقيقي ----------
   كل فشل بيتسجل في B.lastError وبيتحط على الـ Error نفسه (e.kind / e.status / e.fbError / e.raw / e.url)،
   وB.describeError(e) بترجّعه كنص قصير نعرضه للمستخدم بدل الرسالة العامة. */
B.lastError=null;
function mkErr(msg,info){ const e=new Error(msg); Object.assign(e,info); B.lastError={message:msg,...info,at:Date.now()};
  try{ if(typeof console!=='undefined') console.error('[Firebase]',B.describeError(e),info); }catch(_){}
  return e; }
B.describeError=function(e){
  if(!e) return 'unknown';
  const where=e.url?('\n'+(e.method||'')+(e.cond?' (شرطي: if-match null_etag)':'')+' '+e.url+(e.path?'\nالمسار في القواعد: /'+e.path:'')):'';
  if(e.kind==='http'){
    const fb=e.fbError?(' — '+String(e.fbError).slice(0,160)):(e.raw?(' — '+String(e.raw).slice(0,120)):'');
    return 'HTTP '+e.status+fb+where;
  }
  if(e.kind==='timeout') return 'timeout بعد 9 ثواني'+where;
  if(e.kind==='network') return 'network: '+(e.errName||'Error')+(e.errMsg?' — '+e.errMsg:'')+where;
  if(e.message==='nodb') return 'nodb: رابط databaseURL مش مضبوط أو مش بصيغة firebasedatabase.app';
  return String(e.message||e).slice(0,200);
};

async function http(method,path,body,hdr,keepalive){
  const url=buildUrl(path); /* يرمي خطأ قبل أي fetch لو الرابط مش مضبوط */
  const ctl=new AbortController(); let timedOut=false; const to=setTimeout(()=>{ timedOut=true; ctl.abort(); },9000);
  let r;
  try{
    r=await fetch(url,{method,cache:'no-store',signal:ctl.signal,keepalive:!!keepalive,
      headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(hdr||{})},
      body:body===undefined?undefined:JSON.stringify(body)});
  }catch(e){
    clearTimeout(to);
    if(timedOut||(e&&e.name==='AbortError')) throw mkErr('timeout',{kind:'timeout',method,path,url,cond:!!(hdr&&hdr['if-match']),base:base()});
    throw mkErr('network',{kind:'network',method,path,url,cond:!!(hdr&&hdr['if-match']),base:base(),errName:e&&e.name,errMsg:e&&e.message});
  }
  clearTimeout(to);
  let raw=''; try{ raw=await r.text(); }catch(_){}
  let data=null; try{ data=raw?JSON.parse(raw):null; }catch(_){}
  /* Firebase بيرجّع {"error":"..."} لما يرفض (Permission denied / 404 / ...) */
  if(!r.ok&&r.status!==412){
    const fbError=data&&typeof data==='object'&&data.error?String(data.error):'';
    B.lastError={message:'http'+r.status,kind:'http',status:r.status,fbError,raw:fbError?'':raw.slice(0,200),method,path,url,cond:!!(hdr&&hdr['if-match']),base:base(),at:Date.now()};
    try{ if(typeof console!=='undefined') console.error('[Firebase]',B.describeError(B.lastError),B.lastError); }catch(_){}
  }
  return {status:r.status,ok:r.ok,data,raw,url,cond:!!(hdr&&hdr['if-match'])};
}
function httpErr(r,method,path){ return Object.assign(new Error('http'+r.status),{kind:'http',status:r.status,fbError:r.data&&r.data.error?String(r.data.error):'',raw:r.data&&r.data.error?'':String(r.raw||'').slice(0,200),method,path,url:r.url,cond:r.cond,base:base()}); }
B.get=async p=>{ const r=await http('GET',p); if(!r.ok) throw httpErr(r,'GET',p); return r.data; };
B.put=async(p,v,ka)=>{ const r=await http('PUT',p,v,null,ka); if(!r.ok) throw httpErr(r,'PUT',p); return true; };
B.del=async p=>{ const r=await http('DELETE',p); return r.ok; };
/* إنشاء فقط لو غير موجود. true = تم، false = موجود مسبقًا */
B.create=async(p,v)=>{ const r=await http('PUT',p,v,{'if-match':'null_etag'}); if(r.status===412) return false; if(!r.ok) throw httpErr(r,'PUT',p); return true; };

/* ---------- الأسماء ---------- */
function normName(n){
  return String(n||'').normalize('NFKC').toLowerCase()
    .replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776))
    .replace(/[\u064B-\u065F\u0670\u0640]/g,'')
    .replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
    .replace(/[\s_\-.·]+/g,'');
}
function leet(s){ return s.replace(/0/g,'o').replace(/[1!|]/g,'i').replace(/3/g,'e').replace(/[4@]/g,'a').replace(/[5$]/g,'s').replace(/7/g,'t').replace(/8/g,'b'); }
function lev(a,b){ const m=a.length,n=b.length; if(!m) return n; if(!n) return m; let p=Array.from({length:n+1},(_,j)=>j);
  for(let i=1;i<=m;i++){ const c=[i]; for(let j=1;j<=n;j++) c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1)); p=c; } return p[n]; }
B.validateName=function(name){
  const n=String(name||'').trim().replace(/\s+/g,' ');
  if(n.length<3||n.length>16) return {ok:false};
  if(!/^[\p{L}\p{N}][\p{L}\p{N} _\-]*$/u.test(n)) return {ok:false};
  if((n.match(/[\p{L}]/gu)||[]).length<2) return {ok:false};
  return {ok:true,name:n};
};
B.nameKey=n=>[...normName(n)].map(c=>c.codePointAt(0).toString(16)).join('-');

/* ---------- الـ ID ---------- */
B.genId=function(){
  for(;;){
    const a=new Uint32Array(1); (root.crypto||{}).getRandomValues(a);
    const id=String(10000000+(a[0]%90000000));
    return id;
  }
};

/* ---------- تسجيل لاعب جديد ---------- */
B.register=async function(rawName,lang){
  const v=B.validateName(rawName); if(!v.ok) return {ok:false,code:'invalid'};
  if(!B.configured()) return {ok:false,code:'noserver'};
  const key=B.nameKey(v.name); let claimed=false;
  try{
    if(!(await B.create('names/'+key,'pending'))) return {ok:false,code:'invalid'};
    claimed=true;
    for(let i=0;i<12;i++){
      const id=B.genId();
      if(!/^[1-9]\d{7}$/.test(id)) continue;
      if(await B.create('players/'+id+'/profile',{id,name:v.name,lang:lang||'ar',createdAt:Date.now()})){
        await B.put('names/'+key,id);
        return {ok:true,id,name:v.name};
      }
    }
    await B.del('names/'+key); return {ok:false,code:'network',detail:'تعذّر توليد ID فاضي بعد 12 محاولة'};
  }catch(e){
    const detail=B.describeError(e);
    if(claimed){ try{ await B.del('names/'+key); }catch(_){} }
    return {ok:false,code:'network',detail};
  }
};

/* ---------- بيانات اللاعب ---------- */
B.loadAccount=async id=>({profile:await B.get('players/'+id+'/profile'),data:await B.get('players/'+id+'/data')});
B.ensureAccount=async(id,name)=>{if(!B.configured())return false;const k=B.nameKey(name);const ex=await B.get('names/'+k);if(ex)return String(ex)===String(id);if(!(await B.create('names/'+k,String(id))))return false;await B.put('players/'+id+'/profile',{id:String(id),name:name,lang:'ar',createdAt:Date.now()});return true;};
B.saveData=(id,data,keepalive)=>B.put('players/'+id+'/data',data,keepalive);

/* ---------- الأكواد: مرة واحدة لكل حساب ---------- */
B.claimCode=async function(id,codeKey,rewardId,name){
  if(!B.configured()) throw new Error('nodb');
  const first=await B.create('redeemed/'+id+'/'+codeKey,{at:Date.now(),r:rewardId});
  if(first){ B.put('codeLogs/'+codeKey+'/'+id,{at:Date.now(),r:rewardId,n:name}).catch(()=>{}); }
  return first;
};


/* ================= الحظر والمنح =================
   بيانات الحساب والمنح محفوظة بشكل منفصل عن حالة اللاعب. */
const isId=x=>/^[1-9]\d{7}$/.test(String(x));
const isDev=x=>/^[0-9a-f]{32}$/.test(String(x));
const rnd=(n)=>{ const a=new Uint8Array(n); (root.crypto||{}).getRandomValues(a); return [...a].map(b=>b.toString(16).padStart(2,'0')).join(''); };
const obj=v=>v&&typeof v==='object'?v:null;

B.getBan=async id=>{ if(!isId(id)) return null; return obj(await B.get('bans/'+id)); };
B.setBan=async(id,rec)=>{ if(!isId(id)) throw new Error('badid'); await B.put('bans/'+id,rec); return true; };
B.clearBan=async id=>{ if(!isId(id)) throw new Error('badid'); if(!(await B.del('bans/'+id))) throw new Error('http'); return true; };

B.getGrants=async id=>{ if(!isId(id)) return null; return obj(await B.get('grants/'+id)); };
B.addGrant=async(id,entry)=>{
  if(!isId(id)) throw new Error('badid');
  const gid=Date.now().toString(36).padStart(9,'0')+'-'+rnd(3);
  await B.put('grants/'+id+'/queue/'+gid,entry); return gid;
};
B.claimGrant=(id,gid)=>B.create('grants/'+id+'/done/'+gid,{at:Date.now()});
B.setLimited=async(id,kind,item,rec)=>{
  if(!isId(id)||!/^(themes|banners)$/.test(kind)||!/^[\w-]+$/.test(item)) throw new Error('bad');
  if(rec==null){ if(!(await B.del('grants/'+id+'/limited/'+kind+'/'+item))) throw new Error('http'); }
  else await B.put('grants/'+id+'/limited/'+kind+'/'+item,rec);
  return true;
};

/* بحث بالـ ID أو الاسم (الاسم مطابقة كاملة بعد التطبيع) */
B.findPlayer=async function(q){
  q=String(q||'').trim(); if(!q) return null; let id=null;
  if(/^\d{8}$/.test(q)) id=q;
  else{ const key=B.nameKey(q); if(!key) return null; const v=await B.get('names/'+key); if(typeof v==='string'&&/^\d{8}$/.test(v)) id=v; }
  if(!id) return null;
  const [profile,data,ban,grants]=await Promise.all([B.get('players/'+id+'/profile'),B.get('players/'+id+'/data'),B.getBan(id),B.getGrants(id)]);
  if(!obj(profile)) return null;
  return {id,profile,data:obj(data)||{},ban,grants:grants||{}};
};

root.Backend=B;
if(typeof module!=='undefined') module.exports=B;
})(typeof window!=='undefined'?window:globalThis);
