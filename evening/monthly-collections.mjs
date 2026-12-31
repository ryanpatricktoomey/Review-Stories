import {watch,login,call} from './monthly-config.mjs';
const $=id=>document.getElementById(id),manage=new URLSearchParams(location.search).get('manage')==='1';
let rows=[],payload=null,teacher=false,generation=0,busy=false,codeBusy=false;
const label=m=>new Intl.DateTimeFormat('en',{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error)}
function render(){
 const list=$('list');list.replaceChildren();
 for(const row of rows){
  const el=document.createElement(row.published?'a':'div');el.className='month '+(row.published?'open':'pending');
  if(row.published)el.href='monthly-collection.html?month='+encodeURIComponent(row.month);
  const body=document.createElement('div'),title=document.createElement('strong'),caption=document.createElement('small'),tag=document.createElement('span');
  title.textContent=label(row.month);caption.textContent=row.published?row.lessonCount+' lessons · 전체 수업 및 복습':'월간 복습 자료 준비 중';tag.className='tag';tag.textContent=row.published?'열기 →':'Coming soon';
  body.append(title,caption);el.append(body,tag);list.append(el);
 }
 if(!rows.length){const p=document.createElement('p');p.className='empty';p.textContent='등록된 수강 내역이 없습니다.';list.append(p)}
 $('codePanel').hidden=manage||teacher;if(!rows.length&&!manage&&!teacher)$('codePanel').open=true;
 $('manage').hidden=!(teacher&&manage);
 if(teacher&&manage){
  const selected=$('month').value;$('month').replaceChildren();
  for(const row of rows){const opt=document.createElement('option');opt.value=row.month;opt.textContent=label(row.month)+(row.published?' · Published':'');$('month').append(opt)}
  if(rows.some(r=>r.month===selected))$('month').value=selected;
  syncButtons();
 }
}
function syncButtons(){const m=$('month').value;$('publish').disabled=busy||!teacher||!payload||payload.month!==m;$('unpublish').disabled=busy||!teacher||!rows.find(r=>r.month===m)?.published}
async function refresh(token){const result=await call({action:'list'});if(token!==generation)return;rows=result.collections;teacher=result.teacher;render();status(manage&&!teacher?'관리자만 자료를 공개할 수 있습니다.':'')}
$('login').onclick=()=>login().catch(()=>status('로그인하지 못했습니다. 다시 시도해 주세요.',true));$('retry').onclick=()=>location.reload();if(manage)$('back').href='english-corner-admin.html';
watch(async user=>{
 const token=++generation;rows=[];teacher=false;payload=null;$('codePanel').hidden=true;$('codePanel').open=false;$('monthlyCode').value='';$('codeResult').textContent='';$('file').value='';$('preview').textContent='';$('result').textContent='';$('list').replaceChildren();$('manage').hidden=true;$('login').hidden=!!user;$('retry').hidden=true;
 if(!user){status('Google 계정으로 로그인해 주세요.');return}
 status('수강 내역을 확인 중입니다…');try{await refresh(token)}catch(e){if(token!==generation)return;status('수강 내역을 불러오지 못했습니다.',true);$('retry').hidden=false;console.error(e)}
});
$('month').onchange=()=>{syncButtons();if(payload)$('preview').textContent=payload.month===$('month').value?label(payload.month)+' · '+payload.lessons.length+' lessons ready.':'Please select the matching month.'};
$('file').onchange=async()=>{
 const token=generation;payload=null;syncButtons();const file=$('file').files[0];if(!file)return;
 try{
  if(file.size>8*1024*1024)throw Error('File is too large.');
  const raw=await file.text();if(token!==generation||!teacher)return;
  let data;
  if(/\.json$/i.test(file.name))data=JSON.parse(raw);
  else{
   const doc=new DOMParser().parseFromString(raw,'text/html'),script=doc.querySelector('script#data[type="application/json"]');if(!script)throw Error('This is not a supported Reps review HTML.');
   const match=doc.title.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d\d)\b/i);
   if(!match)throw Error('The document title must contain the collection month and year.');
   const names='january february march april may june july august september october november december'.split(' ');
   data=JSON.parse(script.textContent);data.month=match[2]+'-'+String(names.indexOf(match[1].toLowerCase())+1).padStart(2,'0');
  }
  if(!Array.isArray(data.lessons)||!data.lessons.length||!/^20\d\d-(0[1-9]|1[0-2])$/.test(data.month))throw Error('Invalid review data.');
  if(new TextEncoder().encode(JSON.stringify(data)).length>4*1024*1024)throw Error('Collection must be under 4 MB.');
  payload=data;$('preview').textContent=label(data.month)+' · '+data.lessons.length+' lessons. '+(data.month===$('month').value?'Ready to publish.':'Select the matching month.');
 }catch(e){$('preview').textContent=e.message}syncButtons();
};
async function change(action){
 if(!teacher||busy)return;const month=$('month').value,token=generation;if(action==='publish'&&(!payload||payload.month!==month))return;
 if(!confirm((action==='publish'?'Publish ':'Unpublish ')+label(month)+'?'))return;
 busy=true;syncButtons();$('result').textContent='Working…';
 try{await call({action,month,...(action==='publish'?{payload}:{})});if(token!==generation)return;$('result').textContent=action==='publish'?'Published successfully.':'Unpublished.';await refresh(token)}
 catch(e){if(token===generation)$('result').textContent=e.message||'Request failed.'}finally{busy=false;syncButtons()}
}
$('publish').onclick=()=>change('publish');$('unpublish').onclick=()=>change('unpublish');

$('codeForm').onsubmit=async e=>{
 e.preventDefault();if(codeBusy||teacher||manage)return;
 const code=$('monthlyCode').value.trim(),token=generation;if(!code)return;
 codeBusy=true;$('activateCode').disabled=true;$('codeResult').textContent='코드 확인 중…';
 try{
  const response=await call({action:'activate',code});
  if(token!==generation)return;
  $('monthlyCode').value='';await refresh(token);
  if(token===generation)$('codeResult').textContent=label(response.month)+' 수강 코드가 등록되었습니다.';
 }catch(e){if(token===generation)$('codeResult').textContent=e.code==='functions/resource-exhausted'?'15분 후 다시 시도해 주세요.':'코드를 확인하거나 선생님께 문의해 주세요.'}
 finally{codeBusy=false;$('activateCode').disabled=false}
};
