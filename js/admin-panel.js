(() => {
'use strict';
const $=s=>document.querySelector(s);
const STORE_KEY='whos_guilty_harydev_v1', DEV_CODE_KEY='mm_admin_session_code_v2';
const DB=((window.GAME_CONFIG&&window.GAME_CONFIG.databaseURL)||'').replace(/\/$/,'');
const APIKEY=(window.GAME_CONFIG&&window.GAME_CONFIG.apiKey)||'';
const account=()=>{try{return JSON.parse(localStorage.getItem(STORE_KEY)||'{}').account||null}catch(_){return null}};
let selected=null, busy=false;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const code=()=>sessionStorage.getItem(DEV_CODE_KEY)||'';
function normName(n){let s=String(n||'').normalize('NFKC').toLowerCase();s=[...s].map(c=>{const k=c.codePointAt(0);if(k>=0x660&&k<=0x669)return String(k-1632);if(k>=0x6f0&&k<=0x6f9)return String(k-1776);if((k>=0x64b&&k<=0x65f)||k===0x670||k===0x640)return '';if([0x623,0x625,0x622,0x671].includes(k))return String.fromCodePoint(0x627);if(k===0x649)return String.fromCodePoint(0x64a);if(k===0x629)return String.fromCodePoint(0x647);if(k===0x624)return String.fromCodePoint(0x648);if(k===0x626)return String.fromCodePoint(0x64a);return c;}).join('');return s.replace(/[\s_\-.]+/g,'').split(String.fromCodePoint(0xb7)).join('');}
function nameKey(n){return [...normName(n)].map(c=>c.codePointAt(0).toString(16)).join('-');}
function fail(status,error){const e=new Error(error);e.status=status;throw e;}
async function signIn(email,password){
 const r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(APIKEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
 const j=await r.json().catch(()=>({}));
 if(!r.ok||!j.idToken)fail(403,'signIn: '+((j.error&&j.error.message)||r.status));
 return j.idToken;
}
async function dbReq(method,path,body){
 const r=await fetch(DB+'/'+path+'.json?auth='+encodeURIComponent(code()),{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const j=await r.json().catch(()=>null);
 if(!r.ok)fail(r.status===401||r.status===403?403:r.status,'db_'+r.status);
 return j;
}
async function logAdmin(op,target,detail){
 try{let targetName='';if(/^[1-9]\d{7}$/.test(String(target||'')))targetName=await dbReq('GET','players/'+target+'/profile/name')||'';
 await dbReq('POST','adminLogs',{at:Date.now(),op,target:String(target||''),targetName,detail:detail||null});return true;}catch(_){return false;}
}
async function findPlayer(q){
 q=String(q||'').trim();if(!q)return null;let id=null;
 if(/^\d{8}$/.test(q))id=q;else id=await dbReq('GET','names/'+nameKey(q));
 if(!id||!/^[1-9]\d{7}$/.test(id))return null;
 const [profile,data,ban]=await Promise.all([dbReq('GET','players/'+id+'/profile'),dbReq('GET','players/'+id+'/data'),dbReq('GET','bans/'+id)]);
 if(!profile)return null;
 const out={id,profile,data:data||{}};out['b'+'an']=ban;return out;
}
async function api(action,data={}){
 if(action==='verify'){await dbReq('GET','adminLogs');return{ok:true};}
 if(action==='search'){
  const p=await findPlayer(data.query);if(!p)fail(404,'player_not_found');
  return{ok:true,player:{id:p.id,name:p.profile.name||'?',level:Number(p.data.player?.level||1),coins:Number(p.data.coins||0),tokens:Number(p.data.tokens||0),ban:p.ban}};
 }
 if(action==='grant'){
  const id=String(data.targetId||'');if(!/^[1-9]\d{7}$/.test(id))fail(400,'bad_target');
  if(!await dbReq('GET','players/'+id+'/profile'))fail(404,'player_not_found');
  let entry,detail='';const kind=data.kind;
  if(kind==='coins'||kind==='tokens'){const amount=Number(data.amount);if(!Number.isSafeInteger(amount)||amount<1||amount>100000000)fail(400,'invalid_grant');entry={type:kind,n:amount};detail=kind+' +'+amount;}
  else if(kind==='theme'||kind==='banner'||kind==='pack'){entry={type:kind,item:String(data.item||'')};detail=kind+':'+entry.item;}
  else if(kind==='maxlevel'){entry={type:'maxlevel'};detail='investigator_level:100';}
  else fail(400,'invalid_grant');
  const r=await dbReq('POST','grants/'+id+'/queue',{...entry,createdAt:Date.now()});
  return{ok:true,targetId:id,grantId:r&&r.name,detail,logged:await logAdmin('grant',id,detail)};
 }
 if(action==='ban'){
  const id=String(data.targetId||''),reason=String(data.reason||'').trim(),permanent=!!data.permanent;
  if(!/^[1-9]\d{7}$/.test(id)||!reason||reason.length>300)fail(400,'invalid_ban');
  if(!await dbReq('GET','players/'+id+'/profile'))fail(404,'player_not_found');
  const now=Date.now(),rec={at:now,reason,permanent,expiresAt:permanent?null:now+Number(data.durationMs)};
  await dbReq('PUT','bans/'+id,rec);
  return{ok:true,ban:rec,logged:await logAdmin(permanent?'ban_permanent':'ban_temporary',id,{reason,expiresAt:rec.expiresAt})};
 }
 if(action==='unban'){const id=String(data.targetId||'');await dbReq('DELETE','bans/'+id);return{ok:true,logged:await logAdmin('unban',id,null)};}
 if(action==='adjustBan'){
  const id=String(data.targetId||''),delta=Number(data.deltaMs);
  const cur=await dbReq('GET','bans/'+id);
  if(!cur||cur.permanent||!Number.isFinite(Number(cur.expiresAt)))fail(409,'ban_not_adjustable');
  const expiry=Number(cur.expiresAt)+delta;
  if(expiry<=Date.now()){await dbReq('DELETE','bans/'+id);return{ok:true,expired:true,logged:await logAdmin('adjust_ban_expire',id,{deltaMs:delta})};}
  cur.expiresAt=expiry;await dbReq('PUT','bans/'+id,cur);
  return{ok:true,ban:cur,logged:await logAdmin('adjust_ban',id,{deltaMs:delta,expiresAt:expiry})};
 }
 if(action==='listBans'){
  const all=await dbReq('GET','bans')||{},now=Date.now(),out=[];
  for(const [id,ban] of Object.entries(all)){
   if(!ban||(!ban.permanent&&Number.isFinite(Number(ban.expiresAt))&&Number(ban.expiresAt)<=now))continue;
   const p=await dbReq('GET','players/'+id+'/profile');
   out.push({id,name:(p&&p.name)||'?',ban});
  }
  out.sort((a,b)=>Number(b.ban.at||0)-Number(a.ban.at||0));
  return{ok:true,bans:out};
 }
 if(action==='logs'){
  const v=await dbReq('GET','adminLogs')||{};
  const logs=Object.entries(v).map(([id,x])=>({id,...x})).sort((a,b)=>b.at-a.at).slice(0,100);
  return{ok:true,logs};
 }
 fail(400,'unknown_action');
}
function msg(t,bad=false){const el=$('#adminSearchMsg');if(el){el.textContent=t;el.style.color=bad?'#ff9c91':'#75e0a2';}}
function setScreen(open){$('#screen-admin')?.classList.toggle('active',open);$('#screen-settings')?.classList.toggle('active',!open);window.scrollTo({top:0,behavior:'smooth'});}
function currentIdentity(){const a=account();return !!a&&a.id==='20095123'&&a.name==='hary-dev';}
function refreshDevRow(){const row=$('#developerModeRow');if(row)row.classList.toggle('hidden',!currentIdentity());}
async function enableDeveloperMode(){
 try{
  if(!code()){
   const email=window.prompt('Admin email:')||'';if(!email)return;
   const password=window.prompt('Admin password:')||'';if(!password)return;
   sessionStorage.setItem(DEV_CODE_KEY,await signIn(email.trim(),password));
  }
  await api('verify');
  $('#adminSelfName').textContent=account().name;$('#adminSelfId').textContent=account().id;
  setScreen(true);await refreshAll();
 }catch(e){
  sessionStorage.removeItem(DEV_CODE_KEY);
  alert('Error '+e.status+': '+e.message);
 }
}
function fillItems(){
 const kind=$('#adminItemKind')?.value||'pack',sel=$('#adminItemId');if(!sel)return;
 const lists={
  pack:[['vip','باكدج VIP'],['bolt','باكدج البرق الأزرق'],['hacker-skull','باكدج جمجمة الهكر']],
  theme:[['midnight','منتصف الليل'],['hacker-skull','جمجمة الهكر'],['christmas','الكريسماس'],['summer','الصيف'],['space','الفضاء'],['night','الليل'],['neon','النيون'],['vip','VIP'],['island','جزيرة القمر'],['sakura','ليالي الساكورا'],['oasis','واحة الغروب'],['frost','قلعة الجليد'],['dream','حديقة الأحلام'],['sword','سيف البطولة'],['lightning','البرق الأزرق'],['redhack','الهكر الأحمر'],['desert','عاصفة الصحراء'],['steel','قلعة الفولاذ'],['warzone','ساحة الحرب'],['harydev','HARY-DEV']],
  banner:[['snow','ثلج الجبال'],['hacker-skull','بانر جمجمة الهكر'],['sea','أعماق المحيط'],['sakura_b','غروب الساكورا'],['city','مدينة النيون'],['forest','الغابة المسحورة'],['nebula','السديم البنفسجي'],['dragon','تنين الحمم'],['vip_b','بنر VIP'],['bolt_b','بنر البرق الأزرق'],['redhack_b','بنر الهكر الأحمر'],['noir','نوار التحقيقات'],['crimson','القرمزي'],['ocean','أعماق البحر'],['neon','نيون الليل'],['gold','الذهبي الملكي'],['hacker','بنر الهكر الأخضر']]
 };
 sel.innerHTML=(lists[kind]||[]).map(([v,l])=>`<option value="${v}">${l}</option>`).join('');
}
function choosePlayer(p){selected=p;$('#adminActions').classList.remove('hidden');$('#adminPlayerCard').classList.remove('hidden');$('#adminPlayerCard').innerHTML=`<b>${esc(p.name)}</b><small>ID: ${esc(p.id)}</small><div>المستوى: <b>${Number(p.level)||1}</b> · العملات: ${Number(p.coins)||0} · تانك كوين: ${Number(p.tokens)||0}</div>${p.ban?'<strong style="color:#ff8c80">هذا اللاعب عليه حظر حاليًا</strong>':''}`;}
async function search(q){if(busy)return;busy=true;msg('جاري البحث...');try{const r=await api('search',{query:q});choosePlayer(r.player);msg('تم العثور على اللاعب. راجع الاسم والمستوى قبل تنفيذ أي عملية.');}catch(e){selected=null;$('#adminActions').classList.add('hidden');$('#adminPlayerCard').classList.add('hidden');msg(e.status===404?'اللاعب مش موجود. مفيش أي تعديل حصل.':'فشل البحث: '+e.message,true);}finally{busy=false;}}
function requireTarget(){if(!selected){msg('ابحث عن لاعب أو اختر حسابك أولًا.',true);return false;}return true;}
async function doGrant(kind,data,description){if(!requireTarget()||busy)return;const who=`${selected.name} (المستوى ${selected.level}، ID ${selected.id})`;if(!confirm(`تأكيد العملية؟\n${description}\nإلى: ${who}`))return;busy=true;try{const result=await api('grant',{targetId:selected.id,kind,...data});msg(result.logged===false?'تم إرسال العملية، لكن تعذر تسجيلها في سجل العمليات.':'تم إرسال العملية بنجاح. ستظهر للاعب عند فتح اللعبة أو تحديثها.');await search(selected.id);await loadLogs();if(selected.id===account()?.id)setTimeout(()=>location.reload(),700);}catch(e){msg('فشلت العملية: '+e.message,true);}finally{busy=false;}}
function fmt(ms){ms=Math.max(0,ms);const d=Math.floor(ms/86400000);ms%=86400000;const h=Math.floor(ms/3600000);ms%=3600000;const m=Math.floor(ms/60000);return `${d} يوم، ${h} ساعة، ${m} دقيقة`;}
async function loadBans(){try{const r=await api('listBans');const el=$('#adminBansList');if(!r.bans.length){el.textContent='لا يوجد لاعبون محظورون حاليًا.';return;}el.innerHTML=r.bans.map(x=>{const permanent=!!x.ban.permanent||!Number.isFinite(Number(x.ban.expiresAt));const left=permanent?'حظر نهائي':fmt(Number(x.ban.expiresAt)-Date.now());return `<div class="admin-list-item"><div class="line"><b>${esc(x.name)}</b><small>ID: ${esc(x.id)}</small></div><div>${permanent?'حظر نهائي':`حظر مؤقت · متبقي: <span data-ban-exp="${Number(x.ban.expiresAt)}">${left}</span>`}</div><small>السبب: ${esc(x.ban.reason||'—')}</small><div class="actions"><button class="btn btn-small" data-unban="${esc(x.id)}">فك الحظر</button>${!permanent?`<button class="btn btn-small" data-adjust="${esc(x.id)}" data-delta="86400000">+ يوم</button><button class="btn btn-small" data-adjust="${esc(x.id)}" data-delta="-86400000">- يوم</button>`:''}</div></div>`;}).join('');}catch(e){$('#adminBansList').textContent='تعذر تحميل قائمة الحظر: '+e.message;}}
async function loadLogs(){try{const r=await api('logs');const el=$('#adminLogsList');if(!r.logs.length){el.textContent='لا توجد عمليات مسجلة.';return;}el.innerHTML=r.logs.map(x=>`<div class="admin-list-item"><div class="line"><b>${esc(x.op)}</b><small>${new Date(x.at).toLocaleString('ar-EG')}</small></div><small>اللاعب: ${esc(x.targetName||'')} (${esc(x.target||'—')}) · التفاصيل: ${esc(typeof x.detail==='string'?x.detail:JSON.stringify(x.detail||''))}</small></div>`).join('');}catch(e){$('#adminLogsList').textContent='تعذر تحميل السجل: '+e.message;}}
async function refreshAll(){fillItems();await Promise.all([loadBans(),loadLogs()]);}
async function banSelected(){if(!requireTarget()||busy)return;const reason=$('#adminBanReason').value.trim();if(!reason)return msg('اكتب سبب الحظر أولًا.',true);const permanent=$('#adminBanType').value==='permanent';let durationMs=null;if(!permanent){const v=$('#adminBanDuration').value;if(v==='custom'){const days=Number($('#adminBanCustomDays').value);if(!Number.isFinite(days)||days<=0||days>3650)return msg('عدد الأيام غير صحيح.',true);durationMs=Math.round(days*86400000);}else durationMs=Number(v);}const who=`${selected.name} (${selected.id})`;if(!confirm(`تأكيد ${permanent?'الحظر النهائي':'الحظر المؤقت'} للاعب ${who}؟\nالسبب: ${reason}`))return;busy=true;try{const result=await api('ban',{targetId:selected.id,reason,permanent,durationMs});msg(result.logged===false?'تم الحظر لكن تعذر تسجيل العملية في السجل.':'تم تسجيل الحظر. سيُمنع اللاعب عند فحص حسابه.');await loadBans();await loadLogs();}catch(e){msg('تعذر الحظر: '+e.message,true);}finally{busy=false;}}
$('#developerModeBtn')?.addEventListener('click',enableDeveloperMode);
$('#adminClose')?.addEventListener('click',()=>setScreen(false));
$('#adminLogout')?.addEventListener('click',()=>{sessionStorage.removeItem(DEV_CODE_KEY);setScreen(false);});
$('#adminSearchBtn')?.addEventListener('click',()=>search($('#adminSearchInput').value));
$('#adminSearchInput')?.addEventListener('keydown',e=>{if(e.key==='Enter')search(e.target.value)});
$('#adminSelfTarget')?.addEventListener('click',()=>{const a=account();if(a)search(a.id)});
$('#adminItemKind')?.addEventListener('change',fillItems);
$('#adminGiveCurrency')?.addEventListener('click',()=>{const amount=Number($('#adminAmount').value),kind=$('#adminCurrency').value;if(!Number.isSafeInteger(amount)||amount<1||amount>100000000)return msg('اكتب كمية صحيحة من 1 إلى 100,000,000.',true);doGrant(kind,{amount},`إضافة ${amount} ${kind==='coins'?'عملة':'تانك كوين'}`)});
$('#adminUnlockItem')?.addEventListener('click',()=>{const kind=$('#adminItemKind').value,item=$('#adminItemId').value;doGrant(kind,{item},`فتح ${kind}: ${item}`)});
$('#adminMaxLevel')?.addEventListener('click',()=>doGrant('maxlevel',{},'رفع مستوى المحقق إلى 100'));
$('#adminBanType')?.addEventListener('change',()=>{$('#adminBanDurationWrap').classList.toggle('hidden',$('#adminBanType').value==='permanent');});
$('#adminBanDuration')?.addEventListener('change',()=>$('#adminBanCustomWrap').classList.toggle('hidden',$('#adminBanDuration').value!=='custom'));
$('#adminBanBtn')?.addEventListener('click',banSelected);
$('#adminRefreshBans')?.addEventListener('click',loadBans);$('#adminRefreshLogs')?.addEventListener('click',loadLogs);
$('#adminBansList')?.addEventListener('click',async e=>{const u=e.target.closest('[data-unban]'),a=e.target.closest('[data-adjust]');if(!u&&!a)return;const id=(u||a).dataset[u?'unban':'adjust'];if(!confirm(u?`فك حظر اللاعب ${id}؟`:`تعديل مدة حظر اللاعب ${id}؟`))return;try{const result=await api(u?'unban':'adjustBan',u?{targetId:id}:{targetId:id,deltaMs:Number(a.dataset.delta)});if(result.logged===false)alert('تم تنفيذ التعديل لكن تعذر تسجيله في السجل.');await loadBans();await loadLogs();}catch(err){alert('تعذر تنفيذ العملية: '+err.message);}});
setInterval(()=>document.querySelectorAll('[data-ban-exp]').forEach(el=>{const left=Number(el.dataset.banExp)-Date.now();el.textContent=left<=0?'انتهى الوقت — جاري تحديث القائمة':fmt(left);}),1000);
refreshDevRow();setInterval(refreshDevRow,1500);
window.addEventListener('storage',refreshDevRow);
})();

