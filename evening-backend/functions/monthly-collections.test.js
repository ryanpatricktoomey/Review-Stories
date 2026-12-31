const test=require('node:test'),assert=require('node:assert/strict');
const {createMonthlyCollectionHandler}=require('./monthly-collections');
class HttpsError extends Error{constructor(code,message){super(message);this.code=code}}
const payload={month:'2026-12',lessons:[{day:1,week:1,title:'Lesson',ko:'수업',missionTitle:'Talk',full:'<p>Hello</p>',mission:'<p>Talk</p>',review:['b'],patterns:[]}],bank:[{id:'b',day:1,en:'Hello',ko:'안녕'}],examples:[],situations:[],maps:[],aliases:{},patternSections:{}};
function fixture(members,fail=false){
 const data=new Map([['lessonMonths/2026-12',{}],['lessonMonths/2027-01',{}],...Object.entries(members).map(([uid,active])=>['lessonMonths/2026-12/members/'+uid,{active}])]),objects=new Map();
 const snap=path=>({id:path.split('/').at(-1),exists:data.has(path),get:k=>data.get(path)?.[k]});
 const children=path=>[...data.keys()].filter(k=>k.startsWith(path+'/')&&k.split('/').length===path.split('/').length+1).map(snap);
 const collection=path=>({doc:id=>doc(path+'/'+id),get:async()=>({docs:children(path)}),where:(k,op,v)=>({limit:n=>({get:async()=>({docs:children(path).filter(d=>d.get(k)===v).slice(0,n)})})})});
 const doc=path=>({collection:n=>collection(path+'/'+n),get:async()=>snap(path),set:async(v,o)=>data.set(path,{...(o?.merge?data.get(path):{}),...v})});
 const db={collection,runTransaction:async fn=>fn({get:r=>r.get(),set:(r,v)=>r.set(v),create:(r,v)=>r.set(v)})};
 const handler=createMonthlyCollectionHandler({db,bucket:()=>({file:path=>({save:async value=>{if(fail)throw Error('upload failed');objects.set(path,value)},download:async()=>[objects.get(path)]})}),teacherUid:'teacher',HttpsError,FieldValue:{serverTimestamp:()=>0},nowMonth:()=>'2026-12'});
 return {data,objects,activate:(uid,code)=>handler({auth:uid?{uid}:null,data:{action:'activate',code}}),call:(uid,action,month='2026-12',p=payload)=>handler({auth:uid?{uid}:null,data:{action,month,payload:p}})};
}
test('historical enrollment and separate track access',async()=>{
 const day=fixture({student:true,revoked:false}),evening=fixture({eveningStudent:true});
 await assert.rejects(day.call(null,'list'),{code:'unauthenticated'});
 assert.equal((await day.call('student','list')).collections[0].published,false);
 await assert.rejects(day.call('student','get'),{code:'not-found'});
 await assert.rejects(day.call('student','publish'),{code:'permission-denied'});
 await day.call('teacher','publish');await evening.call('teacher','publish');
 assert.equal((await day.call('student','get')).payload.lessons[0].title,'Lesson');
 await assert.rejects(day.call('revoked','get'),{code:'permission-denied'});
 await assert.rejects(evening.call('student','get'),{code:'permission-denied'});
 assert.equal((await evening.call('eveningStudent','get')).payload.month,'2026-12');
 assert.equal((await day.call('revoked','list')).collections.length,0);
 assert.equal((await day.call('teacher','list')).collections.length,2);
 await day.call('teacher','unpublish');await assert.rejects(day.call('student','get'),{code:'not-found'});
});
test('invalid month, invalid payload and failed upload do not publish',async()=>{
 const f=fixture({student:true},true);
 await assert.rejects(f.call('teacher','publish','2027-01',{...payload,month:'2027-01'}),{code:'failed-precondition'});
 await assert.rejects(f.call('teacher','publish','2026-12',{...payload,month:'2026-11'}),{code:'invalid-argument'});
 await assert.rejects(f.call('teacher','publish'),/upload failed/);
 assert.equal(f.data.has('monthlyCollectionIndex/2026-12'),false);
});

test('code alone unlocks the exact month; hidden months remain hidden',async()=>{
 const day=fixture({revoked:false,existing:true}),evening=fixture({});
 day.data.set('lessonCodes/2026-12',{code:'day-december-test'});
 day.data.set('lessonCodes/2027-01',{code:'day-january-test'});
 evening.data.set('lessonCodes/2026-12',{code:'eve-december-test'});
 assert.equal((await day.call('new','list')).collections.length,0);
 await assert.rejects(day.activate(null,'day-december-test'),{code:'unauthenticated'});
 await assert.rejects(evening.activate('new','day-december-test'),{code:'permission-denied'});
 assert.equal((await day.activate('new','day-december-test')).month,'2026-12');
 assert.equal((await day.call('new','list')).collections.length,1);
 assert.equal((await day.activate('existing','day-december-test')).month,'2026-12');
 await assert.rejects(day.activate('revoked','day-december-test'),{code:'permission-denied'});
 assert.equal(day.data.get('lessonMonths/2026-12/members/revoked').active,false);
 await day.activate('new','day-january-test');
 assert.equal((await day.call('new','list')).collections.length,2);
 assert.equal((await evening.call('new','list')).collections.length,0);
});
test('ambiguous codes fail safely; bad attempts are throttled',async()=>{
 const f=fixture({});
 f.data.set('lessonCodes/2026-12',{code:'duplicate-test'});
 f.data.set('lessonCodes/2027-01',{code:'duplicate-test'});
 await assert.rejects(f.activate('new','duplicate-test'),{code:'permission-denied'});
 for(let i=0;i<4;i++)await assert.rejects(f.activate('new','incorrect-test'),{code:'permission-denied'});
 await assert.rejects(f.activate('new','incorrect-test'),{code:'resource-exhausted'});
 assert.equal((await f.call('new','list')).collections.length,0);
});
