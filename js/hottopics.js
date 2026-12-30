/* Hot topics: works out which stories are hot right now and which published clips belong to each one.
   No network, no page: js/app.js gives it the headlines (ticker.json) and the last two weeks of sheets and draws the buttons;
   tools/hot_topics.mjs runs the same code for show prep. Checks: node tools/test_hot_topics.mjs
   A story is hot when
     - a clip less than 3 show days old carries a "topic" (set by hand in prep), or
     - many outlets have it in the headlines and we have audio for it, or
     - our own clips kept coming back to the same name on 3 or more recent sheets.
   After it cools off, its button stays for KEEP_DAYS more show days. */
(function(root){
  'use strict';
  const LOOKBACK=14;        // days of clips a hot topic can pull in
  const RUN_DAYS=8;         // window for "our clips keep coming back to it"
  const KEEP_DAYS=2;        // show days a topic, or an interview, stays after its last hot day
  const MAX_TOPICS=3;
  const VOTES={music:8, national:4, local:3};   // outlets carrying a headline before it counts as hot

  const fold=s=>String(s==null?'':s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"')
    .replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  const low=s=>fold(s).toLowerCase();
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const day=(s,n)=>{ const d=new Date(s+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
  function showDaysBack(s,n){ let d=s; while(n>0){ d=day(d,-1); const w=new Date(d+'T12:00:00Z').getUTCDay(); if(w!==0 && w!==6) n--; } return d; }

  function showDaysOn(s,n){ let d=s; while(n>0){ d=day(d,1); const w=new Date(d+'T12:00:00Z').getUTCDay(); if(w!==0 && w!==6) n--; } return d; }

  /* Names that are never the story: shows, outlets, their regular hosts, places, holidays. */
  const NOT_TOPIC=new Set(('the tonight show|tonight show|jimmy fallon|jimmy kimmel|jimmy kimmel live|stephen colbert|seth meyers|late night|the late show|kelly clarkson show|'
    +'dry bar|dry bar comedy|comedy central|stand up|saturday night live|weekend update|colin jost|michael che|snl weekend update|snl|good morning america|gma|today show|abc news|abc news live|nbc news|cbs news|'
    +'cbs evening news|cbs detroit|cbs mornings|fox news|world news tonight|inside edition|the dodo|entertainment tonight|wood tv|up north live|upnorthlive|record eagle|sunday night football|monday night football|'
    +'apple tv|big ten|national title|elvis duran|morning rush|hot sheet|show opener|new york|new jersey|new hampshire|los angeles|las vegas|united states|west palm beach|south florida|president trump|white house|'
    +'supreme court|northern michigan|traverse city|grand traverse|grand traverse county|lake michigan|upper peninsula|garfield township|battle creek|big rapids|mount pleasant|west michigan|merry christmas|christmas eve|christmas day|'
    +'white christmas|christmas vacation|christmas story|santa claus|new year|new years|happy new year|super bowl|walk of fame|hollywood walk of fame|audio source|set up|lead in|whisper|youtube|tiktok|facebook|instagram|'
    +'chief justice|health department|county commission|city commission|school board|board meeting|state police|sheriff\'s office|national days|gofund me|ring cam|'
    +'michigan|detroit|america|christmas|thanksgiving|halloween|santa').split('|'));
  /* One-word artist tags the headline builder also finds in ordinary sentences. */
  const PLAIN_WORDS=new Set('justice chance country fun jewel absolutely future train heart bread boston chicago america europe journey live common pink kiss poison war yes'.split(' '));
  const EDGE=/^(?:the|a|an|and|of|to|in|on|for|from|with|here|here's|listen|now|today|this|that|after|when|he|she|his|her|they|it|if|how|why|what|comedian|comic|coach|anchor|host|reporter|sister|brother|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)$/i;
  const SEASON=/\b(?:christmas|xmas|holidays?|hanukkah|kwanzaa|thanksgiving|halloween|easter|santa|new year'?s?)\b/;   // half the clips in December mention it
  const okName=n=>{ const l=n.toLowerCase(); return n.length>=4 && !SEASON.test(l) && !/^(?:NBC|CBS|ABC|CNN|ESPN|NFL|SNL|GMA|AP) /.test(n) && !NOT_TOPIC.has(l) && !NOT_TOPIC.has(l.replace(/^the /,'').replace(/'s?$/,'')) && !PLAIN_WORDS.has(l); };

  /* Names in a line of text: runs of two or more capitalized words, and quoted titles. */
  function namesIn(text){
    const t=fold(text), out=new Set(); if(!t) return out;
    const letters=t.replace(/[^A-Za-z]/g,''); if(letters && letters.replace(/[^A-Z]/g,'').length/letters.length>.6) return out;   // ALL-CAPS headline: every word looks like a name
    const add=n=>{ let w=n.replace(/'s$/,'').replace(/[.,:;!?]+$/,'').split(' '); while(w.length && EDGE.test(w[0].replace(/[.,]/g,''))) w.shift(); while(w.length && EDGE.test(w[w.length-1].replace(/[.,]/g,''))) w.pop();
      n=w.join(' ').replace(/'s$/,''); if(w.length>=2 && okName(n)) out.add(/ Jr$/.test(n)?n+'.':n); };
    for(const m of t.matchAll(/(?:^|[\s(,])['"]([A-Z][A-Za-z0-9 :&'.-]{3,38}?)['"](?=[\s,.):;!?]|$)/g)){ const q=m[1].replace(/[.,!?]+$/,''); const w=q.split(' '); if(w.length<=5 && w.every(x=>/^[A-Z0-9&]/.test(x)||/^(?:of|the|a|and|in|to|for|on)$/.test(x))) add(q); }
    for(const m of t.matchAll(/[A-Z][A-Za-z'.-]*[A-Za-z](?:\.(?= [A-Z]))?(?: (?:[A-Z][A-Za-z'.-]*[A-Za-z]|Jr\.?))+/g)) for(const part of m[0].split(/(?<=[a-z]{3})\. |(?<=[a-z]'s) /)) add(part);
    return out;
  }
  /* "Detroit Lions" also answers to "Lions". */
  const nameRx=n=>{ const w=low(n).split(' '); const team=w.length===2 && /^(?:lions|tigers|pistons|wolverines|spartans|chippewas)$/.test(w[1]);
    return new RegExp("(?<![\\w])"+(team?'(?:'+esc(w[0])+' )?'+esc(w[1]):esc(low(n)))+"(?![\\w])"); };

  /* Titles written Like This make every pair of words look like a name, so those only count when the describer has them too. */
  const headCase=s=>{ const w=(fold(s).match(/[A-Za-z][\w'-]{3,}/g)||[]); return w.length>=4 && w.filter(x=>/^[A-Z]/.test(x)).length/w.length>.7; };
  function titleNames(c, text){ const n=[...namesIn(text)]; if(!headCase(c.title)) return n; const d=namesIn(c.describer); return n.filter(x=>d.has(x)); }

  const fileOf=c=>(String(c.file||c.audio||'').match(/([\w.-]+\.(?:mp3|m4a|wav|aac|ogg))$/i)||[])[1]||'';
  const isOpener=c=>/supercut|opener/i.test([c.kind,c.slot,c.title].join(' '));
  const isComedy=c=>/^comedy$/i.test(c.kind||'') || /stand-?\s?up|dry bar/i.test((c.slot||'')+' '+(c.title||''));
  const TALK_SHOW=/^(?:jimmy kimmel live|the tonight show|tonight show|the late show|late night[^:]*|the kelly clarkson show|the drew barrymore show|the jennifer hudson show|the view|today|z100|[\d.]+ my\s?fm|[^:]{3,30} podcast)\s*:\s*/i;
  function isInterview(c){
    if(/^(?:interview|guest)$/i.test(c.kind||'')) return true;
    if(isOpener(c) || isComedy(c)) return false;
    const t=fold(c.title), s=fold(c.slot);
    if(/\b(?:interview|podcast|presser|press conference|postgame)\b/i.test(t+' '+s+' '+fold(c.describer).slice(0,140))) return !/\breport and\b/i.test(fold(c.describer));
    return TALK_SHOW.test(t) && /^[A-Z][\w.'-]+ [A-Z][\w.'-]+.* on /.test(t.replace(TALK_SHOW,''));
  }
  /* Who is talking: the speaker field when prep set it, else the name the title or description starts with. */
  function speakerOf(c){
    const f=[].concat(c.speaker||[])[0]||''; if(fold(f)) return fold(f);
    const near=(s,max,names)=>{ for(const n of names||namesIn(s)) { const i=fold(s).indexOf(n); if(i>=0 && i<=max) return n; } return ''; };
    const coach=fold(c.describer).match(/\b(?:coach|quarterback|safety|singer|actor|actress|comedian) ([A-Z][\w'.-]+ [A-Z][\w'-]+(?: Jr\.?)?)/);
    const title=fold(c.title).replace(TALK_SHOW,'').replace(/^[^:]{3,30}:\s*/,'');
    return (coach&&okName(coach[1])&&coach[1]) || near(title,4,titleNames(c,title)) || near(c.describer,4) || near(c.describer,40) || '';
  }

  /* Every playable clip from the sheets, newest first, each file once. sheets: [{date, sheet, files}] (files = what is online for that day). */
  function collectClips(sheets, today){
    const from=day(today,-LOOKBACK), seen=new Set(), out=[];
    for(const s of sheets.filter(s=>s && s.sheet && s.date<=today && s.date>=from).sort((a,b)=>a.date<b.date?1:-1))
      for(const k of ['clips','newsclips','courtney']) for(const c of ((s.sheet[k]||{}).clips||[])){
        if(!c || typeof c!=='object' || c.skip) continue;
        const file=fileOf(c); if(!file || (s.files && !s.files.includes(file))) continue;
        const key=s.date+'/'+file; if(seen.has(key)) continue; seen.add(key);
        const text=[c.title,c.describer,c.setup||c.set_up,c.leadIn,c.recap,c.speaker,c.performer,[].concat(c.people||[]).join(', '),c.topic].map(fold).join(' \n ');
        out.push({key, date:s.date, file, raw:c, text:text.toLowerCase(), opener:isOpener(c), comedy:isComedy(c), interview:isInterview(c), topic:fold(c.topic), speaker:speakerOf(c), tagged:[].concat(c.people||[],c.speaker||[]).map(fold).filter(Boolean),
          names:new Set([].concat(c.people||[],c.speaker||[]).map(fold).filter(Boolean).concat(...[c.describer,c.setup||c.set_up,c.leadIn].map(x=>[...namesIn(x)]), titleNames(c,c.title)))}); }
    return out;
  }

  function headlines(ticker, now){
    const out=[];
    for(const sec of Object.keys(VOTES)) for(const k of ['picks','more','pool']) for(const x of (((ticker||{})[sec]||{})[k]||[])){
      if(!x || !x.title) continue; if(x.atMs && now-x.atMs>72*3600e3) continue;
      const votes=+x.votes||0, hot=votes>=VOTES[sec] || (sec==='music' && !!x.hot);
      out.push({sec, title:String(x.title), link:x.link||'', source:x.source||'', atMs:x.atMs||0, votes, hot, artists:(x.artists||[]).filter(okName), text:low(x.title)}); }
    return out;
  }

  /* Button text. "Justin & Britney" when two people share the story, else the name itself. */
  function labelFor(names){
    const person=n=>/^[A-Z][\w'-]+ [A-Z][\w'-]+$/.test(n);
    if(names.length>1 && person(names[0]) && person(names[1])) return names[0].split(' ')[0]+' & '+names[1].split(' ')[0];
    if(names.length>1 && names[0].length+names[1].length<24) return names[0]+' & '+names[1];
    return names[0];
  }

  /* memory: {id: {label, names, day}} from the last run on this device, so a story that drops out of the headlines keeps its button a little longer. */
  function find(o){
    const today=o.today, now=o.now||Date.parse(today+'T12:00:00Z'), clips=collectClips(o.sheets||[], today), heads=headlines(o.ticker, now);
    const latest=clips.length?clips[0].date:today, keepFrom=showDaysBack(today, KEEP_DAYS), runFrom=day(today,-RUN_DAYS);
    const skip=o.skipName||(()=>false), usable=clips.filter(c=>!c.opener);
    const having=n=>{ const rx=nameRx(n); return usable.filter(c=>rx.test(c.text)); };
    const cand=[];
    // 1) named by hand in prep
    for(const c of usable) if(c.topic && c.date>=keepFrom && !skip(c.topic) && !(c.tagged.length && c.tagged.every(n=>skip(n))) && !cand.some(t=>low(t.label)===low(c.topic))) cand.push({label:c.topic, names:[], hand:true, heat:1000, day:today});
    // 2) in the headlines, with audio to play
    for(const x of heads.filter(x=>x.hot).sort((a,b)=>b.votes-a.votes)){
      const found=new Set(x.artists.filter(a=>!skip(a)));
      for(const c of usable) for(const n of c.names) if(!found.has(n) && !skip(n) && nameRx(n).test(x.text)) found.add(n);
      const names=[...found].map(n=>({n, k:having(n).length, at:x.text.indexOf(low(n).split(' ')[0])})).filter(r=>r.k).sort((a,b)=>b.k-a.k || a.at-b.at).slice(0,2).map(r=>r.n);
      if(names.length) cand.push({names, heat:x.votes, day:today, head:x});
    }
    // 3) our own clips keep coming back to it
    const run=new Map();
    for(const c of usable) if(!c.comedy && c.date>=runFrom) for(const n of c.names) if(!skip(n) && !run.has(n)){ const days=new Set(having(n).filter(x=>!x.comedy && x.date>=runFrom).map(x=>x.date)); run.set(n, days); }
    for(const [n,days] of run) if(days.size>=3 && [...days].some(d=>d>=keepFrom)) cand.push({names:[n], heat:days.size*2, day:today, from:runFrom});
    // 4) still cooling off
    for(const [id,m] of Object.entries(o.memory||{})) if(m && m.day<today && m.day>=keepFrom && (m.names||[]).length) cand.push({names:m.names.filter(n=>!skip(n)), label:m.label, id, heat:.5, day:m.day, cooling:true});

    const topics=[];
    for(const c of cand.sort((a,b)=>b.heat-a.heat)){
      const mine=new Set(); if(c.hand) usable.forEach(x=>{ if(low(x.topic)===low(c.label)) mine.add(x); });
      for(const n of c.names) having(n).forEach(x=>{ if(!x.topic || c.hand) mine.add(x); });
      const list=usable.filter(x=>mine.has(x) && (!c.from || x.date>=c.from)); if(!list.length) continue;
      if(!c.hand && list.length<2 && list[0].date<keepFrom) continue;   // one old clip is not worth a button
      // the same story under another name: join it instead of adding a second button
      // A hand-set topic takes in the automatic one about the same people, so a tagged clip never splits the story in two.
      const own=!c.hand && c.names.length && topics.find(t=>t.hand && !t.names.length && ([c.names,[...c.names].reverse()].some(n=>low(t.label)===low(labelFor(n))) || c.names.some(n=>nameRx(n).test(low(t.label))) || t.clips.some(x=>c.names.every(n=>x.tagged.some(p=>low(p)===low(n))))));
      if(own) own.names=c.names;
      const same=topics.find(t=>c.names.some(n=>t.names.includes(n)) || (c.label && t.label===c.label) || list.filter(x=>t.clips.includes(x)).length*2>=Math.min(list.length,t.clips.length));
      if(same){ if(!same.hand || c.head || own) list.forEach(x=>{ if(!same.clips.includes(x) && c.names.some(n=>same.names.includes(n))) same.clips.push(x); }); if(c.head && !same.head) same.head=c.head; continue; }
      topics.push({id:c.id||low(c.label||c.names.join(' ')).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''), label:c.label||labelFor(c.names), names:c.names, hand:!!c.hand, heat:c.heat, day:c.day, cooling:!!c.cooling, head:c.head||null, clips:list});
    }
    for(const t of topics){
      t.clips.sort((a,b)=>a.date===b.date?0:a.date<b.date?1:-1);
      const rx=t.names.map(nameRx);
      t.headlines=heads.filter(x=>(t.head===x) || (rx.length && (rx.every(r=>r.test(x.text)) || t.names.every(n=>x.artists.includes(n))))).sort((a,b)=>(b.atMs||0)-(a.atMs||0));
      if(t.head) t.headlines=[t.head].concat(t.headlines.filter(x=>x!==t.head));
      t.headlines=t.headlines.slice(0,3);
      t.keepUntil=showDaysOn(t.day, KEEP_DAYS);   // last day the button shows if nothing new happens
      const initials=t.names.filter(n=>/ /.test(n)).map(n=>({n, rx:new RegExp('^'+n.split(' ').map(w=>w[0]).join('')+'\\b')}));   // "JT ON THE CRY ME A RIVER VIDEO"
      t.clips=t.clips.map(c=>{ const m=!c.speaker && initials.find(i=>i.rx.test(fold(c.raw.title))); return m?Object.assign({},c,{speaker:m.n}):c; });
      t.missing=t.names.length>1 ? t.names.filter(n=>!t.clips.some(c=>low(c.speaker)===low(n))) : [];   // people in the story we have no audio from
    }
    const shown=topics.slice(0,MAX_TOPICS), taken=new Set(shown.flatMap(t=>t.clips.map(c=>c.key)));   // each clip sits behind one button
    const interviews=usable.filter(c=>c.interview && c.date>=keepFrom && !taken.has(c.key) && !(c.speaker && skip(c.speaker)));
    return {today, latest, topics:shown, interviews};
  }
  const remember=(memory, found)=>{ const out={}, keepFrom=showDaysBack(found.today, KEEP_DAYS);
    for(const [id,m] of Object.entries(memory||{})) if(m && m.day>=keepFrom) out[id]=m;
    for(const t of found.topics) if(!t.cooling && t.names.length) out[t.id]={label:t.label, names:t.names, heat:t.heat, day:found.today};
    return out; };

  /* ALL-CAPS clip titles in normal case, borrowing the spelling of names from the clip's own description. */
  const SHORT=new Set('JT GMA SNL NFL NBA MLB NHL NBC CBS ABC TV GTA VI ESPN FBI CEO DJ UK US USA II III MSU UM TC DNR TCAPS'.split(' '));
  const LITTLE=new Set('a an and as at but by for from he her his how i in is it me my of off on or our she so that the their they to up us was we were what when why with you your'.split(' '));
  const PLACES=new Set('atlanta minnesota tennessee dallas chicago denver houston seattle philadelphia pittsburgh washington california florida texas georgia ohio indiana wisconsin canada michigan detroit cleveland buffalo miami boston hollywood christmas'.split(' '));
  const DATES=new Set('monday tuesday wednesday thursday friday saturday sunday january february april june july august september october november december'.split(' '));   // not "march" and "may": they are ordinary words too
  /* Words that sit inside somebody's name in the copy ("Ball Drop", "Congregational Church") and are ordinary in a headline. They keep a capital only next to the rest of that name. */
  const ORDINARY=new Set('ball drop church school street road bridge park mall library house home town party game team cup first notes card'.split(' '));
  const TEAMS=/\b(lions|pistons|red wings|packers|vikings|steelers|yankees|dodgers|celtics|lakers|knicks|seahawks|broncos|bengals|wolverines|spartans|chippewas|49ers)\b/gi;
  const TEAMS_IN_PLAY=/\b(rangers|giants|bears|tigers|eagles|cowboys|chiefs|patriots|saints|falcons|panthers|rams|bills|dolphins|jets|ravens|browns|titans|colts|jaguars|texans|raiders|chargers|commanders|cardinals|buccaneers|kings|bulls|bucks|pacers|cavaliers|hawks|hornets|magic|heat|warriors|clippers|suns|nets|sabres|bruins|penguins|devils|islanders|flyers|blackhawks|predators|guardians|twins|royals|orioles|braves|cubs|mets)(?=(?:'s?)? (?:game|games|loss|losses|win|wins|fans|defense|offense|locker room|quarterback|coach|postgame)\b)/gi;   // "the Giants game", but "the giants of jazz"
  const PHRASES=["New York","New Jersey","New Orleans","New Hampshire","New Mexico","Las Vegas","Los Angeles","San Francisco","San Diego","St. Louis","Traverse City","Grand Rapids","Ann Arbor","Upper Peninsula","New Year's Rockin' Eve","New Year's Eve","New Year's Day","New Year's","Thank You Notes","White House","Super Bowl","CherryT"];
  /* Names every headline shares, put right whatever the copy under it says. */
  const fixNames=s=>{ s=s.replace(TEAMS,m=>m.replace(/(^| )([a-z])/g,(x,a,b)=>a+b.toUpperCase())).replace(TEAMS_IN_PLAY,m=>m[0].toUpperCase()+m.slice(1));
    for(const p of PHRASES) s=s.replace(new RegExp('(?<![\\w])'+esc(p)+'(?![\\w])','gi'),p); return s; };
  function plainTitle(c){
    const t=fold(c.title).replace(/\s*\((?:TIGHT\s+)?\d+:\d{2}\)\s*$/i,''), letters=t.replace(/[^A-Za-z]/g,'');
    if(!letters || letters.replace(/[^A-Z]/g,'').length/letters.length<.7) return t;
    const known=new Map(); for(const m of [c.describer,c.setup||c.set_up,c.leadIn,c.recap].map(fold).join(' ').matchAll(/(^|[.!?:"]\s*|\s|\W)([A-Za-z][A-Za-z']*)/g)){ const w=m[2], k=w.toLowerCase(); if(/[a-z]/.test(w)||SHORT.has(w)){ const e=known.get(k)||{up:0,lo:0,w}; if(/^[A-Z]/.test(w)){ if(!/[.!?:"]/.test(m[1])&&m[1]!=='') { e.up++; e.w=w; } } else e.lo++; known.set(k,e); } }
    const bare=w=>w.toLowerCase().replace(/'s$/,''), flat=' '+(t.toLowerCase().match(/[a-z][a-z']*/g)||[]).map(bare).join(' ')+' ';
    const names=new Map(); for(const x of [c.describer,c.setup||c.set_up,c.leadIn]) for(const n of namesIn(x)){ const ws=n.split(' '); ws.forEach((w,i)=>{ if(!/^[A-Z]/.test(w)) return; const k=bare(w);
      if(ORDINARY.has(k) && !(ws[i-1]&&flat.includes(' '+bare(ws[i-1])+' '+k+' ')) && !(ws[i+1]&&flat.includes(' '+k+' '+bare(ws[i+1])+' '))) return;
      names.set(k,w.replace(/'s$/,'')); }); }
    let out=t.replace(/[A-Za-z][A-Za-z']*/g,(w,i)=>{ const k=w.toLowerCase(), b=k.replace(/'s$/,''), tail=k.slice(b.length), e=known.get(k); const start=i===0 || /(?<!\bJR)[:.!?]\s*["']?$/i.test(t.slice(0,i)) || /["]$/.test(t.slice(0,i));
      if(SHORT.has(b.toUpperCase()) && b!=='us') return b.toUpperCase()+tail;
      if(k==='i' || /^i'/.test(k)) return 'I'+k.slice(1);
      const v=LITTLE.has(k)?k:names.has(b)?names.get(b)+tail:PLACES.has(b)||DATES.has(b)?k[0].toUpperCase()+k.slice(1):(e&&e.up>e.lo&&!ORDINARY.has(b)?e.w:k); return start?v[0].toUpperCase()+v.slice(1):v; });
    // song and show names keep their little words: "Cry Me a River"
    for(const m of [c.describer,c.setup||c.set_up,c.leadIn].map(fold).join(' ').matchAll(/[A-Z][a-z]+(?: (?:[A-Z][a-z]+|a|of|the|in|on|and|to))+ [A-Z][a-z]+/g)) if(m[0].split(' ').length>3) out=out.replace(new RegExp('\\b'+esc(m[0])+'\\b','i'), m[0]);
    return fixNames(out);
  }

  const api={find, plainTitle, remember, collectClips, showDaysBack, LOOKBACK, KEEP_DAYS};
  if(typeof module!=='undefined' && module.exports) module.exports=api; else root.HotTopics=api;
})(typeof window!=='undefined'?window:globalThis);
