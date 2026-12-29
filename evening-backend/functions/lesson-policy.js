'use strict';
// Pure policy shared by registration and publication; all dates are in Korea.
function seoulDay(now = new Date()) {
  return new Date(+now + 9 * 3600000).toISOString().slice(0, 10);
}
function nextMonth(day) {
  const [year, month] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
}
function validDate(date, month) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    date.startsWith(month + '-') && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
}
function readyPack(pack, month) {
  return !!pack && validDate(pack.start, month) && validDate(pack.end, month) &&
    pack.start <= pack.end && Array.isArray(pack.lessons) && pack.lessons.length > 0 &&
    pack.lessons.every(l => validDate(l.date, month) && l.date >= pack.start && l.date <= pack.end && l.en && l.ko) &&
    ['FULL', 'A5', 'A4'].every(v => pack.versions?.includes(v));
}
function firstLesson(month, savedDate, packs) {
  if (validDate(savedDate, month)) return savedDate;
  return packs.flatMap(p => p.lessons || []).map(l => l.date)
    .filter(d => validDate(d, month)).sort()[0] || null;
}
function mayPublish(pack, month, day) {
  return month === day.slice(0, 7) && readyPack(pack, month) && pack.end >= day;
}
function membershipState(member) {
  return member ? (member.active === true ? 'active' : 'revoked') : 'unregistered';
}
module.exports = {seoulDay, nextMonth, validDate, readyPack, firstLesson, mayPublish, membershipState};

