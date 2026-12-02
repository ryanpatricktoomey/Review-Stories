'use strict';
// Reps push backend. Deploy separately to Firebase Cloud Functions (Blaze plan).
const crypto = require('node:crypto');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
initializeApp();
const db = getFirestore();
const REGION = 'asia-northeast3';
const ORIGIN = 'https://ryanpatricktoomey.github.io';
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
exports.registerRepsPush=onCall({maxInstances:3,region:REGION},async req=>{
 const uid=req.auth?.uid;if(!uid)throw new HttpsError('unauthenticated','Sign in first');
 const {token,preferences,remove}=req.data||{};
 if(typeof token!=='string'||token.length<20||token.length>4096)throw new HttpsError('invalid-argument','Invalid token');
 const ref=db.collection('repsPushDevices').doc(subId(token));
 if(remove){await db.runTransaction(async t=>{const s=await t.get(ref);if(s.get('uid')===uid)t.delete(ref)});return {ok:true}}
 const p=await db.collection('publicProfiles').doc(uid).get();
 if(!p.get('nickname')||!p.get('classTime'))throw new HttpsError('failed-precondition','Complete your profile');
 await ref.set({uid,token,preferences:Object.fromEntries(categories.map(k=>[k,preferences?.[k]===true])),updatedAt:FieldValue.serverTimestamp()});
 return {ok:true};
});
async function repsNotify(id,category,title,body,path,uid=null,month=null){
 const lock=db.collection('repsPushEvents').doc(subId(id));
 try{await lock.create({category,createdAt:FieldValue.serverTimestamp()})}catch(e){if(e.code===6||e.code==='already-exists')return {duplicate:true};throw e}
 let query=db.collection('repsPushDevices').where('preferences.'+category,'==',true);
 if(uid)query=db.collection('repsPushDevices').where('uid','==',uid);
 const snap=await query.get(),devices=[];
 const members=month?await db.collection('lessonMonths').doc(month).collection('members').get():null;
 const active=members?new Set(members.docs.filter(d=>d.get('active')===true).map(d=>d.id)):null;
 for(const d of snap.docs)if(d.get('preferences.'+category)===true&&(!active||active.has(d.get('uid'))))devices.push(d);
 let sent=0,failed=0;
 for(let i=0;i<devices.length;i+=500){
 const chunk=devices.slice(i,i+500);
 const result=await getMessaging().sendEachForMulticast({tokens:chunk.map(d=>d.get('token')),data:{title,body,path,tag:id},webpush:{headers:{TTL:'43200'}}});
 sent+=result.successCount;failed+=result.failureCount;
 await Promise.all(result.responses.map((r,j)=>['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(r.error?.code)?chunk[j].ref.delete():Promise.resolve()));
 }
 await lock.update({sent,failed,finishedAt:FieldValue.serverTimestamp()});return {sent,failed};
}
exports.repsLessonPublished=onDocumentCreated({maxInstances:3,region:REGION,document:'lessonMonths/{month}/packs/{pack}'},async e=>repsNotify('lesson-'+e.params.month+'-'+e.params.pack,'lessons','New Lesson Files Are Ready!','새로운 수업 자료가 올라왔어요!','lesson-files.html',null,e.params.month));
exports.repsReplyPublished=onDocumentCreated({maxInstances:3,region:REGION,document:'notifications/{uid}/items/{item}'},async e=>repsNotify('reply-'+e.params.uid+'-'+e.params.item,'replies','You\'ve Got a New Reply!','새로운 답글을 확인해 보세요!','english-corner-notifications.html',e.params.uid));
exports.repsShoutoutReply=onDocumentCreated({maxInstances:3,region:REGION,document:'shoutouts/{week}/posts/{post}/replies/{reply}'},async e=>{
 const reply=e.data?.data();if(!reply?.uid)return;
 const post=e.data.ref.parent.parent;
 const owner=reply.targetReplyId?(await post.collection('replies').doc(reply.targetReplyId).get()).get('uid'):(await post.get()).get('uid');
 if(!owner||owner===reply.uid)return;
 const ref=db.collection('notifications').doc(owner).collection('items').doc('shoutout-'+e.params.reply);
 try{await ref.create({collectionName:'shoutouts',activityId:e.params.week,responseUid:e.params.post,replyId:e.params.reply,senderUid:reply.uid,nickname:reply.nickname||'Someone',emoji:reply.emoji||'💬',text:reply.text||'',read:false,createdAt:FieldValue.serverTimestamp()})}catch(err){if(err.code!==6&&err.code!=='already-exists')throw err}
});
exports.repsTargetShoutoutReply=onCall({region:REGION,maxInstances:3},async req=>{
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
exports.repsAnnouncement=onCall({maxInstances:3,region:REGION},async req=>{
 ensureTeacher(req);const {category,title,body,id}=req.data||{};
 if(!['reviews','announcements'].includes(category)||typeof title!=='string'||!title.trim()||title.length>100||typeof body!=='string'||body.length>240||typeof id!=='string'||id.length>100)throw new HttpsError('invalid-argument','Invalid announcement');
 return repsNotify(category+'-'+id,category,title,body,category==='reviews'?'index.html#review-stories':'index.html');
});

exports.repsDailyChallenge=onSchedule({maxInstances:3,region:REGION,schedule:'*/5 12 * * *',timeZone:'Asia/Seoul'},async ()=>{
 const day=currentSeoulDate(),s=await db.collection('dailyChallenges').doc(day).get();
 const now=Date.now(),open=s.get('openAt')?.toMillis(),close=s.get('closeAt')?.toMillis();
 if(!s.exists||!open||!close||now<open||now>=close||now-open>3600000)return;
 return repsNotify('challenge-'+day,'challenge','Today’s Daily Challenge Is LIVE!','지금 도전해 보세요!','index.html?dailyChallenge=1');
});

exports.repsReviewReady=onSchedule({maxInstances:3,region:REGION,schedule:'*/5 12-22 * * *',timeZone:'Asia/Seoul'},async ()=>{
 const day=currentSeoulDate(),[y,m,d]=day.split('-'),date=Number(m)+'.'+Number(d);
 const id='reviews-'+day;
 if(!(await db.collection('dailyChallenges').doc(day).get()).exists)return;
 if((await db.collection('repsPushEvents').doc(subId(id)).get()).exists)return;
 const base=ORIGIN+'/Review-Stories/';
 const ready=await Promise.all(['630','715','845','1020','1200'].map(async time=>{
 const res=await fetch(base+encodeURIComponent(date+' Review '+time+'.html'),{cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!res.ok)return false;
 const html=await res.text(),match=html.match(/\.src\s*=\s*["']([^"']+\.(?:m4a|mp3))["']/i);
 if(!match)return false;
 const audio=new URL(match[1],base);if(!audio.href.startsWith(base))return false;
 const a=await fetch(audio,{method:'HEAD',cache:'no-store',signal:AbortSignal.timeout(15000)});
 return a.ok&&!String(a.headers.get('content-type')).includes('text/html')&&Number(a.headers.get('content-length'))>0;
 }));
 if(ready.every(Boolean))return repsNotify(id,'reviews','Today’s Review Stories Are Ready!','오늘의 복습 스토리가 올라왔어요!','index.html#review-stories');
});

exports.repsTestPush=onCall({region:REGION,maxInstances:1},async req=>{
 ensureTeacher(req);
 return repsNotify('test-'+crypto.randomUUID(),'announcements','A Message from Ryan쌤','Reps 알림 테스트입니다!','index.html',req.auth.uid);
});

 // Weekly Hall of Fame: immutable snapshots of closed challenge leaderboards.
async function hallDay(doc){
 const data=doc.data(),close=data.closeAt?.toMillis(),open=data.openAt?.toMillis();
 if(!close||!open)return null;
 if(Date.now()<close)return {date:doc.id,status:Date.now()<open?'upcoming':'active'};
 const ref=db.collection('repsHallOfFame').doc(doc.id);
 const saved=await ref.get();if(saved.exists)return saved.data();
 const results=await doc.ref.collection('results').where('status','==','finished').get();
 const rows=results.docs.map(d=>d.data()).filter(v=>typeof v.uid==='string'&&Number.isInteger(v.score)&&v.score>=0&&v.score<=10&&Number.isFinite(v.elapsedMs)&&v.elapsedMs>=0).sort((a,b)=>b.score-a.score||a.elapsedMs-b.elapsedMs||a.uid.localeCompare(b.uid));
 const w=rows[0];let winner=null;
 if(w){const profile=await db.collection('publicProfiles').doc(w.uid).get();winner={nickname:String(w.nickname||'Student'),emoji:String(w.emoji||''),classTime:String(profile.get('classTime')||''),score:w.score,elapsedMs:w.elapsedMs};}
 const value={date:doc.id,status:w?'winner':'empty',winner};
 try{await ref.create(value)}catch(e){if(e.code!==6&&e.code!=='already-exists')throw e;return (await ref.get()).data()}
 return value;
}
exports.repsHallOfFame=onCall({region:REGION,maxInstances:3},async req=>{
 const week=req.data?.week;
 if(typeof week!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(week))throw new HttpsError('invalid-argument','Invalid week');
 const start=new Date(week+'T12:00:00Z');
 if(!Number.isFinite(+start)||start.toISOString().slice(0,10)!==week||start.getUTCDay()!==1||week>currentSeoulDate()||week<'2026-01-01')throw new HttpsError('invalid-argument','Invalid week');
 const end=new Date(+start+7*86400000).toISOString().slice(0,10);
 const docs=await db.collection('dailyChallenges').where('__name__','>=',week).where('__name__','<',end).get();
 return {days:(await Promise.all(docs.docs.map(hallDay))).filter(Boolean)};
});
exports.repsFinalizeWinners=onSchedule({region:REGION,maxInstances:1,schedule:'5 12 * * *',timeZone:'Asia/Seoul'},async()=>{
 const today=currentSeoulDate(),start=new Date(Date.parse(today+'T12:00:00Z')-35*86400000).toISOString().slice(0,10);
 const docs=await db.collection('dailyChallenges').where('__name__','>=',start).where('__name__','<=',today).get();
 for(const doc of docs.docs){if(doc.get('closeAt')?.toMillis()<=Date.now())await hallDay(doc)}
});
