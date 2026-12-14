import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {recordFeedbackDraft} from './cloudflare-assets/fit-coach-detail.mjs';
const source=fs.readFileSync('cloudflare-worker.js','utf8');
const date='2026-12-14';
const key='internal/coach-automation/latest-v1.json';
function fixture(){
  let saved;
  const calls=[];
  const fetch=async(url,options)=>{
    const u=new URL(url);calls.push([u.pathname,options.method||'GET']);
    if(u.pathname.endsWith('/fit_ai_briefings'))return Response.json([{briefing_date:date,briefing:'Fixture briefing',generated_at:date}]);
    if(u.pathname.endsWith('/fit_members'))return Response.json([{id:'one',name:'PRIVATE NAME'}]);
    if(u.pathname.endsWith('/fit_daily_records'))return Response.json([{member_id:'one',record_date:date,routines:[{completedSets:[true]}]}]);
    if(u.pathname.endsWith('/fit_direct_videos'))return Response.json(u.searchParams.has('storage_path')?[{storage_path:'r2/private.mp4',size_bytes:100},{storage_path:'r2/missing.mp4',size_bytes:100}]:[{member_id:'one',feedback:'',mime:'video/mp4'}]);
    if(u.pathname.endsWith('/fit_columns'))return Response.json([{category:'트레이닝'}]);
    if(u.pathname.endsWith('/fit_coach_feedback')||u.pathname.endsWith('/fit_meal_feedback'))return Response.json([]);
    throw Error('unexpected '+u.pathname);
  };
  const env={TRAINER_PASSWORD:'coach-test',MEMBER_SESSION_SECRET:'fixture-secret-with-more-than-32-chars',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SECRET_KEY:'fixture',FIT_MEDIA:{
    async head(path){return path.includes('missing')?null:{size:100};},
    async put(path,data){assert.equal(path,key);saved=data;},
    async get(path){assert.equal(path,key);return saved?{text:async()=>saved}:null;}
  }};
  return {env,calls,fetch,getSaved:()=>saved};
}
async function worker(f){
  const mod=new vm.SourceTextModule(source,{context:vm.createContext({fetch:f.fetch,URL,Response,Request,Headers,TextEncoder,TextDecoder,AbortSignal,performance,crypto,btoa,atob})});
  await mod.link(()=>{});await mod.evaluate();return mod.namespace.default;
}
function send(w,f,extra={},origin='https://fixture.test'){
  return w.fetch(new Request('https://fixture.test/api/records',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({action:'coachAutomationStatus',date,...extra})}),f.env);
}
test('automation API is coach-only and cross-origin requests are denied before any read',async()=>{
  const f=fixture(),w=await worker(f);
  assert.equal((await send(w,f)).status,403);
  assert.equal((await send(w,f,{password:'wrong'})).status,403);
  assert.equal((await send(w,f,{session:'fake'})).status,403);
  assert.equal((await send(w,f,{password:'coach-test'},'https://other.test')).status,403);
  assert.equal(f.calls.length,0);
});
test('manual run returns real aggregate findings and an independent AI briefing, never writes records',async()=>{
  const f=fixture(),w=await worker(f);
  const res=await send(w,f,{password:'coach-test',run:true});
  assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
  const result=await res.json();
  assert.equal(result.briefing.briefing,'Fixture briefing');assert.equal(result.report.checks.members.active,1);
  assert.equal(result.report.checks.media.missing,1);assert.equal(result.report.checks.media.sample,2);
  assert.deepEqual(result.report.checks.magazine.missing,['영양/식단','회복/습관']);
  assert.equal(f.calls.every(c=>c[1]==='GET'),true);
  assert.ok(!JSON.stringify(result.report).includes('PRIVATE NAME'));assert.equal(f.getSaved(),undefined);
});
test('cron writes one bounded aggregate snapshot and coach can retrieve it',async()=>{
  const f=fixture(),w=await worker(f);let job;
  await w.scheduled({scheduledTime:Date.parse(date+'T03:00:00Z')},f.env,{waitUntil(p){job=p;}});
  await job;const report=JSON.parse(f.getSaved());
  assert.equal(report.date,date);assert.ok(!f.getSaved().includes('PRIVATE NAME'));assert.ok(!f.getSaved().includes('private.mp4'));
  const res=await send(w,f,{password:'coach-test'});assert.deepEqual((await res.json()).report,report);
});
test('feedback draft uses observed records only and does not infer nutrition or completed homework',()=>{
  assert.equal(recordFeedbackDraft('diet',[],[]),'');
  assert.match(recordFeedbackDraft('diet',[],[{label:'아침'}]),/아침 식단/);
  assert.equal(recordFeedbackDraft('workout',[{name:'스쿼트',routineType:'homework',completedSets:[false]}],[]),'');
  assert.match(recordFeedbackDraft('workout',[{name:'스쿼트',routineType:'pt'}],[]),/스쿼트/);
});
