// Interactive preparation runs inside the authenticated Lesson Files page.
// Lesson documents are supplied by the protected Firestore pack; no public lesson JSON.
const $=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e};
const btn=(label,fn,cls)=>{const b=$('button',label,cls);b.type='button';b.onclick=fn;return b};
const koText=s=>/[가-힣]/.test(s);
const normalize=s=>String(s).normalize('NFKC').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().toLowerCase();
const dateLabel=d=>new Intl.DateTimeFormat('en',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const keyOf=(date,en)=>date+'|'+normalize(en);
export function validatePrep(data,track,start,end,lessons){
 if(!data||data.schema!==1||data.track!==track||data.start!==start||data.end!==end||!Array.isArray(data.lessons)||data.lessons.length!==lessons.length)throw Error('Interactive Prep file does not match this pack or class.');
 const dates=new Set();const text=s=>typeof s==='string'&&s.trim().length>0;const texts=a=>Array.isArray(a)&&a.every(text);
 for(const l of data.lessons){
  const match=lessons.find(x=>x.date===l.date&&x.en===l.title&&x.ko===l.ko);
  if(!match||dates.has(l.date)||!text(l.missionTitle)||!texts(l.mission)||!l.mission.length||!Number.isInteger(l.fullPage)||l.fullPage<1||!Array.isArray(l.sections)||!l.sections.length||!Array.isArray(l.patterns)||!l.patterns.length||!texts(l.followUps)||!Array.isArray(l.notes))throw Error('Invalid interactive lesson: '+l.date);
  dates.add(l.date);
  for(const s of l.sections){if(!text(s.title)||!Array.isArray(s.blocks))throw Error('Invalid lesson section');for(const b of s.blocks){if(b.kind==='p'&&!text(b.text)||b.kind==='table'&&(!Array.isArray(b.rows)||b.rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)||Object.values(r).some(v=>typeof v!=='string')))||!['p','table'].includes(b.kind))throw Error('Invalid lesson block');}}
  for(const g of l.patterns)if(!text(g.title)||!Array.isArray(g.items)||g.items.some(i=>!text(i.en)||!text(i.ko)))throw Error('Invalid key patterns');
  if(l.notes.some(n=>!text(n.label)||!text(n.hint))||l.questionBank&&!texts(l.questionBank))throw Error('Invalid preparation prompts');
 }
 if(new TextEncoder().encode(JSON.stringify(data)).length>700000)throw Error('Prep file too large (limit 700 KB).');
 return data;
}
let activeDialog=null;
export function closePrep(){activeDialog?.close()}
export function prepAvailable(pack){return pack?.prep?.schema===1&&Array.isArray(pack.prep.lessons)&&pack.prep.lessons.length>0}
export function openPrep({packs,packId,date,uid,track}){
 if(!uid)return;const usable=packs.filter(prepAvailable).sort((a,b)=>a.start.localeCompare(b.start));if(!usable.length)return;
 closePrep();let pack=usable.find(p=>p.id===packId)||usable.at(-1),lesson=pack.prep.lessons.find(x=>x.date===date)||pack.prep.lessons[0],tab='lesson',search='';
 const storeKey='reps-prep-v1:'+track+':'+uid;let state={saved:{},byDate:{},size:100,hideKo:false};try{const v=JSON.parse(localStorage.getItem(storeKey)||'null');if(v&&typeof v==='object')state={...state,...v}}catch(e){}
 const sectionState=()=>state.byDate[lesson.date]??=( {notes:{},targets:{},used:{}} );
 const dialog=$('dialog',null,'prep-dialog');activeDialog=dialog;const shell=$('div',null,'prep-shell'),top=$('header',null,'prep-top'),body=$('main',null,'prep-content'),notice=$('p','Notes and selections are saved on this device.','prep-notice');
 dialog.append(shell);shell.append(top,body,notice);document.body.append(dialog);document.body.style.overflow='hidden';
 dialog.addEventListener('close',()=>{dialog.remove();if(activeDialog===dialog)activeDialog=null;document.body.style.overflow=''});
 function save(){try{localStorage.setItem(storeKey,JSON.stringify(state));notice.textContent='Saved on this device.'}catch(e){notice.textContent='Device storage unavailable. Changes may be lost.'}}
 function switchTab(value){tab=value;render(true)}
 function switchLesson(l){lesson=l;search='';render(true)}
 function entry(en,ko,star=false){return {date:lesson.date,title:lesson.title,en,ko,star}}
 function patternRow(item,{target=true,used=false}={}){const id=keyOf(item.date,item.en),s=sectionState(),r=$('div',null,'prep-expression'),txt=$('div',null,'prep-expression-copy');txt.append($('strong',(item.star?'★ ':'')+item.en),$('p',item.ko,'prep-ko'));r.append(txt);
  const actions=$('div',null,'prep-actions');const saveB=btn(state.saved[id]?'✓ Saved':'Save',()=>{if(state.saved[id])delete state.saved[id];else state.saved[id]=item;save();if(tab==='saved')render(false);else{saveB.textContent=state.saved[id]?'✓ Saved':'Save';saveB.setAttribute('aria-pressed',String(!!state.saved[id]))}},'prep-action');saveB.setAttribute('aria-pressed',String(!!state.saved[id]));actions.append(saveB);
  if(target){const t=btn(s.targets[id]?'✓ Target':'Target',()=>{if(s.targets[id]){delete s.targets[id];delete s.used[id]}else s.targets[id]=item;save();if(tab==='prep'||tab==='class')render(false);else{t.textContent=s.targets[id]?'✓ Target':'Target';t.setAttribute('aria-pressed',String(!!s.targets[id]));updateCount()}},'prep-action');t.setAttribute('aria-pressed',String(!!s.targets[id]));actions.append(t)}
  if(used){const label=$('label',null,'prep-used'),c=$('input');c.type='checkbox';c.checked=!!s.used[id];c.onchange=()=>{if(c.checked)s.used[id]=true;else delete s.used[id];save();updateCount();r.classList.toggle('prep-done',c.checked)};label.append(c,document.createTextNode('Used'));actions.append(label);r.classList.toggle('prep-done',c.checked)}
  r.append(actions);return r;
 }
 const panel=title=>{const e=$('section',null,'prep-panel');e.append($('h2',title));body.append(e);return e};
 function mission(){const p=panel('Speaking Mission');p.append($('h3',lesson.missionTitle));lesson.mission.forEach(t=>p.append($('p',t,'prep-ko')));return p}
 function updateCount(){const s=sectionState(),c=top.querySelector('.prep-count');if(c)c.textContent=Object.keys(s.used).length+' / '+Object.keys(s.targets).length+' used';const k=body.querySelector('.prep-target-meter');if(k)k.textContent=Object.keys(s.used).length+' / '+Object.keys(s.targets).length+' used'}
 function targets(classView){const p=panel('My speaking targets'),s=sectionState();p.append($('small','','prep-target-meter'));const a=Object.values(s.targets);if(!a.length)p.append($('p','Choose Target on an expression in Lesson or Patterns.','prep-muted'));else for(const item of a)p.append(patternRow(item,{used:classView}));p.append(btn('Browse key patterns',()=>switchTab('patterns'),'prep-secondary'));updateCount();}
 function classNotes(){const p=panel('My preparation notes'),s=sectionState();let n=0;lesson.notes.forEach((v,i)=>{if(s.notes[i]?.trim()){p.append($('h3',v.label),$('p',s.notes[i],'prep-note-answer'));n++}});if(!n)p.append($('p','No notes yet. Add some keywords in Prep.','prep-muted'));p.append(btn('Edit notes',()=>switchTab('prep'),'prep-secondary'));}
 function renderHeader(){top.replaceChildren();const row=$('div',null,'prep-headrow');row.append(btn('← Lesson Files',()=>dialog.close(),'prep-back'),$('span','Interactive Lesson Prep','prep-brand'));top.append(row);
  if(usable.length>1){const label=$('label','Week','prep-week'),select=$('select');for(const p of usable){const o=$('option',p.start+' – '+p.end);o.value=p.id;o.selected=p.id===pack.id;select.append(o)}select.onchange=()=>{pack=usable.find(p=>p.id===select.value);switchLesson(pack.prep.lessons[0])};label.append(select);top.append(label)}
  const days=$('nav',null,'prep-days');days.setAttribute('aria-label','Select lesson day');for(const l of pack.prep.lessons){const b=btn(dateLabel(l.date),()=>switchLesson(l),'prep-day');b.setAttribute('aria-pressed',String(l.date===lesson.date));days.append(b)}top.append(days);
  const title=$('div',null,'prep-hero');title.append($('h1',lesson.title),$('p',lesson.ko,'prep-ko'));top.append(title);
  const tabs=$('nav',null,'prep-tabs');tabs.setAttribute('aria-label','Lesson modes');for(const [id,label] of [['lesson','Lesson'],['prep','Prep'],['class','Class'],['patterns','Patterns'],['saved','Saved']]){const b=btn(label,()=>switchTab(id),'prep-tab');b.setAttribute('aria-current',tab===id?'page':'false');tabs.append(b)}top.append(tabs);
  const tools=$('div',null,'prep-tools');tools.append(btn('A−',()=>{state.size=Math.max(85,state.size-10);save();applyPreferences()},'prep-secondary'),btn('A+',()=>{state.size=Math.min(145,state.size+10);save();applyPreferences()},'prep-secondary'));const translation=btn(state.hideKo?'Show Korean':'Hide Korean',()=>{state.hideKo=!state.hideKo;save();applyPreferences();translation.textContent=state.hideKo?'Show Korean':'Hide Korean'},'prep-secondary');tools.append(translation,$('small','','prep-count'));top.append(tools);
 }
 function applyPreferences(){dialog.style.setProperty('--prep-size',(17*state.size/100)+'px');dialog.classList.toggle('prep-hide-ko',state.hideKo)}
 function render(reset){renderHeader();body.replaceChildren();applyPreferences();
  if(tab==='lesson'){
   const guide=panel('Read & choose your targets');guide.append($('p','문장을 읽고 수업에서 써보고 싶은 표현은 Target, 나중에 복습할 표현은 Save를 눌러 보세요.','prep-ko'));guide.append(btn('My targets →',()=>switchTab('prep'),'prep-secondary'));
   const jump=$('select');jump.setAttribute('aria-label','Jump to lesson section');jump.append($('option','Jump to section…'));lesson.sections.forEach((s,i)=>{const o=$('option',s.title);o.value=String(i);jump.append(o)});jump.onchange=()=>body.querySelector('[data-section="'+jump.value+'"]')?.scrollIntoView({block:'start'});guide.append(jump);
   lesson.sections.forEach((s,i)=>{const p=panel(s.title);p.dataset.section=i;for(const b of s.blocks){if(b.kind==='p'){p.append($('p',b.text,koText(b.text)?'prep-ko':null));continue}for(const row of b.rows){const v=Object.values(row);if(v.length===2&&v[0]&&v[1]&&!koText(v[0])&&koText(v[1])&&!/^(Category|Experience|❌)/.test(v[0]))p.append(patternRow(entry(v[0],v[1])));else if(v.some(Boolean)){const r=$('div',null,'prep-table-row');for(const cell of v.filter(Boolean))r.append($('p',cell,koText(cell)?'prep-ko':null));p.append(r)}}}});
  }else if(tab==='prep'){
   mission();const p=panel('My preparation notes'),s=sectionState();p.append($('p','완성된 문장보다는 간단한 키워드를 메모해 보세요.','prep-ko'));lesson.notes.forEach((v,i)=>{const label=$('label',v.label,'prep-note-label'),hint=$('small',v.hint,'prep-ko'),a=$('textarea');a.rows=3;a.maxLength=3000;a.value=s.notes[i]||'';a.placeholder='Keywords / notes…';a.oninput=()=>{s.notes[i]=a.value;save()};label.append(hint,a);p.append(label)});targets(false);
  }else if(tab==='class'){
   mission();classNotes();targets(true);const p=panel('Keep the conversation going');const ul=$('ul');lesson.followUps.forEach(x=>ul.append($('li',x)));p.append(ul);if(lesson.questionBank?.length){const q=panel('Question bank');lesson.questionBank.forEach(x=>q.append($('p',x)));}
  }else if(tab==='patterns'){
   const p=panel('Key Patterns');p.append($('p','Save your favorites or add them to your speaking targets.','prep-muted'));for(const g of lesson.patterns){p.append($('h3',g.title));for(const item of g.items)p.append(patternRow(entry(item.en,item.ko,item.star)));}
  }else{
   const p=panel('My saved expressions'),input=$('input');input.type='search';input.placeholder='Search English or Korean…';input.setAttribute('aria-label','Search saved expressions');input.value=search;p.append(input);const list=$('div');p.append(list);function draw(){list.replaceChildren();const items=Object.values(state.saved).filter(x=>normalize(x.en+' '+x.ko).includes(normalize(search)));if(!items.length)list.append($('p',search?'No matching expressions.':'No saved expressions yet.','prep-muted'));for(const item of items){const row=patternRow(item,{target:item.date===lesson.date});row.prepend($('small',item.title,'prep-source'));list.append(row)}}input.oninput=()=>{search=input.value;draw()};draw();
  }
  updateCount();if(reset)body.scrollTop=0;
 }
 try{render(true);dialog.showModal()}catch(e){dialog.remove();document.body.style.overflow='';activeDialog=null;throw e}
}
