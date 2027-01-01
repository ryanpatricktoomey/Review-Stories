// Interactive preparation runs inside the authenticated Lesson Files page.
// Lesson documents are supplied by the protected Firestore pack; no public lesson JSON.
const $=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e};
const btn=(label,fn,cls)=>{const b=$('button',label,cls);b.type='button';b.onclick=fn;return b};
const koText=s=>/[가-힣]/.test(s);
const normalize=s=>String(s).normalize('NFKC').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().toLowerCase();
const dateLabel=d=>new Intl.DateTimeFormat('en',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const keyOf=(date,en)=>date+'|'+normalize(en);
const validBoldRanges=(text,ranges)=>Array.isArray(ranges)&&ranges.every((r,i)=>r&&Number.isInteger(r.start)&&Number.isInteger(r.end)&&r.start>=0&&r.end>r.start&&r.end<=text.length&&(i===0||r.start>=ranges[i-1].end));
const isExampleTranslation=b=>b.exampleTranslation===true||(b.exampleTranslation===undefined&&/^→\s*/.test(b.text)&&koText(b.text));
function richParagraph(b){const translation=isExampleTranslation(b),p=$('p',null,[koText(b.text)?'prep-ko':'',translation?'prep-example-translation':''].filter(Boolean).join(' '));const ranges=validBoldRanges(b.text,b.boldRanges)?b.boldRanges:[];let at=0;for(const r of ranges){if(r.start>at)p.append(document.createTextNode(b.text.slice(at,r.start)));p.append($('strong',b.text.slice(r.start,r.end)));at=r.end}if(at<b.text.length)p.append(document.createTextNode(b.text.slice(at)));return p}

export function validatePrep(data,track,start,end,lessons){
 if(!data||data.schema!==1||data.track!==track||data.start!==start||data.end!==end||!Array.isArray(data.lessons)||data.lessons.length!==lessons.length)throw Error('Interactive Prep file does not match this pack or class.');
 const dates=new Set();const text=s=>typeof s==='string'&&s.trim().length>0;const texts=a=>Array.isArray(a)&&a.every(text);
 for(const l of data.lessons){
  const match=lessons.find(x=>x.date===l.date&&x.en===l.title&&x.ko===l.ko);
  if(!match||dates.has(l.date)||!text(l.missionTitle)||!texts(l.mission)||!l.mission.length||!Number.isInteger(l.fullPage)||l.fullPage<1||!Array.isArray(l.sections)||!l.sections.length||!Array.isArray(l.patterns)||!l.patterns.length||!texts(l.followUps)||!Array.isArray(l.notes))throw Error('Invalid interactive lesson: '+l.date);
  dates.add(l.date);
  for(const s of l.sections){if(!text(s.title)||!Array.isArray(s.blocks))throw Error('Invalid lesson section');for(const b of s.blocks){if(b.kind==='p'&&(!text(b.text)||(b.boldRanges!==undefined&&!validBoldRanges(b.text,b.boldRanges))||(b.exampleTranslation!==undefined&&typeof b.exampleTranslation!=='boolean'))||b.kind==='table'&&(!Array.isArray(b.rows)||b.rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)||Object.values(r).some(v=>typeof v!=='string')))||!['p','table'].includes(b.kind))throw Error('Invalid lesson block');}}
  for(const g of l.patterns)if(!text(g.title)||!Array.isArray(g.items)||g.items.some(i=>!text(i.en)||!text(i.ko)))throw Error('Invalid key patterns');
  if(l.notes.some(n=>!text(n.label)||!text(n.hint))||l.questionBank&&!texts(l.questionBank))throw Error('Invalid preparation prompts');
 }
 if(new TextEncoder().encode(JSON.stringify(data)).length>700000)throw Error('Prep file too large (limit 700 KB).');
 return data;
}
let activeDialog=null;
export function closePrep(){activeDialog?.close()}
export function prepAvailable(pack){return pack?.prep?.schema===1&&Array.isArray(pack.prep.lessons)&&pack.prep.lessons.length>0}
const iconShapes={bookmark:'<path d="M6 4h12v17l-6-4-6 4z"/>',target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',remove:'<path d="M6 6l12 12M18 6 6 18"/>'};
function icon(name){const el=$('span',null,'prep-icon');el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+iconShapes[name]+'</svg>';return el}
function iconButton(name,label,fn,pressed){const b=btn('',fn,'prep-icon-button prep-'+name);b.append(icon(name));b.title=label;b.setAttribute('aria-label',label);if(pressed!==undefined)b.setAttribute('aria-pressed',String(pressed));return b}
function legend(name,txt){const span=$('span',null,'prep-legend-item');span.append(icon(name),document.createTextNode(txt));return span}
export function openPrep({packs,packId,date,uid,track}){
 if(!uid)return;const usable=packs.filter(prepAvailable).sort((a,b)=>a.start.localeCompare(b.start));if(!usable.length)return;
 closePrep();let pack=usable.find(p=>p.id===packId)||usable.at(-1),lesson=pack.prep.lessons.find(x=>x.date===date)||pack.prep.lessons[0],tab='lesson',search='',lastReading=0;
 const storeKey='reps-prep-v1:'+track+':'+uid;let state={saved:{},byDate:{},size:100,hideKo:false};try{const v=JSON.parse(localStorage.getItem(storeKey)||'null');if(v&&typeof v==='object')state={...state,...v}}catch(e){}
 const sectionState=()=>state.byDate[lesson.date]??={notes:{},targets:{},used:{}};
 const dialog=$('dialog',null,'prep-dialog');activeDialog=dialog;const shell=$('div',null,'prep-shell'),top=$('header',null,'prep-top'),body=$('main',null,'prep-content'),notice=$('p','Notes and selections are saved on this device.','prep-notice');let view;
 dialog.append(shell);shell.append(top,body,notice);document.body.append(dialog);const oldOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
 dialog.addEventListener('close',()=>{dialog.remove();if(activeDialog===dialog)activeDialog=null;document.body.style.overflow=oldOverflow});
 function save(){try{localStorage.setItem(storeKey,JSON.stringify(state));notice.textContent='Saved on this device.'}catch(e){notice.textContent='Device storage unavailable. Changes may be lost.'}}
 function switchTab(value){if(tab==='lesson'&&value!=='lesson')lastReading=body.scrollTop;if(value===tab)return;tab=value;render(true);if(value==='lesson')body.scrollTop=lastReading}
 function switchLesson(l){lesson=l;search='';lastReading=0;tab='lesson';render(true)}
 function entry(en,ko,star=false){return {date:lesson.date,title:lesson.title,en,ko,star}}
 function patternRow(item,mode){const id=keyOf(item.date,item.en),s=sectionState(),r=$('div',null,'prep-expression prep-'+mode+'-row'),txt=$('div',null,'prep-expression-copy');txt.append($('strong',(item.star?'⭐ ':'')+item.en));if(mode!=='pattern')txt.append($('p',item.ko,mode==='bank'?'prep-bank-meaning':'prep-ko'));r.append(txt);
  const actions=$('div',null,'prep-actions');
  if(mode==='pattern'||mode==='bank'){const b=iconButton('bookmark','Save '+item.en,()=>{if(state.saved[id])delete state.saved[id];else state.saved[id]=item;save();b.setAttribute('aria-pressed',String(!!state.saved[id]));if(mode==='bank')drawSaved()},!!state.saved[id]);actions.append(b)}
  if(mode==='pattern'||mode==='vocab'){const t=iconButton('target','Use '+item.en+' in class',()=>{if(s.targets[id]){delete s.targets[id];delete s.used[id]}else s.targets[id]=item;save();t.setAttribute('aria-pressed',String(!!s.targets[id]));updateCount()},!!s.targets[id]);actions.append(t)}
  if(mode==='bank'){const source=btn(item.title+' · '+dateLabel(item.date),()=>{const p=usable.find(x=>x.prep.lessons.some(l=>l.date===item.date));if(!p)return;pack=p;switchLesson(p.prep.lessons.find(l=>l.date===item.date));switchTab('patterns')},'prep-source');txt.append(source)}
  r.append(actions);return r
 }
 const panel=(title,cls='')=>{const e=$('section',null,'prep-panel '+cls);if(title)e.append($('h2',title));view.append(e);return e};
 function mission(classView=false){const p=panel(classView?'':'🎯 Speaking Mission');const box=classView?$('div',null,'prep-class-mission'):p;if(classView)p.append(box);box.append($('h3',(classView?'🎯 ':'')+lesson.missionTitle));lesson.mission.forEach(t=>box.append($('p',t,'prep-mission-copy')));return p}
 function updateCount(){const s=sectionState(),c=dialog.querySelector('.prep-guide-count');if(c)c.textContent=String(Object.keys(s.targets).length);const k=dialog.querySelector('.prep-target-meter');if(k)k.textContent=Object.keys(s.used).length+' / '+Object.keys(s.targets).length+' used'}
 function targets(classView){const p=panel(''),s=sectionState(),heading=$('div',null,'prep-class-top');heading.append($('h2','My speaking targets'));if(classView)heading.append($('span','','prep-target-meter'));p.append(heading);const a=Object.values(s.targets);if(!a.length)p.append($('p','No targets yet. Tap the target icon in Lesson or Patterns.','prep-muted'));else for(const item of a){const id=keyOf(item.date,item.en),r=$('div',null,'prep-class-target'),label=$(classView?'label':'div',null,'prep-class-target-label'),txt=$('div');txt.append($('strong',item.en),$('p',item.ko,'prep-ko'));if(classView){const c=$('input');c.type='checkbox';c.checked=!!s.used[id];c.setAttribute('aria-label','Used '+item.en);c.onchange=()=>{if(c.checked)s.used[id]=true;else delete s.used[id];save();updateCount();r.classList.toggle('prep-done',c.checked)};label.append(c);r.classList.toggle('prep-done',c.checked)}label.append(txt);r.append(label);if(!classView)r.append(iconButton('remove','Remove target '+item.en,()=>{delete s.targets[id];delete s.used[id];save();render(false)}));p.append(r)}updateCount()}
 function classNotes(){const p=panel(''),s=sectionState(),heading=$('div',null,'prep-class-top');heading.append($('h2','📝 My preparation notes'),btn('Edit',()=>switchTab('prep'),'prep-secondary'));p.append(heading);let n=0;lesson.notes.forEach((v,i)=>{if(s.notes[i]?.trim()){const row=$('div',null,'prep-class-note');row.append($('strong',v.label),$('p',s.notes[i]));p.append(row);n++}});if(!n)p.append($('p','Your preparation notes will appear here.','prep-muted'))}
 function renderHeader(){top.replaceChildren();const row=$('div',null,'prep-headrow'),brand=btn('',()=>dialog.close(),'prep-back');brand.append($('span','←','prep-back-arrow'),$('strong','reps.','prep-wordmark'),$('small','Speaking Club','prep-brand'));brand.setAttribute('aria-label','Back to Lesson Files');const bank=btn('',()=>switchTab(tab==='saved'?'lesson':'saved'),'prep-bank-button');bank.append(icon('bookmark'),document.createTextNode('My Expressions'));bank.setAttribute('aria-current',tab==='saved'?'page':'false');row.append(brand,bank);top.append(row);
  if(usable.length>1){const label=$('label','Week','prep-week'),select=$('select');for(const p of usable){const o=$('option',p.start+' – '+p.end);o.value=p.id;o.selected=p.id===pack.id;select.append(o)}select.onchange=()=>{pack=usable.find(p=>p.id===select.value);switchLesson(pack.prep.lessons[0])};label.append(select);top.append(label)}
  if(tab!=='saved'){const days=$('nav',null,'prep-days');days.setAttribute('aria-label','Select lesson day');for(const l of pack.prep.lessons){const b=btn(dateLabel(l.date),()=>switchLesson(l),'prep-day');b.setAttribute('aria-pressed',String(l.date===lesson.date));days.append(b)}top.append(days)}
 }
 function jumpTo(i){if(tab!=='lesson'){switchTab('lesson')}requestAnimationFrame(()=>{body.querySelector('[data-section="'+i+'"]')?.scrollIntoView({block:'start',behavior:'smooth'})})}
 function renderReader(){const sidebar=$('aside',null,'prep-sidebar'),nav=$('nav',null,'prep-sidebar-nav');sidebar.append($('div','LESSON CONTENTS','prep-sidebar-heading'));nav.setAttribute('aria-label','Lesson contents');lesson.sections.forEach((s,i)=>nav.append(btn(s.title,()=>jumpTo(i),'prep-sidebar-link')));sidebar.append(nav);body.append(sidebar);const hero=$('header',null,'prep-hero'),dateText=new Intl.DateTimeFormat('en',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(lesson.date+'T12:00:00Z')).toUpperCase();hero.append($('div',dateText,'prep-date'),$('h1',lesson.title),$('p',lesson.ko,'prep-hero-ko'));body.append(hero);
  const reader=$('div',null,'prep-reader'),tabs=$('nav',null,'prep-tabs');tabs.setAttribute('aria-label','Lesson modes');tabs.setAttribute('role','tablist');for(const [id,label] of [['lesson','Lesson'],['prep','Prep'],['class','Class'],['patterns','Patterns']]){const b=btn(label,()=>switchTab(id),'prep-tab');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(tab===id));tabs.append(b)}reader.append(tabs);
  const tools=$('div',null,'prep-tools'),sizes=$('div',null,'prep-text-size'),out=$('output',state.size+'%');const less=btn('A−',()=>resize(-15),'prep-size-button'),more=btn('A+',()=>resize(15),'prep-size-button');less.setAttribute('aria-label','Decrease text size');more.setAttribute('aria-label','Increase text size');function resize(delta){state.size=Math.min(145,Math.max(85,state.size+delta));out.textContent=state.size+'%';less.disabled=state.size<=85;more.disabled=state.size>=145;save();applyPreferences()}less.disabled=state.size<=85;more.disabled=state.size>=145;sizes.append(less,out,more);tools.append(sizes);
  const translation=btn(state.hideKo?'Show Korean':'Hide Korean',()=>{state.hideKo=!state.hideKo;save();applyPreferences();translation.textContent=state.hideKo?'Show Korean':'Hide Korean';translation.setAttribute('aria-pressed',String(state.hideKo))},'prep-translation-toggle');translation.setAttribute('aria-pressed',String(state.hideKo));translation.title='Show or hide Korean example sentence translations only';tools.append(translation);
  if(tab==='lesson'){const jump=$('select');jump.setAttribute('aria-label','Jump to section');const first=$('option','Jump to section');first.value='';jump.append(first);lesson.sections.forEach((s,i)=>{const o=$('option',s.title);o.value=String(i);jump.append(o)});jump.onchange=()=>{if(jump.value!=='')jumpTo(jump.value)};tools.append(jump)}reader.append(tools);body.append(reader);
 }
 function applyPreferences(){dialog.style.setProperty('--prep-size',(17*state.size/100)+'px');dialog.classList.toggle('prep-hide-ko',state.hideKo)}
 function drawSaved(){const list=body.querySelector('.prep-bank-list');if(!list)return;list.replaceChildren();const items=Object.values(state.saved).filter(x=>normalize(x.en+' '+x.ko).includes(normalize(search)));if(!items.length)list.append($('p',search?'No matching expressions.':'Your saved expressions will appear here. Bookmark a pattern in the Patterns tab to get started.','prep-muted'));for(const item of items)list.append(patternRow(item,'bank'))}
 function render(reset){const before=body.scrollTop;renderHeader();body.replaceChildren();body.classList.toggle('prep-bank-active',tab==='saved');applyPreferences();
  if(tab==='saved'){view=$('div',null,'prep-bank-page');view.append($('h1','My Expressions'),$('p','Review your saved expressions.','prep-muted'));const input=$('input');input.type='search';input.placeholder='Search expressions…';input.setAttribute('aria-label','Search saved expressions');input.value=search;view.append(input,$('div',null,'prep-bank-list'));body.append(view);input.oninput=()=>{search=input.value;drawSaved()};drawSaved()}
  else{renderReader();view=$('div',null,'prep-view');body.append(view);
   if(tab==='lesson'){
    const guide=$('div',null,'prep-selection-guide'),targetB=btn('',()=>switchTab('prep'),'prep-secondary');targetB.append(document.createTextNode('My targets '),$('span','','prep-guide-count'),document.createTextNode(' →'));guide.append(legend('target','Tap to use in class'),targetB);view.append(guide);
    lesson.sections.forEach((s,i)=>{const p=panel(s.title);p.dataset.section=i;for(const b of s.blocks){if(b.kind==='p'){p.append(richParagraph(b));continue}let table=$('div',null,'prep-vocab');for(const row of b.rows){const v=Object.values(row);if(v.length===2&&v[0]&&v[1]&&!koText(v[0])&&koText(v[1])&&!/^(Category|Experience|❌)/.test(v[0]))table.append(patternRow(entry(v[0],v[1]),'vocab'));else if(v.some(Boolean)){const r=$('div',null,'prep-table-row');for(const cell of v.filter(Boolean))r.append($('p',cell,koText(cell)?'prep-ko':null));table.append(r)}}if(table.children.length)p.append(table)}});
   }else if(tab==='prep'){
    mission();const p=panel('📝 Get Ready'),s=sectionState();p.append($('p','완성된 문장을 쓰기보다는 대화할 때 활용할 수 있도록 간단한 키워드만 적어 보세요!','prep-mission-copy'));lesson.notes.forEach((v,i)=>{const label=$('label',v.label,'prep-note-label'),hint=$('small',v.hint,'prep-mission-copy'),a=$('textarea');a.rows=3;a.maxLength=3000;a.value=s.notes[i]||'';a.placeholder='Add your own keywords…';a.oninput=()=>{s.notes[i]=a.value;save()};label.append(hint,a);p.append(label)});targets(false);
   }else if(tab==='class'){
    mission(true);classNotes();targets(true);const p=panel('💬 Keep the conversation going');const ul=$('ul');lesson.followUps.forEach(x=>ul.append($('li',x)));p.append(ul);if(lesson.questionBank?.length){const q=panel('Question bank');lesson.questionBank.forEach(x=>q.append($('p',x)))}view.append(btn('Key patterns →',()=>switchTab('patterns'),'prep-secondary'));
   }else if(tab==='patterns'){
    const p=panel('💛 Key Patterns'),guide=$('div',null,'prep-selection-guide prep-compact');guide.append(legend('bookmark','Save'),legend('target','Use in class'));p.append(guide);for(const g of lesson.patterns){p.append($('h3',g.title));for(const item of g.items)p.append(patternRow(entry(item.en,item.ko,item.star),'pattern'))}
   }
  }
  updateCount();body.scrollTop=reset?0:before
 }
 try{render(true);dialog.showModal()}catch(e){dialog.remove();document.body.style.overflow=oldOverflow;activeDialog=null;throw e}
}
