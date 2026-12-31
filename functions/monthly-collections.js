'use strict';
const crypto=require('node:crypto');
const MAX_BYTES=4*1024*1024;
const validMonth=m=>typeof m==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(m);
const isObject=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const string=(v,max=1000)=>typeof v==='string'&&v.length>0&&v.length<=max;
function validatePayload(data,month){
 if(!isObject(data)||!validMonth(month)||data.month!==month)throw new Error('The collection month must match the selected month.');
 const {lessons,bank,examples,maps,aliases,situations,patternSections}=data;
 if(!Array.isArray(lessons)||!lessons.length||lessons.length>31||!Array.isArray(bank)||bank.length>5000||
  !Array.isArray(examples)||examples.length>5000||!Array.isArray(situations)||situations.length>2000||
  !Array.isArray(maps)||maps.length>10||!isObject(aliases)||!isObject(patternSections))throw new Error('Invalid collection format.');
 const maxDay=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate(), days=new Set();
 for(const l of lessons){
  if(!isObject(l)||!Number.isInteger(l.day)||l.day<1||l.day>maxDay||days.has(l.day)||!Number.isInteger(l.week)||l.week<1||l.week>6||
   !string(l.title,250)||!string(l.ko,250)||!string(l.missionTitle,250)||!string(l.full,400000)||!string(l.mission,150000)||
   !Array.isArray(l.review)||l.review.length>50||!l.review.every(x=>string(x,120))||!Array.isArray(l.patterns)||l.patterns.length>250)throw new Error('Invalid lesson.');
  days.add(l.day);
 }
 const ids=new Set(),bankIds=new Set();
 for(const x of [...bank,...examples,...situations]){
  if(!isObject(x)||!string(x.id,120)||ids.has(x.id)||!days.has(x.day)||!string(x.en,5000)||!string(x.ko,5000))throw new Error('Invalid review item.');
  ids.add(x.id);
 }
 for(const x of bank)bankIds.add(x.id);
 for(const l of lessons)if(!l.review.every(id=>bankIds.has(id)))throw new Error('Unknown key expression.');
 if(!maps.every(v=>string(v,500000)))throw new Error('Invalid weekly map.');
 for(const v of Object.values(aliases))if(!Array.isArray(v)||v.length!==2||!days.has(v[0])||!['full','mission','review'].includes(v[1]))throw new Error('Invalid lesson link.');
 for(const [k,v] of Object.entries(patternSections))if(!days.has(Number(k))||!string(v,250000))throw new Error('Invalid checklist.');
 const payload=JSON.stringify({month,lessons,bank,examples,maps,aliases,situations,patternSections});
 if(Buffer.byteLength(payload,'utf8')>MAX_BYTES)throw new Error('Collection must be smaller than 4 MB.');
 return {payload,lessonCount:lessons.length};
}
function createMonthlyCollectionHandler({db,bucket,teacherUid,HttpsError,FieldValue,nowMonth}){
 const monthRef=m=>db.collection('lessonMonths').doc(m);
 const metaRef=m=>db.collection('monthlyCollectionIndex').doc(m);
 const teacher=uid=>uid===teacherUid;
 const member=async(m,uid)=>teacher(uid)||(await monthRef(m).collection('members').doc(uid).get()).get('active')===true;
 const deny=()=>new HttpsError('permission-denied','You do not have access to this collection.');
 const invalid=message=>new HttpsError('invalid-argument',message);
 const objectName=(m,revision)=>'monthly-collections/v1/'+m+'/'+revision+'.json';
 return async req=>{
  const uid=req.auth?.uid;if(!uid)throw new HttpsError('unauthenticated','Sign in first.');
  const {action,month,payload}=req.data||{};
  if(action==='activate'){
   const code=typeof req.data.code==='string'?req.data.code.trim():'';
   if(code.length<8||code.length>128)throw invalid('Enter your monthly code.');
   // Resolve the code only on the server, within this app's own database.
   // A duplicate code is ambiguous; never unlock multiple months accidentally.
   const attempt=db.collection('repsPushEvents').doc(crypto.createHash('sha256').update('monthly-collection-enrollment:'+uid).digest('hex'));
   const matches=db.collection('lessonCodes').where('code','==',code).limit(2);
   const outcome=await db.runTransaction(async t=>{
    const a=await t.get(attempt),now=Date.now(),start=a.get('windowStart')||0,within=now-start<15*60000,count=within?(a.get('count')||0):0;
    if(count>=5)return {state:'limited'};
    const hits=(await t.get(matches)).docs;
    let state='invalid',matchedMonth=null;
    if(hits.length===1&&validMonth(hits[0].id)){
     matchedMonth=hits[0].id;
     const ref=monthRef(matchedMonth),mref=ref.collection('members').doc(uid);
     const [period,membership]=await Promise.all([t.get(ref),t.get(mref)]);
     if(period.exists){
      if(membership.exists)state=membership.get('active')===true?'active':'revoked';
      else{
       t.create(mref,{code,active:true,activatedAt:FieldValue.serverTimestamp()});
       state='active';
      }
     }
    }
    if(state!=='active')t.set(attempt,{windowStart:within?start:now,count:count+1});
    return {state,month:matchedMonth};
   });
   if(outcome.state==='limited')throw new HttpsError('resource-exhausted','Try again in 15 minutes.');
   if(outcome.state!=='active')throw deny();
   return {ok:true,month:outcome.month};
  }
  if(action==='list'){
   // Month documents are metadata only. Check each historical enrollment, not the current-month clock.
   const months=(await db.collection('lessonMonths').get()).docs.filter(d=>validMonth(d.id)).sort((a,b)=>b.id.localeCompare(a.id));
   const rows=await Promise.all(months.map(async d=>{
    if(!await member(d.id,uid))return null;
    const meta=await metaRef(d.id).get(),published=meta.get('published')===true;
    return {month:d.id,published,lessonCount:published?Number(meta.get('lessonCount'))||0:0};
   }));
   return {teacher:teacher(uid),collections:rows.filter(Boolean)};
  }
  if(!validMonth(month))throw invalid('Invalid month.');
  if(!['get','publish','unpublish'].includes(action))throw invalid('Unknown collection action.');
  if(action==='get'){
   if(!await member(month,uid))throw deny();
   const [period,meta]=await Promise.all([monthRef(month).get(),metaRef(month).get()]);
   const revision=meta.get('revision');
   if(!period.exists||meta.get('published')!==true||typeof revision!=='string'||!/^[a-f0-9-]{36}$/.test(revision))
    throw new HttpsError('not-found','This collection has not been published.');
   const [bytes]=await bucket().file(objectName(month,revision)).download();
   if(bytes.length>MAX_BYTES)throw new HttpsError('data-loss','Collection is too large.');
   // No signed URL or public download token is returned.
   return {month,payload:JSON.parse(bytes.toString('utf8'))};
  }
  if(!teacher(uid))throw deny();
  if(!(await monthRef(month).get()).exists)throw new HttpsError('failed-precondition','Create the lesson month first.');
  if(action==='unpublish'){
   await metaRef(month).set({published:false,updatedAt:FieldValue.serverTimestamp()},{merge:true});
   return {ok:true,month};
  }
  if(month>nowMonth())throw new HttpsError('failed-precondition','Future months cannot be published yet.');
  let valid;try{valid=validatePayload(payload,month)}catch(e){throw invalid(e.message)}
  const revision=crypto.randomUUID(),file=bucket().file(objectName(month,revision));
  // Store only sanitized schema data, never a runnable uploaded HTML document.
  await file.save(Buffer.from(valid.payload,'utf8'),{resumable:false,metadata:{contentType:'application/json; charset=utf-8',cacheControl:'private, no-store'}});
  // Atomic publication pointer: a failed upload never replaces the currently published collection.
  await metaRef(month).set({published:true,revision,lessonCount:valid.lessonCount,updatedAt:FieldValue.serverTimestamp()},{merge:true});
  return {ok:true,month,lessonCount:valid.lessonCount};
 };
}
module.exports={createMonthlyCollectionHandler,validatePayload,MAX_BYTES};
