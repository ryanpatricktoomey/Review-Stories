'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {seoulDay,nextMonth,validDate,readyPack,firstLesson,mayPublish,membershipState}=require('./lesson-policy');
const pack={start:'2027-01-04',end:'2027-01-08',lessons:[{date:'2027-01-04',en:'Hello',ko:'안녕'}],versions:['A4','A5','FULL']};
test('Seoul year rollover',()=>{
 assert.equal(seoulDay(new Date('2026-12-31T14:59:59Z')),'2026-12-31');
 assert.equal(seoulDay(new Date('2026-12-31T15:00:00Z')),'2027-01-01');
 assert.equal(nextMonth('2026-12-26'),'2027-01');
 assert.equal(nextMonth('2027-01-01'),'2027-02');
});
test('first lesson date from teacher or actual schedule',()=>{
 assert.equal(firstLesson('2027-01','2027-01-04',[]),'2027-01-04');
 assert.equal(firstLesson('2027-01',null,[pack]),'2027-01-04');
 assert.equal(firstLesson('2027-01',null,[]),null);
 assert.equal(validDate('2027-02-30','2027-02'),false);
});
test('month boundary and complete pack only',()=>{
 assert.equal(readyPack(pack,'2027-01'),true);
 assert.equal(mayPublish(pack,'2027-01','2026-12-26'),false);
 assert.equal(mayPublish(pack,'2027-01','2027-01-01'),true);
 assert.equal(mayPublish(pack,'2027-01','2027-01-09'),false);
 assert.equal(mayPublish({...pack,versions:['FULL','A4']},'2027-01','2027-01-01'),false);
 assert.equal(mayPublish({...pack,lessons:[]},'2027-01','2027-01-01'),false);
});
test('revoked state cannot be treated as absent',()=>{
 assert.equal(membershipState(null),'unregistered');
 assert.equal(membershipState({active:false}),'revoked');
 assert.equal(membershipState({active:true}),'active');
});

