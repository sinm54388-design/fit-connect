import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {buildExerciseSuggestions,filterExerciseSuggestions} from '../cloudflare-assets/fit-exercise-suggestions.mjs';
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
