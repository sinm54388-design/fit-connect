const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const base = fs.existsSync('cloudflare-assets/fit-app.js') ? 'cloudflare-assets/' : '';
const app = fs.readFileSync(base+'fit-app.js','utf8');
const worker = fs.readFileSync('cloudflare-worker.js','utf8');
const segment = (src, start, end) => src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
const context=vm.createContext({});
vm.runInContext(segment(worker,'function shiftDay(', '// Read-only trainer dashboard')+
  segment(worker,'function weekMonday(', 'async function memberRowsAscending')+
  segment(worker,'function buildMemberInsights(', 'async function handleRecords')+
  segment(app,'function getHomeworkPtGuides(', '    async function openFormGuideModal'),context);
const r=(name,videoId,routineType='pt',note='')=>({name,videoId,routineType,note});
const row=(date,routines)=>({date,data:{routines}});
const date='2026-12-19';
const rows=[
 row('2026-12-10',[r('랫 풀다운','old','pt','old note'),r('스쿼트','squat')]),
 row('2026-12-13',[r('랫풀다운','latest','pt','최근 코칭')]),
 row('2026-12-14',[r('랫풀다운','latest','pt','중복 영상')]),
 row('2026-12-15',[r('랫풀다운','self','homework'),r('랫풀다운','')]),
 row('2026-12-19',[r('랫풀다운','same-day')])
];
const insights=JSON.parse(JSON.stringify(context.buildMemberInsights(rows,date)));
insights.scheduleAsOf=date;
const guides=JSON.parse(JSON.stringify(context.getHomeworkPtGuides(' 랫 풀다운 ',date,insights)));
assert.deepEqual(guides.map(g=>g.videoId),['latest','old']);
assert.equal(guides[0].date,'2026-12-14');
assert.equal(guides[0].note,'중복 영상');
assert.equal(context.getHomeworkPtGuides('스쿼트',date,insights)[0].videoId,'squat');
assert.equal(context.getHomeworkPtGuides('없는 운동',date,insights).length,0);
assert.equal(context.getHomeworkPtGuides('constructor',date,insights).length,0);
assert.equal(context.getHomeworkPtGuides('랫풀다운','2026-12-18',insights).length,0);
assert.equal(context.getHomeworkPtGuides('랫풀다운',date,{scheduleAsOf:date}).length,0);
const other=JSON.parse(JSON.stringify(context.buildMemberInsights([row('2026-12-15',[r('랫풀다운','other')])],date)));
other.scheduleAsOf=date;
assert.equal(context.getHomeworkPtGuides('랫풀다운',date,other)[0].videoId,'other');
const many=Array.from({length:12},(_,i)=>row('2026-12-'+String(i+1).padStart(2,'0'),[r('랫풀다운','v'+i)]));
assert.equal(context.buildMemberInsights(many,date).ptVideoGuides['랫풀다운'].length,8);
assert.equal(context.buildMemberInsights([row('2026-12-18',[{name:'레그프레스',videoUrl:'https://example.test/clip'}])],date).ptVideoGuides['레그프레스'][0].videoUrl,'https://example.test/clip');
assert.ok(app.includes('지난 PT 수업 영상 보기'));
assert.ok(app.includes('id="fg-pt-guide"'));
console.log('PASS: prior PT only, newest order, dedup, exact name, date guard, own member input, bounded history, URL-only legacy reference, card and chooser wiring');
