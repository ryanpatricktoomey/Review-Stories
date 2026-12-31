import {watch,login,call,track} from './monthly-config.mjs';
import {mountCollection} from './monthly-reader.mjs';
const $=id=>document.getElementById(id),month=new URLSearchParams(location.search).get('month'),status=$('accessStatus');
const allowed=new Set('p strong b i em u s del h1 h2 h3 h4 h5 h6 div span br hr table colgroup col thead tbody tfoot tr td th ul ol li blockquote a sup sub'.split(' '));
function safeHTML(html){
 const doc=new DOMParser().parseFromString(String(html),'text/html'),output=document.createElement('div');
 function append(node,to){
  if(node.nodeType===3){to.append(document.createTextNode(node.textContent));return}
  if(node.nodeType!==1)return;
  const tag=node.localName;if(!allowed.has(tag))return;
  const el=document.createElement(tag);
  for(const name of ['class','id','colspan','rowspan'])if(node.hasAttribute(name)){
   const value=node.getAttribute(name);if(/^[\w -]{1,150}$/.test(value))el.setAttribute(name,value);
  }
  if(tag==='a'&&/^#[\w-]+$/.test(node.getAttribute('href')||''))el.setAttribute('href',node.getAttribute('href'));
  for(const child of node.childNodes)append(child,el);to.append(el);
 }
 for(const node of doc.body.childNodes)append(node,output);return output.innerHTML;
}
let generation=0,mounted=false;
$('login').onclick=()=>login().catch(()=>status.textContent='로그인하지 못했습니다. 다시 시도해 주세요.');
$('retry').onclick=()=>location.reload();
watch(async user=>{
 const token=++generation;
 if(mounted){document.querySelector('.shell').hidden=true;$('mobileNav').hidden=true;location.reload();return}
 $('login').hidden=!!user;$('retry').hidden=true;
 if(!user){status.textContent='Google 계정으로 로그인해 주세요.';return}
 if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(month||'')){status.textContent='올바른 복습 자료를 선택해 주세요.';return}
 status.textContent='복습 자료를 불러오는 중입니다…';
 try{
  const response=await call({action:'get',month});if(token!==generation)return;
  const data=response.payload;if(response.month!==month||data.month!==month)throw Error('Month mismatch');
  for(const l of data.lessons){l.full=safeHTML(l.full);l.mission=safeHTML(l.mission)}
  data.maps=data.maps.map(safeHTML);for(const key of Object.keys(data.patternSections))data.patternSections[key]=safeHTML(data.patternSections[key]);
  const date=new Date(month+'-01T00:00:00Z'),label=new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(date);
  $('readerMonth').textContent=label.toUpperCase();$('readerDate').textContent='/ '+label.toUpperCase();document.title='Reps Speaking Club — '+label;
  mountCollection(data,{month,track,uid:user.uid});mounted=true;$('accessGate').hidden=true;document.querySelector('.shell').hidden=false;$('mobileNav').hidden=false;
 }catch(e){if(token!==generation)return;status.textContent=e.code==='functions/permission-denied'?'이 달의 수강생만 이용할 수 있습니다.':e.code==='functions/not-found'?'아직 복습 자료가 공개되지 않았습니다.':'복습 자료를 불러오지 못했습니다.';$('retry').hidden=false;console.error(e)}
});
