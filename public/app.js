(function(){
'use strict';
const FAMILY=[{key:'amanda',name:'Amanda',birthday:'1966-02-27'},{key:'robin',name:'Robin',birthday:'1964-09-05'},{key:'max',name:'Max',birthday:'2000-12-09'},{key:'scott',name:'Scott',birthday:'2003-09-25'},{key:'hugo',name:'Hugo',birthday:'2005-10-20'}];
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const OCC={any:'Any occasion',birthday:'Birthday',christmas:'Christmas'};
const POLL_MS=8000;
const S={me:null,booted:false,route:'home',members:{},items:{},res:{},events:[],pitches:[],loaded:false,offline:false,
  draft:{title:'',url:'',price:'',notes:'',occasion:'any',priority:'2',image:''},
  finder:{forKey:'',brief:'',budget:'',ship:'Canada',occasion:'any',results:null,busy:false,err:''},
  surprise:null,loginErr:'',loginBusy:false,itemFinder:{id:null}};
const $=id=>document.getElementById(id);
const nameOf=k=>(FAMILY.find(f=>f.key===k)||{}).name||'Someone';
function el(tag,props,...kids){const e=document.createElement(tag);if(props)for(const k in props){if(k==='class')e.className=props[k];else if(k==='text')e.textContent=props[k];else if(k.startsWith('on'))e.addEventListener(k.slice(2),props[k]);else if(props[k]!=null&&props[k]!==false)e.setAttribute(k,props[k]===true?'':props[k]);}for(const c of kids.flat()){if(c==null||c===false)continue;e.append(c.nodeType?c:document.createTextNode(c));}return e;}
const safeHref=u=>typeof u==='string'&&/^https?:\/\//i.test(u.trim())?u.trim():null;

/* ---------- api ---------- */
async function api(path,method,data){let r;
  try{r=await fetch('/api/'+path,{method:method||'GET',credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});}
  catch(e){throw new Error('No connection. Check your internet and try again.');}
  let j={};try{j=await r.json();}catch(e){}
  if(r.status===401){S.me=null;S.loaded=false;S.booted=true;render();throw new Error(j.error||'Sign in first');}
  if(!r.ok)throw new Error(j.error||('Request failed ('+r.status+')'));
  return j;}
let lastState='';
async function load(){try{const st=await api('state');S.booted=true;const sig=JSON.stringify([st.me,st.members,st.items,st.reservations,st.events,st.pitches]);if(sig===lastState&&S.loaded){S.offline=false;return;}lastState=sig;S.me=st.me;S.members={};st.members.forEach(m=>{S.members[m.key]=m;});S.items={};st.items.forEach(i=>{S.items[i.id]=i;});S.res={};st.reservations.forEach(r=>{S.res[r.itemId]=r;});S.events=st.events||[];S.pitches=st.pitches||[];S.loaded=true;S.offline=false;render();}
  catch(e){if(!S.booted){S.booted=true;render();}else if(S.me){S.offline=true;renderBanner();}}}
async function w(fn,okMsg){try{await fn();if(okMsg)toast(okMsg);await load();return true;}catch(e){toast(e.message,true);return false;}}
let pollTimer=null;function startPolling(){clearInterval(pollTimer);pollTimer=setInterval(()=>{if(document.visibilityState==='visible'&&S.me&&!$('modal').firstChild)load();},POLL_MS);}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&S.me)load();});

/* ---------- dates ---------- */
function today(){const d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate());}
function nextOccurrence(month,day){const t=today();let y=t.getFullYear();let d=new Date(y,month-1,day);if(d<t)d=new Date(y+1,month-1,day);return d;}
function daysUntil(d){return Math.round((d-today())/86400000);}
function parseBday(b){if(!b)return null;const m=/^(\d{4})?-?(\d{2})-(\d{2})$/.exec(b);if(!m)return null;return{year:m[1]?+m[1]:null,month:+m[2],day:+m[3]};}
function fmtDate(d){return d.toLocaleDateString(undefined,{weekday:'short',month:'long',day:'numeric'});}
function bdayDays(key){const b=parseBday((S.members[key]||{}).birthday);return b?daysUntil(nextOccurrence(b.month,b.day)):null;}

/* ---------- routing ---------- */
function routeFromHash(){const h=(location.hash||'').replace('#','');if(h.startsWith('list-')&&FAMILY.some(f=>'list-'+f.key===h))return h;return'home';}
addEventListener('hashchange',()=>{S.route=routeFromHash();S.surprise=null;render();window.scrollTo(0,0);});

/* ---------- derived ---------- */
function itemsFor(owner){return Object.values(S.items).filter(i=>i.owner===owner).sort((a,b)=>(a.received-b.received)||((b.priority||2)-(a.priority||2))||((a.createdAt||0)-(b.createdAt||0)));}
function resOf(id){return S.res[id]||null;}
function openCount(owner){return itemsFor(owner).filter(i=>!i.received&&!resOf(i.id)).length;}

/* ---------- writes ---------- */
const addItem=d=>w(()=>api('items','POST',d));
const patchItem=(id,d)=>w(()=>api('items','PATCH',{id,...d}));
const deleteItem=id=>w(()=>api('items','DELETE',{id}));
const reserve=(id,status)=>w(()=>api('reservations','POST',{itemId:id,status:status||'reserved'}));
const release=id=>w(()=>api('reservations','DELETE',{itemId:id}));

/* ---------- ui helpers ---------- */
function closeModal(){$('modal').replaceChildren();}
function toast(msg,err){const b=$('banner');const t=el('div',{class:'banner'+(err?' err':''),text:msg});b.prepend(t);setTimeout(()=>{t.remove();},err?7000:3500);}

/* ---------- render ---------- */
let pendingRender=false;
function render(){const a=document.activeElement;if(a&&a!==document.body&&$('main').contains(a)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)){pendingRender=true;return;}pendingRender=false;
  const main=$('main');
  if(!S.booted){$('who').hidden=true;$('tabs').replaceChildren();$('banner').replaceChildren();main.replaceChildren(el('div',{class:'login'},el('div',{class:'card muted',style:'text-align:center'},el('span',{class:'spin'}),' Checking who you are…')));return;}
  if(!S.me){$('who').hidden=true;$('tabs').replaceChildren();$('banner').replaceChildren();main.replaceChildren(loginScreen());return;}
  $('who').hidden=false;$('who-btn').textContent=nameOf(S.me)+' · Switch';
  renderTabs();renderBanner();main.replaceChildren();
  if(!S.loaded){main.append(el('div',{class:'card',html:''},el('span',{class:'spin'}),' Loading the lists…'));return;}
  if(S.route==='home')renderHome(main);else renderList(main,S.route.slice(5));
}
document.addEventListener('focusout',()=>{if(pendingRender)setTimeout(()=>{if(pendingRender)render();},50);});
function renderTabs(){const t=$('tabs');t.replaceChildren(el('a',{href:'#home',class:S.route==='home'?'on':''},'Home'),
  ...FAMILY.map(f=>{const soon=bdayDays(f.key);return el('a',{href:'#list-'+f.key,class:S.route==='list-'+f.key?'on':''},f.key===S.me?'My list':f.name,(soon!=null&&soon<=14)?el('span',{class:'dot',title:'Birthday soon'}):null);}));}
function renderBanner(){const b=$('banner');b.replaceChildren();
  if(S.offline)b.append(el('div',{class:'banner err',text:'Could not reach the server. Showing what was loaded last; it will retry on its own.'}));
}

/* ---------- login ---------- */
function loginScreen(){let who=localStorage.getItem('fw:me')||'';let pw='';
  const pwIn=el('input',{class:'in',id:'login-pw',type:'password',autocomplete:'current-password',placeholder:'Family password',oninput:e=>{pw=e.target.value;}});
  const err=el('div',{class:'banner err',style:'display:'+(S.loginErr?'block':'none'),text:S.loginErr});
  const sel=el('select',{class:'in big',id:'login-who',onchange:e=>{who=e.target.value;sync();}},el('option',{value:'',disabled:true,selected:!who},'Choose your name…'),FAMILY.map(f=>el('option',{value:f.key,selected:who===f.key},f.name)));
  const warn=el('div',{class:'warn'},el('strong',{text:'Pick yourself, not someone else. '}),'Logging in as another person shows you what the family has reserved or bought for them, and what they have reserved for you. That spoils surprises for everyone.');
  const step2=el('div',{style:'display:grid;gap:10px',hidden:!who},el('label',{class:'fl'},'Family password',pwIn),err,el('button',{class:'btn primary',type:'submit',style:'justify-content:center;padding:12px;font-size:14px'},'Open the wishlists'));
  const confirm=el('div',{class:'muted',style:'font-size:13px',text:''});
  const sync=()=>{step2.hidden=!who;confirm.textContent=who?'You are signing in as '+nameOf(who)+'. Everything you see will be from '+nameOf(who)+'’s point of view.':'';if(who)setTimeout(()=>pwIn.focus(),0);};
  const btn=step2.querySelector('button');
  const form=el('form',{style:'display:grid;gap:14px',onsubmit:async e=>{e.preventDefault();if(!who)return toast('Choose your name first.',true);if(!pw)return toast('Type the family password.',true);
      S.loginBusy=true;btn.disabled=true;try{await api('login','POST',{password:pw,me:who});localStorage.setItem('fw:me',who);S.loginErr='';S.me=who;S.booted=true;lastState='';S.amazon=null;S.itemFinder={id:null};S.finder.forKey='';render();await load();startPolling();}
      catch(ex){S.loginErr=ex.message;err.textContent=ex.message;err.style.display='block';}finally{S.loginBusy=false;btn.disabled=false;}}},
    el('div',{class:'iam'},el('span',{class:'iam-label',text:'I am…'}),sel),warn,confirm,step2);
  sync();
  return el('div',{class:'login'},el('div',{class:'card'},el('h2',{text:'Family wishlist'}),el('p',{class:'muted',style:'margin:0 0 18px;font-size:14px',text:'Sign in as yourself to see the lists.'}),form));}

/* ---------- home ---------- */
const fromIso=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d);};
const fmtShort=s=>fromIso(s).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
const fmtLong=s=>fromIso(s).toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
function evFor(key){return S.events.find(e=>e.kind==='christmas'&&key==='christmas'||e.kind==='birthday'&&e.person===key);}
function rsvpOf(ev,key){return (ev&&ev.rsvps||[]).find(r=>r.by===key)||null;}
function planLine(ev){if(!ev)return'';const ins=ev.rsvps.filter(r=>r.status==='in').map(r=>nameOf(r.by)),outs=ev.rsvps.filter(r=>r.status==='out');
  const answered=new Set(ev.rsvps.filter(r=>r.status).map(r=>r.by));const waiting=FAMILY.filter(f=>!answered.has(f.key)).map(f=>f.name);
  const bits=[];if(ins.length)bits.push('In: '+ins.join(', '));if(outs.length)bits.push("Can't: "+outs.map(r=>nameOf(r.by)+(r.altDate?' (suggests '+fmtShort(r.altDate)+')':'')).join(', '));if(waiting.length)bits.push('No answer yet: '+waiting.join(', '));
  return bits.join(' · ');}
function renderHome(main){
  pitchBanners().forEach(b=>main.append(b));
  const xmas=nextOccurrence(12,25),xd=daysUntil(xmas);
  const counts=[{key:'christmas',label:'Christmas',days:xd,sub:fmtDate(xmas),xmas:true}];
  FAMILY.forEach(f=>{const b=parseBday((S.members[f.key]||{}).birthday);if(!b){counts.push({key:f.key,label:f.name+"'s birthday",days:null,sub:'Birthday not set'});return;}
    const d=nextOccurrence(b.month,b.day);const age=b.year?(d.getFullYear()-b.year):null;counts.push({key:f.key,label:f.name+"'s birthday",days:daysUntil(d),sub:fmtDate(d)+(age?' · turns '+age:'')});});
  counts.sort((a,b)=>(a.days==null)-(b.days==null)||a.days-b.days);
  main.append(el('section',{class:'section'},el('h2',{},'Coming up',el('span',{class:'sub',text:'Tap a plan to say if you can make it or suggest another day'})),el('div',{class:'grid plans'},counts.map(c=>{const ev=evFor(c.key);const mine=rsvpOf(ev,S.me);const xm=c.xmas;
    const when=ev?(ev.date===ev.occasionDate?(xm?'Christmas Day':'On the day'):fmtShort(ev.date)+(ev.movedBy?' · moved by '+nameOf(ev.movedBy):' · nearest Sunday')):'';
    return el('div',{class:'card count'+(xm?' xmas':'')},
      el('div',{class:'n'+(c.days!=null&&c.days<=14?' soon':''),text:c.days==null?'?':c.days===0?'Today':c.days}),
      el('div',{class:'lbl',text:c.label+(c.days!=null&&c.days>0?(c.days===1?' in 1 day':' in '+c.days+' days'):'')}),
      el('div',{class:'sub',text:c.sub}),
      ev?el('div',{class:'plan'},el('div',{class:'when'},el('span',{class:'k',text:'Celebrating'}),' ',when),
        el('div',{class:'who',text:planLine(ev)||'Nobody has answered yet.'}),
        xm&&mine&&mine.homeFrom?el('div',{class:'who',text:'You are home '+fmtShort(mine.homeFrom)+(mine.homeTo?' to '+fmtShort(mine.homeTo):' onwards')}):null,
        el('div',{class:'row',style:'margin-top:10px'},
          el('button',{class:'btn small'+(mine&&mine.status==='in'?' primary':''),type:'button',onclick:()=>xm?planModal(ev,'in'):quickRsvp(ev,'in')},mine&&mine.status==='in'?'You’re in ✓':'I’m in'),
          el('button',{class:'btn small'+(mine&&mine.status==='out'?' primary':''),type:'button',onclick:()=>planModal(ev,'out')},mine&&mine.status==='out'?'Can’t make it ✓':'Can’t make it'),
          el('button',{class:'btn small ghost',type:'button',onclick:()=>planModal(ev)},'Details'))):null);}))));
  main.append(el('section',{class:'section'},el('h2',{},'Lists',el('span',{class:'sub',text:'Counts of gifts nobody has claimed yet'})),el('div',{class:'grid'},FAMILY.map(f=>{const mine=f.key===S.me;const items=itemsFor(f.key).filter(i=>!i.received);const open=mine?null:openCount(f.key);
    return el('a',{href:'#list-'+f.key,class:'card',style:'text-decoration:none;color:inherit'},el('h3',{text:mine?'My list':f.name+"'s list"}),el('div',{class:'muted',style:'font-size:14px',text:mine?(items.length+' item'+(items.length===1?'':'s')+' on your list'):(items.length?open+' of '+items.length+' still unclaimed':'Nothing on it yet')}));}))));
  const mine=Object.values(S.res).filter(r=>r.by===S.me&&S.items[r.itemId]).map(r=>({r,it:S.items[r.itemId]})).sort((a,b)=>a.it.owner.localeCompare(b.it.owner)||(a.r.at-b.r.at));
  main.append(el('section',{class:'section'},el('h2',{},'Gifts you are giving',el('span',{class:'sub',text:'Only you can see this'})),
    mine.length?el('div',{class:'list'},mine.map(({r,it})=>itemRow(it,{res:r,context:'home'}))):el('div',{class:'empty',text:'Reserve something from a list and it shows up here.'})));
}



/* ---------- pitching in ---------- */
function priceNum(p){const m=String(p||'').replace(/,/g,'').match(/\d+(?:\.\d+)?/);return m?+m[0]:0;}
function pitchesFor(id){return S.pitches.filter(p=>p.itemId===id);}
const askPitch=(itemId,to,amount,note)=>w(()=>api('pitches','POST',{action:'ask',itemId,to,amount,note}));
const respondPitch=(pitchId,status)=>w(()=>api('pitches','POST',{action:'respond',pitchId,status}),status==='in'?'You’re pitching in.':'Declined.');
const cancelPitch=pitchId=>w(()=>api('pitches','POST',{action:'cancel',pitchId}));
function pitchModal(i){const ps=pitchesFor(i.id);const d={to:new Set(),amount:'',note:''};
  const people=FAMILY.filter(f=>f.key!==i.owner&&f.key!==S.me);
  const boxes=el('div',{class:'people'},people.map(f=>{const prev=ps.find(p=>p.asked===f.key);const taken=prev&&prev.status!=='declined';
    const b=el('button',{class:'btn'+(taken?' ghost':''),type:'button',disabled:taken,onclick:()=>{if(d.to.has(f.key))d.to.delete(f.key);else d.to.add(f.key);b.classList.toggle('primary',d.to.has(f.key));}},f.name+(taken?(prev.status==='in'?' · already in':' · already asked'):''));return b;}));
  const amount=el('input',{class:'in',id:'pi-amount',placeholder:'e.g. $100 each, or a third',oninput:e=>{d.amount=e.target.value;}});
  const note=el('input',{class:'in',id:'pi-note',placeholder:'Optional: why, or who is buying it',oninput:e=>{d.note=e.target.value;}});
  $('modal').replaceChildren(el('div',{class:'modal'},el('div',{class:'card',style:'max-width:520px'},el('h3',{text:'Ask to pitch in on “'+i.title+'”'}),
    el('p',{class:'muted',style:'margin:4px 0 12px;font-size:14px',text:(i.price?i.price+' · ':'')+'for '+nameOf(i.owner)+'. They will never see this.'}),
    el('div',{class:'fl',style:'display:block;margin-bottom:6px'},'Who to ask'),boxes,
    el('div',{class:'f',style:'margin-top:12px'},el('label',{class:'fl'},'How much',amount),el('label',{class:'fl'},'Note',note)),
    el('div',{class:'row',style:'margin-top:14px'},el('button',{class:'btn primary',type:'button',onclick:async()=>{if(!d.to.size)return toast('Pick at least one person.',true);closeModal();if(await askPitch(i.id,[...d.to],d.amount,d.note))toast('Asked '+[...d.to].map(nameOf).join(', ')+'.');}},'Send the ask'),el('button',{class:'btn',type:'button',onclick:closeModal},'Cancel')))));}
function pitchBanners(){const mine=S.pitches.filter(p=>p.asked===S.me&&p.status==='asked'&&S.items[p.itemId]);
  return mine.map(p=>{const it=S.items[p.itemId];return el('div',{class:'ask'},el('div',{},el('strong',{text:nameOf(p.askedBy)+' asked you to pitch in'}),' on ',el('strong',{text:it.title}),' for '+nameOf(it.owner)+(it.price?' ('+it.price+')':'')+(p.amount?' · '+p.amount:'')+(p.note?' · “'+p.note+'”':'')),
    el('div',{class:'row'},el('button',{class:'btn small primary',type:'button',onclick:()=>respondPitch(p.id,'in')},'I’ll pitch in'),el('button',{class:'btn small',type:'button',onclick:()=>respondPitch(p.id,'declined')},'Not this time'),el('a',{class:'btn small ghost',href:'#list-'+it.owner},'See the gift')));});}

/* ---------- celebration planning ---------- */
const rsvp=(ev,data)=>w(()=>api('events','POST',{action:'rsvp',eventId:ev.id,...data}));
const moveEvent=(ev,date)=>w(()=>api('events','POST',{action:'move',eventId:ev.id,date}),'Moved to '+fmtShort(date)+'.');
async function quickRsvp(ev,status){const cur=rsvpOf(ev,S.me)||{};if(await rsvp(ev,{status,altDate:status==='in'?null:cur.altDate,note:cur.note||'',homeFrom:cur.homeFrom,homeTo:cur.homeTo}))toast(status==='in'?'You’re in.':'Noted.');}
function planModal(ev,preset){const xm=ev.kind==='christmas';const cur=rsvpOf(ev,S.me)||{};const d={status:preset||cur.status||null,altDate:cur.altDate||'',note:cur.note||'',homeFrom:cur.homeFrom||'',homeTo:cur.homeTo||''};
  const dateIn=(id,k)=>{const i=el('input',{class:'in',id,type:'date',oninput:e=>{d[k]=e.target.value;}});i.value=d[k];return i;};
  const noteIn=el('input',{class:'in',id:'pl-note',placeholder:xm?'Anything to add (flights, who you are bringing…)':'Anything to add',oninput:e=>{d.note=e.target.value;}});noteIn.value=d.note;
  const altWrap=el('div',{class:'f full',hidden:d.status!=='out'},el('label',{class:'fl'},'A day that works for you',dateIn('pl-alt','altDate')),el('label',{class:'fl'},'Note',noteIn));
  const setStatus=(st)=>{d.status=st;inBtn.classList.toggle('primary',st==='in');outBtn.classList.toggle('primary',st==='out');altWrap.hidden=st!=='out';};
  const inBtn=el('button',{class:'btn'+(d.status==='in'?' primary':''),type:'button',onclick:()=>setStatus('in')},'I’m in');
  const outBtn=el('button',{class:'btn'+(d.status==='out'?' primary':''),type:'button',onclick:()=>setStatus('out')},'Can’t make it');
  const moveIn=el('input',{class:'in',id:'pl-move',type:'date',value:ev.date,style:'width:auto'});
  const people=el('div',{class:'list',style:'margin-top:8px'},FAMILY.map(f=>{const r=rsvpOf(ev,f.key);
    return el('div',{class:'prow'},el('div',{},el('strong',{text:f.name+(f.key===S.me?' (you)':'')}),el('div',{class:'muted',style:'font-size:13px',text:!r||!r.status?'No answer yet':r.status==='in'?'In':"Can't make it"+(r.altDate?' · suggests '+fmtLong(r.altDate):'')}),
        r&&r.note?el('div',{class:'muted',style:'font-size:13px',text:'“'+r.note+'”'}):null,
        xm&&r&&r.homeFrom?el('div',{style:'font-size:13px',text:'Home '+fmtShort(r.homeFrom)+(r.homeTo?' to '+fmtShort(r.homeTo):' onwards')+homeLen(r)}):null),
      r&&r.altDate&&r.altDate!==ev.date?el('button',{class:'btn small',type:'button',onclick:async()=>{closeModal();await moveEvent(ev,r.altDate);}},'Use '+fmtShort(r.altDate)):null);}));
  $('modal').replaceChildren(el('div',{class:'modal'},el('div',{class:'card',style:'max-width:560px'},
    el('h3',{text:ev.label+' · '+fmtLong(ev.occasionDate)}),
    el('p',{class:'muted',style:'margin:4px 0 14px;font-size:14px',text:xm?'Christmas is always celebrated on Christmas Day. Say if you are in, and when you will be home.':'Celebrating '+fmtLong(ev.date)+(ev.date===ev.defaultDate&&ev.date!==ev.occasionDate?' (the nearest Sunday).':ev.movedBy?' (moved by '+nameOf(ev.movedBy)+').':'.')}),
    el('div',{class:'row'},inBtn,outBtn),altWrap,
    xm?el('div',{class:'f full',style:'margin-top:12px'},el('label',{class:'fl'},'Home full-time from',dateIn('pl-from','homeFrom')),el('label',{class:'fl'},'Until',dateIn('pl-to','homeTo')),d.status==='out'?null:el('label',{class:'fl full'},'Note',noteIn)):null,
    el('div',{class:'row',style:'margin-top:12px'},el('button',{class:'btn primary',type:'button',onclick:async()=>{if(!d.status)return toast('Pick I’m in or Can’t make it first.',true);closeModal();if(await rsvp(ev,{status:d.status,altDate:d.status==='out'?(d.altDate||null):null,note:d.note,homeFrom:d.homeFrom||null,homeTo:d.homeTo||null}))toast('Saved.');}},'Save my answer'),el('button',{class:'btn',type:'button',onclick:closeModal},'Close')),
    el('h3',{style:'margin-top:20px',text:'Everyone'}),people,
    xm?null:el('div',{style:'margin-top:16px'},el('div',{class:'fl',style:'display:block;margin-bottom:6px'},'Move the celebration'),el('div',{class:'row'},moveIn,el('button',{class:'btn small',type:'button',onclick:async()=>{if(!moveIn.value)return;closeModal();await moveEvent(ev,moveIn.value);}},'Move'),ev.date!==ev.defaultDate?el('button',{class:'btn small ghost',type:'button',onclick:async()=>{closeModal();await moveEvent(ev,ev.defaultDate);}},'Back to '+fmtShort(ev.defaultDate)):null)))));}
function homeLen(r){if(!r.homeFrom||!r.homeTo)return'';const n=Math.round((fromIso(r.homeTo)-fromIso(r.homeFrom))/86400000)+1;return' ('+n+' day'+(n===1?'':'s')+')';}

/* ---------- list page ---------- */
function renderList(main,key){const mine=key===S.me;const m=S.members[key]||{};
  main.append(el('h2',{style:'font-size:26px;margin-bottom:4px',text:mine?'My list':nameOf(key)+"'s list"}));
  const b=parseBday(m.birthday);
  main.append(el('p',{class:'muted',style:'margin:0 0 16px',text:b?('Birthday '+MONTHS[b.month-1]+' '+b.day+(b.year?', '+b.year:'')+' · '+bdayPhrase(b)):''}));
  if(mine){main.append(el('p',{class:'banner',text:'What others reserve or add as a surprise for you is never sent to this screen. Mark things as received once they arrive.'}));main.append(addItemCard(key));main.append(amazonCard(key));}
  else if(m.amazon)main.append(el('p',{class:'muted',style:'font-size:14px;margin:-8px 0 12px',text:'Includes '+nameOf(key)+"'s Amazon list"+(m.amazon.name?' “'+m.amazon.name+'”':'')+syncPhrase(m.amazon)+'. Items Amazon reports as bought are tagged automatically.'}));
  const items=itemsFor(key);const active=items.filter(i=>!i.received),done=items.filter(i=>i.received);
  const wish=active.filter(i=>!i.secret),surprises=active.filter(i=>i.secret);
  main.append(el('section',{class:'section'},el('h2',{},'Wishlist',el('span',{class:'sub',text:mine?'':'Reserve a gift so nobody doubles up. '+nameOf(key)+' cannot see reservations.'})),
    wish.length?el('div',{class:'list'},wish.map(i=>itemRow(i,{res:resOf(i.id),context:'list'}))):el('div',{class:'empty',text:mine?'Nothing here yet. Add your first wish above.':'Nothing on the list yet. You can still add a surprise below.'})));
  if(!mine){main.append(el('section',{class:'section'},el('h2',{},'Surprise gifts',el('span',{class:'sub',text:'Ideas the rest of us added. '+nameOf(key)+' never sees these.'})),
    surprises.length?el('div',{class:'list'},surprises.map(i=>itemRow(i,{res:resOf(i.id),context:'list'}))):el('div',{class:'empty',text:'No surprises planned yet.'}),
    S.surprise===key?surpriseForm(key):el('button',{class:'btn',type:'button',style:'margin-top:10px',onclick:()=>{S.surprise=key;render();}},'+ Add a surprise gift for '+nameOf(key))));}
  renderFinder(main,key);
  if(done.length)main.append(el('section',{class:'section'},el('h2',{},'Received',el('span',{class:'sub',text:'Kept for the record'})),el('div',{class:'list'},done.map(i=>itemRow(i,{res:resOf(i.id),context:'list'})))));
}
function ago(ts){if(!ts)return'never';const d=Math.round((Date.now()-ts)/86400000);if(d<=0)return'today';if(d===1)return'yesterday';return d+' days ago';}
function syncPhrase(a){if(!a)return'';if(!a.syncedAt)return', not imported yet';const next=Math.max(0,Math.ceil((a.syncedAt+5*86400000-Date.now())/86400000));return', refreshed '+ago(a.syncedAt)+(next?', next refresh in '+next+' day'+(next===1?'':'s'):', refreshing today');}
function amazonCard(key){const a=(S.members[key]||{}).amazon;let url=a&&a.url||'';if(!S.amazon||S.amazon.forKey!==key)S.amazon={forKey:key,busy:false,msg:'',err:false};const A=S.amazon;
  const inp=el('input',{class:'in',id:'az-url',placeholder:'https://www.amazon.ca/hz/wishlist/ls/XXXXXXXXXXXX',oninput:e=>{url=e.target.value;}});inp.value=url;
  const act=async(action,okMsg)=>{A.busy=true;A.msg='';A.err=false;render();try{const r=await api('amazon','POST',{action,url});const s=r.summary;A.msg=s?('Imported '+s.total+' item'+(s.total===1?'':'s')+(s.added?', '+s.added+' new':'')+(s.removed?', '+s.removed+' gone from Amazon':'')+(s.purchased?', '+s.purchased+' marked bought on Amazon':'')+'.'):okMsg;}
    catch(e){A.msg=e.message;A.err=true;}A.busy=false;await load();render();};
  const count=itemsFor(key).filter(i=>i.source==='amazon'&&!i.received).length;
  const status=a?el('div',{class:'banner ok',style:'margin:0'},el('strong',{text:'We’re tracking your Amazon wishlist'+(a.name?' “'+a.name+'”':'')+'.'}),' '+count+' item'+(count===1?'':'s')+' on it right now'+syncPhrase(a)+'.'+(a.error?' Last refresh attempt failed: '+a.error:''))
    :el('div',{class:'muted',style:'font-size:14px',text:'Paste the share link of your Amazon wishlist. On Amazon: open the list, choose Share (or “Send list to others”), set it to anyone with the link, copy the link.'});
  return el('div',{class:'card',style:'margin-bottom:12px'},el('h2',{text:'Import from Amazon'}),status,
    el('form',{class:'f',style:'margin-top:10px',onsubmit:e=>{e.preventDefault();if(!url.trim())return toast('Paste the wishlist link first.',true);act('connect');}},
      el('label',{class:'fl full'},'Wishlist link',inp),
      el('div',{class:'full row'},el('button',{class:'btn primary',type:'submit',disabled:A.busy},A.busy?el('span',{class:'spin'}):null,A.busy?' Reading Amazon…':(a?'Save link and import':'Import')),
        a?el('button',{class:'btn',type:'button',disabled:A.busy,onclick:()=>act('sync','Refreshed.')},'Refresh now'):null,
        a?el('button',{class:'btn danger',type:'button',disabled:A.busy,onclick:()=>act('disconnect','Disconnected. Imported items stay as ordinary wishes.')},'Disconnect'):null)),
    A.msg?el('div',{class:'banner'+(A.err?' err':''),style:'margin:10px 0 0',text:A.msg}):null,
    el('p',{class:'muted',style:'font-size:13px;margin:10px 0 0',text:'It refreshes itself every 5 days: new Amazon items appear here, removed ones drop off, and anything bought through Amazon is tagged for everyone except you. Amazon sometimes blocks automated reads; when that happens the last import is kept and it retries the next day.'}));}
function bdayPhrase(b){const d=daysUntil(nextOccurrence(b.month,b.day));return d===0?'that is today!':d===1?'tomorrow':'in '+d+' days';}

/* ---------- link lookup: paste a product link, get title/price/details/image ---------- */
let lookupSeq=0;
function attachLookup(urlInput,d,fields,statusEl){let timer=null;const run=async()=>{const u=(d.url||'').trim();if(!/^https?:\/\/\S+\.\S+/i.test(u))return;if(d.title.trim()&&d.price.trim()&&d.notes.trim())return;
    const seq=++lookupSeq;statusEl.textContent='Looking up the product…';statusEl.hidden=false;
    try{const r=await api('lookup','POST',{url:u});if(seq!==lookupSeq)return;let filled=[];
      if(!d.title.trim()&&r.title){d.title=r.title;fields.title.value=r.title;filled.push('title');}
      if(!d.price.trim()&&r.price){d.price=r.price;fields.price.value=r.price;filled.push('price');}
      if(!d.notes.trim()&&r.notes){d.notes=r.notes;fields.notes.value=r.notes;filled.push('details');}
      if(r.image)d.image=r.image;
      statusEl.textContent=filled.length?'Filled in '+filled.join(', ')+' from the link. Edit anything before adding.':'Nothing new to fill in from that link.';}
    catch(e){if(seq===lookupSeq)statusEl.textContent=e.message;}};
  urlInput.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(run,700);});
  urlInput.addEventListener('paste',()=>{clearTimeout(timer);timer=setTimeout(run,100);});}
function addItemCard(key){const d=S.draft;const f=(id,ph,k,type)=>{const i=el(type==='textarea'?'textarea':'input',{class:'in',id,placeholder:ph,type:type==='textarea'?null:(type||'text'),oninput:e=>{d[k]=e.target.value;}});i.value=d[k];return i;};
  const occ=el('select',{class:'in',id:'ad-occ',onchange:e=>{d.occasion=e.target.value;}},Object.entries(OCC).map(([v,n])=>el('option',{value:v,selected:d.occasion===v},n)));
  const pri=el('select',{class:'in',id:'ad-pri',onchange:e=>{d.priority=e.target.value;}},[['3','Really want'],['2','Would like'],['1','Nice to have']].map(([v,n])=>el('option',{value:v,selected:d.priority===v},n)));
  const F={title:f('ad-title','e.g. Fjällräven Kånken backpack, graphite','title'),url:f('ad-url','Paste a product link and the rest fills itself in','url','url'),price:f('ad-price','e.g. $80','price'),notes:f('ad-notes','Size, colour, which edition, where it is cheapest…','notes','textarea')};
  const status=el('div',{class:'full muted',style:'font-size:13px',hidden:true});attachLookup(F.url,d,F,status);
  return el('div',{class:'card',style:'margin-bottom:12px'},el('h2',{text:'Add a wish'}),el('form',{class:'f',onsubmit:async e=>{e.preventDefault();const t=d.title.trim();if(!t)return toast('Give the gift a name.',true);
      if(await addItem({title:t,url:d.url.trim(),price:d.price.trim(),notes:d.notes.trim(),occasion:d.occasion,priority:+d.priority,image:d.image||''})){S.draft={title:'',url:'',price:'',notes:'',occasion:d.occasion,priority:'2',image:''};toast('Added to your list.');render();}}},
    el('label',{class:'fl full'},'Link',F.url),status,
    el('label',{class:'fl full'},'What is it?',F.title),
    el('label',{class:'fl'},'Rough price',F.price),el('label',{class:'fl'},'Occasion',occ),el('label',{class:'fl'},'Priority',pri),
    el('label',{class:'fl full'},'Details',F.notes),
    el('div',{class:'full row'},el('button',{class:'btn primary',type:'submit'},'Add to my list'))));}
function surpriseForm(key){const d={title:'',url:'',price:'',notes:'',image:''};
  const f=(id,ph,k)=>el('input',{class:'in',id,placeholder:ph,oninput:e=>{d[k]=e.target.value;}});
  const F={url:f('sp-url','Paste a product link and the rest fills itself in','url'),title:f('sp-title','What are you thinking of?','title'),price:f('sp-price','e.g. $40','price'),notes:f('sp-notes','Why it suits them, options…','notes')};
  const status=el('div',{class:'full muted',style:'font-size:13px',hidden:true});attachLookup(F.url,d,F,status);
  return el('div',{class:'card',style:'margin-top:12px'},el('h3',{text:'Surprise gift for '+nameOf(key)}),el('p',{class:'muted',style:'font-size:14px;margin:4px 0 10px',text:'It is reserved to you straight away, so nobody else buys the same thing.'}),
    el('form',{class:'f',onsubmit:async e=>{e.preventDefault();const t=d.title.trim();if(!t)return toast('Give the gift a name.',true);
      if(await addItem({owner:key,title:t,url:d.url.trim(),price:d.price.trim(),notes:d.notes.trim(),image:d.image||''})){S.surprise=null;toast('Surprise added and reserved to you.');render();}}},
      el('label',{class:'fl full'},'Link',F.url),status,
      el('label',{class:'fl full'},'Gift',F.title),el('label',{class:'fl'},'Price',F.price),
      el('label',{class:'fl full'},'Notes',F.notes),
      el('div',{class:'full row'},el('button',{class:'btn primary',type:'submit'},'Add surprise'),el('button',{class:'btn',type:'button',onclick:()=>{S.surprise=null;render();}},'Cancel'))));}

function itemRow(i,o){const mine=i.owner===S.me;const r=mine?null:o.res;const href=safeHref(i.url);const az=i.source==='amazon';const bought=!mine&&i.extPurchased;
  const title=el('div',{class:'t'},href?el('a',{href,target:'_blank',rel:'noopener noreferrer',text:i.title}):i.title,i.price?el('span',{class:'price',text:i.price}):el('span',{class:'price none',text:'No price'}));
  const meta=el('div',{class:'meta'},
    o.context==='home'?el('span',{class:'pill',text:'For '+nameOf(i.owner)}):null,
    i.secret?el('span',{class:'pill gold',text:'Surprise · added by '+(i.addedBy===S.me?'you':nameOf(i.addedBy))}):null,
    az?el('span',{class:'pill grey',text:'Amazon'}):null,
    i.occasion&&i.occasion!=='any'?el('span',{class:'pill grey',text:OCC[i.occasion]}):null,
    !i.secret?el('span',{class:'stars',title:'Priority',text:'★'.repeat(i.priority||2)+'☆'.repeat(3-(i.priority||2))}):null,
    i.received?el('span',{class:'pill grey',text:'Received'}):null,
    bought?el('span',{class:'pill berry',text:'Bought on Amazon'}):null,
    r?el('span',{class:'pill berry',text:(r.status==='bought'?'Bought':'Reserved')+' by '+(r.by===S.me?'you':nameOf(r.by))}):null,
    i.removedAt?el('span',{class:'pill gold',text:'No longer on their Amazon list'}):null);
  if(!mine){const ps=pitchesFor(i.id);const ins=ps.filter(p=>p.status==='in'),asked=ps.filter(p=>p.status==='asked');
    if(ins.length)meta.append(el('span',{class:'pill ok',text:'Pitching in: '+ins.map(p=>p.asked===S.me?'you':nameOf(p.asked)).join(', ')}));
    if(asked.length)meta.append(el('span',{class:'pill grey',text:'Asked: '+asked.map(p=>p.asked===S.me?'you':nameOf(p.asked)).join(', ')}));}
  const acts=el('div',{class:'acts'});
  if(mine&&!i.received){acts.append(el('button',{class:'btn small',type:'button',onclick:()=>editItem(i)},'Edit'),el('button',{class:'btn small',type:'button',onclick:()=>patchItem(i.id,{received:true})},'Got it ✓'),el('button',{class:'btn small danger',type:'button',title:az?'Hides it here; it will not come back on the next Amazon refresh':'',onclick:()=>confirmDelete(i)},az?'Hide':'Remove'));}
  else if(mine&&i.received){acts.append(el('button',{class:'btn small',type:'button',onclick:()=>patchItem(i.id,{received:false})},'Put back'),el('button',{class:'btn small danger',type:'button',onclick:()=>confirmDelete(i)},az?'Hide':'Remove'));}
  else if(!mine&&!i.received){
    if(!r&&!bought)acts.append(el('button',{class:'btn small primary',type:'button',onclick:()=>reserve(i.id,'reserved')},'Reserve'));
    else if(r&&r.by===S.me){if(r.status!=='bought')acts.append(el('button',{class:'btn small primary',type:'button',onclick:()=>reserve(i.id,'bought')},'Mark bought'));acts.append(el('button',{class:'btn small',type:'button',onclick:()=>release(i.id)},'Release'));}
    if(i.secret&&i.addedBy===S.me)acts.append(el('button',{class:'btn small',type:'button',onclick:()=>editItem(i)},'Edit'),el('button',{class:'btn small danger',type:'button',onclick:()=>confirmDelete(i)},'Remove'));
  }
  const open=S.itemFinder&&S.itemFinder.id===i.id,mode=open?S.itemFinder.mode:'';
  if(href&&!i.received)acts.prepend(el('a',{class:'btn small primary',href,target:'_blank',rel:'noopener noreferrer',title:'Opens the link in a new tab'},mine?'Open':'Buy'));
  if(!mine&&!i.received&&priceNum(i.price)>=100&&FAMILY.some(f=>f.key!==i.owner&&f.key!==S.me))acts.append(el('button',{class:'btn small',type:'button',title:'Ask family members to split the cost',onclick:()=>pitchModal(i)},'Ask to pitch in'));
  if(o.context==='list'&&!i.received&&!i.removedAt){const tog=m=>()=>{if(open&&mode===m){S.itemFinder={id:null};render();}else runItemFinder(i,m);};
    acts.append(el('button',{class:'btn small'+(mode==='where'?' primary':''),type:'button',title:'Where to buy this exact item, lowest price first',onclick:tog('where')},'Find this product'),
      el('button',{class:'btn small'+(mode==='similar'?' primary':''),type:'button',title:'Alternatives, add-ons and upgrades for this item',onclick:tog('similar')},'Find similar'));}
  const img=safeHref(i.image);
  const body=el('div',{class:'body'},img?el('img',{class:'thumb',src:img,alt:'',loading:'lazy',referrerpolicy:'no-referrer'}):null,el('div',{},title,meta,i.notes?el('div',{class:'notes',text:i.notes}):null));
  return el('div',{class:'item'+(i.received?' done':'')+(i.secret?' secret':'')+(bought?' done':'')},body,acts,open?itemFinderPanel(i):null);}
function confirmDelete(i){$('modal').replaceChildren(el('div',{class:'modal'},el('div',{class:'card'},el('h3',{text:(i.source==='amazon'?'Hide “':'Remove “')+i.title+'”?'}),el('p',{class:'muted',text:i.source==='amazon'?'It disappears for everyone here and stays hidden on future Amazon refreshes. Remove it on Amazon too if you no longer want it.':'It disappears for everyone.'}),el('div',{class:'row'},el('button',{class:'btn danger',type:'button',onclick:async()=>{closeModal();await deleteItem(i.id);}},i.source==='amazon'?'Hide':'Remove'),el('button',{class:'btn',type:'button',onclick:closeModal},'Keep it')))));}
function editItem(i){const d={title:i.title,url:i.url||'',price:i.price||'',notes:i.notes||'',occasion:i.occasion||'any',priority:String(i.priority||2)};
  const f=(id,k,type)=>{const e=el(type==='textarea'?'textarea':'input',{class:'in',id,oninput:ev=>{d[k]=ev.target.value;}});e.value=d[k];return e;};
  $('modal').replaceChildren(el('div',{class:'modal'},el('div',{class:'card'},el('h3',{text:i.secret?'Edit surprise':'Edit wish'}),el('form',{class:'f',style:'margin-top:10px',onsubmit:async e=>{e.preventDefault();if(!d.title.trim())return;closeModal();await patchItem(i.id,{title:d.title.trim(),url:d.url.trim(),price:d.price.trim(),notes:d.notes.trim(),occasion:d.occasion,priority:+d.priority});}},
    el('label',{class:'fl full'},'Name',f('ed-title','title')),el('label',{class:'fl'},'Link',f('ed-url','url')),el('label',{class:'fl'},'Price',f('ed-price','price')),
    i.secret?null:el('label',{class:'fl'},'Occasion',el('select',{class:'in',id:'ed-occ',onchange:e=>{d.occasion=e.target.value;}},Object.entries(OCC).map(([v,n])=>el('option',{value:v,selected:d.occasion===v},n)))),
    i.secret?null:el('label',{class:'fl'},'Priority',el('select',{class:'in',id:'ed-pri',onchange:e=>{d.priority=e.target.value;}},[['3','Really want'],['2','Would like'],['1','Nice to have']].map(([v,n])=>el('option',{value:v,selected:d.priority===v},n)))),
    el('label',{class:'fl full'},'Details',f('ed-notes','notes','textarea')),
    el('div',{class:'full row'},el('button',{class:'btn primary',type:'submit'},'Save'),el('button',{class:'btn',type:'button',onclick:closeModal},'Cancel'))))));}

/* ---------- gift finder ---------- */
function defaultOccasion(key){const x=daysUntil(nextOccurrence(12,25));const b=bdayDays(key);if(b!=null&&b<=45&&b<=x)return'birthday';if(x<=45)return'christmas';if(b!=null&&b<=45)return'birthday';return'any';}
function renderFinder(main,key){if(S.finder.forKey!==key){S.finder={forKey:key,brief:'',budget:'',ship:S.finder.ship||'Canada',occasion:defaultOccasion(key),results:null,busy:false,err:''};}
  const G=S.finder;const forMe=key===S.me;const count=itemsFor(key).length;
  const sec=el('section',{class:'section'},el('h2',{},'Gift finder',el('span',{class:'sub',text:forMe?'For things not on your list yet: Claude reads what is here and searches the web for more in the same spirit.':'For things not on the list: Claude reads '+nameOf(key)+"'s list and searches the web for ideas in the same spirit. Use Find similar on an item for alternatives and add-ons."})));main.append(sec);
  const brief=el('textarea',{class:'in',id:'gf-brief',placeholder:forMe?'Optional: anything not on your list. Sizes, brands, what you already own…':'Optional: what they have mentioned lately, hobbies, sizes, things to avoid…',oninput:e=>{G.brief=e.target.value;}});brief.value=G.brief;
  const budget=el('input',{class:'in',id:'gf-budget',placeholder:'e.g. $50–150 CAD',oninput:e=>{G.budget=e.target.value;}});budget.value=G.budget;
  const ship=el('input',{class:'in',id:'gf-ship',placeholder:'Country',oninput:e=>{G.ship=e.target.value;}});ship.value=G.ship;
  const occ=el('select',{class:'in',id:'gf-occ',onchange:e=>{G.occasion=e.target.value;}},Object.entries(OCC).map(([v,n])=>el('option',{value:v,selected:G.occasion===v},n)));
  sec.append(el('div',{class:'card'},el('form',{class:'f',onsubmit:e=>{e.preventDefault();runFinder(key);}},
    el('div',{class:'full muted',style:'font-size:14px',text:count?('Using '+count+' item'+(count===1?'':'s')+' from this list as context'+(forMe?'.':', including what is already reserved or planned, so it will not suggest duplicates.')):('This list is empty, so tell Claude a bit about '+(forMe?'yourself':nameOf(key))+' below.')}),
    el('label',{class:'fl'},'Occasion',occ),el('label',{class:'fl'},'Budget',budget),el('label',{class:'fl'},'Ships to',ship),
    el('label',{class:'fl full'},'Extra context',brief),
    el('div',{class:'full row'},el('button',{class:'btn primary',type:'submit',disabled:G.busy},G.busy?el('span',{class:'spin'}):null,G.busy?' Searching the web, 20 to 60 seconds…':'Find gift ideas')))));
  if(G.err)sec.append(el('div',{class:'banner err',style:'margin-top:12px',text:G.err}));
  if(G.results){
    sec.append(el('div',{style:'margin-top:14px'},el('h3',{style:'margin-bottom:8px',text:'Ideas for '+(forMe?'you':nameOf(key))}),el('p',{class:'muted',style:'font-size:14px;margin:0 0 10px',text:forMe?'Add the ones you like to your list.':'Adding one makes it a surprise gift reserved to you.'}),
      G.results.length?el('div',{class:'list'},G.results.map(idea=>ideaCard(idea,key,G.occasion))):el('div',{class:'empty',text:'Claude came back with nothing usable. Try adding more detail.'})));}
}

function ideaCard(idea,key,occasion,mode){const forMe=key===S.me;const href=safeHref(idea.url);
  if(mode==='where')return el('div',{class:'idea'},el('div',{class:'t'},href?el('a',{href,target:'_blank',rel:'noopener noreferrer',text:idea.title}):idea.title),el('div',{class:'src',text:[idea.price,idea.store].filter(Boolean).join(' · ')}),idea.why?el('div',{class:'why',text:idea.why}):null,href?el('div',{class:'row'},el('a',{class:'btn small primary',href,target:'_blank',rel:'noopener noreferrer'},'Buy here')):null);
  return el('div',{class:'idea'},el('div',{class:'t'},href?el('a',{href,target:'_blank',rel:'noopener noreferrer',text:idea.title}):idea.title),
    el('div',{class:'src',text:[idea.price,idea.store].filter(Boolean).join(' · ')}),idea.why?el('div',{class:'why',text:idea.why}):null,
    el('div',{class:'row'},el('button',{class:'btn small primary',type:'button',onclick:async ev=>{const b=ev.currentTarget;b.disabled=true;
      const ok=await addItem({owner:forMe?undefined:key,title:idea.title,url:href||'',price:idea.price,notes:[idea.store,idea.why].filter(Boolean).join(' · '),occasion:occasion||'any',priority:2});
      if(ok){b.textContent='Added ✓';toast(forMe?'Added to your list.':'Added as a surprise and reserved to you.');}else b.disabled=false;}},forMe?'Add to my list':'Add as surprise gift'),
      href?el('a',{class:'btn small',href,target:'_blank',rel:'noopener noreferrer'},'Open link'):null));}
/* per-item finder: alternatives, accessories, upgrades for one wish */
function itemFinderPanel(i){const IF=S.itemFinder;const key=i.owner;const where=IF.mode==='where';
  return el('div',{class:'ifp'},el('div',{class:'row',style:'justify-content:space-between'},el('strong',{text:IF.busy?(where?'Looking for where to buy “'+i.title+'”…':'Searching for things like “'+i.title+'”…'):(where?'Where to buy “'+i.title+'”':'Ideas around “'+i.title+'”')}),el('button',{class:'btn small',type:'button',onclick:()=>{S.itemFinder={id:null};render();}},'Close')),
    IF.busy?el('div',{class:'muted',style:'font-size:14px;margin-top:6px'},el('span',{class:'spin'}),where?' Retailers, prices and stock, 20 to 60 seconds.':' Alternatives, add-ons and upgrades, 20 to 60 seconds.'):null,
    IF.err?el('div',{class:'banner err',style:'margin-top:8px',text:IF.err}):null,
    IF.results?(IF.results.length?el('div',{class:'list',style:'margin-top:10px'},IF.results.map(idea=>ideaCard(idea,key,i.occasion||defaultOccasion(key),IF.mode))):el('div',{class:'empty',text:where?'Claude could not find this exact product in stock.':'Claude found nothing usable for this one.'})):null);}
async function runItemFinder(i,mode){if(S.itemFinder&&S.itemFinder.busy)return;S.itemFinder={id:i.id,mode:mode||'similar',results:null,busy:true,err:''};render();
  try{const r=await api('finder','POST',{forKey:i.owner,itemId:i.id,mode:mode||'similar',ship:(S.finder&&S.finder.ship)||'Canada',occasion:i.occasion||defaultOccasion(i.owner)});S.itemFinder.results=r.ideas||[];}
  catch(e){S.itemFinder.err=e.message;}
  S.itemFinder.busy=false;render();}
async function runFinder(key){const F=S.finder;if(F.busy)return;F.busy=true;F.err='';F.results=null;render();
  try{const r=await api('finder','POST',{forKey:key,brief:F.brief,budget:F.budget,ship:F.ship,occasion:F.occasion});F.results=r.ideas||[];}
  catch(e){F.err=e.message;}
  F.busy=false;render();}

/* ---------- theme ---------- */
function applyTheme(t){if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;try{t?localStorage.setItem('fw:theme',t):localStorage.removeItem('fw:theme');}catch(e){}
  const b=$('theme-btn');if(b)b.textContent=t==='dark'?'Dark':t==='light'?'Light':'Auto';}
$('theme-btn').addEventListener('click',()=>{const cur=document.documentElement.dataset.theme||'';const sysDark=matchMedia('(prefers-color-scheme: dark)').matches;applyTheme(cur==='dark'?'light':cur==='light'?'':(sysDark?'light':'dark'));});
applyTheme(document.documentElement.dataset.theme||'');

/* ---------- boot ---------- */
$('who-btn').addEventListener('click',async()=>{try{await api('logout','POST');}catch(e){}S.me=null;S.loaded=false;lastState='';S.amazon=null;S.itemFinder={id:null};S.finder.forKey='';clearInterval(pollTimer);render();});
S.route=routeFromHash();render();
(async()=>{try{await load();if(S.me)startPolling();}catch(e){}})();
})();
