/* Snow that piles up. Runs on top of the seasonal snow in app.js (+xmas) and shares its on/off switch.
   While the page sits still, snow drifts up in the bottom corners and on the floating buttons, and frost
   creeps in from the edges. Scrolling knocks it all down and it starts over.
   Hosts read off this page live, so: the canvas never takes taps, drifts stop short of any text or button
   underneath, and frost is wiped off of text. */
(function(){
  const START=3, FULL=150;            // seconds still before snow starts; seconds until it is as deep as it gets
  const STEP=6;                       // px between drift columns
  const REDRAW=350, RESCAN=4000;      // ms
  const BUDGET=3;                     // ms per frame for looking up text, so the page never hitches
  const FLOATERS='#flyBtn,#edgeLeft,#wxTab,#showTabs,#hsBuild';   // sit above the snow, so snow may go behind them
  const LEDGES='#flyBtn,#edgeLeft button,#wxTab,#showTabs button';
  const BLOCKS='button,a,input,textarea,select,img,svg,video,canvas,label,#tickerWrap';
  const OVERLAY='.modal,[role=dialog],[role=alertdialog],#scrim,#gdScrim,#sugScrim';
  let cv=null, ctx=null, W=0, H=0, dpr=1;
  let still=0, last=0, lastDraw=0, lastScan=-1e9, y0=0, full=false, holdUntil=0;
  let drifts=[], quiet=[], frost=null, bits=[], scanning=null;

  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const wave=x=>Math.sin(x*.021+1.3)*.5+Math.sin(x*.057+.4)*.3+Math.sin(x*.13)*.2;   // -1..1, steady bumps

  function canvas(){
    if(cv) return cv;
    cv=document.createElement('canvas'); cv.id='xmasPile'; cv.setAttribute('aria-hidden','true');
    const snow=document.getElementById('xmasSnow'); snow.parentNode.insertBefore(cv, snow);
    return cv;
  }
  function size(){
    canvas(); W=innerWidth; H=innerHeight; dpr=Math.min(devicePixelRatio||1, 2);
    cv.width=Math.max(1,Math.round(W*dpr)); cv.height=Math.max(1,Math.round(H*dpr));
    ctx=cv.getContext('2d'); reset();
  }
  function reset(){
    still=0; full=false; scanning=null; drifts=[]; quiet=[]; frost=null; lastScan=-1e9; lastDraw=0; y0=scrollY;
    if(ctx){ ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,cv.width,cv.height); }
  }

  /* ---- what must stay readable ---- */
  // Boxes of the text (or the whole control) belonging to the element on top at a point.
  function boxesOf(el, seen){
    if(seen.has(el)) return seen.get(el);
    const out=[]; const block=el.closest(BLOCKS);
    if(block){ out.push(block.getBoundingClientRect()); }
    else for(const n of el.childNodes) if(n.nodeType===3 && n.data.trim()){
      const r=document.createRange(); r.selectNodeContents(n); out.push(...r.getClientRects()); }
    seen.set(el,out); return out;
  }
  function boxAt(x,y,seen){
    const el=document.elementFromPoint(x,y);
    if(!el || el.closest(FLOATERS)) return null;
    for(const b of boxesOf(el,seen)) if(x>=b.left-4 && x<=b.right+4 && y>=b.top-3 && y<=b.bottom+3) return b;
    return null;
  }
  // How high snow can stand at x on a surface at `base` before it would reach something readable.
  function room(x, base, max, seen){
    const px=clamp(x,1,W-2);
    for(let up=2; up<max+6; up+=6){ const y=base-up; if(y<0) return Math.max(0,up-6);
      const b=boxAt(px,Math.min(y,H-1),seen); if(b) return clamp(base-b.bottom-5,0,max); }
    return max;
  }
  function overlayOpen(){ const el=document.elementFromPoint(W/2,H/2); return !!(el && el.closest(OVERLAY)); }

  function frostReach(){ return W<700 ? {corner:120, edge:30} : {corner:230, edge:80}; }
  // Looks at what is on screen a little at a time; the new drift limits take effect when it finishes.
  function* scan(){
    const seen=new Map(), next=[];
    // floor: deep in the two bottom corners, a dusting in between
    const deep=Math.min(150,H*.2), wide=W<700 ? W*.36 : 300;
    const floor={x:0, y:H, n:Math.ceil(W/STEP)+1, cap:[]};
    for(let i=0;i<floor.n;i++){ const x=i*STEP, d=Math.min(x,W-x);
      const want=9+wave(x)*3+(d<wide ? (deep+wave(x)*8)*Math.pow(1-d/wide,1.7) : 0);
      floor.cap.push(Math.max(4, i%2 ? 1e9 : room(x,H,want,seen))); if(!(i%2)) yield; }
    for(let i=1;i<floor.n;i+=2) floor.cap[i]=Math.min(floor.cap[i-1], i+1<floor.n?floor.cap[i+1]:1e9);
    next.push(floor);
    // little caps on the floating buttons
    for(const el of document.querySelectorAll(LEDGES)){
      const r=el.getBoundingClientRect(); if(r.width<30||r.height<20||r.bottom<0||r.top>H||!el.checkVisibility||!el.checkVisibility({visibilityProperty:true,opacityProperty:true})) continue;
      const round=parseFloat(getComputedStyle(el).borderTopLeftRadius)>=r.width/2-1 || getComputedStyle(el).borderTopLeftRadius==='50%';
      const inset=round ? r.width*.16 : 4, x=Math.max(0,r.left+(r.left<=1?0:inset)), x1=Math.min(W,r.right-(r.right>=W-1?0:inset));
      const L={x, y:r.top, n:Math.max(3,Math.ceil((x1-x)/STEP)+1), cap:[], lip:[]};
      for(let i=0;i<L.n;i++){ const px=Math.min(x1,x+i*STEP), t=(px-x)/(x1-x), rad=r.width/2;
        const dip=round ? rad-Math.sqrt(Math.max(0,rad*rad-Math.pow(px-(r.left+rad),2))) : 0;
        const edge=Math.min(1,(r.left<=1?1:t*5),(r.right>=W-1?1:(1-t)*5));
        L.lip.push(dip); L.cap.push(room(px,r.top+dip,(10+wave(px*2)*2.5)*Math.sqrt(Math.max(0,edge)),seen)); yield; }
      next.push(L); }
    // snow can't stand in a cliff: limit how fast the surface may climb, both ways
    for(const D of next){ const c=D.cap, m=STEP*1.5;
      for(let i=1;i<D.n;i++) c[i]=Math.min(c[i],c[i-1]+m);
      for(let i=D.n-2;i>=0;i--) c[i]=Math.min(c[i],c[i+1]+m); }
    // text under the frost
    const f=frostReach(), found=new Set(), G=13;
    for(let y=4;y<H;y+=G){ const nearEnd=y<f.corner||y>H-f.corner, reach=nearEnd?f.corner:f.edge;
      for(let x=3;x<reach;x+=G){ let b=boxAt(x,y,seen); if(b) found.add(b); b=boxAt(W-x,y,seen); if(b) found.add(b); }
      yield; }
    drifts=next; quiet=[...found];
  }

  /* ---- frost: crystals that grow one twig at a time ---- */
  function makeFrost(){
    const c=document.createElement('canvas'); c.width=cv.width; c.height=cv.height;
    const g=c.getContext('2d'); g.scale(dpr,dpr); g.lineCap='round';
    const segs=[], R=frostReach();
    const twig=(x,y,a,len,w,t,depth)=>{
      const n=Math.max(3,Math.round(len/7)), s=len/n;
      for(let i=0;i<n;i++){ a+=(Math.random()-.5)*.16; const nx=x+Math.cos(a)*s, ny=y+Math.sin(a)*s, k=1-i/n;
        t+=s/R.corner*.62; segs.push({x,y,nx,ny,w:Math.max(.5,w*(.4+.6*k)),t}); x=nx; y=ny;
        if(depth>0 && i>0) for(const side of [-1,1]) twig(x,y,a+side*1.02,len*k*(.28+Math.random()*.16),w*.62,t,depth-1); } };
    for(const [x,y,a] of [[0,0,Math.PI/4],[W,0,Math.PI*.75],[0,H,-Math.PI/4],[W,H,-Math.PI*.75]])
      for(let i=-3;i<=3;i++) twig(x,y,a+i*.23+(Math.random()-.5)*.1,R.corner*(.6+Math.random()*.42-Math.abs(i)*.05),1.5,Math.random()*.12,2);
    for(let y=R.corner*.7;y<H-R.corner*.7;y+=11+Math.random()*16) for(const s of [0,1])
      twig(s?W:0,y,(s?Math.PI:0)+(Math.random()-.5)*.9,R.edge*(.35+Math.random()*.65),1.1,.25+Math.random()*.4,1);
    segs.sort((a,b)=>a.t-b.t);
    return {c,g,segs,i:0};
  }
  function growFrost(p){
    if(!frost) frost=makeFrost();
    const g=frost.g; g.strokeStyle='#dcefff';
    while(frost.i<frost.segs.length && frost.segs[frost.i].t<=p*1.25){ const s=frost.segs[frost.i++];
      g.globalAlpha=.5; g.lineWidth=s.w; g.beginPath(); g.moveTo(s.x,s.y); g.lineTo(s.nx,s.ny); g.stroke(); }
  }

  /* ---- drawing ---- */
  const depth=()=>{ const t=clamp((still-START)/(FULL-START),0,1); return 1-Math.pow(1-t,2); };
  const heightAt=(D,i,p)=>Math.min(D.cap[i], D.cap[i]*p*1.02);
  function draw(){
    const p=depth(), fp=clamp((still-12)/(FULL-12),0,1);
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over'; ctx.clearRect(0,0,W,H);
    if(fp>0){
      growFrost(Math.pow(fp,.75)); const R=frostReach().corner*1.15;
      for(const [x,y] of [[0,0],[W,0],[0,H],[W,H]]){ const g=ctx.createRadialGradient(x,y,0,x,y,R); g.addColorStop(0,`rgba(205,228,250,${.3*fp})`); g.addColorStop(1,'rgba(205,228,250,0)'); ctx.fillStyle=g; ctx.fillRect(x?W-R:0,y?H-R:0,R,R); }
      ctx.drawImage(frost.c,0,0,W,H);
      ctx.globalCompositeOperation='destination-out';
      for(const [pad,a] of [[9,.45],[5,.6],[2,1]]){ ctx.fillStyle=`rgba(0,0,0,${a})`; for(const b of quiet) ctx.fillRect(b.left-pad,b.top-pad,b.width+pad*2,b.height+pad*2); }
      ctx.globalCompositeOperation='source-over';
    }
    if(p>0) for(const D of drifts){
      const top=i=>D.y+(D.lip?D.lip[i]:0)-heightAt(D,i,p), x=i=>D.x+i*STEP;
      const g=ctx.createLinearGradient(0,D.lip?D.y-12:H-Math.max(40,Math.max(...D.cap)*p),0,D.lip?D.y+6:H);
      g.addColorStop(0,'#f6faff'); g.addColorStop(1,D.lip?'#cfdef0':'#9fb8d6');
      ctx.fillStyle=g; ctx.beginPath(); ctx.moveTo(x(0),top(0));
      for(let i=1;i<D.n;i++) ctx.quadraticCurveTo(x(i-1),top(i-1),(x(i-1)+x(i))/2,(top(i-1)+top(i))/2);
      const e=D.n-1; ctx.lineTo(x(e),top(e));
      if(D.lip) for(let i=e;i>=0;i--) ctx.lineTo(x(i),D.y+D.lip[i]+3); else { ctx.lineTo(x(e),H+2); ctx.lineTo(0,H+2); }
      ctx.closePath(); ctx.fill();
      if(!D.lip){ ctx.fillStyle='#fff'; for(let i=0;i<D.n;i++){ const hh=heightAt(D,i,p); for(let k=0;k*13+7<hh;k++){ const q=Math.sin(i*12.9898+k*78.233)*43758.5; const u=q-Math.floor(q); if(u>.72){ ctx.globalAlpha=.35+u*.5; ctx.fillRect(x(i)+u*4,H-hh+7+k*13+u*5,1.4,1.4); } } } ctx.globalAlpha=1; }
    }
  }

  /* ---- knocking it down ---- */
  function shatter(dy){
    const p=depth(); if(p<=0){ still=0; y0=scrollY; return; }
    const kick=clamp(Math.abs(dy)*.1,1.5,4), max=W<700?320:520;
    const add=(x,y,r,line)=>bits.push({x,y,r,line,a:Math.random()*6.3,s:(Math.random()-.5)*.3,vx:(Math.random()-.5)*3.6,vy:line?Math.random()*2-1:-kick-Math.random()*4.5,life:.6+Math.random()*.5});
    let area=0; for(const D of drifts) for(let i=0;i<D.n;i++) area+=heightAt(D,i,p)*STEP;
    const keep=Math.min(1,max*30/Math.max(1,area));
    for(const D of drifts) for(let i=0;i<D.n;i++){ const hh=heightAt(D,i,p);
      for(let up=1;up<hh;up+=5) if(Math.random()<keep) add(D.x+i*STEP+Math.random()*STEP,D.y+(D.lip?D.lip[i]:0)-up,1.2+Math.random()*3,false); }
    if(frost) for(let k=0,n=Math.min(130,frost.i/6);k<n;k++){ const s=frost.segs[Math.floor(Math.random()*frost.i)]; add(s.nx,s.ny,3+Math.random()*5,true); }
    // the drift itself slumps and fades on a throwaway copy while the bits fly
    const ghost=cv; cv=null; ghost.removeAttribute('id'); ghost.className='xmasPileGone'; setTimeout(()=>ghost.remove(),600);
    size(); last=0;
  }
  function drawBits(g,dt){
    if(!bits.length) return; const k=Math.min(3,dt*60);
    g.fillStyle='#fff'; g.strokeStyle='#dcefff'; g.lineWidth=1.3;
    for(const b of bits){ b.life-=dt; b.vy+=.32*k; b.vx*=.985; b.x+=b.vx*k; b.y+=b.vy*k; b.a+=b.s*k; if(!b.line) b.r*=Math.pow(.985,k);
      if(b.life<=0) continue; g.globalAlpha=Math.min(.9,b.life*2);
      g.beginPath(); if(b.line){ const c=Math.cos(b.a)*b.r/2, s=Math.sin(b.a)*b.r/2; g.moveTo(b.x-c,b.y-s); g.lineTo(b.x+c,b.y+s); g.stroke(); } else { g.arc(b.x,b.y,b.r,0,6.3); g.fill(); } }
    g.globalAlpha=1; bits=bits.filter(b=>b.life>0 && b.y<H+20);
  }

  /* ---- hooks for the snow loop in app.js ---- */
  window.hsSnowPile={
    // called once per animation frame with the falling-snow context
    tick(g,now){
      if(!cv || W!==innerWidth || H!==innerHeight) size();
      const dt=last?Math.min(.25,(now-last)/1000):0; last=now;
      drawBits(g,dt);
      if(now<holdUntil) return;
      const waited=still; still+=dt;
      if(still<START) return;
      if(!scanning && now-lastScan>=RESCAN){ if(overlayOpen()){ still=waited; return; } scanning=scan(); }
      if(scanning){ const t=performance.now(); let step;
        do step=scanning.next(); while(!step.done && performance.now()-t<BUDGET);
        if(step.done){ scanning=null; lastScan=now; lastDraw=0; full=false; } }
      if(!drifts.length || full || now-lastDraw<REDRAW) return;
      lastDraw=now; draw(); full=still>=FULL;
    },
    // where a falling flake should land
    floor(x){ const D=drifts[0]; if(!D) return H||innerHeight; const i=clamp(Math.round(x/STEP),0,D.n-1); return H-heightAt(D,i,depth()); },
    stop(){ bits=[]; last=0; if(cv) reset(); },
    scrolled(dy){ if(!cv || Math.abs(dy)<6 && performance.now()>=holdUntil) return; holdUntil=performance.now()+600; shatter(dy); },   // the new layout scrolls columns, not the page
    skip(s){ still+=s; full=false; lastScan=-1e9; },   // for tests: pretend the page has sat this much longer
    state:()=>({still, depth:depth(), bits:bits.length, full})
  };
  addEventListener('scroll',()=>{ const dy=scrollY-y0; if(!cv) return;
    if(Math.abs(dy)<6 && performance.now()>=holdUntil) return;
    holdUntil=performance.now()+600; shatter(dy); y0=scrollY; },{passive:true});
  // a tap can change what is on screen, so check the text again right away
  document.addEventListener('click',()=>setTimeout(()=>{ scanning=null; lastScan=-1e9; },150),{capture:true,passive:true});
})();
