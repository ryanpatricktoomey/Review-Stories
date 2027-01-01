(()=>{'use strict';
const track=document.currentScript?.dataset.track==='evening'?'evening':'daily';
const storageKey='reps-home-welcome-v1:'+track;
const help=document.getElementById('reps-home-help');
if(!help)return;
const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
function button(text,action,cls){const b=element('button',text,cls);b.type='button';b.onclick=action;return b}
const steps=[
 {selector:'.top-actions',title:'Reps에 오신 것을 환영해요!',text:'프로필에서 Google 계정으로 로그인하고 닉네임과 수업 시간을 설정해 주세요. 🔔 알림에서는 새 활동과 소식을 확인할 수 있어요.'},
 {selector:'a[href="lesson-files.html"]',title:'Lesson Files · 수업 자료',text:'매주 수업 자료와 PDF를 확인하세요. Interactive Lesson Prep에서는 표현을 골라 보고 수업 전에 미션을 준비할 수 있어요.'},
 {selector:'a[href="monthly-collections.html"]',title:'Monthly Collections · 월간 복습',text:'지난달 수업 자료와 복습 내용을 한곳에서 다시 살펴보세요. 해당 월의 수강 인증을 하면 이용할 수 있어요.'},
 {selector:'#review-toggle',title:'Today’s Review · 오늘의 복습',text:'수업 자료와 수업 중 나온 질문을 바탕으로 만든 복습 스토리예요. 스토리를 읽으며 수업에서 배운 표현을 다시 익혀 보세요.'},
 {selector:null,title:'Quick Reps · 짧은 복습',text:'Reps에 들어올 때 짧은 복습 문제가 자동으로 나올 수 있어요. 한 문제씩 풀고 바로 정답과 해설을 확인해 보세요.'},
 {selector:'#reps-daily-card .dashboard-tile',title:'Daily Challenge · 매일 도전',text:'챌린지가 열리면 2분 안에 10문제에 도전하세요! 한 번만 도전할 수 있고, 순위와 정답은 결과 화면에서 확인할 수 있어요.',unavailable:'챌린지가 공개되면 홈 화면에 버튼이 나타나요. 2분 안에 10문제에 한 번 도전하고, 결과와 순위를 확인해 보세요.'},
 {selector:'#bonus-toggle',title:'Bonus Activity · 추가 활동',text:track==='evening'?'일주일에 두 번 올라오는 추가 활동으로 영어 문장을 써 보거나 다른 수강생의 답변을 읽고 소통해 보세요.':'새로운 추가 활동이 올라오면 영어 문장을 써 보거나 다른 수강생의 답변을 읽고 소통해 보세요.'},
 {selector:'.dashboard-links',title:'Word Bank & Review Archive',text:'Word Bank에서 저장한 표현을 모아 연습하세요. Review Archive에서는 지난 복습 스토리를 다시 확인할 수 있어요.'},
 {selector:'#shout-launch',title:'Weekly Shoutouts · 한마디 남기기',text:'수업을 함께한 짝꿍에게 영어로 감사하거나 칭찬하는 메시지를 남기고, 다른 수강생의 글에도 반응해 보세요.'}
];
const installStep={selector:'#install-button',title:'Reps 앱 설치하기',text:'홈 화면에 Reps를 추가하면 더 간편하게 영어를 복습할 수 있어요. 기기에 맞는 설치 안내를 확인해 보세요.'};
let active=null,seenInSession=false;
function hasSeen(){try{return seenInSession||localStorage.getItem(storageKey)==='1'}catch(_){return seenInSession}}
function remember(){seenInSession=true;try{localStorage.setItem(storageKey,'1')}catch(_){}}
function usable(selector){if(!selector)return null;const e=document.querySelector(selector);if(!e)return null;const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'?e:null}
function blocked(){return !!document.querySelector('dialog[open],#shout-panel.open')}
function canAutoStart(){const q=new URLSearchParams(location.search);return !['dailyChallenge','challenge-preview','reps-preview','shoutPost','shoutWeek'].some(k=>q.has(k))}
function start(){
 if(active||blocked())return false;
 const list=[...steps];if(usable('#install-button'))list.splice(1,0,installStep);
 const dialog=element('dialog',undefined,'reps-home-tour'),spot=element('div',undefined,'reps-home-tour-spotlight'),popup=element('section',undefined,'reps-home-tour-popup');
 dialog.setAttribute('aria-label','Reps 사용법');popup.setAttribute('aria-live','polite');spot.setAttribute('aria-hidden','true');dialog.append(spot,popup);document.body.append(dialog);
 active={dialog,spot,popup,steps:list,index:0,anchor:null,scrollX:window.scrollX,scrollY:window.scrollY,overflow:document.documentElement.style.overflow,priorFocus:document.activeElement};
 dialog.addEventListener('cancel',e=>{e.preventDefault();finish()});
 dialog.addEventListener('close',()=>{if(active?.dialog===dialog)cleanup()});
 dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();finish();return}if(e.key==='Tab'){const buttons=Array.from(popup.querySelectorAll('button')),first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}});
 try{dialog.showModal();document.documentElement.style.overflow='hidden';window.addEventListener('resize',position);window.addEventListener('scroll',position,{passive:true});show(0);remember();return true}catch(err){console.warn('Reps welcome guide unavailable',err);cleanup();return false}
}
function cleanup(){
 if(!active)return;const {dialog,overflow,scrollX,scrollY,priorFocus}=active;active=null;
 window.removeEventListener('resize',position);window.removeEventListener('scroll',position);document.documentElement.style.overflow=overflow;dialog.remove();window.scrollTo({top:scrollY,left:scrollX,behavior:'instant'});
 if(priorFocus&&priorFocus!==document.body&&priorFocus.isConnected)priorFocus.focus({preventScroll:true});
}
function finish(){if(!active)return;const {dialog}=active;if(dialog.open)dialog.close();cleanup()}
function position(){
 if(!active)return;const {dialog,spot,popup,anchor}=active,frame=dialog.getBoundingClientRect(),w=dialog.clientWidth,h=dialog.clientHeight,edge=12,pad=7,gap=13;
 const a=anchor?.isConnected?anchor.getBoundingClientRect():null;
 const l=a?Math.max(edge,a.left-frame.left):0,r=a?Math.min(w-edge,a.right-frame.left):0,t=a?Math.max(edge,a.top-frame.top):0,b=a?Math.min(h-edge,a.bottom-frame.top):0;
 if(!a||r<=l||b<=t){dialog.classList.remove('has-anchor');spot.hidden=true;popup.dataset.placement='center';popup.style.left=Math.max(edge,(w-popup.offsetWidth)/2)+'px';popup.style.top=Math.max(edge,(h-popup.offsetHeight)/2)+'px';return}
 dialog.classList.add('has-anchor');spot.hidden=false;
 const sx=Math.max(2,l-pad),sy=Math.max(2,t-pad),sw=Math.min(w-2,r+pad)-sx,sh=Math.min(h-2,b+pad)-sy;Object.assign(spot.style,{left:sx+'px',top:sy+'px',width:sw+'px',height:sh+'px'});
 const pw=popup.offsetWidth,ph=popup.offsetHeight,c=(l+r)/2,px=Math.max(edge,Math.min(w-pw-edge,c-pw/2)),below=sy+sh+gap,above=sy-ph-gap;
 const roomBelow=h-edge-below,roomAbove=sy-gap-edge;let py,placement;
 if(roomBelow>=ph||roomBelow>=roomAbove){py=Math.min(h-ph-edge,below);placement='below'}else{py=Math.max(edge,above);placement='above'}
 py=Math.max(edge,Math.min(h-ph-edge,py));if((placement==='below'&&py<sy+sh)||(placement==='above'&&py+ph>sy))placement='center';
 popup.dataset.placement=placement;popup.style.left=px+'px';popup.style.top=py+'px';popup.style.setProperty('--reps-tour-arrow',Math.max(20,Math.min(pw-20,c-px))+'px')
}
function show(i){
 if(!active)return;const step=active.steps[i],popup=active.popup;active.index=i;active.anchor=usable(step.selector);
 const progress=element('div','Reps 사용법 '+(i+1)+' / '+active.steps.length,'reps-tour-progress'),heading=element('h2',step.title),message=element('p',(!active.anchor&&step.unavailable)||step.text);
 const actions=element('div',undefined,'reps-tour-actions'),nav=element('div',undefined,'reps-tour-nav'),skip=button('건너뛰기',finish,'reps-tour-skip');if(i>0)nav.append(button('이전',()=>show(i-1),'reps-tour-previous'));
 const next=button(i===active.steps.length-1?'시작하기':'다음',()=>i===active.steps.length-1?finish():show(i+1),'reps-tour-next');nav.append(next);actions.append(skip,nav);popup.replaceChildren(progress,heading,message,actions);
 // The only screen changes are ordinary scrolling, never opening a quiz/notification or changing data.
 if(active.anchor&&getComputedStyle(active.anchor).position!=='fixed')active.anchor.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
 position();requestAnimationFrame(()=>{if(active&&active.index===i){position();next.focus({preventScroll:true})}});
}
help.addEventListener('click',()=>start());
if(!hasSeen()&&canAutoStart())start();
})();
