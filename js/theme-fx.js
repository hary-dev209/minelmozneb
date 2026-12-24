/* أنيميشن الثيمات والانتقال الناعم بينها. لا يلمس حالة اللاعب. */
(()=>{
  // [النوع, العدد, الألوان, الحجم, من%, إلى% (ارتفاع), المدة]
  const star=(n,c,to=50)=>['fx-twinkle',n,c,4,3,to,4];
  const FX={
    lightning:[star(14,['#9fd8ff','#fff'],80),['fx-rise',8,['#4aa8ff'],4,60,95,6]],
    redhack:[['rain',9,['#00ff66','#ff3040'],4,0,0,9]],
    midnight:[star(14,['#d8b4ff','#fff'],80)],
    night:[star(14,['#fff','#d6ff6b'])],
    island:[star(12,['#fff','#9cd0ff']),['wave',8,['#cfeaff'],0,82,97,6]],
    summer:[['wave',8,['#fff3c4','#bfe3ff'],0,74,78,6]],
    space:[star(16,['#fff','#7fd3e8','#ff9be8'],75)],
    christmas:[['fall round',16,['#fff'],6,0,0,13]],
    frost:[['fall round',16,['#fff','#ecd6ff'],6,0,0,14]],
    sakura:[['fall petal',12,['#ffb3d1','#ff86b4'],11,0,0,14]],
    dream:[['fx-rise heart',7,['#ff86b4','#fff'],13,30,70,9],star(8,['#fff','#ffe680'],40)],
    oasis:[star(10,['#fff','#ffe9a8'],20),['fx-twinkle',6,['#d8ffff'],4,84,88,3]],
    sword:[['fx-rise round',12,['#ffe08a'],4,58,82,7]],
    harydev:[['rain',9,['#00ff88'],4,0,0,9]],
    neon:[['fx-rise',10,['#2bf0ff','#ff2bd6'],4,55,90,8]],
    vip:[star(12,['#ffd86b','#fff2c0'],95)],
    desert:[['fx-rise round',10,['#fff0c4'],4,60,92,10]],
    steel:[['fall round',12,['#cfd8e6'],4,0,0,16]],
    warzone:[['fx-rise round',12,['#ff8a3d','#ffd166'],4,55,92,7]]
  };
  const box=document.querySelector('.theme-fx');
  let current=null;
  function build(theme){
    const frag=document.createDocumentFragment();
    (FX[theme]||[]).forEach(([kind,n,colors,size,from,to,time])=>{
      for(let k=0;k<n;k++){
        const e=document.createElement('i');
        const fall=kind.startsWith('fall')||kind==='rain';
        e.className=kind.split(' ').filter(c=>!c.startsWith('fx-')).join(' ');
        const t=time*(.8+Math.random()*.5);
        const anim=kind.startsWith('fx-')?kind.split(' ')[0]:kind==='wave'?'fx-wave':'fx-fall';
        const vars={x:(k+Math.random())/n*94+'%', y:fall?'0':from+Math.random()*(to-from)+'%',
          s:size+'px', c:colors[k%colors.length], a:anim, t:t+'s', d:-Math.random()*t+'s'};
        for(const v in vars) e.style.setProperty('--'+v,vars[v]);
        if(kind==='rain'||kind==='wave') e.style.removeProperty('--s');
        frag.appendChild(e);
      }
    });
    box.replaceChildren(frag);
  }
  let seq=0;
  window.ThemeFX={change(theme,animate,paint){
    const id=++seq, prev=current;
    const run=()=>{ if(id!==seq) return; paint(); if(theme!==current){ current=theme;  } };
    if(!prev||prev===theme||!animate||!document.startViewTransition) return run();
    // نحمّل الصورة الأول علشان الانتقال ميبقاش فيه وميض
    let done=false;
    const go=()=>{ if(!done){ done=true; if(id===seq) document.startViewTransition(run); } };
    const img=new Image(); img.src='assets/bg-'+theme+'.jpg';
    img.decode().then(go,go); setTimeout(go,600);
  }};
  document.addEventListener('visibilitychange',()=>document.body.classList.toggle('fx-paused',document.hidden));
})();
