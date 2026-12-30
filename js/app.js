
(() => {
'use strict';
const $ = s => document.querySelector(s);
/* v59r-goodvibes: STATION LAYER. One config per station; Z93 is the default and behaves exactly as before.
   Add a station = add one entry to HS_STATIONS. Pick one with ?station=<id> (remembered under hs:stationId so a home-screen icon keeps it).
   hide.<flag> turns off one Z93-only feature. ns:true keeps that station's marks/pins/notes in their own localStorage namespace. */
const HS_STATIONS={
  z93:{id:'z93', name:'Z93', short:'Z93', title:'Z93 Hot Sheet', appTitle:'Hot Sheet', logo:'z93-logo.png', ns:false, hide:{}},
  gv1075:{id:'gv1075', alias:['gv','goodvibes','good-vibes','gv107.5'], name:'Good Vibes 107.5', short:'Good Vibes', mark:['GOOD VIBES','107.5'],
    title:'Good Vibes 107.5 Hot Sheet', appTitle:'GV Hot Sheet', logo:'stations/gv1075-logo.png' /* official logo from wccw.fm; '' = text placeholder */, iconBase:'stations/gv1075-icon-',
    colors:{accent:'#22bfd0', accent2:'#ffc233'}, ns:true,
    hideSections:['fb','mental','mood'] /* AJ 12/2: hide only Z93-sponsored/branded (Mental Health Minute, FB drafts); keep all other content, relabel by purpose. Dec 22: no Mood Boost either */,
    hideEmpty:['verse'], artistsFile:'stations/gv1075-artists.json' /* the older artists they play: drives music news, concerts and tours */,
    relabel:{buzz:{title:'🔥 Local Buzz', category:'Top local stories'}, vibe:{title:'🧭 Show Opener', category:'Show starters'}},
    lineupNote:'Weekdays on air: Charlie D 6a-10a · Dave Gauthier 10a-2p · Rich Nadeau 2p-6p (wccw.fm/onair). Listener line 231-946-1075.',
    hide:{billboard:1, otc:1, promos:1, stationReads:1, sponsors:1, studioLine:1, giveaways:1, guests:1, weekCal:1, z93Events:1, hosts:1, showClock:1, countdowns:1, saveForShow:1, flags:1, showWrap:1, who:1, sync:1, stationEditors:1}}
};
const HS_REAL_LS=window.localStorage;
const HS_STATION_LSKEY='hs:stationId';
const HS_ST=(function(){ let id='z93';
  try{ const q=new URLSearchParams(location.search).get('station'); const want=q==null?'':String(q).trim().toLowerCase();
    const hit=want && (HS_STATIONS[want] ? want : Object.keys(HS_STATIONS).find(k=>(HS_STATIONS[k].alias||[]).indexOf(want)>=0));
    if(hit){ id=hit; HS_REAL_LS.setItem(HS_STATION_LSKEY,id); }
    else { const st=HS_REAL_LS.getItem(HS_STATION_LSKEY); if(st && HS_STATIONS[st]) id=st; } }catch(e){}
  return HS_STATIONS[id]; })();
function hsHides(k){ return !!(HS_ST.hide && HS_ST.hide[k]); }
/* v59u-ownbackend: HS_API = the station's own backend (Cloudflare Worker, see worker/). '' = not live yet, use the free services as before.
   One-device trial: ?sync=cf stores hs:apiBase and uses the Worker; ?sync=old removes it. Everyone else stays on the free services. */
const HS_CF_API='https://hot-sheet-api.aaronjguertin.workers.dev';
const HS_SYNC_LEGACY='https://extendsclass.com/api/json-storage/bin';
var hsApiNote='';
var HS_API=(function(){ let b=''; try{
    const u=new URL(location.href); const sw=String(u.searchParams.get('sync')||'').trim().toLowerCase();
    if(sw==='cf'){ localStorage.setItem('hs:apiBase', HS_CF_API); hsApiNote='cf'; }
    else if(sw==='old'){ localStorage.setItem('hs:apiBase','off'); hsApiNote='old'; }   /* v59u-ownbackend: Cloudflare is the default now, so 'old' is a stored opt-out */
    if(sw==='cf'||sw==='old'){ u.searchParams.delete('sync'); try{ history.replaceState(null,'',u.pathname+(u.searchParams.toString()?'?'+u.searchParams.toString():'')+u.hash); }catch(e){} }
    b=localStorage.getItem('hs:apiBase')||'';
    b = b==='off' ? '' : (b || HS_CF_API);   /* v59u-ownbackend: everyone on the station backend (Truce, Dec 7); ?sync=old opts one device out */
  }catch(e){ b=HS_CF_API; }
  return String(b||'').replace(/\/+$/,''); })();
function hsStationTune(list){ if(!HS_ST.relabel) return list; return list.map(x=>{ let v=x.v; const cat=String((v&&v.category)||''); if(/^\d{1,2}\s?(AM|PM)$/i.test(cat)) v=Object.assign({},v,{category:''}); if(HS_ST.relabel[x.key]) v=Object.assign({},v,HS_ST.relabel[x.key]); return v===x.v?x:{key:x.key,v}; }); }
function hsHideSection(k,v){ return !!(HS_ST.hideSections && HS_ST.hideSections.indexOf(k)>=0); }
function hsNsLS(ns){ const P=ns+'|', real=HS_REAL_LS;
  const keys=()=>{ const out=[]; for(let i=0;i<real.length;i++){ const k=real.key(i); if(k && k.indexOf(P)===0) out.push(k.slice(P.length)); } return out; };
  return { getItem:k=>real.getItem(P+k), setItem:(k,v)=>real.setItem(P+k,v), removeItem:k=>real.removeItem(P+k),
    key:i=>keys()[i]||null, get length(){ return keys().length; }, __keys:keys, clear:()=>keys().forEach(k=>real.removeItem(P+k)) }; }
const LS = HS_ST.ns ? hsNsLS(HS_ST.id) : HS_REAL_LS;   /* Z93: the real localStorage, untouched */
/* A station with its own artist list (HS_ST.artistsFile) sees music news, concerts and tours for those artists only.
   Same matching rules as tools/station_artists.py; tools/station_artist_cases.json checks both. */
const HS_OWN_MUSIC=!!HS_ST.artistsFile;
var hsArtists=null;
const hsFold=s=>String(s||'').replace(/[\u2018\u2019]/g,"'").replace(/&amp;/g,'&').replace(/\s*&\s*/g,' and ').replace(/\s+/g,' ').trim();
function hsArtistsBuild(j){
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), bare=s=>s.replace(/^the /i,'');
  const ci=s=>s.replace(/[a-z]/g,c=>'['+c+c.toUpperCase()+']');   // any-case words inside a case-sensitive pattern
  const roleW=['frontman','frontwoman','singers?','vocalists?','guitarists?','drummers?','bassists?','keyboardists?','co-?founders?','founders?','bandmates?','rockers?'];
  const musicW=['tours?','concerts?','albums?','reunion','setlist','residency','biopic','catalog','tribute','experience'];
  const roles='(?:'+roleW.join('|')+')', music='(?:'+musicW.join('|')+')';
  return ((j&&j.artists)||[]).filter(r=>r&&r.name).map(r=>{ const name=hsFold(r.name), strict=+r.strict||0, b=esc(bare(name)), the=strict===1&&/^The /.test(name);
    const free=(r.also||[]).map(hsFold).concat(strict?[]:[name]), rx=[], show=[];
    if(free.length) rx.push(new RegExp("(?<![\\w'])(?:"+free.map(esc).join('|')+')(?!\\w)','i'));
    if(strict){ const n=the?'(?:[Tt]he '+b+'|THE '+b.toUpperCase()+')':'(?:'+b+'|'+b.toUpperCase()+')';
      rx.push(new RegExp("(?<![\\w'])"+n+"(?:'[sS]|')? "+ci(strict===2?roles:'(?:'+roles+'|'+music+')')+'\\b|\\b'+ci('(?:'+roles+'|tribute)')+' '+ci('(?:(?:of|to|for) )?(?:the )?')+b+'(?!\\w)'));
      show.push(new RegExp('^(?:the )?'+b+'(?:$|\\s*[:(,\u2013\u2014-]| (?:'+music+'|live|with)\\b)|\\b(?:tribute(?: night)?|salute|music|songs|best|members?|'+roles+') (?:(?:of|to|from) )?(?:the )?'+b+'(?!\\w)','i')); }
    return {name:r.name, rx, show}; }); }
function hsArtistHits(text, show){ const t=hsFold(text), out=[];
  for(const a of hsArtists||[]){ let at=-1; for(const rx of show?a.rx.concat(a.show):a.rx){ const m=rx.exec(t); if(m && (at<0||m.index<at)) at=m.index; } if(at>=0) out.push([at,a.name]); }
  return out.sort((x,y)=>x[0]-y[0] || (x[1]<y[1]?-1:1)).map(x=>x[1]); }
if(HS_OWN_MUSIC){ try{ const c=JSON.parse(LS.getItem('hs:artists')||'null'); if(c) hsArtists=hsArtistsBuild(c); }catch(e){} }
/* the lists below wait for this, so a first visit never paints Z93's pop artists */
const hsArtistsReady=!HS_OWN_MUSIC ? Promise.resolve() : Promise.race([new Promise(r=>setTimeout(r,6000)), fetch(HS_ST.artistsFile,{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j && Array.isArray(j.artists)){ hsArtists=hsArtistsBuild(j); try{ LS.setItem('hs:artists', JSON.stringify(j)); }catch(e){} } }).catch(()=>{})]);
/* ticker.json -> the station's own music list: built by curate_ticker.py when it is there, else picked out of the shared headlines */
function hsStationTicker(j){ if(!HS_OWN_MUSIC || !j || typeof j!=='object') return j;
  const own=((j.stations||{})[HS_ST.id]||{}).music; if(own && Array.isArray(own.picks)) return Object.assign({}, j, {music:own});
  topicOtherLive=new Set(['picks','more','pool'].flatMap(k=>((j.music||{})[k]||[]).flatMap(x=>(x&&x.artists)||[])).map(n=>String(n).toLowerCase()));
  const seen=new Set(), rows=[]; const add=(sec,nat)=>['picks','more','pool'].forEach(k=>((sec||{})[k]||[]).forEach(x=>{ const names=x&&hsArtistHits(x.title); if(!names || !names.length || seen.has(x.title)) return; seen.add(x.title);
    rows.push(Object.assign({}, x, {artists:names.slice(0,4), tag:'ARTIST', tags:['music','artist'], why:'you play '+names.slice(0,3).join(', '), top:!!(nat?/\b(dies|dead at|death|hospitali[sz]ed)\b/i.test(x.title):x.top)})); }));
  add(j.national,true); add(j.music,false);
  rows.sort((a,b)=>(!!(b.top||b.hot)-!!(a.top||a.hot)) || (b.atMs||0)-(a.atMs||0));
  return Object.assign({}, j, {music:{picks:rows.slice(0,12), more:rows.slice(12)}}); }
/* concerts.json -> shows by the station's artists, tributes to them, and decades nights */
const HS_DECADES=/(?:^|[^\w])(?:19)?[6-9]0'?s\b|\b(?:sixties|seventies|eighties|nineties)\b/i;
function hsShowFit(title, tagged){ const names=hsArtistHits(title, true); (tagged||[]).forEach(n=>{ if(!names.includes(n)) names.push(n); });
  if(names.length) return {names, label:(/\b(tribute|experience|salute|simply)\b/i.test(title)?'Tribute: ':'You play ')+names.slice(0,3).join(', ')};
  return HS_DECADES.test(hsFold(title)) ? {names, label:'Decades night'} : null; }
function hsStationConcerts(j){ if(!HS_OWN_MUSIC || !j || typeof j!=='object') return j;
  const shows=(j.shows||[]).map(x=>{ const f=hsShowFit(x.title||x.artist||'', (x.stations||{})[HS_ST.id]); return f?Object.assign({}, x, {inRotation:false, fit:f.label, priority:f.names.length?50:40}):null; }).filter(Boolean);
  const announcements=(j.announcements||[]).map(a=>{ const n=hsArtistHits(a.title); return n.length?Object.assign({}, a, {artists:n.slice(0,3)}):null; }).filter(Boolean);
  return Object.assign({}, j, {shows, announcements}); }
function hsStationTours(j){ if(!HS_OWN_MUSIC || !j) return j; if(j.station===HS_ST.id) return j; const t=(j.stations||{})[HS_ST.id]; return t && Array.isArray(t.artists) ? Object.assign({station:HS_ST.id}, t) : null; }
function hsStationIcon(n){ try{ const c=document.createElement('canvas'); c.width=c.height=n; const g=c.getContext('2d'); const a=(HS_ST.colors||{}).accent||'#ffcc33', b=(HS_ST.colors||{}).accent2||'#33d6ff';
    g.fillStyle='#0b0d10'; g.fillRect(0,0,n,n); g.textAlign='center'; g.textBaseline='middle';
    g.fillStyle=a; g.font='900 '+Math.round(n*.44)+'px system-ui,Arial,sans-serif'; g.fillText('GV',n/2,n*.40);
    g.fillStyle=b; g.font='800 '+Math.round(n*.20)+'px system-ui,Arial,sans-serif'; g.fillText('107.5',n/2,n*.72);
    return c.toDataURL('image/png'); }catch(e){ return ''; } }
const HS_STATION_CSS=`
html[data-station="gv1075"] #showTabs, html[data-station="gv1075"] #whoShift, html[data-station="gv1075"] #shiftSched, html[data-station="gv1075"] #weekCal,
html[data-station="gv1075"] #readStrip, html[data-station="gv1075"] #spBanner, html[data-station="gv1075"] #wxSponsor, html[data-station="gv1075"] #studioSlot,
html[data-station="gv1075"] #guestChips, html[data-station="gv1075"] #countdowns, html[data-station="gv1075"] #syncDot, html[data-station="gv1075"] #pairBar,
html[data-station="gv1075"] #hostPick, html[data-station="gv1075"] #hostMenu, html[data-station="gv1075"] #r1Bar, html[data-station="gv1075"] #b59Tease,
html[data-station="gv1075"] #morningFold, html[data-station="gv1075"] #ajToday, html[data-station="gv1075"] #whoModal, html[data-station="gv1075"] #syncModal,
html[data-station="gv1075"] #stModal, html[data-station="gv1075"] #gvModal, html[data-station="gv1075"] #guModal, html[data-station="gv1075"] #wcModal,
html[data-station="gv1075"] #wcDetail, html[data-station="gv1075"] #spModal, html[data-station="gv1075"] #cdModal, html[data-station="gv1075"] #jqPanel, html[data-station="gv1075"] #jqScrim, html[data-station="gv1075"] #jqPick,
html[data-station="gv1075"] #saveModal, html[data-station="gv1075"] #spEditBtn, html[data-station="gv1075"] #cdEditBtn, html[data-station="gv1075"] #stEditBtn,
html[data-station="gv1075"] #gdOpenBtn, html[data-station="gv1075"] #sugOpenBtn, html[data-station="gv1075"] #sugModal, html[data-station="gv1075"] #sugScrim, html[data-station="gv1075"] #gdModal, html[data-station="gv1075"] #gdScrim, html[data-station="gv1075"] #gvEditBtn, html[data-station="gv1075"] #guEditBtn, html[data-station="gv1075"] #wcEditBtn, html[data-station="gv1075"] #syncBtn,
html[data-station="gv1075"] .z93only, html[data-station="gv1075"] #tmrwBtn, html[data-station="gv1075"] .r1ptab, html[data-station="gv1075"] .workon, html[data-station="gv1075"] .flagbtn, html[data-station="gv1075"] .jqopen, html[data-station="gv1075"] .gvjqbtn{display:none!important}
html[data-station="gv1075"] .brand .gvmark{display:flex;flex-direction:column;align-items:flex-start;line-height:.95;color:var(--accent);font-weight:900;letter-spacing:.03em;font-size:.82em}
html[data-station="gv1075"] .brand .gvmark i{font-style:normal;color:var(--accent2);font-size:.9em;letter-spacing:.08em}
html[data-station="gv1075"] .brand .gvlogo{height:52px;width:auto;display:block;margin:-6px 0}
@media (max-width:520px){ html[data-station="gv1075"] .brand .gvlogo{height:38px;margin:-4px 0} html[data-station="gv1075"] .brand .gvmark{font-size:.62em} }
`;
(function hsApplyStation(){ if(HS_ST.id==='z93') return;
  try{ const de=document.documentElement; de.setAttribute('data-station', HS_ST.id);
    document.title=HS_ST.title;
    const mt=document.querySelector('meta[name="apple-mobile-web-app-title"]'); if(mt) mt.setAttribute('content', HS_ST.appTitle||HS_ST.short);
    const mn=document.querySelector('meta[name="application-name"]'); if(mn) mn.setAttribute('content', HS_ST.appTitle||HS_ST.short);
    const st=document.createElement('style'); st.id='stationCss';
    const c=HS_ST.colors||{}; st.textContent=':root{'+(c.accent?'--accent:'+c.accent+';':'')+(c.accent2?'--accent2:'+c.accent2+';':'')+'}'+HS_STATION_CSS.replace(/gv1075/g, HS_ST.id); document.head.append(st);
    const brand=document.querySelector('.brand'); const old=brand&&brand.querySelector('.blogo');
    if(brand && old){ let m;
      if(HS_ST.logo){ m=document.createElement('img'); m.className='gvlogo'; m.src=HS_ST.logo; m.alt=HS_ST.name; }
      else { m=document.createElement('span'); m.className='gvmark'; m.setAttribute('aria-label',HS_ST.name); (HS_ST.mark||[HS_ST.name]).forEach((t,i)=>{ const e=document.createElement(i?'i':'b'); e.textContent=t; m.append(e); }); }
      old.replaceWith(m); }
    const ic=HS_ST.iconBase?HS_ST.iconBase+'180.png':hsStationIcon(180); const tl=document.querySelector('link[rel="apple-touch-icon"]'); if(tl && ic) tl.setAttribute('href', ic);
    document.querySelectorAll('link[rel="icon"]').forEach(l=>l.remove());
    const i32=HS_ST.iconBase?HS_ST.iconBase+'192.png':hsStationIcon(64); if(i32){ const l=document.createElement('link'); l.rel='icon'; l.href=i32; if(HS_ST.iconBase) l.type='image/png'; document.head.append(l); }
    try{ const abs=u=>new URL(u,location.href).href; const start=abs('./?station='+HS_ST.id);
      const man={id:start, name:HS_ST.title, short_name:HS_ST.appTitle||HS_ST.short, start_url:start, scope:abs('./'), display:'standalone', orientation:'any', background_color:'#0b0d10', theme_color:'#0b0d10',
        icons:[192,512].map(n=>({src:HS_ST.iconBase?abs(HS_ST.iconBase+n+'.png'):hsStationIcon(n), sizes:n+'x'+n, type:'image/png', purpose:'any'})).filter(x=>x.src)};
      const ml=document.querySelector('link[rel="manifest"]'); if(ml) ml.remove();
      const nl=document.createElement('link'); nl.rel='manifest'; nl.href=URL.createObjectURL(new Blob([JSON.stringify(man)],{type:'application/manifest+json'})); document.head.append(nl);
    }catch(e){}
    if(HS_ST.hide && HS_ST.hide.studioLine){ const RX=/\(?231\)?[-. ]?929[-. ]?4487/g;   /* Z93's studio line, wherever a card prints it */
      const scrub=root=>{ try{ const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT); let n; while((n=w.nextNode())){ if(n.nodeValue.indexOf('929')>=0 && RX.test(n.nodeValue)){ RX.lastIndex=0; n.nodeValue=n.nodeValue.replace(RX,'[Good Vibes listener line 231-946-1075]'); } RX.lastIndex=0; } }catch(e){} };
      let tm=0; const mo=new MutationObserver(()=>{ if(!tm) tm=setTimeout(()=>{ tm=0; scrub(document.body); },20); }); mo.observe(document.body,{childList:true,subtree:true}); scrub(document.body); }
    const rsm=document.querySelector('#refreshBtn small'); if(rsm) rsm.textContent='Newest sheet, headlines, days';
    const sw=document.getElementById('stSwitchBtn'); if(sw && HS_ST.lineupNote){ const ln=document.createElement('div'); ln.className='dnote'; ln.id='stLineupNote'; ln.style.padding='6px 16px 10px'; ln.textContent=HS_ST.lineupNote; sw.after(ln); }
    if(sw){ sw.style.display=''; const t=sw.querySelector('.tx'); if(t) t.firstChild.textContent='Switch to the Z93 Hot Sheet'; }
  }catch(e){ console.warn('station', e); }
})();
const isHttp = /^https?:$/.test(location.protocol);
try{ const q=new URLSearchParams(location.search).get('hsNow'); if(q) window.__hsNow=q; }catch(e){}
function nowDate(){ return window.__hsNow ? new Date(window.__hsNow) : new Date(); }
const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MONS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

let state = { sheet:null, date:null, mode:'latest', source:'', tab:null, clips:[], clipsLoaded:false, clipsText:null };
let blobUrls = [];
let sheetIndex = null; // from sheets.json when hosted: {latest, dates:[{date,main,br,audio,files}]}
async function loadIndex(){
  if(!isHttp) return;
  try{ sheetIndex=await fetchJson('sheets.json'); LS.setItem('hs:index',JSON.stringify(sheetIndex)); }
  catch(e){ try{ sheetIndex=JSON.parse(LS.getItem('hs:index')||'null'); }catch(_){ sheetIndex=null; } }
  const dl=$('#dateList'); dl.innerHTML='';
  if(sheetIndex && sheetIndex.dates) for(const d of sheetIndex.dates){ const o=document.createElement('option'); o.value=d.date; dl.append(o); }
}
function indexEntry(date){ return sheetIndex && sheetIndex.dates ? sheetIndex.dates.find(d=>d.date===date) : undefined; }
function stepDate(from, dir){
  const list = sheetIndex && sheetIndex.dates ? sheetIndex.dates.map(d=>d.date).sort() : null;
  if(list && list.length){
    const next = dir>0 ? list.find(d=>d>from) : [...list].reverse().find(d=>d<from);
    if(next) return next;
    setStatus(dir>0?'That\'s the newest sheet.':'No older sheets online.', false); return null;
  }
  return shiftWeekday(from, dir);
}

/* ---------- small helpers ---------- */
function setStatus(msg, err){ const s=$('#status'); s.textContent=msg||''; s.className=msg?('show'+(err?' err':'')):''; }
function ymd(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function parseYmd(s){ const [y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d); }
function nice(s){ if(!s) return 'Latest'; const d=parseYmd(s); return DAYS[d.getDay()]+' '+MONS[d.getMonth()]+' '+d.getDate(); }
function shiftWeekday(s, dir){ const d=parseYmd(s); do{ d.setDate(d.getDate()+dir); }while(d.getDay()===0||d.getDay()===6); return ymd(d); }
function cleanText(t){
  if(t==null) return '';
  t=String(t);
  if(hsHides('studioLine')) t=t.replace(/\(?231\)?[-. ]?929[-. ]?4487/g,'[Good Vibes listener line 231-946-1075]');   /* v59r-goodvibes: Z93's studio line never shows in another station's view */
  t=t.replace(/<audio[\s\S]*?(<\/audio>|\/?>)/gi,'');      // embedded players handled separately
  t=t.replace(/<br\s*\/?>/gi,'\n');                         // -br variant
  t=t.replace(/<\/?[a-z][^>]*>/gi,'');                      // any other stray tags
  const ta=document.createElement('textarea'); ta.innerHTML=t; return ta.value; // decode entities
}
// text -> DOM with clickable links, line breaks preserved by CSS
function richText(el, text){
  const re=/(https?:\/\/[^\s<>"')]+)/g; let last=0, m;
  while((m=re.exec(text))){ studioText(el, text.slice(last,m.index));
    const a=document.createElement('a'); a.href=m[1]; a.textContent=m[1]; a.target='_blank'; a.rel='noopener'; el.append(a); last=m.index+m[1].length; }
  studioText(el, text.slice(last));
}
// plain text, but every studio-line number gets highlighted + tagged with its (unread) sponsor
function studioText(el, t){
  const re = (typeof studioRe==='function') ? studioRe() : null;
  if(!re){ el.append(t); return; }
  let last=0, m;
  while((m=re.exec(t))){ el.append(t.slice(last,m.index));
    const n=document.createElement('span'); n.className='studio'; n.textContent=m[0]; el.append(n);
    for(const sp of sponsorsFor('studio-line')){ if(isRead(sp.id)) continue;
      const b=document.createElement('button'); b.className='spinline'; b.textContent=(sp.icon||'⭐')+' '+(sp.short||sp.name); b.title=sp.read; b.onclick=()=>openRead(sp.id); el.append(b); }
    last=m.index+m[0].length; }
  el.append(t.slice(last));
}
// like richText, but marks numbered story headlines ("3) TITLE") and "━━ LOCAL ━━" dividers
function fbArtUrl(s){
  const m=String(s||'').match(/(?:\/workspace\/(?:z93|hot-sheet)\/fb\/|\bfb\/)(\d{4}-\d{2}-\d{2}\/[\w.-]+\.(?:png|jpe?g|webp))\b/i);
  return m ? hsMediaBase()+'fb/'+m[1].replace(/\\/g,'/') : '';
}
function appendFbArt(el, ln){
  const u=fbArtUrl(ln); if(!u) return false;
  const img=document.createElement('img'); img.className='fbart'; img.src=u; img.alt='Facebook graphic'; el.append(img);
  let cap=ln.replace(/^\s*(?:📷\s*)?MEDIA:\s*/i,'').replace(/\/workspace\/\S+\/fb\/\d{4}-\d{2}-\d{2}\/[\w.-]+\.(?:png|jpe?g|webp)/ig,'').replace(/\bfb\/\d{4}-\d{2}-\d{2}\/[\w.-]+\.(?:png|jpe?g|webp)/ig,'').replace(/^[\s(,–—-]+|[\s)]+$/g,'').trim();
  const c=document.createElement('div'); c.className='fbartcap'; c.textContent=cap?('📷 '+cap.replace(/^📷\s*/,'')):'📷 Facebook graphic'; el.append(c);
  return true;
}
function richLines(el, text){
  let blk=null;
  const dest=()=>blk||el;
  text.split('\n').forEach((ln,i,arr)=>{
    const h=ln.match(/^\s*(\d+)\)\s+\S/); const sub=ln.match(/^\s*━+\s*(.+?)\s*━+\s*$/);
    const isHead=!sub && (h || isStoryHead(ln, arr[i-1]));
    if(sub) blk=null;
    else if(isHead){ blk=document.createElement('div'); blk.className='storyblk'; el.append(blk); }
    const d=dest();
    if(appendFbArt(d, ln)){ /* image; do not print the box path */ }
    else if(h){ const sp=document.createElement('span'); sp.className='headline'; sp.dataset.story=h[1]; richText(sp, ln); d.append(sp); }
    else if(sub){ const sp=document.createElement('span'); sp.className='subhead'; sp.textContent=ln; el.append(sp); }
    else richText(d, ln);
    // v59p-audiobadge: badge stays inside this story's .storyblk; skip when a parent card will attachStoryAudio
    if(isHead && typeof storyClipFor==='function'){
      let j=i+1; const lines=[ln]; while(j<arr.length && arr[j].trim() && !isStoryHead(arr[j], arr[j-1]) && !/^\s*\d+\)\s/.test(arr[j])){ lines.push(arr[j]); j++; }
      const inCard=el.closest && el.closest('.ncard,.buzzcard,.bitcard,.r1card,.calfull');
      if(!inCard){ const m=storyClipFor(lines, (typeof it!=='undefined'?it:null)); if(m) d.append(' ', inlineClipBtn(m)); }
    }
    if(!sub && typeof airBtn==='function' && window.__airSec && (h || isStoryHead(ln, arr[i-1]))){ const t=ln.replace(/^\s*\d+\)\s*/,'').trim();
      let j=i+1; const body=[]; while(j<arr.length && arr[j].trim() && !isStoryHead(arr[j], arr[j-1]) && !/^\s*\d+\)\s/.test(arr[j])){ body.push(arr[j]); j++; }
      const it=storyItem(window.__airSec, t, window.__airN++); if(it) (window.__airUsed||(window.__airUsed=new Set())).add(it.id);
      if(normT(t)!==window.__airTitleN) d.append(' ', airBtn(it?'it:'+it.id:'h:'+window.__airSec+':'+fnv(t), tcase(t), window.__airSec, true, body.join('\n'))); }
    else if(!sub && !h && window.__airSec && typeof sheetItems==='function'){ const its=sheetItems(window.__airSec);
      if(its.length){ const nl=normT(ln.replace(/^[^A-Za-z0-9]+/,'')); const used=window.__airUsed||(window.__airUsed=new Set());
        const it=nl && its.find(x=>!used.has(x.id) && normT(x.title).length>=4 && (nl===normT(x.title) || nl.startsWith(normT(x.title)+' ') || (normT(x.title).startsWith(nl) && nl.length>=12)));
        if(it){ used.add(it.id); let j=i+1; const body=[ln.replace(/^[^A-Za-z0-9]+/,'')]; while(j<arr.length && /^\s*[•\-]/.test(arr[j])){ body.push(arr[j]); j++; }
          d.append(' ', airBtn('it:'+it.id, tcase(String(it.title).trim()), window.__airSec, true, body.join('\n'))); } } }
    if(i<arr.length-1) d.append('\n');
  });
}
function isStoryHead(ln, prev){ const t=String(ln||'').trim(); if(t.length<6 || /^[•➜━]/.test(t)) return false; if(prev!=null && String(prev).trim()) return false;
  const L=t.replace(/[^A-Za-z]/g,''); return L.length>=5 && L.replace(/[^A-Z]/g,'').length/L.length>=0.8; }
/* --- v46: article links, full descriptions, jokes on every story/bit card --- */
function firstHttpUrl(text){
  const m=String(text||'').match(/https?:\/\/[^\s<>"'\)\]]+/i);
  if(!m) return '';
  return m[0].replace(/[.,);:]+$/,'');
}
function sourceLineUrl(text){
  for(const ln of String(text||'').split(/\n/)){
    const s=ln.trim();
    const m=s.match(/^(?:SOURCE|Source|source)\s*[:\-–]\s*(.+)$/);
    if(!m) continue;
    return firstHttpUrl(m[1]) || (/^https?:\/\//i.test(m[1].trim()) ? m[1].trim() : '');
  }
  return firstHttpUrl(String(text||'').split(/\n/).filter(l=>/\bSOURCE\b/i.test(l)).join('\n'));
}
function hasArticleField(o){ return !!(o && Object.prototype.hasOwnProperty.call(o,'article_url')); }
function sectionCard(sec){ return (state.sheet && sec && state.sheet[sec]) || null; }
function jokeSecsSkip(){ return {mental:1, weather:1, fb:1}; }
function notesEntries(sec){
  const notes=cleanText(((sectionCard(sec)||{}).notes)||'');
  const out=[];
  notes.split(/\n/).forEach(ln=>{
    const raw=ln.trim(); if(!raw) return;
    const n=(raw.match(/^\s*(\d+)\)/)||raw.match(/^\s*(?:buzz|lifestyle|story|item)\s*(\d+)\s*:/i)||[])[1];
    out.push({raw, url:firstHttpUrl(raw), n:n?+n:null});
  });
  return out;
}
function notesMatch(sec, title, index, total){
  const ents=notesEntries(sec);
  if(!ents.length) return null;
  const nt=normT(title||'');
  const byTitle=ents.find(e=>{
    if(!nt) return false;
    const r=normT(e.raw);
    if(r.includes(nt) || (nt.length>=8 && r.includes(nt.slice(0,12)))) return true;
    const lab=(e.raw.match(/^\s*([^:]{2,40}):/)||[])[1];
    if(lab){ const nl=normT(lab); if(nl && (nt===nl || nt.startsWith(nl+' ') || nt.includes(' '+nl+' ') || nt.startsWith(nl)|| nl.startsWith(nt.split(' ')[0]||'xxxx'))) return true; }
    const words=nt.split(' ').filter(w=>w.length>3);
    return words.length>=2 && words.filter(w=>r.includes(w)).length>=2;
  });
  if(byTitle) return byTitle;
  const byN=ents.find(e=>e.n===index+1);
  if(byN) return byN;
  if(total===1 && ents.some(e=>e.url)) return ents.find(e=>e.url);
  return null;
}
function noLinkReason(it, sec, title, index, total){
  const keys=['no_link_reason','link_notes','link_note','noLink','reason'];
  for(const k of keys){ const v=it && typeof it[k]==='string' ? it[k].trim() : ''; if(v) return v; }
  if(it && typeof it.notes==='string' && it.notes.trim()) return it.notes.trim();
  const hit=notesMatch(sec, title, index, total);
  if(hit && hit.raw){
    return hit.raw.replace(/https?:\/\/\S+/ig,'').replace(/^\s*\d+\)\s*/,'').replace(/^\s*(?:buzz|lifestyle|story|item)\s*\d+\s*:\s*/i,'').replace(/\s+/g,' ').trim();
  }
  return '';
}
function storyArticle(opts){
  opts=opts||{};
  const it=opts.item||null, sec=opts.sec, title=opts.title||'', index=opts.index||0, total=opts.total||1;
  const card=opts.card || sectionCard(sec);
  const blob=[opts.text, title, (opts.lines||[]).join('\n')].filter(Boolean).join('\n');
  let url='', ttl='', explicit=false;
  if(hasArticleField(it)){ url=String(it.article_url||'').trim(); ttl=String(it.article_title||'').trim(); explicit=true; }
  else if(index===0 && hasArticleField(card)){ url=String(card.article_url||'').trim(); ttl=String(card.article_title||'').trim(); explicit=true; }
  else {
    url=firstHttpUrl(blob) || sourceLineUrl(blob) || '';
    if(!url){ const hit=notesMatch(sec, title, index, total); if(hit && hit.url) url=hit.url; }
  }
  if(!url) return {url:'', title:'', reason:noLinkReason(it, sec, title, index, total), explicit};
  if(typeof usableArticleUrl==='function') url=usableArticleUrl(url);
  if(!ttl){ try{ ttl=new URL(url).hostname.replace(/^www\./,''); }catch(e){ ttl=''; } }
  return {url, title:ttl, reason:'', explicit};
}
function collectJokes(it, card, index, text){
  const out=[];
  const add=s=>{ const t=String(s||'').replace(/^(?:😂+\s*)?(?:JOKES?\s*[:\-–]\s*)?/i,'').replace(/^😂+\s*/,'').trim(); if(t && !out.some(x=>normT(x)===normT(t))) out.push(t); };
  const from=v=>{ if(Array.isArray(v)) v.forEach(add); else if(typeof v==='string' && v.trim()) add(v); };
  if(it && it.jokes!=null) from(it.jokes);
  else if(index===0 && card && card.jokes!=null && !(it===null && Array.isArray(card.items) && card.items.length>1) && !(Array.isArray(card.items) && card.items.some(x=>x && x!==it && JSON.stringify(x.jokes)===JSON.stringify(card.jokes)))) from(card.jokes);
  String(text||'').split(/\n/).forEach(ln=>{
    const s=ln.trim();
    if(/^😂/.test(s) || /^JOKES?\b/i.test(s)) s.split(/\s+\/\s+/).forEach(add);   // the sheet text joins jokes with " / "; split so they match it.jokes
  });
  return out;
}
function stripJokeLines(text){
  const lines=String(text||'').split('\n'); const out=[]; let skip=false;
  for(const ln of lines){
    const s=ln.trim();
    if(/^(?:😂+\s*)?JOKES?\s*:/i.test(s) || /^😂\s*JOKES?\s*:/i.test(s)){ skip=true; continue; }
    if(/^😂/.test(s) || /^JOKES?\b/i.test(s)){ skip=true; continue; }
    if(skip){
      if(!s){ skip=false; continue; }
      if(/^[•\-–😂]/.test(s) || /^JOKES?\b/i.test(s)) continue;
      skip=false;
    }
    out.push(ln);
  }
  return out.join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
function articleRow(art){
  return null;
}
function linkifyCardTitle(card, art, fallbackTitle){
  if(!card || !art || !art.url) return;
  const head=card.querySelector('.headline, .buzzhd, .fbh, .nhd .tt');
  if(!head || head.querySelector('a.hdlink')) return;
  const pills=[...head.querySelectorAll(':scope > .npill')];
  let text='';
  for(const n of [...head.childNodes]){
    if(n.nodeType===3) text+=n.textContent;
    else if(n.nodeType===1 && n.classList && n.classList.contains('npill')) continue;
    else if(n.nodeType===1 && n.tagName==='A') text+=n.textContent.replace(/\s*↗\s*$/,'');
  }
  text=text.replace(/\s+/g,' ').trim() || fallbackTitle || '';
  if(!text) return;
  const a=h('a',{className:'hdlink', href:art.url, target:'_blank', rel:'noopener'});
  a.append(document.createTextNode(text));
  a.append(h('span',{className:'hdgo', 'aria-hidden':'true'}, '↗'));
  a.addEventListener('click', ev=>ev.stopPropagation());
  head.innerHTML='';
  head.append(a);
  pills.forEach(p=>head.append(p));
}
function jokesRow(jokes){
  if(!jokes || !jokes.length) return null;
  const row=h('div',{className:'jokeline', 'data-jokes':'1'}, h('b',{}, 'Jokes'), ': ');
  jokes.forEach((j,i)=>{ if(i) row.append(document.createTextNode(' · ')); row.append(document.createTextNode(j)); });
  return row;
}
const TOP_ROWS=[['take','Take'],['twist','Twist'],['who','Who'],['what','What'],['where','Where'],['when','When'],['why','Why']];
function topStoryBlock(card, it){
  if(!it || typeof it!=='object') return null;
  const str=v=>String(v==null?'':v).replace(/\s+/g,' ').trim();
  const kp=it.key_points;
  const kpList=Array.isArray(kp)?kp.map(x=>[ '', str(x) ]):(kp && typeof kp==='object'?Object.entries(kp).map(([k,v])=>[k, Array.isArray(v)?v.map(str).join('; '):str(v)]):[]);
  if(!str(it.summary) && !TOP_ROWS.some(r=>str(it[r[0]])) && !kpList.length) return null;
  let hay=' '+normT(card.textContent)+' ';
  const seen=t=>{ const n=normT(t); return !n || hay.indexOf(n)>=0; };
  const box=h('div',{className:'topstory', 'data-topstory':'1'}); let n=0;
  const take=t=>{ hay+=normT(t)+' '; n++; };
  if(str(it.summary) && !seen(it.summary)){ box.append(h('div',{className:'tsum'}, str(it.summary))); take(it.summary); }
  for(const [k,lab] of TOP_ROWS){ const v=str(it[k]); if(!v || seen(v)) continue; box.append(h('div',{className:'trow'}, h('b',{}, lab), ': ', v)); take(v); }
  const lis=kpList.filter(([k,v])=>v && !seen(v));
  if(lis.length){ const ul=h('ul',{className:'tkp'}); lis.forEach(([k,v])=>{ if(seen(v)) return; ul.append(h('li',{}, k?h('b',{}, k.replace(/^./,c=>c.toUpperCase())+': '):null, v)); take(v); }); if(ul.children.length) box.append(ul); }
  return n?box:null;
}
function appendArticleAndJokes(card, opts){
  opts=opts||{};
  const sec=opts.sec||'';
  const art=storyArticle(opts);
  if(typeof linkifyCardTitle==='function') linkifyCardTitle(card, art, opts.title);
  try{ const tb=topStoryBlock(card, opts.item); if(tb) card.append(tb); }catch(e){ console.warn('topStoryBlock', e); }
  if(!jokeSecsSkip()[sec]){
    const jk=jokesRow(opts.jokes || collectJokes(opts.item, opts.card||sectionCard(sec), opts.index||0, opts.text||(opts.lines||[]).join('\n')));
    if(jk) card.append(jk);
  }
  return art;
}
// "🚗 DRIVE TEASE: Windy with snow": what follows the title on the title's own line is part of the story, so it must be shown.
function bitHeadRest(line, title){
  const head=String(line||''), p=head.toLowerCase().indexOf(title.toLowerCase());
  const tidy=x=>{ const t=x.replace(/^["”’'](?=\s|$)/,'').replace(/^[\s:.,—–-]+/,'').trim(); return /[A-Za-z0-9]/.test(t.replace(/^\((?:[A-Z]+|\d{4})\)$/,''))?t:''; };   // a leftover year or quote mark says nothing
  if(p>=0) return tidy(head.slice(p+title.length));
  if(head.length>140 && /^\s*•/.test(head)) return head.trim();   // a whole bullet that only resembles the title is story text, not a heading
  const m=head.match(/^[^A-Za-z0-9]*[A-Z][A-Z0-9 '&/#-]{2,28}(?:\([^)]*\))?\s*:\s*(.+)$/u), rest=m?tidy(m[1]):'';   // the title is worded differently: keep the line unless it only says the headline again
  if(!rest || !/[a-z]{3}/.test(rest)) return '';
  const nt=normT(title); return normT(rest).split(' ').every(w=>w.length<4 || nt.includes(w)) ? '' : rest;
}
function parseBits(sec, txt){
  const text=cleanText(txt||'').trim();
  const its=(typeof sheetItems==='function'?sheetItems(sec):[])||[];
  // Find the line each story starts on. A line belongs to one story only, and the best match wins, so two stories never share one text.
  const rows=text.split('\n'), offs=[]; { let o=0; rows.forEach(r=>{ offs.push(o); o+=r.length+1; }); }
  const opens=rows.map((r,i)=>!!r.trim() && (i===0 || !rows[i-1].trim())), rowN=rows.map(r=>normT(r));
  const hits=its.map((it,i)=>({it, title:String(it.title||'').trim(), at:-1, row:-1, i})).filter(x=>x.title), pairs=[];
  hits.forEach(x=>{ const nt=normT(x.title), words=[...new Set(nt.split(' ').filter(w=>w.length>2&&!/^(?:the|and|for|are|was)$/.test(w)))], low=x.title.toLowerCase();
    rows.forEach((r,li)=>{ const L=rowN[li]; if(!L) return; const p=r.toLowerCase().indexOf(low), n=words.filter(w=>L.includes(w)).length; let sc=0;   // n: how many of the title's words are on this line
      if(p>=0) sc=200+(p<20?50:0); else if(nt && L.includes(nt)) sc=180;
      else if(/^\s*(?:😂|➜)/u.test(r)) return;   // a joke or a question is never where a story starts
      else if(nt.length>=8 && L.includes(nt.slice(0,12))) sc=100+n; else if(words.length>=2 && n>=2) sc=60*n/words.length;
      if(sc) pairs.push({x, li, sc:sc+(opens[li]?40:0)}); }); });
  const taken=new Set(); pairs.sort((a,b)=>b.sc-a.sc || a.x.i-b.x.i || a.li-b.li).forEach(({x,li})=>{ if(x.row>=0 || taken.has(li)) return; x.row=li; x.at=offs[li]; taken.add(li); });
  const found=hits.filter(x=>x.at>=0).sort((a,b)=>a.at-b.at || a.i-b.i);
  if(found.length){
    const lead=text.slice(0,found[0].at).split('\n').filter(l=>l.trim().length>60 && /[a-z]{3}/.test(l));   // story text above the first title
    const bits=found.map((h,i,arr)=>{
      const end=i+1<arr.length?arr[i+1].at:text.length;
      const lines=text.slice(h.at,end).trim().split('\n'), rest=bitHeadRest(lines[0], h.title);
      return {title:h.title, lines:(i===0&&sec!=='offcharts'?lead:[]).concat(rest?[rest]:[], lines.slice(1)), item:h.it, rest};
    });
    hits.filter(x=>x.at<0).forEach(h=>{
      const extra=[h.it.body||h.it.recap||h.it.desc||''].filter(Boolean);
      bits.push({title:h.title, lines:extra, item:h.it});
    });
    return bits;
  }
  if(sec==='events' && text){
    const lines=text.split('\n').map(s=>s.trim()).filter(Boolean);
    return lines.map((l,i)=>({title:l, lines:[], item:its[i]||null}));
  }
  const stories=[];
  if(typeof buzzParse==='function'){
    (buzzParse(text)||[]).forEach(p=> (p.stories||[]).forEach(s=>stories.push(s)));
  }
  if(stories.length){
    return stories.map((s,i)=>{
      const nt=normT(s.title);
      const it=its.find(x=>normT(x.title)===nt || nt.startsWith(normT(x.title)) || normT(x.title).startsWith(nt)) || (its.length===stories.length?its[i]:null);
      return {title:s.title, lines:s.lines||[], item:it||null};
    });
  }
  if(its.length && !text) return its.map(it=>({title:it.title||'', lines:[it.body||it.recap||it.desc||''].filter(Boolean), item:it}));
  if(text) return [{title:(its[0]&&its[0].title)||'', lines:text.split('\n'), item:its[0]||null}];
  return [];
}
function bitCard(opts){
  const sec=opts.sec||'', index=opts.index||0, total=opts.total||1;
  const item=opts.item||null;
  const rawLines=opts.lines||[];
  const rawText=rawLines.join('\n');
  const jokes=jokeSecsSkip()[sec]?[]:collectJokes(item, sectionCard(sec), index, rawText);
  const bodyTxt=stripJokeLines(rawText);
  const card=h('article',{className:'buzzcard bitcard', 'data-bit-sec':sec, 'data-bit-index':String(index)});
  if(opts.title) card.append(h('div',{className:'headline buzzhd'}, tcase(opts.title)));
  if(bodyTxt){ const body=h('div',{className:'buzzbody'}); richLines(body, bodyTxt); card.append(body); }
  appendArticleAndJokes(card, {sec, item, title:opts.title, lines:rawLines, text:rawText, index, total, jokes, card:sectionCard(sec)});
  const airId=item&&item.id ? 'it:'+item.id : 'h:'+sec+':'+fnv(opts.title||bodyTxt||String(index));
  if(item&&item.id && window.__airUsed) window.__airUsed.add(item.id);
  card.append(h('div',{className:'airsec'}, airBtn(airId, tcase(opts.title||'Bit'), sec, true, bodyTxt)));
  try{ if(typeof flagBtn==='function'){ const fid='fl:bit:'+sec+':'+index+':'+((item&&item.id)||(typeof storyHash==='function'?storyHash(opts.title||bodyTxt||String(index)):(opts.title||index))); const kind=sec==='events'?'event':'bit'; const tab=sec||''; card.setAttribute('data-flag-id', fid); if(typeof flagIs==='function'&&flagIs(fid)) card.classList.add('flagged'); card.append(h('div',{className:'skbar'}, flagBtn({id:fid, kind, title:opts.title||'Bit', tab, jump:{sel:'[data-flag-id="'+fid+'"]', tab}}))); } }catch(e){}
  if(typeof attachStoryAudio==='function') attachStoryAudio(card, item||{title:opts.title, lines:rawLines, body:bodyTxt, recap:bodyTxt});   // v59p-audiobadge
  return card;
}
/* Facebook drafts: one card per draft, with a button that copies the post and one that copies the first comment. Nothing is ever posted from here. */
function fbDrafts(txt){
  const out=[], intro=[]; const HEAD=/^\s*(?:POST\s+)?(?:\d\ufe0f?\u20e3|\d+[A-Z]?\s*(?:[:·—–(]|-\s))/i, COM=/^\W*FIRST COMMENT:\s*/i, MED=/^\W*MEDIA:/i, TAGS=/^\W*HASHTAGS:\s*/i, NOTE=/^\s*(?:📝|🚫|📸\s*Photo:|EMBARGO:)/iu;
  cleanText(txt||'').split(/\n[^\S\n]*\n/).forEach(b=>{
    const ls=b.split('\n').map(l=>l.trim()).filter(Boolean); if(!ls.length) return;
    let d=out[out.length-1];
    if(HEAD.test(ls[0]) || (ls.length>1 && ls.some(l=>COM.test(l)||MED.test(l)))){ d={title:ls.shift(), body:[], comment:'', media:[], notes:[]}; out.push(d); }
    else if(!d){ intro.push(...ls); return; }
    else if(d.body.length) d.body.push('');   // a post written in more than one paragraph
    ls.forEach(l=>{ if(COM.test(l)) d.comment=[d.comment,l.replace(COM,'')].filter(Boolean).join('\n'); else if(MED.test(l)) d.media.push(l); else if(TAGS.test(l)) d.body.push(l.replace(TAGS,'')); else if(NOTE.test(l)) d.notes.push(l); else d.body.push(l); });
  });
  out.forEach(d=>{ d.post=d.body.join('\n').trim(); });
  return {intro, drafts:out};
}
function fbCopyBtn(label, text, msg){
  const b=h('button',{type:'button', className:'fbcopy', on:{click:async()=>{ tapHaptic(); if(await b59Copy(text, msg)){ b.textContent='✓ Copied'; b.classList.add('did'); clearTimeout(b._t); b._t=setTimeout(()=>{ b.textContent=label; b.classList.remove('did'); },2500); } }}}, label);
  return b;
}
function fbDraftCard(d){
  const card=h('article',{className:'buzzcard fbdraftcard'}, h('div',{className:'headline buzzhd'}, d.title));
  d.notes.filter(l=>/🚫|EMBARGO/.test(l)).forEach(l=>card.append(h('div',{className:'fbnote stop'}, l)));
  if(d.post){ const t=h('div',{className:'buzzbody fbtext'}); richText(t, d.post); card.append(t, fbCopyBtn('Copy post', d.post, 'Post copied')); }
  if(d.comment){ const t=h('div',{className:'buzzbody fbtext'}); richText(t, d.comment); card.append(h('div',{className:'fblabel'}, 'First comment'), t, fbCopyBtn('Copy first comment', d.comment, 'First comment copied')); }
  d.media.forEach(l=>{ if(!appendFbArt(card, l)) card.append(h('div',{className:'fbartcap'}, l)); });
  d.notes.filter(l=>!/🚫|EMBARGO/.test(l)).forEach(l=>{ const n=h('div',{className:'fbnote'}); richText(n, l); card.append(n); });
  return card;
}
function renderFbDrafts(c, txt){
  const r=fbDrafts(txt); if(!r.drafts.length) return false;
  if(r.intro.length) c.append(h('p',{className:'hint'}, r.intro.join('\n')));
  r.drafts.forEach(d=>c.append(fbDraftCard(d)));
  return true;
}
function renderBitSec(c, sec, txt){
  if(sec==='fb' && renderFbDrafts(c, txt)) return;
  const bits=parseBits(sec, txt);
  if(!bits.length){ if(txt) richLines(c, txt); return; }
  bits.forEach((b,i)=> c.append(bitCard({sec, index:i, total:bits.length, title:b.title, lines:b.lines, item:b.item})));
}
function isBitSec(sec){ return /^(buzz|vibe|mood|lifestyle|officeschool|events|gta6|mental|cross|offcharts|verse|fb)$/.test(sec||''); }
function auditSheetLinks(){
  const secs=['vibe','mood','buzz','gta6','lifestyle','officeschool','mental','flash','cross','events'];
  const out={total:0, missing:0, cards:[]};
  secs.forEach(sec=>{
    const v=(state.sheet||{})[sec]; if(!v) return;
    let bits=[];
    if(sec==='flash'){
      const it=(sheetItems('flash')||[])[0]||null;
      bits=[{title:(it&&it.title)||v.song||v.title||'Flashback', lines:[cleanText(v.content||v.origin||'')], item:it, card:v}];
    } else bits=parseBits(sec, cleanText(v.content||''));
    bits.forEach((b,i)=>{
      const art=storyArticle({item:b.item, sec, title:b.title, lines:b.lines, text:(b.lines||[]).join('\n'), index:i, total:bits.length, card:v});
      out.total++;
      if(!art.url) out.missing++;
      out.cards.push({sec, title:b.title, url:art.url||'', reason:art.reason||''});
    });
  });
  return out;
}

function sheetDate(sheet){
  const u = sheet && sheet.weather && sheet.weather.updated;
  const m = u && String(u).match(/^(\d{4}-\d{2}-\d{2})/); return m?m[1]:null;
}
function isSection(v){ return v && typeof v==='object' && !Array.isArray(v) && ('content' in v || 'title' in v || 'audio' in v); }
function isClipKey(k,v){ return /^clip-/.test(k) || (v && typeof v.audio==='string'); }

/* ---------- clock ---------- */
function tick(){
  if(typeof etParts!=='function') return;
  try{ var p=etParts(); }catch(e){ return; }
  const [H,M]=String(p.hm||'00:00').split(':').map(Number);
  const ap=H>=12?'PM':'AM'; const h=H%12||12;
  const el=$('#clock'); if(el) el.textContent=h+':'+String(M).padStart(2,'0')+' '+ap;
  if(typeof renderShiftLabel==='function') renderShiftLabel();
  if(typeof expireViewOv==='function') expireViewOv();
  if(typeof renderShowTabs==='function') renderShowTabs();
  if(typeof renderBuildLabel==='function') renderBuildLabel();
  const nowv=(typeof viewProfile==='function'?viewProfile():'')+'|'+(typeof morningEnded==='function'&&morningEnded()?'m':'');
  if(window.__hsViewSig!=null && window.__hsViewSig!==nowv){
    if(typeof renderTabs==='function') renderTabs();
    if(typeof renderView==='function') renderView();
  }
  window.__hsViewSig=nowv;
  try{ if(typeof r1Paint==='function') r1Paint(); }catch(e){}
  try{ if(typeof renderGvClock==='function') renderGvClock(); }catch(e){}
}
setInterval(tick,1000*15);

/* +gvclock: Good Vibes daily feature clock. Times and copy are from wccw.fm only.
   days: 0=Sun .. 5=Fri. hm is 24h ET. No hm = no countdown; timeLabel is shown as written.
   untilHm (joke only) retires "Friday morning" after noon — not an on-air time. */
const GV_FEATURES=[
  {id:'tune-master', days:[1,2,3,4,5], hm:'07:40', title:'Tune Master / Guess the Tune', detail:'Name it in 5 seconds. Michigan Lottery scratchers.', who:'Charlie D'},
  {id:'trivia', days:[1,2,3,4,5], hm:'08:30', title:'Morning Trivia', detail:'2 free subs from Jimmy John\'s of Traverse City.', who:'Charlie D'},
  {id:'joke', days:[5], hm:'', timeLabel:'Friday morning', untilHm:'12:00', title:'Joke of the Week', detail:'Listener joke.', who:'Charlie D', submitUrl:'https://www.wccw.fm/jokearchive', submitMail:'Charlied@wccw.fm'},
  {id:'myth', days:[0,1,2,3,4,5,6], hm:'13:40', title:'Midday Myth Buster', detail:'Presented by Luhrs Landing (Torch Lake).', who:'', shift:"Dave's shift"},
  {id:'top5', days:[1,2,3,4,5], hm:'17:00', title:"The Vibe's Top 5", detail:'Chosen by Rich Nadeau.', who:'Rich Nadeau'},
  {id:'smooth', days:[0], hm:'', timeLabel:'Sunday', title:'Smooth Sailing Sundays', detail:'With Captain Cool. Presented by Knot and Swim To You.', who:'Captain Cool'}
];
const GV_FEAT_NOW_MIN=15;
function gvFeatHmNice(hm){ const [H,M]=String(hm||'00:00').split(':').map(Number); const ap=H>=12?'PM':'AM'; return (H%12||12)+':'+String(M).padStart(2,'0')+' '+ap; }
function gvFeatCd(mins){ if(!(mins>0)) return ''; if(mins<60) return 'in '+mins+' min'; const h=Math.floor(mins/60), m=mins%60; return m?('in '+h+'h '+m+'m'):('in '+h+'h'); }
function gvFeatToday(p){ p=p||etParts(); return GV_FEATURES.filter(it=>(it.days||[]).indexOf(p.dow)>=0); }
function gvFeatState(p){
  p=p||etParts();
  const now=typeof hmMin==='function'?hmMin(p.hm):0;
  const items=gvFeatToday(p).map(it=>Object.assign({},it));
  for(const it of items){
    if(it.hm){
      const start=hmMin(it.hm); const left=start-now;
      if(now>=start+GV_FEAT_NOW_MIN) it.kind='past';
      else if(now>=start) it.kind='now';
      else { it.kind='upcoming'; it.mins=left; }
    } else if(it.untilHm && now>=hmMin(it.untilHm)) it.kind='past';
    else it.kind='today';
  }
  const nxt=items.find(it=>it.kind==='upcoming'); if(nxt) nxt.kind='next';
  return items;
}
function gvFeatRow(it){
  const time=it.hm?gvFeatHmNice(it.hm):(it.timeLabel||'');
  const who=[it.who, it.shift].filter(Boolean).join(' · ');
  let status='';
  if(it.kind==='now') status='Up now';
  else if(it.kind==='next') status=gvFeatCd(it.mins)||'Next';
  else if(it.kind==='upcoming') status=gvFeatCd(it.mins);
  else if(it.kind==='past') status='Done';
  else if(it.kind==='today') status='Today';
  const det=h('div',{className:'gvf-detail'});
  if(it.detail) det.append(it.detail);
  if(it.submitUrl||it.submitMail){
    if(it.detail) det.append(' ');
    det.append('Submit at ');
    if(it.submitUrl){ const a=h('a',{href:it.submitUrl, target:'_blank', rel:'noopener'}, 'wccw.fm/jokearchive'); det.append(a); }
    if(it.submitUrl&&it.submitMail) det.append(' or ');
    if(it.submitMail){ det.append(h('a',{href:'mailto:'+it.submitMail}, it.submitMail)); }
    det.append('.');
  }
  const row=h('div',{className:'gvf'+(it.kind?(' '+it.kind):''), 'data-gvf':it.id, 'data-state':it.kind||''},
    h('div',{className:'gvf-time'}, time),
    h('div',{className:'gvf-main'},
      h('div',{className:'gvf-title'}, it.title),
      who?h('div',{className:'gvf-who'}, who):null,
      (it.detail||it.submitUrl)?det:null),
    h('div',{className:'gvf-status'}, status));
  return row;
}
function gvFeatFill(box, opts){
  if(!box) return;
  const p=etParts();
  const items=gvFeatState(p);
  const day=DAYS[p.dow]||'';
  box.innerHTML='';
  const hd=h('div',{className:'gvf-hd'},
    h('h2',{}, "⏰ Today's Features"),
    h('div',{className:'gvf-sub'}, day+(p.hm?' · '+gvFeatHmNice(p.hm):'')));
  box.append(hd);
  const list=h('div',{className:'gvf-list'});
  if(!items.length) list.append(h('div',{className:'gvf-empty'}, 'No features listed for '+day+'.'));
  else items.forEach(it=>list.append(gvFeatRow(it)));
  box.append(list);
  if(opts&&opts.wrapClass) box.classList.add(opts.wrapClass);
}
function renderGvClock(){
  const box=document.getElementById('gvClock'); if(!box) return;
  const on=typeof HS_ST!=='undefined' && HS_ST && HS_ST.id==='gv1075';
  if(!on){ box.hidden=true; box.innerHTML=''; return; }
  if(state&&state.tab==='gvclock'){ box.hidden=true; return; }
  box.hidden=false; gvFeatFill(box);
}
function renderGvClockView(view){
  if(!view) return;
  view.classList.remove('newsmode');
  const wrap=h('div',{className:'gvf-wrap'}); gvFeatFill(wrap); view.append(wrap);
}

/* ---------- font size ---------- */
let fs = Number(LS.getItem('hs:fs'))||0;
function applyFs(){ if(fs) document.documentElement.style.setProperty('--fs',fs+'px'); }
applyFs();
$('#fontUp').onclick=()=>{ fs=Math.min(34,(fs||parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs'))||20)+2); LS.setItem('hs:fs',fs); applyFs(); };
$('#fontDown').onclick=()=>{ fs=Math.max(14,(fs||parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs'))||20)-2); LS.setItem('hs:fs',fs); applyFs(); };

/* ---------- IndexedDB for audio blobs ---------- */
const idb = (() => {
  let p=null;
  function open(){ if(!('indexedDB' in window)) return Promise.reject('no idb');
    if(!p) p=new Promise((res,rej)=>{ const r=indexedDB.open('z93-hot-sheet',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('clips');
      r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); });
    return p; }
  function tx(mode, fn){ return open().then(db=>new Promise((res,rej)=>{ const t=db.transaction('clips',mode); const st=t.objectStore('clips');
    const out=fn(st); t.oncomplete=()=>res(out && out.result); t.onerror=()=>rej(t.error); })); }
  return {
    get:(k)=>tx('readonly',st=>st.get(k)).catch(()=>null),
    put:(k,v)=>tx('readwrite',st=>st.put(v,k)).catch(()=>null),
    prune:(keepDates)=>open().then(db=>new Promise(res=>{ const t=db.transaction('clips','readwrite'); const st=t.objectStore('clips');
      const r=st.openCursor(); r.onsuccess=()=>{ const c=r.result; if(!c) return; if(!keepDates.includes(String(c.key).split('|')[0])) c.delete(); c.continue(); };
      t.oncomplete=res; t.onerror=res; })).catch(()=>{})
  };
})();

function dataUriToBlob(uri){
  const m=String(uri).match(/^data:([^;,]+)?(;base64)?,(.*)$/s); if(!m) return null;
  const mime=m[1]||'audio/mpeg';
  if(m[2]){ const bin=atob(m[3]); const u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); return new Blob([u],{type:mime}); }
  return new Blob([decodeURIComponent(m[3])],{type:mime});
}
function clipsFromSheet(sheet){
  const out=[];
  for(const [k,v] of Object.entries(sheet||{})){
    if(!isSection(v)) continue;
    let src=v.audio;
    if(!src && typeof v.content==='string'){ const m=v.content.match(/<audio[^>]*\ssrc=["']([^"']+)["']/i); if(m) src=m[1]; }
    if(!src && typeof v.data==='string' && v.data) src='data:'+(v.mime||'audio/mpeg')+';base64,'+v.data;   // newer -audio.json files keep bare base64 in "data"
    if(src) out.push({key:k, title:v.title||k, notes:v.notes||'', src});
  }
  return out;
}
async function storeClips(date, sheet){
  const list=clipsFromSheet(sheet); const res=[];
  for(const c of list){
    let blob=null, url=c.src;
    if(/^data:/.test(c.src)){ blob=dataUriToBlob(c.src); url=null; }
    const rec={title:c.title, notes:c.notes, blob, url};
    if(date) await idb.put(date+'|'+c.key, rec);
    res.push(Object.assign({key:c.key},rec));
  }
  if(date){
    const clipsSec = sheet.clips && sheet.clips.content;
    await idb.put(date+'|__index', {keys:list.map(c=>c.key), clipsText: clipsSec||null});
    idb.prune(keepDatesFor(date));
  }
  return res;
}
function keepDatesFor(date){ // keep the newest few dates of audio only
  const ks=JSON.parse(LS.getItem('hs:audioDates')||'[]').filter(d=>d!==date); ks.unshift(date);
  const keep=ks.slice(0,3); LS.setItem('hs:audioDates',JSON.stringify(keep)); return keep;
}
/* True when every clip on the sheet is published as an MP3. The cards play those, so the 30-80 MB -audio.json would be a wasted download. */
function clipsPublished(date, sheet){
  const ie=indexEntry(date), files=(ie && ie.files)||[];
  const list=['clips','newsclips'].flatMap(k=>{ const c=sheet && sheet[k] && sheet[k].clips; return Array.isArray(c)?c:[]; });
  return list.length>0 && list.every(c=>c && files.includes(String(c.audio||c.file||'').split('/').pop()));
}
async function cachedClips(date){
  if(!date) return null;
  const idx=await idb.get(date+'|__index'); if(!idx) return null;
  const out=[]; for(const k of idx.keys){ const r=await idb.get(date+'|'+k); if(r) out.push(Object.assign({key:k},r)); }
  return {clips:out, clipsText:idx.clipsText};
}

/* ---------- loading sheets ---------- */
/* audio-host: station.json "audioBase" (an https URL ending in /) moves clips/, fb/ and -audio.json off this repo.
   Empty or missing = load them from this site, as before. The host must allow CORS (the app fetches clips as blobs). */
function hsMediaBase(){ let st=null; try{ st=r1Station(); }catch(e){ try{ st=JSON.parse(localStorage.getItem('hs:station')); }catch(_){ } }
  const b=String((st&&st.audioBase)||'').trim(); return /^https:\/\/[^\s"'<>]+$/.test(b) ? b.replace(/\/*$/,'/') : ''; }
function fileFor(date, variant){ return date ? ((variant==='audio'?hsMediaBase():'')+date+'-hot-sheet'+(variant?'-'+variant:'')+'.json') : 'latest-hot-sheet.json'; }
/* What each published file held when it was last read, so hsLiveCheck can tell what really changed. '' = asked for, never received. */
const hsSeen={}, hsLivePre=new Map();
function hsTextSig(t){ let a=5381; for(let i=0;i<t.length;i++) a=(a*33^t.charCodeAt(i))|0; return t.length+':'+a; }
async function fetchText(name){
  const ac=('AbortController' in window)?new AbortController():null; const to=ac?setTimeout(()=>ac.abort(),15000):0;
  let r; try{ r=await fetch(name+(name.includes('?')?'':'?t='+Date.now()),{cache:'no-store', signal:ac?ac.signal:undefined}); } finally{ clearTimeout(to); }
  if(!r.ok){ const e=new Error('HTTP '+r.status); e.status=r.status; throw e; }
  return r.text();
}
async function fetchJson(name){
  if(hsLivePre.has(name)){ const j=hsLivePre.get(name); hsLivePre.delete(name); return j; }   // hsLiveCheck just downloaded it
  if(!(name in hsSeen)) hsSeen[name]='';
  const t=await fetchText(name), j=JSON.parse(t); hsSeen[name]=hsTextSig(t); return j;
}
function cacheSheet(key, sheet){
  try{ LS.setItem('hs:sheet:'+(key||'latest'), JSON.stringify(sheet)); }catch(e){}
  const keys=(LS.__keys?LS.__keys():Object.keys(LS)).filter(k=>/^hs:sheet:\d{4}-/.test(k)).sort().reverse();
  keys.slice(10).forEach(k=>LS.removeItem(k)); // keep the last 10 days
}
function cachedSheet(date){ try{ const s=LS.getItem('hs:sheet:'+(date||'latest')); return s?JSON.parse(s):null; }catch(e){ return null; } }

async function load(date, opts={}){
  state.mode = date ? 'date' : 'latest';
  setStatus(isHttp?'Loading…':'');
  let sheet=null, src='', err=null;
  const known = date ? indexEntry(date) : true;
  if(isHttp && known!==undefined && !(known && known.main===false)){
    try{ sheet=await fetchJson(fileFor(date)); src='live'; }
    catch(e){ err=e; }
  } else if(isHttp && known===undefined){ err={status:404, message:'not published'}; }
  if(!sheet){
    const c=cachedSheet(date);
    if(c){ sheet=c; src='saved'; }
  }
  if(!sheet){
    showSheet(null, date);
    if(err && err.status===404 && date){
      const d=parseYmd(date).getDay();
      const hint = sheetIndex && sheetIndex.dates && sheetIndex.dates.length ? ' Sheets online: '+sheetIndex.dates.slice(-5).map(x=>nice(x.date)).join(', ')+'.' : '';
      setStatus('No sheet for '+nice(date)+'.'+((d===0||d===6)?' No show on weekends.':' Hot Sheet may not have written one yet.')+hint, true);
    } else if(!isHttp){
      setStatus('Opened straight from a file, so I can\'t fetch the sheet. Tap 📂 (or drag a file in) and pick latest-hot-sheet.json, and the -audio file too for clips.', true);
    } else {
      setStatus('Couldn\'t load the sheet ('+(err?err.message:'unknown')+') and nothing is saved for this day yet.', true);
    }
    return;
  }
  const d = date || sheetDate(sheet);
  if(src==='live'){ cacheSheet(date, sheet); if(!date && d) cacheSheet(d, sheet); }
  state.source=src;
  await showSheet(sheet, d);
  if(src==='saved') setStatus('Offline: showing the saved copy'+(d?' for '+nice(d):'')+'.', false);
  else setStatus('');
}

async function showSheet(sheet, date){
  hsDropPrivate(sheet);
  blobUrls.forEach(u=>URL.revokeObjectURL(u)); blobUrls=[];
  state.sheet=sheet; state.date=date||null; state.clips=[]; state.clipsLoaded=false; state.clipsText=null;
  renderSheetTag();
  if(date) $('#datePick').value=date;
  renderWeather();
  renderTicker();
  renderDays();
  refreshSponsorUI();
  if(sheet){
    const inline=clipsFromSheet(sheet);
    if(inline.length){ state.clips=await storeClips(date, sheet); state.clipsLoaded=true; }
    else { const c=await cachedClips(date); if(c && c.clips.length){ state.clips=c.clips; state.clipsLoaded=true; state.clipsText=c.clipsText; } }
  }
  renderTabs(); renderView();
  if(typeof hsPreloadToday==='function') hsPreloadToday();
  // auto-load the day's clips (no button tap needed) when the audio file is online
  if(sheet && date && isHttp && !state.clipsLoaded){
    if(clipsPublished(date, sheet)) idb.prune(keepDatesFor(date));   // still age out clips saved by older builds
    else { const ie=indexEntry(date); if(!ie || ie.audio) loadAudioVariant(); }
  }
}

async function loadAudioVariant(){
  const date=state.date;
  if(!isHttp){ $('#fileIn').click(); return; }
  if(!date){ setStatus('Need a date to find the audio file.', true); return; }
  setStatus('Loading clips (about 4–5 MB)…');
  try{
    const a=await fetchJson(fileFor(date,'audio'));
    state.clips=await storeClips(date, a); state.clipsLoaded=true;
    state.clipsText = a.clips && a.clips.content || null;
    setStatus(state.clips.length? '' : 'The audio file has no clips in it.', !state.clips.length);
  }catch(e){
    setStatus(e.status===404?'No audio file for '+nice(date)+'.':'Couldn\'t load clips: '+e.message, true);
  }
  renderTabs(); renderView();
  if(typeof hsPreloadToday==='function') hsPreloadToday();
}

/* ---------- sponsors (trigger-based reads, one read per sponsor per show) + countdowns ---------- */
const TZ='America/New_York';
let __etFmt=null;   /* v59v-fastpin: build the Intl formatter once; constructing it per call cost ~1 ms and ran thousands of times per render */
let __etMemo={k:-1,v:null};   /* v59v-fastpin: same-second calls share one result (fresh copy each time) */
function etParts(d=nowDate()){
  const __k=Math.floor(+d/1000); if(__etMemo.k===__k && __etMemo.v) return Object.assign({},__etMemo.v);
  const o={}; (__etFmt||(__etFmt=new Intl.DateTimeFormat('en-US',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',weekday:'short'})))
    .formatToParts(d).forEach(p=>o[p.type]=p.value);
  const __r={date:o.year+'-'+o.month+'-'+o.day, hm:(o.hour==='24'?'00':o.hour)+':'+o.minute, dow:DAYS.indexOf(o.weekday)};
  if(!isNaN(__k)) __etMemo={k:__k,v:__r}; return Object.assign({},__r);
}
const fmtTime=iso=>new Date(iso).toLocaleTimeString([], {hour:'numeric',minute:'2-digit',timeZone:TZ});
const fmtStamp=iso=>new Date(iso).toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:TZ})+' ET';
const uid=()=>Math.random().toString(36).slice(2,9);
const clone=o=>JSON.parse(JSON.stringify(o));
function lsGet(k,def){ try{ const v=JSON.parse(LS.getItem(k)); return v==null?def:v; }catch(e){ return def; } }
/* v59p-jonassync: never put the hs:gvWins blob, the hs:jonasQual blob, or hs:audioPins:<profileId> in the shared bin. Jonas qualifier slots/labels (names, phones, locks) and Jonas winners sync as jn:/jnd:/jns:/jnw: keys. Other giveaway winners stay on this device. */
const SYNC_KEYS=new Set(['hs:flags','hs:manualPlays','hs:caliQueue','hs:calSong','hs:bricks','hs:gotit','hs:readlog','hs:chase','hs:songLocks','hs:r1Skip','hs:spLocal','hs:cdLocal','hs:reads','hs:clipState','hs:stLocal','hs:linerUsed','hs:air','hs:saved','hs:holds','hs:gvLocal','hs:guLocal','hs:guMentions','hs:weekCal','hs:songPicks','hs:buzzRemix','hs:storyRemix','hs:moviePicks','hs:remix','hs:storyKeep','hs:tabByProfile','hs:openerDraft','hs:studioqRemix','hs:studioqPins','hs:studioqHits','hs:evState','hs:ajNotes']);   /* v59p-caliview */
function lsSet(k,v){ try{ LS.setItem(k,JSON.stringify(v)); }catch(e){} if(SYNC_KEYS.has(k) && window.__hsSyncSoon) window.__hsSyncSoon(); }
function h(tag, attrs={}, ...kids){ const e=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs||{})){ if(k==='on') Object.entries(v).forEach(([ev,fn])=>e.addEventListener(ev,fn)); else if(k in e && k!=='list') e[k]=v; else e.setAttribute(k,v); }
  kids.flat().forEach(c=>{ if(c!=null && c!==false) e.append(c); }); return e; }
const mk=h;   // alias for scopes that shadow h
// local edits are an overlay on the published defaults: {items:{id: object | null(=removed)}, settings:{}}
function mergeList(defs, ov){ const items=(ov&&ov.items)||{}; const out=[]; const seen=new Set();
  for(const d of defs||[]){ seen.add(d.id); if(items[d.id]===null) continue; out.push(Object.assign({}, d, items[d.id]||{})); }
  for(const [id,o] of Object.entries(items)) if(!seen.has(id) && o) out.push(Object.assign({id}, o));
  return out; }
function diffOverlay(defs, list){ const items={}; const by=Object.fromEntries((defs||[]).map(d=>[d.id,d]));
  for(const o of list){ const d=by[o.id]; if(!d || JSON.stringify(Object.assign({},d,o))!==JSON.stringify(d)) items[o.id]=o; }
  for(const d of defs||[]) if(!list.some(o=>o.id===d.id)) items[d.id]=null;
  return items; }
function download(name, obj){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,1)],{type:'application/json'}));
  a.download=name; document.body.append(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000); }
let importHandler=null;
$('#importIn').onchange=async e=>{ const f=e.target.files[0]; e.target.value=''; if(!f||!importHandler) return;
  try{ importHandler(JSON.parse(await f.text()), f.name); }catch(err){ alert('Could not read '+f.name+': '+err.message); } };

/* --- sponsor data --- */
const SP_BUILTIN={deadline:'09:00', showDays:[1,2,3,4,5], studioLine:'231-929-4487', sponsors:[
  {id:'forefront', name:'Forefront Credit Union', short:'Forefront', icon:'💳', read:"Whatever it is you're dreaming about starts with a question that's asked. Forefront.", triggers:['weather'], keywords:[], active:true, logo:''},
  {id:'tvc-airport', name:'Traverse City Airport (TVC)', short:'TVC Airport', icon:'✈️', read:'tvcairport.com studio line', triggers:['studio-line'], keywords:[], active:true, logo:''}]};
let spDefaults=lsGet('hs:spDefaults', SP_BUILTIN);
let spOv=lsGet('hs:spLocal', {items:{}, settings:{}});
let spLog=lsGet('hs:spLog', []);
let reads=lsGet('hs:reads', {});
async function loadSponsorDefaults(){
  refreshSponsorUI(); // paint from cached defaults right away; a slow network must not hold back the strip/banner
  if(isHttp){ try{ const j=await fetchJson('sponsors.json'); if(j && Array.isArray(j.sponsors)){ spDefaults=j; lsSet('hs:spDefaults', j); } }catch(e){} }
  refreshSponsorUI();
}
function spSettings(){ const d=spDefaults||{}; return Object.assign({deadline:'09:00', earlyAt:'07:00', showDays:[1,2,3,4,5], studioLine:((typeof r1St!=='undefined'&&r1St&&r1St.studioLine)||'231-929-4487'), offDays:null},
  ...[{deadline:d.deadline, earlyAt:d.earlyAt, showDays:d.showDays, studioLine:d.studioLine, offDays:d.offDays}].map(o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!=null))), ...[spOv.settings||{}].map(o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!=null)))); }
function allSponsors(){ if(hsHides('sponsors')) return []; return mergeList(spDefaults.sponsors, spOv); }
function activeSponsors(){ return allSponsors().filter(s=>s.active!==false && (typeof itemFitsNow!=='function' || itemFitsNow(s))); }
function sponsorsFor(trigger){ return activeSponsors().filter(s=>(s.triggers||[]).includes(trigger)); }
function studioRe(){ const d=String(spSettings().studioLine||'').replace(/\D/g,''); if(d.length!==10) return null;
  return new RegExp('\\(?'+d.slice(0,3)+'\\)?[-.\\s]?'+d.slice(3,6)+'[-.\\s]?'+d.slice(6)+'(?!\\d)','g'); }
const WEATHER_RE=/\b(weather|forecast|snow\w*|rain\w*|temps?|temperature|advisory|wind ?chill|sleet|storms?|sunny|cloudy)\b/i;
function logSp(what, note){ spLog.unshift({at:new Date().toISOString(), what, note:note||''}); spLog=spLog.slice(0,400); lsSet('hs:spLog', spLog); }
function ajVisible(s){ s=String(s==null?'':s); if(!s) return s;
  s=s.replace(/Truce\s*\+\s*Courtney\s*\+\s*Cali/g,'AJ + Courtney + Cali');
  s=s.replace(/Truce\s+and\s+Courtney\s+and\s+Cali/gi,'AJ, Courtney and Cali');
  s=s.replace(/Truce\s*\+\s*Courtney/g,'AJ + Courtney');
  s=s.replace(/Truce\s+and\s+Courtney/gi,'AJ and Courtney');
  s=s.replace(/\bTruce's\b/g,"AJ's");
  s=s.replace(/\bTruce\b/g,'AJ');
  return s; }   /* v59p-ajname: visible "Truce" always renders as AJ; ids stay truce */
function evIsJonas(it){ const id=String((it&&(it.seriesId||it.id))||''); return id.indexOf('gv-jonas-brothers')===0; }
function evAjOwner(raw, it){ const mapped=ajVisible(raw||''); if(evIsJonas(it)){ const n=mapped.replace(/\s+/g,' ').trim(); if(!n || n==='AJ + Courtney' || /^Truce/.test(String(raw||'').trim())) return 'AJ + Courtney + Cali'; } return mapped; }
const SHIFT_DEFAULTS=[{id:'truce',name:'AJ',start:'00:00',end:'10:00'},{id:'courtney',name:'Courtney',start:'10:00',end:'14:00'},{id:'callie',name:'Cali',start:'14:00',end:'19:00'}];
function normHm(v, fb){ const m=String(v==null||v===''?(fb||''):v).trim().match(/^(\d{1,2}):(\d{2})/); if(!m) return fb||'00:00';
  return String(Math.min(23,Math.max(0,+m[1]))).padStart(2,'0')+':'+m[2]; }
function hmMin(hm){ const [H,M]=normHm(hm,'00:00').split(':').map(Number); return H*60+M; }
function minHm(n){ n=Math.max(0,Math.min(24*60-1,n|0)); return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'); }
function defaultShifts(){
  const pub=(typeof stDefaults!=='undefined' && stDefaults && Array.isArray(stDefaults.shifts) && stDefaults.shifts.length)?stDefaults.shifts:((typeof r1St!=='undefined' && r1St && Array.isArray(r1St.shifts) && r1St.shifts.length)?r1St.shifts:SHIFT_DEFAULTS);
  const ov=(typeof stOv!=='undefined' && stOv && stOv.settings && Array.isArray(stOv.settings.shifts) && stOv.settings.shifts.length)?stOv.settings.shifts:null;
  const src=ov||pub;
  return src.map((s,i)=>({id:String(s.id||('shift-'+i)).replace(/[^a-z0-9_-]/gi,'')||('shift-'+i),
    name:(n=>{ n=String(n||'').trim(); if(String(s.id||'')==='callie' && /^callie$/i.test(n)) return 'Cali'; if(String(s.id||'')==='truce' && /^truce$/i.test(n)) return 'AJ'; return (typeof ajVisible==='function'?ajVisible(n):n); })(String(s.name||'Shift '+(i+1)).trim()||('Shift '+(i+1))),   // v59p-chunk2: display Cali; id stays callie. v59p-ajname: display AJ; id stays truce
    start:normHm(s.start, i?'': '00:00'), end:normHm(s.end, i?'19:00':'10:00')}))
    .map((s,i,a)=>{ if(!s.start) s.start=i?a[i-1].end:'00:00'; return s; })
    .sort((a,b)=>hmMin(a.start)-hmMin(b.start));
}
function weekdayShifts(p=etParts()){ return isShowDay(p)?defaultShifts():[]; }
function currentShift(p=etParts()){
  const list=weekdayShifts(p); if(!list.length) return null;
  for(const s of list){ if(p.hm>=s.start && p.hm<s.end) return Object.assign({ended:false},s); }
  const last=list[list.length-1];
  if(p.hm>=last.end) return Object.assign({ended:true}, last);
  if(p.hm<list[0].start) return Object.assign({ended:false}, list[0]);
  return null;
}
/* --- v44: per-profile buckets, clip archive, schedules, story remix, song battle, weekend movies --- */
function dateAdd(date, days){
  const [Y,M,D]=String(date).split('-').map(Number);
  const dt=new Date(Date.UTC(Y, (M||1)-1, (D||1)+days));
  return dt.getUTCFullYear()+'-'+String(dt.getUTCMonth()+1).padStart(2,'0')+'-'+String(dt.getUTCDate()).padStart(2,'0');
}
function dowFromDate(date){
  try{
    const w=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short'}).format(new Date(date+'T17:00:00Z'));
    return {Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6}[w];
  }catch(e){
    const [Y,M,D]=String(date).split('-').map(Number);
    return new Date(Y,(M||1)-1,D||1).getDay();
  }
}
function etPartsAt(date, hm){
  const [Y,M,D]=String(date).split('-').map(Number);
  return {date, hm:hm||'00:00', dow:dowFromDate(date), y:Y, m:M, d:D};
}
const SHOW_TABS=[{id:'truce',label:'AJ',cls:'tab-aj'},{id:'courtney',label:'Courtney',cls:'tab-courtney'},{id:'callie',label:'Cali',cls:'tab-cali'}];
function showTabLabel(id){ const t=SHOW_TABS.find(x=>x.id===id); return (t&&t.label)||id; }
function morningKeys(){ return ['vibe','mood','verse','cross','mental','flash']; }   // AJ-only: Mental Health Minute + Flashback leave Courtney's and Cali's slider   // AJ-only show cards (Daily Buzz becomes Trending Local Buzz off AJ's tab)
function morningEnded(p=etParts()){   // true when the viewed profile tab isn't AJ's: hide AJ-only cards from the slider
  const id=typeof viewProfile==='function'?viewProfile(p):'truce';
  return id!=='truce';
}
/* ---- v59: one-tap join links + device role -------------------------------------------------
   #join=HS1-<id>-<key>&me=<truce|courtney|callie|studio>   (fragment: never sent to any server / log)
   Runs before anything reads the profile. The key lands only in localStorage ('hs:sync'), never in the repo. */
var hsDevice='', hsJoinedByLink=false, hsLastLink='';
(function(){ try{
  const hs=String(location.hash||'');
  if(!HS_ST.hide.sync && /[#&]join=|[#&]me=/.test(hs)){   /* v59r-goodvibes: join links are ignored outside Z93 */
    hsLastLink=location.href;
    const q=new URLSearchParams(hs.replace(/^#/,''));
    const j=String(q.get('join')||'').trim().match(/^HS1-([A-Za-z0-9]+)-([a-f0-9]{16,})$/i);
    const me=String(q.get('me')||'').trim().toLowerCase();
    if(j){ hsJoinedByLink=true; let prev=null; try{ prev=JSON.parse(LS.getItem('hs:sync')||'null'); }catch(e){}
      const cfg={id:j[1], key:j[2].toLowerCase(), since:Date.now()};
      if(!prev || prev.id!==cfg.id || prev.key!==cfg.key){ LS.setItem('hs:sync', JSON.stringify(cfg)); LS.setItem('hs:joinPending','1'); LS.setItem('hs:pairedAt', new Date().toISOString()); LS.setItem('hs:whoDone','1'); }
    }
    if(['truce','courtney','callie','studio'].indexOf(me)>=0){ if(LS.getItem('hs:device')!==me){ LS.setItem('hs:device', me); LS.removeItem('hs:viewOv'); } }
    try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){ location.hash=''; }
  }
  hsDevice=LS.getItem('hs:device')||'';
}catch(e){} })();
function deviceRole(){ return hsDevice||''; }
function clockProfile(p=etParts()){   // the plain shift-clock host (AJ -> Courtney -> Cali)
  if(typeof isShowDay==='function' && !isShowDay(p)) return 'truce';
  const sh=currentShift(p);
  return (sh && sh.id) || 'truce';
}
function autoProfile(p=etParts()){
  const r=deviceRole();
  if(r==='truce'||r==='courtney'||r==='callie') return r;   // pinned device: always this person
  const c=clockProfile(p);
  if(r==='studio' && c==='callie') return 'courtney';        // studio PC: after 2 PM stay on the studio host, never Cali (not in the studio)
  return c;
}
function nextAutoChange(p=etParts()){
  const cur=clockProfile(p);   // overrides snap back at the next SHIFT boundary (pinned and studio devices too)
  for(let i=0;i<=10;i++){
    const date=i?dateAdd(p.date,i):p.date;
    const q0=etPartsAt(date,'12:00');
    const list=(typeof isShowDay==='function' && isShowDay(q0) && typeof defaultShifts==='function')?defaultShifts():[];
    const marks=['00:00'];
    for(const s of list){ if(s.start && !marks.includes(s.start)) marks.push(s.start); if(s.end && !marks.includes(s.end)) marks.push(s.end); }
    marks.sort();
    for(const hm of marks){
      if(i===0 && hm<=p.hm) continue;
      if(clockProfile(etPartsAt(date,hm))!==cur) return date+'T'+hm;
    }
  }
  return null;
}
let viewOv=null;
try{ viewOv=JSON.parse(LS.getItem('hs:viewOv')||'null'); }catch(e){ viewOv=null; }
function expireViewOv(p=etParts()){
  if(!viewOv || !viewOv.until) return;
  if((p.date+'T'+p.hm)>=viewOv.until){ viewOv=null; try{ LS.removeItem('hs:viewOv'); }catch(e){} }
}
function viewProfile(p=etParts()){ if(hsHides('hosts')) return 'truce';   /* v59r-goodvibes: no host tabs; the full slider */
  expireViewOv(p);
  if(viewOv && viewOv.id) return viewOv.id;
  return autoProfile(p);
}
function viewedShift(p=etParts()){
  const id=viewProfile(p);
  const list=typeof defaultShifts==='function'?defaultShifts():[];
  const s=list.find(x=>x.id===id);
  if(!s) return null;
  const ended=!!(typeof isShowDay==='function' && isShowDay(p) && p.hm>=s.end);
  return Object.assign({},s,{ended});
}
function setViewProfile(id){
  const p=etParts();
  expireViewOv(p);
  id=String(id||'truce');
  /* v59n: tapping AJ/Courtney/Cali only changes the view. Pinning the phone
     stays in Menu → Sync devices (or the first-run who dialog). A tab tap used
     to silently claim an unpinned phone for that host, which then routed Share
     saves to the wrong show. */
  if(id===autoProfile(p)){ viewOv=null; try{ LS.removeItem('hs:viewOv'); }catch(e){} }
  else { viewOv={id, until:nextAutoChange(p)}; try{ LS.setItem('hs:viewOv', JSON.stringify(viewOv)); }catch(e){} }
  window.__hsMorningPeek=false;
  if(typeof tabPrefRead==='function'){ const t=tabPrefRead(); if(t) state.tab=t; }
  if(typeof renderShowTabs==='function') renderShowTabs();
  if(typeof renderShiftLabel==='function') renderShiftLabel();
  if(typeof renderTabs==='function') renderTabs();
  if(typeof renderView==='function') renderView();
}
function renderShowTabs(){ if(hsHides('hosts')){ const n=document.getElementById('showTabs'); if(n) n.innerHTML=''; return; }
  const nav=document.getElementById('showTabs'); if(!nav) return;
  const cur=viewProfile();
  nav.innerHTML='';
  for(const t of SHOW_TABS){
    const b=document.createElement('button');
    b.type='button';
    b.className=t.cls+(t.id===cur?' on':'');
    b.setAttribute('data-profile', t.id);
    b.setAttribute('aria-current', t.id===cur?'true':'false');
    b.setAttribute('aria-label', t.label+(t.id===cur?' (viewing)':''));
    { const sp=document.createElement('span'); sp.className='tn'; sp.textContent=t.label; b.append(sp); }
    b.onclick=()=>{ if(typeof tapHaptic==='function') tapHaptic(); setViewProfile(t.id); };
    nav.append(b);
  }
  try{ b59TabsSet(false, false); }catch(e){ console.warn('b59 tabs', e); }   // v59p-chunk1: no tuck handle; bar always shown
}
function bindShowTabScrollFade(){
  if(window.__hsTabFadeBound) return;
  window.__hsTabFadeBound=true;
  let timer=null;
  const onScroll=()=>{
    const el=document.getElementById('showTabs'); if(!el) return;
    if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches){ el.classList.remove('is-scrolling'); return; }
    el.classList.add('is-scrolling');
    clearTimeout(timer);
    timer=setTimeout(()=>el.classList.remove('is-scrolling'), 420);
  };
  window.addEventListener('scroll', onScroll, {passive:true});
}
function renderMorningFold(){
  const el=document.getElementById('morningFold'); if(!el) return;
  if(!morningEnded()){ el.hidden=true; return; }
  const list=typeof sectionList==='function'?sectionList():[];
  const box=document.getElementById('morningFoldBtns'); if(!box){ el.hidden=true; return; }
  box.innerHTML='';
  let n=0;
  for(const key of morningKeys()){
    const item=list.find(x=>x.key===key);
    if(!item) continue;
    n++;
    const b=document.createElement('button');
    b.type='button';
    b.className='mornBtn'+(state.tab===key?' on':'');
    b.setAttribute('data-sec', key);
    b.textContent=(item.v && item.v.title)||key;
    b.onclick=()=>{ window.__hsMorningPeek=true; state.tab=key; if(typeof tabPrefSave==='function') tabPrefSave(key); else try{ LS.setItem('hs:tab',key); }catch(e){} if(typeof renderTabs==='function') renderTabs(); if(typeof renderView==='function') renderView(); };
    box.append(b);
  }
  el.hidden=!n;
}
function renderBuildLabel(){
  const build=(document.querySelector('meta[name=hs-build]')||{}).content||'';
  const hb=document.getElementById('hsBuild'); if(hb) hb.textContent=build;
  const bn=document.getElementById('buildNote'); if(bn && !bn.textContent) bn.textContent='Build '+build;
}
function profileId(p=etParts()){ return viewProfile(p); }
function profileBucket(p=etParts()){ const d=(p||etParts()).date; const id=profileId(p); return (!id || id==='truce') ? d : d+'#'+id; }
function tabPrefs(){ return lsGet('hs:tabByProfile', {}); }
function tabPrefSave(key){
  const o=tabPrefs(); o[(typeof profileId==='function'?profileId():null)||'truce']=key;
  lsSet('hs:tabByProfile', o);
  try{ LS.setItem('hs:tab', key); }catch(e){}
}
function tabPrefRead(){
  const o=tabPrefs();
  return o[(typeof profileId==='function'?profileId():null)||'truce'] || (typeof LS!=='undefined' && LS.getItem('hs:tab')) || '';
}
function onAirProfile(id){ return viewProfile()===id; }
function normItemDays(days){
  if(!Array.isArray(days)) return [];
  const map={sun:0,mon:1,tue:2,wed:3,thu:4,fri:5,sat:6};
  return days.map(d=>{ if(typeof d==='number' && d>=0 && d<=6) return d; const k=map[String(d).slice(0,3).toLowerCase()]; return k; }).filter(x=>x!=null);
}
function itemFitsNow(it, p=etParts()){
  if(!it) return false;
  const sh=currentShift(p);
  const shifts=Array.isArray(it.shifts)?it.shifts.filter(Boolean):[];
  if(shifts.length && (!sh || !shifts.includes(sh.id))) return false;
  const days=normItemDays(it.days);
  if(days.length && !days.includes(p.dow)) return false;
  return true;
}
var schedData=lsGet('hs:schedules', {segments:[]});
var moviesData=lsGet('hs:movies', null);
var moviePicks=lsGet('hs:moviePicks', {});
var storyRemix=lsGet('hs:storyRemix', {});
function shiftSegments(p=etParts(), sh=currentShift(p)){
  if(!sh || sh.ended) return [];
  const list=((schedData||{}).segments)||[];
  return list.filter(s=>s && s.shift===sh.id && itemFitsNow(Object.assign({shifts:[s.shift]}, s), p));
}
function renderShiftSched(p, sh){
  const el=document.getElementById('shiftSched'); if(!el) return;
  const segs=shiftSegments(p, sh);
  if(!sh || sh.ended || !segs.length){ el.hidden=true; el.innerHTML=''; return; }
  el.hidden=false; el.innerHTML='';
  for(const s of segs){
    el.append(h('div',{className:'sch','data-sched':s.id||''},
      s.time?h('div',{className:'scht'}, s.time):null,
      h('div',{className:'schn'}, s.title||''),
      s.presentedBy?h('div',{className:'schp'}, 'presented by '+s.presentedBy):null,
      s.note?h('div',{className:'schnote'}, s.note):null));
  }
}
async function loadSchedules(){
  if(isHttp){ try{ const j=await fetchJson('schedules.json'); if(j && Array.isArray(j.segments)){ schedData=j; lsSet('hs:schedules', j); } }catch(e){} }
  if(typeof renderShiftLabel==='function') renderShiftLabel();
}
async function loadMovies(){
  if(isHttp){ try{ const j=await fetchJson('movies.json'); if(j && (Array.isArray(j.top5)||Array.isArray(j.newReleases))){ moviesData=j; lsSet('hs:movies', j); } }catch(e){} }
  if(state.tab==='movies') rerender();
}
function clipToks(p){
  const toks=[];
  const file=String(p.file||(String(p.audio||'').match(/([\w.-]+\.(?:mp3|m4a|wav|aac|ogg))$/i)||[])[1]||'').toLowerCase();
  if(file) toks.push('file:'+file);
  if(p.id) toks.push('id:'+String(p.id).toLowerCase());
  return toks;
}
function clipFirstMap(){ return (sheetIndex && sheetIndex.clipFirst) || {}; }
function clipFirstDate(p){
  const map=clipFirstMap();
  let first=null;
  for(const t of clipToks(p)){ const d=map[t]; if(d && (!first || d<first)) first=d; }
  if(first) return first;
  const blob=String(p.id||'')+' '+String(p.audio||'')+' '+String(p.heldFrom||'');
  const ds=[...blob.matchAll(/(\d{4}-\d{2}-\d{2})/g)].map(x=>x[1]);
  if(ds.length) return ds.sort()[0];
  if(p.heldFrom) return p.heldFrom;
  return clipDate();
}
function holdDateOf(bucket){ return String(bucket||'').slice(0,10); }
function holdProfileOf(bucket){ const s=String(bucket||''); const i=s.indexOf('#'); return i>0?s.slice(i+1):'truce'; }
function holdBucket(date, p){ return (date||clipDate())+'#'+((typeof profileId==='function'&&profileId(p))||'truce'); }
function holdBucketsOn(date, p){ const id=(typeof profileId==='function'&&profileId(p))||'truce'; const list=[(date||clipDate())+'#'+id]; if(id==='truce' && list[0]!==date) list.push(date||clipDate()); return list; }
function holdMatches(p, id, o){ if(!p) return false; if(id && p.id===id) return true; const f=(o&&o.file)||''; return !!(f && p.file && f===p.file); }
function findHoldOrigin(p, today){
  if(!p) return null;
  today=today||clipDate();
  const cut=(typeof shiftWeekday==='function')?shiftWeekday(today,-1):new Date(new Date(today+'T12:00:00Z').getTime()-864e5).toISOString().slice(0,10); /* saves carry to the next show day only */
  const me=(typeof profileId==='function'&&profileId())||'truce';
  let found=null, foundBucket=null;
  for(const bucket of Object.keys(holds||{})){
    const d=holdDateOf(bucket); if(d>=today || d<cut) continue;
    if(holdProfileOf(bucket)!==me) continue;
    const recs=holds[bucket]||{};
    let id=null, o=null;
    if(p.id && recs[p.id]){ id=p.id; o=recs[p.id]; }
    else { const hit=Object.entries(recs).find(([hid,ho])=>holdMatches(p,hid,ho)); if(!hit) continue; id=hit[0]; o=hit[1]; }
    if(typeof airedSince==='function' && airedSince(d, id, today)) continue;
    if(!found || d>found){ found=d; foundBucket=bucket; }
  }
  if(found && p){ p.heldFrom=found; p.heldBucket=foundBucket; }
  return found;
}
function clipIsSavedHold(p){
  if(p && p.heldFrom && p.heldFrom<clipDate()){
    const me=(typeof profileId==='function'&&profileId())||'truce';
    if(p.heldBucket && holdProfileOf(p.heldBucket)!==me) return false;
    return true;
  }
  return !!findHoldOrigin(p);
}
function clipIsCarryover(p){
  if(typeof clipIsSavedHold==='function' && clipIsSavedHold(p)) return false;
  const first=clipFirstDate(p);
  return !!(first && first<clipDate());
}
function clipArchiveDate(p){ return (p && !clipIsSavedHold(p) && p.heldFrom) || clipFirstDate(p) || clipDate(); }

function sxDay(){ const d=profileBucket(); storyRemix[d]=storyRemix[d]||{}; return storyRemix[d]; }
function sxSave(){ const dates=[...new Set(Object.keys(storyRemix).map(k=>k.slice(0,10)))].sort().slice(-14);
  storyRemix=Object.fromEntries(Object.entries(storyRemix).filter(([k])=>dates.includes(k.slice(0,10))));
  lsSet('hs:storyRemix', storyRemix); }
function storyBench(kind){
  const out=[], seen=new Set();
  const add=(it, src)=>{
    if(!it) return;
    const title=String(it.title||it.headline||'').trim(); if(!title) return;
    const id=String(it.id||it.tid||it.link||it.url||('t:'+fnv(normT(title))));
    const k=id.toLowerCase()+'|'+normT(title); if(seen.has(k)) return; seen.add(k);
    out.push({id, title, source:it.source||it.src||src||'', link:it.link||it.url||'', recap:it.recap||it.desc||it.body||'', desc:it.desc||'', body:it.body||it.recap||'', take:it.take||'', bait:it.bait||'', kind:src||it.kind||'bench'});
  };
  const sh=state.sheet||{};
  if(kind==='lifestyle'){
    const sec=sh.lifestyle||{};
    (sec.localBench||sec.bench||[]).forEach(x=>add(x,'bench'));
    if(typeof poolFor==='function') poolFor('lifestyle').forEach(x=>add(x,'pool'));
    if(typeof newsData==='function'){ const d=newsData();
      (d.national||[]).forEach(g=>(g.items||[]).forEach(x=>add(x, x.src||'National')));
      (d.gossip||[]).forEach(g=>(g.items||[]).forEach(x=>add(x, x.src||'Entertainment')));
    }
  } else if(kind==='kuwc'){   // v59p-chunk2: Hollywood bench = unused Hollywood stories, the weekend box office chart, entertainment feeds
    const c=(sh.courtney && typeof sh.courtney==='object')?sh.courtney:{};
    const onSheet=new Set((Array.isArray(c.hollywood)?c.hollywood:[]).map(x=>normT(x.headline||x.title||'')));
    const add2=(x,src)=>{ if(!x) return; const t=x.headline||x.title||''; if(!t || onSheet.has(normT(t))) return; add({id:x.id, title:t, source:x.source||x.src||src, link:x.article_url||x.link||x.url||'', recap:x.summary||x.recap||x.desc||'', desc:x.desc||'', body:x.summary||x.body||'', take:x.take||''}, src); };
    [].concat(c.hollywoodBench||[], c.hollywood_bench||[], c.bench||[]).forEach(x=>add2(x,'Hollywood bench'));
    { const bo=(typeof mvSheetBoxOffice==='function')?mvSheetBoxOffice():null; if(bo) add2({id:'kuwc-box-office', title:bo.title||'Weekend Box Office', summary:cleanText(bo.content||''), article_url:bo.article_url||''}, 'Box office chart'); }
    if(typeof newsData==='function'){ const d=newsData(); (d.gossip||[]).forEach(g=>(g.items||[]).forEach(x=>add2(x, x.src||'Entertainment'))); }
  } else if(kind && kind.indexOf('news:')===0){
    const col=kind.slice(5);
    if(typeof newsData==='function'){ const d=newsData();
      (d[col]||[]).forEach(g=>(g.items||[]).forEach(x=>add(x, x.src||col)));
    }
  }
  return out;
}
function storyNext(kind, slot, orig){
  const taken=new Set();
  for(const [k,st] of Object.entries(sxDay())){ if(k!==slot && st && st.id) taken.add(String(st.id)); if(k!==slot && st && st.title) taken.add(normT(st.title)); }
  if(orig && orig.title) taken.add(normT(orig.title));
  if(orig && orig.id) taken.add(String(orig.id));
  const seen=new Set(((sxDay()[slot]||{}).seen)||[]);
  const list=storyBench(kind);
  const fresh=list.filter(it=>!taken.has(String(it.id)) && !taken.has(normT(it.title)) && !seen.has(String(it.id)));
  const rest=list.filter(it=>!taken.has(String(it.id)) && !taken.has(normT(it.title)));
  return fresh[0] || rest.find(it=>String(it.id)!==String((sxDay()[slot]||{}).id)) || null;
}
function storyRemixTo(kind, slot, pick){
  const prev=sxDay()[slot]||{seen:[]};
  const seen=[...new Set([...(prev.seen||[]), String(pick.id)])];
  sxDay()[slot]={id:String(pick.id), kind:pick.kind||'bench', title:pick.title||'', source:pick.source||'', link:pick.link||'', recap:pick.recap||'', desc:pick.desc||'', body:pick.body||'', take:pick.take||'', bait:pick.bait||'', seen};
  sxSave(); rerender(); toast('🔀 Remixed: '+tcase(pick.title||'story'), ()=>{ sxDay()[slot]={id:null, seen}; sxSave(); rerender(); });
}
function storyResolve(slot, orig){
  const st=sxDay()[slot];
  if(!st || !st.id) return Object.assign({}, orig, {kind:'sheet'});
  return Object.assign({}, orig, st, {kind:st.kind||'bench', remixed:true});
}

/* ================= pin / save stories (per profile, synced) ================= */
var storyKeep=lsGet('hs:storyKeep', {pins:{}, saves:{}});
if(!storyKeep || typeof storyKeep!=='object') storyKeep={pins:{}, saves:{}};
storyKeep.pins=storyKeep.pins||{}; storyKeep.saves=storyKeep.saves||{};
/* v59 stores: bricks (locked cards), Got it, read/use log. Buckets are 'date#profile'. */
var b59Bricks=lsGet('hs:bricks',{}), b59Got=lsGet('hs:gotit',{}), b59Log=lsGet('hs:readlog',{}), b59Chase=lsGet('hs:chase',{});
function storyKeepProf(){ return (typeof profileId==='function'&&profileId())||'truce'; }
function storyKeepSave(){ lsSet('hs:storyKeep', storyKeep); }
function storyHash(t){ t=String(t||''); let x=0x811c9dc5; for(let i=0;i<t.length;i++){ x^=t.charCodeAt(i); x=Math.imul(x,16777619)>>>0; } return x.toString(36); }
function storyNormTitle(t){
  return String(t||'').toLowerCase().replace(/&amp;/g,'&').replace(/^\s*\d+\)\s*/,'')
    .replace(/^\s*(update|breaking|developing|exclusive|watch|opinion)[:\-–—\s]+/i,'')
    .replace(/\s+[-–—|]\s+(cnn|bbc|reuters|ap|npr|fox(?:\s*\d+)?|nbc|abc|cbs|usa today|billboard|variety|rolling stone|pitchfork|tmz|people|deadline|hollywood reporter|espn|the athletic|associated press|washington post|new york times|nyt|wsj|wall street journal|nme|spin|consequence|vulture|forbes|bloomberg|axios|the hill|politico|usatoday|yahoo(?: news)?|google news|msn)\s*$/i,'')
    .replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
}
function storyCanonUrl(u){
  if(!u) return '';
  try{
    const url=new URL(String(u).trim());
    if(!/^https?:$/i.test(url.protocol)) return '';
    const host=url.hostname.toLowerCase().replace(/^www\./,'');
    if(/^(news\.google\.com|news\.yahoo\.com|msn\.com|apple\.news)$/.test(host) || /\.news\.google\.com$/.test(host)) return '';
    for(const k of [...url.searchParams.keys()]){ if(/^(utm_|fbclid$|gclid$|gclsrc$|dclid$|mc_|icid$|ocid$|cmpid$|ns_|ref$|referrer$|source$|smid$|igshid$|mkt_tok$|mc_cid$|mc_eid$|_hsenc$|_hsmi$)/i.test(k)) url.searchParams.delete(k); }
    url.searchParams.sort();
    const path=(url.pathname||'').replace(/\/+$/,'');
    const q=url.searchParams.toString();
    return host+path+(q?('?'+q):'');
  }catch(e){ return String(u||'').trim().toLowerCase().replace(/\/+$/,''); }
}
function usableArticleUrl(u){
  u=String(u||'').trim(); if(!u) return '';
  try{
    const url=new URL(u, location.href);
    const host=url.hostname.toLowerCase().replace(/^www\./,'');
    if(host==='news.google.com' || /\.news\.google\.com$/.test(host)){
      // /rss/articles/ is an RSS permalink: it does not redirect to the publisher and often hangs or blanks on phones
      if(/\/rss\/articles\//.test(url.pathname)) url.pathname=url.pathname.replace(/\/rss\/articles\//,'/articles/');
    }
    return url.toString();
  }catch(e){ return u; }
}
function storyUrlOf(it){ return storyCanonUrl(it&&(it.link||it.url||it.article_url||it.href)||''); }
function storyTitleOf(it){ return storyNormTitle(it&&(it.title||it.head||it.article_title||it.headline)||''); }
function storyKey(it){
  if(it && it._id) return String(it._id);
  const u=storyUrlOf(it), t=storyTitleOf(it);
  if(u) return 'k:u:'+storyHash(u);
  return 'k:t:'+storyHash(t||'');
}
function storyKeepIdLegacy(it){
  const norm=(typeof normT==='function')?normT:(x=>String(x||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim());
  const t=norm((it&&(it.title||it.head))||'');
  const u=String((it&&(it.link||it.url||it.article_url||it.tid))||'');
  const h=(typeof fnv==='function')?fnv:storyHash;
  return 'k:'+h(t+'|'+(u||t));
}
function storyKeepId(it){
  if(it && it._id) return String(it._id);
  return storyKey(it);
}
function storyKeepSnap(it, sec, col){
  it=it||{};
  return {title:it.title||'', desc:it.desc||'', lines:Array.isArray(it.lines)?it.lines.slice():[], link:it.link||it.url||it.article_url||'', src:it.src||it.source||'', at:it.at||null, article_url:it.article_url||it.link||'', article_title:it.article_title||it.title||'', recap:it.recap||it.body||'', tid:it.tid||'', col:col||it.col||'', sec:sec||it.sec||'news'};
}
function storyKeepIdsOf(it){
  const ids=[]; const add=x=>{ x=String(x||'').trim(); if(x && ids.indexOf(x)<0) ids.push(x); };
  if(!it) return ids;
  if(typeof it==='string'){ add(it); return ids; }
  add(it._keepId); add(it._id);
  if(it.id && String(it.id).indexOf('k:')===0) add(it.id);
  try{ add(storyKeepId(it)); }catch(e){}
  try{ if(typeof storyKeepIdLegacy==='function') add(storyKeepIdLegacy(it)); }catch(e){}
  return ids;
}
function storyPinAgeDays(rec){
  const t=Date.parse((rec&&rec.at)||(rec&&rec.snap&&rec.snap.at)||0);
  if(!t) return 999;
  const dayOf=ms=>{ try{ return new Date(ms).toLocaleDateString('en-CA',{timeZone:'America/New_York'}); }catch(e){ return new Date(ms).toISOString().slice(0,10); } };
  const a=dayOf(t), b=(typeof etParts==='function'&&etParts().date)||dayOf(Date.now());
  const A=Date.parse(a+'T00:00:00'), B=Date.parse(b+'T00:00:00');
  if(!isFinite(A)||!isFinite(B)) return 999;
  return Math.round((B-A)/864e5);
}
function storyPinStale(rec){ return storyPinAgeDays(rec)>3; }
function storyPruneStalePins(){
  let n=0;
  for(const p of Object.keys((storyKeep&&storyKeep.pins)||{})){
    const pins=storyKeep.pins[p]||{};
    for(const id of Object.keys(pins)){
      if(storyPinStale(pins[id])){ delete pins[id]; n++; }
    }
    if(!Object.keys(pins).length) delete storyKeep.pins[p];
  }
  if(n) try{ storyKeepSave(); }catch(e){}
  return n;
}
function storyPinRec(it, prof){
  const p=prof||storyKeepProf();
  const pins=(storyKeep.pins&&storyKeep.pins[p])||{};
  for(const id of storyKeepIdsOf(it)){ if(pins[id]) return pins[id]; }
  const probe=(it && typeof it==='object')?it:{};
  try{ return Object.values(pins).find(r=>typeof b59Same==='function' && b59Same(probe, r.snap||r))||null; }catch(e){ return null; }
}
function storyPinned(id, prof){
  if(id && typeof id==='object') return !!storyPinRec(id, prof);
  const p=prof||storyKeepProf();
  if(storyKeep.pins[p]&&storyKeep.pins[p][id]) return true;
  return false;
}
function storySavedRec(id, prof){ const p=prof||storyKeepProf(); return (storyKeep.saves[p]||{})[id]||null; }
/* v59v-fastpin: pin / save / flag update the tapped card at once and skip the full-view rebuild
   (rebuilding ~900 news cards took seconds on a phone). A rebuild, when still needed, runs after paint or when AJ pauses. */
function skIds(it){ const ids=new Set(); try{ storyKeepIdsOf(it).forEach(i=>ids.add(i)); }catch(e){} try{ ids.add(storyKeepId(it)); }catch(e){} if(it&&it._keepId) ids.add(it._keepId); try{ const r=storyPinRec(it); if(r) ids.add(r.id); }catch(e){} return ids; }
function skCards(it){ const ids=skIds(it); return [...document.querySelectorAll('[data-keep-id]')].filter(c=>ids.has(c.getAttribute('data-keep-id'))); }
function skPaint(btn, on, onTxt, offTxt, onTitle, offTitle){ if(!btn) return; btn.className=on?'on':''; btn.setAttribute('aria-pressed',String(!!on)); btn.title=on?onTitle:offTitle; btn.textContent=on?onTxt:offTxt; }
let skQuietT=0;
function skQuietRerender(ms){ clearTimeout(skQuietT); skQuietT=setTimeout(()=>{ if(document.querySelector('.ncard.open')){ skQuietRerender(ms); return; } try{ rerender(); }catch(e){} }, ms||1500); }
function skAfterPaint(fn){ requestAnimationFrame(()=>setTimeout(()=>{ try{ fn(); }catch(e){ console.warn('fastpin', e); } }, 0)); }
/* Returns true when the screen was fully handled in place. */
function skFast(kind, it, on){
  const cards=skCards(it); if(!cards.length) return false;
  let inNews=state.tab==='news', ok=true;
  cards.forEach(card=>{
    const bar=card.querySelector('.skbar'); const btn=bar&&bar.querySelector('[data-sk="'+kind+'"]');
    if(!btn){ ok=false; return; }
    if(kind==='pin'){ skPaint(btn,on,'📌 Pinned','📌 Pin','Unpin this story','Pin this story to the top of the section'); card.classList.toggle('pinned', !!on); }
    else { skPaint(btn,on,'📥 Saved','📥 Save','Remove from saved','Save this story into tomorrow, like a held clip'); }
    if(kind==='pin' && on){
      if(inNews && card.classList.contains('ncard')){
        const par=card.parentNode; if(!par){ ok=false; return; }
        const head=par.querySelector(':scope > .nsub'); const lastPin=[...par.querySelectorAll(':scope > .ncard.pinned')].filter(c=>c!==card).pop();
        const ref=lastPin||head; if(ref){ ref.after(card); card.hidden=false; } else ok=false;
      } else ok=false;
    }
  });
  if(kind==='pin' && !on && ok && inNews) skQuietRerender(1500);   /* unpinned card settles back into its natural spot once AJ pauses */
  return ok;
}
function pinStory(it, on, sec, col){
  const p=storyKeepProf();
  storyKeep.pins[p]=storyKeep.pins[p]||{};
  const rec=storyPinRec(it,p);
  const id=rec?rec.id:(it&&it._keepId)||(it&&it.id&&String(it.id).indexOf('k:')===0?it.id:storyKeepId(it));
  if(on===false || (on==null && rec)){
    const drop=new Set(storyKeepIdsOf(it));
    if(rec) drop.add(rec.id);
    try{ Object.values(storyKeep.pins[p]||{}).forEach(r=>{ if(r && (drop.has(r.id) || (typeof b59Same==='function' && b59Same(it||{}, r.snap||r)))) drop.add(r.id); }); }catch(e){}
    drop.forEach(k=>delete storyKeep.pins[p][k]);
    if(!Object.keys(storyKeep.pins[p]).length) delete storyKeep.pins[p];
    storyKeepSave(); toast('Unpinned'); if(!skFast('pin', it, false)) skAfterPaint(()=>{ if(typeof rerender==='function') rerender(); }); return false;
  }
  const snap=storyKeepSnap(it, sec, col); snap.id=id;
  storyKeep.pins[p][id]={id, sec:snap.sec, col:snap.col, at:new Date().toISOString(), snap};
  const ids=Object.keys(storyKeep.pins[p]); if(ids.length>40){ ids.slice(0,-40).forEach(k=>delete storyKeep.pins[p][k]); }
  storyKeepSave(); toast('📌 Pinned to the top'); const __fast=skFast('pin', it, true); skAfterPaint(()=>{ try{ b59LogAct(it, sec||'news', col||'', 'pin', true); }catch(e){} if(!__fast && typeof rerender==='function') rerender(); }); return true;
}
function saveStory(it, on, sec, col){
  const p=storyKeepProf(); const id=it.id&&String(it.id).indexOf('k:')===0?it.id:storyKeepId(it);
  storyKeep.saves[p]=storyKeep.saves[p]||{};
  if(on===false || (on==null && storyKeep.saves[p][id])){
    const rec=storyKeep.saves[p][id]; delete storyKeep.saves[p][id];
    if(rec && rec.savedId && typeof savedMap!=='undefined' && savedMap[rec.savedId] && savedMap[rec.savedId].src==='story'){ delete savedMap[rec.savedId]; if(typeof saveStore==='function') saveStore(); }
    if(!Object.keys(storyKeep.saves[p]).length) delete storyKeep.saves[p];
    storyKeepSave(); toast('Removed from saved'); if(!skFast('save', it, false)) skAfterPaint(()=>{ if(typeof rerender==='function') rerender(); }); return false;
  }
  const today=(typeof etParts==='function'?etParts().date:new Date().toISOString().slice(0,10));
  const appear=typeof dateAdd==='function'?dateAdd(today,1):today;
  const snap=storyKeepSnap(it, sec, col); snap.id=id;
  const sid='s'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  if(typeof savedMap!=='undefined'){
    savedMap[sid]={at:new Date().toISOString(), src:'story', profile:p, title:(typeof tcase==='function'?tcase(snap.title||''):snap.title)||'Saved story', url:snap.link||snap.article_url||'', note:'Saved from '+(typeof nice==='function'?nice(today):today), cat:(sec==='buzz'?'buzz':'news'), used:false, fromDate:today, appearOn:appear};
    if(typeof saveStore==='function') saveStore();
  }
  storyKeep.saves[p][id]={id, sec:snap.sec, col:snap.col, savedAt:new Date().toISOString(), fromDate:today, appearOn:appear, savedId:sid, snap};
  storyKeepSave(); toast('📥 Saved for tomorrow · also in the Saved tab', ()=>{ if(storyKeep.saves[p]&&storyKeep.saves[p][id]) saveStory(it,false,sec,col); }, 'save:'+id); const __fast=skFast('save', it, true); skAfterPaint(()=>{ try{ b59LogAct(it, sec||'news', col||'', 'save', true); }catch(e){} if(!__fast && typeof rerender==='function') rerender(); }); return true;
}
function storyKeepBar(it, sec, col){
  const id=storyKeepId(it);
  const pinRec=storyPinRec(it);
  const pinOn=!!pinRec;
  const sav=storySavedRec(id) || (pinRec && storySavedRec(pinRec.id));
  const bar=h('div',{className:'skbar'});
  bar.append(h('button',{type:'button', 'data-sk':'pin', className:pinOn?'on':'', 'aria-pressed':String(pinOn), title:pinOn?'Unpin this story':'Pin this story to the top of the section', on:{click:e=>{ e.preventDefault(); e.stopPropagation(); if(typeof tapHaptic==='function') tapHaptic(); pinStory(it, !storyPinRec(it), sec, col); }}}, pinOn?'📌 Pinned':'📌 Pin'));
  if(!hsHides('saveForShow')) bar.append(h('button',{type:'button', 'data-sk':'save', className:sav?'on':'', 'aria-pressed':String(!!sav), title:sav?'Remove from saved':'Save this story into tomorrow, like a held clip', on:{click:e=>{ e.preventDefault(); e.stopPropagation(); if(typeof tapHaptic==='function') tapHaptic(); saveStory(it, !(storySavedRec(id) || (storyPinRec(it) && storySavedRec(storyPinRec(it).id))), sec, col); }}}, sav?'📥 Saved':'📥 Save'));
  try{ b59Buttons(bar, it, sec, col); }catch(e){ console.warn('b59 buttons', e); }
  try{ if(!hsHides('flags') && typeof flagBtn==='function'){ const fid=(typeof storyKeepId==='function'?storyKeepId(it):'')||id; const kind=(sec==='buzz'?'buzz':(sec==='events'?'event':'news')); bar.append(flagBtn({id:fid, kind, title:it.title||it.head||'', tab:sec==='buzz'?'buzz':'news', col:col||'', jump:{keepId:fid, tab:sec==='buzz'?'buzz':'news', col:col||''}})); } }catch(e){}
  if(it.savedFrom) bar.append(h('span',{className:'stag-saved'}, 'Saved from '+(typeof nice==='function'?nice(it.savedFrom):it.savedFrom)));
  return bar;
}

/* v59p: per-host daily flags. Sync like pins (fl:profile:day:id). Reset each ET day.
   Store only public item id/title/kind/tab/jump — never listener names, phones, winners, or qualifier PII. */
var hsFlags=lsGet('hs:flags', {});
if(!hsFlags || typeof hsFlags!=='object' || Array.isArray(hsFlags)) hsFlags={};
function flagProf(){ return (typeof profileId==='function'&&profileId())||'truce'; }
function flagDay(){ return (typeof etParts==='function'&&etParts().date)||''; }
function flagSave(){ try{ flagPrune(true); }catch(e){} lsSet('hs:flags', hsFlags); }
function flagSafeTitle(s){
  s=String(s||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  s=s.replace(/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g,'').replace(/\s+/g,' ').trim();
  return s.slice(0,140);
}
function flagKindLabel(k){ return ({news:'News',weather:'Weather',giveaway:'Giveaway',contest:'Contest',bit:'Bit',event:'Event',interview:'Interview',countdown:'Countdown',buzz:'Daily Buzz'})[k]||'Flagged'; }
function flagBucket(prof){ const p=prof||flagProf(); hsFlags[p]=hsFlags[p]||{}; return hsFlags[p]; }
function flagDayMap(prof, day){ const b=flagBucket(prof); const d=day||flagDay(); b[d]=b[d]||{}; return b[d]; }
function flagPrune(silent){
  const today=flagDay(); let n=0;
  for(const p of Object.keys(hsFlags||{})){
    const b=hsFlags[p]; if(!b || typeof b!=='object'){ delete hsFlags[p]; n++; continue; }
    for(const d of Object.keys(b)){ if(d!==today){ delete b[d]; n++; } }
    if(!Object.keys(b).length) delete hsFlags[p];
  }
  if(n && !silent) try{ lsSet('hs:flags', hsFlags); }catch(e){}
  return n;
}
function flagList(prof){
  flagPrune(true);
  const m=flagDayMap(prof);
  return Object.values(m).filter(r=>r && r.id && r.day===flagDay()).sort((a,b)=>(a.n||0)-(b.n||0) || String(a.at||'').localeCompare(String(b.at||'')));
}
function flagShouldShowVibe(prof){ try{ return flagList(prof).length>0; }catch(e){ return false; } }
function flagIs(id, prof){ if(!id) return false; const m=flagDayMap(prof); return !!(m[id] || (typeof id==='object' && m[id.id])); }
function flagRec(id, prof){ const m=flagDayMap(prof); return m[id]||null; }
function flagEnsureVibe(list){
  if(!flagShouldShowVibe()) return list;
  if((list||[]).some(x=>x.key==='vibe')) return list;
  const vibe={key:'vibe', v:{title:'🧭 Vibe Check', category:"What we're working on", content:'', virtual:true}};
  const out=(list||[]).slice();
  const i=out.findIndex(x=>x.key==='news');
  out.splice(i>=0?i+1:0, 0, vibe);
  return out;
}
function flagSpecOf(spec){
  spec=spec||{};
  const kind=spec.kind||'bit';
  const title=flagSafeTitle(spec.title||'');
  const id=String(spec.id||('fl:'+kind+':'+((typeof storyHash==='function'?storyHash(title):title)||'x')));
  return {
    id, kind, title, tab:spec.tab||'', col:spec.col||'',
    jump:spec.jump&&typeof spec.jump==='object'?{keepId:spec.jump.keepId||'', sel:spec.jump.sel||'', tab:spec.jump.tab||spec.tab||'', col:spec.jump.col||spec.col||''}:{},
    day:flagDay(), at:spec.at||new Date().toISOString(), n:spec.n||0, by:spec.by||((typeof deviceRole==='function'&&deviceRole())||'')   // v59p-chunk2: who filed it
  };
}
function flagToggle(spec, on){
  const rec=flagSpecOf(spec);
  const m=flagDayMap();
  const has=!!m[rec.id];
  if(on===false || (on==null && has)){
    delete m[rec.id];
    if(!Object.keys(m).length){ const b=flagBucket(); delete b[flagDay()]; }
    flagSave(); flagPaint(rec.id,false); if(typeof toast==='function') toast('Unflagged'); flagRefresh(true); return false;
  }
  if(!has){ const used=Object.values(m).map(x=>x.n||0); rec.n=(used.length?Math.max.apply(null,used):0)+1; rec.at=new Date().toISOString(); }
  else { rec.n=m[rec.id].n; rec.at=m[rec.id].at; }
  m[rec.id]=rec; flagSave(); flagPaint(rec.id,true); if(typeof toast==='function') toast('🚩 Flagged · Vibe Check'); flagRefresh(true); skAfterPaint(()=>{ try{ if(typeof ajNoteAdd==='function' && !has) ajNoteAdd('flag', rec.title, rec.id, rec.tab||''); }catch(e){} }); return true;
}
/* v59v-fastpin: flip every visible flag button for this id in place */
let __flagPainted=false;
function flagPaint(id, on){
  __flagPainted=false;
  document.querySelectorAll('.flagbtn[data-flag-id]').forEach(b=>{ if(b.getAttribute('data-flag-id')!==id) return; __flagPainted=true;
    const mini=b.classList.contains('flagmini'); b.classList.toggle('on',!!on); b.setAttribute('aria-pressed',String(!!on));
    b.title=on?'Unflag — remove from What we\'re working on':'Flag for What we\'re working on (Vibe Check)';
    { const al=b.getAttribute('aria-label')||''; b.setAttribute('aria-label', on?al.replace(/^Flag /,'Unflag ').replace(/ for Vibe Check$/,''):al.replace(/^Unflag /,'Flag ')+(/ for Vibe Check$/.test(al)?'':' for Vibe Check')); }
    b.textContent=mini?'🚩':(on?'🚩 Flagged':'🚩 Flag'); });
}
function flagRefresh(fast){
  if(fast===true && __flagPainted && state.tab!=='vibe'){
    /* the tapped button is already updated: refresh the small panels and tab bar after paint, skip the full rebuild */
    skAfterPaint(()=>{
      try{ if(typeof renderCountdowns==='function') renderCountdowns(); }catch(e){}
      try{ if(typeof renderWeather==='function') renderWeather(); }catch(e){}
      try{ if(typeof renderWeekCal==='function') renderWeekCal(); }catch(e){}
      try{ if(typeof renderReadStrip==='function') renderReadStrip(); }catch(e){}
      try{ if(typeof renderTabs==='function') renderTabs(); }catch(e){}
    });
    return;
  }
  if(fast===true && __flagPainted===false){ skAfterPaint(()=>flagRefresh()); return; }
  try{ if(typeof renderCountdowns==='function') renderCountdowns(); }catch(e){}
  try{ if(typeof renderWeather==='function') renderWeather(); }catch(e){}
  try{ if(typeof renderWeekCal==='function') renderWeekCal(); }catch(e){}
  try{ if(typeof renderReadStrip==='function') renderReadStrip(); }catch(e){}
  try{ if(typeof renderTabs==='function') renderTabs(); }catch(e){}
  try{ if(typeof rerender==='function') rerender(); else if(typeof renderView==='function') renderView(); }catch(e){}
}
function flagBtn(spec){
  const rec=flagSpecOf(spec);
  const on=flagIs(rec.id);
  const mini=!!(spec&&spec.mini);   /* v59p-weekcal: icon-only flag next to a calendar time */
  const label=on?'Unflag '+(rec.title||rec.kind):'Flag '+(rec.title||rec.kind)+' for Vibe Check';
  return h('button',{type:'button', className:'flagbtn'+(mini?' flagmini':'')+(on?' on':''), 'data-flag-id':rec.id, 'aria-pressed':String(on), 'aria-label':label, title:on?'Unflag — remove from What we\'re working on':'Flag for What we\'re working on (Vibe Check)', on:{click:e=>{ e.preventDefault(); e.stopPropagation(); if(typeof tapHaptic==='function') tapHaptic(); flagToggle(rec); }}}, mini?'🚩':(on?'🚩 Flagged':'🚩 Flag'));
}
function flagRevealTop(){
  try{
    if(document.body.classList.contains('flown') && typeof applyFly==='function'){
      flown=false; try{ LS.setItem('hs:flown','0'); }catch(e){} applyFly();
    }
  }catch(e){}
}
function flagJump(rec){
  rec=rec||{};
  const jump=rec.jump||{};
  const tab=jump.tab||rec.tab||'';
  const sel=jump.sel|| (jump.keepId ? ('[data-keep-id="'+String(jump.keepId).replace(/"/g,'')+'"]') : (rec.id?('[data-flag-id="'+String(rec.id).replace(/"/g,'')+'"]'):''));
  const go=()=>{
    let el=null;
    try{ if(sel) el=document.querySelector(sel); }catch(e){}
    if(!el && rec.id) el=document.querySelector('[data-flag-id="'+CSS.escape(rec.id)+'"]');
    if(el){ el.classList.add('flagflash'); el.scrollIntoView({block:'center', behavior:'smooth'}); setTimeout(()=>{ try{ el.classList.remove('flagflash'); }catch(e){} }, 2200); }
    else if(typeof toast==='function') toast('Flagged item is not on this screen right now');
  };
  if(rec.kind==='weather' && window.__hsChunk1){ __hsChunk1.openWx(); setTimeout(go, 80); return; }
  if(tab==='_weather' || rec.kind==='interview' || rec.kind==='countdown'){ flagRevealTop(); setTimeout(go, 80); return; }
  if(tab==='_weekcal' || rec.kind==='event' && jump.tab==='_weekcal'){ flagRevealTop(); if(jump.wcid && typeof openWeekCalDetail==='function'){ const it=(typeof weekCalCollect==='function'?weekCalCollect():[]).find(x=>x.id===jump.wcid); if(it){ openWeekCalDetail(it); return; } } setTimeout(go, 80); return; }
  if(tab && typeof window.__hsTest==='object' && __hsTest.openTab){ __hsTest.openTab(tab); if(window.__nl) __nl.asked(tab); }
  else if(tab && typeof renderTabs==='function'){ state.tab=tab; if(typeof tabPrefSave==='function') tabPrefSave(tab); renderTabs(); if(typeof renderView==='function') renderView(); }
  if((rec.kind==='news' || tab==='news') && jump.col && typeof showNewsCol==='function') try{ showNewsCol(jump.col, false); }catch(e){}
  setTimeout(go, 220);
}
function hsWhoName(r){ r=String(r||''); return r==='studio'?'Studio PC':(r==='unpinned'||!r)?'an unpinned device':(typeof showTabLabel==='function'?showTabLabel(r):r); }
function flagListAll(){ flagPrune(true); const out=[]; const d=flagDay();
  for(const p of Object.keys(hsFlags||{})){ const m=(hsFlags[p]||{})[d]||{}; for(const r of Object.values(m)) if(r && r.id && r.day===d) out.push(Object.assign({}, r, {_bucket:p})); }
  return out.sort((a,b)=>String(a.at||'').localeCompare(String(b.at||''))); }
function hsAllHosts(){ return ((typeof profileId==='function'&&profileId())||'truce')==='callie'; }   // v59p-chunk2: Cali's view shows every host's flags + saves
function renderWorkOn(){
  if(hsAllHosts()) return renderWorkOnAll();
  const list=flagList();
  const box=h('div',{className:'workon', id:'workOn'});
  box.append(h('h3',{}, "What we're working on"));
  if(!list.length){ box.append(h('p',{className:'woempty'}, 'Nothing flagged yet. Tap 🚩 Flag on a story, bit, giveaway, event, weather, or interview chip.')); return box; }
  const ol=h('ol',{});
  list.forEach((rec,i)=>{
    const jump=h('button',{type:'button', className:'wojump', on:{click:()=>{ if(typeof tapHaptic==='function') tapHaptic(); flagJump(rec); }}},
      h('span',{className:'woord'}, String(i+1)+'.'), ' '+(rec.title||flagKindLabel(rec.kind)),
      h('span',{className:'wokind'}, flagKindLabel(rec.kind)));
    const un=h('button',{type:'button', className:'wounflag', 'aria-label':'Unflag '+(rec.title||''), title:'Unflag', on:{click:()=>{ if(typeof tapHaptic==='function') tapHaptic(); flagToggle(rec, false); }}}, '✕');
    ol.append(h('li',{'data-flag-id':rec.id}, jump, un));
  });
  box.append(ol);
  return box;
}
function renderWorkOnAll(){
  const list=flagListAll();
  const box=h('div',{className:'workon', id:'workOn'});
  box.append(h('h3',{}, "What we're working on · every host"));
  if(!list.length){ box.append(h('p',{className:'woempty'}, 'Nothing flagged yet by AJ, Courtney or Cali today.')); return box; }
  const ol=h('ol',{});
  list.forEach((rec,i)=>{ const who=hsWhoName(rec.by||rec._bucket); const forWho=rec._bucket!=='callie'?' · '+showTabLabel(rec._bucket)+"'s show":'';
    const jump=h('button',{type:'button', className:'wojump', on:{click:()=>{ if(typeof tapHaptic==='function') tapHaptic(); flagJump(rec); }}},
      h('span',{className:'woord'}, String(i+1)+'.'), ' '+(rec.title||flagKindLabel(rec.kind)),
      h('span',{className:'wokind'}, flagKindLabel(rec.kind)), h('span',{className:'wowho'}, ' 🚩 '+who+forWho));
    const un=h('button',{type:'button', className:'wounflag', 'aria-label':'Unflag '+(rec.title||''), title:'Unflag', on:{click:()=>{ if(typeof tapHaptic==='function') tapHaptic();
      const m=(hsFlags[rec._bucket]||{})[flagDay()]; if(m){ delete m[rec.id]; if(!Object.keys(m).length) delete hsFlags[rec._bucket][flagDay()]; } flagSave(); flagRefresh(); if(typeof toast==='function') toast('Unflagged'); if(typeof rerender==='function') rerender(); }}}, '✕');
    ol.append(h('li',{'data-flag-id':rec.id, 'data-flag-by':rec.by||rec._bucket}, jump, un)); });
  box.append(ol); return box; }

/* Same story from two places: identical headline, or nearly all of the shorter one's words (scores count) inside the longer one. */
var STORY_STOP=new Set('a an the and or of to in on at for with from by as is are was be after over its his her their this that new'.split(' '));
function storyWords(t){ return new Set(normT(String(t||'').replace(/['’]s\b/g,'')).split(' ').filter(w=>w && !(STORY_STOP && STORY_STOP.has(w)))); }
function sameStory(a, b){ if(normT(a)===normT(b)) return !!normT(a); const A=storyWords(a), B=storyWords(b); const [S,G]=A.size<=B.size?[A,B]:[B,A];
  if(S.size<4) return false; let n=0; S.forEach(w=>{ if(G.has(w)) n++; }); return n/S.size>=0.8 || (n>=5 && n/S.size>=0.55); }
/* Two cards for one story: matching headlines, or the same blurb under two headlines */
function sameItem(a, b){ if(sameStory(a.title,b.title)) return true; const x=normT(b59CleanDesc(a.desc)).slice(0,120); return x.length>60 && x===normT(b59CleanDesc(b.desc)).slice(0,120); }
/* Keep each story once. The sheet's version wins because it has the on-air copy; otherwise the first (highest ranked) stays. */
function storyDedupe(list, kept){ const out=[];
  for(const it of list){ if((kept||[]).some(k=>sameItem(k,it))) continue;
    const i=out.findIndex(o=>sameItem(o,it)); if(i<0){ out.push(it); continue; }
    const a=out[i], win=!(a.lines&&a.lines.length) && it.lines&&it.lines.length ? it : a, lose=win===a?it:a;
    out[i]=Object.assign({}, win, {hot:a.hot||it.hot, pinned:a.pinned||it.pinned, savedFrom:a.savedFrom||it.savedFrom, collapsed:(a.collapsed||0)+(lose.collapsed||0)+1}); }
  return out; }
function newsItemsWithKeep(colId, groups){
  try{ storyPruneStalePins(); }catch(e){}
  const p=storyKeepProf(); const today=(typeof etParts==='function'?etParts().date:''); const date=b59Date('news');
  const have=new Set();
  const shownOk=it=>!b59IsBrick(it,date);   // v59m: Got it stays in the list (gray + sunk); never deleted
  const markHave=it=>{ storyKeepIdsOf(it).forEach(id=>have.add(id)); };
  const pinList=Object.values((storyKeep.pins[p]||{})).filter(x=>(x.sec||'news')==='news' && (!x.col || x.col===colId) && !storyPinStale(x));
  const saveList=Object.values((storyKeep.saves[p]||{})).filter(x=>(x.sec||'news')==='news' && (!x.col || x.col===colId) && x.appearOn===today);
  const pack=(rec, flags)=>{ const it=Object.assign({}, rec.snap||rec, flags); if(!it.title && rec.snap) Object.assign(it, rec.snap); it._keepId=rec.id; return it; };
  const pins=[], saves=[];
  for(const rec of pinList){ const it=pack(rec,{pinned:true, savedFrom:(saveList.find(s=>s.id===rec.id)||{}).fromDate||null, pick:false, _keep:true}); markHave(it); have.add(rec.id); if(shownOk(it)) pins.push(it); }
  for(const rec of saveList){ if(have.has(rec.id) || storyKeepIdsOf(rec.snap||rec).some(id=>have.has(id))) continue; const it=pack(rec,{pinned:false, savedFrom:rec.fromDate, pick:false, _keep:true}); markHave(it); if(shownOk(it)) saves.push(it); }
  const flow=[];
  for(const g of (groups||[])){
    const items=[];
    for(const it of (g.items||[])){
      const ids=storyKeepIdsOf(it); if(ids.some(id=>have.has(id))) continue; ids.forEach(id=>have.add(id));
      if(b59Suppressed(it) || !shownOk(it)) continue;      // suppress list (curation.json) and bricks (re-inserted below)
      const pin=!!storyPinRec(it,p); const sav=storySavedRec(storyKeepId(it),p);
      items.push(Object.assign({}, it, {pinned:pin, savedFrom:(sav&&sav.appearOn===today)?sav.fromDate:null}));
    }
    flow.push(...b59Learn(items, colId));
  }
  const markClip=it=>{ try{ if(it && it._clip===undefined && typeof storyClipFor==='function') it._clip=storyClipFor(it)||null; }catch(e){ it._clip=null; } return it && it._clip; };
  const once=storyDedupe(flow, pins.concat(saves));
  const hotF=once.filter(x=>x.hot), topicF=once.filter(x=>!x.hot && b59PinTopic(x)), rest=once.filter(x=>!x.hot && !b59PinTopic(x));
  const raw=[].concat(hotF, pins, topicF, rest, saves);
  const clip=[], mid=[], got=[];
  const seen=new Set();
  const keyOf=it=>storyKeepIdsOf(it)[0]||normT(it&&it.title||'');
  for(const it of raw){
    const k=keyOf(it); if(k && seen.has(k)) continue; if(k) seen.add(k);
    if(b59IsGot(it,date)) got.push(it);
    else if(markClip(it)) clip.push(it);
    else mid.push(it);
  }
  // v59m: clip-matched stories sort to the top (after user pins/saves). Hot-but-clipless items no longer bury them.
  const list=[].concat(
    mid.filter(x=>x.pinned||x._keep),
    clip,
    mid.filter(x=>x.hot && !x.pinned && !x._keep),
    mid.filter(x=>!(x.hot||x.pinned||x._keep)),
    got
  );
  const bricks=Object.values(b59Bricks[b59Bk(date)]||{}).filter(r=>(r.sec||'news')==='news' && (!r.col || r.col===colId)).sort((a,b)=>((a.pos<0?1e9:a.pos)-(b.pos<0?1e9:b.pos)) || a.at-b.at);
  for(const r of bricks){ const sn=r.snap||{}; const it=Object.assign({}, sn, {title:sn.title||r.title, src:sn.src, sources:sn.srcs||[], votes:sn.votes||0, tags:sn.tags||[], artists:sn.artists||[], top:!!sn.top, tag:sn.tag||'', pick:false, live:false, _brick:true, _keepId:r.id});
    const at=r.pos<0?0:Math.min(r.pos, list.length); list.splice(at,0,it); }
  return list;
}

/* ================= v59: bricks (lock), "Got it", read marks, learned order. Keyed by date#profile + stable item id.
   Stored in localStorage and synced per item by the existing sync (last write wins per key). ================= */
function b59Prof(){ return (typeof profileId==='function'&&profileId())||'truce'; }
function b59Date(kind){ const t=etParts().date; return (kind==='news'||kind==='song') ? t : ((state&&state.date)||t); }
function b59Bk(date, prof){ return date+'#'+(prof||b59Prof()); }
function b59Name(p){ return p==='truce'?'AJ':(typeof showTabLabel==='function'?showTabLabel(p):p); }
function b59Persist(){ b59Bricks=pruneByDate(b59Bricks,14); b59Got=pruneByDate(b59Got,14); b59Log=pruneByDate(b59Log,14);
  lsSet('hs:bricks', b59Bricks); lsSet('hs:gotit', b59Got); lsSet('hs:readlog', b59Log); }
function b59Rec(store, date, id, prof){ const b=store[b59Bk(date,prof)]; return (b&&b[id])||null; }
function b59Put(store, date, id, rec, prof){ const k=b59Bk(date,prof); store[k]=store[k]||{}; store[k][id]=rec; }
function b59Del(store, date, id, prof){ const k=b59Bk(date,prof); if(store[k]){ delete store[k][id]; if(!Object.keys(store[k]).length) delete store[k]; } }
/* loose match: same canonical key/URL, same tid, normalized title, or high token similarity */
function b59Same(a, b){ if(!a||!b) return false; if(a.id&&a.id===b.id) return true;
  if(a._id && b._id && a._id===b._id) return true;
  if(a.tid && b.tid && String(a.tid)===String(b.tid)) return true;
  const la=storyCanonUrl(a.link||a.url||a.article_url||''), lb=storyCanonUrl(b.link||b.url||b.article_url||'');
  if(la && la===lb) return true;
  const TA=storyNormTitle(a.title||a.article_title||a.head||''), TB=storyNormTitle(b.title||b.article_title||b.head||'');
  if(TA && TA===TB) return true;
  const tok=s=>new Set(String(s||'').split(' ').filter(w=>w.length>2));
  const A=tok(TA), B=tok(TB);
  if(A.size<2||B.size<2) return false;
  let n=0; A.forEach(w=>{ if(B.has(w)) n++; });
  const union=A.size+B.size-n, j=union?n/union:0, contain=n/Math.min(A.size,B.size);
  return j>=0.62 || contain>=0.85; }
function b59Lookup(store, date, it, prof){
  const bk=store[b59Bk(date,prof)]; if(!bk||!it) return null;
  const id=storyKeepId(it); if(bk[id]) return bk[id];
  const legacy=(typeof storyKeepIdLegacy==='function')?storyKeepIdLegacy(it):'';
  if(legacy && bk[legacy]) return bk[legacy];
  const probe={id, title:it.title||it.head||it.article_title, tid:it.tid, link:it.link||it.url||it.article_url, url:it.url, article_url:it.article_url};
  return Object.values(bk).find(r=>b59Same(probe, r.snap||r))||null;
}
function b59SearchDates(date){
  const a=date||b59Date('news'), b=b59Date('news'), c=b59Date('sheet');
  return [...new Set([a,b,c].filter(Boolean))];
}
function b59Info(it, sec, col){ const sn=storyKeepSnap(it, sec, col); sn.id=storyKeepId(it);
  sn.votes=it.votes||0; sn.tags=it.tags||[]; sn.artists=it.artists||[]; sn.top=!!it.top; sn.tag=it.tag||''; sn.srcs=(it.sources||[]).slice(0,6); return sn; }
function b59BrickOf(id, date, sec){ return b59Rec(b59Bricks, date||b59Date('news'), id); }
function b59GotOf(id, date){ return b59Rec(b59Got, date||b59Date('news'), id); }
function b59IsBrick(it, date){ for(const d of b59SearchDates(date)){ const r=b59Lookup(b59Bricks,d,it); if(r) return r; } return null; }
function b59IsGot(it, date){ for(const d of b59SearchDates(date)){ const r=b59Lookup(b59Got,d,it); if(r) return r; } return null; }
/* --- read / use / got-it log, one record per item, drives read marks and learning --- */
function b59LogAct(it, sec, col, act, on, date){ if(!it||!it.title) return; const d=date||b59Date(sec==='news'?'news':'sheet'); const id=storyKeepId(it); const key=id+'~'+act;
  if(on===false){ if(b59Rec(b59Log,d,key)){ b59Del(b59Log,d,key); b59Persist(); } return; }
  b59Put(b59Log,d,key,{id, act, title:String(it.title).slice(0,200), src:it.src||it.source||'', sec:sec||'news', col:col||'', tag:it.tag||'', tags:(it.tags||[]).slice(0,4), t:Date.now()}); b59Persist(); }
function b59ReadBy(it, sec){ const d=b59Date(sec==='news'?'news':'sheet'); const id=storyKeepId(it); const me=b59Prof(); const by={};
  const probe={id,title:it.title,tid:it.tid,link:it.link};
  for(const [bk,items] of Object.entries(b59Log)){ const m=bk.split('#'); if(m[0]!==d || (m[1]||'truce')===me) continue;
    for(const r of Object.values(items)){ if(r.act!=='read' && r.act!=='use') continue; if(r.id!==id && !b59Same(probe,{id:r.id,title:r.title})) continue;
      const p=m[1]||'truce'; const cur=by[p]; if(!cur || (r.act==='use') || r.t>cur.t) by[p]={prof:p, act:r.act==='use'?'used':(cur&&cur.act==='used'?'used':'read'), t:Math.max(r.t,(cur&&cur.t)||0)}; } }
  return Object.values(by); }
/* --- learned preferences: small, never hides anything --- */
var b59LearnCache=null, b59LearnSig='';
function b59Weights(prof){ let cnt=0,last=0; for(const x of Object.values(b59Log)) for(const r of Object.values(x)){ cnt++; if((r.t||0)>last) last=r.t; }
  const sig=prof+'|'+cnt+'|'+last; if(b59LearnCache && b59LearnSig===sig) return b59LearnCache;
  const W={}; const today=etParts().date; const add=(k,v)=>{ if(k) W[k]=(W[k]||0)+v; }; const A={read:2,use:3,pin:2,save:2,gotit:-0.3,tap:1,crap:-4};
  for(const [bk,items] of Object.entries(b59Log)){ const m=bk.split('#'); if((m[1]||'truce')!==prof) continue;
    const dec=Math.pow(0.9,Math.max(0,(Date.parse(m[0])-0)/864e5 ? (Date.parse(today)-Date.parse(m[0]))/864e5 : 0));
    for(const r of Object.values(items)){ const s=(A[r.act]||0)*dec; if(!s) continue;
      add('src:'+normT(r.src), s); add('cat:'+(r.tag||r.col||r.sec), s); (r.tags||[]).forEach(t=>add('tag:'+t, s)); } }
  b59LearnCache=W; b59LearnSig=sig; return W; }
function b59Boost(it, col, prof){ const W=b59Weights(prof||b59Prof()); let raw=(W['src:'+normT(it.src||it.source)]||0)+(W['cat:'+(it.tag||col||'')]||0); (it.tags||[]).forEach(t=>{ raw+=(W['tag:'+t]||0); });
  try{ raw+=b59PlayBoost(it); }catch(e){}
  return Math.max(-1.5, Math.min(4, raw/3)); }
function b59Learn(list, col){ if(!list.length) return list; const prof=b59Prof(); const any=Object.keys(b59Weights(prof)).length; if(!any) return list;
  return list.map((it,i)=>({it,i,s:i-b59Boost(it,col,prof)})).sort((a,b)=>(a.it.top&&!b.it.top?-1:(!a.it.top&&b.it.top?1:0)) || a.s-b.s || a.i-b.i).map(x=>x.it); }
/* --- actions --- */
function b59Lock(it, sec, col, pos){ const date=b59Date(sec==='news'?'news':'sheet'); const id=storyKeepId(it); const sn=b59Info(it, sec, col);
  b59Put(b59Bricks, date, id, {id, sec:sec||'news', col:col||'', title:sn.title, pos:(pos==null?-1:pos), at:Date.now(), snap:sn});
  b59LogAct(it, sec, col, 'use', true, date); b59Persist(); rerender(); try{ if(typeof ajNoteAdd==='function') ajNoteAdd('lock', (it&&it.title)||'', id, sec); }catch(e){} toast('🧱 Locked in: '+String(it.title||'').slice(0,50)); }
function b59Unlock(it, sec, col){ const date=b59Date(sec==='news'?'news':'sheet'); const r=b59IsBrick(it,date); if(r) b59Del(b59Bricks, date, r.id);
  b59LogAct(it, sec, col, 'use', false, date); b59Persist(); rerender(); toast('Unlocked'); }
function b59GotIt(it, sec, col){ const date=b59Date(sec==='news'?'news':'sheet');
  const already=b59IsGot(it,date);
  if(already){ b59Undo(already.id, date); toast('Restored: '+String((it&&it.title)||already.title||'').slice(0,48)); return false; }
  const id=already?already.id:storyKeepId(it); const sn=b59Info(it, sec, col);
  b59Put(b59Got, date, id, {id, sec:sec||'news', col:col||'', title:sn.title, at:Date.now(), snap:sn});
  const br=b59IsBrick(it,date); if(br) b59Del(b59Bricks, date, br.id);
  b59LogAct(it, sec, col, 'gotit', true, date); b59Persist(); rerender();
  try{ if(typeof ajNoteAdd==='function') ajNoteAdd('got', (it&&it.title)||'', id, sec); }catch(e){} toast('✓ Got it · moved to the bottom', ()=>b59Undo(id, date)); return true; }
function b59Undo(id, date){ const r=b59Rec(b59Got, date, id); if(!r) return; b59Del(b59Got, date, id);
  b59LogAct(Object.assign({}, r.snap, {title:r.title, _id:r.id}), r.sec, r.col, 'gotit', false, date); b59Persist(); rerender(); }
function b59PosOf(card){ const col=card.closest('.ncol'); if(!col) return -1; return [...col.querySelectorAll('.ncard')].indexOf(card); }
/* buttons appended to the Pin/Save bar */
function b59Buttons(bar, it, sec, col){ const brick=b59IsBrick(it, b59Date(sec==='news'?'news':'sheet')); bar.__b59={it,sec,col};
  const cardOf=e=>e.target.closest('.ncard');
  bar.append(h('button',{type:'button', className:'b59lock'+(brick?' on':''), 'aria-pressed':String(!!brick), title:brick?'Unlock this card':'Lock this card in place for the show',
    on:{click:e=>{ e.preventDefault(); e.stopPropagation(); tapHaptic(); if(brick) b59Unlock(it,sec,col); else { const c=cardOf(e); b59Lock(it,sec,col,c?b59PosOf(c):-1); } }}}, brick?'🧱 Locked · unlock':'🔒 Lock'));
  const got=!!b59IsGot(it, b59Date(sec==='news'?'news':'sheet'));
  bar.append(h('button',{type:'button', className:'b59got'+(got?' on':''), 'aria-pressed':String(got), title:got?'Put this headline back in its usual place':'Gray this out and move it to the bottom of the list (does not go in the Show Wrap)',
    on:{click:e=>{ e.preventDefault(); e.stopPropagation(); tapHaptic(); b59GotIt(it,sec,col); }}}, got?'↩ Put back':'✓ Got it'));
  for(const r of b59ReadBy(it, sec)) bar.append(h('span',{className:'b59rd', title:fmtTime(new Date(r.t).toISOString())}, '👁 '+b59Name(r.prof)+' '+(r.act==='used'?'used':'read')+' this'));
}
/* post-render pass: brick look, read taps feed the log, read tags on every story card */
function b59Post(view){ if(!view) return;
  try{ if(view.id==='view' && state.tab==='wrap' && !view.querySelector('#b59AW')){ const cp=view.querySelector('.wrapcopy'); const aw=b59AutoWrapCard(); if(cp) cp.before(aw); else view.append(aw); }
    if(view.id==='view' && state.tab==='buzz' && !view.querySelector('.b59ab') && !/^cal_/.test(state.tab)){ const ab=b59AutoBuzz(); if(ab){ const hh=view.querySelector('h2'); if(hh) hh.after(ab); else view.prepend(ab); } } }catch(e){ console.warn('b59Post x', e); }
  view.querySelectorAll('[data-keep-id]').forEach(el=>{ const bar=el.querySelector('.skbar'); const inf=bar&&bar.__b59; if(!inf) return;
    const date=b59Date(inf.sec==='news'?'news':'sheet');
    el.classList.toggle('b59gotit', !!b59IsGot(inf.it,date));
    el.classList.toggle('b59brick', !!b59IsBrick(inf.it, date));
    const ab=el.querySelector('.airbtn'); if(ab && !ab.dataset.b59){ ab.dataset.b59='1';
      ab.addEventListener('click',()=>setTimeout(()=>{ b59LogAct(inf.it, inf.sec, inf.col, 'read', ab.classList.contains('on')); },0)); } });
  try{ b59SinkGot(view); }catch(e){} }
function b59SinkGot(view){
  if(!view) return;
  const isCard=el=>el && /(?:^|\s)(ncard|buzzcard|keepbox)\b/.test(el.className||'');
  const parents=new Set();
  view.querySelectorAll('.ncard.b59gotit, .buzzcard.b59gotit').forEach(el=>{ if(el.parentNode) parents.add(el.parentNode); });
  parents.forEach(p=>{
    const all=[...p.children];
    let i=0;
    while(i<all.length){
      if(!isCard(all[i])){ i++; continue; }
      let j=i; while(j<all.length && isCard(all[j])) j++;
      const run=all.slice(i,j);
      const live=run.filter(el=>!el.classList.contains('b59gotit'));
      const got=run.filter(el=>el.classList.contains('b59gotit'));
      const end=all[j]||null;
      live.concat(got).forEach(el=>p.insertBefore(el, end));
      i=j;
    }
  });
}
function b59GotLine(it, sec, col, label){ const date=b59Date(sec==='news'?'news':'sheet');
  return h('div',{className:'b59gotline'}, h('span',{}, '✓ Got it · '+(label||String(it.title||'').slice(0,60))), h('button',{type:'button', on:{click:()=>{ tapHaptic(); const r=b59IsGot(it,date); if(r) b59Undo(r.id,date); }}}, 'Put back')); }
function b59GotList(colId){ const date=b59Date('news'); const bk=b59Got[b59Bk(date)]||{}; return Object.values(bk).filter(r=>(r.sec||'news')==='news' && (!r.col||r.col===colId)).sort((a,b)=>a.at-b.at); }
function b59GotBox(colId){ return null; }   // v59m: Got it stays in the list, grayed and sunk — no separate wrap pile
/* v59m: Got it does not add wrap entries. Only On Air does, once, deduped by item id. */
function b59WrapEntries(p, have){ return []; }
/* music: tags + banner */
function b59Chips(it){ const o=[]; const pt=b59PinTopic(it); if(pt) o.push(h('span',{className:'b59chip pin'}, (pt.icon?pt.icon+' ':'')+pt.label)); else if(it.pin) o.push(h('span',{className:'b59chip pin'}, it.pin));
  if(it.hot) o.push(h('span',{className:'b59chip hot'}, '🔥 Trending')); else if(it.top) o.push(h('span',{className:'b59chip hot'}, '🔥 Breaking'));
  (it.tags||[]).filter(t=>t!=='music').forEach(t=>o.push(h('span',{className:'b59chip '+t}, t==='artist'?'🎤 Artist':(t==='nostalgia'?'📼 Nostalgia':t))));
  if(it.artists&&it.artists.length) o.push(h('span',{className:'b59chip art'}, it.artists.slice(0,2).join(', '))); return o; }
function b59MusicBanner(n){ const day=etParts().date+'|'+b59Prof(); if(LS.getItem('hs:musicBan')===day) return null;
  const b=h('div',{className:'fbban b59mban', role:'status'}, h('b',{}, '🎵 Music news'), ' · '+n+' breaking item'+(n===1?'':'s')+(HS_OWN_MUSIC?' on artists you play. ':' on artists in rotation. '),
    h('button',{type:'button', className:'alertx', 'aria-label':'Dismiss music alert', title:'Dismiss', on:{click:()=>{ try{ LS.setItem('hs:musicBan', day); }catch(e){} b.remove(); }}}, '✕'),
    h('button',{type:'button', className:'b59go', on:{click:()=>{ tapHaptic(); showNewsCol('music', true); }}}, 'Open Music'));
  return b; }
/* --- at-a-glance icons: map + rules come from curation.json (editable); same tags the curator writes --- */
var B59_CUR_DEFAULT={"version": 1, "note": "Editable curation config for the Hot Sheet news rows. 'icons' is the at-a-glance icon map (lowest priority number wins; at most 'max' icons per row). 'rules' are case-insensitive regexes tested against a story's title and summary. 'tagMap' maps the curator's own tags (ticker.json tag/tags) to an icon key. 'hot' = how many sources make a story trending. 'new' = shown when the story wasn't on this device at your last visit and is at most newHours old. Change icons, wording or rules here; no code change needed.", "max": 2, "newHours": 12, "hot": {"minVotes": 4}, "icons": {"hot": {"icon": "🔥", "label": "Trending / hot (many outlets have it)", "priority": 1}, "new": {"icon": "✨", "label": "New (not here at your last visit, under ~12h old)", "priority": 2}, "gossip": {"icon": "🫖", "label": "Gossip / rumor (Cali's Tea Party)", "priority": 3}, "movies": {"icon": "🎬", "label": "Movies (Friday releases)", "priority": 4}, "music": {"icon": "🎵", "label": "Music / artist news", "priority": 5}, "nostalgia": {"icon": "📼", "label": "'90s-to-now nostalgia", "priority": 6}, "sighting": {"icon": "👀", "label": "Celebrity sighting / spotted", "priority": 7}, "funny": {"icon": "😂", "label": "Funny roundup", "priority": 8}, "family": {"icon": "🏠", "label": "Family / parenting / school", "priority": 9}, "gaming": {"icon": "🎮", "label": "GTA / gaming", "priority": 10}, "hottake": {"icon": "📣", "label": "Hot take", "priority": 11}, "sports": {"icon": "🏈", "label": "Sports / local high school (Kingsley Stags)", "priority": 12}}, "tagMap": {"music": "music", "artist": "music", "nostalgia": "nostalgia", "sports": "sports", "gossip": "gossip", "movies": "movies", "gaming": "gaming", "family": "family", "schools": "family"}, "rules": {"gossip": "\\b(rumou?rs?|rumou?red|reportedly|sources say|insider|dating|romance|feud|cheating|baby bump|engaged|engagement|breakup|split|divorce|spill(?:s|ed) the tea|secretly|affair)\\b", "movies": "\\b(movie|movies|film|box office|trailer|premieres?|in theaters|opens friday|sequel|biopic|streaming debut|release date)\\b", "music": "\\b(album|single|tour|concert|grammys?|billboard|hot 100|setlist|music video|songwriter|singer)\\b", "nostalgia": "\\b(90s|'90s|1990s|2000s|y2k|throwback|reunion|reunite[sd]?|nostalgi\\w*|anniversary|boy band)\\b", "sighting": "\\b(spotted|was seen|seen (?:at|with|in)|sighting|paparazzi|pictured|caught on camera)\\b", "funny": "\\b(funny|hilarious|viral|roundup|memes?|prank|bloopers?|fails?|laugh|jokes?)\\b", "family": "\\b(parent(?:s|ing)?|kids?|children|school|schools|students?|teachers?|daycare|family|moms?|dads?|toddlers?|teens?)\\b", "gaming": "\\b(gta|grand theft auto|gaming|video games?|playstation|xbox|nintendo|rockstar|fortnite|minecraft)\\b", "hottake": "\\b(hot take|opinion|unpopular opinion|debate|controversial|divisive|backlash|slams|fires back|calls out)\\b", "sports": "\\b(kingsley|stags|mhsaa|high school|football|basketball|hockey|baseball|softball|playoffs?|lions|wolverines|spartans)\\b"}};
var b59Cur=lsGet('hs:curation', null); if(!b59Cur || !b59Cur.icons) b59Cur=B59_CUR_DEFAULT;
var b59RxCache={}, b59SeenPrev={};
function b59Rx(k){ if(b59RxCache[k]!==undefined) return b59RxCache[k]; let r=null; try{ const s=(b59Cur.rules||{})[k]; if(s) r=new RegExp(s,'i'); }catch(e){} b59RxCache[k]=r; return r; }
async function b59LoadCuration(){ if(!isHttp) return; try{ const j=await fetchJson('curation.json'); if(j && j.icons){ b59Cur=j; b59RxCache={}; lsSet('hs:curation', j); if(state.tab==='news') refreshNewsView(); } }catch(e){} }
function b59SeenKey(){ return 'hs:seen:'+b59Prof(); }
function b59Prev(){ const p=b59Prof(); if(!b59SeenPrev[p]){ const a=lsGet(b59SeenKey(), null); b59SeenPrev[p]={empty:!a||!a.length, set:new Set(a||[])}; } return b59SeenPrev[p]; }
function b59SeenSave(ids){ const prev=b59Prev(); const all=lsGet(b59SeenKey(), [])||[]; const set=new Set(all); let ch=false; ids.forEach(i=>{ if(!set.has(i)){ set.add(i); ch=true; } });
  if(ch){ try{ LS.setItem(b59SeenKey(), JSON.stringify([...set].slice(-800))); }catch(e){} } }
function b59IsNew(it){ const C=b59Cur; const hrs=C.newHours||12; const age=it.at?(Date.now()-it.at)/36e5:null; if(age!=null && age>hrs) return false;
  const prev=b59Prev(); if(prev.empty) return age!=null && age<=hrs/4; return !prev.set.has(storyKeepId(it)); }
function b59Icons(it){ const C=b59Cur||B59_CUR_DEFAULT; const keys=new Set();
  const blob=(it.title||'')+' '+(it.desc||'')+' '+(Array.isArray(it.lines)?it.lines.join(' '):'');
  const tm=C.tagMap||{}; [...(it.tags||[]), it.tag||''].map(t=>String(t).toLowerCase()).forEach(t=>{ if(tm[t]) keys.add(tm[t]); });
  for(const k of Object.keys(C.rules||{})){ const r=b59Rx(k); if(r && r.test(blob)) keys.add(k); }
  if(it.hot || it.top) keys.add('hot');
  if(b59IsNew(it)) keys.add('new');
  return Object.keys(C.icons).filter(k=>keys.has(k) && C.icons[k]).sort((a,b)=>(C.icons[a].priority||99)-(C.icons[b].priority||99)).slice(0,C.max||2); }
function b59Side(it){ const C=b59Cur||B59_CUR_DEFAULT; const side=h('span',{className:'b59side', 'aria-hidden':'false'});
  for(const k of b59Icons(it)){ const d=C.icons[k]; side.append(h('span',{className:'b59i', role:'img', title:d.label, 'aria-label':d.label}, d.icon)); } return side; }
function b59Legend(){ const C=b59Cur||B59_CUR_DEFAULT; const box=h('div',{className:'b59legend', id:'b59Legend', role:'region', 'aria-label':'Icon legend'});
  box.append(h('button',{type:'button', className:'alertx', 'aria-label':'Close legend', title:'Close', on:{click:()=>{ try{ LS.setItem('hs:legend','0'); }catch(e){} box.remove(); }}}, '✕'));
  box.append(h('b',{}, 'What the icons mean'), h('span',{className:'b59lgn'}, ' · up to '+(C.max||2)+' per story, most important first'));
  const ul=h('ul',{}); Object.keys(C.icons).sort((a,b)=>(C.icons[a].priority||99)-(C.icons[b].priority||99)).forEach(k=>ul.append(h('li',{}, h('span',{className:'b59i'}, C.icons[k].icon), ' '+C.icons[k].label))); box.append(ul); return box; }

/* --- curation.json topics: pin (Stags day) / suppress (don't rehash Ironman) --- */
var b59TopicRx={};
function b59Topic(it, key){ const C=b59Cur||B59_CUR_DEFAULT; const L=C[key]; if(!L||!L.length) return null;
  const blob=(it.title||'')+' '+(it.desc||'')+' '+(Array.isArray(it.lines)?it.lines.join(' '):'');
  for(const t of L){ const k=key+':'+t.id; if(b59TopicRx[k]===undefined){ try{ b59TopicRx[k]=new RegExp(t.match,'i'); }catch(e){ b59TopicRx[k]=null; } }
    if(b59TopicRx[k] && b59TopicRx[k].test(blob)) return t; } return null; }
function b59Suppressed(it){ return !!b59Topic(it,'suppressTopics'); }
function b59PinTopic(it){ return b59Topic(it,'pinTopics'); }
/* --- scoreboard rundown lines (scores-context.json written by the curator from ESPN's public scoreboard) --- */
var scoresCtx=lsGet('hs:scoresCtx', null);
async function fetchScoresCtx(){ if(!isHttp) return; try{ const j=await fetchJson('scores-context.json'); if(j && Array.isArray(j.games)){ scoresCtx=j; lsSet('hs:scoresCtx', j); const m=document.getElementById('scoresModal'); if(m && m.classList.contains('on')) renderScores(); } }catch(e){} }
function b59CtxFor(t, g){ if(!scoresCtx||!g) return null;
  return (scoresCtx.games||[]).find(x=>x.league===t.lg && Math.abs((x.atMs||0)-g.at)<8*3600e3 && [x.home,x.away].some(s=>s && (s.id===t.tid || (t.ab && s.abbr===t.ab))))||null; }
function b59CtxRows(L){ const gs=((scoresCtx&&scoresCtx.games)||[]).filter(g=>!g.detroit && (g.state==='post'||g.state==='in') && g.line).slice(0,10); if(!gs.length) return;
  L.append(h('div',{className:'scrow note'}, h('div',{className:'scn'}, '📋 Around the league'), h('div',{className:'scl dim'}, 'Major games, one line each.')));
  for(const g of gs){ const icon={nfl:'🏈','college-football':'🏈',mlb:'⚾',nba:'🏀',nhl:'🏒','mens-college-basketball':'🏀'}[g.league]||'🏟';
    const row=h('div',{className:'scrow'}, h('div',{className:'scn'}, h('span',{'aria-hidden':'true'}, icon+' '), (g.away.rank?'#'+g.away.rank+' ':'')+g.away.abbr+' '+g.away.score+'–'+g.home.score+' '+(g.home.rank?'#'+g.home.rank+' ':'')+g.home.abbr+(g.state==='in'?' · LIVE':'')));
    row.append(h('div',{className:'scl rundown'}, '📝 '+g.line)); L.append(row); } }
/* --- side tabs: tuck away / bring back (v59) --- */
function b59TabsTucked(){ return false; }   // v59p-chunk1: host picker is never tucked (hs:tabsTucked is ignored)
function b59TabsSet(tucked, persist){ tucked=false; persist=false; const nav=document.getElementById('showTabs'); if(!nav) return; nav.classList.toggle('tucked', false);
  const hd=nav.querySelector('.b59pull'); if(hd){ hd.setAttribute('aria-expanded', String(!tucked)); hd.setAttribute('aria-label', tucked?'Show profile tabs':'Hide profile tabs'); hd.firstChild.textContent=tucked?'›':'‹'; }
  if(persist!==false){ try{ LS.setItem('hs:tabsTucked', tucked?'1':'0'); }catch(e){} } }
function b59TabsHandle(nav){ if(nav.__b59hd){ nav.append(nav.__b59hd); return nav.__b59hd; }
  let st=null, moved=false, swiped=false;
  const hd=h('button',{type:'button', className:'b59pull', 'aria-controls':'showTabs', 'aria-expanded':'true', 'aria-label':'Hide profile tabs'}, h('span',{'aria-hidden':'true'}, '‹'));
  const isTucked=()=>nav.classList.contains('tucked');
  const down=e=>{ st={x:e.clientX, y:e.clientY, touch:(e.pointerType==='touch'||e.pointerType==='pen')}; moved=false; swiped=false; if(e.currentTarget===hd) hd.__touch=st.touch; };
  const move=e=>{ if(!st) return; const dx=e.clientX-st.x, dy=e.clientY-st.y; if(Math.abs(dx)>10 && Math.abs(dx)>Math.abs(dy)) moved=true; if(!moved) return;
    if(dx<=-28 && !isTucked()){ b59TabsSet(true); swiped=true; st=null; }        // slide / swipe back toward the edge: tuck away (touch or mouse drag)
    else if(dx>=28 && isTucked()){ b59TabsSet(false); swiped=true; st=null; } };  // slide out: open
  const up=()=>{ st=null; };
  [hd, nav].forEach(el=>{ el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); });
  hd.addEventListener('click', e=>{ e.preventDefault(); e.stopPropagation(); if(swiped){ swiped=false; return; }
    if(isTucked()){ b59TabsSet(false); return; }      // tap or click opens
    if(hd.__touch) return;                            // touch tap while open does NOT close (slide only)
    b59TabsSet(true); });                             // mouse click on the handle closes
  nav.addEventListener('click', e=>{ if(swiped){ e.preventDefault(); e.stopPropagation(); swiped=false; } }, true);
  nav.__b59hd=hd; nav.append(hd); return hd; }

/* ================= v59: auto title for the Midday Song Battle (rule-based, no AI) =================
   Looks at how the two songs relate (artist, year/era, decade gap, genre, chart peaks, shared words, mood words)
   and picks a short headline from a pool of templates. Seeded by the two titles, so it is stable; the reroll nudges the seed. */
const BTL_STOP=new Set('the a an and of to in on at for with you me my your it is im i dont do be we all no not just got get let this that from up down out one'.split(' '));
const BTL_MOOD={ love:/\b(love|lover|kiss|baby|heart|forever|crush|romance|darling|honey|sweet)\b/i, dance:/\b(dance|dancing|party|club|move|groove|floor|boogie|shake|disco)\b/i,
  night:/\b(night|midnight|moon|stars?|tonight|dark|dream|dreams)\b/i, sun:/\b(sun|summer|sunshine|beach|hot|fire|heat|sunny|paradise)\b/i,
  sad:/\b(cry|crying|tears?|goodbye|alone|lonely|broken|hurt|miss|missing|rain|blue|blues)\b/i, swagger:/\b(money|rich|boss|king|queen|bad|crazy|wild|gangster|thug|real)\b/i,
  home:/\b(home|road|city|town|street|california|country|america|texas|york|motown|detroit)\b/i };
const BTL_MOODWORD={love:'Love',dance:'Dance Floor',night:'After Dark',sun:'Sunshine',sad:'Heartache',swagger:'Swagger',home:'Hometown'};
const BTL_T={
 artist:['{a} vs {a}','{a} Takes On {a}','A {a} Family Feud','Double {a} Day','The {a} Showdown','Twice the {a}','{a} Goes Head to Head','Two Sides of {a}','Pick Your {a}','{a}, Round Two','The {a} Face-Off','{a} Spin-Off'],
 sameyear:['Class of {y1}','{y1} Showdown','Back to {y1}','The {y1} Face-Off','Same Year, Two Sounds','Born in {y1}','{y1}: Pick a Side','Both From {y1}','Hit Parade {y1}','Birthday Twins: {y1}','Year of {y1} Duel','{y1} Radio Rewind'],
 era:['Same Era, Pick a Side','Era Face-Off','Neighbors in Time','The Era Duel','Close in Years','Era Against Era','Back Then, Then Some','The Throwback Duel','One Era, Two Hits','{d} Face-Off','{d} Throwdown','Radio Time Machine'],
 gap2:['{n} Years Apart','Generation Gap Duel','Then vs Now','{y1} Meets {y2}','Past Meets Present','Throwback vs Today','Time Machine Duel','The Gap-Year Duel','Fresh vs Familiar','Earlier vs Later'],
 gap:['Old School vs New School','Then vs Now','{n} Years Apart','Decades Apart','Generation Gap Duel','Vintage Meets Fresh','Past Meets Present','The Time-Warp Duel','Throwback vs Today','Classic vs Current','Time Machine Duel','{y1} Meets {y2}','Retro vs Right Now','The Long Way Round'],
 genre:['Same Lane, Different Driver','The {g} Duel','{g} Face-Off','All {g}, One Winner','The {g} Round','{g} Head to Head','Stay in the {g} Lane','{g} Throwdown','Beat for Beat','Two of a Kind: {g}'],
 peak:['Chart Toppers Collide','Number One Energy','Top of the Charts Duel','Chart Royalty Face-Off','Peak Performance','Hot 100 Heavyweights','Billboard Bragging Rights','The Chart Duel','Peak vs Peak','Crown on the Line','Chart Gold Round'],
 peakgap:['Chart Topper vs Fan Favorite','Number One vs Sleeper Hit','Crown vs Contender','Top Spot Underdog','Peak vs Passion','Chart Giant vs Dark Horse','Big Hit, Big Heart','The Underdog Round'],
 word:['Say It Again: "{w}"','Battle of "{w}"','The "{w}" Duel','"{w}" vs "{w}"','Two Songs, One Word','Word Association: {w}','Same Word, Different Song','The Great "{w}" Debate','Say "{w}" Louder','"{w}" Showdown'],
 mood:['{m} Showdown','{m} Face-Off','Mood: {m}','The {m} Round','{m} vs {m}','Pick Your {m}','{m} Duel','All About {m}','{m}, Two Ways','The {m} Matchup'],
 short:['Short and Sweet','Small Titles, Big Hits','Few Words, Big Sound','Keep It Brief','Brevity Battle','Tiny Titles Duel'],
 long:['Long Titles Duel','Wordy Duel','Title Marathon','The Long Title Round','A Mouthful vs a Mouthful'],
 generic:['Pick Your Side','The Midday Matchup','Two Songs, One Winner','Your Call, Listeners','Round Two Is Live','Midday Face-Off','Who Takes the Crown?','Vote With Your Radio','The Noon Duel','Lunch Break Face-Off','Cast Your Vote','Tune In and Choose','The Big Midday Pick','Head to Head','Winner Takes the Hour','Ears Decide','Radio Rumble','The Listener Duel','Song vs Song','The Hourly Duel']
};
function b59Seed(s){ let x=0x811c9dc5; for(let i=0;i<s.length;i++){ x^=s.charCodeAt(i); x=Math.imul(x,16777619)>>>0; } return x>>>0; }
function b59Primary(a){ return String(a||'').split(/\s+(?:ft\.?|feat\.?|featuring|&|x|with)\s+|,\s*/i)[0].trim(); }
function b59PeakOf(s){ if(!s) return 0; const arr=[].concat(s.chart_peak||[], s.charts||[]); for(const c of arr){ const m=String(c).match(/Hot 100[^\d]*(?:No\.?\s*)?(\d+)/i); if(m) return +m[1]; } return 0; }
function b59Words(t){ return String(t||'').toLowerCase().replace(/\(.*?\)|\[.*?\]/g,' ').replace(/[^a-z0-9' ]+/g,' ').split(/\s+/).filter(w=>w.length>=3 && !BTL_STOP.has(w)); }
function b59Cap(w){ return w.charAt(0).toUpperCase()+w.slice(1); }
function b59Rels(A, B){ const rels=[]; const ya=+A.year||0, yb=+B.year||0, gap=Math.abs(ya-yb);
  const pa=b59Primary(A.artist).toLowerCase(), pb=b59Primary(B.artist).toLowerCase(); const artists=s=>String(s||'').toLowerCase().split(/\s+(?:ft\.?|feat\.?|featuring|&|x|with)\s+|,\s*/i).map(x=>x.trim()).filter(Boolean);
  const aa=artists(A.artist), ab=artists(B.artist);
  if(pa && aa.some(x=>ab.includes(x))) rels.push({k:'artist', a:aa.find(x=>ab.includes(x)).replace(/\b\w/g,c=>c.toUpperCase()), why:'same artist'});
  if(ya && yb && ya===yb) rels.push({k:'sameyear', y1:ya, why:'same year ('+ya+')'});
  if(ya && yb && gap>=20) rels.push({k:'gap', y1:Math.min(ya,yb), y2:Math.max(ya,yb), n:gap, why:gap+'-year gap'});
  else if(ya && yb && gap>=15) rels.push({k:'gap2', y1:Math.min(ya,yb), y2:Math.max(ya,yb), n:gap, why:gap+'-year gap'});
  else if(ya && yb && gap>=1 && gap<=2) rels.push({k:'era', d:"'"+String(Math.floor(Math.min(ya,yb)/10)*10).slice(2)+'s', why:'same era'});
  else if(ya && yb && gap>=8) rels.push({k:'gap2', y1:Math.min(ya,yb), y2:Math.max(ya,yb), n:gap, why:gap+'-year gap'});
  const ga=String(A.genre||'').toLowerCase(), gb=String(B.genre||'').toLowerCase();
  if(ga && ga===gb){ const nm={hiphop:'Hip-Hop',rnb:'R&B',pop:'Pop',rock:'Rock',country:'Country'}[ga]||b59Cap(ga); rels.push({k:'genre', g:nm, why:'same genre'}); }
  const wa=b59Words(A.title), wb=b59Words(B.title); const shared=wa.find(w=>wb.includes(w));
  if(shared) rels.push({k:'word', w:b59Cap(shared), why:'shared word "'+shared+'"'});
  const ka=b59PeakOf(A), kb=b59PeakOf(B);
  if(ka && kb){ if(ka===1 && kb===1) rels.push({k:'peak', why:'both No. 1'}); else if(Math.abs(ka-kb)>=5) rels.push({k:'peakgap', why:'No. '+ka+' vs No. '+kb}); else if(ka<=10 && kb<=10) rels.push({k:'peak', why:'both top 10'}); }
  for(const m of Object.keys(BTL_MOOD)){ if(BTL_MOOD[m].test(A.title) && BTL_MOOD[m].test(B.title)){ rels.push({k:'mood', m:BTL_MOODWORD[m], why:'shared mood: '+m}); break; } }
  const na=String(A.title).trim().split(/\s+/).length, nb=String(B.title).trim().split(/\s+/).length;
  if(na===1 && nb===1) rels.push({k:'short', why:'both one-word titles'}); else if(na>=4 && nb>=4) rels.push({k:'long', why:'both long titles'});
  return rels; }
function b59BattleTitle(A, B, roll){ roll=roll|0; const key=[normT(A.title),normT(B.title)].sort().join('|'); const seed=b59Seed(key); const rels=b59Rels(A,B);
  const pool=rels.slice(0,3); const useGeneric = !pool.length || (roll>0 && roll%4===0);
  let rel=null, tpls;
  if(useGeneric){ tpls=BTL_T.generic; } else { rel=pool[roll%pool.length]; tpls=BTL_T[rel.k]; }
  const t=tpls[(seed+roll*7)%tpls.length];
  const r=rel||{}; const title=t.replace(/\{a\}/g,r.a||'').replace(/\{y1\}/g,r.y1||'').replace(/\{y2\}/g,r.y2||'').replace(/\{n\}/g,r.n||'').replace(/\{d\}/g,r.d||'').replace(/\{g\}/g,r.g||'').replace(/\{w\}/g,r.w||'').replace(/\{m\}/g,r.m||'');
  return {title, why:rel?rel.why:'no strong link, so a general title'}; }
function b59BattleRoll(){ const o=lsGet('hs:battleRoll',{}); return (o[etParts().date]|0); }
function b59BattleReroll(){ const o=lsGet('hs:battleRoll',{}); const d=etParts().date; o[d]=((o[d]|0)+1); lsSet('hs:battleRoll', o); rerender(); }
function b59Enrich(p){ if(!p) return p; const db=(typeof r1DbFind==='function')?r1DbFind(p.title,p.artist):null; if(!db) return p;
  return Object.assign({}, db.year?{year:db.year}:{}, db.chart_peak?{chart_peak:db.chart_peak}:{}, p); }
function b59BattleHeader(){ if(typeof songPick!=='function') return null; const a=songPick('battleA'), b=songPick('battleB'); if(!a||!b||!(a.title&&b.title)) return null;
  const roll=b59BattleRoll(); const sh=state.sheet||{}; const sheetT=String(sh.battleTitle||((sh.battle&&sh.battle.battleTitle)||'')).trim();
  const original=(a.from==='sheet'&&b.from==='sheet'); let title, why;
  if(sheetT && original && roll===0){ title=sheetT; why='from today\'s sheet'; } else { const g=b59BattleTitle(b59Enrich(a), b59Enrich(b), roll); title=g.title; why=g.why; }
  return h('div',{className:'b59btl'}, h('div',{className:'b59bt'}, '⚔ '+title), h('div',{className:'b59bw'}, why+' · '),
    h('button',{type:'button', className:'b59reroll', title:'Another title for this pairing', on:{click:()=>{ tapHaptic(); b59BattleReroll(); }}}, '🎲 New title')); }


/* --- segment cards (whole sections: mental health, cross talk, verse reverse, ...) --- */
function b59SegOk(key){ return !['clips','buzz','news','wrap','liners','saved','battle','kuwc','studioq','movies'].includes(key) && !(typeof isSongSec==='function' && isSongSec(key)) && !(key==='lifestyle' && typeof onAirProfile==='function' && onAirProfile('courtney')); }
function b59SegIt(item){ return {title:(item.v&&item.v.title)||item.key, _id:'sec:'+item.key, src:'', tag:item.key}; }
function b59SegBar(item){ const it=b59SegIt(item); const bar=h('div',{className:'skbar b59seg'}); b59Buttons(bar, it, item.key, ''); return bar; }
/* story summary: collapsed preview = first 1-2 complete sentences (~45 words, never mid-sentence).
   Read more (or a tap on the text) shows the whole story with no line-clamp; Show less collapses it. Title stays the article link. */
function b59Sents(text){ const t=String(text||'').replace(/\s+/g,' ').trim(); if(!t) return [];
  const hold=[]; const prot=t.replace(/\b(?:Mr|Mrs|Ms|Mx|Dr|Rep|Sen|Gov|Gen|Lt|Col|St|Jr|Sr|Inc|Ltd|Co|vs|etc|Prof|Rev|Sgt|Capt|Ave|Blvd|Rd|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Ala|Ariz|Calif|Colo|Conn|Fla|Ga|Ill|Ind|Kan|Ky|La|Mass|Md|Mich|Minn|Miss|Mo|Mont|Neb|Nev|Okla|Ore|Pa|Tenn|Tex|Va|Vt|Wash|Wis|Wyo|U\.S|U\.N|D\.C|N\.Y|L\.A)\./gi, m=>{ hold.push(m); return '\0'+ (hold.length-1) +'\0'; }).replace(/\b([A-Z])\./g, m=>{ hold.push(m); return '\0'+ (hold.length-1) +'\0'; });
  return prot.split(/(?<=[.!?])(?:["')\]]+)?\s+/).map(s=>s.replace(/\0(\d+)\0/g,(_,i)=>hold[+i]).trim()).filter(Boolean); }
function b59Preview(text){ const t=String(text||'').replace(/\s+/g,' ').trim(); if(!t) return '';
  const sents=b59Sents(t); if(!sents.length) return t;
  const parts=[]; let words=0;
  for(const s of sents){ const w=s.split(/\s+/).filter(Boolean).length; if(parts.length && (words>=15 || words+w>45)) break; parts.push(s); words+=w; if(parts.length>=2) break; }
  return parts.join(' ').trim()||t; }
function b59Summary(text){ const t=String(text||'').replace(/\s+/g,' ').trim(); const box=h('div',{className:'nsum'});
  const txt=h('div',{className:'nsumt', role:'text'}); box.append(txt);
  const head=b59Preview(t);
  if(!t || head===t){ txt.textContent=t; return box; }          // short story or one sentence: show all of it, no bar
  const bar=h('button',{type:'button', className:'nsummore', 'aria-expanded':'false'}, h('span',{className:'lbl'}, 'Read more'), h('span',{className:'chev','aria-hidden':'true'}, '⌄'));
  txt.textContent=head; txt.tabIndex=0; txt.setAttribute('role','button');
  const toggle=e=>{ if(e){ e.stopPropagation(); } const open=bar.getAttribute('aria-expanded')==='true';
    txt.textContent=open?head:t; txt.classList.remove('clamp'); box.classList.toggle('open',!open);
    bar.setAttribute('aria-expanded',String(!open)); bar.querySelector('.lbl').textContent=open?'Read more':'Show less'; bar.querySelector('.chev').textContent=open?'⌄':'⌃'; };
  bar.onclick=toggle; txt.onclick=toggle; txt.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); toggle(e); } });
  box.append(bar); return box; }

/* ================= concerts (concerts.json from tools/concert_watch.py): strip at the top of the Music column ================= */
var b59Conc=hsStationConcerts(lsGet('hs:concerts', null));
async function b59LoadConcerts(){ if(!isHttp) return; try{ await hsArtistsReady; const j=hsStationConcerts(await fetchJson('concerts.json')); if(j && Array.isArray(j.shows)){ b59Conc=j; try{ LS.setItem('hs:concerts', JSON.stringify(j)); }catch(e){} if(state.tab==='news' && typeof renderView==='function') renderView(); } }catch(e){} }
function b59ConcertList(){ const d=b59Conc; if(!d||!Array.isArray(d.shows)) return []; const today=etParts().date; return d.shows.filter(x=>x.date>=today).slice().sort((a,b)=>(b.priority-a.priority) || a.date.localeCompare(b.date)); }
function b59ConcertCount(){ return b59ConcertList().length + hsFreshAnn((b59Conc&&b59Conc.announcements)||[]).length + (((hsTours&&hsTours.artists)||[]).some(a=>(a.next||[]).length)?1:0); }
function b59ChaseSet(show,on){ if(on) b59Chase[show.id]={t:Date.now(), by:b59Prof(), title:show.title||show.artist, artist:show.artist, date:show.date, venue:show.venue}; else delete b59Chase[show.id];
  try{ LS.setItem('hs:chase', JSON.stringify(b59Chase)); }catch(e){} if(window.__hsSyncSoon) window.__hsSyncSoon(); }
function b59FmtShowDate(d){ try{ const dt=new Date(d+'T12:00:00'); return dt.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}); }catch(e){ return d; } }
function b59SaleBit(x){ const bits=[]; const f=iso=>{ try{ return new Date(iso).toLocaleDateString('en-US',{month:'short',day:'numeric'}); }catch(e){ return ''; } };
  for(const p of (x.presale||[])){ if(p.start && new Date(p.start)>new Date()) bits.push('🔑 '+(p.name||'Presale')+' '+f(p.start)); }
  if(x.onSale){ const t=new Date(x.onSale); bits.push(t>new Date()?'🎟 On sale '+f(x.onSale):'🎟 On sale now'); }
  return bits; }
function b59ConcertRow(x){ const chased=b59Chase[x.id]; const bits=b59SaleBit(x);
  const win=x.window==='plan'?'📅 Plan ahead · '+x.daysOut+'d':x.window==='far'?'🗓 '+x.daysOut+'d out':'⏰ '+(x.daysOut===0?'Today':x.daysOut+'d');
  const row=h('div',{className:'b59crow'+(chased?' chased':'')+(x.window==='plan'?' plan':'')},
    h('div',{className:'b59cmain'},
      h('a',{className:'b59ct', href:x.url||'#', target:'_blank', rel:'noopener'}, x.title||x.artist),
      h('div',{className:'b59cm'}, [x.venue, x.city&&x.city!==x.venue?x.city:'', b59FmtShowDate(x.date)+(x.time?' · '+fmt12(x.time):'')].filter(Boolean).join(' · ')),
      h('div',{className:'b59cchips'}, h('span',{className:'b59chip win-'+x.window}, win), (x.inRotation||x.fit)?h('span',{className:'b59chip artist'}, '🎵 '+(x.fit||'In rotation')):null, ...bits.map(t=>h('span',{className:'b59chip pin'}, t)), chased?h('span',{className:'b59chip'}, '🎯 '+b59Name(chased.by)+' is chasing'):null)),
    h('button',{type:'button', className:'b59chase'+(chased?' on':''), 'aria-pressed':String(!!chased), on:{click:e=>{ e.preventDefault(); e.stopPropagation(); tapHaptic(); b59ChaseSet(x,!chased); renderView(); }}}, chased?'✓ Chasing':'🎯 Chase tickets'));
  return row; }
function hsFreshAnn(A){ const now=nowDate().getTime(), seen=new Set(); const touring=new Set(((hsTours&&hsTours.artists)||[]).filter(a=>(a.next||[]).length).map(a=>a.name.toLowerCase()));
  return (A||[]).map(a=>Object.assign({}, a, {_t:Date.parse(a.at||0)||0})).filter(a=>a._t && now-a._t<=HS_MAX_DAYS*864e5).sort((x,y)=>y._t-x._t)
    .filter(a=>{ const k=((a.artists||[])[0]||a.title).toLowerCase(); if(seen.has(k) || touring.has(k)) return false; seen.add(k); return true; }); }
function b59ConcertsCard(){ const L=b59ConcertList(), A=hsFreshAnn((b59Conc&&b59Conc.announcements)||[]); if(!L.length && !A.length) return null;
  const chasing=Object.keys(b59Chase||{}).length;
  const d=h('details',{className:'b59conc', open:LS.getItem('hs:concOpen')!=='0'}); d.addEventListener('toggle',()=>{ try{ LS.setItem('hs:concOpen', d.open?'1':'0'); }catch(e){} });
  d.append(h('summary',{}, '🎟 Concerts to watch · '+L.length+(chasing?' · 🎯 '+chasing+' chasing':'')));
  const sorted=L.slice().sort((a,b)=>(!!b59Chase[b.id]-!!b59Chase[a.id]) || (b.priority-a.priority) || a.date.localeCompare(b.date));
  const body=h('div',{className:'b59cbody'}); const extra=[];
  sorted.forEach((x,i)=>{ const r=b59ConcertRow(x); if(i>=8){ r.hidden=true; extra.push(r); } body.append(r); });
  if(extra.length){ const m=h('button',{type:'button', className:'nmore'}, 'Show all '+sorted.length+' shows'); m.onclick=()=>{ extra.forEach(r=>r.hidden=false); m.remove(); }; body.append(m); }
  if(!sorted.length) body.append(h('div',{className:'b59lgn'}, 'No dated shows found yet. Headlines below.'));
  const A2=hsFreshAnn(A);
  if(A2.length){ body.append(h('div',{className:'nsub'}, 'Announced / on sale (headlines, last '+HS_MAX_DAYS+' days)')); A2.slice(0,8).forEach(a=>body.append(h('div',{className:'b59crow ann'}, h('div',{className:'b59cmain'}, h('a',{className:'b59ct', href:(a.link||'').replace('news.google.com/rss/articles/','news.google.com/articles/'), target:'_blank', rel:'noopener'}, a.title), h('div',{className:'b59cm'}, hsDateChip(Date.parse(a.at||0)||0), ' · '+(a.src||'')+(a.artists&&a.artists.length?' · 🎵 '+a.artists.join(', '):'')))))); }
  const src=b59Conc&&b59Conc.sources; if(src){ const ok=[]; if(src.ticketmaster&&src.ticketmaster.status==='ok') ok.push('Ticketmaster'); for(const [k,v] of Object.entries(src.venues||{})) if(v.status==='ok' && v.count) ok.push(k); if(src.googleNews&&src.googleNews.count) ok.push('Google News'); body.append(h('div',{className:'b59lgn'}, 'Sources working: '+(ok.join(', ')||'none')+' · updated '+String(b59Conc.updated||'').slice(0,16).replace('T',' '))); }
  d.append(body); return d; }
/* ================= v59h: publish dates, music de-dup, tour tracker (tours.json from tools/tour_tracker.py) ================= */
const HS_OLD_DAYS=3, HS_MAX_DAYS=14;
function hsPubWhen(ms){
  if(!ms) return {t:'date ?', cls:'undated', full:'No publish date in the feed', old:true};
  const now=nowDate().getTime(), age=(now-ms)/864e5; const d=etParts(new Date(ms)).date, today=etParts().date;
  const yest=etParts(new Date(now-864e5)).date; const P=d.split('-'); const full=fmtStamp(ms);
  const md=MONS[(+P[1])-1]+' '+(+P[2])+(P[0]!==today.slice(0,4)?', '+P[0]:'');
  if(age>=HS_OLD_DAYS) return {t:'OLD · '+md, cls:'old', full:'Published '+full, old:true};
  if(now-ms<3600e3 && now>=ms) return {t:ago(ms), cls:'recent', full:'Published '+full};
  if(d===today) return {t:'Today '+b59Tm(ms), cls:'recent', full:'Published '+full};
  if(d===yest) return {t:'Yesterday '+b59Tm(ms), cls:'', full:'Published '+full};
  return {t:nice(d)+' '+b59Tm(ms), cls:'', full:'Published '+full};
}
function hsDateChip(ms){ const w=hsPubWhen(ms); return h('span',{className:'ndate '+w.cls, title:w.full}, w.t); }
const HS_BUCKETS=[['tour',/\b(tour|tours|touring|tickets?|concerts?|tour dates|residency|stadium|presales?|on[- ]sale|setlist|dates? announced|adds? (?:new )?(?:dates|shows))\b/i],
  ['awards',/\b(grammys?|cmas?|amas?|vmas?|awards?|nominat\w+|nominees?)\b/i],
  ['chart',/\b(billboard|charts?|hot 100|airplay|no\. ?1|number one|#1|tops|debuts at)\b/i],
  ['release',/\b(new (?:album|single|song|music|video)|album|single|music video|releases?|drops|deluxe|tracklist|ep)\b/i]];
function hsBucket(t){ for(const [k,rx] of HS_BUCKETS) if(rx.test(t||'')) return k; return null; }
function hsArtistOf(it){ return ((it.artists||[])[0]||'').toLowerCase(); }
/* same lead artist + same kind of story -> one entry; keeps the best slot, shows the newest dated source */
function hsDedupeMusic(list){ const firstAt={}, out=[];
  for(const it of list){ const a=hsArtistOf(it), b=hsBucket(it.title); const key=a&&b?a+'|'+b:null;
    if(!key || firstAt[key]===undefined){ if(key) firstAt[key]=out.length; out.push(Object.assign({}, it)); continue; }
    const w=out[firstAt[key]]; w.collapsed=(w.collapsed||0)+1+(it.collapsed||0); w.votes=(w.votes||1)+1;
    if((it.at||0)>(w.at||0)){ ['title','link','at','desc','src','tid'].forEach(k=>{ if(it[k]) w[k]=it[k]; }); } }
  return out; }
var hsTours=hsStationTours(lsGet('hs:tours', null));
async function hsLoadTours(){ if(!isHttp) return; try{ const j=hsStationTours(await fetchJson('tours.json')); if(j && Array.isArray(j.artists)){ hsTours=j; try{ LS.setItem('hs:tours', JSON.stringify(j)); }catch(e){} if(state.tab==='news' && typeof renderView==='function') renderView(); } }catch(e){} }
function hsDaysAway(ymd){ const t=parseYmd(etParts().date), d=parseYmd(ymd); return Math.round((d-t)/864e5); }
function hsDayWord(ymd){ const n=hsDaysAway(ymd); return n===0?'Tonight':n===1?'Tomorrow':nice(ymd); }
function hsAsOf(){ const u=hsTours&&hsTours.asOf; if(!u) return ''; try{ return fmtStamp(u); }catch(e){ return String(u).slice(0,16); } }
function hsTourRows(){ const today=etParts().date; return ((hsTours&&hsTours.nearby)||[]).map(r=>{ const all=[r].concat(r.moreDates||[]).filter(x=>x.date>=today);
    if(!all.length) return null; const mi=all.filter(x=>x.mi); const first=(mi[0]||all[0]); return Object.assign({}, r, first, {artist:r.artist, rest:all.filter(x=>x!==first), extra:Math.max(0,(r.more||0)-(r.moreDates||[]).length)}); })
  .filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date) || (!!b.mi-!!a.mi)); }
/* the small list above the news columns: one row per artist, next show near Michigan */
function hsTourTracker(){ if(!hsTours) return null; const rows=hsTourRows();
  const d=h('details',{className:'tourtrk', id:'tourTrk', open:LS.getItem('hs:tourOpen')!=='0'}); d.addEventListener('toggle',()=>{ try{ LS.setItem('hs:tourOpen', d.open?'1':'0'); }catch(e){} });
  const nMi=rows.filter(r=>r.mi).length;
  d.append(h('summary',{}, HS_OWN_MUSIC?'🎤 Your artists on tour near Michigan':'🎤 Pop tours near Michigan', h('span',{className:'tchip'+(nMi?' mi':'')}, rows.length+(rows.length===1?' artist':' artists')+(nMi?' · '+nMi+' in MI':''))));
  if(!rows.length) d.append(h('div',{className:'tsrc'}, HS_OWN_MUSIC?'No upcoming shows near Michigan for the '+(hsTours.artistsChecked||0)+' of your artists checked so far.':'No upcoming pop shows near Michigan for the '+(hsTours.artistsChecked||0)+' rotation artists checked.'));
  rows.forEach(r=>{ const P=r.date.split('-'); const n=hsDaysAway(r.date);
    const row=h('div',{className:'trow'+(r.mi?' mi':'')},
      h('div',{className:'tdate', 'aria-hidden':'true'}, h('span',{}, MONS[(+P[1])-1]), h('b',{}, String(+P[2])), h('span',{}, DAYS[parseYmd(r.date).getDay()])),
      h('div',{className:'tmain'},
        h('a',{className:'tart', href:r.url||r.sourceUrl||'#', target:'_blank', rel:'noopener'}, r.artist),
        h('div',{className:'tven'}, [r.venue, [r.city, r.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')+' · '+hsDayWord(r.date)+(r.time?' '+fmt12(r.time):'')),
        h('div',{className:'tchips'}, h('span',{className:'tchip'+(n<=21?' soon':'')}, n===0?'Today':n+(n===1?' day':' days')), r.mi?h('span',{className:'tchip mi'}, '📍 Michigan'):h('span',{className:'tchip sec'}, (r.area||'Nearby')+' · drive'), r.soldOut?h('span',{className:'tchip'}, 'Sold out'):null, r.postponed?h('span',{className:'tchip soon'}, 'Postponed'):null)));
    const rest=r.rest||[]; const more=rest.length+(r.extra||0);
    if(more){ const ul=h('ul',{className:'tmorelist', hidden:true}); rest.forEach(x=>ul.append(h('li',{className:x.mi?'mi':''}, nice(x.date)+' · '+[x.venue, [x.city,x.state].filter(Boolean).join(', ')].filter(Boolean).join(' · '))));
      if(r.extra) ul.append(h('li',{}, '+'+r.extra+' more on the source page'));
      const b=h('button',{type:'button', className:'tmore', 'aria-expanded':'false'}, '+'+more+' more date'+(more===1?'':'s')+' ▾');
      b.onclick=()=>{ tapHaptic(); ul.hidden=!ul.hidden; b.setAttribute('aria-expanded', String(!ul.hidden)); b.textContent='+'+more+' more date'+(more===1?'':'s')+(ul.hidden?' ▾':' ▴'); };
      row.querySelector('.tmain').append(b, ul); }
    d.append(row); });
  d.append(h('div',{className:'tsrc'}, 'Source: Ticketmaster artist pages · as of '+hsAsOf()+' · green = Michigan, the rest are Chicago / Toledo / Cleveland / Toronto drives'));
  return d; }
/* Music column: every rotation pop artist that's touring, next dates + the newest tour headline folded in (one entry per artist) */
/* back-to-back nights at one venue read as one line: "Tonight + Tue Nov 24 (2 shows)" */
function hsGroupDates(L){ const G=[]; (L||[]).forEach(x=>{ const g=G[G.length-1]; if(g && g.venue===x.venue && g.city===x.city){ g.dates.push(x.date); g.n++; } else G.push({venue:x.venue, city:x.city, st:(/^(US|CA)$/.test(x.country||'US')?(x.state||x.country):(x.country||x.state)), mi:x.mi, dates:[x.date], n:1}); });
  G.forEach(g=>{ const f=hsDayWord(g.dates[0]); g.when=g.n===1?f:(g.n===2?f+' & '+hsDayWord(g.dates[1]):f+' – '+nice(g.dates[g.n-1]))+' ('+g.n+' shows)'; }); return G; }
function hsTourDatesCard(tourNews){ if(!hsTours) return null; const today=etParts().date;
  const A=(hsTours.artists||[]).map(a=>Object.assign({}, a, {next:(a.next||[]).filter(x=>x.date>=today)}));
  const on=A.filter(a=>a.next.length), off=A.filter(a=>!a.next.length && (a.status==='no-dates'||a.status==='touring'));
  if(!on.length && !off.length) return null;
  const near=new Set(hsTourRows().map(r=>r.artist.toLowerCase()));
  const d=h('details',{className:'tourdates', open:LS.getItem('hs:tdOpen')!=='0'}); d.addEventListener('toggle',()=>{ try{ LS.setItem('hs:tdOpen', d.open?'1':'0'); }catch(e){} });
  d.append(h('summary',{}, '🗓 Tour dates · '+(HS_OWN_MUSIC?'artists you play':'rotation pop artists')+' · '+on.length+' touring'));
  on.forEach(a=>{ const box=h('div',{className:'tdart'+(near.has(a.name.toLowerCase())?' near':'')});
    const nr=hsTourRows().find(r=>r.artist.toLowerCase()===a.name.toLowerCase());
    box.append(h('div',{className:'tdh'}, h('b',{}, a.name), h('span',{className:'tchip'}, (a.total||a.next.length)+' upcoming'), nr?h('span',{className:'tchip'+(nr.mi?' mi':' sec')}, '📍 '+(nr.mi?'':'')+nr.city+' '+nice(nr.date).replace(/^\w+ /,'')):h('span',{className:'tchip sec'}, 'No Michigan-area date')));
    const G=hsGroupDates(a.next), ul=h('ul',{}); let shown=0;
    G.slice(0,3).forEach(g=>{ shown+=g.n; ul.append(h('li',{className:g.mi?'mi':''}, g.when+' · '+[g.city, g.st].filter(Boolean).join(', ')+(g.venue?' · '+g.venue:''))); });
    const left=Math.max(0,(a.total||a.next.length)-shown); if(left) ul.append(h('li',{}, h('a',{href:a.url, target:'_blank', rel:'noopener'}, '+'+left+' more date'+(left===1?'':'s')+' ↗')));
    box.append(ul);
    const tn=(tourNews||{})[a.name.toLowerCase()];
    if(tn){ box.append(h('a',{className:'tdnews', href:tn.link||'#', target:'_blank', rel:'noopener'}, '📰 ', tn.title, ' ', hsDateChip(tn.at), tn.collapsed?h('span',{className:'ncoll'}, '+'+tn.collapsed+' similar'):null)); }
    d.append(box); });
  if(off.length) d.append(h('div',{className:'tdnone'}, 'No upcoming dates listed right now: '+off.map(a=>a.name).join(', ')+'.'));
  d.append(h('div',{className:'tsrc'}, 'Source: Ticketmaster artist pages · as of '+hsAsOf()));
  return d; }
function storyCard(orig, kind){
  const shown=storyResolve(orig.slot, orig);
  const remixed=!!shown.remixed;
  const card=h('article',{className:'buzzcard'+(remixed?' remixed':''), 'data-story-slot':orig.slot, 'data-story-kind':shown.kind||'sheet'});
  const top=h('div',{className:'buzztop rxbar'});
  top.append(h('button',{className:'rxbtn', type:'button', title:'Swap in a fresh story from the bench', on:{click:()=>{ tapHaptic(); const pick=storyNext(kind, orig.slot, orig); if(pick) storyRemixTo(kind, orig.slot, pick); else toast('No more stories on the bench'); }}}, '🔀 Remix'));
  if(remixed) top.append(h('button',{className:'rxback', type:'button', on:{click:()=>{ tapHaptic(); sxDay()[orig.slot]={id:null, seen:(sxDay()[orig.slot]||{}).seen||[]}; sxSave(); rerender(); }}}, '↩ Back to original'));
  top.append(h('span',{className:'rxinfo'}, remixed ? (shown.source||'Bench backup') : 'On the sheet'));
  card.append(top);
  card.append(h('div',{className:'headline buzzhd'}, tcase(shown.title||orig.title||'')));
  const rawBody=remixed ? (shown.body||shown.recap||shown.desc||'') : (orig.lines||[]).join('\n');
  const bodyTxt=typeof stripJokeLines==='function' ? stripJokeLines(rawBody) : rawBody;
  if(bodyTxt){ const body=h('div',{className:'buzzbody'}); richLines(body, bodyTxt); card.append(body); }
  if(shown.source) card.append(h('div',{className:'buzzsrc'}, h('b',{}, shown.source)));
  if(typeof appendArticleAndJokes==='function'){
    const it=remixed?shown:(orig.item||shown);
    const merged=Object.assign({}, it||{}, (it && it.article_url==null && shown.link) ? {article_url:shown.link, article_title:(it&&it.article_title)||''} : {});
    appendArticleAndJokes(card, {sec:kind, item:(typeof hasArticleField==='function'&&hasArticleField(it))?it:merged, title:shown.title||orig.title, lines:orig.lines||[], text:rawBody, index:orig.index||0, total:orig.total||1, card:(state.sheet||{})[kind]});
  }
  const airId='sx:'+kind+':'+orig.slot+':'+(shown.id||normT(shown.title||orig.title||''));

  const host=h('div',{className:'airhost'});
  host.append(airBtn(airId, readable(shown.title||orig.title||'Story'), kind==='lifestyle'?'lifestyle':'news', false, bodyTxt));
  card.append(host);
  const keepIt={title:shown.title||orig.title, link:shown.link||(orig.item&&(orig.item.article_url||orig.item.link))||shown.article_url||'', desc:bodyTxt, recap:bodyTxt, src:shown.source||'', article_url:shown.link||(orig.item&&orig.item.article_url)||''};
  if(typeof storyKeepBar==='function'){
    const id=storyKeepId(keepIt);
    if(storyPinned(id)) card.classList.add('pinned');
    const sav=storySavedRec(id); if(sav && sav.appearOn===(typeof etParts==='function'&&etParts().date)) { card.classList.add('fromsave'); keepIt.savedFrom=sav.fromDate; }
    card.append(storyKeepBar(keepIt, kind, (kind||'').split(':')[1]||''));
  }
  return card;
}
function renderStorySec(c, kind, txt){
  const bits=typeof parseBits==='function' ? parseBits(kind, txt) : [];
  if(!bits.length){ if(txt) richLines(c, txt); return; }
  bits.forEach((s,i)=>{
    const orig={slot:kind+':'+(i+1), title:s.title, lines:s.lines||[], item:s.item||null, index:i, total:bits.length};
    c.append(storyCard(orig, kind));
  });
}

function renderNewsSuggest(view){
  if(!onAirProfile('courtney')) return;
  const cols=[{id:'local', label:'Local'},{id:'national', label:'National'},{id:'gossip', label:'Entertainment'}];
  const wrap=h('div',{className:'nsug', id:'newsSuggest'});
  wrap.append(h('h3',{className:'nsugh'}, 'Story suggestions'), h('div',{className:'nsugnote'}, 'Remix swaps in a fresh headline from the bench. Confirm before you go on air.'));
  let any=false;
  for(const col of cols){
    const kind='news:'+col.id;
    const slot='news:'+col.id;
    const bench=storyBench(kind);
    const st=sxDay()[slot];
    const orig=st && st.id ? {slot, title:'', lines:[]} : (bench[0] ? {slot, title:bench[0].title, lines:[], id:bench[0].id, source:bench[0].source, link:bench[0].link, recap:bench[0].recap} : null);
    if(!orig && !(st && st.id)) continue;
    any=true;
    const seed=orig || {slot, title:'', lines:[]};
    if(!st && bench[0]){ /* show first bench item as the starting suggestion without saving */ seed.title=bench[0].title; seed.id=bench[0].id; seed.source=bench[0].source; seed.link=bench[0].link; seed.recap=bench[0].recap; seed.lines=[bench[0].recap||bench[0].desc||'']; }
    const card=storyCard(seed, kind);
    card.prepend(h('div',{className:'nsugcol'}, col.label));
    wrap.append(card);
  }
  if(any) view.append(wrap);
}
function mvSheetBoxOffice(){ const s=state.sheet||{}; const c=(s.courtney && typeof s.courtney==='object')?s.courtney:{}; const p=c.box_office;   // v59p-chunk2: Courtney's box office pointer is wired
  let v=null; if(p && typeof p==='object'){ const k=String(p.pointer||''); v=(k && s[k] && typeof s[k]==='object')?Object.assign({}, s[k], p.title?{title:p.title}:{}):(p.content?p:null); } else if(typeof p==='string' && s[p]) v=s[p];
  if(!v && s.box_office && typeof s.box_office==='object') v=s.box_office; return (v && cleanText(v.content||'').trim())?v:null; }
function mvPick(){ const d=profileBucket(); moviePicks[d]=moviePicks[d]||{title:'', why:''}; return moviePicks[d]; }
function mvSave(){ const dates=[...new Set(Object.keys(moviePicks).map(k=>k.slice(0,10)))].sort().slice(-14);
  moviePicks=Object.fromEntries(Object.entries(moviePicks).filter(([k])=>dates.includes(k.slice(0,10))));
  lsSet('hs:moviePicks', moviePicks); }
function mvStats(m){   /* v59p-chunk2 item 5: prevRank, theaters, perTheater, totalGross, days; each optional */
  const has=v=>v!==undefined && v!==null && v!=='' && !(typeof v==='number' && !isFinite(v));
  const num=v=>{ const n=typeof v==='number'?v:Number(String(v).replace(/[$,\s]/g,'')); return isFinite(n)?n:null; };
  const money=v=>{ if(typeof v==='string' && /\$/.test(v)) return v.trim(); const n=num(v); return n===null?String(v):'$'+Math.round(n).toLocaleString('en-US'); };
  const count=v=>{ const n=num(v); return n===null?String(v):Math.round(n).toLocaleString('en-US'); };
  const out=[];
  if(has(m.prevRank)){ const n=num(m.prevRank); if(n!==null && n>0) out.push(['prevRank','Last week #'+n]); else if(/new/i.test(String(m.prevRank))) out.push(['prevRank','New this week']); }
  if(has(m.theaters)) out.push(['theaters', count(m.theaters)+' theaters']);
  if(has(m.perTheater)) out.push(['perTheater', money(m.perTheater)+' per theater']);
  if(has(m.totalGross)) out.push(['totalGross', money(m.totalGross)+' total']);
  if(has(m.days)){ const n=num(m.days); if(n!==null && n>0) out.push(['days', 'Day '+n+' in release']); }
  if(!out.length) return null;
  return h('div',{className:'mvstats'}, ...out.map(([k,t])=>h('span',{className:'mvstat', 'data-k':k}, t)));
}
function renderWeekendMovies(view){
  view.append(h('div',{className:'catline'}, 'Monday recap · presented by Devette & Ford Insurance Agency'));
  view.append(h('h2',{}, '🎬 Weekend movies'));
  const data0=moviesData; const lastSun=ymdAdd(etParts().date, -etParts().dow);   // v59p-chunk2: newest weekend = the one ending last Sunday
  const fresh=!!(data0 && data0.weekendEnd && data0.weekendEnd>=lastSun);
  const bo=mvSheetBoxOffice();
  view.append(h('p',{className:'hint'}, 'From the website, confirm with the hourly log. Box-office figures are from '+((fresh && data0.source) || (bo && !fresh ? 'today\'s sheet' : (data0&&data0.source) || 'the weekend chart'))+' — confirm before you go on air.'));
  if(bo && !fresh){ const c=h('div',{className:'mvsheet', id:'mvSheetBO'}); c.append(h('h3',{className:'mvh'}, '🎟 '+(bo.title||'Weekend Box Office')+' · from today\'s sheet')); const body=h('div',{className:'content'}); richLines(body, cleanText(bo.content||'')); c.append(body);
    if(bo.article_url) c.append(h('div',{className:'mvsrc'}, h('a',{href:bo.article_url, target:'_blank', rel:'noopener'}, (bo.article_title||'Source')+' ↗'))); view.append(c); }
  const data=(fresh || !bo) ? data0 : null;
  if(data0 && !fresh && bo) view.append(h('p',{className:'hint mvold'}, 'The movies.json list is for '+(data0.weekendLabel||data0.weekend||'an older weekend')+', so it is hidden. Showing today\'s sheet instead.'));
  if(bo && fresh){ const d=h('details',{className:'mvsheet', id:'mvSheetBO'}, h('summary',{}, '🎟 '+(bo.title||'Weekend Box Office')+' · from today\'s sheet')); const body=h('div',{className:'content'}); richLines(body, cleanText(bo.content||'')); d.append(body); view.append(d); }
  if(!data && bo){ /* sheet chart shown above */ }
  else if(!data || !((data.top5||[]).length || (data.newReleases||[]).length)){
    view.append(h('p',{className:'hint'}, 'No weekend box-office list is loaded yet.'));
  } else {
    const stale=data.weekendEnd && (function(){ const p=etParts(); const end=data.weekendEnd; return end < ymdAdd(p.date, -8) || end > p.date; })();
    view.append(h('div',{className:'mvsrc'}, (data.chart?data.chart+' · ':'')+(data.weekendLabel||''), data.sourceUrl?h('a',{href:data.sourceUrl, target:'_blank', rel:'noopener'}, ' '+ (data.source||'Source')+' ↗'):null, stale?h('div',{className:'hint'}, 'This list is for '+data.weekendLabel+' — confirm it still matches last weekend.'):null));
    if((data.top5||[]).length){
      view.append(h('h3',{className:'mvh'}, 'Box office top 5'));
      const ol=h('ol',{className:'mvlist'});
      data.top5.forEach(m=>{
        ol.append(h('li',{className:'mvcard'}, h('b',{}, m.title||''), ' · '+(m.gross||'')+(m.change && m.change!=='new'?' ('+m.change+')': m.new?' (new)':'' )+(m.weeks? ' · week '+m.weeks:''), mvStats(m)));
      });
      view.append(ol);
    }
    if((data.newReleases||[]).length){
      view.append(h('h3',{className:'mvh'}, 'New releases'));
      const ul=h('ul',{className:'mvlist'});
      data.newReleases.forEach(m=>{
        { const st=mvStats(m); ul.append(h('li',{className:'mvcard'}, h('b',{}, m.title||''), ' · '+(m.gross||'')+(m.theaters && !st? ' · '+String(m.theaters)+' theaters':'')+(m.distributor? ' · '+m.distributor:''), st)); }
      });
      view.append(ul);
    }
  }
  const st=mvPick();
  const box=h('div',{className:'mvpick', id:'mustSeePick'});
  box.append(h('h3',{className:'mvh'}, 'Your must-see pick'));
  const title=h('input',{type:'text', className:'songin', value:st.title||'', placeholder:'Movie title', 'aria-label':'Must-see movie title'});
  const why=h('textarea',{rows:3, value:st.why||'', placeholder:'Why they should see it (optional)', 'aria-label':'Must-see note'});
  const save=()=>{ const cur=mvPick(); cur.title=title.value.trim(); cur.why=why.value.trim(); mvSave(); toast('Must-see pick saved'); };
  box.append(h('label',{}, 'Title'), title, h('label',{}, 'Why it is a must-see'), why,
    h('button',{type:'button', className:'songgo', on:{click:()=>{ tapHaptic(); save(); }}}, 'Save pick'));
  if(st.title) box.append(h('div',{className:'mvsaved'}, 'On air: '+st.title+(st.why?' — '+st.why:'')));
  view.append(box);
}
function allSongList(){
  const pools=((songsData||{}).pools)||{};
  const out=[], seen=new Set();
  for(const arr of Object.values(pools)){
    for(const s of (arr||[])){
      const k=normT((s.title||'')+'|'+(s.artist||''));
      if(k && k!=='|' && !seen.has(k)){ seen.add(k); out.push(s); }
    }
  }
  return out;
}
function renderSongBattle(view){
  view.append(h('div',{className:'catline'}, 'Head to head · listeners pick the winner'));
  view.append(h('h2',{}, '⚔ Midday Song Battle'));
  view.append(h('p',{className:'hint'}, 'Two songs go head to head. One Remix swaps both as a fresh pair. Type either one in, then lock the displayed song with Use this one. From the website, confirm with the hourly log.'));
  if(typeof songRemixPair==='function'){
    const a=typeof songPick==='function'?songPick('battleA'):null;
    const b=typeof songPick==='function'?songPick('battleB'):null;
    const changed=!!((a&&a.from&&a.from!=='sheet')||(b&&b.from&&b.from!=='sheet'));
    const bar=h('div',{className:'rxbar battle-rx'});
    bar.append(h('button',{className:'rxbtn', type:'button', title:'Swap both songs for a fresh matched pair', on:{click:()=>{ if(typeof tapHaptic==='function') tapHaptic(); songRemixPair(); }}}, '🔀 Remix'));
    if(changed) bar.append(h('button',{className:'rxback', type:'button', on:{click:()=>{ if(typeof tapHaptic==='function') tapHaptic(); if(typeof songBackPair==='function') songBackPair(); }}}, "↩ Today's originals"));
    bar.append(h('span',{className:'rxinfo'}, 'Remixes both songs as a pair'));
    view.append(bar);
  }
  try{ const bh=b59BattleHeader(); if(bh) view.append(bh); }catch(e){ console.warn('battle title', e); }
  if(typeof songPanel==='function'){ view.append(songPanel('battleA')); view.append(songPanel('battleB')); }
}

function firstShift(p=etParts()){ return weekdayShifts(p)[0]||null; }
function isTruceShift(p=etParts()){ const sh=currentShift(p), f=firstShift(p); return !!(sh && f && sh.id===f.id && !sh.ended); }
function shiftPossessive(n){ n=String(n||'Shift'); return /s$/i.test(n)?n+"'":n+"'s"; }
function parseBucketDate(k){ const m=String(k||'').match(/^(\d{4}-\d{2}-\d{2})(?:#([A-Za-z0-9_-]+))?$/); return m?{date:m[1], shift:m[2]||''}:{date:String(k||''), shift:''}; }
function shiftBucket(date, shiftId){ return shiftId?String(date)+'#'+shiftId:String(date); }
function currentShiftBucket(p=etParts()){ const sh=currentShift(p); return shiftBucket(p.date, sh&&sh.id); }
function shiftIdAt(when){
  try{
    const d=when instanceof Date?when:(when?new Date(when):nowDate());
    if(isNaN(d.getTime())) return (currentShift()||{}).id||'';
    const sh=currentShift(etParts(d));
    return (sh&&sh.id)||'';
  }catch(e){ return ''; }
}
function fmtHmPretty(hm){
  const [H,M]=normHm(hm,'00:00').split(':').map(Number);
  const ap=H>=12?'PM':'AM'; const h=H%12||12;
  return M?h+':'+String(M).padStart(2,'0')+' '+ap:h+' '+ap;
}
function fmtShiftHours(sh){
  if(!sh) return '';
  if(sh.start==='00:00') return 'until '+fmtHmPretty(sh.end);
  return fmtHmPretty(sh.start)+'–'+fmtHmPretty(sh.end);
}
function shiftLabel(sh){
  if(!sh) return '';
  const who=shiftPossessive(sh.name)+' shift';
  const hrs=fmtShiftHours(sh);
  return sh.ended?(who+' · ended'):(hrs?who+' · '+hrs:who);
}
function shiftById(id, p=etParts()){ return weekdayShifts(p).find(s=>s.id===id)||null; }
function renderShiftLabel(){ if(hsHides('showClock')){ const w=document.getElementById('whoShift'); if(w){ w.hidden=true; w.textContent=''; } const sc=document.getElementById('shiftSched'); if(sc){ sc.hidden=true; sc.innerHTML=''; } return; }
  const el=document.getElementById('whoShift'); if(!el) return;
  const p=etParts();
  if(typeof isShowDay==='function' && !isShowDay(p)){ el.hidden=true; el.textContent=''; const sc=document.getElementById('shiftSched'); if(sc){ sc.hidden=true; sc.innerHTML=''; } return; }
  const sh=currentShift(p);
  const view=typeof viewProfile==='function' ? viewProfile(p) : (sh && sh.id);
  if(!sh && !view){ el.hidden=true; el.textContent=''; if(typeof renderShiftSched==='function') renderShiftSched(p, sh); return; }
  el.hidden=false;
  let t=sh?shiftLabel(sh):'';
  if(view && sh && view!==sh.id){ t=(t?t+' · ':'')+'viewing '+(typeof showTabLabel==='function'?showTabLabel(view):view); }
  el.textContent=t;
  const viewSh=typeof viewedShift==='function'?viewedShift(p):sh;
  if(typeof renderShiftSched==='function') renderShiftSched(p, viewSh||sh);
}
function pruneByDate(obj, n=14){
  const dates=[...new Set(Object.keys(obj||{}).map(k=>String(k).slice(0,10)))].filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)).sort().slice(-n);
  return Object.fromEntries(Object.entries(obj||{}).filter(([k])=>dates.includes(String(k).slice(0,10))));
}
function normalizeShiftKey(bucket, when){
  const b=parseBucketDate(bucket);
  if(!b.date) return String(bucket||'');
  if(b.shift) return bucket;
  const sid=shiftIdAt(when)||((typeof firstShift==='function'&&firstShift())||{}).id||'truce';
  return shiftBucket(b.date, sid);
}
function migrateShiftMap(obj, timeOf){
  if(!obj||typeof obj!=='object') return obj;
  for(const k of Object.keys(obj)){
    const b=parseBucketDate(k);
    if(!b.date || b.shift || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) continue;
    const items=obj[k]||{};
    for(const [id,val] of Object.entries(items)){
      const nk=normalizeShiftKey(k, typeof timeOf==='function'?timeOf(val):val);
      obj[nk]=obj[nk]||{};
      if(obj[nk][id]==null){
        obj[nk][id]=(val&&typeof val==='object'&&!Array.isArray(val))?Object.assign({},val,{sh:val.sh||parseBucketDate(nk).shift}):val;
      }
    }
    delete obj[k];
  }
  return obj;
}
function migratePersonSaves(){ /* Truce 11/19: saves/holds belong to one person. Everything saved before this build was AJ's. */
  try{
    if(typeof holds==='object' && holds && !Array.isArray(holds)){ let ch=false;
      for(const k of Object.keys(holds)){ if(k.indexOf('#')>=0) continue; const nk=k+'#truce'; holds[nk]=holds[nk]||{};
        for(const [id,o] of Object.entries(holds[k]||{})) if(!holds[nk][id]) holds[nk][id]=o;
        delete holds[k]; ch=true; }
      if(ch) lsSet('hs:holds', holds); }
    if(typeof savedMap==='object' && savedMap){ let ch=false;
      for(const o of Object.values(savedMap)){ if(o && typeof o==='object' && !o.profile){ o.profile='truce'; ch=true; } }
      /* v59n / Truce 11/25: two Share-menu items from his phone landed on
         Courtney's and Cali's lists because the open host tab owned the save.
         Move those two back to AJ. Idempotent. */
      for(const id of ['smwohl9n6izvr','smwpvqao9tirm']){
        const o=savedMap[id];
        if(o && typeof o==='object' && o.profile && o.profile!=='truce'){ o.profile='truce'; o.upd=new Date().toISOString(); ch=true; }
      }
      if(ch) lsSet('hs:saved', savedMap); }
  }catch(e){ console.warn('migratePersonSaves', e); } }
function migrateShiftBuckets(){
  if(typeof migratePersonSaves==='function') migratePersonSaves();
  if(typeof reads!=='undefined') reads=migrateShiftMap(reads, v=>v);
  if(typeof linerUsed!=='undefined') linerUsed=migrateShiftMap(linerUsed, v=>v);
  if(typeof air!=='undefined') air=migrateShiftMap(air, e=>e&&e.t);
}
function shiftEscalation(sh, p=etParts()){
  const s=spSettings(); const early=s.earlyAt||'07:00', dead=s.deadline||'09:00';
  if(!sh) return {warnAt:early, dueAt:dead, by:dead};
  // Same pattern as Truce: bigger and banner sit the same distance before this shift's end
  // as 7 AM and 9 AM sit before a 10 AM end (3 hours / 1 hour with the default times).
  const first=firstShift(p); const firstEnd=hmMin(first?first.end:'10:00');
  const warnOff=Math.max(0, firstEnd-hmMin(early)), dueOff=Math.max(0, firstEnd-hmMin(dead));
  const start=hmMin(sh.start), end=hmMin(sh.end);
  return {warnAt:minHm(Math.max(start, end-warnOff)), dueAt:minHm(Math.max(start, Math.min(end, end-dueOff))), by:sh.end};
}
function readFreq(id){
  const sp=(typeof spById==='function')?spById(id):null; if(!sp) return 'shift';
  const f=String(sp.freq||sp.oncePer||'').toLowerCase();
  if(f==='day'||f==='daily'||f==='once-a-day'||f==='once per day') return 'day';
  if(f==='shift'||f==='once-per-shift'||f==='once per shift') return 'shift';
  return 'shift';
}
function readKey(id){
  const p=etParts();
  if(id && readFreq(id)==='shift'){ const sh=currentShift(p); if(sh) return p.date+'#'+sh.id; }
  return p.date;
}
function pruneReads(obj){ return pruneByDate(obj, 14); }
function readAt(id){ const r=reads[readKey(id)]; return r && r[id]; }
function isRead(id){ return !!readAt(id); }
function spById(id){ return allSponsors().find(s=>s.id===id) || (typeof stAsSp==='function' ? stAsSp(id) : null) || (typeof gvAsSp==='function' ? gvAsSp(id) : null); }
function setRead(id, on, quiet){
  const k=readKey(id); const sp=spById(id)||{name:id};
  reads[k]=reads[k]||{};
  if(on){ reads[k][id]=new Date().toISOString(); logSp('✅ Read done: '+sp.name+' ('+fmtTime(reads[k][id])+')'); try{ if(typeof ajNoteAdd==='function') ajNoteAdd('read', sp.short||sp.name||id, id, 'reads'); }catch(e){} }
  else { delete reads[k][id]; logSp('↩️ Read un-ticked: '+sp.name); }
  if(typeof airSet==='function' && isTruceShift()) airSet('rd:'+id, on, (sp.giveaway?'Giveaway: ':sp.station?'Station read: ':'Sponsor read: ')+(sp.wrapTitle||sp.name||id), 'reads', true, (sp.giveaway||sp.station)?(sp.wrapBody||(typeof readable==='function'?readable(sp.read):sp.read)):sp.read);
  reads=pruneReads(reads);
  lsSet('hs:reads', reads);
  if(on && !quiet) toast((sp.short||sp.name)+' read ✓ '+fmtTime(reads[k][id]), ()=>setRead(id,false,true));
  refreshSponsorUI(true);
}
// show days: Mon–Fri minus the off-day list (holidays). Default list = New Year's, Thanksgiving, Christmas (this year + next)
function nthDow(y,m,dow,n){ const d=new Date(Date.UTC(y,m,1)); const off=(dow-d.getUTCDay()+7)%7; return new Date(Date.UTC(y,m,1+off+7*(n-1))).toISOString().slice(0,10); }
function defaultOffDays(){ const y=+etParts().date.slice(0,4); const out=[];
  for(const yy of [y,y+1]) out.push(yy+'-01-01 New Year\'s Day', nthDow(yy,10,4,4)+' Thanksgiving', yy+'-12-25 Christmas');
  return out.filter(l=>l.slice(0,10)>=etParts().date || l.slice(0,4)==String(y)); }
function offDayLines(){ const o=spSettings().offDays; return Array.isArray(o) ? o : defaultOffDays(); }
function offDayMap(){ const m={}; for(const l of offDayLines()){ const x=String(l).match(/^(\d{4}-\d{2}-\d{2})\s*(.*)$/); if(x) m[x[1]]=x[2]||'Off day'; } return m; }
function isShowDay(p=etParts()){ const s=spSettings(); return (s.showDays||[1,2,3,4,5]).includes(p.dow) && !offDayMap()[p.date]; }
function readPhase(){ const p=etParts(); if(!isShowDay(p)) return 'off';
  const sh=currentShift(p); if(!sh || sh.ended) return 'over';
  const e=shiftEscalation(sh,p);
  if(p.hm < e.warnAt) return 'early'; if(p.hm < e.dueAt) return 'warn'; return 'due'; }
function overdueList(){ const p=etParts(); const sh=currentShift(p);
  if(!isTruceShift(p)) return [];
  const e=shiftEscalation(sh,p); if(p.hm < e.dueAt) return [];
  return activeSponsors().filter(sp=>!isRead(sp.id)); }
function isDue(id){ return overdueList().some(s=>s.id===id); }
function tickButton(sp, after){
  const done=isRead(sp.id); const per=readFreq(sp.id)==='shift';
  const b=h('button',{className:'tickbtn'+(done?' done':''), type:'button'}, h('span',{className:'tbox'}, done?'✓':''),
    done ? (per?'Read this shift ✓ ':'Read today ✓ ')+fmtTime(readAt(sp.id))+' · tap to undo' : (per?'Read this shift':'Read today'));
  b.setAttribute('aria-pressed', String(done));
  b.onclick=()=>{ setRead(sp.id, !isRead(sp.id)); if(after) after(); };
  return b;
}
function sponsorCardsFor(view, key, text){
  const list=[]; const add=a=>a.forEach(s=>{ if(!list.some(x=>x.id===s.id)) list.push(s); });
  if(key==='vibe' || WEATHER_RE.test(text)) add(sponsorsFor('weather'));
  const re=studioRe(); if(re && re.test(text)) add(sponsorsFor('studio-line'));
  const low=text.toLowerCase(); add(activeSponsors().filter(s=>(s.keywords||[]).some(k=>k && low.includes(String(k).toLowerCase()))));
  for(const sp of list){
    if(isRead(sp.id)){ view.append(h('div',{className:'spdone'}, '✓ '+(sp.short||sp.name)+' read at '+fmtTime(readAt(sp.id)), h('button',{type:'button', on:{click:()=>setRead(sp.id,false)}},'Undo'))); continue; }
    view.append(h('div',{className:'spcard'+(isDue(sp.id)?' due':'')}, h('div',{className:'who'}, (sp.icon||'⭐')+' Sponsor read · '+sp.name+(isDue(sp.id)?' · OVERDUE':'')),
      h('div',{className:'copy'}, sp.read), tickButton(sp)));
  }
}
function openRead(id){ const sp=spById(id); if(!sp) return;
  $('#readTitle').textContent=(sp.icon||'⭐')+' '+sp.name;
  const copy=$('#readCopy'); copy.textContent=''; if(sp.id==='gv-sugar-ray-announce') copy.append(sugWinList(), h('button',{type:'button', className:'suglink', on:{click:()=>{ $('#readModal').classList.remove('on'); openSugar(); }}}, sugWinNames().length<SUG_WIN_MAX?'Pick winners':'Change winners'));
  else if(typeof richText==='function') richText(copy, sp.read||''); else copy.textContent=sp.read||'';
  const t=$('#readTick'); t.innerHTML=''; t.append(tickButton(sp, ()=>{ if(isRead(sp.id)) setTimeout(()=>$('#readModal').classList.remove('on'),500); else openRead(id); }));
  const re=typeof studioRe==='function'?studioRe():null; if(re) re.lastIndex=0;
  if(re && re.test(sp.read||'')){
    for(const s of sponsorsFor('studio-line')){
      if(s.id===sp.id) continue;
      t.append(h('div',{className:'spcard', style:'margin-top:12px'},
        h('div',{className:'who'}, (s.icon||'✈️')+' '+s.name+' · triggered by the studio line'),
        h('div',{className:'copy'}, s.read), tickButton(s, ()=>openRead(id))));
    }
  }
  let log=$('#readGvLog');
  if(!log){ log=h('div',{id:'readGvLog'}); t.after(log); }
  else if(log.previousElementSibling!==t) t.after(log);
  if(sp.giveawayId && !sp.announce && typeof renderGvWinLog==='function') renderGvWinLog(sp.giveawayId, log);
  else log.innerHTML='';
  $('#readModal').classList.add('on'); }
$('#readClose').onclick=()=>$('#readModal').classList.remove('on');
let toastT=null;
function toast(text, undo, tag){ if(undo && window.__nl && window.__nl.keepUndo) undo=window.__nl.keepUndo(text, undo, tag);   // the new layout keeps the Undo after the message goes
  $('#toastText').textContent=text; const u=$('#toastUndo'); u.style.display=undo?'':'none';
  u.onclick=()=>{ $('#toast').classList.remove('on'); if(undo) undo(); }; $('#toast').classList.add('on');
  clearTimeout(toastT); toastT=setTimeout(()=>$('#toast').classList.remove('on'), window.__nl?6000:10000); }
function renderWxSponsor(){ const box=$('#wxSponsor'); box.innerHTML='';
  if(!(state.sheet && state.sheet.weather) && !liveWx.obs) return;
  for(const sp of sponsorsFor('weather')){ if(isRead(sp.id)) continue;
    box.append(h('button',{className:'sptag'+(isDue(sp.id)?' due':''), type:'button', title:sp.read, on:{click:()=>openRead(sp.id)}}, (sp.icon||'⭐')+' '+(sp.short||sp.name)+' · read')); } }
function renderStudio(){ if(hsHides('studioLine')){ const sl=document.getElementById('studioSlot'); if(sl) sl.innerHTML=''; return; } const slot=$('#studioSlot'); slot.innerHTML=''; const line=spSettings().studioLine; if(!line) return;
  const all=sponsorsFor('studio-line'), due=all.filter(s=>!isRead(s.id));
  slot.append(h('button',{className:'studiochip', type:'button', title:due.length?'Studio line · tap for the sponsor read':'Studio line', on:{click:()=>{ if(due[0]) openRead(due[0].id); }}},
    h('span',{className:'ph'}, '📞 '+line), ...due.map(s=>h('span',{className:'sp'}, s.icon?h('span',{'aria-hidden':'true'},s.icon):null, h('span',{}, s.read))),
    ...(!due.length && all.length ? [h('span',{className:'done'}, '✓ '+all.map(s=>s.short||s.name).join(', ')+' read')] : []))); }
/* +sugarray: daily-sheet promo-* cards (e.g. promo-sugarray, promo-gavin) were kept out of the swipe slider for #readStrip but never drawn there. Draw them at the top of #readStrip in sheet order, tap to open the read. Skips promo cards whose station read chip is already in the strip (Dance Party, Teacher of the Month, Kurtz). */
function sheetPromoAll(){ const s=state.sheet; const out=[]; if(!s || typeof s!=='object') return out;
  for(const [k,v] of Object.entries(s)){ if(!/^promo[-_]/i.test(k) || !v || typeof v!=='object') continue;
    out.push({id:'sheet:'+k, key:k, title:String(v.title||k).replace(/^\s*promo\s*reads?\s*:\s*/i,'').trim()||k, text:String(v.content||v.body||'').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'')}); }
  return out; }
/* A sheet's promo card says its own kill date ("KILL 12/31"). Past it, the card goes away even if the sheet still carries it. */
function promoExpired(p){ const m=String(p.text||'').match(/\bKILL:?\s*(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i); if(!m) return false;
  const day=clipDate(); let k=normKill(m[1], day);
  if(!/\/\d+\//.test(m[1]) && k<dateAdd(day,-180)) k=(+k.slice(0,4)+1)+k.slice(4);   // a December sheet with a January kill date
  return !killLive(k); }
function sheetPromoReads(){
  const live=(typeof liveStationReads==='function') ? liveStationReads() : [];
  return sheetPromoAll().filter(p=>{ if(promoExpired(p)) return false; const slug=p.key.replace(/^promo[-_]/i,'').toLowerCase();
    if(slug && live.some(r=>String(r.id||'').toLowerCase().includes(slug))) return false;
    if(/^sugar[-_]?ray$/.test(slug) && gvAnnounceToday('gv-sugar-ray')) return false;   // winner day: the winners item below is the whole read
    return !isRead(p.id); }); }
function openSheetPromo(id){ const p=sheetPromoAll().find(x=>x.id===id); if(!p) return;
  $('#readTitle').textContent='\ud83d\udce3 '+p.title;
  const copy=$('#readCopy'); copy.textContent=''; if(gavinSlimIs(p)) gavinSlimFill(copy, p); else if(typeof richText==='function') richText(copy, p.text); else copy.textContent=p.text;   /* +gavinslim */
  const t=$('#readTick'); t.innerHTML='';
  const done=isRead(id);
  const b=h('button',{className:'tickbtn'+(done?' done':''), type:'button'}, h('span',{className:'tbox'}, done?'\u2713':''), done?'Read this shift \u2713 '+fmtTime(readAt(id))+' \u00b7 tap to undo':'Read this shift');
  b.setAttribute('aria-pressed', String(done));
  b.onclick=()=>{ setRead(id, !isRead(id)); $('#readModal').classList.remove('on'); renderReadStrip(); };
  t.append(b);
  const log=$('#readGvLog'); if(log) log.innerHTML='';
  $('#readModal').classList.add('on'); }
/* +gavinslim: one lean Gavin entry on winner day. The promo-gavin sheet card and the giveaways.json winners chip said the same thing, and the promo card dumped its whole read on the strip. Merge them: slim strip lines, big lines in the opened read, the board note + full text behind More. Data is untouched. */
function gavinSlimIs(p){ return !!(p && /^promo[-_]gavin/i.test(p.key||'')); }
function gavinSlimWinners(){ const out=[]; try{ if(typeof gdLoad==='function'){ const o=gdLoad(); const wk=(typeof gdWinKeys==='function')?gdWinKeys(o):[]; for(const k of wk){ const w=o.win[k]; const n=String((w&&w.n)||'').trim(); if(n && !(typeof gdIsNW==='function' && gdIsNW(n))) out.push({ord:(+k)+2, name:n}); } } }catch(e){} return out; }
function gavinSlimGiveaway(){ try{ return allGiveaways().find(x=>x.id==='gv-gavin-degraw')||null; }catch(e){ return null; } }
function gavinSlimPairs(){ const g=gavinSlimGiveaway(); return (g && +g.pairs) ? +g.pairs : 5; }
function gavinSlimPrize(){ const g=gavinSlimGiveaway(); return (g && g.prize) ? String(g.prize) : ''; }
function gavinSlimShow(){ const g=gavinSlimGiveaway(); return (g && g.eventName) ? String(g.eventName) : ''; }
function gavinSlimStripLines(){ const n=gavinSlimPairs(), w=gavinSlimWinners(); return 'Announce the '+n+' winners today \u00b7 '+n+' pairs of tickets'+(w.length?' \u00b7 '+w.length+' winner name'+(w.length===1?'':'s')+' in the Gavin panel':''); }
function gavinSlimFill(copy, p){
  const n=gavinSlimPairs(), w=gavinSlimWinners();
  const box=h('div',{className:'gdslim', id:'gdSlimRead'});
  box.append(h('div',{className:'gsl big'}, '\ud83c\udfc6 Announce the '+n+' Gavin DeGraw winners today'));
  const prize=gavinSlimPrize();
  box.append(h('div',{className:'gsl'}, '\ud83c\udf9f '+(prize || (n+' pairs of tickets'))));
  const lines=String(p.text||'').split('\n').map(x=>x.trim()).filter(Boolean);
  const rd=lines.find(x=>/WINNERS READ/i.test(x));
  const m=rd && rd.match(/"([\s\S]+)"/);
  const readTxt=m?m[1]:(rd?rd.replace(/^[^:]*:\s*/,''):'');
  if(w.length){ const wl=h('div',{className:'gswins'}); wl.append(h('div',{className:'gsl'}, 'Winners picked in the Gavin panel:')); for(const x of w) wl.append(h('div',{className:'gsl big'}, x.ord+'. '+x.name)); box.append(wl); }
  else if(/\[NAME 1\]/.test(readTxt)) box.append(h('div',{className:'gsl sm'}, 'Names: fill in from the studio'));
  if(readTxt) box.append(h('div',{className:'gsread'}, '\ud83d\udce3 '+readTxt));
  const more=h('details',{className:'gsmore'}, h('summary',{}, 'More \u00b7 board note + full text'));
  const show=gavinSlimShow(); if(show) more.append(h('div',{className:'gsnote'}, '\ud83d\udcc5 '+show));
  for(const l of lines){ if(l===rd) continue; if(/^PROMO READ:/i.test(l)) continue; more.append(h('div',{className:'gsnote'}, l)); }
  more.append(h('div',{className:'gsnote full'}, p.text));
  const g=gavinSlimGiveaway(); if(g && g.announceText) more.append(h('div',{className:'gsnote'}, g.announceText));
  box.append(more);
  box.append(h('button',{type:'button', className:'gslink', on:{click:()=>{ $('#readModal').classList.remove('on'); if(typeof openGavin==='function') openGavin(); }}}, '\ud83c\udfa4 Open Gavin contest panel (winners, signups)'));
  copy.textContent=''; copy.append(box);
}
let readsOpen=false;   // the reads bar starts slim; stays open once tapped, until the app reloads
function renderReadStrip(){ if(hsHides('promos')){ const rs=document.getElementById('readStrip'); if(rs){ rs.hidden=true; rs.innerHTML=''; } return; } const box=$('#readStrip'); if(!box) return; const rp=readPhase(); const sh=currentShift();
  const live=(rp!=='off' && rp!=='over');
  const stl=(live && typeof liveStationReads==='function') ? liveStationReads().filter(r=>!isRead(r.id)).map(r=>stAsSp(r.id)) : [];
  const gvl=(live && typeof liveGiveawayTicks==='function') ? liveGiveawayTicks().filter(sp=>!isRead(sp.id)) : [];
  const hot=typeof gvIsHot==='function' && gvIsHot();
  const ph=(rp==='due' && (stl.length||gvl.length)) ? 'warn' : rp;   // station reads / giveaways stop at the "bigger" stage; only sponsors get the banner
  const inFirst=isTruceShift();
  const sps=live ? activeSponsors().filter(sp=>{
    if(isRead(sp.id)) return false;
    if(readFreq(sp.id)==='shift') return rp==='early'||rp==='warn';
    return inFirst && (rp==='early'||rp==='warn');
  }) : [];
  const jqShow=typeof jqInSeason==='function' && jqInSeason();
  const prl=(typeof sheetPromoReads==='function') ? sheetPromoReads() : [];   /* +sugarray */
  if(prl.some(gavinSlimIs)){ for(let i=gvl.length-1;i>=0;i--){ if(gvl[i] && gvl[i].announce && gvl[i].giveawayId==='gv-gavin-degraw') gvl.splice(i,1); } }   /* +gavinslim: merged into the promo-gavin card */
  const list=[...prl.map(p=>({id:p.id, name:p.title, short:p.title, icon:'📣', read:p.text, promoCard:true})), ...gvl, ...sps, ...stl];
  const was=box.hidden;   const sig=(state.date||'')+'|'+(state.sheet?'s':'')+'|'+ph+'|'+(sh?sh.id+(sh.ended?':ended':''):'none')+'|'+(hot?'hot':'')+'|'+((typeof gdStripShow==='function'&&gdStripShow())?'gd':'')+'|'+(list.some(x=>x.id==='gv-sugar-ray-announce')?sugWinNames().join(';'):'')+'|'+list.map(x=>x.id+(x.giveaway&&typeof gvWinTag==='function'?':'+gvWinTag(x):'')).join(',');
  if(box.dataset.sig===sig && !box.hidden===!!(list.length||(typeof gdStripShow==='function'&&gdStripShow()))) return;
  box.dataset.sig=sig; box.innerHTML=''; box.className=(ph==='over'?'early':ph)+(hot?' gvhot':'');
  if(!list.length && !(typeof gdStripShow==='function'&&gdStripShow())){ box.hidden=true; if(!was) setHdr(); return; }
  const onlyGv=gvl.length && !stl.length && !list.some(x=>!x.giveaway && !x.station);
  const shiftLine=sh && !sh.ended ? shiftLabel(sh) : '';
  const label=h('span',{className:'rsl', id:'rsShift'}, hot && gvl.some(x=>!x.announce) ? '🎟 Listening appointment' : onlyGv && !stl.length ? '🎟 Giveaways today' : shiftLine || (ph==='warn' ? '⏰ Ad reads due by '+fmt12((spSettings().deadline||'09:00')) : 'Ad reads today'));
  /* Slim bar: count + what's next, tap for the full cards. A live listening appointment is timed, so it stays outside the fold. */
  const isNow=sp=>hot && sp.giveaway && !sp.announce;
  const folded=list.filter(sp=>!isNow(sp));
  const body=h('div',{className:'rsbody'});
  const fold=h('details',{className:'rsfold', open:readsOpen},
    h('summary',{}, h('span',{className:'rscount'}, folded.length ? '📣 '+folded.length+(folded.length===1?' read left':' reads left') : '🎟 Contests'), label,
      folded.length ? h('span',{className:'rsnext'}, 'Next: '+(folded[0].short||folded[0].name)) : null, h('span',{className:'rsarr','aria-hidden':'true'}, '▾')), body);
  fold.addEventListener('toggle',()=>{ readsOpen=fold.open; });
  for(const sp of list){
    const sug=sp.id==='gv-sugar-ray-announce';   // names only
    const showCopy=ph==='warn' || ph==='due' || !!sp.giveaway;
    const per=readFreq(sp.id)==='shift';
    const rsb=h('div',{className:'rsb'+(sp.station?' st':'')+(sp.giveaway?' gv':'')+(sp.announce?' gvwin':'')+(sug?' sug':'')+(sp.promoCard?' pr':'')+(sp.promoCard && gavinSlimIs(sheetPromoAll().find(x=>x.id===sp.id))?' gslim':''), 'data-read-id':sp.id});
    rsb.append(
      h('button',{className:'rsn', type:'button', on:{click:()=>sp.promoCard?openSheetPromo(sp.id):openRead(sp.id)}},
        h('span',{className:'ri','aria-hidden':'true'}, sp.icon||'⭐'), h('span',{className:'rn'}, sp.short||sp.name),
        sug ? null : sp.giveaway ? h('span',{className:'rtag'}, typeof gvWinTag==='function'?gvWinTag(sp):(sp.announce?'winners':'1/day')) : (sp.station || per ? h('span',{className:'rtag'}, per?'once/shift':'1/day') : null),
        (sp.promoCard && gavinSlimIs(sheetPromoAll().find(x=>x.id===sp.id))) ? h('span',{className:'rc long gslimrc'}, gavinSlimStripLines()) : showCopy ? h('span',{className:'rc'+((sp.station||sp.giveaway)?' long':'')}, sug ? (sugWinNames().join(' · ')||'Names not on this device') : sp.giveaway ? (sp.shortLine||sp.read) : (sp.station ? readable(sp.read) : sp.read)) : null),   /* +gavinslim */
      h('button',{className:'rsk', type:'button', 'aria-label':'Mark '+(sp.short||sp.name)+' read', title:per?'Done: hide until the next shift':'Done: hide until next show day', on:{click:()=>{ tapHaptic(); setRead(sp.id,true); }}}, '✓'));
    try{ if(sp.giveaway && !sug && typeof flagBtn==='function'){ const fid='fl:gv:'+String(sp.id||''); rsb.setAttribute('data-flag-id', fid); rsb.append(flagBtn({id:fid, kind:'giveaway', title:sp.short||sp.name||'Giveaway', tab:sp.tagSection||'', jump:{sel:'[data-flag-id="'+fid+'"]', tab:sp.tagSection||''}})); } }catch(e){}
    (isNow(sp)?box:body).append(rsb);
  }
  if(typeof sugStripShow==='function' && sugStripShow()) body.append(sugOpenBtn());   /* +sugarcontest */
  if(typeof gdStripShow==='function' && gdStripShow()) body.append(gdOpenBtn());   /* +gavinmain: Gavin took Jonas's top-strip spot; Jonas is in ☰ Menu → Past contests */
  if(body.childNodes.length) box.append(fold);
  box.hidden=false; setHdr(); }
function fmt12(hm){ const [H,M]=String(hm).split(':').map(Number); return ((H%12)||12)+(M?':'+String(M).padStart(2,'0'):'')+(H<12?' AM':' PM'); }
function renderBanner(){ renderReadStrip(); const due=overdueList(); const b=$('#spBanner');
  if(!due.length){ if(b.classList.contains('on')){ b.classList.remove('on'); setHdr(); } return; }
  $('#spBannerText').textContent='⚠ Sponsor read still due: '+due.map(s=>s.short||s.name).join(', ');
  $('#spBannerBtn').onclick=()=>openRead(due[0].id);
  if(!b.classList.contains('on')){ b.classList.add('on'); setHdr(); } }
let lastEtDate=etParts().date, lastShiftSig=(currentShift()||{}).id||'';
function refreshSponsorUI(withView){ if(window.__nl) __nl.changed(); if(typeof expireViewOv==='function') expireViewOv(); if(typeof renderShowTabs==='function') renderShowTabs(); if(typeof renderShiftLabel==='function') renderShiftLabel(); if(typeof renderGuests==='function') renderGuests(); if(typeof renderWeekCal==='function') renderWeekCal(); renderWxSponsor(); renderStudio(); renderBanner(); renderCountdowns();
  if(withView){ renderTicker(); if(typeof renderTabs==='function') renderTabs(); if(state.sheet){ const y=scrollY; renderView(); window.scrollTo(0,y); } } }
/* v59q-audiodate: an app left open (or a phone PWA resumed from the background) since yesterday kept yesterday's sheet and clips; onNewDay only re-rendered. On a new ET day, on resume, and every 2 min, re-read sheets.json and load the newest sheet when it's newer than the one shown. Never swaps mid-clip. Only in Latest mode (a picked date stays put). */
let hsFreshAt=0;
async function hsFreshSheet(force){
  if(!isHttp || state.mode!=='latest') return;
  if(!force && Date.now()-hsFreshAt<60000) return;
  if(typeof hsIsPlaying==='function' && hsIsPlaying()) return;
  if(!force && state.sheet && hsLiveBusy()) return;   // someone is using the page: the next check gets it
  hsFreshAt=Date.now();
  try{ await loadIndex(); }catch(e){ return; }
  const want=sheetIndex && sheetIndex.latest; const have=state.date || (state.sheet && sheetDate(state.sheet)) || '';
  if(want && /^\d{4}-\d{2}-\d{2}$/.test(want) && (!have || want>have) && state.mode==='latest'){ await load(null); if(typeof renderDays==='function') renderDays(); }
}
setInterval(()=>{ if(!document.hidden) hsFreshSheet(false); }, 120000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) hsFreshSheet(false); });
addEventListener('pageshow',e=>{ if(e.persisted) hsFreshSheet(true); });
/* +liveupdate: an open page picks up whatever was just published, with no reload.
   GitHub Pages stamps every file with a new time on each publish, so one small request a minute (headers only) says whether anything went out.
   Only then are the files this page uses downloaded again, and only the ones whose text really changed are put on screen.
   Nothing is swapped while a clip plays or someone is using the page; it goes in at the next quiet moment. Weather has its own timers. */
const HS_QUIET_MS=20000, HS_LEFT_MS=10*60000;
let hsTouchAt=0, hsLiveStamp='', hsLiveRunning=false, hsLiveTimes=0, hsLiveNew=new Map();
for(const ev of ['pointerdown','touchstart','keydown','wheel','touchmove']) document.addEventListener(ev,()=>{ hsTouchAt=Date.now(); },{capture:true,passive:true});
function hsLiveBusy(){
  if(typeof hsIsPlaying==='function' && hsIsPlaying()) return true;
  const idle=Date.now()-hsTouchAt; if(idle<HS_QUIET_MS) return true; if(idle>=HS_LEFT_MS) return false;
  const g=getSelection();   // a box, a card, typing or a highlight left open holds it until nobody has touched the page for a while
  return !!(document.querySelector('.modal.on,.ncard.open') || hsTypingEl() || (g && !g.isCollapsed)); }
const hsLiveSheetFile=()=>fileFor(state.mode==='latest'?null:state.date);
const HS_LIVE={   // file: what reads it and redraws
  'station.json':()=>r1LoadStation(), 'sponsors.json':()=>loadSponsorDefaults(), 'countdowns.json':()=>loadCountdownDefaults(), 'station-reads.json':()=>loadStationReads(),
  'giveaways.json':()=>loadGiveaways(), 'guests.json':()=>loadGuests(), 'schedules.json':()=>loadSchedules(), 'movies.json':()=>loadMovies(), 'days.json':()=>loadDays(),
  'ticker.json':()=>loadTicker(true), 'curation.json':()=>b59LoadCuration(), 'scores-context.json':()=>fetchScoresCtx(), 'events.json':()=>b59LoadEvents(), 'concerts.json':()=>b59LoadConcerts(),
  'tours.json':()=>hsLoadTours(), 'events-feed.json':()=>evLoad(), 'pools.json':()=>loadPools(), 'songs.json':()=>loadSongs(), 'onair.json':()=>b59LoadOnair(), 'studioline.json':()=>studioqLoad(),
  'song-db.json':()=>{ r1SongDb=null; }, 'archive-index.json':()=>{ r1Arch=null; }, 'played-summary.json':()=>{ b59PlayedSum=null; } };
async function hsLiveStampNow(){ const r=await fetch('sheets.json?t='+Date.now(),{method:'HEAD', cache:'no-store'}); if(!r.ok) throw new Error('HTTP '+r.status); return r.headers.get('last-modified')||r.headers.get('etag')||''; }
async function hsLiveCheck(){
  if(!isHttp || hsLiveRunning) return; hsLiveRunning=true;
  try{
    const stamp=await hsLiveStampNow();
    if(stamp && stamp!==hsLiveStamp) hsLiveTimes=2;   // look twice, a minute apart: a publish can reach the servers a file at a time
    if(hsLiveTimes){
      for(const f of ['sheets.json', ...(state.date||state.mode==='latest'?[hsLiveSheetFile()]:[]), ...Object.keys(HS_LIVE)]){
        if(!(f in hsSeen)) continue;   // this page never asked for it
        let t; try{ t=await fetchText(f); }catch(e){ if(e.status===404) continue; throw e; }
        const sig=hsTextSig(t); if(sig===hsSeen[f]) hsLiveNew.delete(f); else hsLiveNew.set(f,{sig, j:JSON.parse(t)}); }
      hsLiveStamp=stamp; hsLiveTimes--; }
  }catch(e){}   // offline or a half-finished publish: the next minute tries again
  hsLiveRunning=false; hsLiveApply(); }
let hsLiveApplying=false;
async function hsLiveApply(){
  if(hsLiveApplying || !hsLiveNew.size || document.hidden || hsLiveBusy()) return; hsLiveApplying=true;
  const got=hsLiveNew; hsLiveNew=new Map();
  for(const [f,x] of got){ hsSeen[f]=x.sig;
    try{
      if(f==='sheets.json'){ hsLivePre.set(f,x.j); await loadIndex(); if(window.__nl) __nl.changed(); }
      else if(HS_LIVE[f]){ hsLivePre.set(f,x.j); await HS_LIVE[f](); }
      else if(f===hsLiveSheetFile()) await hsSwapSheet(x.j);
    }catch(e){ console.warn('live update', f, e); }
    hsLivePre.delete(f); }
  hsLiveApplying=false; if(window.__nl) __nl.changed(); }
/* The same day's sheet, published again: put the new words in place without blanking the page, moving it or dropping loaded clips. */
async function hsSwapSheet(sheet){
  const latest=state.mode==='latest', d=latest?sheetDate(sheet):state.date, old=state.sheet;
  if(!d || !old || d!==state.date){ if(latest && (!old || !state.date || (d && d>state.date))) await load(null); return; }
  cacheSheet(d, sheet); if(latest) cacheSheet(null, sheet);
  hsDropPrivate(sheet);
  const clips=clipsFromSheet(sheet).length ? await storeClips(d, sheet) : null;
  if(state.sheet!==old) return;   // the host picked another day meanwhile
  state.sheet=sheet; state.source='live'; if(clips){ state.clips=clips; state.clipsLoaded=true; }
  renderSheetTag(); renderWeather(); renderTicker(); renderDays(); refreshSponsorUI(); renderTabs();
  const t=state.tab, same=sheet[t] && JSON.stringify(sheet[t])===JSON.stringify(old[t]) && t!=='clips'; if(!same) rerender();
  hsPreloadToday(); topicSoon(); }
hsLiveStampNow().then(s=>{ hsLiveStamp=s; }).catch(()=>{});
setInterval(()=>{ if(!document.hidden) hsLiveCheck(); }, 60000);
setInterval(()=>{ hsLiveApply(); }, 5000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ hsTouchAt=0; hsLiveCheck(); } });
addEventListener('online',()=>hsLiveCheck());
function onNewDay(){ hsFreshSheet(true); refreshSponsorUI(true); renderDays(); renderSheetTag(); if(typeof renderWeek==='function') renderWeek(); }
function shiftSig(){ const sh=currentShift(); return etParts().date+'|'+(sh?sh.id+(sh.ended?':ended':''):'off')+'|'+readPhase(); }
setInterval(()=>{ const d=etParts().date, sig=shiftSig(); if(d!==lastEtDate){ lastEtDate=d; lastShiftSig=sig; onNewDay(); } else if(sig!==lastShiftSig){ lastShiftSig=sig; refreshSponsorUI(true); } else { renderBanner(); renderCountdowns(); } }, 30000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ const d=etParts().date, sig=shiftSig(); if(d!==lastEtDate){ lastEtDate=d; lastShiftSig=sig; onNewDay(); } else if(sig!==lastShiftSig){ lastShiftSig=sig; refreshSponsorUI(true); } } });

/* --- sponsors editor --- */
function openSpEditor(){
  let work=clone(allSponsors()); let set=clone(spSettings()); const before=JSON.stringify({work,set});
  const box=$('#spEditor');
  const draw=()=>{ box.innerHTML='';
    // today's reads with undo
    box.append(h('label',{},'Today\'s reads ('+etParts().date+')'));
    for(const sp of activeSponsors()) box.append(h('div',{className:'ed'}, h('div',{style:'font-weight:900'}, (sp.icon||'')+' '+sp.name), tickButton(sp, ()=>draw())));
    box.append(h('label',{},'Reads grow bigger at (ET, first shift)'),
      h('input',{type:'time', value:set.earlyAt||'07:00', on:{input:e=>set.earlyAt=e.target.value}}),
      h('div',{className:'hint'},'For the first weekday shift (AJ, ending 10 AM by default). Later shifts use the same pattern counting back from their end — with these defaults, bigger 3 hours before the end and a banner 1 hour before.'),
      h('label',{},'Full flashing banner from (ET, first shift)'),
      h('input',{type:'time', value:set.deadline||'09:00', on:{input:e=>set.deadline=e.target.value}}),
      h('label',{},'Off days: no nagging (one per line: YYYY-MM-DD name). Weekends are always off.'),
      h('textarea',{value:(Array.isArray(set.offDays)?set.offDays:offDayLines()).join('\n'), rows:5, on:{input:e=>set.offDays=e.target.value.split('\n').map(x=>x.trim()).filter(Boolean)}}),
      h('label',{},'Studio line number'),
      h('input',{type:'text', value:set.studioLine||'', on:{input:e=>set.studioLine=e.target.value}}));
    work.forEach((sp,i)=>{
      const trig=t=>h('label',{className:'chk'}, h('input',{type:'checkbox', checked:(sp.triggers||[]).includes(t), on:{change:e=>{ sp.triggers=(sp.triggers||[]).filter(x=>x!==t); if(e.target.checked) sp.triggers.push(t); }}}), t==='weather'?'Weather (weather bar + weather stories)':'Studio line (whenever the number shows)');
      box.append(h('div',{className:'ed'},
        h('label',{},'Sponsor name'), h('input',{type:'text', value:sp.name||'', on:{input:e=>sp.name=e.target.value}}),
        h('label',{},'Short name + icon'), h('div',{className:'row', style:'flex-wrap:nowrap'},
          h('input',{type:'text', value:sp.short||'', on:{input:e=>sp.short=e.target.value}}),
          h('input',{type:'text', value:sp.icon||'', style:'max-width:80px', on:{input:e=>sp.icon=e.target.value}})),
        h('label',{},'Read line'), h('textarea',{value:sp.read||'', on:{input:e=>sp.read=e.target.value}}),
        h('label',{},'Triggers'), trig('weather'), trig('studio-line'),
        h('label',{},'Keywords (comma separated, optional)'), h('input',{type:'text', value:(sp.keywords||[]).join(', '), on:{input:e=>sp.keywords=e.target.value.split(',').map(x=>x.trim()).filter(Boolean)}}),
        h('label',{},'Logo URL (optional)'), h('input',{type:'url', value:sp.logo||'', on:{input:e=>sp.logo=e.target.value}}),
        h('label',{},'How often'),
        h('label',{className:'chk'}, h('input',{type:'radio', name:'sfreq-'+sp.id, checked:(sp.freq||'day')!=='shift', on:{change:()=>{ sp.freq='day'; }}}), 'Once per day'),
        h('label',{className:'chk'}, h('input',{type:'radio', name:'sfreq-'+sp.id, checked:sp.freq==='shift', on:{change:()=>{ sp.freq='shift'; }}}), 'Once per shift'),
        h('label',{},'Shifts (blank = every shift)'),
        h('div',{className:'row'}, ...['truce','courtney','callie'].map(id=>h('label',{className:'chk'}, h('input',{type:'checkbox', checked:(sp.shifts||[]).includes(id), on:{change:e=>{ sp.shifts=(sp.shifts||[]).filter(x=>x!==id); if(e.target.checked) sp.shifts.push(id); }}}), id[0].toUpperCase()+id.slice(1)))),
        h('label',{},'Days (blank = every show day)'),
        h('div',{className:'row'}, ...[[1,'Mon'],[2,'Tue'],[3,'Wed'],[4,'Thu'],[5,'Fri']].map(([d,lab])=>h('label',{className:'chk'}, h('input',{type:'checkbox', checked:(sp.days||[]).includes(d), on:{change:e=>{ sp.days=(sp.days||[]).filter(x=>x!==d); if(e.target.checked) sp.days.push(d); }}}), lab))),
        h('label',{},'Source note'), h('input',{type:'text', value:sp.sourceNote||'', placeholder:'from website, confirm with hourly log', on:{input:e=>sp.sourceNote=e.target.value}}),
        h('label',{className:'chk'}, h('input',{type:'checkbox', checked:sp.active!==false, on:{change:e=>sp.active=e.target.checked}}), 'Active'),
        h('div',{className:'rowb'}, h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Remove '+(sp.name||'this sponsor')+'?')){ work.splice(i,1); draw(); } }}}, '🗑 Remove'))));
    });
    const note=h('input',{type:'text', placeholder:'Optional note for the change log'});
    box.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ work.push({id:'sp-'+uid(), name:'New sponsor', short:'', icon:'⭐', read:'', triggers:[], keywords:[], active:true, logo:'', shifts:[], days:[], sourceNote:''}); draw(); }}}, '➕ Add sponsor')),
      h('label',{},'Note'), note,
      h('div',{className:'rowb'},
        h('button',{type:'button', style:'background:#2ecc71;color:#06210f;border-color:#2ecc71', on:{click:()=>{ saveSp(work,set,note.value); $('#spModal').classList.remove('on'); }}}, '💾 Save'),
        h('button',{type:'button', on:{click:()=>$('#spModal').classList.remove('on')}}, 'Cancel')),
      h('div',{className:'rowb'},
        h('button',{type:'button', on:{click:()=>download('sponsors.json', Object.assign({version:1, exported:new Date().toISOString(), timezone:TZ}, spSettings(), {sponsors:allSponsors(), log:spLog}))}}, '⬇ Export'),
        h('button',{type:'button', on:{click:()=>{ importHandler=(j,name)=>{ if(!Array.isArray(j.sponsors)) throw new Error('no "sponsors" list');
            spOv={items:diffOverlay(spDefaults.sponsors, j.sponsors), settings:{deadline:j.deadline, earlyAt:j.earlyAt, studioLine:j.studioLine, showDays:j.showDays, offDays:j.offDays}}; lsSet('hs:spLocal', spOv);
            logSp('Imported sponsors from '+name); refreshSponsorUI(true); openSpEditor(); }; $('#importIn').click(); }}}, '⬆ Import'),
        h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Drop local sponsor edits and go back to the published defaults? (Read ticks and the log are kept.)')){ spOv={items:{},settings:{}}; lsSet('hs:spLocal',spOv); logSp('Reset sponsors to published defaults'); refreshSponsorUI(true); openSpEditor(); } }}}, '↺ Defaults')),
      h('label',{},'Change log'), h('div',{className:'log'}, spLog.length? spLog.map(l=>fmtStamp(l.at)+' · '+l.what+(l.note?' ('+l.note+')':'')).join('\n') : 'No changes yet.'));
  };
  const saveSp=(list,st,note)=>{ const old=allSponsors(); const oldS=spSettings(); const changes=[];
    for(const o of list){ const p=old.find(x=>x.id===o.id); if(!p){ changes.push('Added sponsor '+o.name); continue; }
      const f=['name','short','icon','read','triggers','keywords','active','logo','shifts','days','sourceNote'].filter(k=>JSON.stringify(p[k]||null)!==JSON.stringify(o[k]||null));
      if(f.length) changes.push('Edited '+o.name+': '+f.map(k=>k==='read'?'read line':k).join(', ')+(f.includes('read')?' → "'+o.read+'"':'')); }
    for(const p of old) if(!list.some(o=>o.id===p.id)) changes.push('Removed sponsor '+p.name);
    if(st.deadline!==oldS.deadline) changes.push('Banner time '+oldS.deadline+' → '+st.deadline);
    if(st.earlyAt!==oldS.earlyAt) changes.push('Grow-bigger time '+oldS.earlyAt+' → '+st.earlyAt);
    if(JSON.stringify(st.offDays||null)!==JSON.stringify(oldS.offDays||null)) changes.push('Off days edited');
    if(st.studioLine!==oldS.studioLine) changes.push('Studio line '+oldS.studioLine+' → '+st.studioLine);
    spOv={items:diffOverlay(spDefaults.sponsors, list), settings:{deadline:st.deadline, earlyAt:st.earlyAt, studioLine:st.studioLine, offDays:Array.isArray(st.offDays)?st.offDays:null}}; lsSet('hs:spLocal', spOv);
    (changes.length?changes:['Saved (no changes)']).forEach(c=>logSp(c, note));
    refreshSponsorUI(true); };
  draw(); $('#spModal').classList.add('on');
}
$('#spEditBtn').onclick=openSpEditor;
$('#spModal').addEventListener('click',e=>{ if(e.target.id==='spModal') $('#spModal').classList.remove('on'); });

/* --- countdowns --- */
const CD_BUILTIN={countdowns:[{id:'gta6', name:'GTA 6', emoji:'🎮', when:'2026-11-19T00:00', note:'Grand Theft Auto VI, PS5 and Xbox Series X|S, midnight local time', source:'https://www.rockstargames.com/VI/pre-load-now'}]};
let cdDefaults=lsGet('hs:cdDefaults', CD_BUILTIN);
let cdOv=lsGet('hs:cdLocal', {items:{}});
let cdLog=lsGet('hs:cdLog', []);
async function loadCountdownDefaults(){
  if(isHttp){ try{ const j=await fetchJson('countdowns.json'); if(j && Array.isArray(j.countdowns)){ cdDefaults=j; lsSet('hs:cdDefaults', j); } }catch(e){} }
  renderCountdowns(); if(typeof renderWeekCal==='function') renderWeekCal(); }
function allCountdowns(){ if(hsHides('countdowns')) return []; return mergeList(cdDefaults.countdowns, cdOv); }
/* until or kill: 'YYYY-MM-DD' = chip is shown through the end of that day (ET), same as station-read kills. Blank = no expiry. */
function cdUntilOf(c){ return (c&&(c.until||c.kill))||''; }
function cdStillLive(c){
  const t=cdUntilOf(c);
  if(!t) return true;
  if(typeof killLive==='function') return killLive(t);
  const k=String(t).trim();
  if(!k || /^(tbd|tfn)$/i.test(k)) return true;
  const day=/^\d{4}-\d{2}-\d{2}$/.test(k)?k:(typeof normKill==='function'?normKill(k):k);
  return !/^\d{4}-\d{2}-\d{2}$/.test(day) || ((typeof etParts==='function'?etParts().date:'')<=day);
}
function daysBetween(a,b){ return Math.round((parseYmd(b)-parseYmd(a))/864e5); }
function cdText(c){ const today=etParts().date; const d=String(c.when||'').slice(0,10); if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const n=daysBetween(today,d); const mid=/T00:00/.test(String(c.when||''));   // 12 AM = the night before, on air
  if(mid){ const eve=parseYmd(d); eve.setDate(eve.getDate()-1); const wd=DAYS[eve.getDay()];
    if(n>2) return {cls:'', t:[c.emoji, c.name, 'in'], n:(n-1)+' days · '+wd+' midnight'};
    if(n===2) return {cls:'', t:[c.emoji, c.name], n:'TOMORROW NIGHT · midnight'};
    if(n===1) return {cls:'today', t:[c.emoji, c.name], n:'TONIGHT · midnight'};
    if(n===0) return {cls:'out', t:[c.emoji, c.name], n:'Out now'}; }
  if(n>1) return {cls:'', t:[c.emoji, c.name, 'in'], n:n+' days'};
  if(n===1) return {cls:'', t:[c.emoji, c.name], n:'TOMORROW'};
  if(n===0) return {cls:'today', t:[c.emoji, c.name], n:'TODAY'};
  if(n>=-7) return {cls:'out', t:[c.emoji, c.name], n:'Out now'};
  return null; }
function renderCountdowns(){ const box=$('#countdowns'); if(!box) return; box.innerHTML='';
  for(const c of allCountdowns()){ if(!cdStillLive(c)) continue; const x=cdText(c); if(!x) continue;
    const kind=/interview/i.test(String(c.id||'')+' '+String(c.name||''))?'interview':'countdown';
    const fid='fl:cd:'+String(c.id||c.name||'');
    const wrap=h('span',{className:'cdchipw', 'data-flag-id':fid});
    wrap.append(h('button',{className:'cdchip '+x.cls, type:'button', title:(c.note||c.name)+(c.when?' · '+c.when.replace('T',' '):'')+(cdQuery(c)?' · tap for latest news':''), on:{click:()=>cdQuery(c)?openCdNews(c):openCdEditor()}},
      x.t.filter(Boolean).join(' ')+' ', h('span',{className:'n'}, x.n)));
    try{ if(typeof flagBtn==='function') wrap.append(flagBtn({id:fid, kind, title:c.name||'Countdown', tab:'_weather', jump:{sel:'[data-flag-id="'+fid+'"]', tab:'_weather'}})); }catch(e){}
    box.append(wrap); } }
function logCd(what,note){ cdLog.unshift({at:new Date().toISOString(), what, note:note||''}); cdLog=cdLog.slice(0,300); lsSet('hs:cdLog', cdLog); }
function openCdEditor(){
  let work=clone(allCountdowns()); const box=$('#cdEditor');
  const draw=()=>{ box.innerHTML='';
    work.forEach((c,i)=>{ const [d,t]=String(c.when||'').split('T');
      box.append(h('div',{className:'ed'},
        h('label',{},'Name'), h('input',{type:'text', value:c.name||'', on:{input:e=>c.name=e.target.value}}),
        h('label',{},'Date and time (time optional)'), h('div',{className:'row', style:'flex-wrap:nowrap'},
          h('input',{type:'date', value:d||'', on:{input:e=>{ const tt=String(c.when||'').split('T')[1]; c.when=e.target.value+(tt?'T'+tt:''); }}}),
          h('input',{type:'time', value:(t||'').slice(0,5), on:{input:e=>{ const dd=String(c.when||'').split('T')[0]; c.when=dd+(e.target.value?'T'+e.target.value:''); }}})),
        h('label',{},'Emoji (optional)'), h('input',{type:'text', value:c.emoji||'', style:'max-width:120px', on:{input:e=>c.emoji=e.target.value}}),
        h('label',{},'Note (optional)'), h('input',{type:'text', value:c.note||'', on:{input:e=>c.note=e.target.value}}),
        h('label',{},'Hide after (optional until/kill date: shown through the end of that day ET; blank, TBD or TFN = stays)'),
        h('input',{type:'text', value:c.until||c.kill||'', placeholder:'2026-11-25, 11/25, TBD or TFN', on:{input:e=>{ const v=e.target.value.trim(); c.until=v; if('kill' in c && !v) delete c.kill; }}}),
        h('label',{},'News query (optional): tapping the chip shows the latest headlines for it'), h('input',{type:'text', value:cdQuery(c), placeholder:'e.g. GTA 6', on:{input:e=>c.newsQuery=e.target.value.trim()}}),
        h('label',{},'📈 Records / facts for the news panel: one per line as  fact | source | date (YYYY-MM-DD) | link'),
        h('textarea',{rows:5, value:(c.facts||[]).map(f=>[f.text,f.source||'',f.date||'',f.url||''].join(' | ')).join('\n'), on:{input:e=>{ c.facts=e.target.value.split('\n').map(l=>l.split('|').map(x=>x.trim())).filter(a=>a[0]).map(([text,source,date,url])=>({text, source:source||'', date:date||'', url:/^https?:/.test(url||'')?url:''})); }}}),
        h('div',{className:'rowb'}, h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Remove '+(c.name||'this countdown')+'?')){ work.splice(i,1); draw(); } }}}, '🗑 Remove'))));
    });
    const note=h('input',{type:'text', placeholder:'Optional note for the change log'});
    box.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ work.push({id:'cd-'+uid(), name:'', emoji:'⏳', when:etParts().date}); draw(); }}}, '➕ Add countdown')),
      h('label',{},'Note'), note,
      h('div',{className:'rowb'},
        h('button',{type:'button', style:'background:#2ecc71;color:#06210f;border-color:#2ecc71', on:{click:()=>{
          const old=allCountdowns(); const ch=[];
          for(const c of work){ const p=old.find(x=>x.id===c.id); if(!p) ch.push('Added '+(c.name||'countdown')+' ('+c.when+')'); else if(JSON.stringify(p)!==JSON.stringify(Object.assign({},p,c))) ch.push('Edited '+c.name+(p.when!==c.when?': '+p.when+' → '+c.when:'')); }
          for(const p of old) if(!work.some(c=>c.id===p.id)) ch.push('Removed '+p.name);
          cdOv={items:diffOverlay(cdDefaults.countdowns, work.filter(c=>c.name && c.when))}; lsSet('hs:cdLocal', cdOv);
          (ch.length?ch:['Saved (no changes)']).forEach(c=>logCd(c, note.value)); renderCountdowns(); $('#cdModal').classList.remove('on'); }}}, '💾 Save'),
        h('button',{type:'button', on:{click:()=>$('#cdModal').classList.remove('on')}}, 'Cancel')),
      h('div',{className:'rowb'},
        h('button',{type:'button', on:{click:()=>download('countdowns.json',{version:1, exported:new Date().toISOString(), countdowns:allCountdowns(), log:cdLog})}}, '⬇ Export'),
        h('button',{type:'button', on:{click:()=>{ importHandler=(j,name)=>{ if(!Array.isArray(j.countdowns)) throw new Error('no "countdowns" list');
            cdOv={items:diffOverlay(cdDefaults.countdowns, j.countdowns)}; lsSet('hs:cdLocal', cdOv); logCd('Imported countdowns from '+name); renderCountdowns(); openCdEditor(); }; $('#importIn').click(); }}}, '⬆ Import'),
        h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Drop local countdown edits and go back to the published defaults?')){ cdOv={items:{}}; lsSet('hs:cdLocal',cdOv); logCd('Reset countdowns to defaults'); renderCountdowns(); openCdEditor(); } }}}, '↺ Defaults')),
      h('label',{},'Change log'), h('div',{className:'log'}, cdLog.length? cdLog.map(l=>fmtStamp(l.at)+' · '+l.what+(l.note?' ('+l.note+')':'')).join('\n') : 'No changes yet.'));
  };
  draw(); $('#cdModal').classList.add('on'); }
$('#cdEditBtn').onclick=openCdEditor;
$('#cdModal').addEventListener('click',e=>{ if(e.target.id==='cdModal') $('#cdModal').classList.remove('on'); });
$('#readModal').addEventListener('click',e=>{ if(e.target.id==='readModal') $('#readModal').classList.remove('on'); });
addEventListener('keydown',e=>{ if(e.key==='Escape'){ if((typeof jqPickOpen!=='undefined'&&jqPickOpen)||(typeof hsPickOpen!=='undefined'&&hsPickOpen)) return; if(typeof gdOpenFlag!=='undefined'&&gdOpenFlag&&typeof closeGavin==='function') closeGavin(); if(typeof sugOpenFlag!=='undefined'&&sugOpenFlag&&typeof closeSugar==='function') closeSugar();   /* +gavinsignups */
    ['#readModal','#spModal','#cdModal','#scoresModal','#syncModal','#stModal','#gvModal','#guModal','#cdNewsModal','#saveModal','#newsModal','#wxAlertModal','#r1Modal','#wcModal','#wcDetail','#dayModal','#daysModal','#bdaysModal','#otcModal','#bbModal','#egModal','#gdModal'].forEach(m=>{ const el=$(m); if(el) el.classList.remove('on'); }); if(typeof closeRadar==='function') closeRadar(); const who=document.getElementById('whoModal'); if(who) who.remove(); } });

/* ---------- fly-away top ---------- */
let flown = LS.getItem('hs:flown')==='1';
function applyFly(){ document.body.classList.toggle('flown', flown); const b=$('#flyBtn');
  b.textContent = flown ? '⤓' : '⤒'; b.setAttribute('aria-pressed', String(flown));
  b.setAttribute('aria-label', flown ? 'Bring the top back' : 'Fly away the top');
  b.title = flown ? 'Bring the top back' : 'Fly away the top (full screen)';
  $('#topFold').setAttribute('aria-hidden', String(flown)); $('#topFold').inert = flown;
  $('#flyRow').setAttribute('aria-checked', String(flown));
  setTimeout(setHdr, 420); }
$('#flyBtn').onclick=()=>{ flown=!flown; LS.setItem('hs:flown', flown?'1':'0'); applyFly(); };
$('#flyRow').onclick=()=>$('#flyBtn').onclick();
applyFly();

/* ---------- days of note (notable observances) ---------- */
let daysData=null; try{ daysData=JSON.parse(LS.getItem('hs:days')||'null'); }catch(e){}
const FULLDAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
async function loadDays(){
  if(isHttp){ try{ const j=await fetchJson('days.json'); if(j && j.dates){ daysData=j; try{ LS.setItem('hs:days',JSON.stringify(j)); }catch(e){} } }catch(e){} }
  renderDays();
}
function daysFor(date){
  // a sheet may carry its own "days" list (strings or {name, what, why, angle, source, icon, kind}); it wins for that sheet's date
  const sd = state.sheet && Array.isArray(state.sheet.days) ? state.sheet.days : null;
  if(sd && sd.length) return sd.map(x=> typeof x==='string' ? {name:x} : x).filter(x=>x && x.name);
  const base=(daysData && daysData.dates && date) ? (daysData.dates[date]||[]).map(e=>Object.assign({}, e, (daysData.info||{})[e.key]||{})) : [];
  return base.concat(sheetNationalDays(date).filter(n=>!base.some(b=>String(b.name).toLowerCase()===n.name.toLowerCase())));
}
// "NATIONAL DAYS: A, B and C" line from today's sheet (prep's daily list), shown as chips too
function sheetNationalDays(date){ try{
  if(!state.sheet || (state.sheet.date && state.sheet.date!==date) || (state.date && state.date!==date)) return [];
  const txt=Object.values(state.sheet).map(v=>v&&typeof v==='object'?String(v.content||''):'').join('\n').replace(/<br\s*\/?>/gi,'\n');
  const m=txt.match(/NATIONAL DAYS?\s*:\s*([^\n]+)/i); if(!m) return [];
  return m[1].replace(/<[^>]+>/g,'').split(/\s*(?:,|;|\band\b|&amp;)\s*/i).map(x=>x.trim().replace(/[.\s]+$/,'')).filter(x=>x && x.length<80)
    .map(name=>({name, icon:'📅', kind:'National day', what:name+' is on today\'s calendar.'}));
}catch(e){ return []; } }
/* Live date: the header chip is always today's real date (device clock, Eastern time) and
   ticks over at midnight on its own. Days of note follow today when viewing Latest, or the
   picked date when he steps to another day (then they get a small date prefix). */
function todayET(){ return etParts().date; }
function renderSheetTag(){
  const lab=$('#dateLabel'); lab.textContent = state.mode==='latest' ? 'Latest' : nice(state.date);
  if(!state.date) return;
  const old = state.date!==todayET();
  const t=document.createElement('span'); t.className='sheettag'+(old?' old':'');
  t.textContent = old ? 'Sheet: '+nice(state.date) : 'Sheet: today';
  t.title = old ? 'The loaded sheet is from '+nice(state.date)+', not today' : 'Today\'s sheet';
  lab.append(t);
}
function renderDays(){
  const today = todayET();
  const date = today;   // Days of Note answers "what's celebrated today" only
  const wide=!matchMedia('(max-width:520px)').matches;
  const td=parseYmd(today);
  $('#dowLabel').textContent=(wide?FULLDAYS[td.getDay()]:DAYS[td.getDay()])+', '+MONS[td.getMonth()]+' '+td.getDate();
  $('#dowLabel').title='Today (live clock)';
  const box=$('#dayChips'); box.innerHTML='';
  const list=daysFor(date);
  if(!wide && list.length>1){   // phone: one compact chip for several days, tap opens them all
    const b=document.createElement('button'); b.className='daychip';
    b.textContent=list.map(x=>x.icon||'•').join('')+' '+list.length+' days'; b.title=list.map(x=>x.name).join(' · ');
    b.setAttribute('aria-label',list.length+' days of note: '+list.map(x=>x.name).join(', '));
    b.onclick=()=>openDay(date,-1); box.append(b);
  } else {
  list.forEach((x,i)=>{
    const b=document.createElement('button'); b.className='daychip k-'+(/federal/i.test(x.kind||'')?'federal':/\bUN\b/.test(x.kind||'')?'un':'other');
    b.textContent=(x.icon?x.icon+' ':'')+x.name; b.title=x.what||x.name; b.setAttribute('aria-label',x.name+', more info');
    b.onclick=()=>openDay(date,i); box.append(b);
  });
  }
  if(typeof renderGuests==='function') renderGuests();
  try{ daybarUpdate(); }catch(e){}   // v59u-daysbar
}
function openDay(date, idx){
  const list=daysFor(date); const d=parseYmd(date);
  $('#dayModalTitle').textContent='Today · '+FULLDAYS[d.getDay()]+', '+MONS[d.getMonth()]+' '+d.getDate();
  const wrap=$('#dayCards'); wrap.innerHTML='';
  list.forEach((x,i)=>{
    const c=document.createElement('div'); c.className='daycard'+(i===idx?' hit':'');
    const add=(cls,tag,txt)=>{ if(!txt) return; const e=document.createElement(tag); if(cls) e.className=cls; e.textContent=txt; c.append(e); };
    add('nm','div',(x.icon?x.icon+' ':'')+x.name);
    add('kd','span',x.kind);
    if(x.what){ add('lab','div','What it is'); add('','p',x.what); }
    if(x.why){ add('lab','div','Background'); add('','p',x.why); }
    if(x.how){ add('lab','div','How to celebrate'); add('','p',x.how); }
    if(x.angle){ add('lab','div','On-air angle'); add('angle','p',x.angle); }
    if(typeof airBtn==='function') c.append(airBtn('d:'+fnv(x.name), (x.icon?x.icon+' ':'')+x.name, 'days', false, x.angle||x.what||''));
    const links=[[x.source,'Wikipedia'],[x.source_url,x.source_name||'Source'],[x.un_list,'UN observances list'],[x.opm,'OPM federal holidays']].filter(l=>l[0]);
    if(links.length){ const src=document.createElement('div'); src.className='src'; src.append('Source: ');
      links.forEach(([u,t],j)=>{ if(j) src.append(' · '); const a=document.createElement('a'); a.href=u; a.target='_blank'; a.rel='noopener'; a.textContent=t; src.append(a); }); c.append(src); }
    wrap.append(c);
  });
  $('#dayModal').classList.add('on');
  const hit=wrap.querySelector('.hit'); if(hit) setTimeout(()=>hit.scrollIntoView({block:'nearest'}),0);
}
$('#dayClose').onclick=()=>$('#dayModal').classList.remove('on');
$('#dayModal').addEventListener('click',e=>{ if(e.target.id==='dayModal') $('#dayModal').classList.remove('on'); });
addEventListener('keydown',e=>{ if(e.key==='Escape') $('#dayModal').classList.remove('on'); });
addEventListener('resize',()=>renderDays());

/* v59u-daysbar: 📅 Days in the top bar (next to National headlines + Scores). One tap = every day being celebrated, any time of day.
   Sources (no new pipeline): today's sheet NATIONAL DAYS block (name · source · bit angle · clip ref), days.json notable list (kind, icon, links),
   the sheet's own days[] when it has one, today's clips (storyClips/storyClipById, strict), the sheet's 📅 THIS DAY block, and the optional
   history-days.json library (Michigan first). Nothing here is invented: a day only gets a clip when the sheet names it (cNN) or the clip's WHY line
   names the day. Respects the typing fix: background refreshes wait while someone is typing. */
let dbWhich='today', dbHistM={}, dbHistTried={}, dbHistBusy=0;
const DB_ICONS=[[/dog|mutt|puppy|pet\b/i,'🐕'],[/popcorn|popping corn/i,'🍿'],[/basketball|hoops/i,'🏀'],[/computer|tech|internet/i,'💻'],[/fritter|donut|doughnut/i,'🍩'],[/package|mail|delivery/i,'📦'],[/cookie/i,'🍪'],[/pizza/i,'🍕'],[/coffee/i,'☕'],[/hug/i,'🤗'],[/gift|giving|joy|kind/i,'🎁'],[/teacher|education|school/i,'🍎'],[/christmas|santa|hanukkah|holiday/i,'🎄'],[/music|song|dance/i,'🎵'],[/movie|film/i,'🎬'],[/candle/i,'🕯️'],[/dice|game/i,'🎲'],[/casserole|bean|food|dinner/i,'🍽️'],[/slavery|disabilit|remembrance|aids|memorial/i,'🕊️']];
function dbNorm(n){ return String(n||'').toLowerCase().replace(/&/g,' and ').replace(/\b(national|international|world|global)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim(); }
function dbWords(n){ return dbNorm(n).split(' ').filter(Boolean); }
function dbIcon(name){ for(const [rx,ic] of DB_ICONS) if(rx.test(name)) return ic; return '📅'; }
function dbDate(which){ const t=todayET(); return which==='tomorrow' ? ymdAdd(t,1) : t; }
function dbSheetText(date){
  const s=state.sheet; if(!s) return '';
  if((s.date && s.date!==date) || (state.date && state.date!==date)) return '';
  return Object.values(s).map(v=>v&&typeof v==='object'?String(v.content||''):'').join('\n').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'');
}
function dbParseBullet(line){
  const t=String(line||'').replace(/^\s*[•\-*·]\s*/,'').trim(); if(!t) return null;
  let name=t, rest='', src='';
  const withSrc=t.match(/^(.{3,90}?)\s*\(((?:[^()]|\([^()]*\)){1,120})\)\s*(?:➜|→|->|[:–—-])\s*(?:BITS\s*[:–—-]?\s*)?([\s\S]*)$/i);
  if(withSrc){ name=withSrc[1]; src=withSrc[2]; rest=withSrc[3]; }
  else { const c=t.match(/^(.{3,90}?)\s*(?:➜|→|->|[:–—-])\s*(?:BITS\s*[:–—-]?\s*)?([\s\S]*)$/i); if(c){ name=c[1]; rest=c[2]; } }
  name=name.replace(/\s*\(((?:[^()]|\([^()]*\)){1,120})\)\s*$/, function(_,s){ if(!src) src=s; return ''; });
  name=name.replace(/\s*(?:➜|→|->|[:–—-])\s*(?:BITS\s*)?$/i,'').replace(/\s*\bBITS\s*$/i,'').replace(/[.\s]+$/,'').trim();
  if(!name || name.length>90) return null;
  rest=String(rest||'').replace(/^(?:➜|→|->)?\s*BITS\s*[:–—-]?\s*/i,'').trim();
  const clipIds=[]; (rest.match(/\bc\d{2}[a-z]?\b/gi)||[]).forEach(x=>{ x=x.toLowerCase(); if(clipIds.indexOf(x)<0) clipIds.push(x); });
  let angle=rest.replace(/\s*\((?:clip\s*)?c\d{2}[a-z]?\)/gi,'').trim();
  const quiet=/\bno bits?\b|acknowledge|respectful(ly)?\b/i.test(rest);
  const talkOnly=/\b(no audio|talk only|talk-only)\b/i.test(rest);
  return {name, src, angle, clipIds, quiet, talkOnly};
}
/* the NATIONAL DAYS bullets from today's sheet (the same list that closes the Vibe Check) */
function dbSheetDays(date){
  const txt=dbSheetText(date); if(!txt) return [];
  /* v59w-daysfix: only the real NATIONAL DAYS heading (start of a line, caps), never a story that says "National Day Calendar" */
  const m=txt.match(/(?:^|\n)[^\S\n]*(?:\S{1,3}[^\S\n]*)?NATIONAL DAYS?\b(?:[^\S\n]*\([^)\n]*\))?[^\S\n]*:?[^\S\n]*\n((?:[ \t]*[•\-*·][^\n]*(?:\n|$))+)/);
  if(m){ const r=m[1].split('\n').map(dbParseBullet).filter(Boolean); if(r.length) return r; }
  /* one line, "NATIONAL DAYS (optional note): A · B · C" or "A, B and C"; extra ". Also: X" names count too */
  const im=txt.match(/(?:^|\n)[^\S\n]*(?:\S{1,3}[^\S\n]*)?NATIONAL DAYS?\b(?:\s*\([^)]*\))?\s*:\s*([^\n]+)/) || txt.match(/NATIONAL DAYS?\b(?:\s*\([^)]*\))?\s*:\s*([^\n]+)/i); if(!im) return [];
  im[1]=im[1].replace(/\.?\s+Also\s*:\s*/gi,' · ');
  let parts;
  if(/\s[·•]\s/.test(im[1])) parts=im[1].split(/\s+[·•]\s+/);
  else { parts=im[1].split(/\s*[;,]\s*/); const last=parts[parts.length-1], k=last.split(/\s+and\s+/i);
    if(k.length===2 && (parts.length>1 || /\b(day|week|month)\s*$/i.test(k[0]))) parts=parts.slice(0,-1).concat(k); }
  return parts.map(x=>x.replace(/<[^>]+>/g,'').replace(/[.\s]+$/,'').trim()).filter(x=>x && x.length>2 && x.length<90).map(x=>{ const pm=x.match(/^(.*?)\s*\(([^()]{1,60})\)\s*$/); return {name:pm?pm[1]:x, src:'', angle:pm?pm[2]:'', clipIds:[], quiet:false, talkOnly:false}; });
}
/* tomorrow's line from the sheet's LOOK-AHEAD block, as plain text */
function dbLookAhead(date){
  const txt=dbSheetText(todayET()); if(!txt) return '';
  const m=txt.match(/LOOK-?AHEAD[^\n]*\n((?:[ \t]*[•\-*·][^\n]*(?:\n|$))+)/i); if(!m) return '';
  const d=parseYmd(date), want=MONS[d.getMonth()].toUpperCase()+' '+d.getDate();
  for(const l of m[1].split('\n')){ const x=l.replace(/^\s*[•\-*·]\s*/,'').trim(); const mm=x.match(/^(?:MON|TUE|WED|THU|FRI|SAT|SUN)[A-Z]*\s+([A-Z]{3})[A-Z]*\s+(\d{1,2})\s*:\s*([\s\S]*)$/i);
    if(mm && (mm[1].toUpperCase()+' '+Number(mm[2]))===want) return mm[3].trim(); }
  return '';
}
// a sheet's row for the Days page, from its "days" list (today) or "daysNext" list (tomorrow)
function dbRow(x){ return {name:String(x.name), kind:x.kind||'', icon:x.icon||'', what:x.what||'', why:x.why||'', how:x.how||'', src:x.source||'', links:x.source_url?[[x.source_url,x.source_name||'Source']]:[], angle:x.angle||x.what||'', clipIds:[].concat(x.clip||x.clips||x.clipId||[]).map(c=>String(c).toLowerCase()), quiet:!!x.quiet, talkOnly:!!x.talkOnly, j:x}; }
function dbNextDays(date){ const s=state.sheet; return s && Array.isArray(s.daysNext) && (!state.date || state.date===todayET()) && date===ymdAdd(todayET(),1) ? s.daysNext.filter(x=>x && x.name).map(dbRow) : []; }
function dbList(date){
  const sheetOwn = state.sheet && Array.isArray(state.sheet.days) && state.sheet.days.length && (!state.date || state.date===date) && date===todayET()
    ? state.sheet.days.map(x=> typeof x==='string' ? {name:x} : x).filter(x=>x && x.name) : null;
  const base=(daysData && daysData.dates && daysData.dates[date]) ? daysData.dates[date].map(e=>Object.assign({}, e, (daysData.info||{})[e.key]||{})) : [];
  const out=[];
  const sheetRows = sheetOwn ? sheetOwn.map(dbRow)
    : (date===todayET() ? dbSheetDays(date) : dbNextDays(date));
  for(const r of sheetRows){ out.push(Object.assign({kind:'',icon:'',links:[]}, r)); }
  for(const e of base){
    const hit=out.find(o=>dbNorm(o.name)===dbNorm(e.name));
    const links=[[e.source,'Wikipedia'],[e.un_list,'UN observances list'],[e.opm,'OPM federal holidays']].filter(l=>l[0]);
    if(hit){ hit.kind=hit.kind||e.kind||''; hit.icon=hit.icon||e.icon||''; hit.links=(hit.links||[]).concat(links); if(!hit.angle) hit.angle=e.angle||e.what||''; hit.why=hit.why||e.why||''; hit.what=hit.what||e.what||''; }
    else out.push({name:e.name, src:'', angle:e.angle||'', what:e.what||'', why:e.why||'', clipIds:[], quiet:false, talkOnly:false, kind:e.kind||'', icon:e.icon||'', links});
  }
  const quietLast=out.filter(o=>!o.quiet).concat(out.filter(o=>o.quiet));
  return quietLast;
}
function dbWhyOf(c){
  const body=String((c&&(c.body||c.recap))||''); const out=[];
  body.split(/\n|<br\s*\/?>/i).forEach(l=>{ const m=l.match(/(?:➜|→)?\s*WHY\s*:\s*(.*)$/i); if(m) out.push(m[1]); });
  return ' '+dbNorm(out.join(' '))+' ';
}
/* STRICT: a clip belongs to a day only when (1) the day's sheet line names it (c03), or (2) the clip's WHY line names the day (2+ distinctive words). Never fuzzy topic guessing. */
function dbClipsFor(day, date){
  const out=[]; const add=c=>{ if(c && c.id && !out.some(o=>String(o.id)===String(c.id))) out.push(c); };
  if(date!==todayET() || (state.date && state.date!==date) || !state.sheet) return out;
  try{
    (day.clipIds||[]).forEach(id=>add(storyClipById(id)));
    const w=dbWords(day.name);
    if(w.length>=2){ const nm=' '+w.join(' ')+' ', full=' '+dbNorm(day.name)+' ';
      for(const c of storyClips()){ const why=dbWhyOf(c); if(why.length>3 && (why.indexOf(nm)>=0 || why.indexOf(full)>=0)) add(c); } }
  }catch(e){}
  return out;
}
function dbTxt(t){ t=String(t||''); try{ if(typeof cleanText==='function') t=cleanText(t); }catch(e){} return t; }
function dbDayCard(day, date){
  const card=h('div',{className:'dbcard'+(day.quiet?' quiet':''), 'data-day':dbNorm(day.name)});
  const kind=day.kind||''; const icon=day.icon||dbIcon(day.name);
  const hd=h('div',{className:'dbhd'}, h('span',{className:'dbic','aria-hidden':'true'}, icon), h('span',{className:'dbnm'}, day.name));
  if(kind) hd.append(h('span',{className:'dbk k-'+(/federal/i.test(kind)?'federal':/\bUN\b/.test(kind)?'un':'other')}, kind));
  if(day.quiet) hd.append(h('span',{className:'dbk quiet'}, 'Acknowledge only'));
  card.append(hd);
  const angle=dbTxt(day.angle||day.what||'');
  [['What it is',day.what],['Why',day.why],['How to celebrate',day.how]].forEach(([k,t])=>{ t=dbTxt(t); if(t && t!==angle) card.append(h('div',{className:'dbangle'}, h('b',{}, k+' '), t)); });
  if(angle) card.append(h('div',{className:'dbangle'}, h('b',{}, day.quiet?'Note ':'Bit '), angle));
  else if(!day.quiet) card.append(h('div',{className:'dbangle dim'}, 'On the calendar. No bit written yet.'));
  const clips=day.quiet?[]:dbClipsFor(day,date);
  if(clips.length){
    const box=h('div',{className:'dbclips'});
    clips.forEach(c=>{ const row=h('div',{className:'dbclip'}); row.append(h('span',{className:'dbct'}, '🔊 '+String(c.title||'Clip').replace(/\s*\(READY\)/i,'')));
      try{ row.append(inlineClipBtn(c)); }catch(e){ row.append(h('span',{className:'dim'},'clip unavailable')); } box.append(row); });
    card.append(box);
  } else if(!day.quiet && date===todayET()){
    card.append(h('div',{className:'dbnoclip'}, day.talkOnly ? '🗣 Talk only, no audio for this one' : '🔇 No clip yet'));
  }
  if(day.src) card.append(h('div',{className:'dbsrc'}, 'Source: '+day.src));
  if(day.links && day.links.length){ const s=h('div',{className:'dbsrc'}, day.src?'':'Source: '); day.links.forEach(([u,t],j)=>{ if(j) s.append(' · '); s.append(h('a',{href:u,target:'_blank',rel:'noopener'},t)); }); card.append(s); }
  const foot=h('div',{className:'dbfoot'});
  if(!day.quiet && date===todayET() && typeof airBtn==='function' && !(typeof hsHides==='function' && hsHides('showWrap'))){
    try{ foot.append(airBtn('d:'+fnv(day.name), icon+' '+day.name, 'days', false, day.angle||day.what||'')); }catch(e){} }
  if(foot.children.length) card.append(foot);
  return card;
}
function dbCleanHist(t){ return String(t||'').replace(/\s*\((?:pictured|depicted|shown)[^)]*\)/gi,'').replace(/\s+/g,' ').trim(); }
function dbHistRow(it, date, cat){
  const yr=Number(it.year); const row=h('div',{className:'dbh'});
  row.append(h('b',{className:'dby'}, String(it.year||'')), ' ', dbCleanHist(it.text));
  if(cat==='born' && yr){ const age=parseYmd(date).getFullYear()-yr; if(age>0 && age<130) row.append(h('span',{className:'dbage'}, ' · '+(it.dead?'would be ':'turns ')+age)); }
  if(it.somber) row.append(' ', h('span',{className:'dbk quiet'}, '🕯 Somber, handle with care'));
  if(it.url) row.append(' ', h('a',{href:it.url,target:'_blank',rel:'noopener',className:'dbln','aria-label':'Source'}, '↗'));
  if(date===todayET() && typeof airBtn==='function' && !(typeof hsHides==='function' && hsHides('showWrap'))){
    try{ row.append(airBtn('h:'+fnv(date+String(it.year)+String(it.text)), '📜 '+it.year+': '+dbCleanHist(it.text).slice(0,60), 'thisday', true, dbCleanHist(it.text))); }catch(e){} }
  return row;
}
function dbSheetHistory(date){
  const txt=dbSheetText(date); if(!txt || date!==todayET()) return null;
  const m=txt.match(/📅\s*THIS DAY\s*:?\s*([^\n]*)\n([\s\S]*?)(?:\n[ \t]*\n|$)/i); if(!m) return null;
  const lines=m[2].split('\n').map(x=>x.trim()).filter(Boolean);
  const first=(lines.find(l=>/^[•\-*·]/.test(l))||'').replace(/^[•\-*·]\s*/,'');
  const take=(lines.find(l=>/^➜\s*TAKE/i.test(l))||'').replace(/^➜\s*TAKE\s*:\s*/i,'');
  const link=(lines.find(l=>/https?:\/\//.test(l))||'').match(/https?:\/\/\S+/);
  return {title:m[1].trim(), body:first, take, link:link?link[0]:''};
}
const dbMon=date=>date.slice(5,7);
// the sheet's own onThisDay record (same shape as a library day) wins for its date
function dbHistRec(date){ const own=state.sheet && state.sheet.onThisDay; if(own && date===todayET() && (!state.date || state.date===date)) return own; const j=dbHistM[dbMon(date)]; return (j && j.days && j.days[date.slice(5)]) || null; }
async function dbLoadHist(date){   /* one small file per month (history-days-MM.json), fetched when first needed, then kept on the device */
  if(!isHttp) return; const mm=dbMon(date);
  if(!dbHistM[mm]){ try{ const c=JSON.parse(LS.getItem('hs:hist:'+mm)||'null'); if(c && c.days){ dbHistM[mm]=c; } }catch(e){} }
  if(dbHistTried[mm]) return; dbHistTried[mm]=1; dbHistBusy++;
  try{ const j=await fetchJson('history-days-'+mm+'.json'); if(j && j.days){ dbHistM[mm]=j; try{ LS.setItem('hs:hist:'+mm, JSON.stringify(j)); }catch(e){} } }catch(e){}
  dbHistBusy--; dbRefresh();
}
function dbHistoryBlock(date){
  const wrap=h('div',{className:'dbhist'});
  const d=parseYmd(date); const md=String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  wrap.append(h('div',{className:'dbsec'}, '📜 This day in history · '+MONS[d.getMonth()]+' '+d.getDate()));
  const cur=dbSheetHistory(date);
  if(cur){ const c=h('div',{className:'dbcur'}, h('div',{className:'dbcurt'}, '⭐ On today\'s sheet: '+dbTxt(cur.title)), cur.body?h('div',{className:'dbcurb'}, dbTxt(cur.body)):null, cur.take?h('div',{className:'dbangle'}, h('b',{},'Take '), dbTxt(cur.take)):null);
    if(cur.link) c.append(h('a',{href:cur.link,target:'_blank',rel:'noopener',className:'dbln'}, 'Source ↗')); wrap.append(c); }
  const rec=dbHistRec(date);
  if(!rec){ wrap.append(h('div',{className:'dim dbnote'}, dbHistBusy?'Loading the history library…':(isHttp?'History library not available right now.':'History library needs the web version.'))); return wrap; }
  if(rec.mi && rec.mi.length){ wrap.append(h('div',{className:'dbsub'}, '🌲 Michigan')); rec.mi.forEach(x=>wrap.append(dbHistRow(x,date,x.kind==='born'?'born':'event'))); }
  else wrap.append(h('div',{className:'dbsub dim'}, '🌲 Michigan: nothing on file for this date'));
  const ev=rec.events||[], bi=rec.births||[], top=rec.checked?99:3;
  if(ev.length){ wrap.append(h('div',{className:'dbsub'}, '🌎 Nationally and worldwide')); ev.slice(0,top).forEach(x=>wrap.append(dbHistRow(x,date,'event')));
    if(ev.length>top){ const dt=h('details',{className:'dbmore'}, h('summary',{}, 'More ('+(ev.length-top)+')')); ev.slice(top).forEach(x=>dt.append(dbHistRow(x,date,'event'))); wrap.append(dt); } }
  if(bi.length){ wrap.append(h('div',{className:'dbsub'}, '🎂 Born today')); bi.slice(0,top).forEach(x=>wrap.append(dbHistRow(x,date,'born')));
    if(bi.length>top){ const dt=h('details',{className:'dbmore'}, h('summary',{}, 'More ('+(bi.length-top)+')')); bi.slice(top).forEach(x=>dt.append(dbHistRow(x,date,'born'))); wrap.append(dt); } }
  wrap.append(h('div',{className:'dim dbnote'}, rec.checked ? 'Picked for today\'s sheet. Tap the arrow for the source.' : 'Wikipedia/Wikidata, not checked by Hot Sheet. Confirm before air.'));
  return wrap;
}
function dbRender(){
  const date=dbDate(dbWhich), d=parseYmd(date);
  $('#daysTitle').textContent='📅 Days · '+FULLDAYS[d.getDay()]+', '+MONS[d.getMonth()]+' '+d.getDate();
  $('#daysTabToday').setAttribute('aria-selected', String(dbWhich==='today')); $('#daysTabToday').classList.toggle('on', dbWhich==='today');
  $('#daysTabTomorrow').setAttribute('aria-selected', String(dbWhich==='tomorrow')); $('#daysTabTomorrow').classList.toggle('on', dbWhich==='tomorrow');
  const list=dbList(date); const L=$('#daysList'); L.innerHTML='';
  $('#daysMeta').textContent = (dbWhich==='today' ? list.length+(list.length===1?' day':' days')+' being celebrated today' : list.length+(list.length===1?' day':' days')+' on the calendar for tomorrow')
    + (dbWhich==='today' && !state.sheet ? ' · sheet not loaded' : '');
  list.forEach(x=>L.append(dbDayCard(x,date)));
  if(dbWhich==='tomorrow'){ const la=dbLookAhead(date); if(la) L.append(h('div',{className:'dbcard dblook'}, h('div',{className:'dbhd'}, h('span',{className:'dbic','aria-hidden':'true'},'👀'), h('span',{className:'dbnm'}, 'Sheet look-ahead')), h('div',{className:'dbangle'}, dbTxt(la)))); }
  if(!list.length && !(dbWhich==='tomorrow' && dbLookAhead(date))) L.append(h('div',{className:'dim dbnote'}, 'Nothing on the calendar yet for '+nice(date)+'.'));
  const H=$('#daysHist'); H.innerHTML=''; H.append(dbHistoryBlock(date));
}
function dbRefresh(){
  if(!$('#daysModal').classList.contains('on')) return;
  try{ if(typeof hsShouldDefer==='function' && hsShouldDefer()){ hsRenderQ.set('daysbar',{fn:dbRefresh,self:null,args:[]}); return; } }catch(e){}
  const sc=$('#daysModal'), top=sc.scrollTop; dbRender(); sc.scrollTop=top;
}
function daybarUpdate(){
  const chip=$('#daysChip'); if(!chip) return;
  let n=0; try{ n=dbList(todayET()).length; }catch(e){}
  $('#daysChipT').textContent = n ? ' · '+n : '';
  chip.setAttribute('aria-label','Days being celebrated today'+(n?', '+n:''));
  dbRefresh();
}
function openDays(which){ dbWhich=which==='tomorrow'?'tomorrow':'today'; $('#daysModal').classList.add('on'); dbRender(); dbLoadHist(dbDate(dbWhich)); $('#daysModal').scrollTop=0; }
function closeDays(){ $('#daysModal').classList.remove('on'); try{ $('#daysChip').focus({preventScroll:true}); }catch(e){} }
$('#daysChip').onclick=()=>openDays('today');
$('#daysTabToday').onclick=()=>{ dbWhich='today'; dbRender(); };
$('#daysTabTomorrow').onclick=()=>{ dbWhich='tomorrow'; dbRender(); dbLoadHist(dbDate('tomorrow')); };
$('#daysModal').addEventListener('click',e=>{ if(e.target.id==='daysModal') closeDays(); });
setTimeout(daybarUpdate, 0);
setTimeout(()=>{ if(window.__hsTest) Object.assign(window.__hsTest, {dbList, dbClipsFor, dbSheetDays, dbParseBullet, dbLookAhead, dbSheetHistory, dbNorm, openDays, closeDays, daybarUpdate, dbRender, dbSetHist:(mm,x)=>{ dbHistM[mm]=x; dbHistTried[mm]=1; }}); }, 0);   // test hooks
/* v59x-bdays: parse celebrity birthdays prep wrote on the sheet (forgiving) */
const BD_MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
const BD_STOP=/^(?:😂|🔗|🕒|💡|📅|🎉|☀️|👀|🎵|🚗|⚠|➜|🔑|📱|🔗|🌊|🏫|🚧|⚡|━━)|^(?:JOKES|LOOK-?AHEAD|THIS DAY|NATIONAL DAYS?|FUN FACT|OPENER|BITS|DRIVE TEASE)\b/i;
function bdYearFrom(s, date){
  s=String(s||'');
  let m=s.match(/\b(?:born|b\.)\s*(?:on\s+)?(?:[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+)?((?:18|19|20)\d{2})\b/i) || s.match(/\(((?:18|19|20)\d{2})\)/);
  if(m) return +m[1];
  m=s.match(/\b(?:[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+)((?:18|19|20)\d{2})\b/); if(m) return +m[1];
  return 0;
}
function bdCleanName(n){ return String(n||'').replace(/^[\s•\-*·🎂]+/,'').replace(/[*_]+/g,'').replace(/[\s,:;–—-]+$/,'').trim(); }
function bdLooksName(n){
  if(!n || n.length<2 || n.length>60) return false;
  if(/\d/.test(n)) return false;
  if(/\b(day|week|month|unicef|national|international|world)\b/i.test(n)) return false;
  const w=n.split(/\s+/); if(w.length>6) return false;
  return /[A-Za-z]/.test(n);
}
/* one "Name 71 (note)" / "Name, 71" / "Name turns 71" / "Name (1982) – actress" piece */
function bdParsePiece(p, date){
  let t=String(p||'').replace(/^[\s•\-*·]+/,'').trim(); if(!t) return null;
  let note='';
  t=t.replace(/\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*/g, (m,inner)=>{ inner=inner.trim(); if(/^\d{1,3}$/.test(inner)) return ' '+inner+' '; note+=(note?' · ':'')+inner; return ' '; }).replace(/\s+/g,' ').trim();
  let name='', age=0, year=0, known='';
  let m=t.match(/^(.{2,60}?)\s*(?:,\s*|\s+|[\s]*[–—:-]\s*)?(?:turns|turned|is|celebrates)?\s*(\d{1,3})\b\s*(?:years old|today)?\s*(.*)$/i);
  if(m && bdLooksName(bdCleanName(m[1]))){ name=bdCleanName(m[1]); age=+m[2]; known=m[3].replace(/^[\s,–—:-]+/,'').trim(); }
  else {
    m=t.match(/^(.{2,60}?)\s*,?\s*(?:born\s+(?:in\s+)?)?((?:18|19|20)\d{2})\b\s*(.*)$/i);
    if(m && bdLooksName(bdCleanName(m[1]))){ name=bdCleanName(m[1]); year=+m[2]; known=m[3].replace(/^[\s,–—:-]+/,'').trim(); }
    else { name=bdCleanName(t.split(/\s+[–—]\s+|,\s*/)[0]); known=t.slice(name.length).replace(/^[\s,–—:-]+/,''); if(!bdLooksName(name)) return null; }
  }
  if(!year) year=bdYearFrom(note+' '+known, date);
  if(age && (age<1 || age>120)) age=0;
  if(/died|passed|late\b/i.test(note)) return null;
  return {name, age, year, known, note, sheet:true};
}
function bdStripParens(t, keepNotes){
  return String(t).replace(/\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*/g, (m,inner)=>{ inner=inner.trim(); if(/^\d{1,3}$/.test(inner)) return ' '+inner+' '; return keepNotes ? ' ('+inner+') ' : ' '; }).replace(/[ \t]+/g,' ');
}
function bdSplitPieces(line){
  /* "A 71. B 61 (x). C 64." -> split on ". " before a capital; keep "Jr." etc. */
  line=bdStripParens(line,false);
  return String(line).replace(/(\d)\s*,\s*(?=[A-ZÀ-Þ])/g,'$1; ').split(/\s*[•·;]\s*|(?<=\d\)?)\s*\.\s+(?=[A-ZÀ-Þ"“])|\.\s*$/).map(x=>x.trim()).filter(Boolean);
}
function bdSheetBirthdays(txt, date){
  const out=[]; if(!txt) return out;
  const lines=String(txt).split('\n').map(x=>x.replace(/<[^>]+>/g,'').trim());
  const push=x=>{ if(x && !out.some(y=>y.name.toLowerCase()===x.name.toLowerCase())) out.push(x); };
  for(let i=0;i<lines.length;i++){
    const L=lines[i];
    const hd=L.match(/^(?:\S{1,3}\s*)?(?:CELEBRITY\s+|CELEB\s+|FAMOUS\s+|STAR\s+)?BIRTHDAYS?(?:\s+TODAY)?\b\s*(?:\([^)]*\))?\s*:?\s*(.*)$/i);
    if(hd && !/https?:\/\//.test(L) && !/\bBIRTHDAYS?\s+(?:ON|OF|IN)\b/i.test(L) && !/\bBIRTHDAY\s+(?:MONTH|WEEK)\b/i.test(L) && !/NATIONAL DAYS/i.test(L)){
      const body=[]; if(hd[1]) body.push(hd[1]);
      for(let j=i+1;j<lines.length && j<i+12;j++){ const n=lines[j]; if(!n) { if(body.length) break; else continue; } if(BD_STOP.test(n) || /https?:\/\//.test(n) || /^(?:famous|celebrity) birthdays\b/i.test(n)) break; if(!/^[•\-*·]/.test(n) && !/\d/.test(n)) break; body.push(n); }
      body.forEach(b=>{ if(/^[\s•\-*·]*ages?\s+(?:as of|are)\b/i.test(b)) return; bdSplitPieces(b).forEach(p=>push(bdParsePiece(p,date))); });
      continue;
    }
    /* "📅 THIS DAY: NICKI MINAJ WAS BORN, DEC. 8, 1982" */
    const td=L.match(/THIS DAY\s*:?\s*(.{2,70}?)\s+(?:WAS|IS)\s+BORN\b(.*)$/i);
    if(td){
      let name=bdCleanName(td[1].replace(/^(?:📅\s*)?/,''));
      if(name===name.toUpperCase()) name=name.toLowerCase().replace(/(^|[\s\-'])([a-z])/g,(m,a,b)=>a+b.toUpperCase());
      const year=bdYearFrom(td[2]+' '+L, date);
      let known='';
      for(let j=i+1;j<lines.length && j<i+6;j++){ const n=lines[j]; if(BD_STOP.test(n)) break; if(/^[•\-*·]/.test(n) && /singer|rapper|actor|actress|musician|comedian|player|host|band|songwriter|athlete|model/i.test(n)){ known=n.replace(/^[•\-*·]\s*/,''); break; } }
      if(bdLooksName(name)) push({name, age:0, year, known:'', note:'', sheet:true, thisDay:true});
      continue;
    }
  }
  return out;
}

/* v59x-bdays: 🎂 Celebrity Birthdays button right next to 📅 Days. One tap = who was born that day: name, age they turn, who they are.
   People prep put on today's sheet come first (marked "on today's sheet"), then the history library (history-days-MM.json: births, plus Michigan born).
   Light: builds only the small list inside its own modal; never re-renders the story views. */
let bdWhich='today';
function bdNormName(n){ return String(n||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/["“”'’.]/g,'').replace(/[^a-z0-9]+/g,' ').trim(); }
/* "Hailee Steinfeld, American actress, singer and songwriter" / "Jim Harrison (American poet, novelist (1937–2016))" -> name + who they are */
function bdSplitHist(text){
  let t=dbCleanHist(text); let name=t, known='';
  const pm=t.match(/^(.+?)\s*\((.+)\)\s*$/);
  if(pm){ name=pm[1]; known=pm[2]; }
  else { const i=t.indexOf(', '); if(i>0){ name=t.slice(0,i); known=t.slice(i+2); } }
  known=known.replace(/\s*\((?:born\s+)?\d{4}(?:\s*[–-]\s*\d{4})?\)\s*/gi,' ').replace(/\s+/g,' ').trim();
  if(known && /^[a-z]/.test(known)) known=known[0].toUpperCase()+known.slice(1);
  return {name:name.trim(), known};
}
function bdDiedYear(text){ const m=String(text||'').match(/\((?:[^()]*?)\b\d{4}\s*[–-]\s*(\d{4})\)/); return m?+m[1]:0; }
function bdHistPeople(date){
  const rec=dbHistRec(date); if(!rec) return null;
  const out=[];
  (rec.births||[]).forEach(x=>{ const s=bdSplitHist(x.text); out.push({name:s.name, known:s.known, year:Number(x.year)||0, dead:!!x.dead||!!bdDiedYear(x.text), died:bdDiedYear(x.text), url:x.url||'', mi:false}); });
  (rec.mi||[]).forEach(x=>{ if(x.kind!=='born') return; const s=bdSplitHist(x.text); const k=bdNormName(s.name); const dup=out.find(o=>bdNormName(o.name)===k);
    if(dup){ dup.mi=true; if(x.dead) dup.dead=true; if(!dup.died) dup.died=bdDiedYear(x.text); return; }
    out.push({name:s.name, known:s.known, year:Number(x.year)||0, dead:!!x.dead||!!bdDiedYear(x.text), died:bdDiedYear(x.text), url:x.url||'', mi:true}); });
  return out;
}
function bdAge(p, date){
  const y=parseYmd(date).getFullYear();
  if(p.year && y-p.year>0 && y-p.year<130) return y-p.year;
  if(p.age) return p.age;
  return 0;
}
function bdList(date){
  const hist=bdHistPeople(date)||[];
  const sheet=date===todayET() ? bdSheetBirthdays(dbSheetText(date), date) : [];
  const out=[], used=new Set();
  sheet.forEach(s=>{
    const k=bdNormName(s.name); const hit=hist.find(h=>bdNormName(h.name)===k) || hist.find(h=>{ const a=bdNormName(h.name); return a && k && (a.endsWith(' '+k) || k.endsWith(' '+a)); });
    if(hit) used.add(bdNormName(hit.name));
    out.push({name:s.name, known:s.known || (hit?hit.known:''), year:s.year || (hit?hit.year:0), age:s.age, dead:hit?hit.dead:false, died:hit?hit.died:0, url:hit?hit.url:'', mi:hit?hit.mi:false, sheet:true, note:s.note});
  });
  hist.forEach(h=>{ if(used.has(bdNormName(h.name))) return; out.push(Object.assign({sheet:false}, h)); });
  return {list:out, loaded:!!dbHistRec(date), sheetN:sheet.length};
}
function bdCard(p, date){
  const c=h('div',{className:'bdcard'+(p.sheet?' sheet':'')+(p.dead?' late':'')});
  const hd=h('div',{className:'bdhd'}, h('span',{className:'bdnm'}, dbTxt(p.name)));
  const age=bdAge(p,date);
  if(age) hd.append(h('span',{className:'bdage'}, (p.dead?'would be ':'turns ')+age));
  if(p.sheet) hd.append(h('span',{className:'bdk sheet'}, "⭐ on today's sheet"));
  if(p.mi) hd.append(h('span',{className:'bdk'}, '🌲 Michigan'));
  if(p.dead) hd.append(h('span',{className:'bdk'}, '🕯️ passed'+(p.died?' '+p.died:'')));
  c.append(hd);
  const known=p.known || '';
  if(known) c.append(h('div',{className:'bdknown'}, dbTxt(known)));
  if(p.year) c.append(h('div',{className:'bdborn'}, 'Born '+p.year));
  if(p.url) c.append(h('a',{href:p.url,target:'_blank',rel:'noopener',className:'dbln bdln'}, 'Source ↗'));
  return c;
}
function bdRender(){
  const m=$('#bdaysModal'); if(!m) return;
  const date=dbDate(bdWhich), d=parseYmd(date);
  $('#bdaysTitle').textContent='🎂 Celebrity Birthdays · '+FULLDAYS[d.getDay()]+', '+MONS[d.getMonth()]+' '+d.getDate();
  $('#bdaysTabToday').setAttribute('aria-selected', String(bdWhich==='today')); $('#bdaysTabToday').classList.toggle('on', bdWhich==='today');
  $('#bdaysTabTomorrow').setAttribute('aria-selected', String(bdWhich==='tomorrow')); $('#bdaysTabTomorrow').classList.toggle('on', bdWhich==='tomorrow');
  const r=bdList(date), L=$('#bdaysList'); L.innerHTML='';
  const live=r.list.filter(p=>!p.dead), late=r.list.filter(p=>p.dead);
  $('#bdaysMeta').textContent=(live.length+(live.length===1?' person':' people')+' born '+(bdWhich==='today'?'today':'tomorrow'))
    +(r.sheetN?' · '+r.sheetN+' on today\'s sheet':'')+(bdWhich==='today' && !state.sheet?' · sheet not loaded':'');
  live.forEach(p=>L.append(bdCard(p,date)));
  if(late.length){ const dt=h('details',{className:'dbmore bdlate'}, h('summary',{}, '🕯️ Born this day, since passed ('+late.length+')')); late.forEach(p=>dt.append(bdCard(p,date))); L.append(dt); }
  if(!r.list.length) L.append(h('div',{className:'dim dbnote'}, r.loaded ? 'No birthdays on file for '+nice(date)+'.' : (dbHistBusy?'Loading birthdays…':(isHttp?'Birthdays not available right now.':'Birthdays need the web version.'))));
  else L.append(h('div',{className:'dim dbnote'}, 'History library: Wikipedia/Wikidata, not checked by Hot Sheet. Confirm before air.'));
}
function bdRefresh(){
  const m=$('#bdaysModal'); if(!m || !m.classList.contains('on')) return;
  try{ if(typeof hsShouldDefer==='function' && hsShouldDefer()){ hsRenderQ.set('bdays',{fn:bdRefresh,self:null,args:[]}); return; } }catch(e){}
  const top=m.scrollTop; bdRender(); m.scrollTop=top;
}
function bdEnsureHist(date){   /* resolves once the month file is in (dbLoadHist returns early if another caller already started it) */
  return Promise.resolve().then(()=>dbLoadHist(date)).catch(()=>{}).then(()=>{
    if(dbHistRec(date) || !isHttp) return;
    return new Promise(res=>{ let n=0; const t=setInterval(()=>{ n++; if(dbHistRec(date) || !dbHistBusy || n>40){ clearInterval(t); res(); } }, 150); });
  });
}
function bdBarUpdate(){
  const chip=$('#bdaysChip'); if(!chip) return;
  const t=todayET();
  if(!dbHistRec(t) && isHttp){ bdEnsureHist(t).then(()=>{ try{ bdBarUpdate(); }catch(e){} bdRefresh(); }).catch(()=>{}); }
  let n=0; try{ n=bdList(t).list.filter(p=>!p.dead).length; }catch(e){}
  $('#bdaysChipT').textContent = n ? ' · '+n : '';
  chip.setAttribute('aria-label','Celebrity birthdays today'+(n?', '+n:''));
}
function openBdays(which){ bdWhich=which==='tomorrow'?'tomorrow':'today'; $('#bdaysModal').classList.add('on'); bdRender(); bdEnsureHist(dbDate(bdWhich)).then(()=>{ bdRefresh(); bdBarUpdate(); }).catch(()=>{}); $('#bdaysModal').scrollTop=0; }
function closeBdays(){ $('#bdaysModal').classList.remove('on'); try{ $('#bdaysChip').focus({preventScroll:true}); }catch(e){} }
if($('#bdaysChip')){
  $('#bdaysChip').onclick=()=>openBdays('today');
  $('#bdaysTabToday').onclick=()=>{ bdWhich='today'; bdRender(); };
  $('#bdaysTabTomorrow').onclick=()=>{ bdWhich='tomorrow'; bdRender(); bdEnsureHist(dbDate('tomorrow')).then(()=>bdRefresh()).catch(()=>{}); };
  $('#bdaysModal').addEventListener('click',e=>{ if(e.target.id==='bdaysModal') closeBdays(); });
  setTimeout(bdBarUpdate, 0);
  setTimeout(()=>{ if(window.__hsTest) Object.assign(window.__hsTest, {bdList, bdSheetBirthdays, bdSplitHist, openBdays, closeBdays, bdRender, bdBarUpdate}); }, 0);
}

/* v59y-otc: 🎸 Off the Charts backlog. AJ triages song picks (KEEP / REMIX / TRASH) right here.
   Picks come from otc-backlog.json (built from prep's .md by tools/otc_backlog.py). A tap paints just that card, saves on this device
   and posts to the station backend (hot-sheet-api /otc); prep reads the same choices back with GET /otc. No story re-render. */
var OTC_API=HS_API ? HS_API+'/otc' : '';
var otcData=null, otcSel=lsGet('hs:otc',{}), otcHideTrash=!!lsGet('hs:otcHideTrash',false), otcRefs={}, otcLoading=false, otcPushT=null;
const OTC_CH=[['keep','KEEP','✅'],['remix','REMIX','🔧'],['trash','TRASH','🗑️']];
function otcChoice(id){ const s=otcSel[id]; return (s && s.c) || 'undecided'; }
function otcCounts(){ const n={keep:0,remix:0,trash:0,undecided:0}; ((otcData&&otcData.picks)||[]).forEach(p=>{ n[otcChoice(p.id)]++; }); return n; }
function otcSave(){ try{ LS.setItem('hs:otc',JSON.stringify(otcSel)); }catch(e){} }
function otcPaintCard(p){
  const r=otcRefs[p.id]; if(!r) return; const c=otcChoice(p.id);
  r.card.className='otccard '+c+(otcHideTrash && c==='trash'?' gone':'');
  r.btns.forEach(([k,b])=>{ const on=k===c; b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on)); });
  r.state.textContent = c==='undecided' ? 'Undecided' : (OTC_CH.find(x=>x[0]===c)[2]+' '+c.toUpperCase());
}
function otcPaintSummary(){
  const n=otcCounts(), t=((otcData&&otcData.picks)||[]).length;
  const el=$('#otcSum'); if(el) el.textContent=n.keep+' kept · '+n.remix+' remix · '+n.trash+' trashed · '+n.undecided+' undecided';
  const chip=$('#otcChipT'); if(chip) chip.textContent = t && n.undecided ? ' · '+n.undecided : '';
  const hb=$('#otcHide'); if(hb){ hb.textContent=(otcHideTrash?'Show':'Hide')+' trashed'+(n.trash?' ('+n.trash+')':''); hb.setAttribute('aria-pressed',String(otcHideTrash)); hb.hidden=!n.trash && !otcHideTrash; }
}
function otcPush(p){   /* post one pick to the station backend; keep it marked unsent until it lands, retry later */
  const s=otcSel[p.id]; if(!s || !OTC_API || !isHttp) return;
  fetch(OTC_API+'/'+encodeURIComponent(p.id),{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({choice:s.c,at:s.at,artist:p.artist,title:p.title}),cache:'no-store'})
    .then(r=>{ if(r.ok){ const cur=otcSel[p.id]; if(cur && cur.at===s.at){ delete cur.u; otcSave(); } } }).catch(()=>{});
}
function otcPick(id, c){
  const p=((otcData&&otcData.picks)||[]).find(x=>x.id===id); if(!p) return;
  const nc = otcChoice(id)===c ? 'undecided' : c;   /* tap the lit button again = back to undecided */
  otcSel[id]={c:nc, at:Date.now(), u:1}; otcSave();
  otcPaintCard(p); otcPaintSummary(); try{ tapHaptic(); }catch(e){}
  otcPush(p);
}
function otcCard(p){
  const card=h('div',{className:'otccard undecided'});
  const hd=h('div',{className:'otchd'}, h('span',{className:'otcn'}, String(p.n||'')), h('span',{className:'otcnm'}, p.artist+' · “'+p.title+'”'+(p.year?' ('+p.year+')':'')));
  const state=h('span',{className:'otcst'}, 'Undecided'); hd.append(state); card.append(hd);
  if(p.url) card.append(h('a',{href:p.url,target:'_blank',rel:'noopener',className:'dbln otcyt'}, '▶ Listen on YouTube ↗'+(p.linkNote?' ('+p.linkNote+')':'')));
  const bar=h('div',{className:'otcbtns',role:'group','aria-label':'Your call on '+p.title}); const btns=[];
  OTC_CH.forEach(([k,lab,ic])=>{ const b=h('button',{type:'button',className:'otcb '+k,'aria-pressed':'false'}, ic+' '+lab); b.onclick=()=>otcPick(p.id,k); bar.append(b); btns.push([k,b]); });
  card.append(bar);
  if(p.pitch) card.append(h('div',{className:'otcrow'}, h('b',{}, 'Pitch '), p.pitch));
  if(p.read) card.append(h('div',{className:'otcrow otcread'}, h('b',{}, 'On-air read '), p.read));
  if(p.clean) card.append(h('div',{className:'otcrow otcclean'}, h('b',{}, 'Clean? '), p.clean));
  otcRefs[p.id]={card,btns,state}; return card;
}
function otcBuild(){
  const L=$('#otcList'); if(!L || !otcData) return; L.innerHTML=''; otcRefs={};
  (otcData.picks||[]).forEach(p=>{ L.append(otcCard(p)); otcPaintCard(p); });
  if(!(otcData.picks||[]).length) L.append(h('div',{className:'dim dbnote'}, 'No picks loaded yet.'));
  $('#otcMeta').textContent=(otcData.picks||[]).length+' picks · tap again to undo';
  if(otcData.note) L.prepend(h('details',{className:'dbmore'}, h('summary',{}, 'Notes from prep'), h('div',{className:'dim dbnote'}, otcData.note)));
  if((otcData.dropped||[]).length){ const dd=h('details',{className:'dbmore'}, h('summary',{}, 'Considered and dropped ('+otcData.dropped.length+')')); otcData.dropped.forEach(x=>dd.append(h('div',{className:'dim dbnote'}, x))); L.append(dd); }
  otcPaintSummary();
}
async function otcMerge(){   /* pull the shared choices (another device, or prep's reset); newest tap wins; push anything still unsent */
  if(!OTC_API || !isHttp || !otcData) return;
  try{
    const r=await fetch(OTC_API+'?t='+Date.now(),{cache:'no-store'}); if(!r.ok) return; const j=await r.json(); let changed=false;
    (j.picks||[]).forEach(x=>{ const at=Date.parse(x.updatedAt)||0, cur=otcSel[x.id]; if(!otcRefs[x.id]) return;
      if(!cur || (!cur.u && at>cur.at)){ if(!cur || cur.c!==x.choice){ otcSel[x.id]={c:x.choice,at}; changed=true; } } });
    if(changed){ otcSave(); (otcData.picks||[]).forEach(otcPaintCard); otcPaintSummary(); }
    (otcData.picks||[]).forEach(p=>{ const s=otcSel[p.id]; if(s && s.u) otcPush(p); });
  }catch(e){}
}
async function otcLoad(){
  if(otcLoading) return; otcLoading=true;
  try{ const j=await fetchJson('otc-backlog.json'); if(j && Array.isArray(j.picks)){ const first=!otcData; const same=otcData && JSON.stringify(otcData.picks)===JSON.stringify(j.picks); otcData=j; try{ LS.setItem('hs:otcData',JSON.stringify(j)); }catch(e){} if(first||!same) otcBuild(); else otcPaintSummary(); } }
  catch(e){ if(!otcData){ const c=lsGet('hs:otcData',null); if(c){ otcData=c; otcBuild(); } } }
  otcLoading=false; if(!otcData) $('#otcMeta').textContent='Picks not available right now.'; else otcMerge();
}
function openOtc(){ $('#otcModal').classList.add('on'); if(otcData) otcBuild(); else{ const c=lsGet('hs:otcData',null); if(c){ otcData=c; otcBuild(); } else $('#otcMeta').textContent='Loading picks…'; } $('#otcModal').scrollTop=0; otcLoad(); }
function closeOtc(){ $('#otcModal').classList.remove('on'); }
/* v59z-otcmenu: AJ (12/11 7:49 PM): no extra top-bar button. The backlog lives where Off the Charts already is: in the ☰ Sections pull-down
   (every day, so he can triage ahead), and as a small link inside the Friday Off the Charts section. Hidden on Good Vibes. */
function otcMenuSync(){
  const p=document.getElementById('secPanel'), nav=document.getElementById('tabs'); if(!p || !nav || hsHides('otc')) return;
  let b=document.getElementById('otcMenuBtn');
  if(!b){ b=h('button',{type:'button', id:'otcMenuBtn', 'aria-haspopup':'dialog'}, h('span',{}, '🎸 Off the Charts backlog'), h('span',{className:'cat'}, 'Keep · Remix · Trash')); b.onclick=()=>{ const sb=document.getElementById('secBtn'); try{ if(sb && sb.getAttribute('aria-expanded')==='true') sb.click(); }catch(e){} openOtc(); }; }
  const oc=[...nav.querySelectorAll('button[role=tab]')].find(x=>/^off the charts$/i.test((x.childNodes[0]&&x.childNodes[0].textContent||'').trim()));
  const want = oc ? oc.nextSibling : (nav.firstChild===b ? b.nextSibling : nav.firstChild);
  if(oc ? b.previousSibling!==oc : false) nav.insertBefore(b, oc.nextSibling);
  else if(!oc && b.parentNode!==nav) nav.insertBefore(b, nav.firstChild);
  else if(!b.parentNode) nav.append(b);
}
function otcSectionLink(){
  if(hsHides('otc') || !state || state.tab!=='offcharts') return;
  const view=$('#view'); if(!view || view.querySelector('.otcseclink')) return;
  const a=h('button',{type:'button', className:'otcseclink', 'aria-haspopup':'dialog'}, '🎸 Off the Charts backlog (keep / remix / trash)');
  a.onclick=openOtc; const hd=view.querySelector('h2'); if(hd) hd.after(a); else view.prepend(a);
}
try{ const _rv=renderView; renderView=function(){ const r=_rv.apply(this,arguments); try{ otcSectionLink(); }catch(e){} return r; }; }catch(e){}
setTimeout(()=>{ const nav=document.getElementById('tabs'); if(nav){ otcMenuSync(); try{ new MutationObserver(()=>otcMenuSync()).observe(nav,{childList:true}); }catch(e){} } }, 0);
if($('#otcModal')){
  $('#otcModal').addEventListener('click',e=>{ if(e.target.id==='otcModal') closeOtc(); });
  $('#otcHide').onclick=()=>{ otcHideTrash=!otcHideTrash; lsSet('hs:otcHideTrash',otcHideTrash); ((otcData&&otcData.picks)||[]).forEach(otcPaintCard); otcPaintSummary(); };
  addEventListener('online',()=>{ if(otcData) otcMerge(); });
  setTimeout(()=>{ if(isHttp) otcLoad(); },1500);   /* so the chip can show how many are still undecided */
  setTimeout(()=>{ if(window.__hsTest) Object.assign(window.__hsTest, {openOtc, closeOtc, otcPick, otcCounts, otcLoad}); }, 0);
}

/* v59z-billboard: 📊 Billboard chart. Reads billboard.json (written by prep). Shape: {chart, week, source, entries:[{rank,title,artist,last,peak,weeks}]}
   or, when several charts, a top-level "charts" array of those objects. Missing values show a dash; nothing is invented. Off on stations with hide.billboard (Good Vibes). */
var bbData=null, bbSel=0, bbLoading=false;
function bbCharts(j){
  if(!j || typeof j!=='object') return [];
  const arr = Array.isArray(j.charts) ? j.charts : [j];
  return arr.filter(c=>c && typeof c==='object' && Array.isArray(c.entries));
}
function bbVal(v){ return (v===null || v===undefined || v==='') ? '–' : String(v); }
function bbNum(v){ if(v===null||v===undefined||v==='') return null; const n=Number(v); return Number.isFinite(n) ? n : null; }
function bbWeek(w){
  if(!w) return '–';
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(w)); if(!m) return String(w);
  const d=new Date(+m[1], +m[2]-1, +m[3]);
  return d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
}
function bbMove(e){
  const l=e.last, r=bbNum(e.rank);
  const ls = (typeof l==='string') ? l.trim().toLowerCase() : '';
  if(ls==='new') return {t:'NEW', c:'new'};
  if(ls==='re' || ls==='re-entry' || ls==='reentry') return {t:'RE', c:'re'};
  const ln=bbNum(l);
  if(ln===null || r===null) return {t:'–', c:'none'};
  if(ln===r) return {t:'=', c:'same'};
  return ln>r ? {t:'▲'+(ln-r), c:'up'} : {t:'▼'+(r-ln), c:'down'};
}
function bbShort(name){ return String(name||'Chart').replace(/^billboard\s+/i,''); }
function bbBuild(){
  const L=$('#bbList'), T=$('#bbTabs'), M=$('#bbMeta'); if(!L) return;
  const charts=bbCharts(bbData);
  L.innerHTML=''; T.innerHTML='';
  if(!charts.length){ T.hidden=true; M.textContent=''; L.append(h('div',{className:'dim dbnote'}, bbData ? 'No chart loaded yet.' : 'Chart not available right now.')); return; }
  if(bbSel>=charts.length) bbSel=0;
  T.hidden = charts.length<2;
  charts.forEach((c,i)=>{ const b=h('button',{type:'button', role:'tab', 'aria-selected':String(i===bbSel), className:i===bbSel?'on':''}, bbShort(c.chart)); b.onclick=()=>{ bbSel=i; bbBuild(); }; T.append(b); });
  const c=charts[bbSel];
  M.innerHTML='';
  M.append(h('span',{}, bbVal(c.chart)+' · Week of '+bbWeek(c.week)));
  if(c.source && /^https?:\/\//i.test(String(c.source))){ M.append(' · '); M.append(h('a',{href:String(c.source), target:'_blank', rel:'noopener', className:'bblnk'}, 'Source ↗')); }
  const head=h('div',{className:'bbrow bbhead'}, h('span',{className:'bbrk'}, '#'), h('span',{className:'bbsong'}, 'Song'), h('span',{className:'bbmv'}, 'Move'), h('span',{className:'bbpk'}, 'Peak'), h('span',{className:'bbwk'}, 'Wks'));
  L.append(head);
  c.entries.forEach(e=>{
    if(!e || typeof e!=='object') return;
    const mv=bbMove(e);
    const row=h('div',{className:'bbrow'},
      h('span',{className:'bbrk'}, bbVal(e.rank)),
      h('span',{className:'bbsong'}, h('span',{className:'bbt'}, bbVal(e.title)), h('span',{className:'bba'}, bbVal(e.artist))),
      h('span',{className:'bbmv bbm-'+mv.c}, mv.t),
      h('span',{className:'bbpk'}, bbVal(e.peak)),
      h('span',{className:'bbwk'}, bbVal(e.weeks)));
    L.append(row);
  });
  if(!c.entries.length) L.append(h('div',{className:'dim dbnote'}, 'No entries for this chart.'));
}
async function bbLoad(){
  if(bbLoading) return; bbLoading=true;
  try{ const j=await fetchJson('billboard.json'); if(bbCharts(j).length){ bbData=j; try{ LS.setItem('hs:bbData',JSON.stringify(j)); }catch(e){} bbBuild(); } else if(!bbData){ bbData=j; bbBuild(); } }
  catch(e){ if(!bbData){ const c=lsGet('hs:bbData',null); if(c) bbData=c; } bbBuild(); }
  bbLoading=false;
}
function openBb(){ const m=$('#bbModal'); if(!m) return; m.classList.add('on'); if(!bbData){ const c=lsGet('hs:bbData',null); if(c) bbData=c; } if(bbData) bbBuild(); else $('#bbMeta').textContent='Loading chart…'; m.scrollTop=0; bbLoad(); }
function closeBb(){ const m=$('#bbModal'); if(m) m.classList.remove('on'); }
function bbMenuSync(){
  const p=document.getElementById('secPanel'), nav=document.getElementById('tabs'); if(!p || !nav || hsHides('billboard')) return;
  let b=document.getElementById('bbMenuBtn');
  if(!b){ b=h('button',{type:'button', id:'bbMenuBtn', 'aria-haspopup':'dialog'}, h('span',{}, '📊 Billboard chart'), h('span',{className:'cat'}, 'Hot 100 · Pop Airplay')); b.onclick=()=>{ const sb=document.getElementById('secBtn'); try{ if(sb && sb.getAttribute('aria-expanded')==='true') sb.click(); }catch(e){} openBb(); }; }
  const otc=document.getElementById('otcMenuBtn');
  const oc=[...nav.querySelectorAll('button[role=tab]')].find(x=>/^off the charts$/i.test((x.childNodes[0]&&x.childNodes[0].textContent||'').trim()));
  const anchor = (otc && otc.parentNode===nav) ? otc : ((oc && oc.parentNode===nav) ? oc : null);
  if(anchor){ if(b.previousSibling!==anchor || b.parentNode!==nav) nav.insertBefore(b, anchor.nextSibling); }
  else if(b.parentNode!==nav) nav.insertBefore(b, nav.firstChild);
}
setTimeout(()=>{ const nav=document.getElementById('tabs'); if(nav){ bbMenuSync(); try{ new MutationObserver(()=>bbMenuSync()).observe(nav,{childList:true}); }catch(e){} } }, 0);
if($('#bbModal')){
  $('#bbModal').addEventListener('click',e=>{ if(e.target.id==='bbModal') closeBb(); });
  setTimeout(()=>{ if(isHttp && !hsHides('billboard')) bbLoad(); },1800);
  setTimeout(()=>{ if(window.__hsTest) Object.assign(window.__hsTest, {openBb, closeBb, bbCharts, bbMove}); }, 0);
}

/* ---------- in-studio guests (dated list, local overlay + sync) ---------- */
var guDefaults={version:1, guests:[]};
var guOv=lsGet('hs:guLocal', {items:{}});
var guMentions=lsGet('hs:guMentions', {});
var weekCal=lsGet('hs:weekCal', {items:{}, hidden:{}});
if(!weekCal || typeof weekCal!=='object') weekCal={items:{}, hidden:{}};
weekCal.items=weekCal.items||{}; weekCal.hidden=weekCal.hidden||{};
try{ for(const it of Object.values(weekCal.items)){ if(it && !it.deleted && !it.owner) it.owner=it.onlyShift||'truce'; } }catch(e){}   // v59 migration: owner
async function loadGuests(){
  if(isHttp){ try{ const j=await fetchJson('guests.json'); if(j && Array.isArray(j.guests)){ guDefaults=j; lsSet('hs:guDefaults', j); } }catch(e){} }
  renderGuests(); if(typeof renderWeekCal==='function') renderWeekCal(); }
function allGuests(){ if(hsHides('guests')) return []; return mergeList((guDefaults||{}).guests, guOv).filter(g=>g && g.id); }
function guestTime(g){ const t=String((g&&g.time)||'').trim(); if(!t) return ''; const n=(typeof normHm==='function')?normHm(t, t):t; return /^\d{2}:\d{2}$/.test(n)?n:''; }
function guestMinsLeft(g, p=etParts()){
  const d=ymdOrEmpty(g&&g.date); if(!d) return null;
  const days=daysBetween(p.date, d);
  const tm=guestTime(g);
  const gMin=tm?hmToMin(tm):0;
  return days*24*60 + (gMin - hmToMin(p.hm));
}
function guestCountLabel(g, p=etParts()){
  const mins=guestMinsLeft(g,p); if(mins==null) return '';
  if(mins>=24*60){ const d=Math.round(mins/1440); return 'in '+d+' day'+(d===1?'':'s'); }
  if(mins>=60){ const h=Math.floor(mins/60), m=mins%60; return 'in '+h+'h'+(m?(' '+m+'m'):''); }
  if(mins>0) return 'in '+mins+'m';
  if(mins>=-150) return 'now';
  return '';
}
function guestWho(g){ return [g&&g.name, g&&g.role].filter(Boolean).join(', '); }
function guestTimeLabel(g){ const tm=guestTime(g); return tm?(typeof fmt12==='function'?fmt12(tm):tm):''; }
function guestKind(g, p=etParts()){
  const n=daysBetween(p.date, ymdOrEmpty(g.date)||'');
  if(n>0) return 'upcoming';
  if(n<0) return 'past';
  const mins=guestMinsLeft(g,p);
  if(mins!=null && mins<=0 && mins>=-150) return 'now';
  return 'today';
}
function guestLine(g, kind){
  const icon=(g.icon||'🎙'), who=guestWho(g), tm=guestTimeLabel(g);
  if(kind==='upcoming'){
    const when=(nice(g.date)||g.date)+(tm?' '+tm:'');
    return icon+' Upcoming '+when+' · '+who;
  }
  if(kind==='past') return icon+' Was in studio'+(tm?' '+tm:'')+' · '+who;
  return icon+' In studio'+(tm?' '+tm:'')+' · '+who;
}
function guestShouldShow(g, p=etParts()){
  if(!g || g.active===false) return false;
  const d=ymdOrEmpty(g.date); if(!d) return false;
  const n=daysBetween(p.date, d);
  if(n===0) return true;
  if(n>0 && n<=7) return true;
  if(state.date && state.date===d && n>0 && n<=14) return true;
  return false;
}
function renderGuests(){
  const box=$('#guestChips'); if(!box) return;
  const p=etParts();
  const list=allGuests().filter(g=>guestShouldShow(g,p) && !(typeof guestMentioned==='function' && guestMentioned(g.id,p))).sort((a,b)=>{
    const ad=ymdOrEmpty(a.date)||'', bd=ymdOrEmpty(b.date)||'';
    if(ad!==bd) return ad<bd?-1:1;
    return (guestTime(a)||'99:99').localeCompare(guestTime(b)||'99:99');
  });
  const sig=list.map(g=>{
    const view=state.date && state.date===ymdOrEmpty(g.date) && daysBetween(p.date, g.date)>0;
    const kind=view?'today':guestKind(g,p);
    return g.id+'|'+kind+'|'+guestCountLabel(g,p)+'|'+guestLine(g, kind);
  }).join(';');
  if(box.dataset.sig===sig) return;
  box.dataset.sig=sig; box.innerHTML='';
  for(const g of list){
    const view=state.date && state.date===ymdOrEmpty(g.date) && daysBetween(p.date, g.date)>0;
    const kind=view?'today':guestKind(g,p);
    const line=guestLine(g, kind);
    const count=guestCountLabel(g,p);
    const title=[line, count, g.note].filter(Boolean).join(' · ');
    box.append(h('button',{type:'button', className:'guestchip '+kind, title:title+' · Tap to mark mentioned for this shift', 'aria-label':title+'. Tap to mark mentioned for this shift', 'data-guest':g.id, on:{click:()=>{ if(typeof tapHaptic==='function') tapHaptic(); if(typeof markGuestMentioned==='function') markGuestMentioned(g.id); }}},
      line, count?h('span',{className:'n'}, '\xa0'+count):null));
  }
  if(typeof setHdr==='function') setHdr();
}
function mentionBucket(p=etParts()){
  const sh=typeof currentShift==='function'?currentShift(p):null;
  return p.date+'#'+((sh&&sh.id)||'truce');
}
function guestMentioned(id, p=etParts()){
  const b=mentionBucket(p);
  return !!(guMentions && guMentions[b] && guMentions[b][id]);
}
function markGuestMentioned(id, on){
  const p=etParts(); const b=mentionBucket(p);
  guMentions=guMentions||{};
  guMentions[b]=guMentions[b]||{};
  if(on===false) delete guMentions[b][id];
  else guMentions[b][id]=new Date().toISOString();
  if(!Object.keys(guMentions[b]).length) delete guMentions[b];
  lsSet('hs:guMentions', guMentions);
  if(typeof renderGuests==='function') renderGuests();
  if(on!==false && typeof toast==='function') toast('Mentioned — hidden for this shift');
}
function weekCalDates(p=etParts()){
  const out=[];
  for(let i=0;i<7;i++) out.push(typeof dateAdd==='function'?dateAdd(p.date,i):p.date);
  return out;
}
function weekCalAll(on){
  const id=(typeof viewProfile==='function'?viewProfile():'truce')||'truce';
  weekCal=weekCal||{items:{},hidden:{},allByProfile:{}};
  weekCal.allByProfile=weekCal.allByProfile||{};
  if(weekCal.allByProfile[id]==null){
    try{ if(LS.getItem('hs:weekCalAll:'+id)==='1') weekCal.allByProfile[id]=true; }catch(e){}
  }
  if(on===undefined) return !!weekCal.allByProfile[id];
  weekCal.allByProfile[id]=!!on;
  if(typeof weekCalSave==='function') weekCalSave();
  return !!on;
}
function weekCalShiftOf(it){
  if(it && it.onlyShift) return it.onlyShift;
  const tm=(it&&it.time)||'';
  if(!tm || typeof defaultShifts!=='function') return '';
  const sh=defaultShifts().find(s=>tm>=s.start && tm<s.end);
  return (sh&&sh.id)||'';
}
function weekCalFitsShift(it, profile){
  if(weekCalAll()) return true;
  const sid=weekCalShiftOf(it);
  return !sid || sid===profile;
}
function weekCalSave(){ lsSet('hs:weekCal', weekCal); }
/* v59: custom entries belong to a profile (owner). Older items: owner = their onlyShift profile, else AJ. */
function weekCalOwner(it){ return (it&&it.owner)||(it&&it.onlyShift)||'truce'; }
function weekCalMigrate(){ let n=0; for(const it of Object.values((weekCal&&weekCal.items)||{})){ if(it && !it.deleted && !it.owner){ it.owner=it.onlyShift||'truce'; n++; } } if(n) weekCalSave(); return n; }
function weekCalVisible(it, profile){ if(weekCalAll()) return true;   // Everyone
  if(it.src==='custom') return weekCalOwner(it.raw||it)===profile;       // Mine: my own entries
  const sid=weekCalShiftOf(it); return !sid || sid===profile; }         // station items go to everyone (shift-limited ones only on their own tab)
var weekEvents=lsGet('hs:weekEvents', []);
async function b59LoadEvents(){ if(!isHttp) return; try{ const j=await fetchJson('events.json'); if(j && Array.isArray(j.events)){ weekEvents=j.events; try{ LS.setItem('hs:weekEvents', JSON.stringify(weekEvents)); }catch(e){} if(typeof renderWeekCal==='function') renderWeekCal(); } }catch(e){} }
function weekCalRange(it){ if(!it||!it.time) return ''; const a=weekCalLabelTime(it.time); return it.endTime?a+'–'+weekCalLabelTime(it.endTime):a; }
/* v59p-weekcal-js:start */
function weekCalShortTime(tm){   /* v59p-weekcal: compact 7a / 11a / 4p / 9:30a */
  if(!tm) return '';
  const [H,M]=String(tm).split(':').map(Number);
  if(!Number.isFinite(H)) return (typeof weekCalLabelTime==='function'?weekCalLabelTime(tm):String(tm));
  return ((H%12)||12)+(M?':'+String(M).padStart(2,'0'):'')+(H>=12?'p':'a');
}
function weekCalShortRange(it){ if(!it||!it.time) return ''; const a=weekCalShortTime(it.time); return it.endTime?a+'–'+weekCalShortTime(it.endTime):a; }
function weekCalCrossTalkAt(){   /* v59p-weekcal */
  try{
    const clock=(typeof r1Clock==='function'?r1Clock('truce'):[])||[];
    const hit=clock.find(x=>x && /cross\s*talk/i.test(x.title||'') && x.at);
    if(hit&&/^\d{2}:\d{2}$/.test(hit.at)) return hit.at;
  }catch(e){}
  try{
    const raw=((((typeof r1Station==='function'?r1Station():null)||{}).clocks)||{}).truce||[];
    const hit=raw.find(x=>x && /cross\s*talk/i.test(x.title||'') && x.at);
    if(hit){ const t=String(hit.at).slice(0,5); if(/^\d{2}:\d{2}$/.test(t)) return t; }
  }catch(e){}
  return '09:30';
}
function weekCalDowOf(d){ try{ if(typeof dowFromDate==='function') return dowFromDate(d); }catch(e){} return new Date(d+'T12:00:00').getDay(); }
function weekCalIsWeekday(d){ const dow=weekCalDowOf(d); return dow>=1 && dow<=5; }
function weekCalSantaWindow(){
  let start='2026-11-30', end='2026-12-08';
  try{
    const g=(typeof allGiveaways==='function'?allGiveaways():[]).find(x=>x&&x.id==='gv-secret-santa');
    if(g){ if(g.start) start=ymdOrEmpty(g.start)||start; if(g.end) end=ymdOrEmpty(g.end)||end; }
  }catch(e){}
  return {start,end};
}
function weekCalSantaEntry(d, g){   /* v59p-santaprizes */
  g=g||{};
  try{
    const map=g.dailyPrizes||g.prizesByDay||{};
    let raw=map && map[d];
    if(!raw && Array.isArray(g.schedule)) raw=(g.schedule.find(x=>x && x.date===d)||null);
    if(!raw) return null;
    if(typeof raw==='string') return {label:raw, winnerPicked:false};
    const sponsor=String(raw.sponsor||'').trim();
    const prize=String(raw.prize||raw.title||'').trim();
    const label=[sponsor, prize].filter(Boolean).join(', ');
    const winnerPicked=!!(raw.winnerPicked || String(raw.status||'')==='Winner picked');
    const santaName=String(raw.secretSanta||'').trim(), winnerName=String(raw.winner||'').trim();   /* v59u-sswinner: daily Secret Santa + winner names */
    const winnerLabel=(santaName&&winnerName)?(santaName+' for '+winnerName):(winnerName||santaName);
    return {label, winnerPicked, sponsor, prize, winnerLabel};
  }catch(e){ return null; }
}
function weekCalSantaPrize(d){
  try{
    const g=(typeof allGiveaways==='function'?allGiveaways():[]).find(x=>x&&x.id==='gv-secret-santa');
    const e=weekCalSantaEntry(d,g);
    return (e&&e.label)||'';
  }catch(e){}
  return '';
}
function weekCalSantaNote(d, g){
  const bonus=(g && (g.bonusPrize||g.bonus)) || 'All winners also get a Two on the Town 2027 discount card.';
  const e=weekCalSantaEntry(d,g);
  let note='During Cross Talk with Courtney.';
  if(e&&e.winnerLabel) note+=" Today's Secret Santa: "+e.winnerLabel+(e.label?' — '+e.label:'')+'.';   /* v59u-sswinner */
  else if(e&&e.label) note+=" Today's prize: "+e.label+'.';
  else note+=' Announce Secret Santa and call today\'s daily winner.';
  if(bonus) note+=' '+bonus.replace(/\.?$/, '.');
  if(e&&e.winnerPicked) note+=' Winner picked.';
  return note.replace(/\s+/g,' ').replace(/\.\./g,'.').trim();
}
function weekCalDanceRead(){
  try{
    const reads=(typeof allStReads==='function'?allStReads():[])||[];
    return reads.find(r=>r && (r.id==='st-dance-party' || /90s,\s*2[kK].*dance party/i.test(r.name||'') || /dance party/i.test(r.short||r.name||'')))||null;
  }catch(e){}
  return null;
}
function weekCalStationItems(){   /* v59p-weekcal: Secret Santa announcements + Saturday Dance Party */
  const days=(typeof weekCalDates==='function'?weekCalDates(etParts()):[]);
  const out=[];
  let g=null; try{ g=(typeof allGiveaways==='function'?allGiveaways():[]).find(x=>x&&x.id==='gv-secret-santa'); }catch(e){}
  if(!g || g.active!==false){
    const win=weekCalSantaWindow();
    const tm=weekCalCrossTalkAt();
    for(const d of days){
      if(!weekCalIsWeekday(d)) continue;
      if(d<win.start || d>win.end) continue;
      out.push({id:'ssa:'+d, src:'secretsanta', type:'event', title:'Secret Santa announcement', date:d, time:tm, onlyShift:'', icon:'🎅', note:weekCalSantaNote(d,g), url:(g&&g.url)||'', raw:g||{id:'gv-secret-santa'}, featured:false});
    }
  }
  const dance=weekCalDanceRead();
  const danceActive=!dance || dance.active!==false;
  const danceKill=(dance && dance.kill && dance.kill!=='TFN' && /^\d{4}-\d{2}-\d{2}$/.test(String(dance.kill)))?String(dance.kill):'';
  if(danceActive){
    const raw=(dance&&dance.text)||'Z93, Good Vibes 107.5, and KLT. North Bar and The Pub, downtown Traverse City. One cover gets you into both. DJ Vi does 90s at The Pub; AJ does Y2K Till Today at North Bar. Saturday night, downtown TC.';
    const note=(typeof readable==='function')?readable(raw):raw;
    for(const d of days){
      if(weekCalDowOf(d)!==6) continue;
      if(danceKill && d>danceKill) continue;
      out.push({id:'st:dance-party:'+d, src:'station', type:'event', title:'90s, 2K & Today Dance Party', date:d, time:'', onlyShift:'', icon:'🎉', note, url:'', raw:dance||{id:'st-dance-party'}, featured:true});
    }
  }
  return out;
}
function weekCalIsJonas(it){
  if(!it||it.src!=='giveaway') return false;
  const blob=((it.raw&&it.raw.id)||'')+' '+(it.title||'')+' '+((it.raw&&(it.raw.name||it.raw.short))||'');
  return /jonas/i.test(blob);
}
/* v59p-weekcal-js:end */
function weekCalCollect(p=etParts()){ if(hsHides('weekCal')) return [];
  const days=new Set(weekCalDates(p));
  const out=[];
  const push=(it)=>{ if(!it||!it.date||!days.has(it.date)) return; if(weekCal.hidden && weekCal.hidden[it.id]) return; out.push(it); };
  if(typeof allGiveaways==='function'){
    for(const g of allGiveaways()){
      if(!g||g.active===false) continue;
      if(g.id==='gv-secret-santa') continue;   /* v59p-weekcal: shown as a 9:30 announcement, not a giveaway row */
      const start=ymdOrEmpty(g.start), end=ymdOrEmpty(g.end), ev=ymdOrEmpty(g.event), an=ymdOrEmpty(g.announce);
      const dates=new Set();
      const archG=g.archived===true;   /* +sugarcontest: archived contests only keep their event date */
      if(start && !archG){
        const last=end||start;
        let d=start;
        for(let n=0;n<60 && d<=last;n++){ if(days.has(d)) dates.add(d); d=dateAdd(d,1); }
      }
      if(ev) dates.add(ev);
      if(an && !archG) dates.add(an);
      const times=(Array.isArray(g.activationTimes)?g.activationTimes:[]).map(t=>String(t||'').slice(0,5)).filter(t=>/^\d{2}:\d{2}$/.test(t));
      const type=(g.type==='contest' || /contest/i.test(g.name||'') || /contest/i.test(g.short||''))?'contest':'giveaway';
      for(const d of dates){
        const win=d===an && !(end && d<=end);   // winner day has no keyword times
        const use=times.length&&!win?times:[''];
        for(const tm of use){
          push({id:'gv:'+g.id+':'+d+(tm?':'+tm:''), src:'giveaway', type, title:(g.short||g.name||'Giveaway')+(win?' winners':''), date:d, time:tm, onlyShift:g.onlyShift||'', icon:g.icon||'🎟', note:g.mention||g.prize||g.announceText||g.notes||'', url:g.url||'', raw:g});
        }
      }
    }
  }
  if(typeof allGuests==='function'){
    for(const g of allGuests()){
      if(!g||g.active===false) continue;
      const d=ymdOrEmpty(g.date); if(!d) continue;
      push({id:'gu:'+g.id, src:'guest', type:'guest', title:g.name||'Guest', date:d, time:guestTime(g), onlyShift:'', icon:g.icon||'🎙', note:[g.role,g.note].filter(Boolean).join(' · '), url:'', raw:g});
    }
  }
  if(typeof allCountdowns==='function'){
    for(const c of allCountdowns()){
      const when=String((c&&c.when)||'');
      const d=when.slice(0,10), tm=(when.charAt(10)==='T'?when.slice(11,16):'');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      push({id:'cd:'+(c.id||d), src:'countdown', type:'event', title:c.name||c.id||'Countdown', date:d, time:/^\d{2}:\d{2}$/.test(tm)?tm:'', onlyShift:'', icon:c.emoji||'📅', note:c.note||'', url:c.source||c.url||'', raw:c});
    }
  }
  for(const e of (weekEvents||[])){ if(!e||!e.id) continue; const d=ymdOrEmpty(e.date); if(!d || gvWinnerDup(e.title,d)) continue;
    push({id:'ev:'+e.id, src:'events', type:e.type||'event', title:e.title||'Event', date:d, time:(e.time||'').slice(0,5), endTime:(e.endTime||'').slice(0,5), onlyShift:e.onlyShift||'', icon:e.icon||'📅', note:e.note||'', url:e.url||'', raw:e}); }
  for(const it of Object.values(weekCal.items||{})){
    if(!it||it.deleted) continue;
    const start=ymdOrEmpty(it.date), end=ymdOrEmpty(it.end)||start;
    if(!start) continue;
    let d=start;
    for(let n=0;n<60 && d<=end;n++){
      push({id:it.id, src:'custom', type:it.type||'event', title:it.title||it.name||'Item', date:d, time:(it.time||'').slice(0,5), endTime:(it.endTime||'').slice(0,5), onlyShift:it.onlyShift||'', icon:it.icon||'', note:it.note||'', url:it.url||'', raw:it});
      d=dateAdd(d,1);
    }
  }
  if(typeof weekCalStationItems==='function'){ for(const it of weekCalStationItems()) push(it); }   /* v59p-weekcal */
  out.sort((a,b)=> (a.date+(a.time||'99:99')+(a.title||'')).localeCompare(b.date+(b.time||'99:99')+(b.title||'')));
  return out;
}
function weekCalLabelTime(tm){
  if(!tm) return '';
  if(typeof fmt12==='function') return fmt12(tm);
  const [H,M]=tm.split(':').map(Number);
  return ((H%12)||12)+(M?':'+String(M).padStart(2,'0'):'')+(H>=12?'p':'a');
}
(function(){ let w=null; addEventListener('resize',()=>{ const nw=window.matchMedia&&matchMedia('(min-width:900px)').matches; if(w!==null && nw!==w && typeof renderWeekCal==='function') renderWeekCal(); w=nw; }); })();
function renderWeekCal(){ if(hsHides('weekCal')){ const wc=document.getElementById('weekCal'); if(wc) wc.hidden=true; return; }
  const el=document.getElementById('weekCal'); if(!el) return;
  const p=etParts();
  const profile=(typeof viewProfile==='function'?viewProfile(p):'truce');
  const all=weekCalAll();
  weekCalMigrate();
  const items=weekCalCollect(p).filter(it=>weekCalVisible(it, profile));
  const days=weekCalDates(p);
  el.hidden=false;
  const bar=document.getElementById('weekCalBar');
  const daysEl=document.getElementById('weekCalDays');
  if(bar){
    bar.innerHTML='';
    bar.append(
      h('button',{type:'button', className:all?'':'on', on:{click:()=>{ weekCalAll(false); renderWeekCal(); }}}, 'Mine · '+(typeof showTabLabel==='function'?showTabLabel(profile):profile)),
      h('button',{type:'button', className:all?'on':'', on:{click:()=>{ weekCalAll(true); renderWeekCal(); }}}, 'Everyone'),
      h('button',{type:'button', on:{click:()=>openWeekCalEditor()}}, 'Edit')
    );
  }
  if(daysEl){
    daysEl.innerHTML=''; daysEl.style.setProperty('--wcn', String(Math.max(1,days.length)));
    const wide=window.matchMedia && matchMedia('(min-width:900px)').matches; daysEl.classList.toggle('wcwide', !!wide); daysEl.classList.toggle('wcstubs', !wide);
    const names=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const colT=t=>({giveaway:'gold',guest:'purple',remote:'blue',event:'green',community:'green',contest:'pink'}[t]||'green');
    const nowHm=p.hm;
    const isPast=(it)=>it.date<p.date || (it.date===p.date && (it.endTime||it.time) && (it.endTime||it.time)<nowHm);
    const miniFlag=(it)=>{
      const kind=(it.type==='contest'||it.type==='giveaway')?(it.type==='contest'?'contest':'giveaway'):'event';
      const fid='fl:wc:'+String(it.id||'');
      try{ if(typeof flagBtn==='function') return flagBtn({id:fid, kind, title:it.title||'Event', tab:'_weekcal', mini:true, jump:{sel:'[data-flag-id="'+fid+'"]', tab:'_weekcal', wcid:it.id}}); }catch(e){}
      return null;
    };   /* v59p-weekcal */
    const mkItem=(it)=>{ const ownTag=(all && it.src==='custom')?' · '+(typeof showTabLabel==='function'?showTabLabel(weekCalOwner(it.raw||it)):''):'';
      const lab=(it.icon?it.icon+' ':'')+(it.time?weekCalRange(it)+' · ':'')+(it.title||'');
      const feat=!!it.featured;
      const meta=h('span',{className:'wcmeta'});
      if(it.time){ const slot=h('span',{className:'wcslot'}); slot.append(h('span',{className:'tm'}, weekCalShortRange(it))); const fl=miniFlag(it); if(fl) slot.append(fl); meta.append(slot); }
      else { const fl=miniFlag(it); if(fl) meta.append(fl); }
      const btn=h('button',{type:'button', className:'wcit wc-'+colT(it.type)+(isPast(it)?' past':'')+(feat?' wcfeat':''), 'data-wcid':it.id, 'data-type':it.type||'', title:lab, on:{click:()=>openWeekCalDetail(it)}},
        h('span',{className:'wct'}, (it.icon?it.icon+' ':'')+(it.title||'')+ownTag), meta);
      const fid='fl:wc:'+String(it.id||'');
      const wrap=h('span',{className:'wcitw'+(feat?' wcfeatw':''), 'data-flag-id':fid, 'data-wcid':it.id});
      wrap.append(btn);
      return wrap; };
    const mkJonasGroup=(slots)=>{
      const first=slots[0];
      const title='Jonas Bros qualifiers';
      const wrap=h('span',{className:'wcitw wcjgroup', 'data-wcid':'gv:'+(((first.raw&&first.raw.id)||'gv-jonas-brothers')+':'+first.date)});
      const times=h('span',{className:'wcjtimes wcmeta'});
      for(const it of slots){ const slot=h('span',{className:'wcslot', 'data-wcid':it.id}); slot.append(h('span',{className:'tm'}, weekCalShortTime(it.time))); const fl=miniFlag(it); if(fl) slot.append(fl); times.append(slot); }
      const extra=h('div',{className:'wcjextra', hidden:true});
      for(const it of slots){ const host=it.onlyShift||(typeof weekCalShiftOf==='function'?weekCalShiftOf(it):''); const hostLab=host&&typeof showTabLabel==='function'?showTabLabel(host):host; extra.append(h('div',{className:'wcjsub'}, (it.time?weekCalShortTime(it.time)+' · ':'')+(hostLab||''))); }
      let open=false;
      const tog=h('button',{type:'button', className:'wcjmore', 'aria-expanded':'false', on:{click:e=>{ e.preventDefault(); e.stopPropagation(); open=!open; extra.hidden=!open; tog.setAttribute('aria-expanded', String(open)); tog.textContent=open?'Hide times':'Details'; }}}, 'Details');
      const btn=h('button',{type:'button', className:'wcit wc-gold wcjrow'+(slots.every(isPast)?' past':''), 'data-wcid':wrap.getAttribute('data-wcid'), 'data-type':'giveaway', title:'🎟 '+title, on:{click:()=>openWeekCalDetail(Object.assign({}, first, {title, time:slots[0].time, endTime:'', note:slots.map(s=>weekCalLabelTime(s.time)).join(' · ')+(first.note?'\n'+first.note:''), raw:first.raw}))}},
        h('span',{className:'wct'}, '🎟 '+title), times);
      wrap.append(btn, tog, extra);
      return wrap;
    };
    const addDayItems=(container, list)=>{
      const dayItems=list.slice().sort((a,b)=> (!!b.featured)-(!!a.featured) || (a.time||'99:99').localeCompare(b.time||'99:99') || (a.title||'').localeCompare(b.title||''));
      const used=new Set();
      for(const it of dayItems){
        if(used.has(it.id)) continue;
        const gid=(it.raw&&it.raw.id)||'';
        if(typeof weekCalIsJonas==='function' && weekCalIsJonas(it) && it.time){
          const slots=dayItems.filter(x=>!used.has(x.id) && weekCalIsJonas(x) && ((x.raw&&x.raw.id)||'')===gid && x.time);
          if(slots.length>1){ slots.forEach(x=>used.add(x.id)); container.append(mkJonasGroup(slots)); continue; }
        }
        used.add(it.id);
        container.append(mkItem(it));
      }
    };
    for(let i=0;i<days.length;i++){
      const d=days[i];
      const dow=typeof dowFromDate==='function'?dowFromDate(d):(new Date(d+'T12:00:00').getDay());
      const md=d.slice(5).replace('-','/'); const dn=String(+d.slice(8,10));
      const dayItems=items.filter(it=>it.date===d);
      if(wide){
        const col=h('div',{className:'wcday'+(d===p.date?' today':'')+(d<p.date?' past':''), 'data-date':d});
        col.append(h('div',{className:'wcdow'}, (i===0?'Today · ':'')+(names[dow]||'')+' '+md));
        if(!dayItems.length) col.append(h('div',{className:'wcempty'}, '—'));
        addDayItems(col, dayItems);
        daysEl.append(col);
      } else {
        if(!dayItems.length && d!==p.date) continue;       // phone: only days that have something (plus today)
        const grp=h('div',{className:'wcstubgrp'+(d===p.date?' today':'')});
        const badge=h('div',{className:'wcbadge'}, h('b',{}, (i===0?'TODAY':(names[dow]||'').toUpperCase())), h('span',{}, dn));
        const rows=h('div',{className:'wcrows'});
        if(!dayItems.length) rows.append(h('div',{className:'wcempty'}, 'Nothing scheduled'));
        addDayItems(rows, dayItems);
        grp.append(badge, rows); daysEl.append(grp);
      }
    }
  }
  if(items.length && !el.dataset.userClosed) el.open=true;
}
function openWeekCalDetail(it){
  const box=document.getElementById('wcDetail'); const body=document.getElementById('wcDetailBody');
  if(!box||!body||!it) return;
  body.innerHTML='';
  body.append(h('div',{className:'wctype'}, it.type||'event'));
  body.append(h('h3',{}, (it.icon?it.icon+' ':'')+(it.title||'')));
  const when=(typeof nice==='function'?nice(it.date):it.date)+(it.time?' · '+weekCalRange(it):'');
  body.append(h('div',{}, when+(it.onlyShift?' · '+(typeof showTabLabel==='function'?showTabLabel(it.onlyShift):it.onlyShift)+' shift':'')));
  if(it.note) body.append(h('p',{}, it.note.replace(/\{line\}/g,'231-929-4487')));
  if(it.url) body.append(h('p',{}, h('a',{href:it.url, target:'_blank', rel:'noopener'}, 'Open link ↗')));
  body.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>box.classList.remove('on')}}, 'Close')));
  box.classList.add('on');
}
function openWeekCalEditor(){
  const box=document.getElementById('wcModal'); const ed=document.getElementById('wcEditor'); if(!box||!ed) return;
  const types=['giveaway','contest','remote','guest','event'];
  const draw=()=>{
    ed.innerHTML='';
    ed.append(h('div',{className:'hint'},'A rolling 7-day calendar of giveaways, contests, remotes, guests, and events. Your own entries belong to your tab (AJ, Courtney or Cali) and sync through the station sync; everyone sees the station items. Every change saves as you type. Published giveaways and guests can be hidden from the strip without deleting them.'));
    const sourced=weekCalCollect(etParts()).filter(it=>it.src!=='custom');
    const seen=new Set();
    for(const it of sourced){
      if(seen.has(it.id)) continue; seen.add(it.id);
      const hidden=!!(weekCal.hidden&&weekCal.hidden[it.id]);
      ed.append(h('div',{className:'ed'},
        h('div',{style:'font-weight:900'}, (it.icon?it.icon+' ':'')+it.title+' · '+(it.date||'')+(it.time?' '+it.time:'')),
        h('div',{className:'hint'}, (it.type||'')+' · from '+(it.src||'list')),
        h('button',{type:'button', on:{click:()=>{ weekCal.hidden=weekCal.hidden||{}; if(hidden) delete weekCal.hidden[it.id]; else weekCal.hidden[it.id]=true; weekCalSave(); draw(); renderWeekCal(); }}}, hidden?'Show on calendar':'Hide from calendar')));
    }
    Object.values(weekCal.items||{}).forEach((it)=>{
      if(!it||it.deleted) return;
      const ownSel=h('select',{on:{input:e=>{ it.owner=e.target.value; weekCalSave(); renderWeekCal(); }}});
      [['truce','AJ'],['courtney','Courtney'],['callie','Cali']].forEach(([v,lab])=>{ const o=document.createElement('option'); o.value=v; o.textContent=lab; o.selected=weekCalOwner(it)===v; ownSel.append(o); });
      const typeSel=h('select',{on:{input:e=>it.type=e.target.value}});
      types.forEach(t=>{ const o=document.createElement('option'); o.value=t; o.textContent=t; o.selected=(it.type||'event')===t; typeSel.append(o); });
      const shiftSel=h('select',{on:{input:e=>it.onlyShift=e.target.value}});
      [['','Any / all-day'],['truce','AJ'],['courtney','Courtney'],['callie','Cali']].forEach(([v,lab])=>{ const o=document.createElement('option'); o.value=v; o.textContent=lab; o.selected=(it.onlyShift||'')===v; shiftSel.append(o); });
      ed.append(h('div',{className:'ed', 'data-wc':it.id},
        h('label',{},'Whose entry'), ownSel,
        h('label',{},'Type'), typeSel,
        h('label',{},'Label'), h('input',{type:'text', value:it.title||'', on:{input:e=>it.title=e.target.value}}),
        h('label',{},'Date'), h('div',{className:'row', style:'flex-wrap:nowrap'},
          h('input',{type:'date', value:it.date||'', on:{input:e=>it.date=e.target.value}}),
          h('input',{type:'time', value:(it.time||'').slice(0,5), on:{input:e=>it.time=e.target.value}})),
        h('label',{},'End date (optional)'), h('input',{type:'date', value:it.end||'', on:{input:e=>it.end=e.target.value}}),
        h('label',{},'Shift (optional)'), shiftSel,
        h('label',{},'Note'), h('textarea',{rows:2, value:it.note||'', on:{input:e=>it.note=e.target.value}}),
        h('label',{},'Link (optional)'), h('input',{type:'url', value:it.url||'', on:{input:e=>it.url=e.target.value}}),
        h('div',{className:'rowb'}, h('button',{type:'button', className:'danger', on:{click:()=>{ delete weekCal.items[it.id]; weekCalSave(); draw(); renderWeekCal(); }}}, '🗑 Remove'))));
    });
    ed.append(h('div',{className:'rowb'},
      h('button',{type:'button', on:{click:()=>{ const id='wc-'+uid(); weekCal.items[id]={id, type:'remote', title:'', date:etParts().date, time:'', end:'', onlyShift:'', owner:viewProfile(), note:'', url:'', icon:''}; weekCalSave(); draw(); }}}, '➕ Add item'),
      h('button',{type:'button', style:'background:#2ecc71;color:#06210f;border-color:#2ecc71', on:{click:()=>{ weekCalSave(); renderWeekCal(); box.classList.remove('on'); }}}, '💾 Save'),
      h('button',{type:'button', on:{click:()=>{ weekCalSave(); renderWeekCal(); box.classList.remove('on'); }}}, 'Close')));
  };
  let _as=null; ed.addEventListener('input',()=>{ clearTimeout(_as); _as=setTimeout(()=>{ weekCalSave(); renderWeekCal(); },400); }); ed.addEventListener('change',()=>{ clearTimeout(_as); weekCalSave(); renderWeekCal(); });
  draw(); box.classList.add('on');
}
function openGuEditor(focusId){
  let work=clone(allGuests()); const box=$('#guEditor');
  const draw=()=>{ box.innerHTML='';
    box.append(h('div',{className:'hint'},'Guests show in the top bar next to the date on their day, with a countdown to the time. Earlier days in the week get an Upcoming hint. Edits stay on this device and sync like the other lists.'));
    work.forEach((g,i)=>{
      box.append(h('div',{className:'ed'+(focusId&&g.id===focusId?' hit':''), 'data-gu':g.id},
        h('label',{},'Name'), h('input',{type:'text', value:g.name||'', placeholder:'SSgt Zach Tate', on:{input:e=>g.name=e.target.value}}),
        h('label',{},'Title / role (optional)'), h('input',{type:'text', value:g.role||'', placeholder:'U.S. Marine Corps recruiter', on:{input:e=>g.role=e.target.value}}),
        h('label',{},'Date and time'), h('div',{className:'row', style:'flex-wrap:nowrap'},
          h('input',{type:'date', value:g.date||'', on:{input:e=>g.date=e.target.value}}),
          h('input',{type:'time', value:(guestTime(g)||'').slice(0,5), on:{input:e=>g.time=e.target.value}})),
        h('label',{},'Icon (optional)'), h('input',{type:'text', value:g.icon||'🎙', style:'max-width:80px', on:{input:e=>g.icon=e.target.value}}),
        h('label',{},'Note (optional)'), h('textarea',{rows:2, value:g.note||'', on:{input:e=>g.note=e.target.value}}),
        h('label',{className:'chk'}, h('input',{type:'checkbox', checked:g.active!==false, on:{change:e=>g.active=e.target.checked}}), 'Active'),
        h('div',{className:'rowb'}, h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Remove '+(g.name||'this guest')+'?')){ work.splice(i,1); draw(); } }}}, '🗑 Remove guest'))));
    });
    const nt=h('input',{type:'text', placeholder:'Optional note for the change log'});
    box.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ work.push({id:'gu-'+uid(), date:etParts().date, time:'07:30', name:'', role:'', note:'', icon:'🎙', active:true}); draw(); }}}, '➕ Add guest')),
      h('label',{},'Note'), nt,
      h('div',{className:'rowb'},
        h('button',{type:'button', style:'background:#2ecc71;color:#06210f;border-color:#2ecc71', on:{click:()=>{ saveGu(nt.value); $('#guModal').classList.remove('on'); }}}, '💾 Save'),
        h('button',{type:'button', on:{click:()=>$('#guModal').classList.remove('on')}}, 'Cancel')),
      h('div',{className:'rowb'},
        h('button',{type:'button', on:{click:()=>download('guests.json', {version:1, exported:new Date().toISOString(), guests:allGuests()})}}, '⬇ Export'),
        h('button',{type:'button', on:{click:()=>{ importHandler=(j,name)=>{ if(!Array.isArray(j.guests)) throw new Error('no "guests" list');
            guOv={items:diffOverlay((guDefaults||{}).guests, j.guests)}; lsSet('hs:guLocal', guOv);
            logSp('Guests imported from '+name); renderGuests(); openGuEditor(); }; $('#importIn').click(); }}}, '⬆ Import'),
        h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Drop local guest edits and go back to the published list?')){ guOv={items:{}}; lsSet('hs:guLocal',guOv); logSp('Guests reset to published list'); renderGuests(); openGuEditor(); } }}}, '↺ Defaults'))); };
  const saveGu=(lognote)=>{
    work.forEach(g=>{ g.date=ymdOrEmpty(g.date,g.date)||g.date||''; g.time=guestTime(g); g.active=g.active!==false; });
    const old=allGuests(), ch=[];
    for(const g of work){ const p=old.find(x=>x.id===g.id); if(!p){ ch.push('Guest added: '+(g.name||g.id)); continue; }
      const f=['name','role','date','time','icon','note','active'].filter(k=>JSON.stringify(p[k]??'')!==JSON.stringify(g[k]??''));
      if(f.length) ch.push('Guest edited: '+(g.name||g.id)+': '+f.join(', ')); }
    for(const p of old) if(!work.some(g=>g.id===p.id)) ch.push('Guest removed: '+(p.name||p.id));
    guOv={items:diffOverlay((guDefaults||{}).guests, work)}; lsSet('hs:guLocal', guOv);
    (ch.length?ch:['Guests saved (no changes)']).forEach(c=>logSp(c, lognote));
    renderGuests(); };
  draw(); $('#guModal').classList.add('on');
  if(focusId){ const hit=$('#guEditor .ed.hit'); if(hit) setTimeout(()=>hit.scrollIntoView({block:'nearest'}),0); }
}
if($('#guEditBtn')) $('#guEditBtn').onclick=()=>openGuEditor();
if($('#wcEditBtn')) $('#wcEditBtn').onclick=()=>openWeekCalEditor();
if($('#wcModalClose')) $('#wcModalClose').onclick=()=>$('#wcModal').classList.remove('on');
if($('#wcDetailClose')) $('#wcDetailClose').onclick=()=>$('#wcDetail').classList.remove('on');
if($('#wcModal')) $('#wcModal').addEventListener('click',e=>{ if(e.target.id==='wcModal') e.currentTarget.classList.remove('on'); });
if($('#wcDetail')) $('#wcDetail').addEventListener('click',e=>{ if(e.target.id==='wcDetail') e.currentTarget.classList.remove('on'); });
if($('#guModal')) $('#guModal').addEventListener('click',e=>{ if(e.target.id==='guModal') $('#guModal').classList.remove('on'); });
function tickGuests(){
  const day=etParts().date;
  if(tickGuests._day && tickGuests._day!==day){ if(typeof renderDays==='function') renderDays(); if(typeof renderCountdowns==='function') renderCountdowns(); }
  tickGuests._day=day;
  renderGuests();
}
setInterval(tickGuests,1000*15);


/* ---------- weather icons, week strip, radar ---------- */
function iconFor(text, daytime=true){
  const t=String(text||'').toLowerCase();
  if(/thunder|t-storm|tstorm/.test(t)) return 'storm';
  if(/snow|flurr|blizzard/.test(t) && /rain|sleet|freezing|drizzle/.test(t)) return 'mix';
  if(/sleet|freezing|ice pellets|wintry/.test(t)) return 'mix';
  if(/snow|flurr|blizzard/.test(t)) return 'snow';
  if(/rain|shower|drizzle/.test(t)) return 'rain';
  if(/fog|haze|smoke|mist/.test(t)) return 'fog';
  if(/wind|breezy|blustery|gust/.test(t)) return 'wind';
  if(/mostly cloudy|overcast|^cloudy|\bcloudy$/.test(t) && !/partly/.test(t)) return 'cloudy';
  if(/mostly sunny|mostly clear/.test(t)) return daytime?'sunny':'clear-night';
  if(/partly|few clouds/.test(t)) return daytime?'partly':'partly-night';
  if(/sunny|clear|fair/.test(t)) return daytime?'sunny':'clear-night';
  return /cloud/.test(t)?'cloudy':(daytime?'sunny':'clear-night');
}
const CLOUD=(fill,dx=0,dy=0)=>`<g transform="translate(${dx} ${dy})" fill="${fill}"><circle cx="24" cy="34" r="11"/><circle cx="36" cy="28" r="14"/><circle cx="47" cy="36" r="9"/><rect x="13" y="34" width="43" height="12" rx="6"/></g>`;
const SUN=(cx,cy,r)=>{ let rays=''; for(let i=0;i<8;i++){ const a=i*Math.PI/4, x1=cx+Math.cos(a)*(r+4), y1=cy+Math.sin(a)*(r+4), x2=cx+Math.cos(a)*(r+10), y2=cy+Math.sin(a)*(r+10);
  rays+=`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`; }
  return `<g stroke="#ffcc33" stroke-width="3.5" stroke-linecap="round">${rays}</g><circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffcc33"/>`; };
const DROPS=(n,col='#4fb3ff')=>[18,30,42].slice(0,n).map(x=>`<line x1="${x}" y1="50" x2="${x-4}" y2="60" stroke="${col}" stroke-width="3.5" stroke-linecap="round"/>`).join('');
const FLAKES=xs=>xs.map((x,i)=>`<g stroke="#fff" stroke-width="2.2" stroke-linecap="round" transform="translate(${x} ${i%2?59:54})"><path d="M0-4.5V4.5M-3.9-2.2 3.9 2.2M-3.9 2.2 3.9-2.2"/></g>`).join('');
const ICONS={
  sunny: SUN(32,32,12),
  'clear-night': '<path d="M40 10a22 22 0 1 0 14 34A18 18 0 1 1 40 10z" fill="#f1e7a6"/>',
  'partly-night': '<path transform="translate(-6 -6) scale(.8)" d="M40 10a22 22 0 1 0 14 34A18 18 0 1 1 40 10z" fill="#f1e7a6"/>'+CLOUD('#b9c5cf',4,6),
  partly: SUN(22,22,9)+CLOUD('#d7dee3',4,6),
  cloudy: CLOUD('#9aa7b1',-6,-6)+CLOUD('#d7dee3',2,2),
  rain: CLOUD('#9aa7b1',0,-8)+DROPS(3),
  snow: CLOUD('#c9d3da',0,-8)+FLAKES([20,34,48]),
  mix: CLOUD('#9aa7b1',0,-8)+DROPS(1)+FLAKES([30,46]),
  storm: CLOUD('#6f7d88',0,-8)+'<polygon points="34,40 24,54 32,54 28,64 42,48 34,48 38,40" fill="#ffcc33"/>',
  wind: '<g fill="none" stroke="#cfe3ff" stroke-width="4" stroke-linecap="round"><path d="M8 24h30a7 7 0 1 0-7-7"/><path d="M8 34h42a7 7 0 1 1-7 7"/><path d="M8 44h22"/></g>',
  fog: CLOUD('#9aa7b1',0,-10)+'<g stroke="#c0c8ce" stroke-width="3.5" stroke-linecap="round"><line x1="10" y1="46" x2="54" y2="46"/><line x1="14" y1="54" x2="50" y2="54"/><line x1="18" y1="62" x2="46" y2="62"/></g>'
};
function svgIcon(key, title){ return `<svg viewBox="0 0 64 64" role="img" aria-label="${(title||key).replace(/"/g,'')}">${ICONS[key]||ICONS.cloudy}</svg>`; }

const NWS_FORECAST='https://api.weather.gov/gridpoints/APX/30,46/forecast';
const NWS_POINT='https://api.weather.gov/points/44.7417,-85.5824';
const RADAR='https://radar.weather.gov/ridge/standard/KAPX_loop.gif';
function weekFromPeriods(periods){
  const out=[]; let i=0;
  const dayName=(p)=>{ const n=p.name.toLowerCase(); if(/^(today|this afternoon|this morning)$/.test(n)) return 'Today';
    if(/^(tonight|overnight|this evening)$/.test(n)) return 'Tonight'; return DAYS[new Date(p.startTime).getDay()]; };
  while(i<periods.length && out.length<7){
    const p=periods[i]; const pop=(p.probabilityOfPrecipitation||{}).value;
    if(p.isDaytime){ const n=periods[i+1] && !periods[i+1].isDaytime ? periods[i+1] : null;
      out.push({day:dayName(p), date:p.startTime.slice(0,10), high:p.temperature, low:n?n.temperature:null, short:p.shortForecast, nshort:n?n.shortForecast:null, detail:p.detailedForecast||'', ndetail:n?n.detailedForecast||'':'', icon:iconFor(p.shortForecast,true), pop});
      i+= n?2:1; }
    else { out.push({day:dayName(p), date:p.startTime.slice(0,10), high:null, low:p.temperature, short:p.shortForecast, detail:p.detailedForecast||'', icon:iconFor(p.shortForecast,false), pop}); i++; }
  }
  return out;
}
/* Live NWS weather in the browser (api.weather.gov sends Access-Control-Allow-Origin: *).
   Browsers don't let pages set User-Agent (Chrome ignores it), so we send the default UA
   with an Accept header; NWS accepts that. Sheet weather is the fallback. */
const NWS_OBS='https://api.weather.gov/stations/KTVC/observations/latest';
const NWS_ALERTS='https://api.weather.gov/alerts/active?point=44.7417,-85.5824';
const NWS_HOURLY='https://api.weather.gov/gridpoints/APX/30,46/forecast/hourly';
let liveWx={obs:null, alerts:null, at:0, alertsAt:0};
try{ const s=JSON.parse(LS.getItem('hs:liveWx')||'null'); if(s) liveWx=s; }catch(e){}
async function nwsJson(u){ const r=await fetch(u,{headers:{'Accept':'application/geo+json'},cache:'no-store'}); if(!r.ok) throw new Error('NWS '+r.status); return r.json(); }
/* Current temp: NWS /observations/latest lags (at 8:40 it still returned the 7:55 hourly report, rounded to whole °C),
   so read KTVC's recent observation list too and use the newest valid report. The airport always files at least hourly,
   so its thermometer wins for WX_OBS_MAX minutes. Past that the temp is an estimate and says so with a "~": Open-Meteo
   "current", else the NWS forecast for this hour (see wxNow). The sheet's early-morning temp is never shown as the current one later on. */
const WX_OBS_MAX=75;
const WX_CHECK='https://forecast.weather.gov/MapClick.php?lat=44.7417&lon=-85.5824';   // the public NWS page with the same airport reading
const wxObsAge=o=>{ const a=o&&o.time?(Date.now()-new Date(o.time))/60000:NaN; return isNaN(a)?1e9:a; };
function wxFeels(t,ws){ return ws==null||t==null?null:(t<=50&&ws>=3?Math.round(35.74+.6215*t-35.75*Math.pow(ws,.16)+.4275*t*Math.pow(ws,.16)):t); }   // NWS wind chill; calm or mild air feels like the temp
const NWS_OBS_LIST='https://api.weather.gov/stations/KTVC/observations?limit=8';
const OM_CURRENT='https://api.open-meteo.com/v1/forecast?latitude=44.7417&longitude=-85.5824&current=temperature_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m,wind_gusts_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=UTC';
const WX_DIRS=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
function wmoText(c){ c=+c; return c===0?'Clear':c===1?'Mostly Clear':c===2?'Partly Cloudy':c===3?'Cloudy':c<=48?'Fog':c<=57?'Drizzle':c<=67?'Rain':c<=77?'Snow':c<=82?'Showers':c<=86?'Snow Showers':'Thunderstorms'; }
function obsFromNws(p){ const c=p.temperature&&p.temperature.value; if(c==null || !p.timestamp || /^[XQB]$/.test(p.temperature.qualityControl||'')) return null;   // X, Q, B: NWS flagged the reading as bad
  const toF=v=>v&&v.value!=null?Math.round(v.value*9/5+32):null, milesOf=m=>{ const x=m/1609.344; return x>=3?Math.round(x):Math.round(x*10)/10; };
  const day=!/\/night\//.test(p.icon||''); const kmh=v=>v&&v.value!=null?Math.round(v.value*0.621371):null;
  const deg=p.windDirection&&p.windDirection.value; const ws=kmh(p.windSpeed), wg=kmh(p.windGust); const dir=deg!=null?WX_DIRS[Math.round(deg/22.5)%16]:'';
  const wind = ws==null ? null : (ws===0 ? 'Calm' : (dir?dir+' ':'')+ws+' mph'+(wg&&wg>ws?', gusts '+wg:''));
  return {tempF:Math.round(c*9/5+32), cond:p.textDescription||'', icon:iconFor(p.textDescription||'', day), time:p.timestamp, wind, src:'KTVC',
    dir, ws, wg, feels:toF(p.windChill)!=null?toF(p.windChill):toF(p.heatIndex)!=null?toF(p.heatIndex):wxFeels(Math.round(c*9/5+32),ws), rh:p.relativeHumidity&&p.relativeHumidity.value!=null?Math.round(p.relativeHumidity.value):null,
    dew:toF(p.dewpoint), vis:p.visibility&&p.visibility.value!=null?milesOf(p.visibility.value):null}; }
async function fetchCurrentWx(){
  const [lst,lat]=await Promise.allSettled([nwsJson(NWS_OBS_LIST), nwsJson(NWS_OBS)]);
  let cands=[]; if(lst.status==='fulfilled') cands=(lst.value.features||[]).map(f=>obsFromNws(f.properties||{})).filter(Boolean);
  if(lat.status==='fulfilled'){ const o=obsFromNws(lat.value.properties||{}); if(o) cands.push(o); }
  if(liveWx.obs && liveWx.obs.src==='KTVC') cands.push(liveWx.obs);   // a failed check must not swap a good reading for an estimate
  cands.sort((a,b)=>new Date(b.time)-new Date(a.time)); const best=cands[0]||null;
  // fill a blank condition from the newest report that has one
  if(best && !best.cond){ const w=cands.find(x=>x.cond); if(w){ best.cond=w.cond; best.icon=w.icon; } }
  const age=wxObsAge;
  if(best && age(best)<=WX_OBS_MAX) return best;
  try{ const r=await fetch(OM_CURRENT,{cache:'no-store'}); if(r.ok){ const j=await r.json(), c=j.current||{};
      if(c.temperature_2m!=null && c.time){ const t=c.time.length===16?c.time+':00Z':c.time; const ws=c.wind_speed_10m!=null?Math.round(c.wind_speed_10m):null, wg=c.wind_gusts_10m!=null?Math.round(c.wind_gusts_10m):null;
        const om={tempF:Math.round(c.temperature_2m), cond:wmoText(c.weather_code), icon:iconFor(wmoText(c.weather_code), c.is_day!==0), time:new Date(t).toISOString(),
          wind: ws==null?null:(ws===0?'Calm':(c.wind_direction_10m!=null?WX_DIRS[Math.round(c.wind_direction_10m/22.5)%16]+' ':'')+ws+' mph'+(wg&&wg>ws+2?', gusts '+wg:'')), src:'Open-Meteo',
          dir:c.wind_direction_10m!=null?WX_DIRS[Math.round(c.wind_direction_10m/22.5)%16]:'', ws, wg, feels:wxFeels(Math.round(c.temperature_2m),ws)};
        if(best && best.cond && age(best)<=180) { om.cond=best.cond; om.icon=iconFor(best.cond, c.is_day!==0); }   // keep NWS wording for the sky
        if(!best || age(om)<age(best)) return om; } } }catch(_){}
  return null; }
// the one current temp every spot on the page uses: a real airport reading, or an estimate, or nothing
function wxNow(){
  const o=liveWx.obs;
  if(o && wxObsAge(o)<=WX_OBS_MAX) return o.src==='KTVC' ? {temp:o.tempF+'°', obs:o} : {temp:'~'+o.tempF+'°', obs:o, est:true};
  const hs=hourlyLive(), x=hs&&hs[0];
  if(x && x.temp!=null && new Date(x.time)<=Date.now()) return {temp:'~'+x.temp+'°', est:true, cond:x.short||''};
  return null;
}
async function fetchLiveWx(){
  if(!navigator.onLine) return;
  if(wxPanelShown()) fetchWxGrid();
  const [o,a,hr]=await Promise.allSettled([fetchCurrentWx(), nwsJson(NWS_ALERTS), nwsJson(NWS_HOURLY)]);
  if(hr.status==='fulfilled'){ const per=(hr.value.properties||{}).periods||[];
    if(per.length){ const val=(x,k)=>x[k]&&x[k].value!=null?x[k].value:null;
      liveWx.hourly=per.slice(0,48).map(x=>({time:x.startTime, temp:x.temperature, wind:(x.windDirection?x.windDirection+' ':'')+(x.windSpeed||''), short:x.shortForecast||'', pop:val(x,'probabilityOfPrecipitation'),
        rh:val(x,'relativeHumidity'), dew:val(x,'dewpoint')!=null?Math.round(val(x,'dewpoint')*9/5+32):null, dir:x.windDirection||'', ws:/\d/.test(x.windSpeed||'')?Math.max(...x.windSpeed.match(/\d+/g).map(Number)):null})); liveWx.hourlyAt=Date.now(); } }
  if(o.status==='fulfilled' && o.value){ liveWx.obs=o.value; liveWx.at=Date.now(); }
  if(a.status==='fulfilled'){ const now=new Date();
    liveWx.alerts=(a.value.features||[]).map(f=>f.properties||{})
      .filter(x=>x.status==='Actual' && x.messageType!=='Cancel' && (!x.ends || new Date(x.ends)>now) && (!x.expires || new Date(x.expires)>now))
      .map(x=>{ const nh=(x.parameters&&x.parameters.NWSheadline); return {event:x.event, headline:x.headline||'', nwsHeadline:Array.isArray(nh)?(nh[0]||''):(nh||''), description:x.description||'', instruction:x.instruction||'', ends:x.ends||x.expires||null, areas:x.areaDesc||'', severity:x.severity||''}; });
    liveWx.alertsAt=Date.now(); }
  try{ LS.setItem('hs:liveWx', JSON.stringify(liveWx)); }catch(e){}
  renderWeather(); renderWxSponsor(); renderTicker();
}
/* NWS raw grid: feels-like and gusts by hour, rain and snow totals. It is a big file (about 200 KB), so it is
   only fetched while the weather panel is open, at most every 30 min, and only the parts we draw are kept. */
const NWS_GRID='https://api.weather.gov/gridpoints/APX/30,46';
let liveGrid=lsGet('hs:liveWxGrid',null), gridBusy=false;   // {at, hours:{hourKey:{f,g}}, rain:[[startMs,hours,mm]], snow:[...]}
function gridSpans(layer){ return ((layer&&layer.values)||[]).map(v=>{ const [t,d]=String(v.validTime).split('/'), m=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(d||'')||[];
  return [Date.parse(t), (+m[1]||0)*24+(+m[2]||0), v.value]; }).filter(x=>!isNaN(x[0]) && x[1]>0 && x[2]!=null); }
async function fetchWxGrid(){
  if(gridBusy || !navigator.onLine || (liveGrid && Date.now()-liveGrid.at<30*60000)) return;
  gridBusy=true;
  try{ const p=(await nwsJson(NWS_GRID)).properties||{}, hours={}, k0=wxHourKey(Date.now()), k1=k0+48;
    const put=(layer,key,fn)=>{ for(const [t,n,v] of gridSpans(layer)) for(let k=Math.max(k0,wxHourKey(t));k<Math.min(k1,wxHourKey(t)+n);k++) (hours[k]=hours[k]||{})[key]=fn(v); };
    put(p.apparentTemperature,'f',c=>Math.round(c*9/5+32)); put(p.windGust,'g',v=>Math.round(v*0.621371));
    const near=l=>gridSpans(l).filter(([t,n])=>t+n*3600e3>Date.now() && t<Date.now()+2*864e5);
    liveGrid={at:Date.now(), hours, rain:near(p.quantitativePrecipitation), snow:near(p.snowfallAmount)};
    lsSet('hs:liveWxGrid',liveGrid); renderWeather();
  }catch(e){ /* optional extras: the panel draws without them */ }
  finally{ gridBusy=false; }
}
// weather shown = sheet weather, overlaid with live NWS obs / forecast / alerts when fresh
function effectiveWeather(){
  const base = (state.sheet && state.sheet.weather) ? Object.assign({}, state.sheet.weather) : {};
  const w=base; w.live={};
  const now=wxNow(), o=now&&now.obs, obsFresh=!!o;
  if(obsFresh){ w.temp=now.temp; w.cond=o.cond||w.cond; w.icon=o.icon; w.updated=o.time; w.live.obs=o.time; }
  else if(now){ w.temp=now.temp; w.cond=now.cond||w.cond; delete w.icon; }
  else if(!(wxObsAge({time:w.updated})<=WX_OBS_MAX)){ delete w.temp; delete w.cond; delete w.icon; }   // too old to call current
  w.live.est=!!(now&&now.est);
  if(obsFresh && o.wind){ w.wind=o.wind; w.live.wind='obs'; }
  else { const hs=hourlyLive(); if(hs && hs.length && hs[0].wind && !/^\s*0 mph/.test(hs[0].wind.replace(/^[A-Z]+ /,''))){ w.wind=hs[0].wind; w.live.wind='hourly'; } }
  const lw = liveWeek && (Date.now()-liveWeek.at < 6*3600e3) ? liveWeek.week : null;
  if(lw && lw.length){ const t=etParts().date; const today=lw.find(d=>d.date===t)||lw[0];
    if(today.high!=null) w.high=today.high+'°'; else delete w.high;
    const nightLow = today.low!=null ? today.low : null; if(nightLow!=null) w.low=nightLow+'°';
    const tn = today.day==='Tonight' ? today.short : today.nshort; if(tn) w.tonight=tn;
    w.live.fc=liveWeek.at; }
  if(liveWx.alerts && Date.now()-liveWx.alertsAt < 30*60000){
    const al=liveWx.alerts;
    if(al.length){ w.advisory=[...new Set(al.map(wxAdvisoryName))].join(' · ');
      const soon=al.map(x=>x.ends).filter(Boolean).sort()[0];
      w.advisory_detail={active:true, until:soon||null, areas:soon?'until '+new Date(soon).toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit',timeZone:TZ}):'', headline:al.map(x=>x.headline).filter(Boolean).join(' | ')}; }
    else { delete w.advisory; w.advisory_detail={active:false}; }
    w.live.alerts=liveWx.alertsAt;
  } else if(w.advisory && !advisoryLive(w)) { delete w.advisory; }   // sheet fallback: never show an expired one
  if(w.advisory && /^no (active )?advisor/i.test(w.advisory)) delete w.advisory;
  return w;
}
// a reading ages out by itself, even with the internet down
setInterval(()=>{ if(!document.hidden && (effectiveWeather().temp||'--')!==$('#wxTemp').textContent){ renderWeather(); renderTicker(); } },60000);
let liveWeek=null; // {week, at, updated}
try{ liveWeek=JSON.parse(LS.getItem('hs:liveWeek')||'null'); }catch(e){}
async function fetchLiveWeek(){
  if(!navigator.onLine && liveWeek) return;
  try{
    let r=await fetch(NWS_FORECAST,{headers:{'Accept':'application/geo+json'}});
    if(!r.ok){ const pt=await (await fetch(NWS_POINT)).json(); r=await fetch(pt.properties.forecast); }
    const j=await r.json(); const per=j.properties && j.properties.periods; if(!per||!per.length) return;
    liveWeek={week:weekFromPeriods(per), at:Date.now(), updated:j.properties.updateTime||j.properties.generatedAt||null};
    LS.setItem('hs:liveWeek', JSON.stringify(liveWeek));
  }catch(e){ /* offline or blocked: fall back to saved/sheet week */ }
  renderWeather();
}
const wxPanelShown=()=>{ const p=$('#wxPanel'); return !!p && !p.hidden; };
let wxDayOpen=null;   // date of the expanded day
function renderWeek(){
  const box=$('#week'), src=$('#weekSrc');
  const fresh = liveWeek && (Date.now()-liveWeek.at < 6*3600e3);
  const sw=state.sheet && state.sheet.weather, sheetWeek = sw && Array.isArray(sw.week) ? sw.week : null;
  let week=null, label='';
  const t=at=>new Date(at).toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit',timeZone:TZ})+' ET';
  if(fresh){ week=liveWeek.week; label='Live NWS forecast for Traverse City, checked '+t(liveWeek.at); }
  else if(sheetWeek && sheetWeek.length){ week=sheetWeek; label='NWS forecast from the sheet'+(sw.updated?', '+t(sw.updated):''); }
  else if(liveWeek){ week=liveWeek.week; label='Saved NWS forecast from '+t(liveWeek.at)+' (offline)'; }
  src.textContent=label;
  $('#weekCard').hidden=!(week && week.length); if(!week || !week.length){ box.innerHTML=''; return; }
  const today=etParts().date, from=week.findIndex(d=>d.date===today); if(from>0) week=week.slice(from);
  const all=week.flatMap(d=>[d.high,d.low]).filter(v=>v!=null), lo=Math.min(...all), span=Math.max(1,Math.max(...all)-lo);
  const focus=document.activeElement&&box.contains(document.activeElement)?document.activeElement.dataset.k:null;
  box.innerHTML=''; 
  for(const d of week){
    const a=d.low!=null?d.low:d.high, b=d.high!=null?d.high:d.low, k=d.date+d.day, open=wxDayOpen===k, more=!!d.detail;
    const x0=(a-lo)/span*100, x1=(b-lo)/span*100;
    const row=h(more?'button':'div',{className:'wkr'});
    row.innerHTML=`<span class="d">${wxEsc(d.day)}</span><span class="i">${svgIcon(d.icon||iconFor(d.short,d.high!=null), d.short)}</span><span class="p${d.pop>=25?' on':''}">${d.pop!=null?d.pop+'%':''}</span>`
      +`<span class="lo">${d.low!=null?d.low+'°':''}</span><span class="rg" aria-hidden="true"><i style="left:${x0.toFixed(1)}%;right:${(100-x1).toFixed(1)}%;background:linear-gradient(90deg,${wxTempColor(a)},${wxTempColor(b)})"></i></span><span class="hi">${d.high!=null?d.high+'°':''}</span>`
      +`<span class="sf">${wxEsc(d.short)}</span>`+(more?`<span class="ar" aria-hidden="true">${open?'▾':'▸'}</span>`:'');
    if(more){ row.type='button'; row.dataset.k=k; row.setAttribute('aria-expanded',String(open)); row.onclick=()=>{ wxDayOpen=open?null:k; renderWeek(); }; }
    box.append(row);
    if(open) box.append(h('div',{className:'wkd'}, h('p',{}, d.detail), d.ndetail?h('p',{}, h('b',{},'Night: '), d.ndetail):null));
  }
  if(focus){ const el=[...box.querySelectorAll('button.wkr')].find(x=>x.dataset.k===focus); if(el) el.focus({preventScroll:true}); }
}

/* Live radar: IEM NEXRAD composite (NWS Level III base reflectivity mosaic, new frame every 5 min)
   over an Esri dark-gray basemap, both rendered in Web Mercator for the same box:
   lon -88.5..-84.0, lat 43.3..46.3 (Green Bay/Door County to Mackinac, Ludington south). */
const RBOX='-9851775,5357747,-9350837,5828555';           // EPSG:3857 metres, aspect 900:846
const RSIZE={thumb:[480,451], big:[1000,940]};
const baseUrl=()=>'radar-base.svg';
const refUrl=()=>'radar-overlay.svg';
const IEM='https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/';
function radarLayerUrl([w,h], when){
  const q='SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG:3857&BBOX='+RBOX+'&WIDTH='+w+'&HEIGHT='+h+'&FORMAT=image/png&TRANSPARENT=TRUE';
  return when ? IEM+'n0q-t.cgi?'+q+'&LAYERS=nexrad-n0q-wmst&TIME='+when.toISOString().slice(0,19)+'Z'
              : IEM+'n0q.cgi?'+q+'&LAYERS=nexrad-n0q-900913&_='+Math.floor(Date.now()/300000);
}
const RADAR_VALID='https://mesonet.agron.iastate.edu/data/gis/images/4326/USCOMP/n0q_0.json';
let radarValid=null; // Date of the latest composite
const hm=d=>d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit',timeZone:TZ});
let radarOpen = LS.getItem('hs:radarOpen')==='1';
function applyRadarOpen(){
  const b=$('#radarBar'), f=$('#radarFold');
  f.classList.toggle('open', radarOpen); b.setAttribute('aria-expanded', String(radarOpen));
  b.setAttribute('aria-label', radarOpen?'Hide radar':'Show live radar');
  $('#radarThumb').tabIndex = radarOpen?0:-1; f.setAttribute('aria-hidden', String(!radarOpen));
  setRadarLabel();
}
$('#radarBar').onclick=()=>{ radarOpen=!radarOpen; LS.setItem('hs:radarOpen', radarOpen?'1':'0'); applyRadarOpen(); if(radarOpen) loadRadar(); };
function setRadarLabel(){
  const l=$('#radarLbl'), th=$('#radarThumb'), bl=$('#radarBarLbl');
  if(!radarOpen){ bl.classList.remove('stale'); bl.textContent='Live NEXRAD · tap to open'; }
  else if(th.classList.contains('fallback')){ bl.classList.remove('stale'); bl.textContent='NWS Gaylord loop (backup)'; }
  else if(!radarValid){ bl.classList.remove('stale'); bl.textContent='Live · loading…'; }
  else { const age=(Date.now()-radarValid)/60000; bl.classList.toggle('stale', age>25);
    bl.textContent = age>25 ? 'last frame '+hm(radarValid)+' ('+Math.round(age)+' min old)' : 'Live · updated '+hm(radarValid); }
  if(th.classList.contains('fallback')){ l.textContent='RADAR · NWS Gaylord loop (backup)'; l.classList.remove('stale'); return; }
  if(!radarValid){ l.textContent='RADAR · Live'; return; }
  const age=(Date.now()-radarValid)/60000;
  l.classList.toggle('stale', age>25);
  l.textContent = age>25 ? 'RADAR · last frame '+hm(radarValid)+' ('+Math.round(age)+' min old)' : 'RADAR · Live · updated '+hm(radarValid);
}
function useFallback(on){
  const th=$('#radarThumb'); th.classList.toggle('fallback', on);
  if(on){ const fb=$('#radarFb'); fb.onerror=()=>th.classList.add('offline'); fb.onload=()=>th.classList.remove('offline'); fb.src=radarUrl(); }
  setRadarLabel();
}
let radarSeq=0;
async function loadRadar(){
  if(!radarOpen || !wxPanelShown()) return;   // radar not visible (its bar or the weather panel is closed): no radar traffic
  const th=$('#radarThumb'), seq=++radarSeq;
  try{ const r=await fetch(RADAR_VALID+'?_='+Math.floor(Date.now()/60000),{cache:'no-store'}); const j=await r.json();
    const v=new Date(j.meta.valid); if(!isNaN(v)) radarValid=v; }catch(e){ /* keep last known */ }
  if(seq!==radarSeq) return;
  const base=th.querySelector('.rbase'), ref=th.querySelector('.rref'), img=$('#radarImg');
  if(!base.src) { base.src=baseUrl('t',RSIZE.thumb); ref.src=refUrl('t',RSIZE.thumb); }
  base.onerror=()=>useFallback(true);
  const next=new Image();
  next.onload=()=>{ if(seq!==radarSeq) return; img.src=next.src; th.classList.remove('offline'); useFallback(false); };
  next.onerror=()=>{ if(seq!==radarSeq) return; if(!navigator.onLine && !img.src) th.classList.add('offline'); useFallback(true); };
  next.src=radarLayerUrl(RSIZE.thumb, radarValid);
  if($('#radarModal').classList.contains('on')) buildFrames();
}
function radarUrl(){ return RADAR+'?t='+Math.floor(Date.now()/300000); } // KAPX backup loop
/* full-screen: latest frame, optional 1-hour loop (12 frames, 5 min apart) */
let loopTimer=null, frames=[], fi=0;
function stopLoop(){ clearInterval(loopTimer); loopTimer=null; $('#radarLoop').textContent='▶ Loop last hour'; }
function showFrame(i){ frames.forEach((f,k)=>f.el.classList.toggle('on',k===i)); fi=i;
  const f=frames[i]; $('#radarCap').textContent=(i===frames.length-1?'Live · ':'Loop · ')+hm(f.t)+' ET · NEXRAD composite (IEM, NWS radars) · refreshes every 5 min'; }
function buildFrames(){
  stopLoop();
  const map=$('#radarBigMap'), box=$('#radarFrames'); box.innerHTML=''; frames=[];
  map.querySelector('.rbase').src=baseUrl('b',RSIZE.big); map.querySelector('.rref').src=refUrl('b',RSIZE.big);
  if($('#radarThumb').classList.contains('fallback')){ map.classList.add('fallback'); $('#radarBigFb').src=radarUrl(); $('#radarCap').textContent='NWS Gaylord (KAPX) loop · backup source · refreshes every 5 min'; return; }
  map.classList.remove('fallback');
  const last = radarValid || new Date(Math.floor((Date.now()-600000)/300000)*300000);
  for(let k=11;k>=0;k--){ const t=new Date(last.getTime()-k*300000); const el=document.createElement('img'); el.className='fr'; el.alt='Radar '+hm(t); frames.push({t,el,ok:false}); box.append(el); }
  frames.forEach((f,k)=>{ f.el.onload=()=>{ f.ok=true; }; if(k===frames.length-1) f.el.onerror=()=>{ map.classList.add('fallback'); $('#radarBigFb').src=radarUrl(); }; f.el.src=radarLayerUrl(RSIZE.big, f.t); });
  showFrame(frames.length-1);
}
$('#radarLoop').onclick=()=>{
  if(loopTimer){ stopLoop(); showFrame(frames.length-1); return; }
  if(!frames.length) return;
  $('#radarLoop').textContent='⏸ Stop loop'; let i=0;
  loopTimer=setInterval(()=>{ let n=0; do{ i=(i+1)%frames.length; n++; }while(!frames[i].ok && n<frames.length); showFrame(i); if(i===frames.length-1){ clearInterval(loopTimer); setTimeout(()=>{ if(loopTimer){ loopTimer=null; $('#radarLoop').onclick(); } },1200); } }, 450);
};
function closeRadar(){ stopLoop(); $('#radarModal').classList.remove('on'); }
$('#radarThumb').onclick=()=>{ $('#radarModal').classList.add('on'); buildFrames(); if(!reduceMotion.matches) setTimeout(()=>{ if($('#radarModal').classList.contains('on') && !loopTimer && !$('#radarBigMap').classList.contains('fallback')) $('#radarLoop').onclick(); },1500); };
$('#radarClose').onclick=closeRadar;
$('#radarModal').addEventListener('click',e=>{ if(e.target.id==='radarModal') closeRadar(); });
addEventListener('keydown',e=>{ if(e.key==='Escape') closeRadar(); });
setInterval(setRadarLabel,60000);
setInterval(()=>{ if(!document.hidden){ loadRadar(); } },300000);
setInterval(()=>{ if(!document.hidden){ fetchLiveWx(); } },300000);   // current temp: every 5 min
setInterval(()=>{ if(!document.hidden) fetchLiveWeek(); },600000);   // forecast: every 10 min
document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ loadRadar(); if(!liveWeek || Date.now()-liveWeek.at>600000) fetchLiveWeek(); if(!liveWx.at || Date.now()-liveWx.at>120000) fetchLiveWx(); } });
addEventListener('focus',()=>{ if(!liveWx.at || Date.now()-liveWx.at>120000) fetchLiveWx(); });
addEventListener('online',()=>{ loadRadar(); fetchLiveWeek(); fetchLiveWx(); });

/* ---------- slide-out menu drawer (modal: scrim, focus trap, Esc/Back/swipe/✕ close) ---------- */
const drawer=$('#drawer'), scrim=$('#scrim'), menuBtn=$('#menuBtn');
let drawerOpen=false, drawerReturn=null;
function fsNow(){ return fs || parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs')) || 20; }
function renderDrawerInfo(){
  $('#fsVal').textContent=Math.round(fsNow());
  const t=todayET(); const parts=[(state.mode==='latest'?'Latest':'Viewing '+nice(state.date))];
  if(state.date) parts.push(state.date===t?'today\'s sheet':'sheet from '+nice(state.date));
  $('#drawerNote').textContent=parts.join(' · ');
}
function openDrawer(){
  if(drawerOpen) return; drawerOpen=true; drawerReturn=document.activeElement;
  renderDrawerInfo(); scrim.hidden=false; drawer.inert=false; drawer.setAttribute('aria-hidden','false');
  void drawer.offsetWidth; document.body.classList.add('drawer-open');
  menuBtn.setAttribute('aria-expanded','true'); menuBtn.setAttribute('aria-label','Close menu');
  try{ history.pushState({hsDrawer:1},''); }catch(e){}
  setTimeout(()=>{ if(drawerOpen) $('#drawerClose').focus({preventScroll:true}); },60);
}
function closeDrawer(fromPop, keepFocus){
  if(!drawerOpen) return; drawerOpen=false;
  document.body.classList.remove('drawer-open'); drawer.style.transform=''; drawer.classList.remove('dragging');
  drawer.inert=true; drawer.setAttribute('aria-hidden','true'); scrim.style.opacity='';
  menuBtn.setAttribute('aria-expanded','false'); menuBtn.setAttribute('aria-label','Open menu');
  setTimeout(()=>{ if(!drawerOpen) scrim.hidden=true; },320);
  if(!fromPop && history.state && history.state.hsDrawer){ try{ history.back(); }catch(e){} }
  if(!keepFocus){ const r=drawerReturn && document.contains(drawerReturn) ? drawerReturn : menuBtn; r.focus && r.focus({preventScroll:true}); }
}
menuBtn.onclick=()=>drawerOpen?closeDrawer():openDrawer();
$('#drawerClose').onclick=()=>closeDrawer();
scrim.addEventListener('click',()=>closeDrawer());
addEventListener('popstate',()=>{ if(drawerOpen) closeDrawer(true); });
addEventListener('keydown',e=>{
  if(!drawerOpen) return;
  if(e.key==='Escape'){ e.preventDefault(); closeDrawer(); return; }
  if(e.key==='Tab'){ const f=[...drawer.querySelectorAll('button,input,[tabindex]:not([tabindex="-1"])')].filter(x=>!x.disabled && x.offsetParent!==null);
    if(!f.length) return; const first=f[0], last=f[f.length-1];
    if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); } }
});
// actions close the drawer (editors/file picker open on top); text size + date picker keep it open until used
['#latestBtn','#refreshBtn','#fileBtn','#flyRow'].forEach(id=>$(id).addEventListener('click',()=>closeDrawer()));
['#spEditBtn','#cdEditBtn','#stEditBtn','#gvEditBtn','#guEditBtn'].forEach(id=>$(id).addEventListener('click',()=>closeDrawer(false,true)));
$('#datePick').addEventListener('change',()=>closeDrawer());
['#fontUp','#fontDown'].forEach(id=>$(id).addEventListener('click',()=>setTimeout(renderDrawerInfo,0)));
// swipe left to close (follows the finger)
(()=>{ let x0=null,y0=0,dx=0,horiz=null,t0=0;
  drawer.addEventListener('touchstart',e=>{ if(e.touches.length!==1) return; x0=e.touches[0].clientX; y0=e.touches[0].clientY; dx=0; horiz=null; t0=Date.now(); },{passive:true});
  drawer.addEventListener('touchmove',e=>{ if(x0===null) return; const mx=e.touches[0].clientX-x0, my=e.touches[0].clientY-y0;
    if(horiz===null && (Math.abs(mx)>8||Math.abs(my)>8)) horiz=Math.abs(mx)>Math.abs(my);
    if(!horiz) return; dx=Math.min(0,mx); drawer.classList.add('dragging'); drawer.style.transform='translateX('+dx+'px)';
    scrim.style.opacity=String(Math.max(0,1+dx/drawer.offsetWidth)); },{passive:true});
  drawer.addEventListener('touchend',()=>{ if(x0===null) return; const fast=dx<-40 && (Date.now()-t0)<250;
    drawer.classList.remove('dragging'); drawer.style.transform=''; scrim.style.opacity='';
    if(horiz && (-dx>drawer.offsetWidth*0.3 || fast)) closeDrawer(); x0=null; });
})();

applyRadarOpen(); loadRadar(); renderWeek(); fetchLiveWeek(); fetchLiveWx();

/* ---------- headline ticker ---------- */
const TAGS=['ADVISORY','WEATHER','SCHOOLS','TRAFFIC','ROADS','LOCAL','NATIONAL','WORLD','SPORTS','EVENTS','FLASHBACK'];
function linesOf(sec){ return sec && typeof sec.content==='string' ? cleanText(sec.content).split('\n').map(l=>l.trim()) : []; }
function stripLead(t){ return t.replace(/^[\s•➜\-–—]+/,'').replace(/^(?:[\p{Extended_Pictographic}\uFE0F\u200D]+\s*)+/u,'').trim(); }
function advisoryLive(w){
  const det=(w&&w.advisory_detail)||{}; if(!w||!w.advisory||det.active===false) return false;
  if(det.until){ const u=new Date(det.until); if(!isNaN(u)&&u<new Date()) return false; } return true;
}
const liveAlertsKnown=()=>!!(liveWx.alerts && Date.now()-liveWx.alertsAt < 30*60000);
function buildTicker(sheet){
  if(!sheet) return [];
  if(Array.isArray(sheet.ticker) && sheet.ticker.length){   // curated by Hot Sheet: overrides auto items
    return sheet.ticker.map(t=> typeof t==='string' ? {tag:'', text:t} :
      {tag:String(t.tag||'').toUpperCase(), text:String(t.text||''), section:t.section, story:t.story})
      .filter(t=>t.text.trim());
  }
  let out=[]; const w=(sheet===state.sheet?effectiveWeather():sheet.weather)||{}; const vibe=sheet.vibe;
  const vl=linesOf(vibe);
  // advisories first: live one from the weather block, else the one written in Vibe Check
  if(advisoryLive(w)) out.push({tag:'ADVISORY', text:w.advisory, section:'vibe'});
  else if(!liveAlertsKnown()){ const a=vl.find(l=>/\b(ADVISORY|WARNING|WATCH)\b/.test(l) && !/^(?:🏫|🚗)/u.test(l));
         if(a) out.push({tag:'ADVISORY', text:stripLead(a), section:'vibe'}); }
  if(w.temp||w.cond){ const ws=(typeof sponsorsFor==='function'?sponsorsFor('weather'):[]).filter(x=>!isRead(x.id)).map(x=>(x.icon||'')+' '+(x.short||x.name));
    out.push({tag:'WEATHER', text:[w.temp,w.cond].filter(Boolean).join(' ')+(w.high?' · High '+w.high:'')+(w.low?' · Low '+w.low:'')+(w.wind?' · Wind '+w.wind:'')+(ws.length?' · '+ws.join(' · '):''), section:'vibe'}); }
  for(const l of vl){
    const m=l.match(/SCHOOLS?\s*:\s*(.+)/i); if(m && m[1].trim()) out.push({tag:'SCHOOLS', text:m[1].trim(), section:'vibe'});
    const r=l.match(/(?:ROADS?|TRAFFIC)\s*:\s*(.+)/i); if(r && r[1].trim()) out.push({tag:'ROADS', text:r[1].trim(), section:'vibe'});
  }
  if(w.traffic && !out.some(o=>o.text===w.traffic)) out.push({tag:'TRAFFIC', text:w.traffic, section:'vibe'});
  // Daily Buzz: numbered story headlines, tagged by the ━━ LOCAL / NATIONAL ━━ divider they sit under
  let group='', sports=[];
  for(const l of linesOf(sheet.buzz)){
    const sub=l.match(/^━+\s*(.+?)\s*━+$/); if(sub){ group=sub[1].toUpperCase(); continue; }
    const h=l.match(/^(\d+)\)\s+(.+)$/);
    if(h){ out.push({tag: TAGS.includes(group)?group:(group||'BUZZ'), text:h[2].replace(/\s*🔊\s*$/u,'').trim(), section:'buzz', story:h[1], clip:/🔊/u.test(h[2])}); continue; }
    if(group==='SPORTS' && /^•/.test(l)){ const t=stripLead(l); if(t) sports.push({tag:'SPORTS', text:t, section:'buzz'}); }
  }
  // Events happening today/tonight
  for(const l of linesOf(sheet.events)){ if(/^•\s*(TODAY|TONIGHT)\b/i.test(l)){ const t=stripLead(l);
    const key=x=>(x.split(/:\s+/)[1]||x).trim().toLowerCase().split(/[\s(,]+/)[0];  // first word after the time, e.g. "kingsley"
    if(!sports.some(s=>key(s.text)===key(t))) out.push({tag:'EVENTS', text:t, section:'events'}); } }
  out.push(...sports);
  const fl=cleanText(sheet.flash&&sheet.flash.content).trim();
  if(fl){ const first=fl.split(/(?<=\d{4}\.)\s|\n/)[0].trim(); out.push({tag:'FLASHBACK', text:first.replace(/\.$/,''), section:'flash'}); }
  // curated live headlines (show picks first). Operational sheet items stay ahead of them.
  if(typeof tickerPicks==='function'){
    const seenT=new Set(out.map(o=>normTick(o.text)));
    const loc=tickerPicks('local'), nat=tickerPicks('national');
    const flash=out.filter(o=>o.tag==='FLASHBACK');
    const rest=out.filter(o=>o.tag!=='FLASHBACK');
    const add=[];
    for(const it of [...loc, ...nat]){
      const t=String(it.text||'').trim(); if(!t || seenT.has(normTick(t))) continue;
      seenT.add(normTick(t)); add.push(it);
    }
    out=[...rest, ...add, ...flash];
  }
  // de-dupe, drop empties
  const seen=new Set(); return out.filter(o=>o.text && !seen.has(o.tag+o.text) && seen.add(o.tag+o.text));
}
function normTick(t){ return String(t||'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim(); }

let tickerPaused = LS.getItem('hs:tickPaused')==='1';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let tickerSig='';
function renderTicker(){
  const wrap=$('#tickerWrap'), tk=$('#ticker'), track=$('#tickerTrack');
  const items=buildTicker(state.sheet); state.tickerItems=items;
  const still = reduceMotion.matches;
  const sig=(still?'S':'M')+'|'+items.map(o=>(o.tag||'')+':'+(o.text||'')).join('\n');
  if(!items.length){ tickerSig=''; track.innerHTML=''; wrap.classList.add('none'); setHdr(); return; }
  wrap.classList.remove('none');
  tk.classList.toggle('static', still);
  $('#tickPause').style.display = still ? 'none' : '';
  if(sig===tickerSig && track.childElementCount){ setPaused(tickerPaused); setHdr(); return; }
  tickerSig=sig;
  track.innerHTML='';
  const make=(it,dup)=>{ const b=document.createElement('button'); b.className='tk t-'+(it.tag||'NONE');
    if(dup){ b.tabIndex=-1; b.setAttribute('aria-hidden','true'); }
    if(it.tag){ const g=document.createElement('span'); g.className='tag'; g.textContent=it.tag; b.append(g); }
    b.append(it.text+(it.clip?' 🔊':'')); b.dataset.i=items.indexOf(it); return b; };
  items.forEach(it=>track.append(make(it,false)));
  if(!still){ items.forEach(it=>track.append(make(it,true)));
    const size=()=>{ const half=track.scrollWidth/2; if(half<20) return;
      const dur=Math.max(20, half/70)+'s';
      track.style.setProperty('--tdur', dur);
      track.style.animationDuration=dur; };
    requestAnimationFrame(()=>requestAnimationFrame(size));
    if('ResizeObserver' in window && !track._hsRo){ track._hsRo=new ResizeObserver(()=>size()); track._hsRo.observe(track); }
  }
  setPaused(tickerPaused);
  setHdr();
}
function setPaused(p){ tickerPaused=p; $('#ticker').classList.toggle('paused',p); const b=$('#tickPause');
  b.textContent=p?'▶':'⏸'; b.setAttribute('aria-label',p?'Play ticker':'Pause ticker'); }
$('#tickPause').onclick=()=>{ setPaused(!tickerPaused); LS.setItem('hs:tickPaused',tickerPaused?'1':'0'); };
// press-and-hold pauses while held; a quick tap jumps to the story
let holdT=null, held=false;
$('#ticker').addEventListener('pointerdown',()=>{ held=false; holdT=setTimeout(()=>{ held=true; $('#ticker').classList.add('paused'); },350); });
const release=()=>{ clearTimeout(holdT); if(held && !tickerPaused) setTimeout(()=>$('#ticker').classList.remove('paused'),50); };
$('#ticker').addEventListener('pointerup',release); $('#ticker').addEventListener('pointercancel',release); $('#ticker').addEventListener('pointerleave',release);
$('#ticker').addEventListener('contextmenu',e=>e.preventDefault());
$('#ticker').addEventListener('click',e=>{
  const b=e.target.closest('.tk'); if(!b || held){ held=false; return; }
  const it=(state.tickerItems||[])[+b.dataset.i]; if(it) jumpTo(it.section, it.story, it);
});
function jumpTo(section, story, extra){
  if(section==='news'){ goNews((extra&&extra.newsCol)||'local');
    setTimeout(()=>{ const id=extra&&extra.tid; const el=id?document.querySelector('#view [data-tid="'+CSS.escape(id)+'"]'):null;
      if(!el) return; const hd=el.querySelector('.nhd'); if(hd && !el.classList.contains('open')) hd.click();
      window.scrollTo({top:Math.max(0, el.getBoundingClientRect().top+scrollY-(typeof stickyH==='function'?stickyH():0)-10), behavior: reduceMotion.matches?'auto':'smooth'});
      el.classList.remove('flashhit'); void el.offsetWidth; el.classList.add('flashhit'); }, 80);
    return; }
  if(section && sectionList().some(x=>x.key===section)){ state.tab=section; LS.setItem('hs:tab',section); renderTabs(); renderView(); if(window.__nl) __nl.asked(section); }
  const el = story ? document.querySelector('#view .headline[data-story="'+story+'"]') : null;
  if(el){ const fold=el.closest('details'); if(fold) fold.open=true; }
  if(el){ window.scrollTo({top: Math.max(0, el.getBoundingClientRect().top + scrollY - stickyH() - 10), behavior: reduceMotion.matches?'auto':'smooth'}); el.classList.remove('flashhit'); void el.offsetWidth; el.classList.add('flashhit'); }
  else { const h=document.querySelector('#view h2'); if(h){ window.scrollTo({top: Math.max(0, h.getBoundingClientRect().top + scrollY - stickyH() - 8)}); } }
}
// sticky stack: overdue banner (always) + top block (only while it fits in ~45% of the screen, or when flown) + tabs bar
function setHdr(){
  const root=document.documentElement.style, top=$('#top'), ban=$('#spBanner');
  const bH = ban.classList.contains('on') ? ban.offsetHeight : 0;
  const hH = top.offsetHeight;
  const pinned = document.body.classList.contains('flown') || hH <= innerHeight*0.45;
  top.classList.toggle('pinned', pinned);
  root.setProperty('--bH', bH+'px'); root.setProperty('--pinH', (pinned?hH:0)+'px');
  root.setProperty('--hdr', (stickyH()+10)+'px');
}
function stickyH(){ const ban=$('#spBanner'); return (ban.classList.contains('on')?ban.offsetHeight:0) + ($('#top').classList.contains('pinned')?$('#top').offsetHeight:0) + $('#tabsBar').offsetHeight; }
addEventListener('resize', setHdr); addEventListener('orientationchange', ()=>setTimeout(setHdr,300));
if('ResizeObserver' in window){ const ro=new ResizeObserver(()=>setHdr()); ro.observe($('#top')); ro.observe($('#spBanner')); }
reduceMotion.addEventListener && reduceMotion.addEventListener('change', renderTicker);

/* ---------- render ---------- */
/* ---------- weather panel: hero, hour by hour, week, details (weather-redesign) ---------- */
function hourlyLive(){   // live NWS hourly periods, this hour on
  if(!liveWx.hourly || !liveWx.hourlyAt || Date.now()-liveWx.hourlyAt > 3*3600e3) return null;
  const cut=Date.now()-3600e3; return liveWx.hourly.filter(x=>new Date(x.time).getTime()>cut);
}
function wxEsc(s){ return String(s==null?'':s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'); }   // a hoisted function, not a const: renderWeek() runs earlier than this line when a device has a saved forecast
const wxHr=ms=>new Date(ms).toLocaleTimeString([], {hour:'numeric',timeZone:TZ});
const wxDow=ms=>DAYS[etParts(new Date(ms)).dow];
const wxHourKey=ms=>Math.floor(ms/3600e3);
const WX_WET={rain:1,snow:1,mix:1,storm:1};
function wxIsNight(ms){ const t=sunTimes(etParts(new Date(ms)).date); return t ? (ms<+t.rise || ms>=+t.set) : false; }
function wxGridFresh(){ return liveGrid && Date.now()-liveGrid.at < 6*3600e3 ? liveGrid : null; }
// hours to draw: [{ms, temp, feels, pop, icon, short, dir, ws, gust, rh}]; the sheet only carries temps
function hourlySeries(){
  const live=hourlyLive(), g=wxGridFresh();
  if(live && live.length>1) return {src:'live', pts:live.slice(0,36).map(x=>{ const ms=new Date(x.time).getTime(), k=wxHourKey(ms), gr=(g&&g.hours[k])||{}, night=wxIsNight(ms+1800e3);
    return {ms, temp:x.temp, feels:gr.f, gust:gr.g, pop:x.pop, short:x.short||'', icon:x.short?iconFor(x.short,!night):null, dir:x.dir||'', ws:x.ws, rh:x.rh}; }).map((p,i)=>{ const n=i?null:wxNow(), o=n&&!n.est&&n.obs; return o&&p.ms<=Date.now() ? Object.assign(p,{now:true, temp:o.tempF, feels:o.feels!=null?o.feels:p.feels}) : p; })};   // this hour shows the real reading, so it matches the big number
  const sw=state.sheet&&state.sheet.weather, sh=sw&&sw.hourly, t0=Date.parse((sw&&sw.updated)||'');
  if(Array.isArray(sh) && !isNaN(t0)){
    const hourOf=s=>{ const m=String(s||'').match(/(\d{1,2})(?::\d\d)?\s*([AP])\.?M/i); return m?(+m[1]%12)+(/p/i.test(m[2])?12:0):null; };
    let ms=Math.floor(t0/3600e3)*3600e3, prev=+etParts(new Date(ms)).hm.slice(0,2); const pts=[];
    for(const x of sh){ const hr=hourOf(x.t); if(hr==null || typeof x.temp!=='number') continue;
      let step=(hr-prev+24)%24; if(!pts.length && step>12) step-=24; ms+=step*3600e3; prev=hr; pts.push({ms, temp:x.temp}); }
    const cut=Date.now()-3600e3; return {src:'sheet', pts:pts.filter(p=>p.ms>cut)};
  }
  return {src:null, pts:[]};
}
function smoothPath(P){ if(P.length<2) return ''; let d='M'+P[0][0].toFixed(1)+','+P[0][1].toFixed(1);
  for(let i=0;i<P.length-1;i++){ const p0=P[i-1]||P[i], p1=P[i], p2=P[i+1], p3=P[i+2]||p2;
    const c1=[p1[0]+(p2[0]-p0[0])/6, p1[1]+(p2[1]-p0[1])/6], c2=[p2[0]-(p3[0]-p1[0])/6, p2[1]-(p3[1]-p1[1])/6];
    d+=' C'+c1[0].toFixed(1)+','+c1[1].toFixed(1)+' '+c2[0].toFixed(1)+','+c2[1].toFixed(1)+' '+p2[0].toFixed(1)+','+p2[1].toFixed(1); }
  return d; }
function wxTempColor(t){   // same scale for the hourly line and the week bars
  const S=[[-10,[160,120,255]],[10,[96,140,255]],[32,[84,200,255]],[48,[92,220,170]],[62,[255,214,80]],[78,[255,160,60]],[95,[255,84,60]]];
  if(t<=S[0][0]) return 'rgb('+S[0][1]+')';
  for(let i=1;i<S.length;i++) if(t<=S[i][0]){ const f=(t-S[i-1][0])/(S[i][0]-S[i-1][0]); return 'rgb('+S[i][1].map((v,k)=>Math.round(S[i-1][1][k]+(v-S[i-1][1][k])*f))+')'; }
  return 'rgb('+S[S.length-1][1]+')'; }
let wxHourSel=null;   // epoch ms of the tapped hour; null = the current hour
function renderHourPick(pts){
  const p=pts.find(x=>x.ms===wxHourSel)||pts[0], first=p===pts[0], box=$('#hourPick');
  const bits=[];
  if(p.feels!=null) bits.push(['Feels',p.feels+'°']);
  if(p.pop!=null) bits.push([p.icon==='snow'?'Snow':p.icon==='mix'?'Rain/snow':'Rain',p.pop+'%']);
  if(p.ws!=null) bits.push(['Wind',(p.ws?((p.dir?p.dir+' ':'')+p.ws):'Calm')]);
  if(p.gust!=null) bits.push(['Gusts',p.gust]);
  if(p.rh!=null) bits.push(['Humidity',p.rh+'%']);
  box.innerHTML=`<div class="hpTop">${p.icon?`<span class="i">${svgIcon(p.icon,p.short)}</span>`:''}<span class="hpT">${p.temp}°</span><span class="hpW"><b>${p.now?'Now':first&&p.ms<=Date.now()?'This hour':wxDow(p.ms)+' '+wxHr(p.ms)}</b><span>${wxEsc(p.short)}</span></span></div>`
    +(bits.length?'<div class="hpBits">'+bits.map(b=>`<span><i>${b[0]}</i>${wxEsc(b[1])}</span>`).join('')+'</div>':'');
  $('#hourlyGraph').querySelectorAll('.hrb').forEach(b=>{ const on=+b.dataset.ms===p.ms; b.setAttribute('aria-pressed',String(on)); b.tabIndex=on?0:-1; });
}
function renderHourly(){
  const wrap=$('#hourly'), g=$('#hourlyGraph'), src=$('#hourlySrc'), {pts, src:from}=hourlySeries();
  if(pts.length<2){ wrap.hidden=true; g.innerHTML=''; return; }
  wrap.hidden=false;
  const focused=document.activeElement&&document.activeElement.classList.contains('hrb'), CW=58, W=CW*pts.length, X=i=>CW*i+CW/2;
  const hasSky=pts.some(p=>p.icon), hasPop=pts.some(p=>p.pop!=null), hasWind=pts.some(p=>p.ws!=null);
  const yIcon=26, yT0=hasSky?84:46, yT1=yT0+54, yPopCap=yT1+30, yP0=yPopCap+24, yP1=yP0+38, yWindCap=(hasPop?yP1:yT1+8)+20, yW=yWindCap+26;
  const H=hasWind?yW+40:hasPop?yP1+10:yT1+16;
  const t=pts.map(p=>p.temp), lo=Math.min(...t), hi=Math.max(...t), span=Math.max(8,hi-lo), mid=(hi+lo)/2;
  const Y=v=>yT0+(1-(v-(mid-span/2))/span)*(yT1-yT0), P=pts.map((p,i)=>[X(i),Y(p.temp)]);
  const line=smoothPath(P), stops=[0,.25,.5,.75,1].map(f=>`<stop offset="${f}" stop-color="${wxTempColor(mid+span/2-span*f)}"/>`).join('');
  let s=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><linearGradient id="wxTg" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${yT0}" y2="${yT1}">${stops}</linearGradient>`
    +`<linearGradient id="wxFade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".32"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="wxMask"><rect width="${W}" height="${H}" fill="url(#wxFade)"/></mask></defs>`;
  // night shading, split at the real sunrise and sunset
  const t0=pts[0].ms, xAt=ms=>(ms-t0)/3600e3*CW; const suns=[];
  for(const d of [...new Set(pts.map(p=>etParts(new Date(p.ms)).date))]){ const u=sunTimes(d); if(u) suns.push([+u.rise,'rise'],[+u.set,'set']); }
  let a=0, dark=wxIsNight(t0); const nights=[];
  for(const [ms,k] of suns){ const x=xAt(ms); if(x<=0||x>=W) continue; if(k==='rise'&&dark){ nights.push([a,x]); dark=false; } else if(k==='set'&&!dark){ a=x; dark=true; } }
  if(dark) nights.push([a,W]);
  s+=nights.map(([x0,x1])=>`<rect x="${x0.toFixed(1)}" y="0" width="${(x1-x0).toFixed(1)}" height="${H}" fill="#060a1c" opacity=".55"/>`).join('');
  for(const [ms,k] of suns){ const x=xAt(ms); if(x<=8||x>=W-8) continue; s+=`<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="24" y2="${H}" stroke="${k==='rise'?'#ffcc33':'#ff9a5c'}" stroke-opacity=".45" stroke-dasharray="2 4"/>`; }
  // freezing line, when the forecast crosses it
  if(lo<32 && hi>32) s+=`<line x1="0" x2="${W}" y1="${Y(32).toFixed(1)}" y2="${Y(32).toFixed(1)}" stroke="#7fd4ff" stroke-opacity=".5" stroke-dasharray="5 5"/>`;
  s+=`<g mask="url(#wxMask)"><path d="${line} L${X(pts.length-1)},${yT1+14} L${X(0)},${yT1+14} Z" fill="url(#wxTg)"/></g><path d="${line}" fill="none" stroke="url(#wxTg)" stroke-width="3.5" stroke-linecap="round"/>`;
  pts.forEach((p,i)=>{ const x=X(i), mid0=etParts(new Date(p.ms)).hm.slice(0,2)==='00';
    if(mid0) s+=`<line x1="${CW*i}" x2="${CW*i}" y1="0" y2="${H}" stroke="#46566a"/>`;
    s+=`<text class="hL${mid0?' day':''}" x="${x}" y="16">${i===0&&p.ms<=Date.now()?'Now':mid0?wxDow(p.ms):wxHr(p.ms).replace(/\s/,' ')}</text>`;
    if(p.icon) s+=`<svg x="${x-17}" y="${yIcon}" width="34" height="34" viewBox="0 0 64 64">${ICONS[p.icon]||ICONS.cloudy}</svg>`;
    s+=`<circle cx="${x}" cy="${P[i][1].toFixed(1)}" r="3.5" fill="#0f151c" stroke="${wxTempColor(p.temp)}" stroke-width="2.5"/><text class="hT" x="${x}" y="${(P[i][1]-10).toFixed(1)}">${p.temp}°</text>`;
    if(hasPop){ const v=p.pop||0, bh=Math.max(2,v/100*(yP1-yP0)), c=p.icon==='snow'?'#dfe9ff':p.icon==='mix'?'#b7a8ff':'#4fb3ff';
      s+=`<rect x="${x-17}" y="${yP0}" width="34" height="${yP1-yP0}" rx="5" fill="#fff" opacity=".05"/><rect x="${x-17}" y="${(yP1-bh).toFixed(1)}" width="34" height="${bh.toFixed(1)}" rx="${Math.min(5,bh/2)}" fill="${c}" opacity="${v>=25?1:.5}"/><text class="hP${v>=25?' on':''}" x="${x}" y="${yP0-5}">${v}%</text>`; }
    if(p.ws!=null){ const di=WX_DIRS.indexOf(p.dir), big=p.gust>=30;
      s+= p.ws&&di>=0 ? `<g transform="translate(${x} ${yW-3}) rotate(${di*22.5+180})"><path d="M0-9 6 7 0 3.5-6 7Z" fill="${big?'#ffb020':'#a8c7ee'}"/></g>` : `<circle cx="${x}" cy="${yW-3}" r="3" fill="#6d7f92"/>`;
      s+=`<text class="hW" x="${x}" y="${yW+21}">${p.ws}</text>`+(p.gust>p.ws+4?`<text class="hG${big?' big':''}" x="${x}" y="${yW+34}">to ${p.gust}</text>`:''); }
  });
  s+='</svg>';
  const sel=pts.some(p=>p.ms===wxHourSel)?wxHourSel:(wxHourSel=null, pts[0].ms);
  g.innerHTML='<div class="hrIn" style="width:'+W+'px;height:'+H+'px">'+s
    +pts.map((p,i)=>`<button type="button" class="hrb" data-ms="${p.ms}" tabindex="${p.ms===sel?0:-1}" aria-pressed="${p.ms===sel}" style="left:${CW*i}px;width:${CW}px" aria-label="${wxEsc(wxDow(p.ms)+' '+wxHr(p.ms)+', '+p.temp+' degrees'+(p.short?', '+p.short:'')+(p.pop!=null?', '+p.pop+' percent chance of precipitation':'')+(p.ws!=null?', wind '+p.ws+' miles per hour':''))}"></button>`).join('')+'</div>';
  const cap=(id,y,on)=>{ const e=$(id); e.hidden=!on; e.style.top=y+'px'; };
  cap('#hcapPop',yPopCap-13,hasPop); cap('#hcapWind',yWindCap-13,hasWind);
  renderHourPick(pts);
  if(focused){ const b=g.querySelector('.hrb[tabindex="0"]'); if(b) b.focus({preventScroll:true}); }
  src.className='hs'+(from==='live'?' live':''); src.textContent=from==='live'?'live NWS · next '+pts.length+' hrs':'from the sheet';
}
$('#hourlyGraph').addEventListener('click',e=>{ const b=e.target.closest('.hrb'); if(!b) return; wxHourSel=+b.dataset.ms; renderHourPick(hourlySeries().pts); });
$('#hourlyGraph').addEventListener('keydown',e=>{ const b=e.target.closest('.hrb'), n=b&&(e.key==='ArrowRight'?b.nextElementSibling:e.key==='ArrowLeft'?b.previousElementSibling:null);
  if(!n || !n.classList.contains('hrb')) return; e.preventDefault(); n.click(); n.focus(); });
document.querySelectorAll('#hourly .hnav').forEach(b=>b.onclick=()=>{ const g=$('#hourlyGraph'); g.scrollBy({left:(b.dataset.dir==='1'?1:-1)*g.clientWidth*.8, behavior:reduceMotion.matches?'auto':'smooth'}); });

// one sentence: what changes next
function wxHeadline(){
  const s=hourlySeries(); if(s.src!=='live' || !s.pts.some(p=>p.pop!=null)) return '';
  const pts=s.pts.slice(0,24), wet=p=>WX_WET[p.icon] && p.pop>=25;
  const when=ms=>{ const n=daysBetween(etParts().date, etParts(new Date(ms)).date); return wxHr(ms)+(n===1?' tomorrow':n>1?' '+wxDow(ms):''); };
  const words=t=>{ const x=t.toLowerCase().replace(/^((slight )?chance) /,'$1 of ').replace(/ and patchy.*| then .*/,''); return x.charAt(0).toUpperCase()+x.slice(1); };
  let out; const i=pts.findIndex(wet);
  if(i<0) out='No rain or snow expected in the next 24 hours.';
  else if(i===0){ const d=pts.findIndex(p=>!wet(p) || (pts[0].pop>=50 && p.pop<50)); out=words(pts[0].short)+(d>0?' until about '+when(pts[d].ms)+(wet(pts[d])?', then a lower chance':''):' through the next 24 hours')+'.'; }
  else out=words(pts[i].short)+' starting around '+when(pts[i].ms)+'.';
  const g=Math.max(0,...pts.slice(0,18).map(p=>p.gust||0)); if(g>=30) out+=' Wind gusts up to '+g+' mph.';
  return out;
}
function wxScene(icon, night){   // light, decorative layer behind the hero text
  const r=(i,m)=>((i*7919+31)%m); let s='';
  const drop=(n,cls,f)=>Array.from({length:n},(_,i)=>`<i class="${cls}" style="left:${r(i,97)}%;animation-delay:-${(r(i,40)/10).toFixed(1)}s;animation-duration:${(f+r(i,9)/10).toFixed(1)}s"></i>`).join('');
  if(night && /clear|partly/.test(icon)) s+=Array.from({length:22},(_,i)=>`<i class="st" style="left:${r(i,97)}%;top:${r(i+5,71)}%;opacity:${.35+r(i,6)/10}"></i>`).join('');
  if(!/^(clear-night|sunny)$/.test(icon)) s+='<i class="cl a"></i><i class="cl b"></i>';
  if(icon==='rain'||icon==='storm') s+=drop(26,'dr',.7); if(icon==='snow') s+=drop(26,'fl',5); if(icon==='mix') s+=drop(13,'dr',.7)+drop(13,'fl',5);
  return s;
}
function wxTile(cls, title, html){ return `<div class="wt ${cls}"><h4>${title}</h4>${html}</div>`; }
function renderWxTiles(w){
  const o=w.live.obs?liveWx.obs:null, g=wxGridFresh(), now=Date.now(), out=[], hs=hourlyLive(), hr=hs&&hs[0];
  // wind
  const wind=o&&o.ws!=null?o:(hr&&hr.ws!=null?hr:null);
  if(wind){ const di=WX_DIRS.indexOf(wind.dir), gust=o&&o.wg;
    const ticks=Array.from({length:24},(_,i)=>`<line x1="50" x2="50" y1="7" y2="${i%6?11:14}" transform="rotate(${i*15} 50 50)"/>`).join('');
    out.push(wxTile('wind','Wind',`<div class="wrow"><div class="big">${wind.ws||'Calm'}<p>${wind.ws?'mph'+(wind.dir?' from '+wxEsc(wind.dir):''):''}${gust>wind.ws?'<br>Gusts '+gust:''}</p></div>
      <svg class="cmp" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45"/><g class="tk">${ticks}</g><text x="50" y="28">N</text><text x="76" y="54">E</text><text x="50" y="81">S</text><text x="24" y="54">W</text>${wind.ws&&di>=0?`<path transform="rotate(${di*22.5+180} 50 50)" d="M50 16 60 40H53V82H47V40H40Z"/>`:''}</svg></div>`)); }
  else if(w.wind) out.push(wxTile('','Wind',`<p class="txt">${wxEsc(w.wind)}</p>`));
  // rain and snow totals
  if(g && g.rain.length){ const sum=list=>list.reduce((n,[a,hrs,mm])=>{ const b=a+hrs*3600e3, ov=Math.min(b,now+864e5)-Math.max(a,now); return ov>0?n+mm*ov/(b-a):n; },0)/25.4;
    const rain=sum(g.rain), snow=sum(g.snow), f=v=>v<.01?'0':v<1?v.toFixed(2):v.toFixed(1), any=rain>=.01||snow>=.1;
    out.push(wxTile('wet','Next 24 hours', snow>=.1 ? `<div class="big">${f(snow)}<small> in snow</small></div><p>${f(rain)} in of water when melted</p>` : `<div class="big">${any?f(rain):'0'}<small> in rain</small></div><p>${any?'No snow expected':'No measurable rain or snow'}</p>`)); }
  // humidity, visibility
  const rh=o&&o.rh!=null?o.rh:(hr?hr.rh:null), dew=o&&o.rh!=null?o.dew:(hr?hr.dew:null);
  if(rh!=null) out.push(wxTile('hum','Humidity',`<div class="big">${rh}<small>%</small></div><div class="bar"><i style="width:${Math.min(100,rh)}%"></i></div><p>${dew!=null?'Dew point '+dew+'°':''}</p>`));
  if(o&&o.vis!=null) out.push(wxTile('vis','Visibility',`<div class="big">${o.vis}<small> mi</small></div><p>${o.vis>=7?'Clear view':o.vis>=3?'Some haze or precipitation':o.vis>=1?'Reduced, take it easy':'Very poor, slow down'}</p>`));
  // sun
  const sun=sunTimes(etParts().date);
  if(sun){ const f=(now-sun.rise)/(sun.set-sun.rise), up=f>=0&&f<=1, a=Math.PI*(1-Math.min(1,Math.max(0,f))), len=Math.round((sun.set-sun.rise)/60000);
    out.push(wxTile('sun wide','Sunrise and sunset',`<div class="sunIn"><svg viewBox="0 0 120 56" aria-hidden="true"><path class="arc" d="M12 50A48 42 0 0 1 108 50"/>${up?`<path class="done" pathLength="100" stroke-dasharray="${(f*100).toFixed(1)} 100" d="M12 50A48 42 0 0 1 108 50"/><circle cx="${(60+48*Math.cos(a)).toFixed(1)}" cy="${(50-42*Math.sin(a)).toFixed(1)}" r="6"/>`:''}<line x1="2" x2="118" y1="50" y2="50"/></svg><div><div class="sr"><span>Sunrise<b>${hm(sun.rise)}</b></span><span>Sunset<b>${hm(sun.set)}</b></span></div><p>${Math.floor(len/60)} hr ${len%60} min of daylight</p></div></div>`)); }
  if(w.waves){ const sw=state.sheet.weather; out.push(wxTile('waves wide'+(/advisory|warning|gale|storm/i.test(w.waves)?' warn':''),'Bay and Lake Michigan waves',`<p class="txt">${wxEsc(w.waves)}</p><p>From the sheet${sw.updated?', '+new Date(sw.updated).toLocaleString([], {weekday:'long',hour:'numeric',minute:'2-digit',timeZone:TZ}):''}</p>`)); }
  $('#wxTiles').innerHTML=out.join('');
}
setInterval(()=>{ if(!document.hidden && wxPanelShown()) renderWeather(); },300000);   // roll the hours and the sun forward
const WX_KIND=[
  ['snow squalls','Snow Squalls'],['snow squall','Snow Squalls'],['lake effect snow','Lake Effect Snow'],['lake-effect snow','Lake Effect Snow'],
  ['freezing rain','Freezing Rain'],['freezing drizzle','Freezing Drizzle'],['black ice','Black Ice'],['slick roads','Slick Roads'],['slick roadways','Slick Roads'],
  ['dense fog','Dense Fog'],['ice storm','Ice Storm'],['winter storm','Winter Storm'],['winter weather','Winter Weather'],['blowing snow','Blowing Snow'],
  ['heavy snow','Heavy Snow'],['snow showers','Snow Showers'],['flash flood','Flash Flood'],['high wind','High Wind'],['damaging wind','Damaging Wind'],
  ['severe thunderstorm','Severe Thunderstorms'],['tornado','Tornado'],['wind chill','Wind Chill'],['hard freeze','Hard Freeze'],['excessive heat','Excessive Heat'],
  ['extreme cold','Extreme Cold'],['rip current','Rip Currents'],['small craft','Small Craft'],['blizzard','Blizzard'],['whiteout','Whiteout'],
  ['flood','Flood'],['frost','Frost'],['fog','Fog'],['sleet','Sleet'],['hail','Hail'],['smoke','Smoke'],['heat','Heat'],['ice','Ice'],['snow','Snow'],['wind','Wind'],['rain','Rain'],['gale','Gale']
];
function wxTitleCase(s){ return String(s||'').replace(/\w\S*/g, w=> /^(of|the|and|a|an|for|in|to|on)$/i.test(w) ? w.toLowerCase() : (w.charAt(0).toUpperCase()+w.slice(1).toLowerCase())); }
function wxShortenHeadline(s){
  let t=String(s||'').replace(/\s+/g,' ').trim();
  if(!t) return '';
  t=t.replace(/\bissued\b.*$/i,'').replace(/\bin effect\b.*$/i,'').replace(/\buntil\b.*$/i,'')
    .replace(/\bas of\b.*$/i,'').replace(/\bfor (the )?morning commute\b/i,'').replace(/\bfor (the )?commute\b/i,'')
    .replace(/[.!?:,;]+$/,'').replace(/\s+/g,' ').trim();
  if(!t) return '';
  const words=t.split(' ').filter(Boolean);
  const isFn=w=>/^(of|the|and|a|an|for|in|to|on)$/i.test(w);
  const content=words.filter(w=>!isFn(w));
  if(content.length<=3 && words.length<=5) return wxTitleCase(t);
  let kept=[], cc=0;
  for(const w of words){ kept.push(w); if(!isFn(w)) cc++; if(cc>=3) break; }
  return wxTitleCase(kept.join(' '));
}
function wxKindFromText(blob, evLow){
  const s=String(blob||'').toLowerCase();
  for(const [pat,label] of WX_KIND){ if(s.includes(pat) && !(evLow||'').includes(pat)) return label; }
  return '';
}
function wxKindLabel(a){
  const ev=String((a&&a.event)||'').trim();
  const evLow=ev.toLowerCase();
  const fromNh=wxShortenHeadline(a&&a.nwsHeadline);
  if(fromNh && fromNh.toLowerCase()!==evLow && !evLow.includes(fromNh.toLowerCase())) return fromNh;
  return wxKindFromText([a&&a.nwsHeadline, a&&a.headline, a&&a.description].filter(Boolean).join(' '), evLow);
}
function wxAdvisoryName(a){ const ev=String((a&&a.event)||'').trim()||'Weather Alert'; const k=wxKindLabel(a); return k?ev+' – '+k:ev; }
function wxUnwrap(s){ return String(s||'').replace(/\r\n/g,'\n').replace(/[ \t]+\n/g,'\n').replace(/([^\n])\n(?!\n)/g,'$1 ').replace(/\n{3,}/g,'\n\n').trim(); }
function wxFmtUntil(iso){ if(!iso) return ''; const u=new Date(iso); if(isNaN(u)) return ''; return 'until '+u.toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit',timeZone:TZ}); }
function wxAlertRecords(w){
  w=w||effectiveWeather();
  if(liveWx.alerts && liveWx.alerts.length && Date.now()-liveWx.alertsAt < 30*60000) return liveWx.alerts;
  const det=(w&&w.advisory_detail)||{};
  if(w && w.advisory && det.active!==false){
    return [{event:String(w.advisory).replace(/\s+until\s+.*$/i,'').replace(/\s+[–-]\s+.*$/,'').trim(), headline:det.headline||'', nwsHeadline:'', description:'', instruction:'', ends:det.until||null, areas:(det.areas && !/^until /i.test(det.areas))?det.areas:'', severity:''}];
  }
  return [];
}
function closeWxAlert(){
  const m=$('#wxAlertModal'); if(!m||!m.classList.contains('on')) return;
  m.classList.remove('on');
  const adv=$('#adv'); if(adv){ adv.setAttribute('aria-expanded','false'); try{ adv.focus({preventScroll:true}); }catch(e){} }
}
function openWxAlert(){
  const recs=wxAlertRecords(); if(!recs.length) return;
  const title=$('#wxAlertTitle'), meta=$('#wxAlertMeta'), body=$('#wxAlertBody');
  title.textContent=recs.map(wxAdvisoryName).filter((v,i,a)=>a.indexOf(v)===i).join(' · ');
  const metas=[];
  const soon=recs.map(x=>x.ends).filter(Boolean).sort()[0];
  if(soon) metas.push(wxFmtUntil(soon)+' ET');
  const areas=[...new Set(recs.map(x=>wxUnwrap(x.areas).replace(/;\s*/g,', ')).filter(Boolean))];
  if(areas.length) metas.push(areas.join(' · '));
  const issued=recs.map(x=>x.headline).find(Boolean);
  if(issued && /issued/i.test(issued)) metas.push(issued.replace(/^.*?\bissued\b/i,'Issued'));
  meta.textContent=metas.join(' · ');
  const chunks=[];
  recs.forEach((a,i)=>{
    if(recs.length>1) chunks.push(wxAdvisoryName(a));
    if(a.nwsHeadline) chunks.push(wxUnwrap(a.nwsHeadline));
    const desc=wxUnwrap(a.description); if(desc) chunks.push(desc);
    const ins=wxUnwrap(a.instruction); if(ins) chunks.push(ins);
    if(i<recs.length-1) chunks.push('');
  });
  body.textContent=chunks.filter((c,i,arr)=>c || (i>0 && arr[i-1])).join('\n\n') || (recs[0].headline||'No further details from NWS.');
  const m=$('#wxAlertModal'); m.classList.add('on');
  const adv=$('#adv'); if(adv) adv.setAttribute('aria-expanded','true');
  setTimeout(()=>{ const x=m.querySelector('.xclose'); if(x&&x.focus) x.focus({preventScroll:true}); },30);
}
function toggleWxAlert(e){
  if(e){ e.preventDefault(); e.stopPropagation(); }
  if($('#wxAlertModal').classList.contains('on')) closeWxAlert(); else openWxAlert();
}

function renderWeather(){
  const w=effectiveWeather();
  if(window.__nl) __nl.changed();
  $('#wxTemp').textContent=w.temp||'--';
  const night=wxIsNight(Date.now()), icon=(w.temp||w.cond) ? (w.live.obs&&w.icon)||iconFor(w.cond, !night) : '';
  $('#wxIcon').innerHTML = icon ? svgIcon(icon, w.cond) : '';
  const hero=$('#wx'); hero.dataset.sky=(icon||'cloudy').replace(/-night$/,''); hero.dataset.night=night?'1':'0';
  const scene=$('#wxScene'), sk=icon+night; if(scene.dataset.k!==sk){ scene.dataset.k=sk; scene.innerHTML=wxScene(icon||'cloudy', night); }
  if(typeof renderWeek==='function') renderWeek();
  $('#wxCond').textContent=w.cond||'No weather yet';
  const more=[]; if(w.high&&w.low) more.push('Hi '+w.high+' / Lo '+w.low); else if(w.high) more.push('Hi '+w.high); else if(w.low) more.push('Lo '+w.low);
  if(w.tonight) more.push('Tonight: '+w.tonight);
  if(w.updated){ const t=new Date(w.updated); if(!isNaN(t)) more.push('Updated '+t.toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit'})); }
  $('#wxMore').textContent=more.join(' · '); state.wxMore=more.join(' · ');
  const adv=$('#adv'); const det=w.advisory_detail||{};
  adv.className=''; adv.textContent='';
  adv.removeAttribute('role'); adv.removeAttribute('tabindex'); adv.removeAttribute('aria-haspopup'); adv.removeAttribute('aria-expanded'); adv.removeAttribute('aria-label');
  if(w.advisory){
    let past=false; if(det.until){ const u=new Date(det.until); past=!isNaN(u)&&u<new Date(); }
    if(det.active===false) past=true;
    adv.textContent=(past?'Expired: ':'⚠ ')+w.advisory+(det.areas?' · '+det.areas:'');
    adv.title=det.headline||'Tap for the full statement';
    adv.className=past?'past':'on';
    adv.setAttribute('role','button'); adv.setAttribute('tabindex','0'); adv.setAttribute('aria-haspopup','dialog');
    adv.setAttribute('aria-expanded', $('#wxAlertModal')&&$('#wxAlertModal').classList.contains('on')?'true':'false');
    adv.setAttribute('aria-label', adv.textContent+(past?'':' . Tap for the full statement'));
  }
  $('#traffic').textContent = w.traffic ? '🚗 '+w.traffic : '';
  const ho=hourlySeries().pts[0]||{}, feels=w.live.obs&&liveWx.obs.feels!=null?liveWx.obs.feels:(w.live.obs?ho.feels:null);
  $('#wxStats').innerHTML=[feels!=null?['Feels like',feels+'°']:null, w.high?['High',w.high]:null, w.low?[w.high?'Low':'Low tonight',w.low]:null].filter(Boolean).map(x=>`<span><i>${x[0]}</i> <b>${wxEsc(x[1])}</b></span>`).join('');
  $('#wxNext').textContent=wxHeadline()||(w.tonight?'Tonight: '+w.tonight:'');
  const pa=$('#wxPanelAlert'); pa.hidden=adv.className!=='on'; pa.textContent=pa.hidden?'':adv.textContent+' ›';
  renderHourly(); renderWxTiles(w);
  const lv=$('#wxLive');
  const lvKey=[w.live.est,w.live.obs,w.temp,liveWx.at].join('|');
  if(lv.dataset.k!==lvKey){ lv.dataset.k=lvKey; const link=t=>h('a',{href:WX_CHECK, target:'_blank', rel:'noopener noreferrer'}, t);
    if(w.live.est){ lv.className='wxlive'; lv.title='The airport has not sent a reading in over an hour, so this is an estimate'; lv.replaceChildren('Estimate, airport reading is late · ', link('Check it')); }
    else if(w.live.obs){ lv.className='wxlive on'; lv.title='Cherry Capital Airport (KTVC) thermometer, from the National Weather Service. Looked for a newer one at '+hm(new Date(liveWx.at)); lv.replaceChildren('Airport reading, '+hm(new Date(w.live.obs))+' · ', link('Check it')); }
    else if(w.temp){ lv.className='wxlive'; lv.title='Live weather unavailable; showing the sheet'; lv.replaceChildren('From the sheet, '+hm(new Date(w.updated))+' · ', link('Check it')); }
    else { lv.className='wxlive'; lv.title=''; lv.replaceChildren('No current reading · ', link('Check it')); } }
  try{
    const host=$('#wx'); if(host){ host.querySelectorAll('.flagbtn').forEach(el=>el.remove());
      if(typeof flagBtn==='function'){ const fid='fl:weather:'+((typeof flagDay==='function'?flagDay():'')||'today');
        const b=flagBtn({id:fid, kind:'weather', title:"Today's weather", tab:'_weather', jump:{sel:'#wx', tab:'_weather'}}); b.id='wxFlag'; host.append(b); } }
  }catch(e){}
}

function sectionList(){ let b=sectionListBase(); try{ if(typeof viewProfile==='function' && viewProfile()==='callie') b=b59CalSections(b); }catch(e){} try{ if(typeof flagEnsureVibe==='function') b=flagEnsureVibe(b); }catch(e){} try{ if(typeof b59CaliViewTune==='function') b=b59CaliViewTune(b); }catch(e){} try{ b=hsStationTune(b); }catch(e){} return b; }   /* v59p-caliview */
/* v59i: a sheet card that belongs to one host ("AJ's Personal Bit", or owner:"truce|courtney|callie") shows only on that host's show */
function sectionOwner(k,v){ if(!v || typeof v!=='object') return '';
  const o=String(v.owner||'').toLowerCase().replace(/^aj$/,'truce').replace(/^cali$/,'callie'); if(['truce','courtney','callie'].includes(o)) return o;
  const t=String(v.title||'')+' | '+String(v.category||'')+' | '+String(v.id||k||'');
  if(!/personal[\s_-]*bits?\b/i.test(t)) return '';
  if(/courtney/i.test(t)) return 'courtney'; if(/\bcall?ie\b|\bcali\b/i.test(t)) return 'callie'; return 'truce'; }
/* v59m: true for sheet cards that belong in the top #readStrip (or are GTA Watch), never in the swipe slider. Matches key/id/category/title so future promo-* or GTA Watch JSON still stays out. Does not hide the virtual Liners tab. */
function isSliderStripOnly(k,v){
  const key=String(k||'').toLowerCase();
  const id=String((v&&v.id)||'').toLowerCase();
  const cat=String((v&&v.category)||'').toLowerCase();
  const typ=String((v&&v.type)||'').toLowerCase();
  const title=String((v&&v.title)||'');
  if(key==='gta6' || id==='gta6' || /^gta-?6$/.test(key) || /^gta-?6$/.test(id) || /gta\s*6?\s*watch/i.test(title)) return true;
  if(/^promo($|[-_])/.test(key) || /^promo($|[-_])/.test(id)) return true;
  if(cat==='promo' || typ==='promo' || /^promo\s*reads?$/i.test(cat) || /^promo\s*reads?$/i.test(title)) return true;
  return false;
}
function isAjsBits(k,v){ return /^ajs?-(?:own-)?bits$/i.test(String((v&&v.id)||k||'')) || /^ajs?-(?:own-)?bits$/i.test(String(k||'')) || /\bAJ['’]?s (?:own |personal |saved )?bits?\b/i.test(String((v&&v.title)||'')); }
/* Truce, Dec 28: AJ's bits are private and this site is public with no sign-in, so they show on no tab. tools/strip_private.py keeps them out of the published files; this drops them from copies a device saved earlier. */
function hsDropPrivate(sheet){ let n=0; if(sheet && typeof sheet==='object') for(const k of Object.keys(sheet)) if(sheet[k] && typeof sheet[k]==='object' && isAjsBits(k,sheet[k])){ delete sheet[k]; n++; } return n; }
try{ (LS.__keys?LS.__keys():Object.keys(LS)).filter(k=>/^hs:sheet:/.test(k)).forEach(k=>{ let s; try{ s=JSON.parse(LS.getItem(k)); }catch(e){ return; } if(hsDropPrivate(s)) LS.setItem(k, JSON.stringify(s)); }); }catch(e){}
function sectionListBase(){
  const s=state.sheet||{}; const out=[{key:'news', v:{title:'📰 News', category:'Local · National · Gossip', content:'x', virtual:true}}];
  if(typeof onAirProfile==='function' && onAirProfile('courtney') && etParts().dow>=1 && etParts().dow<=5){
    out.push({key:'battle', v:{title:'⚔ Midday Song Battle', category:'Head to head', content:'x', virtual:true}});
    if(etParts().dow===1) out.push({key:'movies', v:{title:'🎬 Weekend movies', category:'Monday recap · Devette & Ford', content:'x', virtual:true}});
    const cj=s.courtney&&typeof s.courtney==='object'?s.courtney:null;
    if(cj && Array.isArray(cj.hollywood) && cj.hollywood.length) out.push({key:'kuwc', v:{title:'✨ Keeping Up With Courtney', category:'11:03 · Hollywood News', content:'x', virtual:true}});
    if(cj && Array.isArray(cj.studioLine) && cj.studioLine.length) out.push({key:'studioq', v:{title:'📞 Studio Line Q', category:'1:30', content:'x', virtual:true}});
  }
  for(const [k,v] of Object.entries(s)){
    if(k==='weather' || k==='newsclips' || k==='courtney' || k==='callie' || k==='_normalized' || (k==='vibe' && isSection(s.mood)) || !isSection(v) || isClipKey(k,v) || isSliderStripOnly(k,v)) continue;
    if(k==='offcharts' && etParts().dow!==5) continue;   // Off the Charts: Fridays only (ET)
    if(k==='mood' && hsHideSection(k,v)){ if(isSection(s.vibe)) out.push({key:'vibe', v:s.vibe}); continue; }   /* the opener rides in on Mood Boost's slot, so keep it when Mood Boost is hidden */
    if(hsHideSection(k,v)) continue;   /* v59r-goodvibes: Z93-only sheet cards (Facebook drafts) */
    if(hsHides('hosts') && /personal[\s_-]*bits?\b/i.test(String(v&&v.title||'')+'|'+String(v&&v.category||'')+'|'+String(v&&v.id||k||''))) continue;   /* a host's personal bits stay on that host's show */
    if((HS_ST.hideEmpty||[]).indexOf(k)>=0 && !cleanText(v.content||'').trim()) continue;
    if(isAjsBits(k,v)) continue;
    { const ow=k==='clips'?'':sectionOwner(k,v); const vp=((typeof viewProfile==='function'&&viewProfile())||'truce'); if(ow && ow!==vp && vp!=='callie') continue; }   /* v59p-chunk2: Cali's view keeps the full main slider */   // v59p-chunk1: clips (Trending audio) is every host's   // v59i: personal bits stay on their own show
    if(k==='mood' && isSection(s.vibe)) out.push({key:'vibe', v:s.vibe}); // Vibe Check: own tab, right before Mood Boost
    if(k==='buzz' && typeof morningEnded==='function' && morningEnded()){ out.push({key:k, v:Object.assign({}, v, {title:'🔥 Trending Local Buzz', category:'From the morning'})}); continue; }
    out.push({key:k, v});
  }
  // a Clips tab even if the base sheet has no "clips" section but audio exists
  if(!out.find(x=>x.key==='clips') && isSection(s.newsclips)) out.push({key:'clips', v:{title:'🔊 Trending audio', category:'', content:' '}});
  if(!out.find(x=>x.key==='clips') && state.clips.length) out.push({key:'clips', v:{title:'🔊 Trending audio', category:'', content:''}});
  { const ci=out.findIndex(x=>x.key==='clips'); if(ci>=0) out[ci]={key:'clips', v:Object.assign({}, out[ci].v, {title:'🔊 Trending audio', category:hsHides('hosts')?'All audio':'All audio · every host'})}; }   // v59p-chunk1: one audio home, same label for every host
  { const hm=etParts().hm, i=out.findIndex(x=>x.key==='flash'); if(i>1 && hm>='08:30' && hm<'09:30') out.splice(1,0,out.splice(i,1)[0]); }   // 9AM Flashback up front around 9
  if(!out.find(x=>x.key==='events') && typeof evCard==='function') out.push({key:'events', v:{title:'📅 Events', category:hsHides('z93Events')?'Concerts · community':'This week at Z93 · concerts · community', content:'x', virtual:true, evVirtual:true}});   /* evRebuild */
  if(typeof liveLiners==='function' && liveLiners().length) out.push({key:'liners', v:{title:'Liners', category:'Station', content:'x', virtual:true}});
  if(!hsHides('saveForShow')) out.push({key:'saved', v:{title:'📥 Saved for Show', category:(()=>{ const n=savedList().filter(x=>!x.used).length; return n?n+' to use':'Shares'; })(), content:'x', virtual:true}});
  if(!hsHides('showWrap')) out.push({key:'wrap', v:{title:'🎬 Show Wrap', category:'Recap', content:'x', virtual:true}});
  if(typeof HS_ST!=='undefined' && HS_ST && HS_ST.id==='gv1075') out.unshift({key:'gvclock', v:{title:"⏰ Today's Features", category:'Daily bits', content:'x', virtual:true}});   /* +gvclock */
  return out;
}
function renderTabs(){
  const nav=$('#tabs'); nav.innerHTML='';
  const list=sectionList();
  const morn=new Set(typeof morningKeys==='function'?morningKeys():[]);
  const hideM=typeof morningEnded==='function' && morningEnded();
  const keepVibe=typeof flagShouldShowVibe==='function' && flagShouldShowVibe();
  const main=hideM?list.filter(x=>!morn.has(x.key) || (x.key==='vibe' && keepVibe)):list;
  let saved=(typeof tabPrefRead==='function'?tabPrefRead():null)||LS.getItem('hs:tab');
  if(typeof calTabAlias==='function'){ saved=calTabAlias(saved); if(state.tab) state.tab=calTabAlias(state.tab); }   /* v59p-calidedupe */
  if(hideM && morn.has(state.tab) && !window.__hsMorningPeek && !(state.tab==='vibe' && keepVibe)){
    state.tab = main.find(x=>x.key===saved && !morn.has(saved)) ? saved : ((main[0]&&main[0].key)||(list[0]&&list[0].key));
  }
  if(!state.tab || !list.find(x=>x.key===state.tab)) state.tab = main.find(x=>x.key===saved) ? saved : ((main[0]||list[0]).key);
  for(const {key,v} of main){
    const b=document.createElement('button'); b.setAttribute('role','tab');
    b.setAttribute('aria-selected', String(key===state.tab));
    const empty=!v.virtual && !cleanText(v.content).trim() && key!=='clips';
    if(empty) b.classList.add('empty');
    b.append(v.title||key);
    if(v.category){ const c=document.createElement('span'); c.className='cat'; c.textContent=v.category; b.append(c); }
    b.onclick=()=>{ window.__hsMorningPeek=false; state.tab=key; if(typeof tabPrefSave==='function') tabPrefSave(key); else LS.setItem('hs:tab',key); renderTabs(); renderView(); window.scrollTo({top:0}); };
    nav.append(b);
    if(key===state.tab) setTimeout(()=>{ const l=b.offsetLeft, r=l+b.offsetWidth; if(l<nav.scrollLeft) nav.scrollLeft=l-8; else if(r>nav.scrollLeft+nav.clientWidth) nav.scrollLeft=r-nav.clientWidth+8; },0);
  }
  if(typeof renderMorningFold==='function') renderMorningFold();
  try{ if(typeof r1Paint==='function') r1Paint(); }catch(e){}
  if(window.__nl) __nl.changed();
}
/* ---------- National headlines (client-side RSS; these send Access-Control-Allow-Origin: *) ---------- */
const NEWS_FEEDS=[
  {name:'ABC News', url:'https://abcnews.com/abcnews/usheadlines'},
  {name:'NYT', url:'https://rss.nytimes.com/services/xml/rss/nyt/US.xml'},
  {name:'Fox News', url:'https://moxie.foxnews.com/google-publisher/us.xml'},
];
let news=null; try{ news=JSON.parse(LS.getItem('hs:news')||'null'); }catch(e){}
var newsErr=null;   /* v59u-ownbackend */
let newsBusy=false;
let tickerCur=null; try{ tickerCur=hsStationTicker(JSON.parse(LS.getItem('hs:tickerCur')||'null')); }catch(e){}
if(HS_OWN_MUSIC && !hsArtists && tickerCur) tickerCur.loadedAt=0;   /* headlines saved before the artist list reached this device were filtered against nothing: fetch them again */
let tickerBusy=false;
async function loadTicker(force){
  if(!isHttp || tickerBusy) return;
  if(!force && tickerCur && tickerFresh() && Date.now()-(tickerCur.loadedAt||0)<60*1000) return;
  tickerBusy=true; if(state.tab==='news') refreshNewsView();
  try{ await hsArtistsReady; const j=hsStationTicker(await fetchJson('ticker.json')); if(j && (j.local||j.national)){ j.loadedAt=Date.now(); tickerCur=j; try{ LS.setItem('hs:tickerCur', JSON.stringify(j)); }catch(e){} } }
  catch(e){} tickerBusy=false; renderTicker(); if(window.__nl) __nl.changed(); if(state.tab==='news') refreshNewsView(); if(topicNow) topicSoon(); }
async function fetchFeed(f){
  const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),12000);
  try{ let r=null; if(HS_API){ try{ r=await fetch(HS_API+'/feed?url='+encodeURIComponent(f.url),{signal:ctl.signal, cache:'no-cache'}); }catch(e){} if(r && !r.ok) r=null; }   /* v59u-ownbackend: station backend first, the outlet directly if that fails */
    if(!r) r=await fetch(f.url,{signal:ctl.signal, cache:'no-cache'}); if(!r.ok) throw new Error(r.status);
    const x=new DOMParser().parseFromString(await r.text(),'text/xml');
    return [...x.querySelectorAll('item')].map(it=>{ const g=n=>(it.querySelector(n)||{}).textContent||'';
      const dd=g('description'); let desc=''; if(dd){ try{ desc=(new DOMParser().parseFromString(dd,'text/html').body.textContent||''); }catch(e){} } desc=desc.replace(/\s+/g,' ').trim();
      return {title:g('title').replace(/\s+/g,' ').trim(), link:g('link').trim(), at:Date.parse(g('pubDate'))||0, src:f.name, desc}; })
      .filter(i=>i.title && /^https?:/.test(i.link)).sort((a,b)=>b.at-a.at);
  } finally{ clearTimeout(tm); }
}
const newsKey=t=>t.toLowerCase().replace(/[^a-z0-9 ]/g,'').split(' ').filter(w=>w.length>3).slice(0,5).join(' ');
async function fetchNews(force){
  if(newsBusy || !navigator.onLine) return; if(!force && news && Date.now()-news.at<5*60000) return;
  if(!force && newsErr && newsErr.all && Date.now()-newsErr.at<120000) return;   /* v59u-ownbackend: when every source failed, wait 2 min (the News tab re-render used to retry in a tight loop) */
  newsBusy=true; renderNewsMeta();
  try{
    const res=await Promise.allSettled(NEWS_FEEDS.map(fetchFeed));
    const lists=res.map(r=>r.status==='fulfilled'?r.value.filter(i=>Date.now()-i.at<36*3600e3):[]);
    const ok=res.filter(r=>r.status==='fulfilled').length;
    if(ok){ const out=[], seen=new Set(); const idx=lists.map(()=>0);
      // round-robin across outlets so no single source dominates, then newest first
      while(out.length<10 && lists.some((l,i)=>idx[i]<l.length)){
        lists.forEach((l,i)=>{ while(idx[i]<l.length && out.length<10){ const it=l[idx[i]++]; const k=newsKey(it.title); if(seen.has(k)) continue; seen.add(k); out.push(it); break; } }); }
      out.sort((a,b)=>b.at-a.at);
      news={at:Date.now(), items:out, sources:NEWS_FEEDS.filter((f,i)=>res[i].status==='fulfilled').map(f=>f.name)};
      newsErr=null;
      try{ LS.setItem('hs:news', JSON.stringify(news)); }catch(e){}
    }
    const bad=NEWS_FEEDS.filter((f,i)=>res[i].status!=='fulfilled').map(f=>f.name);   /* v59u-ownbackend: say which outlets failed */
    if(!ok) newsErr={at:Date.now(), all:true, bad}; else if(bad.length) newsErr={at:Date.now(), all:false, bad};
  }catch(e){ newsErr={at:Date.now(), all:true, bad:[]}; }
  newsBusy=false; renderNewsChip(); if($('#newsModal').classList.contains('on')) renderNewsList(); refreshNewsView();
}
const ago=t=>{ const m=Math.round((Date.now()-t)/60000); return m<1?'just now':m<60?m+' min ago':Math.round(m/60)+' hr ago'; };
function renderNewsChip(){ $('#newsChipT').textContent = news&&news.items&&news.items.length ? '· '+hm(new Date(news.at)) : ''; }
function renderNewsMeta(){ const m=$('#newsMeta'); if(!m) return;
  m.textContent = newsBusy ? 'Updating…' : (newsErr && newsErr.all) ? ('⚠ Could not reach any news source'+(news?'. Showing headlines from '+hm(new Date(news.at))+' ET.':'.')) : (news ? 'Updated '+hm(new Date(news.at))+' ET · '+(news.sources||[]).join(', ')+(newsErr&&newsErr.bad.length?' · ⚠ '+newsErr.bad.join(', ')+' did not load':'')+' · refreshes every 20 min' : 'Loading…'); }   /* v59u-ownbackend */
function renderNewsList(){ const ol=$('#newsList'); ol.innerHTML=''; renderNewsMeta();
  if(!news || !news.items || !news.items.length){ const li=document.createElement('li'); li.className='hint'; li.style.padding='10px 4px'; li.textContent=navigator.onLine?'No headlines yet.':'Offline: no saved headlines.'; ol.append(li); return; }
  for(const it of news.items){ const a=h('a',{href:it.link, target:'_blank', rel:'noopener'}, h('div',{className:'t'}, it.title), h('div',{className:'s'}, h('b',{}, it.src), ' · ', hsDateChip(it.at)));
    ol.append(h('li',{}, a)); } }
function openNews(){ renderNewsList(); $('#newsModal').classList.add('on'); fetchNews(false); setTimeout(()=>{ const el=$('#newsClose'); if(el&&el.focus) el.focus({preventScroll:true}); },30); }
function closeNews(){ $('#newsModal').classList.remove('on'); $('#newsChip').focus({preventScroll:true}); }
$('#newsChip').onclick=()=>goNews('national'); $('#newsDone').onclick=closeNews; $('#newsRefresh').onclick=()=>fetchNews(true);
$('#newsModal').addEventListener('click',e=>{ if(e.target.id==='newsModal') closeNews(); });
addEventListener('keydown',e=>{ if(e.key==='Escape' && $('#newsModal').classList.contains('on')) closeNews(); });
setInterval(()=>{ if(!document.hidden) fetchNews(false); }, 20*60000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden && (!news || Date.now()-news.at>20*60000)) fetchNews(false); });
renderNewsChip(); fetchNews(false); loadTicker(false);
setInterval(()=>{ if(!document.hidden) loadTicker(false); }, 5*60000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) loadTicker(false); });
// Daily Buzz reads local: stories under a ━━ NATIONAL ━━ divider go in a closed fold (nothing dropped)
function renderBuzzLocal(c, txt){
  const lines=txt.split('\n'); const parts=[]; let cur={name:'', lines:[]};
  for(const l of lines){ const m=l.match(/^\s*━+\s*(.+?)\s*━+\s*$/); if(m){ parts.push(cur); cur={name:m[1].toUpperCase(), lines:[l]}; } else cur.lines.push(l); }
  parts.push(cur);
  for(const p of parts){ const t=p.lines.join('\n'); if(!t.trim()) continue;
    if(p.name==='NATIONAL'){
      const body=p.lines.slice(1).join('\n').trim(); const n=(body.match(/^\s*\d+\)\s/mg)||[]).length;
      const d=document.createElement('details'); d.className='natfold';
      const sm=document.createElement('summary'); sm.textContent='National stories'+(n?' ('+n+')':'')+' · tap to show'; d.append(sm);
      d.addEventListener('toggle',()=>{ sm.textContent='National stories'+(n?' ('+n+')':'')+(d.open?'':' · tap to show'); });
      const inner=document.createElement('div');
      if((p.stories||[]).length && typeof bitCard==='function'){ p.stories.forEach((s,i)=> inner.append(bitCard({sec:'buzz', index:i, total:p.stories.length, title:s.title, lines:s.lines||[], item:null}))); }
      else if(body) richLines(inner, body);
      d.append(inner); c.append(d);
    } else { const div=document.createElement('div'); richLines(div, t.replace(/^\n+|\n+$/g,'')); c.append(div); }
  }
}

/* ---------- News view: Local · National · Gossip ---------- */
function tapHaptic(){ try{ if(navigator.vibrate) navigator.vibrate(12); }catch(e){} }
document.addEventListener('click',e=>{ if(e.target.closest && e.target.closest('#tabs button,#menuBtn,.drow,#drawerClose,#flyBtn,.hrb,button.wkr,#radarBar,.tickbtn,#prevDay,#nextDay,.cdchip,.studiochip,.daychip')) tapHaptic(); },true);
const GOSSIP_FEEDS=[
  {name:'ABC Entertainment', url:'https://abcnews.com/abcnews/entertainmentheadlines'},
  {name:'Fox Entertainment', url:'https://moxie.foxnews.com/google-publisher/entertainment.xml'},
  {name:'ET', url:'https://www.etonline.com/news/rss'},
  {name:'NYT Arts', url:'https://rss.nytimes.com/services/xml/rss/nyt/Arts.xml'},
];
let gossip=null; try{ gossip=JSON.parse(LS.getItem('hs:gossip')||'null'); }catch(e){}
let gossipBusy=false; var gossipErr=0;   /* v59u-ownbackend */
async function fetchGossip(force){
  if(gossipBusy || !navigator.onLine) return; if(!force && gossip && Date.now()-gossip.at<5*60000) return;
  if(!force && gossipErr && Date.now()-gossipErr<120000) return;   /* v59u-ownbackend: back off after a total failure */
  gossipBusy=true;
  try{
    const res=await Promise.allSettled(GOSSIP_FEEDS.map(fetchFeed));
    const lists=res.map(r=>r.status==='fulfilled'?r.value.filter(i=>Date.now()-i.at<48*3600e3):[]);
    if(res.some(r=>r.status==='fulfilled')){ const out=[], seen=new Set(), idx=lists.map(()=>0);
      while(out.length<12 && lists.some((l,i)=>idx[i]<l.length)){
        lists.forEach((l,i)=>{ while(idx[i]<l.length && out.length<12){ const it=l[idx[i]++]; const k=newsKey(it.title); if(seen.has(k)) continue; seen.add(k); out.push(it); break; } }); }
      out.sort((a,b)=>b.at-a.at);
      gossip={at:Date.now(), items:out, sources:GOSSIP_FEEDS.filter((f,i)=>res[i].status==='fulfilled').map(f=>f.name)};
      try{ LS.setItem('hs:gossip', JSON.stringify(gossip)); }catch(e){}
      gossipErr=0;
    } else gossipErr=Date.now();
  }catch(e){ gossipErr=Date.now(); }
  gossipBusy=false; refreshNewsView();
}
setInterval(()=>{ if(!document.hidden && state.tab==='news') fetchGossip(false); }, 20*60000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden && state.tab==='news' && (!gossip || Date.now()-gossip.at>20*60000)) fetchGossip(false); });

/* ================= Daily Buzz: remix a weak local story from localBench, else a curated local ticker pick ================= */
var buzzRemix=lsGet('hs:buzzRemix', {});
function bzDay(){ const d=typeof profileBucket==='function'?profileBucket():etParts().date; buzzRemix[d]=buzzRemix[d]||{}; return buzzRemix[d]; }
function bzSave(){ const dates=[...new Set(Object.keys(buzzRemix).map(k=>k.slice(0,10)))].sort().slice(-14);
  buzzRemix=Object.fromEntries(Object.entries(buzzRemix).filter(([k])=>dates.includes(k.slice(0,10))));
  lsSet('hs:buzzRemix', buzzRemix); }
function buzzParse(txt){
  const parts=[]; let cur=null, prev='';
  const start=name=>{ cur={name:String(name||'').toUpperCase().trim(), stories:[], lines:[]}; parts.push(cur); prev=''; };
  for(const l of String(txt||'').split('\n')){
    const m=l.match(/^\s*━+\s*(.+?)\s*━+\s*$/);
    if(m){ start(m[1].toUpperCase().trim()); cur.lines.push(l); continue; }
    if(!cur) start('');
    cur.lines.push(l);
    const st=l.match(/^\s*\d+\)\s+(.+)$/);
    if(st){ cur.stories.push({title:st[1].replace(/\s*🔊\s*$/u,'').trim(), lines:[]}); prev=l; continue; }
    if(typeof isStoryHead==='function' && isStoryHead(l, prev)){ cur.stories.push({title:l.trim(), lines:[]}); prev=l; continue; }
    if(cur.stories.length && String(l).trim()) cur.stories[cur.stories.length-1].lines.push(l);
    prev=l;
  }
  return parts;
}
function buzzParts(txt){
  const parts={};
  for(const p of buzzParse(txt)){ const k=p.name||''; parts[k]=(parts[k]||[]).concat(p.stories); }
  return parts;
}
function buzzSecLocal(name){ const n=String(name||'').toUpperCase().replace(/\s+/g,' ').trim(); return n==='LOCAL' || n==='LOCAL NEWS' || n==='NORTHERN MICHIGAN' || n==='UP NORTH' || /^LOCAL\b/.test(n); }
function buzzSecClosed(name){ const n=String(name||'').toUpperCase().replace(/\s+/g,' ').trim(); return n==='NATIONAL' || n==='WORLD' || n==='NATION' || n==='INTERNATIONAL'; }
function buzzSecOther(name){ const n=String(name||'').toUpperCase().replace(/\s+/g,' ').trim(); return /^(BITS?|SPORTS|EVENTS|NATIONAL|WORLD|NATION|INTERNATIONAL)\b/.test(n); }
const NM_PLACE=/\b(traverse city|\btc\b|grand traverse|leelanau|benzie|antrim|kalkaska|kingsley|suttons bay|elk rapids|charlevoix|petoskey|cadillac|manistee|interlochen|acme township|garfield township|east bay|old mission|northport|leland|glen arbor|empire|frankfort|beulah|bellaire|mancelona|fife lake|buckley|grawn|chums corner|beitner|boardman|barns park|clinch park|west end|northwestern michigan|northern michigan|northwest michigan|up north|record-eagle|upnorthlive|9\s*&\s*10)\b/i;
function buzzLooksLocal(title, lines){ return NM_PLACE.test(String(title||'')+' '+((lines||[]).join(' '))); }
function buzzSheetText(){ return state.sheet && state.sheet.buzz ? cleanText(state.sheet.buzz.content||'') : ''; }
function buzzBench(){ const b=state.sheet && state.sheet.buzz && state.sheet.buzz.localBench; return Array.isArray(b) ? b.filter(x=>x && (x.id||x.title)) : []; }
function buzzOrigLocals(){
  const parts=buzzParse(buzzSheetText());
  const named=parts.filter(p=>buzzSecLocal(p.name));
  const pool=named.length ? named.flatMap(p=>p.stories.map(s=>({...s, section:p.name||'LOCAL'})))
    : parts.filter(p=>!buzzSecOther(p.name)).flatMap(p=>p.stories.filter(s=>buzzLooksLocal(s.title,s.lines)).map(s=>({...s, section:p.name||''})));
  return pool.map((s,i)=>{
    const it=(typeof storyItem==='function') ? storyItem('buzz', s.title, storyHeads(buzzSheetText()).findIndex(h=>normT(h)===normT(s.title))) : null;
    const id=it&&it.id ? String(it.id) : ('h'+fnv(normT(s.title)||s.title||String(i)));
    return {slot:id, item:it||null, title:s.title, lines:s.lines||[], section:s.section||'LOCAL', orig:true, index:i, total:pool.length};
  });
}
function buzzWords(t){ return new Set(String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(/\s+/).filter(w=>w.length>3)); }
function buzzOverlap(a,b){ const A=buzzWords(a), B=buzzWords(b); if(!A.size||!B.size) return false; return [...A].filter(x=>B.has(x)).length>=3; }
function buzzBlob(s){ return [s&&s.title, s&&s.source, ...((s&&s.lines)||[]), s&&s.body, s&&s.take, s&&s.desc].filter(Boolean).join(' '); }
function buzzTickerLocals(){
  const t=(typeof tickerFresh==='function' && tickerFresh() && tickerCur && tickerCur.local) ? tickerCur.local : null;
  return ((t && t.picks)||[]).filter(p=>p && p.title);
}
function buzzTaken(exceptSlot){
  const titles=[], ids=new Set();
  for(const s of buzzOrigLocals()){ titles.push(buzzBlob(s)); if(s.slot) ids.add(String(s.slot)); if(s.item&&s.item.id) ids.add(String(s.item.id)); }
  const day=bzDay();
  for(const [slot,st] of Object.entries(day)){
    if(!st || !st.id || slot===exceptSlot) continue;
    ids.add(String(st.id));
    titles.push(buzzBlob(st));
  }
  return {ids, titles};
}
function buzzIsTaken(it, taken){
  const id=it&&it.id!=null ? String(it.id) : '';
  if(id && taken.ids.has(id)) return true;
  const blob=buzzBlob(it);
  return taken.titles.some(t=>buzzOverlap(t, blob));
}
function buzzFormatItem(it){
  if(!it) return '';
  const lines=[];
  if(it.body) lines.push(String(it.body).trim());
  const take=it.take && !/➜\s*TAKE/i.test(lines.join('\n')) ? '➜ TAKE: '+String(it.take).replace(/^\s*➜\s*TAKE:\s*/i,'') : '';
  const bait=it.bait && !/➜\s*BAIT/i.test(lines.join('\n')) ? '➜ BAIT: '+String(it.bait).replace(/^\s*➜\s*BAIT:\s*/i,'') : '';
  if(take) lines.push(take); if(bait) lines.push(bait);
  return lines.filter(Boolean).join('\n').trim();
}
function buzzResolve(slot, orig){
  const st=bzDay()[slot];
  if(!st || !st.id) return Object.assign({}, orig, {kind:'sheet', id:orig.item&&orig.item.id, recap:orig.item&&orig.item.recap});
  if(st.kind==='bench'){
    const live=buzzBench().find(x=>String(x.id)===String(st.id));
    const it=live||st;
    return {kind:'bench', id:it.id, title:it.title, lines:(it.lines||[]), body:it.body, take:it.take, bait:it.bait, source:it.source, recap:it.recap, link:it.link||it.url||it.article_url, article_url:it.article_url, article_title:it.article_title||'', jokes:it.jokes, slot};
  }
  return {kind:st.kind||'ticker', id:st.id, title:st.title, source:st.source, link:st.link||st.url||st.article_url, recap:st.recap||'', desc:st.desc||'', article_url:st.article_url, article_title:st.article_title||'', jokes:st.jokes, slot};
}
function buzzNext(slot, orig){
  if(window.__hsEmptyBuzzBackups) return null;
  const taken=buzzTaken(slot);
  const seen=new Set(((bzDay()[slot]||{}).seen)||[]);
  const tryList=(list, kind, wrap)=>{
    const fresh=list.filter(it=>!buzzIsTaken(it, taken) && !seen.has(String(it.id)));
    const all=list.filter(it=>!buzzIsTaken(it, taken));
    const pick=(wrap?fresh.concat(all.filter(it=>!fresh.includes(it))):fresh)[0];
    return pick ? {it:pick, kind} : null;
  };
  return tryList(buzzBench(), 'bench', false) || tryList(buzzTickerLocals(), 'ticker', false);
}
function buzzRemixTo(slot, orig, pick){
  const prev=bzDay()[slot]||{seen:[]};
  const seen=[...new Set([...(prev.seen||[]), String(pick.it.id)])];
  const it=pick.it;
  const st={id:String(it.id), kind:pick.kind, title:it.title||'', source:it.source||'', link:it.link||it.url||it.article_url||'', recap:it.recap||'', desc:it.desc||'', body:it.body||'', take:it.take||'', bait:it.bait||'', article_url:it.article_url, article_title:it.article_title||'', jokes:it.jokes, seen};
  bzDay()[slot]=st; bzSave();
  rerender();
  toast('🔀 Remixed: '+tcase(it.title||'story'), ()=>buzzRemixBack(slot));
}
function buzzRemixNext(slot, orig){
  const pick=buzzNext(slot, orig);
  if(!pick){ toast('No backups left'); return false; }
  buzzRemixTo(slot, orig, pick); return true;
}
/* new layout: compare headlines only. buzzNext compares whole stories, and any two local stories share words like Traverse and Michigan, so it runs out while good backups are left. */
function buzzSwapNext(slot, orig){
  const day=bzDay(), seen=new Set((day[slot]||{}).seen||[]), used=[...buzzOrigLocals().map(s=>s.title), ...Object.entries(day).filter(([k,st])=>k!==slot && st && st.id).map(([k,st])=>st.title)];
  const fits=(list,kind)=>list.filter(it=>it.id!=null && !used.some(t=>normT(t)===normT(it.title) || buzzOverlap(t, it.title))).map(it=>({it,kind}));
  const all=[...fits(buzzBench(),'bench'), ...fits(buzzTickerLocals(),'ticker')], cur=String((day[slot]||{}).id||'');
  const pick=all.find(p=>!seen.has(String(p.it.id))) || all.find(p=>String(p.it.id)!==cur);
  if(!pick){ toast('No other local stories loaded right now'); return; }
  if(seen.has(String(pick.it.id))) day[slot].seen=[];   // been through them all: start over
  buzzRemixTo(slot, orig, pick);
}
function buzzRemixBack(slot){ const d=bzDay(); delete d[slot]; bzSave(); rerender(); }
function buzzAirKey(shown){ return shown&&shown.id ? 'it:'+shown.id : 'h:buzz:'+fnv(normT(shown&&shown.title||'')); }
function buzzAirBody(shown){
  if(shown.kind==='ticker') return [shown.title, shown.source?('Source: '+shown.source):'', shown.link||''].filter(Boolean).join('\n');
  if(shown.kind==='bench') return buzzFormatItem(shown) || String(shown.title||'');
  return (shown.lines||[]).join('\n') || String(shown.title||'');
}
function buzzCard(orig){
  const shown=buzzResolve(orig.slot, orig);
  const remixed=shown.kind && shown.kind!=='sheet';
  const card=h('article',{className:'buzzcard'+(remixed?' remixed':''), 'data-buzz-slot':orig.slot, 'data-buzz-kind':shown.kind||'sheet'});
  const top=h('div',{className:'buzztop rxbar'});
  top.append(h('button',{className:'rxbtn', type:'button', title:'Swap this local story for a backup', on:{click:()=>{ tapHaptic(); if(!buzzRemixNext(orig.slot, orig) && !remixed){ /* toast already */ } }}}, '🔀 Remix'));
  if(remixed) top.append(h('button',{className:'rxback', type:'button', on:{click:()=>{ tapHaptic(); buzzRemixBack(orig.slot); }}}, '↩ Back to original'));
  const info=remixed ? (shown.kind==='ticker'?'Ticker backup':'Bench backup') : 'Local';
  top.append(h('span',{className:'rxinfo', 'data-buzz-info':'1'}, info));
  card.append(top);
  const head=h('div',{className:'headline buzzhd'}, tcase(shown.title||orig.title||''));
  card.append(head);
  const it=shown.kind==='sheet' ? (orig.item||null) : shown;
  let rawBody=shown.kind==='ticker' ? (shown.desc||shown.recap||'') : (shown.kind==='bench' ? buzzFormatItem(shown) : (orig.lines||[]).join('\n'));
  const bodyTxt=typeof stripJokeLines==='function' ? stripJokeLines(rawBody) : rawBody;
  if(shown.kind==='ticker'){
    const src=h('div',{className:'buzzsrc'});
    if(shown.source) src.append(h('b',{}, shown.source));
    card.append(src);
    if(bodyTxt) card.append(h('div',{className:'buzzbody'}, bodyTxt));
    else card.append(h('p',{className:'buzznote'}, 'From the local ticker · no extra write-up on this backup.'));
  } else {
    if(bodyTxt){ const body=h('div',{className:'buzzbody'}); richLines(body, bodyTxt); card.append(body); }
    if(shown.source) card.append(h('div',{className:'buzzsrc'}, h('b',{}, shown.source)));
  }
  if(typeof appendArticleAndJokes==='function'){
    const merged=Object.assign({}, it||{}, (it && it.article_url==null && shown.link) ? {article_url:shown.link, article_title:(it&&it.article_title)||shown.article_title||''} : {});
    appendArticleAndJokes(card, {sec:'buzz', item:(typeof hasArticleField==='function'&&hasArticleField(it))?it:merged, title:shown.title||orig.title, lines:orig.lines||[], text:rawBody, index:orig.index||0, total:orig.total||1, card:(state.sheet||{}).buzz});
  }
  const airId=buzzAirKey(shown.kind==='sheet'?{id:orig.item&&orig.item.id, title:orig.title}:shown);
  if(shown.kind==='sheet' && orig.item && orig.item.id) (window.__airUsed||(window.__airUsed=new Set())).add(orig.item.id);
  if(shown.id) (window.__airUsed||(window.__airUsed=new Set())).add(shown.id);
  const airBody=shown.kind==='sheet' ? bodyTxt : buzzAirBody(shown);
  card.append(h('div',{className:'airsec'}, airBtn(airId, tcase(shown.title||orig.title||''), 'buzz', true, airBody)));
  if(typeof storyKeepBar==='function'){
    const keepIt={title:shown.title||orig.title, link:shown.link||(it&&(it.article_url||it.link))||'', desc:bodyTxt, recap:bodyTxt, src:shown.source||'', article_url:(it&&it.article_url)||shown.link||''};
    const id=storyKeepId(keepIt);
    card.setAttribute('data-keep-id', id);
    if(storyPinned(id)) card.classList.add('pinned');
    const sav=storySavedRec(id); if(sav && sav.appearOn===(typeof etParts==='function'&&etParts().date)){ card.classList.add('fromsave'); keepIt.savedFrom=sav.fromDate; }
    card.append(storyKeepBar(keepIt, 'buzz', ''));
    try{ if(id && typeof flagIs==='function' && flagIs(id)) card.classList.add('flagged'); }catch(e){}
  }
  if(typeof attachStoryAudio==='function') attachStoryAudio(card, Object.assign({}, it||{}, {title:shown.title||orig.title, lines:orig.lines||[], desc:bodyTxt, recap:bodyTxt, article_url:(it&&it.article_url)||shown.link||'', clipId:(it&&(it.clipId||it.clip_id))||shown.clipId||(orig.item&&orig.item.clipId)}));   // v59p-audiobadge
  return card;
}

function storyKeepInject(c, sec, col){
  if(!c || typeof storyKeepBar!=='function') return;
  try{ storyPruneStalePins(); }catch(e){}
  const p=storyKeepProf(); const today=(typeof etParts==='function'?etParts().date:'');
  const shown=new Set([...c.querySelectorAll('[data-keep-id]')].map(el=>el.getAttribute('data-keep-id')));
  const extras=[];
  for(const rec of Object.values((storyKeep.pins[p]||{}))){
    if((rec.sec||'')!==sec) continue; if(col && rec.col && rec.col!==col) continue;
    if(storyPinStale(rec)) continue;
    const it=Object.assign({}, rec.snap||{}, {pinned:true, title:(rec.snap||{}).title||'Pinned story', _keepId:rec.id});
    if(shown.has(rec.id) || storyKeepIdsOf(it).some(id=>shown.has(id))) continue;
    extras.push({it, pinned:true, got:!!b59IsGot(it)}); shown.add(rec.id); storyKeepIdsOf(it).forEach(id=>shown.add(id));
  }
  for(const rec of Object.values((storyKeep.saves[p]||{}))){
    if((rec.sec||'')!==sec || rec.appearOn!==today) continue;
    if(col && rec.col && rec.col!==col) continue;
    if(shown.has(rec.id)) continue;
    extras.push({it:Object.assign({}, rec.snap||{}, {savedFrom:rec.fromDate, title:(rec.snap||{}).title||'Saved story'}), pinned:false});
    shown.add(rec.id);
  }
  if(!extras.length) return;
  const box=h('div',{className:'keepbox'});
  const live=extras.filter(x=>!x.got), sunk=extras.filter(x=>x.got);
  for(const x of live.concat(sunk)){
    const card=h('article',{className:'buzzcard '+(x.pinned?'pinned':'fromsave')+(x.got?' b59gotit':''), 'data-keep-id':x.it._keepId||storyKeepId(x.it)});
    card.append(h('div',{className:'headline buzzhd'}, tcase(x.it.title||'')));
    if(x.it.desc||x.it.recap){ const body=h('div',{className:'buzzbody'}); richLines(body, x.it.desc||x.it.recap); card.append(body); }
    if(typeof attachStoryAudio==='function') attachStoryAudio(card, x.it);   // v59p-audiobadge
    card.append(storyKeepBar(x.it, sec, col||''));
    box.append(card);
  }
  if(sunk.length && !live.length) c.append(box); else c.insertBefore(box, c.firstChild);
}
function renderBuzzLocal(c, txt){ renderBuzz(c, txt); if(typeof storyKeepInject==='function') storyKeepInject(c,'buzz',''); }
function renderBuzz(c, txt){
  const parts=buzzParse(txt);
  const locals=buzzOrigLocals();
  const byTitle=new Map(locals.map(s=>[normT(s.title), s]));
  const used=new Set();
  const renderPart=(p)=>{
    if(buzzSecLocal(p.name) || (!p.name && locals.some(s=>!s.section))){
      if(p.name) c.append(h('div',{className:'subhead'}, '━━ '+p.name+' ━━'));
      const list=(p.stories&&p.stories.length)?p.stories: [];
      for(const s of list){
        const orig=byTitle.get(normT(s.title)) || locals.find(x=>!used.has(x.slot) && buzzOverlap(x.title,s.title));
        if(orig && !used.has(orig.slot)){ used.add(orig.slot); c.append(buzzCard(orig)); }
        else {
          const fallback={slot:'h'+fnv(normT(s.title)||s.title), item:null, title:s.title, lines:s.lines||[], section:p.name||'LOCAL', orig:true};
          c.append(buzzCard(fallback));
        }
      }
      // any named-local orig that didn't appear in this part (shouldn't happen)
      return;
    }
    const t=p.lines.join('\n'); if(!t.trim()) return;
    if(buzzSecClosed(p.name)){
      const body=p.lines[0] && /^\s*━+/.test(p.lines[0]) ? p.lines.slice(1).join('\n').trim() : t.trim();
      const n=(p.stories||[]).length;
      const d=document.createElement('details'); d.className='natfold';
      const sm=document.createElement('summary'); sm.textContent='National stories'+(n?' ('+n+')':'')+' · tap to show'; d.append(sm);
      d.addEventListener('toggle',()=>{ sm.textContent='National stories'+(n?' ('+n+')':'')+(d.open?'':' · tap to show'); });
      const inner=document.createElement('div'); if(body) richLines(inner, body); d.append(inner); c.append(d);
    } else {
      const div=document.createElement('div'); richLines(div, t.replace(/^\n+|\n+$/g,'')); c.append(div);
    }
  };
  if(!parts.length){ richLines(c, txt); return; }
  // If there is no LOCAL divider, render unmatched local-looking stories as cards in place
  const hasLocal=parts.some(p=>buzzSecLocal(p.name));
  if(!hasLocal){
    for(const p of parts){
      if(buzzSecOther(p.name) || buzzSecClosed(p.name)){ renderPart(p); continue; }
      const buf=[];
      const flush=()=>{ if(!buf.length) return; const div=document.createElement('div'); richLines(div, buf.join('\n')); c.append(div); buf.length=0; };
      // walk original lines, swap local stories for cards
      let i=0; const lines=p.lines;
      while(i<lines.length){
        const l=lines[i];
        const st=l.match(/^\s*\d+\)\s+(.+)$/);
        const head=st ? st[1].replace(/\s*🔊\s*$/u,'').trim() : ((i===0 || !String(lines[i-1]).trim()) && isStoryHead(l, i?lines[i-1]:'') ? l.trim() : '');
        const orig=head ? byTitle.get(normT(head)) : null;
        if(orig){ flush(); let j=i+1; while(j<lines.length && String(lines[j]).trim() && !isStoryHead(lines[j], lines[j-1]) && !/^\s*\d+\)\s/.test(lines[j]) && !/^\s*━+/.test(lines[j])) j++;
          used.add(orig.slot); c.append(buzzCard(orig)); i=j; continue; }
        buf.push(l); i++;
      }
      flush();
    }
    return;
  }
  for(const p of parts) renderPart(p);
}

const tcase=t=> t===t.toUpperCase() && /[A-Z]/.test(t) ? t.toLowerCase().replace(/(^|[\s(“"'/-])([a-z])/g,(a,b,c)=>b+c.toUpperCase()).replace(/\b(Atc|Faa|Gta|Spacex|Apec|Irgc|Nfl|Nba|Nhl|Mlb|Ncaa|Msu|Um|Tv|Us|U\.s\.)\b/g,w=>({Spacex:'SpaceX',Atc:'ATC',Faa:'FAA',Gta:'GTA',Apec:'APEC',Irgc:'IRGC',Nfl:'NFL',Nba:'NBA',Nhl:'NHL',Mlb:'MLB',Ncaa:'NCAA',Msu:'MSU',Um:'UM',Tv:'TV',Us:'US','U.s.':'U.S.'})[w]||w) : t;
const NCOLS=[
  {id:'music', icon:'🎵', label:'Music', full:'Music & Nostalgia', cls:'nc-music'},
  {id:'local', icon:'📍', label:'Local', cls:'nc-local'},
  {id:'national', icon:'🇺🇸', label:'National', cls:'nc-national'},
  {id:'gossip', icon:'✨', label:'Gossip', full:'Gossip & Entertainment', cls:'nc-gossip'},
];
let newsCol=LS.getItem('hs:newsCol')||'local';
function tickerFresh(){ const t=tickerCur; if(!t||!(t.local||t.national)) return false;
  const ms=t.updatedMs||Date.parse(t.updated||0)||0; return ms && (Date.now()-ms)<18*3600e3; }
function tickerPicks(scope){ if(!tickerFresh()||!tickerCur||!tickerCur[scope]) return [];
  return (tickerCur[scope].picks||[]).filter(it=>{ const ms=it.atMs||Date.parse(it.at||0)||0; return !ms || nowDate().getTime()-ms<=HS_MAX_DAYS*864e5; })
    .map(it=>{ const ms=it.atMs||Date.parse(it.at||0)||0; const w=ms?hsPubWhen(ms):null; return {tag:it.tag||(scope==='local'?'LOCAL':'NATIONAL'), text:it.title+(w&&w.old?' ('+w.t+')':''), section:'news', newsCol:scope, tid:it.id, link:it.link, source:it.source}; }); }
function curNews(scope){ if(!tickerFresh()||!tickerCur||!tickerCur[scope]) return null;
  const as=(arr,pick)=>(arr||[]).map(it=>({title:it.title, src:it.source, sources:it.sources, votes:it.votes, at:it.atMs||Date.parse(it.at||0)||0, link:it.link, desc:it.desc, live:true, pick:!!pick, why:it.why, tid:it.id, tag:it.tag, hot:!!it.hot, pin:it.pin||'', tags:it.tags||[], artists:it.artists||[], top:!!it.top, boost:it.boost||0}));
  return {picks:as(tickerCur[scope].picks,true), more:as(tickerCur[scope].more,false), updated:tickerCur.updatedMs||Date.parse(tickerCur.updated||0)||0}; }
function newsData(){
  const buzz=state.sheet && state.sheet.buzz ? cleanText(state.sheet.buzz.content||'') : '';
  const P=buzzParts(buzz);
  const sheetSrc=state.date ? 'Sheet · '+nice(state.date) : 'Sheet';
  const asSheet=(arr,tag)=>(arr||[]).map(s=>({title:tcase(s.title), src:tag||'Daily Buzz', sub:sheetSrc, lines:s.lines}));
  const words=t=>new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w=>w.length>4));
  const overlap=(a,b)=>{ const A=words(a), B=words(b); if(!A.size||!B.size) return false; const n=[...A].filter(x=>B.has(x)).length; return n>=3; };
  const taken=list=>title=>{ const t=title||''; return list.some(s=>overlap(t,s.title)); };
  const locCur=curNews('local'), natCur=curNews('national');
  const local=[];
  if(locCur){ if(locCur.picks.length) local.push({head:'Show picks', items:locCur.picks}); if(locCur.more.length) local.push({head:'More headlines', items:locCur.more}); }
  const sheetLoc=asSheet(P.LOCAL);
  const haveLoc=(locCur?locCur.picks.concat(locCur.more):[]).concat(sheetLoc);
  const leftoverLoc=locCur?sheetLoc.filter(s=>!taken(locCur.picks.concat(locCur.more))(s.title)):sheetLoc;
  if(leftoverLoc.length) local.push({head:"On today's sheet", items:leftoverLoc});
  if(P.SPORTS && P.SPORTS.length) local.push({head:'Sports', items:asSheet(P.SPORTS,'Sports')});
  const natSheet=asSheet(P.NATIONAL);
  const national=[];
  if(natCur){ if(natCur.picks.length) national.push({head:'Show picks', items:natCur.picks}); if(natCur.more.length) national.push({head:'More headlines', items:natCur.more}); }
  const leftoverNat=natCur?natSheet.filter(s=>!taken(natCur.picks.concat(natCur.more))(s.title)):natSheet;
  if(leftoverNat.length) national.push({head:"On today's sheet", items:leftoverNat});
  if(!natCur){
    const sheetW=natSheet.map(s=>words(s.title+' '+(s.lines||[]).join(' ')));
    const live=(news&&news.items||[]).filter(it=>{ const w=[...words(it.title)]; return !sheetW.some(S=>w.filter(x=>S.has(x)).length>=3); });
    national.push({head:'Live headlines', items:live.map(it=>({...it, live:true}))});
  }
  const gos=[{head:'Live entertainment', items:(gossip&&gossip.items||[]).map(it=>({...it, live:true}))}];
  const bits=asSheet(P.BITS||P.BIT,'Bits');
  if(bits.length) gos.push({head:'Sheet bits', items:bits});
  const musCur=curNews('music'); const music=[]; const tourNews={};
  if(musCur){ const np=musCur.picks.length; const all=hsDedupeMusic(musCur.picks.concat(musCur.more).filter(x=>!x.at || nowDate().getTime()-x.at<=HS_MAX_DAYS*864e5));
    const touring=new Set(((hsTours&&hsTours.artists)||[]).filter(a=>(a.next||[]).some(x=>x.date>=etParts().date)).map(a=>a.name.toLowerCase()));
    const keep=[]; all.forEach((x,i)=>{ const a=hsArtistOf(x); if(a && touring.has(a) && hsBucket(x.title)==='tour'){ if(!tourNews[a] || (x.at||0)>(tourNews[a].at||0)) tourNews[a]=x; } else keep.push(Object.assign(x,{_wasPick:i<np && x.pick})); });
    const P=keep.filter(x=>x.pick), M=keep.filter(x=>!x.pick);
    if(P.length) music.push({head:'Music & nostalgia', items:P}); if(M.length) music.push({head:'More music news', items:M}); }
  music.tourNews=tourNews;
  return {local, national, gossip:gos, music};
}
const ncount=g=>g.reduce((n,x)=>n+x.items.length,0);
/* The feed's blurb, minus station boilerplate, or '' when it only repeats the headline and source */
function newsDesc(it){ const d=b59CleanDesc(it.desc).trim(), nd=normT(d), nt=normT(it.title); return nt && nd.startsWith(nt) && nd.slice(nt.length).split(' ').filter(Boolean).length<=6 ? '' : d; }
function newsCard(it, col){
  const card=h('article',{className:'ncard b59has'+(it.pick?' pick':'')+(it.pinned?' pinned':'')+(it.savedFrom?' fromsave':'')+(it._brick?' b59brick':'')+(it.hot?' b59hot':'')}); if(it.tid) card.dataset.tid=it.tid;
  if(typeof storyKeepId==='function') card.setAttribute('data-keep-id', storyKeepId(it));
  const body=h('div',{className:'nbody', hidden:true});
  const pw=(it.live||it.at)?hsPubWhen(it.at):null; if(pw&&pw.old) card.classList.add('isold');
  const srcLine=(it.votes>1?it.src+' · '+it.votes+' sources':it.src)||'';
  const btn=h('div',{className:'nhd', role:'button', tabIndex:0, 'aria-expanded':'false'},
    h('span',{className:'tt'}, it.title, it.pick?h('span',{className:'npill'},'Show pick'):null),
    h('span',{className:'sr'}, h('b',{}, srcLine), pw?h('span',{}, ' · ', h('span',{className:'ndate '+pw.cls, title:pw.full}, pw.t)):(it.sub?h('span',{}, '· '+it.sub):null), it.collapsed?h('span',{className:'ncoll'}, '· +'+it.collapsed+' similar'):null, it.live? h('span',{className:'live'}, '● live') : null, b59Chips(it)));
  btn.onclick=()=>{ tapHaptic(); const o=body.hidden; if(o){ try{ b59LogAct(it,'news',col||'','tap',true); }catch(e){} } body.hidden=!o; card.classList.toggle('open',o); btn.setAttribute('aria-expanded',String(o)); };
  btn.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); btn.click(); } });
  const desc=newsDesc(it); let sum=null; if(desc){ sum=b59Summary(desc); }
  if(it.lines && it.lines.length){ const c=h('div',{className:'content'}); richLines(c, typeof stripJokeLines==='function'?stripJokeLines(it.lines.join('\n')):it.lines.join('\n')); body.append(c); }
  else if(!it.desc && !it.link) body.append(h('div',{className:'nempty'}, 'Bit from today\'s sheet.'));
  const nrow=h('div',{className:'nclip sclipslot'}); nrow.append((()=>{ const si=storyItemAny(it.title); return airBtn(si?'it:'+si.id:'n:'+fnv(it.title), it.title, si?si.sec:'news', true, (it.lines||[]).join('\n')||it.desc||''); })());   // v59p-audiobadge
  card.append(b59Side(it), btn); if(sum) card.append(sum); card.append(nrow, body);
  if(typeof attachStoryAudio==='function') attachStoryAudio(card, it);
  if(typeof appendArticleAndJokes==='function'){
    const newsIt=Object.assign({}, it, it.article_url==null && it.link ? {article_url:it.link, article_title:it.article_title||it.title||''} : {});
    appendArticleAndJokes(card, {sec:'news', item:it.article_url!=null?it:newsIt, title:it.title, text:(it.desc||'')+'\n'+(it.lines||[]).join('\n'), index:0, total:1});
  }
  if(typeof storyKeepBar==='function') card.append(storyKeepBar(it, 'news', col||it.col||''));
  try{ const fid=typeof storyKeepId==='function'?storyKeepId(it):''; if(fid && typeof flagIs==='function' && flagIs(fid)) card.classList.add('flagged'); }catch(e){}
  return card;
}
function renderNewsView(view){
  const data=newsData();
  const live=[news&&news.at, gossip&&gossip.at, tickerFresh()?tickerCur.updatedMs:0].filter(Boolean);
  const meta=(newsBusy||gossipBusy||tickerBusy)?'Updating…':(tickerFresh()?'Curated · updated '+hm(new Date(tickerCur.updatedMs))+' ET · last 24 hours':(live.length?'Live · updated '+hm(new Date(Math.max(...live)))+' ET':(!navigator.onLine?'Offline · sheet only':((typeof newsErr!=='undefined'&&newsErr&&newsErr.all)?'⚠ News sources did not answer · showing the sheet only':'Loading headlines…'))));   /* v59u-ownbackend */
  const ref=h('button',{className:'nvref', type:'button', 'aria-label':'Refresh headlines'}, '↻ Refresh');
  ref.onclick=()=>{ loadTicker(true); fetchNews(true); fetchGossip(true); };
  const lgb=h('button',{className:'nvref b59lgb', type:'button', 'aria-label':'What the story icons mean', title:'Icon legend'}, 'ⓘ Icons');
  lgb.onclick=()=>{ const ex=document.getElementById('b59Legend'); if(ex){ ex.remove(); try{ LS.setItem('hs:legend','0'); }catch(e){} } else { try{ LS.setItem('hs:legend','1'); }catch(e){} const m=document.getElementById('nvMeta'); if(m) m.after(b59Legend()); } };
  view.append(h('h2',{className:'nvh'}, '📰 News', lgb, ref), h('div',{className:'nvmeta', id:'nvMeta'}, meta));
  if(LS.getItem('hs:legend')==='1') view.append(b59Legend());
  if(typeof renderNewsSuggest==='function') renderNewsSuggest(view);
  const colsA=NCOLS.filter(c=>c.id!=='music' || ncount(data.music||[])>0 || b59ConcertCount()>0); const nItems={}; colsA.forEach(c=>{ nItems[c.id]=newsItemsWithKeep(c.id, data[c.id]||[]); 
    const shown=Object.keys(nItems).filter(k=>k!==c.id).flatMap(k=>nItems[k]);   // a story sits in one column only: the first that has it, unless AJ pinned or saved it here
    nItems[c.id]=nItems[c.id].filter(it=>it.pinned || it.savedFrom || !shown.some(o=>sameItem(o,it))); });
  const topMusic=((data.music||[]).reduce((a,g)=>a.concat(g.items),[])).filter(x=>x.top||x.hot).length;
  if(topMusic && LS.getItem('hs:newsColPick')!==etParts().date+'|'+b59Prof()) newsCol='music';
  if(!colsA.some(c=>c.id===newsCol)) newsCol='local';
  if(topMusic){ const mb=b59MusicBanner(topMusic); if(mb) view.append(mb); }
  const seg=h('div',{className:'nseg', role:'tablist', 'aria-label':'News columns', style:'--ncn:'+colsA.length});
  const cols=h('div',{className:'ncols', id:'nCols', style:'--ncn:'+colsA.length});
  colsA.forEach((c,i)=>{
    const groups=data[c.id]||[]; const n=nItems[c.id].length;
    const b=h('button',{className:'nsb '+c.cls, type:'button', role:'tab', id:'nsb-'+c.id, 'aria-controls':'ncol-'+c.id, 'aria-selected':String(newsCol===c.id)},
      h('span',{className:'ic','aria-hidden':'true'}, c.icon), h('span',{className:'lb'}, c.label), h('span',{className:'ct'}, String(n)));
    b.onclick=()=>{ tapHaptic(); showNewsCol(c.id, true); };
    seg.append(b);
    const col=h('section',{className:'ncol '+c.cls, id:'ncol-'+c.id, role:'tabpanel', 'aria-labelledby':'nsb-'+c.id},
      h('div',{className:'nch'}, h('span',{className:'ic','aria-hidden':'true'}, c.icon), h('span',{className:'nl'}, c.full||c.label), h('span',{className:'ct'}, String(n))));
    if(c.id==='music'){ try{ const td=hsTourDatesCard((data.music||{}).tourNews); if(td) col.append(td); }catch(e){ console.warn('tour dates card', e); } try{ const cc=b59ConcertsCard(); if(cc) col.append(cc); }catch(e){ console.warn('concerts card', e); } }
    let shown=0; const extra=[];
    const keepItems=nItems[c.id];
    if(keepItems){
      const head=h('div',{className:'nsub'}, 'Headlines');
      keepItems.forEach((it,k)=>{ const card=newsCard(it, c.id); if(c.id==='local' && shown===0) card.classList.add('lead');
        if(k>=40){ card.hidden=true; extra.push(card); }
        if(k===0) col.append(head); col.append(card); shown++; });
    } else {
    for(const g of groups){ if(!g.items.length) continue; const head=h('div',{className:'nsub'}, g.head);
      const fold=g.head==='More headlines';
      g.items.forEach((it,k)=>{ const card=newsCard(it, c.id); if(c.id==='local' && shown===0) card.classList.add('lead');
        if(fold && k>=12){ card.hidden=true; extra.push(card); }
        if(k===0) col.append(head); col.append(card); shown++; }); }
    }
    if(extra.length){ const more=h('button',{className:'nmore', type:'button'}, 'More headlines ('+extra.length+')');
      more.onclick=()=>{ tapHaptic(); extra.forEach(x=>x.hidden=false); more.remove(); }; col.append(more); }
    try{ col.append(b59MoreBox(c.id, null, c.id==='gossip'?'celebrity news':c.id==='music'?'music news':c.id+' headlines')); }catch(e){ console.warn('more', e); }
    /* v59m: Got it items stay in the column, grayed and at the bottom */
    if(!n) col.append(h('div',{className:'nempty'}, c.id==='local' ? (navigator.onLine?'No local headlines yet.':'Offline: no local headlines saved.') : (navigator.onLine ? 'Loading…' : 'Offline: nothing saved yet.')));
    cols.append(col);
  });
  let trk=null; try{ trk=hsTourTracker(); }catch(e){ console.warn('tour tracker', e); }
  if(trk) view.append(trk);
  view.append(seg, cols);
  const tb=$('#tabsBar'); if(tb) document.documentElement.style.setProperty('--tabsH', tb.offsetHeight+'px');
  let t=null;
  cols.addEventListener('scroll',()=>{ clearTimeout(t); t=setTimeout(()=>{ if(!cols.clientWidth || getComputedStyle(cols).display==='grid') return;
    const i=Math.round(cols.scrollLeft/(cols.clientWidth+14)); const id=(colsA[i]||colsA[0]).id; if(id!==newsCol) setNewsCol(id,true); },80); },{passive:true});
  requestAnimationFrame(()=>showNewsCol(newsCol,false));
  fetchNews(false); fetchGossip(false);
}
function setNewsCol(id,user){ newsCol=id; LS.setItem('hs:newsCol',id); if(user){ try{ LS.setItem('hs:newsColPick', etParts().date+'|'+b59Prof()); }catch(e){} } document.querySelectorAll('.nsb').forEach(b=>b.setAttribute('aria-selected',String(b.id==='nsb-'+id))); document.querySelectorAll('.ncol').forEach(c=>c.classList.toggle('active', c.id==='ncol-'+id)); }
function showNewsCol(id, smooth){
  setNewsCol(id, !!smooth); const cols=$('#nCols'), col=$('#ncol-'+id); if(!cols||!col) return;
  const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const beh=smooth && !reduce ? 'smooth' : 'auto';
  if(getComputedStyle(cols).display==='grid'){ if(smooth) col.scrollIntoView({behavior:beh, block:'start'}); return; }
  const prev=cols.style.scrollBehavior; if(!smooth) cols.style.scrollBehavior='auto';
  cols.scrollTo({left:col.offsetLeft-cols.offsetLeft, behavior:beh}); if(!smooth) cols.style.scrollBehavior=prev;
  if(smooth){
    const hook=col.querySelector('.nch, .ncard, .b59conc')||col;
    const topN=(typeof stickyH==='function'?stickyH():0)+8;
    const r=hook.getBoundingClientRect();
    if(r.top<topN || r.top>innerHeight*0.42) hook.scrollIntoView({behavior:beh, block:'start', inline:'nearest'});
  }
}
function refreshNewsView(){
  if(window.__nl) __nl.changed();
  if(state.tab!=='news') return; const m=$('#nvMeta');
  if(tickerBusy||newsBusy||gossipBusy){ if(m) m.textContent='Updating…'; }
  const open=document.querySelector('.ncard.open'); if(open){ if(m && !tickerBusy) m.textContent=(tickerFresh()?'Curated · updated '+hm(new Date(tickerCur.updatedMs))+' ET · last 24 hours':'Live · updated '+hm(new Date())+' ET'); return; }
  if(tickerBusy && !tickerFresh()) return; // first paint waits for ticker.json so Local isn't stuck on the sheet
  const y=scrollY; renderView(); window.scrollTo({top:y});
}
function goNews(col){ state.tab='news'; LS.setItem('hs:tab','news'); newsCol=col; LS.setItem('hs:newsCol',col); renderTabs(); renderView(); if(window.__nl) __nl.asked('news');
  const v=$('#view'); if(v) window.scrollTo({top:Math.max(0, v.getBoundingClientRect().top+scrollY-(typeof stickyH==='function'?stickyH():0)-8), behavior:'smooth'}); }
function renderView(){ if(window.__nl) __nl.before(); renderViewCore(); try{ hsOneOnAir(document.getElementById('view')||document); }catch(e){}   /* v59p-oneonair */ try{ b59Post($('#view')); document.querySelectorAll('.ncol').forEach(c=>c.classList.toggle('active', c.id==='ncol-'+newsCol)); }catch(e){ console.warn('b59 post', e); } try{ if(typeof renderAjNotes==='function') renderAjNotes(); if(typeof ajNotePaint==='function') ajNotePaint($('#view')); }catch(e){} try{ if(typeof renderWeekCal==='function') renderWeekCal(); }catch(e){} try{ if(typeof renderGvClock==='function') renderGvClock(); }catch(e){} if(window.__nl) __nl.after(); }
function renderViewCore(){
  if(typeof calTabAlias==='function' && state && state.tab) state.tab=calTabAlias(state.tab);   /* v59p-calidedupe */
  const view=$('#view'); view.innerHTML=''; view.classList.toggle('newsmode', state.tab==='news');
  if(state.tab==='gvclock'){ renderGvClockView(view); return; }   /* +gvclock */
  if(state.tab==='news'){ const fbb=fbBanner(); if(fbb) view.append(fbb); renderNewsView(view); return; }   // "What's missing" lives on the Buzz card
  if(!state.sheet){
    const p=document.createElement('p'); p.className='hint';
    p.textContent='No sheet loaded. Use Latest, pick a date, or open a JSON file with 📂.'; view.append(p); return;
  }
  const item=sectionList().find(x=>x.key===state.tab); if(!item) return;
  window.__airSec=null; window.__airUsed=new Set();
  if(item.key==='liners'){ renderLiners(view); return; }
  if(/^cal_/.test(item.key)){ renderCalSection(view, item.key); try{ if(typeof b59SegBar==='function') view.append(b59SegBar(item)); }catch(e){} return; }   /* v59p-caliview: Lock / Got it on Cali-only tabs too */
  if(item.key==='wrap'){ renderWrap(view); return; }
  if(item.key==='saved'){ renderSaved(view); return; }
  if(item.key==='battle'){ renderSongBattle(view); try{ r1CourtBattle(view); }catch(e){ console.warn('r1 battle', e); } return; }
  if(item.key==='kuwc'){ r1RenderHollywood(view); return; }
  if(item.key==='studioq'){ r1RenderStudioQ(view); return; }
  if(item.key==='movies'){ renderWeekendMovies(view); return; }
  if(item.key==='events' && item.v && item.v.evVirtual && typeof evCard==='function'){ view.append(mk('div',{className:'catline'}, item.v.category), mk('h2',{}, item.v.title), evCard()); return; }   /* evRebuild */
  const fbs=item.key==='flash' ? fbData() : null;   // structured 9AM Flashback fields → card; else the old blob
  if(item.key!=='flash'){ const fbb=fbBanner(); if(fbb) view.append(fbb); }
  let v=item.v; const rx=(typeof isSongSec==='function' && isSongSec(item.key)) ? null : ((typeof remixView==='function') ? remixView(item.key, v) : null); if(rx) v=rx;
  if(state.wxMore && matchMedia('(max-width:520px)').matches && !document.body.classList.contains('flown')){ const w=document.createElement('div'); w.className='hint'; w.style.marginBottom='8px'; w.textContent='🌡 '+state.wxMore; view.append(w); }
  if(v.category){ const c=document.createElement('div'); c.className='catline'; c.textContent=v.category; view.append(c); }
  const h=document.createElement('h2'); h.textContent=v.title||item.key; view.append(h);
  try{ const st=r1SecStamp(item.v); if(st) view.append(st); if(item.key==='buzz'){ const ms=r1MissingStrip(); if(ms) view.append(ms); } const tb=r1TopBlock(item.key); if(tb) view.append(tb); }catch(e){ console.warn('r1 extras', e); }
  if(typeof gvSectionCard==='function'){ const gc=gvSectionCard(item.key); if(gc) view.append(gc); }
  if(item.key==='events' && typeof evCard==='function'){ try{ view.append(evCard()); }catch(e){ console.warn('events', e); } }   /* evRebuild */
  if(item.key===openerTab()) view.append(openerCard());
  if(item.key==='vibe'){ try{ if(typeof renderWorkOn==='function'){ const wo=renderWorkOn(); if(wo) view.append(wo); } }catch(e){ console.warn('work on', e); } }
  if(item.key==='vibe'){ try{ const ow=mk('div',{className:'openerclips'}); if(renderClipTracker(ow,{opener:true})) view.append(ow); }catch(e){ console.warn('opener clips', e); } }
  if(typeof isSongSec==='function' && isSongSec(item.key) && typeof songPanel==='function') view.append(songPanel(item.key));
  else if(typeof poolFor==='function' && poolFor(item.key).length) view.append(remixBar(item.key, rx));
  const songNow=(typeof isSongSec==='function' && isSongSec(item.key) && typeof songPick==='function') ? songPick(item.key) : null;
  if(fbs && !(songNow && songNow.from && songNow.from!=='sheet')) view.append(fbCard(fbs));
  if(item.key!=='clips' && !fbs && !(typeof isSongSec==='function' && isSongSec(item.key))){ const fl=cleanText(v.content).trim().split('\n')[0]||''; const hasPool=typeof poolFor==='function' && poolFor(item.key).length;
    const its1=sheetItems(item.key); const one=(!rx && its1.length===1 && normT(its1[0].title)===normT(fl)) ? its1[0] : null; if(one) window.__airUsed.add(one.id);
    view.append(mk('div',{className:'airsec'}, airBtn(one?'it:'+one.id:'sec:'+item.key+(hasPool&&fl?':'+fnv(fl):''), (v.title||item.key)+(hasPool&&fl&&fl.length<80?': '+fl:''), item.key, false, cleanText(v.content).trim().split('\n').slice(fl&&fl.length<80?1:0).join('\n')))); }
  if(item.key!=='clips' && !fbs && !(typeof isSongSec==='function' && isSongSec(item.key)) && b59SegOk(item.key)){ try{ view.append(b59SegBar(item)); }catch(e){ console.warn('b59 seg', e); } }
  window.__airSec=item.key==='clips'?null:item.key; window.__airN=0; window.__airTitleN=normT(v.title||''); window.__airHeads=item.key==='clips'?[]:storyHeads(cleanText(v.content));

  sponsorCardsFor(view, item.key, cleanText(v.content));
  if(item.key==='clips'){ try{ r1ClipPad(view); }catch(e){ console.warn('r1 pad', e); } renderClips(view, v); }
  else if(fbs){ const blob=cleanText(v.content||'').trim(); if(blob){ const d=mk('details',{className:'fbblob'}, mk('summary',{},'Full sheet text')); d.append(mk('div',{className:'content'}, blob)); view.append(d); } }
  else {
    const txt=cleanText(v.content).trim();
    const c=document.createElement('div'); c.className='content'+(txt?'':' empty');
    if(txt && item.key==='buzz' && typeof renderBuzz==='function') renderBuzz(c, txt);
    else if(txt && item.key==='lifestyle' && typeof renderStorySec==='function' && typeof onAirProfile==='function' && onAirProfile('courtney')) renderStorySec(c, 'lifestyle', txt);
    else if(txt && typeof renderBitSec==='function' && typeof isBitSec==='function' && isBitSec(item.key)) renderBitSec(c, item.key, txt);
    else if(txt) richLines(c, txt); else if(!(item.key==='vibe' && typeof flagShouldShowVibe==='function' && flagShouldShowVibe())) c.textContent='Nothing in this section today.';
    view.append(c);
    if(b59SegOk(item.key)){ try{ const si=b59SegIt(item), sd=b59Date('sheet'); if(b59IsGot(si,sd)) c.replaceWith(b59GotLine(si,item.key,'',si.title)); else if(b59IsBrick(si,sd)) c.classList.add('b59brick'); }catch(e){} }
    try{ r1CardTimes(view); }catch(e){}
  }
  if(v.notes){
    const d=document.createElement('details'); d.className='notes'; d.open = !cleanText(v.content).trim() && item.key!=='clips';
    const s=document.createElement('summary'); s.textContent='Notes & credits'; d.append(s);
    const div=document.createElement('div'); richText(div, cleanText(v.notes)); d.append(div); view.append(d);
  }
}
function renderClips(view, v){
  const tracked = renderClipTracker(view); try{ hsTrendingExtras(view); }catch(e){}
  if(tracked) return; /* v59p-audiocards: don't also dump filenames, paths, or raw sheet content */
  const text = tracked ? '' : cleanText(state.clipsText || v.content).trim();
  const ie = indexEntry(state.date);
  if(state.clipsLoaded && state.clips.length){
    for(const c of state.clips) view.append(makePlayer(c.title, c.blob?blobUrl(c.blob):c.url, c.notes));
  } else if(ie && !ie.audio){
    const n=document.createElement('div'); n.className='content empty'; n.textContent='No app audio online for this day.'; view.append(n);
  } else {
    const b=document.createElement('button'); b.className='loadclips';
    b.textContent = isHttp ? '🔊 Load today\'s clips (about 4–5 MB)' : '🔊 Open the -audio JSON file for clips';
    b.onclick=loadAudioVariant; view.append(b);
  }
  // full-quality files named in the clip sheet, served from ./clips/<date>/
  let files=[...new Set((text.match(/[\w.-]+\.(?:mp3|m4a|wav|aac|ogg)\b/gi)||[]))];
  if(ie) files = ie.files || [];   // hosted: only files that were actually published
  files = airedLast(files, fn=>audioPickByUrl(fn)||{id:'-'});   // aired clips sink to the bottom (never removed)
  if(isHttp && state.date && files.length){
    const d=document.createElement('details'); d.className='notes';
    const s=document.createElement('summary'); s.textContent='Full-quality MP3s ('+files.length+')'; d.append(s);
    const box=document.createElement('div'); box.style.whiteSpace='normal';
    for(const f of files) box.append(makePlayer(f, hsMediaBase()+'clips/'+state.date+'/'+f, '', true));
    d.append(box); view.append(d);
  }
  if(text){ const c=document.createElement('div'); c.className='content'; richText(c, text); view.append(c); }
}
function blobUrl(b){ const u=URL.createObjectURL(b); blobUrls.push(u); return u; }
function fmt(t){ if(!isFinite(t)) return '--:--'; t=Math.floor(t); return Math.floor(t/60)+':'+String(t%60).padStart(2,'0'); }
let current=null;

/* ================= seamless on-air clip player: one Audio outside #view, full-file blob preload ================= */
const HS_AUDIO_CACHE='z93-hot-sheet-audio-v1';
let hsAudio=null, hsAudioCur=null, hsAudioLock=null, hsPlayGen=0; /* v59p-soundbar */
const hsAudioMap=Object.create(null);

function hsAbs(url){ try{ return new URL(url, location.href).href; }catch(e){ return String(url||''); } }
function hsPlayer(){
  if(hsAudio) return hsAudio;
  const a=new Audio(); a.preload='auto'; a.setAttribute('playsinline',''); a.setAttribute('webkit-playsinline','');
  a.addEventListener('play',()=>{ if(hsAudioCur) hsAudioCur.pending=false; hsWake(); if(hsAudioCur && typeof markPlayed==='function'){ if(hsAudioCur.id) markPlayed(hsAudioCur.id); else { const pk=audioPickByUrl(hsAudioCur.raw||hsAudioCur.url); if(pk) markPlayed(pk.id); } } hsPaintAudio(); });
  a.addEventListener('pause',()=>{ if(a.ended) return; hsPaintAudio(); });
  a.addEventListener('ended',()=>{ try{ a.currentTime=0; }catch(e){} if(hsAudioCur) hsAudioCur.pending=false; hsWakeOff(); hsPaintAudio(); });
  a.addEventListener('timeupdate',()=>hsPaintAudio(true));
  a.addEventListener('loadedmetadata',()=>hsPaintAudio(true));
  a.addEventListener('error',()=>hsPaintAudio());
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden && hsAudio && !hsAudio.paused) hsWake(); });
  hsAudio=a; return a;
}
function hsIsPlaying(){ return !!(hsAudio && hsAudioCur && !hsAudio.paused && !hsAudio.ended); }
async function hsWake(){
  try{
    if(!('wakeLock' in navigator) || hsAudioLock) return;
    hsAudioLock=await navigator.wakeLock.request('screen');
    hsAudioLock.addEventListener('release',()=>{ hsAudioLock=null; });
  }catch(e){ hsAudioLock=null; }
}
function hsWakeOff(){ try{ if(hsAudioLock) hsAudioLock.release(); }catch(e){} hsAudioLock=null; }
function hsStatus(abs){
  const rec=hsAudioMap[abs];
  if(rec && rec.ready) return 'ready';
  if(rec && rec.pending) return 'loading';
  return '';
}
async function hsEnsure(url){
  const abs=hsAbs(url); if(!abs) return null;
  const have=hsAudioMap[abs];
  if(have && have.ready && have.objectUrl) return have;
  if(have && have.pending) return have.pending;
  const job=(async()=>{
    let blob=null, type='audio/mpeg';
    if(/^(blob:|data:)/i.test(abs)){
      const r=await fetch(abs); blob=await r.blob(); type=blob.type||type;
    }else{
      try{
        const cache=await caches.open(HS_AUDIO_CACHE);
        const hit=await cache.match(abs);
        if(hit && hit.ok && hit.status===200){ blob=await hit.blob(); type=hit.headers.get('content-type')||blob.type||type; }
      }catch(e){}
      if(!blob || !blob.size){
        const tryUrls=[abs, ...(typeof clipAltUrls==='function'?clipAltUrls(url).map(u=>hsAbs(u)):[])];
        let lastErr=null;
        for(const u of [...new Set(tryUrls)]){
          try{
            const r=await fetch(u, {cache:'no-store', credentials:'same-origin'});
            if(!r.ok || r.status===206){ lastErr=new Error('audio HTTP '+r.status); continue; }
            const buf=await r.arrayBuffer();
            type=r.headers.get('content-type')||type;
            blob=new Blob([buf], {type});
            try{
              const cache=await caches.open(HS_AUDIO_CACHE);
              const res=new Response(blob, {status:200, headers:{'Content-Type':type,'Content-Length':String(blob.size),'Cache-Control':'max-age=31536000'}});
              await cache.put(abs, res.clone());
              if(u!==abs) await cache.put(u, res);
            }catch(e){}
            lastErr=null; break;
          }catch(e){ lastErr=e; }
        }
        if(!blob || !blob.size) throw lastErr||new Error('audio missing');
      }
    }
    if(!blob || !blob.size) throw new Error('empty audio');
    const prev=hsAudioMap[abs];
    if(prev && prev.objectUrl && prev.objectUrl!==abs) try{ URL.revokeObjectURL(prev.objectUrl); }catch(e){}
    const objectUrl=URL.createObjectURL(blob);
    const rec={objectUrl, size:blob.size, ready:true};
    hsAudioMap[abs]=rec;
    hsPaintAudio();
    return rec;
  })();
  hsAudioMap[abs]={ready:false, pending:job};
  hsPaintAudio();
  try{ return await job; }
  catch(e){ if(hsAudioMap[abs] && !hsAudioMap[abs].ready) delete hsAudioMap[abs]; hsPaintAudio(); throw e; }
}
function hsPlay(url, meta){
  const abs=hsAbs(url); const a=hsPlayer(); if(window.__nl) __nl.unfade();
  const gen=++hsPlayGen; /* v59p-soundbar: cancel stale start() on stop or switch */
  if(a && hsAudioCur && hsAudioCur.url!==abs && !a.paused){ a.pause(); try{ a.currentTime=0; }catch(e){} }
  hsAudioCur={url:abs, raw:url, id:meta&&meta.id, title:meta&&(meta.title||''), pending:true};
  const start=rec=>{
    if(gen!==hsPlayGen) return;
    if(!rec || !rec.objectUrl) return;
    if(a.src!==rec.objectUrl){ a.src=rec.objectUrl; }
    const p=a.play();
    if(p && p.catch) p.catch(err=>{ if(gen!==hsPlayGen) return; if(hsAudioCur && hsAudioCur.url===abs) hsAudioCur.pending=false; hsPaintAudio(); console.warn('clip play', err); if(window.__nl && err && err.name!=='AbortError') __nl.clipFailed(meta&&meta.title); });
    hsPaintAudio();
  };
  const have=hsAudioMap[abs];
  if(have && have.ready && have.objectUrl){ start(have); return; }
  hsPaintAudio();
  hsEnsure(url).then(rec=>{ if(gen!==hsPlayGen) return; start(rec); }).catch(err=>{ if(gen!==hsPlayGen) return; if(hsAudioCur && hsAudioCur.url===abs) hsAudioCur.pending=false; hsPaintAudio(); console.warn('clip load', err); if(window.__nl) __nl.clipFailed(meta&&meta.title); });
}
function hsToggle(url, meta){
  const abs=hsAbs(url); const a=hsPlayer();
  if(hsAudioCur && hsAudioCur.url===abs && (hsAudioCur.pending || (a && !a.paused && !a.ended))){ hsStopIf(url); return; }
  hsPlay(url, meta);
}
function hsStopIf(url){
  const abs=hsAbs(url); const a=hsPlayer();
  if(!hsAudioCur || hsAudioCur.url!==abs) return;
  hsPlayGen++;
  hsAudioCur.pending=false;
  a.pause(); try{ a.currentTime=0; }catch(e){} hsWakeOff(); hsPaintAudio();
}
function hsSeek(url, frac){
  const abs=hsAbs(url); const a=hsPlayer();
  if(!hsAudioCur || hsAudioCur.url!==abs || !a.duration) return;
  a.currentTime=Math.max(0, Math.min(1, Number(frac)||0))*a.duration;
}
function hsPaintAudio(timesOnly){
  if(window.__nl) __nl.tick();
  const a=hsAudio;
  const cur=hsAudioCur && a ? hsAudioCur.url : '';
  const playing=!!(a && cur && !a.paused && !a.ended);
  document.querySelectorAll('[data-hs-audio]').forEach(el=>{
    const abs=hsAbs(el.dataset.hsAudio);
    const st=hsStatus(abs);
    const on=playing && abs===cur;
    el.classList.toggle('playing', on);
    el.classList.toggle('ready', st==='ready');
    el.classList.toggle('loading', st==='loading');
    const pp=el.querySelector('.pp');
    if(pp) pp.textContent=on?'❚❚':'▶';
    const ic=el.querySelector('.sci');
    if(ic) ic.textContent=on?'❚❚':'▶';
    const lab=el.querySelector('.hsclipst, .scl');
    if(lab){
      if(st==='loading') lab.textContent=(on||(abs===cur && hsAudioCur && hsAudioCur.pending))?'Loading… then play':'Loading…';
      else if(el.classList.contains('sclip') && lab.classList.contains('scl')) lab.textContent=on?'Playing':'Clip';
      else if(lab.classList.contains('hsclipst')) lab.textContent=st==='ready'?'Ready':'';
    }
    if(a && abs===cur){
      const tm=el.querySelector('.time');
      const rng=el.querySelector('input[type=range]');
      if(tm && typeof fmt==='function') tm.textContent=fmt(a.currentTime)+' / '+fmt(a.duration);
      if(rng && a.duration) rng.value=Math.round(a.currentTime/a.duration*1000);
    }
  });
}
function hsTodayUrls(){
  const urls=[];
  const add=u=>{ if(u && !urls.includes(u)) urls.push(u); };
  try{
    for(const key of ['clips','newsclips']){
      if(typeof clipPicks!=='function') continue;
      for(const p of clipPicks(key)){
        add(p.heldFrom && typeof heldAudioUrl==='function' ? heldAudioUrl(p) : (typeof clipAudioUrl==='function' ? clipAudioUrl(p.audio) : null));
      }
    }
    const d=typeof clipDate==='function' ? clipDate() : (state&&state.date);
    const ie=typeof indexEntry==='function' && d ? indexEntry(d) : null;
    if(ie && Array.isArray(ie.files) && d) ie.files.forEach(f=>add(hsMediaBase()+'clips/'+d+'/'+f));
  }catch(e){}
  return urls.filter(Boolean);
}
function hsPreloadToday(){
  const urls=hsTodayUrls();
  let i=0, inflight=0;
  const next=()=>{
    if(i>=urls.length) return;
    if(inflight>=2) return;
    const u=urls[i++]; inflight++;
    hsEnsure(u).catch(()=>{}).finally(()=>{ inflight--; next(); });
    next();
  };
  next();
}

function makePlayer(title, src, notes, lazy, clipId, secs){
  const w=document.createElement('div'); w.className='player';
  w.dataset.hsAudio=src; if(clipId) w.dataset.clip=clipId;
  const t=document.createElement('div'); t.className='ptitle'; t.textContent=title; w.append(t);
  const st=document.createElement('div'); st.className='hsclipst'; w.append(st);
  const row=document.createElement('div'); row.className='prow';
  const pp=document.createElement('button'); pp.className='pp'; pp.type='button'; pp.textContent='▶'; pp.setAttribute('aria-label','Play '+title);
  const bar=document.createElement('div'); bar.className='bar';
  const rng=document.createElement('input'); rng.type='range'; rng.min=0; rng.max=1000; rng.value=0; rng.setAttribute('aria-label','Seek');
  const known=clipParseSecs?clipParseSecs(secs):0;
  const tm=document.createElement('div'); tm.className='time'; tm.textContent='0:00 / '+(known && typeof fmt==='function'?fmt(known):'--:--');
  bar.append(rng,tm);
  const stop=document.createElement('button'); stop.className='stop'; stop.type='button'; stop.textContent='■'; stop.setAttribute('aria-label','Stop and rewind');
  row.append(pp,bar,stop); w.append(row);
  if(notes){ const n=document.createElement('div'); n.className='pnote'; richText(n, cleanText(notes)); w.append(n); }
  pp.onclick=()=>{ if(typeof tapHaptic==='function') tapHaptic(); hsToggle(src, {title, id:clipId||w.dataset.clip}); };
  stop.onclick=()=>{ hsStopIf(src); };
  rng.oninput=()=>{ hsSeek(src, rng.value/1000); };
  hsPaintAudio();
  if(!lazy) hsEnsure(src).catch(()=>{});
  if(!known && src && !clipId){
    try{
      const a=new Audio(); a.preload='metadata';
      a.addEventListener('loadedmetadata',()=>{
        const d=a.duration;
        if(isFinite(d)&&d>0 && /\/ --:--\s*$/.test(tm.textContent||'')) tm.textContent='0:00 / '+(typeof fmt==='function'?fmt(Math.round(d)):'');
        try{ a.removeAttribute('src'); a.load(); }catch(e){}
      });
      a.src=src;
    }catch(e){}
  }
  return w;
}

/* ---------- local files (picker + drag/drop) ---------- */
async function openFiles(files){
  const parsed=[];
  for(const f of files){
    try{ const j=JSON.parse(await f.text());
      parsed.push({j, nameDate:(f.name.match(/(\d{4}-\d{2}-\d{2})/)||[])[1], hasAudio:clipsFromSheet(j).length>0}); }
    catch(e){ setStatus('Couldn\'t read '+f.name+': '+e.message, true); return; }
  }
  const audio=parsed.find(x=>x.hasAudio); const plain=parsed.find(x=>!x.hasAudio);
  const addAudio=async(date)=>{ state.clips=await storeClips(date, audio.j); state.clipsLoaded=true;
    state.clipsText=audio.j.clips&&audio.j.clips.content||null; };
  // only the audio file picked while a sheet is already showing: just add the clips
  if(!plain && audio && state.sheet && (!audio.nameDate || audio.nameDate===state.date)){
    await addAudio(state.date); state.tab='clips'; renderTabs(); renderView(); setStatus(''); return;
  }
  const base=plain||audio; if(!base) return;
  const date=base.nameDate||sheetDate(base.j);
  state.mode='date'; if(date) cacheSheet(date, base.j);
  await showSheet(base.j, date);
  if(audio && audio!==base){ await addAudio(date); renderTabs(); renderView(); }
  setStatus('Loaded from file'+(date?' · '+nice(date):'')+'.');
}
$('#fileBtn').onclick=()=>$('#fileIn').click();
$('#fileIn').onchange=e=>{ if(e.target.files.length) openFiles([...e.target.files]); e.target.value=''; };
let dragN=0;
addEventListener('dragenter',e=>{ e.preventDefault(); dragN++; $('#drop').classList.add('on'); });
addEventListener('dragleave',e=>{ if(--dragN<=0){ dragN=0; $('#drop').classList.remove('on'); } });
addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{ e.preventDefault(); dragN=0; $('#drop').classList.remove('on'); if(e.dataTransfer.files.length) openFiles([...e.dataTransfer.files]); });

/* ---------- date controls ---------- */
function baseDate(){ return state.date || ymd(new Date()); }
$('#prevDay').onclick=()=>{ const d=stepDate(baseDate(),-1); if(d) load(d); };
$('#nextDay').onclick=()=>{ const d=stepDate(baseDate(),+1); if(d) load(d); };
$('#datePick').onchange=e=>{ if(e.target.value) load(e.target.value); };
$('#latestBtn').onclick=()=>load(null);
$('#refreshBtn').onclick=async()=>{ if(typeof hsCheckForUpdate==='function') hsCheckForUpdate(true); await loadIndex(); loadDays(); loadSponsorDefaults(); loadCountdownDefaults(); loadStationReads(); loadGiveaways(); loadGuests(); if(typeof renderWeekCal==='function') renderWeekCal(); loadSchedules(); loadMovies(); loadTicker(true); if(typeof studioqLoad==='function') studioqLoad(); load(state.mode==='latest'?null:state.date); };


$('#wxPanelAlert').onclick=()=>openWxAlert();
/* weather alert banner: tap opens the full statement, tap again / outside / Escape closes */
(function(){
  const adv=$('#adv'), m=$('#wxAlertModal');
  if(adv){
    adv.addEventListener('click', e=>{ if(adv.classList.contains('on')||adv.classList.contains('past')) toggleWxAlert(e); });
    adv.addEventListener('keydown', e=>{ if((e.key==='Enter'||e.key===' ') && (adv.classList.contains('on')||adv.classList.contains('past'))){ e.preventDefault(); toggleWxAlert(e); } });
  }
  if(m){
    let sy=null, moved=false;
    m.addEventListener('touchstart', e=>{ sy=e.touches[0].clientY; moved=false; }, {passive:true});
    m.addEventListener('touchmove', e=>{ if(sy!=null && Math.abs(e.touches[0].clientY-sy)>10) moved=true; }, {passive:true});
    m.addEventListener('click', e=>{
      if(moved){ moved=false; return; }
      if(e.target.closest && e.target.closest('.xclose')) return;
      closeWxAlert();
    });
  }
})();
addEventListener('keydown', e=>{ if(e.key==='Escape' && $('#wxAlertModal') && $('#wxAlertModal').classList.contains('on')){ e.preventDefault(); closeWxAlert(); } });

/* ================= pinned top ✕ on every overlay ================= */
(function(){
  const map=[['#readModal',()=>$('#readModal').classList.remove('on')],['#spModal',()=>$('#spModal').classList.remove('on')],['#cdModal',()=>$('#cdModal').classList.remove('on')],
    ['#newsModal',()=>closeNews()],['#wxAlertModal',()=>closeWxAlert()],['#dayModal',()=>$('#dayModal').classList.remove('on')],['#scoresModal',()=>$('#scoresModal').classList.remove('on')],['#daysModal',()=>closeDays()],['#bdaysModal',()=>closeBdays()],['#otcModal',()=>closeOtc()],['#bbModal',()=>closeBb()],['#syncModal',()=>$('#syncModal').classList.remove('on')],['#stModal',()=>$('#stModal').classList.remove('on')],['#gvModal',()=>$('#gvModal').classList.remove('on')],['#guModal',()=>$('#guModal').classList.remove('on')],['#cdNewsModal',()=>$('#cdNewsModal').classList.remove('on')],['#saveModal',()=>$('#saveModal').classList.remove('on')],
    ['#radarModal',()=>closeRadar()]];
  for(const [sel,fn] of map){ const m=$(sel); if(!m) continue; const host=m.querySelector('.box')||m;
    const b=h('button',{className:'xclose', type:'button', 'aria-label':'Close'}, '✕'); if(sel==='#newsModal') b.id='newsClose'; b.onclick=()=>{ tapHaptic(); fn(); }; host.prepend(b); }
})();

/* ================= sunrise / sunset (computed on device, Traverse City) ================= */
function sunTimes(ymd, lat=44.7417, lon=-85.5824){
  const [y,m,d]=ymd.split('-').map(Number); const rad=Math.PI/180;
  const JD=Date.UTC(y,m-1,d,12)/864e5+2440587.5; const n=Math.round(JD-2451545.0);   // JD is noon UTC of that date; rounding up returned the next day's sun
  const Js=n-lon/360; const M=(357.5291+0.98560028*Js)%360; const C=1.9148*Math.sin(M*rad)+0.02*Math.sin(2*M*rad)+0.0003*Math.sin(3*M*rad);
  const L=(M+C+180+102.9372)%360; const Jt=2451545.0+Js+0.0053*Math.sin(M*rad)-0.0069*Math.sin(2*L*rad);
  const dec=Math.asin(Math.sin(L*rad)*Math.sin(23.4397*rad));
  const cw=(Math.sin(-0.833*rad)-Math.sin(lat*rad)*Math.sin(dec))/(Math.cos(lat*rad)*Math.cos(dec)); if(cw<-1||cw>1) return null;
  const w=Math.acos(cw)/rad; const toD=J=>new Date((J-2440587.5)*864e5);
  return {rise:toD(Jt-w/360), set:toD(Jt+w/360)}; }
/* ================= scores chip (ESPN public schedule JSON, ACAO *) ================= */
const SCORE_TEAMS=[   // Detroit first: Lions, Tigers, Pistons, Red Wings, then Michigan / MSU
  {id:'lions', name:'Lions', icon:'🏈', path:'football/nfl/teams/det', lg:'nfl', ab:'DET'},
  {id:'tigers', name:'Tigers', icon:'⚾', path:'baseball/mlb/teams/det', lg:'mlb', ab:'DET'},
  {id:'pistons', name:'Pistons', icon:'🏀', path:'basketball/nba/teams/det', lg:'nba', ab:'DET'},
  {id:'wings', name:'Red Wings', icon:'🏒', path:'hockey/nhl/teams/det', lg:'nhl', ab:'DET'},
  {id:'umfb', name:'Michigan Football', icon:'🏈', path:'football/college-football/teams/130', lg:'college-football', tid:'130'},
  {id:'umbb', name:'Michigan Basketball', icon:'🏀', path:'basketball/mens-college-basketball/teams/130', lg:'mens-college-basketball', tid:'130'},
  {id:'msufb', name:'Michigan State Football', icon:'🏈', path:'football/college-football/teams/127', lg:'college-football', tid:'127'},
  {id:'msubb', name:'Michigan State Basketball', icon:'🏀', path:'basketball/mens-college-basketball/teams/127', lg:'mens-college-basketball', tid:'127'},
];
var scores=lsGet('hs:scores', null); var scoresBusy=false;
const scoreVal=x=>{ const v=x && x.score; return v==null ? '' : (typeof v==='object' ? (v.displayValue||'') : String(v)); };
function sumGame(e, tid){ const c=(e.competitions||[])[0]; if(!c) return null; const st=(c.status||{}).type||{};
  const us=(c.competitors||[]).find(x=>String(x.team&&x.team.id)===String(tid)); const them=(c.competitors||[]).find(x=>x!==us); if(!us||!them) return null;
  return {at:Date.parse(e.date)||0, state:st.state||'', detail:st.shortDetail||'', home:us.homeAway==='home', vs:(them.team.shortDisplayName||them.team.displayName||them.team.abbreviation||''), vsAb:them.team.abbreviation||'',
    us:scoreVal(us), them:scoreVal(them), win:us.winner===true, loss:them.winner===true}; }
async function fetchScores(force){
  if(scoresBusy || !navigator.onLine) return; if(!force && scores && Date.now()-scores.at < (scores.live?2:15)*60000) return;
  scoresBusy=true; renderScores();
  const res=await Promise.allSettled(SCORE_TEAMS.map(async t=>{ const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),15000);
    try{ const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+t.path+'/schedule',{signal:ctl.signal}); if(!r.ok) throw new Error(r.status);
      const j=await r.json(); const tid=j.team&&j.team.id; const g=(j.events||[]).map(e=>sumGame(e,tid)).filter(Boolean).sort((a,b)=>a.at-b.at);
      const now=Date.now(); const live=g.find(x=>x.state==='in'); const last=[...g].reverse().find(x=>x.state==='post'); const next=g.find(x=>x.state==='pre' && x.at>now-6*3600e3);
      return {live:live||null, last:last||null, next:next||null}; } finally{ clearTimeout(tm); } }));
  const teams={}; let ok=0; res.forEach((r,i)=>{ if(r.status==='fulfilled'){ teams[SCORE_TEAMS[i].id]=r.value; ok++; } else if(scores && scores.teams && scores.teams[SCORE_TEAMS[i].id]) teams[SCORE_TEAMS[i].id]=scores.teams[SCORE_TEAMS[i].id]; });
  if(ok){ scores={at:Date.now(), teams, live:Object.values(teams).some(t=>t&&t.live)}; lsSet('hs:scores', scores); }
  scoresBusy=false; renderScores(); }
const gday=t=>new Date(t).toLocaleString([], {weekday:'short', month:'numeric', day:'numeric', timeZone:TZ});
const gtime=t=>new Date(t).toLocaleString([], {weekday:'short', month:'numeric', day:'numeric', hour:'numeric', minute:'2-digit', timeZone:TZ});
function resultLine(g){ return (g.win?'W ':g.loss?'L ':'')+g.us+'–'+g.them+(g.home?' vs ':' at ')+g.vs; }
function renderScores(){
  // chip: freshest result in the last 36 h, or a live game
  let best=null; for(const t of SCORE_TEAMS){ const x=scores&&scores.teams&&scores.teams[t.id]; if(!x) continue;
    if(x.live){ best={t, txt:'LIVE '+x.live.us+'–'+x.live.them, live:true}; break; }
    if(x.last && Date.now()-x.last.at<36*3600e3 && (!best || x.last.at>best.at)) best={t, at:x.last.at, txt:(x.last.win?'W ':x.last.loss?'L ':'')+x.last.us+'–'+x.last.them}; }
  const ct=$('#scoresChipT'); if(ct) ct.textContent = best ? ' · '+best.t.name.replace(/^Michigan State /,'MSU ').replace(/^Michigan /,'UM ')+' '+best.txt : '';
  $('#scoresChip').classList.toggle('live', !!(best&&best.live));
  if(!$('#scoresModal').classList.contains('on')) return;
  $('#scoresMeta').textContent = scoresBusy ? 'Updating…' : (scores ? 'ESPN · updated '+hm(new Date(scores.at))+' ET' : (navigator.onLine?'Loading…':'Offline: nothing saved yet.'));
  const L=$('#scoresList'); L.innerHTML='';
  for(const t of SCORE_TEAMS){ const x=scores&&scores.teams&&scores.teams[t.id];
    const row=h('div',{className:'scrow'}, h('div',{className:'scn'}, h('span',{'aria-hidden':'true'}, t.icon+' '), t.name));
    if(!x){ row.append(h('div',{className:'scl dim'}, scoresBusy?'Loading…':'No data')); L.append(row); continue; }
    if(x.live) row.append(h('div',{className:'scl live'}, h('b',{}, '● LIVE '), x.live.detail+' · '+resultLine(x.live)));
    if(x.last) row.append(h('div',{className:'scl'+(x.last.win?' w':x.last.loss?' l':'')}, h('b',{}, 'Last: '), resultLine(x.last)+' · '+gday(x.last.at)));
    if(x.last){ const cg=b59CtxFor(t, x.last); if(cg && cg.line) row.append(h('div',{className:'scl rundown'}, '📝 '+cg.line)); }
    if(x.next) row.append(h('div',{className:'scl dim'}, h('b',{}, 'Next: '), (x.next.home?'vs ':'at ')+x.next.vs+' · '+gtime(x.next.at)+' ET'));
    if(!x.live && !x.last && !x.next) row.append(h('div',{className:'scl dim'}, 'Off season'));
    L.append(row); }
  try{ b59CtxRows(L); }catch(e){}
  try{ const now=Date.now(); const lg=((scoresCtx&&scoresCtx.local)||[]).filter(g=>g && g.atMs && (g.result ? now-g.atMs<3*864e5 : now-g.atMs<6*3600e3)).sort((a,b)=>a.atMs-b.atMs);
    const dayWord=(ms)=>{ const d=new Date(ms), t=new Date(); const k=x=>x.toLocaleDateString('en-US',{timeZone:'America/New_York'}); if(k(d)===k(t)) return 'TONIGHT'; const tm=new Date(now+864e5); if(k(d)===k(tm)) return 'TOMORROW'; return d.toLocaleDateString('en-US',{timeZone:'America/New_York',weekday:'long'}).toUpperCase(); };
    for(const g of lg){ const row=h('div',{className:'scrow lgrow'}, h('div',{className:'scn'}, h('span',{'aria-hidden':'true'}, (g.icon||'🏈')+' '), g.team||'Local'));
      if(g.result) row.append(h('div',{className:'scl'+(/^W/i.test(g.result)?' w':/^L/i.test(g.result)?' l':'')}, h('b',{}, 'Final: '), g.result+' '+(g.home?'vs ':'at ')+g.vs));
      else row.append(h('div',{className:'scl live'}, h('b',{}, (dayWord(g.atMs)==='TONIGHT'&&new Date(g.atMs).getHours()<17?'TODAY':dayWord(g.atMs))+': '), (g.home?'vs ':'at ')+g.vs+' · '+gtime(g.atMs)+' ET'+(g.where?' · '+g.where:'')));
      if(g.stakes) row.append(h('div',{className:'scl rundown'}, '🏆 '+g.stakes));
      if(g.line) row.append(h('div',{className:'scl rundown'}, '📝 '+g.line));
      if(g.tickets && !g.result) row.append(h('div',{className:'scl dim'}, '🎟️ '+g.tickets));
      if(g.link) row.append(h('div',{className:'scl dim'}, h('a',{href:g.link,target:'_blank',rel:'noopener'}, 'Read more ↗')));
      L.insertBefore(row, L.firstChild); }
    if(!lg.length) L.append(h('div',{className:'scrow note'}, h('div',{className:'scn'}, '🦌 Kingsley Stags'), h('div',{className:'scl dim'}, 'No game this week on file.')));
  }catch(e){ console.warn('local games', e); }
}
function openScores(){ $('#scoresModal').classList.add('on'); renderScores(); fetchScores(false); fetchScoresCtx(); }
$('#scoresChip').onclick=openScores; $('#scoresRefresh').onclick=()=>fetchScores(true);
$('#scoresModal').addEventListener('click',e=>{ if(e.target.id==='scoresModal') $('#scoresModal').classList.remove('on'); });
renderScores(); setTimeout(()=>fetchScores(false), 4000);
setInterval(()=>{ if(!document.hidden){ fetchScores(false); fetchScoresCtx(); } }, 5*60000);

/* ================= clip tracker (Clips tab) ================= */
var clipState=lsGet('hs:clipState', {}); var showUsed=false;
const fnv=t=>{ let x=0x811c9dc5; for(let i=0;i<t.length;i++){ x^=t.charCodeAt(i); x=Math.imul(x,16777619)>>>0; } return x.toString(36); };
function clipDate(){ return state.date || (state.sheet && sheetDate(state.sheet)) || etParts().date; }
function ymdAdd(s, days){
  if(typeof parseYmd==='function' && typeof ymd==='function'){ const d=parseYmd(s); if(d && !isNaN(d.getTime())){ d.setDate(d.getDate()+days); return ymd(d); } }
  return s;
}
function clipLookupDates(preferred){
  const today=(typeof clipDate==='function' && clipDate()) || (state && state.date) || '';
  const out=[]; const add=d=>{ if(d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !out.includes(d)) out.push(d); };
  add(preferred); add(today);
  const cut=today?ymdAdd(today,-7):'';
  const idx=((typeof sheetIndex!=='undefined' && sheetIndex && sheetIndex.dates)||[]).map(x=>x&&x.date).filter(Boolean).sort().reverse();
  for(const d of idx){ if(today && (d>today || (cut && d<cut))) continue; add(d); }
  if(today){ for(let i=0;i<=7;i++) add(ymdAdd(today,-i)); }
  return out;
}
function clipNameOf(url){ const n=decodeURIComponent(String(url||'').split('?')[0].split('/').pop()||''); return /\.(mp3|m4a|wav|aac|ogg)$/i.test(n)?n:''; }
function clipAltUrls(url){
  const name=clipNameOf(url); if(!name) return [];
  const here=hsAbs?hsAbs(url):String(url||'');
  return clipLookupDates().map(d=>hsMediaBase()+'clips/'+d+'/'+name).filter(u=>(hsAbs?hsAbs(u):u)!==here);
}
function clipAudioUrl(a){ if(!a) return null; a=String(a);
  if(/^(data:|blob:)/.test(a) || /^https?:\/\/.+\.(mp3|m4a|wav|aac|ogg)(\?|$)/i.test(a)) return a;
  if(/^https?:/.test(a)) return null;   // a source page, not playable audio
  const name=a.split('/').pop(); if(!isHttp || !name) return null;
  const pm=a.match(/(\d{4}-\d{2}-\d{2})\/[^\/]+$/);   // carried clips keep their own date folder
  const dates=clipLookupDates(pm&&pm[1]);
  for(const d of dates){ const ie=typeof indexEntry==='function'?indexEntry(d):null;
    if(ie && Array.isArray(ie.files) && ie.files.includes(name)) return hsMediaBase()+'clips/'+d+'/'+name; }
  if(pm&&pm[1]) return hsMediaBase()+'clips/'+pm[1]+'/'+name;
  if(typeof clipDate==='function' && clipDate()) return hsMediaBase()+'clips/'+clipDate()+'/'+name;
  return null; }

function clipParseSecs(v){
  if(v==null || v==='') return 0;
  if(typeof v==='number' && isFinite(v) && v>0) return Math.round(v);
  const s=String(v).trim();
  if(/^\d+(\.\d+)?$/.test(s)){ const n=parseFloat(s); return n>0?Math.round(n):0; }
  const m=s.match(/^(\d+):([0-5]\d)$/);
  if(m) return parseInt(m[1],10)*60+parseInt(m[2],10);
  return 0;
}
function clipSecsOf(p){
  if(!p) return 0;
  let n=clipParseSecs(p.secs)||clipParseSecs(p.duration_sec);
  if(!n && p.duration!=null) n=clipParseSecs(p.duration);
  if(!n){ const m=String(p.title||'').match(/\((?:TIGHT\s+)?(\d+):(\d{2})\)/i); if(m) n=parseInt(m[1],10)*60+parseInt(m[2],10); }
  return n||0;
}
function clipDurLabel(sec){
  if(!sec) return '';
  const clock=(typeof fmt==='function'?fmt(sec):(Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')));
  return clock+' ('+sec+'s)';
}
function clipIsComedy(p){
  const kind=String((p&&p.kind)||'').toLowerCase();
  if(kind==='comedy') return true;
  return /stand-?\s?up|\bdry bar\b/i.test(((p&&p.slot)||'')+' '+((p&&p.title)||''));
}
function clipPerformerOf(p){
  if(!p) return '';
  const raw=[p.performer,p.comedian,p.artist,p.who,p.speaker,p.source].map(x=>String(x||'').trim()).filter(Boolean);
  for(const n of raw){
    if(/^(https?:|www\.)/i.test(n)) continue;
    if(/^(courtesy of|official youtube|youtube|tiktok)\b/i.test(n)) continue;
    if(/dry bar|weekend update|saturday night live|\bsnl\b|good morning america|\bgma\b|the dodo|big ten/i.test(n)) continue;
    return n;
  }
  return '';
}
function clipTitleParts(p){
  const who=clipPerformerOf(p);
  const comedy=clipIsComedy(p);
  const secs=clipSecsOf(p);
  const title=String(p.title||'Clip').replace(/\s*\((?:TIGHT\s+)?\d+:\d{2}\)\s*$/i,'').trim()||String(p.title||'Clip');
  const parts=[];
  if(who) parts.push(h('span',{className:'cwho'}, who+' — '));
  else if(comedy) parts.push(h('span',{className:'cwho missing', title:'Hot Sheet did not name the comedian'}, 'Comedian: ?'));
  parts.push(document.createTextNode((who?'':(comedy?' ':''))+title));
  parts.push(h('span',{className:'cdur'+(secs?'':' pending'), 'data-cdur':'1'}, secs?(' · '+clipDurLabel(secs)):''));
  return parts;
}
function clipFillDur(el, p, url){
  if(!el) return;
  const apply=sec=>{
    if(!sec) return;
    if(p) p.secs=sec;
    const badge=el.querySelector('[data-cdur]');
    if(badge){ badge.textContent=' · '+clipDurLabel(sec); badge.classList.remove('pending'); }
    const tm=el.querySelector('.player .time');
    if(tm && /\/ --:--\s*$/.test(tm.textContent||'')) tm.textContent='0:00 / '+(typeof fmt==='function'?fmt(sec):clipDurLabel(sec));
  };
  const have=clipSecsOf(p);
  if(have){ apply(have); return; }
  if(!url) return;
  try{
    const a=new Audio();
    a.preload='metadata';
    a.addEventListener('loadedmetadata',()=>{
      const d=a.duration;
      apply(isFinite(d)&&d>0?Math.round(d):0);
      try{ a.removeAttribute('src'); a.load(); }catch(e){}
    });
    a.addEventListener('error',()=>{ try{ a.removeAttribute('src'); a.load(); }catch(e){} });
    a.src=(typeof hsAbs==='function'?hsAbs(url):url);
  }catch(e){}
}
function clipPickMeta(x){
  return {duration:x.duration, duration_sec:x.duration_sec, secs:x.secs, kind:x.kind||'', intro_sec:x.intro_sec,
    performer:x.performer||'', comedian:x.comedian||'', artist:x.artist||'', who:x.who||'', speaker:x.speaker||'', source:x.source||'', credit:x.credit||'',
    setup:x.setup||x.set_up||'', leadIn:x.leadIn||x.leadin||'', describer:x.describer||'', summary:x.summary||'', flag:x.flag||'', skip:!!x.skip, recorded:x.recorded||''};
}
function clipPicks(key){
  const v=state.sheet && state.sheet[key]; if(!isSection(v)) return [];
  const d=clipDate();
  if(Array.isArray(v.clips)) return v.clips.map((x,i)=>Object.assign({id:String(x.id||(d+'-'+key+'-'+i)), sec:key, slot:x.slot||'', title:x.title||'Clip', body:cleanText(x.body||''), audio:x.audio||'', ready:!!x.ready,
    file:(String(x.audio||x.file||'').match(/([\w.-]+\.(?:mp3|m4a|wav|aac|ogg))$/i)||[])[1]||'', src:/^https?:/.test(x.audio||'') && !/\.(mp3|m4a|wav|aac|ogg)(\?|$)/i.test(x.audio)?x.audio:''}, clipPickMeta(x)));
  const raw=String(v.content||'').replace(/<audio[\s\S]*?(<\/audio>|\/?>)/gi,'');
  const out=[];
  for(const chunk of raw.split(/(?:<br\s*\/?>\s*){2,}|\n\s*\n/i)){
    const lines=cleanText(chunk).split('\n').map(x=>x.trim()).filter(Boolean); if(lines.length<2) continue;
    const head=lines[0].replace(/^\d+\)\s*/,''); const letters=head.replace(/[^A-Za-z]/g,''); if(!letters) continue;
    if(letters.replace(/[^A-Z]/g,'').length/letters.length<0.75) continue;
    const ci=head.indexOf(':'); const slot=ci>0?head.slice(0,ci).trim():''; const title=ci>0?head.slice(ci+1).trim():head;
    const fm=chunk.match(/((?:\d{4}-\d{2}-\d{2}\/)?([\w.-]+\.(?:mp3|m4a|wav|aac|ogg)))\b/i)||[]; const file=fm[2]||'';
    out.push({id:'p'+fnv(d+'|'+lines[0]), slot, title:tcase(title), body:lines.slice(1).join('\n'), audio:fm[1]||'', file, ready:/\bREADY\b/.test(cleanText(chunk)), src:''});
  }
  return out; }
function clipStateBucket(){ const d=clipDate(); const id=(typeof profileId==='function'&&profileId())||'truce'; return (!id||id==='truce')?d:d+'#'+id; }
function cst(id){ const d=clipStateBucket(); const fallback=((typeof profileId==='function'?profileId():'truce')==='truce')?(clipState[clipDate()]||{})[id]:null; return (clipState[d]||{})[id]||fallback||{}; }
function setClip(id, patch){ const d=clipStateBucket(); clipState[d]=clipState[d]||{}; const o=Object.assign({}, clipState[d][id]||{}, patch);
  Object.keys(o).forEach(k=>{ if(o[k]==null) delete o[k]; }); if(Object.keys(o).length) clipState[d][id]=o; else delete clipState[d][id];
  const keep=Object.keys(clipState).sort().slice(-5); clipState=Object.fromEntries(keep.map(k=>[k,clipState[k]])); lsSet('hs:clipState', clipState); if(window.__nl) __nl.changed(); }
/* ================= linked audio: one normalized audio file name = one clip, wherever it shows ================= */
function audioKeyOf(x){ let n=String(x||'').split('#')[0].split('?')[0]; try{ n=decodeURIComponent(n); }catch(e){}
  n=n.split('/').pop().trim().toLowerCase().replace(/^\d{4}-\d{2}-\d{2}[-_]/,'');
  return /\.(mp3|m4a|wav|aac|ogg)$/.test(n)?n:''; }
function audioKey(p){ return p ? (audioKeyOf(p.file)||audioKeyOf(p.audio)||audioKeyOf(p.url)||audioKeyOf(p.raw)||'') : ''; }
var audioRegC={sheet:null, cp:null, list:null};
function audioRegistry(){
  if(audioRegC.list && audioRegC.sheet===state.sheet && audioRegC.cp===state.clipPicks) return audioRegC.list;
  const seen=new Map(); const add=p=>{ if(p && p.id!=null && !seen.has(String(p.id))) seen.set(String(p.id), p); };
  try{ clipPicks('newsclips').forEach(add); clipPicks('clips').forEach(add); }catch(e){}
  (state.clipPicks||[]).forEach(add);
  audioRegC={sheet:state.sheet, cp:state.clipPicks, list:[...seen.values()]}; return audioRegC.list; }
function audioFamily(ref){
  const isObj=!!ref && typeof ref==='object';
  const id=isObj?String(ref.id==null?'':ref.id):String(ref==null?'':ref);
  const reg=audioRegistry();
  const self=isObj?ref:reg.find(x=>String(x.id)===id);
  const key=audioKey(self);
  const ids=new Set(); if(id) ids.add(id);
  if(key) reg.forEach(x=>{ if(audioKey(x)===key) ids.add(String(x.id)); });
  return {key, ids, pick:self||reg.find(x=>ids.has(String(x.id)))||null}; }
function audioPickByUrl(u){ const k=audioKeyOf(u); return k?(audioRegistry().find(x=>audioKey(x)===k)||null):null; }
/* v59 item 22: Play = Sampled (s). Aired (u) is its own checkbox, per person. Aired clips gray out and sink to the bottom of every list; nothing is removed. */
function clipTm(ms){ try{ return new Date(ms).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'}).replace(/\s*([AP])M/i,(m,x)=>x.toLowerCase()); }catch(e){ return ''; } }
function airEntryProf(bucket,e){ return e.prof||e.sh||parseBucketDate(bucket).shift||'truce'; }
function airTodayEntry(ids){ const d=etParts().date; const me=(typeof profileId==='function'&&profileId())||'truce';
  for(const [bucket,items] of Object.entries(air||{})){ if(parseBucketDate(bucket).date!==d || !items) continue;
    for(const i of ids){ const e=items['clip:'+i]; if(e && airEntryProf(bucket,e)===me) return {bucket, key:'clip:'+i, e}; } }
  return null; }
function audioDone(ref){ const f=audioFamily(ref);   // aired for the person whose tab is active
  for(const i of f.ids){ const s=cst(i); if(s.u) return {at:s.u, fam:f}; }
  return null; }
function clipUsed(p){ return !!audioDone(p); }
function audioSampled(ref){ const f=audioFamily(ref); for(const i of f.ids){ const s=cst(i); if(s.s||s.p) return s.s||s.p; } return 0; }
function audioOthers(ref){ const f=audioFamily(ref); const d=clipDate(); const mine=clipStateBucket(); const out=[];
  for(const [b,m] of Object.entries(clipState||{})){ if(b===mine || b.slice(0,10)!==d) continue; const prof=b.length>10?b.slice(11):'truce';
    for(const i of f.ids){ const o=(m||{})[i]; if(o && o.u){ out.push({prof, at:o.u}); break; } } }
  return out; }
function audioTagBits(ref){ const dn=audioDone(ref), sm=audioSampled(ref), o=audioOthers(ref); const bits=[];
  if(dn) bits.push(h('span',{className:'cplayed aired'}, '✓ Aired '+clipTm(dn.at)));
  else if(sm) bits.push(h('span',{className:'csamp'}, 'Sampled '+clipTm(sm)));
  for(const r of o) bits.push(h('span',{className:'cother', title:(typeof showTabLabel==='function'?showTabLabel(r.prof):r.prof)+' aired this'}, (typeof showTabLabel==='function'?showTabLabel(r.prof):r.prof)+' aired '+clipTm(r.at)));
  return bits; }
function airedLast(list, get){ const key=x=>{ try{ return audioDone(get?get(x):x)?1:0; }catch(e){ return 0; } }; return list.map((x,i)=>[x,i]).sort((a,b)=>(key(a[0])-key(b[0]))||(a[1]-b[1])).map(x=>x[0]); }
/* v59p-audiocard: pins are raw device localStorage only, keyed per viewed host. Never lsSet, never SYNC_KEYS, never a who/when stamp in the shared bin. */
function audioPinProf(){ return (typeof viewProfile==='function'&&viewProfile())||'truce'; }
function audioPinKey(prof){ return 'hs:audioPins:'+(prof||audioPinProf()); }
function audioPinList(prof){ try{ const v=JSON.parse(LS.getItem(audioPinKey(prof))||'[]'); return Array.isArray(v)?v:[]; }catch(e){ return []; } }
function audioPinSave(list, prof){ try{ LS.setItem(audioPinKey(prof), JSON.stringify(list)); }catch(e){} }
function audioPinned(ref, prof){ try{ const f=audioFamily(ref); const list=audioPinList(prof); return list.some(x=>x===String((f.pick&&f.pick.id)||'')||x===f.key||(f.ids&&f.ids.has(String(x)))); }catch(e){ return false; } }
function audioPinSet(ref, on, prof){ prof=prof||audioPinProf(); const f=audioFamily(ref); const id=String((f.pick&&f.pick.id)||f.key||'');
  let list=audioPinList(prof).filter(x=>x!==id && x!==f.key && !(f.ids&&f.ids.has(String(x))));
  if(on && id) list.unshift(id);
  audioPinSave(list, prof); return !!on; }
function audioPinBtn(p){ const on=audioPinned(p);
  const b=h('button',{type:'button', className:'apin'+(on?' on':''), 'aria-pressed':String(!!on), title:on?'Unpin this clip':'Pin this clip to the top of Trending audio', 'aria-label':on?'Unpin clip':'Pin clip'}, on?'📌 Pinned':'📌 Pin');
  b.onclick=e=>{ e.stopPropagation(); if(typeof tapHaptic==='function') tapHaptic(); audioPinSet(p, !audioPinned(p)); if(typeof rerender==='function') rerender(); };
  return b; }
function audioPinSort(list){ return list.slice().sort((a,b)=>{
  const aa=(()=>{ try{ return audioDone(a)?1:0; }catch(e){ return 0; } })();
  const ba=(()=>{ try{ return audioDone(b)?1:0; }catch(e){ return 0; } })();
  const ap=audioPinned(a)?0:1, bp=audioPinned(b)?0:1;
  return (aa-ba)||(ap-bp);
}); }
function clipAirBtn(p){ const dn=audioDone(p);
  const b=h('button',{className:'airbtn sm'+(dn?' on':''), type:'button', title:dn?'Undo aired':'Mark this clip as aired', 'aria-pressed':String(!!dn)},
    h('span',{className:'ab','aria-hidden':'true'}, dn?'✓':''), h('span',{className:'at'}, dn?('Aired '+clipTm(dn.at)):'On air'));
  b.dataset.air='clip:'+p.id; b.dataset.small='1';
  b.onclick=e=>{ e.stopPropagation(); e.preventDefault(); if(typeof tapHaptic==='function') tapHaptic();
    if(audioDone(p)){ audioReset(p); if(typeof rerender==='function') rerender(); }
    else { audioUse(p); if(typeof rerender==='function') rerender(); toast('Aired: '+p.title, ()=>{ audioReset(p); if(typeof rerender==='function') rerender(); }); } };
  return b; }

function airedBox(p, onChange){ const dn=audioDone(p); const id='aired-'+String(p.id).replace(/[^\w-]/g,'_')+'-'+Math.random().toString(36).slice(2,6);
  const cb=h('input',{type:'checkbox', id, checked:!!dn, 'aria-label':'Aired: '+(p.title||'clip')});
  cb.onchange=()=>{ tapHaptic(); onChange(cb.checked); };
  return h('label',{className:'airedbox'+(dn?' on':''), for:id}, cb, h('span',{className:'lb'}, 'Aired'), dn?h('small',{}, clipTm(dn.at)):null); }
function audioTitle(pk){ return readable(String((pk&&pk.title)||'Clip').replace(/\(READY\)/i,'').trim()); }
var hsLastAudioEl=null;
document.addEventListener('click', e=>{ const b=e.target && e.target.closest && e.target.closest('.clc .pp, .sclip'); if(b) hsLastAudioEl=b.closest('.clc,.sclipw'); }, true);
function audioCollapse(f){ /* v59: nothing is removed any more; aired copies are grayed and sunk by the list renderers */ }
function audioWrapOnce(f, key, body){ if(airTodayEntry(f.ids)) return; const me=(typeof profileId==='function'&&profileId())||'truce';
  airSetRaw(key, true, audioTitle(f.pick), 'clips', true, body!=null?body:(f.pick&&f.pick.body));
  const d=currentShiftBucket(); const e=air[d]&&air[d][key]; if(e){ e.prof=me; e.sh=me; airSave(); }
  document.querySelectorAll('[data-air^="clip:"]').forEach(airPaint); }
function markPlayed(id){ const f=audioFamily(id); let first=false; f.ids.forEach(i=>{ const s=cst(i); if(!s.s && !s.p){ setClip(i,{s:Date.now()}); first=true; } });
  if(first){ const tm=clipTm(Date.now()); document.querySelectorAll('.clc[data-id],.sclipw[data-id]').forEach(el=>{ if(!f.ids.has(el.dataset.id||'') && !(f.key && el.dataset.akey===f.key)) return; if(el.querySelector('.csamp,.cplayed.aired')) return; const host=el.querySelector('.ctags')||el; host.append(h('span',{className:'csamp'}, 'Sampled '+tm)); }); } }   // Sampled only: no wrap, no collapse
function audioUse(p){ const f=audioFamily(p); audioWrapOnce(f, 'clip:'+p.id, p.body); f.ids.forEach(i=>{ if(!cst(i).u) setClip(i,{u:Date.now()}); }); }
function audioReset(p){ const f=audioFamily(p);
  for(let n=0;n<20;n++){ const a=airTodayEntry(f.ids); if(!a) break; delete air[a.bucket][a.key]; }
  f.ids.forEach(i=>{ const s=cst(i); if(s.u) setClip(i,{u:null}); });
  airSave(); document.querySelectorAll('[data-air^="clip:"]').forEach(airPaint); }

/* v59 migration: the old build aired a clip the moment it played. Played-only clips become "Sampled" and their auto wrap entry goes away.
   Safe to run repeatedly (also after a sync pull from a device that still runs the old build). */
function b59ClipMigrate(){ let n=0; if(!air || !clipState) return 0;
  for(const [b,m] of Object.entries(clipState||{})){ const d=b.slice(0,10), prof=b.length>10?b.slice(11):'truce';
    for(const [id,o] of Object.entries(m||{})){ if(o && o.p && !o.u){
      o.s=o.s||o.p; delete o.p; n++;
      for(const [ab,items] of Object.entries(air||{})){ if(parseBucketDate(ab).date!==d || !items) continue; const e=items['clip:'+id]; if(e && airEntryProf(ab,e)===prof){ delete items['clip:'+id]; } } } } }
  if(n){ lsSet('hs:clipState', clipState); airSave(); }
  return n; }
document.addEventListener('play', e=>{ const a=e.target; if(!a || a.tagName!=='AUDIO') return;
  let id=a.dataset.clip; if(!id){ const name=decodeURIComponent(String(a.currentSrc||a.src||'').split('?')[0].split('/').pop()||'');
    const p=(state.clipPicks||[]).find(x=>x.file && x.file===name); if(p) id=p.id; }
  if(id) markPlayed(id); }, true);
const OPENER_RE=/SUPER|OPENER|STAND-?\s?UP|LATE-?\s?NIGHT|COMEDY/i;
function openerRank(p){ const t=(p.slot||'')+' '+p.title; return /SUPER|OPENER/i.test(t)?0:/STAND-?\s?UP|COMEDY/i.test(t)?1:2; }
function renderClipTracker(view, opts){ opts=opts||{};
  let groups=[{key:'newsclips', label:'📰 News Audio'},{key:'clips', label:'🔥 Trending Audio'}].map(g=>({...g, picks:clipPicks(g.key)}));
  { const rank=p=>(p&&((p.setup||p.leadIn||p.summary)?4:0)+(/^20\d{2}-\d{2}-\d{2}-/.test(String(p.id||''))?2:0)+((p.file||p.audio)?1:0))||0; const best=new Map(); groups.forEach(g=>g.picks.forEach(p=>{ const k=audioKey(p); if(!k) return; const prev=best.get(k); if(!prev || rank(p)>rank(prev)) best.set(k,p); })); groups.forEach(g=>{ g.picks=g.picks.filter(p=>{ const k=audioKey(p); if(!k) return true; const w=best.get(k); if(w!==p) return false; best.set(k,null); return true; }); }); }   // v59p-audiocards: same audio file once; prefer the sheet row with setup/id
  const all=groups.flatMap(g=>g.picks);
  if(typeof findHoldOrigin==='function') all.forEach(p=>findHoldOrigin(p));
  const heldIn=heldIncoming(all);
  if(!all.length && !heldIn.length) return false;
  const isArch=p=>typeof clipIsCarryover==='function' && clipIsCarryover(p);
  const freshOf=list=>(list||[]).filter(p=>!isArch(p));
  const archOf=list=>(list||[]).filter(p=>isArch(p));
  // Saved/held clips belong on the next day's main list (Tagged "Saved from"), not Archive
  for(const p of heldIn){
    const key=p.sec==='newsclips'?'newsclips':'clips';
    let g=groups.find(x=>x.key===key);
    if(!g){ g={key, label:key==='newsclips'?'📰 News Audio':'🔥 Trending Audio', picks:[]}; groups.push(g); }
    if(!g.picks.some(x=>x.id===p.id || (p.file && x.file===p.file))) g.picks.push(p);
  }
  state.clipPicks=groups.flatMap(g=>g.picks);
  if(opts.opener){ const op=state.clipPicks.filter(p=>!isArch(p) && OPENER_RE.test((p.slot||'')+' '+p.title)).sort((a,b)=>openerRank(a)-openerRank(b));
    if(!op.length) return false; groups=[{key:'opener', label:'🎬 Show opener audio · supercut and comedy', picks:op}]; }
  else {
    groups=groups.map(g=>({...g, picks:freshOf(g.picks)})).filter(g=>g.picks.length);
  }
  const allG=groups.flatMap(g=>g.picks); const left=allG.filter(p=>!clipUsed(p)).length;
  const wrap=h('div',{className:'cltrack'});
  wrap.append(h('div',{className:'cltop'}, h('span',{className:'n'}, String(left)), h('span',{}, ' of '+allG.length+' left'), h('span',{className:'d'}, ' · '+nice(clipDate()))));
  const card=(p, used)=>{ const s=cst(p.id); const dn=audioDone(p); used=!!dn;
    const c=h('article',{className:'clc'+((s.s||s.p)?' sampled':'')+(dn?' played aired':'')+(used?' used':''), 'data-id':p.id, 'data-akey':audioKey(p), 'data-arch':isArch(p)?'1':'', 'data-saved':p.heldFrom||''});
    const airCtl=(typeof clipAirBtn==='function')?clipAirBtn(p):airBtn('clip:'+p.id, readable(p.title), 'clips', true, p.body);
    const pinCtl=(typeof audioPinBtn==='function')?audioPinBtn(p):null;
    const tags=h('div',{className:'ctags cctrls'}, pinCtl, h('span',{className:'ctk'}, airCtl, typeof holdBtn==='function'?holdBtn(p):null));
    const main=h('div',{className:'cmain'});
    const setupTxt=(typeof clipSetupOf==='function'?clipSetupOf(p):'')||String(p.setup||p.leadIn||p.leadin||p.summary||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
    const two=(typeof clipLinesOf==='function')?clipLinesOf(p):null;   /* +cliplines */
    if(two){ const tb=h('div',{className:'csetup clines'});
      if(two.d) tb.append(h('div',{className:'cline cwhat'}, h('span',{className:'clab'}, 'What it is: '), two.d));
      if(two.l) tb.append(h('div',{className:'cline clead'}, h('span',{className:'clab'}, 'Lead-in: '), two.l));
      main.append(tb); }
    else if(setupTxt) main.append(h('div',{className:'csetup'}, setupTxt));
    const flagTxt=String(p.flag||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
    if(flagTxt) main.append(h('div',{className:'cflag'+(p.skip?' skip':'')}, flagTxt));
    main.append(h('div',{className:'ctitle'}, ...clipTitleParts(p)));
    const srcUrl=(typeof clipSourceUrl==='function')?clipSourceUrl(p):String(p.source||p.src||'');
    if(srcUrl && /^https?:/i.test(srcUrl)){ const cred=String(p.credit||'').replace(/<[^>]+>/g,' ').trim(); const lab=cred?('Source: '+cred):'Source';
      main.append(h('a',{className:'csrc', href:srcUrl, target:'_blank', rel:'noopener noreferrer', title:lab, 'aria-label':lab}, h('span',{'aria-hidden':'true'},'↗'), ' Source')); }
    const url=(p.heldFrom && typeof heldAudioUrl==='function' && heldAudioUrl(p)) || clipAudioUrl(p.audio);
    if(url){ const pl=makePlayer(p.title, url, '', true, p.id, clipSecsOf(p)); if(p.heldFrom || isArch(p) || clipOlder(p, clipDate(), clipDate())) pl.classList.add('older'); main.append(pl); }
    else if(p.ready) main.append(h('div',{className:'cfile'}, 'Audio not online yet'));
    clipFillDur(c, p, url);
    main.append(tags);
    c.append(main); return c; };
  for(const g of groups){ if(!g.picks.length) continue; const gl=g.picks.filter(p=>!clipUsed(p)); const ordered=audioPinSort(g.picks);
    wrap.append(h('div',{className:'clgh'}, g.label, h('span',{className:'cc'}, gl.length+' of '+g.picks.length+' left')));
    if(!gl.length) wrap.append(h('div',{className:'cldone'}, '✓ All aired'));
    ordered.forEach(p=>wrap.append(card(p,clipUsed(p)))); }
  if(!opts.opener){
    const archived=archOf(all);
    if(archived.length){
      const by={};
      archived.forEach(p=>{ const d=typeof clipArchiveDate==='function'?clipArchiveDate(p):clipDate(); (by[d]=by[d]||[]).push(p); });
      const dates=Object.keys(by).sort().reverse();
      const det=h('details',{className:'clarch', id:'clipArchive'});
      det.append(h('summary',{}, 'Archive ('+archived.length+' clip'+(archived.length===1?'':'s')+' from earlier days)'));
      det.append(h('div',{className:'hint'}, 'These already ran on an earlier sheet. Still playable, just not in today’s main list.'));
      for(const d of dates){
        det.append(h('div',{className:'clgh'}, 'Archive · '+nice(d), h('span',{className:'cc'}, String(by[d].length))));
        airedLast(by[d]).forEach(p=>det.append(card(p, clipUsed(p))));
      }
      wrap.append(det);
    }
  }
  if(!opts.opener){ try{ if(typeof hsWantTomorrowClips==='function') hsWantTomorrowClips();
      const tmr=(typeof hsTomorrowClips==='function'&&hsTomorrowClips())||[];
      if(tmr.length){ wrap.append(h('div',{className:'clgh cltmr'}, '📅 '+(typeof hsTomorrowLabel==='function'?hsTomorrowLabel():'Tomorrow'), h('span',{className:'cc'}, tmr.length+' ready')));
        tmr.forEach(raw=>{ const p=Object.assign({id:String(raw.id||raw.file||''), title:raw.title||raw.file||'Clip', audio:raw.audio||raw.file||'', file:raw.file||'', ready:raw.ready!==false, sec:'clips'}, raw);
          wrap.append(card(p, false)); }); }
    }catch(e){} }
  view.append(wrap); return true; }
function rerender(){ const y=scrollY; renderView(); window.scrollTo(0,y); }

/* ================= ⏭ Hold for tomorrow (per clip id, per sheet date; synced as hd:<date>:<id>) ================= */
var holds=lsGet('hs:holds', {}); if(!holds || typeof holds!=='object' || Array.isArray(holds)) holds={};
function holdSave(){ const dates=[...new Set(Object.keys(holds).map(k=>k.slice(0,10)))].sort().slice(-21); holds=Object.fromEntries(Object.entries(holds).filter(([k])=>dates.includes(k.slice(0,10)))); lsSet('hs:holds', holds); }
function isHeld(d,id){ if(!d||!id) return false; const ids=[...audioFamily(id).ids]; const chk=b=>ids.some(i=>!!((holds[b]||{})[i])); if(chk(d)) return true; if(d.indexOf('#')<0) return holdBucketsOn(d).some(chk); return false; }
function holdSet(p, on){ const d=p.heldBucket || (p.heldFrom?holdBucket(p.heldFrom):null) || holdBucketsOn(clipDate()).find(b=>(holds[b]||{})[p.id]) || holdBucket(clipDate());
  holds[d]=holds[d]||{};
  if(on){ if(!audioFamily(p).ids.size || ![...audioFamily(p).ids].some(i=>holds[d][i])) holds[d][p.id]={t:new Date().toISOString(), title:String(p.title||'').slice(0,200), audio:p.audio||'', file:p.file||'', slot:p.slot||'', body:String(p.body||'').slice(0,1200), sec:p.sec||''}; }
  else { audioFamily(p).ids.forEach(i=>{ delete holds[d][i]; }); delete holds[d][p.id]; if(!Object.keys(holds[d]).length) delete holds[d]; }
  holdSave(); document.querySelectorAll('[data-hold]').forEach(holdPaint); }
function holdPaint(b){ const [d,id]=b.dataset.hold.split('|'); const on=isHeld(d,id); b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on));
  b.querySelector('.ab').textContent=on?'✓':''; b.querySelector('.at').textContent=on?(b.dataset.from?'Holding':'Held ⏭'):'⏭ Hold'; b.title=on?'Held for tomorrow (tap to release)':'Hold for tomorrow'; }
function holdBtn(p){ const d=p.heldBucket || (p.heldFrom?holdBucket(p.heldFrom):holdBucket(clipDate()));
  const b=h('button',{className:'airbtn sm holdbtn', type:'button', title:'Keep this clip for the next show'}, h('span',{className:'ab','aria-hidden':'true'}), h('span',{className:'at'}));
  b.dataset.hold=d+'|'+p.id; if(p.heldFrom) b.dataset.from='1'; holdPaint(b);
  b.onclick=e=>{ e.stopPropagation(); e.preventDefault(); tapHaptic(); const was=isHeld(d,p.id); holdSet(p,!was);
    if(!was) toast('⏭ Held for tomorrow: '+String(p.title).slice(0,40), ()=>holdSet(p,false)); else if(p.heldFrom) rerender(); };
  return b; }
function heldAudioUrl(p){ if(!p.file) return null; const ie=indexEntry(p.heldFrom); if(!isHttp || !ie || !Array.isArray(ie.files) || !ie.files.includes(p.file)) return null; return hsMediaBase()+'clips/'+p.heldFrom+'/'+p.file; }
function airedSince(d, id, today){ const from=holdDateOf(d), to=holdDateOf(today||clipDate()); return Object.keys(air||{}).some(x=>{ const dx=holdDateOf(x); return dx>from && dx<to && air[x] && air[x]['clip:'+id]; }) || Object.keys(clipState||{}).some(x=>{ const dx=holdDateOf(x); return dx>from && dx<to && clipState[x] && clipState[x][id] && clipState[x][id].p; }); }   // aired on a later show day (today's airing keeps it visible, ticked)
// clips held on an earlier sheet (last 7 days) that today's sheet doesn't already include, and that haven't aired since
function heldIncoming(todayPicks){ const today=clipDate(); const cut=(typeof shiftWeekday==='function')?shiftWeekday(today,-1):new Date(new Date(today+'T12:00:00Z').getTime()-864e5).toISOString().slice(0,10); /* saves carry to the next show day only */
  const me=(typeof profileId==='function'&&profileId())||'truce';
  const ids=new Set((todayPicks||[]).map(p=>p.id)), files=new Set((todayPicks||[]).map(p=>p.file).filter(Boolean)), out=[];
  const until=etParts().date>today?etParts().date:today;
  for(const bucket of Object.keys(holds||{}).sort().reverse()){
    const d=holdDateOf(bucket); if(d>=today || d<cut) continue;
    if(holdProfileOf(bucket)!==me) continue;
    for(const [id,o] of Object.entries(holds[bucket]||{})){
      if(!o || ids.has(id) || (o.file && files.has(o.file)) || airedSince(d,id,until) || out.some(x=>x.id===id || (o.file && x.file===o.file))) continue;
      out.push({id, slot:o.slot||'', title:o.title||'Clip', body:o.body||'', audio:o.audio||'', file:o.file||'', ready:false, src:/^https?:/.test(o.audio||'') && !/\.(mp3|m4a|wav|aac|ogg)(\?|$)/i.test(o.audio)?o.audio:'', heldFrom:d, heldBucket:bucket, sec:o.sec||''}); } }
  return out; }
function heldGroups(list){ const by={}; list.forEach(p=>{ (by[p.heldFrom]=by[p.heldFrom]||[]).push(p); });
  return Object.keys(by).sort().reverse().map(d=>({key:'held:'+d, label:'⏭ Held from '+nice(d), picks:by[d]})); }

/* ================= 📥 Saved for Show (Android share target → ./?title=&text=&url=) ================= */
var savedMap=lsGet('hs:saved', {}); if(!savedMap || typeof savedMap!=='object' || Array.isArray(savedMap)) savedMap={};
const SAVE_CATS=[['buzz','Buzz'],['news','News'],['clip','Clip/Audio'],['bit','Bit idea'],['flash','Flashback'],['other','Other']];
const saveCatLabel=c=>(SAVE_CATS.find(x=>x[0]===c)||SAVE_CATS[5])[1];
/* Truce, Dec 28: AJ's saves are for AJ. They never show on another host's tab, nor on the AJ tab of a device set up as Courtney's or Cali's. */
function savedPrivate(o){ if((o.profile||'truce')!=='truce') return false; const prof=(typeof profileId==='function'&&profileId())||'truce', role=(typeof deviceRole==='function'&&deviceRole())||''; return prof!=='truce' || role==='courtney' || role==='callie'; }
function savedList(){ const prof=(typeof profileId==='function'&&profileId())||'truce'; const all=prof==='callie';   // v59p-chunk2: Cali sees the other hosts' saves, except AJ's
  return Object.entries(savedMap||{}).filter(([,o])=>o&&typeof o==='object' && !savedPrivate(o) && (all || (o.profile||'truce')===prof)).map(([id,o])=>({id,...o})).sort((a,b)=>String(b.at||'').localeCompare(String(a.at||''))); }
function saveStore(){ lsSet('hs:saved', savedMap); }
function extractUrl(t){ const m=String(t||'').match(/https?:\/\/[^\s<>"'”’)\]]+/i); return m?m[0].replace(/[.,;:!?]+$/,''):''; }
function parseShare(sp){ const title=(sp.get('title')||'').trim(), text=(sp.get('text')||'').trim(); let url=(sp.get('url')||'').trim();
  if(!/^https?:\/\//i.test(url)) url=extractUrl(text)||extractUrl(title)||url;
  let rest=text; if(url) rest=rest.split(url).join(' ').replace(/\s+/g,' ').trim();
  let t=title; if(!t || t===url) t=rest.slice(0,140); if(!t && url){ try{ t=new URL(url).hostname.replace(/^www\./,''); }catch(_){ t=url; } }
  const note=(rest && rest!==t) ? rest : '';
  const host=(()=>{ try{ return new URL(url).hostname; }catch(_){ return ''; } })();
  const cat=/youtube|youtu\.be|tiktok|soundcloud|spotify|instagram\.com\/(reel|p|tv|reels)\//i.test(host+' '+url)?'clip':'buzz';
  return {title:t, url, note, cat}; }
/* v59n: whose show a save belongs to.
   Share-menu saves: pinned phone → that person; unpinned or studio → AJ.
   Never the open host tab and never the shift clock. The "For whose show"
   radios still let him send one to Courtney or Cali on purpose.
   Manual ＋ Add still defaults to the pinned owner, or the host you're viewing. */
function saveOwnerDefault(pre){ const r=(typeof deviceRole==='function'&&deviceRole())||''; const pers=['truce','courtney','callie'];
  if(pre && pre.src==='share') return pers.includes(r)?r:'truce';
  if(pers.includes(r)) return r;
  return (typeof profileId==='function'&&profileId())||'truce'; }
function saveOwnerName(id){ return (typeof showTabLabel==='function'?showTabLabel(id):id)+(/s$/i.test(id)?"'":"'s")+' show'; }
function openSave(pre, id){ const b=$('#saveBody'); b.innerHTML=''; const o=id?savedMap[id]:null; const d=Object.assign({title:'',url:'',note:'',cat:'buzz'}, o||pre||{});
  let owner=o?(o.profile||'truce'):saveOwnerDefault(pre);   // editing never moves an item to another show unless picked
  $('#saveTitle').textContent=id?'✏️ Edit saved item':'📥 Save for show';
  const ti=h('input',{type:'text', value:d.title, placeholder:'Title', 'aria-label':'Title'});
  const ur=h('input',{type:'url', value:d.url, placeholder:'https://…', 'aria-label':'Link', autocapitalize:'off', spellcheck:false});
  const nt=h('textarea',{rows:3, placeholder:'Note (optional): why it fits the show', 'aria-label':'Note'}); nt.value=d.note||'';
  let cat=d.cat; const cats=h('div',{className:'svcats', role:'radiogroup', 'aria-label':'Category'});
  const drawCats=()=>{ cats.innerHTML=''; SAVE_CATS.forEach(([k,l])=>{ const c=h('button',{type:'button', className:'svcat'+(k===cat?' on':''), role:'radio', 'aria-checked':String(k===cat)}, l); c.onclick=()=>{ tapHaptic(); cat=k; drawCats(); }; cats.append(c); }); }; drawCats();
  const owns=h('div',{className:'svcats svowner', role:'radiogroup', 'aria-label':'Whose show'});
  const drawOwns=()=>{ owns.innerHTML=''; [['truce','AJ'],['courtney','Courtney'],['callie','Cali']].forEach(([k,l])=>{ const c=h('button',{type:'button', className:'svcat'+(k===owner?' on':''), role:'radio', 'aria-checked':String(k===owner)}, l); c.dataset.owner=k; c.onclick=()=>{ tapHaptic(); owner=k; drawOwns(); }; owns.append(c); }); }; drawOwns();
  const save=h('button',{type:'button', className:'svsave'}, id?'💾 Save changes':'📥 Save');
  save.onclick=()=>{ const title=ti.value.trim(), url=ur.value.trim(); if(!title && !url){ ti.focus(); return; }
    const now=new Date().toISOString(); const k=id||('s'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)), was=savedMap[k]?Object.assign({},savedMap[k]):null;
    savedMap[k]=Object.assign({}, savedMap[k]||{at:now, src:pre&&pre.src||'manual'}, {title:title||url, url, note:nt.value.trim(), cat, upd:now, profile:owner}); if(!savedMap[k].used) savedMap[k].used=false;
    if(!id && !savedMap[k].by) savedMap[k].by=(typeof deviceRole==='function'&&deviceRole())||'unpinned';
    const here=(typeof profileId==='function'&&profileId())||'truce';
    saveStore(); $('#saveModal').classList.remove('on'); toast(id?'Saved changes':(owner===here?'📥 Saved for show':'📥 Saved to '+saveOwnerName(owner)), ()=>{ if(was) savedMap[k]=Object.assign(was,{upd:new Date().toISOString()}); else delete savedMap[k]; saveStore(); renderTabs(); if(state.tab==='saved') rerender(); }, 'saved:'+k); if(state.tab==='saved') rerender(); else renderTabs(); };
  b.append(h('label',{},'Title'), ti, h('label',{},'Link'), ur, h('label',{},'Note'), nt, h('label',{},'Category'), cats, h('label',{},'For whose show'), owns,
    h('div',{className:'rowb'}, save, h('button',{type:'button', on:{click:()=>$('#saveModal').classList.remove('on')}}, 'Cancel')));
  $('#saveModal').classList.add('on'); }
function savedDel(id){ const o=savedMap[id]; if(!o) return; delete savedMap[id]; saveStore(); renderTabs(); rerender();
  toast('Deleted “'+String(o.title||'').slice(0,40)+'”', ()=>{ savedMap[id]=o; saveStore(); rerender(); }); }
function savedUsed(id){ const o=savedMap[id]; if(!o) return; o.used=!o.used; o.usedAt=o.used?new Date().toISOString():null; o.upd=new Date().toISOString(); saveStore(); renderTabs(); rerender(); }
function renderSaved(view){
  view.append(mk('div',{className:'catline'},'From your Share menu · '+saveOwnerName((typeof profileId==='function'&&profileId())||'truce')), mk('h2',{},'📥 Saved for Show'));
  const add=mk('button',{type:'button', className:'svadd'},'＋ Add a link or idea'); add.onclick=()=>{ tapHaptic(); openSave({cat:'bit'}); }; view.append(add);
  if(hsAllHosts()){ try{ view.append(renderWorkOnAll()); }catch(e){} }
  const L=savedList(); if(!L.length){ view.append(mk('p',{className:'hint'},'Nothing saved yet. In YouTube, TikTok, Facebook or Chrome tap Share → Hot Sheet, and it lands here.')); return; }
  const fmtD=iso=>{ try{ return new Date(iso).toLocaleString([], {month:'short', day:'numeric', hour:'numeric', minute:'2-digit', timeZone:TZ}); }catch(_){ return ''; } };
  for(const it of L){ const c=mk('div',{className:'svitem'+(it.used?' used':'')});
    const main=mk(it.url?'a':'div',{className:'svmain'}); if(it.url){ main.href=it.url; main.target='_blank'; main.rel='noopener'; }
    let host=''; try{ host=it.url?new URL(it.url).hostname.replace(/^www\./,''):''; }catch(_){}
    main.append(mk('div',{className:'svt'}, it.title||it.url||'(untitled)'), mk('div',{className:'svm'}, saveCatLabel(it.cat)+' · saved '+fmtD(it.at)+(host?' · '+host:'')+(it.used?' · ✓ used':'')));
    if(hsAllHosts()) main.append(mk('div',{className:'svwho'}, '📥 Filed by '+hsWhoName(it.by||it.profile)+' · for '+saveOwnerName(it.profile||'truce')));
    if(it.note) main.append(mk('div',{className:'svn'}, it.note));
    const acts=mk('div',{className:'svacts'});
    const u=mk('button',{type:'button', className:'svu'+(it.used?' on':''), 'aria-pressed':String(!!it.used)}, it.used?'✓ Used':'Mark used'); u.onclick=()=>{ tapHaptic(); savedUsed(it.id); };
    const e=mk('button',{type:'button'},'✏️ Edit'); e.onclick=()=>{ tapHaptic(); openSave(null, it.id); };
    const d=mk('button',{type:'button', className:'danger'},'🗑'); d.setAttribute('aria-label','Delete'); d.onclick=()=>{ tapHaptic(); savedDel(it.id); };
    acts.append(u,e,d); c.append(main, acts); view.append(c); } }
function handleShareLaunch(){ try{ const sp=new URLSearchParams(location.search);
    if(!(sp.has('share') || sp.has('title') || sp.has('text') || sp.has('url'))) return;
    const pre=parseShare(sp); pre.src='share';
    history.replaceState(null, '', location.pathname+location.hash);   // clean the URL so a reload doesn't re-open it
    if(pre.title||pre.url||pre.note) setTimeout(()=>openSave(pre), 300); }catch(_){} }
$('#saveModal').addEventListener('click',e=>{ if(e.target.id==='saveModal') $('#saveModal').classList.remove('on'); });
handleShareLaunch();

/* ================= cross-device sync (sync code → extendsclass JSON bin, device-local key) ================= */
const SYNC_API=HS_API ? HS_API+'/bin' : 'https://extendsclass.com/api/json-storage/bin';
var syncRetryN=0, syncRetryT=null;
var syncCfg=hsHides('sync')?null:lsGet('hs:sync', null); var syncMeta=lsGet('hs:syncMeta', {stamps:{}, last:{}}); var syncBusy=false, syncAgain=false, syncT=null;
function syncAllowPhoneKey(k){ return typeof k==='string' && (k.indexOf('jn:')===0 || k.indexOf('jnw:')===0 || k.indexOf('gd:')===0 || k.indexOf('gdw:')===0 || k.indexOf('su:')===0 || k.indexOf('suw:')===0 || k.indexOf('gwq:')===0 || k.indexOf('gww:')===0); }   /* v59p-jonassync +giveaways: phones only on qualifier/winner keys, never gwa: */
function syncStringify(body){ function walk(v, allow){ if(v==null || typeof v!=='object') return v; if(Array.isArray(v)) return v.map(x=>walk(x, allow)); const out={}; for(const [k,val] of Object.entries(v)){ if(k==='phone' && !allow) continue; out[k]=walk(val, allow || syncAllowPhoneKey(k)); } return out; } return JSON.stringify(walk(body, false)); }
function syncSnap(){ const m={};
  for(const [id,o] of Object.entries(spOv.items||{})) m['sp:'+id]=o;
  for(const [k,v] of Object.entries(spOv.settings||{})) if(v!=null) m['ss:'+k]=v;
  for(const [id,o] of Object.entries(cdOv.items||{})) m['cd:'+id]=o;
  for(const [d,r] of Object.entries(reads||{})) for(const [id,t] of Object.entries(r||{})) m['rd:'+d+':'+id]=t;
  for(const [d,r] of Object.entries(clipState||{})) for(const [id,o] of Object.entries(r||{})) m['cl:'+d+':'+id]=o;
  for(const [id,o] of Object.entries((stOv&&stOv.reads)||{})) m['sr:'+id]=o;
  for(const [id,o] of Object.entries(stOv.liners||{})) m['sl:'+id]=o;
  for(const [k,v] of Object.entries(stOv.settings||{})) if(v!=null) m['st:'+k]=v;
  for(const [d,r] of Object.entries(linerUsed||{})) for(const [id,t] of Object.entries(r||{})) m['lu:'+d+':'+id]=t;
  for(const [d,r] of Object.entries(air||{})) for(const [id,o] of Object.entries(r||{})) m['ai:'+d+':'+id]=o;
  for(const [id,o] of Object.entries((typeof savedMap!=='undefined'&&savedMap)||{})) m['sv:'+id]=o;
  for(const [d,r] of Object.entries((typeof holds!=='undefined'&&holds)||{})) for(const [id,o] of Object.entries(r||{})) m['hd:'+d+':'+id]=o;
  for(const [id,o] of Object.entries((typeof gvOv!=='undefined'&&gvOv&&gvOv.items)||{})) m['gv:'+id]=o;
  /* v59p-jonassync: other giveaway winners (hs:gvWins / gw:) stay on this device: never put in the shared bin */
  /* Jonas qualifier names+phones+locks+labels and Jonas winners flatten to jn:/jnd:/jns:/jnw: below; never the hs:jonasQual blob */
  /* Trending audio pins (hs:audioPins:<profileId>) stay on this device, per host: never put in the shared bin, no who/when */
  if(typeof jqSyncSnap==='function') jqSyncSnap(m);   /* v59p-jonassync */
  if(typeof gdSyncSnap==='function') gdSyncSnap(m);   /* v59t-gavin */
  if(typeof sugSyncSnap==='function') sugSyncSnap(m);   /* +sugarcontest: su:/suk:/suw: */
  if(typeof egSyncSnap==='function') egSyncSnap(m);   /* +giveaways: gwa:/gwq:/gww: — not gw: (scrubbed) */
  for(const [id,o] of Object.entries(b59Chase||{})) m['ch:'+id]=o;
  for(const [pf,r] of Object.entries((typeof b59MP!=='undefined'&&b59MP)||{})) for(const [id,o] of Object.entries(r||{})) m['mpl:'+pf+':'+id]=o;
  for(const [id,o] of Object.entries((typeof b59CQ!=='undefined'&&b59CQ)||{})) m['cq:'+id]=o;
  for(const [d,o] of Object.entries((typeof b59CSong!=='undefined'&&b59CSong)||{})) m['csg:'+d]=o;
  { const pr=deviceRole(), pa=LS.getItem('hs:pairedAt'); if(pr && pa) m['pair:'+pr]={role:pr, at:pa}; }   // which roles have paired (read by tools/make_station_sync.py --check)
  for(const [id,o] of Object.entries((typeof guOv!=='undefined'&&guOv&&guOv.items)||{})) m['gu:'+id]=o;
  for(const [d,r] of Object.entries((typeof songPicks!=='undefined'&&songPicks)||{})) for(const [id,o] of Object.entries(r||{})) m['sk:'+d+':'+id]=o;
  for(const [d,r] of Object.entries((typeof buzzRemix!=='undefined'&&buzzRemix)||{})) for(const [id,o] of Object.entries(r||{})) m['bx:'+d+':'+id]=o;
  for(const [d,r] of Object.entries((typeof storyRemix!=='undefined'&&storyRemix)||{})) for(const [id,o] of Object.entries(r||{})) m['sx:'+d+':'+id]=o;
  for(const [d,r] of Object.entries((typeof moviePicks!=='undefined'&&moviePicks)||{})) m['mp:'+d]=r;
  for(const [b,r] of Object.entries((typeof guMentions!=='undefined'&&guMentions)||{})) for(const [id,t] of Object.entries(r||{})) m['gm:'+b+':'+id]=t;
  for(const [id,o] of Object.entries((typeof weekCal!=='undefined'&&weekCal&&weekCal.items)||{})) m['wc:'+id]=o;
  for(const [id,v] of Object.entries((typeof weekCal!=='undefined'&&weekCal&&weekCal.hidden)||{})) if(v) m['wh:'+id]=v;
  for(const [id,v] of Object.entries((typeof weekCal!=='undefined'&&weekCal&&weekCal.allByProfile)||{})) if(v) m['wa:'+id]=v;
  if(typeof evSyncSnap==='function') evSyncSnap(m);   /* evRebuild */
  for(const [d,r] of Object.entries((typeof remixSt!=='undefined'&&remixSt)||{})) for(const [id,o] of Object.entries(r||{})) m['rx:'+d+':'+id]=o;
  for(const [prof,days] of Object.entries((typeof hsFlags!=='undefined'&&hsFlags)||{})) for(const [day,recs] of Object.entries(days||{})) for(const [id,o] of Object.entries(recs||{})) if(o) m['fl:'+prof+':'+day+':'+id]=o;
  for(const [prof,r] of Object.entries((typeof storyKeep!=='undefined'&&storyKeep&&storyKeep.pins)||{})) for(const [id,o] of Object.entries(r||{})) m['kp:'+prof+':'+id]=o;
  for(const [prof,r] of Object.entries((typeof storyKeep!=='undefined'&&storyKeep&&storyKeep.saves)||{})) for(const [id,o] of Object.entries(r||{})) m['ks:'+prof+':'+id]=o;
  for(const [id,v] of Object.entries((typeof tabPrefs==='function'?tabPrefs():lsGet('hs:tabByProfile',{}))||{})) if(v) m['tb:'+id]=v;
  for(const [k,o] of Object.entries((typeof r1Locks!=='undefined'&&r1Locks)||{})) m['lk:'+k]=o;
  for(const [b,r] of Object.entries(b59Bricks||{})) for(const [id,o] of Object.entries(r||{})) m['bk:'+b+':'+id]=o;
  for(const [b,r] of Object.entries(b59Got||{})) for(const [id,o] of Object.entries(r||{})) m['gi:'+b+':'+id]=o;
  for(const [b,r] of Object.entries(b59Log||{})) for(const [id,o] of Object.entries(r||{})) m['rl:'+b+':'+id]=o;
  for(const [b,r] of Object.entries((typeof r1Skip!=='undefined'&&r1Skip)||{})) for(const [id,o] of Object.entries(r||{})) m['us:'+b+':'+id]=o;
  const od=lsGet('hs:openerDraft',{})||{};
  if(od.byProfile){ for(const [id,v] of Object.entries(od)) if(id!=='byProfile' && v) m['od:'+id]=v; }
  else if(od.date||od.text) m['od:truce']=od;
  for(const [d,r] of Object.entries((typeof studioqRemix!=='undefined'&&studioqRemix)||{})) for(const [id,o] of Object.entries(r||{})) m['qr:'+d+':'+id]=o;
  for(const [d,r] of Object.entries((typeof studioqPins!=='undefined'&&studioqPins)||{})) for(const [id,o] of Object.entries(r||{})) m['qp:'+d+':'+id]=o;
  if(typeof studioqHits!=='undefined'&&studioqHits) m['qh:all']=studioqHits;
  if(typeof ajNotesToday==='function' || (typeof hsAjNotes!=='undefined'&&hsAjNotes)){ const day=(hsAjNotes&&hsAjNotes.date)||((typeof etParts==='function'&&etParts().date)||''); const items=(hsAjNotes&&hsAjNotes.date===day&&Array.isArray(hsAjNotes.items))?hsAjNotes.items.slice(-40):[]; if(day&&items.length) m['ajn:'+day]=items; }   /* v59p-caliview */
  return m; }
function syncApply(key, val){ const del=(val==='~'||val===undefined); const i=key.indexOf(':'); const kind=key.slice(0,i), rest=key.slice(i+1);
  const two=()=>{ const j=rest.indexOf(':'); return [rest.slice(0,j), rest.slice(j+1)]; };
  if((kind==='evp'||kind==='evh'||kind==='evo') && typeof evSyncApply==='function'){ evSyncApply(kind, rest, val, del); return; }   /* evRebuild */
  if((kind==='jn'||kind==='jnd'||kind==='jns'||kind==='jnw') && typeof jqSyncApply==='function'){ jqSyncApply(kind, rest, val, del); return; }   /* v59p-jonassync */
  if((kind==='gd'||kind==='gdk'||kind==='gdw') && typeof gdSyncApply==='function'){ gdSyncApply(kind, rest, val, del); return; }   /* v59t-gavin */
  if((kind==='su'||kind==='suk'||kind==='suw') && typeof sugSyncApply==='function'){ sugSyncApply(kind, rest, val, del); return; }   /* +sugarcontest */
  if((kind==='gwa'||kind==='gwq'||kind==='gww') && typeof egSyncApply==='function'){ egSyncApply(kind, rest, val, del); return; }   /* +giveaways */
  if(kind==='sp'){ spOv.items=spOv.items||{}; if(del) delete spOv.items[rest]; else spOv.items[rest]=val; }
  else if(kind==='ss'){ spOv.settings=spOv.settings||{}; if(del) delete spOv.settings[rest]; else spOv.settings[rest]=val; }
  else if(kind==='cd'){ cdOv.items=cdOv.items||{}; if(del) delete cdOv.items[rest]; else cdOv.items[rest]=val; }
  else if(kind==='rd'){ const [d0,id]=two(); const d=typeof normalizeShiftKey==='function'?normalizeShiftKey(d0,val):d0; reads[d]=reads[d]||{}; if(del) delete reads[d][id]; else reads[d][id]=val; if(d!==d0 && reads[d0]) delete reads[d0][id]; }
  else if(kind==='cl'){ const [d,id]=two(); clipState[d]=clipState[d]||{}; if(del) delete clipState[d][id]; else clipState[d][id]=val; }
  else if(kind==='sr'){ stOv.reads=stOv.reads||{}; if(del) delete stOv.reads[rest]; else stOv.reads[rest]=val; }
  else if(kind==='sl'){ stOv.liners=stOv.liners||{}; if(del) delete stOv.liners[rest]; else stOv.liners[rest]=val; }
  else if(kind==='st'){ stOv.settings=stOv.settings||{}; if(del) delete stOv.settings[rest]; else stOv.settings[rest]=val; }
  else if(kind==='lu'){ const [d0,id]=two(); const d=typeof normalizeShiftKey==='function'?normalizeShiftKey(d0,val):d0; linerUsed[d]=linerUsed[d]||{}; if(del) delete linerUsed[d][id]; else linerUsed[d][id]=val; if(d!==d0 && linerUsed[d0]) delete linerUsed[d0][id]; }
  else if(kind==='ai'){ const [d0,id]=two(); const when=val&&typeof val==='object'?val.t:val; const d=typeof normalizeShiftKey==='function'?normalizeShiftKey(d0,when):d0; air[d]=air[d]||{}; if(del) delete air[d][id]; else { air[d][id]=(val&&typeof val==='object')?Object.assign({},val,{sh:val.sh||parseBucketDate(d).shift}):val; } if(d!==d0 && air[d0]) delete air[d0][id]; }
  else if(kind==='sv'){ if(del) delete savedMap[rest]; else savedMap[rest]=val; }
  else if(kind==='hd'){ const [d,id]=two(); holds[d]=holds[d]||{}; if(del) delete holds[d][id]; else holds[d][id]=val; if(!Object.keys(holds[d]).length) delete holds[d]; }
  else if(kind==='gv'){ gvOv=gvOv||{items:{}}; gvOv.items=gvOv.items||{}; if(del) delete gvOv.items[rest]; else gvOv.items[rest]=val; }
  else if(kind==='ch'){ if(del) delete b59Chase[rest]; else b59Chase[rest]=val; try{ LS.setItem('hs:chase', JSON.stringify(b59Chase)); }catch(e){} if(typeof renderView==='function' && state.tab==='news') setTimeout(renderView,0); }
  else if(kind==='mpl'){ const [pf,id]=two(); b59MP=b59MP||{}; b59MP[pf]=b59MP[pf]||{}; if(del) delete b59MP[pf][id]; else b59MP[pf][id]=val; if(!Object.keys(b59MP[pf]).length) delete b59MP[pf]; b59MPArtCache=null; try{ LS.setItem('hs:manualPlays', JSON.stringify(b59MP)); }catch(e){} }
  else if(kind==='cq'){ b59CQ=b59CQ||{}; if(del) delete b59CQ[rest]; else b59CQ[rest]=val; try{ LS.setItem('hs:caliQueue', JSON.stringify(b59CQ)); }catch(e){} if(typeof renderView==='function' && /^cal_/.test(state.tab||'')) setTimeout(renderView,0); }
  else if(kind==='csg'){ b59CSong=b59CSong||{}; if(del) delete b59CSong[rest]; else b59CSong[rest]=val; try{ LS.setItem('hs:calSong', JSON.stringify(b59CSong)); }catch(e){} }
  else if(kind==='pair'){ /* informational: other devices only read it */ }
  else if(kind==='gw'){ /* other giveaway winners stay device-local: ignore leftover gw: keys */ }
  else if(kind==='gu'){ guOv=guOv||{items:{}}; guOv.items=guOv.items||{}; if(del) delete guOv.items[rest]; else guOv.items[rest]=val; }
  else if(kind==='sk'){ const [d,id]=two(); songPicks=songPicks||{}; songPicks[d]=songPicks[d]||{}; if(del) delete songPicks[d][id]; else songPicks[d][id]=val; if(!Object.keys(songPicks[d]).length) delete songPicks[d]; }
  else if(kind==='bx'){ const [d,id]=two(); buzzRemix=buzzRemix||{}; buzzRemix[d]=buzzRemix[d]||{}; if(del) delete buzzRemix[d][id]; else buzzRemix[d][id]=val; if(!Object.keys(buzzRemix[d]).length) delete buzzRemix[d]; }
  else if(kind==='sx'){ const [d,id]=two(); storyRemix=storyRemix||{}; storyRemix[d]=storyRemix[d]||{}; if(del) delete storyRemix[d][id]; else storyRemix[d][id]=val; if(!Object.keys(storyRemix[d]).length) delete storyRemix[d]; }
  else if(kind==='mp'){ moviePicks=moviePicks||{}; if(del) delete moviePicks[rest]; else moviePicks[rest]=val; }
  else if(kind==='gm'){ const [b,id]=two(); guMentions=guMentions||{}; guMentions[b]=guMentions[b]||{}; if(del) delete guMentions[b][id]; else guMentions[b][id]=val; if(!Object.keys(guMentions[b]).length) delete guMentions[b]; }
  else if(kind==='wc'){ weekCal=weekCal||{items:{},hidden:{}}; weekCal.items=weekCal.items||{}; if(del) delete weekCal.items[rest]; else weekCal.items[rest]=val; }
  else if(kind==='wh'){ weekCal=weekCal||{items:{},hidden:{}}; weekCal.hidden=weekCal.hidden||{}; if(del) delete weekCal.hidden[rest]; else weekCal.hidden[rest]=val; }
  else if(kind==='wa'){ weekCal=weekCal||{items:{},hidden:{},allByProfile:{}}; weekCal.allByProfile=weekCal.allByProfile||{}; if(del) delete weekCal.allByProfile[rest]; else weekCal.allByProfile[rest]=val; }
  else if(kind==='rx'){ const [d,id]=two(); remixSt=remixSt||{}; remixSt[d]=remixSt[d]||{}; if(del) delete remixSt[d][id]; else remixSt[d][id]=val; if(!Object.keys(remixSt[d]).length) delete remixSt[d]; }
  else if(kind==='fl'){ const j=rest.indexOf(':'); const prof=rest.slice(0,j), r2=rest.slice(j+1); const k=r2.indexOf(':'); const day=r2.slice(0,k), id=r2.slice(k+1);
    hsFlags=hsFlags||{}; hsFlags[prof]=hsFlags[prof]||{}; hsFlags[prof][day]=hsFlags[prof][day]||{};
    if(del) delete hsFlags[prof][day][id]; else hsFlags[prof][day][id]=val;
    if(!Object.keys(hsFlags[prof][day]).length) delete hsFlags[prof][day];
    if(!Object.keys(hsFlags[prof]).length) delete hsFlags[prof]; }
  else if(kind==='ajn'){ const day=String(rest||''); const today=(typeof etParts==='function'&&etParts().date)||''; hsAjNotes=hsAjNotes||{date:'', items:[]};
    if(del){ if(hsAjNotes.date===day) hsAjNotes={date:day, items:[]}; }
    else if(day && (!today || day===today)){ const inc=Array.isArray(val)?val:((val&&Array.isArray(val.items))?val.items:[]); const cur=(hsAjNotes.date===day&&Array.isArray(hsAjNotes.items))?hsAjNotes.items.slice():[]; const seen=new Set(cur.map(n=>[n.t,n.act,n.id||''].join('\t')));
      for(const n of inc){ if(!n||!n.act) continue; const k=[n.t,n.act,n.id||''].join('\t'); if(seen.has(k)) continue; seen.add(k); cur.push({id:String(n.id||'').slice(0,80), act:String(n.act), title:String(n.title||'').slice(0,80), sec:String(n.sec||''), t:n.t||new Date().toISOString()}); }
      cur.sort((a,b)=>String(a.t||'').localeCompare(String(b.t||''))); hsAjNotes={date:day, items:cur.slice(-40)}; } }   /* v59p-caliview */
  else if(kind==='kp'){ const [prof,id]=two(); storyKeep=storyKeep||{pins:{},saves:{}}; storyKeep.pins=storyKeep.pins||{}; storyKeep.pins[prof]=storyKeep.pins[prof]||{}; if(del) delete storyKeep.pins[prof][id]; else storyKeep.pins[prof][id]=val; if(!Object.keys(storyKeep.pins[prof]).length) delete storyKeep.pins[prof]; }
  else if(kind==='ks'){ const [prof,id]=two(); storyKeep=storyKeep||{pins:{},saves:{}}; storyKeep.saves=storyKeep.saves||{}; storyKeep.saves[prof]=storyKeep.saves[prof]||{}; if(del) delete storyKeep.saves[prof][id]; else storyKeep.saves[prof][id]=val; if(!Object.keys(storyKeep.saves[prof]).length) delete storyKeep.saves[prof]; }
  else if(kind==='lk'){ r1Locks=r1Locks||{}; if(del) delete r1Locks[rest]; else r1Locks[rest]=val; try{ LS.setItem('hs:songLocks', JSON.stringify(r1Locks)); }catch(e){} }
  else if(kind==='bk'||kind==='gi'||kind==='rl'){ const [b,id]=two(); const S=kind==='bk'?b59Bricks:kind==='gi'?b59Got:b59Log; S[b]=S[b]||{}; if(del) delete S[b][id]; else S[b][id]=val; if(!Object.keys(S[b]).length) delete S[b]; try{ LS.setItem(kind==='bk'?'hs:bricks':kind==='gi'?'hs:gotit':'hs:readlog', JSON.stringify(S)); }catch(e){} b59LearnCache=null; }
  else if(kind==='us'){ const [b,id]=two(); r1Skip=r1Skip||{}; r1Skip[b]=r1Skip[b]||{}; if(del) delete r1Skip[b][id]; else r1Skip[b][id]=val; if(!Object.keys(r1Skip[b]).length) delete r1Skip[b]; try{ LS.setItem('hs:r1Skip', JSON.stringify(r1Skip)); }catch(e){} }
  else if(kind==='tb'){ const o=lsGet('hs:tabByProfile',{}); if(del) delete o[rest]; else o[rest]=val; lsSet('hs:tabByProfile', o); }
  else if(kind==='od'){ const all=lsGet('hs:openerDraft',{})||{byProfile:true}; all.byProfile=true; if(del) delete all[rest]; else all[rest]=val; lsSet('hs:openerDraft', all); }
  else if(kind==='qr'){ const [d,id]=two(); studioqRemix=studioqRemix||{}; studioqRemix[d]=studioqRemix[d]||{}; if(del) delete studioqRemix[d][id]; else studioqRemix[d][id]=val; if(!Object.keys(studioqRemix[d]).length) delete studioqRemix[d]; try{ LS.setItem('hs:studioqRemix', JSON.stringify(studioqRemix)); }catch(e){} }
  else if(kind==='qp'){ const [d,id]=two(); studioqPins=studioqPins||{}; studioqPins[d]=studioqPins[d]||{}; if(del) delete studioqPins[d][id]; else studioqPins[d][id]=val; if(!Object.keys(studioqPins[d]).length) delete studioqPins[d]; try{ LS.setItem('hs:studioqPins', JSON.stringify(studioqPins)); }catch(e){} }
  else if(kind==='qh'){ studioqHits=del?{events:[]}:val; if(!studioqHits||typeof studioqHits!=='object') studioqHits={events:[]}; try{ LS.setItem('hs:studioqHits', JSON.stringify(studioqHits)); }catch(e){} } }
function hsDevId(){ let id=''; try{ id=LS.getItem('hs:devId')||''; }catch(e){}
  if(!id){ id=(typeof crypto!=='undefined' && crypto.randomUUID)?crypto.randomUUID():('d'+Date.now().toString(36)+Math.random().toString(36).slice(2,10)); try{ LS.setItem('hs:devId', id); }catch(e){} }
  return id; }
function hsSyncWriter(){ return {w:(typeof deviceRole==='function'?deviceRole():(hsDevice||'')), d:hsDevId()}; }
function syncMark(){ const snap=syncSnap(); const now=Date.now(); const st=syncMeta.stamps, last=syncMeta.last;
  const wr=hsSyncWriter(); syncMeta.writers=syncMeta.writers||{};
  for(const k of new Set([...Object.keys(snap), ...Object.keys(last)])){ const cur=k in snap ? JSON.stringify(snap[k]) : '"~"';
    if(cur!==(last[k]||'"~"')){ st[k]=now; last[k]=cur; syncMeta.writers[k]={w:wr.w, d:wr.d}; } }
  lsSet('hs:syncMeta', syncMeta); }
function syncLocalDoc(){ const snap=syncSnap(); const items={}; const wr=syncMeta.writers||{};
  for(const [k,t] of Object.entries(syncMeta.stamps)){ const rec={v: k in snap ? snap[k] : '~', t}; if(wr[k] && (wr[k].w||wr[k].d)){ rec.w=wr[k].w||''; rec.d=wr[k].d||''; } items[k]=rec; }
  return items; }
const parseLoose=t=>{ try{ return JSON.parse(t); }catch(e){ const i=t.search(/<!doctype|<html/i); return JSON.parse((i>0?t.slice(0,i):t).trim()); } };
var __hsSyncReqHook=null;
async function syncReq(method, body){ if(hsHides('sync')) return null;   /* v59r-goodvibes: no sync for this station */ if(typeof __hsSyncReqHook==='function') return __hsSyncReqHook(method, body);
  const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),15000);
  try{ const r=await fetch(SYNC_API+(method==='POST'?'':'/'+syncCfg.id), {method, signal:ctl.signal, cache:'no-store',
      headers:Object.assign({'Security-key':syncCfg.key}, body?{'Content-Type':'application/json'}:{}, method==='POST'?{'Private':'true'}:{}), body:body?syncStringify(body):undefined});   // v59p-jonassync: strip phone everywhere except jn:/jnw: Jonas records
    const txt=await r.text();
    if(method==='GET' && HS_API && r.status===404){ const seeded=await syncSeedFromLegacy(); return seeded || {app:'z93-hot-sheet', v:1, items:{}}; }
    if(!r.ok) throw new Error('HTTP '+r.status); return txt?parseLoose(txt):null; } finally{ clearTimeout(tm); } }
async function syncSeedFromLegacy(){ if(!HS_API || !syncCfg || !syncCfg.id || !syncCfg.key) return null;   /* v59u-cfsync: seed CF from the old bin (GET only); never write to the old bin */
  const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),15000);
  try{ const r=await fetch(HS_SYNC_LEGACY+'/'+syncCfg.id, {method:'GET', signal:ctl.signal, cache:'no-store', headers:{'Security-key':syncCfg.key}});
    if(!r.ok) return null; const doc=parseLoose(await r.text()); if(!doc || typeof doc!=='object') return null;
    try{ await fetch(SYNC_API+'/'+syncCfg.id, {method:'PUT', cache:'no-store', headers:{'Content-Type':'application/json','Security-key':syncCfg.key}, body:syncStringify(doc)}); }catch(e){}
    return doc;
  }catch(e){ return null; } finally{ clearTimeout(tm); } }
const SYNC_BIN_MAX=HS_API?1048576:102400, SYNC_BIN_HEADROOM=4096;   /* v59u-ownbackend: own backend holds 1 MB */ //   /* v59p-bin413: extendsclass limit is 100 KB (413 if over) */
const SYNC_PRUNE_RE=/^(rd|cl|lu|ai|hd|sk|bx|sx|mp|gm|rx|od|bk|gi|rl|ajn):(\d{4}-\d{2}-\d{2})(?:#[^:]+)?(?::|$)/;   /* v59p-caliview: ajn: dated notes */
function syncPruneCut(){ try{ const d=(typeof etParts==='function'&&etParts().date)||''; if(d){ const t=new Date(d+'T12:00:00-05:00'); t.setDate(t.getDate()-14); return t.toISOString().slice(0,10); } }catch(e){} return new Date(Date.now()-14*864e5).toISOString().slice(0,10); }
function syncDatedKey(k){ const m=String(k||'').match(SYNC_PRUNE_RE); return m?m[2]:''; }
function syncProtectedKey(k){ return /^(jn|jnd|jns|jnw|gd|gdk|gdw|su|suk|suw|gwa|gwq|gww|sp|ss|cd|pair|sv):/.test(k); }
function syncBodyOf(items){ return (typeof syncStringify==='function'?syncStringify:JSON.stringify)({app:'z93-hot-sheet', v:1, at:new Date().toISOString(), items:items}); }
function syncPrune(items){ const cut=syncPruneCut(); let n=0;
  for(const k of Object.keys(items)){ const m=k.match(SYNC_PRUNE_RE); if(m && m[2]<cut){ delete items[k]; n++; } } return n; }
function syncFitLimit(items){ const target=SYNC_BIN_MAX-SYNC_BIN_HEADROOM; let n=0;
  while(syncBodyOf(items).length>target){ let oldest=''; const ks=[];
    for(const k of Object.keys(items)){ if(syncProtectedKey(k)) continue; const d=syncDatedKey(k); if(!d) continue; if(!oldest || d<oldest){ oldest=d; ks.length=0; } if(d===oldest) ks.push(k); }
    if(!ks.length) break; for(const k of ks){ delete items[k]; n++; } }
  return n; }
async function syncNow(){ if(hsHides('sync')) return;   /* v59r-goodvibes */
  if(!syncCfg || !navigator.onLine) { renderSyncState(); return; }
  if(syncBusy){ syncAgain=true; return; } syncBusy=true; renderSyncState();
  try{
    syncMark(); const local=syncLocalDoc(); const remote=((await syncReq('GET'))||{}).items||{};
    const merged={}; let pushNeeded=false, pulled=0; const pulledWriters=[];
    for(const k of Object.keys(remote)) if(k.indexOf('gw:')===0 || k.indexOf('jq:')===0 || k==='hs:jonasQual' || k.indexOf('jonasQual')>=0 || k==='hs:audioPins' || k.indexOf('hs:audioPins:')===0 || k.indexOf('audioPins')>=0 || k.indexOf('ap:')===0){ delete remote[k]; pushNeeded=true; }   // scrub leftover gw:/jq:/hs:jonasQual/audioPins from older builds; do not scrub jn:/jnd:/jns:/jnw:
    for(const k of Object.keys(local)) if(k.indexOf('gw:')===0 || k.indexOf('jq:')===0 || k==='hs:jonasQual' || k.indexOf('jonasQual')>=0 || k==='hs:audioPins' || k.indexOf('hs:audioPins:')===0 || k.indexOf('audioPins')>=0 || k.indexOf('ap:')===0) delete local[k];
    for(const k of new Set([...Object.keys(local), ...Object.keys(remote)])){ const L=local[k], R=remote[k];
      if((k.indexOf('jn:')===0 || k.indexOf('jnd:')===0 || k.indexOf('jns:')===0 || k.indexOf('jnw:')===0) && typeof jqPickItem==='function'){
        const pick=jqPickItem(k,L,R); if(!pick) continue; merged[k]=pick;
        if(!L || JSON.stringify(L.v)!==JSON.stringify(pick.v)){ syncApply(k, pick.v); pulled++; if(pick.w||pick.d) pulledWriters.push({k,t:pick.t,w:pick.w,d:pick.d}); }   /* v59p-jqphone: apply the merged pick (not only when pick===R) so a grafted phone lands in local storage */
        if(!R || JSON.stringify(R.v)!==JSON.stringify(pick.v) || (R.t||0)!==(pick.t||0)) pushNeeded=true; continue; }
      if(R && (!L || R.t>=L.t)){ merged[k]=R; if(!L || JSON.stringify(L.v)!==JSON.stringify(R.v)){ syncApply(k, R.v); pulled++; if(R.w||R.d) pulledWriters.push({k,t:R.t,w:R.w,d:R.d}); } }
      else { merged[k]=L; pushNeeded=true; } }
    const fitDropped=(typeof syncFitLimit==="function"?syncFitLimit(merged):0); const dropped=syncPrune(merged)+fitDropped; if(dropped) pushNeeded=true; if(fitDropped){ syncCfg.trimmed={n:fitDropped, at:Date.now()}; }   /* +giveaways: no toast for routine trim; note stays in the sync panel only */   /* v59p-bin413: shrink dated ticks so the PUT fits under 100 KB */
    if(pulled){ if(typeof migrateShiftBuckets==='function') migrateShiftBuckets(); LS.setItem('hs:spLocal', JSON.stringify(spOv)); LS.setItem('hs:cdLocal', JSON.stringify(cdOv)); LS.setItem('hs:reads', JSON.stringify(reads)); LS.setItem('hs:clipState', JSON.stringify(clipState)); LS.setItem('hs:stLocal', JSON.stringify(stOv)); LS.setItem('hs:linerUsed', JSON.stringify(linerUsed)); LS.setItem('hs:air', JSON.stringify(air)); LS.setItem('hs:saved', JSON.stringify(savedMap)); LS.setItem('hs:holds', JSON.stringify(holds)); LS.setItem('hs:gvLocal', JSON.stringify(gvOv)); LS.setItem('hs:guLocal', JSON.stringify(guOv||{items:{}})); LS.setItem('hs:songPicks', JSON.stringify(songPicks)); LS.setItem('hs:buzzRemix', JSON.stringify(buzzRemix)); LS.setItem('hs:storyRemix', JSON.stringify(storyRemix||{})); LS.setItem('hs:moviePicks', JSON.stringify(moviePicks||{})); LS.setItem('hs:guMentions', JSON.stringify(guMentions||{})); LS.setItem('hs:weekCal', JSON.stringify(weekCal||{items:{},hidden:{}})); LS.setItem('hs:remix', JSON.stringify(remixSt||{})); LS.setItem('hs:storyKeep', JSON.stringify(storyKeep||{pins:{},saves:{}})); LS.setItem('hs:flags', JSON.stringify(hsFlags||{})); LS.setItem('hs:ajNotes', JSON.stringify(hsAjNotes||{date:'',items:[]})); LS.setItem('hs:studioqRemix', JSON.stringify(studioqRemix||{})); LS.setItem('hs:studioqPins', JSON.stringify(studioqPins||{})); LS.setItem('hs:studioqHits', JSON.stringify(studioqHits||{events:[]})); if(typeof jqLoad==='function'){ try{ LS.setItem('hs:jonasQual', JSON.stringify(jqLoad())); }catch(e){} } if(typeof gdLoad==='function'){ try{ LS.setItem('hs:gavinQual', JSON.stringify(gdLoad())); }catch(e){} } if(typeof egLoad==='function'){ try{ LS.setItem('hs:easyGives', JSON.stringify(egLoad())); }catch(e){} } try{ LS.setItem('hs:gvWins', JSON.stringify(gvWins||{})); }catch(e){} }
    if(pulled){ try{ b59ClipMigrate(); }catch(e){} }
    syncMeta.stamps=Object.fromEntries(Object.entries(merged).map(([k,x])=>[k,x.t]));
    syncMeta.writers=syncMeta.writers||{};
    for(const [k,x] of Object.entries(merged)){ if(x && (x.w||x.d)) syncMeta.writers[k]={w:x.w||'', d:x.d||''}; }
    const snap=syncSnap(); syncMeta.last=Object.fromEntries(Object.keys(merged).map(k=>[k, k in snap?JSON.stringify(snap[k]):'"~"'])); lsSet('hs:syncMeta', syncMeta);
    if(pulledWriters.length && typeof hsAjNoteFromPulled==='function') hsAjNoteFromPulled(pulledWriters);
    if(pushNeeded) await syncReq('PUT', {app:'z93-hot-sheet', v:1, at:new Date().toISOString(), items:merged});
    syncCfg.lastOk=Date.now(); syncCfg.err=''; lsSet('hs:sync', syncCfg); syncRetryN=0; clearTimeout(syncRetryT);
    if(pulled){ refreshSponsorUI(true); renderCountdowns(); if(typeof jqOpen!=='undefined'&&jqOpen&&typeof renderJonasQual==='function') renderJonasQual(); if(typeof gdOpenFlag!=='undefined'&&gdOpenFlag&&typeof renderGavin==='function') renderGavin(); if(typeof sugOpenFlag!=='undefined'&&sugOpenFlag&&typeof renderSugar==='function') renderSugar(); if(typeof egOpen!=='undefined'&&egOpen&&typeof renderEasyGives==='function') renderEasyGives(); if(state.tab==='liners'||state.tab==='wrap'||state.tab==='saved'||state.tab==='clips'||state.tab==='cross'||state.tab==='vibe'||state.tab==='mood'||state.tab==='flash'||state.tab==='buzz'||state.tab==='lifestyle'||state.tab==='battle'||state.tab==='movies'||state.tab==='news') rerender(); }
  }catch(e){ syncCfg.err=String(e.message||e); lsSet('hs:sync', syncCfg); syncRetryN=Math.min(syncRetryN+1,6); clearTimeout(syncRetryT); syncRetryT=setTimeout(syncNow, Math.min(5000*Math.pow(2,syncRetryN-1), 60000)); }   // auto-retry with backoff
  syncBusy=false; renderSyncState(); if(syncAgain){ syncAgain=false; syncNow(); } }
window.__hsSyncSoon=()=>{ if(hsHides('sync') || !syncCfg) return; syncMark(); clearTimeout(syncT); syncT=setTimeout(syncNow, 1500); };
function syncCode(){ return syncCfg ? 'HS1-'+syncCfg.id+'-'+syncCfg.key : ''; }
function randKey(){ const a=new Uint8Array(16); crypto.getRandomValues(a); return [...a].map(x=>x.toString(16).padStart(2,'0')).join(''); }
function syncFirstRun(asSource){ // stamps for what's already on this device: new if this device starts the sync, very old if it joins
  const snap=syncSnap(); syncMeta={stamps:{}, last:{}}; const t=asSource?Date.now():1;
  for(const k of Object.keys(snap)){ syncMeta.stamps[k]=t; syncMeta.last[k]=JSON.stringify(snap[k]); } lsSet('hs:syncMeta', syncMeta); }
async function syncCreate(){ if(hsHides('sync')) return; const key=randKey(); syncCfg={id:'', key};
  try{ const r=await fetch(SYNC_API,{method:'POST', headers:{'Content-Type':'application/json','Security-key':key,'Private':'true'}, body:JSON.stringify({app:'z93-hot-sheet', v:1, items:{}})});
    const txt=await r.text(); const id=(txt.match(/"id"\s*:\s*"([A-Za-z0-9]+)"/)||[])[1]; if(!r.ok || !id) throw new Error('could not create (HTTP '+r.status+')');
    syncCfg={id, key, since:Date.now()}; lsSet('hs:sync', syncCfg); syncFirstRun(true); await syncNow(); }
  catch(e){ syncCfg=null; LS.removeItem('hs:sync'); alert('Sync code not created: '+e.message); }
  openSync(); }
async function syncJoin(code){ if(hsHides('sync')) return; if(!hsParsePair(code)){ alert('That doesn\'t look like a Hot Sheet sync code or link (HS1-…).'); return; }
  if(await hsPair(code)) openSync(); }
function syncOff(){ if(!confirm('Stop syncing on this device? Your edits stay here; other devices keep the shared copy.')) return; syncCfg=null; LS.removeItem('hs:sync'); openSync(); renderSyncState(); }
function b59RoleLabel(){ const r=deviceRole(); const dev=(window.matchMedia&&matchMedia('(pointer:coarse)').matches)?'phone':'PC';
  return r==='studio'?'Studio PC, following the shift':r==='truce'?"AJ's "+dev:r==='courtney'?"Courtney's "+dev:r==='callie'?"Cali's "+dev:'This device, following the shift'; }
function b59SyncDot(){ const d=$('#syncDot'); if(!d) return; if(!syncCfg){ d.hidden=true; const pp=$('#syncPop'); if(pp) pp.remove(); b59PairBar(); return; } d.hidden=false;
  const off=!navigator.onLine || !!syncCfg.err; const st=off?'off':'ok';   /* v59u-ownbackend: label below says which */       // green = synced, yellow = offline or retrying
  d.className='st-'+st+(syncBusy?' busy':''); const lab=off?(navigator.onLine?'Sync down':'Offline'):'Synced';
  d.querySelector('span').textContent=lab; d.title=lab; d.setAttribute('aria-label','Sync status: '+lab+'. Tap for details.'); b59PairBar(); }
function b59SyncPop(){ const ex=$('#syncPop'); if(ex){ ex.remove(); return; } if(!syncCfg) return;
  const off=!navigator.onLine || !!syncCfg.err;
  const pop=h('div',{id:'syncPop', role:'dialog', 'aria-label':'Sync status'},
    h('b',{}, off?'🟡 Offline · retrying':'🟢 Synced'),
    h('div',{}, syncCfg.lastOk?'Last sync '+hm(new Date(syncCfg.lastOk))+' ET':'Not synced yet'),
    h('div',{}, 'This device: '+b59RoleLabel()),
    off?h('div',{className:'b59lgn'}, 'Edits are safe here and sync when back online.'):null,
    h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ syncNow(); pop.remove(); }}}, '⟳ Sync now'), h('button',{type:'button', on:{click:()=>{ pop.remove(); openSync(); }}}, 'Sync settings'), h('button',{type:'button', 'aria-label':'Close', on:{click:()=>pop.remove()}}, '✕')));
  document.body.append(pop); }
document.addEventListener('click', e=>{ const pp=$('#syncPop'); if(pp && !pp.contains(e.target) && !(e.target.closest&&e.target.closest('#syncDot'))) pp.remove(); });
document.addEventListener('keydown', e=>{ if(e.key==='Escape'){ const pp=$('#syncPop'); if(pp) pp.remove(); } });
/* ---- pairing: parse an HS1 join link / code, join with its role ---- */
function hsParsePair(text){ const t=String(text||''); const m=t.match(/HS1-([A-Za-z0-9]+)-([a-f0-9]{16,})/i); if(!m) return null;
  const r=(t.match(/[#&?]me=(truce|courtney|callie|studio)/i)||[])[1]; return {id:m[1], key:m[2].toLowerCase(), role:r?r.toLowerCase():''}; }
async function hsPair(text){ if(hsHides('sync')) return false; const pr=hsParsePair(text); if(!pr) return false;
  const prev=syncCfg; syncCfg={id:pr.id, key:pr.key, since:Date.now()};
  try{ await syncReq('GET'); }catch(e){ syncCfg=prev; alert('Could not reach that sync: '+e.message); return false; }
  lsSet('hs:sync', syncCfg); syncFirstRun(false); try{ LS.setItem('hs:pairedAt', new Date().toISOString()); LS.setItem('hs:whoDone','1'); }catch(e){}
  if(pr.role){ hsDevice=pr.role; try{ LS.setItem('hs:device', pr.role); LS.removeItem('hs:viewOv'); }catch(e){} viewOv=null; }
  try{ LS.removeItem('hs:pairDismiss'); }catch(e){}
  renderShowTabs(); renderShiftLabel&&renderShiftLabel(); renderTabs&&renderTabs(); renderView(); renderSyncState(); toast('Paired ✓ '+b59RoleLabel()); await syncNow(); return true; }
/* ---- first-open "Who's using this device?" + station password (key derived on the device; nothing secret in the app or repo) ---- */
const HS_PW_SALT='z93-hot-sheet/station-sync/v1', HS_PW_ITER=200000;
async function hsDeriveKey(pw){ const enc=new TextEncoder();
  const base=await crypto.subtle.importKey('raw', enc.encode(String(pw)), 'PBKDF2', false, ['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:enc.encode(HS_PW_SALT), iterations:HS_PW_ITER}, base, 128);
  return [...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,'0')).join(''); }   // hex, 32 chars
function hsStationDoc(){ try{ return r1Station()||{}; }catch(e){ return lsGet('hs:station',{})||{}; } }   // r1Station may not be initialised yet at first paint
function hsStationBin(){ const st=hsStationDoc(); const b=String(st.syncBin||'').trim(); return /^[A-Za-z0-9]+$/.test(b)?b:''; }
const HS_WHO=[['truce','AJ','AJ'],['courtney','Courtney','Courtney'],['callie','Cali','Cali'],['studio','Studio PC','Studio PC · follows the shift']];
async function hsStationJoin(role, pw){ if(hsHides('sync')) return 'Sync is off in this view.';   // returns '' on success, else a friendly message
  const id=hsStationBin(); if(!id) return 'The station sync isn\'t set up yet.';
  if(!window.crypto||!crypto.subtle) return 'This browser can\'t do the secure password step. Use your station link instead.';
  let key; try{ key=await hsDeriveKey(pw); }catch(e){ return 'Could not check the password here. Try again.'; }
  const prev=syncCfg; syncCfg={id, key, since:Date.now()};
  try{ await syncReq('GET'); }catch(e){ syncCfg=prev; const m=String(e.message||e);
    return /HTTP (401|403|404)/.test(m) ? 'That password didn\'t work. Check it and try again.' : 'Can\'t reach the station sync right now. Check your connection and try again.'; }
  lsSet('hs:sync', syncCfg); syncFirstRun(false);
  hsDevice=role; try{ LS.setItem('hs:device', role); LS.setItem('hs:pairedAt', new Date().toISOString()); LS.setItem('hs:whoDone','1'); LS.removeItem('hs:viewOv'); LS.removeItem('hs:pairDismiss'); }catch(e){} viewOv=null;
  try{ renderShowTabs(); renderShiftLabel&&renderShiftLabel(); renderTabs&&renderTabs(); renderView(); renderSyncState(); }catch(e){}
  const nm=(HS_WHO.find(x=>x[0]===role)||[])[1]||role; toast('Synced to '+nm); syncNow(); return ''; }
function hsCloseWho(){ const m=document.getElementById('whoModal'); if(m) m.remove(); }
function hsRememberWho(role){
  role=String(role||'').toLowerCase();
  if(['truce','courtney','callie','studio'].indexOf(role)<0) return false;
  hsDevice=role; viewOv=null;
  try{ LS.setItem('hs:device', role); LS.setItem('hs:whoDone','1'); LS.removeItem('hs:viewOv'); }catch(e){}
  try{ renderShowTabs(); renderShiftLabel&&renderShiftLabel(); renderTabs&&renderTabs(); renderView(); renderSyncState&&renderSyncState(); }catch(e){}
  const nm=(HS_WHO.find(x=>x[0]===role)||[])[1]||role;
  const label=role==='studio'?'the Studio PC':nm+"'s";
  if(typeof toast==='function') toast('This device is now '+label+'. Change it anytime in Menu → Sync devices.');
  return true;
}
function hsOpenWho(){ if(hsHides('who')) return; if(document.getElementById('whoModal')) return; let pick=deviceRole()||'';
  const hasBin=!!hsStationBin();
  const already=!!syncCfg;
  const err=h('div',{className:'whoerr', role:'alert'}); const pw=h('input',{type:'password', placeholder:'Station password (one time)', autocomplete:'off', autocapitalize:'off', spellcheck:false, 'aria-label':'Station password'});
  const go=h('button',{type:'button', className:'whogo', disabled:true}, 'Join the station');
  const me=h('button',{type:'button', className:'whome', disabled:true}, "That's me");
  const btns=HS_WHO.map(([id,nm,sub])=>{ const b=h('button',{type:'button', className:'whobtn who-'+id, 'aria-pressed':'false', on:{click:()=>{ pick=id; sync(); }}}, h('b',{}, nm), sub!==nm?h('small',{}, ' '+sub.replace(nm+' · ','').trim()):null); b.dataset.id=id; return b; });
  const sync=()=>{ btns.forEach(b=>{ const on=b.dataset.id===pick; b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on)); }); me.disabled=!pick; go.disabled=!(pick && pw.value.length>=1 && hasBin && !already); };
  pw.addEventListener('input', sync);
  const run=async()=>{ if(go.disabled) return; err.textContent=''; go.disabled=true; go.textContent='Joining…'; const msg=await hsStationJoin(pick, pw.value); pw.value=''; if(msg){ err.textContent=msg; go.textContent='Try again'; sync(); } else hsCloseWho(); };
  go.onclick=run; pw.addEventListener('keydown', e=>{ if(e.key==='Enter'){ if(!go.disabled) run(); else if(!me.disabled) me.click(); } });
  me.onclick=()=>{ if(!pick) return; hsRememberWho(pick); hsCloseWho(); b59PairBar(); };
  const notnow=h('button',{type:'button', className:'whoskip', on:{click:()=>{ try{ LS.setItem('hs:whoDone','1'); }catch(e){} hsCloseWho(); b59PairBar(); }}}, 'Not now');
  const alt=h('button',{type:'button', className:'whoalt', on:{click:()=>{ hsCloseWho(); openSync(); }}}, 'Use a link or code instead');
  const bits=[h('h3',{id:'whoT'}, "Who's using this device?"), h('div',{className:'whogrid'}, ...btns), h('p',{className:'hint'}, 'Pick your name so your saves, locks, notes and read marks stay on your profile — not someone else\'s.')];
  if(!already){ bits.push(h('label',{}, 'Station password (optional)'), pw, h('p',{className:'hint'}, 'Only needed to join the station sync. It is never saved: this device turns it into the sync key and keeps only that.')); }
  else bits.push(h('p',{className:'hint'}, 'This device is already paired. Just pick who uses it.'));
  bits.push(err, h('div',{className:'rowb'}, me, already?null:go, notnow), already?null:alt);
  if(HS_ST.id==='z93') bits.push(h('button',{type:'button', className:'whoalt whogv', on:{click:()=>{ try{ HS_REAL_LS.setItem(HS_STATION_LSKEY,'gv1075'); }catch(e){} location.href=location.pathname+'?station=gv1075'; }}}, '📻 I\'m with Good Vibes 107.5'));   /* v59r-goodvibes */
  const m=h('div',{id:'whoModal', className:'modal on', role:'dialog', 'aria-modal':'true', 'aria-labelledby':'whoT'}, h('div',{className:'box'}, ...bits.filter(Boolean)));
  document.body.append(m); sync(); }
function hsSetupDone(){ const st=hsStationDoc(); const v=st.syncSetupDone; return typeof v==='string' ? /^(true|1|yes)$/i.test(v.trim()) : !!v; }
/* Show once until they pick a name or tap Not now. Identity does not require the station password. */
function hsMaybeWho(){ if(hsHides('who')) return; if(deviceRole() || LS.getItem('hs:whoDone')==='1') return; hsOpenWho(); }
function b59PairBar(){ if(hsHides('who')||hsHides('sync')){ const pb=document.getElementById('pairBar'); if(pb) pb.remove(); return; } let bar=$('#pairBar'); const unpaired=!syncCfg; const note=hsJoinedByLink && syncCfg && !hsStandalone() && !window.__hsNoteGone;
  if(unpaired && (LS.getItem('hs:pairDismiss')==='1' || hsSetupDone()) || (!unpaired && !note)){ if(bar) bar.remove(); return; }
  if(bar && bar.dataset.mode===(unpaired?'pair':'note')) return; if(bar) bar.remove();
  bar=h('div',{id:'pairBar', role:'region', 'aria-label':unpaired?'Pair this device':'Paired'}); bar.dataset.mode=unpaired?'pair':'note';
  const x=h('button',{type:'button', className:'alertx', 'aria-label':'Dismiss', on:{click:()=>{ if(unpaired){ try{ LS.setItem('hs:pairDismiss','1'); }catch(e){} } else window.__hsNoteGone=true; bar.remove(); }}}, '✕');
  if(unpaired){
    const box=h('div',{className:'pairbox', hidden:true}); const ta=h('textarea',{rows:2, placeholder:'Paste your station link or HS1-… code here', 'aria-label':'Paste station link or code', autocapitalize:'off', spellcheck:false});
    box.append(ta, h('button',{type:'button', on:{click:async()=>{ if(!(await hsPair(ta.value))) toast('That isn\'t a station link or code'); }}}, 'Join'));
    const go=h('button',{type:'button', className:'pairgo', on:{click:async()=>{ let t=''; try{ t=await navigator.clipboard.readText(); }catch(e){ t=''; }
      if(t && hsParsePair(t)){ await hsPair(t); return; }
      box.hidden=false; ta.focus(); toast(t?'No station link on the clipboard. Paste it here.':'Can\'t read the clipboard. Paste it here.'); }}}, '🔗 Pair this device');
    bar.append(h('div',{className:'pairtx'}, h('b',{}, 'Pair this device'), h('span',{}, ' Copy your station link, then tap the button. It reads the clipboard and joins with your role.')), go, box, x);
  } else {
    bar.append(h('div',{className:'pairtx'}, h('b',{}, 'Paired this browser.'), h('span',{}, ' If you use the Hot Sheet home screen app, copy this link and tap Pair this device there.')), h('button',{type:'button', on:{click:async()=>{ const u=hsLastLink; if(!u){ toast('Open the link again to copy it'); return; } try{ await navigator.clipboard.writeText(u); toast('Link copied'); }catch(e){ toast('Copy failed'); } }}}, '📋 Copy link'), x); }
  const tb=$('#tabsBar'); if(tb) tb.after(bar); }
function hsStandalone(){ try{ return (window.matchMedia&&matchMedia('(display-mode: standalone)').matches) || navigator.standalone===true; }catch(e){ return false; } }
function renderSyncState(){ b59SyncDot(); const n=$('#syncRowNote'); if(n) n.textContent = !syncCfg ? 'Off · this device only' : syncBusy ? 'Syncing…' : syncCfg.err ? (navigator.onLine ? 'Sync service not answering · will retry' : 'Offline · will retry') : (syncCfg.lastOk ? 'On · synced '+hm(new Date(syncCfg.lastOk)) : 'On');
  const st=$('#syncStatus'); if(st) st.textContent = !syncCfg ? '' : syncBusy ? 'Syncing…' : syncCfg.err ? (navigator.onLine ? 'The sync service did not answer ('+syncCfg.err+'). This device is online, so the problem is on the service side. Edits are safe here and will sync when it is back.' : 'Last try failed ('+syncCfg.err+'). Edits are safe here and will sync when back online.')+(syncCfg.lastOk?' Last good sync '+hm(new Date(syncCfg.lastOk))+' ET.':'') : (syncCfg.lastOk ? 'Synced '+hm(new Date(syncCfg.lastOk))+' ET' : '')+(syncCfg.trimmed && syncCfg.trimmed.at ? ' · Older show items trimmed to fit ('+((typeof fmtStamp==='function')?fmtStamp(new Date(syncCfg.trimmed.at).toISOString()):hm(new Date(syncCfg.trimmed.at)))+')' : ''); }   /* +giveaways: trim note in the sync panel only, no popup */
function openSync(){ if(hsHides('sync')) return; const b=$('#syncBody'); b.innerHTML='';
  b.append(h('p',{className:'hint'}, 'Keeps sponsors, countdowns, read ticks and clip check-offs the same on every device. Works offline first; the newest edit of each item wins. No account needed.'));
  b.append(h('p',{className:'hint', id:'syncBackend'}, HS_API ? 'This device syncs through Cloudflare.' : 'This device uses the standard sync.'));
  if(syncCfg){
    const code=h('input',{type:'text', readOnly:true, value:syncCode(), className:'synccode', 'aria-label':'Sync code'});
    b.append(h('label',{},'This device\'s sync code'), code,
      h('div',{className:'rowb'}, h('button',{type:'button', on:{click:async()=>{ try{ await navigator.clipboard.writeText(syncCode()); toast('Sync code copied'); }catch(e){ code.select(); } }}}, '📋 Copy code'),
        h('button',{type:'button', on:{click:()=>syncNow()}}, '⟳ Sync now')),
      h('div',{className:'hint', id:'syncStatus'}),
      h('p',{className:'hint'}, 'Easiest: use your station links (one tap, no typing). Backup: ☰ Menu → Sync devices → paste this code → Join. Treat it like a password: anyone with it can change these lists. Jonas qualifier names and phones sync across your synced devices; never published publicly. Other giveaway winners stay on this device.'),
      h('div',{className:'rowb'}, h('button',{type:'button', className:'danger', on:{click:syncOff}}, 'Turn off on this device')));
  } else {
    const inp=h('input',{type:'text', placeholder:'HS1-… or paste the link', 'aria-label':'Sync code or link from your other device', autocapitalize:'off', autocomplete:'off', spellcheck:false});
    b.append(h('label',{},'First device'), h('div',{className:'rowb'}, h('button',{type:'button', style:'background:#2ecc71;color:#06210f;border-color:#2ecc71', on:{click:syncCreate}}, '✨ Create a sync code')),
      h('label',{},'Other devices'), inp, h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>syncJoin(inp.value)}}, '🔗 Join with code')));
  }
  { const sel=h('select',{'aria-label':'Who uses this device', on:{change:()=>{ const v=sel.value; try{ if(v) LS.setItem('hs:device',v); else LS.removeItem('hs:device'); LS.removeItem('hs:viewOv'); }catch(e){} hsDevice=v; viewOv=null; renderShowTabs(); renderShiftLabel&&renderShiftLabel(); renderTabs&&renderTabs(); renderView(); }}});
    [['','Auto (follows the shift clock)'],['truce','AJ\'s device'],['courtney','Courtney\'s device'],['callie','Cali\'s device'],['studio','Studio PC (AJ then Courtney)']].forEach(([v,l])=>{ const o=h('option',{value:v}, l); if(v===deviceRole()) o.selected=true; sel.append(o); });
    b.append(h('label',{},'Who uses this device'), sel, h('p',{className:'hint'}, 'Set when you joined (station password or link). You can change it here any time. Tabs can still be viewed; they snap back at the next shift change.')); }
  renderSyncState(); $('#syncModal').classList.add('on'); }
$('#syncBtn').addEventListener('click',()=>{ closeDrawer(false,true); openSync(); });
{ const sw=$('#stSwitchBtn'); if(sw) sw.addEventListener('click',()=>{ if(!confirm('Switch to the Z93 Hot Sheet? Come back any time with your Good Vibes link.')) return; try{ HS_REAL_LS.setItem(HS_STATION_LSKEY,'z93'); }catch(e){} location.href=location.pathname+'?station=z93'; }); }   /* v59r-goodvibes */
function hsLogOut(){ if(!confirm('Log this computer out of AJ\'s sheet?')) return;
  const KEYS=['hs:device','hs:sync','hs:syncMeta','hs:whoDone','hs:joinPending','hs:pairedAt','hs:viewOv','hs:pairDismiss'];
  const wipe=store=>{ if(!store) return; for(const k of KEYS){ try{ store.removeItem(k); }catch(e){} } };
  try{ wipe(HS_REAL_LS); }catch(e){}
  try{ if(typeof hsNsLS==='function') wipe(hsNsLS('gv1075')); }catch(e){}
  hsDevice=''; viewOv=null; syncCfg=null;
  try{ clearTimeout(syncT); }catch(e){} try{ clearTimeout(syncRetryT); }catch(e){}
  if(HS_ST.id==='gv1075') location.replace(location.pathname+'?station=gv1075');
  else location.replace(location.pathname);
}   /* v59r-logout */
{ const lb=$('#logoutBtn'); if(lb) lb.addEventListener('click',()=>{ closeDrawer(false,true); hsLogOut(); }); }
$('#syncModal').addEventListener('click',e=>{ if(e.target.id==='syncModal') $('#syncModal').classList.remove('on'); });
/* +promoinbox: staff send a promo file (jpg/png/pdf/txt) to the station inbox for review. Goes straight to the Worker whatever the device's sync setting is. Nothing shows in the app until the station puts it there. */
const HS_INBOX_URL=HS_CF_API+'/inbox', HS_INBOX_MAX=10*1024*1024;
function openPromo(){ const b=$('#promoBody'); b.innerHTML='';
  const stId=HS_ST.id, stLabel=stId==='gv1075'?'Good Vibes 107.5':'Z93';
  const file=h('input',{type:'file', id:'promoFile', accept:'.jpg,.jpeg,.png,.pdf,.txt,image/jpeg,image/png,application/pdf,text/plain', 'aria-label':'Promo file'});
  let saved=''; try{ saved=LS.getItem('hs:promoName')||''; }catch(e){}
  const nm=h('input',{type:'text', id:'promoName', placeholder:'Your name', 'aria-label':'Your name', maxLength:60, autocomplete:'name', value:saved});
  const note=h('textarea',{id:'promoNote', rows:3, maxLength:300, placeholder:'What is it? Dates, who it\'s for… (optional)', 'aria-label':'Note (optional)'});
  const msg=h('div',{id:'promoMsg', role:'status', hidden:true});
  const say=(t,ok)=>{ msg.hidden=false; msg.className=ok?'ok':'bad'; msg.textContent=t; };
  const send=h('button',{type:'button', style:'background:#2ecc71;color:#06210f;border-color:#2ecc71'}, '📤 Send');
  const close=h('button',{type:'button', on:{click:()=>$('#promoModal').classList.remove('on')}}, 'Close');
  send.onclick=async()=>{
    const f=file.files&&file.files[0], who=nm.value.trim();
    if(!f){ say('Pick a file first.'); return; }
    if(!/\.(jpe?g|png|webp|pdf|txt)$/i.test(f.name)){ say(/\.hei[cf]$/i.test(f.name)?'That photo format isn\'t supported. Send it as a JPG or PNG.':'Only JPG, PNG, PDF or TXT files.'); return; }
    if(f.size>HS_INBOX_MAX){ say('That file is too big (10 MB max).'); return; }
    if(!who){ say('Add your name so we know who sent it.'); nm.focus(); return; }
    try{ LS.setItem('hs:promoName',who); }catch(e){}
    const fd=new FormData(); fd.append('file',f,f.name); fd.append('name',who); fd.append('station',stId); fd.append('note',note.value.trim());
    send.disabled=true; send.textContent='Sending…'; msg.hidden=true;
    const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),90000);
    try{
      const r=await fetch(HS_INBOX_URL,{method:'POST', body:fd, signal:ctl.signal});
      let j={}; try{ j=await r.json(); }catch(e){}
      if(r.ok && j.ok){ say('Sent for review. It won\'t show in the app until it\'s approved.', true); file.value=''; note.value=''; }
      else say(j.error || 'That didn\'t go through. Try again in a minute.');
    }catch(e){ say('Couldn\'t send. Check your connection and try again.'); }
    finally{ clearTimeout(tm); send.disabled=false; send.textContent='📤 Send'; }
  };
  b.append(h('p',{className:'hint'}, 'Got a new promo, flyer or read? Send it here and we\'ll look at it before anything goes in the app. JPG, PNG, PDF or TXT, up to 10 MB.'),
    h('label',{},'Station'), h('div',{className:'hint', id:'promoStation', style:'font-weight:900;color:var(--text)'}, stLabel),
    h('label',{for:'promoFile'},'File'), file, h('label',{for:'promoName'},'Your name'), nm, h('label',{for:'promoNote'},'Note (optional)'), note,
    h('div',{className:'rowb'}, send, close), msg);
  $('#promoModal').classList.add('on'); }
{ const pb=$('#promoBtn'); if(pb) pb.addEventListener('click',()=>{ closeDrawer(false,true); openPromo(); }); }
{ const pm=$('#promoModal'); pm.addEventListener('click',e=>{ if(e.target.id==='promoModal') pm.classList.remove('on'); });
  const x=h('button',{className:'xclose', type:'button', 'aria-label':'Close', on:{click:()=>pm.classList.remove('on')}}, '✕'); pm.querySelector('.box').prepend(x);
  addEventListener('keydown',e=>{ if(e.key==='Escape') pm.classList.remove('on'); }); }
{ const sg=$('#stSwitchGv'); if(sg) sg.addEventListener('click',()=>{ if(!confirm('Switch to the Good Vibes Hot Sheet? Come back any time from ☰ Menu → Switch station.')) return; try{ HS_REAL_LS.setItem(HS_STATION_LSKEY,'gv1075'); }catch(e){} location.href=location.pathname+'?station=gv1075'; }); }
addEventListener('online', ()=>syncNow()); document.addEventListener('visibilitychange',()=>{ if(!document.hidden) syncNow(); });
setInterval(()=>{ if(!document.hidden) syncNow(); }, 60000);
function hsJoinFirstRun(){ if(syncCfg && LS.getItem('hs:joinPending')==='1'){ syncFirstRun(false); try{ LS.removeItem('hs:joinPending'); }catch(e){} } }   // joined by link: this device's existing data counts as old, the station copy wins ties
const _sd=$('#syncDot'); if(_sd) _sd.addEventListener('click',e=>{ e.stopPropagation(); b59SyncPop(); });
addEventListener('offline', renderSyncState);
renderSyncState();
if(hsApiNote && typeof toast==='function'){ toast(hsApiNote==='cf' ? 'This device now syncs through Cloudflare' : 'This device is back to old sync'); hsApiNote=''; }
setTimeout(syncNow, syncCfg&&syncCfg.since&&Date.now()-syncCfg.since<20000?300:2500);


/* ---------- inline story ▶ (published clips matched to story blocks) ---------- */
/* v59m: token match uses the clip TITLE only (not the long SET UP), after stripping SUPER-CLIP / CLIP / SUPERCUT prefixes.
   Conservative: no clip is better than the wrong clip. Weekly generics (Thanksgiving, parade, Detroit, holiday, Lions, Bears, halftime, and similar) are stop words and cannot create a match.
   A token match needs 2 distinctive overlapping title tokens with at least one in the story headline, or one rare 6+ subject token in both headlines. Explicit clip ids and exact titles still win. */
const CLIP_STOP=new Set('this that with from your they them their there have here what when were will just about into over more than then after before right first last today said says been also only like dont doesnt cant baby back show week weekend friday saturday sunday monday tuesday wednesday thursday morning night tonight play talk talkover over ready clip audio call calls listen hear heard text going year years time pairs because could would being other these those where which while still every plus thanksgiving parade detroit holiday holidays travelers nationwide storms millions wednesday tomorrow halftime lions bears football dish dinner community pie poll game field ford national weekend people family city county state house biggest plans severe threaten season awards official movie story cinema release prices firefighters firefighter department super bowl music news live disney shop shopping reminder days day the was not and for are but you all one new five even great better short case upnorthlive northern cooks'.split(' '));
const CLIP_WEAK=new Set('michigan blood boiling quotes layers everybody likes northern coastal coast'.split(' '));
const CLIP_NOSOLO=new Set('turkey trot interview cooked cook eat wants want loves martin better short case raymond everybody doesnt'.split(' '));
const CLIP_SOLO_OK=new Set('gas fryer parfait inflatables gasbuddy gasbuddys tcfd maniscalco brined stovetop wutang'.split(' '));
// v59p-chunk1: first names and generic words never make a clip match on their own (Michael → McIntyre, thinks → Rutledge, update → SNL, magnitude → LA quake).
const CLIP_FIRST=new Set('michael mike john james david chris christopher robert bob william bill richard joseph joe thomas tom daniel dan matthew matt anthony tony mark steven steve paul andrew andy joshua josh kevin brian george jeff jeffrey gabriel jennifer elizabeth sarah jessica ashley amanda melissa nicole stephanie taylor justin jason ryan eric jacob tyler brandon jonathan nicholas nick samuel sam benjamin ben alexander alex patrick jack peter charles charlie donald kenneth scott gregory timothy jose adam nathan zachary kyle aaron sean emily emma olivia maria karen susan lisa nancy linda barbara mary patricia kimberly michelle amy angela rebecca laura katie kate kelly megan rachel lauren hannah anna grace jimmy billy bobby danny johnny tommy'.split(' '));
const CLIP_GENERIC=new Set('thinks think thought update updates updated magnitude quake quakes earthquake earthquakes video videos pictures photos revealed reveals reveal latest breaking episode report reports reported according'.split(' '));
function clipPrefixStrip(t){
  return String(t||'')
    .replace(/^(?:c\d{2}|tg\d{2})\s+/i,'')
    .replace(/\b(?:super[\s-]?clip|super[\s-]?cut|show\s+opener(?:\s+supercut)?|past\s+bit|stand-?up|trending\s+audio)\b[:.\-\s]*/gi,' ')
    .replace(/(?:^|[\s·|(\[])(?:clip)(?=$|[\s:.\-|)\]])/gi,' ')
    .replace(/\b(?:c\d{2}|tg\d{2})\b/gi,' ')
    .replace(/\s+/g,' ').trim();
}
function storyTok(t, loose){
  t=clipPrefixStrip(String(t||'').toLowerCase().replace(/https?:\/\/\S+/g,' ').replace(/[’']/g,''));
  return new Set(t.split(/[^a-z0-9]+/).map(w=>w.replace(/^(\d+)(?:st|nd|rd|th)$/,'$1')).filter(w=>w && !CLIP_STOP.has(w) && !CLIP_WEAK.has(w) && (w.length>=4 || /^\d{2,}$/.test(w) || /^(st|ra|nfl|snl|tvc|gas)$/.test(w))));
}
/* +cliplines: every trending/news audio clip card shows two labeled lines, "What it is:" (describer) and "Lead-in:" (leadIn). Missing ones fall back to a "DESCRIBER: … LEAD-IN: …" setup string; otherwise the old single setup line stays. */
function clipLinesOf(p){
  if(!p) return null;
  const clean=t=>String(t||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  let d=clean(p.describer), l=clean(p.leadIn||p.leadin||p.lead_in);
  const setup=clean(p.setup||p.set_up);
  const m=setup.match(/^\s*(?:\ud83c\udf99\ufe0f?\s*)?(?:SET\s*UP:\s*)?DESCRIBER:\s*([\s\S]*?)\s*LEAD[- ]?IN:\s*([\s\S]*)$/i);
  if(m){ if(!d) d=m[1].trim(); if(!l) l=m[2].trim(); }
  d=d.replace(/^DESCRIBER:\s*/i,''); l=l.replace(/^LEAD[- ]?IN:\s*/i,'');
  if(!d && !l) return null;
  return {d, l};
}
function clipSetupOf(p){
  if(!p) return '';
  for(const k of ['setup','leadIn','leadin','lead_in','intro','summary','desc','description']){
    const v=String(p[k]||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
    if(v && !/^https?:/i.test(v) && !/^(?:\/workspace\/|\/home\/)/.test(v)) return v;
  }
  return '';
}
/* v59p-audiocards: only an explicit http(s) source, or exactly one YouTube id in the body. */
function clipSourceUrl(p){
  if(!p) return '';
  const fields=[p.source,p.src,p.story,p.link,p.article_url,p.credit_url];
  for(const v of fields){
    const s=String(v||'').trim();
    const m=s.match(/https?:\/\/[^\s<"')]+/i);
    if(m && !/\.(mp3|m4a|wav|aac|ogg)(\?|$)/i.test(m[0])) return m[0].replace(/[.,);]+$/,'').replace(/&.*$/,'');
  }
  const blob=String(p.body||p.recap||p.content||'');
  const ids=new Set();
  const re=/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})|YouTube(?:\s+official)?(?:,)?\s+([A-Za-z0-9_-]{11})\b|\(([A-Za-z0-9_-]{11})\)|,\s*([A-Za-z0-9_-]{11})(?=\s*,|\s+\d+:\d)/gi;
  let m; while((m=re.exec(blob))){ ids.add(m[1]||m[2]||m[3]||m[4]); }
  if(ids.size===1) return 'https://www.youtube.com/watch?v='+[...ids][0];
  return '';
}
function clipIntroOf(c){
  let setup=clipSetupOf(c);
  if(setup){ if(setup.length>180) setup=setup.slice(0,178).replace(/\s+\S*$/,'')+'…'; return {text:setup, missing:false}; }
  const title=clipPrefixStrip(String(c.title||'Clip')).replace(/\(READY\)/i,'').trim()||String(c.title||'Clip');
  const sec=c.secs||(typeof clipSecsOf==='function'?clipSecsOf(c):0);
  const who=c.performer||(typeof clipPerformerOf==='function'?clipPerformerOf(c):'');
  const bits=[title];
  if(sec) bits.push(typeof fmt==='function'?fmt(sec):sec+'s');
  if(who) bits.push(who);
  return {text:bits.join(' · '), missing:true};
}
var storyClipCache={sheet:null, idx:null, date:null, list:[]};
function storyClips(){ const d=clipDate(); if(storyClipCache.sheet===state.sheet && storyClipCache.idx===sheetIndex && storyClipCache.date===d && storyClipCache.list.length) return storyClipCache.list;
  const list=[], seen=new Set();
  for(const key of ['newsclips','clips']) for(const p of clipPicks(key)){ const url=clipAudioUrl(p.audio); if(!url) continue;
    const raw=state.sheet[key] && Array.isArray(state.sheet[key].clips) ? (state.sheet[key].clips.find(x=>String(x.id)===p.id)||{}) : {};
    const merged=Object.assign({}, raw, p);
    const title=String(p.title||raw.title||'').replace(/\(READY\)/i,'').trim();
    const setup=clipSetupOf(merged);
    const urls=(String(raw.source||raw.story||'')+' '+String(p.body||raw.body||'')).match(/https?:\/\/[^\s<"')]+/g)||[];
    const rec={id:p.id, title, url, urls:urls.map(u=>u.replace(/[?#].*$/,'').replace(/\/$/,'')), tt:storyTok(title, true), secs:clipSecsOf(merged), kind:p.kind||raw.kind, performer:clipPerformerOf(merged), setup, body:merged.body||p.body||raw.body||'', recap:merged.recap||raw.recap||'', recorded:raw.recorded||''};
    const prev=seen.has(p.id)?list.find(x=>x.id===p.id):null;
    if(prev){ if((!prev.setup && rec.setup) || ((rec.setup||'').length>(prev.setup||'').length)){ Object.assign(prev, rec); } continue; }
    seen.add(p.id); list.push(rec); }
  storyClipCache={sheet:state.sheet, idx:sheetIndex, date:d, list}; return list; }
function storyExplicitClipId(it){
  if(!it || typeof it!=='object') return '';
  for(const k of ['clipId','clip_id','clipID','audioId','audio_id','clip']){
    const v=it[k]; if(v==null || v===true || v===false) continue;
    const s=String(v).trim(); if(s && !/^https?:/i.test(s)) return s;
  }
  return '';
}
function storyClipById(id){
  if(!id) return null;
  const want=String(id).toLowerCase().replace(/^clip[s:\-]/,'');   // v59p-audiomatch: clip-2026-12-01-c07 too
  const cl=storyClips();
  return cl.find(c=>String(c.id).toLowerCase()===want || String(c.id).toLowerCase()===String(id).toLowerCase())
    || cl.find(c=>String(c.id).toLowerCase().endsWith('-'+want))
    || cl.find(c=>{ const tail=String(c.id).toLowerCase().split('-').pop(); return tail===want || tail===want.replace(/^0/,''); })
    || storyClipFallback(id);   // v59p-audiobadge: also look in courtney.clips / any section .clips
}
function storyClipFallback(id){   /* v59p-audiobadge */
  if(!id) return null;
  const want=String(id).toLowerCase().replace(/^clip[s:]/,'');
  const bags=[]; const s=(typeof state!=='undefined'&&state.sheet)||{};
  for(const k of Object.keys(s)){ const v=s[k]; if(v&&typeof v==='object'&&Array.isArray(v.clips)) bags.push.apply(bags, v.clips); }
  const raw=bags.find(c=>c&&(String(c.id).toLowerCase()===want||String(c.id).toLowerCase()===String(id).toLowerCase()||String(c.id).toLowerCase().endsWith('-'+want)));
  if(!raw) return null;
  const url=(typeof clipAudioUrl==='function'?clipAudioUrl(raw.audio||raw.path||raw.file):'')||(raw.file?(hsMediaBase()+'clips/'+(typeof clipDate==='function'?clipDate():'')+'/'+raw.file):'');
  if(!url) return null;
  return {id:raw.id, title:raw.title||'', url, urls:[], tt:(typeof storyTok==='function'?storyTok(raw.title||'', true):[]), secs:raw.secs||raw.duration_sec||(typeof clipSecsOf==='function'?clipSecsOf(raw):0), setup:(typeof clipSetupOf==='function'?clipSetupOf(raw):''), body:raw.body||'', recap:raw.recap||raw.summary||''};
}
function storyClipFor(blk, item){
  if(blk && !Array.isArray(blk) && typeof blk==='object'){ item=blk; blk=[item.title||item.head||'', ...((item.lines)||[]), item.desc||item.recap||item.body||item.content||'', item.link||item.url||item.article_url||'']; }
  const xid=storyExplicitClipId(item||{});
  if(xid){ const xd=(String(xid).match(/\d{4}-\d{2}-\d{2}/)||[])[0]; const hit=(xd && typeof clipDate==='function' && xd!==clipDate())?null:storyClipById(xid); if(hit) return hit; }   // v59p-audiomatch
  const cl=storyClips(); if(!cl.length) return null;
  const arr=Array.isArray(blk)?blk:[blk];
  const head=String(arr[0]||'').replace(/^\s*\d+\)\s*/,'');
  const body=arr.filter(l=>!/^\s*➜/.test(String(l||''))).join(' ');
  const urls=(String(body).match(/https?:\/\/[^\s<"')]+/g)||[]).map(u=>u.replace(/[?#].*$/,'').replace(/\/$/,''));
  const ht=clipMatchTok(head), bt=clipMatchTok(body); let best=null, bs=0, tie=false;   // v59p-audiomatch
  for(const c of cl){
    if(urls.length && urls.some(u=>c.urls.includes(u))) return c;                          // 1) same source URL
    const hn=clipPrefixStrip(head).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const tn=clipPrefixStrip(c.title).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    if(hn.length>=8 && hn===tn) return c;   // 2) exact headline
    // 3) v59p-audiomatch: real title match only. One shared word ("record", "inside", "styles", "america") is never enough.
    //    Need 2+ clip-title words in the story headline, at least one real topic word, and more than half of the clip's title words in the story.
    const ct=[...clipMatchTok(c.title)]; if(ct.length<2) continue;
    const inHead=ct.filter(w=>ht.has(w)), inAny=ct.filter(w=>ht.has(w)||bt.has(w));
    const strong=inHead.filter(w=>!CLIP_FIRST.has(w) && !CLIP_GENERIC.has(w) && !CLIP_NOSOLO.has(w));
    let sc=0;
    if(inHead.length>=2 && strong.length>=1 && inAny.length*2>ct.length) sc=inAny.length+inHead.length;
    else if(inHead.length>=3 && strong.length>=2) sc=inAny.length+inHead.length;
    if(sc>bs){ bs=sc; best=c; tie=false; } else if(sc && sc===bs && best && clipFamilyKey(best)!==clipFamilyKey(c)) tie=true;
  }
  return tie?null:best;
}
const CLIP_MATCH_IGNORE=new Set('news christmas xmas holiday holidays santa december november festive season seasonal live watch video clip supercut opener'.split(' '));   // v59p-audiomatch
function clipMatchTok(t){   // v59p-audiomatch
  const raw=String(t||'').toLowerCase();
  const out=new Set([...storyTok(raw, true)].filter(w=>!CLIP_MATCH_IGNORE.has(w) && !/^\d{1,2}am$/.test(w)));
  for(const m of raw.replace(/https?:\/\/\S+/g,' ').match(/\b(mlb|nba|nhl|nfl|gta|msu|ufc|wwe)\b/g)||[]) out.add(m);
  return out;
}
function clipFamilyKey(c){ return clipPrefixStrip(String((c&&c.title)||'')).toLowerCase().replace(/·.*$/,'').replace(/\(\d+:\d+\)/g,'').replace(/^[^:]{2,30}:\s*/,'').replace(/[^a-z0-9]+/g,' ').trim(); }

function storyAudioOf(it){ if(!it) return null; try{ if(typeof storyClipFor==='function') return storyClipFor(it)||null; }catch(e){} return null; }   // v59p-audiobadge
function attachStoryAudio(card, it){   /* v59p-audiobadge: put the clip badge inside this tile, keyed to the bit, right under the title */
  if(!card || !it || typeof inlineClipBtn!=='function') return null;
  let clip=null; try{ clip=storyAudioOf(it); }catch(e){ clip=null; }
  if(!clip || !clip.id) return null;
  const id=String(clip.id);
  const already=[...card.querySelectorAll('.sclipw')].find(el=>String(el.getAttribute('data-id')||'')===id);
  if(already){ card.classList.add('hasclip'); if(!card.getAttribute('data-clip-id')) card.setAttribute('data-clip-id', id); if(it.id) card.setAttribute('data-bit-id', String(it.id)); return already; }
  const w=inlineClipBtn(clip);
  let slot=card.querySelector('.sclipslot')||card.querySelector('.nclip');
  if(!slot){
    slot=h('div',{className:'sclipslot'});
    const title=card.querySelector(':scope > .r1ct, :scope > .buzzhd, :scope > .headline, :scope > .tt, :scope > .nhd')||card.querySelector('.r1ct, .buzzhd, .headline, .tt, .nhd');
    if(title && title.parentNode) title.parentNode.insertBefore(slot, title.nextSibling);
    else card.insertBefore(slot, card.firstChild);
  }
  slot.insertBefore(w, slot.firstChild);
  card.classList.add('hasclip');
  card.setAttribute('data-clip-id', id);
  if(it.id) card.setAttribute('data-bit-id', String(it.id));
  try{ hsOneOnAir(card); setTimeout(()=>{ try{ hsOneOnAir(card); }catch(e){} },0); }catch(e){}   // v59p-oneonair
  return w;
}
/* v59p-oneonair: a story tile that already has its own On air button drops the clip's second On air button.
   The story button stays the one control: marking it on air also marks the clip aired (Trending audio / other hosts see it), undo clears both. */
var HS_TILE_SEL='.storyblk, .ncard, .buzzcard, .bitcard, .r1card, .calfull, .hasclip';
function hsStoryAirFor(btn){
  let tile=btn.closest(HS_TILE_SEL), hops=0;
  while(tile && hops<3){
    const own=[...tile.querySelectorAll('.airbtn')].find(b=>!String(b.dataset.air||'').startsWith('clip:') && !b.closest('.sclipw'));
    if(own) return own;
    tile=tile.parentElement && tile.parentElement.closest(HS_TILE_SEL); hops++;
  }
  return null;
}
var hsOneMap={};
document.addEventListener('click',e=>{ const b=e.target && e.target.closest && e.target.closest('.airbtn'); if(!b) return; const k=String(b.dataset.air||''); if(!k || /^clip:/.test(k) || !hsOneMap[k]) return;
  setTimeout(()=>{ try{ const on=!!airEntryFor(k);
    hsOneMap[k].forEach(id=>{ const f=audioFamily(id); const dn=audioDone(id);
      if(on && !dn) f.ids.forEach(i=>{ if(!cst(i).u) setClip(i,{u:Date.now()}); });
      else if(!on && dn) audioReset(id); });
    if(typeof hsPaintAudio==='function') hsPaintAudio(); }catch(err){} },0); }, true);
function hsOneOnAir(root){
  root=root||document; let n=0;
  root.querySelectorAll('.sclipw .airbtn[data-air^="clip:"]').forEach(cb=>{
    const story=hsStoryAirFor(cb); if(!story) return;
    const clipId=String(cb.dataset.air).slice(5);
    cb.remove(); n++;
    const k=String(story.dataset.air||''); if(k){ (hsOneMap[k]=hsOneMap[k]||new Set()).add(clipId); }
  });
  return n;
}
(function(){ try{ let t=null; const run=()=>{ t=null; try{ hsOneOnAir(document); }catch(e){} };
  const mo=new MutationObserver(()=>{ if(!t) t=setTimeout(run,30); });
  const go=()=>{ mo.observe(document.body,{childList:true,subtree:true}); run(); };
  if(document.body) go(); else document.addEventListener('DOMContentLoaded',go); }catch(e){} })();
let inlineCur=null;
function inlineClipBtn(c){
  const dn=audioDone(c);
  const sec=c.secs||clipSecsOf(c); const lab='Clip'+(sec?' · '+(typeof fmt==='function'?fmt(sec):sec+'s'):'');
  const intro=clipIntroOf(c);
  const b=h('button',{className:'sclip'+(dn?' aired':''), type:'button', title:'Play clip: '+c.title, 'aria-label':'Play clip: '+c.title}, h('span',{className:'sci','aria-hidden':'true'},'▶'), h('span',{className:'scl'}, lab));
  if(!clipIsCarryover(c) && !clipOlder(c, clipDate(), clipDate())) b.classList.add('fresh');   // green = today's clip, yellow = older
  b.dataset.clip=c.id; b.dataset.hsAudio=c.url; if(audioSampled(c)) b.classList.add('played');
  b.onclick=e=>{ e.stopPropagation(); tapHaptic(); hsToggle(c.url, {title:c.title, id:c.id}); };
  const line=h('div',{className:'sclipintro'+(intro.missing?' missing':''), 'data-clip-intro':intro.missing?'missing':'ok'}, intro.missing?('no clip intro · '+intro.text):("What's in the clip: "+intro.text));
  const w=h('span',{className:'sclipw'+(dn?' aired':''), 'data-akey':audioKey(c), 'data-id':c.id}, line, b, clipAirBtn(c), ...audioTagBits(c)); hsPaintAudio(); return w; }

/* ================= station read sheet: once-per-shift reads + liners (station-reads.json + local overlay, synced) ================= */
/* v59j: 90s, 2K & Today Dance Party is a once-per-shift station read (st-dance-party), same strip and checkoff as Teacher of the Month, every host. Promo Read card on the daily sheet is unchanged. */
/* v59k +reads1204: Secret Santa (st-secret-santa, kill 2026-12-10), Kurtz playlist (st-kurtz-playlist, kill 2026-12-31), Dance Party (st-dance-party, kill 2026-12-31), and Precision furnace makeover (st-precision-furnace, kill 2026-12-31) are once-per-shift station reads for every host. */
/* v59l: daily ad/sponsor/promo reads never appear as Show Wrap items; one compact “Sponsored by:” line of unique sponsor names instead. Giveaways still list in the wrap as before. Jonas qualifier names, phones, locks and labels sync across devices (jn:/jnd:/jns: keys). Other giveaway winners (hs:gvWins) stay on this device; Jonas winners sync as jnw: keys. */
/* v59m: station/promo reads (Dance Party, Secret Santa, Kurtz Car Stereo, Teacher of the Month, and any other promo- key or category-Promo card) stay in #readStrip only — never as swipe-slider tabs. GTA Watch is also out of the slider. Filter is by key/id/category/title at render, so a later curate JSON cannot put them back.
   Got it grays a headline and sinks it to the bottom of its list (reversible, never deleted, never added to the Show Wrap). Only On Air adds a wrap row, once, deduped by item id. Daily ad/sponsor reads stay out of the wrap body; one “Sponsored by:” line sits at the top.
   storyClipFor matches on clip titles only (not SET UP text), strips SUPER-CLIP/CLIP/SUPERCUT prefixes, and needs 2 distinctive tokens or one rare 6+ headline token. Explicit clip ids win. Attached clips show a short intro from the sheet setup, or title + seconds + comedian, flagged “no clip intro” when the setup is missing. Stories with a real clip sort to the top of News / Local / National / Music / Gossip. Stale user pins older than 3 ET days are dropped; unpin and Got it work on every headline, including pins. */
var stDefaults=lsGet('hs:stDefaults', {sheetDate:'', reads:[], liners:[]});
var stOv=lsGet('hs:stLocal', {reads:{}, liners:{}, settings:{}});
var linerUsed=lsGet('hs:linerUsed', {});
async function loadStationReads(){
  if(isHttp){ try{ const j=await fetchJson('station-reads.json'); if(j && Array.isArray(j.reads)){ stDefaults=j; lsSet('hs:stDefaults', j); } }catch(e){} }
  refreshSponsorUI(); renderTabs(); if(state.tab==='liners') rerender(); }
function stSheetDate(){ return ((stOv||{}).settings||{}).sheetDate || (stDefaults||{}).sheetDate || ''; }
function stNote(){ const o=((stOv||{}).settings||{}).note; return o!=null ? o : ((stDefaults||{}).note||''); }
function allStReads(){ if(hsHides('stationReads')) return []; return mergeList((stDefaults||{}).reads, {items:(stOv||{}).reads||{}}); }
function allLiners(){ if(hsHides('stationReads')) return []; return mergeList((stDefaults||{}).liners, {items:(stOv||{}).liners||{}}); }
// kill: 'YYYY-MM-DD' = shown through the end of that day (ET); TBD / TFN / blank = never expires
function normKill(k, yearFrom){ const t=String(k||'').trim(); if(!t) return 'TBD'; if(/^(tbd|tfn)$/i.test(t)) return t.toUpperCase();
  if(/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m=t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/); if(m){ let y=m[3]?+m[3]:+(String(yearFrom||stSheetDate()||etParts().date).slice(0,4)); if(y<100) y+=2000; return y+'-'+String(m[1]).padStart(2,'0')+'-'+String(m[2]).padStart(2,'0'); }
  return t; }
function killLive(k){ const t=normKill(k); return !/^\d{4}-\d{2}-\d{2}$/.test(t) || etParts().date<=t; }
function killLabel(k){ const t=normKill(k); if(!/^\d{4}-\d{2}-\d{2}$/.test(t)) return t; const [y,m,d]=t.split('-'); return 'kill '+(+m)+'/'+(+d)+(killLive(t)?'':' · expired'); }
function liveStationReads(){ return allStReads().filter(r=>r.active!==false && killLive(r.kill) && (typeof itemFitsNow!=='function' || itemFitsNow(r))); }
function liveLiners(){ return allLiners().filter(l=>l.active!==false && killLive(l.kill)); }
function stAsSp(id){ const r=allStReads().find(x=>x.id===id); if(!r) return null;
  return {id:r.id, name:r.name, short:r.short||r.name, icon:r.icon||'📻', read:r.text||'', station:true, freq:(r.freq==='day'?'day':'shift')}; }
// readable type for ALL-CAPS station copy: original text kept, shown in sentence case with names restored
const ST_CAPS=['2K and Today Dance Party','Cherry T Ball Drop','Party for a Purpose','Front Street','Northwest Food Coalition','A Night to Shine New Year\u2019s Eve Celebration','New Year\u2019s Eve','Turtle Creek Casino and Hotel','Secret Santa','Christmas','Z93 Hits dot com','Z93hits.com','@Z93hits','Z93','AJ','TC','KAIR','Kurtz Car Stereo','Teacher of the Month','Kalkaska Festival of Trees','Kalkaska','Festival of Trees','Patriot Farms','Traverse City','Garfield','Highland','Facebook','Morning Rush','Courtney Rehmer','Courtney','Jimmy John\u2019s',"Jimmy John's",'Rihanna','Project Feed the Kids','Cali\u2019s Tea Party',"Cali's Tea Party",'Cali','Weekend Watchlist','This Day, Back in the Day','Random Fact of the Day','Off the Charts','Precision Plumbing and Heating Furnace Makeover','Precision Plumbing and Heating','Trane Comfort System','Precision TC dot com','The Pub','North Bar','2K','2000s','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday','November','December','October','90s','AM','PM','I','I\u2019m',"I'm"];
function readable(t){ t=String(t||''); const L=t.replace(/[^A-Za-z]/g,''); if(!L || L.replace(/[^A-Z]/g,'').length/L.length<0.7) return t;
  let o=t.toLowerCase().replace(/(^|[.!?]\s+|[—–]\s*|…\s*|\?\s*)([a-z])/g,(a,b,c)=>b+c.toUpperCase());
  for(const w of [...ST_CAPS].sort((a,b)=>b.length-a.length)){ const re=new RegExp('(^|[^A-Za-z0-9@])('+w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')(?![A-Za-z])','gi'); o=o.replace(re,(a,b)=>b+w); }
  o=o.replace(/(\d)\s*(am|pm)\b/gi,(a,d,x)=>d+x.toUpperCase());
  return o; }

/* --- Liners tab --- */
function lnUsedAt(id){ const r=(linerUsed||{})[currentShiftBucket()]; return r && r[id]; }
function setLiner(id, on){ const d=currentShiftBucket(); linerUsed[d]=linerUsed[d]||{};
  if(on) linerUsed[d][id]=new Date().toISOString(); else { const b=linerFindBucket(id); if(b!==d){ if(linerUsed[b]) delete linerUsed[b][id]; } else delete linerUsed[d][id]; }
  { const l=allLiners().find(x=>x.id===id); airSet('ln:'+id, on, l?(l.group+': '+readable(l.text)):'Liner', 'liners', true, l?readable(l.text):''); }
  linerUsed=pruneByDate(linerUsed, 14); lsSet('hs:linerUsed', linerUsed); }
function linerFindBucket(id){
  const prefer=currentShiftBucket();
  if(linerUsed[prefer] && linerUsed[prefer][id]) return prefer;
  const d=etParts().date;
  for(const k of Object.keys(linerUsed||{})){ if(parseBucketDate(k).date===d && linerUsed[k] && linerUsed[k][id]) return k; }
  return prefer;
}
var linerPick=null;
function renderLiners(view){
  const all=liveLiners(); const left=all.filter(l=>!lnUsedAt(l.id));
  view.append(h('div',{className:'catline'}, 'Station · continuous, when time permits'), h('h2',{}, '🎙 Liners'));
  view.append(h('div',{className:'lnmeta'}, h('b',{}, String(left.length)), ' of '+all.length+' left today', stSheetDate()?h('span',{className:'lnsd'}, ' · station sheet '+fmtSheetDate(stSheetDate())):null));
  if(stNote()) view.append(h('div',{className:'lnnote'}, readable(stNote())));
  const next=h('button',{className:'lnnext', type:'button', on:{click:()=>{ tapHaptic(); const pool=liveLiners().filter(l=>!lnUsedAt(l.id));
      if(!pool.length){ toast('All liners used today'); return; }
      const pk=pool[Math.floor(Math.random()*pool.length)]; linerPick=pk.id; setLiner(pk.id,true);
      toast('Liner marked used: '+pk.group, ()=>{ setLiner(pk.id,false); linerPick=null; rerender(); }); rerender();
      setTimeout(()=>{ const c=document.querySelector('#view .lnpick'); if(c) c.scrollIntoView({block:'nearest', behavior:'smooth'}); },30); }}}, '🎲 Next liner');
  view.append(next);
  const pk=linerPick && all.find(l=>l.id===linerPick);
  if(pk) view.append(h('div',{className:'lnpick'}, h('div',{className:'lng'}, pk.group+' · picked '+fmtTime(lnUsedAt(pk.id)||new Date().toISOString())), h('div',{className:'lnt'}, readable(pk.text))));
  const groups=[]; for(const l of all){ let g=groups.find(x=>x.name===l.group); if(!g){ g={name:l.group, items:[]}; groups.push(g); } g.items.push(l); }
  for(const g of groups){ const gl=g.items.filter(l=>!lnUsedAt(l.id)).length;
    view.append(h('div',{className:'subsec'}, g.name+' · '+gl+' of '+g.items.length+' left'));
    for(const l of g.items){ const u=lnUsedAt(l.id);
      view.append(h('div',{className:'lnc'+(u?' used':'')+(l.id===linerPick?' cur':'')},
        h('div',{className:'lnt'}, readable(l.text)),
        h('button',{className:'lnu', type:'button', 'aria-pressed':String(!!u), title:u?'Used today · tap to undo':'Mark used today', on:{click:()=>{ tapHaptic(); setLiner(l.id,!u); if(u && linerPick===l.id) linerPick=null; rerender(); }}}, u?'✓ '+fmtTime(u):'Use'))); } }
  if(!all.length) view.append(h('p',{className:'hint'}, 'No live liners. Add some in ☰ Menu → Station reads.')); }
function fmtSheetDate(d){ const m=String(d).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m? (+m[2])+'/'+(+m[3])+'/'+m[1].slice(2) : d; }

/* --- Station reads editor --- */
function openStEditor(){
  let rd=clone(allStReads()), ln=clone(allLiners()), sh=clone(defaultShifts()); let sd=stSheetDate(), note=stNote(); const box=$('#stEditor');
  const kIn=(o)=>h('input',{type:'text', value:o.kill||'', placeholder:'12/1, 2026-12-01, TBD or TFN', on:{input:e=>o.kill=e.target.value}});
  const draw=()=>{ box.innerHTML='';
    box.append(h('label',{},'Station sheet date'), h('input',{type:'date', value:sd, on:{input:e=>sd=e.target.value}}),
      h('label',{},'Header note'), h('input',{type:'text', value:note, on:{input:e=>note=e.target.value}}),
      h('div',{className:'hint'},'Kill date: the read shows through the end of that day (ET), then hides itself. TBD / TFN never expire.'));
    box.append(h('h4',{className:'sth'},'🕒 Weekday shifts (Mon–Fri)'),
      h('div',{className:'hint'},'Once-per-shift reads reset when the next shift starts. After the last end they stay as they are until the next weekday.'));
    sh.forEach((s,i)=>box.append(h('div',{className:'ed'},
      h('label',{},'Name'), h('input',{type:'text', value:s.name||'', on:{input:e=>s.name=e.target.value}}),
      h('label',{},'Starts'), h('input',{type:'time', value:s.start||'', on:{input:e=>s.start=e.target.value}}),
      h('label',{},'Ends (read by)'), h('input',{type:'time', value:s.end||'', on:{input:e=>s.end=e.target.value}}),
      h('div',{className:'rowb'}, h('button',{type:'button', className:'danger', on:{click:()=>{ if(sh.length>1 && confirm('Remove '+(s.name||'this shift')+'?')){ sh.splice(i,1); draw(); } }}}, '🗑 Remove shift')))));
    box.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ const last=sh[sh.length-1]; sh.push({id:'shift-'+uid(), name:'New shift', start:last?last.end:'00:00', end:'19:00'}); draw(); }}}, '➕ Add shift')));
    box.append(h('h4',{className:'sth'},'📻 Minimum once per shift'));
    for(const r of liveStationReads()) box.append(h('div',{className:'ed'}, h('div',{style:'font-weight:900'}, (r.icon||'📻')+' '+r.name+' · today'), tickButton(stAsSp(r.id), ()=>draw())));
    rd.forEach((r,i)=>box.append(h('div',{className:'ed'+(killLive(r.kill)?'':' expired')},
      h('div',{className:'sts'}, killLive(normKill(r.kill))?'':'⌛ Expired, hidden ('+killLabel(r.kill)+')'),
      h('label',{},'Name'), h('input',{type:'text', value:r.name||'', on:{input:e=>r.name=e.target.value}}),
      h('label',{},'Short name + icon'), h('div',{className:'row', style:'flex-wrap:nowrap'},
        h('input',{type:'text', value:r.short||'', on:{input:e=>r.short=e.target.value}}), h('input',{type:'text', value:r.icon||'', style:'max-width:80px', on:{input:e=>r.icon=e.target.value}})),
      h('label',{},'Kill date'), kIn(r),
      h('label',{},'Read (original text)'), h('textarea',{value:r.text||'', rows:4, on:{input:e=>r.text=e.target.value}}),
      h('label',{},'How often'),
      h('label',{className:'chk'}, h('input',{type:'radio', name:'stfreq-'+r.id, checked:(r.freq||'shift')!=='day', on:{change:()=>{ r.freq='shift'; }}}), 'Once per shift'),
      h('label',{className:'chk'}, h('input',{type:'radio', name:'stfreq-'+r.id, checked:r.freq==='day', on:{change:()=>{ r.freq='day'; }}}), 'Once per day'),
      h('label',{className:'chk'}, h('input',{type:'checkbox', checked:r.active!==false, on:{change:e=>r.active=e.target.checked}}), 'Active'),
      h('div',{className:'rowb'}, h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Delete '+(r.name||'this read')+'?')){ rd.splice(i,1); draw(); } }}}, '🗑 Delete read')))));
    box.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ rd.push({id:'st-'+uid(), name:'New read', short:'', icon:'📻', kill:'TBD', text:'', active:true, freq:'shift'}); draw(); }}}, '➕ Add read')));
    box.append(h('h4',{className:'sth'},'🎙 Liners (continuous, when time permits)'));
    const gnames=[...new Set(ln.map(l=>l.group).filter(Boolean))];
    ln.forEach((l,i)=>box.append(h('div',{className:'ed'+(killLive(l.kill)?'':' expired')},
      h('label',{},'Group'), h('input',{type:'text', value:l.group||'', list:'stGroups', on:{input:e=>l.group=e.target.value}}),
      h('label',{},'Kill date'), kIn(l),
      h('label',{},'Liner (original text)'), h('textarea',{value:l.text||'', rows:3, on:{input:e=>l.text=e.target.value}}),
      h('div',{className:'rowb'}, h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Delete this liner?')){ ln.splice(i,1); draw(); } }}}, '🗑 Delete liner')))));
    const dl=h('datalist',{id:'stGroups'}); gnames.forEach(g=>dl.append(h('option',{value:g}))); box.append(dl);
    box.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ ln.push({id:'ln-'+uid(), group:gnames[0]||'Website', kill:'TFN', text:''}); draw(); }}}, '➕ Add liner')));
    const nt=h('input',{type:'text', placeholder:'Optional note for the change log'});
    box.append(h('label',{},'Note'), nt,
      h('div',{className:'rowb'},
        h('button',{type:'button', style:'background:#2ecc71;color:#06210f;border-color:#2ecc71', on:{click:()=>{ saveSt(nt.value); $('#stModal').classList.remove('on'); }}}, '💾 Save'),
        h('button',{type:'button', on:{click:()=>$('#stModal').classList.remove('on')}}, 'Cancel')),
      h('div',{className:'rowb'},
        h('button',{type:'button', on:{click:()=>download('station-reads.json', {version:1, exported:new Date().toISOString(), sheetDate:stSheetDate(), note:stNote(), shifts:defaultShifts(), reads:allStReads(), liners:allLiners()})}}, '⬇ Export'),
        h('button',{type:'button', on:{click:()=>{ importHandler=(j,name)=>{ if(!Array.isArray(j.reads)) throw new Error('no "reads" list');
            stOv={reads:diffOverlay(stDefaults.reads, j.reads), liners:diffOverlay(stDefaults.liners, j.liners||[]), settings:{sheetDate:j.sheetDate||null, note:j.note!=null?j.note:null, shifts:Array.isArray(j.shifts)?j.shifts:null}}; lsSet('hs:stLocal', stOv);
            logSp('Station reads imported from '+name); refreshSponsorUI(true); openStEditor(); }; $('#importIn').click(); }}}, '⬆ Import'),
        h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Drop local station-read edits and go back to the published sheet? (Ticks are kept.)')){ stOv={reads:{},liners:{},settings:{}}; lsSet('hs:stLocal',stOv); logSp('Station reads reset to published sheet'); refreshSponsorUI(true); openStEditor(); } }}}, '↺ Defaults')),
      h('label',{},'Change log'), h('div',{className:'log'}, spLog.length? spLog.map(l=>fmtStamp(l.at)+' · '+l.what+(l.note?' ('+l.note+')':'')).join('\n') : 'No changes yet.')); };
  const saveSt=(lognote)=>{ const yr=sd||stSheetDate(); rd.forEach(r=>r.kill=normKill(r.kill, yr)); ln.forEach(l=>l.kill=normKill(l.kill, yr));
    const oR=allStReads(), oL=allLiners(), ch=[];
    for(const r of rd){ const p=oR.find(x=>x.id===r.id); if(!p){ ch.push('Station read added: '+r.name+' ('+killLabel(r.kill)+')'); continue; }
      const f=['name','short','icon','kill','text','active','freq'].filter(k=>JSON.stringify(p[k]||'')!==JSON.stringify(r[k]||''));
      if(f.length) ch.push('Station read edited: '+r.name+': '+f.map(k=>k==='kill'?'kill '+p.kill+' → '+r.kill:k).join(', ')); }
    for(const p of oR) if(!rd.some(r=>r.id===p.id)) ch.push('Station read deleted: '+p.name);
    for(const l of ln){ const p=oL.find(x=>x.id===l.id); if(!p){ ch.push('Liner added ('+l.group+')'); continue; }
      const f=['group','kill','text','active'].filter(k=>JSON.stringify(p[k])!==JSON.stringify(l[k])); if(f.length) ch.push('Liner edited ('+l.group+'): '+f.join(', ')); }
    for(const p of oL) if(!ln.some(l=>l.id===p.id)) ch.push('Liner deleted ('+p.group+')');
    if(sd!==stSheetDate()) ch.push('Station sheet date '+(stSheetDate()||'—')+' → '+(sd||'—'));
    if(note!==stNote()) ch.push('Station sheet note edited');
    const pubSh=(stDefaults.shifts&&stDefaults.shifts.length)?stDefaults.shifts:SHIFT_DEFAULTS;
    const normSh=sh.map((s,i)=>({id:s.id||('shift-'+i), name:String(s.name||'').trim()||('Shift '+(i+1)), start:normHm(s.start, i?'':'00:00'), end:normHm(s.end,'19:00')}));
    const pack=a=>JSON.stringify((a||[]).map((s,i)=>({id:s.id||('shift-'+i),name:s.name,start:normHm(s.start,'00:00'),end:normHm(s.end,'19:00')})));
    if(pack(normSh)!==pack(defaultShifts())) ch.push('Weekday shifts edited: '+normSh.map(s=>s.name+' '+fmt12(s.start)+'–'+fmt12(s.end)).join(', '));
    const shiftsOv=pack(normSh)===pack(pubSh)?null:normSh;
    stOv={reads:diffOverlay(stDefaults.reads, rd), liners:diffOverlay(stDefaults.liners, ln),
      settings:{sheetDate:(sd && sd!==stDefaults.sheetDate)?sd:null, note:(note!==(stDefaults.note||''))?note:null, shifts:shiftsOv}};
    lsSet('hs:stLocal', stOv); (ch.length?ch:['Station reads saved (no changes)']).forEach(c=>logSp(c, lognote));
    refreshSponsorUI(true); renderTabs(); };
  draw(); $('#stModal').classList.add('on'); }
$('#stEditBtn').onclick=openStEditor;
$('#stModal').addEventListener('click',e=>{ if(e.target.id==='stModal') $('#stModal').classList.remove('on'); });


/* ================= giveaways: listening appointments + daily mentions (giveaways.json + local overlay, synced) ================= */
var gvDefaults=lsGet('hs:gvDefaults', {giveaways:[]});
var gvOv=lsGet('hs:gvLocal', {items:{}});
var gvWins=lsGet('hs:gvWins', {});
async function loadGiveaways(){
  if(isHttp){ try{ const j=await fetchJson('giveaways.json'); if(j && Array.isArray(j.giveaways)){ gvDefaults=j; lsSet('hs:gvDefaults', j); } }catch(e){} }
  refreshSponsorUI(); if(state.tab==='cross'||state.tab==='wrap') rerender(); }
function allGiveaways(){ if(hsHides('giveaways')) return []; return mergeList((gvDefaults||{}).giveaways, gvOv); }
function gvWinBucket(id){ const k=typeof id==='string'?id:(id&&id.id)||''; gvWins=gvWins||{}; gvWins[k]=gvWins[k]||{}; return gvWins[k]; }
function gvWinList(id){ return Object.values(gvWinBucket(id)).sort((a,b)=>String(a.at||'').localeCompare(String(b.at||''))||String(a.id||'').localeCompare(String(b.id||''))); }
function gvWinPersist(){ lsSet('hs:gvWins', gvWins); if(window.__hsSyncSoon) window.__hsSyncSoon(); }   // v59p-jonassync: Jonas winners flatten to jnw:; other giveaways stay out of the snap
function gvWinAdd(id, name, phone){
  const g=allGiveaways().find(x=>x.id===id);
  const cap=+((g&&g.pairs)||0);
  if(cap && gvWinList(id).length>=cap){ toast('Already logged '+cap+' winners'); return null; }
  const wid='w'+uid();
  gvWinBucket(id)[wid]={id:wid, name:String(name||'').trim(), phone:String(phone||'').trim(), at:new Date().toISOString()};
  gvWinPersist(); return wid; }
function gvWinUpdate(id, w){ if(!w||!w.id) return; const cur=gvWinBucket(id)[w.id]; if(!cur) return; cur.name=String(w.name||'').trim(); cur.phone=String(w.phone||'').trim(); gvWinPersist(); }
function gvWinRemove(id, wid){ delete gvWinBucket(id)[wid]; if(!Object.keys(gvWinBucket(id)).length) delete gvWins[id]; gvWinPersist(); }
function gvLogsWinners(g){ return !!(g && (g.logWinners || +g.pairs)); }
function gvWinTag(sp){
  if(sp && sp.announce) return 'winners';
  const g=allGiveaways().find(x=>x.id===(sp&&sp.giveawayId||sp&&sp.id));
  const cap=+((g&&g.pairs)||0);
  if(gvLogsWinners(g)){ const n=gvWinList(g).length; return cap ? (n+'/'+cap) : (n+' winner'+(n===1?'':'s')); }
  return '1/day'; }
function gvWinLogEl(gid, host){ const box=host||h('div',{className:'gvloghost'}); renderGvWinLog(gid, box); return box; }
function renderGvWinLog(gid, host){
  const g=allGiveaways().find(x=>x.id===gid);
  if(!host) return;
  host.innerHTML='';
  if(g && g.id==='gv-jonas-brothers' && typeof jqOpenBtn==='function') host.append(jqOpenBtn(true));
  if(!g || !gvLogsWinners(g)) return;
  const list=gvWinList(g); const cap=+g.pairs||0;
  const rows=h('div',{className:'gvlog'});
  rows.append(h('h4',{},'Z93 winners: '+list.length+(cap?'/'+cap:'')));
  rows.append(h('p',{className:'hint'}, (g && g.id==='gv-jonas-brothers') ? 'Names and phones sync across your synced devices; never published publicly.' : 'Name and phone stay on this device only. They are not published.'));
  for(const w of list){
    rows.append(h('div',{className:'gvwinrow','data-win':w.id},
      h('input',{type:'text', className:'gvwname', value:w.name||'', placeholder:'Winner name', 'aria-label':'Winner name', on:{change:e=>{ w.name=e.target.value.trim(); gvWinUpdate(g.id,w); if(typeof renderReadStrip==='function') renderReadStrip(); }}}),
      h('input',{type:'tel', className:'gvwphone', value:w.phone||'', placeholder:'Phone', 'aria-label':'Winner phone', on:{change:e=>{ w.phone=e.target.value.trim(); gvWinUpdate(g.id,w); }}}),
      h('button',{type:'button', className:'danger', on:{click:()=>{ gvWinRemove(g.id,w.id); renderGvWinLog(g.id, host); if(typeof renderReadStrip==='function') renderReadStrip(); }}}, 'Remove')));
  }
  if(!cap || list.length<cap){
    const name=h('input',{type:'text', className:'gvwname', placeholder:'Winner name', 'aria-label':'New winner name'});
    const phone=h('input',{type:'tel', className:'gvwphone', placeholder:'Phone', 'aria-label':'New winner phone'});
    rows.append(h('div',{className:'gvwinrow','data-win-add':'1'},
      name, phone,
      h('button',{type:'button', on:{click:()=>{
        const n=name.value.trim(), p=phone.value.trim();
        if(!n && !p){ toast('Add a name or phone first'); return; }
        gvWinAdd(g.id,n,p); renderGvWinLog(g.id, host); if(typeof renderReadStrip==='function') renderReadStrip();
      }}}, 'Add winner')));
  }
  host.append(rows);
}
function ymdOrEmpty(k, yearFrom){ const t=String(k||'').trim(); if(!t || /^(tbd|tfn|-)$/i.test(t)) return '';
  const n=normKill(t, yearFrom); return /^\d{4}-\d{2}-\d{2}$/.test(n)?n:''; }
function gvKeyword(g, date){ const t=String(((g&&g.keywords)||{})[date||etParts().date]||'').trim(); return t; }
function gvKeywordLabel(g, date){ return gvKeyword(g, date) || 'TBD'; }
function fmtActTimes(times){ const xs=(times||[]).map(t=>{ const s=String(t||'').trim(); const m=s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i); if(!m) return s;
  let H=+m[1], M=+(m[2]||0); const ap=(m[3]||'').toLowerCase(); if(ap==='pm'&&H<12) H+=12; if(ap==='am'&&H===12) H=0; if(!m[3] && /^\d{1,2}:\d{2}$/.test(s)) {/* 24h */}
  const h=(H%12)||12; return h+(M?':'+String(M).padStart(2,'0'):'')+(H<12?' AM':' PM'); }).filter(Boolean);
  if(!xs.length) return ''; if(xs.length===1) return xs[0]; return xs.slice(0,-1).join(', ')+' and '+xs[xs.length-1]; }
function parseActTimes(s){ return String(s||'').split(/[,;/]+/).map(x=>x.trim()).filter(Boolean).map(t=>{
  const m=t.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i); if(!m) return t;
  let H=+m[1]; const M=m[2]||'00'; const ap=(m[3]||'').toLowerCase(); if(ap==='pm'&&H<12) H+=12; if(ap==='am'&&H===12) H=0; return String(H).padStart(2,'0')+':'+M; }); }
function hmToMin(hm){ const [H,M]=String(hm||'').split(':').map(Number); return (H||0)*60+(M||0); }
function gvLive(g, p=etParts()){ if(!g || g.active===false || g.archived===true) return false;   /* +sugarcontest: archived = finished contest */
  const start=ymdOrEmpty(g.start); if(start && p.date<start) return false;
  const end=ymdOrEmpty(g.end), ann=ymdOrEmpty(g.announce);
  const last=[end,ann].filter(Boolean).sort().pop();
  if(last && p.date>last) return false;
  return true; }
function gvDailyDue(g, p=etParts()){ if(!gvLive(g,p) || !isShowDay(p)) return false;
  const start=ymdOrEmpty(g.start); if(!start || p.date<start) return false;
  const end=ymdOrEmpty(g.end); if(end && p.date>end) return false;
  return true; }
function gvAnnounceDue(g, p=etParts()){ const ann=ymdOrEmpty(g.announce); return !!(g && g.active!==false && ann && p.date===ann && isShowDay(p)); }
function gvShiftOk(g, p=etParts()){
  const only=String((g&&g.onlyShift)||'').trim().toLowerCase();
  if(!only) return true;
  const sh=currentShift(p);
  if(!sh || sh.ended) return false;
  if(only==='truce' || only==='first'){ const f=firstShift(p); return !!(f && sh.id===f.id); }
  return sh.id===only; }
function gvMention(g, date){ const d=date||etParts().date; const kw=gvKeywordLabel(g,d); const times=fmtActTimes(g.activationTimes);
  const line=spSettings().studioLine||'231-929-4487';
  const custom=String(g.mention||'').trim();
  if(custom) return custom.replace(/\{keyword\}/gi,kw).replace(/\{times\}/gi,times||'').replace(/\{line\}/gi,line);
  let t=(g.icon?g.icon+' ':'')+(g.short||g.name||'Giveaway')+': listening appointment. Keyword: '+kw+'.';
  t+=' Text it in'; if(times) t+='; names activated at '+times; if(g.studioLine!==false) t+=' on the studio line '+line; t+='.';
  return t; }
function gvAnnounceToday(id){ return allGiveaways().some(g=>g.id===id && gvAnnounceDue(g)); }
/* A contest's strip button is for taking signups. From winner day on, the panel is in the Menu only. */
function gvStripOpen(id){ const g=allGiveaways().find(x=>x.id===id); const ann=g?ymdOrEmpty(g.announce):''; return !!g && g.active!==false && g.archived!==true && !(ann && etParts().date>=ann); }
/* A calendar row that repeats a giveaway's own winner day */
function gvWinnerDup(title, date){ const t=normT(title); return /winner/.test(t) && allGiveaways().some(g=>g.active!==false && g.short && ymdOrEmpty(g.announce)===date && t.includes(normT(g.short))); }
function gvAnnounceLine(g){ return String(g.announceText||'').trim() || ('Pick and announce the '+(g.pairs||'')+' '+(g.short||g.name||'')+' winners.').replace(/\s+/g,' ').trim(); }
function gvAsSp(id){ const all=allGiveaways(); let kind='mention', g=all.find(x=>x.id===id);
  if(!g && /(?:-announce|-win)$/.test(id)){ const base=id.replace(/-announce$|-win$/,''); g=all.find(x=>x.id===base); kind='announce'; }
  if(!g) return null;
  const read=kind==='announce'?gvAnnounceLine(g):gvMention(g);
  const short=kind==='announce'?((g.short||g.name||'Giveaway')+' winners'):(g.short||g.name);
  const wrapTitle=kind==='announce'?gvAnnounceLine(g):(String(g.mention||'').trim()?gvMention(g).replace(/^[^A-Za-z0-9]+/,''):(g.short||g.name)+' — keyword '+gvKeywordLabel(g));
  return {id: kind==='announce'?g.id+'-announce':g.id, name:g.name+(kind==='announce'?' winners':''), short, icon:g.icon||'🎟', read, giveaway:true, announce:kind==='announce', giveawayId:g.id, wrapTitle, wrapBody:read, shortLine:read, station:false}; }
function liveGiveawayTicks(p=etParts()){ const out=[];
  for(const g of allGiveaways()){ if(gvDailyDue(g,p) && gvShiftOk(g,p)) out.push(gvAsSp(g.id)); if(gvAnnounceDue(g,p) && gvShiftOk(g,p)) out.push(gvAsSp(g.id+'-announce')); }
  return out.filter(Boolean); }
function gvIsHot(p=etParts()){ for(const g of allGiveaways()){ if(!gvDailyDue(g,p)) continue;
    for(const t of (g.activationTimes||[])){ const hm=parseActTimes(t)[0]; if(!hm) continue;
      const d=hmToMin(p.hm)-hmToMin(hm); if(d>=-30 && d<=60) return true; } }
  return false; }
function gvSectionCard(key){ const p=etParts(); const list=allGiveaways().filter(g=>g.tagSection===key && gvDailyDue(g,p));
  if(!list.length) return null;
  const box=h('div',{className:'gvcross'});
  for(const g of list){ const sp=gvAsSp(g.id);
    let gvHead=sp.shortLine||sp.read;
    try{ if(g.id==='gv-secret-santa'){ const se=weekCalSantaEntry(p.date,g); if(se&&se.winnerLabel) gvHead+=" · Today's Secret Santa: "+se.winnerLabel+(se.label?' — '+se.label:''); } }catch(e){}   /* v59u-sswinner */
    box.append(h('div',{className:'gvk'}, (g.icon||'🎟')+' Giveaway'+(g.tagSection==='cross'?' · during Cross Talk with Courtney':'')),
      h('div',{className:'gvh'}, gvHead), tickButton(sp, ()=>{ if(state.tab===key) rerender(); }),
      h('button',{type:'button', style:'margin-top:8px;min-height:48px;width:100%', on:{click:()=>openRead(sp.id)}}, 'Open giveaway'));
      try{ if(typeof flagBtn==='function'){ const fid='fl:gv:'+String(g.id||sp.id||''); const row=h('div',{className:'gvkrow', 'data-flag-id':fid}); row.append(flagBtn({id:fid, kind:'giveaway', title:g.name||sp.short||sp.name||'Giveaway', tab:key, jump:{sel:'[data-flag-id="'+fid+'"]', tab:key}})); box.append(row); } }catch(e){}
    }
  return box; }

function gvWeekdays(g){ const start=ymdOrEmpty(g.start)||etParts().date; const end=ymdOrEmpty(g.end);
  const out=[]; let d=parseYmd(start); const cap=end?parseYmd(end):null;
  for(let i=0;i<60;i++){ const ds=ymd(d); if(d.getDay()>=1 && d.getDay()<=5) out.push(ds);
    if(cap && ds>=ymdOrEmpty(g.end)) break; if(!cap && out.length>=15 && ds>=etParts().date) break;
    d.setDate(d.getDate()+1); }
  const extra=Object.keys(g.keywords||{}).filter(k=>/^\d{4}-\d{2}-\d{2}$/.test(k) && !out.includes(k)).sort();
  return [...out, ...extra]; }

/* --- Giveaways editor --- */
function openGvEditor(){
  let work=clone(allGiveaways()); const box=$('#gvEditor');
  const draw=()=>{ box.innerHTML='';
    box.append(h('div',{className:'hint'},'One mention a day on show days, from the start date through the end date (leave the end blank to keep it up until you set one or delete it). You can limit a giveaway to AJ\'s morning shift only. A winners date shows a separate tick on that show day. Keywords start blank and show as “TBD” until you fill them in. Jonas winner and qualifier names and phones sync across your synced devices. Other giveaway winners stay on this device. They are never published publicly.'));
    const todayTicks=liveGiveawayTicks();
    if(todayTicks.length){ box.append(h('label',{},'Today\'s giveaway ticks ('+etParts().date+')'));
      for(const sp of todayTicks) box.append(h('div',{className:'ed'}, h('div',{style:'font-weight:900'}, (sp.icon||'🎟')+' '+(sp.short||sp.name)), tickButton(sp, ()=>draw()))); }
    const archBox=h('details',{className:'ed', id:'gvArch'}); let archN=0;   /* +sugarcontest: finished / archived giveaways fold into one collapsed block */
    work.forEach((g,i)=>{
      const last=[ymdOrEmpty(g.end),ymdOrEmpty(g.announce)].filter(Boolean).sort().pop(); const expired=!!last && etParts().date>last;
      const isArch=(g.archived===true) || expired; if(isArch) archN++;
      (isArch?archBox:box).append(h('div',{className:'ed'+(expired?' expired':'')},
        expired?h('div',{className:'sts'},'⌛ Past the end / announce date, hidden from the sheet'):null,
        h('label',{},'Name'), h('input',{type:'text', value:g.name||'', on:{input:e=>g.name=e.target.value}}),
        h('label',{},'Short name + icon'), h('div',{className:'row', style:'flex-wrap:nowrap'},
          h('input',{type:'text', value:g.short||'', on:{input:e=>g.short=e.target.value}}),
          h('input',{type:'text', value:g.icon||'', style:'max-width:80px', on:{input:e=>g.icon=e.target.value}})),
        h('label',{},'Prize'), h('input',{type:'text', value:g.prize||'', placeholder:'TBD', on:{input:e=>g.prize=e.target.value}}),
        h('label',{},'Pairs / winner cap'), h('input',{type:'number', min:'0', value:g.pairs||'', placeholder:'5', on:{input:e=>{ const n=parseInt(e.target.value,10); g.pairs=Number.isFinite(n)&&n>0?n:''; }}}),
        h('label',{},'Start date'), h('input',{type:'date', value:g.start||'', on:{input:e=>{ g.start=e.target.value; }}}),
        h('label',{},'End date (blank = keep showing on weekdays)'), h('input',{type:'date', value:g.end||'', on:{input:e=>g.end=e.target.value}}),
        h('label',{},'Activation times (e.g. 7am, 11am, 4pm)'), h('input',{type:'text', value:fmtActTimes(g.activationTimes)||'', placeholder:'7am, 11am, 4pm', on:{input:e=>g.activationTimes=parseActTimes(e.target.value)}}),
        h('label',{},'Winners announce date'), h('input',{type:'date', value:g.announce||'', on:{input:e=>g.announce=e.target.value}}),
        h('label',{},'Winners tick text'), h('input',{type:'text', value:g.announceText||'', placeholder:'Pick and announce the winners', on:{input:e=>g.announceText=e.target.value}}),
        h('label',{},'Event date + name'), h('div',{className:'row', style:'flex-wrap:nowrap'},
          h('input',{type:'date', value:g.event||'', on:{input:e=>g.event=e.target.value}}),
          h('input',{type:'text', value:g.eventName||'', placeholder:'Show name', on:{input:e=>g.eventName=e.target.value}})),
        h('label',{},'Custom daily mention (optional; use {keyword}, {times}, {line})'), h('textarea',{value:g.mention||'', rows:3, placeholder:'Leave blank for the listening-appointment wording', on:{input:e=>g.mention=e.target.value}}),
        h('label',{},'Show this mention on'), (function(){ const sel=h('select',{on:{change:e=>{ g.onlyShift=e.target.value; }}}); sel.append(h('option',{value:''},'Every weekday shift'), h('option',{value:'truce'},"AJ's morning shift only")); sel.value=g.onlyShift||''; return sel; })(),
        h('label',{className:'chk'}, h('input',{type:'checkbox', checked:!!g.logWinners || !!(+g.pairs), on:{change:e=>g.logWinners=e.target.checked}}), 'Log winner names and phones (Jonas winners sync across your synced devices; others stay on this device; never published publicly)'),
        h('label',{},'Tag a sheet section (e.g. cross for Cross Talk)'), h('input',{type:'text', value:g.tagSection||'', placeholder:'cross', on:{input:e=>g.tagSection=e.target.value.trim()}}),
        h('label',{className:'chk'}, h('input',{type:'checkbox', checked:g.studioLine!==false, on:{change:e=>g.studioLine=e.target.checked}}), 'Mention the studio line (links the TVC Airport read)'),
        h('label',{},'Notes'), h('textarea',{value:g.notes||'', rows:3, on:{input:e=>g.notes=e.target.value}}),
        h('label',{},'Keywords by day (blank = “keyword TBD”)'),
        ...gvWeekdays(g).map(ds=>{ g.keywords=g.keywords||{};
          return h('div',{className:'gvkw'}, h('input',{type:'date', value:ds, disabled:true}),
            h('input',{type:'text', value:g.keywords[ds]||'', placeholder:'keyword TBD', on:{input:e=>{ g.keywords=g.keywords||{}; if(e.target.value.trim()) g.keywords[ds]=e.target.value.trim(); else delete g.keywords[ds]; }}})); }),
        h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ const ds=prompt('Add a keyword date (YYYY-MM-DD)'); if(!ds) return; const n=ymdOrEmpty(ds,g.start); if(!n){ alert('Use a real date.'); return; } g.keywords=g.keywords||{}; if(g.keywords[n]==null) g.keywords[n]=''; draw(); }}}, '➕ Add a keyword date')),
        h('label',{className:'chk'}, h('input',{type:'checkbox', checked:g.active!==false, on:{change:e=>g.active=e.target.checked}}), 'Active'),
        (gvLogsWinners(g)?gvWinLogEl(g.id):null),
        h('div',{className:'rowb'}, h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Delete '+(g.name||'this giveaway')+'?')){ work.splice(i,1); draw(); } }}}, '🗑 Delete giveaway'))));
    });
    if(archN){ archBox.prepend(h('summary',{style:'font-weight:900;min-height:44px'}, '📦 Archived / finished ('+archN+')')); box.append(archBox); }
    const nt=h('input',{type:'text', placeholder:'Optional note for the change log'});
    box.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ work.push({id:'gv-'+uid(), name:'New giveaway', short:'', icon:'🎟', prize:'', pairs:'', start:etParts().date, end:'', activationTimes:[], keywords:{}, announce:'', announceText:'', event:'', eventName:'', studioLine:true, onlyShift:'', logWinners:false, mention:'', tagSection:'', notes:'', active:true}); draw(); }}}, '➕ Add giveaway')),
      h('label',{},'Note'), nt,
      h('div',{className:'rowb'},
        h('button',{type:'button', style:'background:#2ecc71;color:#06210f;border-color:#2ecc71', on:{click:()=>{ saveGv(nt.value); $('#gvModal').classList.remove('on'); }}}, '💾 Save'),
        h('button',{type:'button', on:{click:()=>$('#gvModal').classList.remove('on')}}, 'Cancel')),
      h('div',{className:'rowb'},
        h('button',{type:'button', on:{click:()=>download('giveaways.json', {version:1, exported:new Date().toISOString(), giveaways:allGiveaways()})}}, '⬇ Export'),
        h('button',{type:'button', on:{click:()=>{ importHandler=(j,name)=>{ if(!Array.isArray(j.giveaways)) throw new Error('no "giveaways" list');
            gvOv={items:diffOverlay((gvDefaults||{}).giveaways, j.giveaways)}; lsSet('hs:gvLocal', gvOv);
            logSp('Giveaways imported from '+name); refreshSponsorUI(true); openGvEditor(); }; $('#importIn').click(); }}}, '⬆ Import'),
        h('button',{type:'button', className:'danger', on:{click:()=>{ if(confirm('Drop local giveaway edits and go back to the published list? (Ticks are kept.)')){ gvOv={items:{}}; lsSet('hs:gvLocal',gvOv); logSp('Giveaways reset to published list'); refreshSponsorUI(true); openGvEditor(); } }}}, '↺ Defaults'))); };
  const saveGv=(lognote)=>{
    work.forEach(g=>{ g.start=ymdOrEmpty(g.start,g.start)||g.start||''; g.end=ymdOrEmpty(g.end,g.start); g.announce=ymdOrEmpty(g.announce,g.start); g.event=ymdOrEmpty(g.event,g.start);
      g.activationTimes=parseActTimes((g.activationTimes||[]).join(', ')); const kw={}; for(const [d,v] of Object.entries(g.keywords||{})){ const k=ymdOrEmpty(d,g.start), t=String(v||'').trim(); if(k&&t) kw[k]=t; } g.keywords=kw;
      const pn=parseInt(g.pairs,10); g.pairs=Number.isFinite(pn)&&pn>0?pn:''; g.onlyShift=String(g.onlyShift||'').trim(); g.logWinners=!!g.logWinners || !!g.pairs; });
    const old=allGiveaways(), ch=[];
    for(const g of work){ const p=old.find(x=>x.id===g.id); if(!p){ ch.push('Giveaway added: '+g.name); continue; }
      const f=['name','short','icon','prize','pairs','start','end','activationTimes','keywords','announce','announceText','event','eventName','studioLine','onlyShift','logWinners','mention','tagSection','notes','active','url'].filter(k=>JSON.stringify(p[k]??'')!==JSON.stringify(g[k]??''));
      if(f.length) ch.push('Giveaway edited: '+g.name+': '+f.join(', ')); }
    for(const p of old) if(!work.some(g=>g.id===p.id)) ch.push('Giveaway deleted: '+p.name);
    gvOv={items:diffOverlay((gvDefaults||{}).giveaways, work)}; lsSet('hs:gvLocal', gvOv);
    (ch.length?ch:['Giveaways saved (no changes)']).forEach(c=>logSp(c, lognote));
    refreshSponsorUI(true); if(state.tab==='cross'||state.tab==='wrap') rerender(); };
  draw(); $('#gvModal').classList.add('on'); }
$('#gvEditBtn').onclick=openGvEditor;
$('#gvModal').addEventListener('click',e=>{ if(e.target.id==='gvModal') $('#gvModal').classList.remove('on'); });


/* ================= Gavin DeGraw text-to-qualify tracker (v59t-gavin: hs:gavinQual local; qualifiers sync privately as gd:<id>, keywords gdk:<day>, winners gdw:<n>; never in any repo/_site file) ================= */
var GD_KEY='hs:gavinQual';
var GD_DAYS=['2026-12-08','2026-12-09','2026-12-10','2026-12-11'];
var GD_DAYN={'2026-12-08':'Tue 12/8','2026-12-09':'Wed 12/9','2026-12-10':'Thu 12/10','2026-12-11':'Fri 12/11'};
var GD_SLOTS=['08:00','11:00','16:00'];
var GD_KW0={'2026-12-08':["CHARIOT","FIRE","SOLDIER"],'2026-12-09':["FOLLOW THROUGH","BELIEF","SWEETER"],'2026-12-10':["FREE","MAKE A MOVE","BEST I EVER HAD"],'2026-12-11':["I DON'T WANT TO BE","IN LOVE WITH A GIRL","NOT OVER YOU"]};
var gdEditId=null, gdOpenFlag=false;
function gdLoad(){ var o=null; try{ o=JSON.parse(LS.getItem(GD_KEY)); }catch(e){ o=null; } var b={v:1, kw:{}, q:{}, win:{}}; if(!o||typeof o!=='object') return b;
  if(o.kw&&typeof o.kw==='object') for(var d in o.kw){ if(Array.isArray(o.kw[d])) b.kw[d]=o.kw[d].map(function(x){return String(x||'');}).slice(0,3); }
  if(o.q&&typeof o.q==='object') for(var id in o.q){ var r=o.q[id]; if(r&&typeof r==='object') b.q[id]=gdRec(id,r); }
  if(o.win&&typeof o.win==='object') for(var n in o.win){ var w=o.win[n]; if(w&&typeof w==='object') b.win[n]=gdWin(n,w); }
  return b; }
function gdRec(id,r){ var o={id:id, n:String(r.n||''), p:String(r.p||''), k:String(r.k||''), d:String(r.d||''), s:String(r.s||''), x:String(r.x||''), a:r.a||null, t:+r.t||0}; if(r.lk===true||r.lk===false) o.lk=r.lk; if(r.la) o.la=r.la; if(String(r.e||'').trim()) o.e=String(r.e).trim(); return o; }   /* +gavinemail: e = email, only carried when set */   /* +gavinsignups: lk/la = per-signup lock, only carried when set */
function gdWin(n,w){ return {n:String(w.n||''), p:String(w.p||''), k:String(w.k||''), d:String(w.d||''), s:String(w.s||''), id:String(w.id||''), c:!!w.c, a:w.a||null, t:+w.t||0, locked:!!w.locked, e:String(w.e||'').trim()}; }
function gdSaveQuiet(o){ try{ LS.setItem(GD_KEY, JSON.stringify(o)); }catch(e){} }
function gdSave(o){ gdSaveQuiet(o); if(window.__hsSyncSoon) window.__hsSyncSoon(); }
function gdKwOf(data,d,si){ var a=data.kw[d]; var v=a&&a[si]!=null&&String(a[si]).trim()?a[si]:(GD_KW0[d]||[])[si]; return String(v||''); }
function gdDigits(p){ return String(p||'').replace(/\D/g,''); }
function gdHitLabel(d,s){ return (GD_DAYN[d]||d)+' · '+fmt12(s); }
function gdAllHits(){ var out=[]; GD_DAYS.forEach(function(d){ GD_SLOTS.forEach(function(s,i){ out.push({d:d,s:s,i:i}); }); }); return out; }
function gdNearestHit(){ var p=etParts(), now=p.date+'T'+p.hm, hits=gdAllHits(), pick=hits[0];
  for(var i=0;i<hits.length;i++){ var st=new Date(hits[i].d+'T'+hits[i].s+':00-05:00').getTime()-20*60000, nowMs=new Date(p.date+'T'+p.hm+':00-05:00').getTime(); if(st<=nowMs) pick=hits[i]; }
  return pick; }
/* sync: qualifiers gd:<id> (compact), keywords gdk:<day> (array, no phone), winners gdw:<n>; phones allowed only on gd:/gdw: records */
function gdSyncSnap(m){ var o=gdLoad();
  for(var id in o.q){ var r=o.q[id]; m['gd:'+id]={n:r.n,phone:r.p,k:r.k,d:r.d,s:r.s,x:r.x,a:r.a,t:r.t}; if(r.lk===true||r.lk===false) m['gd:'+id].lk=r.lk; if(r.la) m['gd:'+id].la=r.la; if(r.e) m['gd:'+id].email=r.e; }
  for(var d in o.kw){ var def=GD_KW0[d]||[]; var a=o.kw[d]; var same=a.length===def.length && a.every(function(x,i){return x===def[i];}); if(!same) m['gdk:'+d]=a; }
  for(var n in o.win){ var w=o.win[n]; m['gdw:'+n]={n:w.n,phone:w.p,k:w.k,d:w.d,s:w.s,id:w.id,c:w.c,a:w.a,t:w.t,locked:!!w.locked}; if(w.e) m['gdw:'+n].email=w.e; } }
function gdSyncApply(kind,rest,val,del){ var o=gdLoad();
  if(kind==='gd'){ if(del||!val||typeof val!=='object'){ delete o.q[rest]; } else o.q[rest]=gdRec(rest,{n:val.n,p:val.phone,k:val.k,d:val.d,s:val.s,x:val.x,a:val.a,t:val.t,lk:val.lk,la:val.la,e:val.email}); }
  else if(kind==='gdk'){ if(del||!Array.isArray(val)) delete o.kw[rest]; else o.kw[rest]=val.map(function(x){return String(x||'');}).slice(0,3); }
  else if(kind==='gdw'){ if(del||!val||typeof val!=='object') delete o.win[rest]; else o.win[rest]=gdWin(rest,{n:val.n,p:val.phone,k:val.k,d:val.d,s:val.s,id:val.id,c:val.c,a:val.a,t:val.t,locked:val.locked,e:val.email}); }
  gdSaveQuiet(o); if(gdOpenFlag && typeof renderGavin==='function') renderGavin(); }
function gdRandPick(n){ try{ var a=new Uint32Array(1); crypto.getRandomValues(a); return a[0]%n; }catch(e){ return Math.floor(Math.random()*n); } }
var GD_WIN_MAX=4;   /* +gavinsignups: AJ 12/7 — Monday draw picks 4 winners */
var GD_NW='No Winner';
var gdNewOpen={}, gdPend={};
function gdNormName(n){ var s=String(n||'').trim().replace(/\s*\([^)]*\)\s*$/,'').replace(/\s+/g,' ').toLowerCase(); return s; }
function gdIsNW(n){ return typeof jqIsNoWinner==='function' ? jqIsNoWinner(n) : /^\s*no\s*winner\s*$/i.test(String(n||'').trim()); }
function gdEntryLocked(r){ return r.lk!==false; }   /* entries saved before +gavinsignups count as locked (they were saved) */
function gdTown(n){ if(typeof jqSplitTown==='function') return jqSplitTown(n).town||''; var m=String(n||'').trim().match(/^(.*?)\s*\(([^)]+)\)\s*$/); return m&&m[1].trim()?m[2].trim():''; }
function gdBareName(n){ if(typeof jqSplitTown==='function') return jqSplitTown(n).name||''; var m=String(n||'').trim().match(/^(.*?)\s*\(([^)]+)\)\s*$/); return m&&m[1].trim()?m[1].trim():String(n||'').trim(); }
function gdSlotKey(d,s){ return d+'|'+s; }
function gdRowsFor(o,d,s){ return Object.keys(o.q).map(function(i){return o.q[i];}).filter(function(r){return r.d===d&&r.s===s;}).sort(function(a,b){return (a.t||0)-(b.t||0);}); }
function gdNormEmail(e){ return String(e||'').trim().toLowerCase(); }
function gdEmailLooksOk(e){ e=String(e||'').trim(); return !e || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e); }   /* +gavinemail: light check only; saving is never blocked */
function gdDupeOf(o,name,phone,exceptId,email){
  var p=gdDigits(phone), n=gdNormName(name), em=gdNormEmail(email); if(gdIsNW(name)) return [];
  var out=[]; Object.keys(o.q).map(function(i){return o.q[i];}).sort(function(a,b){return (a.t||0)-(b.t||0);}).forEach(function(r){
    if(exceptId && r.id===exceptId) return; if(gdIsNW(r.n)) return;
    var rp=gdDigits(r.p), rn=gdNormName(r.n), re=gdNormEmail(r.e);
    var why=(p&&rp&&p===rp)?'phone':((em&&re&&em===re)?'email':((n&&rn&&n===rn)?'name':'')); if(why) out.push({r:r, why:why}); });
  return out; }
function gdDupeText(d){ return d.map(function(x){ return (x.r.n||'(no name)')+' at '+gdHitLabel(x.r.d,x.r.s); }).filter(function(v,i,a){return a.indexOf(v)===i;}).join('; '); }
function gdConfirmDupe(o,name,phone,exceptId,email){ var d=gdDupeOf(o,name,phone,exceptId,email); if(!d.length) return true;
  return confirm('⚠ Possible duplicate: same '+(d.some(function(x){return x.why==='phone';})&&d.some(function(x){return x.why==='name';})?'name and phone':d[0].why)+' as '+gdDupeText(d)+'.\n\nSave anyway? Each person only counts once in the Monday draw.'); }
function gdEligible(o, excludeWinners){
  var won=[]; if(excludeWinners) for(var n in o.win){ var w=o.win[n]; if(w) won.push({n:w.n,p:w.p,id:w.id}); }
  var recs=Object.keys(o.q).map(function(i){return o.q[i];}).sort(function(a,b){return (a.t||0)-(b.t||0);}).filter(function(r){ return !gdIsNW(r.n) && (String(r.p||'').trim()||String(r.n||'').trim()||String(r.e||'').trim()); });
  var seen={}, first=[];
  recs.forEach(function(r){ var key=gdNormName(r.n)+'|'+gdDigits(r.p); if(seen[key]) return; seen[key]=1; first.push(r); });
  first=first.filter(function(r){ if(gdDigits(r.p)) return true; var n=gdNormName(r.n); return !(n && first.some(function(x){ return x!==r && gdNormName(x.n)===n && gdDigits(x.p); })); });
  /* same phone = same person even if the name is spelled differently */
  var seenP={}; first=first.filter(function(r){ var p=gdDigits(r.p); if(!p) return true; if(seenP[p]) return false; seenP[p]=1; return true; });
  /* +gavinemail: same email = same person */
  var seenE={}; first=first.filter(function(r){ var em=gdNormEmail(r.e); if(!em) return true; if(seenE[em]) return false; seenE[em]=1; return true; });
  if(!excludeWinners) return first;
  return first.filter(function(r){ var rp=gdDigits(r.p), rn=gdNormName(r.n);
    return !won.some(function(w){ var wp=gdDigits(w.p), wn=gdNormName(w.n); if(rp&&wp) return rp===wp; if(w.id && w.id===r.id) return true; return !!(rn&&wn&&rn===wn); }); }); }
function gdWinKeys(o){ return Object.keys(o.win||{}).filter(function(k){ var w=o.win[k]; return w && (String(w.n||'').trim()||String(w.p||'').trim()); }).sort(function(a,b){return (+a)-(+b);}); }
function gdNextSlot(o){ if(gdWinKeys(o).length>=GD_WIN_MAX) return null; for(var i=0;i<GD_WIN_MAX;i++){ if(!o.win[String(i)]) return String(i); } return null; }
function gdLockedCount(o){ var n=0; for(var k in o.win){ if(o.win[k]&&o.win[k].locked) n++; } return n; }
function gdToPick(r){ var bare=gdBareName(r.n); return {name:bare||'(no name)', display:r.n||'(no name)', town:gdTown(r.n), phone:r.p||'', email:r.e||'', qid:r.id, k:r.k, d:r.d, s:r.s, id:r.id}; }
function gdOrdinal(o, slot, redraw){ if(slot!=null && slot!=='' && !isNaN(+slot)) return (+slot)+2; return gdWinKeys(o).length+2; }   /* +gavinmain: Pair 1 given away live Mon 12/7 */
const GD_PAIR_TOTAL=5;
function gdOpenPicker(slot, redraw){ var o=gdLoad();
  if(!redraw){ var next=gdNextSlot(o); if(!next){ if(typeof toast==='function') toast('All '+GD_WIN_MAX+' winners are picked. Unlock one to pick again'); return; } slot=slot||next; }
  if(slot!=null && o.win[slot] && o.win[slot].locked){ if(typeof toast==='function') toast('Unlock this winner first to pick again'); return; }
  var pool=gdEligible(o,true).map(gdToPick); if(!pool.length){ if(typeof toast==='function') toast('No signups to pick from yet'); return; }
  if(typeof hsOpenPicker!=='function'){ if(typeof toast==='function') toast('Picker is not ready yet'); return; }
  hsOpenPicker({pool:pool, title:'Gavin DeGraw winner', meta:'Winner '+gdOrdinal(o,slot,redraw)+' of '+GD_PAIR_TOTAL+' · '+(GD_PAIR_TOTAL-gdOrdinal(o,slot,redraw)+1)+' to go (incl. this one) · picking from '+pool.length+' signup'+(pool.length===1?'':'s'),
    onLand:function(){},
    acts:function(winner){ return [
      h('button',{type:'button', id:'gdLockBtn', style:'background:var(--accent);color:#111;border-color:var(--accent)', on:{click:function(){ tapHaptic(); gdLockWinner(slot, winner); closeJonasPicker(); if(gdOpenFlag) renderGavin(); }}}, 'Lock in winner'),
      h('button',{type:'button', on:{click:function(){ tapHaptic(); gdOpenPicker(slot, true); }}}, 'Redraw'),
      h('button',{type:'button', on:{click:function(){ closeJonasPicker(); }}}, 'Close')
    ]; },
    onClose:function(){ var b=document.getElementById('gdPickBtn'); if(b&&b.focus) b.focus({preventScroll:true}); }
  }); }
function gdLockWinner(slot, winner){ var o=gdLoad();
  o.win[String(slot)]={n:winner.display||winner.name||'', p:winner.phone||'', k:winner.k||'', d:winner.d||'', s:winner.s||'', id:winner.id||winner.qid||'', c:false, a:new Date().toISOString(), t:Date.now(), locked:true, e:String(winner.email||'').trim()};
  gdSave(o); if(typeof toast==='function') toast('Winner locked'); }
function gdLockExisting(slot){ var o=gdLoad(); if(!o.win[slot]) return; o.win[slot].locked=true; o.win[slot].t=Date.now(); gdSave(o); if(typeof toast==='function') toast('Winner locked'); renderGavin(); }
function gdUnlockWinner(slot){ var o=gdLoad(); var w=o.win[slot]; if(!w) return; if(!confirm('Unlock '+(w.n||'this winner')+'? You can pick again after that.')) return; delete o.win[slot]; gdSave(o); renderGavin(); }
function gdDraw(){ gdOpenPicker(); }
function gdRedraw(slot){ var o=gdLoad(); if(o.win[slot]&&o.win[slot].locked){ if(typeof toast==='function') toast('Unlock this winner first to pick again'); return; } gdOpenPicker(slot, true); }
function gdClearDraw(){ if(!confirm('Clear the winners list?')) return; var o=gdLoad(); o.win={}; gdSave(o); renderGavin(); }
function gdNewId(){ return Date.now().toString(36)+uid(); }
function gdDropNW(o,d,s){ for(var id in o.q){ var r=o.q[id]; if(r.d===d&&r.s===s&&gdIsNW(r.n)) delete o.q[id]; } }
/* per-slot signup: lock a new row (Jonas-style Lock) */
function gdLockNew(d,s,name,phone,email){ var o=gdLoad(); name=String(name||'').trim(); phone=String(phone||'').trim(); email=String(email||'').trim();
  if(!name && !phone && !email){ toast('Add a name, phone or email first'); return false; }
  if(gdIsNW(name)) return gdMarkNoWinner(d,s);
  if(!gdConfirmDupe(o,name,phone,null,email)) return false;
  gdDropNW(o,d,s);
  var si=GD_SLOTS.indexOf(s), nid=gdNewId(), now=new Date().toISOString();
  o.q[nid]={id:nid,n:name,p:phone,k:gdKwOf(o,d,si),d:d,s:s,x:'',a:now,t:Date.now(),lk:true,la:now}; if(email) o.q[nid].e=email;
  delete gdNewOpen[gdSlotKey(d,s)]; delete gdPend['new:'+gdSlotKey(d,s)];
  gdSave(o); toast('Locked ✓'); return true; }
function gdMarkNoWinner(d,s){ var o=gdLoad(); var rows=gdRowsFor(o,d,s).filter(function(r){return !gdIsNW(r.n);});
  if(rows.length){ if(!confirm('This slot already has '+rows.length+' signup'+(rows.length===1?'':'s')+'. Mark it No Winner anyway?')) return false; }
  var nid=gdNewId(), now=new Date().toISOString();
  o.q[nid]={id:nid,n:GD_NW,p:'',k:'',d:d,s:s,x:'',a:now,t:Date.now(),lk:true,la:now};
  delete gdNewOpen[gdSlotKey(d,s)]; delete gdPend['new:'+gdSlotKey(d,s)];
  gdSave(o); toast('Marked No Winner'); return true; }
/* lock edits on an existing (unlocked) row */
function gdLockEdit(id,name,phone,email){ var o=gdLoad(); var r=o.q[id]; if(!r) return false; name=String(name||'').trim(); phone=String(phone||'').trim();
  if(email===undefined) email=r.e||''; email=String(email||'').trim();
  if(!name && !phone && !email){ toast('Add a name, phone or email first'); return false; }
  if(!gdIsNW(name) && !gdConfirmDupe(o,name,phone,id,email)) return false;
  r.n=name; r.p=phone; if(email) r.e=email; else delete r.e; r.lk=true; r.la=r.la||new Date().toISOString(); r.t=Date.now();
  if(!gdIsNW(name)) gdDropNW(o,r.d,r.s);
  gdEditId=null; gdSave(o); toast('Locked ✓'); return true; }
function gdUnlockEntry(id){ var o=gdLoad(); var r=o.q[id]; if(!r) return; r.lk=false; gdEditId=id; gdSave(o); renderGavin();
  setTimeout(function(){ var n=document.querySelector('.gdentry[data-gid="'+id+'"] input.gdn'); if(n&&n.focus) n.focus({preventScroll:true}); },40); }
function gdDelete(id){ var o=gdLoad(); var r=o.q[id]; if(!r) return; if(!confirm('Delete '+(r.n||'this signup')+'?')) return; delete o.q[id]; if(gdEditId===id) gdEditId=null; gdSave(o); renderGavin(); }
function gdCsvEscape(v){ v=String(v==null?'':v); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }
function gdCsvText(){ var o=gdLoad(); var lines=[['Day','Time','Keyword','Name','Phone','Email','Note','Status','Locked at'].map(gdCsvEscape).join(',')];
  gdAllHits().forEach(function(x){ var rows=gdRowsFor(o,x.d,x.s); var kw=gdKwOf(o,x.d,x.i); var day=GD_DAYN[x.d]||x.d, tm=(typeof fmt12==='function')?fmt12(x.s):x.s;
    if(!rows.length){ lines.push([day,tm,kw,'','','','','',''].map(gdCsvEscape).join(',')); return; }
    rows.forEach(function(r){ lines.push([day,tm,kw,r.n,r.p,r.e||'',r.x,gdEntryLocked(r)?'Locked':'Not locked',(gdEntryLocked(r)&&(r.la||r.a))?((typeof jqFmtTs==='function')?jqFmtTs(r.la||r.a):(r.la||r.a)):''].map(gdCsvEscape).join(',')); }); });
  var wk=gdWinKeys(o); lines.push(''); lines.push(['Winners (5 pairs)'].map(gdCsvEscape).join(','));
  lines.push(['Pair 1','Given away live Mon 12/7 (in-studio, with Mandy)','','','',''].map(gdCsvEscape).join(','));
  lines.push(['Winner','Name','Phone','Email','Status','Locked at'].map(gdCsvEscape).join(','));
  if(wk.length){
    wk.forEach(function(k){ var w=o.win[k]; var c=gdWinnerContact(o,w); lines.push(['Winner '+(+k+2), w.n, c.p, c.e, w.locked?'Locked':'Not locked', w.a?((typeof jqFmtTs==='function')?jqFmtTs(w.a):w.a):''].map(gdCsvEscape).join(',')); }); }
  return lines.join('\n')+'\n'; }
function gdDownloadCsv(){ var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([gdCsvText()],{type:'text/csv'})); a.download='gavin-degraw-signups.csv'; document.body.append(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },1000); }
function gdOnAirText(){ var o=gdLoad(); var wk=gdWinKeys(o); var lines=['Gavin DeGraw winners — Monday 12/14','Pair 1: given away live Mon 12/7'];
  for(var i=0;i<GD_WIN_MAX;i++){ var w=o.win[String(i)]; lines.push((i+2)+'. '+((w&&(w.n||w.p))?(w.n||'(no name)'):'__________')); }
  return lines.join('\n'); }
/* +gavinsounder: v3.2 contest sounder in the Gavin panel, Z93 only, Mon 12/7 onward. Replaces v1/v2/v3/v3.1. */
var GD_SOUNDER=null;
function gdSounderOn(){
  if(typeof hsHides==='function' && hsHides('giveaways')) return false;
  try{ if(typeof HS_ST!=='undefined' && HS_ST && HS_ST.id && HS_ST.id!=='z93') return false; }catch(e){}
  var d=(typeof etParts==='function'&&etParts().date)||'';
  var sd=(typeof state!=='undefined'&&state.date)||'';
  return d>='2026-12-07' || sd>='2026-12-07';
}
function gdSounderSrc(){ return (GD_SOUNDER&&GD_SOUNDER.audio)||'gavin-contest-sounder-v3.2.mp3'; }
function gdEnsureSounder(){
  if(GD_SOUNDER || gdEnsureSounder._ing) return;
  gdEnsureSounder._ing=true;
  try{
    fetch('gavin-sounder.json?t='+Date.now(),{cache:'no-store'}).then(function(r){ return r.ok?r.json():null; }).then(function(j){
      gdEnsureSounder._ing=false;
      if(j&&j.audio){ GD_SOUNDER=j; if(gdOpenFlag&&typeof renderGavin==='function') renderGavin(); }
    }).catch(function(){ gdEnsureSounder._ing=false; });
  }catch(e){ gdEnsureSounder._ing=false; }
}
function gdSnapTyping(){ var snap={focus:null,start:null,end:null};
  document.querySelectorAll('#gdBody .gdentry').forEach(function(row){ var key=row.getAttribute('data-gid')||('new:'+row.getAttribute('data-new')); if(!key) return;
    var n=row.querySelector('input.gdn'), p=row.querySelector('input.gdph'), em=row.querySelector('input.gdem'); if(!n&&!p&&!em) return;
    if(row.classList.contains('locked')) return;
    gdPend[key]={n:n?n.value:'', p:p?p.value:'', e:em?em.value:''};
    var a=document.activeElement; if(a===n||a===p||a===em){ snap.focus=key+(a===n?'|n':(a===p?'|p':'|e')); try{ snap.start=a.selectionStart; snap.end=a.selectionEnd; }catch(e){} } });
  return snap; }
function gdRestoreTyping(snap){ if(!snap||!snap.focus) return; var parts=snap.focus.split('|'), key=parts[0], which=parts[1];
  var row=key.indexOf('new:')===0?document.querySelector('#gdBody .gdentry[data-new="'+key.slice(4)+'"]'):document.querySelector('#gdBody .gdentry[data-gid="'+key+'"]');
  var el=row&&row.querySelector(which==='n'?'input.gdn':(which==='p'?'input.gdph':'input.gdem')); if(el&&!el.disabled){ try{ el.focus({preventScroll:true}); if(snap.start!=null) el.setSelectionRange(snap.start,snap.end); }catch(e){} } }
function gdEntryRow(o,r,x){
  var locked=gdEntryLocked(r) && gdEditId!==r.id; var nw=gdIsNW(r.n); var pend=gdPend[r.id]||{};
  var name=h('input',{type:'text',className:'gdn',value:(!locked&&pend.n!=null)?pend.n:(r.n||''),placeholder:'Name',autocomplete:'off',autocorrect:'off',spellcheck:false,'aria-label':'Signup name '+gdHitLabel(x.d,x.s),disabled:locked});
  var phone=h('input',{type:'tel',className:'gdph',value:(!locked&&pend.p!=null)?pend.p:(r.p||''),placeholder:'Phone',autocomplete:'off',inputmode:'tel',spellcheck:false,'aria-label':'Signup phone '+gdHitLabel(x.d,x.s),disabled:locked||nw});
  var email=h('input',{type:'email',className:'gdem',value:(!locked&&pend.e!=null)?pend.e:(r.e||''),placeholder:'Email',autocomplete:'off',autocapitalize:'off',inputmode:'email',spellcheck:false,'aria-label':'Signup email '+gdHitLabel(x.d,x.s),disabled:locked||nw});
  var dup=h('div',{className:'gddup',hidden:true});
  var emw=h('div',{className:'gdemwarn',hidden:true});
  var upd=function(){ var ev=locked?(r.e||''):email.value;
    emw.hidden=gdEmailLooksOk(ev) || nw; if(!emw.hidden) emw.textContent="⚠ This doesn't look like an email — you can still save it";
    if(locked){ var dd=gdDupeOf(o,r.n,r.p,r.id,r.e); if(dd.length && !nw){ dup.hidden=false; dup.textContent='⚠ Same '+(dd[0].why)+' as '+gdDupeText(dd)+' — counts once in the draw'; row.classList.add('dup'); } return; }
    var dd2=gdDupeOf(o,name.value,phone.value,r.id,email.value); dup.hidden=!dd2.length; if(dd2.length) dup.textContent='⚠ Same '+(dd2[0].why)+' as '+gdDupeText(dd2)+' — counts once in the draw'; row.classList.toggle('dup',!!dd2.length); };
  name.addEventListener('input',upd); phone.addEventListener('input',upd); email.addEventListener('input',upd);
  var lock=function(){ tapHaptic(); if(gdLockEdit(r.id,name.value,phone.value,nw?undefined:email.value)){ delete gdPend[r.id]; renderGavin(); } };
  name.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); if(!phone.value.trim()) phone.focus(); else lock(); } });
  phone.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); if(!email.value.trim()) email.focus(); else lock(); } });
  email.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); lock(); } });
  var acts=[];
  if(locked) acts.push(h('button',{type:'button',className:'gdunlock',on:{click:function(){ tapHaptic(); gdUnlockEntry(r.id); }}},'Unlock & edit'));
  else acts.push(h('button',{type:'button',className:'gdlock',style:'background:var(--accent);color:#111;border-color:var(--accent)',on:{click:lock}},'Lock'));
  acts.push(h('button',{type:'button',className:'danger','aria-label':'Delete signup',on:{click:function(){ gdDelete(r.id); }}},'🗑'));
  var meta=[]; var when=r.la||r.a; if(locked&&when) meta.push((nw?'Marked ':'Locked ')+((typeof jqFmtTs==='function')?jqFmtTs(when):when)); if(!locked) meta.push('Not locked yet');
  if(r.x) meta.push(r.x); if(r.k && r.k!==gdKwOf(o,x.d,x.i)) meta.push('Keyword: '+r.k);
  var row=h('div',{className:'gdentry'+(locked?' locked':'')+(nw?' nw':''),'data-gid':r.id}, name, nw?null:phone, nw?null:email, dup, emw, h('div',{className:'gdacts'},acts), meta.length?h('div',{className:'gdmeta'},meta.join(' · ')):null);
  upd(); return row; }
function gdNewRow(o,x){ var key=gdSlotKey(x.d,x.s), pend=gdPend['new:'+key]||{};
  var name=h('input',{type:'text',className:'gdn',value:pend.n||'',placeholder:'Name',autocomplete:'off',autocorrect:'off',spellcheck:false,'aria-label':'New signup name '+gdHitLabel(x.d,x.s)});
  var phone=h('input',{type:'tel',className:'gdph',value:pend.p||'',placeholder:'Phone',autocomplete:'off',inputmode:'tel',spellcheck:false,'aria-label':'New signup phone '+gdHitLabel(x.d,x.s)});
  var email=h('input',{type:'email',className:'gdem',value:pend.e||'',placeholder:'Email',autocomplete:'off',autocapitalize:'off',inputmode:'email',spellcheck:false,'aria-label':'New signup email '+gdHitLabel(x.d,x.s)});
  var dup=h('div',{className:'gddup',hidden:true});
  var emw=h('div',{className:'gdemwarn',hidden:true});
  var upd=function(){ var dd=gdDupeOf(o,name.value,phone.value,null,email.value); dup.hidden=!dd.length; if(dd.length) dup.textContent='⚠ Same '+(dd[0].why)+' as '+gdDupeText(dd)+' — counts once in the draw'; row.classList.toggle('dup',!!dd.length);
    emw.hidden=gdEmailLooksOk(email.value); if(!emw.hidden) emw.textContent="⚠ This doesn't look like an email — you can still save it"; };
  name.addEventListener('input',upd); phone.addEventListener('input',upd); email.addEventListener('input',upd);
  var lock=function(){ tapHaptic(); if(gdLockNew(x.d,x.s,name.value,phone.value,email.value)){ name.value=''; phone.value=''; email.value=''; renderGavin(); } };
  name.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); if(!phone.value.trim()) phone.focus(); else lock(); } });
  phone.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); if(!email.value.trim()) email.focus(); else lock(); } });
  email.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); lock(); } });
  var acts=[h('button',{type:'button',className:'gdlock',style:'background:var(--accent);color:#111;border-color:var(--accent)',on:{click:lock}},'Lock'),
    h('button',{type:'button',className:'gdnw',on:{click:function(){ tapHaptic(); if(gdMarkNoWinner(x.d,x.s)){ name.value=''; phone.value=''; email.value=''; renderGavin(); } }}},'No Winner')];
  if(gdRowsFor(o,x.d,x.s).length) acts.push(h('button',{type:'button',on:{click:function(){ delete gdNewOpen[key]; delete gdPend['new:'+key]; renderGavin(); }}},'Cancel'));
  var row=h('div',{className:'gdentry gdnew','data-new':key}, name, phone, email, dup, emw, h('div',{className:'gdacts'},acts));
  upd(); return row; }
/* +gavinmain: Gavin is the main contest. Show info (facts checked 12/8/2026 against 9and10 News 12/7/2026, Billboard artist chart history, Wikipedia "I Don't Want to Be"). */
function gdStripShow(){ return !hsHides('giveaways') && gvStripOpen('gv-gavin-degraw'); }
function gdOpenBtn(){ return h('button',{type:'button', className:'gdopen z93only', id:'gdOpenStrip', 'aria-label':'Open Gavin DeGraw contest', on:{click:function(){ tapHaptic(); openGavin(); }}}, '🎤 Gavin DeGraw contest'); }
function gdShowInfo(){
  var box=h('section',{className:'gdshow',id:'gdShowInfo','aria-label':'Gavin DeGraw show info'});
  box.append(h('h3',{},'🎤 Gavin DeGraw · National Cherry Festival'));
  box.append(h('div',{className:'gdsl'},'Thursday, July 8, 2027 · Traverse City, MI'));
  box.append(h('div',{className:'gdsl'},'Stage: Pepsi Bayside Music Stage (along West Grand Traverse Bay)'));
  box.append(h('div',{className:'gdsl'},'Show time: TBA'));
  box.append(h('div',{className:'gdsl'},'Tickets on sale: 9 AM Fri 12/11 at ', h('a',{href:'https://www.cherryfestival.org',target:'_blank',rel:'noopener'},'cherryfestival.org')));
  box.append(h('div',{className:'gdsl'},'Prices (fees included): GA $55 · premium reserved $63–$83 · Grand Traverse Band EDC VIP Deck $180'));
  box.append(h('div',{className:'gdsl'},'Festival runs July 3–10, 2027 · first artist announced for the 2027 Bayside stage'));
  box.append(h('div',{className:'gdtp'},'🎙 Talking points'));
  box.append(h('ul',{},
    h('li',{},'Biggest Hot 100 hit: “I Don’t Want to Be”, #10 (2005).'),
    h('li',{},'“I Don’t Want to Be” was the opening theme song of One Tree Hill.'),
    h('li',{},'Other Hot 100 hits: “Not Over You” #18, “In Love with a Girl” #24, “We Belong Together” #26, “Chariot” #30.')));
  return box; }
/* +gavinmain: winner contact (email + phone) from the winner record, else looked up on the signup record */
function gdWinnerContact(o,w){ var q=(w&&w.id&&o.q&&o.q[w.id])||null;
  return {e:String((w&&w.e)||(q&&q.e)||'').trim(), p:String((w&&w.p)||(q&&q.p)||'').trim()}; }
function gdMaskEmail(e){ e=String(e||''); var i=e.indexOf('@'); if(i<1) return '••••••'; return e[0]+'••••'+e.slice(i); }
function gdMaskPhone(p){ return String(p||'').trim()?'(•••) •••-••••':''; }
var gdReveal={};
function gdContactRow(o,n,w){
  var c=gdWinnerContact(o,w); var open=!!gdReveal[n];
  var row=h('div',{className:'gdwcontact','data-slot':n});
  row.append(h('span',{className:'gdpii'},'✉ '+(c.e?(open?c.e:gdMaskEmail(c.e)):'no email on file')));
  row.append(h('span',{className:'gdpii'},'📞 '+(c.p?(open?c.p:gdMaskPhone(c.p)):'no phone on file')));
  if(c.e||c.p) row.append(h('button',{type:'button',className:'gdwreveal','aria-pressed':open?'true':'false',on:{click:function(){ tapHaptic(); gdReveal[n]=!gdReveal[n]; renderGavin(); }}}, open?'🙈 Hide':'👁 Reveal'));
  return row; }
function renderGavin(){ var body=document.getElementById('gdBody'); if(!body) return;
  var snap=gdSnapTyping();
  var o=gdLoad(); body.innerHTML='';
  body.append(gdShowInfo());
  if(typeof gdSounderOn==='function' && gdSounderOn()){
    if(typeof gdEnsureSounder==='function') gdEnsureSounder();
    var src=(typeof gdSounderSrc==='function')?gdSounderSrc():'gavin-contest-sounder-v3.2.mp3';
    var sbox=h('div',{className:'ed gdsounder',id:'gdSounder'});
    sbox.append(h('div',{style:'font-weight:900'}, 'Gavin DeGraw contest sounder'));
    sbox.append(h('div',{className:'hint'}, 'Z93 · v3.2 · no show name · any daypart'));
    if(typeof makePlayer==='function') sbox.append(makePlayer('Gavin DeGraw contest sounder', src, '', true, 'gavin-contest-sounder-v3-2', (GD_SOUNDER&&GD_SOUNDER.secs)||31));
    body.append(sbox);
  }
  var total=Object.keys(o.q).filter(function(i){return !gdIsNW(o.q[i].n);}).length;
  var poolAll=gdEligible(o,false).length, poolLeft=gdEligible(o,true).length;
  var wk=gdWinKeys(o), nWon=wk.length, canPick=nWon<GD_WIN_MAX;
  /* top bar: CSV + picker, pool count (Jonas-style jqbar) */
  body.append(h('div',{className:'jqbar'},
    h('button',{type:'button', id:'gdCsvBtn', on:{click:function(){ tapHaptic(); gdDownloadCsv(); if(typeof toast==='function') toast('CSV saved on this device'); }}}, '⬇ Export CSV'),
    canPick?h('button',{type:'button', id:'gdPickBtn', on:{click:function(){ tapHaptic(); gdOpenPicker(); }}}, nWon?('🎰 Pick next winner ('+nWon+'/'+GD_WIN_MAX+')'):('🎰 Pick a winner'+(poolLeft?(' ('+poolLeft+')'):''))):null));
  body.append(h('div',{className:'hint',id:'gdCount'}, total+' signup'+(total===1?'':'s')+' · '+poolAll+' in the pool (each person once)'+(nWon&&poolLeft!==poolAll?(' · '+poolLeft+' still eligible'):'')+' · stays in this app and your synced devices only'));
  /* Monday draw winners, Jonas-style locked-winner cards + on-air list */
  var drawBox=h('div',{className:'jqgrand',id:'gdDraw'}, h('h3',{style:'margin:0 0 4px'},'🎰 Monday draw (12/14) · Winners 2–5'));
  drawBox.append(h('div',{className:'gdpair1',id:'gdPair1'},'🎟 Pair 1: given away live Mon 12/7'));
  drawBox.append(h('div',{className:'hint'}, nWon>=GD_WIN_MAX?('All '+GD_WIN_MAX+' more winners are picked (5 pairs total).'):('Pick '+GD_WIN_MAX+' more winners (Winners 2–5), one at a time. '+nWon+' of '+GD_WIN_MAX+' more picked · '+(GD_WIN_MAX-nWon)+' to go.')));
  wk.forEach(function(n,i){ var w=o.win[n]; var rowActs=[];
    rowActs.push(h('label',{className:'chk'}, h('input',{type:'checkbox',checked:!!w.c,on:{change:function(e){ var d2=gdLoad(); if(d2.win[n]){ d2.win[n].c=e.target.checked; d2.win[n].t=Date.now(); gdSave(d2); renderGavin(); } }}}), 'Contacted'));
    if(w.locked) rowActs.push(h('button',{type:'button',on:{click:function(){ tapHaptic(); gdUnlockWinner(n); }}}, 'Unlock'));
    else { rowActs.push(h('button',{type:'button',on:{click:function(){ tapHaptic(); gdLockExisting(n); }}}, 'Lock in')); rowActs.push(h('button',{type:'button',on:{click:function(){ tapHaptic(); gdRedraw(n); }}}, '↻ Redraw')); }
    var town=gdTown(w.n);
    drawBox.append(h('div',{className:'gdwin','data-slot':n,'data-ord':(+n)+1,style:'border-top:1px solid var(--line);padding:8px 0;margin-top:6px'},
      h('b',{}, (w.locked?'🔒 ':'')+'Winner '+((+n)+2)+' of '+GD_PAIR_TOTAL+': '+(w.n||'(no name)')),
      h('div',{className:'jqgmeta'}, (w.a?((w.locked?'Locked ':'Picked ')+((typeof jqFmtTs==='function')?jqFmtTs(w.a):w.a)):'')+(w.locked?'':' · not locked yet')+(w.d?' · qualified '+gdHitLabel(w.d,w.s):'')),
      w.locked?gdContactRow(o,n,w):null,
      h('div',{className:'rowb'}, rowActs))); });
  if(wk.length>GD_WIN_MAX) drawBox.append(h('div',{className:'hint'},'More than '+GD_WIN_MAX+' winners are saved from before. Unlock extras if needed.'));
  if(nWon){ drawBox.append(h('div',{style:'font-weight:900;margin-top:8px'},'📻 On-air read for Monday'));
    drawBox.append(h('div',{id:'gdOnAir'}, gdOnAirText()));
    drawBox.append(h('div',{className:'rowb'},
      h('button',{type:'button',id:'gdCopyAir',on:{click:function(){ tapHaptic(); if(typeof b59Copy==='function') b59Copy(gdOnAirText(),'On-air list copied'); else try{ navigator.clipboard.writeText(gdOnAirText()); toast('On-air list copied'); }catch(e){} }}},'⧉ Copy on-air list'),
      h('button',{type:'button',className:'danger',on:{click:gdClearDraw}},'Clear winners'))); }
  body.append(drawBox);
  /* signups by day and slot, Jonas-style rows */
  body.append(h('h3',{style:'margin:6px 0'},'Signups by day'));
  GD_DAYS.forEach(function(d){
    var dayBox=h('div',{className:'jqday','data-day':d});
    var dayCount=0; GD_SLOTS.forEach(function(s){ dayCount+=gdRowsFor(o,d,s).filter(function(r){return !gdIsNW(r.n);}).length; });
    dayBox.append(h('div',{style:'font-weight:900;font-size:1.02em;margin:0 0 4px'}, (GD_DAYN[d]||d)+' — '+dayCount+' signup'+(dayCount===1?'':'s')));
    GD_SLOTS.forEach(function(s,i){ var x={d:d,s:s,i:i}, key=gdSlotKey(d,s);
      var rows=gdRowsFor(o,d,s); var real=rows.filter(function(r){return !gdIsNW(r.n);});
      var slot=h('div',{className:'gdslot','data-hit':key});
      slot.append(h('div',{className:'gdsloth'}, h('span',{}, ((typeof fmt12==='function')?fmt12(s):s)+' · '), h('span',{className:'gdkwn'}, gdKwOf(o,d,i)), h('span',{className:'hint',style:'margin-left:auto'}, real.length?String(real.length):'')));
      rows.forEach(function(r){ slot.append(gdEntryRow(o,r,x)); });
      var showNew=(!rows.length) || gdNewOpen[key] || (gdPend['new:'+key] && (gdPend['new:'+key].n || gdPend['new:'+key].p || gdPend['new:'+key].e));
      if(showNew) slot.append(gdNewRow(o,x));
      else slot.append(h('div',{className:'gdadd'}, h('button',{type:'button',on:{click:function(){ gdNewOpen[key]=true; renderGavin(); var n=document.querySelector('#gdBody .gdentry[data-new="'+key+'"] input.gdn'); if(n) n.focus({preventScroll:true}); }}},'+ Add another signup')));
      dayBox.append(slot); });
    body.append(dayBox); });
  /* keywords */
  var kd=h('details',{id:'gdKwBox',className:'ed'}, h('summary',{style:'font-weight:900;min-height:44px'},'✎ Keywords (editable)'));
  GD_DAYS.forEach(function(d){ GD_SLOTS.forEach(function(s,i){ var inp=h('input',{type:'text',value:gdKwOf(o,d,i),'data-d':d,'data-i':i,autocomplete:'off',spellcheck:false,'aria-label':'Keyword '+gdHitLabel(d,s),on:{change:function(e){ var d2=gdLoad(); var arr=(d2.kw[d]||(GD_KW0[d]||[]).slice()); arr=arr.slice(); while(arr.length<3) arr.push(''); arr[i]=e.target.value.trim(); d2.kw[d]=arr; gdSave(d2); }}}); kd.append(h('label',{},gdHitLabel(d,s)), inp); }); });
  kd.append(h('div',{className:'hint'},'Changes apply to the slot headers after you reopen this screen.'));
  body.append(kd);
  gdRestoreTyping(snap);
}
function openGavin(){ var m=document.getElementById('gdModal'), scrim=document.getElementById('gdScrim'); if(!m) return;
  if(typeof jqOpen!=='undefined'&&jqOpen&&typeof closeJonasQual==='function') closeJonasQual();
  if(typeof sugOpenFlag!=='undefined'&&sugOpenFlag&&typeof closeSugar==='function') closeSugar();
  gdOpenFlag=true; gdEditId=null; renderGavin();
  if(scrim){ scrim.hidden=false; }
  m.inert=false; m.setAttribute('aria-hidden','false');
  void m.offsetWidth; document.body.classList.add('gd-open'); if(scrim) scrim.classList.add('on'); m.classList.add('on');
  var fd=(typeof jqMotionOff==='function'&&jqMotionOff())?0:60; setTimeout(function(){ var c=document.getElementById('gdClose'); if(gdOpenFlag&&c) c.focus({preventScroll:true}); },fd); }
function closeGavin(){ if(typeof hsPickOpen!=='undefined'&&hsPickOpen&&typeof closeJonasPicker==='function') closeJonasPicker();
  var m=document.getElementById('gdModal'), scrim=document.getElementById('gdScrim'); if(!m) return; if(!gdOpenFlag && !m.classList.contains('on')) return;
  gdOpenFlag=false; document.body.classList.remove('gd-open'); m.classList.remove('on','dragging'); m.style.transform=''; if(scrim) scrim.style.opacity='';
  m.inert=true; m.setAttribute('aria-hidden','true'); if(scrim) scrim.classList.remove('on');
  var wait=(typeof jqMotionOff==='function'&&jqMotionOff())?0:230; setTimeout(function(){ if(!gdOpenFlag&&scrim) scrim.hidden=true; },wait);
  var b=document.getElementById('gdOpenBtn'); if(b&&b.focus&&document.activeElement&&m.contains(document.activeElement)) b.focus({preventScroll:true}); }
(function bindJonasPast(){ var b=document.getElementById('jqPastBtn'); if(b) b.addEventListener('click',function(){ closeDrawer(false,true); if(typeof closeGavin==='function') closeGavin(); if(typeof closeSugar==='function') closeSugar(); openJonasQual(); }); })();
(function bindGavin(){ var b=document.getElementById('gdOpenBtn'); if(b) b.addEventListener('click',function(){ closeDrawer(false,true); openGavin(); });
  var c=document.getElementById('gdClose'); if(c) c.addEventListener('click',closeGavin);
  var panel=document.getElementById('gdModal'), scrim=document.getElementById('gdScrim');
  if(scrim) scrim.addEventListener('click',closeGavin);
  addEventListener('keydown',function(e){ if(!gdOpenFlag) return; if((typeof jqPickOpen!=='undefined'&&jqPickOpen)||(typeof hsPickOpen!=='undefined'&&hsPickOpen)) return;
    if(e.key==='Escape'){ e.preventDefault(); closeGavin(); return; }
    if(e.key==='Tab' && panel){ var f=[].slice.call(panel.querySelectorAll('button,input,select,summary,[tabindex]:not([tabindex="-1"])')).filter(function(x){ return !x.disabled && x.offsetParent!==null; });
      if(!f.length) return; var first=f[0], last=f[f.length-1];
      if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); } } });
  if(panel){ var x0=null,y0=0,dx=0,horiz=null,t0=0;
    panel.addEventListener('touchstart',function(e){ if(e.touches.length!==1) return; x0=e.touches[0].clientX; y0=e.touches[0].clientY; dx=0; horiz=null; t0=Date.now(); },{passive:true});
    panel.addEventListener('touchmove',function(e){ if(x0===null) return; var mx=e.touches[0].clientX-x0, my=e.touches[0].clientY-y0;
      if(horiz===null && (Math.abs(mx)>8||Math.abs(my)>8)) horiz=Math.abs(mx)>Math.abs(my);
      if(!horiz) return; dx=Math.max(0,mx); panel.classList.add('dragging'); panel.style.transform='translateX('+dx+'px)';
      if(scrim) scrim.style.opacity=String(Math.max(0,1-dx/panel.offsetWidth)); },{passive:true});
    panel.addEventListener('touchend',function(){ if(x0===null) return; var fast=dx>40 && (Date.now()-t0)<250;
      panel.classList.remove('dragging'); panel.style.transform=''; if(scrim) scrim.style.opacity='';
      if(horiz && (dx>panel.offsetWidth*0.3 || fast)) closeGavin(); x0=null; }); }
})();

/* ================= Sugar Ray text-to-qualify tracker (clone of the Sugar Ray panel, 12/15: hs:sugarQual local; qualifiers sync privately as su:<id>, keywords suk:<day>, winners suw:<n>; never in any repo/_site file) ================= */
var SUG_KEY='hs:sugarQual';
var SUG_DAYS=['2026-12-15','2026-12-16','2026-12-17','2026-12-18'];
var SUG_DAYN={'2026-12-15':'Tue 12/15','2026-12-16':'Wed 12/16','2026-12-17':'Thu 12/17','2026-12-18':'Fri 12/18'};
var SUG_SLOTS=['08:00','11:00','16:00'];
var SUG_KW0={'2026-12-15':["FLY","EVERY MORNING","SOMEDAY"],'2026-12-16':["WHEN IT'S OVER","FALLS APART","ABRACADABRA"],'2026-12-17':["RPM","ANSWER THE PHONE","EVERY MORNING"],'2026-12-18':["FLY","SOMEDAY","WHEN IT'S OVER"]};
var sugEditId=null, sugOpenFlag=false;
function sugLoad(){ var o=null; try{ o=JSON.parse(LS.getItem(SUG_KEY)); }catch(e){ o=null; } var b={v:1, kw:{}, q:{}, win:{}}; if(!o||typeof o!=='object') return b;
  if(o.kw&&typeof o.kw==='object') for(var d in o.kw){ if(Array.isArray(o.kw[d])) b.kw[d]=o.kw[d].map(function(x){return String(x||'');}).slice(0,3); }
  if(o.q&&typeof o.q==='object') for(var id in o.q){ var r=o.q[id]; if(r&&typeof r==='object') b.q[id]=sugRec(id,r); }
  if(o.win&&typeof o.win==='object') for(var n in o.win){ var w=o.win[n]; if(w&&typeof w==='object') b.win[n]=sugWin(n,w); }
  return b; }
function sugRec(id,r){ var o={id:id, n:String(r.n||''), p:String(r.p||''), k:String(r.k||''), d:String(r.d||''), s:String(r.s||''), x:String(r.x||''), a:r.a||null, t:+r.t||0}; if(r.lk===true||r.lk===false) o.lk=r.lk; if(r.la) o.la=r.la; if(String(r.e||'').trim()) o.e=String(r.e).trim(); return o; }   /* +gavinemail: e = email, only carried when set */   /* +gavinsignups: lk/la = per-signup lock, only carried when set */
function sugWin(n,w){ return {n:String(w.n||''), p:String(w.p||''), k:String(w.k||''), d:String(w.d||''), s:String(w.s||''), id:String(w.id||''), c:!!w.c, a:w.a||null, t:+w.t||0, locked:!!w.locked, e:String(w.e||'').trim()}; }
function sugSaveQuiet(o){ try{ LS.setItem(SUG_KEY, JSON.stringify(o)); }catch(e){} }
function sugSave(o){ sugSaveQuiet(o); if(window.__hsSyncSoon) window.__hsSyncSoon(); if(typeof renderReadStrip==='function') renderReadStrip(); }
function sugKwOf(data,d,si){ var a=data.kw[d]; var v=a&&a[si]!=null&&String(a[si]).trim()?a[si]:(SUG_KW0[d]||[])[si]; return String(v||''); }
function sugDigits(p){ return String(p||'').replace(/\D/g,''); }
function sugHitLabel(d,s){ return (SUG_DAYN[d]||d)+' · '+fmt12(s); }
function sugAllHits(){ var out=[]; SUG_DAYS.forEach(function(d){ SUG_SLOTS.forEach(function(s,i){ out.push({d:d,s:s,i:i}); }); }); return out; }
function sugNearestHit(){ var p=etParts(), now=p.date+'T'+p.hm, hits=sugAllHits(), pick=hits[0];
  for(var i=0;i<hits.length;i++){ var st=new Date(hits[i].d+'T'+hits[i].s+':00-05:00').getTime()-20*60000, nowMs=new Date(p.date+'T'+p.hm+':00-05:00').getTime(); if(st<=nowMs) pick=hits[i]; }
  return pick; }
/* sync: qualifiers gd:<id> (compact), keywords gdk:<day> (array, no phone), winners gdw:<n>; phones allowed only on gd:/gdw: records */
function sugSyncSnap(m){ var o=sugLoad();
  for(var id in o.q){ var r=o.q[id]; m['su:'+id]={n:r.n,phone:r.p,k:r.k,d:r.d,s:r.s,x:r.x,a:r.a,t:r.t}; if(r.lk===true||r.lk===false) m['su:'+id].lk=r.lk; if(r.la) m['su:'+id].la=r.la; if(r.e) m['su:'+id].email=r.e; }
  for(var d in o.kw){ var def=SUG_KW0[d]||[]; var a=o.kw[d]; var same=a.length===def.length && a.every(function(x,i){return x===def[i];}); if(!same) m['suk:'+d]=a; }
  for(var n in o.win){ var w=o.win[n]; m['suw:'+n]={n:w.n,phone:w.p,k:w.k,d:w.d,s:w.s,id:w.id,c:w.c,a:w.a,t:w.t,locked:!!w.locked}; if(w.e) m['suw:'+n].email=w.e; } }
function sugSyncApply(kind,rest,val,del){ var o=sugLoad();
  if(kind==='su'){ if(del||!val||typeof val!=='object'){ delete o.q[rest]; } else o.q[rest]=sugRec(rest,{n:val.n,p:val.phone,k:val.k,d:val.d,s:val.s,x:val.x,a:val.a,t:val.t,lk:val.lk,la:val.la,e:val.email}); }
  else if(kind==='suk'){ if(del||!Array.isArray(val)) delete o.kw[rest]; else o.kw[rest]=val.map(function(x){return String(x||'');}).slice(0,3); }
  else if(kind==='suw'){ if(del||!val||typeof val!=='object') delete o.win[rest]; else o.win[rest]=sugWin(rest,{n:val.n,p:val.phone,k:val.k,d:val.d,s:val.s,id:val.id,c:val.c,a:val.a,t:val.t,locked:val.locked,e:val.email}); }
  sugSaveQuiet(o); if(sugOpenFlag && typeof renderSugar==='function') renderSugar(); }
function sugRandPick(n){ try{ var a=new Uint32Array(1); crypto.getRandomValues(a); return a[0]%n; }catch(e){ return Math.floor(Math.random()*n); } }
var SUG_WIN_MAX=2;   /* AJ 12/15: Mon 12/21 draw picks 2 winners, same as the Sugar Ray flow */
var SUG_NW='No Winner';
var sugNewOpen={}, sugPend={};
function sugNormName(n){ var s=String(n||'').trim().replace(/\s*\([^)]*\)\s*$/,'').replace(/\s+/g,' ').toLowerCase(); return s; }
function sugIsNW(n){ return typeof jqIsNoWinner==='function' ? jqIsNoWinner(n) : /^\s*no\s*winner\s*$/i.test(String(n||'').trim()); }
function sugEntryLocked(r){ return r.lk!==false; }   /* entries saved before +gavinsignups count as locked (they were saved) */
function sugTown(n){ if(typeof jqSplitTown==='function') return jqSplitTown(n).town||''; var m=String(n||'').trim().match(/^(.*?)\s*\(([^)]+)\)\s*$/); return m&&m[1].trim()?m[2].trim():''; }
function sugBareName(n){ if(typeof jqSplitTown==='function') return jqSplitTown(n).name||''; var m=String(n||'').trim().match(/^(.*?)\s*\(([^)]+)\)\s*$/); return m&&m[1].trim()?m[1].trim():String(n||'').trim(); }
function sugSlotKey(d,s){ return d+'|'+s; }
function sugRowsFor(o,d,s){ return Object.keys(o.q).map(function(i){return o.q[i];}).filter(function(r){return r.d===d&&r.s===s;}).sort(function(a,b){return (a.t||0)-(b.t||0);}); }
function sugNormEmail(e){ return String(e||'').trim().toLowerCase(); }
function sugEmailLooksOk(e){ e=String(e||'').trim(); return !e || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e); }   /* +gavinemail: light check only; saving is never blocked */
function sugDupeOf(o,name,phone,exceptId,email){
  var p=sugDigits(phone), n=sugNormName(name), em=sugNormEmail(email); if(sugIsNW(name)) return [];
  var out=[]; Object.keys(o.q).map(function(i){return o.q[i];}).sort(function(a,b){return (a.t||0)-(b.t||0);}).forEach(function(r){
    if(exceptId && r.id===exceptId) return; if(sugIsNW(r.n)) return;
    var rp=sugDigits(r.p), rn=sugNormName(r.n), re=sugNormEmail(r.e);
    var why=(p&&rp&&p===rp)?'phone':((em&&re&&em===re)?'email':((n&&rn&&n===rn)?'name':'')); if(why) out.push({r:r, why:why}); });
  return out; }
function sugDupeText(d){ return d.map(function(x){ return (x.r.n||'(no name)')+' at '+sugHitLabel(x.r.d,x.r.s); }).filter(function(v,i,a){return a.indexOf(v)===i;}).join('; '); }
function sugConfirmDupe(o,name,phone,exceptId,email){ var d=sugDupeOf(o,name,phone,exceptId,email); if(!d.length) return true;
  return confirm('⚠ Possible duplicate: same '+(d.some(function(x){return x.why==='phone';})&&d.some(function(x){return x.why==='name';})?'name and phone':d[0].why)+' as '+sugDupeText(d)+'.\n\nSave anyway? Each person only counts once in the Monday draw.'); }
function sugEligible(o, excludeWinners){
  var won=[]; if(excludeWinners) for(var n in o.win){ var w=o.win[n]; if(w) won.push({n:w.n,p:w.p,id:w.id}); }
  var recs=Object.keys(o.q).map(function(i){return o.q[i];}).sort(function(a,b){return (a.t||0)-(b.t||0);}).filter(function(r){ return !sugIsNW(r.n) && (String(r.p||'').trim()||String(r.n||'').trim()||String(r.e||'').trim()); });
  var seen={}, first=[];
  recs.forEach(function(r){ var key=sugNormName(r.n)+'|'+sugDigits(r.p); if(seen[key]) return; seen[key]=1; first.push(r); });
  first=first.filter(function(r){ if(sugDigits(r.p)) return true; var n=sugNormName(r.n); return !(n && first.some(function(x){ return x!==r && sugNormName(x.n)===n && sugDigits(x.p); })); });
  /* same phone = same person even if the name is spelled differently */
  var seenP={}; first=first.filter(function(r){ var p=sugDigits(r.p); if(!p) return true; if(seenP[p]) return false; seenP[p]=1; return true; });
  /* +gavinemail: same email = same person */
  var seenE={}; first=first.filter(function(r){ var em=sugNormEmail(r.e); if(!em) return true; if(seenE[em]) return false; seenE[em]=1; return true; });
  if(!excludeWinners) return first;
  return first.filter(function(r){ var rp=sugDigits(r.p), rn=sugNormName(r.n);
    return !won.some(function(w){ var wp=sugDigits(w.p), wn=sugNormName(w.n); if(rp&&wp) return rp===wp; if(w.id && w.id===r.id) return true; return !!(rn&&wn&&rn===wn); }); }); }
function sugWinKeys(o){ return Object.keys(o.win||{}).filter(function(k){ var w=o.win[k]; return w && (String(w.n||'').trim()||String(w.p||'').trim()); }).sort(function(a,b){return (+a)-(+b);}); }
function sugNextSlot(o){ if(sugWinKeys(o).length>=SUG_WIN_MAX) return null; for(var i=0;i<SUG_WIN_MAX;i++){ if(!o.win[String(i)]) return String(i); } return null; }
function sugLockedCount(o){ var n=0; for(var k in o.win){ if(o.win[k]&&o.win[k].locked) n++; } return n; }
function sugToPick(r){ var bare=sugBareName(r.n); return {name:bare||'(no name)', display:r.n||'(no name)', town:sugTown(r.n), phone:r.p||'', email:r.e||'', qid:r.id, k:r.k, d:r.d, s:r.s, id:r.id}; }
function sugOrdinal(o, slot, redraw){ if(slot!=null && slot!=='' && !isNaN(+slot)) return (+slot)+1; return sugWinKeys(o).length+1; }
const SUG_PAIR_TOTAL=2;
function sugOpenPicker(slot, redraw){ var o=sugLoad();
  if(!redraw){ var next=sugNextSlot(o); if(!next){ if(typeof toast==='function') toast('All '+SUG_WIN_MAX+' winners are picked. Unlock one to pick again'); return; } slot=slot||next; }
  if(slot!=null && o.win[slot] && o.win[slot].locked){ if(typeof toast==='function') toast('Unlock this winner first to pick again'); return; }
  var pool=sugEligible(o,true).map(sugToPick); if(!pool.length){ if(typeof toast==='function') toast('No signups to pick from yet'); return; }
  if(typeof hsOpenPicker!=='function'){ if(typeof toast==='function') toast('Picker is not ready yet'); return; }
  hsOpenPicker({pool:pool, title:'Sugar Ray winner', meta:'Winner '+sugOrdinal(o,slot,redraw)+' of '+SUG_PAIR_TOTAL+' · '+(SUG_PAIR_TOTAL-sugOrdinal(o,slot,redraw)+1)+' to go (incl. this one) · picking from '+pool.length+' signup'+(pool.length===1?'':'s'),
    onLand:function(){},
    acts:function(winner){ return [
      h('button',{type:'button', id:'sugLockBtn', style:'background:var(--accent);color:#111;border-color:var(--accent)', on:{click:function(){ tapHaptic(); sugLockWinner(slot, winner); closeJonasPicker(); if(sugOpenFlag) renderSugar(); }}}, 'Lock in winner'),
      h('button',{type:'button', on:{click:function(){ tapHaptic(); sugOpenPicker(slot, true); }}}, 'Redraw'),
      h('button',{type:'button', on:{click:function(){ closeJonasPicker(); }}}, 'Close')
    ]; },
    onClose:function(){ var b=document.getElementById('sugPickBtn'); if(b&&b.focus) b.focus({preventScroll:true}); }
  }); }
function sugLockWinner(slot, winner){ var o=sugLoad();
  o.win[String(slot)]={n:winner.display||winner.name||'', p:winner.phone||'', k:winner.k||'', d:winner.d||'', s:winner.s||'', id:winner.id||winner.qid||'', c:false, a:new Date().toISOString(), t:Date.now(), locked:true, e:String(winner.email||'').trim()};
  sugSave(o); if(typeof toast==='function') toast('Winner locked'); }
function sugLockExisting(slot){ var o=sugLoad(); if(!o.win[slot]) return; o.win[slot].locked=true; o.win[slot].t=Date.now(); sugSave(o); if(typeof toast==='function') toast('Winner locked'); renderSugar(); }
function sugUnlockWinner(slot){ var o=sugLoad(); var w=o.win[slot]; if(!w) return; if(!confirm('Unlock '+(w.n||'this winner')+'? You can pick again after that.')) return; delete o.win[slot]; sugSave(o); renderSugar(); }
function sugDraw(){ sugOpenPicker(); }
function sugRedraw(slot){ var o=sugLoad(); if(o.win[slot]&&o.win[slot].locked){ if(typeof toast==='function') toast('Unlock this winner first to pick again'); return; } sugOpenPicker(slot, true); }
function sugClearDraw(){ if(!confirm('Clear the winners list?')) return; var o=sugLoad(); o.win={}; sugSave(o); renderSugar(); }
function sugNewId(){ return Date.now().toString(36)+uid(); }
function sugDropNW(o,d,s){ for(var id in o.q){ var r=o.q[id]; if(r.d===d&&r.s===s&&sugIsNW(r.n)) delete o.q[id]; } }
/* per-slot signup: lock a new row (Jonas-style Lock) */
function sugLockNew(d,s,name,phone,email){ var o=sugLoad(); name=String(name||'').trim(); phone=String(phone||'').trim(); email=String(email||'').trim();
  if(!name && !phone && !email){ toast('Add a name, phone or email first'); return false; }
  if(sugIsNW(name)) return sugMarkNoWinner(d,s);
  if(!sugConfirmDupe(o,name,phone,null,email)) return false;
  sugDropNW(o,d,s);
  var si=SUG_SLOTS.indexOf(s), nid=sugNewId(), now=new Date().toISOString();
  o.q[nid]={id:nid,n:name,p:phone,k:sugKwOf(o,d,si),d:d,s:s,x:'',a:now,t:Date.now(),lk:true,la:now}; if(email) o.q[nid].e=email;
  delete sugNewOpen[sugSlotKey(d,s)]; delete sugPend['new:'+sugSlotKey(d,s)];
  sugSave(o); toast('Locked ✓'); return true; }
function sugMarkNoWinner(d,s){ var o=sugLoad(); var rows=sugRowsFor(o,d,s).filter(function(r){return !sugIsNW(r.n);});
  if(rows.length){ if(!confirm('This slot already has '+rows.length+' signup'+(rows.length===1?'':'s')+'. Mark it No Winner anyway?')) return false; }
  var nid=sugNewId(), now=new Date().toISOString();
  o.q[nid]={id:nid,n:SUG_NW,p:'',k:'',d:d,s:s,x:'',a:now,t:Date.now(),lk:true,la:now};
  delete sugNewOpen[sugSlotKey(d,s)]; delete sugPend['new:'+sugSlotKey(d,s)];
  sugSave(o); toast('Marked No Winner'); return true; }
/* lock edits on an existing (unlocked) row */
function sugLockEdit(id,name,phone,email){ var o=sugLoad(); var r=o.q[id]; if(!r) return false; name=String(name||'').trim(); phone=String(phone||'').trim();
  if(email===undefined) email=r.e||''; email=String(email||'').trim();
  if(!name && !phone && !email){ toast('Add a name, phone or email first'); return false; }
  if(!sugIsNW(name) && !sugConfirmDupe(o,name,phone,id,email)) return false;
  r.n=name; r.p=phone; if(email) r.e=email; else delete r.e; r.lk=true; r.la=r.la||new Date().toISOString(); r.t=Date.now();
  if(!sugIsNW(name)) sugDropNW(o,r.d,r.s);
  sugEditId=null; sugSave(o); toast('Locked ✓'); return true; }
function sugUnlockEntry(id){ var o=sugLoad(); var r=o.q[id]; if(!r) return; r.lk=false; sugEditId=id; sugSave(o); renderSugar();
  setTimeout(function(){ var n=document.querySelector('.gdentry[data-gid="'+id+'"] input.gdn'); if(n&&n.focus) n.focus({preventScroll:true}); },40); }
function sugDelete(id){ var o=sugLoad(); var r=o.q[id]; if(!r) return; if(!confirm('Delete '+(r.n||'this signup')+'?')) return; delete o.q[id]; if(sugEditId===id) sugEditId=null; sugSave(o); renderSugar(); }
function sugCsvEscape(v){ v=String(v==null?'':v); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }
function sugCsvText(){ var o=sugLoad(); var lines=[['Day','Time','Keyword','Name','Phone','Email','Note','Status','Locked at'].map(sugCsvEscape).join(',')];
  sugAllHits().forEach(function(x){ var rows=sugRowsFor(o,x.d,x.s); var kw=sugKwOf(o,x.d,x.i); var day=SUG_DAYN[x.d]||x.d, tm=(typeof fmt12==='function')?fmt12(x.s):x.s;
    if(!rows.length){ lines.push([day,tm,kw,'','','','','',''].map(sugCsvEscape).join(',')); return; }
    rows.forEach(function(r){ lines.push([day,tm,kw,r.n,r.p,r.e||'',r.x,sugEntryLocked(r)?'Locked':'Not locked',(sugEntryLocked(r)&&(r.la||r.a))?((typeof jqFmtTs==='function')?jqFmtTs(r.la||r.a):(r.la||r.a)):''].map(sugCsvEscape).join(',')); }); });
  var wk=sugWinKeys(o); lines.push(''); lines.push(['Winners (2 pairs)'].map(sugCsvEscape).join(','));
  lines.push(['Winner','Name','Phone','Email','Status','Locked at'].map(sugCsvEscape).join(','));
  if(wk.length){
    wk.forEach(function(k){ var w=o.win[k]; var c=sugWinnerContact(o,w); lines.push(['Winner '+(+k+1), w.n, c.p, c.e, w.locked?'Locked':'Not locked', w.a?((typeof jqFmtTs==='function')?jqFmtTs(w.a):w.a):''].map(sugCsvEscape).join(',')); }); }
  return lines.join('\n')+'\n'; }
function sugDownloadCsv(){ var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([sugCsvText()],{type:'text/csv'})); a.download='sugar-ray-signups.csv'; document.body.append(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },1000); }
function sugOnAirText(){ var o=sugLoad(); var lines=['Sugar Ray winners — Monday 12/21'];
  for(var i=0;i<SUG_WIN_MAX;i++){ var w=o.win[String(i)]; lines.push((i+1)+'. '+((w&&(w.n||w.p))?(w.n||'(no name)'):'__________')); }
  return lines.join('\n'); }
function sugSnapTyping(){ var snap={focus:null,start:null,end:null};
  document.querySelectorAll('#sugBody .gdentry').forEach(function(row){ var key=row.getAttribute('data-gid')||('new:'+row.getAttribute('data-new')); if(!key) return;
    var n=row.querySelector('input.gdn'), p=row.querySelector('input.gdph'), em=row.querySelector('input.gdem'); if(!n&&!p&&!em) return;
    if(row.classList.contains('locked')) return;
    sugPend[key]={n:n?n.value:'', p:p?p.value:'', e:em?em.value:''};
    var a=document.activeElement; if(a===n||a===p||a===em){ snap.focus=key+(a===n?'|n':(a===p?'|p':'|e')); try{ snap.start=a.selectionStart; snap.end=a.selectionEnd; }catch(e){} } });
  return snap; }
function sugRestoreTyping(snap){ if(!snap||!snap.focus) return; var parts=snap.focus.split('|'), key=parts[0], which=parts[1];
  var row=key.indexOf('new:')===0?document.querySelector('#sugBody .gdentry[data-new="'+key.slice(4)+'"]'):document.querySelector('#sugBody .gdentry[data-gid="'+key+'"]');
  var el=row&&row.querySelector(which==='n'?'input.gdn':(which==='p'?'input.gdph':'input.gdem')); if(el&&!el.disabled){ try{ el.focus({preventScroll:true}); if(snap.start!=null) el.setSelectionRange(snap.start,snap.end); }catch(e){} } }
function sugEntryRow(o,r,x){
  var locked=sugEntryLocked(r) && sugEditId!==r.id; var nw=sugIsNW(r.n); var pend=sugPend[r.id]||{};
  var name=h('input',{type:'text',className:'gdn',value:(!locked&&pend.n!=null)?pend.n:(r.n||''),placeholder:'Name',autocomplete:'off',autocorrect:'off',spellcheck:false,'aria-label':'Signup name '+sugHitLabel(x.d,x.s),disabled:locked});
  var phone=h('input',{type:'tel',className:'gdph',value:(!locked&&pend.p!=null)?pend.p:(r.p||''),placeholder:'Phone',autocomplete:'off',inputmode:'tel',spellcheck:false,'aria-label':'Signup phone '+sugHitLabel(x.d,x.s),disabled:locked||nw});
  var email=h('input',{type:'email',className:'gdem',value:(!locked&&pend.e!=null)?pend.e:(r.e||''),placeholder:'Email',autocomplete:'off',autocapitalize:'off',inputmode:'email',spellcheck:false,'aria-label':'Signup email '+sugHitLabel(x.d,x.s),disabled:locked||nw});
  var dup=h('div',{className:'gddup',hidden:true});
  var emw=h('div',{className:'gdemwarn',hidden:true});
  var upd=function(){ var ev=locked?(r.e||''):email.value;
    emw.hidden=sugEmailLooksOk(ev) || nw; if(!emw.hidden) emw.textContent="⚠ This doesn't look like an email — you can still save it";
    if(locked){ var dd=sugDupeOf(o,r.n,r.p,r.id,r.e); if(dd.length && !nw){ dup.hidden=false; dup.textContent='⚠ Same '+(dd[0].why)+' as '+sugDupeText(dd)+' — counts once in the draw'; row.classList.add('dup'); } return; }
    var dd2=sugDupeOf(o,name.value,phone.value,r.id,email.value); dup.hidden=!dd2.length; if(dd2.length) dup.textContent='⚠ Same '+(dd2[0].why)+' as '+sugDupeText(dd2)+' — counts once in the draw'; row.classList.toggle('dup',!!dd2.length); };
  name.addEventListener('input',upd); phone.addEventListener('input',upd); email.addEventListener('input',upd);
  var lock=function(){ tapHaptic(); if(sugLockEdit(r.id,name.value,phone.value,nw?undefined:email.value)){ delete sugPend[r.id]; renderSugar(); } };
  name.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); if(!phone.value.trim()) phone.focus(); else lock(); } });
  phone.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); if(!email.value.trim()) email.focus(); else lock(); } });
  email.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); lock(); } });
  var acts=[];
  if(locked) acts.push(h('button',{type:'button',className:'gdunlock',on:{click:function(){ tapHaptic(); sugUnlockEntry(r.id); }}},'Unlock & edit'));
  else acts.push(h('button',{type:'button',className:'gdlock',style:'background:var(--accent);color:#111;border-color:var(--accent)',on:{click:lock}},'Lock'));
  acts.push(h('button',{type:'button',className:'danger','aria-label':'Delete signup',on:{click:function(){ sugDelete(r.id); }}},'🗑'));
  var meta=[]; var when=r.la||r.a; if(locked&&when) meta.push((nw?'Marked ':'Locked ')+((typeof jqFmtTs==='function')?jqFmtTs(when):when)); if(!locked) meta.push('Not locked yet');
  if(r.x) meta.push(r.x); if(r.k && r.k!==sugKwOf(o,x.d,x.i)) meta.push('Keyword: '+r.k);
  var row=h('div',{className:'gdentry'+(locked?' locked':'')+(nw?' nw':''),'data-gid':r.id}, name, nw?null:phone, nw?null:email, dup, emw, h('div',{className:'gdacts'},acts), meta.length?h('div',{className:'gdmeta'},meta.join(' · ')):null);
  upd(); return row; }
function sugNewRow(o,x){ var key=sugSlotKey(x.d,x.s), pend=sugPend['new:'+key]||{};
  var name=h('input',{type:'text',className:'gdn',value:pend.n||'',placeholder:'Name',autocomplete:'off',autocorrect:'off',spellcheck:false,'aria-label':'New signup name '+sugHitLabel(x.d,x.s)});
  var phone=h('input',{type:'tel',className:'gdph',value:pend.p||'',placeholder:'Phone',autocomplete:'off',inputmode:'tel',spellcheck:false,'aria-label':'New signup phone '+sugHitLabel(x.d,x.s)});
  var email=h('input',{type:'email',className:'gdem',value:pend.e||'',placeholder:'Email',autocomplete:'off',autocapitalize:'off',inputmode:'email',spellcheck:false,'aria-label':'New signup email '+sugHitLabel(x.d,x.s)});
  var dup=h('div',{className:'gddup',hidden:true});
  var emw=h('div',{className:'gdemwarn',hidden:true});
  var upd=function(){ var dd=sugDupeOf(o,name.value,phone.value,null,email.value); dup.hidden=!dd.length; if(dd.length) dup.textContent='⚠ Same '+(dd[0].why)+' as '+sugDupeText(dd)+' — counts once in the draw'; row.classList.toggle('dup',!!dd.length);
    emw.hidden=sugEmailLooksOk(email.value); if(!emw.hidden) emw.textContent="⚠ This doesn't look like an email — you can still save it"; };
  name.addEventListener('input',upd); phone.addEventListener('input',upd); email.addEventListener('input',upd);
  var lock=function(){ tapHaptic(); if(sugLockNew(x.d,x.s,name.value,phone.value,email.value)){ name.value=''; phone.value=''; email.value=''; renderSugar(); } };
  name.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); if(!phone.value.trim()) phone.focus(); else lock(); } });
  phone.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); if(!email.value.trim()) email.focus(); else lock(); } });
  email.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); lock(); } });
  var acts=[h('button',{type:'button',className:'gdlock',style:'background:var(--accent);color:#111;border-color:var(--accent)',on:{click:lock}},'Lock'),
    h('button',{type:'button',className:'gdnw',on:{click:function(){ tapHaptic(); if(sugMarkNoWinner(x.d,x.s)){ name.value=''; phone.value=''; email.value=''; renderSugar(); } }}},'No Winner')];
  if(sugRowsFor(o,x.d,x.s).length) acts.push(h('button',{type:'button',on:{click:function(){ delete sugNewOpen[key]; delete sugPend['new:'+key]; renderSugar(); }}},'Cancel'));
  var row=h('div',{className:'gdentry gdnew','data-new':key}, name, phone, email, dup, emw, h('div',{className:'gdacts'},acts));
  upd(); return row; }
/* Sugar Ray is a Gavin-style contest: strip button, drawer button and panel mirror the Gavin ones. Show facts from the 2027 NCF media advisory (see morning-rush/standing/2026-12-sugar-ray-pair2.md). */
function sugStripShow(){ return !hsHides('giveaways') && gvStripOpen('gv-sugar-ray'); }
function sugOpenBtn(){ return h('button',{type:'button', className:'gdopen z93only', id:'sugOpenStrip', 'aria-label':'Open Sugar Ray contest', on:{click:function(){ tapHaptic(); openSugar(); }}}, '🎸 Sugar Ray contest'); }
function sugWinNames(){ var o=sugLoad(); return sugWinKeys(o).slice(0,SUG_WIN_MAX).map(function(k){ return o.win[k].n||'(no name)'; }); }
function sugWinList(){ var names=sugWinNames(); return h('div',{className:'sugnames'}, names.length?names.map(function(n,i){ return h('div',{},(i+1)+'. '+n); }):h('div',{className:'hint'},'No winners saved on this device yet.')); }
function sugShowInfo(){
  var box=h('section',{className:'gdshow',id:'sugShowInfo','aria-label':'Sugar Ray show info'});
  box.append(h('h3',{},'🎸 Sugar Ray · National Cherry Festival'));
  box.append(h('div',{className:'gdsl'},'Monday, July 5, 2027 · Traverse City, MI'));
  box.append(h('div',{className:'gdsl'},'Stage: Pepsi Bayside Music Stage'));
  box.append(h('div',{className:'gdsl'},'Tickets on sale: 9 AM Fri 12/18 at ', h('a',{href:'https://www.cherryfestival.org',target:'_blank',rel:'noopener'},'cherryfestival.org'), ' only'));
  box.append(h('div',{className:'gdsl'},'Festival runs July 3–10, 2027'));
  box.append(h('div',{className:'gdtp'},'🎙 Talking points'));
  box.append(h('ul',{},
    h('li',{},'Qualify all week Tue–Fri: text the keyword to the studio line at 8 AM, 11 AM and 4 PM.'),
    h('li',{},'Two winners drawn Monday 12/21, a pair of reserved tickets each.'),
    h('li',{},'Hits named in the festival announcement: “Fly,” “Every Morning,” “Someday,” “When It’s Over.”'),
    h('li',{},'Eligibility, age, limits and pickup rules are not in the announcement. Do not ad-lib them.')));
  return box; }
/* +gavinmain: winner contact (email + phone) from the winner record, else looked up on the signup record */
function sugWinnerContact(o,w){ var q=(w&&w.id&&o.q&&o.q[w.id])||null;
  return {e:String((w&&w.e)||(q&&q.e)||'').trim(), p:String((w&&w.p)||(q&&q.p)||'').trim()}; }
function sugMaskEmail(e){ e=String(e||''); var i=e.indexOf('@'); if(i<1) return '••••••'; return e[0]+'••••'+e.slice(i); }
function sugMaskPhone(p){ return String(p||'').trim()?'(•••) •••-••••':''; }
var sugReveal={}, sugMoreOpen=false;
function sugContactRow(o,n,w){
  var c=sugWinnerContact(o,w); var open=!!sugReveal[n];
  var row=h('div',{className:'gdwcontact','data-slot':n});
  row.append(h('span',{className:'gdpii'},'✉ '+(c.e?(open?c.e:sugMaskEmail(c.e)):'no email on file')));
  row.append(h('span',{className:'gdpii'},'📞 '+(c.p?(open?c.p:sugMaskPhone(c.p)):'no phone on file')));
  if(c.e||c.p) row.append(h('button',{type:'button',className:'gdwreveal','aria-pressed':open?'true':'false',on:{click:function(){ tapHaptic(); sugReveal[n]=!sugReveal[n]; renderSugar(); }}}, open?'🙈 Hide':'👁 Reveal'));
  return row; }
function renderSugar(){ var body=document.getElementById('sugBody'); if(!body) return;
  var snap=sugSnapTyping();
  var o=sugLoad(); body.innerHTML='';
  /* From winner day on, lead with just the names. Signups, contacts, sounder and show info fold away underneath. */
  if(!sugStripShow()){ var full=sugWinKeys(o).length>=SUG_WIN_MAX;
    body.append(sugWinList(), h('div',{className:'rowb'},
      sugWinKeys(o).length?h('button',{type:'button',id:'sugCopyAir',on:{click:function(){ tapHaptic(); b59Copy(sugOnAirText(),'Winners copied'); }}},'⧉ Copy'):null,
      full?null:h('button',{type:'button',on:{click:function(){ tapHaptic(); sugOpenPicker(); }}},'🎰 Pick a winner')));
    var fold=h('details',{className:'ed',id:'sugMore',open:sugMoreOpen}, h('summary',{style:'font-weight:900;min-height:44px'},'Signups and contest details'));
    fold.addEventListener('toggle',function(){ sugMoreOpen=fold.open; }); body.append(fold); body=fold; }
  body.append(sugShowInfo());
  /* +sugarsounder: Sugar Ray contest sounder (12/14 c18 hype sounder, 0:39) in the Sugar Ray panel, Z93 only. */
  if(!(typeof HS_ST!=='undefined' && HS_ST && HS_ST.id && HS_ST.id!=='z93')){
    var ssbox=h('div',{className:'ed gdsounder',id:'sugSounder'});
    ssbox.append(h('div',{style:'font-weight:900'}, 'Sugar Ray contest sounder'));
    ssbox.append(h('div',{className:'hint'}, 'Every Morning → Fly chorus → Someday → "When it\'s over, can I still come over?" → Z93 tag'));
    if(typeof makePlayer==='function') ssbox.append(makePlayer('Sugar Ray contest sounder', 'sugar-ray-contest-sounder.mp3', '', true, 'sugar-ray-contest-sounder', 39));
    body.append(ssbox);
  }
  var total=Object.keys(o.q).filter(function(i){return !sugIsNW(o.q[i].n);}).length;
  var poolAll=sugEligible(o,false).length, poolLeft=sugEligible(o,true).length;
  var wk=sugWinKeys(o), nWon=wk.length, canPick=nWon<SUG_WIN_MAX;
  /* top bar: CSV + picker, pool count (Jonas-style jqbar) */
  body.append(h('div',{className:'jqbar'},
    h('button',{type:'button', id:'sugCsvBtn', on:{click:function(){ tapHaptic(); sugDownloadCsv(); if(typeof toast==='function') toast('CSV saved on this device'); }}}, '⬇ Export CSV'),
    canPick?h('button',{type:'button', id:'sugPickBtn', on:{click:function(){ tapHaptic(); sugOpenPicker(); }}}, nWon?('🎰 Pick next winner ('+nWon+'/'+SUG_WIN_MAX+')'):('🎰 Pick a winner'+(poolLeft?(' ('+poolLeft+')'):''))):null));
  body.append(h('div',{className:'hint',id:'sugCount'}, total+' signup'+(total===1?'':'s')+' · '+poolAll+' in the pool (each person once)'+(nWon&&poolLeft!==poolAll?(' · '+poolLeft+' still eligible'):'')+' · stays in this app and your synced devices only'));
  /* Monday draw winners, Jonas-style locked-winner cards + on-air list */
  var drawBox=h('div',{className:'jqgrand',id:'sugDraw'}, h('h3',{style:'margin:0 0 4px'},'🎰 Monday draw (12/21) · 2 winners'));
  drawBox.append(h('div',{className:'hint'}, nWon>=SUG_WIN_MAX?('Both winners are picked (a pair of tickets each).'):('Pick '+SUG_WIN_MAX+' winners, one at a time. '+nWon+' of '+SUG_WIN_MAX+' picked · '+(SUG_WIN_MAX-nWon)+' to go.')));
  wk.forEach(function(n,i){ var w=o.win[n]; var rowActs=[];
    rowActs.push(h('label',{className:'chk'}, h('input',{type:'checkbox',checked:!!w.c,on:{change:function(e){ var d2=sugLoad(); if(d2.win[n]){ d2.win[n].c=e.target.checked; d2.win[n].t=Date.now(); sugSave(d2); renderSugar(); } }}}), 'Contacted'));
    if(w.locked) rowActs.push(h('button',{type:'button',on:{click:function(){ tapHaptic(); sugUnlockWinner(n); }}}, 'Unlock'));
    else { rowActs.push(h('button',{type:'button',on:{click:function(){ tapHaptic(); sugLockExisting(n); }}}, 'Lock in')); rowActs.push(h('button',{type:'button',on:{click:function(){ tapHaptic(); sugRedraw(n); }}}, '↻ Redraw')); }
    var town=sugTown(w.n);
    drawBox.append(h('div',{className:'gdwin','data-slot':n,'data-ord':(+n)+1,style:'border-top:1px solid var(--line);padding:8px 0;margin-top:6px'},
      h('b',{}, (w.locked?'🔒 ':'')+'Winner '+((+n)+1)+' of '+SUG_PAIR_TOTAL+': '+(w.n||'(no name)')),
      h('div',{className:'jqgmeta'}, (w.a?((w.locked?'Locked ':'Picked ')+((typeof jqFmtTs==='function')?jqFmtTs(w.a):w.a)):'')+(w.locked?'':' · not locked yet')+(w.d?' · qualified '+sugHitLabel(w.d,w.s):'')),
      w.locked?sugContactRow(o,n,w):null,
      h('div',{className:'rowb'}, rowActs))); });
  if(wk.length>SUG_WIN_MAX) drawBox.append(h('div',{className:'hint'},'More than '+SUG_WIN_MAX+' winners are saved from before. Unlock extras if needed.'));
  if(nWon) drawBox.append(h('div',{className:'rowb'}, h('button',{type:'button',className:'danger',on:{click:sugClearDraw}},'Clear winners')));
  body.append(drawBox);
  /* signups by day and slot, Jonas-style rows */
  body.append(h('h3',{style:'margin:6px 0'},'Signups by day'));
  SUG_DAYS.forEach(function(d){
    var dayBox=h('div',{className:'jqday','data-day':d});
    var dayCount=0; SUG_SLOTS.forEach(function(s){ dayCount+=sugRowsFor(o,d,s).filter(function(r){return !sugIsNW(r.n);}).length; });
    dayBox.append(h('div',{style:'font-weight:900;font-size:1.02em;margin:0 0 4px'}, (SUG_DAYN[d]||d)+' — '+dayCount+' signup'+(dayCount===1?'':'s')));
    SUG_SLOTS.forEach(function(s,i){ var x={d:d,s:s,i:i}, key=sugSlotKey(d,s);
      var rows=sugRowsFor(o,d,s); var real=rows.filter(function(r){return !sugIsNW(r.n);});
      var slot=h('div',{className:'gdslot','data-hit':key});
      slot.append(h('div',{className:'gdsloth'}, h('span',{}, ((typeof fmt12==='function')?fmt12(s):s)+' · '), h('span',{className:'gdkwn'}, sugKwOf(o,d,i)), h('span',{className:'hint',style:'margin-left:auto'}, real.length?String(real.length):'')));
      rows.forEach(function(r){ slot.append(sugEntryRow(o,r,x)); });
      var showNew=(!rows.length) || sugNewOpen[key] || (sugPend['new:'+key] && (sugPend['new:'+key].n || sugPend['new:'+key].p || sugPend['new:'+key].e));
      if(showNew) slot.append(sugNewRow(o,x));
      else slot.append(h('div',{className:'gdadd'}, h('button',{type:'button',on:{click:function(){ sugNewOpen[key]=true; renderSugar(); var n=document.querySelector('#sugBody .gdentry[data-new="'+key+'"] input.gdn'); if(n) n.focus({preventScroll:true}); }}},'+ Add another signup')));
      dayBox.append(slot); });
    body.append(dayBox); });
  /* keywords */
  var kd=h('details',{id:'sugKwBox',className:'ed'}, h('summary',{style:'font-weight:900;min-height:44px'},'✎ Keywords (editable)'));
  SUG_DAYS.forEach(function(d){ SUG_SLOTS.forEach(function(s,i){ var inp=h('input',{type:'text',value:sugKwOf(o,d,i),'data-d':d,'data-i':i,autocomplete:'off',spellcheck:false,'aria-label':'Keyword '+sugHitLabel(d,s),on:{change:function(e){ var d2=sugLoad(); var arr=(d2.kw[d]||(SUG_KW0[d]||[]).slice()); arr=arr.slice(); while(arr.length<3) arr.push(''); arr[i]=e.target.value.trim(); d2.kw[d]=arr; sugSave(d2); }}}); kd.append(h('label',{},sugHitLabel(d,s)), inp); }); });
  kd.append(h('div',{className:'hint'},'Changes apply to the slot headers after you reopen this screen.'));
  body.append(kd);
  sugRestoreTyping(snap);
}
function openSugar(){ var m=document.getElementById('sugModal'), scrim=document.getElementById('sugScrim'); if(!m) return;
  if(typeof jqOpen!=='undefined'&&jqOpen&&typeof closeJonasQual==='function') closeJonasQual();
  if(typeof gdOpenFlag!=='undefined'&&gdOpenFlag&&typeof closeGavin==='function') closeGavin();
  sugOpenFlag=true; sugEditId=null; renderSugar();
  if(scrim){ scrim.hidden=false; }
  m.inert=false; m.setAttribute('aria-hidden','false');
  void m.offsetWidth; document.body.classList.add('sug-open'); if(scrim) scrim.classList.add('on'); m.classList.add('on');
  var fd=(typeof jqMotionOff==='function'&&jqMotionOff())?0:60; setTimeout(function(){ var c=document.getElementById('sugClose'); if(sugOpenFlag&&c) c.focus({preventScroll:true}); },fd); }
function closeSugar(){ if(typeof hsPickOpen!=='undefined'&&hsPickOpen&&typeof closeJonasPicker==='function') closeJonasPicker();
  var m=document.getElementById('sugModal'), scrim=document.getElementById('sugScrim'); if(!m) return; if(!sugOpenFlag && !m.classList.contains('on')) return;
  sugOpenFlag=false; document.body.classList.remove('sug-open'); m.classList.remove('on','dragging'); m.style.transform=''; if(scrim) scrim.style.opacity='';
  m.inert=true; m.setAttribute('aria-hidden','true'); if(scrim) scrim.classList.remove('on');
  var wait=(typeof jqMotionOff==='function'&&jqMotionOff())?0:230; setTimeout(function(){ if(!sugOpenFlag&&scrim) scrim.hidden=true; },wait);
  var b=document.getElementById('sugOpenBtn'); if(b&&b.focus&&document.activeElement&&m.contains(document.activeElement)) b.focus({preventScroll:true}); }
(function bindJonasPast(){ var b=document.getElementById('jqPastBtn'); if(b) b.addEventListener('click',function(){ closeDrawer(false,true); if(typeof closeSugar==='function') closeSugar(); openJonasQual(); }); })();
(function bindSugar(){ var b=document.getElementById('sugOpenBtn'); if(b) b.addEventListener('click',function(){ closeDrawer(false,true); openSugar(); });
  var c=document.getElementById('sugClose'); if(c) c.addEventListener('click',closeSugar);
  var panel=document.getElementById('sugModal'), scrim=document.getElementById('sugScrim');
  if(scrim) scrim.addEventListener('click',closeSugar);
  addEventListener('keydown',function(e){ if(!sugOpenFlag) return; if((typeof jqPickOpen!=='undefined'&&jqPickOpen)||(typeof hsPickOpen!=='undefined'&&hsPickOpen)) return;
    if(e.key==='Escape'){ e.preventDefault(); closeSugar(); return; }
    if(e.key==='Tab' && panel){ var f=[].slice.call(panel.querySelectorAll('button,input,select,summary,[tabindex]:not([tabindex="-1"])')).filter(function(x){ return !x.disabled && x.offsetParent!==null; });
      if(!f.length) return; var first=f[0], last=f[f.length-1];
      if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); } } });
  if(panel){ var x0=null,y0=0,dx=0,horiz=null,t0=0;
    panel.addEventListener('touchstart',function(e){ if(e.touches.length!==1) return; x0=e.touches[0].clientX; y0=e.touches[0].clientY; dx=0; horiz=null; t0=Date.now(); },{passive:true});
    panel.addEventListener('touchmove',function(e){ if(x0===null) return; var mx=e.touches[0].clientX-x0, my=e.touches[0].clientY-y0;
      if(horiz===null && (Math.abs(mx)>8||Math.abs(my)>8)) horiz=Math.abs(mx)>Math.abs(my);
      if(!horiz) return; dx=Math.max(0,mx); panel.classList.add('dragging'); panel.style.transform='translateX('+dx+'px)';
      if(scrim) scrim.style.opacity=String(Math.max(0,1-dx/panel.offsetWidth)); },{passive:true});
    panel.addEventListener('touchend',function(){ if(x0===null) return; var fast=dx>40 && (Date.now()-t0)<250;
      panel.classList.remove('dragging'); panel.style.transform=''; if(scrim) scrim.style.opacity='';
      if(horiz && (dx>panel.offsetWidth*0.3 || fast)) closeSugar(); x0=null; }); }
})();

/* ================= Jonas Brothers qualifier form (v59p-jonassync: hs:jonasQual local store; names+phones+locks+labels sync as jn:/jnd:/jns:; winners as jnw:1..3, up to 3 pairs, lock-in; still reads jnw:grand into slot 1) ================= */
const JQ_KEY='hs:jonasQual';
const JQ_DAYS=['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
const JQ_SLOTS=['07:00','11:00','16:00'];
function jqDefaultDayLabel(d){ const dt=new Date(d+'T12:00:00-05:00'); return dt.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:TZ}); }
const JQ_SLOT_HOSTS={'07:00':'AJ','11:00':'Courtney','16:00':'Cali'};   /* v59p-ajname: one daily Jonas slot per host */
function jqDefaultSlotLabel(hm){ const t=(typeof fmt12==='function')?fmt12(hm):hm; const who=JQ_SLOT_HOSTS[hm]; return who?(t+' · '+who):t; }
function jqSlotLabelOf(data, sl){ const cur=String((data&&data.slotLabels&&data.slotLabels[sl])||'').trim(); const plain=(typeof fmt12==='function')?fmt12(sl):sl; if(!cur || cur===plain || cur===sl || cur===(typeof ajVisible==='function'?ajVisible(plain):plain)) return jqDefaultSlotLabel(sl); return (typeof ajVisible==='function'?ajVisible(cur):cur); }
function jqEmpty(){ return {v:1, dayLabels:Object.fromEntries(JQ_DAYS.map(d=>[d,jqDefaultDayLabel(d)])), slotLabels:Object.fromEntries(JQ_SLOTS.map(s=>[s,jqDefaultSlotLabel(s)])), slots:{}}; }
function jqLoad(){ let o=null; try{ o=JSON.parse(LS.getItem(JQ_KEY)); }catch(e){ o=null; } const base=jqEmpty(); if(!o || typeof o!=='object') return base;
  base.dayLabels=Object.assign(base.dayLabels, o.dayLabels||{}); base.slotLabels=Object.assign(base.slotLabels, o.slotLabels||{});
  const slots=(o.slots&&typeof o.slots==='object')?o.slots:{}; for(const [k,v] of Object.entries(slots)){ if(!v||typeof v!=='object') continue;
    base.slots[k]={name:String(v.name||''), phone:String(v.phone||''), locked:!!v.locked, lockedAt:v.lockedAt||null, edits:Array.isArray(v.edits)?v.edits.filter(Boolean):[]}; }
  if(o.grand&&typeof o.grand==='object'&&String(o.grand.name||'').trim()) base.grand={name:String(o.grand.name||'').trim(), town:String(o.grand.town||'').trim(), phone:String(o.grand.phone||o.grand.tel||'').trim(), at:o.grand.at||null, t:+o.grand.t||0};
  base.wins={};
  if(o.wins&&typeof o.wins==='object'){ for(const k of ['1','2','3']){ const w=o.wins[k]; if(w&&typeof w==='object'&&String(w.name||'').trim()) base.wins[k]={name:String(w.name||'').trim(), town:String(w.town||'').trim(), phone:String(w.phone||w.tel||w.p||'').trim(), at:w.at||null, t:+w.t||0, locked:w.locked!==false, slot:String(w.slot||'')}; } }
  if(!base.wins['1'] && base.grand) base.wins['1']={name:base.grand.name, town:base.grand.town, phone:base.grand.phone, at:base.grand.at, t:base.grand.t, locked:true, slot:''};
  if(base.wins['1'] && !base.grand) base.grand={name:base.wins['1'].name, town:base.wins['1'].town, phone:base.wins['1'].phone, at:base.wins['1'].at, t:base.wins['1'].t};
  return base; }
function jqSaveQuiet(data){ try{ LS.setItem(JQ_KEY, JSON.stringify(data||jqLoad())); }catch(e){} }
function jqSave(data){ jqSaveQuiet(data); if(window.__hsSyncSoon) window.__hsSyncSoon(); }   // v59p-jonassync: local blob + flattened jn: keys; never the blob itself in the bin
function jqSlotEmpty(s){ if(s==null || s==='~' || typeof s!=='object') return true; return !String(s.name||'').trim() && !String(s.phone||s.tel||'').trim() && !s.locked && !s.lockedAt && !(Array.isArray(s.edits)&&s.edits.length); }
function jqLockTime(s){ if(!s || typeof s!=='object') return 0; let t=Date.parse(s.lockedAt||'')||0; if(Array.isArray(s.edits)) for(const e of s.edits) t=Math.max(t, Date.parse(e)||0); return t; }
function jqLabelEmpty(v){ return v==null || v==='~' || !String(v).trim(); }
function jqPhoneOf(s){ return s&&typeof s==='object'?String(s.phone||s.tel||'').trim():''; }
function jqWithPhone(pick, other){ if(!pick || pick==='~' || !pick.v || typeof pick.v!=='object') return pick; if(jqPhoneOf(pick.v) || !other || !other.v) return pick; const p=jqPhoneOf(other.v); if(!p) return pick; return Object.assign({}, pick, {v:Object.assign({}, pick.v, {phone:p})}); }
function jqPickSlot(L,R){ const lv=L&&L.v, rv=R&&R.v, le=jqSlotEmpty(lv), re=jqSlotEmpty(rv); let pick; if(le && !re) pick=R; else if(!le && re) pick=L; else if(le && re) pick=(R && (!L || (R.t||0)>=(L.t||0)))?(R||L):L; else { const lt=jqLockTime(lv), rt=jqLockTime(rv); if(rt>lt) pick=R; else if(lt>rt) pick=L; else pick=(R && (!L || (R.t||0)>=(L.t||0)))?(R||L):L; } return jqWithPhone(pick, pick===R?L:R); }
function jqPickLabel(L,R){ const le=jqLabelEmpty(L&&L.v), re=jqLabelEmpty(R&&R.v); if(le && !re) return R; if(!le && re) return L; return (R && (!L || (R.t||0)>=(L.t||0)))?(R||L):L; }
function jqPickWin(L,R){ let pick; if(!L && !R) return L; if(!L || L.v==='~') pick=R; else if(!R || R.v==='~') pick=L; else pick=((R.t||0)>=(L.t||0))?R:L; return jqWithPhone(pick, pick===R?L:R); }
function jqPickItem(k,L,R){ if(k.indexOf('jnw:')===0) return jqPickWin(L,R); return (k.indexOf('jn:')===0 && k.indexOf('jnd:')!==0 && k.indexOf('jns:')!==0)?jqPickSlot(L,R):jqPickLabel(L,R); }
function jqSyncSnap(m){ const data=jqLoad();
  for(const [k,s] of Object.entries((data&&data.slots)||{})){ if(!s||typeof s!=='object'||jqSlotEmpty(s)) continue; m['jn:'+k]={name:String(s.name||''), phone:String(s.phone||''), locked:!!s.locked, lockedAt:s.lockedAt||null, edits:Array.isArray(s.edits)?s.edits.filter(Boolean):[]}; }
  /* v59p-syncfix: do not push stock day/slot labels — they forced a PUT on every device after the Jonas update */
  for(const [d,lab] of Object.entries((data&&data.dayLabels)||{})){ const s=String(lab==null?'':lab).trim(); if(!s || s===(typeof jqDefaultDayLabel==='function'?jqDefaultDayLabel(d):'')) continue; m['jnd:'+d]=s; }
  for(const [sl,lab] of Object.entries((data&&data.slotLabels)||{})){ const s=String(lab==null?'':lab).trim(); if(!s) continue; const plain=(typeof fmt12==='function')?fmt12(sl):sl; const def=(typeof jqDefaultSlotLabel==='function')?jqDefaultSlotLabel(sl):plain; if(s===plain || s===sl || s===def) continue; m['jns:'+sl]=s; }
  const wins=(typeof gvWins!=='undefined'&&gvWins&&gvWins['gv-jonas-brothers'])||{};
  for(const [id,o] of Object.entries(wins)) if(id!=='grand' && id!=='1' && id!=='2' && id!=='3' && o&&typeof o==='object') m['jnw:'+id]={id:o.id||id, name:String(o.name||''), phone:String(o.phone||''), at:o.at||null};
  const picked=(data&&data.wins)||{};
  for(const n of ['1','2','3']){ const w=picked[n]; if(w&&String(w.name||'').trim()) m['jnw:'+n]={name:String(w.name||''), town:String(w.town||''), phone:String(w.phone||''), at:w.at||null, t:+w.t||0, locked:!!w.locked, slot:w.slot||''}; }
  const one=picked['1']; if(one&&String(one.name||'').trim()) m['jnw:grand']={name:String(one.name||''), town:String(one.town||''), phone:String(one.phone||''), at:one.at||null, t:+one.t||0}; }
function jqSyncApply(kind, rest, val, del){
  if(kind==='jnd'||kind==='jns'){ const data=jqLoad(); const bag=kind==='jnd'?data.dayLabels:data.slotLabels; if(del || jqLabelEmpty(val)) return; bag[rest]=String(val); jqSaveQuiet(data); if(typeof jqOpen!=='undefined'&&jqOpen&&typeof renderJonasQual==='function') renderJonasQual(); return; }
  if(kind==='jnw'){ if(rest==='grand'||rest==='1'||rest==='2'||rest==='3'){ const data=jqLoad(); data.wins=data.wins||{}; const slot=(rest==='grand')?'1':rest;
      if(del || !val || val==='~' || typeof val!=='object' || !String(val.name||'').trim()){ if(rest!=='grand'){ delete data.wins[slot]; if(slot==='1') delete data.grand; } else { delete data.grand; if(!data.wins['1']) {} } }
      else { const incoming={name:String(val.name||'').trim(), town:String(val.town||'').trim(), phone:String(val.phone||val.tel||'').trim(), at:val.at||null, t:+val.t||0, locked:val.locked!==false, slot:String(val.slot||'')};
        if(rest==='grand' && data.wins['1'] && String(data.wins['1'].name||'').trim() && (data.wins['1'].t||0)>(incoming.t||0)){ /* keep newer slot 1; still stash grand for back-compat */ data.grand=incoming; }
        else { data.wins[slot]=incoming; if(slot==='1') data.grand={name:incoming.name, town:incoming.town, phone:incoming.phone, at:incoming.at, t:incoming.t}; } }
      jqSaveQuiet(data); if(typeof jqOpen!=='undefined'&&jqOpen&&typeof renderJonasQual==='function') renderJonasQual(); return; } gvWins=gvWins||{}; gvWins['gv-jonas-brothers']=gvWins['gv-jonas-brothers']||{}; if(del) delete gvWins['gv-jonas-brothers'][rest]; else { const o=(val&&typeof val==='object')?val:{}; gvWins['gv-jonas-brothers'][rest]={id:o.id||rest, name:String(o.name||''), phone:String(o.phone||o.tel||''), at:o.at||null}; } if(!Object.keys(gvWins['gv-jonas-brothers']).length) delete gvWins['gv-jonas-brothers']; try{ LS.setItem('hs:gvWins', JSON.stringify(gvWins)); }catch(e){} try{ document.querySelectorAll('.gvloghost').forEach(el=>{ if(typeof renderGvWinLog==='function') renderGvWinLog('gv-jonas-brothers', el); }); }catch(e){} return; }
  if(kind==='jn'){ const data=jqLoad(); if(del || jqSlotEmpty(val)){ if(data.slots[rest] && !jqSlotEmpty(data.slots[rest])) return; return; } const incoming={name:String(val.name||''), phone:String(val.phone||val.tel||''), locked:!!val.locked, lockedAt:val.lockedAt||null, edits:Array.isArray(val.edits)?val.edits.filter(Boolean):[]}; const cur=data.slots[rest]; if(cur && !jqSlotEmpty(cur)){ const pick=jqPickSlot({v:cur,t:0},{v:incoming,t:1}); data.slots[rest]=(pick&&pick.v)||incoming; } else data.slots[rest]=incoming; jqSaveQuiet(data); if(typeof jqOpen!=='undefined'&&jqOpen&&typeof renderJonasQual==='function') renderJonasQual(); } }
function jqSlotKey(day, slot){ return day+'|'+slot; }
function jqGiveaway(){ return (typeof allGiveaways==='function'?allGiveaways():[]).find(g=>g && g.id==='gv-jonas-brothers' && g.active!==false); }
function jqInSeason(p=etParts()){ if(hsHides('giveaways')) return false; const g=jqGiveaway(); if(!g) return false;
  const start=ymdOrEmpty(g.start)||'2026-11-30'; if(p.date<start) return false;
  const last=[ymdOrEmpty(g.event), ymdOrEmpty(g.announce), ymdOrEmpty(g.end), '2026-12-15'].filter(Boolean).sort().pop();
  return !last || p.date<=last; }
function jqOpenBtn(inModal){ return h('button',{type:'button', className:inModal?'gvjqbtn':'jqopen', id:inModal?'jqOpenModal':'jqOpenStrip', 'aria-label':'Open Jonas Brothers qualifier form', on:{click:()=>{ tapHaptic(); openJonasQual(); }}}, '🎟 Jonas qualifiers'); }
function jqSlotOf(data, day, slot){ const k=jqSlotKey(day,slot); data.slots[k]=data.slots[k]||{name:'',phone:'',locked:false,lockedAt:null,edits:[]}; return data.slots[k]; }
function jqLock(day, slot, name, phone){ const data=jqLoad(); const s=jqSlotOf(data,day,slot);
  s.name=String(name!=null?name:s.name||'').trim(); s.phone=String(phone!=null?phone:s.phone||'').trim();
  if(!s.name && !s.phone){ if(typeof toast==='function') toast('Add a name or phone first'); return data; }
  const now=new Date().toISOString();
  if(s.lockedAt){ if(!s.locked) s.edits.push(now); }
  else s.lockedAt=now;
  s.locked=true; jqSave(data); return data; }
function jqUnlock(day, slot){ const data=jqLoad(); const s=jqSlotOf(data,day,slot); s.locked=false; jqSave(data); return data; }
function jqSetLabel(kind, key, val){ const data=jqLoad(); const bag=kind==='day'?data.dayLabels:data.slotLabels; bag[key]=String(val||'').trim()||bag[key]; jqSave(data); return data; }
function jqCsvEscape(v){ v=String(v==null?'':v); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }
function jqCsvText(data){ data=data||jqLoad(); const lines=[['Day','Slot','Name','Phone','Locked at','Edit times'].join(',')];
  for(const d of JQ_DAYS){ for(const sl of JQ_SLOTS){ const s=data.slots[jqSlotKey(d,sl)]||{}; lines.push([jqCsvEscape(data.dayLabels[d]||d), jqCsvEscape(jqSlotLabelOf(data,sl)), jqCsvEscape(s.name||''), jqCsvEscape(s.phone||''), jqCsvEscape(s.lockedAt||''), jqCsvEscape((s.edits||[]).join('; '))].join(',')); } }
  return lines.join('\n')+'\n'; }
function jqDownloadCsv(){ const csv=jqCsvText(); const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'})); a.download='jonas-qualifiers.csv'; document.body.append(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000); }
function jqFmtTs(iso){ if(!iso) return ''; try{ return (typeof fmtStamp==='function')?fmtStamp(iso):iso; }catch(e){ return iso; } }
function jqNormName(n){ return String(n||'').trim().replace(/\s+/g,' ').toLowerCase(); }
function jqDigits(p){ return String(p||'').replace(/\D/g,''); }
function jqIsNoWinner(n){ return /^\s*no\s*winner\s*$/i.test(String(n||'').trim()); }
function jqSplitTown(name){ const s=String(name||'').trim(); const m=s.match(/^(.*?)\s*\(([^)]+)\)\s*$/); if(m&&m[1].trim()) return {name:m[1].trim(), town:m[2].trim()}; return {name:s, town:''}; }
function jqPool(data){ data=data||jqLoad(); const recs=[];
  for(const [k,s] of Object.entries((data&&data.slots)||{})){ if(!s||typeof s!=='object'||jqSlotEmpty(s)) continue;
    const raw=String(s.name||'').trim(); if(!raw || jqIsNoWinner(raw)) continue;
    const parts=jqSplitTown(raw); recs.push({name:parts.name, display:raw, town:parts.town, phone:jqPhoneOf(s), slot:k}); }
  const first=[], seen={};
  for(const r of recs){ const key=jqNormName(r.name)+'|'+jqDigits(r.phone); if(seen[key]) continue; seen[key]=1; first.push(r); }
  return first.filter(r=>{ if(jqDigits(r.phone)) return true; return !first.some(o=>o!==r && jqNormName(o.name)===jqNormName(r.name) && jqDigits(o.phone)); }); }
function jqRandPick(n){ try{ const a=new Uint32Array(1); crypto.getRandomValues(a); return a[0]%n; }catch(e){ return Math.floor(Math.random()*n); } }
function jqPickLabelOf(p){ if(!p) return ''; return p.display||p.name||''; }
function jqPickTownOf(p){ if(!p||!p.town) return ''; const d=String(p.display||p.name||''); if(d.toLowerCase().indexOf(String(p.town).toLowerCase())>=0) return ''; return p.town; }
var jqPickOpen=false, jqPickTimer=null, jqPickRun=0;
function jqPickCancelTimers(){ if(jqPickTimer){ clearTimeout(jqPickTimer); jqPickTimer=null; } }
function jqWins(data){ data=data||jqLoad(); const out=[]; for(const k of ['1','2','3']){ const w=(data.wins||{})[k]; if(w&&String(w.name||'').trim()) out.push(Object.assign({id:k}, w)); } return out; }
function jqSamePerson(a,b){ if(!a||!b) return false; const an=(typeof jqNormName==='function'?jqNormName(a.name||a.display):String(a.name||'').toLowerCase()); const bn=(typeof jqNormName==='function'?jqNormName(b.name||b.display):String(b.name||'').toLowerCase());
  const ap=(typeof jqDigits==='function'?jqDigits(a.phone):String(a.phone||'').replace(/\D/g,'')); const bp=(typeof jqDigits==='function'?jqDigits(b.phone):String(b.phone||'').replace(/\D/g,''));
  if(ap && bp) return ap===bp; if(a.slot && b.slot && a.slot===b.slot) return true; return !!(an && bn && an===bn); }
function jqWinnerPool(data, extraExclude){ const pool=jqPool(data); const won=jqWins(data).concat(extraExclude||[]); return pool.filter(r=>!won.some(w=>jqSamePerson(r,w))); }
function jqNextWinSlot(data){ data=data||jqLoad(); for(const k of ['1','2','3']){ if(!(data.wins||{})[k]) return k; } return null; }
function jqLockWinner(slot, winner){ const data=jqLoad(); data.wins=data.wins||{}; const rec={name:String(winner.name||winner.display||'').trim(), town:String(winner.town||'').trim(), phone:String(winner.phone||'').trim(), at:new Date().toISOString(), t:Date.now(), locked:true, slot:String(winner.slot||'')};
  data.wins[String(slot)]=rec; if(String(slot)==='1') data.grand={name:rec.name, town:rec.town, phone:rec.phone, at:rec.at, t:rec.t}; jqSave(data); if(typeof toast==='function') toast('Winner locked'); }
function jqUnlockWinner(slot){ const data=jqLoad(); const w=(data.wins||{})[slot]; if(!w) return; if(!confirm('Unlock '+(w.name||'this winner')+'? You can pick again after that.')) return;
  delete data.wins[slot]; if(String(slot)==='1') delete data.grand; jqSave(data); if(typeof jqOpen!=='undefined'&&jqOpen) renderJonasQual(); }
function jqPickSave(winner){ const data=jqLoad(); const slot=jqNextWinSlot(data)||'1'; jqLockWinner(slot, winner); }
var hsPickOpts=null, hsPickOpen=false;
function hsOpenPicker(opts){ const overlay=$('#jqPick'); if(!overlay) return false;
  opts=opts||{}; const pool=Array.isArray(opts.pool)?opts.pool:[];
  if(!pool.length){ if(typeof toast==='function') toast(opts.empty||'No qualifiers to pick from yet'); return false; }
  const winner=opts.winner||pool[jqRandPick(pool.length)];
  hsPickOpts=opts; jqPickRun++; const run=jqPickRun; jqPickOpen=true; hsPickOpen=true;
  const titleEl=$('#jqPickTitle'); if(titleEl) titleEl.textContent=opts.title||'Winner';
  overlay.hidden=false; overlay.classList.add('on'); overlay.classList.remove('won'); overlay.setAttribute('aria-hidden','false');
  document.body.classList.add('jq-pick-open');
  const acts=$('#jqPickActs'), conf=$('#jqPickConfetti'), count=$('#jqPickCount');
  if(acts){ acts.hidden=true; acts.innerHTML=''; } if(conf) conf.innerHTML=''; if(count){ count.hidden=true; count.textContent=''; }
  const meta=$('#jqPickMeta'); if(meta) meta.textContent=opts.meta||('Picking from '+pool.length+' qualifier'+(pool.length===1?'':'s'));
  $('#jqPickLabel').textContent=''; $('#jqPickName').textContent=''; $('#jqPickTown').textContent='';
  const reduced=jqMotionOff();
  const go=()=>jqPickSpin(pool, winner, run, reduced);
  jqPickCountdown(run, [3,2,1], reduced?220:800, go); return true; }
function jqOpenPicker(opts){
  const data=jqLoad(); opts=opts||{};
  const slot=opts.slot||jqNextWinSlot(data);
  if(!opts.redraw && !slot){ if(typeof toast==='function') toast('All 3 winners are locked. Unlock one to pick again'); return; }
  const useSlot=slot||opts.slot||'1';
  if(data.wins && data.wins[useSlot] && data.wins[useSlot].locked && opts.redraw){ if(typeof toast==='function') toast('Unlock this winner first to pick again'); return; }
  const pool=jqWinnerPool(data); if(!pool.length){ if(typeof toast==='function') toast('No qualifiers to pick from yet'); return; }
  const n=jqWins(data).length;
  hsOpenPicker({pool:pool, title:'Jonas Brothers winner', meta:'Pair '+(useSlot)+' of 3 · picking from '+pool.length+' qualifier'+(pool.length===1?'':'s'),
    onLand:function(){},
    acts:function(winner){ return [
      h('button',{type:'button', id:'jqLockBtn', style:'background:var(--accent);color:#111;border-color:var(--accent)', on:{click:function(){ tapHaptic(); jqLockWinner(useSlot, winner); closeJonasPicker(); if(typeof jqOpen!=='undefined'&&jqOpen) renderJonasQual(); }}}, 'Lock in winner'),
      h('button',{type:'button', id:'jqPickAgain', on:{click:function(){ tapHaptic(); jqOpenPicker({redraw:true, slot:useSlot}); }}}, 'Redraw'),
      h('button',{type:'button', id:'jqPickClose', on:{click:function(){ closeJonasPicker(); }}}, 'Close')
    ]; },
    onClose:function(){ const btn=$('#jqPickBtn'); if(btn&&jqOpen&&btn.focus) btn.focus({preventScroll:true}); }
  }); }
function jqPickCountdown(run, nums, gap, then){ const el=$('#jqPickCount'); if(!el){ then(); return; } el.hidden=false; let i=0;
  const tick=()=>{ if(run!==jqPickRun) return; if(i>=nums.length){ el.hidden=true; el.textContent=''; then(); return; }
    el.textContent=String(nums[i]); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); i++; jqPickTimer=setTimeout(tick, gap); };
  tick(); }
function jqPickSpin(pool, winner, run, reduced){ const nameEl=$('#jqPickName'), townEl=$('#jqPickTown'), lab=$('#jqPickLabel');
  if(lab) lab.textContent='Mixing it up…';
  if(reduced){ let i=0, flashes=Math.min(3, pool.length);
    const step=()=>{ if(run!==jqPickRun) return; if(i>=flashes){ jqPickLand(winner, run); return; }
      const r=pool[i%pool.length]; if(nameEl) nameEl.textContent=jqPickLabelOf(r); if(townEl) townEl.textContent=jqPickTownOf(r); i++; jqPickTimer=setTimeout(step, 180); };
    step(); return; }
  let step=0; const total=28;
  const tick=()=>{ if(run!==jqPickRun) return; if(step>=total){ jqPickLand(winner, run); return; }
    const cur=(step===total-1)?winner:pool[jqRandPick(pool.length)];
    if(nameEl){ nameEl.textContent=jqPickLabelOf(cur); nameEl.classList.remove('tick'); void nameEl.offsetWidth; nameEl.classList.add('tick'); }
    if(townEl) townEl.textContent=jqPickTownOf(cur);
    const t=45+Math.pow(step/total, 2.2)*430; step++; jqPickTimer=setTimeout(tick, t); };
  tick(); }
function jqPickLand(winner, run){ if(run!==jqPickRun) return; jqPickCancelTimers();
  const nameEl=$('#jqPickName'), townEl=$('#jqPickTown'), lab=$('#jqPickLabel'), overlay=$('#jqPick');
  if(nameEl){ nameEl.textContent=jqPickLabelOf(winner); nameEl.classList.remove('tick'); }
  if(townEl) townEl.textContent=jqPickTownOf(winner);
  if(lab) lab.textContent='Winner';
  if(overlay) overlay.classList.add('won');
  const opts=hsPickOpts||{};
  try{ if(typeof opts.onLand==='function') opts.onLand(winner); }catch(e){}
  if(!jqMotionOff()) jqPickConfetti();
  const acts=$('#jqPickActs');
  if(acts){ acts.innerHTML=''; const buttons=(typeof opts.acts==='function')?opts.acts(winner):(opts.acts||[]);
    (buttons||[]).forEach(b=>{ if(b) acts.append(b); }); acts.hidden=!acts.childNodes.length;
    const first=acts.querySelector('button'); if(first&&first.focus) first.focus({preventScroll:true}); }
  if(typeof tapHaptic==='function') tapHaptic(); }
function jqPickConfetti(){ const box=$('#jqPickConfetti'); if(!box) return; box.innerHTML='';
  const colors=['#ffcc33','#33d6ff','#fff','#ff6b6b','#2ecc71','#c084fc'];
  for(let i=0;i<64;i++){ const s=document.createElement('i');
    s.style.left=(Math.random()*100)+'%'; s.style.background=colors[i%colors.length];
    s.style.animationDelay=(Math.random()*0.55)+'s'; s.style.animationDuration=(1.7+Math.random()*1.5)+'s';
    s.style.width=(6+Math.random()*8)+'px'; s.style.height=(8+Math.random()*12)+'px';
    box.append(s); } }
function closeJonasPicker(){ jqPickRun++; jqPickCancelTimers(); jqPickOpen=false; hsPickOpen=false;
  const onClose=hsPickOpts&&hsPickOpts.onClose; hsPickOpts=null;
  const overlay=$('#jqPick'); if(overlay){ overlay.classList.remove('on','won'); overlay.hidden=true; overlay.setAttribute('aria-hidden','true'); }
  const conf=$('#jqPickConfetti'); if(conf) conf.innerHTML='';
  const count=$('#jqPickCount'); if(count){ count.hidden=true; count.textContent=''; }
  const acts=$('#jqPickActs'); if(acts){ acts.hidden=true; acts.innerHTML=''; }
  document.body.classList.remove('jq-pick-open');
  try{ if(typeof onClose==='function') onClose(); }catch(e){} }
function renderJonasQual(){ const body=$('#jqBody'); if(!body) return; const data=jqLoad(); body.innerHTML='';
  const wins=(typeof jqWins==='function')?jqWins(data):[];
  const pool=(typeof jqWinnerPool==='function')?jqWinnerPool(data):((typeof jqPool==='function')?jqPool(data):[]);
  const canPick=wins.length<3;
  body.append(h('div',{className:'jqbar'},
    h('button',{type:'button', id:'jqCsvBtn', on:{click:()=>{ tapHaptic(); jqDownloadCsv(); if(typeof toast==='function') toast('CSV saved on this device'); }}}, '⬇ Export CSV'),
    canPick?h('button',{type:'button', id:'jqPickBtn', className:'z93only', on:{click:()=>{ tapHaptic(); jqOpenPicker(); }}}, wins.length?('🎰 Pick next winner ('+wins.length+'/3)'):('🎰 Pick a winner'+(pool.length?(' ('+pool.length+')'):''))):null));
  if(wins.length){ const box=h('div',{className:'jqgrand',id:'jqGrandBox'});
    box.append(h('div',{className:'hint'}, 'Up to 3 pairs. Stop at any number and lock each winner.'));
    wins.forEach(w=>{ const when=w.at?jqFmtTs(w.at):'';
      box.append(h('div',{'data-jw':w.id, style:'border-top:1px solid var(--line);padding:8px 0'},
        h('b',{}, (w.locked?'🔒 ':'')+'Winner: '+w.name+(w.town?' ('+w.town+')':'')),
        h('div',{className:'jqgmeta'}, (when?(w.locked?'Locked ':'Picked ')+when:'')+(w.locked?'':' · not locked yet')),
        w.locked?h('button',{type:'button', on:{click:()=>{ tapHaptic(); jqUnlockWinner(w.id); }}}, 'Unlock'):h('div',{className:'rowb'}, h('button',{type:'button', on:{click:()=>{ tapHaptic(); jqLockWinner(w.id, w); renderJonasQual(); }}}, 'Lock in'), h('button',{type:'button', on:{click:()=>{ tapHaptic(); jqOpenPicker({redraw:true, slot:w.id}); }}}, '↻ Redraw')) )); });
    body.append(box); }
  for(const d of JQ_DAYS){
    const dayBox=h('div',{className:'jqday','data-day':d});
    const dayIn=h('input',{type:'text', className:'jqdaylab', value:data.dayLabels[d]||jqDefaultDayLabel(d), 'aria-label':'Day label for '+d, on:{change:e=>{ jqSetLabel('day',d,e.target.value); }}});
    dayBox.append(dayIn);
    for(const sl of JQ_SLOTS){
      const s=jqSlotOf(data,d,sl); const locked=!!s.locked;
      const name=h('input',{type:'text', className:'jqname', value:s.name||'', placeholder:'Name', 'aria-label':'Qualifier name '+d+' '+sl, disabled:locked, autocomplete:'off', autocorrect:'off', spellcheck:false});
      const hasPhone=!!String(s.phone||'').trim();
      const phone=h('input',{type:'tel', className:'jqphone', value:s.phone||'', placeholder:'Phone', 'aria-label':'Qualifier phone '+d+' '+sl, disabled:locked && hasPhone, autocomplete:'off', inputmode:'tel', spellcheck:false});
      const lock=()=>{ jqLock(d,sl,name.value,phone.value); renderJonasQual(); };
      const savePhone=()=>{ jqLock(d,sl,name.value,phone.value); renderJonasQual(); };
      name.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); if(!locked) lock(); } });
      phone.addEventListener('change',()=>{ if(locked) savePhone(); });
      phone.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); if(locked) savePhone(); else lock(); } });
      const meta=[]; if(s.lockedAt) meta.push('Locked '+jqFmtTs(s.lockedAt)); if(s.edits&&s.edits.length) meta.push('Edited '+(s.edits.map(jqFmtTs).join(', ')));
      dayBox.append(h('div',{className:'jqslot'+(locked?' locked':''),'data-slot':jqSlotKey(d,sl)},
        h('input',{type:'text', className:'jqslotlab', value:jqSlotLabelOf(data,sl), 'aria-label':'Slot label '+sl, on:{change:e=>{ jqSetLabel('slot',sl,e.target.value); renderJonasQual(); }}}),
        name, phone,
        locked ? h('button',{type:'button', className:'jqunlock', on:{click:()=>{ tapHaptic(); jqUnlock(d,sl); renderJonasQual(); }}}, 'Unlock & edit')
               : h('button',{type:'button', className:'jqlock', on:{click:()=>{ tapHaptic(); lock(); }}}, 'Lock'),
        meta.length?h('div',{className:'jqmeta'}, meta.join(' · ')):null));
    }
    body.append(dayBox);
  }
}
let jqOpen=false, jqReturn=null;
function jqMotionOff(){ return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
function openJonasQual(){ const panel=$('#jqPanel'), scrim=$('#jqScrim'); if(!panel||!scrim) return;
  if(jqOpen){ renderJonasQual(); return; } jqOpen=true; jqReturn=document.activeElement;
  renderJonasQual(); scrim.hidden=false; panel.inert=false; panel.setAttribute('aria-hidden','false');
  void panel.offsetWidth; document.body.classList.add('jq-open'); scrim.classList.add('on'); panel.classList.add('on');
  const focusDelay=jqMotionOff()?0:60; setTimeout(()=>{ if(jqOpen && $('#jqClose')) $('#jqClose').focus({preventScroll:true}); }, focusDelay); }
function closeJonasQual(){ if(typeof jqPickOpen!=='undefined'&&jqPickOpen&&typeof closeJonasPicker==='function') closeJonasPicker();
  const panel=$('#jqPanel'), scrim=$('#jqScrim'); if(!panel||!scrim||!jqOpen) return; jqOpen=false;
  document.body.classList.remove('jq-open'); panel.classList.remove('on','dragging'); panel.style.transform=''; if(scrim) scrim.style.opacity='';
  panel.inert=true; panel.setAttribute('aria-hidden','true'); scrim.classList.remove('on');
  const wait=jqMotionOff()?0:230; setTimeout(()=>{ if(!jqOpen) scrim.hidden=true; }, wait);
  const r=jqReturn && document.contains(jqReturn) ? jqReturn : ($('#jqOpenStrip')||$('#jqOpenModal')); if(r && r.focus) r.focus({preventScroll:true}); }
(function bindJonasQual(){ const panel=$('#jqPanel'), scrim=$('#jqScrim'), close=$('#jqClose'); if(!panel||!scrim) return;
  if(close) close.addEventListener('click',()=>closeJonasQual());
  scrim.addEventListener('click',()=>closeJonasQual());
  addEventListener('keydown',e=>{ if(typeof jqPickOpen!=='undefined'&&jqPickOpen){ const ov=$('#jqPick');
      if(e.key==='Escape'){ e.preventDefault(); closeJonasPicker(); return; }
      if(e.key==='Tab' && ov){ const f=[...ov.querySelectorAll('button,input,[tabindex]:not([tabindex="-1"])')].filter(x=>!x.disabled && x.offsetParent!==null);
        if(!f.length) return; const first=f[0], last=f[f.length-1];
        if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
        else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); } }
      return; }
    if(!jqOpen) return; if(e.key==='Escape'){ e.preventDefault(); closeJonasQual(); return; }
    if(e.key==='Tab'){ const f=[...panel.querySelectorAll('button,input,[tabindex]:not([tabindex="-1"])')].filter(x=>!x.disabled && x.offsetParent!==null);
      if(!f.length) return; const first=f[0], last=f[f.length-1];
      if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); } }
  });
  let x0=null,y0=0,dx=0,horiz=null,t0=0;
  panel.addEventListener('touchstart',e=>{ if(e.touches.length!==1) return; x0=e.touches[0].clientX; y0=e.touches[0].clientY; dx=0; horiz=null; t0=Date.now(); },{passive:true});
  panel.addEventListener('touchmove',e=>{ if(x0===null) return; const mx=e.touches[0].clientX-x0, my=e.touches[0].clientY-y0;
    if(horiz===null && (Math.abs(mx)>8||Math.abs(my)>8)) horiz=Math.abs(mx)>Math.abs(my);
    if(!horiz) return; dx=Math.max(0,mx); panel.classList.add('dragging'); panel.style.transform='translateX('+dx+'px)';
    scrim.style.opacity=String(Math.max(0,1-dx/panel.offsetWidth)); },{passive:true});
  panel.addEventListener('touchend',()=>{ if(x0===null) return; const fast=dx>40 && (Date.now()-t0)<250;
    panel.classList.remove('dragging'); panel.style.transform=''; scrim.style.opacity='';
    if(horiz && (dx>panel.offsetWidth*0.3 || fast)) closeJonasQual(); x0=null; });
  const px=$('#jqPickX'); if(px) px.addEventListener('click',()=>closeJonasPicker());
})();


/* ================= Easy giveaways (v59 +giveaways: hs:easyGives local; definitions sync privately as gwa:<id>, qualifiers gwq:<id>:<qid>, winners gww:<id>:<wid>; never in any repo/_site file. Not gw: — that prefix is scrubbed as old device-local winner keys.) ================= */
var EG_KEY='hs:easyGives';
var egOpen=false, egView={page:'list'}, egReveal={};
function egStation(){ try{ return (typeof HS_ST!=='undefined'&&HS_ST&&HS_ST.id)||'z93'; }catch(e){ return 'z93'; } }
function egEmpty(){ return {v:1, items:{}}; }
function egLoad(){ var o=null; try{ o=JSON.parse(LS.getItem(EG_KEY)); }catch(e){ o=null; } var b=egEmpty(); if(!o||typeof o!=='object') return b;
  var items=(o.items&&typeof o.items==='object')?o.items:{}; for(var id in items){ var g=items[id]; if(!g||typeof g!=='object') continue; b.items[id]=egNorm(id,g); }
  return b; }
function egNorm(id,g){ var q={}, w={}; if(g.q&&typeof g.q==='object') for(var k in g.q){ if(g.q[k]&&typeof g.q[k]==='object') q[k]=egQual(k,g.q[k]); }
  if(g.w&&typeof g.w==='object') for(var k2 in g.w){ if(g.w[k2]&&typeof g.w[k2]==='object') w[k2]=egWin(k2,g.w[k2]); }
  var prizes=parseInt(g.prizes,10); if(!Number.isFinite(prizes)||prizes<1) prizes=1;
  return {id:id, station:String(g.station||egStation()), name:String(g.name||''), prize:String(g.prize||''), how:String(g.how||''), start:String(g.start||'').trim(), end:String(g.end||'').trim(), notes:String(g.notes||''), prizes:prizes, q:q, w:w, t:+g.t||0}; }
function egQual(id,r){ return {id:id, name:String(r.name||r.n||''), town:String(r.town||''), phone:String(r.phone||r.p||r.tel||''), note:String(r.note||r.x||''), at:r.at||null, t:+r.t||0, host:String(r.host||''), hostId:String(r.hostId||'')}; }
function egWin(id,r){ return {id:id, name:String(r.name||r.n||''), town:String(r.town||''), phone:String(r.phone||r.p||r.tel||''), at:r.at||null, t:+r.t||0, locked:r.locked!==false, qid:String(r.qid||'')}; }
function egSaveQuiet(o){ try{ LS.setItem(EG_KEY, JSON.stringify(o||egLoad())); }catch(e){} }
function egSave(o){ egSaveQuiet(o); if(window.__hsSyncSoon) window.__hsSyncSoon(); }
function egYmd(s){ s=String(s||'').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(s)?s:''; }
function egIsArchived(g){ var end=egYmd(g&&g.end); if(!end) return false; var today=(typeof etParts==='function'&&etParts().date)||''; return !!(today && today>end); }
function egMine(data){ data=data||egLoad(); var st=egStation(), out=[]; for(var id in data.items){ var g=data.items[id]; if(g&&g.station===st) out.push(g); } out.sort(function(a,b){ return (b.t||0)-(a.t||0); }); return out; }
function egGet(id){ return (egLoad().items||{})[id]||null; }
function egHostNow(){ var id=''; try{ id=(typeof viewProfile==='function'&&viewProfile())||((typeof currentShift==='function'&&currentShift())||{}).id||''; }catch(e){}
  var name=''; try{ if(typeof showTabLabel==='function') name=showTabLabel(id)||''; }catch(e){}
  var map={truce:'AJ', courtney:'Courtney', callie:'Cali', studio:'Studio'};
  if(!name || /^(truce|callie)$/i.test(name)) name=map[id]||name||'';
  return {hostId:id, host:name}; }
function egMaskPhone(p){ var d=String(p||'').replace(/\D/g,''); if(!d) return ''; return '···'+d.slice(-4); }
function egFmtWhen(iso){ if(!iso) return ''; try{ if(typeof jqFmtTs==='function') return jqFmtTs(iso); if(typeof fmtStamp==='function') return fmtStamp(iso); if(typeof fmtTime==='function') return fmtTime(iso); }catch(e){} return iso; }
function egSyncSnap(m){ var data=egLoad();
  for(var id in data.items){ var g=data.items[id]; if(!g) continue;
    m['gwa:'+id]={name:g.name, prize:g.prize, how:g.how, start:g.start||'', end:g.end||'', notes:g.notes||'', prizes:g.prizes||1, station:g.station, t:g.t||0};
    for(var qid in (g.q||{})){ var r=g.q[qid]; if(!r) continue; m['gwq:'+id+':'+qid]={name:r.name, town:r.town, phone:r.phone, note:r.note, at:r.at, t:r.t, host:r.host, hostId:r.hostId}; }
    for(var wid in (g.w||{})){ var w=g.w[wid]; if(!w) continue; m['gww:'+id+':'+wid]={name:w.name, town:w.town, phone:w.phone, at:w.at, t:w.t, locked:!!w.locked, qid:w.qid||''}; } } }
function egSyncApply(kind, rest, val, del){ var data=egLoad();
  if(kind==='gwa'){ if(del || !val || val==='~' || typeof val!=='object'){ delete data.items[rest]; } else { var cur=data.items[rest]||{id:rest, q:{}, w:{}}; data.items[rest]=egNorm(rest, Object.assign({}, cur, val, {q:cur.q||{}, w:cur.w||{}})); } }
  else if(kind==='gwq'){ var p=String(rest||'').split(':'), id=p[0], qid=p.slice(1).join(':'); if(!id) return; data.items[id]=data.items[id]||egNorm(id,{}); if(del || !val || val==='~' || typeof val!=='object') delete data.items[id].q[qid]; else data.items[id].q[qid]=egQual(qid,val); }
  else if(kind==='gww'){ var p2=String(rest||'').split(':'), id2=p2[0], wid=p2.slice(1).join(':'); if(!id2) return; data.items[id2]=data.items[id2]||egNorm(id2,{}); if(del || !val || val==='~' || typeof val!=='object') delete data.items[id2].w[wid]; else data.items[id2].w[wid]=egWin(wid,val); }
  egSaveQuiet(data); if(egOpen && typeof renderEasyGives==='function') renderEasyGives(); }
function egNewId(){ return Date.now().toString(36)+(typeof uid==='function'?uid():Math.random().toString(36).slice(2,7)); }
function egUpsert(fields, id){ var data=egLoad(); id=id||egNewId(); var cur=data.items[id]||{id:id, q:{}, w:{}, t:Date.now(), station:egStation()};
  var name=String(fields.name||'').trim(); if(!name){ if(typeof toast==='function') toast('Add a name first'); return null; }
  var prizes=parseInt(fields.prizes,10); if(!Number.isFinite(prizes)||prizes<1) prizes=1;
  data.items[id]=egNorm(id, Object.assign({}, cur, {name:name, prize:String(fields.prize||'').trim(), how:String(fields.how||'').trim(), start:egYmd(fields.start), end:egYmd(fields.end), notes:String(fields.notes||'').trim(), prizes:prizes, station:cur.station||egStation(), t:Date.now(), q:cur.q, w:cur.w}));
  egSave(data); return id; }
function egDelete(id){ var g=egGet(id); if(!g) return; if(!confirm('Delete '+(g.name||'this giveaway')+' and its qualifiers?')) return;
  var data=egLoad(); delete data.items[id]; egSave(data); egView={page:'list'}; renderEasyGives(); }
function egAddQual(id, fields){ var data=egLoad(); var g=data.items[id]; if(!g) return null;
  var name=String(fields.name||'').trim(), town=String(fields.town||'').trim(), phone=String(fields.phone||'').trim(), note=String(fields.note||'').trim();
  if(!name && !phone){ if(typeof toast==='function') toast('Add a name or phone first'); return null; }
  var host=egHostNow(); var qid=fields.id||egNewId();
  if(fields.id && g.q[fields.id]){ var prev=g.q[fields.id]; g.q[qid]=egQual(qid,{name:name, town:town, phone:phone, note:note, at:prev.at, t:Date.now(), host:prev.host, hostId:prev.hostId}); }
  else { g.q[qid]=egQual(qid,{name:name, town:town, phone:phone, note:note, at:new Date().toISOString(), t:Date.now(), host:host.host, hostId:host.hostId}); }
  g.t=Date.now(); egSave(data); return qid; }
function egDelQual(id, qid){ var data=egLoad(); var g=data.items[id]; if(!g||!g.q[qid]) return; var n=g.q[qid].name||'this qualifier'; if(!confirm('Delete '+n+'?')) return; delete g.q[qid]; g.t=Date.now(); egSave(data); renderEasyGives(); }
function egLockedList(g){ var out=[]; for(var id in (g.w||{})){ var w=g.w[id]; if(w&&w.locked) out.push(w); } out.sort(function(a,b){return (a.t||0)-(b.t||0);}); return out; }
function egPool(id){ var g=egGet(id); if(!g) return []; var recs=[];
  for(var qid in (g.q||{})){ var r=g.q[qid]; if(!r) continue; var raw=String(r.name||'').trim(); if(!raw && !String(r.phone||'').trim()) continue; if(typeof jqIsNoWinner==='function' && jqIsNoWinner(raw)) continue;
    var parts=(typeof jqSplitTown==='function'&&raw)?jqSplitTown(raw):{name:raw, town:''}; recs.push({name:parts.name||raw||'(no name)', display:raw||(r.town?('Qualifier · '+r.town):'Qualifier'), town:r.town||parts.town||'', phone:r.phone||'', qid:qid}); }
  var first=[], seen={};
  for(var i=0;i<recs.length;i++){ var r2=recs[i], key=(typeof jqNormName==='function'?jqNormName(r2.name):r2.name.toLowerCase())+'|'+(String(r2.phone||'').replace(/\D/g,'')); if(seen[key]) continue; seen[key]=1; first.push(r2); }
  var locked=egLockedList(g);
  return first.filter(function(r){ if(!r.phone && first.some(function(o){ return o!==r && (typeof jqNormName==='function'?jqNormName(o.name)===jqNormName(r.name):o.name===r.name) && String(o.phone||'').replace(/\D/g,''); })) return false;
    return !locked.some(function(w){ var sameName=(typeof jqNormName==='function'?jqNormName(w.name)===jqNormName(r.name):w.name===r.name); var wd=String(w.phone||'').replace(/\D/g,''), rd=String(r.phone||'').replace(/\D/g,''); return sameName && ((wd && rd && wd===rd) || w.qid===r.qid); }); }); }
function egLockWinner(id, winner){ var data=egLoad(); var g=data.items[id]; if(!g||!winner) return;
  var need=g.prizes||1; if(egLockedList(g).length>=need){ if(typeof toast==='function') toast('All winners are already locked'); return; }
  var wid=egNewId(); g.w[wid]=egWin(wid,{name:winner.name||winner.display||'', town:winner.town||'', phone:winner.phone||'', at:new Date().toISOString(), t:Date.now(), locked:true, qid:winner.qid||''});
  g.t=Date.now(); egSave(data); if(typeof toast==='function') toast('Winner locked'); }
function egUnlockWinner(id, wid){ var w=(egGet(id)||{w:{}}).w[wid]; if(!w) return; if(!confirm('Unlock '+(w.name||'this winner')+'? You can pick again after that.')) return;
  var data=egLoad(); if(!data.items[id]||!data.items[id].w[wid]) return; delete data.items[id].w[wid]; data.items[id].t=Date.now(); egSave(data); renderEasyGives(); }
function egOpenPicker(id, redraw){ var g=egGet(id); if(!g) return;
  if(!redraw && egLockedList(g).length>=(g.prizes||1)){ if(typeof toast==='function') toast('Unlock a winner first to pick again'); return; }
  var pool=egPool(id); if(!pool.length){ if(typeof toast==='function') toast('No qualifiers to pick from yet'); return; }
  hsOpenPicker({pool:pool, title:g.name||'Giveaway',
    onLand:function(){},
    acts:function(winner){ return [
      h('button',{type:'button', id:'egLockBtn', style:'background:var(--accent);color:#111;border-color:var(--accent)', on:{click:function(){ tapHaptic(); egLockWinner(id, winner); closeJonasPicker(); if(egOpen){ egView={page:'detail', id:id}; renderEasyGives(); } }}}, 'Lock in winner'),
      h('button',{type:'button', on:{click:function(){ tapHaptic(); egOpenPicker(id, true); }}}, 'Redraw'),
      h('button',{type:'button', on:{click:function(){ closeJonasPicker(); }}}, 'Close')
    ]; },
    onClose:function(){ if(egOpen){ var b=document.getElementById('egPickBtn'); if(b&&b.focus) b.focus({preventScroll:true}); } }
  }); }
function openEasyGives(view){ var m=document.getElementById('egModal'); if(!m) return; egOpen=true; egView=view||{page:'list'}; renderEasyGives(); m.classList.add('on'); }
function closeEasyGives(){ var m=document.getElementById('egModal'); if(m) m.classList.remove('on'); egOpen=false; egReveal={}; }
function egWinLine(w){ return '🔒 Winner: '+(w.name||'(no name)')+(w.town?' ('+w.town+')':'')+(w.at?' · '+egFmtWhen(w.at):''); }
function renderEasyGives(){ var body=document.getElementById('egBody'); if(!body) return; body.innerHTML='';
  if(egView.page==='form') return egRenderForm(body, egView.id);
  if(egView.page==='detail') return egRenderDetail(body, egView.id);
  egRenderList(body); }
function egRenderList(body){
  var all=egMine(), active=all.filter(function(g){return !egIsArchived(g);}), arch=all.filter(egIsArchived);
  body.append(h('p',{className:'hint'}, 'Log random contests, then pick and lock a winner. Each station only sees its own. Names and phones stay in this app and your synced devices — never published.'));
  body.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:function(){ tapHaptic(); egView={page:'form'}; renderEasyGives(); }}}, '➕ Add a giveaway')));
  if(!active.length) body.append(h('p',{className:'hint'}, 'No active giveaways yet.'));
  active.forEach(function(g){ body.append(egCard(g,false)); });
  if(arch.length){ var box=h('details',{className:'ed', id:'egArch'}, h('summary',{style:'font-weight:900;min-height:44px'}, 'Archived ('+arch.length+')'));
    arch.forEach(function(g){ box.append(egCard(g,true)); }); body.append(box); } }
function egCard(g, archived){
  var nq=Object.keys(g.q||{}).length, locked=egLockedList(g);
  var card=h('div',{className:'ed egcard', 'data-eg':g.id});
  card.append(h('div',{style:'font-weight:900;font-size:1.05em'}, (g.name||'Giveaway')+(archived?' · archived':'')));
  if(g.prize) card.append(h('div',{className:'hint'}, 'Prize: '+g.prize));
  if(g.how) card.append(h('div',{className:'hint'}, 'Qualify: '+g.how));
  var dates=[g.start?('Starts '+g.start):'', g.end?('Ends '+g.end):''].filter(Boolean).join(' · ');
  if(dates) card.append(h('div',{className:'hint'}, dates));
  card.append(h('div',{className:'hint'}, nq+' qualifier'+(nq===1?'':'s')+(g.prizes>1?' · '+g.prizes+' winners':'')));
  locked.forEach(function(w){ card.append(h('div',{className:'egwin'}, egWinLine(w))); });
  var actions=[];
  actions.push(h('button',{type:'button', on:{click:function(){ tapHaptic(); egView={page:'detail', id:g.id}; renderEasyGives(); }}}, 'Qualifiers'));
  if(!archived && locked.length<(g.prizes||1)) actions.push(h('button',{type:'button', on:{click:function(){ tapHaptic(); egView={page:'detail', id:g.id}; renderEasyGives(); egOpenPicker(g.id); }}}, '🎰 Pick the winner'));
  actions.push(h('button',{type:'button', on:{click:function(){ tapHaptic(); egView={page:'form', id:g.id}; renderEasyGives(); }}}, 'Edit'));
  if(archived) actions.push(h('button',{type:'button', on:{click:function(){ tapHaptic(); var d=egLoad(); if(d.items[g.id]){ d.items[g.id].end=''; d.items[g.id].t=Date.now(); egSave(d); renderEasyGives(); } }}}, 'Unarchive'));
  actions.push(h('button',{type:'button', className:'danger', on:{click:function(){ tapHaptic(); egDelete(g.id); }}}, 'Delete'));
  card.append(h('div',{className:'rowb'}, ...actions));
  return card; }
function egRenderForm(body, id){
  var g=id?egGet(id):null;
  body.append(h('h3',{}, g?'Edit giveaway':'New giveaway'));
  var name=h('input',{type:'text', id:'egName', value:g?g.name:'', placeholder:'Name', autocomplete:'off', spellcheck:false});
  var prize=h('input',{type:'text', id:'egPrize', value:g?g.prize:'', placeholder:'Prize', autocomplete:'off'});
  var how=h('input',{type:'text', id:'egHow', value:g?g.how:'', placeholder:'Keyword, caller number, or other rules', autocomplete:'off'});
  var start=h('input',{type:'date', id:'egStart', value:g?g.start:''});
  var end=h('input',{type:'date', id:'egEnd', value:g?g.end:''});
  var prizes=h('input',{type:'number', id:'egPrizes', value:String(g?g.prizes:1), min:'1', step:'1'});
  var notes=h('textarea',{id:'egNotes', rows:3, placeholder:'Optional notes'}, g?g.notes:'');
  if(g&&g.notes) notes.value=g.notes;
  var save=function(){ var nid=egUpsert({name:name.value, prize:prize.value, how:how.value, start:start.value, end:end.value, prizes:prizes.value, notes:notes.value}, g?g.id:null); if(nid){ if(typeof toast==='function') toast(g?'Updated':'Giveaway saved'); egView={page:'detail', id:nid}; renderEasyGives(); } };
  body.append(h('div',{className:'ed'},
    h('label',{for:'egName'},'Name'), name, h('label',{for:'egPrize'},'Prize'), prize,
    h('label',{for:'egHow'},'How to qualify'), how,
    h('label',{for:'egStart'},'Start date (optional)'), start, h('label',{for:'egEnd'},'End date (optional — archives the day after, ET)'), end,
    h('label',{for:'egPrizes'},'How many winners'), prizes, h('label',{for:'egNotes'},'Notes'), notes,
    h('div',{className:'rowb'}, h('button',{type:'button', on:{click:function(){ tapHaptic(); save(); }}}, g?'Save changes':'Save giveaway'),
      h('button',{type:'button', on:{click:function(){ egView=g?{page:'detail', id:g.id}:{page:'list'}; renderEasyGives(); }}}, 'Cancel'))));
  setTimeout(function(){ if(name.focus) name.focus({preventScroll:true}); }, 40); }
function egRenderDetail(body, id){
  var g=egGet(id); if(!g){ egView={page:'list'}; return egRenderList(body); }
  body.append(h('div',{className:'rowb'}, h('button',{type:'button', on:{click:function(){ egView={page:'list'}; renderEasyGives(); }}}, '← All giveaways')));
  body.append(egCard(g, egIsArchived(g)));
  var locked=egLockedList(g);
  if(locked.length){ var box=h('div',{className:'ed', id:'egWins'}); box.append(h('div',{style:'font-weight:900'}, 'Locked winners'));
    locked.forEach(function(w){ box.append(h('div',{className:'egwin', style:'display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--line);padding:8px 0'},
      h('div',{style:'flex:1;min-width:0'}, egWinLine(w)),
      h('button',{type:'button', on:{click:function(){ tapHaptic(); egUnlockWinner(id, w.id); }}}, 'Unlock'))); });
    body.append(box); }
  if(!egIsArchived(g) && locked.length<(g.prizes||1)) body.append(h('div',{className:'rowb'}, h('button',{type:'button', id:'egPickBtn', on:{click:function(){ tapHaptic(); egOpenPicker(id); }}}, locked.length?'🎰 Pick another winner':'🎰 Pick the winner')));
  var nq=Object.keys(g.q||{}).length;
  body.append(h('h3',{}, 'Qualifiers · '+nq));
  var qn=h('input',{type:'text', id:'egQName', placeholder:'Name', autocomplete:'off', autocorrect:'off', spellcheck:false, 'aria-label':'Qualifier name'});
  var qt=h('input',{type:'text', id:'egQTown', placeholder:'Town', autocomplete:'off', spellcheck:false, 'aria-label':'Town'});
  var qp=h('input',{type:'tel', id:'egQPhone', placeholder:'Phone', autocomplete:'off', inputmode:'tel', spellcheck:false, 'aria-label':'Phone'});
  var qx=h('input',{type:'text', id:'egQNote', placeholder:'Note (optional)', autocomplete:'off', 'aria-label':'Note'});
  var add=function(){ if(egAddQual(id,{name:qn.value, town:qt.value, phone:qp.value, note:qx.value})){ if(typeof toast==='function') toast('Saved ✓'); renderEasyGives(); var n2=document.getElementById('egQName'); if(n2) n2.focus(); } };
  [qn,qt,qp,qx].forEach(function(el){ el.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); add(); } }); });
  body.append(h('div',{className:'ed', id:'egQForm'}, h('div',{style:'font-weight:800;margin:0 0 6px'}, 'Quick add'),
    h('label',{for:'egQName'},'Name'), qn, h('label',{for:'egQTown'},'Town'), qt, h('label',{for:'egQPhone'},'Phone'), qp, h('label',{for:'egQNote'},'Note'), qx,
    h('div',{className:'rowb'}, h('button',{type:'button', on:{click:function(){ tapHaptic(); add(); }}}, 'Save qualifier'))));
  var list=Object.keys(g.q||{}).map(function(k){return g.q[k];}).sort(function(a,b){return (b.t||0)-(a.t||0);});
  if(!list.length) body.append(h('p',{className:'hint'}, 'No qualifiers yet.'));
  list.forEach(function(r){
    var key=id+':'+r.id, revealed=!!egReveal[key], phoneTxt=r.phone?(revealed?r.phone:egMaskPhone(r.phone)):'';
    var phoneEl=r.phone?h('button',{type:'button', className:'egmask', title:revealed?'Hide phone':'Show phone', on:{click:function(){ egReveal[key]=!egReveal[key]; renderEasyGives(); }}}, phoneTxt):null;
    var meta=[r.town||'', r.host?('Logged by '+r.host):'', r.at?egFmtWhen(r.at):''].filter(Boolean).join(' · ');
    body.append(h('div',{className:'egrow', style:'display:flex;gap:8px;align-items:flex-start;border-top:1px solid var(--line);padding:8px 0'},
      h('div',{style:'flex:1;min-width:0'}, h('div',{style:'font-weight:800'}, r.name||'(no name)'), phoneEl, meta?h('div',{className:'hint'}, meta):null, r.note?h('div',{className:'hint'}, r.note):null),
      h('button',{type:'button', 'aria-label':'Edit', on:{click:function(){ qn.value=r.name||''; qt.value=r.town||''; qp.value=r.phone||''; qx.value=r.note||'';
        var saveEdit=function(){ if(egAddQual(id,{id:r.id, name:qn.value, town:qt.value, phone:qp.value, note:qx.value})){ if(typeof toast==='function') toast('Updated'); renderEasyGives(); } };
        var btn=document.querySelector('#egQForm button'); if(btn){ btn.textContent='Save changes'; btn.onclick=function(){ tapHaptic(); saveEdit(); }; } if(qn.focus) qn.focus(); }}}, '✎'),
      h('button',{type:'button', className:'danger', 'aria-label':'Delete', on:{click:function(){ tapHaptic(); egDelQual(id, r.id); }}}, '🗑')));
  }); }
(function bindEasyGives(){ var b=document.getElementById('egOpenBtn'); if(b) b.addEventListener('click', function(){ closeDrawer(false,true); openEasyGives(); });
  var c=document.getElementById('egClose'); if(c) c.addEventListener('click', closeEasyGives);
  var m=document.getElementById('egModal'); if(m) m.addEventListener('click', function(e){ if(e.target.id==='egModal') closeEasyGives(); });
  addEventListener('keydown', function(e){ if(!egOpen || e.key!=='Escape') return; if((typeof jqPickOpen!=='undefined'&&jqPickOpen)||(typeof hsPickOpen!=='undefined'&&hsPickOpen)) return; e.preventDefault(); closeEasyGives(); });
})();

/* ================= Show Wrap: "✓ Read on air" ticks per show date (synced) ================= */
var air=lsGet('hs:air', {});
function airDay(){ return (air||{})[currentShiftBucket()]||{}; }
function airSave(){ air=pruneByDate(air, 14); lsSet('hs:air', air); if(window.__nl) __nl.changed(); }
function airFindBucket(key, p=etParts()){
  const prefer=currentShiftBucket(p);
  if(air[prefer] && air[prefer][key]) return prefer;
  for(const k of Object.keys(air||{})){ if(parseBucketDate(k).date===p.date && air[k] && air[k][key]) return k; }
  return prefer;
}
function airEntryFor(key){ if(/^clip:/.test(key)){ const a=airTodayEntry(audioFamily(key.slice(5)).ids); return a?a.e:null; } return airDay()[key]; }
function airSet(key, on, title, sec, quiet, body, itemId){
  if(/^clip:/.test(key)){
    const id=key.slice(5), f=audioFamily(id);
    if(on){ audioWrapOnce(f, key, body); f.ids.forEach(i=>{ if(!cst(i).u) setClip(i,{u:Date.now()}); }); airSave(); try{ if(typeof ajNoteAdd==='function') ajNoteAdd('played', title||id, id, 'clips'); }catch(e){} }
    else audioReset(id);
    document.querySelectorAll('[data-air^="clip:"]').forEach(airPaint);
    rerender();
    return; }
  return airSetRaw(key, on, title, sec, quiet, body, itemId); }
function airSetRaw(key, on, title, sec, quiet, body, itemId){ const d=on?currentShiftBucket():airFindBucket(key); air[d]=air[d]||{};
  if(on){ const sh=currentShift(); if(!air[d][key]){ air[d][key]={t:new Date().toISOString(), title:String(title||'').slice(0,240), sec:sec||'', sh:sh&&sh.id}; const sm=summarize(body); if(sm) air[d][key].body=sm; if(itemId) air[d][key].itemId=String(itemId); try{ if(typeof ajNoteAdd==='function' && String(key).indexOf('rd:')!==0) ajNoteAdd('aired', title, itemId||key, sec); }catch(e){} } }
  else delete air[d][key];
  airSave(); document.querySelectorAll('[data-air="'+CSS.escape(key)+'"]').forEach(airPaint);
  if(state.tab==='wrap' && !quiet) rerender(); }
function airAuto(key, title, sec, body){ if(!airDay()[key]) airSet(key, true, title, sec, true, body); }
function airPaint(b){ const e=airEntryFor(b.dataset.air); b.classList.toggle('on', !!e); b.setAttribute('aria-pressed', String(!!e));
  b.querySelector('.ab').textContent=e?'✓':''; b.querySelector('.at').textContent=e?(b.dataset.small?'Aired '+fmtTime(e.t):'Read on air · '+fmtTime(e.t)):(b.dataset.small?'On air':'Read on air'); }
function airBtn(key, title, sec, small, body){
  const b=h('button',{className:'airbtn'+(small?' sm':''), type:'button', title:'Mark as read on air (Show Wrap)'}, h('span',{className:'ab','aria-hidden':'true'}), h('span',{className:'at'}));
  b.dataset.air=key; if(small) b.dataset.small='1'; airPaint(b);
  b.onclick=e=>{ e.stopPropagation(); e.preventDefault(); tapHaptic(); const was=!!airEntryFor(key);
    const keep=b.closest('[data-keep-id]'); const itemId=keep && keep.getAttribute('data-keep-id');
    airSet(key, !was, title, sec, true, body, itemId);
    if(!was) toast('On air ✓ '+String(title).slice(0,48), ()=>airSet(key,false,title,sec,true,null,itemId)); };
  return b; }
function openerTab(){ const l=sectionList().filter(x=>!['news','wrap','liners','clips','flash','saved'].includes(x.key)); return l.length?l[0].key:(sectionList().some(x=>x.key==='flash')?'flash':null); }
function openerDraftRead(){
  const all=lsGet('hs:openerDraft',{})||{};
  const pid=(typeof profileId==='function'&&profileId())||'truce';
  const rec=all.byProfile ? (all[pid]||{}) : ((all.date && !all.truce)?all:(all[pid]||all));
  return (rec && rec.date===(typeof etParts==='function'?etParts().date:''))?rec:{};
}
function openerDraftWrite(text){
  const pid=(typeof profileId==='function'&&profileId())||'truce';
  const all=lsGet('hs:openerDraft',{})||{};
  const next={byProfile:true};
  if(all.byProfile){ Object.keys(all).forEach(k=>{ if(k!=='byProfile' && k!=='date' && k!=='text') next[k]=all[k]; }); }
  else if(all.date||all.text){ next.truce={date:all.date, text:all.text}; }
  next[pid]={date:(typeof etParts==='function'?etParts().date:''), text};
  lsSet('hs:openerDraft', next);
}
function openerCard(){ const e=airDay().opener; const dr=openerDraftRead();
  const txt=e?e.title:(dr.date===etParts().date?dr.text:'');
  const inp=h('input',{type:'text', className:'opin', placeholder:'What did you open with?', value:txt==='Opener'?'':txt, 'aria-label':'Opener'});
  inp.addEventListener('input',()=>{ openerDraftWrite(inp.value); const cur=airDay().opener; if(cur){ cur.title=inp.value.trim()||'Opener'; airSave(); } });
  const b=h('button',{className:'airbtn opb'+(e?' on':''), type:'button'}, h('span',{className:'ab'}, e?'✓':''), h('span',{className:'at'}, e?'Opener done · '+fmtTime(e.t):'Opener done'));
  b.onclick=()=>{ tapHaptic(); const on=!airDay().opener; airSet('opener', on, inp.value.trim()||'Opener', 'opener', true); const c=b.closest('.opener'); if(c) c.replaceWith(openerCard()); };
  return h('div',{className:'opener'}, h('div',{className:'oplab'}, '🎤 Opener · starts the Show Wrap'), h('div',{className:'oprow'}, inp, b)); }
const AIR_SEC={reads:'Read', liners:'Liner', clips:'Clip', news:'News', days:'Day of note', thisday:'This day', opener:'Opener'};
function airSecLabel(sec){ if(AIR_SEC[sec]) return AIR_SEC[sec]; if(/^cdf:/.test(sec)) return 'Record'; if(/^cdh:/.test(sec)) return 'Headline'; const it=sectionList().find(x=>x.key===sec); return it?String(it.v.title||sec).replace(/^[^\w]+/,''):sec; }
function wrapIsGiveawayRead(key){ if(!/^rd:/.test(key||'')) return false; const sp=typeof spById==='function'?spById(String(key).slice(3)):null; return !!(sp && sp.giveaway); }
function wrapIsDailyAd(key){ return /^rd:/.test(key||'') && !wrapIsGiveawayRead(key); }
function wrapSponsorName(sp){ if(sp && sp.wrapName) return String(sp.wrapName).trim(); const n=String((sp&&(sp.name||sp.short))||'').trim(); const m=n.match(/^(.*?)\s*\(([^)]+)\)\s*$/); if(m && m[2].length>4 && m[2].split(/\s+/).length>=2) return m[2].trim(); return n; }
function wrapSponsorNames(){ const names=[], seen=new Set(); const add=n=>{ n=String(n||'').trim(); if(!n) return; const k=n.toLowerCase(); if(seen.has(k)) return; seen.add(k); names.push(n); };
  const promo=new Set(['st-teacher-of-month','st-dance-party','st-secret-santa','st-precision-furnace','st-cherry-t-ball-drop','st-turtle-creek-nye']);
  if(typeof activeSponsors==='function') for(const sp of activeSponsors()) add(wrapSponsorName(sp));
  if(typeof liveStationReads==='function') for(const r of liveStationReads()){ if(promo.has(r.id)) continue; add(wrapSponsorName(typeof stAsSp==='function'?(stAsSp(r.id)||r):r)); }
  return names; }
function wrapSponsoredBy(){ const n=wrapSponsorNames(); return n.length?('Sponsored by: '+n.join(', ')): ''; }
function wrapEntryIds(e){
  const ids=new Set(); const add=x=>{ x=String(x||'').trim(); if(x) ids.add(x); };
  if(!e) return ids;
  add(e.itemId); add(e.gid);
  const k=String(e.key||'');
  if(/^(gi|it|cal):/.test(k)) add(k.slice(k.indexOf(':')+1));
  if(/^n:/.test(k)) add(k.slice(2));
  if(/^clip:/.test(k)) add('clip:'+k.slice(5));
  return ids;
}
function wrapSameItem(a,b){
  if(!a||!b) return false;
  const A=wrapEntryIds(a), B=wrapEntryIds(b);
  for(const id of A) if(B.has(id)) return true;
  const ta=normT(a.title), tb=normT(b.title);
  return !!(ta && ta===tb);
}
function wrapDedupe(list){
  const out=[];
  const rest=(list||[]).slice().sort((a,b)=>String(a.t).localeCompare(String(b.t)) || String(a.key).localeCompare(String(b.key)));
  for(const e of rest){ if(out.some(x=>wrapSameItem(x,e))) continue; out.push(e); }
  return out;
}
function wrapEntries(){ const p=etParts(); const list=[];
  for(const [bucket,items] of Object.entries(air||{})){
    const b=parseBucketDate(bucket); if(b.date!==p.date) continue;
    for(const [key,e] of Object.entries(items||{})){
      if(wrapIsDailyAd(key)) continue;   // v59l: daily ad/sponsor/promo reads stay out of the wrap
      const sid=e.sh||b.shift||shiftIdAt(e.t);
      list.push({key, ...e, bucket, sh:sid});
    }
  }
  { const seenA=new Set(); list.sort((a,b)=>String(a.t).localeCompare(String(b.t)));   // linked audio shows once in the wrap, at its first air time
    for(let i=0;i<list.length;i++){ const e=list[i]; if(!/^clip:/.test(e.key)) continue; const fam=audioFamily(e.key.slice(5)); const k=fam.key||('id:'+e.key);
      if(seenA.has(k)){ list.splice(i,1); i--; } else seenA.add(k); } }
  // v59m: only On Air adds wrap rows, once, deduped by item id. Got it never does.
  return wrapDedupe(list);
}
function wrapShiftLabel(e, p=etParts()){
  if(!e||!e.sh) return '';
  const sh=shiftById(e.sh, p);
  return sh?shiftLabel(Object.assign({},sh,{ended:false})):(shiftPossessive(e.sh)+' shift');
}
function oneLine(t){ t=String(t||'').replace(/\s+/g,' ').trim(); return t.length>90?t.slice(0,88).replace(/\s+\S*$/,'')+'…':t; }
function wrapText(){ const d=etParts().date; const L=wrapEntries();
  const lines=['🎬 Show Wrap · Morning Rush · '+fmtSheetDate(d), ''];
  const by=wrapSponsoredBy(); if(by) lines.push(by, '');
  let last='';
  for(const e of L){ const lab=e.gotit?'✓ Got it (cleared from the screen)':wrapShiftLabel(e); if(lab && lab!==last){ lines.push(lab); last=lab; }
    const rc=recapFor(e); lines.push(fmtTime(e.t)+' · '+(e.gotit?'Got it · ':'')+airSecLabel(e.sec)+' · '+oneLine(e.title)+(rc?'\n   '+rc:'')); }
  return lines.join('\n'); }
function renderWrap(view){
  const L=wrapEntries();
  const by=wrapSponsoredBy();
  view.append(h('div',{className:'catline'}, 'Recap · kept by shift all day'), h('h2',{}, '🎬 Show Wrap'));
  view.append(h('div',{className:'lnmeta'}, h('b',{}, String(L.length)), ' item'+(L.length===1?'':'s')+' read on air · '+fmtSheetDate(etParts().date)));
  const cp=h('button',{className:'wrapcopy', type:'button', on:{click:async()=>{ tapHaptic(); const t=wrapText(); let ok=false;
      try{ await navigator.clipboard.writeText(t); ok=true; }catch(e){ const ta=h('textarea',{value:t}); document.body.append(ta); ta.select(); try{ ok=document.execCommand('copy'); }catch(_){} ta.remove(); }
      toast(ok?'Show wrap copied ('+L.length+' lines)':'Copy failed: long-press the list to copy'); }}}, '📋 Copy wrap');
  if(by) view.append(h('div',{className:'wrapsponsors','data-sponsored':'1'}, by));
  view.append(cp);
  if(!airDay().opener) view.append(openerCard());
  if(!L.length){ view.append(h('p',{className:'hint'}, 'Nothing yet. Tick "✓ Read on air" on any story, read, liner or clip, or play a clip, and it lands here in the order you aired it.')); return; }
  const ol=h('ol',{className:'wraplist'});
  let lastSh='';
  for(const e of L){ const lab=e.gotit?'✓ Got it · cleared from the screen':wrapShiftLabel(e); if(lab && lab!==lastSh){ ol.append(h('li',{className:'wrapshift'}, lab)); lastSh=lab; }
    const rc=recapFor(e); ol.append(h('li',{}, h('button',{className:'wrapline', type:'button', title:'Open', on:{click:()=>airGo(e)}},
      h('span',{className:'wt'}, fmtTime(e.t)), h('span',{className:'ws'}, (e.gotit?'Got it · ':'')+airSecLabel(e.sec)), h('span',{className:'wl'}, oneLine(e.title)), rc?h('span',{className:'wr'}, rc):null),
    h('button',{className:'wrapx', type:'button', 'aria-label':'Remove from wrap', on:{click:()=>{ if(e.gotit){ b59Undo(e.gid, e.gdate); return; } const keep=e; airSet(e.key,false,null,null,false); toast('Removed from wrap', ()=>{ const b=keep.bucket||currentShiftBucket(); air[b]=air[b]||{}; air[b][keep.key]={t:keep.t,title:keep.title,sec:keep.sec,sh:keep.sh}; if(keep.body) air[b][keep.key].body=keep.body; airSave(); rerender(); }); }}}, '↩'))); }
  view.append(ol); }
function airGo(e){ const k=e.key;
  if(k.indexOf('gi:')===0){ if(e.link) window.open(e.link,'_blank','noopener'); else toast('Got it · cleared from the screen. Tap ↩ to put it back.'); return; }
  if(k==='opener'){ const t=openerTab(); if(t){ state.tab=t; renderTabs(); renderView(); if(window.__nl) __nl.asked(t); scrollTo({top:0,behavior:'smooth'}); } return; }
  if(k.startsWith('rd:')){ openRead(k.slice(3)); return; }
  if(/^c[fh]:/.test(k)){ const cid=k.split(':')[1]; const c=allCountdowns().find(x=>x.id===cid); if(!c) return; openCdNews(c);
    setTimeout(()=>{ const el=document.querySelector('#cdNewsModal [data-air="'+CSS.escape(k)+'"]'); if(el){ el.scrollIntoView({block:'center',behavior:'smooth'}); const t=el.closest('li')||el; t.classList.add('airflash'); setTimeout(()=>t.classList.remove('airflash'),1800); } }, 400); return; }
  if(k.startsWith('d:')){ const l=daysFor(todayET()); const i=l.findIndex(x=>'d:'+fnv(x.name)===k); openDay(todayET(), i); return; }
  if(k.startsWith('it:')){ const f=findItemById(k.slice(3)); if(f){ e={...e, sec:f.sec}; } }
  const tab=k.startsWith('n:')?'news':k.startsWith('clip:')?'clips':k.startsWith('ln:')?'liners':(e.sec||'');
  if(!sectionList().some(x=>x.key===tab)) return;
  state.tab=tab; LS.setItem('hs:tab',tab); renderTabs(); renderView(); if(window.__nl) __nl.asked(tab);
  setTimeout(()=>{ let el=document.querySelector('#view [data-air="'+CSS.escape(k)+'"]');
    if(!el && k.startsWith('ln:')) el=document.querySelector('#view .lnc');
    if(!el) return; const card=el.closest('.ncard'); if(card && !card.classList.contains('open')){ const hd=card.querySelector('.nhd'); if(hd) hd.click(); }
    if(k.startsWith('n:')){ const col=el.closest('.ncol'); if(col && col.id) showNewsCol(col.id.replace('ncol-',''), false); }
    el.scrollIntoView({block:'center', behavior:'smooth'}); const t=el.closest('.ncard,.clc,.lnc,.buzzcard')||el; t.classList.add('airflash'); setTimeout(()=>t.classList.remove('airflash'),1800); }, 60); }
// last half hour (9:30–10:00 ET, show days): bring the wrap up once
function wrapAutoCheck(){ const p=etParts(); if(!isShowDay(p) || p.hm<'09:30' || p.hm>='10:00') return;
  if(LS.getItem('hs:wrapAuto')===p.date) return;
  if(document.querySelector('.modal.on')) return;   // try again next tick
  if(typeof hsIsPlaying==='function' && hsIsPlaying()) return;  // don't yank the tab mid-clip; retry next tick
  LS.setItem('hs:wrapAuto', p.date);
  if(window.__nl){ toast('Last half hour. The show wrap is under More.'); return; }   // the new layout never changes the page while someone may be reading from it
  state.tab='wrap'; renderTabs(); renderView(); toast('🎬 Last half hour: Show Wrap is up'); }
setInterval(wrapAutoCheck, 30000); setTimeout(wrapAutoCheck, 6000);

/* ================= countdown news (tap a countdown chip → latest headlines for its news query) ================= */
function cdQuery(c){ if(!c) return ''; if(c.newsQuery!=null) return String(c.newsQuery).trim(); return c.id==='gta6' ? 'GTA 6' : ''; }
var cdNewsCur=null, cdNewsBusy=false;
function gnewsUrl(q){ return 'https://news.google.com/rss/search?q='+encodeURIComponent('"'+q+'" when:7d')+'&hl=en-US&gl=US&ceid=US:en'; }
function splitSrc(t){ const i=t.lastIndexOf(' - '); return i>10 ? {title:t.slice(0,i).trim(), src:t.slice(i+3).trim()} : {title:t, src:''}; }
async function fetchQueryNews(q){
  const g=gnewsUrl(q); const tm=(ms)=>{ const c=new AbortController(); setTimeout(()=>c.abort(),ms); return c.signal; };
  // 0) v59u-ownbackend: the station's own backend, when live
  if(HS_API){ try{ const r=await fetch(HS_API+'/feed?url='+encodeURIComponent(g),{signal:tm(12000), cache:'no-store'}); if(r.ok){ const x=new DOMParser().parseFromString(await r.text(),'text/xml');
    const items=[...x.querySelectorAll('item')].map(it=>{ const v=n=>(it.querySelector(n)||{}).textContent||''; const s=(it.querySelector('source')||{}).textContent||''; const st=splitSrc(v('title')); return {title:st.title, src:s||st.src, link:v('link').trim(), at:Date.parse(v('pubDate'))||0}; });
    if(items.length) return {via:'Google News', items}; } }catch(e){} }
  // 1) rss2json (CORS-enabled JSON wrapper around the Google News RSS search)
  try{ const r=await fetch('https://api.rss2json.com/v1/api.json?rss_url='+encodeURIComponent(g),{signal:tm(12000), cache:'no-store'});
    const j=await r.json(); if(j && j.status==='ok' && Array.isArray(j.items) && j.items.length)
      return {via:'Google News', items:j.items.map(i=>({...splitSrc(String(i.title||'')), link:i.link, at:Date.parse(String(i.pubDate||'').replace(' ','T')+'Z')||0}))}; }catch(e){}
  // 2) fallback: allorigins JSON wrapper, parse the RSS here
  const r=await fetch('https://api.allorigins.win/get?url='+encodeURIComponent(g),{signal:tm(15000), cache:'no-store'}); const j=await r.json();
  const x=new DOMParser().parseFromString(j.contents||'','text/xml');
  const items=[...x.querySelectorAll('item')].map(it=>{ const v=n=>(it.querySelector(n)||{}).textContent||''; const s=(it.querySelector('source')||{}).textContent||'';
    const st=splitSrc(v('title')); return {title:st.title, src:s||st.src, link:v('link').trim(), at:Date.parse(v('pubDate'))||0}; });
  if(!items.length) throw new Error('empty'); return {via:'Google News', items}; }
async function loadCdNews(force){ const c=cdNewsCur; if(!c) return; const q=cdQuery(c); const k='hs:cdNews:'+q.toLowerCase();
  let cached=lsGet(k,null); if(cached && !force && Date.now()-cached.at<10*60000){ renderCdNews(cached); return; }
  renderCdNews(cached, true); if(cdNewsBusy) return; cdNewsBusy=true;
  try{ const r=await fetchQueryNews(q); const seen=new Set();
    const items=r.items.filter(i=>i.title && /^https?:/.test(i.link||'')).sort((a,b)=>b.at-a.at).filter(i=>!/\bgta[ -]?(v|5|five)\b|grand theft auto (v|5)\b/i.test(i.title)).filter(i=>{ const kk=newsKey(i.title); if(seen.has(kk)) return false; seen.add(kk); return true; }).slice(0,10);
    cached={at:Date.now(), q, via:r.via, items}; try{ LS.setItem(k, JSON.stringify(cached)); }catch(e){} cdNewsBusy=false; if(cdNewsCur===c) renderCdNews(cached); }
  catch(e){ cdNewsBusy=false; if(cdNewsCur===c) renderCdNews(cached, false, true); } }
function renderCdNews(d, loading, failed){ const c=cdNewsCur; if(!c) return; const q=cdQuery(c);
  $('#cdNewsTitle').textContent=(c.emoji?c.emoji+' ':'')+c.name+' · latest news';
  const fx=$('#cdFacts'); fx.innerHTML=''; const facts=(c.facts||[]).filter(f=>f && f.text);
  if(facts.length){ const ul=h('ul',{});
    for(const f of facts) ul.append(h('li',{}, airBtn('cf:'+c.id+':'+fnv(f.text), c.name+': '+f.text, 'cdf:'+c.id, true, f.text+(f.source?' ('+f.source+')':'')), h('span',{className:'ft'}, f.text), h('span',{className:'fs'}, f.url?h('a',{href:f.url, target:'_blank', rel:'noopener'}, f.source||'Source'):(f.source||''), f.date?' · '+fmtFactDate(f.date):'')));
    fx.append(h('div',{className:'cdrec'}, h('div',{className:'cdrh'}, '📈 Records', h('small',{}, ' · verified, on-air ready · edit in Countdowns')), ul)); }
  $('#cdNewsMeta').textContent= loading ? 'Loading "'+q+'" headlines…' : failed ? (d?'⚠ Could not refresh. Showing headlines saved '+hm(new Date(d.at))+' ET.':'⚠ Could not load headlines: the news service did not answer. Try again in a few minutes.') :   /* v59u-ownbackend */ d ? (d.via||'News')+' · "'+q+'" · updated '+hm(new Date(d.at))+' ET' : '';
  const ol=$('#cdNewsList'); ol.innerHTML='';
  if(!d || !d.items || !d.items.length){ if(loading) return;
    ol.append(h('li',{className:'cdnfail'}, navigator.onLine ? 'Couldn\'t load "'+q+'" news right now. The news feed may be down or blocked. Try ↻ Refresh in a minute, or check it on your phone\'s browser.' : 'You\'re offline. "'+q+'" news will load when you\'re back online.')); return; }
  for(const i of d.items.filter(i=>!/\bgta[ -]?(v|5|five)\b|grand theft auto (v|5)\b/i.test(i.title||''))) ol.append(h('li',{className:'cdnrow'}, airBtn('ch:'+c.id+':'+fnv(i.link||i.title), c.name+': '+i.title+(i.src?' ('+i.src+')':''), 'cdh:'+c.id, true), h('a',{className:'cdnitem'+(/\brecords?\b|record-|\bsales\b|\bsale\b|\bpre-?sales?\b/i.test(i.title)?' hot':''), href:i.link, target:'_blank', rel:'noopener'},
    h('span',{className:'tt'}, i.title), h('span',{className:'sr'}, h('b',{}, i.src||'News'), i.at?' · '+(Date.now()-i.at>=48*3600e3?Math.floor((Date.now()-i.at)/864e5)+' days ago':ago(i.at)):'')))); }
function fmtFactDate(d){ const m=String(d).match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/); if(!m) return d; const M=MONS[+m[2]-1]; return m[3]?M+' '+(+m[3])+', '+m[1]:M+' '+m[1]; }
function openCdNews(c){ cdNewsCur=c; $('#cdNewsModal').classList.add('on'); loadCdNews(false); }
$('#cdNewsRefresh').onclick=()=>{ tapHaptic(); loadCdNews(true); };
$('#cdNewsEdit').onclick=()=>{ $('#cdNewsModal').classList.remove('on'); openCdEditor(); };
$('#cdNewsModal').addEventListener('click',e=>{ if(e.target.id==='cdNewsModal') $('#cdNewsModal').classList.remove('on'); });

/* ================= remix: swap a card for a fresh one from its pool (sheet <key>_pool first, then pools.json) ================= */
var poolData=lsGet('hs:pools', {pools:{}, phone:'231-929-4487'});
var remixSt=lsGet('hs:remix', {});
async function loadPools(){ if(isHttp){ try{ const j=await fetchJson('pools.json'); if(j && j.pools){ poolData=j; lsSet('hs:pools', j); } }catch(e){} } if(state.sheet && poolFor(state.tab).length) rerender(); }
function normPoolItem(x){ if(!x) return null; if(typeof x==='string'){ const t=cleanText(x).trim(); const l=t.split('\n'); return {id:'p'+fnv(t), title:l[0], script:l.slice(1).join('\n').trim(), evidence:''}; }
  const script=cleanText(String(x.script||x.content||x.body||'')).trim(); const title=String(x.title||script.split('\n')[0]||'').trim(); if(!script) return null;
  return {id:String(x.id||('p'+fnv(title+script.slice(0,40)))), title, script, evidence:cleanText(String(x.evidence||x.notes||''))}; }
function poolFor(key){ if(!key) return []; const sh=(state.sheet && Array.isArray(state.sheet[key+'_pool'])) ? state.sheet[key+'_pool'] : [];
  const out=[], seen=new Set(); for(const x of [...sh, ...((window.HS_POOL_EXTRA||{})[key]||[]), ...((((poolData||{}).pools)||{})[key]||[])]){ const n=normPoolItem(x); if(n && !seen.has(n.title.toLowerCase())){ seen.add(n.title.toLowerCase()); out.push(n); } } return out; }
function rxDay(){ const d=typeof profileBucket==='function'?profileBucket():etParts().date; remixSt[d]=remixSt[d]||{}; return remixSt[d]; }
function rxSave(){ const dates=[...new Set(Object.keys(remixSt).map(k=>k.slice(0,10)))].sort().slice(-5); remixSt=Object.fromEntries(Object.entries(remixSt).filter(([k])=>dates.includes(k.slice(0,10)))); lsSet('hs:remix', remixSt); }
function remixView(key, v){ const st=((remixSt||{})[(typeof profileBucket==='function'?profileBucket():etParts().date)]||{})[key]; if(!st || !st.id) return null; const it=poolFor(key).find(x=>x.id===st.id); if(!it) return null;
  const ph=(poolData||{}).phone||'231-929-4487'; let sc=it.script.trim(); const ends=new RegExp(ph.replace(/-/g,'[-.\\s]?')+'\\s*$').test(sc);
  return Object.assign({}, v, {content:it.title+'\n\n'+sc+(ends?'':'\n\n'+ph), notes:(it.evidence?'Evidence: '+it.evidence+'\n':'')+'🔀 Remixed from the pool. Tap "Today\'s original" to go back to the sheet\'s version.'}); }
function remixNext(key){ const pool=poolFor(key); if(!pool.length) return; const orig=(cleanText((state.sheet[key]||{}).content||'').trim().split('\n')[0]||'').toLowerCase();
  const cands=pool.filter(x=>x.title.toLowerCase()!==orig); if(!cands.length) return; const st=rxDay()[key]||{seen:[]};
  let nx=cands.find(x=>!(st.seen||[]).includes(x.id) && x.id!==st.id); if(!nx){ st.seen=[]; nx=cands.find(x=>x.id!==st.id)||cands[0]; }
  st.seen=[...(st.seen||[]), nx.id]; st.id=nx.id; rxDay()[key]=st; rxSave(); rerender(); toast('🔀 Fresh '+((state.sheet[key]||{}).title||'card')+': '+nx.title, ()=>{ remixBack(key); }); }
function remixBack(key){ const st=rxDay()[key]; if(st){ st.id=null; rxSave(); } rerender(); }
function remixBar(key, rx){ const pool=poolFor(key); const st=(remixSt[typeof profileBucket==='function'?profileBucket():etParts().date]||{})[key]; const i=rx&&st?pool.findIndex(x=>x.id===st.id):-1;
  return h('div',{className:'rxbar'}, h('button',{className:'rxbtn', type:'button', title:'Swap in a fresh one from the pool', on:{click:()=>{ tapHaptic(); remixNext(key); }}}, '🔀 Remix'),
    rx ? h('button',{className:'rxback', type:'button', on:{click:()=>{ tapHaptic(); remixBack(key); }}}, '↩ Today\'s original') : null,
    h('span',{className:'rxinfo'}, rx ? 'Remix '+(i+1)+' of '+pool.length : pool.length+' in the pool')); }
loadPools();

/* --- Show Wrap recaps: Hot Sheet "items"/"recap" fields first, else the first 1–2 sentences (≤180 chars) --- */
function normT(t){ return String(t||'').toLowerCase().replace(/^\s*\d+\)\s*/,'').replace(/&amp;/g,'&').replace(/[^a-z0-9]+/g,' ').trim(); }   // hoisted, not a const: the calendar paints from saved data before this line runs
/* ================= song picks: vibe / mood / flash (write-your-own + remix + facts) ================= */
const SONG_SECS=['vibe','mood','flash'];
function isSongSec(k){ return SONG_SECS.includes(k); }
var songsData=lsGet('hs:songs', {pools:{}});
var songPicks=lsGet('hs:songPicks', {});
var songLookupCache=lsGet('hs:songLookup', {});
async function loadSongs(){ if(isHttp){ try{ const j=await fetchJson('songs.json'); if(j && j.pools){ songsData=j; lsSet('hs:songs', j); } }catch(e){} } if(state.sheet && (isSongSec(state.tab)||state.tab==='battle')) rerender(); }
function allSongList(){ const p=(songsData&&songsData.pools)||{}; return [].concat(p.vibe||[], p.mood||[], p.flash||[]); }
function songPool(key){ const all=(typeof allSongList==='function'?allSongList():[]); if(key==='guilty'){ const p=(songsData&&songsData.pools)||{}; return [].concat(p.mood||[], p.flash||[]).filter(songInSeason); } if(key==='battleA'||key==='battleB'||key==='vibe'||key==='mood'||key==='flash') return all.filter(songInSeason); return ((((songsData||{}).pools)||{})[key]||[]).slice(); }
function songById(id){ return allSongList().find(s=>s.id===id); }
function skDay(){ const d=typeof profileBucket==='function'?profileBucket():etParts().date; songPicks[d]=songPicks[d]||{}; return songPicks[d]; }
function skSave(){ const dates=[...new Set(Object.keys(songPicks).map(k=>k.slice(0,10)))].sort().slice(-14);
  songPicks=Object.fromEntries(Object.entries(songPicks).filter(([k])=>dates.includes(k.slice(0,10))));
  lsSet('hs:songPicks', songPicks); }
function typo1(a,b){
  a=normT(a); b=normT(b); if(!a||!b) return false; if(a===b) return true;
  const la=a.length, lb=b.length; if(Math.abs(la-lb)>1) return false;
  if(la===lb){ let d=0; for(let i=0;i<la;i++) if(a[i]!==b[i] && ++d>1) return false; return true; }
  const [s,l]=la<lb?[a,b]:[b,a]; let i=0,j=0,d=0;
  while(j<l.length){ if(i<s.length && s[i]===l[j]){ i++; j++; } else { if(++d>1) return false; j++; } }
  return i===s.length;
}
function findSongInPools(title, artist){
  const nt=normT(title), na=normT(artist||''); if(!nt) return null;
  const all=allSongList();
  const exact=all.find(s=>normT(s.title)===nt && (!na || normT(s.artist)===na || normT(s.artist).includes(na) || na.includes(normT(s.artist))));
  if(exact) return exact;
  return all.find(s=>normT(s.title)===nt) || null;
}
function matchTyped(s){
  const raw=String(s||'').trim(); if(!raw) return null;
  const n=normT(raw); if(!n) return null;
  const all=allSongList();
  const score=x=>{
    const t=normT(x.title), a=normT(x.artist);
    if(!t || !n.includes(t)) return 0;
    const artistHit=a && (n.includes(a) || a.split(' ').filter(w=>w.length>2).some(w=>n.includes(w)));
    if(!artistHit && n!==t && n.length>t.length+3) return 0;   // v59p-remixlib: a short pool title buried in other typed words is not a match
    return t.length*10 + (artistHit?100:0) + (n===t || n===t+' '+a || n===a+' '+t ? 50:0);
  };
  const ranked=all.map(x=>({x,s:score(x)})).filter(o=>o.s>0).sort((A,B)=>B.s-A.s);
  if(ranked.length && ranked[0].s>=normT(ranked[0].x.title).length*10) return ranked[0].x;
  const artistHits=all.filter(x=>{ const a=normT(x.artist); return a && (n===a || typo1(n,a) || (a.length>=8 && n.includes(a))); });
  if(artistHits.length===1) return artistHits[0];
  let m=raw.match(/^(.+?)\s*[—–\-]\s+(.+)$/) || raw.match(/^(.+?),\s*[“"'](.+?)[”"'](?:\s*\((\d{4})\))?$/) || raw.match(/^[“"'](.+?)[”"']\s*(?:by\s+)?(.+?)(?:\s*\((\d{4})\))?$/i);
  if(m){
    const comma=raw.includes(',"') || /,\s*[“"']/.test(raw);
    const title=comma?m[2]:m[1], artist=comma?m[1]:m[2];
    const known=findSongInPools(title, artist);
    if(known) return known;
    const o={title:String(title).replace(/^["“]|["”]$/g,'').trim(), artist:String(artist||'').trim(), lookup:true};
    if(m[3]) o.year=+m[3];
    return o;
  }
  return {title:raw, artist:'', lookup:true};
}
function parseSongLine(line){
  if(!line) return null;
  let s=cleanText(line).replace(/^\s*🎵\s*/,'').replace(/^\s*SLOW JAM:\s*/i,'').trim();
  if(!s) return null;
  const known=matchTyped(s);
  if(known && known.id) return known;
  let m=s.match(/^(.+?),\s*[“"'](.+?)[”"'](?:\s*\((\d{4})\))?/);
  if(m){ const o={title:m[2].trim(), artist:m[1].trim()}; if(m[3]) o.year=+m[3]; const k=findSongInPools(o.title,o.artist); return k||o; }
  m=s.match(/^[“"'](.+?)[”"']\s*(?:by\s+|—\s*|-\s*)(.+?)(?:\s*\((\d{4})\))?$/i);
  if(m){ const o={title:m[1].trim(), artist:m[2].trim()}; if(m[3]) o.year=+m[3]; const k=findSongInPools(o.title,o.artist); return k||o; }
  m=s.match(/^(.+?)\s+[—–]\s+(.+?)(?:\s*\((\d{4})\))?$/);
  if(m){ const o={title:m[1].trim(), artist:m[2].trim()}; if(m[3]) o.year=+m[3]; const k=findSongInPools(o.title,o.artist); return k||Object.assign(o,{lookup:true}); }
  return known;
}
function sheetSong(key){
  if(key==='flash'){ const f=typeof fbData==='function'?fbData():null;
    if(f && (f.title||f.artist)){ const known=findSongInPools(f.title, f.artist);
      const storyBits={from:'sheet', sheetOrigin:f.origin, sheetRequester:f.requester, sheetStory:f.songStory||'', sheetStorySrc:f.songStorySrc||'', sheetStorySrcName:f.songStorySrcName||''};
      if(known) return Object.assign({}, known, storyBits);
      return Object.assign({title:f.title||'', artist:f.artist||'', year:f.year?String(f.year).replace(/\D+/g,'')||undefined:undefined, charts:f.records||[], fact:f.origin&&f.origin!==f.songStory?f.origin:'', lookup:true}, storyBits); } }
  const raw=cleanText(((state.sheet&&state.sheet[key])||{}).content||'');
  const lines=raw.split('\n').map(l=>l.trim()).filter(Boolean);
  let line=lines[0]||'';
  if(key==='vibe'){ const jam=lines.find(l=>/SLOW JAM|🎵/.test(l)); if(jam) line=jam; }
  const parsed=parseSongLine(line);
  if(!parsed) return null;
  if(parsed.id) return Object.assign({}, parsed, {from:'sheet'});
  return Object.assign({}, parsed, {from:'sheet'});
}
function songSnapshot(pick){
  if(!pick) return {};
  const o={};
  for(const k of ['id','title','artist','year','album','released','about','story','storySrc','storySrcName','art','charts','fact','source','sourceName','sources','sheetOrigin','sheetRequester','sheetStory','sheetStorySrc','sheetStorySrcName']){
    if(pick[k]!=null && pick[k]!=='') o[k]=pick[k];
  }
  return o;
}
function songPick(key){
  const st=(skDay()[key])||{};
  { const L=(typeof r1LockGet==='function')?r1LockGet(key):null; if(L && (L.title||L.artist||L.id)){ const base=L.id?(songById(L.id)||{}):{}; return Object.assign({}, base, L.snap||{}, {title:L.title||(L.snap||{}).title||base.title||'', artist:L.artist||(L.snap||{}).artist||base.artist||'', from:'lock', locked:true}, L.id?{id:L.id}:{}); } }
  const locked=!!st.locked;
  if(st.custom && String(st.custom).trim()){
    const parsed=matchTyped(st.custom) || {title:st.custom.trim(), artist:st.artist||((st.snap||{}).artist)||'', lookup:true};
    if(parsed.id) return Object.assign({}, parsed, {from:'custom', locked});
    return Object.assign({}, parsed, {from:'custom', lookup:true, locked});
  }
  if(st.id){ const it=songById(st.id) || songPool(key).find(x=>x.id===st.id);
    if(it) return Object.assign({}, it, st.snap||{}, {from:locked?'lock':'remix', locked, id:it.id}); }
  if(st.snap && (st.snap.title||st.snap.artist||st.snap.id)){
    return Object.assign({}, st.snap, {title:st.title||st.snap.title, artist:st.artist||st.snap.artist, from:locked?'lock':(st.snap.from||'remix'), locked});
  }
  if(locked && (st.title||st.artist)){
    return {title:st.title||'', artist:st.artist||'', from:'lock', locked:true, lookup:true};
  }
  return sheetSong(key);
}
function songSetCustom(key, text, opts){
  const t=String(text||'').trim();
  const prev=skDay()[key]||{};
  if(!t){
    if(prev.custom){ const st=Object.assign({}, prev); delete st.custom; delete st.locked;
      if(!st.id && !st.snap && !st.title){ delete skDay()[key]; }
      else skDay()[key]=st;
      skSave();
    }
    if(!(opts&&opts.quiet)) rerender();
    return;
  }
  skDay()[key]=Object.assign({}, prev, {custom:t, locked:false}); skSave(); if(!(opts&&opts.quiet)) rerender();
}
function songLock(key, text){
  if(text!=null && typeof r1DbMatchTyped==='function'){ const db=r1DbMatchTyped(text); if(db) text=db.title+' — '+db.artist; }
  const prev=skDay()[key]||{};
  const typed=String(text!=null?text:(prev.custom||'')).trim();
  if(typed){ skDay()[key]=Object.assign({}, prev, {custom:typed}); }
  else { const tmp=Object.assign({}, prev); delete tmp.custom; skDay()[key]=tmp; }
  const pick=songPick(key);
  if(!pick || !(pick.title||pick.artist||pick.id)){
    skDay()[key]=prev; skSave(); toast('Type a song or hit Remix first'); return;
  }
  if(!pick.id && typeof r1DbFind==='function'){ const db=r1DbFind(pick.title, pick.artist); if(db){ if(db.year && !pick.year) pick.year=db.year; if(db.chart_peak && !(pick.charts||[]).length) pick.charts=[db.chart_peak]; if(db.background && !pick.story) pick.story=db.background; if(db.album) pick.album=db.album; } }
  const snap=songSnapshot(pick);
  const st=Object.assign({}, prev, {locked:true, lockedAt:Date.now(), snap, title:pick.title||'', artist:pick.artist||'', seen:prev.seen||[]});
  if(pick.id) st.id=pick.id; else delete st.id;   // a typed song must not keep the last song's id, or it shows that song's facts
  if(typed) st.custom=typed; else delete st.custom;
  skDay()[key]=st; skSave(); if(typeof r1LockSet==='function') r1LockSet(key, st);
  if(typeof songMarkShown==='function') songMarkShown(pick.id);
  try{ b59LogAct({title:songLabel(key), _id:'song:'+key, src:pick.artist||'', tag:key}, key, '', 'use', true); }catch(e){}
  rerender();
  toast('Locked in: “'+(pick.title||'song')+'”'+(pick.artist?' — '+pick.artist:''));
}

/* v59p-remix: daily-seeded shuffle + recently-shown memory so Remix walks the whole pool, not the same front every day. */
const SONG_RECENT_KEY='hs:songRecent';
const SONG_RECENT_DAYS=21;
var songRecent=lsGet(SONG_RECENT_KEY, {items:{}});
function songRecentAt(id){ return ((songRecent&&songRecent.items)||{})[id]||0; }
function songRecentSave(){
  const cutoff=Date.now()-(SONG_RECENT_DAYS*864e5);
  const items={};
  Object.entries(((songRecent||{}).items)||{}).forEach(([id,at])=>{ if(id && +at>=cutoff) items[id]=+at; });
  const ids=Object.keys(items);
  if(ids.length>400){ ids.sort((a,b)=>items[a]-items[b]); ids.slice(0, ids.length-400).forEach(id=>delete items[id]); }
  songRecent={items};
  lsSet(SONG_RECENT_KEY, songRecent);
}
function songMarkShown(id){ if(!id) return; songRecent=songRecent||{items:{}}; songRecent.items=songRecent.items||{}; songRecent.items[id]=Date.now(); songRecentSave(); }
function songDaySeed(date){
  const d=String(date||((typeof etParts==='function'&&etParts().date)||''));
  let h=2166136261;
  const str='hs-remix:'+d;
  for(let i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); }
  return h>>>0;
}
function songMulberry(seed){ let a=seed>>>0; return function(){ a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15, 1|a); t=t+Math.imul(t^t>>>7, 61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function songShuffle(arr, seed){
  const a=(arr||[]).slice();
  const rnd=songMulberry(seed>>>0);
  for(let i=a.length-1;i>0;i--){ const j=Math.floor(rnd()*(i+1)); const t=a[i]; a[i]=a[j]; a[j]=t; }
  return a;
}
function songSeenToday(){
  const d=(typeof skDay==='function')?skDay():{};
  const ids=new Set();
  for(const st of Object.values(d||{})){
    if(!st) continue;
    if(st.id) ids.add(st.id);
    for(const id of (st.seen||[])) if(id) ids.add(id);
  }
  return ids;
}
/* v59p-remixlib: remix mostly from songs we play (inLibrary), a few we do not have yet (flag for Cali). */
const SONG_OUT_SHARE=0.2;
function songHashStr(t){ let h=2166136261; t=String(t||''); for(let i=0;i<t.length;i++){ h^=t.charCodeAt(i); h=Math.imul(h,16777619); } return h>>>0; }
function songWantOut(salt, n){ const d=(typeof etParts==='function'&&etParts().date)||''; return songMulberry((songDaySeed(d) ^ songHashStr(salt) ^ Math.imul((n|0)+1,0x9E3779B1))>>>0)() < SONG_OUT_SHARE; }
function songWeighted(list, salt, n){ const out=(list||[]).filter(x=>x && x.inLibrary===false); if(!out.length || out.length===(list||[]).length) return list; const inn=list.filter(x=>!(x && x.inLibrary===false)); return songWantOut(salt,n) ? out.concat(inn) : inn.concat(out); }
function songInSeason(x){ if(!x || x.season!=='christmas') return true; const p=(typeof etParts==='function')?etParts().date:''; const md=String(p).slice(5); return md>='11-15' || md<='01-06'; }
function songLibKey(p){ return normT(p&&p.title)+'|'+normT((p&&p.artist)||''); }
function songCaliRec(p){ const k=songLibKey(p); const l=Object.values((typeof b59CQ!=='undefined'&&b59CQ)||{}).filter(r=>r && (normT(r.title)+'|'+normT(r.artist||''))===k); return l.find(r=>r.status!=='done')||l.find(r=>r.status==='done')||null; }
function songLibBadge(card, pick){
  const rec=(pick && pick.id && typeof songById==='function')?songById(pick.id):null;
  if(!rec || rec.inLibrary!==false) return null;
  const box=h('div',{className:'snolib', 'data-nolib':'1'});
  box.append(h('span',{className:'snolibt'}, 'Not in our library'));
  const q=songCaliRec(pick);
  if(q) box.append(h('span',{className:'snolibd'}, q.status==='done' ? '✓ Cali added it' : '✓ Flagged for Cali'));
  else box.append(h('button',{type:'button', className:'snolibb', 'aria-label':'Flag this song for Cali to add to the library', on:{click:()=>{ tapHaptic(); try{ b59CaliAdd({title:pick.title, artist:pick.artist||'', year:pick.year||'', album:pick.album||''}, 'not in library'); }catch(e){} renderSongFacts(card, pick); }}}, '🚩 Flag for Cali'));
  return box;
}
function songRotateList(pool, opts){
  opts=opts||{};
  const date=opts.date||((typeof etParts==='function'&&etParts().date)||'');
  const skip=opts.skipIds||new Set();
  const skipT=opts.skipT||new Set();
  const today=opts.todaySeen||new Set();
  const cutoff=Date.now()-(SONG_RECENT_DAYS*864e5);
  let list=(pool||[]).filter(x=>x&&x.id&&!skip.has(x.id)&&!skipT.has(normT(x.title)));
  if(!list.length) list=(pool||[]).filter(x=>x&&x.id);
  const order=songShuffle(list, songDaySeed(date));
  const fresh=[], aged=[], todayHits=[];
  for(const s of order){
    if(today.has(s.id)) todayHits.push(s);
    else {
      const at=songRecentAt(s.id);
      if(!at || at<cutoff) fresh.push(s);
      else aged.push(s);
    }
  }
  aged.sort((a,b)=>songRecentAt(a.id)-songRecentAt(b.id));
  todayHits.sort((a,b)=>songRecentAt(a.id)-songRecentAt(b.id));
  return fresh.concat(aged, todayHits);
}

function songApplyRemix(key, nx, opts){
  if(!nx) return;
  if(typeof r1LockGet==='function' && r1LockGet(key)) return;   // a locked song holds for the rest of the show
  const st=skDay()[key]||{seen:[]};
  st.seen=[...(st.seen||[]), nx.id].filter(Boolean);
  st.id=nx.id; st.snap=songSnapshot(Object.assign({}, nx, {from:'remix'}));
  st.title=nx.title||''; st.artist=nx.artist||'';
  delete st.custom; delete st.locked; delete st.lockedAt;
  skDay()[key]=st; if(typeof songMarkShown==='function') songMarkShown(nx.id); if(!(opts&&opts.quiet)){ skSave(); rerender(); }
}
function songRemix(key, opts){
  const pool=(opts&&opts.pool&&opts.pool.length)?opts.pool:songPool(key); if(!pool.length) return null;
  const cur=songPick(key); const curId=cur&&cur.id, curT=normT(cur&&cur.title);
  const sh=sheetSong(key); const skip=new Set([curId, sh&&sh.id].filter(Boolean));
  const skipT=new Set([curT, normT(sh&&sh.title)].filter(Boolean));
  const st=skDay()[key]||{seen:[]};
  const today=(typeof songSeenToday==='function')?songSeenToday():new Set(st.seen||[]);
  let rotated=(typeof songRotateList==='function')?songRotateList(pool, {skipIds:skip, skipT:skipT, todaySeen:today}):null;
  if(!rotated || !rotated.length){ const cands=pool.filter(x=>!skip.has(x.id) && !skipT.has(normT(x.title))); rotated=cands.length?cands:pool; }
  rotated=songWeighted(rotated, key, today.size);   // v59p-remixlib: ~80% songs we play
  let nx=rotated.find(x=>!(st.seen||[]).includes(x.id));
  if(!nx){ st.seen=[]; skDay()[key]=st; nx=rotated.find(x=>x.id!==curId)||rotated[0]; }
  songApplyRemix(key, nx, opts);
  if(!(opts&&opts.silent)){
    const label=key==='vibe'?'slow jam':key==='mood'?'Mood Booster':key==='flash'?'Flashback':key==='battleA'?'Battle song 1':key==='battleB'?'Battle song 2':'song';
    toast('🔀 Fresh '+label+': “'+nx.title+'” — '+nx.artist, ()=>{ songBack(key); });
  }
  return nx;
}
function songYear(s){ const n=+(s&&s.year); return Number.isFinite(n)&&n>0?n:0; }
function songRemixPair(){
  const pool=songPool('battleA');
  if(!pool.length){ toast('No songs in the pool'); return; }
  const curA=songPick('battleA'), curB=songPick('battleB');
  const skipIds=new Set([curA&&curA.id, curB&&curB.id].filter(Boolean));
  const skipT=new Set([normT(curA&&curA.title), normT(curB&&curB.title)].filter(Boolean));
  const today=(typeof songSeenToday==='function')?songSeenToday():new Set();
  let rotated=(typeof songRotateList==='function')?songRotateList(pool, {skipIds, skipT, todaySeen:today}):null;
  if(!rotated || rotated.length<2){ const unused=pool.filter(x=>x && x.id && !skipIds.has(x.id) && !skipT.has(normT(x.title))); rotated=(unused.length>=2?unused:pool.filter(x=>x && x.id)); }
  rotated=songWeighted(rotated, 'pairA', today.size);   // v59p-remixlib
  const seen=new Set([].concat((skDay().battleA||{}).seen||[], (skDay().battleB||{}).seen||[]));
  let fresh=rotated.filter(x=>x && x.id && !seen.has(x.id));
  if(fresh.length<2) fresh=rotated.length>=2?rotated:pool.filter(x=>x && x.id);
  const a=fresh[0]||rotated[0]||pool[0];
  if(!a) return;
  const rest=fresh.filter(x=>x.id!==a.id && normT(x.title)!==normT(a.title));
  const fallback=rotated.filter(x=>x.id!==a.id && normT(x.title)!==normT(a.title));
  const cand0=rest.length?rest:(fallback.length?fallback:[]);
  const wantOutB=songWantOut('pairB'+a.id, today.size);   // v59p-remixlib: partner follows the same ~80/20 split
  const candW=cand0.filter(x=>(x.inLibrary===false)===wantOutB);
  const cand=candW.length?candW:cand0;
  const decade=s=>{ const y=songYear(s); return y?Math.floor(y/10)*10:0; };
  const genre=s=>String((s&&s.genre)||'').toLowerCase();
  const score=s=>{
    let n=0; const da=decade(a), ds=decade(s);
    if(da && ds){ if(da===ds) n+=4; else if(Math.abs(da-ds)===10) n+=1; }
    if(genre(a) && genre(s) && genre(a)===genre(s)) n+=5;
    return n;
  };
  const rank=new Map((rotated||[]).map((s,i)=>[s.id,i]));
  let b=null;
  if(cand.length){ b=cand.slice().sort((x,y)=>score(y)-score(x) || Math.abs(songYear(x)-songYear(a))-Math.abs(songYear(y)-songYear(a)) || (rank.get(x.id)||0)-(rank.get(y.id)||0))[0]; }
  b=b||fallback[0];
  if(!b){ songRemix('battleA'); return; }
  songApplyRemix('battleA', a, {quiet:true, silent:true});
  songApplyRemix('battleB', b, {quiet:true, silent:true});
  skSave(); rerender();
  toast('🔀 Fresh pair: “'+a.title+'” vs “'+b.title+'”', ()=>{ songBackPair(); });
  return {a,b};
}
function songBack(key, opts){ const d=skDay(); delete d[key]; if(!(opts&&opts.quiet)){ skSave(); rerender(); } else skSave(); }
function songBackPair(){ songBack('battleA',{quiet:true}); songBack('battleB'); }
function songLabel(key){ return key==='vibe'?'Today’s slow jam':key==='mood'?'Mood Booster':key==='flash'?'9 AM Flashback':key==='battleA'?'Battle song 1':key==='battleB'?'Battle song 2':key==='guilty'?'Guilty Pleasure':'Today’s song'; }
function fmtYmd(iso){ const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); if(!m) return iso;
  const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
  return months[+m[2]-1]+' '+(+m[3])+', '+m[1]; }

function wikiSongStory(extract){
  if(!extract) return '';
  const chunks=String(extract).split(/\n={2,}\s*([^=\n].*?)\s*={2,}\s*\n/);
  const secs=[];
  for(let i=1;i<chunks.length;i+=2){ const h=String(chunks[i]||'').replace(/=+$/,'').trim(); const b=String(chunks[i+1]||'').trim(); if(h) secs.push({h,b}); }
  const rank=h=>{
    const s=h.toLowerCase();
    if(/see also|references|external links?|notes|charts?|personnel|credits|track listing|critical|commercial|reception|music video|legacy|awards?|certif|live perform|cover|formats?|release history|accordion|synopsis/.test(s)) return 0;
    if(/writing and recording|background and writing|background and recording|writing and production|writing and inspiration/.test(s)) return 6;
    if(/^(writing|background and history)\b/.test(s) || /\band writing\b/.test(s)) return 5;
    if(/background|inspiration|development|concept/.test(s)) return 4;
    if(/recording|production/.test(s)) return 3;
    if(/composition/.test(s)) return 2;
    return 0;
  };
  const ranked=secs.map(s=>({s,r:rank(s.h)})).filter(x=>x.r>0).sort((a,b)=>b.r-a.r);
  if(!ranked.length) return '';
  const raw=ranked[0].s.b.replace(/\s+/g,' ').trim();
  const sents=raw.split(/(?<=[.!?])\s+(?=["“‘A-Z])/).map(x=>x.trim()).filter(x=>x.length>40 && !/beats per minute|chord progression|vocal range|sheet music|Musicnotes|key of [A-G♭♯]|time signature of common time/.test(x));
  if(!sents.length) return '';
  let out=sents.slice(0,3).join(' ');
  if(out.length>420) out=out.slice(0,417).replace(/\s+\S*$/,'')+'…';
  return out;
}
async function lookupWikiStory(pageTitle, pageUrl, out){
  if(!pageTitle || (out&&out.story)) return;
  try{
    const u='https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&format=json&formatversion=2&origin=*&titles='+encodeURIComponent(pageTitle);
    const r=await fetch(u, {headers:{'Accept':'application/json'}, cache:'no-store'});
    if(!r.ok) return;
    const j=await r.json();
    const ex=(((j.query||{}).pages||[])[0]||{}).extract||'';
    const story=wikiSongStory(ex);
    if(story){ out.story=story; out.storySrc=pageUrl||('https://en.wikipedia.org/wiki/'+encodeURIComponent(String(pageTitle).replace(/ /g,'_'))); out.storySrcName='Wikipedia'; }
    else { out.storyLooked=true; }
  }catch(e){}
}

async function lookupSong(title, artist){
  const q=[title,artist].filter(Boolean).join(' ').trim();
  const ck=normT(q); if(ck && songLookupCache[ck] && Date.now()-songLookupCache[ck].at<864e5 && (songLookupCache[ck].data.story || songLookupCache[ck].data.storyLooked)) return songLookupCache[ck].data;
  const out={title:title, artist:artist||'', sources:[]};
  try{
    const r=await fetch('https://itunes.apple.com/search?term='+encodeURIComponent(q)+'&media=music&entity=song&limit=5', {cache:'no-store'});
    const j=await r.json();
    const rows=j.results||[];
    const it=rows.find(x=>normT(x.trackName)===normT(title) && (!artist || normT(x.artistName).includes(normT(artist).split(' ')[0]))) || rows.find(x=>normT(x.trackName)===normT(title)) || rows[0];
    if(it){
      if(it.trackName) out.title=it.trackName;
      if(it.artistName) out.artist=it.artistName;
      if(it.releaseDate) out.released=fmtYmd(it.releaseDate.slice(0,10));
      if(it.collectionName) out.album=it.collectionName;
      if(it.releaseDate) out.year=+it.releaseDate.slice(0,4)||undefined;
      if(it.artworkUrl100) out.art=it.artworkUrl100.replace('100x100bb','200x200bb').replace('100x100','200x200');
      if(it.trackViewUrl) out.sources.push({name:'iTunes', url:it.trackViewUrl});
    }
  }catch(e){}
  const tries=[];
  if(title&&artist) tries.push(title+' ('+artist.split('&')[0].split('ft.')[0].trim()+' song)');
  if(title) tries.push(title+' (song)', title);
  for(const t of tries){
    try{
      const r=await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(t.replace(/ /g,'_')), {headers:{'Accept':'application/json'}, cache:'no-store'});
      if(!r.ok) continue;
      const j=await r.json();
      if(j.type==='disambiguation' || !j.extract) continue;
      if(!out.about){ out.about=String(j.extract||'').trim(); }
      let wikiUrl='';
      if(j.content_urls && j.content_urls.desktop && j.content_urls.desktop.page) wikiUrl=j.content_urls.desktop.page;
      else if(j.title) wikiUrl='https://en.wikipedia.org/wiki/'+encodeURIComponent(j.title.replace(/ /g,'_'));
      if(wikiUrl) out.sources.push({name:'Wikipedia', url:wikiUrl});
      await lookupWikiStory(j.title||t, wikiUrl, out);
      break;
    }catch(e){}
  }
  if(ck){ songLookupCache[ck]={at:Date.now(), data:out}; try{ LS.setItem('hs:songLookup', JSON.stringify(songLookupCache)); }catch(e){} }
  return out;
}
function renderSongFacts(card, pick){
  card.innerHTML='';
  if(!pick || !(pick.title||pick.artist)){ card.append(h('div',{className:'sempty'},'No song on the sheet yet. Type one in or hit Remix.')); return; }
  const head=h('div',{className:'shead'});
  if(pick.art) head.append(h('img',{className:'sart', src:pick.art, alt:'', width:64, height:64}));
  const titles=h('div',{className:'stxt'});
  titles.append(h('div',{className:'stitle'}, pick.title));
  if(pick.artist) titles.append(h('div',{className:'sartist'}, pick.artist));
  if(pick.locked || pick.from==='custom' || pick.from==='lock') titles.append(h('div',{className:'stag'}, (pick.locked||pick.from==='lock')?'Locked in':'Your pick'));
  head.append(titles); card.append(head);
  try{ const sb=b59SongBtns(pick); if(sb) card.append(sb); }catch(e){}
  try{ const nb=songLibBadge(card, pick); if(nb) card.append(nb); }catch(e){}   // v59p-remixlib
  if(pick.about) card.append(h('p',{className:'sabout'}, pick.about));
  const sheetSt=String(pick.sheetStory||'').trim();
  const poolSt=String(pick.story||'').trim();
  const sameStory=(a,b)=>{ const n=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(); const A=n(a), B=n(b); return !!(A&&B)&&(A===B||A.includes(B)||B.includes(A)); };
  const stories=[];
  if(sheetSt && !(typeof fbBlankStory==='function' && fbBlankStory(sheetSt))) stories.push({text:sheetSt, name:pick.sheetStorySrcName||(pick.sheetStorySrc?'Source':"Today's sheet"), url:pick.sheetStorySrc||''});
  if(poolSt && !(typeof fbBlankStory==='function' && fbBlankStory(poolSt)) && !stories.some(s=>sameStory(s.text, poolSt))) stories.push({text:poolSt, name:pick.storySrcName||(pick.storySrc&&/wikipedia/i.test(pick.storySrc)?'Wikipedia':'Source'), url:pick.storySrc||''});
  if(stories.length){ const box=h('div',{className:'sstory'}); box.append(h('div',{className:'sstorylab'},'Song story'));
    for(const s of stories){ const p=h('p',{}, s.text+(s.url||s.name?' ':'')); if(s.url) p.append(h('a',{href:s.url, target:'_blank', rel:'noopener'}, s.name||'Source')); else if(s.name) p.append(h('span',{className:'sstorysrc'}, s.name)); box.append(p); }
    card.append(box); }
  const meta=h('ul',{className:'smeta'});
  if(pick.released) meta.append(h('li',{}, h('b',{},'Released '), pick.released+(pick.year && !String(pick.released).includes(String(pick.year))?' ('+pick.year+')':'')));
  else if(pick.year) meta.append(h('li',{}, h('b',{},'Released '), String(pick.year)));
  const charts=pick.charts||[];
  if(charts.length){ const first=charts[0]; meta.append(h('li',{}, h('b',{},'Charts '), charts.join(' · '))); }
  if(pick.fact && !stories.some(s=>sameStory(s.text, pick.fact))) meta.append(h('li',{}, h('b',{},'Fun fact '), pick.fact));
  if(meta.childNodes.length) card.append(meta);
  const srcs=[];
  if(pick.source) srcs.push({name:pick.sourceName||'Source', url:pick.source});
  if(pick.storySrc && !srcs.some(x=>x.url===pick.storySrc)) srcs.push({name:pick.storySrcName||(/wikipedia/i.test(pick.storySrc)?'Wikipedia':'Source'), url:pick.storySrc});
  (pick.sources||[]).forEach(s=>{ if(s&&s.url && !srcs.some(x=>x.url===s.url)) srcs.push(s); });
  if(srcs.length){ const p=h('div',{className:'ssrc'}, 'Source: ');
    srcs.forEach((s,i)=>{ if(i) p.append(document.createTextNode(' · ')); p.append(h('a',{href:s.url, target:'_blank', rel:'noopener'}, s.name||'Link')); });
    card.append(p); }
}
function songAirId(key, pick){
  const st=(skDay()[key])||{};
  const custom=String(st.custom||'').trim();
  if(custom) return 'sk:'+key+':c:'+fnv(normT(custom));
  if(st.id) return 'sk:'+key+':'+st.id;
  if(pick && pick.id) return 'sk:'+key+':'+pick.id;
  const t=normT((pick&&pick.title)||'')+'|'+normT((pick&&pick.artist)||'');
  if(t!=='|') return 'sk:'+key+':t:'+fnv(t);
  return 'sk:'+key+':none';
}
function songAirTitle(pick){
  if(!pick) return 'Song';
  const t=String(pick.title||'').trim();
  const a=String(pick.artist||'').trim();
  if(t && a) return t+' — '+a;
  return t||a||'Song';
}
function songAirBtn(key, pick){
  return airBtn(songAirId(key, pick), songAirTitle(pick), key, false, (pick&&(pick.story||pick.about||''))||'');
}
function songAirHost(key, pick){
  return mk('div',{className:'airsec songair', id:'songair-'+key}, songAirBtn(key, pick));
}
function songAirRefresh(key, pick){
  const host=document.getElementById('songair-'+key);
  if(!host) return;
  host.replaceChildren(songAirBtn(key, pick||songPick(key)));
}

function fillSongCard(card, pick, key){
  renderSongFacts(card, pick);
  const need=pick && (pick.lookup || ((pick.from==='custom'||pick.from==='sheet') && !pick.id && (!pick.story || (!((pick.charts||[]).length) && !pick.released && !pick.about))));
  if(!need || !pick) return;
  const box=h('div',{className:'slook'},'Looking up “'+pick.title+'”…');
  card.append(box);
  const tok=++fillSongCard._tok; fillSongCard._tok=tok;
  lookupSong(pick.title, pick.artist||'').then(got=>{
    if(tok!==fillSongCard._tok || !card.isConnected) return;
    const merged=Object.assign({}, pick, got, {lookup:false});
    if(!merged.charts) merged.charts=pick.charts;
    if(key){
      const st=(skDay()[key])||{};
      if(st.locked){ st.snap=songSnapshot(merged); if(merged.title) st.title=merged.title; if(merged.artist) st.artist=merged.artist; if(merged.id) st.id=merged.id; skDay()[key]=st; skSave(); if(typeof r1LockGet==='function' && r1LockGet(key)) r1LockSet(key, st); }
      if(!merged.id && typeof r1QueueSong==='function') r1QueueSong(merged);
    }
    renderSongFacts(card, merged);
    if(key) songAirRefresh(key, merged);
  }).catch(()=>{ if(box.isConnected) box.remove(); });
}
fillSongCard._tok=0;
/* new layout: one call swaps a song (typed text, or Remix when there is none), and Undo puts back exactly what was there */
function songSwap(key, text){ const copy=x=>x?JSON.parse(JSON.stringify(x)):null, was=copy(skDay()[key]), lock=copy(r1LockGet(key)), typed=String(text||'').trim();
  const put=()=>{ if(was) skDay()[key]=was; else delete skDay()[key]; if(lock) r1Locks[r1LockKey(key)]=lock; else delete r1Locks[r1LockKey(key)]; lsSet('hs:songLocks', r1Locks); skSave(); rerender(); };
  if(lock) r1Unlock(key, true);   // a song they picked before gives way to the one they are picking now
  if(typed) songLock(key, typed); else if(!songRemix(key, {silent:true, pool:(((songsData||{}).pools||{})[key]||[]).filter(songInSeason)}))   // a Flashback stays a throwback, a slow jam stays slow; any song can still be typed in
   { put(); toast('No other songs loaded yet'); return; }
  const p=songPick(key); toast((typed?'Your song: ':'Remixed: ')+songAirTitle(p), put); songEnrich(key); }
/* a typed song that is not in our own list: look up its year and story, and keep them with the pick */
async function songEnrich(key){ const p=songPick(key); if(!p || !p.title || p.id || p.story || p.about) return;
  let got=null; try{ got=await lookupSong(p.title, p.artist||''); }catch(e){ return; }
  const now=songPick(key); if(!got || !now || normT(now.title)!==normT(p.title) || normT(now.artist)!==normT(p.artist)) return;
  const a=normT(got.title), b=normT(p.title), ga=normT(got.artist), pa=normT(p.artist);
  if(!(a===b || a.startsWith(b+' ') || b.startsWith(a+' ')) || (pa && ga && !ga.includes(pa) && !pa.includes(ga))) return;   // the search found some other song
  if(!got.year && !got.about && !got.story) return;
  const m=Object.assign({}, p, got, {title:p.title, artist:p.artist||got.artist||'', lookup:false}), st=Object.assign({}, skDay()[key]||{}, {snap:songSnapshot(m), title:m.title, artist:m.artist});
  skDay()[key]=st; skSave(); if(r1LockGet(key)) r1LockSet(key, st); if(typeof r1QueueSong==='function') r1QueueSong(m); rerender(); }
function songFind(q, n){ const w=normT(q).split(' ').filter(Boolean); if(!w.length) return []; const seen=new Set(), out=[];
  for(const s of [...allSongList(), ...(r1SongDb||[])]){ if(!s.title) continue; const t=normT(s.title), k=t+'|'+normT(s.artist); if(seen.has(k)) continue; seen.add(k); const all=(t+' '+normT(s.artist)).split(' ');
    if(w.every(x=>all.some(y=>y.startsWith(x)))) out.push([t.startsWith(w[0])?0:1, s.title, s.artist||'']); }
  return out.sort((a,b)=>a[0]-b[0]||a[1].localeCompare(b[1])).slice(0,n||6).map(x=>({title:x[1], artist:x[2]})); }
function songPanel(key){
  const sit0={title:songLabel(key), _id:'song:'+key, src:'', tag:key}; if(b59IsGot(sit0, b59Date('sheet'))) return b59GotLine(sit0, key, '', songLabel(key));
  const wrap=h('div',{className:'songpanel', id:'songpanel-'+key});
  const isBattle=key==='battleA'||key==='battleB';
  wrap.append(h('div',{className:'splab'}, songLabel(key)+(isBattle?' · type one in or lock the pair':' · write your own or remix')));
  const pick=songPick(key);
  const st=(skDay()[key])||{};
  const row=h('div',{className:'songrow'});
  const inp=h('input',{type:'text', className:'songin', placeholder:'Type artist – song', value:'', list:'r1SongList', autocomplete:'off', 'aria-label':'Write your own song for '+songLabel(key)});
  const go=h('button',{type:'button', className:'songgo'}, 'Use this one');
  const card=h('div',{className:'songcard', id:'songcard-'+key});
  const apply=()=>{ songLock(key, inp.value); };
  go.onclick=()=>{ tapHaptic(); apply(); };
  inp.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); apply(); } });
  inp.addEventListener('input', ()=>{ songSetCustom(key, inp.value, {quiet:true}); const p=songPick(key); fillSongCard(card, p, key); songAirRefresh(key, p); });
  const r1L=typeof r1LockGet==='function'?r1LockGet(key):null;
  if(r1L){ wrap.append(h('div',{className:'songrow r1locked'}, h('span',{className:'r1lk'}, '🔒 Locked for the show: ', h('b',{}, (pick&&pick.title)||r1L.title||'song'), (pick&&pick.artist)?' — '+pick.artist:''), h('button',{type:'button', className:'r1unlock', 'aria-label':'Unlock and change the song', on:{click:()=>{ tapHaptic(); r1Unlock(key); }}}, '✎ Change'))); }
  else { row.append(inp, go); wrap.append(row); if(typeof r1LoadSongDb==='function') r1LoadSongDb(); }
  const pool=songPool(key);
  if(pool.length && !isBattle && !r1L){
    const fromRemix=pick && (pick.from==='remix'||pick.from==='lock');
    wrap.append(h('div',{className:'rxbar'},
      h('button',{className:'rxbtn', type:'button', title:'Another song idea from the pool', on:{click:()=>{ tapHaptic(); songRemix(key); }}}, '🔀 Remix'),
      (pick && pick.from && pick.from!=='sheet') ? h('button',{className:'rxback', type:'button', on:{click:()=>{ tapHaptic(); songBack(key); }}}, '↩ Today\'s original') : null,
      h('span',{className:'rxinfo'}, pool.length+' in the pool')));
  }
  wrap.append(card);
  wrap.append(songAirHost(key, pick));
  { const bar=h('div',{className:'skbar b59seg'}); bar.append(h('button',{type:'button', className:'b59got', title:'Gray this song slot and move it to the bottom (does not go in the Show Wrap)', on:{click:()=>{ tapHaptic(); b59GotIt(Object.assign({}, sit0, {desc:songAirTitle(songPick(key))}), key, ''); }}}, '✓ Got it')); wrap.append(bar); }
  if(r1L) wrap.classList.add('b59brick');
  fillSongCard(card, pick, key);
  return wrap;
}
loadSongs();

function storyHeads(text){ const a=String(text||'').split('\n'); const out=[]; a.forEach((ln,i)=>{ if(/^\s*━+.*━+\s*$/.test(ln)) return; if(/^\s*\d+\)\s+\S/.test(ln) || isStoryHead(ln, a[i-1])) out.push(ln.replace(/^\s*\d+\)\s*/,'').trim()); }); return out; }
/* ================= 9AM Flashback (structured fields on the "flash" card; optional — old blob otherwise) ================= */
function fbStr(x){ if(x==null) return ''; if(Array.isArray(x)) return x.map(fbStr).filter(Boolean).join('\n'); if(typeof x==='object') return Object.values(x).map(fbStr).filter(Boolean).join(' · '); return cleanText(String(x)).trim(); }

function fbBlankStory(s){
  const t=String(s||'').replace(/^🎤\s*/,'').replace(/^•\s*/,'').trim();
  return !t || /^song story:\s*none verified\.?$/i.test(t) || /^none verified\.?$/i.test(t);
}
function fbParseStorySource(s){
  const t=String(s||'').trim(); if(!t) return {name:'', url:''};
  const m=t.match(/https?:\/\/[^\s)\]>"]+/);
  const url=m?m[0].replace(/[).,;]+$/,''):'';
  let name=url?t.replace(url,'').replace(/^[\s:–—|\-()]+|[\s:–—|\-()]+$/g,'').trim():t;
  if(/^https?:\/\//i.test(name)) name='';
  if(!name && url) name=/wikipedia/i.test(url)?'Wikipedia':'Source';
  return {name, url};
}
function fbContentStoryLine(content){
  const raw=String(content||'').replace(/<br\s*\/?>/gi,'\n');
  for(const line of raw.split('\n')){
    const t=(typeof cleanText==='function'?cleanText(line):line).trim().replace(/^•\s*/,'');
    const m=t.match(/^🎤\s*SONG STORY:\s*(.*)$/i) || t.match(/^SONG STORY:\s*(.*)$/i);
    if(m) return String(m[1]||'').trim();
  }
  return '';
}
function fbPickStory(S){
  if(!S || typeof S!=='object') return {text:'', sourceName:'', sourceUrl:''};
  const item=(Array.isArray(S.items)&&S.items[0]&&typeof S.items[0]==='object')?S.items[0]:{};
  const take=(...ks)=>{ for(const o of [S,item]){ if(!o) continue; for(const k of ks){ const v=fbStr(o[k]); if(v) return v; } } return ''; };
  let text=take('song_story'), src=take('song_story_source');
  if(fbBlankStory(text)){ text=''; src=''; }
  if(!text){ text=fbContentStoryLine(S.content)||fbContentStoryLine(item.content); src=''; if(fbBlankStory(text)) text=''; }
  if(!text){ text=take('origin'); if(fbBlankStory(text)) text=''; }
  if(fbBlankStory(text)) return {text:'', sourceName:'', sourceUrl:''};
  const p=fbParseStorySource(src);
  return {text, sourceName:p.name, sourceUrl:p.url};
}

function fbData(){ const S=state.sheet && state.sheet.flash; if(!S || typeof S!=='object') return null;
  if(!['requester','song','artist','single_year','chart_records','origin','song_story'].some(k=>S[k]!=null && fbStr(S[k]))) return null;   // no structured fields → old blob
  try{ const o=S;
    const g=(...ks)=>{ for(const k of ks){ const v=fbStr(o[k]); if(v) return v; } return ''; };
    const picked=fbPickStory(o);
    const f={ requester:g('requester','requested_by','requestedBy','request','listener'), title:g('song','track'), artist:g('artist','by'),
      year:g('year','single_year','release_year'), records:[].concat(o.chart_records!=null?o.chart_records:o.records!=null?o.records:o.chart!=null?o.chart:[]).map(fbStr).filter(Boolean),
      origin:g('origin','bit','origin_bit','why'), songStory:picked.text, songStorySrc:picked.sourceUrl, songStorySrcName:picked.sourceName, content:'', recap:g('recap'),
      items:Array.isArray(o.items)?o.items.filter(x=>x&&x.id):[] };
    if(!f.title && !f.artist && !f.content && !f.origin) return null;
    if(!f.title && !f.artist){ const fl=(f.content||f.origin).split('\n')[0]; f.head=fl.length>110?fl.slice(0,108).replace(/\s+\S*$/,'')+'…':fl; if(f.content.split('\n')[0]===fl) f.content=f.content.split('\n').slice(1).join('\n').trim(); }
    else f.head=(f.title?(/^["“]/.test(f.title)?f.title:'“'+f.title+'”'):'')+(f.artist?(f.title?' — ':'')+f.artist:'')+(f.year?' ('+f.year+')':'');
    f.key=f.items[0] ? 'it:'+f.items[0].id : 'sec:flash';
    f.body=[f.head, f.requester?'Requested by '+f.requester:'', ...f.records, f.songStory||f.origin, f.content].filter(Boolean).join('\n');
    return f; }catch(_){ return null; } }
function fbBanner(){ const f=fbData(); if(!f) return null; const p=etParts(); if(!isShowDay(p) || p.hm<'08:40' || p.hm>='09:20') return null;
  if(LS.getItem('hs:fbDismiss')===p.date) return null;
  const card=mk('div',{className:'fbban'}, mk('div',{className:'fbk'},'⏪ 9 AM FLASHBACK'+(f.requester?' · for '+f.requester:'')), mk('div',{className:'fbh'}, f.head||'Today’s Flashback'));
  const row=mk('div',{className:'fbrow'}, (typeof songAirBtn==='function' && typeof songPick==='function' && songPick('flash')) ? songAirBtn('flash', songPick('flash')) : airBtn(f.key, 'Flashback: '+(f.head||'9AM Flashback'), 'flash', true, f.body));
  const go=mk('button',{className:'fbgo',type:'button'},'Open ›'); go.onclick=()=>{ tapHaptic(); state.tab='flash'; LS.setItem('hs:tab','flash'); renderTabs(); renderView(); if(window.__nl) __nl.asked('flash'); scrollTo({top:0,behavior:'smooth'}); };
  const x=mk('button',{className:'alertx',type:'button','aria-label':'Clear alert',title:'Clear'},'✕'); x.onclick=(e)=>{ e.stopPropagation(); LS.setItem('hs:fbDismiss', etParts().date); card.remove(); };
  row.append(go); card.append(x); card.append(row); return card; }
function fbCard(f){
  const c=mk('div',{className:'fbcard'}, mk('div',{className:'fbk'},'⏪ 9 AM FLASHBACK'), mk('div',{className:'fbh big'}, f.head||'Today’s Flashback'));
  if(f.requester) c.append(mk('div',{className:'fbreq'},'🎧 Requested by '+f.requester));
  if(f.records.length){ const ul=mk('ul',{className:'fbrec'}); f.records.forEach(r=>ul.append(mk('li',{},'📈 '+r))); c.append(ul); }
  if(f.songStory){ const box=mk('div',{className:'sstory'}); box.append(mk('div',{className:'sstorylab'},'Song story')); const p=mk('p',{}, f.songStory+(f.songStorySrc||f.songStorySrcName?' ':'')); if(f.songStorySrc) p.append(mk('a',{href:f.songStorySrc, target:'_blank', rel:'noopener'}, f.songStorySrcName||'Source')); else if(f.songStorySrcName) p.append(mk('span',{className:'sstorysrc'}, f.songStorySrcName)); box.append(p); c.append(box); }
  if(f.origin && !(f.songStory && f.origin.replace(/\s+/g,' ').trim().toLowerCase()===f.songStory.replace(/\s+/g,' ').trim().toLowerCase()) && !fbBlankStory(f.origin)) c.append(mk('p',{className:'fbo'}, f.origin));
  if(typeof appendArticleAndJokes==='function'){
    const S=state.sheet && state.sheet.flash;
    const it=(typeof sheetItems==='function' && (sheetItems('flash')[0]||null)) || S || {};
    appendArticleAndJokes(c, {sec:'flash', item:it, title:f.head||it.title||'', text:(f.origin||f.songStory||f.body||'')+'\n'+cleanText((S&&S.notes)||''), index:0, total:1, card:S});
  }
  c.append(mk('div',{className:'airsec'}, (typeof songAirBtn==='function' && typeof songPick==='function' && songPick('flash')) ? songAirBtn('flash', songPick('flash')) : airBtn(f.key, 'Flashback: '+(f.head||'9AM Flashback'), 'flash', false, f.body)));
  return c; }
function sheetItems(sec){ const S=state.sheet && state.sheet[sec]; return (S && Array.isArray(S.items)) ? S.items.filter(x=>x && x.id) : []; }
function storyItem(sec, title, n){ const its=sheetItems(sec); if(!its.length) return null; const nt=normT(title);
  const m=its.find(x=>normT(x.title)===nt); if(m) return m;
  const heads=window.__airHeads||[]; const matchedTitles=new Set(its.map(x=>normT(x.title)));
  // NN-order fallback only when the counts line up (same parse as Hot Sheet)
  if(heads.length===its.length && its[n] && !heads.some(hh=>normT(hh)===normT(its[n].title) && normT(hh)!==nt)) return its[n];
  return null; }
function storyItemAny(title){ const nt=normT(title); if(!state.sheet) return null;
  for(const [k,v] of Object.entries(state.sheet)){ if(!v || !Array.isArray(v.items)) continue; const m=v.items.find(x=>x && x.id && normT(x.title)===nt); if(m) return {...m, sec:k}; } return null; }
function findItemById(id){ if(!id) return null;
  if(state.sheet){ for(const [k,v] of Object.entries(state.sheet)){ if(!v || !Array.isArray(v.items)) continue; const m=v.items.find(x=>x && String(x.id)===id); if(m) return {...m, sec:k}; }
    const bench=(state.sheet.buzz && Array.isArray(state.sheet.buzz.localBench)) ? state.sheet.buzz.localBench : [];
    const b=bench.find(x=>x && String(x.id)===String(id)); if(b) return Object.assign({}, b, {sec:'buzz'}); }
  if(typeof buzzTickerLocals==='function'){ const t=buzzTickerLocals().find(x=>x && String(x.id)===String(id)); if(t) return {id:t.id, title:t.title, source:t.source, link:t.link, recap:'', sec:'buzz'}; }
  if(typeof buzzRemix==='object' && buzzRemix){ for(const r of Object.values(buzzRemix)){ for(const st of Object.values(r||{})){ if(st && String(st.id)===String(id)) return Object.assign({}, st, {sec:'buzz'}); } } }
  return null; }
function summarize(t){ t=cleanText(String(t||'')); if(!t.trim()) return '';
  const rl=t.match(/(?:^|\n)\s*(?:➜\s*)?RECAP:\s*(.+)/i); if(rl) return clip180(rl[1]);
  const lines=t.split('\n').map(l=>l.trim()).filter(l=>l && !/^➜\s*(TAKE|BAIT|WHY)\b/i.test(l) && !/^🔊|^(IN|OUT)\s*:/i.test(l) && !/^~?\d+\s*s\b/.test(l))
    .map(l=>l.replace(/^[•\-–]\s*/,'').replace(/^🎙️?\s*SET UP:\s*/i,'').replace(/https?:\/\/\S+/g,'').trim()).filter(Boolean)
    .filter((l,i)=>{ const L=l.replace(/[^A-Za-z]/g,''); return !(i===0 && L.length>=4 && L.replace(/[^A-Z]/g,'').length/L.length>0.8); })   // drop an ALL-CAPS header line
    .map(l=>/[.!?]["'”’)]*$/.test(l)?l:l+'.');                                                                                             // bullets become sentences
  let txt=lines.join(' ').replace(/\s+/g,' ').trim(); if(!txt) return '';
  txt=txt.replace(/\b(No|St|Mr|Mrs|Ms|Dr|vs|Jr|Sr|Mt|Ft|U\.S)\.(?=\s)/g,'$1\u2024');   // keep abbreviations from ending a sentence
  const sents=(txt.match(/[^.!?]+[.!?]+["'”’)]*|[^.!?]+$/g)||[txt]).map(x=>x.replace(/\u2024/g,'.')); let out=sents[0].trim();
  if(sents[1] && (out+' '+sents[1].trim()).length<=180) out+=' '+sents[1].trim();
  return clip180(out); }
function clip180(t){ t=String(t).replace(/\s+/g,' ').trim(); return t.length>180 ? t.slice(0,178).replace(/\s+\S*$/,'')+'…' : t; }
function recapFor(e){ const k=e.key;
  try{
    if(k.startsWith('it:')){ const f=findItemById(k.slice(3)); if(f && f.recap) return clip180(f.recap); }
    if(k.startsWith('clip:') && state.sheet){ const id=k.slice(5); for(const g of ['clips','newsclips']){ const a=state.sheet[g] && state.sheet[g].clips; const c=Array.isArray(a) && a.find(x=>String(x.id)===id); if(c && c.recap) return clip180(c.recap); } }
    if(k.startsWith('sec:') && state.sheet){ const sec=k.split(':')[1]; const S=state.sheet[sec]; if(S && S.recap) return clip180(S.recap); const its=sheetItems(sec); const fl=cleanText((S&&S.content)||'').trim().split('\n')[0]||''; if(k.split(':').length===2 && its.length && its[0].recap && (normT(fl.replace(/^[^A-Za-z0-9]+/,'')).startsWith(normT(its[0].title)) || normT(its[0].title)===normT(fl))) return clip180(its[0].recap); }
  }catch(_){}
  return e.body ? (summarize(e.body)||clip180(e.body)) : ''; }
/* ---------- PWA ---------- */

/* v59p-aj-updated: popup when AJ's other device wrote a sync change, or when the app itself updated. */
var ajUpT=null, ajUpPrevFocus=null, ajUpAppOffered=false;
function hsAjSeen(){ try{ return JSON.parse(LS.getItem('hs:ajUpSeen')||'null'); }catch(e){ return null; } }
function hsAjSeenSet(rec){ try{ LS.setItem('hs:ajUpSeen', JSON.stringify(rec)); }catch(e){} }
function hsAjUpdatedHide(){
  const back=$('#ajUpBack'); if(!back) return;
  back.classList.remove('on');
  const rel=$('#ajUpReload'); if(rel) rel.hidden=true;
  clearTimeout(ajUpT); ajUpT=null;
  try{ if(ajUpPrevFocus && ajUpPrevFocus.focus) ajUpPrevFocus.focus({preventScroll:true}); }catch(e){}
  ajUpPrevFocus=null;
}
function hsAjReload(){
  if(typeof window.__hsAjReloadHook==='function'){ window.__hsAjReloadHook(); return; }
  if(window.__hsReloading) return; window.__hsReloading=true; location.reload();
}
function hsAjUpdatedShow(kind){
  const back=$('#ajUpBack'), title=$('#ajUpTitle'), why=$('#ajUpWhy'), rel=$('#ajUpReload'), ok=$('#ajUpOk');
  if(!back||!title) return false;
  const ban=$('#swBanner'); if(ban) ban.classList.remove('on');
  if(kind==='app'){ title.textContent='AJ updated just now.'; why.textContent='The app just updated. If the screen jumped, that was why.'; if(rel) rel.hidden=false; ajUpAppOffered=true; }
  else { title.textContent="AJ's doing an update."; why.textContent="Your shit's getting better."; if(rel) rel.hidden=true; }
  back.classList.add('on');
  if(!ajUpPrevFocus) ajUpPrevFocus=document.activeElement;
  setTimeout(()=>{ const b=(kind==='app'&&rel&&!rel.hidden)?rel:ok; if(b&&b.focus) b.focus({preventScroll:true}); },30);
  clearTimeout(ajUpT);
  ajUpT=setTimeout(hsAjUpdatedHide, 8000);
  return true;
}
function hsAjNoteFromPulled(list){
  const me=hsDevId(); const now=Date.now(); let best=null;
  for(const x of list||[]){
    if(!x || x.w!=='truce' || !x.d || x.d===me) continue;
    if(String(x.k||'').indexOf('pair:')===0) continue;
    if(!x.t || (now-x.t)>5*60*1000 || (x.t-now)>30000) continue;
    if(!best || x.t>best.t) best=x;
  }
  if(!best) return false;
  const id=best.d+':'+best.t;
  const seen=hsAjSeen();
  if(seen && seen.id===id) return false;
  hsAjSeenSet({id:id, t:best.t});
  hsAjUpdatedShow('sync');
  return true;
}
function hsOnSwControllerChange(){
  if(window.__hsReloading) return;
  hsAppNew();
}
/* +liveupdate: new app code can only start with a reload, so the page does it itself when nobody would notice: put away or untouched for 10 minutes,
   nothing playing, and never during the 6 to 10 AM show. It reopens in the same place. At most once every 30 minutes. */
let hsAppWaiting=false;
function hsAppNew(){ hsAppWaiting=true; }
function hsAppQuiet(){
  if(typeof hsIsPlaying==='function' && hsIsPlaying()) return false;
  const p=etParts(); if(p.dow>=1 && p.dow<=5 && p.hm>='05:30' && p.hm<'10:05') return false;
  return navigator.onLine!==false && Date.now()-Math.max(hsTouchAt, hsHiddenAt, hsOpenedAt)>=HS_LEFT_MS; }
const hsOpenedAt=Date.now(); let hsHiddenAt=0; document.addEventListener('visibilitychange',()=>{ hsHiddenAt=Date.now(); });
function hsAppTry(){
  if(!hsAppWaiting || window.__hsReloading || !hsAppQuiet()) return;
  try{ if(Date.now()-(+sessionStorage.getItem('hs:appAt')||0)<30*60000) return; sessionStorage.setItem('hs:appAt',String(Date.now())); if(window.__nl) __nl.leave(); }catch(e){ return; }
  hsAjReload(); }
setInterval(hsAppTry, 15000);
function hsOnSwOffer(reg, ban){
  if(!(reg && reg.waiting)) return;
  if(ban) ban.classList.remove('on'); hsAppNew();
}
(function hsAjBind(){
  const back=$('#ajUpBack'), ok=$('#ajUpOk'), rel=$('#ajUpReload');
  if(ok) ok.addEventListener('click',()=>{ hsAjUpdatedHide(); });
  if(rel) rel.addEventListener('click',()=>{ hsAjUpdatedHide(); hsAjReload(); });
  if(back) back.addEventListener('click',e=>{ if(e.target===back) hsAjUpdatedHide(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && back && back.classList.contains('on')){ e.preventDefault(); hsAjUpdatedHide(); } });
})();

function hsCheckForUpdate(fromUser){
  if(!isHttp || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.getRegistration().then(reg=>{
    if(!reg) return;
    if(reg.waiting){ try{ reg.waiting.postMessage({type:'SKIP_WAITING'}); }catch(e){} }
    return reg.update();
  }).catch(()=>{});
}
if(isHttp && 'serviceWorker' in navigator){
  const build=(document.querySelector('meta[name=hs-build]')||{}).content||'';
  const bn=$('#buildNote'); if(bn) bn.textContent='Build '+build; const hb=$('#hsBuild'); if(hb) hb.textContent=build;
  const ban=$('#swBanner');
  if(ban) ban.onclick=()=>{ ban.classList.remove('on'); location.reload(); };
  if(navigator.serviceWorker.controller){
    navigator.serviceWorker.addEventListener('controllerchange',()=>{ hsOnSwControllerChange(); });
  }
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(reg=>{
    const kick=w=>{ try{ w.postMessage({type:'SKIP_WAITING'}); }catch(e){} };
    const offer=()=>{ hsOnSwOffer(reg, ban); };
    if(reg.waiting){ kick(reg.waiting); setTimeout(offer,1500); }
    reg.addEventListener('updatefound',()=>{
      const w=reg.installing; if(!w) return;
      w.addEventListener('statechange',()=>{ if(w.state==='installed' && navigator.serviceWorker.controller){ kick(w); setTimeout(offer,1500); } });
    });
    document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ try{ reg.update(); }catch(e){} } });
    setInterval(()=>{ if(!document.hidden) try{ reg.update(); }catch(e){} }, 5*60*1000);
  }).catch(()=>{});
}

if(typeof migrateShiftBuckets==='function'){ migrateShiftBuckets(); if(typeof lsSet==='function'){ try{ lsSet('hs:reads', reads); lsSet('hs:linerUsed', linerUsed); lsSet('hs:air', air); }catch(e){} } }
if(typeof tick==='function') tick();
if(typeof renderShowTabs==='function') renderShowTabs();
if(typeof bindShowTabScrollFade==='function') bindShowTabScrollFade();
if(typeof renderBuildLabel==='function') renderBuildLabel();
loadIndex().then(()=>load(null)); loadDays(); loadSponsorDefaults(); loadCountdownDefaults(); loadStationReads(); loadGiveaways(); loadGuests(); if(typeof renderWeekCal==='function') renderWeekCal(); loadSchedules(); loadMovies(); loadTicker(); if(typeof studioqLoad==='function') studioqLoad();
/* ================= v58 round 1: station.json, Now/On deck, Show Ready, Courtney tab, top-story pieces,
   on-air timer, clip pad, audio ZIP, archive search, tomorrow preview, What's Missing, used/skipped export,
   song lock-in + song DB. All client-side; no AI, no secrets. ================= */
const R1_STATION_FB={version:0, logo:'z93-logo.png', studioLine:'231-929-4487', clocks:{
  truce:[{at:'06:00',title:'Mood Boost',sec:'mood'},{at:'07:00',title:'Daily Buzz top stories',sec:'buzz'},{at:'08:05',title:'Mental Health Minute',sec:'mental'},{at:'09:00',title:'9AM Flashback',sec:'flash'}],
  courtney:[{at:'10:08',title:'Midday Song Battle intro',sec:'battle'},{at:'11:03',title:'Keeping Up With Courtney: Hollywood News',sec:'kuwc'},{at:'11:20',title:'Midday Song Battle re-intro',sec:'battle'},{at:'11:30',title:'All Request Hour starts',sec:''},{at:'12:00',title:'Play the Midday Song Battle winner',sec:'battle'},{at:'12:30',title:"Lunchbox giveaway: Jimmy John's, two free subs, on the studio line",sec:'',trigger:'jj-lunchbox-1230'},{at:'13:30',title:'Random engagement question on the studio line',sec:'studioq'}],
  callie:[]}, triggerReads:[{id:'jj-lunchbox-1230',sponsor:'jimmy-johns-lunchbox',host:'courtney',days:[1,2,3,4,5],at:'12:30',windowMin:[-5,20],title:"Jimmy John's Lunchbox giveaway",read:"Courtney's Lunchbox, presented by Jimmy John's: call the studio line at 231-929-4487 for your chance to win two free Jimmy John's subs."}], voices:{}};
var r1St=lsGet('hs:station', null);
function r1Station(){ return (r1St && r1St.clocks) ? r1St : R1_STATION_FB; }
async function r1LoadStation(){
  if(isHttp){ try{ const j=await fetchJson('station.json'); if(j && j.clocks){ r1St=j; lsSet('hs:station', j); } }catch(e){} }
  const st=r1Station(); const img=document.querySelector('.blogo'); if(img && st.logo && img.getAttribute('src')!==st.logo) img.setAttribute('src', st.logo);
  if(Array.isArray(st.sponsors) && st.sponsors.length && !(spDefaults && Array.isArray(spDefaults.sponsors) && spDefaults.sponsors.length)){ spDefaults=Object.assign({}, st, {sponsors:st.sponsors}); refreshSponsorUI(true); }
  const bar=document.getElementById('r1Bar'); if(bar) bar.dataset.force='1';
  r1Paint();
  try{ hsMaybeWho(); b59PairBar(); }catch(e){}
}
const r1Truthy=v=>typeof v==='string' ? /^(true|1|yes)$/i.test(v.trim()) : !!v;
function r1Today(){ return etParts().date; }
function r1IsToday(){ return !state.date || state.mode==='latest' || state.date===r1Today(); }
function r1Mins(hm){ return hmMin(hm); }
function r1Clock(id){ const dow=etParts().dow; return (((r1Station().clocks)||{})[id]||[]).filter(x=>x && x.at && (!x.days || x.days.includes(dow))).map(x=>Object.assign({},x,{at:normHm(x.at)})).sort((a,b)=>hmMin(a.at)-hmMin(b.at)); }
function r1SlotKey(x){ return 'ck:'+x.at+':'+fnv(String(x.title||'')); }
function r1Aired(x){ const day=airDay(); if(day[r1SlotKey(x)]) return day[r1SlotKey(x)];
  if(x.trigger){ const tr=r1Trigger(x.trigger); if(tr && tr.sponsor && isRead(tr.sponsor)) return {t:readAt(tr.sponsor)}; }
  return null; }
function r1Trigger(id){ return (r1Station().triggerReads||[]).find(t=>t.id===id)||null; }
function r1Fmt(hm){ return fmt12(hm); }
function r1GoSec(sec){ if(!sec) return; if(!sectionList().find(x=>x.key===sec)){ toast('That card isn\'t on this tab today'); return; }
  state.tab=sec; tabPrefSave(sec); renderTabs(); renderView(); if(window.__nl){ __nl.asked(sec); return; }
  const v=$('#view'); window.scrollTo({top:Math.max(0, v.getBoundingClientRect().top+scrollY-stickyH()-8)}); }
function r1OpenTrigger(id){ const tr=r1Trigger(id); if(!tr) return; const sp=spById(tr.sponsor)||{id:tr.sponsor, name:tr.title, icon:'🥪'};
  $('#readTitle').textContent=(sp.icon||'⭐')+' '+(tr.title||sp.name);
  const copy=$('#readCopy'); copy.textContent=''; richText(copy, tr.read||sp.read||'');
  const t=$('#readTick'); t.innerHTML=''; if(spById(tr.sponsor)) t.append(tickButton(spById(tr.sponsor), ()=>{ r1Paint(); if(isRead(tr.sponsor)) setTimeout(()=>$('#readModal').classList.remove('on'),500); else r1OpenTrigger(id); }));
  const log=$('#readGvLog'); if(log) log.innerHTML='';
  $('#readModal').classList.add('on'); }
/* ---- Show Ready ---- */
function r1StaleSecs(){ const now=nowDate().getTime(); const out=[]; const s=state.sheet||{};
  for(const [k,v] of Object.entries(s)){ if(!v || typeof v!=='object' || !v.stale_after) continue; const t=Date.parse(v.stale_after); if(t && t<=now) out.push(k); }
  return out; }
function r1Issues(){
  const s=state.sheet; if(!s) return [{kind:'missing', text:'No sheet loaded'}];
  const prof=viewProfile(); const out=[];
  const need=new Set(r1Clock(prof).map(x=>x.sec).filter(x=>x && !['battle','kuwc','studioq'].includes(x)));
  if(prof==='truce') ['vibe','mood','buzz','clips'].forEach(k=>need.add(k));
  if(prof==='truce' && etParts().dow!==5) need.delete('offcharts');
  for(const k of need){ const v=s[k]; if(!v || !cleanText(v.content||'').trim() && !(v.items||[]).length && !(v.clips||[]).length) out.push({kind:'missing', sec:k, text:'Missing: '+((v&&v.title)||k)}); }
  if(prof==='courtney'){ const c=s.courtney||{};
    if(!(c.songBattle||[]).length) out.push({kind:'missing', sec:'battle', text:'Missing: Song Battle matchups'});
    if(!(c.hollywood||[]).length) out.push({kind:'missing', text:'Missing: Keeping Up With Courtney'});
    if(!(c.studioLine||[]).length) out.push({kind:'missing', text:'Missing: 1:30 studio-line question'}); }
  const clips=((s.clips||{}).clips)||[];
  clips.forEach(c=>{ if(!c.audio && !c.file) out.push({kind:'audio', sec:'clips', text:'No audio: '+String(c.title||c.id).slice(0,48)}); else if(c.ready===false) out.push({kind:'audio', sec:'clips', text:'Not ready: '+String(c.title||c.id).slice(0,48)}); });
  if(isHttp && clips.length && state.sheet && sheetIndex){ const ie=indexEntry(clipDate()); if(ie && Array.isArray(ie.files)){ clips.forEach(c=>{ const f=c.file||String(c.audio||'').split('/').pop(); if(f && !ie.files.includes(f)) out.push({kind:'audio', sec:'clips', text:'Not published: '+f}); }); } }
  r1StaleSecs().forEach(k=>out.push({kind:'stale', sec:k, text:'Stale (12h+): '+(((s[k]||{}).title)||k)}));
  return out; }
/* ---- strip under the section tabs: Now clock, On deck (next 3), trigger reads, Show Ready, preview ---- */
function r1Paint(){ if(hsHides('showClock')){ const b=document.getElementById('r1Bar'); if(b){ b.hidden=true; b.innerHTML=''; } return; } r1PaintCore(); try{ b59PaintTease(); }catch(e){} }
function r1PaintCore(){
  const bar=document.getElementById('r1Bar'); if(!bar) return;
  const p=etParts(); const prof=viewProfile(p); const now=hmMin(p.hm);
  const show=isShowDay(p) && r1IsToday();
  const clock=show?r1Clock(prof):[];
  const sig=[prof,p.hm,state.date,Object.keys(state.sheet||{}).join(','),JSON.stringify((state.sheet||{}).courtney||0).length,JSON.stringify(airDay()).length,Object.keys(reads||{}).length, JSON.stringify(reads[readKey('jimmy-johns-lunchbox')]||{}).length].join('|');
  if(bar.dataset.sig===sig && !bar.dataset.force) return; bar.dataset.sig=sig; delete bar.dataset.force;
  bar.innerHTML='';
  const past=clock.filter(x=>hmMin(x.at)<=now); const cur=past[past.length-1];
  const open=clock.filter(x=>!r1Aired(x));
  const next=open.filter(x=>hmMin(x.at)>now || (hmMin(x.at)>now-30)).filter(x=>x!==cur || !r1Aired(x)).slice(0,3);
  const done=clock.filter(x=>r1Aired(x));
  const row=h('div',{className:'r1row'});
  row.append(h('span',{className:'r1now'}, '🕒 NOW ', h('b',{}, (cur? cur.title+' ('+r1Fmt(cur.at)+')' : (clock.length? 'Before '+r1Fmt(clock[0].at)+' · '+clock[0].title : (show?'No clock for this tab':'Off day'))))));
  bar.append(row);
  if(next.length){ const deck=h('div',{className:'r1deck', role:'list', 'aria-label':'On deck'}); deck.append(h('span',{className:'r1lab'},'ON DECK'));
    for(const x of next){ const m=hmMin(x.at)-now; const due=m<=0; const soon=m>0 && m<=60;
      const tr=x.trigger?r1Trigger(x.trigger):null;
      const chip=h('div',{className:'r1chip'+(due?' due':soon?' soon':'')+(tr?' trig':''), role:'listitem'},
        h('button',{type:'button', className:'r1go', title:x.sec?'Open the card':'', on:{click:()=>{ tapHaptic(); if(tr) r1OpenTrigger(tr.id); else r1GoSec(x.sec); }}},
          h('span',{className:'r1t'}, r1Fmt(x.at)), h('span',{className:'r1n'}, (tr?'🥪 ':'')+x.title), h('span',{className:'r1m'}, due?(m===0?'now':(-m)+'m late'):(m<60?'in '+m+'m':'in '+Math.floor(m/60)+'h '+(m%60)+'m'))),
        h('button',{type:'button', className:'r1ok', 'aria-label':'Mark done: '+x.title, title:'Done (goes in the Show Wrap)', on:{click:()=>{ tapHaptic(); if(tr && spById(tr.sponsor)) setRead(tr.sponsor, true); else airSet(r1SlotKey(x), true, x.title, x.sec||'clock', true); bar.dataset.force='1'; r1Paint(); }}}, '✓'));
      deck.append(chip); }
    bar.append(deck); }
  if(done.length){ const d=h('details',{className:'r1done'}, h('summary',{}, '✓ '+done.length+' done this shift'));
    done.forEach(x=>{ const e=r1Aired(x); d.append(h('div',{className:'r1drow'}, r1Fmt(x.at)+' · '+x.title+(e&&e.t?' · aired '+fmtTime(e.t):''), h('button',{type:'button', className:'r1undo', on:{click:()=>{ if(x.trigger && r1Trigger(x.trigger)) setRead(r1Trigger(x.trigger).sponsor,false,true); else airSet(r1SlotKey(x), false); bar.dataset.force='1'; r1Paint(); }}}, 'Undo'))); });
    bar.append(d); }
  const tools=h('div',{className:'r1tools'});
  if(state.sheet && r1IsToday()){ const iss=r1Issues();
    const sr=h('details',{className:'r1ready'+(iss.length?' warn':' ok')}, h('summary',{}, iss.length?('⚠ Show Ready: '+iss.length+' to check'):'✅ Show ready'));
    iss.slice(0,12).forEach(i=>sr.append(h('button',{type:'button', className:'r1iss '+i.kind, on:{click:()=>r1GoSec(i.sec)}}, i.text)));
    tools.append(sr); }
  if(hmMin(p.hm)>=17*60) tools.append(h('button',{type:'button', className:'r1pill tmrw', on:{click:r1OpenPreview}}, '🌙 Tomorrow preview'));
  if(tools.childNodes.length) bar.append(tools);
  bar.hidden=!bar.childNodes.length;
}
/* ---- top stories: labeled rows, read time, Confirmed/Reported, pieces generated on tap, on-air timer ---- */
const R1_WPS=2.7;   // ~160 words a minute read on air
function r1Words(t){ return String(cleanText(t||'')).split(/\s+/).filter(Boolean).length; }
function r1ReadSec(it){ return Math.max(10, Math.round(r1Words([it.summary||it.recap||it.description||'', it.twist||'', it.take||''].join(' '))/R1_WPS)); }
function r1Mmss(s){ s=Math.max(0,Math.round(s)); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); }
function r1TopItems(sec){ const v=(state.sheet||{})[sec]; if(!v || !Array.isArray(v.items)) return [];
  const ids=Array.isArray(v.top_ids)?v.top_ids:[];
  const tops=v.items.filter(it=>it && (r1Truthy(it.top) || ids.includes(it.id)));
  return tops.sort((a,b)=>(+a.top_rank||ids.indexOf(a.id)+1||99)-(+b.top_rank||ids.indexOf(b.id)+1||99)); }
var r1Skip=lsGet('hs:r1Skip', {});
function r1SkipKey(){ return profileBucket(); }
function r1IsSkipped(id){ return !!(((r1Skip||{})[r1SkipKey()]||{})[id]); }
function r1SetSkip(id, title, sec, on){ const b=r1SkipKey(); r1Skip[b]=r1Skip[b]||{}; if(on) r1Skip[b][id]={t:new Date().toISOString(), title:String(title||'').slice(0,200), sec}; else delete r1Skip[b][id]; if(!Object.keys(r1Skip[b]).length) delete r1Skip[b]; r1Skip=pruneByDate(r1Skip, 14); lsSet('hs:r1Skip', r1Skip); }
function r1Voice(){ const v=((r1Station().voices)||{})[viewProfile()]; return v&&v.style?v.style:''; }
function r1Piece(kind, it){
  const title=readable(String(it.title||'')).replace(/\s+/g,' ').trim(); const tc=title.toLowerCase().replace(/(^|[\s:(“"-])([a-z])/g,(m,a,b)=>a+b.toUpperCase());
  const sum=String(cleanText(it.summary||it.recap||it.description||'')).split(/(?<=[.!?])\s+/)[0]||'';
  const line=spSettings().studioLine||r1Station().studioLine||'';
  if(kind==='tease' && typeof it.tease==='string' && it.tease.trim()) return cleanText(it.tease).trim();
  if(kind==='tease') return 'Coming up: '+tc+(it.twist?'. And there\'s a twist you won\'t see coming.':'. Stick around.');
  if(kind==='phone') return (it.take?'Our take: '+cleanText(it.take)+' ':'')+'What do you think about '+tc.replace(/[.!?]$/,'')+'? Call or text the studio line, '+line+'.';
  return tc+'. '+sum+' 📻 Z93';
}
var r1Asks=lsGet('hs:r1Ask', []);
function r1Ask(kind, it, sec){ r1Asks.push({at:new Date().toISOString(), date:r1Today(), profile:viewProfile(), kind, sec, id:it.id||'', title:String(it.title||'').slice(0,200)}); r1Asks=r1Asks.slice(-60); lsSet('hs:r1Ask', r1Asks); toast('Queued for Hot Sheet (in your Used/Skipped export)'); }
let r1Timer=null;
function r1TopBlock(sec){
  const tops=r1TopItems(sec); if(!tops.length) return null;
  const total=tops.reduce((n,it)=>n+r1ReadSec(it),0);
  const d=h('details',{className:'r1top', open:true}, h('summary',{}, '⭐ Rundown · '+tops.length+' top stories · about '+r1Mmss(total)+' on air'));
  const tbar=h('div',{className:'r1timer'}); d.append(tbar);
  const paintTimer=()=>{ tbar.innerHTML='';
    if(!r1Timer || r1Timer.sec!==sec){ tbar.append(h('button',{type:'button', className:'r1pill', on:{click:()=>{ tapHaptic(); r1Timer={sec, i:0, start:Date.now(), marks:[Date.now()], plan:tops.map(r1ReadSec)}; paintTimer(); }}}, '▶ Start on-air timer')); return; }
    const T=r1Timer; const el=(Date.now()-T.start)/1000; const planFrom=T.plan.slice(0,T.i).reduce((a,b)=>a+b,0), planTo=planFrom+T.plan[T.i];
    const storyEl=(Date.now()-T.marks[T.i])/1000;   // light = you moved on early; heavy = you're past this story's planned end
    const diff=el>planTo ? el-planTo : (T.i>0 && (T.marks[T.i]-T.start)/1000<planFrom-15 ? (T.marks[T.i]-T.start)/1000-planFrom : 0);
    const st=Math.abs(diff)<=15?'on time':diff>0?'heavy +'+r1Mmss(diff):'light −'+r1Mmss(-diff);
    tbar.append(h('span',{className:'r1tm '+(Math.abs(diff)<=15?'ok':diff>0?'heavy':'light')}, 'Story '+(T.i+1)+'/'+T.plan.length+' · this one '+r1Mmss(storyEl)+'/'+r1Mmss(T.plan[T.i])+' · total '+r1Mmss(el)+' of '+r1Mmss(planTo)+' · '+st),
      h('button',{type:'button', className:'r1pill', on:{click:()=>{ tapHaptic(); if(T.i<T.plan.length-1){ T.i++; T.marks.push(Date.now()); } else { toast('Segment done · '+r1Mmss((Date.now()-T.start)/1000)+' (planned '+r1Mmss(T.plan.reduce((a,b)=>a+b,0))+')'); r1Timer=null; } paintTimer(); }}}, T.i<T.plan.length-1?'Next ▸':'■ Done'),
      h('button',{type:'button', className:'r1undo', on:{click:()=>{ r1Timer=null; paintTimer(); }}}, 'Reset'));
    clearTimeout(paintTimer._t); paintTimer._t=setTimeout(()=>{ if(tbar.isConnected) paintTimer(); }, 1000); };
  paintTimer();
  tops.forEach((it,i)=>{
    const card=h('article',{className:'r1card'+(r1IsSkipped(it.id)?' skipped':'')});
    const tags=h('div',{className:'r1tags'}, h('span',{className:'r1rt'}, '⏱ '+r1Mmss(r1ReadSec(it))));
    if(it.verify) tags.append(h('span',{className:'r1v '+String(it.verify).toLowerCase()}, it.verify==='Confirmed'?'✔ Confirmed':'◐ Reported'));
    card.append(h('div',{className:'r1ct'}, (i+1)+'. '+readable(String(it.title||''))), tags);
    // the labeled Summary / W's / Twist / Take rows already render on the story card below (topStoryBlock, v55)
    const pieces=h('div',{className:'r1pieces', role:'tablist'}); const out=h('div',{className:'r1out', hidden:true});
    [['tease','Tease'],['phone','Phone topic'],['social','Social line']].forEach(([k,l])=>pieces.append(h('button',{type:'button', role:'tab', className:'r1ptab', on:{click:e=>{ tapHaptic(); pieces.querySelectorAll('.r1ptab').forEach(b=>b.classList.toggle('on', b===e.currentTarget)); out.hidden=false; out.innerHTML='';
      const txt=r1Piece(k,it); const v=r1Voice();
      out.append(h('div',{className:'r1ptxt'}, txt), h('div',{className:'r1pnote'}, 'Template from the story fields (no AI)'+(v?' · Voice: '+v:'')),
        h('div',{className:'r1prow'}, h('button',{type:'button', className:'r1pill', on:{click:()=>{ try{ navigator.clipboard.writeText(txt); toast('Copied'); }catch(_){ toast('Copy failed'); } }}}, '⧉ Copy'),
          h('button',{type:'button', className:'r1pill', on:{click:()=>r1Ask(k,it,sec)}}, '✍ Ask Hot Sheet to write it'))); }}}, l)));
    card.append(pieces, out);
    const act=h('div',{className:'r1act'}, airBtn('it:'+it.id, String(it.title||''), sec, true, it.summary||''),
      h('button',{type:'button', className:'r1skip'+(r1IsSkipped(it.id)?' on':''), on:{click:()=>{ tapHaptic(); const on=!r1IsSkipped(it.id); r1SetSkip(it.id, it.title, sec, on); card.classList.toggle('skipped', on); toast(on?'Skipped (Hot Sheet learns from this)':'Un-skipped'); }}}, r1IsSkipped(it.id)?'↩ Skipped':'⤼ Skip'));
    card.append(act); d.append(card); });
  return d; }
function r1CardTimes(root){ (root||document).querySelectorAll('#view .buzzcard').forEach(c=>{ if(c.querySelector('.r1rtc')) return;
  const body=c.cloneNode(true); body.querySelectorAll('.jokes,.jokesrow,details,button,.artrow').forEach(x=>x.remove());
  const sec=Math.max(5, Math.round(r1Words(body.textContent)/R1_WPS)); const hd=c.querySelector('.buzzhd')||c.firstElementChild||c;
  hd.append(h('span',{className:'r1rt r1rtc', title:'Read time at about 160 words a minute'}, ' ⏱ '+r1Mmss(sec))); }); }
function r1SecStamp(v){ if(!v || !v.as_of) return null; const t=Date.parse(v.as_of); if(!t) return null; const st=v.stale_after && Date.parse(v.stale_after)<=nowDate().getTime();
  return h('div',{className:'r1asof'+(st?' stale':'')}, (st?'⚠ Stale · ':'')+'As of '+fmtTime(new Date(t).toISOString())+(v.as_of_src==='file'?' (sheet time)':'')); }
/* ---- What's Missing: 3-5 scanned stories not on the sheet ---- */
function r1SheetBlob(){ const s=state.sheet||{}; const parts=[]; for(const [k,v] of Object.entries(s)){ if(!v||typeof v!=='object'||k==='weather') continue; parts.push(v.content||''); (v.items||[]).forEach(it=>parts.push(it.title||'', it.article_url||'')); }
  return normTick(cleanText(parts.join(' '))); }
function r1Missing(){
  const t=tickerCur; if(!t) return [];
  const blob=r1SheetBlob(); const savedT=new Set(Object.values(savedMap||{}).map(o=>normTick(o&&o.title||'')));
  const cand=[...((t.local||{}).picks||[]).map(x=>Object.assign({scope:'local'},x)), ...((t.national||{}).picks||[]).slice(0,6).map(x=>Object.assign({scope:'national'},x))];
  const out=[];
  for(const it of cand){ const nt=normTick(it.title); if(!nt || savedT.has(nt)) continue;
    const words=nt.split(' ').filter(w=>w.length>3); const hit=words.filter(w=>blob.includes(w)).length;
    if(words.length && hit/words.length>=0.6) continue;
    out.push(it); if(out.length>=5) break; }
  return out; }
function r1MissingStrip(){ const list=r1Missing(); if(list.length<1) return null;
  const d=h('details',{className:'r1miss'}, h('summary',{}, '🧩 What\'s missing? '+list.length+' scanned stories not on the sheet'));
  list.forEach(it=>{ const row=h('div',{className:'r1mrow'}, h('div',{className:'r1mt'}, (it.scope==='local'?'📍 ':'🇺🇸 ')+it.title, h('span',{className:'r1ms'}, ' · '+(it.source||'')+(it.votes>1?' +'+(it.votes-1):''))));
    row.append(h('button',{type:'button', className:'r1pill', on:{click:()=>{ tapHaptic(); const now=new Date().toISOString(); const k='m'+fnv(it.title||'')+Date.now().toString(36);
      savedMap[k]={at:now, src:'missing', title:it.title, url:it.link||'', note:(it.source||'')+(it.desc?': '+it.desc:''), cat:'buzz', upd:now, profile:profileId(), used:false}; saveStore(); renderTabs(); row.remove(); toast('Added to 📥 Saved for Show', ()=>{ delete savedMap[k]; saveStore(); renderTabs(); if(state.tab==='saved') rerender(); }); }}}, '＋ Add'));
    d.append(row); });
  return d; }
/* ---- Courtney: Keeping Up With Courtney, studio-line question, Song Battle matchups ---- */
function r1Court(){ const c=(state.sheet||{}).courtney; return (c && typeof c==='object')?c:null; }
function r1RenderHollywood(view){ const c=r1Court()||{}; const list=Array.isArray(c.hollywood)?c.hollywood:[];
  view.append(h('div',{className:'catline'}, '11:03 · Hollywood News'), h('h2',{}, '✨ Keeping Up With Courtney'));
  if(!list.length){ view.append(h('p',{className:'hint'}, 'Nothing from Hot Sheet yet for today.')); return; }
  list.forEach((it0,i)=>{ const id0=it0.id||('hw-'+i); const slot='kuwc:'+id0;
    const sw=storyResolve(slot, {id:id0, title:it0.headline||''}); const swapped=!!sw.remixed;   // v59p-chunk2: Swap replaces this card from the Hollywood bench
    const it=swapped?{id:'kw-'+fnv(String(sw.id)), headline:sw.title, summary:sw.body||sw.recap||sw.desc||'', article_url:sw.link||'', article_title:sw.source||'Article', jokes:[]}:it0;
    const id=swapped?it.id:id0;
    const card=h('article',{className:'r1card'+(r1IsSkipped(id)?' skipped':'')+(swapped?' swapped':''), 'data-kuwc-slot':slot});
    if(swapped) card.append(h('div',{className:'rxbar'}, h('span',{className:'rxinfo'}, '🔀 Swapped in · '+(sw.source||'bench')), h('button',{className:'rxback', type:'button', on:{click:()=>{ tapHaptic(); sxDay()[slot]={id:null, seen:(sxDay()[slot]||{}).seen||[]}; sxSave(); rerender(); }}}, '↩ Back to original')));
    card.append(h('div',{className:'r1ct'}, readable(String(it.headline||''))));
    const tags=h('div',{className:'r1tags'}, h('span',{className:'r1rt'}, '⏱ '+r1Mmss(r1ReadSec({summary:it.summary}))));
    const t=Date.parse(it.as_of||''); if(t){ const stale=nowDate().getTime()-t>=12*3600e3; tags.append(h('span',{className:'r1asof'+(stale?' stale':'')}, (stale?'⚠ ':'')+'As of '+fmtStamp(new Date(t).toISOString()))); }
    card.append(tags, h('p',{className:'r1sum'}, cleanText(it.summary||'')));
    if(it.article_url) card.append(h('div',{className:'ssrc'}, 'Source: ', h('a',{href:it.article_url, target:'_blank', rel:'noopener'}, it.article_title||'Article')));
    if(Array.isArray(it.jokes) && it.jokes.length){ const ul=h('ul',{className:'r1jokes'}); it.jokes.forEach(j=>ul.append(h('li',{}, '😂 '+cleanText(j)))); card.append(ul); }
    card.append(h('div',{className:'r1act'}, airBtn('cw:'+id, 'Keeping Up With Courtney: '+String(it.headline||''), 'kuwc', true, it.summary||''),
      h('button',{type:'button', className:'r1skip'+(r1IsSkipped(id)?' on':''), on:{click:()=>{ const on=!r1IsSkipped(id); r1SetSkip(id, it.headline, 'kuwc', on); card.classList.toggle('skipped', on); }}}, '⤼ Skip'),
      h('button',{type:'button', className:'r1swap rxbtn', title:'Swap in a fresh Hollywood story', on:{click:()=>{ tapHaptic(); const taken=list.map(x=>({title:x.headline||''})); const pick=storyNext('kuwc', slot, {id:id0, title:it0.headline||''});
        const onScreen=new Set([...document.querySelectorAll('#view [data-kuwc-slot] .r1ct')].map(e=>normT(e.textContent))); let p=pick; const seenT=new Set(); while(p && onScreen.has(normT(p.title)) && !seenT.has(p.id)){ seenT.add(p.id); sxDay()[slot]=Object.assign({}, sxDay()[slot]||{}, {seen:[...new Set([...((sxDay()[slot]||{}).seen||[]), String(p.id)])]}); p=storyNext('kuwc', slot, {id:id0, title:it0.headline||''}); }
        if(p && !onScreen.has(normT(p.title))) storyRemixTo('kuwc', slot, p); else toast('No more Hollywood stories on the bench'); }}}, '🔀 Swap')));
    if(typeof attachStoryAudio==='function') attachStoryAudio(card, Object.assign({}, it0, it, {id:id, title:it.headline||it.title||it0.headline||'', lines:[it.summary||it0.summary||''], desc:it.summary||it0.summary||'', article_url:it.article_url||it0.article_url||'', clipId:it.clipId||it0.clipId||it.clip_id||it0.clip_id}));   // v59p-audiobadge
    view.append(card); });
  const clips=Array.isArray(c.clips)?c.clips:[];
  const usedClips=new Set([...view.querySelectorAll('[data-clip-id], .sclipw[data-id]')].map(el=>String(el.getAttribute('data-clip-id')||el.getAttribute('data-id')||'')).filter(Boolean));   // v59p-audiobadge: paired clips stay on their story tile
  const leftover=clips.filter(cl=>{ const id=String(cl.id||''); return id && !usedClips.has(id); });
  if(leftover.length){ view.append(h('h3',{className:'r1h3'}, '🎧 Hollywood clips'));
    leftover.forEach(cl=>{ const url=clipAudioUrl(cl.file)||(cl.file?hsMediaBase()+'clips/'+clipDate()+'/'+cl.file:''); const w=h('div',{className:'r1card'}, h('div',{className:'r1ct'}, (cl.title||cl.file)+(cl.duration?' ('+cl.duration+')':'')));
      if(url){ const a=h('audio',{controls:true, preload:'none', src:url}); w.append(a); } else w.append(h('div',{className:'hint'}, 'No audio file'));
      w.append(h('div',{className:'r1act'}, airBtn('cwc:'+(cl.file||cl.title), 'Clip: '+(cl.title||cl.file), 'kuwc', true))); view.append(w); }); }
}
/* v59p-studioq: richer Studio Line Question (Courtney 1:30). Backward compatible with {question, followup}. */
var studioqOv=null;
var studioqRemix=lsGet('hs:studioqRemix', {});
var studioqPins=lsGet('hs:studioqPins', {});
var studioqHits=lsGet('hs:studioqHits', {events:[]});
if(!studioqHits || typeof studioqHits!=='object') studioqHits={events:[]};
if(!Array.isArray(studioqHits.events)) studioqHits.events=[];
const STUDIOQ_BUCKETS={news:'News hook',seasonal:'Seasonal',nostalgia:'Nostalgia / music',wyr:'Would you rather',confession:'Confession',local:'Local',poll:'Poll',hollywood:'Hollywood'};
function studioqToday(){ return (typeof r1Today==='function'?r1Today():(typeof etParts==='function'?etParts().date:'')); }
function studioqPruneMap(obj, n=14){ if(typeof pruneByDate==='function') return pruneByDate(obj, n);
  const dates=[...new Set(Object.keys(obj||{}).map(k=>String(k).slice(0,10)))].sort().slice(-n);
  return Object.fromEntries(Object.entries(obj||{}).filter(([k])=>dates.includes(String(k).slice(0,10)))); }
function studioqSaveRemix(){ studioqRemix=studioqPruneMap(studioqRemix,14); lsSet('hs:studioqRemix', studioqRemix); }
function studioqSavePins(){ studioqPins=studioqPruneMap(studioqPins,30); lsSet('hs:studioqPins', studioqPins); }
function studioqSaveHits(){ const ev=studioqHits.events||[]; studioqHits.events=ev.slice(-400); lsSet('hs:studioqHits', studioqHits); }
function studioqDay(){ const d=(typeof profileBucket==='function'?profileBucket():studioqToday()); studioqRemix[d]=studioqRemix[d]||{}; return studioqRemix[d]; }
function studioqPinDay(){ const d=(typeof profileBucket==='function'?profileBucket():studioqToday()); studioqPins[d]=studioqPins[d]||{}; return studioqPins[d]; }
function studioqWho(){ return (typeof profileId==='function'&&profileId())||(typeof viewProfile==='function'&&viewProfile())||'truce'; }
function studioqNorm(q,i){ if(q==null) q={}; if(typeof q!=='object' || Array.isArray(q)) q={question:String(q||'')};
  const followups=Array.isArray(q.followups)?q.followups.map(x=>String(x||'').trim()).filter(Boolean):(q.followup?[String(q.followup)]:[]);
  return {id:String(q.id||('sq-'+i)), bucket:String(q.bucket||''), question:String(q.question||''), setup:String(q.setup||''),
    followups, take:String(q.take||''), runSec:+q.runSec||0, article_url:q.article_url||q.link||'', article_title:q.article_title||'',
    textIn:String(q.textIn||''), fbPost:String(q.fbPost||''), sides:Array.isArray(q.sides)?q.sides.map(String):[], source:q._src||q.source||''}; }
function studioqSheetPack(){ const c=(typeof r1Court==='function'&&r1Court())||{};
  let items=Array.isArray(c.studioLine)?c.studioLine:[], bench=Array.isArray(c.studioLineBench)?c.studioLineBench:[];
  const ov=studioqOv, today=studioqToday();
  if(ov && Array.isArray(ov.items) && ov.items.length && (!ov.date || !today || ov.date===today)){ items=ov.items; if(Array.isArray(ov.bench)) bench=ov.bench; }
  return {items:items.map(studioqNorm), bench:bench.map(studioqNorm)}; }
function studioqAll(){ const p=studioqSheetPack(); const seen=new Set(); const out=[];
  const add=q=>{ if(!q||!q.id||seen.has(q.id)) return; seen.add(q.id); out.push(q); };
  p.items.forEach(add); p.bench.forEach(add); return {pack:p, all:out}; }
async function studioqLoad(){ if(typeof isHttp==='undefined'||!isHttp) return;
  const date=studioqToday();
  for(const name of [date?date+'-studioline.json':'', 'studioline.json']){ if(!name) continue;
    try{ const j=await fetchJson(name); if(j && (Array.isArray(j.items)||Array.isArray(j.studioLine))){ studioqOv={date:j.date||date, items:j.items||j.studioLine, bench:j.bench||[]}; break; } }catch(e){} }
  if(state.tab==='studioq' && typeof renderView==='function') renderView(); }
function studioqResolve(orig){ const st=studioqDay()[orig.id]; if(!st || !st.id) return orig;
  const {all}=studioqAll(); const hit=all.find(x=>x.id===String(st.id));
  return hit?Object.assign({}, hit, {remixed:true, slotId:orig.id}):orig; }
function studioqShownIds(){ const pack=studioqSheetPack();
  const ids=pack.items.map(q=>String((studioqDay()[q.id]&&studioqDay()[q.id].id)||q.id));
  return new Set(ids); }
function studioqNext(orig){ const {all}=studioqAll(); const bucket=orig.bucket||'';
  const taken=studioqShownIds(); taken.add(String(orig.id));
  const st=studioqDay()[orig.id]||{seen:[]}; const seen=new Set((st.seen||[]).map(String));
  if(st.id) taken.add(String(st.id)); seen.add(String(orig.id));
  const same=all.filter(q=>q.bucket && bucket && q.bucket===bucket);
  const fresh=same.filter(q=>!taken.has(q.id) && !seen.has(q.id));
  const rest=same.filter(q=>!taken.has(q.id) && q.id!==String(st.id||orig.id));
  return fresh[0]||rest[0]||null; }
function studioqRemixTo(slotId, pick){ const prev=studioqDay()[slotId]||{seen:[]};
  const seen=[...new Set([...(prev.seen||[]), String(pick.id)])];
  const undo={id:prev.id||null, seen:prev.seen||[]};
  studioqDay()[slotId]={id:String(pick.id), seen};
  studioqSaveRemix(); if(typeof renderView==='function') renderView();
  toast('🔀 Remixed: '+(pick.question||'question').slice(0,60), ()=>{ studioqDay()[slotId]=undo; studioqSaveRemix(); if(typeof renderView==='function') renderView(); }); }
function studioqIsPinned(id){ return !!studioqPinDay()[id]; }
function studioqTogglePin(q){ const d=studioqPinDay(); const who=studioqWho();
  if(d[q.id]) delete d[q.id]; else d[q.id]={at:new Date().toISOString(), by:who, id:q.id, question:String(q.question||'').slice(0,200)};
  studioqSavePins(); if(typeof renderView==='function') renderView(); }
function studioqHitRec(id){ return (studioqHits.events||[]).filter(e=>e && e.id===id); }
function studioqHitCount(id){ return studioqHitRec(id).reduce((n,e)=>n+(e.n||1),0) || ((studioqHits.byId&&studioqHits.byId[id]&&studioqHits.byId[id].n)||0); }
function studioqIsHit(id){ return studioqHitCount(id)>0 && !((studioqHits.cleared||{})[id]); }
function studioqToggleHit(q){ studioqHits.byId=studioqHits.byId||{}; studioqHits.cleared=studioqHits.cleared||{}; studioqHits.events=studioqHits.events||[];
  const who=studioqWho(); const at=new Date().toISOString();
  if(studioqIsHit(q.id)){ studioqHits.cleared[q.id]={at, by:who}; }
  else { delete studioqHits.cleared[q.id]; const rec=studioqHits.byId[q.id]||{id:q.id, question:String(q.question||'').slice(0,200), bucket:q.bucket||'', n:0, first:at, by:[]};
    rec.n=(rec.n||0)+1; rec.last=at; rec.question=String(q.question||rec.question||'').slice(0,200); rec.bucket=q.bucket||rec.bucket||'';
    rec.by=Array.isArray(rec.by)?rec.by:[]; rec.by.push({who, at}); studioqHits.byId[q.id]=rec;
    studioqHits.events.push({at, by:who, id:q.id, question:rec.question, bucket:rec.bucket, n:rec.n}); }
  studioqSaveHits(); if(typeof renderView==='function') renderView(); }
function studioqHitsText(){ const recs=Object.values((studioqHits.byId)||{}).filter(r=>r && r.n && !((studioqHits.cleared||{})[r.id]));
  recs.sort((a,b)=>(b.n||0)-(a.n||0) || String(b.last||'').localeCompare(String(a.last||'')));
  if(!recs.length) return 'Studio Line hits: none marked yet.';
  return recs.map(r=>{ const last=r.by&&r.by[r.by.length-1]; const who=last&&last.who?last.who:''; const when=r.last?((typeof fmtStamp==='function'?fmtStamp(r.last):r.last)):'';
    return '⭐ '+r.question+'  ['+(r.bucket||'?')+']  hits: '+(r.n||1)+(who?'  last: '+who:'')+(when?'  '+when:''); }).join('\n'); }
function studioqCopy(txt, msg){ if(typeof b59Copy==='function') return b59Copy(txt, msg||'Copied');
  try{ navigator.clipboard.writeText(txt); toast(msg||'Copied'); }catch(_){ toast('Copy failed'); } }
function studioqAired(id){ return (typeof airEntryFor==='function')?!!airEntryFor('sq:'+id):false; }
function studioqBestFor(profile, shift){ const {all}=studioqAll(); if(!all.length) return null;
  const pid=String(profile||studioqWho()||'callie');
  let shiftId=''; if(shift && typeof shift==='object') shiftId=String(shift.id||shift.shift||'');
  else shiftId=String(shift||'');
  const afternoon=(pid==='callie' || shiftId==='callie' || /14:00|2-7|14-19/.test(shiftId));
  const timely=afternoon?{local:3,seasonal:3,nostalgia:2,poll:2,hollywood:2,news:1,wyr:1,confession:1}:{news:2,hollywood:2,seasonal:2,local:2,poll:1,nostalgia:1,wyr:1,confession:1};
  let best=null, bestS=-1;
  all.forEach((q,i)=>{ let s=0; s+=(studioqHitCount(q.id)||0)*100; if(!studioqAired(q.id) && !(typeof r1IsSkipped==='function' && r1IsSkipped(q.id))) s+=40; s+=(timely[q.bucket]||0)*10; if(q.take) s+=2; if(s>bestS){ bestS=s; best=q; } });
  return best; }
function studioqOrdered(){ const pack=studioqSheetPack();
  const rows=pack.items.map((orig,i)=>{ const shown=studioqResolve(orig); return {orig, shown, i}; });
  const pinAt=id=>{ const r=studioqPinDay()[id]; return r&&r.at?r.at:''; };
  rows.sort((a,b)=>{ const ap=studioqIsPinned(a.shown.id)?1:0, bp=studioqIsPinned(b.shown.id)?1:0; if(ap!==bp) return bp-ap; if(ap) return String(pinAt(b.shown.id)).localeCompare(String(pinAt(a.shown.id))); return a.i-b.i; });
  return rows; }
function studioqCard(row){ const orig=row.orig, q=row.shown, id=q.id, line=spSettings().studioLine||'';
  const skipped=(typeof r1IsSkipped==='function' && r1IsSkipped(id));
  const card=h('article',{className:'r1card sqcard'+(skipped?' skipped':'')+(q.remixed?' remixed':''), 'data-sq-id':id, 'data-sq-slot':orig.id, 'data-sq-bucket':q.bucket||''});
  const tags=h('div',{className:'r1tags sqtags'});
  if(q.bucket) tags.append(h('span',{className:'sqchip sq-'+q.bucket}, STUDIOQ_BUCKETS[q.bucket]||q.bucket));
  if(q.runSec) tags.append(h('span',{className:'r1rt'}, '⏱ '+(typeof r1Mmss==='function'?r1Mmss(q.runSec):q.runSec+'s')));
  else if(typeof r1Mmss==='function') tags.append(h('span',{className:'r1rt'}, '⏱ '+r1Mmss(Math.max(20, Math.round(((q.setup+' '+q.question+' '+(q.followups||[]).join(' ')+' '+q.take).split(/\s+/).filter(Boolean).length)/2.7)))));
  if(q.remixed) tags.append(h('span',{className:'sqchip sqremix'}, 'Remixed'));
  card.append(tags);
  if(q.setup) card.append(h('div',{className:'sqsetup'}, q.setup));
  card.append(h('div',{className:'r1q'}, cleanText(q.question||'')));
  if(q.sides && q.sides.length){ const ul=h('ul',{className:'sqsides'}); q.sides.forEach(s=>ul.append(h('li',{}, String(s)))); card.append(ul); }
  if(q.followups && q.followups.length){ const fu=h('div',{className:'sqfu'}, h('div',{className:'sqlab'}, 'Follow-ups')); q.followups.forEach(f=>fu.append(h('div',{className:'r1sum'}, cleanText(f)))); card.append(fu); }
  else if(orig.followups && !q.followups) {}
  if(q.take) card.append(h('div',{className:'sqtake'}, h('span',{className:'sqlab'}, 'Our take'), ' '+cleanText(q.take)));
  if(q.article_url) card.append(h('div',{className:'ssrc'}, 'Source: ', h('a',{href:q.article_url, target:'_blank', rel:'noopener'}, q.article_title||'Article')));
  const extras=h('div',{className:'sqextras'});
  const fold=(lab, txt)=>{ if(!txt) return; const d=h('details',{className:'sqfold'}, h('summary',{}, lab), h('div',{className:'sqfoldtxt'}, txt),
    h('button',{type:'button', className:'r1pill sqcopy', on:{click:()=>{ tapHaptic(); studioqCopy(txt, lab+' copied'); }}}, '⧉ Copy')); extras.append(d); };
  fold('Text-in', q.textIn||('Text '+(line||'the studio line')+': '+(q.question||'')));
  fold('Facebook post', q.fbPost||((q.question||'')+' Call or text '+(line||'the studio line')+'.'));
  card.append(extras);
  const act=h('div',{className:'r1act sqact'},
    airBtn('sq:'+id, 'Studio line: '+String(q.question||''), 'studioq', true, [q.setup,q.question].filter(Boolean).join(' — ')),
    h('button',{type:'button', className:'rxbtn sqremixbtn', title:'Swap in the next question from this bucket', on:{click:()=>{ tapHaptic(); const pick=studioqNext(orig); if(pick) studioqRemixTo(orig.id, pick); else toast('No more questions in this bucket'); }}}, '🔀 Remix'),
    h('button',{type:'button', className:'r1skip'+(skipped?' on':''), on:{click:()=>{ tapHaptic(); const on=!skipped; if(typeof r1SetSkip==='function') r1SetSkip(id, q.question, 'studioq', on); card.classList.toggle('skipped', on); toast(on?'Skipped (Hot Sheet learns from this)':'Un-skipped'); }}}, skipped?'↩ Skipped':'⤼ Skip'),
    h('button',{type:'button', className:'r1pill sqpin'+(studioqIsPinned(q.id)?' on':''), title:'Pin to the top (synced)', on:{click:()=>{ tapHaptic(); studioqTogglePin(q); }}}, studioqIsPinned(q.id)?'📌 Pinned':'📌 Pin favorite'),
    h('button',{type:'button', className:'r1pill sqhit'+(studioqIsHit(q.id)?' on':''), title:'Mark as a hit so prep learns what works (synced)', on:{click:()=>{ tapHaptic(); studioqToggleHit(q); }}}, studioqIsHit(q.id)?'⭐ Hit':'⭐ Hit')
  );
  card.append(act);
  return card; }
function r1RenderStudioQ(view){ const line=spSettings().studioLine||'';
  const head=h('div',{className:'sqhead'});
  head.append(h('div',{className:'catline'}, '1:30 · Studio line '+line), h('h2',{}, '📞 Studio Line Question'));
  const tools=h('div',{className:'sqtools'},
    h('button',{type:'button', className:'r1pill', title:'Copy the hit log for prep', on:{click:()=>{ tapHaptic(); studioqCopy(studioqHitsText(), 'Hits copied'); }}}, '📋 Copy hits'));
  head.append(tools); view.append(head);
  const rows=studioqOrdered();
  if(!rows.length){ view.append(h('p',{className:'hint'}, 'No questions from Hot Sheet yet for today.')); return; }
  view.append(h('p',{className:'hint'}, 'Call or text '+line+'. Three questions up top. Remix swaps in another from the same bucket (undo in the toast). Pin stays on this host today and syncs. Mark a hit so prep can see what worked.'));
  const top=rows.slice(0,3), rest=rows.slice(3);
  const topBox=h('div',{className:'sqtop', 'data-sq-top':'1'}); top.forEach(r=>topBox.append(studioqCard(r))); view.append(topBox);
  if(rest.length){ const more=h('details',{className:'sqmore'}, h('summary',{}, 'More questions · '+rest.length)); rest.forEach(r=>more.append(studioqCard(r))); view.append(more); } }
function r1CourtBattle(view){ const c=r1Court(); const list=c&&Array.isArray(c.songBattle)?c.songBattle:[]; if(!list.length) return;
  const box=h('div',{className:'r1battle'}, h('div',{className:'splab'}, 'Today\'s matchups from Hot Sheet'));
  list.forEach(m=>{ const a=m.a||{}, b=m.b||{}; const t=x=>(x.title||'')+(x.artist?' — '+x.artist:'');
    box.append(h('div',{className:'r1card'}, h('div',{className:'r1ct'}, t(a)+'  vs.  '+t(b)), m.angle?h('div',{className:'r1sum'}, m.angle):null,
      h('button',{type:'button', className:'r1pill', on:{click:()=>{ tapHaptic(); r1Unlock('battleA',true); r1Unlock('battleB',true); songLock('battleA', t(a)); songLock('battleB', t(b)); }}}, '🔒 Use this matchup'))); });
  view.append(box); }
/* ---- Clip pad: color by type, length + talk-up, one page per host ---- */
let r1PadPage=null;
/* +padcolor: pad buttons only have colors for these kinds; map aliases and fall back so no button is ever left black */
const R1_PAD_KINDS=['opener','trending','comedy','late-night','news','guest'];
const R1_PAD_ALIAS={supercut:'opener',latenight:'late-night','late night':'late-night',standup:'comedy','stand-up':'comedy',interview:'guest',artist:'guest',celebrity:'guest',station:'guest',sounder:'guest',buffer:'trending',pets:'trending',viral:'trending',sports:'news'};
function r1PadKind(k,c){ k=String(k||'').toLowerCase().trim().replace(/_/g,'-'); if(R1_PAD_ALIAS[k]) k=R1_PAD_ALIAS[k]; if(R1_PAD_KINDS.includes(k)) return k;
  const t=((c&&c.slot||'')+' '+(c&&c.title||'')+' '+k).toUpperCase();
  return /SUPERCUT|OPENER/.test(t)?'opener':/LATE-?\s?NIGHT|KIMMEL|FALLON/.test(t)?'late-night':/STAND-?\s?UP|COMEDY|DRY BAR/.test(t)?'comedy':/NEWS|ANCHOR|CNN|ABC|FOX/.test(t)?'news':/INTERVIEW|GUEST/.test(t)?'guest':'trending'; }
function r1ClipKind(c){ if(c.kind) return r1PadKind(c.kind,c); const t=((c.slot||'')+' '+(c.title||'')).toUpperCase();
  return /SUPERCUT|OPENER/.test(t)?'opener':/LATE-?\s?NIGHT|KIMMEL|FALLON/.test(t)?'late-night':/STAND-?\s?UP|COMEDY|DRY BAR/.test(t)?'comedy':/NEWS|ANCHOR|CNN|ABC|FOX/.test(t)?'news':'trending'; }
function r1ClipDur(c){ const s=typeof clipSecsOf==='function'?clipSecsOf(c):0; if(s && typeof fmt==='function') return fmt(s); if(c.duration && !/^\d+(\.\d+)?$/.test(String(c.duration))) return c.duration; const m=String(c.title||'').match(/\((?:TIGHT\s+)?(\d+:\d{2})\)/i); return m?m[1]:''; }
function hsClipFileOf(c){ return String((c&&(c.file||c.audio||c.path||c.id))||'').split('/').pop(); }
function hsDedupeClips(list){ const seen=new Set(), out=[];
  for(const c of (list||[])){ if(!c) continue; const f=hsClipFileOf(c); const id=String(c.id||''); const k=id||f; if(!k || seen.has(k) || (f && seen.has(f))) continue; if(id) seen.add(id); if(f) seen.add(f); out.push(c); }
  return out; }
/* v59p-fullaudio: every profile / pad tab gets the full daily trending list (shared clips + any court-* still sitting on courtney.clips). No per-host filter. */
function hsAllTrendingClips(){ const main=(((state.sheet||{}).clips||{}).clips||[]); const court=((typeof r1Court==='function'&&r1Court())||{}).clips||[]; return hsDedupeClips([].concat(main, court)); }
function hsTomorrowDate(){ const d=(typeof clipDate==='function'&&clipDate())||((typeof etParts==='function'&&etParts().date)||''); return (typeof dateAdd==='function'&&d)?dateAdd(d,1):''; }
function hsTomorrowLabel(d){ d=d||hsTomorrowDate();
  try{ const [Y,M,D]=String(d).split('-').map(Number); const dt=new Date(Date.UTC(Y,(M||1)-1,D||1));
    const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return days[dt.getUTCDay()]+' '+months[dt.getUTCMonth()]+' '+dt.getUTCDate(); }
  catch(e){ return d||'Tomorrow'; } }
function hsTomorrowClips(){ const d=hsTomorrowDate(); if(!d) return []; if(state._tmrDate===d) return state._tmrClips||[]; return []; }
function hsWantTomorrowClips(){ const d=hsTomorrowDate(); if(!d || typeof fetchJson!=='function') return;
  if(state._tmrDate===d && state._tmrTried) return;
  state._tmrDate=d; state._tmrTried=true;
  Promise.resolve(fetchJson(d+'-hot-sheet.json')).then(j=>{
    const main=(((j||{}).clips||{}).clips||[]); const court=(((j||{}).courtney||{}).clips||[]);
    state._tmrClips=hsDedupeClips([].concat(main, court)); state._tmrDate=d; state._tmrTried=true;
    if(state._tmrClips.length && typeof rerender==='function') try{ rerender(); }catch(e){}
  }).catch(()=>{ state._tmrClips=state._tmrClips||[]; }); }
function r1ClipPad(view){
  const page=r1PadPage||viewProfile(); const wrap=h('div',{className:'r1pad'});
  const tabs=h('div',{className:'r1padtabs'}); SHOW_TABS.forEach(t=>tabs.append(h('button',{type:'button', className:'r1ptab'+(t.id===page?' on':''), on:{click:()=>{ r1PadPage=t.id; rerender(); }}}, t.label)));
  tabs.append(h('button',{type:'button', className:'r1pill r1zip', on:{click:r1DownloadZip}}, '⬇ Today\'s audio (ZIP)'));
  wrap.append(tabs);
  const list=hsAllTrendingClips();   /* v59p-fullaudio: same full list on every host tab */
  const grid=h('div',{className:'r1grid'});
  if(!list.length) grid.append(h('div',{className:'hint'}, 'No clips on this page today.'));
  airedLast(list, c=>({id:c.id, file:c.file, audio:c.audio})).forEach(c=>{ const id=String(c.id||c.file||''); const kind=r1ClipKind(c); const dur=r1ClipDur(c); const used=c.id?clipUsed({id:c.id, file:c.file, audio:c.audio}):false;
    const who=typeof clipPerformerOf==='function'?clipPerformerOf(c):''; const comedy=typeof clipIsComedy==='function'?clipIsComedy(c):kind==='comedy';
    grid.append(h('button',{type:'button', className:'r1padbtn k-'+kind+(used?' used':''), title:String(c.title||''), on:{click:()=>{ tapHaptic();
      const el=document.querySelector('.clc[data-id="'+CSS.escape(id)+'"]'); const pp=el&&el.querySelector('.pp');
      if(pp){ pp.click(); } else { const url=clipAudioUrl(c.audio||c.file); if(url){ const a=new Audio(url); a.dataset.clip=id; a.play().catch(()=>{}); } else toast('No audio for this clip'); } }}},
      h('span',{className:'r1pk'}, kind.replace('-',' ')), h('span',{className:'r1pt'}, String(c.title||c.file||'Clip').replace(/\s*\((?:TIGHT\s+)?\d+:\d{2}\)\s*$/i,'').slice(0,60)),
      who?h('span',{className:'r1pwho'}, who):(comedy?h('span',{className:'r1pwho missing'}, 'Comedian: ?'):null),
      h('span',{className:'r1pd'}, (dur?'⏱ '+dur:'')+(c.intro_sec?' · talk-up '+r1Mmss(c.intro_sec):'')+(used?' · ✓ aired':'')))); });
  wrap.append(grid);
  try{ if(typeof hsWantTomorrowClips==='function') hsWantTomorrowClips();
    const tmr=(typeof hsTomorrowClips==='function'&&hsTomorrowClips())||[];
    if(tmr.length){ wrap.append(h('div',{className:'nsub r1tmrhead'}, (typeof hsTomorrowLabel==='function'?hsTomorrowLabel():'Tomorrow')));
      const grid2=h('div',{className:'r1grid r1tmr'});
      airedLast(tmr, c=>({id:c.id, file:c.file, audio:c.audio})).forEach(c=>{ const id=String(c.id||c.file||''); const kind=r1ClipKind(c); const dur=r1ClipDur(c);
        grid2.append(h('button',{type:'button', className:'r1padbtn k-'+kind, title:String(c.title||''), on:{click:()=>{ if(typeof tapHaptic==='function') tapHaptic();
          const url=clipAudioUrl(c.audio||c.file); if(url){ const a=new Audio(url); a.dataset.clip=id; a.play().catch(()=>{}); } else if(typeof toast==='function') toast('No audio for this clip'); }}},
          h('span',{className:'r1pk'}, kind.replace('-',' ')), h('span',{className:'r1pt'}, String(c.title||c.file||'Clip').replace(/\s*\((?:TIGHT\s+)?\d+:\d{2}\)\s*$/i,'').slice(0,60)),
          h('span',{className:'r1pd'}, dur?'⏱ '+dur:''))); });
      wrap.append(grid2); }
  }catch(e){}
  view.append(wrap); }
/* ---- Download today's audio: published ZIP if the publish step built one, else built here (stored ZIP) ---- */
const R1_CRC=(()=>{ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })();
function r1Crc(u8){ let c=0xFFFFFFFF; for(let i=0;i<u8.length;i++) c=R1_CRC[(c^u8[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function r1Zip(files){ const enc=new TextEncoder(); const parts=[], cen=[]; let off=0;
  for(const f of files){ const name=enc.encode(f.name), data=f.data, crc=r1Crc(data);
    const lh=new DataView(new ArrayBuffer(30)); lh.setUint32(0,0x04034b50,true); lh.setUint16(4,20,true); lh.setUint32(14,crc,true); lh.setUint32(18,data.length,true); lh.setUint32(22,data.length,true); lh.setUint16(26,name.length,true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch=new DataView(new ArrayBuffer(46)); ch.setUint32(0,0x02014b50,true); ch.setUint16(4,20,true); ch.setUint16(6,20,true); ch.setUint32(16,crc,true); ch.setUint32(20,data.length,true); ch.setUint32(24,data.length,true); ch.setUint16(28,name.length,true); ch.setUint32(42,off,true);
    cen.push(new Uint8Array(ch.buffer), name); off+=30+name.length+data.length; }
  const csize=cen.reduce((n,a)=>n+a.length,0); const end=new DataView(new ArrayBuffer(22)); end.setUint32(0,0x06054b50,true); end.setUint16(8,files.length,true); end.setUint16(10,files.length,true); end.setUint32(12,csize,true); end.setUint32(16,off,true);
  return new Blob([...parts, ...cen, new Uint8Array(end.buffer)], {type:'application/zip'}); }
async function r1DownloadZip(){
  const d=clipDate()||r1Today(); const name=d+'-z93-audio.zip';
  const save=(blob)=>{ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; document.body.append(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 4000); };
  if(isHttp){ try{ const r=await fetch('audio/'+name, {cache:'no-store'}); if(r.ok && /zip|octet/.test(r.headers.get('content-type')||'zip')){ save(await r.blob()); return; } }catch(e){} }
  const list=[...(((state.sheet||{}).clips||{}).clips||[]), ...((r1Court()||{}).clips||[])];
  const urls=[...new Set(list.map(c=>clipAudioUrl(c.audio||c.file)).filter(u=>u && !/^data:/.test(u)))];
  if(!urls.length){ toast('No published audio for '+d); return; }
  toast('Building ZIP of '+urls.length+' clips…'); const files=[];
  for(const u of urls){ try{ const r=await fetch(u); if(r.ok) files.push({name:decodeURIComponent(u.split('/').pop()), data:new Uint8Array(await r.arrayBuffer())}); }catch(e){} }
  if(!files.length){ toast('Could not fetch the clips'); return; }
  save(r1Zip(files)); toast('⬇ '+files.length+' clips zipped'); }
/* ---- modal (archive search, tomorrow preview, exports) ---- */
function r1Modal(title, body){ $('#r1ModalTitle').textContent=title; const b=$('#r1ModalBody'); b.innerHTML=''; b.append(body); $('#r1Modal').classList.add('on'); }
let r1Arch=null;
async function r1OpenArchive(){ const box=h('div',{}); const inp=h('input',{type:'search', className:'r1search', placeholder:'Search past sheets, clips and songs', 'aria-label':'Search the archive'}); const res=h('div',{className:'r1res'}, 'Loading…');
  box.append(inp, res); r1Modal('🔎 Did we already do this?', box); setTimeout(()=>inp.focus(), 50);
  if(!r1Arch){ try{ r1Arch=await fetchJson('archive-index.json'); }catch(e){ r1Arch={rows:[]}; } }
  const draw=()=>{ const q=normTick(inp.value); const toks=q.split(' ').filter(Boolean); res.innerHTML='';
    const rows=(r1Arch.rows||[]).filter(r=>!isAjsBits(r.s,{title:r.t}) && (!toks.length || toks.every(t=>normTick(r.t+' '+r.s+' '+r.k+' '+r.d).includes(t)))).slice(0,60);
    if(!rows.length){ res.append(h('div',{className:'hint'}, toks.length?'Not in the last '+(r1Arch.days||0)+' sheets.':'No archive yet.')); return; }
    rows.forEach(r=>res.append(h('div',{className:'r1arow'}, h('span',{className:'r1ad'}, nice(r.d)), h('span',{className:'r1ak'}, r.k==='song'?'🎵':r.k==='clip'?'🎧':'📰'), ' ', r.u && /^https?:/.test(r.u)?h('a',{href:r.u, target:'_blank', rel:'noopener'}, r.t):r.t, h('span',{className:'r1ms'}, ' · '+r.s)))); };
  inp.addEventListener('input', draw); draw(); }
async function r1OpenPreview(){ let j=null; try{ j=await fetchJson('tomorrow-preview.json'); }catch(e){}
  const box=h('div',{});
  if(!j || !Array.isArray(j.items)){ box.append(h('p',{className:'hint'}, 'No preview published yet.')); r1Modal('🌙 Tomorrow', box); return; }
  box.append(h('div',{className:'hint'}, 'For '+nice(j.for)+' · built from schedules and data, no research'));
  const groups={clock:'🕒 Clock', guest:'🎙 Guests', giveaway:'🎟 Giveaways', sponsor:'⭐ Sponsor reads', segment:'📻 Segments', day:'📅 Days of note', countdown:'⏱ Countdowns', birthday:'🎂 Birthdays', thisday:'📜 This day', flashback:'🎵 Flashback'};
  for(const [k,l] of Object.entries(groups)){ const its=j.items.filter(x=>x.kind===k && (k!=='clock' || !x.host || x.host===viewProfile())); if(!its.length) continue;
    box.append(h('h3',{className:'r1h3'}, l)); its.forEach(x=>box.append(h('div',{className:'r1arow'}, x.time?h('b',{}, (/^\d\d:\d\d$/.test(x.time)?fmt12(x.time):x.time)+' '):null, x.title, x.note?h('span',{className:'r1ms'}, ' · '+x.note):null))); }
  r1Modal('🌙 Tomorrow preview', box); }
/* ---- Used/Skipped export (Hot Sheet ranks tomorrow from it) ---- */
function r1UsedDoc(){ const d=r1Today(); const aired=[];
  for(const [b,items] of Object.entries(air||{})){ if(parseBucketDate(b).date!==d) continue; for(const [k,e] of Object.entries(items||{})) aired.push({key:k, title:e.title, sec:e.sec, at:e.t, shift:e.sh||parseBucketDate(b).shift||'truce'}); }
  const clips={used:[], played:[]}; for(const [b,m] of Object.entries(clipState||{})){ if(b.slice(0,10)!==d) continue; for(const [id,o] of Object.entries(m||{})){ if(o.u) clips.used.push(id); if(o.p||o.s) clips.played.push(id); } }
  const skipped=[]; for(const [b,m] of Object.entries(r1Skip||{})){ if(b.slice(0,10)!==d) continue; for(const [id,o] of Object.entries(m||{})) skipped.push(Object.assign({id, profile:b.split('#')[1]||'truce'}, o)); }
  const tops=[]; for(const sec of ['buzz','gta6']) r1TopItems(sec).forEach(it=>{ const k='it:'+it.id; tops.push({id:it.id, sec, title:it.title, aired:aired.some(a=>a.key===k), skipped:skipped.some(s=>s.id===it.id)}); });
  const added=Object.entries(savedMap||{}).filter(([,o])=>o && o.src==='missing' && String(o.at||'').slice(0,10)<=d).map(([id,o])=>({id, title:o.title, url:o.url, used:!!o.used}));
  return {version:1, date:d, generated:new Date().toISOString(), build:(document.querySelector('meta[name=hs-build]')||{}).content||'', aired, clips, skipped, topStories:tops, addedFromMissing:added, songLocks:Object.entries(r1Locks).filter(([k])=>k.startsWith(d)).map(([k,o])=>({slot:k, title:o.title, artist:o.artist})), askHotSheet:r1Asks.filter(a=>a.date===d)}; }
function r1ExportUsed(){ download(r1Today()+'-used-skipped.json', r1UsedDoc()); toast('⬇ Used/Skipped saved'+(syncCfg?' (also syncs)':'')); }
/* ---- song lock-in (durable, keyed by date|profile|slot), song DB autocomplete, iTunes queue ---- */
var r1Locks=lsGet('hs:songLocks', {});
function r1LockKey(key){ return etParts().date+'|'+(profileId()||'truce')+'|'+key; }
function r1LockGet(key){ return (r1Locks||{})[r1LockKey(key)]||null; }
function r1LockSet(key, st){ r1Locks[r1LockKey(key)]={title:st.title||'', artist:st.artist||'', id:st.id||'', snap:st.snap||{}, at:Date.now()};
  const keep=[...new Set(Object.keys(r1Locks).map(k=>k.slice(0,10)))].sort().slice(-14); r1Locks=Object.fromEntries(Object.entries(r1Locks).filter(([k])=>keep.includes(k.slice(0,10)))); lsSet('hs:songLocks', r1Locks); }
function r1Unlock(key, quiet){ delete r1Locks[r1LockKey(key)]; lsSet('hs:songLocks', r1Locks); const st=skDay()[key]; if(st){ st.locked=false; skDay()[key]=st; skSave(); } if(!quiet) rerender(); }
var r1SongDb=null;
async function r1LoadSongDb(){ if(r1SongDb) return r1SongDb; try{ const j=isHttp?await fetchJson('song-db.json'):null; r1SongDb=(j&&j.songs)||[]; }catch(e){ r1SongDb=[]; }
  const dl=document.getElementById('r1SongList'); if(dl && !dl.childNodes.length){ const seen=new Set(); [...r1SongDb, ...allSongList()].forEach(s=>{ const v=(s.title||'')+' — '+(s.artist||''); if(!s.title||seen.has(v)) return; seen.add(v); dl.append(h('option',{value:v})); }); }
  return r1SongDb; }
function r1DbMatchTyped(raw){ const n=normT(raw); if(!n || !r1SongDb) return null;
  return r1SongDb.find(s=>{ const t=normT(s.title), a=normT(s.artist); return t && a && (n===t+' '+a || n===a+' '+t); })||null; }
function r1DbFind(title, artist){ const t=normT(title), a=normT(artist||''); if(!t||!r1SongDb) return null; return r1SongDb.find(s=>normT(s.title)===t && (!a || normT(s.artist)===a || normT(s.artist).includes(a)))||null; }
var r1Queue=lsGet('hs:songQueue', []);
function r1QueueSong(o){ if(!o || !o.title) return; if(r1DbFind(o.title,o.artist) || findSongInPools(o.title,o.artist)) return; if(r1Queue.some(q=>normT(q.title)===normT(o.title) && normT(q.artist)===normT(o.artist))) return;
  r1Queue.push({artist:o.artist||'', title:o.title, year:o.year||(String(o.released||'').match(/\d{4}/)||[''])[0]||'', album:o.album||'', added:r1Today()}); r1Queue=r1Queue.slice(-200); lsSet('hs:songQueue', r1Queue); }
function r1ExportQueue(){ download('song-queue.json', r1Queue); toast('⬇ '+r1Queue.length+' songs for Hot Sheet\'s 4 AM pass'); }
/* ===== v59 final: item 24 (auto buzz, tease, auto wrap, breaking, Get more), item 25 (Log a play, Cali queue), item 26 (Cali's tabs) ===== */
var b59MP=lsGet('hs:manualPlays',{}), b59CQ=lsGet('hs:caliQueue',{}), b59CSong=lsGet('hs:calSong',{});
var b59PlayedSum=null;
function b59XSave(k){ try{ if(k==='mp') lsSet('hs:manualPlays', b59MP); else if(k==='cq') lsSet('hs:caliQueue', b59CQ); else if(k==='csg') lsSet('hs:calSong', b59CSong); }catch(e){} }
function b59Rid(p){ return p+Date.now().toString(36)+Math.random().toString(36).slice(2,5); }
function b59Tm(ms){ const d=new Date(ms); return d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit',timeZone:TZ}).replace(' AM','a').replace(' PM','p'); }
function b59Ago(ms){ const d=etParts(new Date(ms)).date; const t=etParts().date; return (d===t?'today':nice(d))+' '+b59Tm(ms); }
function b59Copy(txt, msg){ return (async()=>{ let ok=false; try{ await navigator.clipboard.writeText(txt); ok=true; }catch(e){ const ta=h('textarea',{value:txt}); document.body.append(ta); ta.select(); try{ ok=document.execCommand('copy'); }catch(_){} ta.remove(); } toast(ok?(msg||'Copied'):'Copy failed: long-press to copy'); return ok; })(); }
/* ---------- item 25: Cali's add-to-library queue ---------- */
function b59InLibrary(title, artist){ try{ return !!(r1DbFind(title,artist) || findSongInPools(title,artist)); }catch(e){ return false; } }
function b59CaliAdd(o, source){ if(!o||!o.title) return false; const k=normT(o.title)+'|'+normT(o.artist||'');
  const ex=Object.values(b59CQ).find(r=>r.status!=='done' && (normT(r.title)+'|'+normT(r.artist||''))===k);
  if(ex){ toast('Already in Cali\'s queue'); return false; }
  const id=b59Rid('cq-'); b59CQ[id]={id, artist:String(o.artist||'').slice(0,80), title:String(o.title).slice(0,120), year:o.year||'', album:o.album||'', who:b59Prof(), at:Date.now(), source:source||'card', status:'open'};
  b59XSave('cq'); toast('📚 Added to Cali\'s library queue', ()=>{ delete b59CQ[id]; b59XSave('cq'); if(typeof rerender==='function') rerender(); }); if(typeof rerender==='function' && /^cal_/.test(state.tab||'')) rerender(); return true; }
function b59CaliOpen(){ return Object.values(b59CQ).filter(r=>r.status!=='done').sort((a,b)=>a.at-b.at); }
function b59CaliDone(id,on){ const r=b59CQ[id]; if(!r) return; if(on){ r.status='done'; r.doneBy=b59Prof(); r.doneAt=Date.now(); } else { r.status='open'; delete r.doneBy; delete r.doneAt; } r.upd=Date.now(); b59XSave('cq'); if(typeof rerender==='function') rerender(); }
function b59CaliInbox(forceOpen){ const open=b59CaliOpen(); const done=Object.values(b59CQ).filter(r=>r.status==='done').sort((a,b)=>(b.doneAt||0)-(a.doneAt||0)).slice(0,8);
  if(!open.length && !done.length && !forceOpen) return null;
  const d=h('details',{className:'b59inbox', open:(open.length>0||forceOpen)}, h('summary',{}, '📚 Add to library · '+(open.length?open.length+' to add':'all caught up')));
  if(!open.length) d.append(h('div',{className:'hint'}, 'Nothing waiting. Songs sent with "Add to Cali\'s library" or "Log a play" land here.'));
  open.forEach(r=>d.append(h('label',{className:'b59irow'}, h('input',{type:'checkbox', 'aria-label':'Added to the library: '+r.title, on:{change:()=>{ tapHaptic(); b59CaliDone(r.id,true); }}}),
    h('span',{className:'tx'}, h('b',{}, r.title), r.artist?' — '+r.artist:'', h('small',{}, ' from '+(r.who==='truce'?'AJ':r.who==='courtney'?'Courtney':r.who==='callie'?'Cali':r.who)+' · '+b59Ago(r.at)+' · '+(r.source||'card'))))));
  if(done.length){ const dd=h('details',{className:'b59idone'}, h('summary',{}, '✓ Added ('+done.length+')')); done.forEach(r=>dd.append(h('div',{className:'b59irow done'}, h('span',{className:'tx'}, r.title+(r.artist?' — '+r.artist:'')+' · added '+b59Ago(r.doneAt||r.at)), h('button',{type:'button', on:{click:()=>b59CaliDone(r.id,false)}}, 'Undo')))); d.append(dd); }
  return d; }
function b59OpenInbox(){ r1Modal('📚 Cali\'s library queue', b59CaliInbox(true)); }
/* ---------- item 25: Log a play ---------- */
function b59PlaysAll(){ const out=[]; for(const [pf,r] of Object.entries(b59MP||{})) for(const o of Object.values(r||{})) out.push(Object.assign({by:pf},o)); return out; }
var b59MPArtCache=null, b59MPArtSig='';
function b59ManualArts(){ const all=b59PlaysAll(); const sig=all.length+'|'+(all[all.length-1]||{}).at; if(b59MPArtCache && b59MPArtSig===sig) return b59MPArtCache;
  const cut=Date.now()-60*864e5, m={}; all.forEach(o=>{ if(o.at>=cut && o.artist){ const k=String(o.artist).toLowerCase().split(/\s*(?:&|,| feat\.? | ft\.? | x )\s*/)[0]; if(k.length>2) m[k]=(m[k]||0)+(Date.now()-o.at<14*864e5?2:0.7); } });
  b59MPArtCache=m; b59MPArtSig=sig; return m; }
function b59PlayBoost(it){ const m=b59ManualArts(); const ks=Object.keys(m); if(!ks.length) return 0; const blob=((it.title||'')+' '+(it.desc||'')+' '+(it.artists||[]).join(' ')).toLowerCase(); let raw=0; for(const k of ks) if(blob.includes(k)) raw+=m[k]; return Math.min(3, raw); }
function b59PlayedInfo(title, artist){ const t=normT(title), a=normT(artist||''); let n=0, last=0; const S=(b59PlayedSum&&b59PlayedSum.songs)||[];
  const row=S.find(s=>normT(s.t)===t && (!a || normT(s.a).includes(a.split(' ')[0]) || a.includes(normT(s.a).split(' ')[0]))); if(row){ n+=row.n||0; last=Math.max(last, Date.parse(row.last||0)||0); }
  const mp=b59PlaysAll().filter(o=>normT(o.title)===t && (!a || normT(o.artist).includes(a.split(' ')[0]))); mp.forEach(o=>{ n++; last=Math.max(last,o.at||0); });
  return {n, last, loaded:!!b59PlayedSum}; }
function b59LogPlayOpen(pre){ pre=pre||{}; let src='Spotify'; let looked=null;
  const box=h('div',{className:'b59lp'});
  const dl=document.getElementById('r1SongList')?null:h('datalist',{id:'r1SongList'}); if(dl) box.append(dl);
  const ti=h('input',{type:'text', className:'r1search', placeholder:'Song title', list:'r1SongList', value:pre.title||'', 'aria-label':'Song title', autocomplete:'off'});
  const ar=h('input',{type:'text', className:'r1search', placeholder:'Artist', value:pre.artist||'', 'aria-label':'Artist', autocomplete:'off'});
  const note=h('div',{className:'hint b59lpn'});
  const chip=(label)=>{ const b=h('button',{type:'button', className:'b59seg'+(label===src?' on':''), 'aria-pressed':String(label===src)}, label); b.onclick=()=>{ src=label; sg.querySelectorAll('button').forEach(x=>{ x.classList.toggle('on',x===b); x.setAttribute('aria-pressed',String(x===b)); }); }; return b; };
  const sg=h('div',{className:'b59segs', role:'group', 'aria-label':'Where it played'}, chip('Spotify'), chip('Other'));
  const tmi=h('input',{type:'time', className:'r1search', value:(new Date()).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:TZ}), 'aria-label':'Time played'});
  const cq=h('input',{type:'checkbox', id:'b59lpq'}); const cql=h('label',{className:'b59irow', for:'b59lpq'}, cq, h('span',{className:'tx'}, 'Also add to Cali\'s library queue'));
  const check=async()=>{ const t=ti.value.trim(); if(!t) return; r1LoadSongDb().then(()=>{ const m=r1DbMatchTyped(t); if(m){ ti.value=m.title; ar.value=m.artist; } }); await r1LoadSongDb(); const m2=r1DbMatchTyped(t); if(m2){ ti.value=m2.title; ar.value=m2.artist; }
    const T=ti.value.trim(), A=ar.value.trim(); if(!T) return;
    if(b59InLibrary(T,A)){ note.textContent='✓ In the song library'; cq.checked=false; looked=null; return; }
    note.textContent='Not in the library · looking it up…'; cq.checked=true;
    try{ const o=await Promise.race([lookupSong(T,A), new Promise(r=>setTimeout(()=>r(null),4000))]); const nT=normT(T), nO=o?normT(o.title):''; if(o && (o.sources||[]).length && nO && (nO.includes(nT)||nT.includes(nO))){ looked=o; if(!A && o.artist) ar.value=o.artist; note.textContent='Not in the library · found on iTunes: '+o.title+' — '+o.artist+(o.year?' ('+o.year+')':''); } else note.textContent='Not in the library · no close iTunes match, saving as typed'; }catch(e){ note.textContent='Not in the library · offline lookup skipped'; } };
  ti.addEventListener('change', check); ar.addEventListener('change', check);
  const go=h('button',{type:'button', className:'r1go b59lpgo'}, '＋ Log it');
  go.onclick=async()=>{ if(!ti.value.trim()){ ti.focus(); return; } if(!looked) await Promise.race([check(), new Promise(r=>setTimeout(r,2500))]); const T=(looked&&looked.title)||ti.value.trim(), A=(looked&&looked.artist)||ar.value.trim();
    const [H,M]=(tmi.value||'00:00').split(':').map(Number); const nowD=new Date(); let at=Date.now(); const p=etParts(); if(tmi.value){ const d=new Date(); const cur=etParts(d); const curMin=hmMin(cur.hm); const diff=(H*60+M)-curMin; at=Date.now()+diff*60000; if(diff>5) at-=864e5; }
    const pf=b59Prof(); b59MP[pf]=b59MP[pf]||{}; const id=b59Rid('mp-'); b59MP[pf][id]={id, artist:A, title:T, src, at, by:pf, year:(looked&&looked.year)||'', album:(looked&&looked.album)||''};
    b59XSave('mp'); b59MPArtCache=null; if(cq.checked) b59CaliAdd({title:T, artist:A, year:(looked&&looked.year)||'', album:(looked&&looked.album)||''}, 'played on '+src);
    try{ b59LogAct({title:T+' — '+A, _id:'mp:'+T+'|'+A, src:A, tag:'music'}, 'music', '', 'use', true); }catch(e){}
    $('#r1Modal').classList.remove('on'); toast('🎧 Logged: '+T+(A?' — '+A:'')+' ('+src+', '+b59Tm(at)+')', ()=>{ delete b59MP[pf][id]; b59XSave('mp'); b59MPArtCache=null; }); if(typeof rerender==='function') rerender(); };
  box.append(h('label',{className:'b59flab'}, 'Song', ti), h('label',{className:'b59flab'}, 'Artist', ar), note, h('div',{className:'b59flab'}, 'Played on', sg), h('label',{className:'b59flab'}, 'Time (now by default)', tmi), cql, go);
  const recent=b59PlaysAll().sort((a,b)=>b.at-a.at).slice(0,5); if(recent.length) box.append(h('div',{className:'b59lprec'}, h('b',{}, 'Recently logged'), ...recent.map(o=>h('div',{}, o.title+' — '+o.artist+' · '+(o.src||'')+' · '+b59Ago(o.at)+' · '+(o.by==='truce'?'AJ':o.by==='callie'?'Cali':'Courtney')))));
  r1Modal('🎧 Log a play', box); r1LoadSongDb().then(()=>{ const l=document.getElementById('r1SongList'); if(l && !l.childNodes.length) r1LoadSongDb(); }); setTimeout(()=>{ (pre.title?ar:ti).focus(); }, 60); if(pre.title) setTimeout(check, 100); }
function b59SongBtns(pick){ if(!pick||!(pick.title)) return null; const A=pick.artist||'';
  const row=h('div',{className:'b59sbtns'},
    h('button',{type:'button', className:'b59sb', title:'Log a song you played off-system (Spotify etc.)', 'aria-label':'Log a play', on:{click:()=>{ tapHaptic(); b59LogPlayOpen({title:pick.title, artist:A}); }}}, '＋ Log a play'),
    h('button',{type:'button', className:'b59sb', 'aria-label':'Add to Cali\'s library', on:{click:()=>{ tapHaptic(); b59CaliAdd({title:pick.title, artist:A, year:pick.year||'', album:pick.album||''}, 'song card'); }}}, '📚 Add to Cali\'s library'));
  return row; }
/* ---------- item 24e: Get more (+ thumbs-down) ---------- */
function b59MapPool(arr, stage){ return (arr||[]).map(it=>({title:it.title, src:it.source, sources:it.sources, votes:it.votes, at:it.atMs||Date.parse(it.at||0)||0, link:it.link, desc:it.desc, live:true, why:it.why, tid:it.id, tag:it.tag, tags:it.tags||[], artists:it.artists||[], soft:!!it.soft, stage:stage})); }
function b59MoreCands(scope, filt){ const T=tickerCur; if(!T) return []; const sec=(scope==='gossip')?(T.gossip||{}):(T[scope]||{});
  const shown=new Set(); [].concat(sec.picks||[], sec.more||[]).forEach(i=>shown.add(normT(i.title)));
  const take=(arr,stage)=>{ let l=b59MapPool(arr,stage).filter(i=>i.title && !shown.has(normT(i.title))); if(filt) l=l.filter(filt); const prof=b59Prof();
    const key=i=>-b59Boost(i,scope,prof)+(i.soft?1.5:0)+(b59Boost(i,scope,prof)<-1.2?3:0); return l.map((i,k)=>({i,k,s:k*0.02+key(i)})).sort((a,b)=>a.s-b.s).map(x=>x.i); };
  return take(sec.pool,'pool').concat(take(sec.alt,'alt')); }
function b59MoreBox(scope, filt, label){ const wrap=h('div',{className:'b59morebox'}); const list=h('div',{className:'b59morelist'}); const row=h('div',{className:'b59morerow'});
  const gm=h('button',{className:'nmore b59getmore', type:'button'}, 'Get more '+(label||'')); const crap=h('button',{className:'nmore b59crap', type:'button', hidden:true, 'aria-label':'These are crap: show fewer like these'}, '👎 These are crap');
  let last=[], used=new Set(), stage='';
  const next=()=>{ const c=b59MoreCands(scope, filt).filter(i=>!used.has(normT(i.title))); const batch=c.slice(0,10);
    if(!batch.length){ gm.textContent='That\'s everything I have right now · ↻ Refresh later'; gm.disabled=true; return; }
    if(batch[0].stage!==stage){ stage=batch[0].stage; list.append(h('div',{className:'nsub'}, stage==='pool'?'Deeper in today\'s ranked pile':'From other sources')); }
    last=[]; batch.forEach(it=>{ used.add(normT(it.title)); const card=newsCard(it, scope); card.classList.add('b59extra'); last.push({it,card}); list.append(card); });
    try{ b59Post(list); }catch(e){} crap.hidden=false; gm.textContent='Get 10 more'; };
  gm.onclick=()=>{ tapHaptic(); next(); };
  crap.onclick=()=>{ tapHaptic(); const n=last.length; last.forEach(x=>{ try{ b59LogAct(x.it,'news',scope,'crap',true); }catch(e){} x.card.remove(); }); last=[]; toast('👎 Noted. Fewer like those ('+n+' dropped)'); next(); };
  row.append(gm, crap); wrap.append(list, row); if(!b59MoreCands(scope, filt).length){ gm.textContent='Nothing more in the pool yet'; gm.disabled=true; }
  return wrap; }
/* ---------- item 24a: auto Daily Buzz ---------- */
var b59AB=lsGet('hs:autoBuzz',{});
function b59RT(it){ const w=String(it.desc||'').split(/\s+/).filter(Boolean).length||Math.round(String(it.title||'').split(/\s+/).length*3); const s=Math.max(15, Math.round(w/160*60/5)*5); return '~'+Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); }
var b59Air=lsGet('hs:onair',null); async function b59LoadOnair(){ if(!isHttp) return; try{ const j=await fetchJson('onair.json'); if(j && j.items){ b59Air=j; lsSet('hs:onair', j); if(typeof rerender==='function' && state.tab==='buzz') rerender(); } }catch(e){} } b59LoadOnair();
function b59AirFor(it){ return (b59Air && b59Air.items && it && it.tid && b59Air.items[it.tid])||null; }
function b59CleanDesc(s){ return String(s||'').replace(/^WPBN offers news.*?Manton, Michigan\.\s*/,'').replace(/^[A-Z][A-Z .,]+(, Mich\.)?,?\s*\(WPBN\/WGTU\)\s*--\s*/,'').replace(/^[A-Z][A-Z ]+\s*[—-]\s*/,''); }
function b59BuzzCands(){ const c=curNews('local'); if(!c) return []; const pool=b59MapPool((tickerCur.local||{}).pool,'pool'); const v=(state.sheet&&state.sheet.buzz)||{}; const onSheet=(Array.isArray(v.items)?v.items:[]);   // stories already written up below on this card
  const all=storyDedupe(c.picks.concat(c.more, pool).filter(i=>i.title && !(i.soft)), onSheet); return all.filter(i=>b59AirFor(i)).concat(all.filter(i=>!b59AirFor(i))); }
function b59AutoBuzz(){ const date=etParts().date; const C=b59BuzzCands(); if(!C.length) return null; const st=b59AB[date]=b59AB[date]||{ids:[]};
  const byId=id=>C.find(i=>(i.tid||normT(i.title))===id);
  const slots=[]; for(let k=0;k<3;k++){ let it=st.ids[k]?byId(st.ids[k]):null; if(!it){ it=C.find(i=>!slots.includes(i) && !st.ids.includes(i.tid||normT(i.title))) || C.find(i=>!slots.includes(i)); } if(it){ slots.push(it); st.ids[k]=it.tid||normT(it.title); } }
  const card=h('section',{className:'b59ab'}, h('div',{className:'b59abh'}, '⚡ Auto Daily Buzz', h('small',{}, ' top 3 local · by curation score')));
  slots.forEach((it,k)=>{ const row=h('div',{className:'b59abrow'}, h('span',{className:'n'}, String(k+1)),
    h('div',{className:'tx'}, h('a',{href:it.link||'#', target:'_blank', rel:'noopener'}, it.title), h('small',{}, (it.src||'')+(it.at?' · '+b59Ago(it.at):'')+' · read '+b59RT(it)), (()=>{ const A=b59AirFor(it); if(A){ const box=h('div',{className:'b59air'}); box.append(h('p',{className:'b59airread'}, '🎙️ '+A.read)); const ws=[['WHO',A.who],['WHAT',A.what],['WHEN',A.when],['WHERE',A.where],['WHY',A.why]].filter(x=>x[1]); if(ws.length) box.append(h('ul',{className:'b59airw'}, ...ws.map(x=>h('li',{}, h('b',{}, x[0]+': '), x[1])))); box.append(h('div',{className:'b59airsrc'}, 'Source: '+(A.src||it.src||'')+(it.link?' · ':''), it.link?h('a',{href:it.link,target:'_blank',rel:'noopener'}, 'article ↗'):'')); return box; }
  const d=newsDesc(it); if(!d) return null; const w=d.split(/\s+/); const p=h('p',{className:'b59abd'}, '(No on-air copy yet · article notes) '+(w.length<=45?d:w.slice(0,45).join(' ')+'… ')); if(w.length>45){ const m=h('button',{type:'button',className:'b59abmore'}, 'Read full ▾'); m.onclick=()=>{ tapHaptic(); p.textContent='(Article notes) '+d+' '; }; p.append(m); } p.append(h('div',{className:'b59airsrc'}, 'Source: '+(it.src||''))); return p; })()),
    h('button',{type:'button', className:'b59swap', 'aria-label':'Swap story '+(k+1), on:{click:()=>{ tapHaptic(); const cur=st.ids[k]; const i0=Math.max(0,C.findIndex(i=>(i.tid||normT(i.title))===cur)); let nx=null; for(let s=1;s<=C.length;s++){ const c=C[(i0+s)%C.length]; const id=c.tid||normT(c.title); if(!st.ids.includes(id)){ nx=id; break; } } if(nx){ st.ids[k]=nx; try{ LS.setItem('hs:autoBuzz', JSON.stringify(b59AB)); }catch(e){} try{ b59LogAct(it,'news','local','crap',false); }catch(e){} rerender(); } }}}, '⟳ Swap'));
    card.append(row); });
  try{ LS.setItem('hs:autoBuzz', JSON.stringify(b59AB)); }catch(e){}
  const tot=slots.reduce((n,i)=>n+(parseInt(b59RT(i).slice(1))*60+parseInt(b59RT(i).split(':')[1])),0); card.append(h('div',{className:'hint'}, 'Total read time ~'+Math.floor(tot/60)+':'+String(tot%60).padStart(2,'0')));
  card.append(b59MoreBox('local', null, 'local stories')); return card; }
/* ---------- item 24b: auto-tease ---------- */
var b59TeaseSt=lsGet('hs:tease',{});
/* A written tease (a "tease" on the section or on a story in it) leaves the answer out, so Up Next reads that instead of the headline. No tease on the sheet: the headline line, as before. */
function b59TeaseWritten(sec){ const s=state.sheet||{}, c=s.courtney||{}; const v=({kuwc:{items:c.hollywood}, battle:{items:c.songBattle}, studioq:{items:c.studioLine}})[sec]||s[sec]; if(!sec || !v || typeof v!=='object') return '';
  const line=x=>x && typeof x.tease==='string' ? cleanText(x.tease).replace(/\s+/g,' ').trim() : '';
  return line(v) || (Array.isArray(v.items)?v.items:[]).map(line).find(Boolean) || ''; }
function b59TeaseLine(x){ const it=(typeof sectionList==='function'?sectionList():[]).find(s=>s.key===x.sec); let top=''; if(it && it.v && it.v.content && !it.v.virtual){ const t=cleanText(it.v.content).split('\n').map(s=>s.trim()).filter(s=>s && s.length>12)[0]||''; top=t.replace(/^[-•\d.\s]+/,'').slice(0,100); } return top; }
function b59PaintTease(){ if(hsHides('showClock')) return; const bar=document.getElementById('r1Bar'); if(!bar) return; let el=document.getElementById('b59Tease'); if(!el){ el=h('div',{id:'b59Tease', hidden:true}); bar.after(el); }
  const p=etParts(); if(!(isShowDay(p) && r1IsToday())){ el.hidden=true; return; } const prof=viewProfile(p); const now=hmMin(p.hm);
  const x=r1Clock(prof).filter(c=>!r1Aired(c)).find(c=>hmMin(c.at)>=now); if(!x){ el.hidden=true; return; }
  const key=p.date+'|'+x.at+'|'+prof; const wrote=b59TeaseWritten(x.sec); const auto='Up next at '+r1Fmt(x.at)+': '+(wrote || x.title+(b59TeaseLine(x)?' — '+b59TeaseLine(x):'')); const txt=b59TeaseSt[key]||auto;
  if(el.dataset.k===key+'|'+txt && !el.querySelector('input')) { el.hidden=false; return; } { const ti=el.querySelector('input'); if(ti && (ti===document.activeElement || (ti.__hsDirty && Date.now()-hsLastAct<HS_TYPING_IDLE_MS*2))) return; }   /* v59t-typingfix: never wipe the tease box mid-edit */ el.dataset.k=key+'|'+txt; el.innerHTML=''; el.hidden=false;
  const edit=h('button',{type:'button', className:'b59ted', 'aria-label':'Edit the tease line', title:'Edit', on:{click:()=>{ const inp=h('input',{type:'text', value:txt, className:'r1search', 'aria-label':'Tease line'}); const ok=h('button',{type:'button', className:'b59ted', on:{click:()=>{ const v=inp.value.trim(); if(v && v!==auto) b59TeaseSt[key]=v; else delete b59TeaseSt[key]; try{ LS.setItem('hs:tease', JSON.stringify(b59TeaseSt)); }catch(e){} el.dataset.k=''; b59PaintTease(); }}}, 'Save'); el.innerHTML=''; el.append(inp, ok); inp.focus(); }}}, '✎');
  const cp=h('button',{type:'button', className:'b59ted', 'aria-label':'Copy the tease line', on:{click:()=>b59Copy(txt,'Tease copied')}}, '⧉');
  el.append(h('span',{className:'tx'}, '🎙 ', txt), cp, edit); }
/* ---------- item 24c: auto show wrap card ---------- */
function b59AutoWrapCard(){ let L=[]; try{ L=wrapEntries().filter(e=>e.sec==='clips'||e.gotit); }catch(e){} const lines=L.map(e=>fmtTime(e.t)+' · '+(e.gotit?'Got it':'Clip')+' · '+oneLine(e.title));
  const c=h('section',{className:'b59aw', id:'b59AW'}, h('div',{className:'b59abh'}, '🪄 Auto wrap · '+L.filter(e=>e.sec==='clips').length+' clips aired · '+L.filter(e=>e.gotit).length+' got-it'));
  if(!lines.length) c.append(h('div',{className:'hint'}, 'Nothing aired or cleared yet. Aired clips and Got-it stories land here in time order.'));
  else { const ol=h('ol',{}); lines.forEach(l=>ol.append(h('li',{}, l))); c.append(ol); }
  c.append(h('button',{type:'button', className:'wrapcopy', on:{click:()=>{ tapHaptic(); b59Copy('🎬 Show wrap · '+fmtSheetDate(etParts().date)+'\n'+lines.join('\n'), 'Auto wrap copied ('+lines.length+' lines)'); }}}, '📋 Copy auto wrap')); return c; }
/* ---------- item 24d: breaking banner ---------- */
var b59Brk=lsGet('hs:brk',{items:[]}), b59BrkSeen=lsGet('hs:brkSeen',null);
var BRK_RX=/\b(breaking|shooting|shooter|gunman|explosion|evacuat\w+|tornado|earthquake|hurricane|wildfire|blackout|lockdown|amber alert|plane crash|hostage|manhunt|state of emergency|resigns?|dies|dead at)\b/i;
function b59BrkSave(){ try{ LS.setItem('hs:brk', JSON.stringify(b59Brk)); LS.setItem('hs:brkSeen', JSON.stringify((b59BrkSeen||[]).slice(-300))); }catch(e){} }
function b59BrkPush(o){ const k=newsKey(o.title||''); if(!k) return false; b59BrkSeen=b59BrkSeen||[]; if(b59BrkSeen.includes(k)) return false; b59BrkSeen.push(k);
  b59Brk.items=b59Brk.items||[]; b59Brk.items.push({k, title:o.title, link:o.link||'', src:o.src||o.source||'', at:o.at||Date.now(), why:o.why||''}); b59Brk.items=b59Brk.items.slice(-10); b59BrkSave(); b59BrkPaint(); return true; }
function b59BrkPaint(){ let el=document.getElementById('b59Brk'); const L=(b59Brk&&b59Brk.items)||[]; if(!L.length){ if(el) el.remove(); document.documentElement.classList.remove('b59brk'); return; }
  if(!el){ el=h('div',{id:'b59Brk', role:'alert'}); document.body.append(el); } el.innerHTML=''; const it=L[L.length-1];
  el.append(h('b',{}, '🚨 BREAKING'), h('a',{href:it.link||'#', target:'_blank', rel:'noopener'}, it.title), h('small',{}, (it.src||''), it.at?' · ':'', it.at?hsDateChip(it.at):null, (L.length>1?' · +'+(L.length-1)+' more':'')),
    h('button',{type:'button', 'aria-label':'Dismiss breaking alert', on:{click:()=>{ b59Brk.items.pop(); b59BrkSave(); b59BrkPaint(); }}}, '✕ Dismiss'), L.length>1?h('button',{type:'button', 'aria-label':'Dismiss all breaking alerts', on:{click:()=>{ b59Brk.items=[]; b59BrkSave(); b59BrkPaint(); }}}, 'All'):null);
  document.documentElement.classList.add('b59brk'); }
async function b59BrkPoll(force){ if(!isHttp) return; const p=etParts(); if(!force && !(isShowDay(p) && p.hm>='06:00' && p.hm<='19:00')) return; if(!force && document.visibilityState!=='visible') return;
  const first=(b59BrkSeen===null); if(first) b59BrkSeen=[]; const found=[];
  try{ const j=await fetchJson('breaking.json'); (j.items||[]).forEach(i=>{ if(i.atMs && Date.now()-i.atMs<3*3600e3) found.push({title:i.title, link:i.link, src:i.source, at:i.atMs, why:i.why}); }); }catch(e){}
  try{ const res=await Promise.allSettled(NEWS_FEEDS.map(fetchFeed)); const recent=[]; res.forEach(r=>{ if(r.status==='fulfilled') r.value.forEach(i=>{ if(i.at && Date.now()-i.at<45*60e3) recent.push(i); }); });
    recent.forEach(i=>{ const k=newsKey(i.title); const n=new Set(recent.filter(j=>newsKey(j.title)===k).map(j=>j.src)).size; if(/^breaking\b/i.test(i.title) || (BRK_RX.test(i.title) && n>=2)) found.push({title:i.title, link:i.link, src:i.src, at:i.at, why:'live feeds'}); }); }catch(e){}
  if(first){ found.forEach(f=>{ b59BrkSeen.push(newsKey(f.title)); }); b59BrkSave(); return; }
  found.forEach(f=>b59BrkPush(f)); }
/* ---------- item 26: Cali's tabs ---------- */
function calData(){ const c=state.sheet&&state.sheet.callie; return (c&&typeof c==='object'&&!Array.isArray(c))?c:{}; }
function calArr(k, pfx){ const a=calData()[k]; return (Array.isArray(a)?a:[]).map((x,i)=>{ if(typeof x==='string') x={text:x}; return Object.assign({id:'callie-'+pfx+'-'+String(i+1).padStart(2,'0')}, x||{}); }); }
function calSheetLines(key){ const sec=state.sheet&&state.sheet[key]; if(!sec||typeof sec!=='object'||!sec.content) return []; return cleanText(sec.content).split('\n').map(t=>t.replace(/^[-•*\d.)\s]+/,'').trim()).filter(t=>t.length>14).slice(0,12).map((t,i)=>({id:'callie-'+key+'-'+String(i+1).padStart(2,'0'), text:t, src:'Sheet · '+(sec.title||key)})); }
const calTxt=x=>String(x.text||x.body||x.line||x.copy||x.summary||'').trim(), calTtl=x=>String(x.title||x.headline||x.name||'').trim();
function calTabAlias(key){ /* v59p-calidedupe: old Cali-only tabs map onto the shared section of the same name */
  return ({cal_audio:'clips',cal_events:'events',cal_fb:'fb',cal_liners:'liners',cal_lifestyle:'lifestyle',cal_buzz:'buzz',cal_office:'officeschool'})[key]||key;
}
function b59CalSections(base){ /* v59p-calidedupe: unique Cali bits on top of the main slider; shared sections keep the same labels as AJ. clips stays — it is her Trending audio too. */
  const mk=(key,title,cat)=>({key, v:{title, category:cat, content:'x', virtual:true}});
  const unique=[mk('cal_song','🎶 Cali woke up with a song in her head','Recurring bit'), mk('cal_tea','☕ Cali\'s Tea Party','Celebrity news & gossip')];
  return unique.concat(base||[]);
}
function b59CaliViewTune(list){ /* v59p-caliview: Cali never gets Vibe Check — omit it, don't hide behind flag/morning state. Blank 8AM/8 AM category sub-labels only; 5AM and other labels stay. AJ and Courtney are unchanged. */
  if(typeof viewProfile!=='function' || viewProfile()!=='callie') return list||[];
  return (list||[]).filter(x=>x && x.key!=='vibe').map(x=>{
    const cat=String((x.v&&x.v.category)||'');
    if(/^\s*8\s*A\.?M\.?\s*$/i.test(cat)) return {key:x.key, v:Object.assign({}, x.v, {category:''})};
    return x;
  });
}
function b59CaliCardChrome(card, it, sec){ /* v59p-caliview: same Lock / Got it / Flag chrome AJ's cards get */
  try{
    if(!card || !it) return card;
    if(!card.getAttribute('data-keep-id') && (it._id||it.id)) card.setAttribute('data-keep-id', it._id||it.id);
    if(!card.querySelector('.flagbtn') && typeof flagBtn==='function'){
      const fid='fl:cal:'+sec+':'+String(it._id||it.id||it.title||'');
      card.setAttribute('data-flag-id', fid);
      const bar=card.querySelector('.skbar')||h('div',{className:'skbar'});
      bar.append(flagBtn({id:fid, kind:'bit', title:it.title||'', tab:sec, jump:{sel:'[data-flag-id="'+fid+'"]', tab:sec}}));
      if(!bar.parentNode) card.append(bar);
    }
    if(!card.querySelector('.b59lock') && typeof b59Buttons==='function'){
      let bar=card.querySelector('.skbar');
      if(!bar){ bar=h('div',{className:'skbar'}); card.append(bar); }
      b59Buttons(bar, it, sec||'', '');
    }
  }catch(e){ console.warn('cali chrome', e); }
  return card;
}

var hsAjNotes=lsGet('hs:ajNotes', {date:'', items:[]});
function ajNoteIsAj(){ if(hsHides('hosts')) return false; const r=typeof deviceRole==='function'?deviceRole():''; if(r==='truce') return true; if(r==='courtney'||r==='callie'||r==='studio') return false; return (typeof viewProfile==='function'?viewProfile():'')==='truce'; }   /* v59p-caliview: only AJ's device / unpinned AJ view logs these */
function ajNoteDay(){ return (typeof etParts==='function'&&etParts().date)||''; }
function ajNotesToday(){ const day=ajNoteDay(); if(!hsAjNotes || hsAjNotes.date!==day || !Array.isArray(hsAjNotes.items)) return []; return hsAjNotes.items.slice(-40); }
function ajNoteText(n){ if(!n) return ''; const when=(typeof fmtTime==='function')?fmtTime(n.t||new Date().toISOString()):''; const act=n.act||'';
  if(act==='played') return 'AJ played '+(n.title||'clip')+(when?' '+when:'');
  if(act==='aired') return 'AJ aired'+(when?' '+when:'');
  if(act==='read') return 'AJ read'+(when?' '+when:'');
  if(act==='got') return 'AJ got it'+(when?' '+when:'');
  if(act==='lock') return 'AJ locked'+(when?' '+when:'');
  if(act==='flag') return 'AJ flagged'+(when?' '+when:'');
  return 'AJ '+act+(when?' '+when:''); }
function ajNoteAdd(act, title, id, sec){ if(typeof ajNoteIsAj==='function' && !ajNoteIsAj()) return null; if(!act) return null;
  const day=ajNoteDay(); if(!day) return null;
  if(!hsAjNotes || hsAjNotes.date!==day || !Array.isArray(hsAjNotes.items)) hsAjNotes={date:day, items:[]};
  const rec={id:String(id||'').slice(0,80), act:String(act), title:String(title||'').slice(0,80), sec:String(sec||''), t:(typeof nowDate==='function'?nowDate():new Date()).toISOString()};
  const last=hsAjNotes.items[hsAjNotes.items.length-1];
  if(last && last.act===rec.act && last.id===rec.id && Math.abs(Date.parse(rec.t)-Date.parse(last.t||0))<2000) return last;
  hsAjNotes.items.push(rec);
  if(hsAjNotes.items.length>40) hsAjNotes.items=hsAjNotes.items.slice(-40);
  lsSet('hs:ajNotes', hsAjNotes);
  try{ if(typeof renderAjNotes==='function') renderAjNotes(); }catch(e){}
  return rec; }
function renderAjNotes(){
  const mine=(typeof viewProfile==='function'?viewProfile():'')==='callie';
  let el=document.getElementById('ajToday');
  const list=mine?ajNotesToday():[];
  if(!list.length){ if(el) el.remove(); return; }
  if(!el) el=h('div',{id:'ajToday', className:'ajtoday', 'aria-label':'AJ today'});
  el.textContent='';
  el.append(h('div',{className:'ajtoday-lab'}, 'AJ today'));
  const row=h('div',{className:'ajtoday-list'});
  list.slice().reverse().forEach(n=>row.append(h('span',{className:'ajtoday-n', 'data-aj-id':n.id||'', title:n.title||''}, ajNoteText(n))));
  el.append(row);
  const view=document.getElementById('view');
  if(view && el.parentNode!==view.parentNode){ if(el.parentNode) el.parentNode.removeChild(el); view.parentNode.insertBefore(el, view); }
}
function ajNotePaint(root){
  if((typeof viewProfile==='function'?viewProfile():'')!=='callie') return;
  const list=ajNotesToday(); if(!root||!list.length) return;
  const norm=typeof normT==='function'?normT:s=>String(s||'').toLowerCase().replace(/\s+/g,' ').trim();
  root.querySelectorAll('.ncard, .buzzcard, .bitcard, article, [data-keep-id], [data-clip]').forEach(card=>{
    const ids=[card.getAttribute('data-keep-id'), card.getAttribute('data-clip'), card.getAttribute('data-flag-id')].filter(Boolean);
    const air=card.querySelector('[data-air]'); if(air&&air.dataset.air){ ids.push(air.dataset.air); const k=air.dataset.air; const i=k.lastIndexOf(':'); if(i>=0) ids.push(k.slice(i+1)); }
    const title=norm((card.querySelector('.headline, .buzzhd, .tt, .stitle, h2, [class*="title"]')||{}).textContent||'');
    const hits=list.filter(n=> (n.id && ids.indexOf(n.id)>=0) || (n.title && title && norm(n.title)===title));
    if(!hits.length) return;
    const last=hits[hits.length-1];
    let line=card.querySelector('.ajnote'); if(!line){ line=h('div',{className:'ajnote'}); card.append(line); }
    line.textContent=ajNoteText(last);
  });
}
/* v59p-chunk2: Cali items that are only a pointer ({pointer:'2026-11-30-life-01'}, {pointer:'fb'}, {pointer:'2026-11-30-c03'}) resolve to the real item by id */
function calFindPtr(ptr, x){ ptr=String(ptr||'').trim(); if(!ptr) return null; const s=state.sheet||{};
  for(const [k,v] of Object.entries(s)){ if(!v || typeof v!=='object' || !Array.isArray(v.items)) continue; const it=v.items.find(i=>i && String(i.id)===ptr); if(it) return {kind:'item', sec:k, item:it, v}; }
  if(/(^|-)c\d{2}$/i.test(ptr) && typeof storyClipById==='function'){ const c=storyClipById(ptr); if(c) return {kind:'clip', clip:c}; }
  const sv=s[ptr]; if(sv && typeof sv==='object' && !Array.isArray(sv)){
    if(ptr==='fb'){ const blocks=cleanText(sv.content||'').split(/\n\s*\n/).map(t=>t.trim()).filter(Boolean); const tt=String((x&&x.title)||''); const code=(tt.match(/^\s*(\d+[A-Z])\b/)||[])[1];
      const words=normT(tt.replace(/^\s*\d+[A-Z]\s*/,'')).split(' ').filter(w=>w.length>3);
      const blk=(code && blocks.find(t=>new RegExp('^\\s*'+code+'\\b').test(t))) || blocks.find(t=>words.length && words.every(w=>normT(t).includes(w))) || null;
      if(blk) return {kind:'fb', sec:'fb', text:blk, v:sv}; }
    return {kind:'sec', sec:ptr, v:sv}; }
  return null; }
function calFullCard(R, x, sec){
  const wrap=h('div',{className:'calfull', 'data-keep-id':x.id, 'data-ptr':String(x.pointer||'')});
  const secTitle=(R.v && R.v.title) || R.sec || '';
  if(R.kind==='item'){ const it=R.item; const t=String(it.title||'').trim();
    let lines=cleanText(it.body||it.recap||it.desc||'').split('\n'); if(lines.length && normT(lines[0].replace(/^[⭐\s]+/,''))===normT(t)) lines=lines.slice(1);
    wrap.append(h('div',{className:'calfrom'}, '↪ From the sheet · '+secTitle));
    const card=bitCard({sec:R.sec, index:0, total:1, title:t, lines, item:it});
    if(typeof attachStoryAudio==='function') attachStoryAudio(card, it); else if(!card.querySelector('.sclipw')){ let c=null; try{ c=storyClipFor(it); }catch(e){} if(c) card.append(inlineClipBtn(c)); }   // v59p-audiobadge
    wrap.append(card); return wrap; }
  if(R.kind==='fb'){ const ls=R.text.split('\n'); wrap.append(h('div',{className:'calfrom'}, '↪ From the sheet · '+secTitle));
    const card=fbDraftCard(fbDrafts(R.text).drafts[0]||{title:ls[0], post:ls.slice(1).join('\n'), comment:'', media:[], notes:[]});
    wrap.append(card); return wrap; }
  if(R.kind==='clip'){ wrap.append(h('div',{className:'calfrom'}, '↪ Audio clip'), h('article',{className:'ncard b59cal', 'data-clip':R.clip.id}, h('div',{className:'tt'}, R.clip.title||calTtl(x)), inlineClipBtn(R.clip))); return wrap; }
  if(R.kind==='sec' && R.v && R.v.content){ wrap.append(h('div',{className:'calfrom'}, '↪ From the sheet · '+secTitle)); const c=h('div',{className:'content'}); richLines(c, cleanText(R.v.content)); wrap.append(c); return wrap; }
  return null; }
function calCard(x, sec, opts){ opts=opts||{}; { const R=(x && x.pointer)?calFindPtr(x.pointer, x):null; if(R){ const fc=calFullCard(R, x, sec); if(fc) return fc; } } const ttl=calTtl(x), txt=calTxt(x); const it={title:ttl||txt.slice(0,80), src:x.src||x.source||sec, tag:sec, _id:x.id};
  const card=h('article',{className:'ncard b59cal'+(opts.cls?' '+opts.cls:''), 'data-keep-id':x.id});
  if(opts.pre) card.append(opts.pre);
  if(ttl) card.append(h('div',{className:'tt'}, x.link?h('a',{href:x.link, target:'_blank', rel:'noopener'}, ttl):ttl, x.tag?h('span',{className:'npill'}, x.tag):null));
  if(txt) card.append(h('p',{className:'b59caltx'}, txt));
  const meta=[x.platform,x.when,x.time,x.place,x.src||x.source].filter(Boolean).join(' · '); if(meta) card.append(h('div',{className:'sr'}, meta));
  const row=h('div',{className:'b59calrow'});
  row.append(h('button',{type:'button', className:'b59sb', on:{click:()=>{ tapHaptic(); b59Copy((ttl&&txt?ttl+'\n':ttl)+txt+(x.link?'\n'+x.link:''),'Copied'); try{ b59LogAct(it,'sheet',sec,'use',true); }catch(e){} }}}, '⧉ Copy'));
  if(x.url||x.link) row.append(h('a',{className:'b59sb', href:x.url||x.link, target:'_blank', rel:'noopener', on:{click:()=>{ try{ b59LogAct(it,'sheet',sec,'tap',true); }catch(e){} }}}, '↗ Open'));
  try{ row.append(airBtn('cal:'+x.id, it.title, 'news', true, txt)); }catch(e){}
  row.append(h('button',{type:'button', className:'b59sb', 'aria-label':'Not for us', on:{click:()=>{ try{ b59LogAct(it,'sheet',sec,'crap',true); }catch(e){} card.remove(); toast('👎 Noted'); }}}, '👎'));
  card.append(row); if(typeof attachStoryAudio==='function') attachStoryAudio(card, Object.assign({}, x, it, {title:ttl||it.title, lines:[txt], desc:txt, recap:txt}));   // v59p-audiobadge
  try{ if(typeof b59CaliCardChrome==='function') b59CaliCardChrome(card, it, sec); }catch(e){}   /* v59p-caliview */
  card.addEventListener('click',e=>{ if(e.target.closest('button,a,input,label')) return; try{ b59LogAct(it,'sheet',sec,'tap',true); }catch(_){} }); return card; }
function calHead(view, title, sub){ view.append(h('div',{className:'catline'}, sub||''), h('h2',{}, title)); const inb=b59CaliInbox(false); if(inb) view.append(inb); }
function calEmpty(view, txt){ view.append(h('p',{className:'hint'}, txt)); }
function renderCalSection(view, key){ const fn={cal_song:calSong, cal_tea:calTea, cal_audio:calAudio, cal_events:calEvents, cal_fb:calFb, cal_liners:calLiners, cal_lifestyle:calLifestyle, cal_buzz:calBuzz, cal_office:calOffice}[key]; if(fn) fn(view); }
function calSong(view){ calHead(view,'🎶 Cali woke up with a song in her head','Recurring bit'); const date=etParts().date; const sug=calArr('songInHead','song');
  let cur=b59CSong[date]||null; if(!cur && sug[0]) cur={artist:sug[0].artist||'', title:sug[0].title||sug[0].song||'', fact:sug[0].fact||sug[0].note||'', id:sug[0].id, from:'sheet'};
  const box=h('div',{className:'b59calsong'}); const out=h('div',{className:'b59calout'});
  const ti=h('input',{type:'text', className:'r1search', list:'r1SongList', placeholder:'Type the song (title — artist autocompletes)', value:cur?cur.title:'', 'aria-label':'Song in her head', autocomplete:'off'}); const ar=h('input',{type:'text', className:'r1search', placeholder:'Artist', value:cur?cur.artist:'', 'aria-label':'Artist'});
  if(!document.getElementById('r1SongList')) box.append(h('datalist',{id:'r1SongList'})); r1LoadSongDb();
  box.append(ti, ar);
  if(sug.length>1) box.append(h('div',{className:'b59chips'}, ...sug.map(s=>h('button',{type:'button', className:'b59sb', on:{click:()=>{ ti.value=s.title||s.song||''; ar.value=s.artist||''; show({artist:ar.value, title:ti.value, fact:s.fact||s.note||'', id:s.id}, true); }}}, (s.title||s.song||'?')+(s.artist?' — '+s.artist:'')))));
  view.append(box, out);
  const show=async(o, save)=>{ out.innerHTML=''; if(!o||!o.title){ out.append(h('p',{className:'hint'}, sug.length?'Pick one of today\'s suggestions or type her song.':'Type the song she woke up with.')); return; }
    await r1LoadSongDb(); const m=r1DbMatchTyped(o.title); if(m){ o.title=m.title; o.artist=m.artist; ti.value=m.title; ar.value=m.artist; }
    if(save){ b59CSong[date]={artist:o.artist||'', title:o.title, fact:o.fact||'', at:Date.now(), id:o.id||'', by:b59Prof()}; b59XSave('csg'); }
    const card=h('div',{className:'ncard b59callcard'}); card.append(h('div',{className:'stitle'}, o.title), o.artist?h('div',{className:'sartist'}, o.artist):null);
    const pl=h('div',{className:'b59calln'}, 'Checking Z93 play history…'), lib=h('div',{className:'b59calln'}), fact=h('div',{className:'b59calln fact'}, o.fact?'💡 '+o.fact:'');
    card.append(pl, lib, fact);
    const paint=()=>{ const pi=b59PlayedInfo(o.title,o.artist); pl.textContent=!pi.loaded && !pi.n?'Checking Z93 play history…':(pi.n?'▶ Played on Z93 '+pi.n+'× (last 60 days) · last '+b59Ago(pi.last||Date.now()):'✗ Not played on Z93 in the last 60 days'); pl.className='b59calln '+(pi.n?'yes':'no');
      lib.innerHTML=''; if(b59InLibrary(o.title,o.artist)) lib.append('✓ In the song library'); else { lib.append('✗ Not in the library '); lib.append(h('button',{type:'button', className:'b59sb', on:{click:()=>{ tapHaptic(); b59CaliAdd({title:o.title, artist:o.artist}, 'song in her head'); }}}, '📚 Add to Cali\'s library')); } };
    paint(); if(!b59PlayedSum) loadPlayed().then(paint);
    const it={title:o.title+(o.artist?' — '+o.artist:''), _id:o.id||('csg:'+date), src:'cal_song', tag:'cal_song'};   /* v59p-caliview */
    card.setAttribute('data-keep-id', it._id);
    try{ card.append(h('div',{className:'airsec'}, airBtn('cal:'+it._id, it.title, 'cal_song', true, o.fact||''))); }catch(e){}
    card.append(h('div',{className:'b59calrow'}, h('button',{type:'button', className:'b59sb', on:{click:()=>b59LogPlayOpen({title:o.title, artist:o.artist})}}, '＋ Log a play'), h('button',{type:'button', className:'b59sb', on:{click:()=>b59Copy('Cali woke up with '+o.title+(o.artist?' by '+o.artist:'')+' in her head'+(o.fact?'. '+o.fact:''),'Copied')}}, '⧉ Copy bit')));
    try{ if(typeof b59CaliCardChrome==='function') b59CaliCardChrome(card, it, 'cal_song'); }catch(e){}
    out.append(card);
    if(!o.fact){ try{ const lk=await Promise.race([lookupSong(o.title,o.artist), new Promise(r=>setTimeout(()=>r({}),5000))]); const bits=[]; if(lk.year) bits.push('Released '+lk.year); if(lk.album) bits.push('album: '+lk.album); const st=lk.story?String(lk.story).split(/(?<=[.!?])\s/).slice(0,2).join(' '):''; fact.textContent='💡 '+(st||bits.join(' · ')||'No fun fact found. Add your own on the sheet (callie.songInHead[].fact).'); if(st&&bits.length) fact.append(h('small',{}, ' ('+bits.join(' · ')+')')); }catch(e){ fact.textContent=''; } } };
  const go=()=>show({artist:ar.value.trim(), title:ti.value.trim(), fact:(cur&&cur.fact&&normT(cur.title)===normT(ti.value))?cur.fact:'', id:cur&&cur.id}, true); ti.addEventListener('change', go); ar.addEventListener('change', go);
  show(cur, false); }
async function loadPlayed(){ if(b59PlayedSum) return b59PlayedSum; try{ b59PlayedSum=isHttp?await fetchJson('played-summary.json'):null; }catch(e){ b59PlayedSum=null; } if(!b59PlayedSum) b59PlayedSum={songs:[]}; return b59PlayedSum; }
function calTea(view){ calHead(view,'☕ Cali\'s Tea Party','Celebrity news & gossip'); const L=calArr('teaParty','tp'); if(L.length) L.forEach(x=>view.append(calCard(x,'tea'))); else calEmpty(view,'No Tea Party items on today\'s sheet yet. Live celebrity news is below.');
  const live=((gossip&&gossip.items)||[]).map(it=>Object.assign({live:true,tag:'gossip'},it)); view.append(h('div',{className:'nsub'}, 'Live celebrity news')); const ord=b59Learn(live,'gossip'); ord.slice(0,15).forEach(it=>view.append(newsCard(it,'gossip')));
  if(!ord.length) calEmpty(view,'Live gossip is loading…'); view.append(b59MoreBox('gossip', null, 'celebrity news')); }
function calAudio(view){ calHead(view,'🔊 Trending audio','All of today\'s audio · every host');
  const shown=renderClipTracker(view); hsTrendingExtras(view);
  if(!shown && !view.querySelector('.taextra')){ const b=h('button',{type:'button', className:'loadclips'}, isHttp?'🔊 Load today\'s clips':'🔊 Open the -audio JSON file for clips'); b.onclick=loadAudioVariant; view.append(b); } }
/* v59p-chunk1: callie.trendingAudio[] items for the one Trending audio home. Pointers ({pointer:'2026-11-30-c03'}) resolve to the real clip by id;
   a clip already listed in the tracker is not repeated. Unresolved / non-clip items still show as a card. */
function hsTrendingExtras(view){ let L=[]; try{ L=calArr('trendingAudio','ta'); }catch(e){} if(!L.length) return 0;
  const have=new Set([...view.querySelectorAll('.clc[data-akey]')].map(e=>e.getAttribute('data-akey')).filter(Boolean));
  const haveId=new Set([...view.querySelectorAll('.clc[data-id]')].map(e=>e.getAttribute('data-id')));
  let n=0;
  for(const x of L){ const pid=x.pointer||x.clipId||x.clip||x.id_ref||''; const c=pid?storyClipById(pid):null;
    if(c){ const k=audioKey(c); if((k && have.has(k)) || haveId.has(c.id)) continue; if(k) have.add(k); haveId.add(c.id);
      const card=h('article',{className:'ncard b59cal taextra', 'data-keep-id':x.id, 'data-clip':c.id}, h('div',{className:'tt'}, c.title||calTtl(x)));
      card.append(inlineClipBtn(c)); view.append(card); n++; continue; }
    if(pid) continue;   // pointer to a clip that is not on today's sheet: nothing playable to show
    const card=calCard(x,'audio'); card.classList.add('taextra'); view.append(card); n++; }
  return n; }
function calEvents(view){ calHead(view,'📅 Events','This week at Z93 + concerts'); if(typeof evCard==='function'){ try{ view.append(evCard()); }catch(e){ console.warn('events', e); } }   /* evRebuild */ let L=calArr('events','ev'); if(!L.length) L=calSheetLines('events'); L.forEach(x=>view.append(calCard(x,'events',{cls:'stub'})));
  let wk=[]; try{ wk=weekCalCollect(etParts()); }catch(e){} view.append(h('div',{className:'nsub'}, 'This week at Z93')); const by={}; wk.forEach(it=>{ (by[it.date]=by[it.date]||[]).push(it); });
  const days=Object.keys(by).sort(); if(!days.length) calEmpty(view,'Nothing on the Z93 calendar this week.'); days.forEach(d=>{ const g=h('div',{className:'b59evday'}, h('b',{}, nice(d))); by[d].forEach(it=>g.append(h('div',{className:'b59evrow'}, (typeof weekCalRange==='function'&&weekCalRange(it))||'', ' ', it.title||it.text||it.name||''))); view.append(g); });
  try{ const cc=b59ConcertsCard(); if(cc) view.append(cc); }catch(e){} }
function calFb(view){ calHead(view,'📣 Facebook drafts','Copy only · never posted'); const L=calArr('fbDrafts','fb').filter(x=>!x.for||x.for==='callie'||x.profile==='callie'); view.append(h('p',{className:'hint'}, 'Drafts only. Copy the text and post it yourself; the app never posts to Facebook.'));
  if(!L.length) calEmpty(view,'No Facebook drafts for Cali on today\'s sheet yet (callie.fbDrafts[]).'); L.forEach(x=>view.append(calCard(x,'fb',{cls:'fbdraft'}))); }
function calLiners(view){ calHead(view,'💬 Liners','Say it on air'); const a=calArr('liners','ln'); if(!a.length) calEmpty(view,'No liners on today\'s sheet yet (callie.liners[]).');
  a.forEach(x=>view.append(calCard(x,'liners'))); }
function calLifestyle(view){ calHead(view,'🌿 Lifestyle trends','Say it on air'); let b=calArr('lifestyle','ls'); if(!b.length) b=calSheetLines('lifestyle'); if(!b.length) calEmpty(view,'No lifestyle trends on today\'s sheet yet (callie.lifestyle[]).');
  b.forEach(x=>view.append(calCard(x,'lifestyle'))); }
function calBuzz(view){ calHead(view,'🔥 Trending local buzz','Daily Buzz carry-over'); const L=calArr('localBuzz','lb'); L.forEach(x=>view.append(calCard(x,'buzz')));
  const s=state.sheet&&state.sheet.buzz; if(s && s.content){ const d=h('details',{className:'b59gotbox', open:!L.length}, h('summary',{}, 'From the morning sheet')); const c=h('div',{className:'content'}); try{ richLines(c, cleanText(s.content)); }catch(e){ c.textContent=cleanText(s.content); } d.append(c); view.append(d); }
  const ab=b59AutoBuzz(); if(ab) view.append(ab); else if(!L.length) calEmpty(view,'No local buzz yet.'); }
const OFFICE_RX=/\b(school|student|teacher|district|college|university|campus|snow day|closing|closure|office|workplace|coworker|boss|employee|worker|job|hiring|pay|raise|remote|commute|lunch|holiday|vacation|schedule|monday|friday|weekend)\b/i;
function calOffice(view){ calHead(view,'🏢 Office & school bits','Plenty to pull from'); let L=calArr('officeSchool','os'); if(!L.length) L=calSheetLines('officeschool'); L.forEach(x=>view.append(calCard(x,'office',{pre:x.kind?h('span',{className:'npill'}, x.kind):null})));
  const f=i=>OFFICE_RX.test((i.title||'')+' '+(i.desc||'')); const T=tickerCur||{}; const pre=[]; ['local','national'].forEach(sc=>{ const s=T[sc]||{}; b59MapPool([].concat(s.picks||[], s.more||[], s.pool||[], s.alt||[]), 'auto').forEach(i=>{ if(f(i) && !pre.some(p=>normT(p.title)===normT(i.title))) pre.push(i); }); });
  view.append(h('div',{className:'nsub'}, 'Auto-picked from today\'s news')); if(!L.length && !pre.length) calEmpty(view,'Nothing office or school related in the news yet.'); b59Learn(pre,'office').slice(0,10).forEach(i=>view.append(newsCard(i,'office')));
  view.append(b59MoreBox('national', f, 'office & school')); }
/* menu + boot */
function b59XBoot(){ const dg=document.querySelector('.dgroup'); if(dg && !hsHides('stationEditors')){ const mk=(ic,t,sm,fn)=>h('button',{className:'drow act', type:'button', on:{click:fn}}, h('span',{className:'ic','aria-hidden':'true'}, ic), h('span',{className:'tx'}, t, h('small',{}, sm)));
    dg.append(mk('🎧','Log a play','Song played off-system (Spotify etc.)',()=>{ closeDrawer(); b59LogPlayOpen(); }), mk('📚','Cali\'s library queue','Songs to add to the library',()=>{ closeDrawer(); b59OpenInbox(); }), mk('📤','Export manual plays','For the 4 AM pass',()=>{ download('manual-plays.json',{updated:new Date().toISOString(), plays:b59PlaysAll()}); toast('⬇ '+b59PlaysAll().length+' manual plays'); })); }
  b59BrkPaint(); loadPlayed(); setTimeout(()=>b59BrkPoll(false), 4000); setInterval(()=>b59BrkPoll(false), 5*60e3); setInterval(()=>{ try{ b59PaintTease(); }catch(e){} }, 30000); try{ b59PaintTease(); }catch(e){} }

/* ---- drawer rows, tick hook, boot ---- */
function r1Boot(){
  const dg=h('div',{className:'dgroup'}, h('div',{className:'dlab'}, 'Show tools'),
    h('button',{className:'drow act', type:'button', on:{click:()=>{ closeDrawer(); r1OpenArchive(); }}}, h('span',{className:'ic','aria-hidden':'true'},'🔎'), h('span',{className:'tx'}, 'Search the archive', h('small',{}, 'Did we already do this?'))),
    h('button',{className:'drow act z93only', type:'button', on:{click:()=>{ closeDrawer(); r1OpenPreview(); }}}, h('span',{className:'ic','aria-hidden':'true'},'🌙'), h('span',{className:'tx'}, 'Tomorrow preview', h('small',{}, 'Guests, giveaways, reads, days'))),
    h('button',{className:'drow act', type:'button', on:{click:()=>{ closeDrawer(); r1DownloadZip(); }}}, h('span',{className:'ic','aria-hidden':'true'},'⬇'), h('span',{className:'tx'}, 'Download today\'s audio', h('small',{}, 'One ZIP for the board'))),
    h('button',{className:'drow act z93only', type:'button', on:{click:()=>{ r1ExportUsed(); }}}, h('span',{className:'ic','aria-hidden':'true'},'📤'), h('span',{className:'tx'}, 'Export Used/Skipped', h('small',{}, 'Hot Sheet ranks tomorrow from it'))),
    h('button',{className:'drow act z93only', type:'button', on:{click:()=>{ r1ExportQueue(); }}}, h('span',{className:'ic','aria-hidden':'true'},'🎵'), h('span',{className:'tx'}, 'Export song queue', h('small',{}, 'New songs for the song database'))));
  const bn=document.getElementById('buildNote'); if(bn && bn.parentNode) bn.parentNode.insertBefore(dg, bn);
  try{ b59XBoot(); }catch(e){ console.warn('b59 boot', e); }
  $('#r1ModalClose').onclick=()=>$('#r1Modal').classList.remove('on');
  r1LoadStation(); r1LoadSongDb();
  setInterval(()=>{ try{ r1Paint(); }catch(e){} }, 15000);
}
try{ r1Boot(); }catch(e){ console.warn('round1 boot', e); }
try{ hsJoinFirstRun(); }catch(e){ console.warn('join first run', e); }   // after every store (stOv etc.) exists
try{ b59ClipMigrate(); }catch(e){ console.warn('clip migrate', e); }
try{ b59LoadCuration(); fetchScoresCtx(); b59LoadEvents(); b59LoadConcerts(); setInterval(b59LoadConcerts, 30*60000); hsLoadTours(); setInterval(hsLoadTours, 60*60000); }catch(e){ console.warn('b59 boot', e); }
/* ---- compact clock row (tomorrow preview + viewing-another-day chip live beside the date/now chips) ---- */
function b59CompactRow(){ const row=$('#daysRow'); if(!row) return; const p=etParts();
  let t=$('#tmrwBtn'); if(!t){ t=h('button',{type:'button', id:'tmrwBtn', 'aria-label':'Tomorrow preview', on:{click:()=>{ try{ r1OpenPreview(); }catch(e){} }}}, '🌙 Tomorrow'); const dw=$('#dowLabel'); if(dw&&dw.nextSibling) row.insertBefore(t,dw.nextSibling); else row.append(t); }
  t.hidden=!(hmMin(p.hm)>=17*60);
  let c=$('#dateChip'); if(!c){ c=h('button',{type:'button', id:'dateChip', title:'Back to the latest sheet', on:{click:()=>{ const lb=$('#latestBtn'); if(lb) lb.click(); }}}); row.insertBefore(c, t.nextSibling); }
  const lab=($('#dateLabel')||{}).textContent||''; const off=lab && !/^latest/i.test(lab.trim());
  c.hidden=!off; if(off) c.textContent='📅 '+lab.replace(/\s+/g,' ').trim().slice(0,28)+' · latest ⏭'; }
(function(){ const dl=$('#dateLabel'); if(dl){ try{ new MutationObserver(()=>b59CompactRow()).observe(dl,{childList:true,characterData:true,subtree:true}); }catch(e){} dl.addEventListener('click',()=>{ const dp=$('#datePick'); if(!dp) return; try{ if(dp.showPicker){ dp.showPicker(); return; } }catch(e){} dp.focus(); dp.click(); }); }
  b59CompactRow(); setInterval(b59CompactRow, 60000); })();
/* ---- section slider bar: drag with the mouse, wheel scrolls sideways, big arrows on PC ---- */
(function(){ const nav=$('#tabs'), bar=$('#tabsBar'); if(!nav||!bar) return;
  const mk=(dir,lab)=>{ const b=h('button',{type:'button', className:'tabarrow', 'aria-label':lab, on:{click:()=>nav.scrollBy({left:dir*Math.max(240,nav.clientWidth*0.7), behavior:'smooth'})}}, dir<0?'‹':'›'); return b; };
  const L=mk(-1,'Scroll sections left'), Rr=mk(1,'Scroll sections right'); bar.insertBefore(L, nav); nav.after(Rr);
  const upd=()=>{ L.disabled=nav.scrollLeft<=2; Rr.disabled=nav.scrollLeft>=nav.scrollWidth-nav.clientWidth-2; };
  nav.addEventListener('scroll',upd,{passive:true}); addEventListener('resize',upd); new MutationObserver(()=>setTimeout(upd,0)).observe(nav,{childList:true}); setTimeout(upd,300);
  nav.addEventListener('wheel',e=>{ if(nav.scrollWidth<=nav.clientWidth+2) return; if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){ nav.scrollLeft+=e.deltaY+e.deltaX; e.preventDefault(); } },{passive:false});
  let st=null, moved=false;
  nav.addEventListener('pointerdown',e=>{ if(e.pointerType!=='mouse'||e.button!==0) return; st={x:e.clientX, sl:nav.scrollLeft}; moved=false; });
  addEventListener('pointermove',e=>{ if(!st) return; const dx=e.clientX-st.x; if(!moved && Math.abs(dx)>5){ moved=true; nav.classList.add('dragging'); } if(moved) nav.scrollLeft=st.sl-dx; });
  addEventListener('pointerup',()=>{ if(st && moved){ setTimeout(()=>nav.classList.remove('dragging'),0); } st=null; });
  nav.addEventListener('click',e=>{ if(moved){ e.preventDefault(); e.stopPropagation(); moved=false; } },true);
})();


/* ---- v59p-chunk1: right-edge weather tab + left Sections pullout (above the host buttons). The two never open each other. ---- */
(function(){ const grid=$('#wxGrid'), tb=$('#tabsBar'), nav=$('#tabs'), menu=$('#menuBtn'), dot=$('#syncDot'), st=$('#showTabs');
  if(!grid||!tb||!nav) return;
  const info=h('div',{id:'topInfo'}); ['#adv','#studioSlot','#wxSponsor','#traffic'].forEach(s=>{ const el=$(s); if(el) info.append(el); });
  grid.before(info);   // studio line, weather sponsor read, advisories and traffic stay in the header
  const scrim=h('div',{id:'edgeScrim', hidden:true});
  const wxClose=h('button',{type:'button', id:'wxPanelClose', 'aria-label':'Close weather'}, '✕');
  const wxP=h('aside',{id:'wxPanel', role:'dialog', 'aria-label':'Weather', hidden:true}, h('div',{className:'eph'}, h('b',{}, '☁ Weather'), wxClose));
  wxP.append(grid);
  const wxTab=h('button',{type:'button', id:'wxTab', 'aria-controls':'wxPanel', 'aria-expanded':'false', 'aria-label':'Open weather'}, h('span',{id:'wxTabIcon','aria-hidden':'true'}), h('span',{id:'wxTabTemp'}, '--'));
  const secClose=h('button',{type:'button', id:'secPanelClose', 'aria-label':'Close sections'}, '✕');
  const secP=h('aside',{id:'secPanel', role:'dialog', 'aria-label':'Sections', hidden:true}, h('div',{className:'eph'}, h('b',{}, '☰ Sections'), secClose));
  if(menu) secP.append(menu); if(dot) secP.append(dot); secP.append(nav);
  const secBtn=h('button',{type:'button', id:'secBtn', 'aria-controls':'secPanel', 'aria-expanded':'false', 'aria-label':'Open sections'}, h('span',{className:'bars','aria-hidden':'true'}, h('i'), h('i'), h('i')), h('span',{className:'sl'}, 'Sections'), h('span',{id:'secTemp'}, ''));
  document.body.append(scrim, secP, wxP, secBtn, wxTab);
  const close=()=>{ secP.hidden=true; wxP.hidden=true; scrim.hidden=true; secBtn.hidden=false; wxTab.hidden=false; secBtn.setAttribute('aria-expanded','false'); wxTab.setAttribute('aria-expanded','false'); };
  const openSec=()=>{ close(); secP.hidden=false; scrim.hidden=false; secBtn.setAttribute('aria-expanded','true');
    const on=nav.querySelector('[aria-selected="true"]'); setTimeout(()=>{ try{ (on||secClose).focus({preventScroll:true}); if(on) on.scrollIntoView({block:'nearest'}); }catch(e){} },20); };
  const openWx=()=>{ close(); wxP.hidden=false; scrim.hidden=false; wxTab.hidden=true; wxTab.setAttribute('aria-expanded','true');
    wxHourSel=null; $('#hourlyGraph').scrollLeft=0; renderWeather(); fetchWxGrid(); loadRadar();   // always opens on the current hour
    setTimeout(()=>{ try{ wxClose.focus({preventScroll:true}); }catch(e){} },20); };
  secBtn.addEventListener('click', e=>{ e.stopPropagation(); if(typeof tapHaptic==='function') tapHaptic(); if(secP.hidden) openSec(); else close(); });
  wxTab.addEventListener('click', e=>{ e.stopPropagation(); if(typeof tapHaptic==='function') tapHaptic(); openWx(); });
  secClose.onclick=close; wxClose.onclick=close; scrim.onclick=close;
  nav.addEventListener('click', e=>{ if(e.target.closest('button')) setTimeout(close, 0); });   // picking a section closes the list
  if(menu) menu.addEventListener('click', ()=>{ if(!secP.hidden) close(); }, true);           // the ☰ Menu drawer opens on its own
  addEventListener('keydown', e=>{ if(e.key==='Escape' && (!secP.hidden || !wxP.hidden)) close(); });
  const mirror=()=>{ const t=(($('#wxTemp')||{}).textContent||'--').trim(); const ic=($('#wxIcon')||{}).innerHTML||'';
    $('#wxTabTemp').textContent=t; $('#wxTabIcon').innerHTML=ic; $('#secTemp').textContent=(t && t!=='--')?t:'';
    wxTab.setAttribute('aria-label','Open weather'+(t && t!=='--'?' · '+t:'')); };
  try{ const mo=new MutationObserver(mirror); ['#wxTemp','#wxIcon'].forEach(s=>{ const el=$(s); if(el) mo.observe(el,{childList:true,characterData:true,subtree:true}); }); }catch(e){}
  mirror();
  const place=()=>{ if(!st) return; const r=st.getBoundingClientRect(); const top=r.height?r.top:innerHeight-24;
    secBtn.style.bottom=Math.max(8, innerHeight-top+10)+'px'; document.documentElement.style.setProperty('--stTop', top+'px'); };
  addEventListener('resize', place); if(st){ try{ new MutationObserver(()=>setTimeout(place,0)).observe(st,{childList:true,subtree:true,attributes:true}); }catch(e){} try{ new ResizeObserver(place).observe(st); }catch(e){} }
  place(); setTimeout(place, 300);
  window.__hsChunk1={openSec, openWx, close, place, mirror};
})();


/* v59p-hostpicker: one compact host control next to Sections; hide when pullout/Menu is open */
(function(){
  function go(){
    if(!window.__hsChunk1){ setTimeout(go, 20); return; }
    const secBtn=document.getElementById('secBtn');
    const st=document.getElementById('showTabs');
    if(typeof hsHides==='function' && hsHides('hosts')) return;   /* v59r-logout: never paint the AJ host chip on Good Vibes */
    if(!secBtn || document.getElementById('hostPick')) return;
    if(st){ st.setAttribute('aria-hidden','true'); }
    const btn=h('button',{type:'button', id:'hostPick', 'aria-haspopup':'menu', 'aria-expanded':'false'},
      h('span',{className:'hp-ic','aria-hidden':'true'}, '👤'),
      h('span',{className:'hp-name'}, ''),
      h('span',{className:'hp-caret','aria-hidden':'true'}, '▾'));
    const menu=h('div',{id:'hostMenu', role:'menu', hidden:true});
    const wrap=h('div',{id:'edgeLeft'});
    secBtn.replaceWith(wrap); wrap.append(secBtn, btn);
    document.body.append(menu);
    const HOSTS=[{id:'truce',name:'AJ',hours:'6–10',cls:'tab-aj'},{id:'courtney',name:'Courtney',hours:'10–2',cls:'tab-courtney'},{id:'callie',name:'Cali',hours:'2–7',cls:'tab-cali'}];
    const vp=()=> (window.__b59&&typeof __b59.viewProfile==='function'?__b59.viewProfile():(typeof viewProfile==='function'?viewProfile():'truce'))||'truce';
    const sv=(id)=>{ if(window.__b59&&typeof __b59.setViewProfile==='function') return __b59.setViewProfile(id); return setViewProfile(id); };
    const currentId=()=> vp();
    const paintBtn=()=>{
      const id=currentId();
      const t=HOSTS.find(x=>x.id===id);
      const label=t?t.name:((typeof showTabLabel==='function'&&showTabLabel(id))||id);
      btn.querySelector('.hp-name').textContent=label;
      const away=btn.classList.contains('is-away');
      btn.className='';
      btn.classList.add(t?t.cls:(id==='studio'?'tab-studio':'tab-aj'));
      if(away) btn.classList.add('is-away');
      btn.setAttribute('aria-label','Host: '+label+'. Change host view');
      btn.dataset.profile=id;
    };
    const studioApplies=()=>{ try{ return (typeof deviceRole==='function'?deviceRole():'')==='studio' && (typeof isShowDay!=='function'||isShowDay()); }catch(e){ return false; } };
    const closeMenu=()=>{ menu.hidden=true; menu.classList.remove('on'); btn.setAttribute('aria-expanded','false'); };
    const placeMenu=()=>{ if(menu.hidden) return; const r=btn.getBoundingClientRect();
      menu.style.left=Math.max(8, r.right+6)+'px'; menu.style.bottom=Math.max(8, innerHeight-r.bottom)+'px'; };
    const openMenu=()=>{
      if(btn.classList.contains('is-away')) return;
      menu.innerHTML='';
      const cur=currentId();
      HOSTS.forEach(t=>{
        const b=h('button',{type:'button', className:'hm-item'+(t.id===cur?' on':''), role:'menuitem', 'data-profile':t.id}, t.name+' '+t.hours);
        if(t.id===cur) b.setAttribute('aria-current','true');
        b.onclick=e=>{ e.stopPropagation(); if(typeof tapHaptic==='function') tapHaptic(); sv(t.id); closeMenu(); paintBtn(); };
        menu.append(b);
      });
      if(studioApplies()){
        const b=h('button',{type:'button', className:'hm-item', role:'menuitem', 'data-profile':'studio'}, 'Studio');
        b.onclick=e=>{ e.stopPropagation(); if(typeof tapHaptic==='function') tapHaptic(); const auto=(typeof autoProfile==='function'&&autoProfile())||(window.__b59&&__b59.viewProfile&&__b59.viewProfile())||'truce'; sv(auto); closeMenu(); paintBtn(); };
        menu.append(b);
      }
      menu.hidden=false; menu.classList.add('on'); btn.setAttribute('aria-expanded','true'); placeMenu();
    };
    btn.addEventListener('click', e=>{ e.stopPropagation(); if(typeof tapHaptic==='function') tapHaptic(); if(btn.classList.contains('is-away')) return; if(menu.hidden) openMenu(); else closeMenu(); });
    document.addEventListener('click', e=>{ if(!menu.contains(e.target) && !btn.contains(e.target)) closeMenu(); });
    addEventListener('keydown', e=>{ if(e.key==='Escape') closeMenu(); });
    addEventListener('resize', placeMenu);
    const pulloutOpen=()=>{
      const secP=document.getElementById('secPanel');
      const drawer=document.getElementById('drawer');
      return !!((secP && !secP.hidden) || (drawer && drawer.getAttribute('aria-hidden')==='false'));
    };
    const syncAway=()=>{
      const away=pulloutOpen();
      if(away) closeMenu();
      [btn, menu].forEach(el=>{
        el.classList.toggle('is-away', away);
        if(away){
          el.setAttribute('aria-hidden','true');
          el.style.opacity='0'; el.style.visibility='hidden'; el.style.pointerEvents='none'; el.style.transform='translateX(-140%)';
        } else {
          el.removeAttribute('aria-hidden');
          el.style.opacity=''; el.style.visibility=''; el.style.pointerEvents=''; el.style.transform='';
        }
      });
    };
    const C=window.__hsChunk1||{};
    ['openSec','openWx','close'].forEach(k=>{ const orig=C[k]; if(typeof orig==='function') C[k]=function(){ const r=orig.apply(this, arguments); syncAway(); return r; }; });
    try{
      const mo=new MutationObserver(syncAway);
      const secP=document.getElementById('secPanel'); const drawer=document.getElementById('drawer');
      if(secP) mo.observe(secP,{attributes:true,attributeFilter:['hidden']});
      if(drawer) mo.observe(drawer,{attributes:true,attributeFilter:['aria-hidden','class']});
    }catch(e){}
    const menuBtn=document.getElementById('menuBtn'); if(menuBtn) menuBtn.addEventListener('click', ()=>setTimeout(syncAway,0), true);
    if(typeof C.place==='function'){
      const prev=C.place;
      C.place=function(){ prev(); secBtn.style.bottom=''; const top=wrap.getBoundingClientRect().top; document.documentElement.style.setProperty('--stTop', (top||innerHeight-80)+'px'); };
    }
    if(typeof setViewProfile==='function'){
      const sv=setViewProfile;
      window.setViewProfile=function(){ const r=sv.apply(this, arguments); paintBtn(); return r; };
    }
    if(typeof renderShowTabs==='function'){
      const rs=renderShowTabs;
      window.renderShowTabs=function(){ const r=rs.apply(this, arguments); paintBtn(); return r; };
    }
    paintBtn(); syncAway();
    window.__hsHostPick={paintBtn, openMenu, closeMenu, syncAway, pulloutOpen, btn, menu, wrap};
  }
  go();
})();

window.__hsChunk2={calFindPtr:(p,x)=>calFindPtr(p,x||{}), flagListAll:()=>flagListAll(), savedList:()=>savedList(), storyBench:k=>storyBench(k), mvSheetBoxOffice:()=>mvSheetBoxOffice(), moviesData:()=>moviesData, setMovies:j=>{ moviesData=j; }, defaultShifts:()=>defaultShifts(), flagToggle:(s,on)=>flagToggle(s,on), setSaved:(m)=>{ savedMap=m; }};
window.__hsStudioQ={list:()=>studioqSheetPack().items, bench:()=>studioqSheetPack().bench, all:()=>studioqAll().all, pack:()=>studioqSheetPack(), norm:(q,i)=>studioqNorm(q,i), setOv:(o)=>{ studioqOv=o; }, clearOv:()=>{ studioqOv=null; }, remix:()=>studioqRemix, pins:()=>studioqPins, hits:()=>studioqHits, day:()=>studioqDay(), next:(o)=>studioqNext(o), remixTo:(s,p)=>studioqRemixTo(s,p), resolve:(o)=>studioqResolve(o), pin:(q)=>studioqTogglePin(q), hit:(q)=>studioqToggleHit(q), isPinned:(id)=>studioqIsPinned(id), isHit:(id)=>studioqIsHit(id), hitsText:()=>studioqHitsText(), bestFor:(p,s)=>studioqBestFor(p,s), ordered:()=>studioqOrdered(), load:()=>studioqLoad()};
window.__hs = state; // for debugging
window.__b59={clip:{markPlayed:(id)=>markPlayed(id), cst:(id)=>cst(id), wrapEntries:()=>wrapEntries(), air:()=>air}, weekCal:()=>weekCal, brkPoll:b59BrkPoll, brkPush:b59BrkPush, brkPaint:b59BrkPaint, tease:b59PaintTease, autoBuzz:b59AutoBuzz, caliAdd:b59CaliAdd, caliOpen:b59CaliOpen, Bricks:()=>b59Bricks, Got:()=>b59Got, Log:()=>b59Log, lock:b59Lock, gotIt:b59GotIt, undo:b59Undo, icons:b59Icons, battleTitle:b59BattleTitle, rels:b59Rels, tabsSet:b59TabsSet, boost:b59Boost, newsItems:newsItemsWithKeep, newsData:newsData, cur:()=>b59Cur, ctx:()=>scoresCtx, events:()=>weekEvents, viewProfile, setViewProfile, curNews, loadTicker:()=>loadTicker(true), syncSnap, syncApply, ticker:()=>tickerCur};
/* evRebuild-js:start */
/* evRebuild: Events timeline from events-feed.json (tools/events_build.py). Per-user pin + thumbs-down/hide and per-item owner
   are synced through the station sync (hs:evState via SYNC_KEYS/lsSet; sync kinds evp/evh/evo). */
var evFeed=lsGet('hs:evFeed', null);
var evState=lsGet('hs:evState', {pin:{}, hide:{}, owner:{}});
var evUi={filter:'all', all:false, days:7, showHidden:false};
var EV_OWNERS=['AJ + Courtney + Cali','AJ + Courtney','AJ','Courtney','Cali','Station'];   /* v59p-ajname */
function evNormState(){ evState=(evState&&typeof evState==='object')?evState:{}; evState.pin=evState.pin||{}; evState.hide=evState.hide||{}; evState.owner=evState.owner||{}; return evState; }
function evUser(){ const d=(typeof hsDevice!=='undefined'&&hsDevice)||''; if(d && d!=='studio' && d!=='unpinned') return d; try{ return profileId()||'truce'; }catch(e){ return 'truce'; } }
function evUserLabel(u){ if(hsHides('hosts')) return 'you'; try{ return (typeof hsWhoName==='function'?hsWhoName(u):u)||u; }catch(e){ return u; } }
function evSave(){ lsSet('hs:evState', evNormState()); }
function evSyncSnap(m){ evNormState(); for(const [u,r] of Object.entries(evState.pin)) for(const [id,o] of Object.entries(r||{})) if(o) m['evp:'+u+':'+id]=o;
  for(const [u,r] of Object.entries(evState.hide)) for(const [id,o] of Object.entries(r||{})) if(o) m['evh:'+u+':'+id]=o;
  for(const [id,o] of Object.entries(evState.owner)) if(o) m['evo:'+id]=o; }
function evSyncApply(kind, rest, val, del){ evNormState();
  if(kind==='evo'){ if(del) delete evState.owner[rest]; else evState.owner[rest]=val; }
  else { const j=rest.indexOf(':'); const u=rest.slice(0,j), id=rest.slice(j+1); const B=kind==='evp'?evState.pin:evState.hide; B[u]=B[u]||{}; if(del) delete B[u][id]; else B[u][id]=val; if(!Object.keys(B[u]).length) delete B[u]; }
  try{ LS.setItem('hs:evState', JSON.stringify(evState)); }catch(e){} evRepaintSoon(); }
var evRT=0;
function evRepaintSoon(){ clearTimeout(evRT); evRT=setTimeout(()=>{ try{ if(state && ((typeof calTabAlias==='function'?calTabAlias(state.tab):state.tab)==='events') && typeof renderView==='function') renderView();   /* v59p-calidedupe */ }catch(e){} }, 120); }
async function evLoad(){ if(!isHttp) return; try{ const j=await fetchJson('events-feed.json'); if(j && Array.isArray(j.items)){ evFeed=j; try{ LS.setItem('hs:evFeed', JSON.stringify(j)); }catch(e){} evRepaintSoon(); } }catch(e){} }
function evPinned(id){ const r=evNormState().pin[evUser()]; return r&&r[id]; }
function evHiddenRec(id){ const r=evNormState().hide[evUser()]; return r&&r[id]; }
function evTogglePin(id){ evNormState(); const u=evUser(); evState.pin[u]=evState.pin[u]||{}; if(evState.pin[u][id]) delete evState.pin[u][id]; else evState.pin[u][id]={by:u, at:new Date().toISOString()}; if(!Object.keys(evState.pin[u]).length) delete evState.pin[u]; evSave(); evRepaintSoon(); }
function evToggleHide(id){ evNormState(); const u=evUser(); evState.hide[u]=evState.hide[u]||{}; if(evState.hide[u][id]) delete evState.hide[u][id]; else { evState.hide[u][id]={by:u, at:new Date().toISOString()}; if(evState.pin[u]){ delete evState.pin[u][id]; if(!Object.keys(evState.pin[u]).length) delete evState.pin[u]; } } if(!Object.keys(evState.hide[u]).length) delete evState.hide[u]; evSave(); evRepaintSoon(); }
function evSetOwner(id, owner){ evNormState(); const u=evUser(); evState.owner[id]={owner:String(owner||''), by:u, at:new Date().toISOString()}; evSave(); evRepaintSoon(); }
function evOwner(it){ const o=evState.owner[it.seriesId||it.id]||evState.owner[it.id]; return evAjOwner((o&&o.owner)||it.owner||'', it); }
function evToday(){ try{ return etParts().date; }catch(e){ return new Date().toISOString().slice(0,10); } }
function evDays(a,b){ const A=Date.UTC(+a.slice(0,4),+a.slice(5,7)-1,+a.slice(8,10)), B=Date.UTC(+b.slice(0,4),+b.slice(5,7)-1,+b.slice(8,10)); return Math.round((B-A)/864e5); }
function evNice(d){ d=String(d||''); if(!/^\d{4}-\d\d-\d\d/.test(d)) return 'Date TBA'; const dt=new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7)-1,+d.slice(8,10),12)); return DAYS[dt.getUTCDay()]+' '+MONS[dt.getUTCMonth()]+' '+dt.getUTCDate(); }
function evT(tm){ if(!/^\d\d:\d\d$/.test(tm||'')) return ''; const [H,M]=tm.split(':').map(Number); return ((H%12)||12)+(M?':'+String(M).padStart(2,'0'):'')+(H>=12?'pm':'am'); }
function evCountdown(it, today){ if(it.endDate && it.date<=today && it.endDate>=today && it.endDate!==today) return 'Through '+evNice(it.endDate);
  const n=evDays(today, it._d||it.date); return n<=0?'Today':n===1?'Tomorrow':'In '+n+' days'; }
function evVisibleShift(it, prof){ const s=Array.isArray(it.shifts)&&it.shifts.length?it.shifts:['all']; return s.indexOf('all')>=0 || s.indexOf(prof)>=0; }
/* a station with its own artists: local shows stay, a Detroit or Z93-rotation show only when it fits what they play */
function evStationFit(it){ if(!it || it.type!=='Concert') return it; const f=hsShowFit(it.title||'');
  if(f) return Object.assign({}, it, {why:f.label+'.'});
  return (it.region==='Detroit' || it.inRotation) ? null : it; }
function evItems(){ const f=evFeed; if(!f||!Array.isArray(f.items)) return []; const today=evToday(); const end=(f.horizonEnd||'9999');
  return (HS_OWN_MUSIC?f.items.map(evStationFit).filter(Boolean):f.items).filter(it=>it && it.id && it.date && !((it.sources||[]).includes('z93-events') && gvWinnerDup(it.title,it.date)) && ((it.endDate||it.date)>=today) && it.date<=end && !(hsHides('z93Events') && (it.group==='z93' || (it.sources||[]).some(x=>/^z93/.test(String(x)))))).map(it=>Object.assign({}, it, {_d:(it.date<today?today:it.date)})); }
function evProf(){ try{ return profileId()||'truce'; }catch(e){ return 'truce'; } }
function evFiltered(){ const prof=evProf(); const allHosts=evUi.all || prof==='callie' || hsHides('hosts');
  return evItems().filter(it=> (allHosts || evVisibleShift(it, prof)) && (evUi.filter==='all' || (evUi.filter==='z93'?it.group==='z93':evUi.filter==='concerts'?it.type==='Concert':evUi.filter==='community'?it.type==='Community':true))); }
function evSrcName(s){ return ({'northern-express':'Northern Express','z93-giveaways':'Z93 giveaways','z93-guests':'Z93 guests','z93-events':'Z93 calendar','interlochen':'Interlochen','city-opera-house':'City Opera House','alluvion':'The Alluvion','little-river':'Little River Casino','odawa':'Odawa Casino','glca':'Great Lakes Center for the Arts','fillmore':'The Fillmore Detroit','lansing-center':'Lansing Center','ticketmaster':'Ticketmaster','nmc':'NMC','fresh-coast':'Fresh Coast','venue-page':'Venue page','tour-tracker':'Tour tracker'})[s]||String(s||''); }
function evCardOne(it, today){
  const pin=evPinned(it.id), hid=evHiddenRec(it.id);
  const c=h('div',{className:'evc'+(pin?' pinned':'')+(hid?' hid':''), 'data-ev-id':it.id, 'data-ev-type':it.type});
  const top=h('div',{className:'evtop'}, h('span',{className:'evtype t-'+it.type}, it.type==='Appearance-Remote'?'Appearance / Remote':it.type), h('span',{className:'evchip cd'}, evCountdown(it, today)));
  if(it.series && it.series.dates>1 && it.endDate && !(it.date<=today)) top.append(h('span',{className:'evchip'}, 'Runs through '+evNice(it.endDate)));
  if(it.series && it.series.of) top.append(h('span',{className:'evchip'}, 'Day '+it.series.day+' of '+it.series.of));
  if(it.newSinceYesterday) top.append(h('span',{className:'evchip new'}, 'NEW'));
  if(it.onSaleSoon) top.append(h('span',{className:'evchip sale'}, 'On sale soon'));
  if(it.tag==='comedy') top.append(h('span',{className:'evchip'}, '🎤 Comedy'));
  (it.flags||[]).forEach(fl=>top.append(h('span',{className:'evchip flag', title:'Flagged by the daily build'}, fl==='no-description'?'⚑ No description':fl==='no-date'?'⚑ No date':'⚑ '+fl)));
  c.append(top, h('div',{className:'evt'}, it.title||'Event'));
  const when=evNice(it._d||it.date)+(it.time?' · '+evT(it.time):'');
  const what=(it.category&&it.category!=='Other')?it.category:(it.tag==='comedy'?'Comedy':it.type==='Appearance-Remote'?'Appearance / Remote':it.type);
  const rows=[['What', what], ['When', when], ['Where', ajVisible(it.where||'See listing')], ['Who', evAjOwner(it.who, it)||'See listing'], ['Why', ajVisible(it.why||'See listing')]].filter(r=>!(r[0]==='Who' && (hsHides('hosts') || normT(r[1])===normT(it.title))));
  const f=h('div',{className:'evf'}); rows.forEach(([k,v])=>f.append(h('b',{},k), h('span',{}, String(v==null||v===''?'See listing':v)))); c.append(f);
  if(it.activations && it.activations.length){ const a=h('div',{className:'evacts'}, h('span',{className:'evby'}, 'Activations:')); it.activations.forEach(t=>a.append(h('span',{className:'evact'}, evT(t)))); if(it.how) a.append(h('span',{className:'evby'}, '· '+it.how)); c.append(a); }
  else if(it.how){ c.append(h('div',{className:'evacts'}, h('span',{className:'evby'}, it.how))); }
  if(it.desc && normT(it.desc)!==normT(it.why)){ const d=h('div',{className:'evd'}, ajVisible(it.desc)); d.addEventListener('click',()=>d.classList.toggle('open')); c.append(d); }
  const foot=h('div',{className:'evfoot'});
  foot.append(h('button',{type:'button', className:pin?'on evpin':'evpin', title:'Pin to the top for you', on:{click:()=>evTogglePin(it.id)}}, pin?'📌 Pinned':'📌 Pin'));
  foot.append(h('button',{type:'button', className:hid?'on evhide':'evhide', title:hid?'Show it again':'Hide this for you', on:{click:()=>evToggleHide(it.id)}}, hid?'↩ Unhide':'👎'));
  if(it.ownerEditable && !hsHides('hosts')){ const sel=h('select',{className:'evowner', title:'Owner', on:{change:e=>evSetOwner(it.seriesId||it.id, e.target.value)}}); const cur=evOwner(it); const opts=(EV_OWNERS.indexOf(cur)<0&&cur)?[cur].concat(EV_OWNERS):EV_OWNERS; opts.forEach(o=>{ const op=h('option',{value:o}, 'Owner: '+o); if(o===cur) op.selected=true; sel.append(op); }); foot.append(sel); }
  const src=(it.sources||[]).map(evSrcName).join(' + ');
  if(it.url) foot.append(h('a',{href:it.url, target:'_blank', rel:'noopener', title:src}, '↗ '+(src||'Source')));
  if(it.moreUrl) foot.append(h('a',{href:it.moreUrl, target:'_blank', rel:'noopener'}, 'Tickets / info'));
  else if(it.ticketUrl && it.ticketUrl!==it.url) foot.append(h('a',{href:it.ticketUrl, target:'_blank', rel:'noopener'}, 'Tickets'));
  const rec=pin||hid; if(rec && rec.at){ let t=''; try{ t=new Date(rec.at).toLocaleString('en-US',{timeZone:'America/New_York', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}); }catch(e){} foot.append(h('span',{className:'evby'}, (pin?'Pinned':'Hidden')+' by '+evUserLabel(rec.by)+(t?' · '+t+' ET':''))); }
  c.append(foot); return c; }
function evCard(){
  evNormState(); const wrap=h('section',{className:'evr', id:'evRebuild'});
  const f=evFeed; const today=evToday();
  wrap.append(h('h3',{}, '📅 Events · next 60 days'));
  if(!f||!Array.isArray(f.items)){ wrap.append(h('div',{className:'evempty'}, 'Events are loading…')); return wrap; }
  const all=evFiltered();
  const hiddenN=all.filter(it=>evHiddenRec(it.id)).length;
  const list=all.filter(it=>evUi.showHidden || !evHiddenRec(it.id));
  wrap.append(h('div',{className:'evsub'}, (hsHides('z93Events')?'Concerts and community events in one timeline · ':'This week at Z93, concerts and community events in one timeline · ')+list.length+' upcoming'+(f.updated?' · updated '+evNice(String(f.updated).slice(0,10))+' '+evT(String(f.updated).slice(11,16))+' ET':'')));
  const bar=h('div',{className:'evbar'});
  [['all','All'],['z93','This week at Z93'],['concerts','Concerts'],['community','Community']].filter(x=>!(x[0]==='z93' && hsHides('z93Events'))).forEach(([k,l])=>bar.append(h('button',{type:'button', className:evUi.filter===k?'on':'', 'data-ev-filter':k, on:{click:()=>{ evUi.filter=k; evRepaintSoon(); }}}, l)));
  const prof=evProf();
  if(prof!=='callie' && !hsHides('hosts')) bar.append(h('button',{type:'button', className:evUi.all?'on':'', 'data-ev-hosts':'1', on:{click:()=>{ evUi.all=!evUi.all; evRepaintSoon(); }}}, evUi.all?'Everyone':'Mine · '+(typeof showTabLabel==='function'?showTabLabel(prof):prof)));
  if(hiddenN) bar.append(h('button',{type:'button', className:evUi.showHidden?'on':'', 'data-ev-showhidden':'1', on:{click:()=>{ evUi.showHidden=!evUi.showHidden; evRepaintSoon(); }}}, (evUi.showHidden?'Hide hidden':'Hidden ('+hiddenN+')')));
  wrap.append(bar);
  const key=it=>it._d+(it.time||'99:99')+(it.title||'');
  const pins=list.filter(it=>evPinned(it.id)).sort((a,b)=>key(a).localeCompare(key(b)));
  if(pins.length){ wrap.append(h('div',{className:'evday'}, '📌 Pinned')); pins.forEach(it=>wrap.append(evCardOne(it, today))); }
  const rest=list.filter(it=>!evPinned(it.id)).sort((a,b)=>key(a).localeCompare(key(b)));
  const lim=evUi.days; let shown=0, lastDay='';
  for(const it of rest){ const n=evDays(today, it._d); if(n>=lim) break; if(it._d!==lastDay){ lastDay=it._d; wrap.append(h('div',{className:'evday', 'data-ev-day':it._d}, (n===0?'Today · ':n===1?'Tomorrow · ':'')+evNice(it._d))); } wrap.append(evCardOne(it, today)); shown++; }
  if(!shown && !pins.length) wrap.append(h('div',{className:'evempty'}, 'Nothing on the calendar for this filter.'));
  const more=rest.filter(it=>evDays(today,it._d)>=lim).length;
  if(more) wrap.append(h('button',{type:'button', className:'evmore', 'data-ev-more':'1', on:{click:()=>{ evUi.days=Math.min(60, evUi.days+14); evRepaintSoon(); }}}, 'Show more days ('+more+' more, through '+evNice(f.horizonEnd||today)+')'));
  const news=(f.news||[]).filter(n=>n&&n.title&&n.url);
  if(news.length){ const d=h('details',{className:'evnews'}, h('summary',{}, '📰 Local news · Northern Express ('+news.length+')')); news.forEach(n=>d.append(h('div',{className:'evn', 'data-ev-news':n.id||''}, h('a',{href:n.url, target:'_blank', rel:'noopener'}, n.title), h('div',{className:'evby'}, (n.pub?evNice(n.pub)+' · ':'')+'Source: Northern Express'+(n.section?' · '+n.section:'')), n.summary?h('div',{}, n.summary):null))); wrap.append(d); }
  return wrap; }
window.__evTest={ajVisible:(s)=>ajVisible(s), evAjOwner, owners:()=>EV_OWNERS, feed:()=>evFeed, setFeed:(j)=>{ evFeed=j; evRepaintSoon(); }, state:()=>evNormState(), user:evUser, items:evFiltered, ui:evUi, pin:evTogglePin, hide:evToggleHide, owner:evSetOwner, syncApply:(k,v)=>syncApply(k,v), syncKeys:()=>Object.keys(syncSnap()), syncHas:()=>SYNC_KEYS.has('hs:evState')};
try{ evLoad(); setInterval(evLoad, 60*60000); if(HS_OWN_MUSIC) hsArtistsReady.then(evRepaintSoon); }catch(e){}
/* evRebuild-js:end */
/* v59t-typingfix: typing is never lost. Background renders (clock tick, sync pull, new sheet, audio load, resume) wait while someone is typing in a text box (queued, run when the box loses focus or goes idle). Safety net: any render snapshots typed text + focus + caret and puts them back; drafts are also kept on this device (station-namespaced storage) so a reload keeps them. Passwords, sync codes and phone fields are never kept. */
const HS_TXT_SEL='input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]):not([type=range]):not([type=color]):not([type=hidden]):not([type=image]),textarea,[contenteditable=""],[contenteditable="true"]';
const HS_TYPING_IDLE_MS=45000, HS_DRAFT_TTL=10*60*1000, HS_DRAFT_MAX=30;
let hsLastAct=0, hsLastTap=0, hsRenderQ=new Map(), hsDrafts=null, hsDraftT=null;
const hsIsTxt=e=>!!(e && e.nodeType===1 && e.matches && e.matches(HS_TXT_SEL));
const hsFieldVal=e=>e.isContentEditable?e.textContent:e.value;
const hsSecret=e=>{ if(!e) return true; const t=(e.type||'').toLowerCase(); if(t==='password'||t==='tel') return true;
  const s=[e.id,e.name,e.getAttribute&&e.getAttribute('aria-label'),e.getAttribute&&e.getAttribute('placeholder'),e.getAttribute&&e.getAttribute('autocomplete')].join(' ');
  if(/pass|\bpw\b|secret|token|sync|pair|code|phone|\btel\b|cell|mobile/i.test(s)) return true;
  return !!(e.closest&&e.closest('#syncModal,#whoModal,#jqModal,#jqBody,#jqPanel,[data-no-draft]')); };
function hsTypingEl(){ const a=document.activeElement; if(!hsIsTxt(a) || !a.isConnected || a.readOnly || a.disabled) return null; if(a.getClientRects && !a.getClientRects().length) return null; return a; }
function hsTypingBusy(){ return !!hsTypingEl() && (Date.now()-hsLastAct)<HS_TYPING_IDLE_MS; }
function hsShouldDefer(){ return hsTypingBusy() && (Date.now()-hsLastTap)>1500; }   /* a tap/click you just made renders right away; only background renders wait */
function hsFieldKey(e){
  const lab=(e.getAttribute('aria-label')||e.getAttribute('placeholder')||e.name||e.id||e.className||e.type||'').toString().slice(0,60);
  const root=e.closest('.modal,[role=dialog],#r1Modal,#view')||document.body;
  const parts=[]; let n=e.parentElement, depth=0;
  while(n && n!==root && n!==document.body && depth<8 && parts.length<4){ depth++;
    for(const a of ['data-air','data-tid','data-flag-id','data-key','data-sec','data-song','data-guest','data-k']){ const v=n.getAttribute&&n.getAttribute(a); if(v){ parts.push(a.slice(5)+'='+String(v).slice(0,50)); break; } }
    if(n.id && !/^aired-/.test(n.id)) parts.push('#'+n.id);
    n=n.parentElement; }
  const scope=(root.id||root.className||'doc').toString().split(' ')[0]+':'+(root.id==='view'?(state&&state.tab||''):'');
  const base=scope+'|'+parts.join('/')+'|'+(e.type||e.tagName)+'|'+lab;
  let ord=0; try{ for(const x of root.querySelectorAll(HS_TXT_SEL)){ if(x===e) break; if((x.getAttribute('aria-label')||x.getAttribute('placeholder')||x.name||x.id||x.className||x.type||'').toString().slice(0,60)===lab && x.type===e.type) ord++; } }catch(_){}
  let prof=''; try{ prof=profileId(); }catch(_){}
  return prof+'|'+base+'|'+ord; }
function hsDraftLoad(){ if(hsDrafts) return hsDrafts; try{ hsDrafts=JSON.parse(LS.getItem('hs:drafts')||'{}')||{}; }catch(_){ hsDrafts={}; } const now=Date.now(); for(const k of Object.keys(hsDrafts)){ if(!hsDrafts[k]||now-hsDrafts[k].t>HS_DRAFT_TTL) delete hsDrafts[k]; } return hsDrafts; }
function hsDraftFlush(){ clearTimeout(hsDraftT); hsDraftT=null; if(!hsDrafts) return; const ks=Object.keys(hsDrafts).sort((a,b)=>hsDrafts[b].t-hsDrafts[a].t); for(const k of ks.slice(HS_DRAFT_MAX)) delete hsDrafts[k]; try{ if(ks.length) LS.setItem('hs:drafts', JSON.stringify(hsDrafts)); else LS.removeItem('hs:drafts'); }catch(_){} }
function hsDraftSave(e){ if(hsSecret(e)) return; const d=hsDraftLoad(); const k=e.__hsKey||(e.__hsKey=hsFieldKey(e)); const v=hsFieldVal(e);
  if(!v || v.length>4000){ if(d[k]){ delete d[k]; } } else d[k]={v, t:Date.now()};
  clearTimeout(hsDraftT); hsDraftT=setTimeout(hsDraftFlush, 400); }
function hsDraftDrop(e){ const d=hsDraftLoad(); const k=e.__hsKey; if(k && d[k]){ delete d[k]; clearTimeout(hsDraftT); hsDraftT=setTimeout(hsDraftFlush, 400); } }
function hsDraftRestoreInto(e){ if(e.__hsDraftSeen || hsSecret(e) || e.readOnly || e.disabled) return; e.__hsDraftSeen=true;
  if(hsFieldVal(e)) return; const d=hsDraftLoad(); const k=hsFieldKey(e); const r=d[k]; if(!r || Date.now()-r.t>HS_DRAFT_TTL) return;
  if(e.isContentEditable) e.textContent=r.v; else e.value=r.v; e.__hsKey=k; e.__hsDirty=1; try{ e.dispatchEvent(new Event('input',{bubbles:true})); }catch(_){} }
function hsDraftScan(){ if(Date.now()-hsLastTap<1500) return; try{ document.querySelectorAll(HS_TXT_SEL).forEach(hsDraftRestoreInto); }catch(_){} }
function hsSnapFields(){ const out=[]; try{ document.querySelectorAll(HS_TXT_SEL).forEach(e=>{ if(!e.__hsDirty || !e.isConnected) return; const v=hsFieldVal(e); if(!v) return;
    out.push({e, key:hsFieldKey(e), v, focus:document.activeElement===e, s:e.selectionStart, en:e.selectionEnd, st:e.scrollTop}); }); }catch(_){} return out; }
function hsRestoreFields(snap){ if(!snap||!snap.length) return; const claimed=new Set();
  let cands=[]; try{ cands=[...document.querySelectorAll(HS_TXT_SEL)]; }catch(_){}
  for(const s of snap){ if(s.e.isConnected) continue;
    const t=cands.find(c=>!claimed.has(c) && !c.__hsDirty && c!==s.e && hsFieldKey(c)===s.key); if(!t) continue; claimed.add(t);
    if(hsFieldVal(t)!==s.v){ if(t.isContentEditable) t.textContent=s.v; else t.value=s.v; }
    t.__hsDirty=1; t.__hsKey=s.key; t.__hsDraftSeen=true;
    if(s.focus){ try{ t.focus({preventScroll:true}); if(s.s!=null && t.setSelectionRange) t.setSelectionRange(s.s,s.en); t.scrollTop=s.st; }catch(_){} } } }
function hsRenderFlush(){ if(!hsRenderQ.size || hsShouldDefer()) return; const q=[...hsRenderQ.values()]; hsRenderQ.clear(); for(const j of q){ try{ j.fn.apply(j.self,j.args); }catch(e){ console.warn('deferred render', e); } } }
/* Text being highlighted on the page: hold background redraws, or the highlight vanishes before it can be copied. Changing pages, pressing a control, or a minute with no change to the highlight lets the redraw through. */
let hsSelAt=0, hsCtlAt=0, hsViewDrawn='';
document.addEventListener('selectionchange',()=>{ hsSelAt=Date.now(); });
document.addEventListener('click',e=>{ if(e.target && e.target.closest && e.target.closest('button,[role=button],input,select,summary,a')) hsCtlAt=Date.now(); },true);
function hsSelecting(){ try{ if(hsViewDrawn!==state.tab+'|'+state.date || Date.now()-hsSelAt>60000 || Date.now()-hsCtlAt<1500) return false; const g=getSelection(), v=document.getElementById('view'); return !!(g && !g.isCollapsed && v && v.contains(g.anchorNode)); }catch(_){ return false; } }
function hsGuardRender(fn, key){ const g=function(){ if(hsShouldDefer() || (key==='view' && hsSelecting())){ hsRenderQ.set(key,{fn:g,self:this,args:arguments}); return; }
    const snap=hsSnapFields(); let r; try{ r=fn.apply(this,arguments); } finally{ hsRestoreFields(snap); if(key==='view') hsViewDrawn=state.tab+'|'+state.date; } return r; }; g.__hsGuarded=true; return g; }
document.addEventListener('input',e=>{ const t=e.target; if(!hsIsTxt(t)) return; hsLastAct=Date.now(); t.__hsDirty=1; t.__hsDraftSeen=true; hsDraftSave(t); },true);
document.addEventListener('keydown',e=>{ if(hsIsTxt(e.target)){ hsLastAct=Date.now(); if(e.key==='Enter') hsSubmitSweep(e.target); } },true);
document.addEventListener('compositionupdate',()=>{ hsLastAct=Date.now(); },true);
document.addEventListener('focusin',e=>{ if(hsIsTxt(e.target)){ hsLastAct=Date.now(); hsDraftRestoreInto(e.target); } },true);
document.addEventListener('focusout',()=>{ setTimeout(hsRenderFlush, 120); },true);
for(const ev of ['pointerdown','touchstart','click','change']) document.addEventListener(ev,e=>{ hsLastTap=Date.now(); if(ev==='click' && e.target && e.target.closest && e.target.closest('button,[role=button],.airbtn,a')) hsSubmitSweep(e.target); },true);
/* after a button/Enter, drop drafts of boxes that were emptied, closed or removed (the form was submitted), so they don't come back */
function hsSubmitSweep(){ const keys=[]; try{ document.querySelectorAll(HS_TXT_SEL).forEach(e=>{ if(e.__hsKey && e.isConnected) keys.push(e.__hsKey); }); }catch(_){}
  if(!keys.length) return;
  setTimeout(()=>{ try{ const live=new Set(); document.querySelectorAll(HS_TXT_SEL).forEach(e=>{ if(e.__hsKey && e.isConnected && e.getClientRects().length && hsFieldVal(e)) live.add(e.__hsKey); });
    const d=hsDraftLoad(); let ch=false; for(const k of keys){ if(!live.has(k) && d[k]){ delete d[k]; ch=true; } }
    if(ch){ clearTimeout(hsDraftT); hsDraftT=setTimeout(hsDraftFlush, 400); } }catch(_){} }, 700); }
setInterval(()=>{ hsRenderFlush(); }, 1500);
renderView=hsGuardRender(renderView,'view');
if(typeof renderJonasQual==='function') renderJonasQual=hsGuardRender(renderJonasQual,'jq');
setTimeout(hsDraftScan, 1800); setTimeout(hsDraftScan, 6000);

window.__hsTest = { live:{check:hsLiveCheck, apply:hsLiveApply, busy:hsLiveBusy, seen:hsSeen, waiting:()=>[...hsLiveNew.keys()], touched:t=>{ hsTouchAt=t; }, appNew:hsAppNew, appTry:hsAppTry, appQuiet:hsAppQuiet}, spSettings:()=>((typeof spOv!=='undefined'&&spOv&&spOv.settings)||{}), setSpSetting:(k,v)=>{ spOv=spOv||{items:{},settings:{}}; spOv.settings=spOv.settings||{}; if(v==null) delete spOv.settings[k]; else spOv.settings[k]=v; try{ LS.setItem('hs:spLocal', JSON.stringify(spOv)); }catch(e){} }, wxKindLabel, wxAdvisoryName, wxShortenHeadline, wxUnwrap, openWxAlert, closeWxAlert, toggleWxAlert, wxAlertRecords, storyKey, storyCanonUrl, storyNormTitle, storyKeepIdLegacy, storyHash, b59Same, b59IsGot, b59GotIt, b59IsBrick, b59Undo, openNews, openScores, openSave, openSync, openSpEditor, openCdEditor, openStEditor, openGvEditor, openGuEditor, openWeekCalEditor, openWeekCalDetail, openCdNews, openDay, openRead, openDrawer, closeDrawer, closeNews, closeRadar, toast, r1Modal, hsOpenWho, hsRememberWho, hsMaybeWho, liveGiveawayIds:()=>liveGiveawayTicks().map(s=>s.id), winList:id=>gvWinList(id), gvWinAdd, syncKeys:()=>Object.keys(syncSnap()), shiftOk:(id)=>{ const g=allGiveaways().find(x=>x.id===id); return g?gvShiftOk(g):false; }, dailyDue:(id)=>{ const g=allGiveaways().find(x=>x.id===id); return g?gvDailyDue(g):false; }, guests:()=>allGuests(), guestMins:(id)=>{ const g=allGuests().find(x=>x.id===id); return g?guestMinsLeft(g):null; }, guestMentioned, markGuestMentioned, mentionBucket, guMentions:()=>guMentions, renderGuests, weekCalCollect, renderWeekCal, weekCalAll, weekCalDates, weekCalFitsShift, openWeekCalDetail, openWeekCalEditor, weekCal:()=>weekCal, wikiSongStory, fbPickStory, fbBlankStory, songById:(id)=>songById(id), songDaySeed, songShuffle, songRotateList, songWeighted, songWantOut, songInSeason, songLibBadge, songCaliRec, songMarkShown, songSeenToday, songRecent:()=>songRecent, songPick, songAirId, songAirTitle, typo1, matchTyped, songSetCustom, songLock, songRemix, songRemixPair, songBack, songBackPair, songSnapshot, songPicks:()=>songPicks, pinStory, saveStory, storyPinned, storySavedRec, storyKeepId, storyKeep:()=>storyKeep, tabPrefRead, tabPrefSave, savedList, newsItemsWithKeep, hsEnsure, hsPlay, hsToggle, hsStopIf, hsPlayer, hsIsPlaying, hsTodayUrls, hsAudioMap, hsAudioCur:()=>hsAudioCur, hsPlayGen:()=>hsPlayGen, rerender, clipAudioUrl, clipLookupDates, clipAltUrls, clipPicks, clipIsCarryover, clipIsSavedHold, clipFirstDate, clipArchiveDate, holdSet, isHeld, heldIncoming, holdBucket, findHoldOrigin, holds:()=>holds, load, showSheet, auditSheetLinks, parseBits, storyArticle, articleRow, linkifyCardTitle, appendArticleAndJokes, renderBitSec, isBitSec, currentShift, currentShiftBucket, profileId, profileBucket, onAirProfile, viewProfile, setViewProfile, autoProfile, morningEnded, morningKeys, nextAutoChange, renderShowTabs, renderMorningFold, renderBuildLabel, bindShowTabScrollFade, expireViewOv, viewedShift, itemFitsNow, activeSponsors:()=>activeSponsors().map(s=>s.id), liveStationReads:()=>liveStationReads().map(r=>r.id), shiftSegments, skDay, bzDay, sxDay, songPool, renderTabs, renderView, renderShiftLabel, openTab:(key)=>{ state.tab=key; if(typeof tabPrefSave==='function') tabPrefSave(key); else try{ localStorage.setItem('hs:tab',key); }catch(e){} renderTabs(); renderView(); }, shiftLabel, readKey, readFreq, isRead, setRead, lnUsedAt, setLiner, airDay, airSet, wrapEntries, wrapText, migrateShiftBuckets, normalizeShiftKey, syncApply, etParts, refreshSponsorUI:(v)=>refreshSponsorUI(v), sectionList:()=>sectionList().map(x=>({key:x.key,title:(x.v&&x.v.title)||x.key,category:(x.v&&x.v.category)||''})), isSliderStripOnly, wrapIsDailyAd, wrapIsGiveawayRead, wrapSponsorNames, wrapSponsoredBy, wrapSponsorName, getStoryKeep:()=>storyKeep, allCountdowns, cdStillLive, cdUntilOf, renderCountdowns, wrapEntryIds, wrapSameItem, wrapDedupe, storyClipFor, storyClips, storyTok, clipPrefixStrip, clipSetupOf, clipIntroOf, storyExplicitClipId, storyClipById, storyKeepIdsOf, storyPinRec, storyPinStale, storyPruneStalePins, pinStory, b59SinkGot, openJonasQual, closeJonasQual, jqPool, jqOpenPicker, closeJonasPicker, renderJonasQual, jqLoad, jqSave, jqLock, jqUnlock, jqCsvText, jqInSeason, jqGiveaway, jqSyncSnap, jqPickSlot, jqPickItem, jqSlotEmpty, jqLockTime, syncBusy:()=>syncBusy, syncStringify, saveOwnerDefault, parseShare, migratePersonSaves, deviceRole, savedMap:()=>savedMap, b59Sents, b59Preview, flagList, flagToggle, flagIs, flagJump, flagPrune, flagBtn, flagShouldShowVibe, renderWorkOn, ajNoteAdd, ajNotesToday, ajNoteText, renderAjNotes, ajNotePaint, ajNoteIsAj, hsAjNotes:()=>hsAjNotes, b59Lock, b59Unlock, fmtTime, hsFlags:()=>hsFlags, hsDevId, hsSyncWriter, hsAjUpdatedShow, hsAjUpdatedHide, hsAjNoteFromPulled, hsOnSwControllerChange, hsOnSwOffer, hsAjReload, hsAjSeen, syncMark, syncLocalDoc, syncNow, syncCfgNow:()=>syncCfg, setSyncCfg:(c)=>{ syncCfg=c; }, setSyncReqHook:(fn)=>{ __hsSyncReqHook=fn; }, setNow:(iso)=>{ window.__hsNow=iso; try{ if(typeof flagPrune==='function') flagPrune(); }catch(e){} if(typeof migrateShiftBuckets==='function') migrateShiftBuckets(); if(typeof renderShiftLabel==='function') renderShiftLabel(); if(typeof tick==='function') tick(); if(typeof refreshSponsorUI==='function') refreshSponsorUI(true); if(typeof renderTabs==='function') renderTabs(); if(typeof renderView==='function') renderView(); } };
if(window.__hsTest) Object.assign(window.__hsTest, {hsArtistHits, hsArtistsReady, hsSections:sectionList, evItems, HS_ST, HS_STATIONS, hsHides, syncReq, syncNow, hsNsLS, hsOneOnAir, hsStoryAirFor, audioDone, airEntryFor, audioPinKey, audioPinList, audioPinned, audioPinSet, audioPinProf, audioPinSort, syncSnap, setViewProfile, viewProfile, clipAirBtn, GV_FEATURES, gvFeatToday, gvFeatState, renderGvClock, renderGvClockView});

/* ================= +xmas: seasonal theme, Dec 1–Jan 1 ET. Snow all through it; Christmas lights Dec 1–25; the New Year's look (js/newyear.js) Dec 26–Jan 1.
   Canvas snow is pointer-events none, behind modals, paused when hidden, off under reduced motion. Pref in hs:xmas; default on in season. ================= */
var XMAS_KEY='hs:xmas';
var xmasRaf=0, xmasFlakes=[], xmasCv=null, xmasCtx=null, xmasLast=0, xmasArt=null;
function xmasSeason(p){ p=p||((typeof etParts==='function'&&etParts())||{}); const md=String(p.date||'').slice(5); return md>='12-01' || md==='01-01'; }
function xmasLook(){ const md=etParts().date.slice(5); return md==='01-01'||md>='12-26'?'nye':md>='12-01'?'xmas':''; }
function xmasPref(){ var v=null; try{ v=LS.getItem(XMAS_KEY); }catch(e){} if(v==='on'||v==='1') return true; if(v==='off'||v==='0') return false; return xmasSeason(); }
function xmasMotionOff(){ return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
function xmasSetPref(on){ try{ LS.setItem(XMAS_KEY, on?'on':'off'); }catch(e){} xmasApply(); }
function xmasSize(){ if(!xmasCv) return; const dpr=Math.min(window.devicePixelRatio||1, 2); const w=window.innerWidth, h=window.innerHeight; xmasCv.width=Math.max(1,Math.round(w*dpr)); xmasCv.height=Math.max(1,Math.round(h*dpr)); xmasCv.style.width=w+'px'; xmasCv.style.height=h+'px'; xmasCtx=xmasCv.getContext('2d',{alpha:true}); if(xmasCtx) xmasCtx.setTransform(dpr,0,0,dpr,0,0); }
// two pictures, drawn once and stamped for every flake: a soft round one, and a six-armed one for the few that fall up close
function xmasMakeArt(){ const mk=f=>{ const c=document.createElement('canvas'); c.width=c.height=64; const g=c.getContext('2d'); g.translate(32,32); f(g); return c; };
  return {soft:mk(g=>{ const r=g.createRadialGradient(0,0,0,0,0,30); r.addColorStop(0,'#fff'); r.addColorStop(.45,'rgba(255,255,255,.85)'); r.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=r; g.fillRect(-32,-32,64,64); }),
    star:mk(g=>{ g.strokeStyle='#fff'; g.lineWidth=3; g.lineCap='round'; for(let i=0;i<6;i++){ g.rotate(Math.PI/3); g.beginPath(); g.moveTo(0,0); g.lineTo(0,-27); g.moveTo(-7,-24); g.lineTo(0,-16); g.lineTo(7,-24); g.moveTo(-6,-14); g.lineTo(0,-8); g.lineTo(6,-14); g.stroke(); } })}; }
// near: 0 is far away (small, slow, faint), 1 is close (big, quick, bright)
function xmasSeed(){ const w=window.innerWidth||320, h=window.innerHeight||640, n=Math.max(40, Math.min(110, Math.round(w/14))); xmasFlakes=[];
  for(let i=0;i<n;i++){ const near=Math.pow(Math.random(),1.8), star=near>.6; xmasFlakes.push({x:Math.random()*w, y:Math.random()*h, near, star, r:star?4+near*4:1.4+near*3.2, vy:16+near*44, a:star?.2+near*.3:.3+near*.5, ph:Math.random()*Math.PI*2, rot:Math.random()*6, vr:(Math.random()-.5)*.8}); } }
function xmasTick(now){ xmasRaf=0; if(!xmasCtx || document.hidden || !document.body.classList.contains('xmas-snow')) return;
  now=now||performance.now(); const dt=xmasLast?Math.min(.1,Math.max(0,(now-xmasLast)/1000)):0; xmasLast=now;
  const w=window.innerWidth, h=window.innerHeight, pile=window.hsSnowPile, nye=window.hsNewYear; xmasCtx.clearRect(0,0,w,h);
  if(nye && document.body.classList.contains('nye')) try{ nye.tick(xmasCtx, now, dt, w, h, +nowDate()); }catch(e){ console.warn('fireworks off', e); window.hsNewYear=null; }
  if(pile) try{ pile.tick(xmasCtx, now); }catch(e){ console.warn('snow pile off', e); pile.stop(); window.hsSnowPile=null; }
  if(!xmasArt) xmasArt=xmasMakeArt();
  const wind=Math.sin(now/19000)*9+Math.sin(now/7300)*5;   // a slow breeze that shifts back and forth
  for(const f of xmasFlakes){ f.ph+=dt*1.2; f.rot+=f.vr*dt; f.x+=(wind*(.4+f.near)+Math.sin(f.ph)*8)*dt; f.y+=f.vy*dt;
    if(f.y-f.r>(window.hsSnowPile?window.hsSnowPile.floor(f.x):h)){ f.y=-10; f.x=Math.random()*w; } if(f.x< -10) f.x=w+10; else if(f.x>w+10) f.x=-10;
    xmasCtx.globalAlpha=f.a;
    if(f.star){ xmasCtx.save(); xmasCtx.translate(f.x,f.y); xmasCtx.rotate(f.rot); xmasCtx.drawImage(xmasArt.star,-f.r,-f.r,f.r*2,f.r*2); xmasCtx.restore(); }
    else xmasCtx.drawImage(xmasArt.soft,f.x-f.r,f.y-f.r,f.r*2,f.r*2); }
  xmasCtx.globalAlpha=1; xmasRaf=requestAnimationFrame(xmasTick); }
function xmasSnowStart(){ const cv=document.getElementById('xmasSnow'); if(!cv || xmasMotionOff()) return; xmasCv=cv; xmasSize(); if(!xmasFlakes.length) xmasSeed(); document.body.classList.add('xmas-snow'); cv.hidden=false; if(document.hidden) return; if(!xmasRaf) xmasRaf=requestAnimationFrame(xmasTick); }
function xmasSnowStop(){ document.body.classList.remove('xmas-snow'); if(window.hsSnowPile) window.hsSnowPile.stop(); if(window.hsNewYear) window.hsNewYear.stop(); if(xmasRaf){ cancelAnimationFrame(xmasRaf); xmasRaf=0; } if(xmasCv&&xmasCtx){ const w=window.innerWidth,h=window.innerHeight; xmasCtx.clearRect(0,0,w,h); } const cv=document.getElementById('xmasSnow'); if(cv) cv.hidden=true; }
function xmasApply(){ const on=xmasPref(), look=on?xmasLook():''; document.body.classList.toggle('xmas', look==='xmas'); document.body.classList.toggle('nye', look==='nye');
  const btn=document.getElementById('xmasBtn'); if(btn) btn.setAttribute('aria-checked', String(on));
  const lights=document.getElementById('xmasLights'), wreath=document.getElementById('xmasWreath');
  if(lights) lights.hidden=look!=='xmas'; if(wreath) wreath.hidden=look!=='xmas';
  for(const id of ['nyeFoil','nyeCount']){ const e=document.getElementById(id); if(e) e.hidden=look!=='nye'; }
  if(look==='nye' && window.hsNewYear) window.hsNewYear.paint(+nowDate());
  if(on && !xmasMotionOff()) xmasSnowStart(); else xmasSnowStop(); }
(function bindXmas(){ const btn=document.getElementById('xmasBtn');
  if(btn) btn.addEventListener('click',()=>{ const next=!xmasPref(); xmasSetPref(next); if(typeof tapHaptic==='function') tapHaptic(); });
  document.addEventListener('visibilitychange',()=>{ if(document.hidden){ if(xmasRaf){ cancelAnimationFrame(xmasRaf); xmasRaf=0; } } else if(xmasPref() && !xmasMotionOff()) xmasSnowStart(); });
  addEventListener('resize',()=>{ if(!document.body.classList.contains('xmas-snow')) return; xmasSize(); xmasSeed(); });
  try{ const mq=matchMedia('(prefers-reduced-motion: reduce)'); if(mq && mq.addEventListener) mq.addEventListener('change', xmasApply); else if(mq && mq.addListener) mq.addListener(xmasApply); }catch(e){}
  xmasApply();
  // the look changes by itself at midnight, and the countdown keeps time, on a screen nobody reloads
  let was=xmasLook()+xmasPref(); setInterval(()=>{ const is=xmasLook()+xmasPref(); if(is!==was){ was=is; xmasApply(); } else if(document.body.classList.contains('nye') && window.hsNewYear) window.hsNewYear.paint(+nowDate()); }, 5000);
})();

/* ================= +hottopics: a button for each hot story with every clip we have on it, plus recent interviews by person =================
   js/hottopics.js decides what is hot and which clips belong. This part fetches the last two weeks of sheets (once per device per day), draws the buttons in #extras and opens the list.
   Clips are never re-listed on a new sheet: the button plays them from the day they first ran. */
var topicNow=null, topicBusy=false, topicSheets={}, topicTimer=0, topicOther=null;
const TOPIC_CACHE='hs-topic-clips-v1';
const TOPIC_FIELDS=['id','slot','title','describer','setup','set_up','leadIn','recap','kind','file','audio','secs','duration','duration_sec','performer','speaker','people','topic','recorded','flag','credit','source','source_url','skip'];
function topicSlim(sheet){ const out={}; for(const k of ['clips','newsclips','courtney']){ const L=((sheet||{})[k]||{}).clips; if(Array.isArray(L)) out[k]={clips:L.filter(c=>c&&typeof c==='object').map(c=>{ const o={}; TOPIC_FIELDS.forEach(f=>{ if(c[f]!=null) o[f]=c[f]; }); return o; })}; } return out; }
/* a day that is over never changes, so it is downloaded once and kept */
async function topicSheet(date, today){
  if(topicSheets[date] && date<today) return topicSheets[date];
  const key='topic-clips/'+date+'.json'; let box=null;
  if(date<today){ try{ box=await caches.open(TOPIC_CACHE); const hit=await box.match(key); if(hit) return topicSheets[date]=await hit.json(); }catch(e){} }
  let full=null; try{ full=await fetchJson(fileFor(date)); }catch(e){ full=null; }
  if(!full) return topicSheets[date]||topicSlim(cachedSheet(date));   // offline: whatever this device already has
  const slim=topicSlim(full); topicSheets[date]=slim;
  if(box){ try{ await box.put(key, new Response(JSON.stringify(slim), {headers:{'Content-Type':'application/json'}})); }catch(e){} }
  return slim; }
/* A station with its own artist list never gets a button for a pop artist it does not play. */
async function topicOtherArtists(){ if(!HS_OWN_MUSIC || topicOther) return topicOther; const names=new Set(); try{ (await r1LoadSongDb()).forEach(x=>names.add(String(x.artist||'').toLowerCase())); }catch(e){} return topicOther=names; }
function topicSkip(n){ if(!HS_OWN_MUSIC || hsArtistHits(n).length) return false; const l=String(n).toLowerCase(); return !!(topicOther&&topicOther.has(l)) || !!(topicOtherLive&&topicOtherLive.has(l)); }
var topicOtherLive=null;
async function topicRefresh(){
  const HT=window.HotTopics; if(!HT || !isHttp || topicBusy) return; topicBusy=true;
  try{
    if(!sheetIndex) await loadIndex();
    const today=etParts().date, from=dateAdd(today,-HT.LOOKBACK);
    const days=((sheetIndex&&sheetIndex.dates)||[]).filter(d=>d && d.main!==false && d.date<=today && d.date>=from);
    await topicOtherArtists();
    const sheets=[]; let i=0;
    await Promise.all([0,1,2].map(async()=>{ while(i<days.length){ const d=days[i++]; sheets.push({date:d.date, files:Array.isArray(d.files)?d.files:null, sheet:await topicSheet(d.date, today)}); } }));
    if(HS_OWN_MUSIC) sheets.forEach(s=>Object.values(s.sheet||{}).forEach(v=>{ v.clips=v.clips.filter(c=>!/^(?:interview|guest)$/i.test(c.kind||'') || hsArtistHits([c.title,c.speaker,c.describer].join(' ')).length); }));
    const mem=lsGet('hs:topicSeen', {});
    topicNow=HT.find({today, now:+nowDate(), ticker:tickerCur, sheets, memory:mem, skipName:topicSkip});
    lsSet('hs:topicSeen', HT.remember(mem, topicNow));
    topicPaint();
  }catch(e){ console.warn('hot topics', e); }
  topicBusy=false; }
function topicSoon(ms){ clearTimeout(topicTimer); topicTimer=setTimeout(topicRefresh, ms==null?400:ms); }
function topicPaint(){ if(window.__nl) __nl.changed(); const host=$('#extras'); if(!host) return; let box=$('#topicChips');
  if(!box){ box=h('div',{id:'topicChips', role:'group', 'aria-label':'Hot topics'}); host.insertBefore(box, host.firstChild); }
  box.innerHTML=''; if(!topicNow) return;
  const add=(icon,label,n,title,fn)=>{ const b=h('button',{type:'button', className:'cdchip topicchip'+(icon==='🎙'?' talk':''), title, 'aria-haspopup':'dialog'}, h('span',{'aria-hidden':'true'}, icon), label, h('span',{className:'nt'}, '· '+n+' clip'+(n===1?'':'s'))); b.onclick=()=>{ tapHaptic(); fn(); }; box.append(b); };
  topicNow.topics.forEach(t=>add('🔥', t.label, t.clips.length, 'Every clip we have on '+t.label, ()=>topicOpen(t)));
  if(topicNow.interviews.length) add('🎙','Interviews', topicNow.interviews.length, 'Interviews from the last few shows, by person', ()=>topicOpen({label:'Interviews', talk:true, headlines:[], missing:[], clips:topicNow.interviews})); }
/* Older = it ran on an earlier sheet, or prep says the audio itself was recorded well before it ran. Older clips get a yellow play button, today's get green. */
function clipRecorded(p){ const m=String((p&&p.recorded)||'').match(/^\d{4}-\d{2}-\d{2}$/); return m?m[0]:''; }
function clipOlder(p, ran, today){ const rec=clipRecorded(p); return ran<today || !!(rec && rec<dateAdd(ran,-3)); }
function topicClipRow(c){
  const raw=c.raw, latest=topicNow.latest, older=clipOlder(raw, c.date, latest), title=window.HotTopics.plainTitle(raw), url=hsMediaBase()+'clips/'+c.date+'/'+c.file;
  const id=String(raw.id||c.key), pick={id, title, body:raw.recap||raw.describer||'', recap:raw.recap||''}; if(c.date===latest) pick.file=c.file;
  const lines=clipLinesOf(raw)||{d:'', l:clipSetupOf(raw)}, rec=clipRecorded(raw), flag=String(raw.flag||'').replace(/<[^>]+>/g,' ').trim();
  const row=h('article',{className:'tpclip'+(older?' older':'')});
  const player=makePlayer(title, url, '', true, id, clipSecsOf(raw)); if(older) player.classList.add('older');
  player.querySelector('.prow').append(clipAirBtn(pick));
  row.append(h('div',{className:'tphead'}, h('span',{className:'tpday'}, older?(c.date<latest?nice(c.date):'Older audio'):'Today'), rec && rec!==c.date?h('span',{className:'tprec'}, 'recorded '+nice(rec)):null),
    h('div',{className:'tptitle'}, title), player);
  if(lines.l) row.append(h('div',{className:'tplead'}, h('span',{className:'clab'}, 'Lead-in: '), lines.l));
  if(lines.d){ const d=h('button',{type:'button', className:'tpwhat', 'aria-expanded':'false', title:'Tap for all of it'}, h('span',{className:'clab'}, 'What it is: '), lines.d); d.onclick=()=>d.setAttribute('aria-expanded', String(d.classList.toggle('open'))); row.append(d); }
  if(flag && !/^clean\b[^a-z]*$/i.test(flag)) row.append(h('div',{className:'tpflag'}, (/^clean\b/i.test(flag)?'':'⚠️ ')+flag));
  return {row, url}; }
function topicOpen(t){
  const box=h('div',{className:'tpbox'});
  t.headlines.slice(0,2).forEach((x,i)=>box.append(h('a',{className:'tpnews'+(i?' more':''), href:/^https?:/.test(x.link)?x.link:'#', target:'_blank', rel:'noopener'}, i?null:h('b',{}, 'Latest: '), x.title, h('span',{className:'tpsrc'}, ' '+[x.source, x.atMs?hsDateChip(x.atMs).textContent:''].filter(Boolean).join(' · ')))));
  if(t.missing.length) box.append(h('div',{className:'tpmiss'}, 'No audio from '+t.missing.join(' or ')+' yet.'));
  const by=new Map(); t.clips.forEach(c=>{ const k=c.speaker||''; if(!by.has(k)) by.set(k,[]); by.get(k).push(c); });
  // people with more than one clip first, then everything else together
  const groups=[], rest=[]; for(const [k,L] of by){ if(k && (t.talk || L.length>1)) groups.push([k,L]); else rest.push(...L); }
  if(groups.length && rest.length) groups.push([t.talk?'Others':'More on this', rest.sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0)]); else if(rest.length) groups.push(['', t.clips]);
  const urls=[];
  for(const [k,L] of groups){ if(k) box.append(h('div',{className:'tpwho'}, k, h('span',{}, String(L.length)))); L.forEach(c=>{ const r=topicClipRow(c); urls.push(r.url); box.append(r.row); }); }
  box.append(h('div',{className:'tpkey'}, h('i',{className:'new'}), 'Today’s clip', h('i',{className:'old'}), 'Older clip', t.keepUntil?h('span',{}, 'Stays until '+nice(t.keepUntil)+', longer if it is still in the news'):null));
  r1Modal((t.talk?'🎙 ':'🔥 ')+t.label, box); hsPaintAudio();
  (async()=>{ for(const u of urls){ if(!$('#r1Modal').classList.contains('on')) break; try{ await hsEnsure(u); }catch(e){} } })(); }   // load them now so a tap plays at once
topicSoon(2500);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden && topicNow && topicNow.today!==etParts().date) topicSoon(1500); });
setInterval(()=>{ if(!document.hidden) topicRefresh(); }, 10*60000);
addEventListener('keydown',e=>{ if(e.key==='Escape' && $('#r1Modal').classList.contains('on')) $('#r1Modal').classList.remove('on'); });
if(window.__hsTest) Object.assign(window.__hsTest, {topicRefresh, topicState:()=>topicNow});

if(window.__hsTest) Object.assign(window.__hsTest, {openEasyGives, closeEasyGives, egLoad, egSave, egPool, egLockWinner, egUnlockWinner, egUpsert, egMine, egIsArchived, hsOpenPicker, jqWins, jqLockWinner, jqUnlockWinner, jqOpenPicker, jqWinnerPool, jqNextWinSlot, gdOpenPicker, gdLockWinner, gdUnlockWinner, gdEligible, gdLoad, openGavin, renderGavin, sugLoad, sugEligible, sugLockWinner, sugOpenPicker, openSugar, renderSugar, renderEasyGives, renderJonasQual, allGiveaways, gvLive, gvDailyDue, openGvEditor, xmasPref, xmasApply, xmasSeason, xmasSetPref, xmasMotionOff});
/* ================= new layout (js/newlayout.js): what every device opens to; ?layout=classic picks the old one for a device and ?layout=new goes back =================
   It draws its own screens but calls the functions below for everything it reads or changes, so both layouts share one set of marks. */
if(document.documentElement.classList.contains('nl') && window.HSNewLayout){ try{ HSNewLayout.start({h,$,state,LS,HT:window.HotTopics,HS_ST,hsHides,SHOW_TABS,showTabLabel,viewProfile,setViewProfile,viewedShift,etParts,hmMin,fmt12,fmtTime,isShowDay,nice,fnv,normT,cleanText,richText,toast,tapHaptic,load,
  sectionList,sheetItems,isBitSec,parseBits,buzzParse,buzzOrigLocals,buzzResolve,buzzAirKey,buzzAirBody,isSongSec,songPick,songAirId,remixView,remixSig:()=>[bzDay(),sxDay(),(remixSt||{})[profileBucket()],((poolData||{}).pools?Object.keys(poolData.pools).length:0),[...SONG_SECS,'guilty'].map(songPick).map(p=>p&&[p.title,p.artist,p.from,!!(p.story||p.about),p.year])],
  songSwap,b59CaliAdd,b59InLibrary,b59LogPlayOpen,songBack:k=>{ if(r1LockGet(k)) r1Unlock(k,true); songBack(k); },songFind,songAirTitle,r1LoadSongDb,poolFor,remixNext,remixBack,buzzSwapNext,buzzRemixBack,storyNext,storyRemixTo,storyResolve,storyBack:slot=>{ sxDay()[slot]={id:null, seen:(sxDay()[slot]||{}).seen||[]}; sxSave(); rerender(); },stripJokeLines,collectJokes,jokeSecsSkip,storyArticle,WEATHER_RE,sponsorsFor,activeSponsors,isRead,setRead,openRead,spById,
  r1Clock,r1SlotKey,r1Aired,r1IsToday,r1Issues,r1Trigger,r1OpenTrigger,r1IsSkipped,r1SetSkip,r1Modal,r1OpenArchive,r1ClipKind,gvFeatState,airEntryFor,airSet,airSave,openerDraftRead,openerDraftWrite,
  clipPicks,hsAllTrendingClips,heldIncoming,heldAudioUrl,clipAudioUrl,clipFirstDate,clipIsCarryover,clipDate,clipLinesOf,clipSetupOf,clipPerformerOf,clipSecsOf,clipOlder,clipRecorded,clipTm,storyClipFor,audioKey,audioFamily,audioDone,audioUse,audioReset,audioPinned,audioPinSet,setClip,hsMediaBase,sheetIndex:()=>sheetIndex,topicNow:()=>topicNow,
  hsAbs,hsPlay,hsStopIf,hsEnsure,hsIsPlaying,audioCur:()=>hsAudioCur,audioEl:()=>hsAudio,playGen:()=>hsPlayGen,
  newsData,newsItemsWithKeep,newsCard,sameItem,hsPubWhen,b59IsGot,setNewsCol,fetchNews,fetchGossip,loadTicker,newsBusy:()=>newsBusy||gossipBusy||tickerBusy,
  effectiveWeather,buildTicker,openScores,openDays,openBdays,openDrawer,renderTabs,renderView,tabPrefSave}); }catch(e){ console.error('new layout', e); try{ localStorage.setItem('hs:layout2','classic'); }catch(_){} { const u=new URL(location.href); u.searchParams.set('layout','classic'); location.replace(u.href); } } }
else document.documentElement.classList.remove('nl');   // its file is missing: the classic layout is always there
})();
