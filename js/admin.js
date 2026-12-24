(() => {
'use strict';
const cfg=window.GAME_CONFIG&&window.GAME_CONFIG.firebaseConfig;
let auth=null, functions=null, currentTarget=null, ready=false;
const $=s=>document.querySelector(s);
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function boot(){
  if(!cfg||!window.firebase||!firebase.auth||!firebase.functions)return false;
  try{
    if(!firebase.apps.length)firebase.initializeApp(cfg);
    auth=firebase.auth(); functions=firebase.app().functions('europe-west1');
    if(!auth.currentUser)await auth.signInAnonymously();
    ready=true;return true;
  }catch(e){console.warn('[Admin] Firebase Auth unavailable',e);return false;}
}
async function call(name,data){if(!ready&&!await boot())throw new Error('خدمة الأدمن غير جاهزة');const fn=functions.httpsCallable(name);return (await fn(data||{})).data;}
async function account(){try{return JSON.parse(localStorage.getItem('whos_guilty_harydev_v1')||'{}').account||null}catch(_){return null}}
async function check(){const a=await account();if(!a)return false;try{const r=await call('adminCheck',{playerId:a.id});$('#btnAdmin')?.classList.toggle('hidden',!r.active);return !!r.active}catch(_){$('#btnAdmin')?.classList.add('hidden');return false}}
async function tryActivate(code,a){if(!String(code||'').trim())return false;try{const r=await call('adminActivate',{code:String(code),playerId:a.id});if(r&&r.active){$('#btnAdmin')?.classList.remove('hidden');return true}return false}catch(e){if(e.code==='functions/permission-denied'||e.code==='functions/invalid-argument')return false;throw e}}
function showError(e){const msg=e&&e.message?e.message:'حصل خطأ غير متوقع';window.alert(msg.slice(0,220));}
function open(){if(!$('#btnAdmin')||$('#btnAdmin').classList.contains('hidden'))return;showAdminTab('self');document.querySelectorAll('.screen').forEach(x=>x.classList.remove('active'));$('#screen-admin').classList.add('active');}
function showAdminTab(tab){document.querySelectorAll('[data-admin-tab]').forEach(b=>b.classList.toggle('active',b.dataset.adminTab===tab));['self','players','logs'].forEach(k=>$('#admin'+k[0].toUpperCase()+k.slice(1)+'View').classList.toggle('hidden',k!==tab));}
async function adjust(kind){const a=await account();if(!a)throw new Error('مفيش حساب مفتوح');let payload={playerId:a.id};if(kind==='coins'){payload.coins=Number($('#adminCoins').value);if(!Number.isInteger(payload.coins)||payload.coins<0||payload.coins>9999)throw new Error('العملات لازم تكون من 0 إلى 9999')}else{payload.level=Number($('#adminLevel').value);if(!Number.isInteger(payload.level)||payload.level<1||payload.level>100)throw new Error('المستوى لازم يكون من 1 إلى 100')}
const r=await call('adminAdjustSelf',payload);window.alert(r.message||'تم التحديث');location.reload();}
async function search(){const q=$('#adminSearch').value.trim();if(!q)throw new Error('اكتب الاسم أو الـ ID');const r=await call('adminFindPlayer',{query:q});if(!r.found){currentTarget=null;$('#adminPlayerResult').textContent='اللاعب مش موجود.';$('#adminTargetLabel').textContent='اختار لاعب الأول.';$('#adminSendGift').disabled=true;return}currentTarget=r.player;$('#adminPlayerResult').innerHTML=`<b>${safe(r.player.name)}</b><br>ID: ${safe(r.player.id)}<br>المستوى: ${safe(r.player.level)}<br>العملات: ${safe(r.player.coins)}`;$('#adminTargetLabel').textContent=`إرسال إلى ${r.player.name} — ${r.player.id}`;$('#adminSendGift').disabled=false;}
async function sendGift(){if(!currentTarget)throw new Error('ابحث عن لاعب الأول');const type=$('#adminGiftType').value,raw=$('#adminGiftItem').value.trim();let payload={targetId:currentTarget.id,type};if(type==='coins'){payload.amount=Number(raw);if(!Number.isInteger(payload.amount)||payload.amount<1||payload.amount>9999)throw new Error('عدد العملات من 1 إلى 9999')}else{if(!/^[a-z0-9_-]{2,40}$/i.test(raw))throw new Error('اكتب ID عنصر صحيح');payload.item=raw}if(!confirm(`تأكيد إرسال الهدية إلى ${currentTarget.name} (${currentTarget.id})؟`))return;const r=await call('adminSendGift',payload);window.alert(r.message||'تم إرسال الهدية');}
async function revoke(){const id=$('#adminRevokeId').value.trim();if(!/^\d{8}$/.test(id))throw new Error('اكتب Player ID مكوّن من 8 أرقام');if(!confirm('تأكيد إلغاء صلاحية الأدمن عن اللاعب '+id+'؟'))return;const r=await call('adminRevoke',{targetId:id});window.alert(r.message||'تم إلغاء الصلاحية');}
async function logs(){const r=await call('adminGetLogs',{});const list=r.logs||[];$('#adminLogs').innerHTML=list.length?list.map(x=>`<div class="admin-log"><b>${safe(x.action)}</b> — ${safe(x.status||'نجاح')}<br>من: ${safe(x.actorId)} · إلى: ${safe(x.targetId||'—')}<br>${safe(x.details||'')}<br><small>${safe(new Date(x.at||0).toLocaleString('ar-EG'))}</small></div>`).join(''):'لا توجد عمليات مسجلة.';}
function bind(){
$('#btnAdmin')?.addEventListener('click',open);
document.querySelectorAll('[data-admin-tab]').forEach(b=>b.addEventListener('click',()=>showAdminTab(b.dataset.adminTab)));
$('#adminSetCoins')?.addEventListener('click',()=>adjust('coins').catch(showError));$('#adminSetLevel')?.addEventListener('click',()=>adjust('level').catch(showError));
$('#adminSearchBtn')?.addEventListener('click',()=>search().catch(showError));$('#adminSendGift')?.addEventListener('click',()=>sendGift().catch(showError));$('#adminRevokeBtn')?.addEventListener('click',()=>revoke().catch(showError));$('#adminRefreshLogs')?.addEventListener('click',()=>logs().catch(showError));
}
window.AdminPanel={tryActivate,check};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{bind();boot().then(check)});else{bind();boot().then(check)}
setInterval(()=>{if(document.visibilityState==='visible')check()},30000);
})();
