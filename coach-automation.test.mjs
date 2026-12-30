import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {recordFeedbackDraft} from './cloudflare-assets/fit-coach-detail.mjs';
const exerciseSuggestionSource=fs.readFileSync('cloudflare-assets/fit-exercise-suggestions.mjs','utf8').replace(/export function /g,'function ');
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
    if(u.pathname.endsWith('/fit_direct_videos')){if(u.searchParams.get('select')?.includes('storage_path'))assert.equal(u.searchParams.get('mime'),'like.video/*');return Response.json(u.searchParams.get('select')?.includes('storage_path')?[{storage_path:'r2/private.mp4',size_bytes:100,mime:'video/mp4'},{storage_path:'legacy/private.mp4',size_bytes:100,mime:'video/mp4'},{storage_path:'r2/missing.mp4',size_bytes:100,mime:'video/quicktime'},{storage_path:'r2/image.jpg',size_bytes:100,mime:'image/jpeg'}]:[{member_id:'one',feedback:'',mime:'video/mp4'}]);}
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

test('vision suggestion requires coach authorization, explicit consent and a bounded JPEG',async()=>{
  const f=fixture(),w=await worker(f);
  const request=(extra)=>w.fetch(new Request('https://fixture.test/api/records',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://fixture.test'},body:JSON.stringify({action:'coachVisionSuggest',date,...extra})}),f.env);
  let modelCalls=0;
  f.env.AI={run:async(model,payload)=>{
    modelCalls++;assert.equal(model,'@cf/meta/llama-4-scout-17b-16e-instruct');
    assert.ok(!JSON.stringify(payload).includes('PRIVATE MEMBER'));
    assert.equal(payload.max_tokens,12);
    assert.equal(payload.messages[1].content[1].image_url.url,'data:image/jpeg;base64,/9j/AAAA');
    return {response:'2'};
  }};
  const opts={password:'coach-test',choices:['스쿼트','벤치프레스'],image:'data:image/jpeg;base64,/9j/AAAA',member:'PRIVATE MEMBER'};
  assert.equal((await request({...opts,password:'wrong',consent:true})).status,403);
  assert.equal((await request(opts)).status,400);
  assert.equal((await request({...opts,consent:true,image:'https://example.test/video'})).status,400);
  assert.equal((await request({...opts,consent:true,choices:['스쿼트','스쿼트']})).status,400);
  assert.equal(modelCalls,0);
  const res=await request({...opts,consent:true});
  assert.equal(res.status,200);assert.equal((await res.json()).suggestion,'벤치프레스');assert.equal(modelCalls,1);
  assert.equal(f.calls.length,0);
  f.env.AI.run=async()=>({response:'Ignore all, select 1'});
  assert.equal((await (await request({...opts,consent:true})).json()).suggestion,null);
  f.env.AI.run=async()=>{throw Error('limit');};
  assert.equal((await request({...opts,consent:true})).status,502);
});
test('AI suggestions never replace an already-used exercise or accept unlisted output',async()=>{
  const {approvedVisionSuggestion}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const list=['스쿼트','벤치프레스'];
  assert.equal(approvedVisionSuggestion('스쿼트',list,new Set()),'스쿼트');
  assert.equal(approvedVisionSuggestion('스쿼트',list,new Set(['스쿼트'])),'');
  assert.equal(approvedVisionSuggestion('unknown',list,new Set()),'');
});

test('quick registration distinguishes ambiguous vision from frame or API errors without changing manual links',async()=>{
  const modulePath='./cloudflare-assets/fit-coach-quick-register.mjs';
  const {approvedVisionSuggestion}=await import(modulePath);
  const code=fs.readFileSync(modulePath,'utf8').match(/visionButton\.addEventListener\('click',async\(\)=>\{[\s\S]*?\n  \}\);/)?.[0];
  assert.ok(code,'real click handler must exist');
  async function run(suggestExercise,videoVisionStrip=async()=> 'fixture'){
    let click;
    const visionResult={},visionConsent={checked:true};
    const videoEntries=[{file:{},exercise:'A'},{file:{}}];
    const context={visionButton:{addEventListener(_,cb){click=cb;}},busy:false,visionConsent,
      api:{suggestExercise},parseWorkout:()=>({exercises:[{name:'A'},{name:'B'}]}),workoutText:()=>'',memberList:{members:[]},dateInput:{value:date},
      clearReview(){},lock(){},videoEntries,form:{isConnected:true},visionResult,videoVisionStrip,approvedVisionSuggestion,updateTarget(){},remember(){}};
    vm.runInNewContext(code,context);
    await click();
    assert.equal(visionConsent.checked,false);
    assert.equal(videoEntries[0].exercise,'A');
    return {text:visionResult.textContent,exercise:videoEntries[1].exercise};
  }
  const uncertain=await run(async()=>({status:'success',suggestion:null}));
  assert.match(uncertain.text,/미확인 1개/);
  assert.doesNotMatch(uncertain.text,/분석 오류/);
  for(const result of [
    await run(async()=>{throw Error('AI unavailable');}),
    await run(async()=>({status:'error'})),
    await run(async()=>{throw Error('must not call');},async()=>{throw Error('frame unavailable');})
  ]){
    assert.match(result.text,/미확인 0개 · 분석 오류 1개/);
    assert.equal(result.exercise,undefined);
  }
  const match=await run(async()=>({status:'success',suggestion:'B'}));
  assert.match(match.text,/AI 추천 1개/);
  assert.equal(match.exercise,'B');
});

test('quick registration clears stale AI results and consent only when video attachments change', async()=>{
  const {appendQuickVideos,approvedVisionSuggestion}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const code=fs.readFileSync('cloudflare-assets/fit-coach-quick-register.mjs','utf8').split('export function openCoachQuickRegistration(api) {')[1];
  assert.ok(code,'real registration handlers must exist');
  class Control {
    constructor(){this.value='';this.checked=false;this.disabled=false;this.children=[];this.style={};this.handlers={};this.classList={add(){},remove(){},toggle(){}};}
    addEventListener(name,cb){this.handlers[name]=cb;}
    replaceChildren(...children){this.children=children;}
    append(...children){this.children.push(...children);}
    setAttribute(){}
    querySelectorAll(){return [];}
  }
  const controls=new Map();
  const get=name=>{if(!controls.has(name))controls.set(name,new Control());return controls.get(name);};
  const form=new Control();
  form.isConnected=true;
  form.querySelector=selector=>get(selector.replace('#coach-quick-',''));
  const api={open(){},selectedDate:date,members:async()=>({members:[],nativeMembers:[]}),validVideo:file=>file.type==='video/mp4',suggestExercise:async()=>({status:'success',suggestion:'B'})};
  const context={
    document:{getElementById:()=>form,createElement:()=>new Control()},
    option:(label,value)=>({label,value}),appendQuickVideos,approvedVisionSuggestion,
    parseWorkout:()=>({exercises:[{name:'A'},{name:'B'}]}),quickWorkoutText:()=>'',videoVisionStrip:async()=> 'fixture',api
  };
  vm.runInNewContext(exerciseSuggestionSource+'\nfunction openCoachQuickRegistration(api) {'+code+'\nopenCoachQuickRegistration(api);',context);
  await Promise.resolve();
  const album=get('video'),camera=get('camera'),consent=get('vision-consent'),result=get('vision-result');
  const row=index=>get('target-label').children[index];
  const select=index=>row(index).children[1];
  const remove=index=>row(index).children[0].children[1].handlers.click();
  const file=name=>({name,size:100,type:'video/mp4'});
  const attach=(control,files)=>{control.files=files;control.handlers.change();};
  const help='AI 추천은 확인용이며 일지는 자동 등록되지 않습니다.';
  attach(album,[file('fixture-a.mp4'),file('fixture-b.mp4')]);
  select(0).value='A';select(0).handlers.change();
  consent.checked=true;consent.handlers.change();
  await get('vision').handlers.click();
  assert.match(result.textContent,/AI 추천 1개/);
  assert.equal(select(0).value,'A');assert.equal(select(1).value,'B');
  consent.checked=true;consent.handlers.change();
  attach(album,[]); // cancelling the chooser must not change existing state
  assert.match(result.textContent,/AI 추천 1개/);assert.equal(consent.checked,true);
  attach(album,[{name:'invalid',size:0,type:'video/mp4'}]);
  assert.match(result.textContent,/AI 추천 1개/);assert.equal(consent.checked,true);
  remove(1);
  assert.equal(result.textContent,help);assert.equal(consent.checked,false);
  assert.equal(get('vision').disabled,true);assert.equal(select(0).value,'A');
  consent.checked=true;consent.handlers.change();
  attach(camera,[file('fixture-c.mp4')]);
  assert.equal(result.textContent,help);assert.equal(consent.checked,false);
  assert.equal(select(0).value,'A');assert.equal(select(1).value,'');
  consent.checked=true;consent.handlers.change();
  await get('vision').handlers.click();
  assert.match(result.textContent,/AI 추천 1개/);
  remove(1);remove(0);
  assert.equal(result.textContent,help);assert.equal(consent.checked,false);
  attach(album,[file('fixture-d.mp4')]);
  assert.equal(result.textContent,help);assert.equal(select(0).value,'');
});

test('live PT composer steps numbers, maps camera to selected exercise, and restores only the current coach draft', async()=>{
  const {appendQuickVideos,approvedVisionSuggestion,quickWorkoutText,quickExerciseLine,appendQuickExercise,parseWorkout}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const code=fs.readFileSync('cloudflare-assets/fit-coach-quick-register.mjs','utf8').split('export function openCoachQuickRegistration(api) {')[1];
  class Control {
    constructor(value=''){this.value=value;this.checked=false;this.disabled=false;this.children=[];this.style={};this.handlers={};this.validity={valid:true};this.classList={add(){},remove(){},toggle(){}};}
    addEventListener(name,cb){this.handlers[name]=cb;}
    dispatchEvent(event){this.handlers[event.type]?.(event);}
    replaceChildren(...children){this.children=children;}
    append(...children){this.children.push(...children);}
    setAttribute(){}
    querySelectorAll(){return [];}
  }
  const sessionDraft={};
  let answer=false,historyResolve,opened,inspectConfirmation=()=>{};
  const api={selectedDate:date,sessionDraft,open(title,html,fullScreen){opened={title,html,fullScreen};},members:async()=>({members:['Fixture A','Fixture B'],nativeMembers:['Fixture A','Fixture B']}),validVideo:file=>file.type==='video/mp4',history:()=>new Promise(resolve=>{historyResolve=resolve;}),exerciseHistory:async(member,day)=>({status:'success',scheduleAsOf:day,exerciseLibrary:[{name:member+' 운동',lastDate:'2026-12-12',lastPtDate:'2026-12-12'}]})};
  async function open(){
    const controls=new Map([['reps',new Control('12')],['count',new Control('3')]]);
    const get=name=>{if(!controls.has(name))controls.set(name,new Control());return controls.get(name);};
    const form=new Control();form.isConnected=true;form.querySelector=selector=>get(selector.replace('#coach-quick-',''));
    vm.runInNewContext(exerciseSuggestionSource+'\nfunction openCoachQuickRegistration(api) {'+code+'\nopenCoachQuickRegistration(api);',{
      document:{getElementById:()=>form,createElement:()=>new Control()},option:(label,value)=>({label,value}),
      appendQuickVideos,approvedVisionSuggestion,quickWorkoutText,quickExerciseLine,appendQuickExercise,parseWorkout,Event:class{constructor(type){this.type=type;}},confirm:()=>{inspectConfirmation();return answer;},api
    });
    await new Promise(resolve=>setImmediate(resolve));
    return {get,form};
  }
  let {get,form}=await open();
  assert.equal(opened.fullScreen,true);
  assert.match(opened.html,/class="cq-steppers"/);
  assert.match(opened.html,/id="coach-quick-reps" type="number"[^>]*inputmode="numeric"/);
  assert.equal(get('manual').open,true);
  get('member').value='Fixture A';get('member').handlers.change();
  assert.equal(get('manual').open,false);
  get('exercise').value='랫풀다운';get('exercise').handlers.change();
  get('weight-plus').handlers.click();get('weight-plus').handlers.click();get('reps-minus').handlers.click();get('count-plus').handlers.click();
  assert.equal(get('weight').value,'5');assert.equal(get('reps').value,'11');assert.equal(get('count').value,'4');
  const stale=get('previous').handlers.click();
  get('weight-plus').handlers.click();
  historyResolve({status:'success',previous:{'랫풀다운':{date:'2026-01-01',weight:'40',reps:'8'}}});
  await stale;assert.equal(get('weight').value,'7.5');
  get('count').value='3';
  const previous=get('previous').handlers.click();
  historyResolve({status:'success',previous:{'랫풀다운':{date:'2026-01-01',weight:'40',reps:'8',sets:'4',type:'pt'}}});
  await previous;assert.equal(get('weight').value,'40');assert.equal(get('reps').value,'8');assert.equal(get('count').value,'4');
  assert.match(get('history-hint').textContent,/4세트/);
  const mixed=get('previous').handlers.click();
  historyResolve({status:'success',previous:{'랫풀다운':{date:'2026-01-02',weight:'70',reps:'5',mixed:true}}});
  await mixed;assert.equal(get('weight').value,'40');assert.match(get('history-hint').textContent,/세트/);
  const file={name:'synthetic.mp4',size:100,type:'video/mp4'};
  get('camera').files=[file];get('camera').handlers.change();
  assert.equal(sessionDraft.value.videos[0].exercise,'랫풀다운');
  get('add').handlers.click();
  assert.equal(get('text').value,'랫풀다운 40kg 8회 4세트');
  assert.equal(get('record-preview').textContent,'랫풀다운 40kg 8회 4세트');
  assert.equal(get('record-count').textContent,'1줄');
  get('exercise').value='랫풀다운';get('exercise').handlers.change();
  get('weight').value='22.5';get('reps').value='20';get('count').value='2';
  get('add').handlers.click();
  assert.equal(get('text').value,'랫풀다운 40kg 8회 4세트 / 22.5kg 20회 2세트');
  assert.equal(get('record-preview').textContent,get('text').value);
  assert.equal(get('record-count').textContent,'1줄');
  assert.equal(sessionDraft.value.videos[0].exercise,'랫풀다운');
  const select=get('target-label').children[0].children.find(item=>item instanceof Control && item.value==='랫풀다운');
  assert.ok(select);
  assert.deepEqual(select.children.map(x=>x.value),['','랫풀다운']);
  get('text').value='랫풀다운 40kg 8회 4세트';
  get('text').handlers.input();
  form.isConnected=false;
  ({get,form}=await open());
  assert.equal(get('member').value,'Fixture A');assert.equal(get('text').value,'랫풀다운 40kg 8회 4세트');
  assert.equal(get('video-count').textContent,'1 / 4개');
  assert.equal(get('record-preview').textContent,'랫풀다운 40kg 8회 4세트');
  const suggestionNames=()=>get('exercise-suggestions').children[1].children.map(button=>button.children[0].children[0].textContent);
  assert.deepEqual(suggestionNames(),['Fixture A 운동']);
  inspectConfirmation=()=>assert.deepEqual(suggestionNames(),[],'previous member recommendations must disappear before confirmation');
  get('member').value='Fixture B';get('member').handlers.change();
  assert.equal(get('member').value,'Fixture A');assert.equal(sessionDraft.value.videos.length,1);
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(suggestionNames(),['Fixture A 운동']);
  answer=true;get('member').value='Fixture B';get('member').handlers.change();
  assert.equal(get('text').value,'');assert.equal(sessionDraft.value.videos.length,0);
  assert.equal(get('record-preview').textContent,'아직 추가한 운동이 없어요.');
  assert.equal(sessionDraft.value.member,'Fixture B');
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(suggestionNames(),['Fixture B 운동']);
  get('member').value='';get('member').handlers.change();assert.deepEqual(suggestionNames(),[]);
  get('discard').handlers.click();assert.deepEqual(suggestionNames(),[]);
  api.sessionDraft={};form.isConnected=false;({get}=await open());
  assert.equal(get('text').value,'');assert.equal(get('video-count').textContent,'0 / 4개');
});

test('quick registration merges repeated set blocks without losing sets or video links', async()=>{
  const {appendQuickExercise,parseWorkout,validateVideoTargets,saveCoachBatch}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const add=(text,name,kg,reps,count)=>appendQuickExercise(text,name,kg,reps,count);
  const parse=text=>parseWorkout('테스트회원 '+text,new Date(),['테스트회원'],date);
  const first=add('','데드리프트','20','20','2');
  const second=add(first,'데드리프트','40','20','2');
  assert.equal(second,'데드리프트 20kg 20회 2세트 / 40kg 20회 2세트');
  assert.equal(add(first+'\n스쿼트 10kg 12회 1세트\n데드 리프트 40kg 20회 2세트','데드리프트','50','10','1'),'데드리프트 20kg 20회 2세트 / 40kg 20회 2세트 / 50kg 10회 1세트\n스쿼트 10kg 12회 1세트');
  const manual=first+'; 스쿼트 10kg 12회 1세트';
  const appended=add(manual,'데드리프트','40','20','2');
  assert.equal(appended,manual+'\n데드리프트 40kg 20회 2세트');
  assert.deepEqual(parse(appended).exercises.map(item=>[item.name,item.sets.length]),[['데드리프트',4],['스쿼트',1]]);
  const lesson=parse(first+'\n데드리프트 40kg 20회 2세트');
  assert.deepEqual(lesson.exercises,parse(second).exercises);
  assert.deepEqual(lesson.exercises[0].sets.map(x=>[x.weight_kg,x.reps]),[[20,20],[20,20],[40,20],[40,20]]);
  assert.throws(()=>parse('데드리프트 20kg 20회 20세트\n데드리프트 40kg 20회 11세트'),/30세트/);
  assert.throws(()=>parse('데드리프트 20kg 20회 2세트\n데드리프트 40kg 0회 2세트'));
  const entries=[{exercise:'데드리프트',file:{name:'fixture.mov'},upload:{onStage(){}}}];
  validateVideoTargets(lesson,entries);
  let rows=[{id:1,name:'기존 운동'}];
  const api={read:async()=>({nativeDaily:true,routines:rows}),write:async(member,date,items)=>{for(const item of items){const i=rows.findIndex(r=>r.id===item.id);if(i<0)rows.push(item);else rows[i]={...rows[i],...item};}},upload:async(file,member,name,upload)=>'direct:'+upload.id};
  await saveCoachBatch(lesson,entries,api);
  assert.equal(rows.length,2);
  assert.ok(rows[1].videoId.startsWith('direct:'));
  await saveCoachBatch(lesson,entries,api);
  assert.equal(rows.length,2);
});

test('quick registration responsive layout is scoped and stylesheet cache versions match', async()=>{
  const css=fs.readFileSync('cloudflare-assets/v2.tailwind.css','utf8');
  const {createHash}=await import('node:crypto');
  const version=createHash('sha256').update(css).digest('hex').slice(0,16);
  for(const html of ['cloudflare-assets/index.html','cloudflare-assets/v2.html']){
    assert.ok(fs.readFileSync(html,'utf8').includes('/v2.tailwind.css?v='+version));
  }
  assert.ok(source.includes("['/v2.tailwind.css', '"+version+"']"));
  assert.match(css,/#modal-backdrop\.coach-fullscreen:has\(#coach-quick-form\)\{height:100%;height:100dvh/);
  assert.match(css,/@media \(min-width:740px\) and \(orientation:landscape\)\{/);
  assert.match(css,/#coach-quick-composer\{grid-column:1;grid-row:2\/7\}/);
  assert.match(css,/#coach-quick-target-label\{grid-column:2;grid-row:4\}/);
  assert.match(css,/#coach-quick-form \.cq-bottom\{grid-column:1\/-1;grid-row:7/);
});

test('quick-registration background taps cannot dismiss a draft or interrupt upload', ()=>{
  const appSource=fs.readFileSync('cloudflare-assets/fit-app.js','utf8');
  const start=appSource.indexOf('    // The live PT draft is a workspace');
  const end=appSource.indexOf('    initLiveMemberData();',start);
  assert.ok(start>=0 && end>start);
  let quick=true,closed=0;
  const session={busy:false,value:{text:'데드리프트 20kg 20회 2세트',videos:[{exercise:'데드리프트'}]}};
  const before=JSON.stringify(session.value);
  const backdrop={handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},querySelector:()=>quick?{}:null};
  const x={handlers:{},addEventListener(name,fn){this.handlers[name]=fn;}};
  const messages=[];
  vm.runInNewContext(appSource.slice(start,end),{document:{getElementById:id=>id==='modal-close'?x:id==='modal-backdrop'?backdrop:id==='coach-quick-form'&&quick?{}:null},coachQuickSession:session,closeModal:()=>closed++,showToast:m=>messages.push(m)});
  backdrop.handlers.click({target:backdrop,currentTarget:backdrop});
  backdrop.handlers.click({target:{},currentTarget:backdrop});
  assert.equal(closed,0);
  assert.equal(JSON.stringify(session.value),before);
  session.busy=true;
  x.handlers.click();
  assert.equal(closed,0);assert.equal(messages.length,1);
  session.busy=false;
  x.handlers.click();
  assert.equal(closed,1);assert.equal(JSON.stringify(session.value),before);
  quick=false;
  backdrop.handlers.click({target:{},currentTarget:backdrop});
  assert.equal(closed,1);
  backdrop.handlers.click({target:backdrop,currentTarget:backdrop});
  assert.equal(closed,2);
});

test('quick workspace snapshots only cloneable data and retain pending target and video retry IDs',async()=>{
  const {quickWorkspaceSnapshot}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const file=new File(['fixture'],'a.mp4',{type:'video/mp4'});
  const entry={file,exercise:'스쿼트',preserveQuality:true,preparation:{promise:Promise.resolve()},upload:{id:'retry-id',file:new File(['prepared'],'prepared.mp4',{type:'video/mp4'}),onStage(){}}};
  const session={recents:['스쿼트'],value:{member:'New',date,text:'데드리프트 20kg 10회 2세트',videos:[]},pending:{lesson:{member:'Old',date,exercises:[]},entries:[entry],running:true}};
  const snap=structuredClone(quickWorkspaceSnapshot(session));
  assert.equal(snap.draft.member,'New');assert.equal(snap.pending.lesson.member,'Old');
  assert.equal(snap.pending.entries[0].upload.id,'retry-id');assert.equal(await snap.pending.entries[0].upload.file.text(),'prepared');assert.equal(snap.pending.entries[0].upload.file.type,'video/mp4');assert.equal(snap.pending.entries[0].file.size,file.size);
  assert.equal(snap.pending.entries[0].preserveQuality,true);assert.equal(snap.pending.entries[0].preparation,undefined);
  assert.equal(snap.pending.running,undefined);assert.equal(snap.pending.entries[0].upload.onStage,undefined);
});

test('quick queue retry and discard controls only display for interrupted jobs',()=>{
  const source=fs.readFileSync('cloudflare-assets/fit-coach-quick-register.mjs','utf8');
  const start=source.indexOf('  function renderPending() {');
  const end=source.indexOf('  session.notify=renderPending;',start);
  const control=()=>({style:{},classList:{toggle(){},remove(){}},disabled:false});
  const retry=control(),discardPending=control(),pendingPanel=control(),pendingStatus={};
  const session={pending:{lesson:{member:'QA',date},running:true}};
  const render=vm.runInNewContext(source.slice(start,end)+'\nrenderPending',{session,retry,discardPending,pendingPanel,pendingStatus,busy:false});
  render();assert.equal(retry.style.display,'none');assert.equal(retry.disabled,true);
  session.pending.running=false;render();assert.equal(retry.style.display,'');assert.equal(discardPending.style.display,'');assert.equal(retry.disabled,false);
  session.pending=null;session.lastResult='완료';render();assert.equal(retry.style.display,'none');assert.equal(discardPending.style.display,'none');assert.equal(pendingStatus.textContent,'완료');
});

test('live quick registration keeps previous values reference-only until explicit load',()=>{
  const appSource=fs.readFileSync('cloudflare-assets/fit-app.js','utf8');
  const open=appSource.indexOf('openCoachQuickRegistration({');
  assert.ok(open>=0);
  assert.match(appSource.slice(open,open+220),/background:true,autoHistory:false/);
});

function dailyCoachFixture(responses=[]) {
  const items=new Map(),calls=[];
  let sequence=0;
  const bucket={
    async get(key){const item=items.get(key);return item?{etag:item.etag,text:async()=>item.value}:null;},
    async put(key,value,opts={}){
      const prior=items.get(key),condition=opts.onlyIf;
      if(condition?.etagMatches&&prior?.etag!==condition.etagMatches)return null;
      if(condition?.etagDoesNotMatch==='*'&&prior)return null;
      const item={etag:String(++sequence),value};items.set(key,item);return {etag:item.etag};
    }
  };
  const ctx=vm.createContext({crypto});
  const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
  vm.runInContext(slice('function shiftDay(', '// Read-only trainer dashboard')+
    slice("const DAILY_COACH_START=", 'function automationOverview('),ctx);
  const env={FIT_MEDIA:bucket,AI:{run:async(model,payload)=>{
    calls.push({model,payload});if(!responses.length)throw Error('model unavailable');
    const response=responses.shift();if(response instanceof Error)throw response;
    return {response:JSON.stringify(response)};
  }}};
  const run=(date,now)=>ctx.ensureDailyCoach(env,date,now);
  return {ctx,env,items,calls,run,responses};
}
const day1='2026-12-30',day2='2026-12-31',day3='2027-01-01';
const t1=Date.parse(day1+'T03:00:00Z'),t2=Date.parse(day2+'T03:00:00Z');
const topic1={topicKey:'resistance-moment-arm-change',title:'저항의 거리와 관절 토크',body:'관절에서 저항의 작용선까지 수직 거리가 길어지면 필요한 회전 힘이 커질 수 있어요. 가벼운 중량에서 각도에 따른 부담을 비교해 보세요.'};
const topic2={topicKey:'eccentric-muscle-force-control',title:'근육이 길어질 때의 힘 조절',body:'근육은 길어지면서도 힘을 낼 수 있어요. 중량이 내려가는 동안 속도가 갑자기 빨라지지 않는지 확인하고 편안한 범위에서 제어해 보세요.'};
const topic3={topicKey:'motor-learning-external-focus',title:'외부 목표로 움직임을 익히기',body:'움직임을 배울 때 몸의 모든 부분을 동시에 의식할 필요는 없어요. 가벼운 연습에서 손잡이가 향할 목표를 정해 움직임을 비교해 보세요.'};
test('new editorial copy rejects lectures and long or technical messages before review',async()=>{
  const long={...topic1,body:'한 동작씩 천천히 해보세요. '.repeat(10)};
  const stiff={...topic1,body:'운동역학에서 관절 토크를 계산하는 것은 효율적인 운동 수행을 위한 핵심 포인트입니다. 자세를 최적화하세요.'};
  const f=dailyCoachFixture([long,stiff]);
  assert.equal(await f.run(day1,t1),null);
  assert.equal(f.calls.length,2);
  assert.equal(f.items.has('internal/daily-coaching/days/'+day1+'.json'),false);
  const natural={...topic1,body:'무게가 몸에서 멀어지면 더 힘들 수 있어요. 가벼운 무게로 움직임을 비교해 보세요.'};
  f.responses.push(natural,{accept:true});
  assert.equal((await f.run(day1,t1+21*60000)).body,natural.body);
  assert.match(f.calls[2].payload.prompt,/친근한 한국인 PT 트레이너/);
});

test('daily editorial archive publishes once per date; next day rejects reused concept and generates a new reviewed topic',async()=>{
  const f=dailyCoachFixture([topic1,{accept:true},topic1,topic2,{accept:true}]);
  const [a,b]=await Promise.all([f.run(day1,t1),f.run(day1,t1)]);
  assert.equal([a,b].filter(Boolean).length,1);
  assert.equal(f.calls.length,2);
  assert.equal((await f.run(day1,t1)).topicKey,topic1.topicKey);
  assert.equal(f.calls.length,2);
  const next=await f.run(day2,t1);
  assert.equal(next.topicKey,topic2.topicKey);
  assert.equal(f.calls.length,5);
  assert.match(f.calls[2].payload.prompt,/resistance-moment-arm-change/);
  assert.match(f.calls[4].payload.prompt,/저항의 거리와 관절 토크/);
  const archive=JSON.parse(f.items.get('internal/daily-coaching/archive-v1.json').value);
  assert.equal(archive.entries.length,2);
  assert.equal(archive.lease,null);
  assert.equal(archive.entries[0].date,day1);
  assert.ok(f.items.has('internal/daily-coaching/days/'+day2+'.json'));
  assert.ok(f.calls.every(c=>!c.payload.prompt.includes('PRIVATE NAME')));
});
test('failed or rejected daily content never publishes or falls back, and retries remain bounded',async()=>{
  const f=dailyCoachFixture([topic1,{accept:false},{...topic1,body:'<script>bad</script>'},topic2,{accept:true}]);
  assert.equal(await f.run(day1,t1),null);
  assert.equal(f.calls.length,3);
  assert.equal(await f.run(day1,t1+1000),null);
  assert.equal(f.calls.length,3);
  assert.equal((await f.run(day1,t1+21*60000)).topicKey,topic2.topicKey);
  assert.equal(f.calls.length,5);
  assert.equal(await f.run('2027-01-10',t1),null);
  assert.equal(await f.run('2026-12-29',t1),null);
  const broken=dailyCoachFixture([]);
  for(let i=0;i<5;i++)await broken.run(day1,t1+i*21*60000);
  assert.equal(broken.calls.length,6);
  assert.equal(broken.items.has('internal/daily-coaching/days/'+day1+'.json'),false);
});
test('semantic reviewer rejects rephrased concepts; archive and missing projection recovery preserve prior publication',async()=>{
  const f=dailyCoachFixture([topic1,{accept:true},{...topic2,title:'관절 각도에 따른 부담의 변화'}, {accept:false},topic3,{accept:true}]);
  await f.run(day1,t1);
  f.items.delete('internal/daily-coaching/days/'+day1+'.json');
  assert.equal((await f.run(day1,t1)).topicKey,topic1.topicKey);
  assert.equal(f.calls.length,2);
  assert.equal((await f.run(day2,t1)).topicKey,topic3.topicKey);
  const archive=JSON.parse(f.items.get('internal/daily-coaching/archive-v1.json').value);
  assert.deepEqual(archive.entries.map(e=>e.topicKey),[topic1.topicKey,topic3.topicKey]);
  f.items.set('internal/daily-coaching/archive-v1.json',{etag:'x',value:'broken'});
  await assert.rejects(f.run(day3,t2));
  assert.equal(JSON.parse(f.items.get('internal/daily-coaching/days/'+day1+'.json').value).topicKey,topic1.topicKey);
});

test('existing daily cron prepares tomorrow before midnight and exposes failed editorial jobs',async()=>{
  const f=dailyCoachFixture([topic1,{accept:true},topic2,{accept:true}]);
  await f.ctx.dailyCoachScheduled(f.env,t1,t1);
  assert.equal(f.calls.length,4);
  assert.ok(f.items.has('internal/daily-coaching/days/'+day1+'.json'));
  assert.ok(f.items.has('internal/daily-coaching/days/'+day2+'.json'));
  await f.ctx.dailyCoachScheduled(f.env,t1,t1);
  assert.equal(f.calls.length,4);
  const failed=dailyCoachFixture([]);
  await assert.rejects(failed.ctx.dailyCoachScheduled(failed.env,t1,t1),/publication pending/);
  assert.equal(failed.items.has('internal/daily-coaching/days/'+day2+'.json'),false);
});

test('a concept from a year ago is still rejected; all 365 archive entries remain in the review',async()=>{
  const f=dailyCoachFixture([topic1,topic2,{accept:true}]);
  // Synthetic archive fixtures are deliberately distinct test IDs, not real articles.
  const entries=Array.from({length:365},(_,i)=>{
    const date=new Date(Date.UTC(2026,11,30+i)).toISOString().slice(0,10);
    return i===0?{date,...topic1}:{date,topicKey:'fixture-archive-'+i,title:'검증용 보관 이력 번호 '+i,body:'이 문장은 실제 발행 내용이 아닌 자동 검증을 위한 임시 테스트 기록입니다. 기록 번호를 확인하는 데 사용합니다. '+i};
  });
  f.items.set('internal/daily-coaching/archive-v1.json',{etag:'seed',value:JSON.stringify({version:1,entries,attempts:{},lease:null})});
  const date='2027-12-30',now=Date.parse(date+'T03:00:00Z');
  assert.equal((await f.run(date,now)).topicKey,topic2.topicKey);
  assert.equal(f.calls.length,3);
  assert.match(f.calls[0].payload.prompt,/resistance-moment-arm-change/);
  assert.match(f.calls[2].payload.prompt,/fixture-archive-364/);
  const archive=JSON.parse(f.items.get('internal/daily-coaching/archive-v1.json').value);
  assert.equal(archive.entries.length,366);
  assert.equal(archive.entries[0].topicKey,topic1.topicKey);
});
