'use strict';
export function mountCollection(DATA,{month,track,uid}){
const date=new Date(month+'-01T00:00:00Z'),monthName=new Intl.DateTimeFormat('en',{month:'long',timeZone:'UTC'}).format(date),monthShort=monthName.slice(0,3).toUpperCase(),monthNumber=Number(month.slice(5)),year=month.slice(0,4);
DATA.aliases=Object.assign(Object.create(null),DATA.aliases);
const L=DATA.lessons,B=DATA.bank,E=DATA.examples,S=DATA.situations;
const byDay=new Map(L.map(x=>[x.day,x])),byId=new Map(B.map(x=>[x.id,x]));
const $=s=>document.querySelector(s),view=$('#view'),storageKey='reps-monthly-v1:'+track+':'+uid+':'+month;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize=s=>String(s??'').toLowerCase().replace(/[^a-z0-9가-힣]/g,'');
const ICONS={
 talk:'<path d="M4 4h16a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 17H10l-5.5 4v-4H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 4zM7 10h10m-10 3h6"/>',
 home:'<path d="M3.6 10.2 12 3.5l8.4 6.7v9.2a1.5 1.5 0 0 1-1.5 1.5h-4.4v-6.7h-5v6.7H5.1a1.5 1.5 0 0 1-1.5-1.5z"/>',
 book:'<path d="M12 5.7c-2.8-2-5.9-2.1-9-1v14c3.1-1.1 6.2-1 9 1 2.8-2 5.9-2.1 9-1v-14c-3.1-1.1-6.2-1-9 1zM12 5.7v14"/>',
 search:'<circle cx="10.7" cy="10.7" r="6.7"/><path d="m15.5 15.5 5 5"/>',
 bookmark:'<path d="M6.5 4h11A1.5 1.5 0 0 1 19 5.5v15L12 16l-7 4.5v-15A1.5 1.5 0 0 1 6.5 4z"/>',
 practice:'<rect x="6" y="6" width="14" height="14" rx="2"/><path d="M3.7 16.5V5.7a2 2 0 0 1 2-2h10.8M10 13l2 2 4-4"/>',
 right:'<path d="M4.5 12H19m-5.7-5.7L19 12l-5.7 5.7"/>',
 left:'<path d="M19.5 12H5m5.7-5.7L5 12l5.7 5.7"/>',
 chevron:'<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
 check:'<path d="m5 12.5 4.5 4.5L19 7.5"/>',
 completed:'<circle cx="12" cy="12" r="9"/><path d="m8 12 2.7 2.7 5.3-5.3"/>',
 offline:'<path d="M7 3.8h7l4 4v11a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 7 3.8zM14 4v4h4M8.5 13.4l2.3 2.4 4.6-4.7"/>',
 retry:'<path d="M4.5 6.5v5h5M4.8 11.4A7.8 7.8 0 1 1 7 17.8"/>',
 close:'<path d="m6.5 6.5 11 11m0-11-11 11"/>',
 eye:'<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5-9.5-6.5-9.5-6.5z"/><circle cx="12" cy="12" r="2.5"/>',
};
function uiIcon(name){return '<svg class="ui-icon ui-icon-'+name+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">'+(ICONS[name]||'')+'</svg>'}
function completionLabel(done){return uiIcon(done?'completed':'check')+'<span>'+(done?'복습 완료 · 취소':'복습 완료로 표시')+'</span>'}


let persistent=true,saved={favorites:[],completed:[],last:null,lastTab:'review',practice:0,correct:0,checks:{},difficult:[]};
try{Object.assign(saved,JSON.parse(localStorage.getItem(storageKey)||'{}'));localStorage.setItem(storageKey,JSON.stringify(saved))}catch(e){persistent=false;$('#storage-note').style.display='block'}
saved.favorites=Array.isArray(saved.favorites)?saved.favorites.filter(i=>byId.has(i)):[];saved.completed=Array.isArray(saved.completed)?saved.completed.filter(d=>byDay.has(d)):[];
saved.lastTab=['review','full','mission'].includes(saved.lastTab)?saved.lastTab:'review';saved.checks=saved.checks&&typeof saved.checks==='object'?saved.checks:{};saved.difficult=Array.isArray(saved.difficult)?saved.difficult:[];saved.practice=Number(saved.practice)||0;saved.correct=Number(saved.correct)||0;
let current='collection',activeDay=null,activeTab='review',recall=false,quickRevealed=new Set(),collectionQuery='',bankQuery='',bankScope='all',bankKind='all',bankPage=0,openWeeks=new Set([byDay.get(saved.last)?.week||1]),practiceMode='recall',practiceScope='all',practiceCount=5,practiceContent='mixed',practiceDir='ko',quiz=null,mission=null,toastTimer;
const navItems=[['collection','book','컬렉션','Collection'],['bank','search','표현','Expressions'],['practice','practice','연습','Practice'],['favorites','bookmark','저장','Saved']];
function save(){if(persistent)try{localStorage.setItem(storageKey,JSON.stringify(saved))}catch(e){persistent=false;$('#storage-note').style.display='block'}}
function notify(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,1700)}
function iconNav(){return navItems.map(([id,icon,ko,en])=>{const active=current===id||(current==='lesson'&&id==='collection');return '<button class="navbutton '+(active?'active':'')+'" data-nav="'+id+'" aria-label="'+en+'"'+(active?' aria-current="page"':'')+'><span class="navicon">'+uiIcon(icon)+'</span><span class="navlabel">'+ko+'</span></button>'}).join('')}
function heading(title,ko,extra=''){return '<div class="pagehead"><div><h1 class="serif">'+esc(title)+'</h1><p>'+esc(ko)+'</p></div>'+extra+'</div>'}
function routeHash(page,opts={}){return page==='lesson'?'#lesson/'+opts.day+'/'+(opts.tab||'review'):'#'+page}
function navigate(page,opts={}){
 if(page==='lesson'&&!byDay.has(Number(opts.day)))page='collection';
 if(page==='lesson'){activeDay=Number(opts.day);activeTab=['review','full','mission'].includes(opts.tab)?opts.tab:'review';saved.last=activeDay;saved.lastTab=activeTab;openWeeks.add(byDay.get(activeDay).week);quickRevealed.clear();save()}
 if(page==='bank'||page==='favorites'){if(current!==page){bankQuery='';bankScope='all';bankKind='all';bankPage=0}}
 if(page==='practice'&&!opts.keep){quiz=null;mission=null}
 current=page;const hash=routeHash(page,{day:activeDay,tab:activeTab});
 if(!opts.fromHistory&&typeof window.location!=='undefined'&&window.location.hash!==hash){try{if(opts.replace)history.replaceState(null,'',hash);else history.pushState(null,'',hash)}catch{window.location.hash=hash}}
 render();if(!opts.noScroll){window.scrollTo({top:0,behavior:'instant'});view.focus({preventScroll:true})}
}
function fromHash(){let hash=(window.location?.hash||'').slice(1);let m=hash.match(/^lesson\/(\d+)\/(review|full|mission)$/);if(m){navigate('lesson',{day:Number(m[1]),tab:m[2],fromHistory:true});return}if(DATA.aliases[hash]){let [day,tab]=DATA.aliases[hash];navigate('lesson',{day,tab,fromHistory:true});return}navigate(navItems.some(x=>x[0]===hash)?hash:'collection',{fromHistory:true,keep:hash==='practice'})}
function highlight(s,q){s=String(s??'');q=String(q??'').trim();if(!q)return esc(s);const i=s.toLowerCase().indexOf(q.toLowerCase());if(i<0)return esc(s);return esc(s.slice(0,i))+'<mark>'+esc(s.slice(i,i+q.length))+'</mark>'+esc(s.slice(i+q.length))}
function lessonCard(l){let done=saved.completed.includes(l.day);return '<button class="lesson-card" data-lesson="'+l.day+'"><span class="lesson-date-block week-'+l.week+'"><span class="date-tile"><b>'+l.day+'</b><span>'+monthShort+'</span></span></span><span class="meta"><strong>'+highlight(l.title,collectionQuery)+'</strong><small>'+highlight(l.ko,collectionQuery)+'</small></span><span class="'+(done?'done':'arrow')+'" aria-label="'+(done?'Reviewed':'Open lesson')+'">'+uiIcon(done?'completed':'chevron')+'</span></button>'}
function filteredLessons(){let q=collectionQuery.trim().toLowerCase();return L.filter(l=>(l.title+' '+l.ko+' '+l.day+' 12월 '+l.day+'일 '+l.missionTitle).toLowerCase().includes(q))}
function lessonGroups(){let matches=filteredLessons();return [...new Set(L.map(l=>l.week))].sort((a,b)=>a-b).map(w=>{let list=matches.filter(l=>l.week===w);if(!list.length)return '';let n=list.filter(x=>saved.completed.includes(x.day)).length;return '<details class="week-block" data-week="'+w+'" '+(collectionQuery.trim()||openWeeks.has(w)?'open':'')+'><summary><span><b>Week '+w+'</b><small>'+list[0].day+'–'+list.at(-1).day+' '+monthName+'</small></span><span class="week-count">'+(n?n+' / ':'')+list.length+' lessons</span><span class="week-chevron">'+uiIcon('chevron')+'</span></summary><div class="lesson-grid">'+list.map(lessonCard).join('')+'</div></details>'}).join('')||'<div class="empty">검색 결과가 없습니다.</div>'}
function collection(){const n=saved.completed.length,last=byDay.get(saved.last);return '<section class="collection-cover"><div class="collection-title"><span class="eyebrow">REPS SPEAKING CLUB</span><h1 class="serif">'+monthName+' '+year+'</h1><p>'+L.length+' lessons · Monthly Collection</p></div><div class="collection-continue"><div class="cover-progress"><span>나의 복습 기록</span><span>'+n+' / '+L.length+'</span></div><div class="progress" role="progressbar" aria-label="Reviewed lessons" aria-valuenow="'+n+'" aria-valuemax="'+L.length+'"><div style="width:'+n/L.length*100+'%"></div></div><button class="primary" data-lesson="'+(last?last.day:L[0].day)+'" data-tab="'+(last?saved.lastTab:'review')+'">'+(last?'이어서 복습하기':'첫 수업 열기')+' '+uiIcon('right')+'</button></div></section><section class="section collection-lessons"><div class="sectionhead"><div><h2>Lesson library</h2><p>원본 수업 · 핵심 표현 · 스피킹 미션</p></div></div><div class="searchbar">'+uiIcon('search')+'<input id="lessonSearch" class="field" placeholder="수업 제목 또는 날짜 검색" aria-label="Search lessons" value="'+esc(collectionQuery)+'"></div><div id="lessonResults">'+lessonGroups()+'</div></section><details class="weekly-maps panel"><summary>원본 주간 계획표 · Weekly lesson maps '+uiIcon('chevron')+'</summary>'+DATA.maps.map((m,i)=>'<details class="archive-entry"><summary>Week '+(i+1)+'</summary><div class="source map-source">'+m+'</div></details>').join('')+'</details><p class="notice">오프라인에서 사용할 수 있으며, 복습 기록은 지원되는 브라우저의 현재 기기에 저장됩니다.</p>'}
function bookmarkBtn(x){let fav=saved.favorites.includes(x.id);return '<button class="star '+(fav?'saved':'')+'" data-fav="'+esc(x.id)+'" aria-pressed="'+fav+'" aria-label="'+(fav?'Remove bookmark':'Save expression')+'">'+uiIcon('bookmark')+'</button>'}
function exprCard(x,ref=false){return '<div class="expression"><div><div class="en" lang="en">'+highlight(x.en,ref?bankQuery:'')+'</div><div class="ko">'+highlight(x.ko,ref?bankQuery:'')+'</div>'+(x.example?'<div class="ex">'+highlight(x.example,ref?bankQuery:'')+'</div>':'')+(ref?'<button class="source-ref" data-lesson="'+x.day+'" data-tab="full">'+monthNumber+'/'+x.day+' · '+esc(byDay.get(x.day).title)+'</button>':'')+'</div>'+bookmarkBtn(x)+'</div>'}
function quickCard(x){if(!recall)return exprCard(x);const open=quickRevealed.has(x.id);return '<div class="expression recall-expression"><button class="flip-card" data-reveal="'+esc(x.id)+'" aria-expanded="'+open+'"><span class="ko">'+esc(x.ko)+'</span>'+(open?'<span class="recall-answer en">'+esc(x.en)+'</span>':'<span class="muted flip-hint">'+uiIcon('eye')+' Tap to reveal</span>')+'</button>'+bookmarkBtn(x)+'</div>'}
function lessonReview(l){let items=l.review.map(x=>byId.get(x)).filter(Boolean);return '<div class="panel review-panel"><div class="sectionhead"><div><h2>Key expressions</h2><p>핵심 표현을 다시 내 것으로.</p></div><div class="seg" role="group" aria-label="Review mode"><button data-mode="read" class="'+(!recall?'active':'')+'" aria-pressed="'+(!recall)+'">Read</button><button data-mode="recall" class="'+(recall?'active':'')+'" aria-pressed="'+recall+'">Recall</button></div></div><div class="expression-list">'+items.map(quickCard).join('')+'</div></div><div class="panel mini-panel"><div><h2>Quick recall</h2><p class="muted">이 수업의 표현과 예문 5문제</p></div><button class="primary" data-quick="'+l.day+'">연습 시작 '+uiIcon('right')+'</button></div><div class="panel mini-panel"><div><h2>Original mission</h2><p>'+esc(l.missionTitle)+'</p></div><button class="secondary" data-tab="mission">미션 열기 '+uiIcon('right')+'</button></div>'}
function lessonView(){const l=byDay.get(activeDay),i=L.indexOf(l),done=saved.completed.includes(l.day);const prev=L[i-1],next=L[i+1];return '<div class="lesson-toolbar"><button class="quiet" data-nav="collection">'+uiIcon('left')+' Collection</button><div class="lesson-step"><button class="quiet icon-button" aria-label="Previous lesson" '+(prev?'data-lesson="'+prev.day+'" data-tab="'+activeTab+'"':'disabled')+'>'+uiIcon('left')+'</button><span>'+ (i+1)+' / '+L.length+'</span><button class="quiet icon-button" aria-label="Next lesson" '+(next?'data-lesson="'+next.day+'" data-tab="'+activeTab+'"':'disabled')+'>'+uiIcon('right')+'</button></div></div><div class="lesson-banner"><div class="lesson-banner-copy"><div class="eyebrow">'+monthName.toUpperCase()+' '+l.day+' · WEEK '+l.week+'</div><h1>'+esc(l.title)+'</h1><p class="ko">'+esc(l.ko)+'</p></div></div><div class="tabs" role="tablist" aria-label="Lesson sections">'+[['review','Quick Review','핵심 복습'],['full','Full Lesson','원본 수업'],['mission','Mission','말하기 미션']].map(([id,en,ko])=>'<button role="tab" aria-selected="'+(activeTab===id)+'" class="'+(activeTab===id?'active':'')+'" data-tab="'+id+'">'+en+'<span>'+ko+'</span></button>').join('')+'</div><div class="lesson-body">'+(activeTab==='review'?lessonReview(l):'<div id="sourceTools"></div><article class="source original-reading" id="originalReading">'+(activeTab==='full'?l.full:l.mission+(DATA.patternSections[l.day]||''))+'</article>')+'<div class="lesson-footer"><button class="'+(done?'secondary':'primary')+'" data-complete="'+l.day+'">'+completionLabel(done)+'</button>'+(next?'<button class="secondary" data-lesson="'+next.day+'" data-tab="'+activeTab+'">다음 수업 '+uiIcon('right')+'</button>':'<button class="secondary" data-nav="collection">컬렉션으로</button>')+'</div></div>'}
function enhanceSource(){
 const root=$('#originalReading');if(!root||!root.querySelectorAll||current!=='lesson'||activeTab==='review')return;
 const l=byDay.get(activeDay);let heads=[];
 // The full lesson has the original date/title as its first two headings. Leave the content intact, but omit those duplicate labels from section navigation.
 for(const h of root.querySelectorAll('h2,h3')){const text=h.textContent.trim();if(!text||text.startsWith('📅')||text.startsWith('📌')&&text.includes(l.title))continue;h.id='reading-section-'+heads.length;heads.push([h.id,text])}
 const tools=$('#sourceTools');
 if(heads.length&&tools)tools.innerHTML='<div class="reading-tools"><label for="sectionJump">바로 가기</label><select id="sectionJump" class="field"><option value="">Jump to section…</option>'+heads.map(([id,t])=>'<option value="'+id+'">'+esc(t)+'</option>').join('')+'</select></div>';
 const bank=B.filter(x=>x.day===l.day), lookup=new Map(bank.map(x=>[normalize(x.en),x]));
 if(activeTab==='full')for(const row of root.querySelectorAll('table tr')){
  let cells=row.querySelectorAll(':scope > th,:scope > td');if(cells.length<2||cells.length>3)continue;const x=lookup.get(normalize(cells[0].textContent.trim()));if(!x)continue;
  cells[0].classList.add('saveable-cell');const span=document.createElement('span');span.className='inline-bookmark';span.innerHTML=bookmarkBtn(x);cells[0].append(span)
 }
 if(activeTab==='full')for(const para of root.querySelectorAll('p:not(.pattern)')){
  if(para.closest('table'))continue;const raw=para.textContent.trim();if(!raw||raw.length>220)continue;
  const x=lookup.get(normalize(raw.split('→')[0].trim()));if(!x)continue;
  para.classList.add('saveable-paragraph');const span=document.createElement('span');span.className='inline-bookmark';span.innerHTML=bookmarkBtn(x);para.append(span)
 }

 // Convert original source checklist entries into persisted, shared checkboxes.
 for(const para of root.querySelectorAll('p.pattern')){
  let text=para.textContent.trim(),key=l.day+':'+normalize(text);
  const label=document.createElement('label');label.className='key-check';
  const input=document.createElement('input');input.type='checkbox';input.checked=!!saved.checks[key];input.dataset.patternKey=key;
  const span=document.createElement('span');span.textContent=text.replace(/^☐\s*/,'').trim();label.append(input,span);para.replaceChildren(label)
 }
}
function bankItems(){let arr=current==='favorites'?B.filter(x=>saved.favorites.includes(x.id)):B;let q=bankQuery.trim().toLowerCase();return arr.filter(x=>(bankScope==='all'||x.day===Number(bankScope))&&(bankKind!=='key'||x.relatedKey)&&(bankKind!=='difficult'||saved.difficult.includes(x.id))&&(x.en+' '+x.ko+' '+(x.example||'')).toLowerCase().includes(q))}
function bankResults(){let items=bankItems(),per=25,pages=Math.max(1,Math.ceil(items.length/per));bankPage=Math.min(Math.max(0,bankPage),pages-1);return '<p class="muted bank-count">'+items.length+' expressions</p><div class="expression-list">'+(items.length?items.slice(bankPage*per,(bankPage+1)*per).map(x=>exprCard(x,true)).join(''):'<div class="empty">'+(current==='favorites'&&!saved.favorites.length?'북마크 아이콘을 눌러 복습하고 싶은 표현을 저장해 보세요.':'검색 결과가 없습니다.')+'</div>')+'</div>'+(pages>1?'<div class="pagination"><button class="secondary" data-page="-1" '+(bankPage===0?'disabled':'')+'>'+uiIcon('left')+' 이전</button><span>'+ (bankPage+1)+' / '+pages+'</span><button class="secondary" data-page="1" '+(bankPage===pages-1?'disabled':'')+'>다음 '+uiIcon('right')+'</button></div>':'')}
function bankView(){let f=current==='favorites';return heading(f?'Saved expressions':'Expression Bank',f?'내가 저장한 표현':'영어나 한국어로 검색하세요.',f?'<button id="savedPractice" class="primary" data-practice-saved '+(!saved.favorites.length?'disabled':'')+'>연습하기</button>':'')+'<div class="filters compact-filters"><div class="searchbar">'+uiIcon('search')+'<input id="bankSearch" class="field" placeholder="영어 / 한국어 검색" aria-label="Search expressions" value="'+esc(bankQuery)+'"></div><select class="field" id="bankScope" aria-label="Filter by lesson"><option value="all">전체 수업</option>'+L.map(l=>'<option value="'+l.day+'" '+(bankScope===String(l.day)?'selected':'')+'>'+monthNumber+'/'+l.day+' · '+esc(l.title)+'</option>').join('')+'</select></div><div class="filter-pills">'+[['all','전체'],['key','핵심 표현'],['difficult','다시 복습할 표현']].map(([id,t])=>'<button class="pill '+(bankKind===id?'active':'')+'" data-bank-kind="'+id+'" aria-pressed="'+(bankKind===id)+'">'+t+'</button>').join('')+'</div><div id="bankResults">'+bankResults()+'</div>'}
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function poolFor(mode,scope,content){
 if(scope==='saved')content='expressions';if(scope==='difficult'&&mode==='recall')content='mixed';let arr;if(mode==='situations')arr=S;else if(content==='expressions')arr=B.filter(x=>x.relatedKey);else if(content==='examples')arr=E;else arr=[...B.filter(x=>x.relatedKey),...E.filter(x=>x.en.length<=160&&x.ko.length<=160)];
 if(scope==='saved')arr=B.filter(x=>saved.favorites.includes(x.id));else if(scope==='difficult')arr=(mode==='situations'?S:[...B,...E]).filter(x=>saved.difficult.includes(x.id));else if(scope!=='all')arr=arr.filter(x=>x.day===Number(scope));
 return arr
}
function startQuiz(mode=practiceMode,scope=practiceScope,count=practiceCount,content=practiceContent){
 const pool=poolFor(mode,scope,content);if(!pool.length){notify('이 조건에 맞는 연습 표현이 없습니다.');return}
 count=Math.min(count,pool.length);let cards=[],seen=new Set();
 if(scope==='all'){for(const day of shuffle(L.map(x=>x.day))){let a=pool.filter(x=>x.day===day);if(a.length&&cards.length<count){let x=shuffle(a)[0];cards.push(x);seen.add(x.id)}}}
 cards.push(...shuffle(pool.filter(x=>!seen.has(x.id))).slice(0,count-cards.length));quiz={mode,cards:shuffle(cards),index:0,revealed:false,known:0,again:[],done:false,dir:mode==='situations'?'ko':practiceDir};mission=null;navigate('practice',{keep:true})
}
function newMission(scope=practiceScope,except=null){let available=scope==='all'||scope==='saved'||scope==='difficult'?L:L.filter(x=>x.day===Number(scope));if(!available.length)available=L;let l=shuffle(available.filter(x=>x.day!==except))[0]||available[0];mission={day:l.day,targets:shuffle(l.review).slice(0,3)};quiz=null;navigate('practice',{keep:true})}
function practiceSetup(){const missionMode=practiceMode==='mission',situation=practiceMode==='situations';const options=[['all','전체 수업'],...(!missionMode?(situation?[['difficult','다시 복습할 상황']]:[['saved','저장한 표현'],['difficult','다시 복습할 표현']]):[]),...L.map(l=>[String(l.day),monthNumber+'/'+l.day+' · '+l.title])];let scope=options.some(([v])=>v===practiceScope)?practiceScope:'all';practiceScope=scope;return heading('Practice','오늘은 어떤 영어를 다시 말해 볼까요?')+'<div class="practice-modes" role="group" aria-label="Practice mode">'+[['recall','book','Recall','한국어를 보고 표현 떠올리기'],['situations','practice','What Would You Say?','짧은 상황에 영어로 반응하기'],['mission','mic','Mission Rewind','원래 미션 다시 말해 보기']].map(([id,ico,t,sub])=>'<button class="mode-card '+(practiceMode===id?'active':'')+'" data-practice-mode="'+id+'" aria-pressed="'+(practiceMode===id)+'"><span class="mode-icon">'+uiIcon(ico==='mic'?'talk':ico)+'</span><span><strong>'+t+'</strong><small>'+sub+'</small></span><span class="mode-select">'+(practiceMode===id?uiIcon('check'):'')+'</span></button>').join('')+'</div><div class="panel setup-panel"><label for="practiceScope">수업 선택</label><select class="field" id="practiceScope">'+options.map(([v,t])=>'<option value="'+v+'" '+(scope===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select>'+(missionMode?'':'<label>문제 수</label><div class="seg lengths">'+[5,10,20].map(n=>'<button class="'+(practiceCount===n?'active':'')+'" data-count="'+n+'" aria-pressed="'+(practiceCount===n)+'">'+n+'</button>').join('')+'</div>')+(!missionMode&&!situation&&scope!=='saved'&&scope!=='difficult'?'<label for="practiceContent">복습 내용</label><select id="practiceContent" class="field"><option value="mixed">표현과 예문 · Mixed</option><option value="expressions">핵심 표현 · Expressions</option><option value="examples">예문 · Sentences</option></select>':'')+(!missionMode&&!situation?'<label>연습 방향</label><div class="seg lengths"><button class="'+(practiceDir==='ko'?'active':'')+'" data-dir="ko">한국어 → 영어</button><button class="'+(practiceDir==='en'?'active':'')+'" data-dir="en">영어 → 한국어</button></div>':'')+'<button class="primary full-width" data-start-practice>연습 시작 '+uiIcon('right')+'</button></div>'}
function quizView(){let q=quiz;if(q.done)return heading('Review complete','오늘도 한 걸음 더 가까워졌어요.')+'<div class="quiz"><div class="quiz-card"><span class="badge">SESSION COMPLETE</span><h1 class="serif score">'+q.known+' / '+q.cards.length+'</h1><p>기억한 표현 · '+q.again.length+'개 다시 복습할 표현</p>'+(q.again.length?'<button class="primary" data-action="retry">'+uiIcon('retry')+' 어려웠던 표현 다시 연습하기</button>':'')+'<button class="secondary" data-action="restart">다른 연습 선택</button></div></div>';
 let x=q.cards[q.index],situ=q.mode==='situations',prompt=q.dir==='ko'?x.ko:x.en,ans=q.dir==='ko'?x.en:x.ko;
 return '<div class="quiz"><div class="sectionhead"><div><h2>'+(situ?'What Would You Say?':'Recall practice')+'</h2><p>소리 내어 말해 보세요.</p></div><button class="quiet" data-action="restart">'+uiIcon('close')+' 종료</button></div><div class="quiz-meta"><span>'+(q.index+1)+' / '+q.cards.length+'</span><div class="progress"><div style="width:'+q.index/q.cards.length*100+'%"></div></div><span>'+q.known+' remembered</span></div><div class="quiz-card"><span class="eyebrow">'+(situ?'RESPOND IN ENGLISH':q.dir==='ko'?'SAY IT IN ENGLISH':'SAY IT IN KOREAN')+'</span><div class="prompt">'+esc(prompt.replace(/^[✅❌]\s*/,''))+'</div>'+(situ?'<p class="muted">Use: '+esc(x.cue)+'</p>':'')+(q.revealed?'<div class="answer">'+(situ?'<small>Sample answer · 예시 답변</small>':'')+esc(ans)+'</div><button class="source-ref" data-lesson="'+x.day+'" data-tab="full">'+monthNumber+'/'+x.day+' · '+esc(byDay.get(x.day).title)+'</button>'+(byId.has(x.id)?'<div class="quiz-save">'+bookmarkBtn(x)+'</div>':''):'<button class="primary" data-action="reveal">'+uiIcon('eye')+' 정답 확인하기</button>')+'</div>'+(q.revealed?'<div class="quiz-controls"><button class="secondary" data-action="again">'+uiIcon('retry')+' 다시 복습할래요</button><button class="primary" data-action="known">기억했어요 '+uiIcon('check')+'</button></div><p class="muted self-grade">뜻이 자연스럽게 전달되었다면 다른 표현도 정답일 수 있어요.</p>':'')+'</div>'
}
function missionView(){let l=byDay.get(mission.day),items=mission.targets.map(i=>byId.get(i));return heading('Mission Rewind','원래 수업 미션을 다시 떠올려 보세요.')+'<div class="quiz"><div class="panel"><span class="eyebrow">'+monthName.toUpperCase()+' '+l.day+'</span><h2>'+esc(l.missionTitle)+'</h2><p class="muted">'+esc(l.ko)+'</p><article class="source mission-practice">'+l.mission+'</article></div><div class="panel"><h2>Try these expressions</h2><p class="muted">아래 표현을 활용해서 소리 내어 말해 보세요.</p><div class="expression-list">'+items.map(x=>exprCard(x)).join('')+'</div></div><div class="quiz-controls"><button class="secondary" data-lesson="'+l.day+'" data-tab="mission">원본 미션 및 체크리스트</button><button class="primary" data-action="next-mission">다른 미션 '+uiIcon('right')+'</button></div><button class="quiet" data-action="restart">연습 선택으로 돌아가기</button></div>'}
function render(){let markup=current==='collection'?collection():current==='lesson'?lessonView():current==='bank'||current==='favorites'?bankView():quiz?quizView():mission?missionView():practiceSetup();view.innerHTML=markup;$('#desktopNav').innerHTML=iconNav();$('#mobileNav').innerHTML=iconNav();if(current==='lesson')enhanceSource();if(current==='practice'&&!quiz&&!mission&&$('#practiceContent'))$('#practiceContent').value=practiceContent}
function refreshFavorites(id){const f=saved.favorites.includes(id);if(current==='favorites'){$('#bankResults').innerHTML=bankResults();const btn=$('#savedPractice');if(btn)btn.disabled=!saved.favorites.length}else if(document.querySelectorAll){for(const b of document.querySelectorAll('[data-fav]'))if(b.dataset.fav===id){b.classList.toggle('saved',f);b.setAttribute('aria-pressed',String(f));b.setAttribute('aria-label',f?'Remove bookmark':'Save expression')}}}
function markAnswer(known){if(!quiz?.revealed)return;let id=quiz.cards[quiz.index].id;saved.practice++;if(known){quiz.known++;saved.correct++;saved.difficult=saved.difficult.filter(x=>x!==id)}else{quiz.again.push(quiz.cards[quiz.index]);if(!saved.difficult.includes(id))saved.difficult.push(id)}save();quiz.index++;quiz.revealed=false;if(quiz.index>=quiz.cards.length)quiz.done=true;render()}
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href^="#"]');if(a){const dest=DATA.aliases[a.getAttribute('href').slice(1)];if(dest){e.preventDefault();navigate('lesson',{day:dest[0],tab:dest[1]});return}}
 const b=e.target.closest('button');if(!b||b.disabled)return;const d=b.dataset;
 if(d.nav){navigate(d.nav);return}
 if(d.lesson){navigate('lesson',{day:Number(d.lesson),tab:d.tab||'review'});return}
 if(d.tab){navigate('lesson',{day:activeDay,tab:d.tab});return}
 if(d.mode){recall=d.mode==='recall';quickRevealed.clear();render();return}
 if(d.reveal){if(quickRevealed.has(d.reveal))quickRevealed.delete(d.reveal);else quickRevealed.add(d.reveal);let x=byId.get(d.reveal);const card=b.closest('.expression');if(card&&x)card.outerHTML=quickCard(x);else render();return}
 if(d.fav){const was=saved.favorites.includes(d.fav);saved.favorites=was?saved.favorites.filter(x=>x!==d.fav):[...saved.favorites,d.fav];save();refreshFavorites(d.fav);notify(was?'저장 취소':'표현 저장 완료');return}
 if(d.complete){const n=Number(d.complete);let done=saved.completed.includes(n);saved.completed=done?saved.completed.filter(x=>x!==n):[...saved.completed,n];save();b.className=done?'primary':'secondary';b.innerHTML=completionLabel(!done);notify(done?'복습 완료 취소':'복습 완료!');return}
 if(d.bankKind){bankKind=d.bankKind;bankPage=0;render();return}
 if(d.page){bankPage+=Number(d.page);$('#bankResults').innerHTML=bankResults();window.scrollTo({top:0,behavior:'instant'});return}
 if(d.quick){practiceMode='recall';practiceScope=d.quick;practiceCount=5;practiceContent='mixed';startQuiz('recall',d.quick,5,'mixed');return}
 if('practiceSaved' in d){practiceMode='recall';practiceScope='saved';practiceContent='expressions';navigate('practice');return}
 if(d.practiceMode){practiceMode=d.practiceMode;render();return}
 if(d.count){practiceCount=Number(d.count);render();return}
 if(d.dir){practiceDir=d.dir;render();return}
 if('startPractice' in d){if(practiceMode==='mission')newMission();else startQuiz();return}
 if(d.action==='restart'){quiz=null;mission=null;navigate('practice',{keep:true});return}
 if(d.action==='next-mission'){newMission(practiceScope,mission?.day);return}
 if(d.action==='skip'||d.action==='reveal'){if(quiz){quiz.revealed=true;render()}return}
 if(d.action==='known'||d.action==='again'){markAnswer(d.action==='known');return}
 if(d.action==='retry'&&quiz?.again.length){quiz={...quiz,cards:shuffle(quiz.again),index:0,revealed:false,known:0,again:[],done:false};render();return}
});
document.addEventListener('input',e=>{
 if(e.target.id==='lessonSearch'){collectionQuery=e.target.value;$('#lessonResults').innerHTML=lessonGroups()}
 if(e.target.id==='bankSearch'){bankQuery=e.target.value;bankPage=0;$('#bankResults').innerHTML=bankResults()}
});
document.addEventListener('change',e=>{
 const t=e.target;
 if(t.id==='bankScope'){bankScope=t.value;bankPage=0;$('#bankResults').innerHTML=bankResults()}
 if(t.id==='practiceScope'){practiceScope=t.value;render()}
 if(t.id==='practiceContent')practiceContent=t.value;
 if(t.id==='sectionJump'&&t.value){document.getElementById(t.value)?.scrollIntoView({behavior:'smooth',block:'start'});t.value=''}
 if(t.dataset.patternKey){saved.checks[t.dataset.patternKey]=t.checked;save()}
});
document.addEventListener('toggle',e=>{const t=e.target;if(t.dataset?.week&&!collectionQuery.trim()){const w=Number(t.dataset.week);if(t.open)openWeeks.add(w);else openWeeks.delete(w)}},true);
if(typeof window.addEventListener==='function'){window.addEventListener('popstate',fromHash);window.addEventListener('hashchange',fromHash)}
if(window.location?.hash)fromHash();else navigate('collection',{replace:true});

}
