import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {buildExerciseSuggestions,filterExerciseSuggestions,formatRoutineReference} from '../cloudflare-assets/fit-exercise-suggestions.mjs';
const date='2026-12-19';
const w=readFileSync(new URL('../cloudflare-worker.js',import.meta.url),'utf8');
const section=(a,b)=>w.slice(w.indexOf(a),w.indexOf(b,w.indexOf(a)));
const ctx=vm.createContext({});
vm.runInContext(section('function shiftDay(','// Read-only trainer dashboard')+section('function weekMonday(','async function memberRowsAscending')+section('function buildMemberInsights(','async function handleRecords'),ctx);
const row=(date,routines)=>({date,data:{routines}});
const r=(name,routineType,weight,videoId)=>({name,routineType,weight,reps:12,videoId});
const raw=ctx.buildMemberInsights([
 row('2026-12-11',[r('바벨 백스쿼트','pt',40,'video1')]),
 row('2026-12-12',[r('스미스 스쿼트','pt',30)]),
 row('2026-12-16',[r('바벨 백스쿼트','homework',50),r('신규 개인 운동','homework',5)]),
 row('2026-12-17',[r('레그프레스','pt',80)]),
],date);
const insights=JSON.parse(JSON.stringify(raw));insights.scheduleAsOf=date;
const list=buildExerciseSuggestions(insights,date);
assert.deepEqual(list.map(e=>e.name),['레그프레스','스미스 스쿼트','바벨 백스쿼트','신규 개인 운동']);
const back=list.find(e=>e.name==='바벨 백스쿼트');
assert.equal(back.ptDate,'2026-12-11');
assert.equal(back.date,'2026-12-16');
assert.equal(back.weight,50);
assert.equal(back.video,true);
assert.equal(list.find(e=>e.name==='스미스 스쿼트').video,false);
assert.deepEqual(filterExerciseSuggestions(list,'백 스쿼트').map(e=>e.name),['바벨 백스쿼트']);
assert.deepEqual(filterExerciseSuggestions([{name:'스쿼트'},{name:'프론트 스쿼트'}],'바벨 백스쿼트').map(e=>e.name),['스쿼트']);
assert.deepEqual(filterExerciseSuggestions([{name:'벤치프레스'},{name:'인클라인 벤치프레스'}],'플랫 바벨 벤치프레스').map(e=>e.name),['벤치프레스']);
assert.deepEqual(filterExerciseSuggestions(list,'스쿼트').map(e=>e.name),['스미스 스쿼트','바벨 백스쿼트']);
assert.equal(filterExerciseSuggestions(list,'없음').length,0);
assert.equal(buildExerciseSuggestions(insights,'2026-12-18').length,0);
assert.equal(buildExerciseSuggestions({status:'error'},date).length,0);
assert.equal(buildExerciseSuggestions({status:'success',scheduleAsOf:date,exerciseLibrary:[{name:'미래 운동',lastDate:'2026-12-20'}]},date).length,0);
assert.deepEqual(buildExerciseSuggestions({status:'success',scheduleAsOf:date,exerciseLibrary:[{name:'다른 회원 운동',lastDate:'2026-12-18'}]},date).map(e=>e.name),['다른 회원 운동']);
console.log('PASS: prior exact names, PT ordering, weights, video flag, search, date and response isolation');
// Verify the real DOM-building helper with lightweight element objects.
class El {
 constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.value='';this.disabled=false;this.textContent='';}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 setAttribute(){}
 addEventListener(type,fn){this.listeners[type]=fn;}
 fire(type){this.listeners[type]?.();}
}
globalThis.document={createElement:tag=>new El(tag)};
const {mountExerciseSuggestions}=await import('../cloudflare-assets/fit-exercise-suggestions.mjs');
const input=new El('input'),root=new El('div');let picked='';
const picker=mountExerciseSuggestions(root,{input,onChoose:name=>{picked=name;input.value=name;}});
picker.setEntries(list);
assert.equal(root.children[1].children.length,3);
input.value='백 스쿼트';input.fire('input');
assert.equal(root.children[1].children.length,1);
root.children[1].children[0].fire('click');
assert.equal(picked,'바벨 백스쿼트');
picker.setLocked(true);
assert.equal(root.children[1].children[0].disabled,true);
input.value='';picker.setEntries([], 'loading');
assert.equal(root.children[1].children.length,0);
picker.setEntries([{name:'다른 회원 운동',date:'2026-12-15'}]);
assert.equal(root.children[1].children[0].children[0].children[0].textContent,'다른 회원 운동');
console.log('PASS: suggestion UI filtering, exact name selection, lock state, member list replacement');

// Real previous PT and personal records retain exact per-set combinations and completion state.
const mixedRaw=ctx.buildMemberInsights([
 row('2026-12-10',[{name:'스쿼트',routineType:'pt',weight:60,reps:10,sets:4,setDetails:[{weight:40,reps:12},{weight:40,reps:12},{weight:60,reps:8},{weight:60,reps:8}]}]),
 row('2026-12-12',[{name:'스쿼트',routineType:'homework',weight:50,reps:10,sets:3,completedSets:[true,true,false]}]),
 row('2026-12-16',[{name:'스쿼트',routineType:'homework',weight:70,reps:5,sets:3,completedSets:[false,false,false]}]),
 row(date,[{name:'스쿼트',routineType:'pt',weight:100,reps:1,sets:1}]),
 row('2026-12-18',[{name:'푸시업',routineType:'homework',weight:0,reps:15,sets:2,completedSets:[false,false]}])
],date);
const mixedData=JSON.parse(JSON.stringify(mixedRaw));mixedData.scheduleAsOf=date;
const mixedList=buildExerciseSuggestions(mixedData,date), squat=mixedList.find(x=>x.name==='스쿼트');
assert.equal(squat.ptRecord.date,'2026-12-10');
assert.deepEqual(squat.ptRecord.groups,[{weight:40,reps:12,sets:2},{weight:60,reps:8,sets:2}]);
assert.equal(squat.homeworkRecord.date,'2026-12-12');
assert.match(formatRoutineReference(squat.ptRecord),/40kg × 12회 × 2세트 \/ 60kg × 8회 × 2세트/);
assert.match(formatRoutineReference(squat.homeworkRecord),/50kg × 10회 × 3세트 · 2\/3세트 완료/);
assert.match(formatRoutineReference(mixedList.find(x=>x.name==='푸시업').homeworkRecord),/0kg × 15회 × 2세트 · 0\/2세트 완료/);
picker.setLocked(false);input.value='스쿼트';picker.setEntries(mixedList);
const lines=root.children[1].children[0].children[0].children.map(node=>node.textContent);
assert.ok(lines.some(line=>line.startsWith('PT 12/10')));
assert.ok(lines.some(line=>line.startsWith('개인운동 12/12')));
console.log('PASS: separate previous PT/homework, mixed sets, completion status, no same-day reference, visible UI');

vm.runInContext(section('async function buildWorkoutHistory(','// Weekly/monthly reports'),ctx);
const history=await ctx.buildWorkoutHistory(async()=>[
 {record_date:'2026-12-18',routines:[{name:'스쿼트',routineType:'homework',weight:50,reps:10,sets:3,completedSets:[true,true,true]}]},
 {record_date:'2026-12-17',routines:[{name:'벤치프레스',routineType:'pt',weight:40,reps:12,sets:2,setDetails:[{weight:30,reps:12},{weight:40,reps:8}],completedSets:[true,true]}]}
],'fixture',date,'2026-12');
assert.equal(history.previous['스쿼트'].sets,'3');
assert.equal(history.previous['스쿼트'].type,'homework');
assert.equal(history.previous['벤치프레스'].mixed,true);
assert.equal(history.previous['벤치프레스'].sets,'');
console.log('PASS: actual previous-record API uniform versus mixed reuse');
