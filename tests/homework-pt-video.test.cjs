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
  segment(app,'const EXERCISE_VIDEO_ALIASES = ', '    async function openFormGuideModal'),context);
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

const directInsights={ptVideoGuides:{squat:[
 {date:'2026-12-18',videoId:'direct:11111111-1111-4111-8111-111111111111'},
 {date:'2026-12-17',videoId:'direct:22222222-2222-4222-8222-222222222222'},
 {date:'2026-12-16',videoId:'direct:33333333-3333-4333-8333-333333333333'},
 {date:'2026-12-15',videoId:'legacy-file-id'},
 {date:'2026-12-14',videoUrl:'https://example.test/legacy'}
]}};
context.filterReadyPtVideoGuides(directInsights,[
 {id:'11111111-1111-4111-8111-111111111111',state:'ready',storage_path:'members/test/one.mp4',size_bytes:10},
 {id:'22222222-2222-4222-8222-222222222222',state:'pending',storage_path:'members/test/two.mp4',size_bytes:10},
 {id:'33333333-3333-4333-8333-333333333333',state:'ready',storage_path:'',size_bytes:0}
]);
assert.deepEqual(directInsights.ptVideoGuides.squat.map(g=>g.videoId||g.videoUrl),[
 'direct:11111111-1111-4111-8111-111111111111','legacy-file-id','https://example.test/legacy'
]);
console.log('PASS: homework PT guides exclude missing, pending and unusable direct videos while preserving legacy references');

const aliasRows=[
 row('2026-12-10',[r('스쿼트','s1'),r('프론트 스쿼트','front')]),
 row('2026-12-11',[r('바벨 백스쿼트','s2'),r('스미스 머신 스쿼트','smith')]),
 row('2026-12-12',[r('Barbell Back Squat','s3'),r('핵 스쿼트','hack')]),
 row('2026-12-13',[r('바벨 스쿼트','s2'),r('고블릿 스쿼트','goblet')]),
 row('2026-12-14',[r('바벨스쿼트','self','homework')]),
 row('2026-12-15',[r('인클라인 벤치프레스','incline'),r('바벨 벤치 프레스','flat')]),
 row('2026-12-19',[r('백스쿼트','same-day')])
];
const aliasInsights=JSON.parse(JSON.stringify(context.buildMemberInsights(aliasRows,date)));
aliasInsights.scheduleAsOf=date;
const ids=name=>Array.from(context.getHomeworkPtGuides(name,date,aliasInsights),g=>g.videoId);
for(const name of ['스쿼트','백 스쿼트','바벨 스쿼트','바벨 백스쿼트','BARBELL BACK SQUAT','barbell-back-squat']){
 assert.deepEqual(ids(name),['s2','s3','s1'],name);
}
assert.deepEqual(ids('프론트 스쿼트'),['front']);
assert.deepEqual(ids('고블릿스쿼트'),['goblet']);
assert.deepEqual(ids('스미스 스쿼트'),['smith']);
assert.deepEqual(ids('핵 스쿼트'),['hack']);
assert.deepEqual(ids('불가리안 스플릿 스쿼트'),[]);
assert.deepEqual(ids('덤벨 스쿼트'),[]);
assert.deepEqual(ids('벤치프레스'),['flat']);
assert.deepEqual(ids('인클라인 벤치프레스'),['incline']);
const mixed=Array.from({length:12},(_,i)=>row('2026-12-'+String(i+1).padStart(2,'0'),[r(i%2?'스쿼트':'바벨 스쿼트','mix'+i)]));
const mixedInsights=JSON.parse(JSON.stringify(context.buildMemberInsights(mixed,date)));
mixedInsights.scheduleAsOf=date;
assert.equal(context.getHomeworkPtGuides('바벨 백스쿼트',date,mixedInsights).length,8);
assert.equal(context.getHomeworkPtGuides('바벨 백스쿼트',date,mixedInsights)[0].videoId,'mix11');
console.log('PASS: squat aliases, newest cross-alias order, deduplication, variation isolation, flat/incline separation and aggregate cap');
