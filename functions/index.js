'use strict';
// Reps push backend. Deploy separately to Firebase Cloud Functions (Blaze plan).
const crypto = require('node:crypto');
const {onRequest, onCall, HttpsError} = require('firebase-functions/v2/https');
const {defineSecret} = require('firebase-functions/params');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
const webpush = require('web-push');

initializeApp();
const db = getFirestore();
const REGION = 'asia-northeast3';
const ORIGIN = 'https://ryanpatricktoomey.github.io';
const TEACHER_UID = 'VWok43w84cbFLVdn7zB9NeTTVbG2';
const PUBLIC = defineSecret('REPS_VAPID_PUBLIC_KEY');
const PRIVATE = defineSecret('REPS_VAPID_PRIVATE_KEY');
const SUBSCRIPTIONS = 'reviewPushSubscriptions';
const ANNOUNCEMENTS = 'reviewPushAnnouncements';
const currentSeoulDate = () => new Intl.DateTimeFormat('en-CA', {
  timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'
}).format(new Date());
const subId = endpoint => crypto.createHash('sha256').update(endpoint).digest('hex');

function validSubscription(sub) {
  if (!sub || typeof sub !== 'object' || Array.isArray(sub) ||
      typeof sub.endpoint !== 'string' || sub.endpoint.length > 1800 ||
      !sub.keys || typeof sub.keys.p256dh !== 'string' ||
      typeof sub.keys.auth !== 'string') return false;
  try {
    const url = new URL(sub.endpoint);
    // Only standard secure push service endpoints; never fetch arbitrary URLs.
    const host = url.hostname.toLowerCase();
    const permitted = host === 'fcm.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host === 'web.push.apple.com' ||
      host.endsWith('.push.apple.com') ||
      host === 'wns2-pn1p.notify.windows.com' ||
      host.endsWith('.notify.windows.com') ||
      host === 'push.services.mozilla.com';
    return url.protocol === 'https:' && permitted &&
      sub.keys.p256dh.length >= 40 && sub.keys.p256dh.length <= 180 &&
      sub.keys.auth.length >= 12 && sub.keys.auth.length <= 100;
  } catch (_) { return false; }
}

exports.manageReviewPush = onRequest({
  region:REGION,
  cors:[ORIGIN],
  maxInstances:10,
  memory:'256MiB'
}, async (req,res) => {
  res.set('Cache-Control','no-store');
  if(req.method !== 'POST') return res.status(405).json({error:'Method not allowed'});
  if(req.get('origin') !== ORIGIN) return res.status(403).json({error:'Invalid origin'});
  if(Number(req.get('content-length')||0)>6500) return res.status(413).json({error:'Payload too large'});
  const {action,subscription} = req.body || {};
  if(!['subscribe','unsubscribe'].includes(action)||!validSubscription(subscription))
    return res.status(400).json({error:'Invalid push subscription'});
  const id = subId(subscription.endpoint);
  const ref = db.collection(SUBSCRIPTIONS).doc(id);
  try {
    if(action === 'subscribe') {
      await ref.set({
        subscription:{
          endpoint:subscription.endpoint,
          keys:{p256dh:subscription.keys.p256dh,auth:subscription.keys.auth}
        },
        updatedAt:FieldValue.serverTimestamp()
      });
    } else {
      await ref.delete();
    }
    return res.json({ok:true});
  } catch(err) {
    console.error('Subscription update failed',err);
    return res.status(503).json({error:'Subscription unavailable'});
  }
});

function ensureTeacher(request) {
  if(!request.auth || request.auth.uid !== TEACHER_UID)
    throw new HttpsError('permission-denied','Only the Reps teacher can send announcements.');
}

exports.reviewPushStatus = onCall({region:REGION}, async request => {
  ensureTeacher(request);
  const day = currentSeoulDate();
  const snap = await db.collection(ANNOUNCEMENTS).doc(day).get();
  return {day,sent:snap.exists,...(snap.exists?{
    state:snap.get('state')||'processing',
    delivered:snap.get('delivered')||0,
    failed:snap.get('failed')||0
  }:{})};
});

exports.sendReviewReady = onCall({
  region:REGION,
  timeoutSeconds:540,
  memory:'512MiB',
  secrets:[PUBLIC,PRIVATE]
}, async request => {
  ensureTeacher(request);
  const day = currentSeoulDate();
  const ref = db.collection(ANNOUNCEMENTS).doc(day);
  // Atomic create: two clicks, two tabs, or two concurrent requests cannot double-send.
  try {
    await ref.create({day,state:'sending',startedAt:FieldValue.serverTimestamp(),initiatedBy:TEACHER_UID});
  } catch(err) {
    if(err.code === 6 || err.code === 'already-exists') throw new HttpsError('already-exists','Today’s announcement was already started.');
    throw err;
  }
  let delivered=0, failed=0, removed=0, total=0;
  try {
    webpush.setVapidDetails(ORIGIN,PUBLIC.value(),PRIVATE.value());
    // The subscription collection is server-only; never disclose tokens to clients.
    const snap = await db.collection(SUBSCRIPTIONS).get();
    total=snap.size;
    const payload = JSON.stringify({
      title:'📚 Today’s Reviews Are Ready!',
      body:'오늘의 복습 자료가 모두 올라왔어요! 복습하러 오세요.',
      url:'./index.html#review-stories',
      tag:'reps-daily-review-'+day
    });
    const docs=snap.docs;
    for(let offset=0;offset<docs.length;offset+=30){
      const chunk=docs.slice(offset,offset+30);
      await Promise.all(chunk.map(async doc=>{
        try {
          await webpush.sendNotification(doc.data().subscription,payload,{TTL:12*60*60,urgency:'normal'});
          delivered++;
        } catch(err){
          failed++;
          if(err.statusCode===404||err.statusCode===410){
            removed++;
            await doc.ref.delete().catch(()=>{});
          } else {
            console.warn('Push delivery rejected',err.statusCode||err.message);
          }
        }
      }));
    }
    await ref.update({state:failed?'partial':'sent',delivered,failed,removed,total,finishedAt:FieldValue.serverTimestamp()});
    return {day,delivered,failed,removed,total};
  }catch(err){
    await ref.update({state:'error',delivered,failed,total,error:'See Firebase Functions logs',finishedAt:FieldValue.serverTimestamp()}).catch(()=>{});
    console.error('Daily review announcement failed',err);
    throw new HttpsError('internal','Unable to complete notification delivery. Check Firebase Functions logs before retrying.');
  }
});

 
// FCM device registration: authenticated, profile-gated, server-owned tokens.
const {getMessaging}=require('firebase-admin/messaging');
const {onDocumentCreated}=require('firebase-functions/v2/firestore');
const {onSchedule}=require('firebase-functions/v2/scheduler');
const categories=['lessons','reviews','challenge','replies','announcements'];
exports.registerRepsPush=onCall({region:REGION},async req=>{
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
 try{await lock.create({category,createdAt:FieldValue.serverTimestamp()})}catch(e){if(e.code===6)return {duplicate:true};throw e}
 let query=db.collection('repsPushDevices').where('preferences.'+category,'==',true);
 if(uid)query=query.where('uid','==',uid);
 const snap=await query.get(),devices=[];
 const members=month?await db.collection('lessonMonths').doc(month).collection('members').get():null;
 const active=members?new Set(members.docs.filter(d=>d.get('active')===true).map(d=>d.id)):null;
 for(const d of snap.docs)if(!active||active.has(d.get('uid')))devices.push(d);
 let sent=0,failed=0;
 for(let i=0;i<devices.length;i+=500){
 const chunk=devices.slice(i,i+500);
 const result=await getMessaging().sendEachForMulticast({tokens:chunk.map(d=>d.get('token')),data:{title,body,path,tag:id},webpush:{headers:{TTL:'43200'}}});
 sent+=result.successCount;failed+=result.failureCount;
 await Promise.all(result.responses.map((r,j)=>['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(r.error?.code)?chunk[j].ref.delete():Promise.resolve()));
 }
 await lock.update({sent,failed,finishedAt:FieldValue.serverTimestamp()});return {sent,failed};
}
exports.repsLessonPublished=onDocumentCreated({region:REGION,document:'lessonMonths/{month}/packs/{pack}'},async e=>repsNotify('lesson-'+e.params.month+'-'+e.params.pack,'lessons','New Lesson Files Are Ready!','새로운 수업 자료가 올라왔어요!','lesson-files.html',null,e.params.month));
exports.repsReplyPublished=onDocumentCreated({region:REGION,document:'notifications/{uid}/items/{item}'},async e=>repsNotify('reply-'+e.params.uid+'-'+e.params.item,'replies','You\'ve Got a New Reply!','새로운 답글을 확인해 보세요!','english-corner-notifications.html',e.params.uid));
exports.repsAnnouncement=onCall({region:REGION},async req=>{
 ensureTeacher(req);const {category,title,body,id}=req.data||{};
 if(!['reviews','announcements'].includes(category)||typeof title!=='string'||!title.trim()||title.length>100||typeof body!=='string'||body.length>240||typeof id!=='string'||id.length>100)throw new HttpsError('invalid-argument','Invalid announcement');
 return repsNotify(category+'-'+id,category,title,body,category==='reviews'?'index.html#review-stories':'index.html');
});

exports.repsDailyChallenge=onSchedule({region:REGION,schedule:'*/5 12 * * *',timeZone:'Asia/Seoul'},async ()=>{
 const day=currentSeoulDate(),s=await db.collection('dailyChallenges').doc(day).get();
 const now=Date.now(),open=s.get('openAt')?.toMillis(),close=s.get('closeAt')?.toMillis();
 if(!s.exists||!open||!close||now<open||now>=close||now-open>3600000)return;
 return repsNotify('challenge-'+day,'challenge','Today’s Daily Challenge Is LIVE!','지금 도전해 보세요!','daily-challenge.html');
});

exports.repsReviewReady=onSchedule({region:REGION,schedule:'*/5 12-22 * * *',timeZone:'Asia/Seoul'},async ()=>{
 const day=currentSeoulDate(),[y,m,d]=day.split('-'),date=Number(m)+'.'+Number(d);
 const id='reviews-'+day;
 if((await db.collection('repsPushEvents').doc(subId(id)).get()).exists)return;
 const base=ORIGIN+'/Review-Stories/';
 const ready=await Promise.all(['630','715','845','1020','1200'].map(async time=>{
 const res=await fetch(base+encodeURIComponent(date+' Review '+time+'.html'),{cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!res.ok)return false;
 const html=await res.text(),match=html.match(/\.src\s*=\s*["']([^"']+\.(?:m4a|mp3))["']/i);
 if(!match)return false;
 const audio=new URL(match[1],base);if(!audio.href.startsWith(base))return false;
 const a=await fetch(audio,{method:'HEAD',cache:'no-store',signal:AbortSignal.timeout(15000)});
 return a.ok&&Number(a.headers.get('content-length'))>0;
 }));
 if(ready.every(Boolean))return repsNotify(id,'reviews','Today’s Review Stories Are Ready!','오늘의 복습 스토리가 올라왔어요!','index.html#review-stories');
});
