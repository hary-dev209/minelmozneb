(() => {
"use strict";
const IS_MOBILE = window.matchMedia('(max-width: 768px)').matches;
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const STORE_KEY = 'whos_guilty_harydev_v1';
const defaultState = {
  coins: 250, lastDaily:'', botDay:'', botPaid:0, ownedThemes:['midnight'], ownedDecor:[], activeTheme:'midnight', activeDecor:'none',
  mode:'classic', settings:{volume:80, sfx:true, introMusic:true, motion:false, dim:18}, tokens:0, ownedTank:[], loadout:{skin:'default',weapon:'standard'}, bpExtraGiven:[],
  stats:{cases:0, wins:0, culpritWins:0}, archive:[], player:{level:1,xp:0}, bp:{level:1,xp:0}, bpClaimed:[], investigatorClaimed:[], usedCodes:[], adminGrantReceipts:[], mstats:{plays:0,hits:0,wins:0,score50:0}, missionsDone:[], lang:'ar', account:null, ownedBanners:[], activeBanner:null, savedAt:0, limited:{themes:[],banners:[]}
};
let banned=null;
let state = loadState();
let players = [];
let roles = {};
let currentCase = null;
let stage = 0;
let revealedEvidence = 0;
let voteIndex = 0;
let votes = [];
let selectedSuspect = null;
let detectiveIndex = 0;
let botMode=false, botCount=3;
const BOT_DAILY_LIMIT=5; // عدد ماتشات البوتات اللي بتدي عملات في اليوم
let net={
  active:false,isHost:false,room:'',peer:null,conn:null,conns:[],players:[],
  myIndex:0,gameMode:'classic',role:null,onlineVotes:{},started:false,resultApplied:false
};
let audioCtx = null;

function loadState(){
  try{
    const raw = localStorage.getItem(STORE_KEY);
    if(!raw) return structuredClone(defaultState);
    const p = JSON.parse(raw);
    const REMOVED=['classic','winter','forest','comics'];
    const owned=(Array.isArray(p.ownedThemes)?p.ownedThemes:[]).filter(t=>!REMOVED.includes(t));
    if(!owned.includes('midnight')) owned.unshift('midnight');
    p.ownedThemes=owned;
    if(!p.activeTheme||REMOVED.includes(p.activeTheme)||!owned.includes(p.activeTheme)) p.activeTheme='midnight';
    return { ...structuredClone(defaultState), ...p,
      settings:{...defaultState.settings, ...(p.settings||{})},
      stats:{...defaultState.stats, ...(p.stats||{})},
      player:{...defaultState.player, ...(p.player||{})}, bp:{...defaultState.bp, ...(p.bp||{})},
      bpClaimed:Array.isArray(p.bpClaimed)?p.bpClaimed:[],
      investigatorClaimed:Array.isArray(p.investigatorClaimed)?p.investigatorClaimed:[...(Array.isArray(p.bpClaimed)?p.bpClaimed.map(x=>x===5?5:x*2-10):[]),...(Array.isArray(p.bpExtraGiven)?p.bpExtraGiven.map(x=>x*2-5):[])],
      mstats:{...defaultState.mstats, ...(p.mstats||{})}, missionsDone:Array.isArray(p.missionsDone)?p.missionsDone:[],
      usedCodes:Array.isArray(p.usedCodes)?p.usedCodes:[], adminGrantReceipts:Array.isArray(p.adminGrantReceipts)?p.adminGrantReceipts:[],
      ownedThemes: p.ownedThemes,
      ownedDecor: Array.isArray(p.ownedDecor)?p.ownedDecor:[],
      archive: Array.isArray(p.archive)?p.archive:[],
      tokens: Number.isFinite(p.tokens)?p.tokens:0,
      ownedTank: Array.isArray(p.ownedTank)?p.ownedTank:[],
      loadout:{...defaultState.loadout, ...(p.loadout||{})},
      bpExtraGiven: Array.isArray(p.bpExtraGiven)?p.bpExtraGiven:[],
      lang: p.lang==='en'?'en':'ar',
      account: (p.account&&/^\d{8}$/.test(p.account.id||'')&&p.account.name)?{id:String(p.account.id),name:String(p.account.name)}:null,
      ownedBanners: Array.isArray(p.ownedBanners)?p.ownedBanners:[], activeBanner: p.activeBanner||null,
      savedAt: Number.isFinite(p.savedAt)?p.savedAt:0,
      limited: {themes:Array.isArray((p.limited||{}).themes)?p.limited.themes:[], banners:Array.isArray((p.limited||{}).banners)?p.limited.banners:[]}
    };
  }catch(e){ return structuredClone(defaultState); }
}
function save(){ state.savedAt=Date.now(); localStorage.setItem(STORE_KEY, JSON.stringify(state)); updateCoins(); cloudSaveSoon(); }
function updateCoins(){
  $('#coinCount').textContent = state.coins; renderProfileChip();
  $$('.shopCoins').forEach(el=>el.textContent=state.coins);
  const tc=$('#tokenCount'); if(tc) tc.textContent=state.tokens;
  $$('.shopTokens').forEach(el=>el.textContent=state.tokens);
}
function applyDim(){ document.documentElement.style.setProperty('--dim',(Math.min(50,Math.max(0,state.settings.dim))/100).toFixed(2)); }
function toast(msg){
  const t=$('#toast'); t.textContent=msg; t.classList.add('show');
  clearTimeout(t._timer); t._timer=setTimeout(()=>t.classList.remove('show'),2600);
}
function showScreen(id){
  if(banned) return;
  if(!state.account && id!=='onboard') id='onboard';
  $$('.screen').forEach(s=>s.classList.remove('active'));
  const el=$('#screen-'+id); if(el) el.classList.add('active');
  document.body.classList.toggle('in-tank',id==='tank');
  window.scrollTo({top:0,behavior:'smooth'});
  if(id==='menu') renderMenu();
}
function modal(title,text,onOk,okLabel='تأكيد'){
  $('#modalCancel').textContent='إلغاء'; $('#modalCancel').classList.remove('hidden');
  $('#modalTitle').textContent=title; $('#modalText').textContent=text;
  $('#modalOk').textContent=okLabel;
  $('#modal').classList.remove('hidden');
  $('#modalOk').onclick=()=>{ $('#modal').classList.add('hidden'); onOk&&onOk(); };
}
$('#modalCancel').onclick=()=>$('#modal').classList.add('hidden');

/* ---------- AUDIO ---------- */
function initAudio(){
  if(!audioCtx){ try{ audioCtx = new (window.AudioContext||window.webkitAudioContext)(); }catch(e){} }
  if(audioCtx && typeof _loadClick==='function') _loadClick();
  if(audioCtx && audioCtx.state==='suspended') audioCtx.resume();
}
function tone(freq, dur=.1, type='sine', vol=.18, delay=0){
  if(!state.settings.sfx || !audioCtx) return;
  const o=audioCtx.createOscillator(), g=audioCtx.createGain();
  o.type=type; o.frequency.value=freq; o.connect(g); g.connect(audioCtx.destination);
  const t=audioCtx.currentTime+delay;
  const master=Math.max(.05, state.settings.volume/100)*1.55;
  const peak=Math.min(.55, vol*master);
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(peak,t+.012);
  g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  o.start(t); o.stop(t+dur+.05);
}
function chord(freqs, dur=.25, vol=.1){
  freqs.forEach((f,i)=>tone(f,dur,'triangle',vol,i*.045));
}
function sweep(f1,f2,dur=.25,type='sine',vol=.15){
  if(!state.settings.sfx || !audioCtx) return;
  const o=audioCtx.createOscillator(), g=audioCtx.createGain();
  o.type=type; o.frequency.setValueAtTime(f1,audioCtx.currentTime);
  o.frequency.exponentialRampToValueAtTime(Math.max(40,f2),audioCtx.currentTime+dur);
  o.connect(g); g.connect(audioCtx.destination);
  const t=audioCtx.currentTime, master=Math.max(.05,state.settings.volume/100)*1.55;
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(Math.min(.5,vol*master),t+.015);
  g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  o.start(t); o.stop(t+dur+.05);
}
const CLICK_B64='SUQzBAAAAAABAFRYWFgAAAASAAADbWFqb3JfYnJhbmQAZGFzaABUWFhYAAAAEQAAA21pbm9yX3ZlcnNpb24AMABUWFhYAAAAHAAAA2NvbXBhdGlibGVfYnJhbmRzAGlzbzZtcDQxAFRTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//uAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAAGAAAJ/wBJSUlJSUlJSUlJSUlJSUlJbW1tbW1tbW1tbW1tbW1tbW2SkpKSkpKSkpKSkpKSkpKStra2tra2tra2tra2tra2trbb29vb29vb29vb29vb29vb2/////////////////////8AAAAATGF2YzYwLjMxAAAAAAAAAAAAAAAAJAYhAAAAAAAACf+a+D29AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/+4BEAAACUEs+hQRgAEfJGACgiAAKBSWFuGaAEUmkMDcQcAL4xu8Exjuf/+/l1zQDFwAAErn///1/REQ+IiFuibu7mjnEKgYuAYGcRET4ibgYuAYs0AET///////c4gAlABFDgbv4nP5cHy58EP/+NzvJU55z/yVOfaRv1I07yMcAJOc+chFOd7KRlO8jKACGUOBgZ53Qk4GLQOeQhP//+d0IynOgc+CAY/xOOB8ocJl31vD+TGgzGApGAwGIgEAgEAg/GVJP8ggTCP7IPeanzTzQfSkmyvHADoGKcmn8ehcZZMQQt/QISKBQapDb/PoTRS///KZo927r///fetNZuf//g6TSNRmMRUIRQIAgGAwGBB45wNBf9ueHHikln4SgXIvxIY4bmDTxaA0Xnj5rv8ma5Y51dv7FnnopuZ/nkDYlsjPQ5W/5C9/Zf//+6oPCd9Q7/wdD5dXXpzBAAAAABAFEXBsCdhDgnmNuKv/7gmQKAgM2L9p/PQAAQSJ7n+WMAAz431fsMG7A44xseMSMeJzL8fxxHYcxfWEKCMUSA2Fg6BUACBUAsAsKmjsSDZlRYWEZmbnrZjmbXi/mqamSUYWaPZso5utr9avtVNtlip0atxIap6OWBoOwaf8Ff//9YKhLbuzBQACAIASoJYGR/I9EkmAed/SE7DYSt6XlCby4wUStCiygVBVESiIOnTrh4beIhEDQadKu6SpH//8SgrBU7ArktMRAAACXSg9l4U6Y1OM6irnRCKSVl0DS2umDfP0cKxpcwdyinXEYTf12jCe6MW9go/YiqqWac0oi+bUChwzytcqTF2DiU1KfmcNhjSsWDdaVPUBbg6GwVTlQMMTxZz7J3tU4SSRUhhhWI4ERLo4A7hLvf4qCQngngYbqr1EaxNJK0obWi/QSybcyriymE1B0s4NtQeEp1WPcstTI6fJRZXKlYyABAAIBLcvQt7gSo6Cn0YSfSv/7gmQKgAL2TNV54xSgRCT6rzDDVgvYwUXHsGXBGBQosBYY0CdZ2VUuTc2sPUrK4M0GRmBi+VVL2cKqqufeiGdWIGez6bIrbejkKxjPryfZAZdX2QylL36s7rdWosqp/srbhnPwqGhZAibO/PZKjNIZQEgAKBKlAUc37Jy7RkvLlkQ8ngq4BUTUAFVql0mrKKCmpQ7iuHn6wr58CdFKqlylYwstuDskyIv50r/7fo///ypDJIRAAACAHC7FhRRMT0LkaAJHE7IwiRiYLdAsHTBkST20JyprWjSMtiWgRupMrMoUkqGr3MSflGDUyBgKwSHyVrZjFx5CncMKmltDo47zVQ8kYUp8hvhsYHpoRMKfUBS7yAAQEgZ0Q6xcCS0RBBEZyKXVs4d7HS+ueNG6IMDvnqYozJJTnbafPPqrx/KkCUydpR5EsFk4YOmhEw1oOsf753/ncOKGNBAAAABQfwhs4nxLj8OMvyXQ9QuJvv/7gmQLggMXMs5h6RvAPwTp2xjDDgtImy1mGHDBKZUlYBAYQMSEqIkJeRChUoVDwiNLKEz8tZW+mS2o+u/gmy/1OkTMZ8jMq8hM9ntwUee0FLq2XVDGerEKUKCrSSVsEu0VXHJUtw0CnTUijlg0j9SqVZAAIIBaAzraJ3BPKTzQZcnXiCksj9ATBiIGDlYMdDYVtM4bUlf2sfwoYws8lE0YsFA6VLAIeR8s/kf/6zQjdaKIVQ6BMGITADAeQyKIKECUIgnq4qiKbHJVkOGTY7nDi93JRlH5MzKJBSjfYVKN25bKJIMxyhRKjCQNhrioKipGkRA0eQMPHj3WdVEpYaIj/kbS2nt8U/QJeGAAJkGNNWZAMOcFBWKTCgaIJMeXM/OChNCkuDscHfJc1DdR/9MdTXLZ/VFkXnucXlZMtqJpIcAIwGTEKPYo7Qy+S63eieT//roAFKS1jUUhS82onyStCQikK8sBp7lkUkSBrf/7gGQNAAJMF8ngaRqwSwdJLATDVglUXRMghGXBJLCiFBGKqVLy9merkGrIiYPCU6KHRrngYsaBVHVioKmThG86wO4oFHqHLGuoEM0F7Ot/0/b+wEolyMAsyhVCFOkRItqEhsMPMFJHEqzNtqVNaFE/a0Zm//P6tXyZoDX3SP09fP8vqka7e3b9QvucEqbax7HhpO2zPemyN2jt8tqYsTgAGAAAISYUiLE8wrELUX0o1ZmYCFYYUqgafsEoa9R0Gn56oGlhI8WUPDSzqwVOlTuJXFgaDvLAUFX/BVMFedgrBUShKs6IjwwKmAwAhPNFIWYUKIRh4hXqq92ql/7NqTM3qTNS9moCudY1Uv9f4x9Zjq9CllKUpf/N+pdDPoZ1N0f/N/8xW+pfKUuZ18qFYzhURWpAKvEZH//kZf/IyM//lls/7LZSMu/////8v////mssBWWWWSyywGCDAwVllBArHL7GsqOXJUNWCgnW//uCZB0P8dBjLZAgHbIkYAXSBCJuAAABpAAAACAAADSAAAAEAQAvXrFRZv//qaaFf///////1CwqyKigs1QsKioqKigkDwMitUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV';
const COIN_IMG='<img class="coin-i" src="assets/coin.svg" alt="">';
let _clickBuf=null, _clickAudio=null, _clickLoading=false;
function _loadClick(){}
function _fallbackClick(soft){
  try{
    if(!_clickAudio){ _clickAudio=new Audio('data:audio/mpeg;base64,'+CLICK_B64); _clickAudio.preload='auto'; }
    const a=_clickAudio.cloneNode(true); a.volume=Math.min(1,Math.max(.25,state.settings.volume/100))*(soft?.5:1); a.play().catch(()=>{});
  }catch(e){}
}
function _bufClick(soft){
  const src=audioCtx.createBufferSource(), g=audioCtx.createGain();
  src.buffer=_clickBuf; g.gain.value=Math.max(.3,state.settings.volume/100)*(soft?.5:1);
  src.connect(g); g.connect(audioCtx.destination); src.start();
}
/* صوت كليك ماين كرافت: مدمج داخل الكود، بدون صمت في البداية، ومرفوع الصوت */
function playClick(soft){
  if(!state.settings.sfx) return;
  initAudio();
  if(!audioCtx) return _fallbackClick(soft);
  _loadClick();
  if(audioCtx.state!=='running'){ audioCtx.resume().catch(()=>{}); return _fallbackClick(soft); }
  if(_clickBuf) _bufClick(soft); else _fallbackClick(soft);
}
function uiSound(btn){
  if(!btn || btn.disabled) return;
  if(btn.dataset.buy) return sfx.buy();
  if(btn.dataset.activate) return sfx.buy();
  return;
}
const sfx={
  click(){
    const now=Date.now();
    if(now-(this._last||0)<45) return;
    this._last=now;
    playClick();
  },
  clue(){tone(660,.13,'sine',.2);tone(990,.22,'sine',.16,.1);tone(1320,.2,'sine',.1,.2);},
  step(){tone(280,.14,'sine',.16);tone(420,.18,'sine',.13,.1);},
  vote(){tone(470,.07,'square',.1);tone(700,.1,'triangle',.1,.06);},
  buy(){[660,880,1100].forEach((f,i)=>tone(f,.16,'triangle',.16,i*.07));},
  error(){tone(180,.18,'sawtooth',.12);tone(130,.22,'sawtooth',.1,.1);},
  role(){[392,523,659].forEach((f,i)=>tone(f,.22,'sine',.15,i*.09));},
  win(){[523,659,784,1047,1319].forEach((f,i)=>tone(f,.3,'triangle',.17,i*.11));},
  lose(){[392,330,262,196].forEach((f,i)=>tone(f,.36,'sawtooth',.1,i*.14));}
};
document.addEventListener('pointerdown',()=>{ initAudio(); },{once:true});



/* ---------- MYSTERIOUS INTRO MUSIC ---------- */
let introMusicPlaying=false, introMusicTimer=null, introMaster=null;
function startIntroMusic(){
  if(introMusicPlaying || !state.settings.introMusic || !state.settings.sfx) return;
  initAudio(); if(!audioCtx) return;
  if(audioCtx.state==='suspended') audioCtx.resume().catch(()=>{});
  introMusicPlaying=true;
  introMaster=audioCtx.createGain();
  introMaster.gain.setValueAtTime(.0001,audioCtx.currentTime);
  introMaster.gain.exponentialRampToValueAtTime(.12*(state.settings.volume/100)+.02,audioCtx.currentTime+1.2);
  introMaster.connect(audioCtx.destination);
  const drone=audioCtx.createOscillator(), dg=audioCtx.createGain();
  drone.type='sine'; drone.frequency.value=55; dg.gain.value=.5;
  drone.connect(dg); dg.connect(introMaster); drone.start();
  const drone2=audioCtx.createOscillator(), dg2=audioCtx.createGain();
  drone2.type='triangle'; drone2.frequency.value=82.4; dg2.gain.value=.14;
  drone2.connect(dg2); dg2.connect(introMaster); drone2.start();
  const notes=[220,261.63,246.94,329.63,311.13,196,233.08,277.18];
  let i=0;
  const playNote=()=>{
    if(!introMusicPlaying) return;
    const o=audioCtx.createOscillator(), g=audioCtx.createGain();
    o.type=i%3===0?'triangle':'sine'; o.frequency.value=notes[i%notes.length];
    o.connect(g); g.connect(introMaster);
    const t=audioCtx.currentTime;
    g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(.18,t+.25);
    g.gain.exponentialRampToValueAtTime(.0001,t+2.1);
    o.start(t); o.stop(t+2.3); i++;
    introMusicTimer=setTimeout(playNote,1150+Math.random()*450);
  };
  setTimeout(playNote,500);
}
function stopIntroMusic(){
  if(!introMusicPlaying) return;
  introMusicPlaying=false;
  clearTimeout(introMusicTimer);
  if(introMaster){
    const now=audioCtx.currentTime;
    introMaster.gain.cancelScheduledValues(now);
    introMaster.gain.setValueAtTime(Math.max(.0001,introMaster.gain.value),now);
    introMaster.gain.exponentialRampToValueAtTime(.0001,now+1.1);
    setTimeout(()=>{ introMaster&&introMaster.disconnect(); introMaster=null; },1300);
  }
}

/* ---------- PIXEL ART START SCENE ---------- */
(function drawPixelScene(){
  const cv=$('#pixelScene'); if(!cv) return;
  const ctx=cv.getContext('2d');
  const W=cv.width,H=cv.height;
  const stars=Array.from({length:IS_MOBILE?26:45},(_,i)=>({x:(i*47+13)%W,y:(i*29+7)%55,s:i%3?1:2,ph:i}));
  let raindrops=Array.from({length:IS_MOBILE?22:38},(_,i)=>({x:(i*31)%W,y:(i*17)%H,sp:1+(i%4)}));
  const clouds=[{x:10,y:13,s:1.1},{x:75,y:32,s:.8},{x:145,y:8,s:1.3}];
  function px(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x|0,y|0,w|0,h|0);}
  let lastPixelFrame=0;
  function frame(t){
    if($('#loadingScreen').style.display==='none') return;
    requestAnimationFrame(frame);
    if(t-lastPixelFrame < (IS_MOBILE?34:16)) return;
    lastPixelFrame=t;
    const bands=['#080b15','#0b1122','#0f182d','#13203a','#172844'];
    bands.forEach((c,i)=>px(0,i*22,W,22,c));
    px(0,92,W,16,'#060911');
    const mx=148,my=26;
    for(let y=-9;y<=9;y++){
      const w=Math.floor(Math.sqrt(81-y*y));
      px(mx-w,my+y,w*2,1,'#ffe9a8');
    }
    px(mx-5,my-7,5,3,'#fff4cf');
    stars.forEach(st=>{
      const tw=Math.sin(t/550+st.ph)>-.2;
      if(tw) px(st.x,st.y,st.s,st.s,st.ph%4===0?'#f5c451':'#dbe7ff');
    });
    const blds=[[8,58,25,38],[39,48,18,48],[62,66,22,30],[90,40,20,56],[115,62,18,34],[137,52,23,44],[165,70,20,26]];
    blds.forEach((b,i)=>{
      px(b[0],b[1],b[2],b[3],i%2?'#101a2c':'#0c1526');
      px(b[0]+2,b[1],b[2]-4,2,'#24375a');
      for(let wy=b[1]+7;wy<b[1]+b[3]-5;wy+=8){
        for(let wx=b[0]+5;wx<b[0]+b[2]-4;wx+=7){
          if((wx+wy+i)%4!==0) px(wx,wy,2,3,((wx+wy)%9===0)?'#f5c451':'#315b80');
        }
      }
    });
    // searchlight
    ctx.fillStyle='rgba(245,196,81,.06)';
    ctx.beginPath(); ctx.moveTo(120,0); ctx.lineTo(95+Math.sin(t/500)*22,108); ctx.lineTo(160+Math.sin(t/500)*22,108); ctx.fill();
    // magnifier silhouettes
    ctx.strokeStyle='#f5c451'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(96,78,10,0,Math.PI*2); ctx.stroke();
    px(103,85,9,3,'#f5c451'); px(109,87,3,6,'#c98a1a');
    // drifting pixel clouds
    clouds.forEach((cl,ci)=>{
      cl.x-=0.12*cl.s;
      if(cl.x<-45) cl.x=W+15;
      const x=cl.x|0,y=cl.y|0;
      px(x+5,y,15,4,'#3b4f70aa'); px(x,y+4,25,4,'#334668aa'); px(x+7,y-3,10,3,'#42577baa');
    });
    // moving car with headlights
    const carX=((t/18)%(W+35))-30;
    px(carX,96,18,6,'#283e66'); px(carX+3,92,11,5,'#42679a');
    px(carX+4,93,4,2,'#bfe6ff'); px(carX+12,93,3,2,'#bfe6ff');
    px(carX+2,102,4,2,'#05070c'); px(carX+13,102,4,2,'#05070c');
    px(carX+18,98,6,1,'#ffe9a8aa');
    // pulsing rooftop lights
    const pulse=Math.floor(t/350)%2;
    px(48,55,2,2,pulse?'#ff5a5a':'#5a1d1d'); px(126,47,2,2,pulse?'#5a1d1d':'#6fa8ff');
    // shooting star
    const cyc=(t/1700)%1;
    if(cyc<.22){
      const sx=180-cyc*520, sy=10+cyc*95;
      for(let k=0;k<8;k++) px(sx+k*3,sy+k*2,2,1,k<2?'#ffffff':'#f5c45188');
    }
    // rain
    raindrops.forEach(r=>{
      px(r.x,r.y,1,3,'#9dd8ff88');
      r.y+=r.sp; if(r.y>H){r.y=-5;r.x=(r.x+37)%W;}
    });
  }
  requestAnimationFrame(frame);
})();

/* ---------- LOADING ---------- */
window.addEventListener('load',()=>{
  setTimeout(()=>startIntroMusic(),120);
  const fill=$('#loadFill'), status=$('#loadStatus');
  const msgs=['جاري فتح ملفات القضية...','ترتيب الأدلة والشهادات...','إخفاء بطاقات الأدوار...','تجهيز مكتب التحقيق...'];
  let p=0,done=0;
  const BANNERS_PRE=['snow','sea','sakura_b','city','forest','nebula','dragon','vip_b','bolt_b','hacker','redhack_b'].map(x=>'bn-'+x+'.jpg');
  ['logo.png','splash.jpg','coin.svg','icon-192.png',...BANNERS_PRE].forEach(f=>{const i=new Image();i.onload=i.onerror=()=>done++;i.src='assets/'+f;});
  const timer=setInterval(()=>{
    p=Math.min(p+2,4+done/(4+BANNERS_PRE.length)*96,100);
    fill.style.width=p+'%';
    status.textContent=msgs[Math.min(3,Math.floor(p/28))]+' '+Math.round(p)+'%';
    if(p>=100){
      clearInterval(timer);
      setTimeout(()=>{
        stopIntroMusic();
        $('#loadingScreen').classList.add('out');
        setTimeout(()=>{ $('#loadingScreen').style.display='none'; $('#app').classList.remove('hidden'); renderMenu(); applyTheme(); bootAccount(); },650);
      },400);
    }
  },40);
  setTimeout(()=>done=99,8000);
});

/* ---------- THEME ---------- */
const PIXEL_THEMES=['midnight','hacker-skull','lightning','redhack','christmas','summer','space','night','neon','sword','vip','harydev','desert','steel','warzone','dream','island','oasis','sakura','frost'];
function applyTheme(){
  let theme=state.activeTheme||'midnight';
  if(!themes.some(t=>t.id===theme)) theme='midnight';
  const paint=()=>{
  document.body.className='';
  document.body.classList.add('theme-'+theme);
  if(PIXEL_THEMES.includes(theme)) document.body.classList.add('has-pixel-bg');
  if(state.activeDecor!=='none') document.body.classList.add('decor-'+state.activeDecor);
  if(state.settings.motion) document.body.classList.add('reduce-motion');
  applyDim(); updateCoins();
  };
  window.ThemeFX ? window.ThemeFX.change(theme,!state.settings.motion,paint) : paint();
}
function renderMenu(){
  $('#statCases').textContent=state.stats.cases;
  $('#statWins').textContent=state.stats.wins;
  const total=state.stats.cases;
  $('#statRate').textContent=total?Math.round(state.stats.wins/total*100)+'%':'0%';
  updateCoins();
}
document.querySelectorAll('[data-back]').forEach(b=>b.onclick=()=>{ showScreen(b.dataset.back); });


/* ---------- PLAYERS ---------- */
const demoNames=['سالم','نورة','خالد','ليان','فهد','مريم','يوسف','دانة','راشد','هند','عمر','سارة'];
function renderPlayers(){
  syncModeUI();
  const list=$('#playerList'); list.innerHTML='';
  players.forEach((p,i)=>{
    const li=document.createElement('li'); li.className='player-item';
    li.innerHTML=`<span class="player-avatar">${i+1}</span><b>${escapeHtml(p)}</b><button class="remove-player" data-i="${i}" aria-label="حذف">✕</button>`;
    list.appendChild(li);
  });
  $$('.remove-player').forEach(b=>b.onclick=()=>{
    players.splice(+b.dataset.i,1); renderPlayers();
  });
  $('#playerCountBadge').textContent=`${players.length} / 12`;
  $('#beginRolesBtn').disabled = players.length<3;
  const hint=$('#setupHint');
  if(players.length<3) hint.textContent=`أضف ${3-players.length} لاعبًا آخر على الأقل للبدء.`;
  else if(players.length===12) hint.textContent='اكتمل العدد. يمكنك بدء اللعبة الآن.';
  else hint.textContent='عدد مناسب. يمكنك إضافة المزيد أو البدء.';
}
function escapeHtml(str){return str.replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
function addPlayer(){
  const inp=$('#playerName'); const name=inp.value.trim();
  if(!name) return toast('اكتب اسم اللاعب أولًا');
  if(players.length>=12) return toast('الحد الأقصى 12 لاعبًا');
  if(players.some(p=>p.toLowerCase()===name.toLowerCase())) return toast('هذا الاسم موجود بالفعل');
  players.push(name); inp.value=''; renderPlayers(); inp.focus();
}
$('#addPlayerBtn').onclick=addPlayer;
$('#playerName').addEventListener('keydown',e=>{if(e.key==='Enter')addPlayer();});
$$('.remove-player').forEach(b=>b.onclick=()=>{});
$('#randomNamesBtn').onclick=()=>{
  players=[]; const shuffled=[...demoNames].sort(()=>Math.random()-.5);
  const count=3+Math.floor(Math.random()*8);
  players=shuffled.slice(0,count); renderPlayers();
};
$('#btnStart').onclick=()=>{ showScreen('setup'); renderPlayers(); };
$('#beginRolesBtn').onclick=()=>{
  if(players.length<3||players.length>12) return toast('يجب أن يكون عدد اللاعبين بين 3 و12');
  assignRoles();
};


$$('.mode-btn').forEach(b=>b.onclick=()=>{
  $$('.mode-btn').forEach(x=>x.classList.remove('active'));
  b.classList.add('active');
  state.mode=b.dataset.mode;
  save(); 
});
function syncModeUI(){
  $$('.mode-btn').forEach(b=>b.classList.toggle('active', b.dataset.mode===state.mode));
}


/* ---------- ONLINE MULTIPLAYER (PeerJS) ---------- */
function loadPeerJS(){
  return new Promise((resolve,reject)=>{
    if(window.Peer) return resolve();
    const sc=document.createElement('script');
    const urls=['https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js','https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js'];
    const tryLoad=i=>{
      if(i>=urls.length) return reject(new Error('تعذر تحميل خدمة الاتصال'));
      const sc=document.createElement('script'); sc.src=urls[i];
      sc.onload=()=>{ if(!window.Peer&&window.peerjs) window.Peer=window.peerjs.Peer; window.Peer?resolve():tryLoad(i+1); };
      sc.onerror=()=>{ sc.remove(); tryLoad(i+1); };
      document.head.appendChild(sc);
    };
    tryLoad(0);
  });
}
function setOnlineStatus(on){ $('#onlineDot').classList.toggle('on',!!on); }
function genRoomCode(){
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({length:5},()=>chars[Math.floor(Math.random()*chars.length)]).join('');
}
function netBroadcast(obj){
  net.conns.forEach(c=>{ if(c&&c.open) try{c.send(obj);}catch(e){} });
}
function renderOnlinePlayers(){
  $('#onlinePlayerList').innerHTML=net.players.map((n,i)=>`<li class="player-item"><span class="player-avatar">${i+1}</span><b>${escapeHtml(n)}</b>${i===0?'<small style="color:var(--gold)">المضيف</small>':''}</li>`).join('');
  $('#startOnlineBtn').disabled=!net.isHost||net.players.length<3;
  $('#onlineLobbyHint').textContent=net.isHost
    ? (net.players.length<3?`تحتاج ${3-net.players.length} لاعبًا آخر على الأقل.`:'يمكنك بدء اللعبة الآن.')
    : 'بانتظار المضيف لبدء اللعبة...';
}
function showOnlineLobby(){
  clearTimeout(joinTimer); setOnlineBusy(false); setOnlineErr('');
  $('#onlineHome').classList.add('hidden'); $('#onlineLobby').classList.remove('hidden');
  $('#onlineModeWrap').classList.toggle('hidden',!net.isHost);
  $('#lobbyCode').textContent=net.room; renderOnlinePlayers();
}
function broadcastLobby(){ netBroadcast({type:'lobby',players:net.players,room:net.room}); }
function handleNetData(data,conn){
  if(!data||!data.type) return;
  if(net.isHost){
    if(data.type==='hello'){
      if(net.active||net.conns.includes(conn)){ if(!net.conns.includes(conn)) conn.send({type:'busy'}); return; }
      if(net.players.length>=12){ conn.send({type:'full'}); return; }
      let nm=String(data.name||'لاعب').slice(0,16)||'لاعب', n=2; const base=nm;
      while(net.players.includes(nm)) nm=base.slice(0,13)+' '+(n++);
      if(/^\d{8}$/.test(String(data.id||''))&&Backend.configured()) Backend.getBan(String(data.id)).then(b=>{ if(b){ try{ conn.send({type:'banned'}); }catch(_){} setTimeout(()=>{ try{ conn.close(); }catch(_){} },300); } }).catch(()=>{});
      const idx=net.players.length; net.players.push(nm); net.conns[idx]=conn; conn._idx=idx;
      conn.send({type:'joined',index:idx,players:net.players,room:net.room});
      broadcastLobby(); renderOnlinePlayers(); toast(`${nm} انضم للغرفة`);
    }else if(data.type==='vote' && net.active){
      registerOnlineVote(conn._idx,data.suspect);
    }
    return;
  }
  if(data.type==='banned'){ checkBan().catch(()=>{}); return; }
  if(data.type==='joined'){
    net.myIndex=data.index; net.players=data.players; net.room=data.room; showOnlineLobby(); toast('تم دخول الغرفة');
  }else if(data.type==='lobby'){
    net.players=data.players; net.room=data.room; if(data.index!=null) net.myIndex=data.index; renderOnlinePlayers();
  }else if(data.type==='full'){ failJoin('الغرفة ممتلئة'); }
  else if(data.type==='busy'){ failJoin('اللعبة بدأت بالفعل في هذه الغرفة'); }
  else if(data.type==='abort'){ abortOnlineGame(data.reason); }
  else if(data.type==='start'){ applyOnlineStart(data); }
  else if(data.type==='stage'){
    stage=data.stage;
    if(stage>=7) startVoting(); else { if($('#screen-case').classList.contains('active')) renderStage(); }
  }else if(data.type==='socialVote'){ startVoting(); }
  else if(data.type==='progress'){
    $('#voteProgressText').textContent=`${data.count} / ${data.total}`;
    $('#voteProgressBar').style.width=(data.count/data.total*100)+'%';
  }else if(data.type==='result'){ applyOnlineResult(data); }
}
function startOnlineGame(){
  if(!net.isHost || net.players.length<3) return;
  const mode='classic';
  const guilty=Math.floor(Math.random()*net.players.length);
  const roles=net.players.map((_,i)=>i===guilty?'guilty':'innocent');
  const c=generateCase(net.players.length,guilty);
  c.chars.forEach((ch,i)=>{ch.player=net.players[i];});
  net.active=true; net.gameMode=mode; net.roles=roles; net.started=true; net.resultApplied=false; net.onlineVotes={};
  state.mode=mode; currentCase=c;
  const publicCase={...c}; delete publicCase.culprit; delete publicCase.motive;
  net.conns.forEach((conn,i)=>{
    if(conn&&conn.open) conn.send({type:'start',gameMode:mode,players:net.players,caseData:publicCase,role:roles[i],myIndex:i});
  });
  enterOnlineGame(roles[0],0,c);
}

/* واجهة الغرف الأونلاين: إنشاء/دخول/لوبي */
const PEER_PREFIX='almothneb-';
let joinTimer=null, onlineBusy=false;
function setOnlineErr(m){ const el=$('#onlineErr'); if(el) el.textContent=m||''; }
function setOnlineBusy(b){ onlineBusy=!!b; ['createRoomBtn','joinRoomBtn'].forEach(id=>{ const el=$('#'+id); if(el) el.disabled=!!b; }); }
function freshNet(){ return {active:false,isHost:false,room:'',peer:null,conn:null,conns:[],players:[],myIndex:0,gameMode:'classic',role:null,onlineVotes:{},started:false,resultApplied:false}; }
function teardownRoom(){
  clearTimeout(joinTimer); const old=net; net=freshNet();
  try{ if(old.conn) old.conn.close(); }catch(e){}
  try{ (old.conns||[]).forEach(c=>{ try{ c&&c.close(); }catch(e){} }); }catch(e){}
  try{ if(old.peer) old.peer.destroy(); }catch(e){}
  setOnlineStatus(false); setOnlineBusy(false); setOnlineErr('');
  $('#onlineLobby').classList.add('hidden'); $('#onlineHome').classList.remove('hidden');
}
function failJoin(msg){
  const had=net.peer; teardownRoom(); setOnlineErr(msg); if(had) toast(msg);
}
function watchPeer(peer){
  peer.on('disconnected',()=>{ if(net.peer!==peer) return; setOnlineStatus(false); try{ if(!peer.destroyed) peer.reconnect(); }catch(e){} });
  peer.on('open',()=>{ if(net.peer===peer) setOnlineStatus(true); });
}
/* رسالة الشبكة + كود الخطأ الحقيقي من Firebase */
function netMsg(key,e,detail){ const d=detail||(e?Backend.describeError(e):''); return t(key)+(d?'\n['+d+']':''); }
async function createRoom(){
  if(onlineBusy||!state.account) return;
  setOnlineErr(''); setOnlineBusy(true);
  try{ if(await checkBan()){ setOnlineBusy(false); return; } }catch(e){ setOnlineBusy(false); return setOnlineErr(Backend.configured()?netMsg('err_net',e):t('err_noserver')); }
  try{ await loadPeerJS(); }catch(e){ setOnlineBusy(false); setOnlineErr(e.message); return; }
  const attempt=tries=>{
    const code=genRoomCode(), peer=new window.Peer(PEER_PREFIX+code);
    net=Object.assign(freshNet(),{isHost:true,room:code,peer,players:[state.account.name],myIndex:0});
    watchPeer(peer);
    peer.on('open',()=>{ if(net.peer===peer) showOnlineLobby(); });
    peer.on('connection',conn=>{
      if(net.peer!==peer) return;
      conn.on('data',d=>handleNetData(d,conn));
      conn.on('close',()=>onGuestLeft(conn));
      conn.on('error',()=>onGuestLeft(conn));
    });
    peer.on('error',e=>{
      if(net.peer!==peer) return;
      if(e&&e.type==='unavailable-id'&&tries<4){ try{ peer.destroy(); }catch(_){} attempt(tries+1); return; }
      teardownRoom(); setOnlineErr('تعذر إنشاء الغرفة. تأكد من الإنترنت وحاول مرة أخرى.');
    });
  };
  attempt(0);
}
async function joinRoom(){
  if(onlineBusy||!state.account) return;
  const code=$('#roomCodeInput').value.trim().toUpperCase();
  if(!/^[A-HJ-NP-Z2-9]{5}$/.test(code)){ sfx.error(); return setOnlineErr('اكتب كود الغرفة المكوّن من 5 خانات'); }
  setOnlineErr(''); setOnlineBusy(true);
  try{ if(await checkBan()){ setOnlineBusy(false); return; } }catch(e){ setOnlineBusy(false); return setOnlineErr(Backend.configured()?netMsg('err_net',e):t('err_noserver')); }
  try{ await loadPeerJS(); }catch(e){ setOnlineBusy(false); setOnlineErr(e.message); return; }
  const peer=new window.Peer();
  net=Object.assign(freshNet(),{isHost:false,room:code,peer});
  watchPeer(peer);
  joinTimer=setTimeout(()=>{ if(net.peer===peer) failJoin('تعذر الوصول للغرفة. تأكد من الكود وحاول مرة أخرى.'); },12000);
  peer.on('open',()=>{
    if(net.peer!==peer) return;
    const conn=peer.connect(PEER_PREFIX+code,{reliable:true}); net.conn=conn;
    conn.on('open',()=>{ if(net.peer===peer) conn.send({type:'hello',name:state.account.name,id:state.account.id}); });
    conn.on('data',d=>{ if(net.peer===peer) handleNetData(d,conn); });
    conn.on('close',()=>onHostLost(peer));
    conn.on('error',()=>onHostLost(peer));
  });
  peer.on('error',e=>{
    if(net.peer!==peer) return;
    failJoin(e&&e.type==='peer-unavailable'?'الغرفة غير موجودة. راجع الكود.':'تعذر الاتصال. حاول مرة أخرى.');
  });
}
function onHostLost(peer){
  if(net.peer!==peer) return;
  teardownRoom(); toast('انقطع الاتصال بالمضيف'); showScreen('online');
}
function abortOnlineGame(reason){
  net.active=false; net.started=false;
  $('#onlineSocialRole').classList.add('hidden');
  toast(reason||'أُلغيت اللعبة');
  showScreen('online'); $('#onlineHome').classList.add('hidden'); $('#onlineLobby').classList.remove('hidden');
  renderOnlinePlayers();
}
function onGuestLeft(conn){
  if(conn._left||!net.isHost) return; conn._left=true;
  const idx=net.conns.indexOf(conn); if(idx<1) return;
  const name=net.players[idx];
  net.players.splice(idx,1); net.conns.splice(idx,1);
  for(let i=1;i<net.conns.length;i++) if(net.conns[i]) net.conns[i]._idx=i;
  const wasActive=net.active;
  if(wasActive){ net.active=false; net.started=false; }
  net.conns.forEach((c,i)=>{ if(c&&c.open){ try{
    c.send({type:'lobby',players:net.players,room:net.room,index:i});
    if(wasActive) c.send({type:'abort',reason:`غادر ${name} اللعبة فأُلغيت الجولة`});
  }catch(e){} } });
  toast(wasActive?`غادر ${name} — أُلغيت الجولة`:`${name} غادر الغرفة`);
  if(wasActive) abortOnlineGame(`غادر ${name} اللعبة فأُلغيت الجولة`); else renderOnlinePlayers();
}
$('#btnOnline').onclick=()=>{
  if(!net.room){ $('#onlineLobby').classList.add('hidden'); $('#onlineHome').classList.remove('hidden'); setOnlineErr(''); }
  showScreen('online');
};
$('#createRoomBtn').onclick=createRoom;
$('#joinRoomBtn').onclick=joinRoom;
$('#roomCodeInput').addEventListener('keydown',e=>{ if(e.key==='Enter') joinRoom(); });
$('#roomCodeInput').addEventListener('input',e=>{ e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''); });
$('#startOnlineBtn').onclick=startOnlineGame;
$('#leaveRoomBtn').onclick=teardownRoom;
$('#onlineBackBtn').onclick=()=>{ if(!net.active) teardownRoom(); showScreen('menu'); };
$('#lobbyCodeBtn').onclick=()=>{ if(net.room) copyText(net.room).then(()=>toast('تم نسخ كود الغرفة')); };
function applyOnlineStart(data){
  net={...net,active:true,isHost:false,gameMode:data.gameMode,players:data.players,myIndex:data.myIndex,role:data.role,resultApplied:false,onlineVotes:{}};
  state.mode=data.gameMode; currentCase=data.caseData||null;
  enterOnlineGame(data.role,data.myIndex,data.caseData);
}
function enterOnlineGame(role,idx,c){
  detectiveIndex=-1; stage=0; revealedEvidence=0; voteIndex=idx; votes=[]; selectedSuspect=null;
  net.role=role;
  const me=currentCase.chars[idx];
  if(net.gameMode==='social'){
    $('#onlineSocialRole').classList.remove('hidden');
    $('#onlineSocialRole').textContent='دورك السري: '+(role==='guilty'?'المذنب 🕶️':'بريء 🙂');
    $('#socialVoteBtn').disabled=!net.isHost;
    $('#socialVoteBtn').textContent=net.isHost?'بدء التصويت للجميع':'بانتظار المضيف...';
    showScreen('social');
  }else{
    $('#caseTitle').textContent=currentCase.title;
    $('.detective-card').style.display='none';
    $('#onlineRoleBadge').classList.remove('hidden');
    $('#onlineRoleBadge').textContent=`أنت: ${me.name} — ${me.job} — ${role==='guilty'?'مجرم':'بريء'}`;
    showScreen('case'); renderStage();
  }
  sfx.role();
}
$('#socialVoteBtn').onclick=()=>{
  if(net.active){
    if(!net.isHost) return toast('بانتظار المضيف');
    netBroadcast({type:'socialVote'}); startVoting();
  }else startVoting();
};
/* ---------- ROLE ASSIGNMENT ---------- */
function assignRoles(){
  state.mode='classic';
  const order=shuffle([...Array(players.length).keys()]);
  detectiveIndex=order[0];
  const suspectIds=players.map((_,i)=>i).filter(i=>i!==detectiveIndex);
  const guiltyIndex=order[1];
  roles={}; players.forEach((p,i)=>{roles[i]= i===guiltyIndex?'guilty': i===detectiveIndex?'detective':'innocent';});
  currentCase=generateCase(suspectIds.length,suspectIds.indexOf(guiltyIndex));
  currentCase.chars.forEach((ch,j)=>{ch.player=players[suspectIds[j]];});
  stage=0; revealedEvidence=0; voteIndex=0; votes=[]; selectedSuspect=null;
  let roleIndex=0;
  const clear=()=>['#roleEmoji','#roleTitle','#roleDesc','#roleTip'].forEach(q=>$(q).textContent='');
  const passTo=title=>{
    $('#roleCard').classList.add('hidden'); clear();
    $('#hideRoleBtn').classList.add('hidden');
    $('#rolePassTitle').textContent=title;
    $('#rolePassName').textContent=players[roleIndex];
    $('#showRoleBtn').textContent='أظهر بطاقتي السرية';
    $('#showRoleBtn').classList.remove('hidden');
    $('#showRoleBtn').onclick=showRole;
  };
  const showRole=()=>{
    const role=roles[roleIndex];
    $('#roleCard').classList.remove('hidden');
    $('#roleStamp').textContent=`اللاعب ${roleIndex+1}`;
    if(role==='detective'){
      $('#roleEmoji').textContent=''; $('#roleTitle').textContent='محقق';
      $('#roleDesc').textContent='ستحكي الجريمة وتدير التحقيق. أنت لا تعرف من المجرم.';
      $('#roleTip').textContent='';
    }else{
      const ch=currentCase.chars[suspectIds.indexOf(roleIndex)];
      $('#roleEmoji').textContent=role==='guilty'?'🕶️':'🙂';
      $('#roleTitle').textContent=role==='guilty'?'مجرم':'بريء';
      $('#roleDesc').textContent=`أنت: ${ch.name} — ${ch.job}`;
      $('#roleTip').textContent=role==='guilty'?'لا تكشف هويتك، ووجّه الشك بعيدًا عنك.':'حقق مع الباقين واكتشف المجرم.';
    }
    $('#showRoleBtn').classList.add('hidden');
    $('#hideRoleBtn').classList.remove('hidden');
    sfx.role();
  };
  $('#hideRoleBtn').onclick=()=>{
    roleIndex++;
    if(roleIndex<players.length) return passTo('مرر الجهاز إلى اللاعب التالي');
    roleIndex=detectiveIndex;
    passTo('المحقق هو');
    $('#showRoleBtn').textContent='الجهاز مع المحقق — ابدأ القضية';
    $('#showRoleBtn').onclick=startInvestigation;
  };
  passTo('مرر الجهاز إلى اللاعب');
  showScreen('roles');
}

function startSocial(){
  $('#onlineSocialRole').classList.add('hidden');
  $('#socialVoteBtn').disabled=false;
  $('#socialVoteBtn').textContent='بدء التصويت السري';
  showScreen('social'); sfx.step();
}

/* ---------- CASE GENERATOR ---------- */
const caseTypes=[
 {type:'سرقة مقتنيات ثمينة',places:['متحف المدينة القديم','قصر آل الرحبي','معرض الياقوتة'],icon:'💎',item:'الياقوتة الحمراء',scene:'🏛️'},
 {type:'اختفاء شخصية',places:['فندق الواحة','قطار الليل السريع','مدرسة النخبة'],icon:'🕯️',item:'ساعة فضية',scene:'🌙'},
 {type:'لغز قصر مغلق',places:['قصر الضباب','قصر المرايا','قصر الجبل'],icon:'🏰',item:'رسالة ممزقة',scene:'🏰'},
 {type:'سرقة فندق فاخر',places:['فندق السفير','فندق الليلك','منتجع الشاطئ'],icon:'🏨',item:'عقد الماس',scene:'🏨'},
 {type:'قضية متحف',places:['متحف الفنون','متحف التاريخ','متحف العلوم'],icon:'🖼️',item:'لوحة الفجر',scene:'🖼️'},
 {type:'سر في مدرسة',places:['مدرسة الأمل','أكاديمية النخيل','ثانوية الرواد'],icon:'🎒',item:'دفتر العلامات',scene:'🏫'},
 {type:'أسرار شركة',places:['شركة النور القابضة','مبنى الابتكار','مقر الأفق'],icon:'💼',item:'قرص مشفر',scene:'🏢'},
 {type:'لغز القطار',places:['قطار الصحراء','قطار الساحل','قطار الجبال'],icon:'🚂',item:'حقيبة جلدية',scene:'🚂'},
 {type:'غرفة مغلقة',places:['شقة الطابق الأخير','مكتب المحامي','استوديو الفنان'],icon:'🚪',item:'مفتاح نحاسي',scene:'🚪'}
];
const firstNames=['سالم','نورة','خالد','ليان','فهد','مريم','يوسف','دانة','راشد','هند','عمر','سارة','طلال','جود','ماجد','ريم'];
const lastNames=['الحربي','العتيبي','الشمري','القحطاني','المالكي','الدوسري','الزهراني','الغامدي','العنزي','السبيعي'];
const jobs=['مدير المعرض','حارس الليل','خبير الآثار','صحفي استقصائي','طاهي الفندق','مهندس الصيانة','سكرتيرة المدير','سائق خاص','بائعة التحف','طبيب الفندق','مدرب المدرسة','محاسب الشركة'];
const traits=['معطف رمادي','وشاح أخضر','حقيبة جلدية بنية','ساعة فضية','قبعة سوداء','حذاء طيني','قفازات زرقاء','نظارة دائرية','قلادة ذهبية','مظلة حمراء'];
const motives=['دين كبير خفي','غيرة قديمة','سرقة سبقته شهرة','تهديد بإقالته','ميراث متنازع عليه','رسالة تهديد مجهولة','صفقة فاشلة','انتقام بسبب خيانة'];
const palettes=['#7c4dff','#e57373','#4db6ac','#ffb74d','#7986cb','#ba68c8','#4fc3f7','#aed581'];
const faces=['🧑‍💼','👩‍🔬','🧑‍🎨','👨‍🔧','👩‍💼','🧑‍🍳','👨‍🏫','👩‍✈️'];

function pick(a){return a[Math.floor(Math.random()*a.length)];}
function shuffle(a){const x=[...a];for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];}return x;}
function generateCase(n,forced){
  const ct=pick(caseTypes);
  const place=pick(ct.places);
  const count=n;
  const culprit=forced!=null?forced:Math.floor(Math.random()*count);
  const names=shuffle(firstNames).slice(0,count).map(f=>f+' '+pick(lastNames));
  const jobsPool=shuffle(jobs);
  const spots=shuffle(['المدخل الرئيسي','الردهة','غرفة الأرشيف','الممر الجانبي','القاعة','مكتب الاستقبال']);
  const marks=shuffle(traits);
  const mark=marks[0], spot=spots[0];
  const others=shuffle([...Array(count).keys()].filter(i=>i!==culprit));
  const chars=Array.from({length:count},(_,i)=>{
    const miss=i===culprit?-1:others.indexOf(i)%3;
    return {
      name:names[i], job:jobsPool[i%jobsPool.length], face:faces[i%faces.length], color:palettes[i%palettes.length],
      trait:miss===0?pick(marks.slice(1)):mark,
      place:miss===1?pick(spots.slice(1)):spot,
      arrived:`8:${10+Math.floor(Math.random()*45)} مساءً`,
      lastSeen:`9:${miss===2?45+Math.floor(Math.random()*14):16+Math.floor(Math.random()*13)} مساءً`,
      secret:pick(['يخفي خلافًا ماليًا','لديه موعد سري','يعرف شيئًا عن الماضي','تلقى رسالة غريبة','كان متوترًا طوال اليوم'])
    };
  });
  const [w1,w2]=shuffle(chars);
  const motive=pick(motives);
  const time='9:30 مساءً';
  const object=ct.item;
  const title=`${ct.type}: ${object} في ${place}`;
  const story=`في ${place}، كان الجميع يستعدون لإنهاء اليوم حين لاحظ المسؤول أن ${object} لم يعد في مكانه المخصص. المكان مرتب، ولا توجد آثار عنف أو اقتحام، لكن شيئًا واحدًا مؤكد: القطعة كانت موجودة قبل الساعة ${time} بقليل.\n\nالأبواب كانت مغلقة، والكاميرات لا تغطي الزاوية التي حدث فيها العبث. ${count} أشخاص كانوا في المبنى خلال الفترة الزمنية نفسها، ولكل منهم وظيفة ومهمة مختلفة، وكل منهم يؤكد أنه لم يقترب من المكان.\n\nالأدلة المتاحة لا تتهم أحدًا مباشرة؛ بعضها يخص أكثر من شخص، وبعضها قد يكون مجرد مصادفة. المطلوب هو ترتيب الأوقات، ومقارنة الشهادات، وفصل الدليل الحقيقي عن الدليل المضلل.\n\nالمذنب بين هذه الشخصيات، لكنه ليس الشخص الذي يبدو الأكثر توترًا بالضرورة. اقرأوا كل شيء ببطء: الوظيفة، آخر مكان ظهر فيه كل شخص، وتوقيت كل شهادة.`;
  const evidence=[
    {icon:'🔎',title:'حالة مكان الحادث',desc:`لا توجد آثار اقتحام، وخدش صغير على القفل يشير إلى استخدام مفتاح.`},
    {icon:'⏱️',title:'نافذة الحدوث',desc:`${object} كان في مكانه عند ${time}، واختفى خلال عشر دقائق. من ظل ظاهرًا للشهود بعد 9:40 لم يغب عن أعينهم لحظة.`},
    {icon:'🧵',title:'أثر في المكان',desc:`وُجد قرب المكان أثر يطابق: ${mark}.`},
    {icon:'👣',title:'اتجاه الحركة',desc:`آثار الأقدام تدل على أن الفاعل جاء من ناحية: ${spot}.`},
    {icon:'🧾',title:'سجل الحضور',desc:`الموجودون: ${chars.map(c=>c.name).join('، ')}.`},
    {icon:'🧤',title:'أثر قديم',desc:`عُثر على منديل قرب الباب، لكن الكاميرا أكدت أنه سقط في اليوم السابق.`}
  ];
  const witnesses=[w1,w2].map(w=>({name:w.name,text:`وصلت ${w.arrived}، وكان مكاني ${w.place}. لم أرَ من اقترب من ${object}.`}));
  const contradictions=[
    `دليل واحد لا يكفي: قارنوا الأثر والمكان وتوقيت الاختفاء معًا.`
  ];
  return {title,place,type:ct.type,icon:ct.icon,scene:ct.scene,story,time,object,chars,culprit,motive,evidence,witnesses,contradictions};
}
/* ---------- INVESTIGATION ---------- */
const stageNames=['المقدمة','الشخصيات','الأدلة الأولية','التحقيق الرسمي','الأدلة الإضافية','الشهادات والتناقضات','تحليل الأدلة','التصويت النهائي'];
function startInvestigation(){
  stage=0; revealedEvidence=0;
  $('.detective-card').style.display=''; $('#onlineRoleBadge').classList.add('hidden');
  $('#caseTitle').textContent=currentCase.title;
  $('#detectiveName').textContent=detectiveIndex>=0?players[detectiveIndex]:'لا يوجد محقق';
  showScreen('case');
  renderStage();
  sfx.step();
}
function renderTracker(){
  $('#stageTracker').innerHTML=stageNames.map((s,i)=>`<div class="stage-item ${i<stage?'done':''} ${i===stage?'active':''}"><span class="stage-dot">${i<stage?'✓':i+1}</span><span>${s}</span></div>`).join('');
}
function caseLog(msg){
  const log=$('#caseLog'); if(!log)return;
  const div=document.createElement('div'); div.className='log-entry'; div.textContent=msg;
  log.prepend(div);
}
function onlineAdvanceStage(){
  stage++; sfx.step();
  netBroadcast({type:'stage',stage});
  if(stage>=7) startVoting(); else renderStage();
}
function renderStage(){
  renderTracker();
  const c=currentCase, main=$('#caseContent');
  let html='';
  if(stage===0){
    html=`<div class="scene-art">${c.scene}</div><div class="chapter">الفصل الأول • مكان الحادث</div><h3 class="stage-title">${c.title}</h3><div class="story-box">${c.story.split('\n\n').map(p=>`<p>${p}</p>`).join('')}</div>
    <div class="case-actions"><span></span><button class="btn btn-primary" id="nextStageBtn">ابدأ التحقيق ←</button></div>`;
    caseLog('تم فتح القضية: '+c.title);
  }else if(stage===1){
    html=`<div class="chapter">الفصل الثاني • المشتبه بهم</div><h3 class="stage-title">من الموجود في المكان؟</h3><p class="stage-text">هذه الشخصيات كانت قريبة من مسرح الحادث. استمع جيدًا.</p>
    <div class="char-grid">${c.chars.map(ch=>`<div class="char-card"><div class="char-face" style="--face:${ch.color}">${ch.face}</div><h4>${ch.name}</h4><small>${ch.job}${ch.player?' • '+escapeHtml(ch.player):''}</small><p>🚪 الحضور: ${ch.arrived}</p><p>⏱️ الاختفاء: ${ch.lastSeen}</p><p>📍 مكانه: ${ch.place}</p><p>🧷 معه: ${ch.trait}</p><p>${ch.secret}</p></div>`).join('')}</div>
    <div class="case-actions"><button class="btn btn-ghost" data-nav="prev">→ السابق</button><button class="btn btn-primary" id="nextStageBtn">عرض الأدلة الأولية ←</button></div>`;
    caseLog(`تم التعرف على ${c.chars.length} شخصيات.`);
  }else if(stage===2){
    html=`<div class="chapter">الفصل الثالث • الأدلة الأولية</div><h3 class="stage-title">أول خيوط القضية</h3><p class="stage-text">هذه الأدلة متاحة الآن. اقرأوها بصوت مسموع وناقشوا ما تعنيه قبل الانتقال.</p>
    <div class="evidence-list">${c.evidence.slice(0,2).map((e,i)=>evidenceCard(e,i,true)).join('')}</div>
    <div class="case-actions"><button class="btn btn-ghost" data-nav="prev">→ السابق</button><button class="btn btn-primary" id="nextStageBtn">بدء التحقيق الرسمي ←</button></div>`;
    revealedEvidence=Math.max(revealedEvidence,2); caseLog('تم عرض دليلين أوليين.');
  }else if(stage===3){
    html=`<div class="chapter">الفصل الرابع • التحقيق الرسمي</div><h3 class="stage-title">الجولة الأولى</h3><p class="stage-text">حان وقت زيارة مسرح الحادث واستجواب الشهود. ظهرت أدلة جديدة، لكن لا تتعجل في الحكم.</p>
    <div class="evidence-list">${c.evidence.slice(2,4).map((e,i)=>evidenceCard(e,i+2,true)).join('')}</div>
    <div class="case-actions"><button class="btn btn-ghost" data-nav="prev">→ السابق</button><button class="btn btn-primary" id="nextStageBtn">متابعة التحقيق ←</button></div>`;
    revealedEvidence=Math.max(revealedEvidence,4); caseLog('ظهرت أدلة الجولة الأولى.');
  }else if(stage===4){
    html=`<div class="chapter">الفصل الخامس • الأدلة الإضافية</div><h3 class="stage-title">خيوط تتقاطع</h3><p class="stage-text">كل دليل يضيف جزءًا من الصورة. اربطوا بين التوقيت، الملابس، والدافع. أحد الأدلة قد يكون مضللًا.</p>
    <div class="evidence-list">${c.evidence.slice(4,6).map((e,i)=>evidenceCard(e,i+4,true)).join('')}</div>
    <div class="case-actions"><button class="btn btn-ghost" data-nav="prev">→ السابق</button><button class="btn btn-primary" id="nextStageBtn">الاستماع للشهادات ←</button></div>`;
    revealedEvidence=Math.max(revealedEvidence,6); caseLog('ظهرت أدلة إضافية.');
  }else if(stage===5){
    html=`<div class="chapter">الفصل السادس • الشهادات</div><h3 class="stage-title">كلٌّ يقول شيئًا مختلفًا</h3><p class="stage-text">اقرأوا الشهادات وقارنوها بالأدلة. التناقض هو مفتاح الحقيقة.</p>
    <div class="evidence-list">${c.witnesses.map(w=>`<div class="evidence-card"><div class="ev-icon">🗣️</div><div><h4>${w.name}</h4><p>«${w.text}»</p></div></div>`).join('')}</div>
    <h4 style="margin:16px 0 8px">تناقضات ظاهرة</h4><div class="evidence-list">${c.contradictions.map(x=>`<div class="evidence-card"><div class="ev-icon">⚡</div><div><p>${x}</p></div></div>`).join('')}</div>
    <div class="case-actions"><button class="btn btn-ghost" data-nav="prev">→ السابق</button><button class="btn btn-primary" id="nextStageBtn">تحليل الأدلة ←</button></div>`;
    caseLog('تمت قراءة الشهادات والتناقضات.');
  }else if(stage===6){
    const all=[...c.evidence];
    html=`<div class="chapter">الفصل السابع • التحليل</div><h3 class="stage-title">اربطوا الخيوط</h3><p class="stage-text">هذه كل الأدلة التي جمعها الفريق. ناقشوا: من كان قادرًا على الوصول؟ من كذب؟ من لديه دافع؟ تذكروا أن دليلًا واحدًا قد يكون مضللًا.</p>
    <div class="evidence-list">${all.map((e,i)=>evidenceCard(e,i,false)).join('')}</div>
    <div class="case-actions"><button class="btn btn-ghost" data-nav="prev">→ السابق</button><button class="btn btn-gold" id="nextStageBtn">الانتقال إلى التصويت السري ←</button></div>`;
    revealedEvidence=all.length; caseLog('بدأ التحليل النهائي للأدلة.');
  }else if(stage===7){
    startVoting();
  }
  main.innerHTML=html;
  $$('#caseContent [data-nav="prev"]').forEach(b=>b.onclick=()=>{if(stage>0){stage--;sfx.step();renderStage();}});
  const next=$('#nextStageBtn');
  if(next){
    if(net.active){
      if(net.isHost){
        next.disabled=false;
        next.textContent = stage===6 ? 'فتح التصويت للجميع ←' : 'التالي للجميع ←';
        next.onclick=()=>onlineAdvanceStage();
      }else{
        next.disabled=true; next.textContent='بانتظار صاحب الغرفة...';
      }
    }else next.onclick=()=>{stage++; sfx.step(); renderStage();};
  }
  $$('#caseContent .evidence-card').forEach(el=>el.addEventListener('click',()=>{if(el.classList.contains('new')) el.classList.remove('new');}));
  $('#evidenceCount').textContent=revealedEvidence;
}
function evidenceCard(e,i,isNew){
  return `<div class="evidence-card ${isNew?'new':''}"><div class="ev-icon">${e.icon}</div><div><h4>${e.title}</h4><p>${e.desc}</p></div></div>`;
}
$('#evidenceBookBtn').onclick=()=>{
  if(!currentCase) return toast('لا توجد قضية مفتوحة');
  const shown=currentCase.evidence.slice(0,revealedEvidence);
  $('#drawerBody').innerHTML=shown.length?shown.map(e=>evidenceCard(e,0,false)).join(''):'<div class="empty-state">لم تُكتشف أدلة بعد.</div>';
  $('#evidenceDrawer').classList.remove('hidden');
};
$('#closeDrawer').onclick=()=>$('#evidenceDrawer').classList.add('hidden');
$('#pauseExitBtn').onclick=()=>{
  modal('الخروج من القضية؟','سيتم حفظ تقدمك الحالي، ويمكنك العودة لاحقًا من القائمة.','', 'حسنًا');
  $('#modalOk').onclick=()=>{ $('#modal').classList.add('hidden'); showScreen('menu'); };
};

/* ---------- VOTING ---------- */
function votingSuspects(){
  if((net.active&&net.gameMode==='social')||(!net.active&&state.mode==='social')){
    const names=net.active?net.players:players;
    return names.map((p,i)=>({name:p,job:'مشتبه به',face:['🧑‍💼','👩‍🔬','🧑‍🎨','👨‍🔧','👩‍💼','🧑‍🍳','👨‍🏫','👩‍✈️'][i%8],color:palettes[i%palettes.length],playerIndex:i}));
  }
  return currentCase.chars;
}
function startVoting(){
  if(botMode){
    voteIndex=0; votes=[]; selectedSuspect=null;
    $('#onlineVoteWait').classList.add('hidden'); $('#suspectGrid').classList.remove('hidden'); $('#confirmVoteBtn').classList.remove('hidden');
    $('#voterName').textContent='أنت — اختر المتهم'; $('#voteProgressText').textContent='صوتك فقط'; $('#voteProgressBar').style.width='0%';
    $('#screen-vote h2').textContent='من هو المذنب؟'; renderSuspects(); $('#confirmVoteBtn').disabled=true; showScreen('vote'); return;
  }
  if(net.active){
    voteIndex=net.myIndex; votes=[]; selectedSuspect=null; net.onlineVotes={};
    $('#onlineVoteWait').classList.add('hidden');
    $('#suspectGrid').classList.remove('hidden');
    $('#confirmVoteBtn').classList.remove('hidden');
    $('#confirmVoteBtn').disabled=true;
    $('#voteProgressText').textContent=`0 / ${net.players.length}`;
    $('#voteProgressBar').style.width='0%';
    $('#voterName').textContent=net.players[net.myIndex]||'أنت';
    $('#screen-vote h2').textContent = net.gameMode==='social' ? 'من هو المذنب بين اللاعبين؟' : 'من هو المذنب؟';
    renderSuspects(); showScreen('vote'); sfx.vote(); return;
  }
  voteIndex=0; votes=[]; selectedSuspect=null;
  $('#voterName').textContent=players[0];
  $('#voteProgressText').textContent=`0 / ${players.length}`;
  $('#voteProgressBar').style.width='0%';
  $('#screen-vote h2').textContent = state.mode==='social' ? 'من هو المذنب بين اللاعبين؟' : 'من هو المذنب؟';
  renderSuspects();
  $('#confirmVoteBtn').disabled=true;
  showScreen('vote');
  sfx.vote();
}
function renderSuspects(){
  const list=votingSuspects();
  $('#suspectGrid').innerHTML=list.map((ch,i)=>{
    const self=((net.active?net.gameMode:state.mode)==='social') && i===voteIndex;
    return `<button class="suspect-btn ${selectedSuspect===i?'selected':''}" data-sus="${i}" ${self?'disabled title="لا يمكنك التصويت لنفسك"':''}><div class="sus-face" style="background:${ch.color}">${ch.face}</div><b>${ch.name}</b><small style="font-size:.62rem;color:var(--muted)">${self?'أنت':ch.job}</small></button>`;
  }).join('');
  $$('.suspect-btn').forEach(b=>b.onclick=()=>{
    if(b.disabled) return;
    selectedSuspect=+b.dataset.sus;
    $$('.suspect-btn').forEach(x=>x.classList.remove('selected'));
    b.classList.add('selected'); $('#confirmVoteBtn').disabled=false; 
  });
}
$('#confirmVoteBtn').onclick=()=>{
  if(selectedSuspect===null) return;
  if(botMode){ const s=selectedSuspect; finishBotVote(s); return; }
  if(net.active){
    if(net.isHost) registerOnlineVote(net.myIndex,selectedSuspect);
    else if(net.conn&&net.conn.open) net.conn.send({type:'vote',suspect:selectedSuspect});
    $('#suspectGrid').classList.add('hidden');
    $('#confirmVoteBtn').classList.add('hidden');
    $('#onlineVoteWait').classList.remove('hidden');
    $('#voteProgressText').textContent=`1 / ${net.players.length}`;
    $('#voteProgressBar').style.width=(1/net.players.length*100)+'%';
    sfx.vote(); return;
  }
  votes.push({player:voteIndex,suspect:selectedSuspect});
  voteIndex++;
  $('#voteProgressText').textContent=`${voteIndex} / ${players.length}`;
  $('#voteProgressBar').style.width=(voteIndex/players.length*100)+'%';
  sfx.vote();
  if(voteIndex>=players.length){ finishVoting(); return; }
  $('#voterName').textContent=players[voteIndex];
  selectedSuspect=null;
  renderSuspects();
  $('#confirmVoteBtn').disabled=true;
  toast(`تم تسجيل صوت ${players[voteIndex-1]} بسرية`);
};

/* ---------- RESULTS ---------- */

function registerOnlineVote(idx,suspect){
  if(idx==null||suspect==null) return;
  net.onlineVotes[idx]=suspect;
  const count=Object.keys(net.onlineVotes).length;
  netBroadcast({type:'progress',count,total:net.players.length});
  $('#voteProgressText').textContent=`${count} / ${net.players.length}`;
  $('#voteProgressBar').style.width=(count/net.players.length*100)+'%';
  if(count>=net.players.length) setTimeout(finishOnlineVoting,250);
}
function finishOnlineVoting(){
  const suspects=votingSuspects();
  const tally=Array(suspects.length).fill(0);
  Object.values(net.onlineVotes).forEach(s=>{ if(tally[s]!=null) tally[s]++; });
  const max=Math.max(...tally);
  const top=tally.map((n,i)=>n===max?i:-1).filter(i=>i>=0);
  const guiltyIndex=net.gameMode==='social'?net.roles.indexOf('guilty'):currentCase.culprit;
  const innocentsWin=top.length===1&&top[0]===guiltyIndex;
  const reward=innocentsWin?100:40;
  const data={type:'result',innocentsWin,culpritIndex:guiltyIndex,tally,top,reward,motive:currentCase&&currentCase.motive};
  netBroadcast(data);
  applyOnlineResult(data);
}
function applyOnlineResult(data){
  if(net.resultApplied) return;
  net.resultApplied=true;
  if(data.motive) currentCase.motive=data.motive;
  const suspects=votingSuspects();
  const culprit=suspects[data.culpritIndex];
  state.coins+=data.reward; state.stats.cases++;
  if(data.innocentsWin) state.stats.wins++; else state.stats.culpritWins++;
  const title=net.gameMode==='social'?'جلسة أونلاين: '+net.players.join(' ضد '):currentCase.title;
  state.archive.unshift({title,date:new Date().toLocaleDateString('ar-EG'),culprit:culprit.name,win:data.innocentsWin,reward:data.reward});
  state.archive=state.archive.slice(0,12);
  addBattleProgress(data.innocentsWin?110:45,0);
  save();
  renderResult(data.innocentsWin,culprit,data.tally,data.reward,data.top);
  const again=$('#playAgainBtn'), back=$('#backMenuBtn');
  if(again){ again.textContent='العودة للغرفة'; again.onclick=()=>{ net.active=false; showScreen('online'); $('#onlineHome').classList.add('hidden'); $('#onlineLobby').classList.remove('hidden'); renderOnlinePlayers(); }; }
  if(back){ back.textContent='القائمة الرئيسية'; back.onclick=()=>{ net.active=false; showScreen('menu'); }; }
}

function finishBotVote(selected){
 const n=currentCase.chars.length;
 votes=[{suspect:selected}];
 for(let b=1;b<n;b++){
  let pick;
  do{pick=Math.floor(Math.random()*n);}while(pick===b||(b===currentCase.culprit&&pick===currentCase.culprit));
  votes.push({suspect:pick});
 }
 finishVoting();
}
function finishVoting(){
  const suspects=votingSuspects();
  const tally=Array(suspects.length).fill(0);
  votes.forEach(v=>tally[v.suspect]++);
  const max=Math.max(...tally);
  const top=tally.map((n,i)=>n===max?i:-1).filter(i=>i>=0);
  const guiltyIndex = state.mode==='social'
    ? +Object.keys(roles).find(k=>roles[k]==='guilty')
    : currentCase.culprit;
  const caught = top.length===1 && top[0]===guiltyIndex;
  const innocentsWin=caught;
  const culprit=suspects[guiltyIndex];
  const reward=innocentsWin?100:40;
  state.coins+=reward;
  state.stats.cases++;
  if(innocentsWin) state.stats.wins++; else state.stats.culpritWins++;
  const caseTitle = state.mode==='social' ? 'جلسة اتهام: '+players.join(' ضد ') : currentCase.title;
  state.archive.unshift({title:caseTitle,date:new Date().toLocaleDateString('ar-EG'),culprit:culprit.name,win:innocentsWin,reward});
  state.archive=state.archive.slice(0,12);
  addBattleProgress(innocentsWin?110:45,0);
  save();
  renderResult(innocentsWin,culprit,tally,reward,top);
}
function renderResult(innocentsWin,culprit,tally,reward,top){
  const tie=top.length>1;
  const suspects=votingSuspects();
  const social=state.mode==='social';
  const motiveText=social?'لاعب مذنب ضمن مجموعة مشتبهين':currentCase.motive;
  const clueText=social?'الاعتراف جاء بعد تحليل تصرفات اللاعبين ونتيجة التصويت السري.':('الأدلة كانت تشير إليه عبر: '+currentCase.evidence[1].title+' و'+currentCase.evidence[2].title+' و'+currentCase.evidence[3].title+'.');
  $('#resultContent').innerHTML=`
    <div class="result-wrap">
      <div class="eyebrow">نهاية ${social?'الجلسة':'القضية'}</div>
      <div class="result-banner ${innocentsWin?'win':'lose'}">${innocentsWin?'🎉 فاز الأبرياء!':'🕶️ فاز المذنب!'}</div>
      <p class="muted">${innocentsWin?'تم اتهام المذنب الحقيقي بالأغلبية. عدالة تحققت.':'لم يتم اتهام المذنب الحقيقي. نجح في تضليل المجموعة.'}</p>
      <div class="culprit-reveal">
        <div class="big-face">${culprit.face}</div>
        <small>${social?'اللاعب المذنب':'المذنب الحقيقي'}</small>
        <h3>${culprit.name}${culprit.player?' ('+escapeHtml(culprit.player)+')':''}</h3>
        <p>${motiveText}</p>
        <p style="font-size:.78rem;margin-top:6px">${tie?'حدث تعادل في الأصوات، لذا فاز المذنب وفق قواعد اللعبة.':clueText}</p>
      </div>
      <div class="reward-row">${reward?`${COIN_IMG} +${reward} عملة ذهبية`:'خلصت مكافآت البوتات النهارده'}</div>
      <div class="evidence-list" style="max-width:500px;margin:0 auto 18px">${suspects.map((ch,i)=>`<div class="evidence-card"><div class="ev-icon">${ch.face}</div><div style="flex:1"><h4>${ch.name}</h4><p>${tally[i]} صوت</p></div>${ch.name===culprit.name?'<b style="color:var(--gold)">المذنب</b>':''}</div>`).join('')}</div>
      <div class="case-actions" style="justify-content:center">
        <button class="btn btn-primary" id="playAgainBtn">${social?'جلسة جديدة':'قضية جديدة'}</button>
        <button class="btn btn-ghost" id="backMenuBtn">القائمة الرئيسية</button>
      </div>
    </div>`;
  showScreen('result');
  if(innocentsWin) sfx.win(); else sfx.lose();
  if(innocentsWin) confetti();
  if(reward) animateCoins(reward);
  $('#playAgainBtn').onclick=()=>{ players=[]; showScreen('setup'); renderPlayers(); };
  $('#backMenuBtn').onclick=()=>{ showScreen('menu'); };
}
function animateCoins(n){
  const target=$('#coinPill').getBoundingClientRect();
  for(let i=0;i<Math.min(14,Math.max(6,Math.floor(n/12)));i++){
    setTimeout(()=>{
      const c=document.createElement('div'); c.className='floating-coin'; c.innerHTML=COIN_IMG;
      c.style.left=(window.innerWidth/2-20)+'px'; c.style.top=(window.innerHeight/2)+'px';
      document.body.appendChild(c);
      requestAnimationFrame(()=>{
        c.style.left=target.left+target.width/2+'px'; c.style.top=target.top+target.height/2+'px';
        c.style.opacity='0'; c.style.transform='scale(.4)';
      });
      setTimeout(()=>c.remove(),1000);
    },i*90);
  }
}
function confetti(){
  const layer=$('#confetti'); layer.innerHTML='';
  const colors=['#f5c451','#54c98c','#6fa8ff','#e45757','#d8b4ff'];
  for(let i=0;i<45;i++){
    const d=document.createElement('div'); d.className='confetti';
    d.style.left=Math.random()*100+'%'; d.style.background=colors[i%colors.length];
    d.style.animationDuration=(1.8+Math.random()*1.6)+'s'; d.style.animationDelay=(Math.random()*.6)+'s';
    d.style.transform=`rotate(${Math.random()*360}deg)`;
    layer.appendChild(d);
  }
  setTimeout(()=>layer.innerHTML='',3500);
}

/* ---------- SHOP ---------- */
const themes=[
   {id:'midnight',name:'منتصف الليل',price:0,desc:'بنفسجي غامض وأضواء خافتة. الثيم الافتراضي.',cls:'midnight'},
  {id:'hacker-skull',name:'جمجمة الهكر',price:null,desc:'ثيم جمجمة الهكر بكود أخضر وعيون حمراء مضيئة.',cls:'hacker-skull',img:true,packOnly:true},
  {id:'christmas',name:'الكريسماس',price:700,desc:'أضواء احتفالية وأشجار مزينة، بلا بابا نويل.',cls:'christmas',img:true},
  {id:'summer',name:'الصيف',price:600,desc:'غروب ذهبي على شاطئ هادئ بنمط بيكسل.',cls:'summer',img:true},
  {id:'space',name:'الفضاء',price:900,desc:'كواكب وسديم بنفسجي فوق سطح كويكب.',cls:'space',img:true},
  {id:'night',name:'الليل',price:800,desc:'غابة ليلية ساكنة وقمر ساطع وكوخ بعيد.',cls:'night',img:true},
  {id:'neon',name:'النيون',price:1100,desc:'مدينة نيون وأرضية شبكية مضيئة.',cls:'neon',img:true},
  {id:'vip',hidden:true,name:'VIP',price:2000,desc:'ثيم ملكي فاخر باللون الذهبي والعنبري.',cls:'vip',img:true},
  {id:'island',name:'جزيرة القمر',price:1000,desc:'جزيرة نخيل وبحر هادئ تحت ليلة صافية.',cls:'island',img:true},
  {id:'sakura',name:'ليالي الساكورا',price:1200,desc:'أشجار وردية وهلال وبتلات بتقع.',cls:'sakura',img:true},
  {id:'oasis',name:'واحة الغروب',price:1300,desc:'واحة وسط الرمال وسما بألوان المغرب.',cls:'oasis',img:true},
  {id:'frost',name:'قلعة الجليد',price:1500,desc:'قلعة بنفسجية وغابة صنوبر وتلج.',cls:'frost',img:true},
  {id:'dream',name:'حديقة الأحلام',price:1800,desc:'سما باستيل وقلوب وورود ملونة.',cls:'dream',img:true},
  {id:'sword',name:'سيف البطولة',price:null,desc:'سيف أسطوري مغروس في صخرة. هدية محطة التقدم الأخيرة.',cls:'sword',img:true,locked:true},
  {id:'lightning',name:'البرق الأزرق',price:null,desc:'عاصفة برق وكريستالات زرقاء.',cls:'lightning',img:true,hidden:true},
  {id:'redhack',name:'الهكر الأحمر',price:null,desc:'ثيم خاص بكود.',cls:'redhack',img:true,hidden:true},
  {id:'desert',name:'عاصفة الصحراء',price:null,tokens:14,coins:1600,bpShop:true,desc:'كثبان ذهبية وغروب حار ودبابات تعبر الصحراء.',cls:'desert',img:true},
  {id:'steel',name:'قلعة الفولاذ',price:null,tokens:30,bpShop:true,tokenOnly:true,desc:'قلعة مدرّعة وأبراج مراقبة وأضواء كاشفة. حصري بالتانك توكن.',cls:'steel',img:true},
  {id:'warzone',name:'ساحة الحرب',price:null,tokens:40,bpShop:true,tokenOnly:true,desc:'مدينة محترقة وسماء حمراء وانفجارات. حصري بالتانك توكن.',cls:'warzone',img:true},
  {id:'harydev',name:'HARY-DEV',price:null,desc:'ثيم المطوّر الخاص. يُفتح بكود سري من صفحة الأكواد.',cls:'harydev',img:true,hidden:true}
];
function themeVisible(t){ return (!t.hidden && !t.bpShop && !t.packOnly) || state.ownedThemes.includes(t.id); }
const decor=[
  {id:'frame-gold',name:'إطار ذهبي',price:450,desc:'إطار فاخر حول شعار اللعبة.',icon:'🖼️'},
  {id:'badge-star',name:'شارة النجمة',price:300,desc:'شارة تحقيق مميزة بجانب اسمك.',icon:'⭐'},
  {id:'desk-lamp',name:'مصباح المكتب',price:600,desc:'ديكور مصباح تحقيقات كلاسيكي.',icon:'💡'},
  {id:'magnifier-pro',name:'عدسة ذهبية',price:800,desc:'تأثير بصري ذهبي على الواجهة.',icon:'🔍'}
];
/* ---------- BANNERS ---------- */
const BANNERS=[
   {id:'snow',name:'ثلج الجبال',price:500,desc:''},
  {id:'hacker-skull',name:'بانر جمجمة الهكر',price:null,pack:true,desc:''},
  {id:'sea',name:'أعماق المحيط',price:600,desc:''},
  {id:'sakura_b',name:'غروب الساكورا',price:700,desc:''},
  {id:'city',name:'مدينة النيون',price:800,desc:''},
  {id:'forest',name:'الغابة المسحورة',price:900,desc:''},
  {id:'nebula',name:'السديم البنفسجي',price:1100,desc:''},
  {id:'dragon',name:'تنين الحمم',price:1400,desc:''},
  {id:'vip_b',name:'بنر VIP',price:null,pack:true,desc:''},
  {id:'bolt_b',name:'بنر البرق الأزرق',price:null,pack:true,desc:''},
  {id:'redhack_b',name:'بنر الهكر الأحمر',price:null,codeOnly:true,desc:''},
  {id:'noir',legacy:true,name:'نوار التحقيقات',price:150,desc:'رمادي داكن بخطوط مائلة وحدّ ذهبي.'},
  {id:'crimson',legacy:true,name:'القرمزي',price:200,desc:'أحمر دموي بوهج مظلم.'},
  {id:'ocean',legacy:true,name:'أعماق البحر',price:250,desc:'أزرق عميق بموجات متحركة.'},
  {id:'neon',legacy:true,name:'نيون الليل',price:350,desc:'إطار نيون وردي وسماوي متوهج.'},
  {id:'gold',legacy:true,name:'الذهبي الملكي',price:450,desc:'ذهب لامع بلمعة متحركة.'},
  {id:'hacker',name:'بنر الهكر الأخضر',price:null,codeOnly:true,desc:'شاشة طرفية خضراء بأسلوب الهكر. يُفتح بكود خاص.'}
];
function bannerById(id){ return BANNERS.find(b=>b.id===id)||null; }
function activeBannerDef(){ const b=bannerById(state.activeBanner); return b&&state.ownedBanners.includes(b.id)?b:null; }
function bannerHTML(id,label){ return `<div class="banner banner-${id}"><span class="bn-name">${escapeHtml(String(label||''))}</span></div>`; }
function renderProfileBanner(){
  const el=$('#pmBanner'); if(!el) return;
  const b=activeBannerDef();
  if(!b){ el.innerHTML=''; el.classList.add('hidden'); return; }
  el.innerHTML=bannerHTML(b.id,state.account?state.account.name:b.name); el.classList.remove('hidden');
}
function bannerCard(b){
  const owned=state.ownedBanners.includes(b.id), active=state.activeBanner===b.id&&owned;
  const price=b.codeOnly?'يُفتح بكود':`${b.price} ${COIN_IMG}`;
  const action=active?'<button class="btn btn-small" disabled>مفعّل حاليًا</button>'
    :owned?`<button class="btn btn-gold small" data-activate="banner:${b.id}">تفعيل</button>`
    :b.codeOnly?'<button class="btn btn-small" disabled>🔒 كود خاص</button>'
    :`<button class="btn btn-primary small" data-buy="banner:${b.id}">شراء</button>`;
  const sample=state.account?state.account.name:b.name;
  const lim=owned&&state.limited.banners.includes(b.id)?'<span class="bp-badge limited">Limited</span>':'';
  return `<div class="shop-card ${active?'theme-current':''}">${lim}<div class="shop-preview banner-preview">${bannerHTML(b.id,sample)}</div><div class="shop-body"><h4>${b.name}</h4><p>${b.desc}</p><div class="price">${owned?'مملوك':price}</div>${action}</div></div>`;
}
function shopCard(item,type){
  const owned=type==='theme'?state.ownedThemes.includes(item.id):state.ownedDecor.includes(item.id);
  const active=type==='theme'?state.activeTheme===item.id:state.activeDecor===item.id;
  const freeSeasonal=false;
  const locked=item.locked&&!owned;
  const price=item.price===0||freeSeasonal?'مجاني':item.price==null?'هدية تقدم المحقق':`${item.price} ${COIN_IMG}`;
  const action=locked?'<button class="btn btn-small" disabled>🔒 المستوى 50</button>':active?'<button class="btn btn-small" disabled>مفعّل حاليًا</button>':owned?`<button class="btn btn-gold small" data-activate="${type}:${item.id}">تفعيل</button>`:`<button class="btn btn-primary small" data-buy="${type}:${item.id}">شراء</button>`;
  const lim=owned&&type==='theme'&&state.limited.themes.includes(item.id)?'<span class="bp-badge limited">Limited</span>':'';
  return `<div class="shop-card ${active?'theme-current':''}">${lim}<div class="shop-preview ${item.cls||''}">${type==='theme'?(item.img?'':'🎨'):item.icon}</div><div class="shop-body"><h4>${item.name}</h4><p>${item.desc}</p><div class="price">${owned?'مملوك':price}</div>${action}</div></div>`;
}
const PACKS=[
  {id:'vip',name:'باكدج VIP',theme:'vip',banner:'vip_b',price:5000},
   {id:'bolt',name:'باكدج البرق الأزرق',theme:'lightning',banner:'bolt_b',price:3500},
  {id:'hacker-skull',name:'باكدج جمجمة الهكر',theme:'hacker-skull',banner:'hacker-skull',price:3200}
];
function packCard(p){
  const owned=state.ownedThemes.includes(p.theme)&&state.ownedBanners.includes(p.banner);
  return `<div class="shop-card"><div class="shop-preview pack-preview"><img src="${p.theme==='hacker-skull'?'assets/thumb-hacker-skull.jpg':'assets/thumb-'+p.theme+'.jpg'}" alt="">${bannerHTML(p.banner,'')}</div><div class="shop-body"><h4>${p.name}</h4><p>ثيم وبنر مع بعض</p><div class="price">${owned?'عندك':p.price+' '+COIN_IMG}</div><button class="btn btn-primary small" ${owned?'disabled':''} data-pack="${p.id}">${owned?'في الحقيبة':'شراء الباكدج'}</button></div></div>`;
}
function buyPack(id){
  const p=PACKS.find(x=>x.id===id);
  if(!p||(state.ownedThemes.includes(p.theme)&&state.ownedBanners.includes(p.banner))) return;
  if(state.coins<p.price){ sfx.error(); return toast('رصيد العملات غير كافٍ'); }
  state.coins-=p.price;
  if(!state.ownedThemes.includes(p.theme)) state.ownedThemes.push(p.theme);
  if(!state.ownedBanners.includes(p.banner)) state.ownedBanners.push(p.banner);
  save(); updateCoins(); sfx.buy(); toast('تمت الإضافة للحقيبة'); renderShop('packs');
}
function renderShop(tab='themes'){
  if(tab==='tank'){renderTankStore();return;}
  if(tab==='packs'){ $('#shopGrid').innerHTML=PACKS.map(packCard).join(''); $$('[data-pack]').forEach(b=>b.onclick=()=>buyPack(b.dataset.pack)); return; }
  if(tab==='banners'){ $('#shopGrid').innerHTML=BANNERS.filter(b=>!b.pack&&!b.codeOnly&&!b.legacy||state.ownedBanners.includes(b.id)).map(bannerCard).join(''); bindShopButtons(); return; }
  const items=tab==='themes'?themes.filter(t=>!t.hidden&&!t.packOnly):decor;
  $('#shopGrid').innerHTML=items.map(it=>shopCard(it,tab==='themes'?'theme':'decor')).join('');
  bindShopButtons();
}
function bindShopButtons(){
  $$('[data-buy]').forEach(b=>b.onclick=()=>buyItem(b.dataset.buy));
  $$('[data-activate]').forEach(b=>b.onclick=()=>activateItem(b.dataset.activate));
}
function buyBanner(id){
  const b=bannerById(id); if(!b) return;
  if(b.codeOnly){ sfx.error(); return toast('هذا البنر يُفتح بكود خاص'); }
  if(state.ownedBanners.includes(id)){ sfx.error(); return toast('تمتلك هذا العنصر بالفعل'); }
  if(state.coins<b.price){ sfx.error(); return toast('رصيد العملات غير كافٍ'); }
  state.coins-=b.price; state.ownedBanners.push(id);
  save(); toast('تمت الإضافة للحقيبة'); sfx.buy(); renderShop('banners');
}
function activateBanner(id){
  if(!bannerById(id)||!state.ownedBanners.includes(id)) return toast('يجب شراء البنر أولًا');
  state.activeBanner=id; save(); toast('تم التفعيل'); renderShop('banners');
}
function buyItem(key){
  const [type,id]=key.split(':');
  if(type==='banner') return buyBanner(id);
  const src=(type==='theme'?themes:decor);
  if(src.find(x=>x.id===id).packOnly){sfx.error();return toast('هذا الطقم يُشترى من الباكدجات');}
  if(src.find(x=>x.id===id).bpShop){ sfx.error(); return toast('هذا الثيم يُشترى من متجر الدبابات'); }
  if(src.find(x=>x.id===id).locked){ sfx.error(); return toast('يفتح من هدايا تقدم المحقق'); }
  const item=(type==='theme'?themes:decor).find(x=>x.id===id);
  const owned=type==='theme'?state.ownedThemes:state.ownedDecor;
  if(owned.includes(id)){ sfx.error(); return toast('تمتلك هذا العنصر بالفعل'); }
  const free=(type==='theme'&&item.price===0);
  if(!free && state.coins<item.price){ sfx.error(); return toast('رصيد العملات غير كافٍ'); }
  if(!free) state.coins-=item.price;
  owned.push(id);
  save();
  toast('تمت الإضافة للحقيبة');
  sfx.buy();
  renderShop(type==='theme'?'themes':'decor');
  renderThemes();
}
function activateItem(key){
  const [type,id]=key.split(':');
  if(type==='banner') return activateBanner(id);
  if(type==='theme'){ if(!state.ownedThemes.includes(id)&&id!=='midnight') return toast('يجب شراء الثيم أولًا'); state.activeTheme=id; }
  else{ if(!state.ownedDecor.includes(id)) return toast('يجب شراء العنصر أولًا'); state.activeDecor=id; }
  save(); applyTheme(); toast('تم التفعيل'); renderShop(type==='theme'?'themes':'decor'); renderThemes();
}
$('#btnShop').onclick=()=>{ renderShop(); showScreen('shop'); };
$('#btnThemes').onclick=()=>{ renderThemes(); showScreen('themes'); };
$$('#shopTabs .tab').forEach(t=>t.onclick=()=>{
  $$('#shopTabs .tab').forEach(x=>x.classList.remove('active')); t.classList.add('active'); renderShop(t.dataset.shopTab);
});
function renderThemes(){
  $('#themeGrid').innerHTML=themes.filter(themeVisible).map(t=>shopCard(t,'theme')).join('');
  bindShopButtons();
}

/* ---------- CODES ---------- */
function codeHash(str){let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0,ch;i<str.length;i++){ch=str.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return (4294967296*(2097151&h2)+(h1>>>0)).toString(36);}
const CODES={
  '834trkx529':{id:'sab',icon:'🎁',coins:250,tokens:3},
  '1fm01m03359':{id:'pack_harydev',icon:'🎨',theme:'harydev',banner:'hacker'},
  '3m0k9o8x1e':{id:'pack_redhack',icon:'💀',theme:'redhack',banner:'redhack_b'}
};
const BANNER_NAMES={hacker:{ar:'بنر الهكر الأخضر',en:'Green Hacker Banner'},redhack_b:{ar:'بنر الهكر الأحمر',en:'Red Hacker Banner'}};
const THEME_NAMES_RW={redhack:{ar:'ثيم الهكر الأحمر',en:'Red Hacker Theme'},harydev:{ar:'ثيم خاص',en:'Special Theme'}};
let redeeming=false;
function showCodeMsg(m){ const el=$('#codeMsg'); if(el) el.textContent=m||''; if(m) toast(m); }
function grantCode(entry){
  const lines=[];
  if(entry.coins){ state.coins+=entry.coins; lines.push('+'+entry.coins+' 🪙 '+t('rw_coins')); }
  if(entry.tokens){ state.tokens+=entry.tokens; lines.push('+'+entry.tokens+' ⭐ '+t('rw_tokens')); }
  if(entry.theme){ if(!state.ownedThemes.includes(entry.theme)) state.ownedThemes.push(entry.theme); lines.push('🎨 '+THEME_NAMES_RW[entry.theme][state.lang]); }
  if(entry.banner){ if(!state.ownedBanners.includes(entry.banner)) state.ownedBanners.push(entry.banner); lines.push('🏴 '+BANNER_NAMES[entry.banner][state.lang]); }
  return lines;
}
async function redeemCode(raw){
  if(redeeming) return;
  const code=String(raw||'').toUpperCase().replace(/\s+/g,'');
  showCodeMsg('');
  if(!code){ sfx.error(); return showCodeMsg(t('code_empty')); }
  const key=codeHash(code), entry=CODES[key];
  if(!entry||!state.account||state.usedCodes.includes(key)){ sfx.error(); return showCodeMsg(t('code_bad')); }
  redeeming=true;
  try{
    let first;
    try{ if(await checkBan()){ return; } first=await Backend.claimCode(state.account.id,key,entry.id,state.account.name); }
    catch(e){ sfx.error(); return showCodeMsg(Backend.configured()?netMsg('code_net',e):t('err_noserver')); }
    if(!first){ if(!state.usedCodes.includes(key)){ state.usedCodes.push(key); save(); } sfx.error(); return showCodeMsg(t('code_bad')); }
    const lines=grantCode(entry); state.usedCodes.push(key); save(); flushCloud();
    $('#codeInput').value=''; sfx.buy(); showRewardCut(entry,lines);
  } finally { redeeming=false; }
}
$('#btnCodes').onclick=()=>{ $('#codeInput').value=''; showCodeMsg(''); applyAccountTexts(); showScreen('codes'); };
$('#btnRedeem').onclick=()=>redeemCode($('#codeInput').value);
$('#codeInput').addEventListener('keydown',e=>{ if(e.key==='Enter') redeemCode(e.target.value); });

/* ---------- SETTINGS ---------- */
function renderSettings(){
  $('#sfxToggle').checked=state.settings.sfx;
  $('#introMusicToggle').checked=state.settings.introMusic;
  $('#motionToggle').checked=state.settings.motion;
  $('#volumeRange').value=state.settings.volume;
  $('#volumeLabel').textContent=state.settings.volume+'%';
  $('#dimRange').value=state.settings.dim; $('#dimLabel').textContent=state.settings.dim+'%';
}
$('#dimRange').oninput=e=>{ state.settings.dim=+e.target.value; $('#dimLabel').textContent=e.target.value+'%'; applyDim(); save(); };
$('#btnSettings').onclick=()=>{ renderSettings(); showScreen('settings'); };
$('#volumeRange').oninput=e=>{
  state.settings.volume=+e.target.value; $('#volumeLabel').textContent=e.target.value+'%'; save();
};
$('#sfxToggle').onchange=e=>{ state.settings.sfx=e.target.checked; save(); };
$('#introMusicToggle').onchange=e=>{
  state.settings.introMusic=e.target.checked; save();
  if(e.target.checked){ introMusicPlaying=false; startIntroMusic(); setTimeout(stopIntroMusic,4200); }
  else stopIntroMusic();
};
$('#motionToggle').onchange=e=>{ state.settings.motion=e.target.checked; save(); applyTheme(); };
$('#testSoundBtn').onclick=()=>{
  initAudio();
  chord([523,659,784],.28,.16);
  setTimeout(()=>chord([784,988,1175],.32,.13),260);
  toast('تم تشغيل نغمة الاختبار');
};
/* ---------- INVESTIGATOR PROGRESS + TANK STORE ---------- */
function playerReq(lv){ return Math.round(80+(lv-1)*12+Math.pow(lv,1.3)*3); }
const INVESTIGATOR_REWARDS=[
 {level:5,type:'coins',coins:150,label:'150 عملة'},
 {level:10,type:'coins',coins:200,label:'200 عملة'},
 {level:15,type:'tokens',tokens:1,label:'تانك توكن ×1'},
 {level:20,type:'coins',coins:250,label:'250 عملة'},
 {level:25,type:'item',item:'skin:camo',label:'سكن دبابة: كامو'},
 {level:30,type:'coins',coins:300,label:'300 عملة'},
 {level:35,type:'tokens',tokens:2,label:'تانك توكن ×2'},
 {level:40,type:'coins',coins:350,label:'350 عملة'},
 {level:45,type:'item',item:'weapon:heavy',label:'سلاح: ثقيل'},
 {level:50,type:'coins',coins:400,label:'400 عملة'},
 {level:55,type:'tokens',tokens:3,label:'تانك توكن ×3'},
 {level:60,type:'coins',coins:450,label:'450 عملة'},
 {level:65,type:'item',item:'skin:desert',label:'سكن دبابة: صحراوي'},
 {level:70,type:'coins',coins:500,label:'500 عملة'},
 {level:75,type:'tokens',tokens:3,label:'تانك توكن ×3'},
 {level:80,type:'coins',coins:550,label:'550 عملة'},
 {level:85,type:'item',item:'weapon:plasma',label:'سلاح: بلازما'},
 {level:90,type:'sword',coins:1000,label:'ثيم سيف البطولة + 1000 عملة'},
 {level:95,type:'tokens',tokens:6,label:'تانك توكن ×6'}
];
function grantInvestigatorReward(lv){
 const reward=INVESTIGATOR_REWARDS.find(x=>x.level===lv);
 if(!reward||state.player.level<lv||state.investigatorClaimed.includes(lv))return false;
 if(reward.coins)state.coins+=reward.coins;
 if(reward.tokens)state.tokens+=reward.tokens;
 if(reward.type==='sword'&&!state.ownedThemes.includes('sword'))state.ownedThemes.push('sword');
 if(reward.item&&!state.ownedTank.includes(reward.item))state.ownedTank.push(reward.item);
 state.investigatorClaimed.push(lv);save();sfx.buy();
 toast(reward.type==='sword'?'🏆 استلمت ثيم سيف البطولة الأسطوري!':'🎁 تم استلام الهدية');
 renderInvestigatorProgress();updateInvestigatorBadge();return true;
}
function addBattleProgress(playerXp){
 const oldLevel=state.player.level;
 if(state.player.level<100){
  state.player.xp=Math.max(0,Number(state.player.xp)||0)+Math.max(0,Number(playerXp)||0);
  while(state.player.level<100&&state.player.xp>=playerReq(state.player.level)){
   state.player.xp-=playerReq(state.player.level);state.player.level++;state.coins+=50;
  }
  if(state.player.level>=100){state.player.level=100;state.player.xp=0;}
 }
 save();renderMenu();updateInvestigatorBadge();
 if(state.player.level>oldLevel){
  toast(`🎉 ارتقيت للمستوى ${state.player.level}! حصلت على ${50*(state.player.level-oldLevel)} عملة`);
  if($('#screen-investigator-progress').classList.contains('active'))renderInvestigatorProgress();
 }
}
function normalizePlayerProgress(){
 if(!state.player||!Number.isFinite(state.player.level))state.player={level:1,xp:0};
 state.player.level=Math.max(1,Math.min(100,Math.floor(state.player.level)));
 state.player.xp=Math.max(0,Number(state.player.xp)||0);
 let gained=0;
 while(state.player.level<100&&state.player.xp>=playerReq(state.player.level)){
  state.player.xp-=playerReq(state.player.level);state.player.level++;state.coins+=50;gained++;
 }
 if(state.player.level>=100){state.player.level=100;state.player.xp=0;}
 if(gained){save();setTimeout(()=>toast(`🎉 تمت ترقية مستواك إلى ${state.player.level} وحصلت على ${gained*50} عملة`),800);}
}
function updateInvestigatorBadge(){
 const ready=INVESTIGATOR_REWARDS.filter(r=>state.player.level>=r.level&&!state.investigatorClaimed.includes(r.level)).length;
 const b=$('#btnInvestigatorProgress');if(!b)return;
 b.classList.toggle('has-ready',ready>0);b.dataset.readyCount=String(ready);
}
function renderInvestigatorProgress(){
 const lv=state.player.level,req=playerReq(lv),pct=lv>=100?100:Math.min(100,state.player.xp/req*100);
 $('#progressLevel').textContent=`المستوى ${lv} / 100`;
 $('#progressLevel').textContent=lv;
 $('#investigatorBar').style.width=pct+'%';
 $('#progressXpText').textContent=lv>=100?'وصلت لأعلى مستوى':`${state.player.xp} / ${req} XP`;
 const next=INVESTIGATOR_REWARDS.find(x=>x.level>lv);
 $('#progressRemain').innerHTML=next?`<span class="bp-next-lv">${next.level}</span><div><b>الهدية القادمة: ${next.label}</b><br><small>متبقي ${next.level-lv} مستوى للوصول للمحطة القادمة</small></div>`:`<span class="bp-next-lv">★</span><div><b>وصلت لكل محطات التقدم!</b><br><small>راجع المحطات لاستلام أي هدية جاهزة.</small></div>`;
 $('#investigatorRewards').innerHTML=INVESTIGATOR_REWARDS.map(r=>{
  const claimed=state.investigatorClaimed.includes(r.level),unlocked=lv>=r.level;
  const status=claimed?'اتستلمت':unlocked?'جاهزة':`مقفولة — تفتح عند مستوى ${r.level}`;
  return `<div class="bp-tier ${unlocked?'unlocked':''} ${claimed?'claimed':''} ${r.type==='sword'?'final':''}"><div class="bp-cell"><span class="bp-coin">${r.type==='sword'?'⚔️':'🎁'}</span><b class="bp-amt">${r.label}</b><small>هدية تقدم المحقق</small><small class="investigator-reward-state">${status}</small>${unlocked&&!claimed?`<button class="btn btn-gold small" data-investigator-claim="${r.level}">استلام</button>`:''}<i class="bp-state">${claimed?'✓':unlocked?'🎁':'🔒'}</i></div><div class="bp-node"><b>${r.level}</b></div></div>`;
 }).join('');
 $('#investigatorTrackBadge').textContent=`${state.investigatorClaimed.length} / ${INVESTIGATOR_REWARDS.length} هدية`;
 updateInvestigatorBadge();
}
$('#investigatorRewards').addEventListener('click',e=>{const b=e.target.closest('[data-investigator-claim]');if(b)grantInvestigatorReward(Number(b.dataset.investigatorClaim));});
$('#btnInvestigatorProgress').onclick=()=>{renderInvestigatorProgress();showScreen('progress');};

/* ---------- TANK STORE (تانك توكن) ---------- */
function bpPriceHtml(it){
  const a=[]; if(it.tokens) a.push(`<span>${it.tokens} توكن</span>`); if(it.coins) a.push(`<i>${it.coins} عملة</i>`);
  return a.join(it.tokens&&it.coins?'<em style="opacity:.6;font-style:normal">أو</em>':'');
}
function bpBuyButtons(kind,it){
  const b=[];
  if(it.tokens) b.push(`<button class="btn btn-token small" data-bpbuy="${kind}:${it.id}:tokens">بالتوكن</button>`);
  if(it.coins) b.push(`<button class="btn btn-gold small" data-bpbuy="${kind}:${it.id}:coins">بالعملات</button>`);
  return `<div style="display:flex;gap:6px;flex-wrap:wrap">${b.join('')}</div>`;
}
function renderTankStore(){
  const el=$('#shopGrid'); if(!el) return;
  const themeCards=themes.filter(t=>t.bpShop).map(t=>{
    const owned=state.ownedThemes.includes(t.id), active=state.activeTheme===t.id;
    const act=owned?(active?'<button class="btn btn-small" disabled>مفعّل حاليًا</button>':`<button class="btn btn-gold small" data-bpequip="theme:${t.id}">تفعيل</button>`):bpBuyButtons('theme',t);
    return `<div class="bp-item ${active?'equipped':''}">${owned&&state.limited.themes.includes(t.id)?'<span class="bp-badge limited">Limited</span>':(t.tokenOnly?'<span class="bp-badge">توكن فقط</span>':'')}<div class="shop-preview ${t.cls}"></div><div class="shop-body"><h4>${t.name}</h4><p>${t.desc}</p>${owned?'<div class="bp-price">مملوك ✓</div>':`<div class="bp-price">${bpPriceHtml(t)}</div>`}${act}</div></div>`;
  }).join('');
  const itemCards=(kind,list,eq)=>list.map(it=>{
    const owned=ownsTank(kind,it), on=eq===it.id;
    const act=owned?(on?'<button class="btn btn-small" disabled>مجهّز ✓</button>':`<button class="btn btn-gold small" data-bpequip="${kind}:${it.id}">تجهيز</button>`):bpBuyButtons(kind,it);
    return `<div class="bp-item ${on?'equipped':''}"><canvas width="168" height="96" data-${kind}="${it.id}"></canvas><div class="shop-body"><h4>${it.name}</h4><p>${it.desc}</p>${owned?`<div class="bp-price">${it.tokens||it.coins?'مملوك ✓':'مجاني'}</div>`:`<div class="bp-price">${bpPriceHtml(it)}</div>`}${act}</div></div>`;
  }).join('');
  el.innerHTML=`<div class="bp-shop-sec"><b>الثيمات</b><span>اثنان حصريان بالتانك توكن</span></div><div class="bp-shop-grid">${themeCards}</div>
  <div class="bp-shop-sec"><b>سكنات الدبابات</b><span>تظهر في معركة الدبابات</span></div><div class="bp-shop-grid">${itemCards('skin',TANK_SKINS,state.loadout.skin)}</div>
  <div class="bp-shop-sec"><b>الأسلحة</b><span>قذائف بمدى إصابة ومسار مختلف</span></div><div class="bp-shop-grid">${itemCards('weapon',TANK_WEAPONS,state.loadout.weapon)}</div>`;
  $$('#shopGrid canvas[data-skin]').forEach(cv=>{
    const c=cv.getContext('2d'), sk=skinById(cv.dataset.skin);
    c.save(); c.scale(1.5,1.5); c.fillStyle='rgba(255,255,255,.07)'; c.fillRect(0,56,112,10);
    tankDrawTank(c,56,52,sk.color,-.5,false,sk.dark,sk.deco); c.restore();
  });
  $$('#shopGrid canvas[data-weapon]').forEach(cv=>{
    const c=cv.getContext('2d'); c.save(); c.scale(2.2,2.2);
    const tr=[]; for(let i=0;i<10;i++) tr.push({x:8+i*3,y:21+Math.sin(i)*.8});
    tankDrawMissile(c,{x:52,y:21,vx:1,vy:.05,trail:tr,w:cv.dataset.weapon}); c.restore();
  });
}
function bpBuy(kind,id,cur){
  const it=kind==='theme'?themes.find(x=>x.id===id):(kind==='skin'?skinById(id):weaponById(id));
  if(!it||!it.bpShop&&kind==='theme') return;
  const owned=kind==='theme'?state.ownedThemes.includes(id):state.ownedTank.includes(kind+':'+id);
  if(owned){ sfx.error(); return toast('تمتلك هذا العنصر بالفعل'); }
  const price=cur==='tokens'?it.tokens:it.coins;
  if(!price){ sfx.error(); return toast('هذا العنصر لا يُشترى بهذه العملة'); }
  if(cur==='tokens'&&state.tokens<price){ sfx.error(); return toast(`ينقصك ${price-state.tokens} تانك توكن — اربحها بالفوز في معركة الدبابات`); }
  if(cur==='coins'&&state.coins<price){ sfx.error(); return toast('رصيد العملات غير كافٍ'); }
  if(cur==='tokens') state.tokens-=price; else state.coins-=price;
  if(kind==='theme'){ state.ownedThemes.push(id);  }
  else { state.ownedTank.push(kind+':'+id);  }
  save(); applyTheme(); sfx.buy(); toast('تمت الإضافة للحقيبة');
  renderTankStore(); renderThemes();
}
function bpEquip(kind,id){
  if(kind==='theme'){ if(!state.ownedThemes.includes(id)) return; state.activeTheme=id; }
  else state.loadout[kind]=id;
  save(); applyTheme(); sfx.buy(); toast('تم التفعيل'); renderTankStore(); renderThemes();
}
$('#shopGrid').onclick=e=>{
  const b=e.target.closest('[data-bpbuy]'); if(b){ const [k,i,c]=b.dataset.bpbuy.split(':'); return bpBuy(k,i,c); }
  const q=e.target.closest('[data-bpequip]'); if(q){ const [k,i]=q.dataset.bpequip.split(':'); bpEquip(k,i); }
};

/* ---------- TANK BATTLE ---------- */
const TANK_SKINS=[
  {id:'default',name:'البرتقالي الكلاسيكي',short:'الكلاسيكي',color:'#f07a2a',dark:'#b8501a',tag:'#f07a2a',desc:'الزي الأساسي للدبابة.'},
  {id:'camo',name:'كاموفلاج الغابة',short:'كاموفلاج',color:'#5d7a3a',dark:'#3a4f22',tag:'#5d7a3a',deco:'camo',tokens:8,desc:'تمويه عسكري أخضر بنقوش.'},
  {id:'desert',name:'عاصفة الرمال',short:'عاصفة الرمال',color:'#d7b46a',dark:'#a07f33',tag:'#a07f33',deco:'sand',tokens:10,desc:'لون الصحراء مع خطوط مدرّعة.'},
  {id:'arctic',name:'القطب الشمالي',short:'القطب',color:'#dfe9f2',dark:'#8fa5ba',tag:'#6f8aa6',deco:'snow',tokens:14,desc:'هيكل أبيض جليدي.'},
  {id:'shadow',name:'الظل الأسود',short:'الظل',color:'#3a3f52',dark:'#16181f',tag:'#3a3f52',deco:'shadow',coins:1500,desc:'دبابة سوداء بعينٍ حمراء.'},
  {id:'neon',name:'نيون سايبر',short:'نيون',color:'#2bf0ff',dark:'#b01fd1',tag:'#b01fd1',deco:'neon',tokens:22,desc:'إضاءة نيون سايبر لامعة.'},
  {id:'gold',name:'الملكي الذهبي',short:'ذهبي ملكي',color:'#f5c451',dark:'#b37b12',tag:'#b37b12',deco:'gold',tokens:30,desc:'دبابة من الذهب الخالص.'}
];
const TANK_WEAPONS=[
  {id:'standard',name:'القذيفة القياسية',short:'قياسية',radius:32,rgb:[255,150,60],body:'#3d8bff',nose:'#ff5b6a',flame:'#ffb02e',desc:'القذيفة الأساسية.'},
  {id:'heavy',name:'القذيفة الثقيلة',short:'ثقيلة',radius:37,rgb:[200,200,215],body:'#7d8599',nose:'#d6dbe8',flame:'#ffd27a',tokens:12,desc:'مدى إصابة أوسع بنسبة 15%.'},
  {id:'plasma',name:'مدفع البلازما',short:'بلازما',radius:36,rgb:[40,220,255],body:'#8a3dff',nose:'#2bf0ff',flame:'#6df5ff',tokens:20,desc:'مسار نيون ومدى إصابة أوسع 12%.'},
  {id:'inferno',name:'صاروخ الجحيم',short:'الجحيم',radius:38,rgb:[255,80,30],body:'#c4301b',nose:'#ffe27a',flame:'#ff5b2e',tokens:30,desc:'ألسنة نار ومدى إصابة أوسع 20%.'},
  {id:'goldshell',name:'القذيفة الذهبية',short:'ذهبية',radius:35,rgb:[255,210,90],body:'#e8b13a',nose:'#fff1b0',flame:'#ffe27a',coins:1800,desc:'قذيفة ذهبية ومدى أوسع 10%.'}
];
function skinById(id){ return TANK_SKINS.find(x=>x.id===id)||TANK_SKINS[0]; }
function weaponById(id){ return TANK_WEAPONS.find(x=>x.id===id)||TANK_WEAPONS[0]; }
function ownsTank(kind,it){ return (!it.tokens&&!it.coins) || state.ownedTank.includes(kind+':'+it.id); }
const tank={
  running:false, playerScore:0, botScore:0, time:60, turn:'player', projectile:null,
  raf:0, last:0, interval:null, explosion:null, botThinking:false, playerX:105, movesLeft:3, bg:null
};
function tankGround(x){ return 374 + Math.sin(x*0.011)*20 + Math.sin(x*0.037)*6; }
function tankPositions(){ const px=tank.playerX||105; return {player:{x:px,y:tankGround(px)-13},enemy:{x:700,y:tankGround(700)-13}}; }
function tankRR(ctx,x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
function tankDrawTank(ctx,x,y,color,angle,flip,dark,deco){
  const EDGE='#1c0f2b';
  ctx.save(); ctx.translate(x,y); ctx.scale(flip?-1:1,1);
  ctx.lineJoin='round'; ctx.lineWidth=3; ctx.strokeStyle=EDGE;
  /* المدفع */
  ctx.save(); ctx.translate(2,-14); ctx.rotate(angle);
  tankRR(ctx,0,-4.5,36,9,3); ctx.fillStyle='#5b6478'; ctx.fill(); ctx.stroke();
  tankRR(ctx,30,-6.5,8,13,3); ctx.fillStyle='#ffc64a'; ctx.fill(); ctx.stroke();
  ctx.restore();
  /* الجنزير */
  tankRR(ctx,-27,2,54,15,7.5); ctx.fillStyle='#39334d'; ctx.fill(); ctx.stroke();
  for(let i=-18;i<=18;i+=12){ ctx.beginPath(); ctx.arc(i,9.5,4.2,0,7); ctx.fillStyle='#aab2c8'; ctx.fill(); ctx.lineWidth=2; ctx.stroke(); ctx.beginPath(); ctx.arc(i,9.5,1.4,0,7); ctx.fillStyle=EDGE; ctx.fill(); ctx.lineWidth=3; }
  /* الهيكل */
  ctx.beginPath(); ctx.moveTo(-24,3); ctx.lineTo(-19,-9); ctx.quadraticCurveTo(-18,-11,-15,-11); ctx.lineTo(15,-11); ctx.quadraticCurveTo(18,-11,19,-9); ctx.lineTo(24,3); ctx.closePath();
  ctx.fillStyle=color; ctx.fill(); ctx.stroke();
  ctx.fillStyle='rgba(255,255,255,.28)'; ctx.fillRect(-14,-9,26,3);
  ctx.fillStyle=dark; ctx.fillRect(-20,-1,40,3);
  if(deco==='camo'){ ctx.fillStyle='rgba(28,44,16,.6)'; ctx.fillRect(-16,-8,9,5); ctx.fillRect(1,-9,11,4); ctx.fillRect(-6,-4,8,3); ctx.fillRect(12,-5,6,4); }
  else if(deco==='sand'){ ctx.fillStyle='rgba(120,84,30,.55)'; ctx.fillRect(-18,-6,36,2); ctx.fillRect(-14,-3,28,1.5); }
  else if(deco==='snow'){ ctx.fillStyle='rgba(255,255,255,.9)'; ctx.fillRect(-16,-10,8,3); ctx.fillRect(4,-10,10,3); ctx.fillStyle='rgba(120,150,180,.5)'; ctx.fillRect(-18,-5,36,2); }
  else if(deco==='shadow'){ ctx.fillStyle='#ff3b3b'; ctx.fillRect(-12,-7,24,2); ctx.fillStyle='rgba(255,255,255,.12)'; ctx.fillRect(-14,-9,26,3); }
  else if(deco==='neon'){ ctx.save(); ctx.shadowColor='#2bf0ff'; ctx.shadowBlur=10; ctx.fillStyle='#fff'; ctx.fillRect(-16,-8,32,2); ctx.fillStyle='#ff2bd6'; ctx.fillRect(-16,-4,32,2); ctx.restore(); }
  else if(deco==='gold'){ ctx.fillStyle='#fff6cf'; ctx.fillRect(-14,-9,6,2); ctx.fillRect(2,-7,10,2); ctx.fillRect(-3,-4,3,3); ctx.fillStyle='#fff'; ctx.fillRect(15,-9,2,2); }
  /* البرج */
  ctx.beginPath(); ctx.arc(0,-12,11,Math.PI,0); ctx.closePath(); ctx.fillStyle=color; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(0,-12,5,Math.PI,0); ctx.closePath(); ctx.fillStyle='#bfe9ff'; ctx.fill(); ctx.lineWidth=2; ctx.stroke();
  ctx.restore();
}
function tankDrawMissile(ctx,pr){
 const EDGE='#1c0f2b',ang=Math.atan2(pr.vy,pr.vx),WP=weaponById(pr.w||'standard');
 (pr.trail||[]).forEach((t,i,arr)=>{const k=(i+1)/arr.length;ctx.fillStyle=`rgba(${WP.rgb[0]},${Math.min(255,WP.rgb[1]+k*70|0)},${WP.rgb[2]},${k*.45})`;ctx.beginPath();ctx.arc(t.x,t.y,2+k*5,0,7);ctx.fill();});
 ctx.save();ctx.translate(pr.x,pr.y);ctx.rotate(ang);ctx.lineJoin='round';ctx.lineWidth=2.5;ctx.strokeStyle=EDGE;
 const fl=6+Math.random()*5, id=pr.w||'standard';
 ctx.fillStyle=WP.flame;ctx.beginPath();ctx.moveTo(-9,0);ctx.lineTo(-12-fl,-5);ctx.lineTo(-8,-2);ctx.lineTo(-10-fl,0);ctx.lineTo(-8,2);ctx.lineTo(-12-fl,5);ctx.closePath();ctx.fill();
 if(id==='heavy'){
  tankRR(ctx,-15,-6,27,12,5);ctx.fillStyle=WP.body;ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.moveTo(11,-6);ctx.lineTo(22,-4);ctx.lineTo(25,0);ctx.lineTo(22,4);ctx.lineTo(11,6);ctx.closePath();ctx.fillStyle=WP.nose;ctx.fill();ctx.stroke();
  ctx.fillStyle='#dce3f2';ctx.fillRect(-7,-7,3,14);ctx.fillRect(1,-7,3,14);
 }else if(id==='plasma'){
  ctx.shadowBlur=14;ctx.shadowColor=WP.nose;ctx.fillStyle=WP.body;
  ctx.beginPath();ctx.moveTo(-13,0);ctx.lineTo(-7,-7);ctx.lineTo(7,-7);ctx.lineTo(16,0);ctx.lineTo(7,7);ctx.lineTo(-7,7);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.arc(5,0,4.5,0,Math.PI*2);ctx.fillStyle=WP.nose;ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.ellipse(-2,0,17,10,0,0,Math.PI*2);ctx.strokeStyle=WP.nose;ctx.lineWidth=1.5;ctx.stroke();
 }else if(id==='inferno'){
  ctx.beginPath();ctx.moveTo(-16,-5);ctx.lineTo(-5,-5);ctx.lineTo(2,-8);ctx.lineTo(10,-5);ctx.lineTo(20,0);ctx.lineTo(10,5);ctx.lineTo(2,8);ctx.lineTo(-5,5);ctx.lineTo(-16,5);ctx.closePath();ctx.fillStyle=WP.body;ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.moveTo(17,-5);ctx.lineTo(27,0);ctx.lineTo(17,5);ctx.closePath();ctx.fillStyle=WP.nose;ctx.fill();ctx.stroke();
  ctx.fillStyle='#ffe27a';ctx.fillRect(-4,-2,13,4);
 }else if(id==='goldshell'){
  ctx.beginPath();ctx.moveTo(-18,-4);ctx.lineTo(9,-4);ctx.quadraticCurveTo(22,-3,25,0);ctx.quadraticCurveTo(22,3,9,4);ctx.lineTo(-18,4);ctx.closePath();ctx.fillStyle=WP.body;ctx.fill();ctx.stroke();
  ctx.fillStyle=WP.nose;ctx.beginPath();ctx.arc(9,0,3,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.fillStyle='#fff4c0';ctx.fillRect(-12,-5,3,10);ctx.fillRect(-2,-5,3,10);
 }else{
  tankRR(ctx,-10,-4,17,8,4);ctx.fillStyle=WP.body;ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.moveTo(6,-4);ctx.quadraticCurveTo(14,-3,15,0);ctx.quadraticCurveTo(14,3,6,4);ctx.closePath();ctx.fillStyle=WP.nose;ctx.fill();ctx.stroke();
  ctx.fillStyle='rgba(255,255,255,.55)';ctx.fillRect(-6,-2.5,9,1.6);
 }
 ctx.restore();
}
function startTankGame(){
  showScreen('tank');
  Object.assign(tank,{running:true,playerScore:0,botScore:0,time:60,turn:'player',projectile:null,last:performance.now(),explosion:null,botThinking:false,playerX:105,movesLeft:3});
  $('#tankMoves').textContent='3 / 3'; updateTankMoveUI(); buildTankBackground();
  $('#tankPlayerScore').textContent='0'; $('#tankBotScore').textContent='0';
  $('#tankTimer').textContent='01:00'; $('#tankTurn').textContent='دورك — اضبط الزاوية والقوة ثم أطلق';
  $('#tankResult').classList.add('hidden'); $('#tankFireBtn').disabled=false;
  cancelAnimationFrame(tank.raf); clearInterval(tank.interval);
  tank.interval=setInterval(()=>{
    if(!tank.running) return;
    tank.time--;
    const m=Math.max(0,Math.floor(tank.time/60)), sec=Math.max(0,tank.time%60);
    $('#tankTimer').textContent=`${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
    if(tank.time<=0) endTankGame();
  },1000);
  tank.last=performance.now(); tank.raf=requestAnimationFrame(tankLoop);
  sfx.step();
}
function tankLoop(now){
  if(!tank.running) return;
  tank.raf=requestAnimationFrame(tankLoop);
  if(IS_MOBILE && now-(tank.lastDraw||0)<30) return; /* 30fps على الموبايل */
  tank.lastDraw=now;
  const dt=Math.min(.033,(now-tank.last)/1000); tank.last=now;
  tank.frameScale=Math.max(.5,dt*60);
  updateProjectile(dt); drawTankScene();
}
function updateProjectile(dt){
  const p=tank.projectile;
  if(!p) return;
  p.vy+=700*dt; p.x+=p.vx*dt; p.y+=p.vy*dt;
  const pos=tankPositions();
  const target=tank.turn==='player'?pos.enemy:pos.player;
  if(Math.hypot(p.x-target.x,p.y-target.y)<(tank.turn==='player'?weaponById(p.w).radius:32)){
    tank.explosion={x:p.x,y:p.y,t:.45};
    if(tank.turn==='player'){tank.playerScore+=10;$('#tankPlayerScore').textContent=tank.playerScore;}
    else {tank.botScore+=10;$('#tankBotScore').textContent=tank.botScore;}
    tank.projectile=null; tank.turn=tank.turn==='player'?'bot':'player';
    setTimeout(()=>{ if(tank.turn==='bot') botTankShoot(); else setTankTurnText(); },650);
    sfx.clue(); return;
  }
  if(p.y>tankGround(p.x)||p.x<-30||p.x>830||p.y>460){
    tank.projectile=null; tank.turn=tank.turn==='player'?'bot':'player';
    setTimeout(()=>{ if(tank.turn==='bot') botTankShoot(); else setTankTurnText(); },450);
  }
}
function updateTankMoveUI(){
  const left=tank.movesLeft;
  $('#tankMoves').textContent=`${left} / 3`;
  const canMove=tank.running&&tank.turn==='player'&&!tank.projectile&&left>0;
  $('#tankMoveLeft').disabled=!canMove||tank.playerX<=35;
  $('#tankMoveRight').disabled=!canMove||tank.playerX>=350;
}
function setTankTurnText(){
  if(!tank.running) return;
  $('#tankTurn').textContent=tank.turn==='player'?'دورك — اضبط الزاوية والقوة ثم أطلق':'دور البوت...';
  $('#tankFireBtn').disabled=tank.turn!=='player'||!!tank.projectile;
  updateTankMoveUI();
}
function firePlayerShot(){
  if(!tank.running||tank.turn!=='player'||tank.projectile) return;
  const angle=+$('#tankAngle').value*Math.PI/180;
  const power=+$('#tankPower').value;
  const pos=tankPositions();
  const speed=power*7.0;
  tank.projectile={x:pos.player.x+28,y:pos.player.y-14,vx:Math.cos(angle)*speed,vy:-Math.sin(angle)*speed,w:state.loadout.weapon};
  $('#tankFireBtn').disabled=true; $('#tankTurn').textContent='الطلقة في الهواء...'; updateTankMoveUI();
  sfx.vote();
}
function botTankShoot(){
  if(!tank.running||tank.turn!=='bot') return;
  tank.botThinking=false;
  const angle=(48+Math.random()*13)*Math.PI/180;
  const power=94+Math.random()*6;
  const pos=tankPositions();
  tank.projectile={x:pos.enemy.x-28,y:pos.enemy.y-14,vx:-Math.cos(angle)*power*7.0,vy:-Math.sin(angle)*power*7.0,w:'standard'};
  $('#tankTurn').textContent='البوت يطلق...'; sfx.vote();
}
function buildTankBackground(){
  const cv=document.createElement('canvas'); cv.width=800; cv.height=450;
  const ctx=cv.getContext('2d'), W=800,H=450, P=4;
  const sky=ctx.createLinearGradient(0,0,0,H);
  sky.addColorStop(0,'#4aa9ee'); sky.addColorStop(.6,'#8fd0fb'); sky.addColorStop(1,'#cdeeff');
  ctx.fillStyle=sky; ctx.fillRect(0,0,W,H);
  /* سحب بيكسل */
  const cloud=(cx,cy,s)=>{ ctx.fillStyle='#ffffff'; [[0,2,10,2],[1,1,8,1],[2,0,3,1],[5,0,4,1],[-1,3,12,1]].forEach(([x,y,w,h])=>ctx.fillRect(cx+x*P*s,cy+y*P*s,w*P*s,h*P*s)); ctx.fillStyle='#dff1ff'; ctx.fillRect(cx-P*s,cy+4*P*s,12*P*s,P*s); };
  cloud(70,60,2); cloud(330,110,1.5); cloud(560,45,2.2); cloud(715,130,1.2); cloud(210,190,1);
  /* حدود الأرض */
  const gy=x=>Math.round(tankGround(x)/P)*P;
  /* شجيرات */
  [[120,0],[385,1],[620,0],[740,1]].forEach(([bx,k])=>{ const y=gy(bx)-P; ctx.fillStyle='#2f8f2a'; ctx.fillRect(bx-14,y-12,28,12); ctx.fillRect(bx-8,y-20,16,8); ctx.fillStyle='#46b83a'; ctx.fillRect(bx-10,y-16,8,6); ctx.fillStyle='#1f6a1f'; ctx.fillRect(bx-14,y-4,28,4); });
  /* الأرضية: عشب + تربة */
  for(let x=0;x<W;x+=P){
    const y=gy(x);
    ctx.fillStyle='#8b5a2f'; ctx.fillRect(x,y+12,P,H-y-12);
    ctx.fillStyle='#5fbd2f'; ctx.fillRect(x,y,P,12);
    ctx.fillStyle='#8ae04a'; ctx.fillRect(x,y,P,P);
    ctx.fillStyle='#3f8f23'; ctx.fillRect(x,y+8,P,P);
    if(((x/P)*7)%5<1.2){ ctx.fillStyle='#8ae04a'; ctx.fillRect(x,y-P,P,P); }
  }
  for(let x=0;x<W;x+=P){
    const y=gy(x)+16;
    for(let k=0;k<6;k++){
      const r=Math.sin(x*12.9898+k*78.233)*43758.5453; const f=r-Math.floor(r);
      if(f<.22){ ctx.fillStyle=f<.11?'#6b4224':'#a8723f'; ctx.fillRect(x,y+k*P*5+Math.floor(f*40/P)*P,P,P); }
    }
  }
  tank.bg=cv;
}
function drawAimGuide(ctx,pos,angle,power){
  let x=pos.x+28,y=pos.y-14,vx=Math.cos(angle)*power*7.0,vy=-Math.sin(angle)*power*7.0;
  const dt=.045;
  ctx.save(); ctx.fillStyle='#ffe28a66';
  for(let i=0;i<80;i++){
    vy+=700*dt; x+=vx*dt; y+=vy*dt;
    if(y>tankGround(x)||x>820||x<0) break;
    if(i%4===0){ctx.beginPath();ctx.arc(x,y,2,0,7);ctx.fill();}
  }
  ctx.restore();
}
function drawTankScene(){
  const cv=tank.cv||(tank.cv=$('#tankCanvas')), ctx=tank.ctx||(tank.ctx=cv.getContext('2d')), W=800,H=450;
  const angEl=tank.angEl||(tank.angEl=$('#tankAngle')), powEl=tank.powEl||(tank.powEl=$('#tankPower'));
  if(!tank.bg) buildTankBackground();
  ctx.drawImage(tank.bg,0,0);
  const pos=tankPositions();
  const pAngle=+angEl.value*Math.PI/180;
  if(tank.turn==='player'&&!tank.projectile) drawAimGuide(ctx,pos,pAngle,+powEl.value);
  const SK=skinById(state.loadout.skin);
  tankDrawTank(ctx,pos.player.x,pos.player.y,SK.color,-pAngle,false,SK.dark,SK.deco);
  tankDrawTank(ctx,pos.enemy.x,pos.enemy.y,'#3a8fd8',-Math.PI/3,true,'#235f99');
  if(tank.projectile){ const pr=tank.projectile; (pr.trail||(pr.trail=[])).push({x:pr.x,y:pr.y}); if(pr.trail.length>10) pr.trail.shift(); tankDrawMissile(ctx,pr); }
  if(tank.explosion){ const e=tank.explosion, k=1-e.t/.45;
    ctx.save(); ctx.globalAlpha=Math.max(0,e.t*2.2);
    [['#ff4d2e',46],['#ffa62e',34],['#ffe27a',20]].forEach(([c,r])=>{ ctx.fillStyle=c; ctx.beginPath(); ctx.arc(e.x,e.y,r*k+4,0,7); ctx.fill(); });
    ctx.fillStyle='#fff'; for(let i=0;i<8;i++){ const a=i*Math.PI/4+k, d=50*k+6; ctx.fillRect(e.x+Math.cos(a)*d-2,e.y+Math.sin(a)*d-2,5,5); }
    ctx.restore(); e.t-=.04*(tank.frameScale||1); if(e.t<=0)tank.explosion=null; }
  ctx.font='bold 13px Tahoma'; ctx.textAlign='center'; ctx.textBaseline='middle';
  [['أنت',pos.player,SK.tag],['البوت',pos.enemy,'#3a8fd8']].forEach(([t,p,c])=>{
    const w=ctx.measureText(t).width+18; tankRR(ctx,p.x-w/2,p.y-52,w,20,10); ctx.fillStyle=c; ctx.fill(); ctx.lineWidth=2.5; ctx.strokeStyle='#1c0f2b'; ctx.stroke(); ctx.fillStyle='#fff'; ctx.fillText(t,p.x,p.y-41.5);
  });
}
function endTankGame(){
  if(!tank.running) return;
  tank.running=false; clearInterval(tank.interval); cancelAnimationFrame(tank.raf);
  const win=tank.playerScore>tank.botScore;
  const draw=tank.playerScore===tank.botScore;
  const xp=win?180:draw?90:60;
  const tokens=win?(tank.playerScore>=50?3:2):0;
  if(tokens) state.tokens+=tokens;
  addBattleProgress(win?70:35,xp);
  state.mstats.plays++; state.mstats.hits+=Math.round(tank.playerScore/10); if(win) state.mstats.wins++; if(tank.playerScore>=50) state.mstats.score50++;
  save();
  $('#tankMoveLeft').disabled=true; $('#tankMoveRight').disabled=true; $('#tankFireBtn').disabled=true;
  $('#tankResult').classList.remove('hidden');
  $('#tankResult').innerHTML=`<div><h2>${win?'🏆 فوز!':draw?'🤝 تعادل':'💥 خسارة'}</h2><div class="score">${tank.playerScore} — ${tank.botScore}</div><p>${win?'تفوقت على البوت في ميدان المعركة.':draw?'انتهى الوقت بالتعادل.':'البوت حصل على نقاط أكثر هذه المرة.'}</p><p style="color:var(--gold);font-weight:800">+${xp} XP لتقدم المحقق</p>${tokens?`<p class="token-line">+${tokens} تانك توكن — اصرفها في متجر الدبابات</p>`:''}<div style="display:flex;gap:8px;margin-top:14px;justify-content:center"><button class="btn btn-gold" id="tankAgainBtn">معركة جديدة</button><button class="btn btn-ghost" id="tankMenuBtn">القائمة</button></div></div>`;
  if(win) sfx.win(); else sfx.lose();
  $('#tankAgainBtn').onclick=startTankGame;
  $('#tankMenuBtn').onclick=()=>{ showScreen('menu'); };
}
//$('#btnTank').onclick=startTankGame;
//$('#tankFireBtn').onclick=firePlayerShot;
//$('#tankAngle').oninput=e=>$('#angleVal').textContent=e.target.value+'°';
//$('#tankPower').oninput=e=>$('#powerVal').textContent=e.target.value;
function movePlayerTank(dir){
  if(!tank.running||tank.turn!=='player'||tank.projectile) return toast('انتظر دورك أو انتهاء الطلقة');
  if(tank.movesLeft<=0){ updateTankMoveUI(); return toast('استخدمت كل تحركاتك الثلاثة'); }
  const oldX=tank.playerX;
  tank.playerX=Math.max(35,Math.min(350,tank.playerX+dir*28));
  if(tank.playerX===oldX){ updateTankMoveUI(); return toast('لا يمكن التحرك أكثر في هذا الاتجاه'); }
  tank.movesLeft--;
  updateTankMoveUI();
  if(tank.movesLeft===0) setTimeout(()=>toast('استُهلكت التحركات الثلاثة لهذه المعركة'),120);
  tone(360,.06,'triangle',.1); tone(480,.08,'sine',.08,.04);
}
//$('#tankMoveLeft').onclick=()=>movePlayerTank(-1);
//$('#tankMoveRight').onclick=()=>movePlayerTank(1);
//$('#tankBackBtn').onclick=()=>{ tank.running=false; clearInterval(tank.interval); cancelAnimationFrame(tank.raf); showScreen('menu'); };

/* ---------- EXTRA MENU ---------- */
$('#btnHow').onclick=()=>{
  
  modal('كيف تلعب «مين المذنب»','١) أضف من 3 إلى 12 لاعبًا (أوفلاين بمحقق، وأونلاين من غير محقق).\n\n٢) مرر الجهاز لكل لاعب لعرض بطاقة دوره السرية، ثم أخفها قبل تمرير الجهاز.\n\n٣) في وضع التحقيق اقرأوا القضية والأدلة والشهادات على مراحل، وناقشوا التناقضات.\n\n٤) صوّتوا سرًا. إذا حصل المذنب على أعلى الأصوات يفوز الأبرياء، وإذا اتُهم بريء أو حدث تعادل يفوز المذنب.\n\n٥) استخدموا العملات في المتجر لشراء الثيمات والديكورات.','', 'فهمت');
  $('#modalCancel').textContent='إغلاق';
  $('#modalOk').onclick=()=>{ $('#modal').classList.add('hidden'); $('#modalCancel').textContent='إلغاء'; };
};
$('#btnQuick').onclick=()=>{
  
  const shuffled=[...demoNames].sort(()=>Math.random()-.5);
  players=shuffled.slice(0,4+Math.floor(Math.random()*5));
  state.mode='classic'; save();
  assignRoles();
};
$('#btnAchievements').onclick=()=>{ renderAchievements(); showScreen('achievements'); };
function renderAchievements(){
  const a=[
    {icon:'🔎',name:'أول قضية',desc:'حل قضية واحدة.',ok:state.stats.cases>=1},
    {icon:'📁',name:'محقق نشيط',desc:'العب 5 قضايا.',ok:state.stats.cases>=5},
    {icon:'🗂️',name:'خبير الملفات',desc:'العب 10 قضايا.',ok:state.stats.cases>=10},
    {icon:'⚖️',name:'عدالة أولى',desc:'حقّق أول انتصار للأبرياء.',ok:state.stats.wins>=1},
    {icon:'🏅',name:'حامي الحقيقة',desc:'سجّل 3 انتصارات.',ok:state.stats.wins>=3},
    {icon:'🕶️',name:'ظل بارع',desc:'افز كمذنب 3 مرات.',ok:state.stats.culpritWins>=3},
    {icon:COIN_IMG,name:'ثري التحقيق',desc:'اجمع 1000 عملة.',ok:state.coins>=1000},
    {icon:'🎨',name:'جامع الثيمات',desc:'امتلك 3 ثيمات.',ok:state.ownedThemes.length>=3}
  ];
  $('#achCount').textContent=a.filter(x=>x.ok).length+' / '+a.length;
  $('#achievementGrid').innerHTML=a.map(x=>`<div class="ach-card ${x.ok?'unlocked':'locked'}"><div class="ach-icon">${x.icon}</div><div><h4>${x.name}</h4><p>${x.desc}</p></div></div>`).join('');
}

/* ---------- ARCHIVE ---------- */
$('#btnCases').onclick=()=>{ renderArchive(); showScreen('cases'); };
function renderArchive(){
  const el=$('#caseArchive');
  if(!state.archive.length){ el.innerHTML='<div class="empty-state">📭 لم تلعبوا أي قضية بعد.<br>ابدأوا تحقيقًا جديدًا ليظهر هنا.</div>'; return; }
  el.innerHTML=state.archive.map(a=>`<div class="archive-item"><div><b>${a.title}</b><small>${a.date} • المذنب: ${a.culprit}</small></div><span style="color:${a.win?'var(--green)':'var(--red)'};font-weight:800;font-size:.78rem">${a.win?'فاز الأبرياء':'فاز المذنب'} • +${a.reward}🪙</span></div>`).join('');
}

/* ---------- GLOBAL BUTTON SFX ---------- */
const CLICKABLE='button, a[href], [role="button"], .icon-btn, .back-btn, .tab, .bp-tab, .suspect-btn, .mode-btn, .bot-count, .switch, label, select, input[type="checkbox"], input[type="range"], .shop-card, .bp-item, .bp-tier, .mission, .archive-item, .evidence-card, .theme-card, [data-back], [data-buy], [data-activate]';
let _lastPtr=0;
document.addEventListener('pointerdown',e=>{
  const el=e.target.closest&&e.target.closest(CLICKABLE);
  if(!el) return;
  _lastPtr=Date.now();
  const off=el.disabled||el.closest('button:disabled');
  playClick(!!off); /* الزر المعطّل يعطي نقرة خافتة بدل الصمت */
},true);
/* التنقّل بلوحة المفاتيح (Enter/Space) لا يولّد pointerdown */
document.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(e.detail===0 && Date.now()-_lastPtr>400 && btn && !btn.disabled) playClick();
  if(btn && !btn.disabled) uiSound(btn);
},true);

/* ---------- KEYBOARD ---------- */
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    if(!$('#modal').classList.contains('hidden')) $('#modal').classList.add('hidden');
    else if(!$('#evidenceDrawer').classList.contains('hidden')) $('#evidenceDrawer').classList.add('hidden');
  }
  if(e.key==='Enter' && $('#screen-setup').classList.contains('active') && document.activeElement===$('#playerName')) addPlayer();
});

/* ---------- ACCOUNT / PROFILE / CLOUD ---------- */
const I18N={
 ar:{onb_name_title:'اكتب اسمك',onb_name_ph:'اسمك في اللعبة',onb_name_hint:'من 3 إلى 16 حرفًا. لا يمكن تغيير الاسم لاحقًا.',onb_continue:'متابعة',
  err_invalid:'الاسم غير صالح أو مستخدم',err_net:'تعذّر الاتصال بالسيرفر. حاول مرة أخرى.',err_noserver:'السيرفر غير مُعدّ بعد.',
  onb_welcome:'أهلاً',onb_your_id:'رقمك التعريفي (ID) — اضغط لنسخه',onb_copy:'نسخ',onb_locked:'🔒 الاسم والـ ID ثابتان ولا يمكن تغييرهما.',onb_start:'ابدأ',copied:'تم نسخ الـ ID',
  prof_title:'الملف الشخصي',prof_name:'الاسم',prof_id:'ID',prof_level:'المستوى',prof_coins:'العملات',prof_tank:'تانك كوين',close:'إغلاق',
  codes_title:'الأكواد',codes_sub:'اكتب كودًا لفتح مكافأة',code_gift_label:'كود هدية للجميع:',code_once:'كل كود يعمل مرة واحدة لكل حساب.',
  code_empty:'اكتب الكود أولًا',code_bad:'الكود غير صالح أو مستخدم قبل كده',code_net:'تعذّر الاتصال بالسيرفر. حاول مرة أخرى.',
  reward_title:'🎉 استلمت جائزة!',reward_continue:'تخطي',rw_coins:'عملات',daily:'المكافأة اليومية',rw_tokens:'تانك كوين',
  ban_title:'تم حظر حسابك',ban_reason:'السبب'},
 en:{onb_name_title:'Enter your name',onb_name_ph:'Your in-game name',onb_name_hint:'3 to 16 characters. You cannot change your name later.',onb_continue:'Continue',
  err_invalid:'This name is invalid or already used',err_net:'Could not reach the server. Please try again.',err_noserver:'The server is not configured yet.',
  onb_welcome:'Welcome',onb_your_id:'Your player ID — tap to copy',onb_copy:'Copy',onb_locked:'🔒 Your name and ID are permanent and cannot be changed.',onb_start:'Start',copied:'ID copied',
  prof_title:'Profile',prof_name:'Name',prof_id:'ID',prof_level:'Level',prof_coins:'Coins',prof_tank:'Tank Coins',close:'Close',
  codes_title:'Codes',codes_sub:'Enter a code to unlock a reward',code_gift_label:'Gift code for everyone:',code_once:'Each code works once per account.',
  code_empty:'Enter a code first',code_bad:'This code is invalid or already used',code_net:'Could not reach the server. Please try again.',
  reward_title:'🎉 Reward received!',reward_continue:'Skip',rw_coins:'Coins',daily:'Daily reward',rw_tokens:'Tank Coins',
  ban_title:'Your account has been banned',ban_reason:'Reason'}
};
function t(k){ return (I18N[state.lang]&&I18N[state.lang][k])||I18N.ar[k]||k; }
function applyAccountTexts(){
  ['#screen-onboard','#profileModal','#rewardCut','#codePublic'].forEach(s=>{ const el=$(s); if(el){ el.dir=state.lang==='en'?'ltr':'rtl'; el.lang=state.lang; } });
  $$('[data-i18n]').forEach(el=>{ el.textContent=t(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach(el=>{ el.placeholder=t(el.dataset.i18nPh); });
}
var cloudTimer=null;
function snapshot(){ const s=JSON.parse(JSON.stringify(state)); delete s.account; return s; }
function cloudSaveSoon(){ if(!state||!state.account||!Backend.configured()) return; clearTimeout(cloudTimer); cloudTimer=setTimeout(()=>flushCloud(),700); }
function flushCloud(keepalive){ clearTimeout(cloudTimer); if(!state.account||!Backend.configured()) return Promise.resolve(false); return Backend.saveData(state.account.id,snapshot(),keepalive).then(()=>true).catch(()=>false); }
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='hidden') flushCloud(true); });
window.addEventListener('pagehide',()=>flushCloud(true));

function renderProfileChip(){
  const c=$('#profileChip'); if(!c) return;
  c.classList.toggle('hidden',!state.account);
  if(state.account){ $('#pcName').textContent=state.account.name; $('#pcId').textContent=state.account.id; $('#pcLv').textContent=state.player.level; }
}
function copyText(txt){
  return (navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(txt):Promise.reject()).catch(()=>{
    const ta=document.createElement('textarea'); ta.value=txt; ta.style.cssText='position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    try{ document.execCommand('copy'); }catch(_){} ta.remove();
  });
}
function copyId(){ if(!state.account) return; copyText(state.account.id).then(()=>toast(t('copied'))); }
function openProfile(){
  if(!state.account) return; applyAccountTexts();
  $('#pmName').textContent=state.account.name; $('#pmId').textContent=state.account.id;
  
  renderProfileBanner(); renderMenu();
  $('#profileModal').classList.remove('hidden');
}
$('#profileChip').onclick=openProfile;
$('#pmClose').onclick=()=>$('#profileModal').classList.add('hidden');
$('#pmCopy').onclick=copyId; $('#onbIdBtn').onclick=copyId;

/* التسجيل */
function onbStep(id){ ['onbLang','onbName','onbDone'].forEach(x=>$('#'+x).classList.toggle('hidden',x!==id)); }
function showOnboard(){ document.body.classList.add('onboarding'); onbStep('onbLang'); applyAccountTexts(); showScreen('onboard'); }
$$('#onbLang [data-lang]').forEach(b=>b.onclick=()=>{ state.lang=b.dataset.lang; save(); applyAccountTexts(); onbStep('onbName'); $('#onbNameInput').focus(); });
let onbBusy=false;
async function submitName(){
  if(onbBusy) return; const err=$('#onbErr'); err.textContent='';
  const v=Backend.validateName($('#onbNameInput').value);
  if(!v.ok){ sfx.error(); err.textContent=t('err_invalid'); return; }
  onbBusy=true; $('#onbContinue').disabled=true;
  let r; try{ r=await Backend.register(v.name,state.lang); }catch(e){ r={ok:false,code:'network',detail:Backend.describeError(e)}; }
  onbBusy=false; $('#onbContinue').disabled=false;
  if(!r.ok){ sfx.error(); err.textContent=r.code==='invalid'?t('err_invalid'):r.code==='noserver'?t('err_noserver'):netMsg('err_net',null,r.detail); return; }
  state.account={id:r.id,name:r.name}; save(); flushCloud();
  $('#onbWelcomeName').textContent=r.name; $('#onbIdVal').textContent=r.id; onbStep('onbDone'); sfx.buy();
}
$('#onbContinue').onclick=submitName;
$('#onbNameInput').addEventListener('keydown',e=>{ if(e.key==='Enter') submitName(); });
$('#onbStart').onclick=()=>{ document.body.classList.remove('onboarding'); renderProfileChip(); showScreen('menu'); claimDaily(true); };
(()=>{const d=document.createElement('div');d.innerHTML='<hr><input id="onbIdInput" inputmode="numeric" maxlength="8" placeholder="رقم الحساب (8 أرقام)"><button id="onbLogin" class="btn primary">دخول بحساب موجود</button>';$('#onbName').appendChild(d);$('#onbLogin').onclick=async()=>{const id=$('#onbIdInput').value.trim();if(!/^\d{8}$/.test(id)){$('#onbErr').textContent='اكتب رقم حساب صحيح 8 أرقام';return;}try{const{profile}=await Backend.loadAccount(id);if(!profile){$('#onbErr').textContent='الحساب ده مش موجود';return;}state.account={id:String(profile.id),name:profile.name};save();await pullCloud();document.body.classList.remove('onboarding');renderProfileChip();showScreen('menu');claimDaily(true);}catch(e){$('#onbErr').textContent='الحساب ده مش موجود';}};})();
/* يجيب نسخة السحابة ويعتمدها لو أحدث من المحلية */
async function pullCloud(){
  const {profile,data}=await Backend.loadAccount(state.account.id);
  if(profile&&profile.name&&/^\d{8}$/.test(String(profile.id))) state.account={id:String(profile.id),name:profile.name};
  if(data&&typeof data==='object'&&(data.savedAt||0)>(state.savedAt||0)){
    const acc=state.account; localStorage.setItem(STORE_KEY,JSON.stringify({...data,account:acc})); state=loadState();
    applyTheme(); updateCoins(); renderMenu(); applyAccountTexts();
  }else if(!data){ if(await Backend.ensureAccount(state.account.id,state.account.name)) flushCloud(); }
}
setInterval(()=>{if(state&&state.account&&Backend.configured()&&document.visibilityState==='visible'&&!banned){pullCloud().catch(()=>{});}},30000);
/* ---------- المكافأة اليومية: مرة كل يوم لكل حساب ---------- */
const DAILY_REWARD=100;
function todayKey(){ const d=new Date(), p=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; }
/* synced=false: بدون نت. بنحفظ على الجهاز من غير ما نغيّر savedAt ولا نرفع للسحابة،
   عشان مجرد فتح اللعبة بنسخة قديمة ميمسحش تقدم أحدث من جهاز تاني */
function claimDaily(synced){
  const today=todayKey();
  if(!state.account||banned||(state.lastDaily||'')>=today) return;
  state.lastDaily=today; state.coins+=DAILY_REWARD;
  if(synced){ save(); flushCloud(); }else{ localStorage.setItem(STORE_KEY,JSON.stringify(state)); updateCoins(); }
  toast(`🎁 ${t('daily')}: +${DAILY_REWARD} ${t('rw_coins')}`); sfx.buy();
}

async function bootAccount(){
  applyAccountTexts();
  if(!state.account){ showOnboard(); return; }
  document.body.classList.remove('onboarding'); showScreen('menu'); renderProfileChip();
  try{ const c=JSON.parse(localStorage.getItem(BAN_CACHE)||'null'); if(c&&c.id===state.account.id) showBan(c); }catch(_){}
  if(!Backend.configured()){ showBan({verificationError:true}); return; }
  try{ if(await checkBan()) return; }catch(_){ /* مفيش نت: نكمل، والغرف والأكواد بتتحقق لوحدها */ }
  try{
    await pullCloud();
    normalizePlayerProgress(); updateInvestigatorBadge();
    claimDaily(true);
  }catch(e){ claimDaily(false); /* بدون إنترنت: نكمل بالنسخة المحلية */ }
  syncGrants();
}
document.addEventListener('visibilitychange',async()=>{
  if(document.visibilityState!=='visible'||!state||!state.account||banned||!Backend.configured()||localStorage.getItem('mm_signed_out')) return;
  if((state.lastDaily||'')>=todayKey()) return;
  try{ if(await checkBan()) return; await pullCloud(); claimDaily(true); }catch(_){ claimDaily(false); }
});
setInterval(()=>{ if(state&&state.account&&Backend.configured()&&document.visibilityState==='visible'){ checkBan().then(b=>{ if(!b) syncGrants(); }).catch(()=>{}); } },10000);
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible'&&state&&state.account&&Backend.configured()){ checkBan().then(b=>{ if(!b) syncGrants(); }).catch(()=>{}); } });

/* ---------- الحظر ---------- */
const BAN_CACHE='mm_ban_cache_v1';
let banTimer=null,banExpiryTimer=null;
function showBan(b){
  banned=b||{};const verificationError=!!banned.verificationError;banned.permanent=!verificationError&&(!!banned.permanent||!Number.isFinite(Number(banned.expiresAt))); const reason=String(banned.reason||'').trim();
  $('#banTitle').textContent=verificationError?'تعذر التحقق من حالة الحظر':t('ban_title');
  $('#banReason').textContent=verificationError?'لازم تتصل بالإنترنت عشان نتحقق من حالة حسابك قبل الدخول.':(reason?t('ban_reason')+': '+reason:'');
  const countdown=$('#banCountdown');
  const paint=()=>{if(!countdown)return;if(verificationError){countdown.textContent='الدخول متوقف مؤقتًا لحين نجاح الاتصال بالسيرفر.';return;}if(banned.permanent){countdown.textContent='هذا حظر نهائي ولا ينتهي تلقائيًا.';return;}const left=Number(banned.expiresAt||0)-Date.now();if(left<=0){countdown.textContent='انتهت مدة الحظر. جاري تحديث حالة الحساب...';return;}let ms=left;const d=Math.floor(ms/86400000);ms%=86400000;const h=Math.floor(ms/3600000);ms%=3600000;const m=Math.floor(ms/60000);countdown.textContent=`متبقي على فك الحظر: ${d} يوم، ${h} ساعة، ${m} دقيقة`;};
  clearInterval(banTimer);clearTimeout(banExpiryTimer);paint();if(!verificationError&&!banned.permanent){banTimer=setInterval(paint,1000);const wait=Math.max(0,Number(banned.expiresAt||0)-Date.now());banExpiryTimer=setTimeout(()=>checkBan().catch(()=>{}),Math.min(wait+100,2147480000));}
  const el=$('#banScreen'); el.dir=state.lang==='en'?'ltr':'rtl'; el.classList.remove('hidden');
  try{ if(net.active||net.peer) teardownRoom(); }catch(_){}
  if(!verificationError){try{ localStorage.setItem(BAN_CACHE,JSON.stringify({id:state.account?state.account.id:'',reason,permanent:!!banned.permanent,expiresAt:banned.expiresAt||null})); }catch(_){}}
}
function hideBan(){ clearInterval(banTimer);clearTimeout(banExpiryTimer);banTimer=null;banExpiryTimer=null;banned=null; $('#banScreen').classList.add('hidden'); try{ localStorage.removeItem(BAN_CACHE); }catch(_){} showScreen('menu'); }
/* true = محظور. الحظر المؤقت المنتهي لا يمنع الدخول حتى لو بقي سجله في Firebase. */
async function checkBan(){
  if(!state.account) return false;
  if(!Backend.configured()) throw new Error('nodb');
  const b=await Backend.getBan(state.account.id);
  if(b&&(!b.permanent&&Number.isFinite(Number(b.expiresAt))&&Number(b.expiresAt)<=Date.now())){if(banned)hideBan();return false;}
  if(b){ showBan(b); return true; }
  if(banned) hideBan();
  return false;
}

/* ---------- المنح (عملات/توكن/ثيمات/بنرات من المطور) ---------- */
let grantSyncing=false;
function applyGrant(q,lines){
  const n=Math.floor(Number(q.n)||0);
  if(q.type==='coins'&&n>0&&n<=1e8){ state.coins+=n; lines.push('+'+n+' '+t('rw_coins')); return true; }
  if(q.type==='tokens'&&n>0&&n<=1e8){ state.tokens+=n; lines.push('+'+n+' '+t('rw_tokens')); return true; }
  if(q.type==='theme'&&themes.some(x=>x.id===q.item)){ if(!state.ownedThemes.includes(q.item)) state.ownedThemes.push(q.item); lines.push('🎨 '+(themes.find(x=>x.id===q.item).name)+' (Limited)'); return true; }
  if(q.type==='banner'&&bannerById(q.item)){ if(!state.ownedBanners.includes(q.item)) state.ownedBanners.push(q.item); lines.push('🏴 '+bannerById(q.item).name+' (Limited)'); return true; }
  if(q.type==='pack'){const p=PACKS.find(x=>x.id===q.item);if(!p)return false;if(!state.ownedThemes.includes(p.theme))state.ownedThemes.push(p.theme);if(!state.ownedBanners.includes(p.banner))state.ownedBanners.push(p.banner);lines.push('🎁 '+p.name);return true;}
  if(q.type==='maxlevel'){state.player.level=100;state.player.xp=0;state.bp=state.bp&&typeof state.bp==='object'?state.bp:{level:1,xp:0};state.bp.level=100;state.bp.xp=0;lines.push('⭐ مستوى المحقق 100 · مستوى الباتل باس 100');return true;}
  if(q.type==='revoke_theme'&&q.item!=='midnight'){ state.ownedThemes=state.ownedThemes.filter(x=>x!==q.item); return true; }
  if(q.type==='revoke_banner'){ state.ownedBanners=state.ownedBanners.filter(x=>x!==q.item); return true; }
  return false;
}
async function syncGrants(){
  if(grantSyncing||banned||!state.account||!Backend.configured()) return;
  grantSyncing=true;
  try{
    const id=state.account.id; const g=(await Backend.getGrants(id))||{};
    const queue=g.queue&&typeof g.queue==='object'?g.queue:{}, done=g.done&&typeof g.done==='object'?g.done:{};
    let changed=false; const lines=[];
    const receipts=new Set(state.adminGrantReceipts||[]);
    const pending=[];
    for(const gid of Object.keys(queue).sort()){
      if(done[gid]||!queue[gid]||typeof queue[gid]!=='object') continue;
      if(!receipts.has(gid)){
        if(applyGrant(queue[gid],lines)){receipts.add(gid);changed=true;}
      }
      if(receipts.has(gid))pending.push(gid);
    }
    if(changed||pending.length){state.adminGrantReceipts=[...receipts];save();const saved=await flushCloud();if(!saved)return;if(changed){applyTheme();renderThemes();renderProfileBanner();if(lines.length){toast(lines.join(' · '));sfx.buy();}}changed=false;}
    for(const gid of pending){try{await Backend.claimGrant(id,gid);}catch(e){break;}}
    const lim=g.limited&&typeof g.limited==='object'?g.limited:{};
    const nt=Object.keys(lim.themes||{}).filter(x=>themes.some(t=>t.id===x));
    const nb=Object.keys(lim.banners||{}).filter(x=>bannerById(x));
    const prev=state.limited||{themes:[],banners:[]};
    prev.themes.filter(x=>!nt.includes(x)&&x!=='midnight').forEach(x=>{ if(state.ownedThemes.includes(x)){ state.ownedThemes=state.ownedThemes.filter(y=>y!==x); changed=true; } });
    prev.banners.filter(x=>!nb.includes(x)).forEach(x=>{ if(state.ownedBanners.includes(x)){ state.ownedBanners=state.ownedBanners.filter(y=>y!==x); changed=true; } });
    nt.forEach(x=>{ if(!state.ownedThemes.includes(x)){ state.ownedThemes.push(x); changed=true; } });
    nb.forEach(x=>{ if(!state.ownedBanners.includes(x)){ state.ownedBanners.push(x); changed=true; } });
    if(JSON.stringify(prev)!==JSON.stringify({themes:nt,banners:nb})){ state.limited={themes:nt,banners:nb}; changed=true; }
    if(changed){
      if(!state.ownedThemes.includes(state.activeTheme)) state.activeTheme='midnight';
      if(state.activeBanner&&!state.ownedBanners.includes(state.activeBanner)) state.activeBanner=null;
      save(); flushCloud(); applyTheme(); renderThemes(); renderProfileBanner();
      if(lines.length){ toast(lines.join(' · ')); sfx.buy(); }
    }
  }catch(e){ /* بدون نت: نعيد المحاولة لاحقًا */ }
  finally{ grantSyncing=false; }
}

/* كات سين الجائزة */
function showRewardCut(entry,lines){
  applyAccountTexts(); const rc=$('#rewardCut');
  $('#rcIcon').textContent=entry.icon; $('#rcTitle').textContent=t('reward_title');
  $('#rcList').innerHTML=lines.map(l=>'<li>'+escapeHtml(l)+'</li>').join('');
  rc.classList.remove('hidden','play'); void rc.offsetWidth; rc.classList.add('play');
}
function hideRewardCut(){ $('#rewardCut').classList.add('hidden'); }
$('#rcSkip').onclick=hideRewardCut;

/* init */
normalizePlayerProgress(); applyTheme(); updateCoins(); updateInvestigatorBadge();
/* ===== الحقيبة وتسجيل الخروج و✕ والأصوات ===== */
let bagTab='all';
const BAG_TABS=[['all','الكل'],['theme','الثيمات'],['banner','البنرات'],['skin','سكنات الدبابات'],['weapon','سكنات الصواريخ'],];
function bagItems(){
  const out=[], add=(type,it,on,pic)=>out.push({type,id:it.id,name:it.name,on,pic});
  themes.filter(x=>state.ownedThemes.includes(x.id)).forEach(x=>add('theme',x,state.activeTheme===x.id,`<div class="shop-preview ${x.cls||''}"></div>`));
  BANNERS.filter(x=>state.ownedBanners.includes(x.id)).forEach(x=>add('banner',x,state.activeBanner===x.id,`<div class="shop-preview banner-preview">${bannerHTML(x.id,'')}</div>`));
  [['skin',TANK_SKINS],['weapon',TANK_WEAPONS]].forEach(([k,list])=>list.filter(x=>ownsTank(k,x)).forEach(x=>add(k,x,state.loadout[k]===x.id,`<canvas class="bag-tank-art" width="168" height="96" data-${k}="${x.id}"></canvas>`)));
  decor.filter(x=>state.ownedDecor.includes(x.id)).forEach(x=>add('decor',x,state.activeDecor===x.id,`<div class="shop-preview">${x.icon}</div>`));
  return out;
}
function renderBag(){
  $('#bagTabs').innerHTML=BAG_TABS.map(([k,n])=>`<button class="tab ${k===bagTab?'active':''}" data-bt="${k}">${n}</button>`).join('');
  const list=bagItems().filter(x=>bagTab==='all'||x.type===bagTab);
  $('#bagGrid').innerHTML=list.map(x=>`<button class="shop-card bag-card ${x.on?'theme-current':''}" data-eq="${x.type}:${x.id}">${x.pic}<div class="shop-body"><h4>${x.name}</h4>${x.on?'<span class="bag-on">مُجهز</span>':''}</div></button>`).join('')||'<p class="bag-empty">لسه معندكش حاجة هنا</p>';
  $$('#bagGrid canvas[data-skin]').forEach(cv=>{const c=cv.getContext('2d'),sk=skinById(cv.dataset.skin);c.save();c.scale(1.5,1.5);c.fillStyle='rgba(255,255,255,.07)';c.fillRect(0,56,112,10);tankDrawTank(c,56,52,sk.color,-.5,false,sk.dark,sk.deco);c.restore();});
  $$('#bagGrid canvas[data-weapon]').forEach(cv=>{const c=cv.getContext('2d');c.save();c.scale(2.2,2.2);const tr=[];for(let i=0;i<10;i++)tr.push({x:8+i*3,y:21+Math.sin(i)*.8});tankDrawMissile(c,{x:52,y:21,vx:1,vy:.05,trail:tr,w:cv.dataset.weapon});c.restore();});
 
  $$('[data-bt]').forEach(b=>b.onclick=()=>{ bagTab=b.dataset.bt; renderBag(); });
  $$('[data-eq]').forEach(b=>b.onclick=()=>{
    const [k,id]=b.dataset.eq.split(':');
    if(k==='theme') state.activeTheme=id; else if(k==='banner') state.activeBanner=id; else if(k==='decor') state.activeDecor=id; else state.loadout[k]=id;
    save(); applyTheme(); paintBanners(); sfx.buy(); renderBag();
  });
}
$('#btnThemes').onclick=()=>{ bagTab='all'; renderBag(); showScreen('bag'); };
const oldBind=bindShopButtons;
bindShopButtons=function(){
  $$('#shopGrid .shop-card').forEach(c=>{ const b=c.querySelector('[data-activate],button[disabled]'); if(b&&!b.textContent.includes('🔒')){ b.textContent='في الحقيبة'; b.disabled=true; b.removeAttribute('data-activate'); } });
  oldBind();
};
function paintBanners(){
  const b=activeBannerDef(), name=state.account?state.account.name:'';
  const home=$('#homeBanner'); if(home) home.innerHTML=b?bannerHTML(b.id,name):'';
  const chip=$('#profileChip'); if(chip){ chip.className=chip.className.replace(/ ?banner(-\w+)?/g,''); if(b) chip.classList.add('banner','banner-'+b.id); }
  renderProfileBanner();
}
const oldMenu=renderMenu; renderMenu=function(){ oldMenu.apply(this,arguments); paintBanners(); updateInvestigatorBadge(); };

/* أصوات جديدة */
const tune=(notes,type,vol,gap)=>{ if(!state.settings.sfx) return; initAudio(); notes.forEach((f,i)=>tone(f,gap*1.6,type,vol,i*gap)); };
playClick=()=>tune([620,930],'square',.05,.03);
sfx.open=()=>tune([330,495,660],'triangle',.12,.05);
sfx.close=()=>tune([660,440],'triangle',.1,.05);
sfx.buy=()=>tune([988,1319,1760],'square',.08,.07);
sfx.win=()=>tune([523,659,784,1047,784,1047],'square',.1,.11);
sfx.lose=()=>tune([392,330,262,196],'sawtooth',.09,.16);
const oldShow=showScreen;
showScreen=function(id){ const was=$('.screen.active'); oldShow(id); if(was&&was.id!=='screen-'+id) (id==='menu'?sfx.close:sfx.open)(); };

/* ✕ في شاشات اللعب */
['roles','case','vote','social','result'].forEach(n=>{
  const x=document.createElement('button'); x.className='game-x'; x.textContent='✕'; x.setAttribute('aria-label','إغلاق');
  x.onclick=()=>modal('الخروج من اللعبة','تخرج للقائمة الرئيسية؟',()=>{ if(net.active){ teardownRoom(); } showScreen('menu'); },'أيوه');
  $('#screen-'+n).prepend(x);
});

const OUT_KEY='mm_signed_out';
function showGate(){
  const g=document.createElement('div'); g.className='gate';
  g.innerHTML='<button class="btn btn-gold big">دخول اللعبة</button>';
  g.firstChild.onclick=()=>{ localStorage.removeItem(OUT_KEY); g.remove(); bootAccount(); };
  document.body.append(g);
}
const oldBoot=bootAccount;
bootAccount=async function(){ if(localStorage.getItem(OUT_KEY)) return showGate(); await oldBoot(); paintBanners(); };
const out=document.createElement('button'); out.className='btn logout-btn'; out.textContent='تسجيل الخروج من الحساب';
out.onclick=()=>{
  $('#profileModal').classList.add('hidden');
  modal('تسجيل الخروج','متأكد إنك عايز تخرج من حسابك؟',()=>{ save(); flushCloud(); localStorage.setItem(OUT_KEY,'1'); showScreen('menu'); showGate(); },'أيوه');
  $('#modalCancel').textContent='لأ';
};
$('#profileModal .pm-card').append(out);
const outSet=out.cloneNode(true); outSet.onclick=out.onclick; $('#screen-settings .panel').append(outSet);
const pmX=document.createElement('button'); pmX.className='game-x'; pmX.textContent='✕';
pmX.onclick=()=>$('#profileModal').classList.add('hidden'); $('#profileModal .pm-card').prepend(pmX);
/* ===== UI v12 ===== */
(()=>{
document.addEventListener('contextmenu',e=>{if(!e.target.closest('input,textarea'))e.preventDefault()});
/* البانر */
const old=paintBanners;
paintBanners=function(){old();const h=$('#homeBanner'),b=activeBannerDef(),id=b?b.id:'noir';
 if(h)h.innerHTML=`<div class="banner banner-${id}"><span class="bn-name home-title">مين المذنب</span></div>`;fit()};
const fit=()=>requestAnimationFrame(()=>$$('.banner:not(#homeBanner .banner) .bn-name').forEach(n=>{n.style.fontSize='';let s=parseFloat(getComputedStyle(n).fontSize);while(n.scrollWidth>n.clientWidth&&s>12)n.style.fontSize=--s+'px'}));
new MutationObserver(fit).observe(document.body,{childList:true,subtree:true});
/* الأنيميشن: [شكل,عدد,لون] */
const T={midnight:'orb8#a66bff star40#fff',night:'star35#fff leaf10#7fae4a fly14#d6ff6b glow1#ffb84a moon1#eef',space:'star50#fff meteor2#fff planet3#ff9a5a',summer:'sun1#ffd86b wave14#fff bird4#432',christmas:'snow60#fff light24#f44',island:'moon1#dfefff wave22#cfeaff leaf7#3c9a55',neon:'grid1#2bf0ff light20#ff2bd6',sakura:'leaf26#ffaacb',oasis:'sun1#ffc070 wave16#bff leaf7#4d8a45',frost:'snow55#fff wave10#fff',dream:'cloud5#fff heart10#ff7fb0 star20#fff6a0',vip:'star30#ffe27a fly30#ffc840 glow1#ffd86b',sword:'flame2#ff8a2a star18#fff fly20#ffe9a0 glow1#bfe0ff',lightning:'bolt1#bfe6ff orb7#2aa0ff',redhack:'code18#ff3040 light10#0f6 glow1#ff2030',harydev:'code26#00ff88 cursor1#0f8',desert:'sand70#ffe6b0 tank2#5a4a2a',steel:'beam2#fff tank3#39465a',warzone:'smoke9#555 flame5#ff7a20 spark30#ffd060 boom2#ff9a30 tank2#2c2420',hackerSkull:'code24#00ff66 glow2#ff3040 light16#00ff66 glitch2#ff3040',bp:'tank3#8a7a4a shell4#ffd060 spark25#ff9a30 flame4#ff6a20'};
const weak=(navigator.deviceMemory||8)<=4||(navigator.hardwareConcurrency||8)<=4;
const R=i=>(Math.sin(i*91.7)*4375.5)%1+((Math.sin(i*91.7)*4375.5)%1<0?1:0),m=(v,n)=>((v%n)+n)%n;
function draw(x,k,n,c,W,H,t){
 for(let i=0;i<n;i++){const a=R(i+1),b=R(i+57),p=t*(.5+a)+b*9;let X=a*W,Y=b*H;
 x.fillStyle=x.strokeStyle=c;x.globalAlpha=.85;x.lineWidth=2;
 const dot=(u,v,r)=>{x.beginPath();x.arc(u,v,r,0,7);x.fill()};
 const glow=(u,v,r,al)=>{const g=x.createRadialGradient(u,v,0,u,v,r);g.addColorStop(0,c);g.addColorStop(1,'transparent');x.fillStyle=g;x.globalAlpha=al;dot(u,v,r)};
 const line=(u,v,q,w)=>{x.beginPath();x.moveTo(u,v);x.lineTo(q,w);x.stroke()};
 if(k=='star'){x.globalAlpha=.2+.8*Math.abs(Math.sin(p*2));dot(X,Y*.7,1+a*2)}
 else if(k=='orb')glow(X+Math.sin(p/2)*60,Y+Math.cos(p/3)*50,45,.5);
 else if(k=='snow'||k=='leaf'){const u=X+Math.sin(p)*30,v=m(Y+t*(30+a*40),H);if(k=='snow')dot(u,v,1.5+b*2.5);else{x.beginPath();x.ellipse(u,v,7,3.5,p*2,0,7);x.fill()}}
 else if(k=='fly'){x.globalAlpha=.4+.6*Math.abs(Math.sin(p*3));dot(X+Math.sin(p)*35,H*.35+b*H*.6+Math.cos(p*1.3)*25,2.5)}
 else if(k=='glow'||k=='sun'||k=='moon')glow(W*.75,H*(k=='sun'?.6:.14),90,.3+.2*Math.sin(t*2));
 else if(k=='light'){x.fillStyle=['#f44','#4f8','#fd4','#4af'][i%4];x.globalAlpha=Math.sin(t*3+i*2)>0?1:.15;dot(X,H*.55+b*H*.35,4)}
 else if(k=='wave'){const u=X+Math.sin(p*1.5)*25,v=H*(.74+b*.22);x.globalAlpha=.3+.5*Math.abs(Math.sin(p*2));line(u,v,u+28,v)}
 else if(k=='bird'){const u=m(X+t*40,W+60)-30,v=H*(.15+b*.25),f=Math.sin(p*7)*6;line(u-10,v-f,u,v);line(u,v,u+10,v-f)}
 else if(k=='meteor'){const q=m(t*.5+a,1.6),u=W*(1.1-q),v=H*(b*.4+q*.4);line(u,v,u+70,v-35)}
 else if(k=='planet')dot(m(X+t*8,W+60)-30,H*(.1+b*.4),8+a*14);
 else if(k=='grid'){x.globalAlpha=.6;for(let j=0;j<9;j++){const v=H*.7+H*.3*((j+t%1)/9)**2;line(0,v,W,v)}}
 else if(k=='cloud'){const u=m(X+t*15,W+160)-80,v=H*(.08+b*.4);x.globalAlpha=.45;dot(u,v,22);dot(u+25,v+5,17);dot(u-25,v+6,15)}
 else if(k=='heart'){x.font='18px serif';x.fillText('♥',X+Math.sin(p)*20,H-m(Y+t*28,H))}
 else if(k=='flame'){const u=W*(n<3?.14+i*.72:(i+.5)/n),v=H*(n<3?.52:.92);for(let j=0;j<6;j++)glow(u+Math.sin(t*9+j)*5,v-j*8,22-j*2.5,.5)}
 else if(k=='bolt'){if(t%1.8<.25){let u=W*R(Math.floor(t/1.8)+3),v=0;x.lineWidth=3;while(v<H*.6){const q=u+(Math.random()-.5)*60;line(u,v,q,v+=35);u=q}x.globalAlpha=.12;x.fillRect(0,0,W,H)}}
 else if(k=='code'){x.font='14px monospace';const u=i/n*W,v=m(t*(70+a*90)+Y,H+180);for(let j=0;j<10;j++){x.globalAlpha=1-j/10;x.fillText(Math.floor(t*8+i+j)%2,u,v-j*15)}}
 else if(k=='cursor'){if(t%1<.5)x.fillRect(W*.52,H*.62,12,22)}
  else if(k=='glitch'){if(t%4.6<.1){x.globalAlpha=.28;x.fillStyle=c;x.fillRect(0,H*(.2+R(Math.floor(t*3)+i)*.65),W,2);x.globalAlpha=1}}
 else if(k=='sand'){const u=m(X+t*(160+a*200),W),v=H*.3+b*H*.7;x.globalAlpha=.6;line(u,v,u+14,v+2)}
 else if(k=='tank'){const d=i%2?-1:1,u=m(X+t*35*d,W+100)-50,v=H*(.82+i*.055);x.fillRect(u-22,v,44,12);x.fillRect(u-10,v-9,20,10);x.fillRect(d>0?u:u-30,v-6,30,4);x.fillStyle='#111';for(let j=-16;j<=16;j+=8)dot(u+j,v+13,4)}
 else if(k=='shell'){const u=m(X+t*320,W+200)-100,v=H*(.25+b*.6);line(u-30,v,u,v);dot(u,v,4)}
 else if(k=='beam'){const u=W*(.2+i*.6),q=u+Math.sin(t+i*3)*W*.4;x.globalAlpha=.18;x.beginPath();x.moveTo(u,H*.45);x.lineTo(q-40,0);x.lineTo(q+40,0);x.fill()}
 else if(k=='smoke'){const q=m(t*.12+a,1);x.globalAlpha=.4*(1-q);dot(X+q*40,H*(.9-q*.7),15+q*40)}
 else if(k=='spark'){const q=m(t*.5+a,1);dot(X+Math.sin(p*3)*12,H*(1-q*.6),2)}
 else if(k=='boom'){const q=m(t*.6+a,1.5);if(q<.6)glow(X,H*(.6+b*.3),20+q*90,1-q/.6)}
 }x.globalAlpha=1}
function run(cv,name){const x=cv.getContext('2d');let last=0,raf=0;
 const loop=now=>{if(document.hidden){raf=0;return;}raf=requestAnimationFrame(loop);if(!cv.clientWidth||now-last<(weak?66:33)||state.settings.motion||matchMedia('(prefers-reduced-motion:reduce)').matches)return;last=now;
 const W=cv.clientWidth,H=Math.min(cv.clientHeight,innerHeight);if(cv.width!=W||cv.height!=H){cv.width=W;cv.height=H}x.clearRect(0,0,W,H);
 (T[name()]||'').split(' ').forEach(s=>{const r=s.match(/^([a-z]+)(\d+)(#\w+)$/);if(r)draw(x,r[1],weak?Math.ceil(r[2]/2):+r[2],r[3].length==4?'#'+[...r[3].slice(1)].map(q=>q+q).join(''):r[3],W,H,now/1000)});
 if(name()==='hackerSkull'){const p=.35+.65*(.5+.5*Math.sin(now/1000*3.2));[[.67,.3],[.75,.3]].forEach(([a,b])=>{const u=W*a,v=H*b,g=x.createRadialGradient(u,v,1,u,v,Math.max(12,W*.025));g.addColorStop(0,`rgba(255,25,48,${p})`);g.addColorStop(1,'rgba(255,25,48,0)');x.fillStyle=g;x.fillRect(u-W*.03,v-H*.04,W*.06,H*.08);});}
 };
 cv._fxRestart=()=>{if(!raf&&!document.hidden)raf=requestAnimationFrame(loop)};cv._fxRestart();
}
const bg=document.createElement('canvas');$('.theme-fx').append(bg);run(bg,()=>(document.body.className.match(/theme-(\w+)/)||[])[1]);
/* طبقات حركة مستقلة فوق كروت الثيمات والبنرات؛ لا تحتاج ضغط أو hover */
const PREVIEW_FX={
 midnight:'midnight',night:'night',space:'space',summer:'summer',christmas:'christmas',
 island:'island',neon:'neon',sakura:'sakura',oasis:'oasis',frost:'frost',dream:'dream',
 vip:'vip',sword:'sword',lightning:'lightning',redhack:'redhack',harydev:'harydev',
 desert:'desert',steel:'steel',warzone:'warzone','hacker-skull':'hackerSkull'
};
const BANNER_FX={snow:'frost',sea:'island',sakura_b:'sakura',city:'neon',forest:'night',
 nebula:'space',dragon:'warzone',vip_b:'vip',bolt_b:'lightning',hacker:'harydev',
 redhack_b:'redhack',noir:'vip',crimson:'redhack',ocean:'island',neon:'neon',gold:'vip',
 'hacker-skull':'hackerSkull'};
const previewCanvases=new Map();
function addPreviewCanvas(el,key){
 if(!el||!key||el.querySelector(':scope > canvas.preview-fx'))return;
 const cv=document.createElement('canvas');cv.className='preview-fx';cv.setAttribute('aria-hidden','true');
 el.appendChild(cv);previewCanvases.set(cv,key);
}
function scanPreviewFX(root=document){
 root.querySelectorAll?.('.shop-preview:not(.banner-preview),.banner').forEach(el=>{
   if(el.classList.contains('banner')){const id=[...el.classList].find(c=>c.startsWith('banner-')).slice(7);addPreviewCanvas(el,BANNER_FX[id]);}
   else {const id=[...el.classList].find(c=>Object.prototype.hasOwnProperty.call(PREVIEW_FX,c));addPreviewCanvas(el,PREVIEW_FX[id]);}
 });
 if(root.matches?.('.shop-preview:not(.banner-preview),.banner')){
   const el=root;
   if(el.classList.contains('banner')){const id=[...el.classList].find(c=>c.startsWith('banner-')).slice(7);addPreviewCanvas(el,BANNER_FX[id]);}
   else {const id=[...el.classList].find(c=>Object.prototype.hasOwnProperty.call(PREVIEW_FX,c));addPreviewCanvas(el,PREVIEW_FX[id]);}
 }
}
function previewLoop(now){
 if(document.hidden)return;
 requestAnimationFrame(previewLoop);
 if(state.settings.motion||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 const weak=(navigator.deviceMemory||8)<=4||(navigator.hardwareConcurrency||8)<=4;
 if(now-previewLoop.last<(weak?85:45))return;previewLoop.last=now;
 for(const [cv,key] of previewCanvases){
  const el=cv.parentElement;if(!el||!el.isConnected){previewCanvases.delete(cv);continue;}
  const r=el.getBoundingClientRect();if(r.width<4||r.height<4||r.bottom<0||r.top>innerHeight)continue;
  const dpr=Math.min(devicePixelRatio||1,1.25),w=Math.max(1,Math.round(r.width*dpr)),h=Math.max(1,Math.round(r.height*dpr));
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
  const ctx=cv.getContext('2d');ctx.clearRect(0,0,w,h);
  (T[key]||'').split(' ').forEach(s=>{const m=s.match(/^([a-z]+)(\d+)(#\w+)$/);if(m)draw(ctx,m[1],weak?Math.ceil(+m[2]/2):+m[2],m[3].length===4?'#'+[...m[3].slice(1)].map(q=>q+q).join(''):m[3],w,h,now/1000);});
  if(key==='hackerSkull'){
   const pulse=.35+.65*(.5+.5*Math.sin(now/1000*3.2));
   const banner=el.classList.contains('banner');
   const eyes=banner?[[.115,.44],[.155,.44]]:[[.635,.55],[.735,.55]];
   eyes.forEach(([ex,ey])=>{const x=w*ex,y=h*ey,r=Math.max(3,Math.min(w,h)*.035);
    const glow=ctx.createRadialGradient(x,y,1,x,y,r*2.5);glow.addColorStop(0,`rgba(255,30,55,${pulse})`);glow.addColorStop(1,'rgba(255,20,40,0)');
    ctx.fillStyle=glow;ctx.fillRect(x-r*2.5,y-r*2.5,r*5,r*5);
   });
  }
 }
}
previewLoop.last=0;
scanPreviewFX();
new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)scanPreviewFX(n);}))).observe(document.body,{childList:true,subtree:true});
requestAnimationFrame(previewLoop);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){
 document.querySelectorAll('.theme-fx canvas').forEach(c=>c._fxRestart&&c._fxRestart());
 requestAnimationFrame(previewLoop);
}});

/* الحسابات */
const get=Backend.loadAccount,put=Backend.saveData,alive=new Set();
const wipe=()=>{state.account=null;localStorage.removeItem(STORE_KEY);localStorage.removeItem(OUT_KEY);location.reload()};
Backend.loadAccount=async id=>{const r=await get(id);if(r.data&&r.data.deleted){wipe();return new Promise(()=>{})}alive.add(id);return r};
Backend.saveData=async(id,d,k)=>{if(!(k&&alive.has(id))&&await Backend.get('players/'+id+'/data/deleted'))throw new Error('deleted');return put(id,d,k)};
const ask=(h,p,f,ok)=>{modal(h,p,f,ok);$('#modalCancel').textContent='لأ'};
const logout=()=>{$('#profileModal').classList.add('hidden');ask('تسجيل الخروج','متأكد إنك عايز تخرج من حسابك؟ احتفظ بالاسم والـID عشان تدخل تاني: '+state.account.name+' — '+state.account.id,async()=>{try{await Backend.saveData(state.account.id,state)}catch(_){return toast('مفيش اتصال، تقدمك متحفظش. جرب تاني')}wipe()},'أيوه')};
const remove=()=>ask('حذف الحساب نهائيًا','الحساب وكل التقدم والعملات والمشتريات هيتمسحوا ومش هيرجعوا.',()=>setTimeout(()=>ask('تأكيد أخير','متأكد؟ مفيش رجوع.',async()=>{try{await put(state.account.id,{deleted:true,savedAt:Date.now()})}catch(_){return toast('الحذف فشل، اتأكد من النت')}wipe()},'احذف نهائيًا'),300),'كمل');
out.onclick=logout;outSet.onclick=logout;
const box=document.createElement('div');box.className='acct';
box.innerHTML='<button class="btn del" id="setDel">حذف الحساب نهائيًا</button>';
$('#screen-settings .panel').append(box);$('#setDel').onclick=()=>state.account&&remove();
const sync=()=>{$('#setDel').hidden=false;};
$('#btnSettings').addEventListener('click',sync);
const L=document.createElement('div');L.className='acct';
L.innerHTML='<small>عندك حساب؟ اكتب الاسم فوق والـID هنا</small><input id="lgId" inputmode="numeric" maxlength="8" placeholder="ID"><button class="btn" id="lgBtn">دخول بحساب موجود</button><small id="lgErr"></small>';
$('#onbName').append(L);
//$('#lgBtn').onclick=async()=>{const id=$('#lgId').value.trim(),name=$('#onbNameInput').value,e=$('#lgErr');if(!/^\d{8}$/.test(id))return e.textContent='الـID لازم 8 أرقام';
// try{const r=await get(id);if(!r.profile||Backend.nameKey(r.profile.name)!==Backend.nameKey(name)||(r.data&&r.data.deleted))return e.textContent='البيانات غير صحيحة';
// localStorage.setItem(STORE_KEY,JSON.stringify({...r.data,account:{id,name:r.profile.name}}));localStorage.removeItem(OUT_KEY);location.reload()}catch(_){e.textContent='مفيش اتصال بالسيرفر'}};
document.getElementById('btnBot').onclick=()=>{document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));document.getElementById('screen-bot').classList.add('active')};
document.querySelectorAll('.bot-count').forEach(b=>b.onclick=()=>{document.querySelectorAll('.bot-count').forEach(x=>x.classList.remove('active'));b.classList.add('active');});
document.querySelectorAll('.botDiffBtn').forEach(b=>b.onclick=()=>{document.querySelectorAll('.botDiffBtn').forEach(x=>x.classList.remove('active'));b.classList.add('active');});
document.getElementById('startBotGameBtn').onclick=()=>{const bots=+(document.querySelector('.bot-count.active')||document.querySelector('.bot-count')).dataset.bots;const n=bots+1;const guilty=1+Math.floor(Math.random()*(n-1));botMode=true;net.active=false;net.gameMode='classic';state.mode='classic';currentCase=generateCase(n,guilty);enterOnlineGame('innocent',0,currentCase);};






paintBanners();
})();
})();

