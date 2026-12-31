'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const crypto=require('node:crypto');
const policy=require('./lesson-policy');
function fixture(){
 const data=new Map(),sent=[],signed=[];
 const field=(obj,key)=>key.split('.').reduce((v,k)=>v?.[k],obj);
 const snapshot=(ref)=>({id:ref.id,ref,exists:data.has(ref.path),get:k=>field(data.get(ref.path),k),data:()=>data.get(ref.path)});
 const collection=path=>({
  doc:id=>ref(path+'/'+id),
  get:async()=>({docs:[...data.keys()].filter(k=>k.startsWith(path+'/')&&k.split('/').length===path.split('/').length+1).map(k=>snapshot(ref(k)))}),
  where:(key,op,value)=>({get:async()=>{const {docs}=await collection(path).get();return {docs:docs.filter(d=>d.get(key)===value)}}})
 });
 const ref=path=>({path,id:path.split('/').at(-1),collection:n=>collection(path+'/'+n),
  get:async()=>snapshot(ref(path)),set:async v=>data.set(path,v),
  create:async v=>{if(data.has(path))throw Object.assign(Error('exists'),{code:6});data.set(path,v)},
  update:async v=>data.set(path,{...data.get(path),...v}),delete:async()=>data.delete(path)});
 const db={collection,runTransaction:async fn=>{
  const writes=[],t={get:r=>r.get(),set:(r,v)=>writes.push(()=>r.set(v)),create:(r,v)=>writes.push(()=>r.create(v)),delete:r=>writes.push(()=>r.delete())};
  const result=await fn(t);for(const write of writes)await write();return result
 }};
 class HttpsError extends Error{constructor(code,message){super(message);this.code=code}}
 const hooks={
  'node:crypto':crypto,
  'firebase-functions/v2/https':{onCall:(_,fn)=>fn,HttpsError},
  'firebase-functions/v2/firestore':{onDocumentCreated:(opts,fn)=>{assert.equal(opts.database,'reps-evening');return fn}},
  'firebase-functions/v2/scheduler':{onSchedule:(_,fn)=>fn},
  'firebase-admin/app':{initializeApp(){}},
  'firebase-admin/firestore':{getFirestore:(id)=>{assert.equal(id,'reps-evening');return db},FieldValue:{serverTimestamp:()=>1}},
  'firebase-admin/messaging':{getMessaging:()=>({sendEachForMulticast:async m=>{sent.push(m);return {successCount:m.tokens.length,failureCount:0,responses:m.tokens.map(()=>({success:true}))}}})},
  'firebase-admin/storage':{getStorage:()=>({bucket:name=>{assert.equal(name,'review-stories-f251f-reps-evening');return {file:path=>({getSignedUrl:async opts=>{signed.push({path,opts});return ['https://example.test/private']}})}}})},
 './lesson-policy':policy, './monthly-collections':require('./monthly-collections')
 };
 const exports={};
 vm.runInNewContext(fs.readFileSync(require.resolve('./index.js'),'utf8'),{require:n=>{if(!hooks[n])throw Error('Unexpected import '+n);return hooks[n]},exports,console,Date,Intl,URL,AbortSignal,fetch});
 return {data,sent,signed,exports};
}
test('early registration uses next month, requires code and profile, preserves revoked and current membership',async()=>{
 const {data,exports:e}=fixture(),day=policy.seoulDay(),next=policy.nextMonth(day),current=day.slice(0,7);
 const parent='lessonMonths/'+next;
 const req=(uid,action='status',code)=>({auth:{uid},data:{action,month:next,code}});
 data.set(parent,{firstLessonDate:next+'-04'});data.set('lessonCodes/'+next,{code:'test-code'});
 const profile={nickname:'Test',classTime:'19:15'};
 for(const uid of ['new','revoked','limited'])data.set('publicProfiles/'+uid,profile);
 data.set(parent+'/members/revoked',{active:false});
 data.set('lessonMonths/'+current+'/members/new',{active:true});
 await assert.rejects(e.eveningRepsUpcomingEnrollment({data:{}}),{code:'unauthenticated'});
 assert.equal((await e.eveningRepsUpcomingEnrollment(req('new'))).state,'unregistered');
 await assert.rejects(e.eveningRepsUpcomingEnrollment(req('new','activate','wrong-code')),{code:'permission-denied'});
 const joined=await e.eveningRepsUpcomingEnrollment(req('new','activate','test-code'));
 assert.equal(joined.state,'active');assert.equal(joined.firstLessonDate,next+'-04');assert.equal(joined.code,undefined);
 assert.equal(data.get(parent+'/members/new').active,true);
 assert.equal(data.get('lessonMonths/'+current+'/members/new').active,true);
 assert.equal((await e.eveningRepsUpcomingEnrollment(req('revoked','activate','test-code'))).state,'revoked');
 assert.equal(data.get(parent+'/members/revoked').active,false);
 for(let i=0;i<5;i++)await assert.rejects(e.eveningRepsUpcomingEnrollment(req('limited','activate','wrong-code')),{code:'permission-denied'});
 await assert.rejects(e.eveningRepsUpcomingEnrollment(req('limited','activate','test-code')),{code:'resource-exhausted'});
});
test('publication sends one alert to active opted-in devices only, never to upcoming pack yet',async()=>{
 const {data,sent,exports:e}=fixture(),day=policy.seoulDay(),month=day.slice(0,7),next=policy.nextMonth(day);
 for(const [uid,active,lessons] of [['a',true,true],['b',false,true],['c',true,false],['d',null,true]]){
  if(active!==null)data.set('lessonMonths/'+month+'/members/'+uid,{active});
  data.set('repsPushDevices/'+uid,{uid,token:'token-'+uid,preferences:{lessons}});
 }
 const pack={start:day,end:day,lessons:[{date:day,en:'Practice',ko:'연습'}],versions:['FULL','A5','A4']};
 const event=(m,p)=>({params:{month:m,pack:'weekly'},data:{data:()=>p}});
 await e.eveningRepsLessonPublished(event(month,pack));await e.eveningRepsLessonPublished(event(month,pack));
 assert.equal(sent.length,1);assert.equal(JSON.stringify(sent[0].tokens),'["token-a"]');
 assert.equal(sent[0].data.path,'lesson-files.html?pack=weekly');
 const nextDay=next+'-04';await e.eveningRepsLessonPublished(event(next,{...pack,start:nextDay,end:nextDay,lessons:[{date:nextDay,en:'Practice',ko:'연습'}]}));
 assert.equal(sent.length,1);
});
test('lesson-only opt-in preserves other device preferences',async()=>{
 const {data,exports:e}=fixture(),uid='a',token='token-is-at-least-twenty-characters';
 const id=crypto.createHash('sha256').update(token).digest('hex'),path='repsPushDevices/'+id;
 data.set('publicProfiles/'+uid,{nickname:'Test',classTime:'19:15'});
 data.set(path,{uid,token,preferences:{reviews:true,replies:false,announcements:true,challenge:false,lessons:false}});
 await e.eveningRegisterRepsPush({auth:{uid},data:{token,lessonOnly:true}});
 const p=data.get(path).preferences;assert.equal(p.lessons,true);assert.equal(p.reviews,true);assert.equal(p.replies,false);assert.equal(p.announcements,true);
});


test('PDF access checks named-db enrollment and period, rejects invalid paths and student uploads',async()=>{
 const {data,signed,exports:e}=fixture(),month=policy.seoulDay().slice(0,7),date=month+'-01',pack=date+'_'+date,path='lesson-files/'+month+'/'+pack+'/A4.pdf',root='lessonMonths/'+month;
 const get=(uid,action='read',p=path)=>e.eveningRepsPdfAccess({auth:{uid},data:{action,path:p}});
 await assert.rejects(get('student'),{code:'permission-denied'});
 data.set(root,{startsAt:{toMillis:()=>Date.now()-1000},endsAt:{toMillis:()=>Date.now()+10000}});
 data.set(root+'/members/student',{active:true});
 data.set(root+'/packs/'+pack,{versions:['A4']});
 assert.equal((await get('student')).url,'https://example.test/private');
 assert.equal(signed[0].opts.action,'read');
 await assert.rejects(get('student','write'),{code:'permission-denied'});
 await assert.rejects(get('student','read','lesson-files/../../morning.pdf'),{code:'invalid-argument'});
 data.set(root+'/members/student',{active:false});
 await assert.rejects(get('student'),{code:'permission-denied'});
 assert.equal((await get('VWok43w84cbFLVdn7zB9NeTTVbG2','write')).url,'https://example.test/private');
 assert.equal(signed[1].opts.action,'write');
});
