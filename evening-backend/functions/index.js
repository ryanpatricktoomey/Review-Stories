'use strict';
// Reps push backend. Deploy separately to Firebase Cloud Functions (Blaze plan).
const crypto = require('node:crypto');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
initializeApp();
const db = getFirestore('reps-evening');
const REGION = 'asia-northeast3';
const {seoulDay,nextMonth,validDate,firstLesson,mayPublish,membershipState}=require('./lesson-policy');

const TEACHER_UID = 'VWok43w84cbFLVdn7zB9NeTTVbG2';
const currentSeoulDate = () => new Intl.DateTimeFormat('en-CA', {
  timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'
}).format(new Date());
const subId = endpoint => crypto.createHash('sha256').update(endpoint).digest('hex');

function ensureTeacher(request) {
  if(!request.auth || request.auth.uid !== TEACHER_UID)
    throw new HttpsError('permission-denied','Only the Reps teacher can send announcements.');
}

// FCM device registration: authenticated, profile-gated, server-owned tokens.
const {getMessaging}=require('firebase-admin/messaging');
const {onDocumentCreated}=require('firebase-functions/v2/firestore');
const {onSchedule}=require('firebase-functions/v2/scheduler');
const categories=['lessons','reviews','challenge','replies','announcements'];
exports.eveningRegisterRepsPush=onCall({maxInstances:3,region:REGION},async req=>{
 const uid=req.auth?.uid;if(!uid)throw new HttpsError('unauthenticated','Sign in first');
 const {token,preferences,remove,lessonOnly}=req.data||{};
 if(typeof token!=='string'||token.length<20||token.length>4096)throw new HttpsError('invalid-argument','Invalid token');
 const ref=db.collection('repsPushDevices').doc(subId(token));
 if(remove){await db.runTransaction(async t=>{const s=await t.get(ref);if(s.get('uid')===uid)t.delete(ref)});return {ok:true}}
 const p=await db.collection('publicProfiles').doc(uid).get();
 if(!p.get('nickname')||!p.get('classTime'))throw new HttpsError('failed-precondition','Complete your profile');
 if(lessonOnly===true){
  // Preserve other settings for this account/device. Never inherit another user's opt-ins.
  await db.runTransaction(async t=>{
   const prior=await t.get(ref),same=prior.get('uid')===uid;
   const prefs=Object.fromEntries(categories.map(k=>[k,k==='lessons'||(same&&prior.get('preferences.'+k)===true)]));
   t.set(ref,{uid,token,preferences:prefs,updatedAt:FieldValue.serverTimestamp()});
  });
 }else{
  await ref.set({uid,token,preferences:Object.fromEntries(categories.map(k=>[k,preferences?.[k]===true])),updatedAt:FieldValue.serverTimestamp()});
 }
 return {ok:true};
});
async function repsNotify(id,category,title,body,path,uid=null,month=null){
 const lock=db.collection('repsPushEvents').doc(subId(id));
 try{await lock.create({category,createdAt:FieldValue.serverTimestamp()})}catch(e){if(e.code===6||e.code==='already-exists')return {duplicate:true};throw e}
 let query=db.collection('repsPushDevices').where('preferences.'+category,'==',true);
 if(uid)query=db.collection('repsPushDevices').where('uid','==',uid);
 // Union of existing opt-ins, with one delivery per registered token.
 const daily=category==='daily';
 const snapshots=await Promise.all(daily?['reviews','challenge'].map(k=>
  db.collection('repsPushDevices').where('preferences.'+k,'==',true).get()):[query.get()]);
 const unique=new Map(snapshots.flatMap(s=>s.docs).map(d=>[d.id,d]));
 const devices=[];
 const members=month?await db.collection('lessonMonths').doc(month).collection('members').get():null;
 const active=members?new Set(members.docs.filter(d=>d.get('active')===true).map(d=>d.id)):null;
 for(const d of unique.values())if((daily||d.get('preferences.'+category)===true)&&(!active||active.has(d.get('uid'))))devices.push(d);
 let sent=0,failed=0;
 for(let i=0;i<devices.length;i+=500){
 const chunk=devices.slice(i,i+500);
 const result=await getMessaging().sendEachForMulticast({tokens:chunk.map(d=>d.get('token')),data:{title,body,path,tag:id},webpush:{headers:{TTL:'43200'}}});
 sent+=result.successCount;failed+=result.failureCount;
 await Promise.all(result.responses.map((r,j)=>['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(r.error?.code)?chunk[j].ref.delete():Promise.resolve()));
 }
 await lock.update({sent,failed,finishedAt:FieldValue.serverTimestamp()});return {sent,failed};
}
// The month gate opens at the existing Seoul calendar boundary. Retain the
// historical notification ID, so replacement PDFs and concurrent triggers
// cannot send a second notification for the same pack.
async function notifyLessonPack(month,pack,data){
 if(!mayPublish(data,month,seoulDay()))return {pending:true};
 return repsNotify('lesson-'+month+'-'+pack,'lessons','새로운 수업 자료가 준비되었어요! 📚',
  '수업 자료를 지금 확인해 보세요.','lesson-files.html?pack='+encodeURIComponent(pack),null,month);
}
exports.eveningRepsLessonPublished=onDocumentCreated({maxInstances:3,region:REGION,database:"reps-evening",document:'lessonMonths/{month}/packs/{pack}'},async e=>
 notifyLessonPack(e.params.month,e.params.pack,e.data?.data()));
// Packs staged before the month starts become visible when the calendar rolls over.
// Only sweep the first day to avoid backfilling old alerts during deployment.
exports.eveningRepsLessonMonthOpened=onSchedule({maxInstances:1,region:REGION,schedule:'*/10 * 1 * *',timeZone:'Asia/Seoul'},async()=>{
 const day=seoulDay();if(!day.endsWith('-01'))return;
 const month=day.slice(0,7),packs=await db.collection('lessonMonths').doc(month).collection('packs').get();
 for(const p of packs.docs)if(mayPublish(p.data(),month,day))await notifyLessonPack(month,p.id,p.data());
});
// An authenticated student may enroll in the immediately upcoming month.
// Access is recorded in the existing member collection. Never reactivate a
// revoked member, never disclose the code, and throttle wrong guesses per UID.
exports.eveningRepsUpcomingEnrollment=onCall({region:REGION,maxInstances:3},async req=>{
 const uid=req.auth?.uid;if(!uid)throw new HttpsError('unauthenticated','Sign in first');
 const profile=await db.collection('publicProfiles').doc(uid).get();
 if(!profile.get('nickname')||!profile.get('classTime'))throw new HttpsError('failed-precondition','Complete your profile');
 const month=nextMonth(seoulDay()),action=req.data?.action||'status';
 if(!['status','activate'].includes(action))throw new HttpsError('invalid-argument','Invalid action');
 const ref=db.collection('lessonMonths').doc(month),codeRef=db.collection('lessonCodes').doc(month),memberRef=ref.collection('members').doc(uid);
 const attempt=db.collection('repsPushEvents').doc(subId('enrollment:'+month+':'+uid));
 if(action==='activate'){
  const code=req.data?.code;
  if(req.data?.month!==month||typeof code!=='string'||code.length<8||code.length>128)throw new HttpsError('invalid-argument','Invalid code');
  const outcome=await db.runTransaction(async t=>{
   const [m,c,member,a]=await Promise.all([t.get(ref),t.get(codeRef),t.get(memberRef),t.get(attempt)]);
   if(!m.exists||!c.exists)return 'unavailable';
   const state=membershipState(member.data());
   if(state!=='unregistered')return state;
   const now=Date.now(),windowStart=a.get('windowStart')||0,within=now-windowStart<15*60000;
   const count=within?(a.get('count')||0):0;
   if(count>=5)return 'limited';
   if(c.get('code')!==code){
    t.set(attempt,{windowStart:within?windowStart:now,count:count+1});return 'invalid';
   }
   t.create(memberRef,{code,active:true,activatedAt:FieldValue.serverTimestamp()});
   return 'active';
  });
  if(outcome==='limited')throw new HttpsError('resource-exhausted','Try again in 15 minutes');
  if(outcome==='invalid')throw new HttpsError('permission-denied','Invalid code');
  if(outcome==='unavailable')throw new HttpsError('failed-precondition','Month not ready');
 }
 const [m,c,member]=await Promise.all([ref.get(),codeRef.get(),memberRef.get()]);
 if(!m.exists||!c.exists)return {month,available:false};
 const state=membershipState(member.data());
 let date=m.get('firstLessonDate')||null;
 if(!validDate(date,month)){
  const packs=await ref.collection('packs').get();
  date=firstLesson(month,date,packs.docs.map(p=>p.data()));
 }
 return {month,available:true,state,firstLessonDate:date};
});
exports.eveningRepsReplyPublished=onDocumentCreated({maxInstances:3,region:REGION,database:"reps-evening",document:'notifications/{uid}/items/{item}'},async e=>repsNotify('reply-'+e.params.uid+'-'+e.params.item,'replies','You\'ve Got a New Reply!','새로운 답글을 확인해 보세요!','english-corner-notifications.html',e.params.uid));
exports.eveningRepsShoutoutReply=onDocumentCreated({maxInstances:3,region:REGION,database:"reps-evening",document:'shoutouts/{week}/posts/{post}/replies/{reply}'},async e=>{
 const reply=e.data?.data();if(!reply?.uid)return;
 const post=e.data.ref.parent.parent;
 const owner=reply.targetReplyId?(await post.collection('replies').doc(reply.targetReplyId).get()).get('uid'):(await post.get()).get('uid');
 if(!owner||owner===reply.uid)return;
 const ref=db.collection('notifications').doc(owner).collection('items').doc('shoutout-'+e.params.reply);
 try{await ref.create({collectionName:'shoutouts',activityId:e.params.week,responseUid:e.params.post,replyId:e.params.reply,senderUid:reply.uid,nickname:reply.nickname||'Someone',emoji:reply.emoji||'💬',text:reply.text||'',read:false,createdAt:FieldValue.serverTimestamp()})}catch(err){if(err.code!==6&&err.code!=='already-exists')throw err}
});
exports.eveningRepsTargetShoutoutReply=onCall({region:REGION,maxInstances:3},async req=>{
 const uid=req.auth?.uid;if(!uid)throw new HttpsError('unauthenticated','Sign in first');
 const {week,post,target,text}=req.data||{};
 if(week!==(()=>{const d=new Date(currentSeoulDate()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)})()||![post,target].every(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x))||typeof text!=='string'||!text.trim()||text.length>500)throw new HttpsError('invalid-argument','Invalid reply');
 const p=db.collection('shoutouts').doc(week).collection('posts').doc(post);
 const [profile,parent,recipient]=await Promise.all([db.collection('publicProfiles').doc(uid).get(),p.get(),p.collection('replies').doc(target).get()]);
 if(!profile.get('nickname')||!profile.get('classTime')||!parent.exists||!recipient.exists)throw new HttpsError('failed-precondition','Profile or reply unavailable');
 const message='@'+(recipient.get('uid')===TEACHER_UID?'Ryan쌤':recipient.get('nickname')||'Student')+' '+text.trim();
 if(message.length>500)throw new HttpsError('invalid-argument','Reply must be 500 characters or fewer');
 await p.collection('replies').add({uid,nickname:profile.get('nickname'),classTime:profile.get('classTime'),emoji:profile.get('emoji')||'😊',text:message,targetReplyId:target,createdAt:FieldValue.serverTimestamp()});return {ok:true};
});
exports.eveningRepsAnnouncement=onCall({maxInstances:3,region:REGION},async req=>{
 ensureTeacher(req);const {category,title,body,id}=req.data||{};
 if(!['reviews','announcements'].includes(category)||typeof title!=='string'||!title.trim()||title.length>100||typeof body!=='string'||body.length>240||typeof id!=='string'||id.length>100)throw new HttpsError('invalid-argument','Invalid announcement');
 return repsNotify(category+'-'+id,category,title,body,category==='reviews'?'index.html#review-stories':'index.html');
});

// Keep the two existing scheduled endpoints deployable without deleting cloud resources.
// Challenge opening stays silent. The upload check and teacher fallback share one daily lock.
exports.eveningRepsDailyChallenge=onSchedule({maxInstances:3,region:REGION,schedule:'0 0 1 1 *',timeZone:'Asia/Seoul'},async ()=>{});
const reviewBase='https://ryanpatricktoomey.github.io/Review-Stories/evening/';
const reviewTimes=['1915','2030'];

async function publishedReview(date,time){
 const url=new URL(date+' Review '+time+'.html',reviewBase);
 const options=()=>({cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 const page=await fetch(url,options());
 if(!page.ok)return false;
 const html=await page.text();
 const match=html.match(/\.src\s*=\s*["']([^"']+\.(?:m4a|mp3)(?:\?[^"']*)?)["']/i);
 if(!match)return false;
 const audio=new URL(match[1],url);
 if(!audio.href.startsWith(reviewBase))return false;
 const file=await fetch(audio,{...options(),method:'HEAD'});
 return file.ok && !/text\/html/i.test(file.headers.get('content-type')||'') &&
  Number(file.headers.get('content-length'))>0 ? audio.pathname : false;
}

// Check the two evening reviews on class nights, and once the following day for late uploads.
function reviewDay(now) {
 const d=new Date(now+'T12:00:00Z'),weekday=d.getUTCDay();
 if([1,4].includes(weekday))return now;
 if([2,5].includes(weekday)){d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);}
 return null;
}
exports.eveningRepsReviewReady=onSchedule({maxInstances:1,region:REGION,schedule:'*/10 * * * 1,2,4,5',timeZone:'Asia/Seoul'},async ()=>{
 const today=currentSeoulDate(),day=reviewDay(today);
 if(!day||day<'2027-01-04')return;
 const hhmm=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
 if(today===day&&hhmm<'21:30')return;
 const [,month,date]=day.split('-');
 const event=await db.collection('repsPushEvents').doc(subId('reviews-'+day)).get();
 if(event.exists)return;
 const files=await Promise.all(reviewTimes.map(time=>publishedReview(Number(month)+'.'+Number(date),time)));
 if(!files.every(Boolean)||new Set(files).size!==reviewTimes.length)return;
 return repsNotify('reviews-'+day,'reviews','저녁반 복습 자료가 준비됐어요! 🌙','오늘의 복습 스토리를 확인해 보세요.','index.html#review-stories',null,day.slice(0,7));
});
const dailyTitle="Today's Reps are ready!";
const dailyBody='오늘의 복습 자료와 데일리 챌린지가 준비됐어요! 💪';
async function dailyStatus(day){
 const [event,challenge]=await Promise.all([
  db.collection('repsPushEvents').doc(subId('reviews-'+day)).get(),
  db.collection('dailyChallenges').doc(day).get()
 ]);
 const now=Date.now();
 const active=challenge.exists && challenge.get('openAt')?.toMillis()<=now && now<challenge.get('closeAt')?.toMillis();
 return {day,active,automatic:true,sent:event.exists,finished:!!event.get('finishedAt'),
  accepted:event.get('sent')||0,failed:event.get('failed')||0,title:dailyTitle,body:dailyBody};
}
exports.eveningRepsDailyStatus=onCall({region:REGION,maxInstances:3},async req=>{
 ensureTeacher(req);
 return dailyStatus(currentSeoulDate());
});
exports.eveningRepsSendDaily=onCall({region:REGION,maxInstances:3},async req=>{
 ensureTeacher(req);
 const day=currentSeoulDate();
 if(req.data?.day!==day)throw new HttpsError('failed-precondition','The date changed. Refresh the dashboard.');
 const state=await dailyStatus(day);
 if(state.sent)return state;
 if(!state.active)throw new HttpsError('failed-precondition','Check that today’s challenge is synced and open.');
 await repsNotify('reviews-'+day,'daily',dailyTitle,dailyBody,'index.html');
 return dailyStatus(day);
});

exports.eveningRepsTestPush=onCall({region:REGION,maxInstances:1},async req=>{
 ensureTeacher(req);
 return repsNotify('test-'+crypto.randomUUID(),'announcements','A Message from Ryan쌤','Reps 알림 테스트입니다!','index.html',req.auth.uid);
});

 // Weekly Hall of Fame: immutable snapshots of closed challenge leaderboards.
async function hallDay(doc){
 const data=doc.data(),close=data.closeAt?.toMillis(),open=data.openAt?.toMillis();
 if(!close||!open)return null;
 if(Date.now()<close)return {date:doc.id,status:Date.now()<open?'upcoming':'active'};
 const ref=db.collection('eveningRepsHallOfFame').doc(doc.id);
 const saved=await ref.get();if(saved.exists)return saved.data();
 const results=await doc.ref.collection('results').where('status','==','finished').get();
 const rows=results.docs.map(d=>d.data()).filter(v=>typeof v.uid==='string'&&Number.isInteger(v.score)&&v.score>=0&&v.score<=10&&Number.isFinite(v.elapsedMs)&&v.elapsedMs>=0).sort((a,b)=>b.score-a.score||a.elapsedMs-b.elapsedMs||a.uid.localeCompare(b.uid));
 const w=rows[0];let winner=null;
 if(w){const profile=await db.collection('publicProfiles').doc(w.uid).get();winner={nickname:String(w.nickname||'Student'),emoji:String(w.emoji||''),classTime:String(profile.get('classTime')||''),score:w.score,elapsedMs:w.elapsedMs};}
 const value={date:doc.id,status:w?'winner':'empty',winner};
 try{await ref.create(value)}catch(e){if(e.code!==6&&e.code!=='already-exists')throw e;return (await ref.get()).data()}
 return value;
}
exports.eveningRepsHallOfFame=onCall({region:REGION,maxInstances:3},async req=>{
 const week=req.data?.week;
 if(typeof week!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(week))throw new HttpsError('invalid-argument','Invalid week');
 const start=new Date(week+'T12:00:00Z');
 if(!Number.isFinite(+start)||start.toISOString().slice(0,10)!==week||start.getUTCDay()!==1||week>currentSeoulDate()||week<'2027-01-04')throw new HttpsError('invalid-argument','Invalid week');
 const end=new Date(+start+7*86400000).toISOString().slice(0,10);
 const docs=await db.collection('dailyChallenges').where('__name__','>=',week).where('__name__','<',end).get();
 return {days:(await Promise.all(docs.docs.map(hallDay))).filter(Boolean)};
});
exports.eveningRepsFinalizeWinners=onSchedule({region:REGION,maxInstances:1,schedule:'5 12 * * *',timeZone:'Asia/Seoul'},async()=>{
 const today=currentSeoulDate(),start=new Date(Date.parse(today+'T12:00:00Z')-35*86400000).toISOString().slice(0,10);
 const docs=await db.collection('dailyChallenges').where('__name__','>=',start).where('__name__','<=',today).get();
 for(const doc of docs.docs){if(doc.get('closeAt')?.toMillis()<=Date.now())await hallDay(doc)}
});



// Dedicated private evening bucket. No default-database or morning bucket access.
exports.eveningRepsPdfAccess=onCall({region:REGION,maxInstances:3,serviceAccount:'974755614972-compute@developer.gserviceaccount.com'},async req=>{
 const uid=req.auth?.uid;
 if(!uid)throw new HttpsError('unauthenticated','Sign in first');
 const {path,action}=req.data||{};
 const match=typeof path==='string'&&path.match(/^lesson-files\/(\d{4}-\d{2})\/(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})\/(FULL|A5|A4)\.pdf$/);
 if(!match||!['read','write'].includes(action)||!validDate(match[2],match[1])||!validDate(match[3],match[1])||match[2]>match[3])throw new HttpsError('invalid-argument','Invalid PDF path');
 const teacher=uid===TEACHER_UID;
 if(action==='write'&&!teacher)throw new HttpsError('permission-denied','Teacher only');
 const month=db.collection('lessonMonths').doc(match[1]);
 if(!teacher){
  const [period,member,pack]=await Promise.all([month.get(),month.collection('members').doc(uid).get(),month.collection('packs').doc(match[2]+'_'+match[3]).get()]);
  const time=Date.now(),start=period.get('startsAt')?.toMillis(),end=period.get('endsAt')?.toMillis();
  if(member.get('active')!==true||!Number.isFinite(start)||!Number.isFinite(end)||time<start||time>=end||!pack.get('versions')?.includes(match[4]))throw new HttpsError('permission-denied','No current lesson access');
 }
 const file=require('firebase-admin/storage').getStorage().bucket('review-stories-f251f-reps-evening').file(path);
 const [url]=await file.getSignedUrl({version:'v4',action:action==='write'?'write':'read',expires:Date.now()+5*60*1000,...(action==='write'?{contentType:'application/pdf'}:{})});
 return {url};
});

// Monthly collections are isolated in the named evening DB and the dedicated private bucket.
const {createMonthlyCollectionHandler}=require('./monthly-collections');
exports.eveningRepsMonthlyCollections=onCall({region:REGION,maxInstances:3,memory:'512MiB',timeoutSeconds:60,serviceAccount:'974755614972-compute@developer.gserviceaccount.com'},createMonthlyCollectionHandler({
 db,bucket:()=>require('firebase-admin/storage').getStorage().bucket('review-stories-f251f-reps-evening'),
 teacherUid:TEACHER_UID,HttpsError,FieldValue,nowMonth:()=>currentSeoulDate().slice(0,7)
}));
