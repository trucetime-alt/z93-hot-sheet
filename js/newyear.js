/* New Year's look, Dec 26 through Jan 1 (Eastern). Shares the seasonal on/off switch in app.js (+xmas):
   a countdown to midnight in the top bar, and a small burst of gold fireworks now and then, drawn on the snow canvas
   so it stays behind the words. In the first ten minutes of the new year the bursts come fast. */
(function(){
  const GOLD=['#ffd86b','#fff3c4','#f0b429','#dfe7f2'];
  let shells=[], next=0;
  // midnight in Traverse City is 05:00 UTC in winter
  function until(now){ const y=new Date(+now-5*36e5).getUTCFullYear(), jan1=new Date(+now-5*36e5).toISOString().slice(5,10)==='01-01';
    return {year:jan1?y:y+1, ms:jan1?0:Date.UTC(y+1,0,1,5)-now, since:jan1?now-Date.UTC(y,0,1,5):-1}; }
  function label(now){ const u=until(now); if(!u.ms) return {year:'Happy', left:u.year+'!', say:'Happy New Year!'};
    const m=Math.ceil(u.ms/6e4), d=Math.floor(m/1440), h=Math.floor(m%1440/60), n=m%60;
    const parts=d?[[d,'day'],[h,'hour']]:h?[[h,'hour'],[n,'minute']]:[[n,'minute']];
    return {year:u.year, left:parts.map(([v,t])=>v+t[0]).join(' '), say:u.year+' is '+parts.map(([v,t])=>v+' '+t+(v===1?'':'s')).join(' and ')+' away'}; }
  // on a studio computer they stay to the sides, out from under the story being read
  function burst(W,H){ const big=W>=1080, x=W*(big?(Math.random()<.5?.02+Math.random()*.2:.72+Math.random()*.26):.08+Math.random()*.84), top=H*(.12+Math.random()*.4), n=big?46:32, c=GOLD[Math.floor(Math.random()*GOLD.length)], sp=big?3.4:2.4;
    shells.push({x, y:H, top, c, rise:0, sparks:Array.from({length:n},(_,i)=>{ const a=i/n*Math.PI*2+Math.random()*.2, v=sp*(.45+Math.random()*.55); return {x, y:top, vx:Math.cos(a)*v, vy:Math.sin(a)*v, life:1.1+Math.random()*.9}; })}); }
  window.hsNewYear={
    paint(now){ const e=document.getElementById('nyeCount'); if(!e) return; const l=label(now); if(e.dataset.s===l.year+l.left) return; e.dataset.s=l.year+l.left;
      e.firstChild.textContent=l.year; e.lastChild.textContent=l.left; e.setAttribute('aria-label',l.say); },
    // once per animation frame with the falling-snow context
    tick(g,t,dt,W,H,now){
      if(!next) next=t+4000;
      if(t>=next){ const s=until(now).since, party=s>=0&&s<6e5; burst(W,H); next=t+(party?900+Math.random()*900:18000+Math.random()*14000); }
      const k=Math.min(3,dt*60);
      for(const s of shells){
        if(s.rise<1){ s.rise=Math.min(1,s.rise+dt/.9); const y=H-(H-s.top)*(1-Math.pow(1-s.rise,2)); g.globalAlpha=.6; g.strokeStyle=s.c; g.lineWidth=1.6; g.beginPath(); g.moveTo(s.x,y); g.lineTo(s.x,y+16*(1-s.rise)+3); g.stroke(); continue; }
        g.strokeStyle=s.c; g.lineWidth=1.8; g.lineCap='round';
        for(const p of s.sparks){ p.life-=dt; if(p.life<=0) continue; p.vx*=Math.pow(.972,k); p.vy=p.vy*Math.pow(.972,k)+.022*k; p.x+=p.vx*k; p.y+=p.vy*k;
          g.globalAlpha=Math.min(1,p.life*1.3); g.beginPath(); g.moveTo(p.x,p.y); g.lineTo(p.x-p.vx*4,p.y-p.vy*4); g.stroke(); }
        s.sparks=s.sparks.filter(p=>p.life>0); }
      shells=shells.filter(s=>s.rise<1||s.sparks.length); g.globalAlpha=1; },
    stop(){ shells=[]; next=0; },
    burst:()=>burst(innerWidth,innerHeight), label   // for tests
  };
})();
