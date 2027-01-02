/* New layout for the Hot Sheet. It is a second way to look at the same app: every mark, read, pin, saved item and clip
   goes through the same functions and the same storage as the classic layout, so a device can switch either way at any time.
   js/app.js calls HSNewLayout.start(api) at the end of its boot, and only when <html> has the class "nl"
   (set in index.html unless this device chose the old layout). Nothing here runs in the classic layout.

   Shape: a phone has four places in one bottom bar (Show, Audio, News, More). The show wrap is the last part of Show; Good Vibes has none. A studio PC (1080px and up) shows the
   rundown, the story and the audio side by side. Colour means audio kind; red means "on now" or Stop;
   a green play button is today's clip, a yellow one is older. In the rundown each section has its own colour (data-c, hues in css/newlayout.css). */
(function(root){
'use strict';
const LSKEY='hs:layout2';
function start(A){
  const {h,$,state}=A, W=root, D=document;
  const wide=W.matchMedia('(min-width:1080px)');
  const svg=(d,s)=>{ const x=D.createElementNS('http://www.w3.org/2000/svg','svg'); x.setAttribute('viewBox','0 0 24 24'); x.setAttribute('width',s||22); x.setAttribute('height',s||22); x.setAttribute('aria-hidden','true'); x.classList.add('nlic');
    const p=D.createElementNS('http://www.w3.org/2000/svg','path'); p.setAttribute('d',d); x.append(p); return x; };
  const IC={show:'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', audio:'M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4', news:'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5', more:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    back:'M15 5l-7 7 7 7', remix:'M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3-1.5 4-3M13 10c1-1.7 2-3 4-3h3M17 4l3 3-3 3M17 14l3 3-3 3', next:'M9 5l7 7-7 7', check:'M5 12l5 5 9-11', search:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', flame:'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9z', mic:'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4', x:'M6 6l12 12M18 6L6 18'};
  const E=(tag,cls,...kids)=>h(tag, typeof cls==='string'?{className:cls}:(cls||{}), ...kids);
  const btn=(cls,fn,...kids)=>h('button',{type:'button', className:cls, on:{click:e=>{ A.tapHaptic(); fn(e); }}}, ...kids);
  const label=(b,t)=>{ b.setAttribute('aria-label',t); return b; };
  const put=(el,...kids)=>{ if(el===main) [view,moreMounts].forEach(m=>{ if(!kids.flat(3).some(k=>k&&k.contains&&k.contains(m))) shelf.append(m); });
    const f=D.activeElement, had=f&&f!==el&&el.contains(f)&&/^(BUTTON|A)$/.test(f.tagName), name=x=>x.getAttribute('aria-label')||x.textContent, was=had&&{cls:f.className.replace(/ (on|sel|done|skip)\b/g,''), name:name(f), act:!!f.closest('.nlacts'), sec:(f.closest('[data-sec]')||{dataset:{}}).dataset.sec};
    const typing=f&&/^(nlSong|nlOpenerText)$/.test(f.id)&&el.contains(f)?[f.selectionStart,f.selectionEnd]:null;
    el.replaceChildren(...kids.flat().filter(x=>x!=null&&x!==false)); if(typing){ const i=el.querySelector('#'+f.id); if(i){ i.focus({preventScroll:true}); i.setSelectionRange(...typing); } }
    if(had&&!el.contains(D.activeElement)){ const all=[...el.querySelectorAll('button,a[href]')].filter(x=>!x.disabled), same=all.filter(x=>name(x)===was.name);   // a keyboard user stays on the same control after it does its job
      const to=was.act?el.querySelector('.nlacts .main')||same[0]:same[0]||all.find(x=>was.sec&&x.closest('[data-sec="'+CSS.escape(was.sec)+'"]')&&x.className.replace(/ (on|sel|done|skip)\b/g,'')===was.cls); if(to) to.focus({preventScroll:true}); }
    return el; };
  const http=u=>/^https?:\/\//i.test(u||'')?u:'';
  const cap=s=>{ s=String(s||''); return s.charAt(0).toUpperCase()+s.slice(1); };
  const plain=s=>String(s||'').replace(/^[^\p{L}\p{N}“"'(]+/u,'').trim();   // drop a leading emoji from an old section title
  const isGv=A.HS_ST.id==='gv1075';

  /* ---------- the frame ---------- */
  const run=E('section',{id:'nlRun', 'aria-label':"Today's show"}), main=E('main',{id:'nlMain'}), aud=E('section',{id:'nlAud','aria-label':'Audio'});
  const clock=E('span',{id:'nlClock'}), wx=btn('nlchip',()=>{ if(W.__hsChunk1) W.__hsChunk1.openWx(); }), host=btn('nlhost',openHosts), find=label(btn('nlchip nlfind',()=>go({t:'search'}), svg(IC.search,20), E('span','nlfindt','Search stories, clips, tools')),'Search');
  wx.id='nlWx'; host.id='nlHost'; host.hidden=A.hsHides('hosts');
  const logo=h('img',{id:'nlLogo', src:A.HS_ST.logo||'z93-logo.png', alt:A.HS_ST.name});
  const PLACES=[['show','Show'],['audio','Audio'],['news','News'],['more','More']];
  const nav=id=>E('nav',{id,'aria-label':'Main'}, PLACES.map(([k,t])=>{ const b=btn('nlnav',()=>place(k), svg(IC[k]), E('span','',t)); b.dataset.place=k; return b; }));
  const bar=E('div',{id:'nlPlay', role:'region','aria-label':'Now playing', hidden:true}), alerts=E('div',{id:'nlAlerts'});
  const frame=E('div',{id:'nl'}, E('header',{id:'nlTop'}, logo, clock, nav('nlNavTop'), E('span','nlgap'), find, wx, host), alerts,
    E('div',{id:'nlBody'}, run, main, aud), E('div',{id:'nlFoot'}, bar, nav('nlNav')));
  D.body.append(frame);
  // Pieces of the classic page that carry their own behaviour move in whole, so there is one copy of each.
  [['spBanner',alerts],['status',alerts],['xmasLights',frame],['nyeFoil',frame]].forEach(([id,to])=>{ const e=D.getElementById(id); if(e) to.append(e); });
  { const n=D.getElementById('nyeCount'); if(n){ const t=E('span',{id:'nlTime'}); clock.before(t); t.append(clock,n); } }
  { const info=$('#topInfo'), grid=$('#wxGrid'); if(info&&grid) grid.before(info); }
  const reads=$('#readStrip'), guests=$('#guestChips'), counts=$('#countdowns'), week=$('#weekCal'), view=$('#view');

  // The classic code writes into these at any time, so they must stay in the document: when a page that shows them closes, they wait on this hidden shelf.
  const shelf=E('div',{id:'nlShelf', hidden:true}), moreMounts=E('div',{id:'nlToday'}); if(counts) moreMounts.append(counts); if(week) moreMounts.append(week); shelf.append(view, moreMounts); frame.append(shelf);

  /* ---------- where we are ---------- */
  let at='show', pages=[], lastStory=null;
  const top=()=>pages[pages.length-1]||null;
  const isWide=()=>wide.matches;
  function place(k){ const same=at===k && !pages.length; at=k; pages=[];
    if(k==='news'){ A.fetchNews(false); A.fetchGossip(false); A.loadTicker(false); }
    paint(); const p=k==='show'?run:k==='audio'?aud:main; if(same) p.scrollTo({top:0,behavior:'smooth'}); else if(k!=='show'&&k!=='audio') main.scrollTop=0; }
  function histDepth(){ return (history.state&&history.state.nlDepth)||0; }
  function go(pg, swap){ // open a page on top of the current place; on a phone the Back button closes it
    if(pg.t==='view'&&pg.tab==='wrap'){ if(at!=='show'||pages.length) place('show'); paint(); wrapBox.scrollIntoView({block:'start'}); return; }   // the show wrap is the last part of the show
    if(swap || (isWide() && pages.length)) pages[Math.max(0,pages.length-1)]=pg; else { pages.push(pg); const st={nlDepth:pages.length}; try{ if(histDepth()>=pages.length) history.replaceState(st,''); else history.pushState(st,''); }catch(e){} }
    paint(); main.scrollTop=0; if(pg.t==='search') setTimeout(()=>{ const i=$('#nlFind'); if(i) i.focus(); },30); else { const t=main.querySelector('h1'); if(t && !isWide()) t.focus({preventScroll:true}); } }
  let ownPop=0; function back(){ if(!pages.length) return; pages.pop(); paint(); if(histDepth()>pages.length){ ownPop++; history.back(); } }   // the screen changes at once, the browser's history follows
  W.addEventListener('popstate',()=>{ if(ownPop){ ownPop--; return; } const d=histDepth(); if(pages.length>d){ pages.length=d; paint(); } else if(at!=='show'&&!pages.length) place('show'); });

  /* ---------- today's show as data ---------- */
  const LABELS={BAIT:'Ask listeners', TAKE:'Take', WHY:'Why it matters', 'LOCAL ANGLE':'Local angle'};
  // Headlines arrive in capitals. The copy under them shows how each word is really written (TVC, Chick-fil-A, DII).
  function say(t,near){ return sayIt(t,near).replace(/(?:\b[a-z]\.){2,}/gi,m=>/^[ap]\.m\.$/i.test(m)?m:m.toUpperCase()).replace(/((?:\$|\b)\d[\d,.]*)([mb])\b/g,(m,n,u)=>n+u.toUpperCase()).replace(/\bmi\b/g,'MI').replace(/\b(rudolph|santa|americans?|america|michigan|courtney|rehmer)\b/g,cap); }   // Run-D.M.C., $3M, MI
  function sayIt(t,near){ near=String(near||'').replace(/\s*\n\s*(?:•\s*)?|^\s*•\s*/g,'. '); const was=String(t||''), out=A.HT.plainTitle({title:was, describer:near}); if(out===was||/[a-z].*[a-z]{3}.*[a-z]{3}/.test(was)) return out;   // already written normally: leave it
    if(/^national days?\b/i.test(was)||/ — .+\(\d{4}\)$/.test(was)) return out.replace(/(^|[\s"“(])([a-z])(?!\w*\d)/g,(m,a,b,i)=>/^\s?(and|of|the|a|an|in|on|to|for)\b/.test(out.slice(i))&&!/^\s?(national)/i.test(out.slice(i))?m:a+b.toUpperCase()).replace(/\bu\.s\./gi,'U.S.');
    const seen=new Map(); for(const m of near.matchAll(/[A-Za-z][\w&'’-]*[\w]/g)) if(/[a-z]?.*[A-Z]/.test(m[0].slice(1))) seen.set(m[0].toLowerCase(),m[0]);
    return out.replace(/\bu\.s\./gi,'U.S.').replace(/[A-Za-z][\w&'’-]*[\w]/g,w=>seen.get(w.toLowerCase())||w).replace(/\(([a-z]{2,5})\)/g,(m,w)=>was.includes('('+w.toUpperCase()+')')?'('+w.toUpperCase()+')':m).replace(/-([A-Z])([a-z]+)/g,(m,a,b)=>near.includes(m)?m:'-'+a.toLowerCase()+b)
      .replace(/\b(jan|feb|aug|sept?|oct|nov|dec|january|february|april|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g,cap); }
  const noIcon=t=>String(t||'').replace(/^(?:[\p{Extended_Pictographic}\uFE0F\u200D]|\s)+(?=\S)/u,'');   // a picture in front of a headline hid its first word from the capitals fixer
  function storyOf(sec, title, lines, item, i, n, key){
    const text=lines.join('\n'), near=[item&&item.recap, A.stripJokeLines(text)].filter(Boolean).join('. ');
    return {sheet:state.sheet, sec, i, n, key, item, raw:title, title:A.hsNoHost(say(noIcon(title),near)||cap(noIcon(title))), lines, text, body:A.stripJokeLines(text).replace(/\s*\((?:clip )?c\d{1,3}\)/gi,''), clip:A.storyClipFor([title, ...lines, (item&&item.article_url)||''], item)||null}; }
  let memoSig='', memo={}, cyc=null;   // cyc: answers that cannot change during one repaint, worked out once
  const once=(k,f)=>cyc?(k in cyc?cyc[k]:cyc[k]=f()):f();
  const FITTED=new Set(['buzz','lifestyle','officeschool']);   // a station with its own audience file leads with what fits its listeners
  function stories(sec){ // [] when the section needs its own screen
    const sig=once('sig',()=>[state.date, A.viewProfile(), JSON.stringify(A.remixSig()), Object.keys(state.sheet||{}).length, A.hsAudienceVer()].join('|'));
    if(memo.sheet!==state.sheet || memo.idx!==A.sheetIndex() || memoSig!==sig){ memo={sheet:state.sheet, idx:A.sheetIndex()}; memoSig=sig; }
    if(memo[sec]) return memo[sec];
    let out=[]; try{ out=readStories(sec); if(FITTED.has(sec)) out=A.hsFitOrder(out,'sheet',s=>s.sheetTitle||s.raw).map((s,i)=>Object.assign(s,{si:s.i,i})); }catch(e){ console.warn('nl stories', sec, e); }
    return memo[sec]=out; }
  // A song the host remixed or typed in, told as a story: what it is, its story, its chart facts.
  function songStory(sec, p, i, n){ const lines=[], has=p&&(p.title||p.artist);
    if(has){ const st=p.story||p.sheetStory||p.about; if(st) lines.push(st); if(p.about&&p.about!==st) lines.push(p.about); if((p.charts||[]).length) lines.push('➜ CHARTS: '+p.charts.slice(0,3).join(', ')); if(p.fact&&p.fact!==st) lines.push('➜ FUN FACT: '+p.fact); if(p.album||p.released) lines.push('➜ RELEASED: '+[p.released||p.year,p.album].filter(Boolean).join(', ')); }
    const s=storyOf(sec, 'x', lines, null, i, n, A.songAirId(sec,p)); s.raw=s.title=has?A.songAirTitle(p)+(p.year&&!/\(\d{4}\)$/.test(p.title)?' ('+p.year+')':''):'Pick a '+secTitle(sec)+' song'; s.empty=!has; s.song=true; s.swapped=!!has&&p.from!=='sheet'; return s; }
  const NEWSY={lifestyle:'lifestyle', officeschool:'news:national', buzz:'news:national'};   // where a fresh story comes from when a section has no backups of its own
  function swapStory(sec, s, slot){ const kind=NEWSY[sec], o={slot, title:s.raw, lines:s.lines, item:s.item}, st=A.storyResolve(slot,o);
    const out=st.remixed?storyOf(sec, st.title, [String(st.body||st.recap||st.desc||'').trim(), st.source?'➜ SOURCE: '+st.source:'', st.take?'➜ TAKE: '+st.take:'', st.bait?'➜ BAIT: '+st.bait:''].filter(Boolean), null, s.i, s.n, 'sx:'+kind+':'+slot+':'+(st.id||A.normT(st.title))):s;
    if(st.remixed) out.link=st.link; out.sheetTitle=s.raw; out.swapped=!!st.remixed; out.remix=()=>{ const p=A.storyNext(kind,slot,o); if(p) A.storyRemixTo(kind,slot,p); else A.toast('No other stories loaded right now'); }; out.unswap=()=>A.storyBack(slot); return out; }
  function readStories(sec){
    if(sec==='guilty') return [songStory(sec, A.songPick(sec), 0, 1)];
    let v=(state.sheet||{})[sec]; if(!v || !A.isBitSec(sec) && sec!=='ajs-bits' && sec!=='flash') return [];
    if(sec==='offcharts' || sec==='lifestyle'&&A.viewProfile()==='courtney') return [];   // Courtney can remix hers, so she gets the section's own screen
    const text=A.cleanText(v.content||'').trim(); if(!text) return [];
    if(sec==='buzz'){
      const locals=new Map(A.buzzOrigLocals().map(s=>[A.normT(s.title),s])), all=[];
      A.buzzParse(text).forEach(p=>p.stories.forEach(s=>all.push(s)));
      return all.map((s,i)=>{ const o=locals.get(A.normT(s.title));
        if(o){ const shown=A.buzzResolve(o.slot,o), swapped=shown.kind!=='sheet'; const key=A.buzzAirKey(swapped?shown:{id:o.item&&o.item.id, title:o.title});
          return Object.assign(storyOf(sec, swapped?shown.title:s.title, swapped?A.cleanText(shown.kind==='ticker'?[shown.desc||shown.recap||'',shown.source?'➜ SOURCE: '+shown.source:''].join('\n'):String(A.buzzAirBody(shown))).split('\n').filter(l=>A.normT(l)!==A.normT(shown.title)&&!/^https?:\S+$/.test(l.trim())):s.lines, swapped?shown:o.item, i, all.length, key), {swapped, sheetTitle:s.title, remix:()=>A.buzzSwapNext(o.slot,o), unswap:()=>A.buzzRemixBack(o.slot)}); }
        const it=A.sheetItems(sec).find(x=>A.normT(x.title)===A.normT(s.title))||null;
        return swapStory(sec, storyOf(sec, s.title, s.lines, it, i, all.length, it?'it:'+it.id:'h:buzz:'+A.fnv(s.title)), 'buzz:'+(i+1)); }); }
    const pk=A.isSongSec(sec)?A.songPick(sec):null, mine=pk&&pk.from&&pk.from!=='sheet';
    if(mine&&sec!=='vibe') return [songStory(sec,pk,0,1)];
    const pool=!A.isSongSec(sec)&&A.poolFor(sec).length>0, rx=pool&&A.remixView(sec,v), poolBtns={remix:()=>A.remixNext(sec), unswap:()=>A.remixBack(sec), swapped:!!rx};
    if(rx){ const l=A.cleanText(rx.content).trim().split('\n'); return [Object.assign(storyOf(sec, l[0], l.slice(1), null, 0, 1, 'sec:'+sec+':'+A.fnv(l[0])), poolBtns)]; }
    const bits=A.parseBits(sec,text).filter(b=>b.title||b.lines.join('').trim());
    return bits.map((b,i)=>{ const body=A.stripJokeLines(b.lines.join('\n')); let key=b.item&&b.item.id?'it:'+b.item.id:'h:'+sec+':'+A.fnv(b.title||body||String(i));
      if(pk && i===0){ if(mine) return songStory(sec,pk,0,bits.length); key=A.songAirId(sec,pk); }
      const headed=b.rest&&b.rest.length<=95&&!/[.!]$/.test(b.rest)&&b.lines[0]===b.rest, s=storyOf(sec, b.title||plain(v.title), headed?b.lines.slice(1):b.lines, b.item, i, bits.length, key);
      if(headed) s.title+=(b.rest[0]==='('?' ':': ')+say(b.rest, A.stripJokeLines(b.lines.slice(1).join('\n'))); /* "Slow jam: Boyz II Men, ..." says what it is before you open it */ if(A.isSongSec(sec)&&i===0) s.song=true;
      return pool&&bits.length===1?Object.assign(s,poolBtns):NEWSY[sec]?swapStory(sec,s,sec+':'+(i+1)):s; }); }
  const sections=()=>once('sec',()=>A.sectionList());
  function secTitle(k){ if(k==='guilty') return 'Guilty Pleasure'; const s=sections().find(x=>x.key===k); return plain((s&&s.v&&s.v.title)||((state.sheet||{})[k]||{}).title||k); }
  const hasBody=k=>{ if(k==='guilty') return true; const s=sections().find(x=>x.key===k); return !!(s && (s.v.virtual || A.cleanText(s.v.content||'').trim() || (s.v.clips||[]).length)); };
  const show=()=>once('show',readShow);
  function readShow(){ // the clock for this host, with where we are in it
    const p=A.etParts(), now=A.hmMin(p.hm), live=A.isShowDay(p) && A.r1IsToday() && !A.hsHides('showClock');
    if(isGv) return {live:false, segs:[], feats:A.gvFeatState(p)};
    const sh=A.viewedShift(p), over=!sh || sh.ended;
    const segs=A.r1Clock(A.viewProfile()).map(x=>({key:A.r1SlotKey(x), at:x.at, m:A.hmMin(x.at), title:x.title, sec:x.sec||(/guilty pleasure/i.test(x.title)?'guilty':''), trigger:x.trigger||'', opener:/\bopener\b/i.test(x.title), note:x.note||'', x, aired:A.r1Aired(x), ok:!x.sec||hasBody(x.sec)}));
    const past=segs.filter(s=>s.m<=now); let cur=null;
    if(live && !over && past.length){ const m=past[past.length-1].m, same=past.filter(s=>s.m===m); cur=same.find(s=>s.sec&&s.ok)||past.slice().reverse().find(s=>s.sec&&s.ok)||null; }
    segs.forEach(s=>{ if(s.opener&&s!==cur) s.sec=''; });   // the opener is a clip, so its row goes to the audio, not to the section it shares
    return {live, over, segs, cur, now}; }
  const aired=s=>!!A.airEntryFor(s.key), skipped=s=>!!(s.item&&A.r1IsSkipped(s.item.id));
  const todo=l=>l.filter(s=>!aired(s)&&!skipped(s));

  /* ---------- Show: the rundown ---------- */
  let openSec=null, runSig='', held=null, shownAt=0, readAt=performance.now();
  ['pointerdown','keydown','wheel','touchmove'].forEach(e=>D.addEventListener(e,()=>{ readAt=performance.now(); },{capture:true,passive:true}));
  const hmShort=m=>{ const t=A.fmt12(m).replace(/ (AM|PM)$/,''); return /:/.test(t)?t:t+':00'; };
  function openOpener(){ const c=openerClip(); topic=null; if(c) pick=c.url; audSig=''; if(!isWide()) place('audio'); else paint(); const el=c&&aud.querySelector(padMode()&&isWide()?'#nlPanel':'[data-u="'+CSS.escape(A.hsAbs(c.url))+'"]'); if(el) el.scrollIntoView({block:'nearest'}); if(!c) A.toast('No opener clip on this sheet'); }
  const openerClip=()=>clips().find(c=>c.kind==='opener'&&c.url)||null;
  function openSeg(sec, seg){ if(seg&&seg.trigger&&A.r1Trigger(seg.trigger)&&!sec){ A.r1OpenTrigger(seg.trigger); return; }
    const l=stories(sec);
    if(!l.length){ go({t:'view',tab:sec,seg:seg&&seg.key}); return; }
    if(l.length>1 && openSec!==sec){ openSec=sec; paint(); if(isWide()) openStory(todo(l)[0]||l[0]); else { const el=run.querySelector('[data-sec="'+CSS.escape(sec)+'"]'); if(el) el.scrollIntoView({block:'nearest'}); } return; }
    if(l.length>1 && openSec===sec && !isWide()){ openSec=null; paint(); return; }
    openStory(todo(l)[0]||l[0]); }
  const isOpen=sec=>!!sec&&(openSec===sec||isWide()&&!!lastStory&&lastStory.sec===sec);
  function openStory(s){ if(!lastStory||lastStory.key!==s.key) shownAt=performance.now(); lastStory={sec:s.sec, key:s.key}; held=s; if(isWide() && at==='show' && !pages.length){ paint(); main.scrollTop=0; return; } if(isWide() && at==='show'){ pages=[]; paint(); main.scrollTop=0; return; } go({t:'story'}, top()&&top().t==='story'); }
  function curStory(){ if(!lastStory) return null; const l=stories(lastStory.sec), s=l.find(x=>x.key===lastStory.key)||(held&&held.key===lastStory.key?l.find(x=>x.raw===held.raw)||((held.song||held.remix)&&l[held.i]&&(l[held.i].song||l[held.i].remix)?l[held.i]:null):null);   // a swapped story or song: follow its place in the show, so Undo shows up at once
    if(s&&held&&s!==held&&held.key===s.key&&held.text!==s.text&&held.sheet!==s.sheet&&performance.now()-readAt<600000) return held;   // the sheet was published again with other words for the story being read: they show once the host moves on, or after 10 minutes untouched
    if(s){ held=s; if(s.key!==lastStory.key) lastStory.key=s.key; return s; } return held&&held.sec===lastStory.sec&&held.key===lastStory.key?held:null; }   // a refresh that drops the story leaves it up until the host moves on
  const storyRows=(l,cls)=>E('div','nlrows '+(cls||''), l.map(s=>{ const on=aired(s), sk=skipped(s), sel=isWide()&&at==='show'&&!pages.length&&lastStory&&lastStory.key===s.key;
    const b=btn('nlrow'+(on?' done':sk?' skip':'')+(sel?' sel':''),()=>openStory(s), E('span','nlno', on?svg(IC.check,18):String(s.i+1)), E('span','nlrt', s.title), sk?E('span','nltag','Skipped'):null, s.clip?label(E('span',{className:'nlclipic',role:'img'}, svg(IC.audio,18)),'Has a clip'):null);
    if(sel) b.setAttribute('aria-current','true'); return b; }));
  function segRow(s,open){ const l=s.sec&&s.ok?stories(s.sec):[], left=todo(l).length;
    const oc=s.opener&&(()=>{ const t=topic; topic=null; try{ return openerClip(); }finally{ topic=t; } })();
    const sub=s.opener?(oc?oc.title:'No opener clip on this sheet'):!s.ok?'Nothing on the sheet today':l.length>1?(left===l.length?l.length+' stories':left?left+' of '+l.length+' left':'All done'):l.length?l[0].title:s.note||'';
    const inner=[E('span','nlwhen',hmShort(s.at)), E('span','nlwhat', E('b','',s.title), sub?E('small','',sub):null)];
    const can=(s.sec&&s.ok)||s.trigger;
    const reads=!can&&/sponsor reads?/i.test(s.title), row=E('div','nlseg'+(s.aired?' done':'')); row.dataset.sec=s.sec; row.dataset.c=s.sec||(s.opener?'vibe':reads?'reads':'');
    const flip=()=>{ const set=on=>{ if(s.trigger&&A.r1Trigger(s.trigger)&&A.spById(A.r1Trigger(s.trigger).sponsor)) A.setRead(A.r1Trigger(s.trigger).sponsor,on); else A.airSet(s.key,on,s.title,s.sec||'clock',true); changed(); }, on=!s.aired; set(on); if(on) A.toast('Done: '+s.title,()=>set(false),s.key); else dropUndo(s.key); };
    row.append(btn('nlsegb',s.opener?openOpener:can?()=>openSeg(s.sec,s):reads?openReads:()=>A.toast(s.title+(s.sec?': nothing on the sheet today':s.note?': '+s.note:': nothing to open. Tap the circle when it is done.')),...inner));
    const ck=btn('nltick'+(s.aired?' on':''),flip, s.aired?svg(IC.check,18):null);
    label(ck,(s.aired?'Done, tap to undo: ':'Mark done: ')+s.title); ck.setAttribute('aria-pressed',String(!!s.aired)); row.append(ck);
    if(open&&l.length>1) return [row, storyRows(l,'in')]; return [row]; }
  function openReads(){ const d=$('#readStrip details'); if(!d) return; d.open=true; readsBox.scrollIntoView({block:'nearest'}); }
  const box=(title,...kids)=>E('section','nlsec', title?E('h2','nlh',title):null, ...kids);
  const readsBox=E('div',{id:'nlReads'}), guestBox=E('div',{id:'nlGuests'}), teaseBox=E('div',{id:'nlTease'}); if(reads) readsBox.append(reads); if(guests) guestBox.append(guests);
  // The show opener is on no clock and in no section, so it gets its own row and tick. Same mark and same saved text as the opener card on the Show Wrap page.
  const canMark=()=>A.r1IsToday(), openerBox=E('div',{id:'nlOpener'}), openerIn=h('input',{type:'text', id:'nlOpenerText', placeholder:'What did you open with?', autocomplete:'off'});
  openerIn.setAttribute('aria-label','Show opener: what did you open with?'); openerIn.setAttribute('enterkeyhint','done');
  openerIn.addEventListener('input',()=>{ A.openerDraftWrite(openerIn.value); const e=A.airEntryFor('opener'); if(e){ e.title=openerIn.value.trim()||'Opener'; A.airSave(); } });
  openerIn.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); openerIn.blur(); if(!A.airEntryFor('opener')) openerFlip(); } });
  function openerFlip(){ if(A.airEntryFor('opener')){ A.airSet('opener',false); dropUndo('opener'); } else { A.airSet('opener',true,openerIn.value.trim()||'Opener','opener',true); A.toast('Done: Show opener',()=>{ A.airSet('opener',false); changed(); },'opener'); } changed(); }
  function paintOpener(){ const e=A.airEntryFor('opener'), t=e?e.title:(A.openerDraftRead().text||''), txt=t==='Opener'?'':t; if(D.activeElement!==openerIn&&openerIn.value!==txt) openerIn.value=txt;
    const sig=A.viewProfile()+'|'+(e?e.t:''); if(openerBox.dataset.s===sig) return; openerBox.dataset.s=sig;
    const ck=label(btn('nltick'+(e?' on':''),openerFlip, e?svg(IC.check,18):null),e?'Done, tap to undo: Show opener':'Mark done: Show opener'); ck.setAttribute('aria-pressed',String(!!e));
    if(!openerBox.firstChild) openerBox.append(E('div','nlopen', E('b','','Show opener'), openerIn), ck); else openerBox.lastChild.replaceWith(ck);
    openerBox.className=e?'done':''; }
  // The show wrap ends the show: every story aired today, and a box to add what was not on the sheet. The same box sits under the opener, in reach all show.
  const wrapOn=()=>sections().some(s=>s.key==='wrap'), wrapIn=E('div','nlwrapin'), wrapN=E('span','nlleft'), addTop=A.wrapAddForm(); let wrapSig='';
  const wrapBox=E('section',{id:'nlWrap',className:'nlsec'}, E('div','nlleadh', E('h2','','Show wrap'), wrapN), A.wrapAddForm(), wrapIn);
  function paintWrap(){ const L=A.wrapEntries(), sig=JSON.stringify([A.etParts().date,state.date,!!state.sheet,L.map(e=>[e.key,e.t,e.title,e.link])]); if(sig===wrapSig) return; wrapSig=sig;
    wrapN.textContent=L.length?L.length+' aired':''; wrapIn.replaceChildren(); A.renderWrap(wrapIn,true); }
  const NOT_ANY=new Set(['news','clips','saved','wrap','fb','liners','gvclock','events']);
  function paintRun(){
    const S=show(), lead=S.cur?S.cur.sec:(hasBody('buzz')?'buzz':''), l=lead?stories(lead):[], left=todo(l).length;
    const inClock=new Set(S.segs.map(s=>s.sec)), any=sections().filter(s=>!inClock.has(s.key)&&s.key!==lead&&!NOT_ANY.has(s.key)&&hasBody(s.key));
    const today=A.etParts().date, old=state.date&&state.date!==today&&state.sheet;
    const iss=state.sheet&&A.r1IsToday()&&!isGv?A.r1Issues():[], bad=iss.length;
    const soon=s=>s.m>S.now||s.sec==='carpool'&&s!==S.cur&&!s.aired&&S.now<s.m+30,   // shares 7:00 with the Daily Buzz, so it stays in view until it is done
      upcoming=S.segs.filter(s=>S.live&&!S.over?soon(s):true), earlier=S.segs.filter(s=>S.live&&!S.over&&!soon(s)&&s!==S.cur&&s.sec!==lead);
    const sig=JSON.stringify([isWide(),at,pages.length,state.date,state.mode,!!state.sheet,S.live,S.over,lead,S.cur&&S.cur.key,openSec,lastStory,l.map(s=>[s.key,s.title,aired(s),skipped(s),!!s.clip]),S.segs.map(s=>[s.key,!!s.aired,s.ok,soon(s),s.sec?stories(s.sec).map(x=>[x.key,aired(x),skipped(x)]):0]),any.map(s=>[s.key,!!A.airEntryFor('sec:'+s.key),stories(s.key).map(x=>[x.key,aired(x),skipped(x)])]),bad,wrapOn(),(S.feats||[]).map(f=>[f.id,f.kind,f.mins]),A.viewProfile(),undos.length,undos[0]&&undos[0].at]);
    const op=!!state.sheet&&canMark()&&!A.hsHides('showWrap'); if(op) paintOpener();   // Good Vibes already has a Show Opener section
    const wr=wrapOn(); if(wr) paintWrap();
    if(sig===runSig) return; runSig=sig; const y=run.scrollTop, out=[undoBar()];
    if(!state.sheet) out.push(E('p','nlempty','No sheet loaded yet. If this stays here, open More, then Settings and tools, then Refresh.'));
    else if(old) out.push(E('div','nlnote', E('span','', state.mode==='date'?'You are looking at '+A.nice(state.date)+'.':'This is '+A.nice(state.date)+"'s sheet, the latest one. "+(A.isShowDay(A.etParts())?"Today's is not out yet.":"There's no show today.")), state.mode==='date'?btn('nlbtn',()=>A.load(null),'Go to the latest'):null));
    if(op) out.push(openerBox); if(wr) out.push(addTop);
    if(lead){ const oneScreen=!l.length, nextAt=S.cur&&upcoming.find(s=>s.m>S.now);
      out.push(E('section',{className:'nllead', 'data-c':lead}, E('div','nlleadh', S.cur?E('span','nlnow','On now'):null, E('h1','',secTitle(lead)), l.length?E('span','nlleft', (left?left+' left':'All done')+(nextAt?', until '+hmShort(nextAt.at):'')):null),
        oneScreen?btn('nlrow',()=>go({t:'view',tab:lead,seg:S.cur&&S.cur.key}),E('span','nlrt','Open '+secTitle(lead))):storyRows(l))); }
    out.push(teaseBox, readsBox, guestBox);
    if(isGv){ const f=S.feats||[]; if(f.length) out.push(box("Today's features", E('div','nlsegs', f.map(x=>E('div','nlseg'+(x.kind==='past'?' done':''), E('div','nlsegb', E('span','nlwhen', x.hm?hmShort(x.hm):''), E('span','nlwhat', E('b','',x.title), E('small','', x.kind==='now'?'On now':[x.who,x.hm?'':x.timeLabel].filter(Boolean).join(', ')))))))), btn('nlbtn wide',()=>go({t:'view',tab:'gvclock'}),'Details for each feature')); }
    if(upcoming.length) out.push(box(S.live&&!S.over?'Coming up':'The show clock', E('div','nlsegs', upcoming.map(s=>segRow(s, isOpen(s.sec)&&s.sec!==lead&&upcoming.find(x=>x.sec===s.sec)===s)).flat())));
    if(any.length) out.push(box('Use any time', E('div','nlchips', any.map(s=>{ const sl=stories(s.key), done=sl.length?!todo(sl).length:!!A.airEntryFor('sec:'+s.key); const b=btn('nlbtn'+(done?' done':'')+(isOpen(s.key)?' on':''),()=>openSeg(s.key,null), plain(s.v.title)); b.dataset.sec=b.dataset.c=s.key; return b; })), any.filter(s=>isOpen(s.key)&&stories(s.key).length>1).map(s=>storyRows(stories(s.key),'in'))));
    if(earlier.length) out.push(box('Earlier', E('div','nlsegs', earlier.map(s=>segRow(s, isOpen(s.sec)&&!upcoming.some(x=>x.sec===s.sec)&&earlier.filter(x=>x.sec===s.sec).pop()===s)).flat())));
    if(bad) out.push(btn('nlline',()=>{ A.r1Modal('Check before the show', E('div','nlsegs', iss.slice(0,20).map(i=>btn('nlbtn wide',()=>{ $('#r1Modal').classList.remove('on'); if(i.sec) openAny(i.sec); }, i.text)))); }, E('span','', bad+(bad===1?' thing':' things')+' to check on this sheet'), svg(IC.next,18)));
    if(wr) out.push(wrapBox);
    put(run,out); run.scrollTop=y; }
  function openAny(sec){ if(sec==='clips'||sec==='newsclips'){ if(isWide()) aud.scrollTop=0; else place('audio'); return; } if(sec==='news'){ place('news'); return; }
    const l=/^(events|fb)$/.test(sec)?[]:stories(sec); if(l.length){ openSec=sec; if(at!=='show') place('show'); openStory(todo(l)[0]||l[0]); } else go({t:'view',tab:sec}); }

  /* ---------- one story, big enough to read on air ---------- */
  const RATE=2.7;   // words a second, the same rate the classic layout uses
  const mmss=s=>{ s=Math.max(0,Math.round(s)); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); };
  function storyParts(s){ const read=[], blocks=[]; let cur=null;
    for(const raw of s.body.split('\n')){ const ln=raw.trim(); if(!ln){ cur=null; continue; }
      const m=ln.match(/^(?:➜|→|►)\s*([A-Z][A-Za-z '&/-]{1,24}):\s*(.*)$/)||ln.match(/^\p{Extended_Pictographic}\uFE0F?\s*([A-Z][A-Z '&/-]{2,28}):\s*(.*)$/u);
      if(m){ const k=m[1].toUpperCase().trim(); cur={k:LABELS[k]||cap(k.toLowerCase()), t:m[2], ask:k==='BAIT'}; blocks.push(cur); continue; }
      const t=ln.replace(/^[•➜→]\s*/,''); if(cur && !/^•/.test(ln)) cur.t+=' '+t; else { cur=null; read.push(t); } }
    return {read, blocks}; }
  const rich=(tag,cls,t)=>{ const e=E(tag,cls); A.richText(e,t); return e; };
  function sponsorRows(s){ const out=[], low=(s.title+' '+s.body).toLowerCase(); if(A.hsHides('sponsors')) return out;
    const add=l=>l.forEach(x=>{ if(!A.isRead(x.id)&&!out.some(o=>o.id===x.id)) out.push(x); });
    if(A.WEATHER_RE.test(s.body)) add(A.sponsorsFor('weather')); add(A.activeSponsors().filter(x=>(x.keywords||[]).some(k=>k&&low.includes(String(k).toLowerCase())))); return out; }
  // Don't like it? Remix it. Songs can also be typed in, with matches as you type.
  let typed={};
  function swapNow(s, f){ f(); const l=stories(s.sec), n=l[Math.min(s.i,l.length-1)]; if(n){ lastStory={sec:n.sec,key:n.key}; held=n; } mainSig=runSig=''; paint(); main.scrollTop=0; }
  const remixIt=s=>s.song?swapNow(s,()=>A.songSwap(s.sec)):s.remix?swapNow(s,s.remix):null;
  function swapBar(s){ if(!s.song&&!s.remix) return null;
    const row=E('div','nltools', btn('nlbtn remix',()=>remixIt(s), svg(IC.remix,19), 'Remix'), s.swapped?btn('nlbtn',()=>swapNow(s,s.song?()=>A.songBack(s.sec):s.unswap), s.sec==='guilty'?'Clear the song':"Today's original"):null);
    if(!s.song) return E('div','nlswap',row);
    A.r1LoadSongDb(); const inp=h('input',{type:'text', id:'nlSong', placeholder:'Or type a song', value:typed[s.sec]||'', autocomplete:'off'}), list=E('div','nlsongs'); inp.setAttribute('aria-label','Type a song'); inp.setAttribute('enterkeyhint','done');
    const use=t=>{ if(!String(t).trim()){ inp.focus(); return; } typed[s.sec]=''; inp.blur(); swapNow(s,()=>A.songSwap(s.sec,t)); };
    const draw=()=>{ typed[s.sec]=inp.value; list.replaceChildren(...A.songFind(inp.value,6).map(x=>btn('nlnews',()=>use(x.title+' — '+x.artist), E('span','nlwhat', E('b','',x.title), E('small','',x.artist))))); go2.hidden=!inp.value.trim(); };
    const go2=btn('nlbtn on',()=>use(inp.value),'Use it'); inp.addEventListener('input',draw); inp.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); use(inp.value); } }); draw();
    const p=s.empty?null:A.songPick(s.sec), song=p&&{title:p.title, artist:p.artist||'', year:p.year||'', album:p.album||''};
    return E('div','nlswap', E('div','nlsongrow',row,inp,go2), list, song?E('div','nltools', A.b59InLibrary(p.title,p.artist)?null:btn('nlbtn',()=>A.b59CaliAdd(song,'song card'),"Add to Cali's library"), btn('nlbtn',()=>A.b59LogPlayOpen(song),'Log a play')):null); }
  function paintStory(s, phone){
    const flashSwap=s.sec==='flash'&&s.song&&s.swapped;
    const seg=stories(s.sec), P=storyParts(s), jokes=A.jokeSecsSkip()[s.sec]?[]:flashSwap?A.flashJokes(A.songPick('flash')):A.collectJokes(s.item, (state.sheet||{})[s.sec], s.si??s.i, s.text), on=A.airEntryFor(s.key), sk=skipped(s), sp=sponsorRows(s);
    const words=P.read.join(' ').split(/\s+/).filter(Boolean).length, link=s.link?{url:s.link}:s.song&&s.swapped||s.empty?{}:A.storyArticle({item:s.item, sec:s.sec, title:s.raw, lines:s.lines, text:s.text, index:s.si??s.i, total:s.n, card:(state.sheet||{})[s.sec]});
    const clip=s.clip?clipModel(s.clip):null;
    const sig=JSON.stringify(['story',phone,s.key,s.title,s.text,!!on,sk,seg.length,sp.map(x=>x.id),clip&&clip.url,link.url,!!s.swapped,s.sec==='flash'?jokes:null]); if(sig===mainSig) return; mainSig=sig;
    const prev=seg[s.i-1], next=seg[s.i+1];
    const step=(x,ic,t)=>{ const b=label(btn('nlround',()=>openStory(x),svg(ic,20)),t); b.disabled=!x; return b; };
    const left=todo(seg).filter(x=>x!==s), nextUp=left.find(x=>x.i>s.i)||left[0];
    const body=E('article','nlstory',
      E('div','nlcrumb', phone?label(btn('nlround ghost',back,svg(IC.back,24),E('span','','Back')),'Back'):null, E('span',{className:'nlin', 'data-c':s.sec}, secTitle(s.sec)+(seg.length>1?', '+(s.i+1)+' of '+seg.length:'')), step(prev,IC.back,'Previous story'), step(next,IC.next,'Next story')),
      h('h1',{tabIndex:-1}, s.title),
      s.empty?E('p','nlmeta','Hit Remix for an idea, or type the one you want.'):E('p','nlmeta', 'About '+mmss(Math.max(5,words/RATE))+' to read'+(s.item&&s.item.verify?', '+String(s.item.verify).toLowerCase():'')+(on?', read on air at '+A.fmtTime(on.t):'')),
      swapBar(s), P.read.map(t=>rich('p','nlread',t)), clip?clipCard(clip):null,
      P.blocks.map(b=>E('section','nlblk', E('h2','nlh',b.k), rich('p',b.ask?'ask':'',b.t))),
      sp.map(x=>btn('nlline',()=>A.openRead(x.id), E('span','','Sponsor read: '+(x.short||x.name)), svg(IC.next,18))),
      jokes.length?E('section','nlblk', E('h2','nlh',jokes.length>1?'Jokes':'Joke'), jokes.map(j=>E('p','joke',j.replace(/^\s*\d+[.)]\s*/,'')))):(flashSwap?E('section','nlblk', E('p','joke','No jokes for this pick.')):null),
      E('div','nltools', http(link.url)?h('a',{className:'nlbtn', href:link.url, target:'_blank', rel:'noopener'},'Open the article'):null, s.song&&s.sec!=='vibe'?null:btn('nlbtn',()=>go({t:'view',tab:s.sec,find:s}),'Pin, save, more'), label(btn('nlbtn',()=>size(-1),'A−'),'Smaller text'), label(btn('nlbtn',()=>size(1),'A+'),'Bigger text')));
    const foot=on?[btn('nlbtn big',()=>{ undoAir(s); }, 'Undo, not read'), btn('nlbtn big main',()=>advance(s), nextUp?'Next story':'Back to the show')]
      :[btn('nlbtn big',()=>skip(s,!sk), sk?'Un-skip':'Skip'), btn('nlbtn big main',()=>done(s), nextUp?'Done, next story':'Done')];
    main.classList.add('withacts'); put(main, body, E('div','nlacts',foot)); paintPlay(); }
  function size(d){ (d>0?$('#fontUp'):$('#fontDown')).click(); }
  // Undo that stays: anything the app offers to undo is kept here after its message fades, newest first.
  let undos=[]; const dropUndo=tag=>{ if(tag) undos=undos.filter(u=>u.tag!==tag); };
  function keepUndo(text,fn,tag){ const day=A.etParts().date; undos=undos.filter(x=>x.day===day&&(!tag||x.tag!==tag)); const u={text:String(text), tag, day, at:new Date().toISOString()};
    u.run=()=>{ if(!undos.includes(u)) return; undos=undos.filter(x=>x!==u); fn(); runSig=mainSig=audSig=''; changed(); }; undos.unshift(u); undos.length=Math.min(undos.length,30); changed(); return u.run; }
  function undoList(){ const rows=E('div','nlsegs'), draw=()=>rows.replaceChildren(...(undos.length?undos.map(u=>E('div','nlundo', E('span','nlwhat', E('b','',u.text), E('small','',A.fmtTime(u.at))), label(btn('nlbtn',()=>{ u.run(); draw(); },'Undo'),'Undo: '+u.text))):[E('p','nlempty','Nothing left to undo.')]));
    draw(); A.r1Modal('Undo', E('div','nlundos', rows, sections().some(s=>s.key==='wrap')?btn('nlbtn wide',()=>{ $('#r1Modal').classList.remove('on'); go({t:'view',tab:'wrap'}); },'Everything aired today'):null)); }
  function undoBar(){ const u=undos[0]; if(!u) return null; return E('div',{className:'nlundo last'}, undos.length>1?label(btn('nlwhat',undoList, E('b','',u.text), E('small','','See all '+undos.length)),'See everything you can undo'):E('span','nlwhat', E('b','',u.text)), label(btn('nlbtn',u.run,'Undo'),'Undo: '+u.text)); }
  const played=new Set(), did=new Map();   // clips played since the page opened; what each Done changed, so Undo puts back exactly that
  function markClip(s){ if(!s.clip) return null; const c=clipModel(s.clip); if(!c.pick.id||A.audioDone(c.pick)||!played.has(c.url)) return null; A.audioUse(c.pick); return c.pick; }   // only a clip that really played counts as aired
  function undoAir(s){ dropUndo(s.key); const d=did.get(s.key); did.delete(s.key); A.airSet(s.key,false); if(d){ if(d.clip) A.audioReset(d.clip); d.segs.forEach(k=>A.airSet(k,false)); } changed(); }
  const tooSoon=()=>performance.now()-shownAt<450;   // a double tap must not mark the story that just slid in
  function done(s){ if(tooSoon()) return; if(s.empty){ A.toast('Pick a song first'); return; } A.airSet(s.key,true,s.title,s.sec,true,s.body,s.item&&s.item.id); const clip=markClip(s); if(s.item&&A.r1IsSkipped(s.item.id)) A.r1SetSkip(s.item.id,s.raw,s.sec,false);
    A.toast('Read: '+s.title,()=>undoAir(s),s.key); did.set(s.key,{clip, segs:segDone(s.sec)}); advance(s); }
  function skip(s,on){ if(tooSoon()) return; if(!on) dropUndo(s.key); if(!s.item){ A.toast('Moved on: '+s.title); advance(s); return; } A.r1SetSkip(s.item.id,s.raw,s.sec,on); const segs=on?segDone(s.sec):[]; if(on) A.toast('Skipped: '+s.title,()=>{ A.r1SetSkip(s.item.id,s.raw,s.sec,false); segs.forEach(k=>A.airSet(k,false)); changed(); },s.key); if(on) advance(s); else changed(); }
  function segDone(sec){ const l=stories(sec); if(!l.length||todo(l).length||!l.some(aired)) return []; const S=show(), g=S.segs.filter(x=>x.sec===sec&&!x.aired&&(!S.live||x.m<=S.now+30)); g.forEach(x=>A.airSet(x.key,true,x.title,sec,true)); return g.map(x=>x.key); }
  function advance(s){ const l=todo(stories(s.sec)).filter(x=>x.key!==s.key), n=l.find(x=>x.i>s.i)||l[0];
    if(n){ openStory(n); return; }
    if(!isWide()){ if(top()&&top().t==='story') back(); else paint(); return; }
    const S=show(), nx=S.segs.find(x=>x.sec&&x.sec!==s.sec&&x.ok&&!x.aired&&x.m>=(S.cur?S.cur.m:0)&&todo(stories(x.sec)).length); if(nx) openStory(todo(stories(nx.sec))[0]); else changed(); }

  /* ---------- audio ---------- */
  const KIND={opener:'Opener',trending:'Trending',comedy:'Comedy','late-night':'Late night',news:'News',guest:'Guest'};
  let mode=A.LS.getItem('hs:nlAudio')||'', topic=null, pick=null, audSig='';
  const padMode=()=>mode?mode==='pads':isWide();
  function lines(raw){ const two=A.clipLinesOf(raw); const setup=A.clipSetupOf(raw); return {lead:(two&&two.l)||(!two?setup:'')||'', what:(two&&two.d)||(two&&!two.l&&setup!==two.d?'':'')||String(raw.recap||'')}; }
  function clipModel(p, day){ // one shape for sheet clips, story clips and hot topic clips
    const own=(A.clipPicks('clips').concat(A.clipPicks('newsclips'))).find(x=>String(x.id)===String(p.id)), raw=Object.assign({}, own||{}, Object.fromEntries(Object.entries(p).filter(([,v])=>v!=null&&v!=='')));
    const url=p.url||(p.heldFrom&&A.heldAudioUrl(p))||A.clipAudioUrl(raw.audio||raw.file), ran=day||A.clipFirstDate(raw)||A.clipDate(), L=lines(raw), kind=A.r1ClipKind(raw), today=(topic&&A.topicNow()||{}).latest||A.clipDate();
    let title=A.HT.plainTitle(raw).replace(/^(?:show opener )?(?:super-?cut|opener|trending|stand-?\s?up|comedy|late-?\s?night|viral|news audio|sports?|clip)\s*:\s*/i,'').replace(/^./,c=>c.toUpperCase()), who=raw.speaker||A.clipPerformerOf(raw)||'';
    const from=title.match(/^([^:]{2,34}):\s+(.{6,})$/);   // "The Tonight Show: ..." reads better with the show on its own small line
    if(from&&(A.normT(from[1])===A.normT(who)||/\b(live|show|tonight|late|comedy|bar|news|update|today|gma|good morning|snl|abc|cnn|nbc|cbs|fox|espn|mlive|local 4|wood|tv\d*|9&10|kimmel|fallon|colbert|meyers|upnorthlive)\b/i.test(from[1]))){ if(!who) who=from[1]; title=cap(from[2]); }
    return {id:String(raw.id||raw.file||url), url, title, kind, who, secs:A.clipSecsOf(raw), lead:L.lead, what:L.what,
      older:A.clipOlder(raw, ran, today), day:ran, rec:A.clipRecorded(raw), flag:String(raw.flag||'').replace(/<[^>]+>/g,' ').trim(), skip:!!raw.skip, pick:own||{id:String(raw.id||''), title:raw.title||'Clip', body:raw.recap||raw.describer||'', recap:raw.recap||''}}; }
  function clips(){
    if(topic) return topic.clips.map(c=>clipModel(Object.assign({},c.raw,{url:A.hsMediaBase()+'clips/'+c.date+'/'+c.file, speaker:c.raw.speaker||c.speaker}), c.date));
    const seen=new Set(), out=[], all=A.clipPicks('clips').concat((A.hsAllTrendingClips()||[]).map(c=>Object.assign({},c,{id:String(c.id||c.file||'')})), A.clipPicks('newsclips'));
    try{ all.push(...A.heldIncoming(A.clipPicks('clips').concat(A.clipPicks('newsclips')))); }catch(e){}
    for(const p of all){ const k=A.audioKey(p)||'id:'+p.id; if(seen.has(k)||seen.has('id:'+p.id)) continue; seen.add(k); seen.add('id:'+p.id); if(A.clipIsCarryover(p)) continue; const m=clipModel(p); if(p.heldFrom) m.held=p.heldFrom; out.push(m); }
    return A.hsFitOrder(out,'sheet',c=>c.kind==='opener'?null:c.title+' '+c.who).map((c,i)=>[c,i,A.audioPinned(c.pick)?0:1]).sort((a,b)=>a[2]-b[2]||a[1]-b[1]).map(x=>x[0]); }   // pads never move when a clip has aired: a pad that jumps under your finger is worse than one out of order
  const isOn=u=>{ const c=A.audioCur(); return !!(c&&u&&c.url===A.hsAbs(u)&&(c.pending||A.hsIsPlaying())); };
  function hit(c){ if(!c.url){ A.toast('No audio online for this clip yet'); return; } if(isOn(c.url)){ stop(); return; } pick=c.url; played.add(c.url); unfade(); A.hsPlay(c.url,{title:c.title,id:c.pick.id}); paintPlay(); if(isWide()&&padMode()) paintAud(); }
  function stop(){ const c=A.audioCur(); clearInterval(fading); fading=0; if(c) A.hsStopIf(c.url); unfade(); paintPlay(); }
  let fading=0;
  function unfade(){ clearInterval(fading); fading=0; const a=A.audioEl(); if(a) try{ a.volume=1; }catch(e){} }
  function fade(){ const a=A.audioEl(); if(!a||!A.hsIsPlaying()){ stop(); return; } if(fading){ stop(); return; }
    try{ a.volume=.9; }catch(e){} if(a.volume===1){ stop(); return; }   // iPhones do not let a page change the volume
    const gen=A.playGen(), t0=performance.now(); bar.classList.add('fading');
    fading=setInterval(()=>{ if(A.playGen()!==gen){ unfade(); return; } const v=1-(performance.now()-t0)/1600; if(v<=0||!A.hsIsPlaying()) stop(); else a.volume=Math.max(0,v*v); },40); }
  const tri=()=>{ const s=E('span','nldot'); s.setAttribute('aria-hidden','true'); return s; };
  function playBtn(c,cls){ const b=btn('nlplay '+(c.older?'older':'new')+(cls?' '+cls:''),e=>{ e.stopPropagation(); hit(c); }, tri()); b.dataset.u=c.url?A.hsAbs(c.url):''; b.dataset.t=c.title; b.disabled=!c.url; label(b,'Play: '+c.title); return b; }
  const age=c=>c.older?(c.day<A.clipDate()?'From '+A.nice(c.day):'Older'):c.held?'Saved':'New';
  function clipText(c){ return [E('p','nlleadin', c.lead||'No lead-in on the sheet for this one.'), E('p','nlwhatis', c.what||'')]; }
  function flagLine(c){ return c.flag&&!/^clean\b[^a-z]*$/i.test(c.flag)?E('p','nlflag'+(/^\W*clean\b/i.test(c.flag)?' ok':''),c.flag.replace(/^⚠️\s*/,'')):null; }
  function clipCard(c){ return E('div','nlclip', playBtn(c), E('div','nlcliptx', E('b','',c.title), clipText(c), flagLine(c)), lenTag(c)); }
  function lenTag(c,cls){ const t=E('span',cls||'nllen'); t.dataset.len=c.url?A.hsAbs(c.url):''; t.dataset.s=c.secs||0; return t; }
  function airTool(c){ if(!c.pick.id) return null; const dn=A.audioDone(c.pick); const b=btn('nlbtn'+(dn?' on':''),()=>{ const tg='clip:'+c.pick.id; if(dn){ A.audioReset(c.pick); dropUndo(tg); } else { A.audioUse(c.pick); A.toast('Aired: '+c.title,()=>{ A.audioReset(c.pick); changed(); },tg); } changed(); }, dn?'Done '+A.clipTm(dn.at):'Done'); label(b,(dn?'Done, tap to undo: ':'Mark done: ')+c.title); b.setAttribute('aria-pressed',String(!!dn)); return b; }
  function pinTool(c){ if(topic||!c.pick.id) return null; const on=A.audioPinned(c.pick); const b=btn('nlbtn'+(on?' on':''),()=>{ A.audioPinSet(c.pick,!on); changed(); }, on?'Unpin':'Pin first'); b.setAttribute('aria-pressed',String(!!on)); return b; }
  function pad(c,i){ const dn=c.pick.id&&A.audioDone(c.pick); const p=E('div','nlpad k-'+c.kind+(dn?' aired':'')+(pick===c.url&&isWide()?' sel':'')); p.dataset.u=c.url?A.hsAbs(c.url):'';
    p.append(btn('nlpadt',()=>{ if(isWide()){ if(pick===c.url&&!isOn(c.url)) hit(c); else if(isOn(c.url)) stop(); else { pick=c.url; paintAud(); } } else hit(c); }, E('span','nlkind', E('span','',KIND[c.kind]||'Trending'), i<9?E('span','nlkey',String(i+1)):null), E('span','nlpt',c.title), c.who?E('span','nlwho',c.who):null, isWide()?null:E('span','nlpl',c.lead||c.what)),
      E('div','nlpadb', playBtn(c), E('span','nlpadm', lenTag(c), E('span','', dn?'Aired':age(c))), isWide()?null:airTool(c)));
    return p; }
  function card(c){ const dn=c.pick.id&&A.audioDone(c.pick); const e=E('article','nlcard k-'+c.kind+(dn?' aired':'')); e.dataset.u=c.url?A.hsAbs(c.url):'';
    e.append(E('div','nlcardh', E('span','nlkind',KIND[c.kind]||'Trending'), E('h3','',c.title), c.who?E('span','nlwho',c.who):null), E('div','nlcardb', E('div','nlcardp', playBtn(c), lenTag(c), E('span','',age(c))), E('div','nlcardx', clipText(c), flagLine(c), E('div','nltools', airTool(c), pinTool(c)))));
    return e; }
  function openTopic(t){ topic=t; pick=null; audSig=''; if(!isWide()&&at!=='audio') place('audio'); else paint(); aud.scrollTop=0;
    (async()=>{ for(const c of clips()){ if(topic!==t) break; try{ await A.hsEnsure(c.url); }catch(e){} } })(); }
  function topicBtns(){ const N=A.topicNow(); if(!N) return []; const one=(ic,t,sub,obj)=>btn('nltopic',()=>openTopic(obj), svg(ic,20), E('span','nlwhat', E('b','',t), E('small','',sub)), svg(IC.next,18));
    const n=x=>x+(x===1?' clip':' clips');
    const out=N.topics.map(t=>one(IC.flame,t.label,n(t.clips.length)+(t.keepUntil&&!isWide()?', kept until '+A.nice(t.keepUntil):''),t));
    if(N.interviews.length) out.push(one(IC.mic,'Interviews',n(N.interviews.length)+(isWide()?'':' from the last few shows'),{label:'Interviews',talk:true,headlines:[],missing:[],clips:N.interviews})); return out; }
  function paintAud(){
    if(topic&&A.topicNow()&&!topic.talk){ const t=A.topicNow().topics.find(x=>x.label===topic.label); if(t) topic=t; }
    const L=clips(), pads=padMode(), N=A.topicNow();
    const sig=JSON.stringify([isWide(),pads,topic&&topic.label,pick,L.map(c=>[c.id,c.url,c.title,c.lead,c.what,c.older,c.secs,c.held,!!(c.pick.id&&A.audioDone(c.pick)),A.audioPinned(c.pick)]),N&&[N.topics.map(t=>[t.label,t.clips.length,t.keepUntil]),N.interviews.length],A.clipDate()]);
    if(sig===audSig) return; audSig=sig; const y=aud.scrollTop, out=[];
    if(topic){ out.push(E('div','nlcrumb', label(btn('nlround ghost',()=>{ topic=null; pick=null; paint(); aud.scrollTop=0; },svg(IC.back,24)),'Back to today'), h('h1',{},topic.label)));
      topic.headlines.slice(0,2).forEach((x,i)=>out.push(h('a',{className:'nlhead'+(i?' more':''), href:/^https?:/.test(x.link)?x.link:'#', target:'_blank', rel:'noopener'}, x.title, E('small','',x.source||''))));
      if(topic.missing&&topic.missing.length) out.push(E('p','nlsub','No audio from '+topic.missing.join(' or ')+' yet.')); if(topic.keepUntil) out.push(E('p','nlsub','Kept until '+A.nice(topic.keepUntil)+', longer if it is still in the news.')); }
    else { const t=topicBtns(); if(t.length) out.push(box('Hot right now', E('div','nltopics',t))); }
    const seg=E('div',{className:'nlswitch', role:'group','aria-label':'How clips look'}, [['cards','Lead-ins'],['pads','Pads']].map(([k,t])=>{ const on=(k==='pads')===pads; const b=btn(on?'on':'',()=>{ mode=k; A.LS.setItem('hs:nlAudio',k); paintAud(); },t); b.setAttribute('aria-pressed',String(on)); return b; }));
    out.push(E('div','nlbarrow', E('h2','nlh', L.length+(L.length===1?' clip':' clips')), seg));
    if(!L.length) out.push(E('p','nlempty', state.sheet?'No clips on this sheet.':'No sheet loaded yet.'));
    if(pads){ if(isWide()&&L.length){ const c=L.find(x=>x.url===pick)||L[0]; pick=c.url; out.push(panel(c)); } out.push(E('div','nlpads', L.map(pad))); } else out.push(E('div','nlcards', L.map(card)));
    out.push(E('p','nlkeyline', E('i','new'),"Today's clip", E('i','old'),'Older clip', isWide()?btn('nlkeys',keyHelp,'Keyboard keys'):null));
    if(!topic) out.push(btn('nlline',()=>go({t:'view',tab:'clips'}), E('span','','Save for tomorrow, sources, older days'), svg(IC.next,18)));
    put(aud,out); aud.scrollTop=y; paintPlay(); }
  function panel(c){ const big=btn('nlbig '+(c.older?'older':'new'),()=>hit(c)); big.dataset.big=c.url?A.hsAbs(c.url):''; big.dataset.s=c.secs||0; big.disabled=!c.url;
    return E('div',{id:'nlPanel'}, E('b','',c.title), clipText(c), flagLine(c), E('div','nlbigrow', big, airTool(c), pinTool(c))); }
  function paintPlay(){ // runs on every time update, so it only touches text and classes
    const c=A.audioCur(), a=A.audioEl(), on=!!(c&&(c.pending||A.hsIsPlaying())), u=on?c.url:'', dur=a&&a.duration&&isFinite(a.duration)?a.duration:0, t=on&&!c.pending&&a?a.currentTime:0, leftS=dur?Math.max(0,dur-t):0;
    frame.querySelectorAll('[data-u]').forEach(e=>{ const me=on&&e.dataset.u===u; if(e.classList.contains('playing')!==me){ e.classList.toggle('playing',me); if(e.dataset.t) e.setAttribute('aria-label',(me?'Stop: ':'Play: ')+e.dataset.t); } if(me&&dur) e.style.setProperty('--p',(t/dur*100).toFixed(1)+'%'); else if(e.style.length) e.style.removeProperty('--p'); });
    frame.querySelectorAll('[data-len]').forEach(e=>{ const me=on&&e.dataset.len===u&&dur, s=+e.dataset.s||0, x=me?'-'+mmss(Math.ceil(leftS)):s?mmss(s):''; if(e.textContent!==x) e.textContent=x; });
    frame.querySelectorAll('[data-big]').forEach(e=>{ const me=on&&e.dataset.big===u, s=+e.dataset.s||0, x=me?(c.pending?'Loading':'Stop, '+mmss(Math.ceil(leftS))+' left'):e.disabled?'No audio yet':'Play'+(s?', '+mmss(s):''); if(e.textContent!==x) e.textContent=x; e.classList.toggle('stop',me); });
    if(bar.hidden===on){ bar.hidden=!on; placeToast(); } if(!on){ bar.classList.remove('fading','ending'); return; }
    if(bar.dataset.u!==u||!bar.firstChild){ bar.dataset.u=u; put(bar, E('div','nlpbx', E('b','',c.title||'Clip'), E('i','nlprog', E('i',''))), E('span','nlrem',''), btn('nlfade',fade,'Fade'), btn('nlstop',stop,'Stop')); }
    bar.querySelector('.nlrem').textContent=c.pending?'Loading':mmss(Math.ceil(leftS)); bar.querySelector('.nlprog i').style.width=dur?(t/dur*100)+'%':'0'; bar.classList.toggle('ending',!!dur&&!c.pending&&leftS<=10); bar.classList.toggle('fading',!!fading); }
  D.addEventListener('keydown',e=>{ if(e.ctrlKey||e.metaKey||e.altKey||e.repeat) return; const t=e.target; if(t&&t.id==='nlFind'&&e.key==='Escape'){ e.preventDefault(); back(); return; } if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if(D.querySelector('.modal.on,#dayModal.on,#gdModal.on,#sugModal.on,#jqPanel.on,#jqPick:not([hidden]),#secPanel:not([hidden]),#radarModal.on,body.drawer-open #drawer,#ajUpBack.on')) { return; } const wxp=$('#wxPanel'); if(wxp&&!wxp.hidden) return;
    if(e.key==='Escape'){ if(A.hsIsPlaying()||(A.audioCur()&&A.audioCur().pending)){ e.preventDefault(); stop(); } else if(pages.length) back(); return; }
    if(isWide()&&padMode()&&/^[1-9]$/.test(e.key)){ const c=clips()[+e.key-1]; if(c){ e.preventDefault(); hit(c); paintAud(); } return; }
    if(e.key==='/'){ e.preventDefault(); if(!top()||top().t!=='search') go({t:'search'}); return; } if(e.key==='?'){ keyHelp(); return; }
    const s=(!pages.length&&isWide()&&at==='show')||(top()&&top().t==='story')?curStory():null; if(!s) return; const k=e.key.toLowerCase(), l=stories(s.sec), i=l.findIndex(x=>x.key===s.key);
    if(k==='d'){ if(aired(s)) advance(s); else done(s); } else if(k==='s') skip(s,!skipped(s)); else if(k==='r'&&(s.song||s.remix)) remixIt(s); else if(e.key==='ArrowRight'&&l[i+1]) openStory(l[i+1]); else if(e.key==='ArrowLeft'&&l[i-1]) openStory(l[i-1]); else return; e.preventDefault(); });
  function keyHelp(){ A.r1Modal('Keyboard keys', E('dl','nlkeylist', [['D','Done, next story'],['S','Skip this story'],['R','Remix: a different story or song'],['← →','Story before or after'],['1 to 9','Play that pad'],['Esc','Stop the clip, or go back'],['/','Search']].flatMap(([k,t])=>[E('dt','',k),E('dd','',t)]))); }

  /* ---------- News ---------- */
  let col=A.LS.getItem('hs:newsCol')||'local', mainSig='';
  const COLS=[['local','Local'],['national','National'],['music','Music'],['gossip','Gossip']];
  function newsLists(){ const d=A.newsData(), out={}; for(const [k] of COLS){ const l=A.newsItemsWithKeep(k,d[k]||[])||(d[k]||[]).flatMap(g=>g.items); out[k]=l.filter(it=>it.pinned||it.savedFrom||!Object.values(out).some(o=>o.some(x=>A.sameItem(x,it)))); } return out; }
  const when=it=>{ const w=(it.live||it.at)?A.hsPubWhen(it.at):null; return w?w.t:(it.sub||''); };
  const newsTitle=it=>{ if(!it.lines) return it.title; const n=A.normT(it.title), s=stories('buzz').find(x=>A.normT(x.raw)===n); return s?s.title:it.title; };
  function paintNews(){ const L=newsLists(); if(!L[col]) col='local';
    const items=L[col], busy=A.newsBusy(), sig=JSON.stringify(['news',col,busy,items.map(i=>[i.title,i.pinned,!!A.b59IsGot(i),when(i)]),COLS.map(([k])=>L[k].length)]); if(sig===mainSig) return; const keep=mainSig.startsWith('["news","'+col+'"')?main.scrollTop:0; mainSig=sig;
    const row=it=>{ const clip=A.storyClipFor(it), got=A.b59IsGot(it); return btn('nlnews'+(got?' done':''),()=>go({t:'item',it,col}), E('span','nlwhat', E('b','',newsTitle(it)), E('small','',[it.src, it.votes>1?it.votes+' sources':'', when(it)].filter(Boolean).join(', '))), it.pinned?E('span','nltag','Pinned'):it.hot||it.top?E('span','nltag hot','Big story'):null, clip?svg(IC.audio,18):null); };
    const live=items.filter(i=>!A.b59IsGot(i)), got=items.filter(i=>A.b59IsGot(i)), shown=live.slice(0,moreNews?200:25);
    main.classList.remove('withacts');
    put(main, E('div','nlpage', E('div','nltabs', COLS.map(([k,t])=>{ const b=btn(k===col?'on':'',()=>{ col=k; moreNews=false; A.LS.setItem('hs:newsCol',k); paint(); main.scrollTop=0; },t); b.setAttribute('aria-pressed',String(k===col)); return b; })),
      E('div','nllist', shown.map(row), got.map(row)), !items.length?E('p','nlempty', busy?'Loading headlines.':navigator.onLine?'Nothing here right now.':'You are offline and nothing is saved here yet.'):null,
      live.length>shown.length?btn('nlbtn wide',()=>{ moreNews=true; mainSig=''; paint(); },'Show '+(live.length-shown.length)+' more'):null,
      E('div','nltools', btn('nlbtn',()=>{ A.loadTicker(true); A.fetchNews(true); A.fetchGossip(true); A.toast('Checking for new headlines'); },'Refresh'), btn('nlbtn',()=>{ A.setNewsCol(col); go({t:'view',tab:'news'}); }, col==='music'?'Tours and concerts':'All news tools')))); main.scrollTop=keep; }
  let moreNews=false;
  function paintItem(pg){ const sig='item|'+pg.it.title+'|'+!!A.b59IsGot(pg.it)+'|'+!!pg.it.pinned+'|'+!!(pg.air&&A.airEntryFor(pg.air)); if(sig===mainSig) return;
    const c=A.newsCard(pg.it,pg.col,true), air=canMark()&&c.querySelector('.nclip .airbtn[data-air]'), hd=c.querySelector('.nhd'), b=c.querySelector('.nbody'); pg.air=air?air.dataset.air:''; const on=!!(pg.air&&A.airEntryFor(pg.air)); mainSig=['item',pg.it.title,!!A.b59IsGot(pg.it),!!pg.it.pinned,on].join('|'); main.classList.toggle('withacts',!!air); if(b) b.hidden=false; c.classList.add('open'); if(hd){ hd.onclick=null; hd.removeAttribute('role'); hd.tabIndex=-1; }
    put(main, E('div','nlpage', crumb((COLS.find(x=>x[0]===pg.col)||[])[1]||'News'), E('div','nlold',c), http(pg.it.link)?h('a',{className:'nlbtn', href:pg.it.link, target:'_blank', rel:'noopener'},'Open the article'):null), air?E('div','nlacts', btn('nlbtn big main',()=>{ air.click(); if(!on&&!isWide()) back(); else changed(); }, on?'Undo done':'Done')):null); }
  const crumb=t=>E('div','nlcrumb', !pages.length?null:label(btn('nlround ghost',back,svg(IC.back,24),E('span','','Back')),'Back'), h('h1',{tabIndex:-1,className:'small'},t));

  /* ---------- a classic section, on its own page ---------- */
  // a section opened outside the clock can be marked done too: its clock slot when it has one, or the section itself
  const NO_DONE=new Set(['news','clips','saved','wrap','fb','liners','gvclock']);
  function pageSeg(pg,title){ if(pg.find||NO_DONE.has(pg.tab)||!canMark()) return null; const key='sec:'+pg.tab; return show().segs.find(s=>s.sec===pg.tab)||{key, title, sec:pg.tab, aired:A.airEntryFor(key)}; }
  function paintView(pg){ const ttl=pg.tab==='news'?'News':pg.tab==='clips'?'All audio':secTitle(pg.tab), seg=pg.seg?show().segs.find(s=>s.key===pg.seg):pageSeg(pg,ttl);
    const there=sections().some(s=>s.key===pg.tab); if(pg.seen&&!there){ if(pages.length) back(); return; } pg.seen=there;   // the shift changed and this host doesn't have it
    const sigNow=()=>['view',pg.tab,state.tab===pg.tab,pg.find&&pg.find.key,seg&&!!seg.aired].join('|'), sig=sigNow(); if(sig===mainSig) return; const first=!mainSig.startsWith('view|'+pg.tab+'|'); mainSig=sig;
    if(first||state.tab!==pg.tab){ state.tab=pg.tab; A.tabPrefSave(pg.tab); W.__hsMorningPeek=true; quiet(()=>{ const c=cyc; cyc=null; try{ A.renderTabs(); A.renderView(); }finally{ cyc=c?{}:null; } }); mainSig=sigNow(); }
    main.classList.toggle('withacts',!!seg);
    put(main, E('div','nlpage', crumb(ttl), E('div','nlold',view)), seg?E('div','nlacts', btn('nlbtn big main',()=>{ const on=!seg.aired; A.airSet(seg.key,on,seg.title,seg.sec,true); if(on) A.toast('Done: '+seg.title,()=>{ A.airSet(seg.key,false); changed(); },seg.key); else dropUndo(seg.key); mainSig=''; if(on&&!isWide()) back(); else changed(); }, seg.aired?'Undo done':'Done')):null);
    if(first&&pg.find) setTimeout(()=>{ const el=view.querySelector('[data-air="'+CSS.escape(pg.find.key)+'"]'); const c=el&&(el.closest('article')||el); if(c) c.scrollIntoView({block:'start'}); },40); }

  /* ---------- More ---------- */
  function classic(){ setLayout('classic'); }
  function roadLines(){ const t=state.sheet?A.buildTicker(state.sheet):[], own=Array.isArray((state.sheet||{}).ticker)&&state.sheet.ticker.length, get=re=>t.filter(o=>re.test(o.tag)&&(own||o.section==='vibe')).map(o=>o.text.replace(/[.;]?\s*$/,'.')).join(' '); return [['Roads',get(/^(ROADS|TRAFFIC)$/)||'Nothing on the sheet.'],['Schools',get(/^SCHOOLS$/)||'No closings on the sheet.']]; }
  const roads=E('dl',{id:'nlRoads'}); { const g=$('#wxGrid'); if(g) g.before(roads); }
  function moreGroups(){ const S=sections(), has=k=>S.some(s=>s.key===k), v=k=>[secTitle(k),()=>openAny(k)], click=(id,t)=>{ const e=$(id); return e?[t,()=>e.click()]:null; };
    const w=A.effectiveWeather(), sv=S.find(s=>s.key==='saved'), row=(re)=>{ const b=[...D.querySelectorAll('#drawer .drow.act')].find(x=>re.test(x.textContent)&&!x.hidden&&getComputedStyle(x).display!=='none'); return b; };
    const past=row(/search the archive/i), tom=row(/tomorrow preview/i), zip=row(/today.s audio/i), rd=(b,t,s)=>b?[t,()=>b.click(),s]:null;
    return [['Today',[['Weather, roads, schools',()=>W.__hsChunk1&&W.__hsChunk1.openWx(),[w.temp,w.cond].filter(Boolean).join(' ')],['Scores',()=>A.openScores()],['Days to celebrate',()=>A.openDays('today')],['Celebrity birthdays',()=>A.openBdays('today')],has('events')?[secTitle('events'),()=>openAny('events')]:null]],
      ['For the show',[sv?['Saved for the show',()=>go({t:'view',tab:'saved'}),sv.v.category]:null, has('liners')?['Liners',()=>go({t:'view',tab:'liners'})]:null, has('fb')?v('fb'):null, click('#otcMenuBtn','Off the Charts'), click('#bbMenuBtn','Billboard chart'), rd(past,'Did we already do this?','Search past shows'), rd(tom,"Tomorrow's preview"), rd(zip,"Download today's audio")]],
      ].map(([t,l])=>[t,l.filter(Boolean)]); }
  function paintMore(){ const G=moreGroups(), sig=JSON.stringify(['more',G.map(([t,l])=>[t,l.map(x=>[x[0],x[2]])]),A.viewProfile()]); if(sig===mainSig) return; mainSig=sig; main.classList.remove('withacts');
    put(main, E('div','nlpage', G.map(([t,l],i)=>box(t, E('div','nlgrid', l.map(([n,fn,sub])=>btn('nltile',fn, E('b','',n), sub?E('small','',sub):null))), i===0?moreMounts:null)),
      box('This app', E('div','nllist', btn('nlline',()=>A.openDrawer(), E('span','','Settings and tools'), svg(IC.next,18)), btn('nlline',classic, E('span','','Go back to the old layout'), svg(IC.next,18)))))); }

  /* ---------- search ---------- */
  let q='';
  function paintSearch(){ if(mainSig==='search') { return; } mainSig='search'; main.classList.remove('withacts'); const res=E('div','nlres'); const inp=h('input',{type:'search', id:'nlFind', placeholder:'Search stories, clips, tools', value:q, autocomplete:'off'}); inp.setAttribute('aria-label','Search'); inp.addEventListener('input',()=>{ q=inp.value; draw(); });
    const idx=[]; const add=(g,t,sub,fn,blob)=>idx.push({g,t,sub,fn,k:A.normT([t,sub,blob].join(' '))});
    sections().forEach(s=>{ const l=stories(s.key); l.forEach(x=>add('Stories',x.title,secTitle(s.key),()=>{ openSec=s.key; if(isWide()){ at='show'; pages=[]; } openStory(x); },x.text)); if(!l.length&&s.key!=='news'&&s.key!=='clips') add('Sections',secTitle(s.key),'',()=>openAny(s.key),A.cleanText(s.v.content||'').slice(0,3000)); });
    const keep=topic; topic=null; clips().forEach(c=>add('Clips',c.title,c.lead,()=>{ pick=c.url; hit(c); },c.what+' '+c.who)); topic=keep;
    const N=A.topicNow(); if(N) N.topics.forEach(t=>add('Hot topics',t.label,t.clips.length+' clips',()=>openTopic(t),t.clips.map(c=>c.raw.title).join(' ')));
    const L=newsLists(); COLS.forEach(([k,t])=>L[k].slice(0,60).forEach(it=>add('News',it.title,[it.src,when(it)].filter(Boolean).join(', '),()=>go({t:'item',it,col:k}),it.desc)));
    D.querySelectorAll('#drawer .drow.act').forEach(b=>{ if(getComputedStyle(b).display==='none') return; const x=b.querySelector('.tx'); if(!x) return; const sm=x.querySelector('small'); add('Tools',(x.firstChild&&x.firstChild.textContent||x.textContent).trim(),sm?sm.textContent:'',()=>b.click()); });
    moreGroups().forEach(([,l])=>l.forEach(([n,fn,sub])=>{ if(!idx.some(i=>i.t===n)) add('Tools',n,sub||'',fn); }));
    if(!A.hsHides('sponsors')) A.activeSponsors().forEach(x=>add('Sponsor reads',x.name||x.short,A.isRead(x.id)?'Read':'Still to read',()=>A.openRead(x.id),[x.short,x.read].join(' ')));
    const openWx=()=>W.__hsChunk1&&W.__hsChunk1.openWx(); add('Tools','Weather and radar',wx.textContent,openWx,'forecast hourly snow rain wind'); add('Tools','Roads and schools',roadLines().map(x=>x[1]).join(' '),openWx,'traffic closings closures delays snow day');
    inp.addEventListener('keydown',e=>{ if(e.key==='Enter'){ const b=res.querySelector('.nlnews'); if(b&&A.normT(q)){ e.preventDefault(); b.click(); } } });
    const draw=()=>{ const toks=A.normT(q).split(' ').filter(Boolean); const hits=toks.length?idx.filter(i=>toks.every(t=>i.k.includes(t))).map(i=>[i,toks.every(t=>A.normT(i.t).includes(t))?0:1]).sort((a,b)=>a[1]-b[1]).map(x=>x[0]):[];
      const by=new Map(); hits.forEach(i=>{ if(!by.has(i.g)) by.set(i.g,[]); by.get(i.g).push(i); });
      put(res, toks.length&&!hits.length?E('p','nlempty','Nothing on today’s sheet matches that.'):null, [...by].map(([g,l])=>box(g, E('div','nllist', l.slice(0,8).map(i=>btn('nlnews',i.fn, E('span','nlwhat', E('b','',i.t), i.sub?E('small','',i.sub):null)))))), A.hsHides('sync')&&isGv?null:btn('nlline',()=>A.r1OpenArchive(), E('span','','Search past shows instead'), svg(IC.next,18))); };
    put(main, E('div','nlpage', E('div','nlcrumb', label(btn('nlround ghost',back,svg(IC.back,24),E('span','','Back')),'Back'), inp), res)); draw(); }

  /* ---------- hosts ---------- */
  function openHosts(){ const cur=A.viewProfile(), hrs={truce:'6 to 10',courtney:'10 to 2',callie:'2 to 7'}; const x=E('div','nlsegs', A.SHOW_TABS.map(t=>{ const b=btn('nlbtn wide'+(t.id===cur?' on':''),()=>{ $('#r1Modal').classList.remove('on'); openSec=null; lastStory=null; pages=[]; A.setViewProfile(t.id); run.scrollTop=main.scrollTop=0; changed(); }, t.label+', '+(hrs[t.id]||'')); b.setAttribute('aria-pressed',String(t.id===cur)); return b; })); A.r1Modal('Whose show?', x); const on=x.querySelector('.on'); if(on) on.focus(); }

  /* ---------- painting ---------- */
  let hush=0; const quiet=f=>{ hush++; try{ f(); }finally{ hush--; } };
  let seenFor='';
  function paint(){ const outer=cyc; cyc={}; try{ repaint(); }finally{ cyc=outer; } }
  function repaint(){ if(topic&&!A.topicNow()) topic=null;
    const now=A.viewProfile()+'|'+(state.date||''); if(now!==seenFor){ if(seenFor){ const other=seenFor.split('|')[0]!==A.viewProfile(), gone=lastStory&&!sections().some(s=>s.key===lastStory.sec); openSec=null; if(gone||!other||!isWide()&&lastStory&&!stories(lastStory.sec).length){ lastStory=null; held=null; if(top()&&top().t==='story'){ pages.pop(); if(histDepth()>pages.length){ ownPop++; history.back(); } } } } seenFor=now; }   // a new host or another day's sheet: nothing of the old one stays up
    const rl=JSON.stringify(roadLines()); if(roads.dataset.s!==rl){ roads.dataset.s=rl; roads.replaceChildren(...roadLines().flatMap(([k,t])=>[E('dt','',k),E('dd','',t)])); }
    const tz=$('#b59Tease'); if(tz&&!teaseBox.contains(tz)) teaseBox.append(tz);
    const pg=top(), W3=isWide(), plc=W3&&at==='audio'?'show':at;
    D.documentElement.dataset.nlPlace=plc; D.documentElement.dataset.nlPage=pg?pg.t:'';
    frame.querySelectorAll('[data-place]').forEach(b=>{ const on=b.dataset.place===plc; if(on) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });
    try{ paintHead(); }catch(e){ console.warn('nl head',e); }
    if(W3&&plc==='show'&&!lastStory){ const S=show(), sec=(S.cur&&S.cur.sec)||'buzz', l=stories(sec); if(l.length) lastStory={sec, key:(todo(l)[0]||l[0]).key}; }
    for(const [n,f] of [['run',paintRun],['audio',paintAud],['main',paintMain]]) try{ f(pg,plc,W3); }catch(e){ console.warn('nl '+n,e); }
    paintPlay(); wake(); placeToast(); }
  // messages sit just above Done or the bottom bar, in the column being read
  function placeToast(){ const f=main.querySelector('.nlacts'), m=main.offsetParent&&isWide()?main.getBoundingClientRect():{left:0,width:W.innerWidth}, foot=D.getElementById('nlFoot'), st=D.documentElement.style;
    st.setProperty('--tb',Math.round((foot.offsetParent===null?0:foot.offsetHeight)+(f&&main.offsetParent?Math.max(f.offsetHeight,Math.min(W.innerHeight*.6,(isWide()?W.innerHeight:foot.getBoundingClientRect().top)-f.getBoundingClientRect().top)):8)+4)+'px'); st.setProperty('--tx',Math.round(m.left+m.width/2)+'px'); st.setProperty('--tw',Math.round(m.width-24)+'px'); }
  function paintMain(pg,plc,W3){
    if(pg){ if(pg.t==='story'){ const s=curStory(); if(s) paintStory(s,true); else { pages.pop(); paint(); } } else if(pg.t==='view') paintView(pg); else if(pg.t==='item') paintItem(pg); else paintSearch(); return; }
    if(plc==='news') paintNews(); else if(plc==='more') paintMore();
    else if(W3){ const s=curStory(); const S=s?null:show(), c=S&&S.cur; if(s) paintStory(s,false); else if(c&&!stories(c.sec).length) paintView({t:'view',tab:c.sec,seg:c.key}); else { mainSig='none'; main.classList.remove('withacts'); put(main,E('p','nlempty', state.sheet?'Pick something on the left.':'No sheet loaded yet.')); } } }
  function paintHead(){ const p=A.etParts(), t=A.fmt12(p.hm).replace(/ (AM|PM)$/,''); const ct=/:/.test(t)?t:t+':00'; if(clock.textContent!==ct) clock.textContent=ct;
    const w=A.effectiveWeather(), adv=$('#adv'), warn=adv&&adv.className==='on', wt=(warn?'⚠ ':'')+[w.temp||'--', isWide()?String(w.cond||'').toLowerCase():''].filter(Boolean).join(' '); if(wx.textContent!==wt){ wx.textContent=wt; label(wx,'Weather, '+[w.temp,w.cond,warn?adv.textContent:''].filter(Boolean).join(', ')); }
    wx.classList.toggle('warn',!!warn); const n=A.showTabLabel(A.viewProfile()); if(host.textContent!==n){ host.textContent=n; label(host,'Host: '+n+'. Change'); } }
  let timer=0; function changed(){ if(hush||timer) return; timer=setTimeout(()=>{ timer=0; paint(); },40); }
  // keep the screen on while a story is open to read
  let lock=null, want=false; async function wake(){ want=!D.hidden&&((top()&&top().t==='story')||(isWide()&&at==='show'&&show().live&&!show().over)); try{ if(want&&!lock&&navigator.wakeLock){ lock=await navigator.wakeLock.request('screen'); lock.addEventListener('release',()=>{ lock=null; }); if(!want&&lock) lock.release(); } else if(!want&&lock) lock.release(); }catch(e){ lock=null; } }
  D.addEventListener('visibilitychange',()=>{ if(!D.hidden) changed(); });
  wide.addEventListener('change',()=>{ runSig=audSig=mainSig=''; if(wide.matches&&at==='audio') at='show'; if(wide.matches&&top()&&top().t==='story') pages=[]; paint(); });
  setInterval(changed,10000);
  // the classic code asked for a section (a tap in the wrap, a flag, an alert): show it here
  function asked(tab,quietly){ if(quietly) return; if(A.isSongSec(tab)&&stories(tab).length){ openAny(tab); return; } if(tab==='news'){ go({t:'view',tab:'news'}); return; } go({t:'view',tab}); }
  let vy=0; const before=()=>{ vy=main.scrollTop; }, after=()=>{ if(view.isConnected&&main.contains(view)&&vy) main.scrollTop=vy; changed(); };
  // the snow settles while the page is still, and falls apart when any column scrolls
  [run,main,aud].forEach(el=>{ let y=0; el.addEventListener('scroll',()=>{ const d=el.scrollTop-y; y=el.scrollTop; if(W.hsSnowPile&&W.hsSnowPile.scrolled) W.hsSnowPile.scrolled(d); },{passive:true}); });
  // app.js reloads a page nobody is using to start new app code: note the place, and go back to it
  const PLACE='hs:nlBack', leave=()=>sessionStorage.setItem(PLACE,JSON.stringify({t:Date.now(), day:state.date, at, lastStory, story:!!(top()&&top().t==='story'), y:[run,main,aud].map(e=>e.scrollTop)}));
  function comeBack(){ let b=null; try{ b=JSON.parse(sessionStorage.getItem(PLACE)); sessionStorage.removeItem(PLACE); }catch(e){} if(!b||Date.now()-b.t>60000) return;
    const t0=performance.now(), wait=setInterval(()=>{ if(performance.now()-t0>15000||readAt>t0){ clearInterval(wait); return; } if(!state.sheet) return; clearInterval(wait); if(state.date!==b.day) return;
      at=b.at; lastStory=b.lastStory; paint(); if(b.story&&curStory()) go({t:'story'}); [run,main,aud].forEach((e,i)=>{ e.scrollTop=b.y[i]; }); },200); }
  root.__nl={keepUndo, leave, changed, before, after, asked, tick:paintPlay, paint, clipFailed:t=>A.toast('That clip would not load: '+(t||'clip')), unfade:()=>{ if(fading) unfade(); }, test:{stories, show, clips, place, state:()=>({at,pages:pages.map(p=>p.t),topic:topic&&topic.label,lastStory})}};
  D.title=(A.HS_ST.title||D.title); try{ if(histDepth()) history.replaceState({nlDepth:0},''); }catch(e){}
  paint(); comeBack();
}
function setLayout(v){ const u=new URL(location.href); u.searchParams.set('layout',v); u.hash=''; location.replace(u.href); }   // index.html saves the choice and tidies the address
{ const b=document.getElementById('layoutBtn'), nl=document.documentElement.classList.contains('nl'); if(b){ document.getElementById('layoutBtnT').textContent=nl?'Back to the old layout':'Go to the new layout'; b.addEventListener('click',()=>setLayout(nl?'classic':'new')); } }
root.HSNewLayout={start, setLayout, LSKEY};
})(window);
