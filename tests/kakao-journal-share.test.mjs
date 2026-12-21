import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {changedJournalKinds} from '../cloudflare-assets/fit-coach-detail.mjs';
const app=fs.readFileSync(new URL('../cloudflare-assets/fit-app.js',import.meta.url),'utf8');
const quick=fs.readFileSync(new URL('../cloudflare-assets/fit-coach-quick-register.mjs',import.meta.url),'utf8');
const detail=fs.readFileSync(new URL('../cloudflare-assets/fit-coach-detail.mjs',import.meta.url),'utf8');
const src=app.slice(app.indexOf('    const coachJournalNoticeKey'),app.indexOf('    async function copyMemberLink'));
const now=Date.now();
const ctx=vm.createContext({});
vm.runInContext(src+'\nObject.assign(globalThis,{normalizeJournalNotices,addJournalNotices,journalNoticeText,journalNoticeId})',ctx);
const json=x=>JSON.parse(JSON.stringify(x));
test('notice queue deduplicates per member/date/kind, including already sent',()=>{
  let records=json(ctx.addJournalNotices([], '테스트A','2026-12-21',['pt','pt','homework'],now));
  assert.equal(records.length,2);
  records.find(r=>r.kind==='pt').status='sent';
  records=json(ctx.addJournalNotices(records,'테스트A','2026-12-21',['pt'],now));
  assert.equal(records.length,2);assert.equal(records.find(r=>r.kind==='pt').status,'sent');
  records=json(ctx.addJournalNotices(records,'테스트B','2026-12-21',['pt'],now));
  records=json(ctx.addJournalNotices(records,'테스트A','2026-12-22',['pt'],now));
  assert.equal(records.length,4);
});
test('queue expiry, invalid rows and credential stripping',()=>{
  const row={member:'테스트A',date:'2026-12-21',kind:'pt',created:now,status:'pending',token:'SECRET',url:'https://example.test/#token=SECRET'};
  const records=json(ctx.normalizeJournalNotices([row,row,{...row,member:'expired',created:now-15*86400000},{...row,kind:'invalid'},{...row,status:'unknown'}],now));
  assert.equal(records.length,1);assert.deepEqual(Object.keys(records[0]).sort(),['created','date','kind','member','status']);assert.ok(!JSON.stringify(records).includes('SECRET'));
});
test('messages reference the exact member, journal date and kind',()=>{
  const row={member:'테스트B',date:'2026-12-21',kind:'homework'};
  const link='https://fit-connect.example/?date=2026-12-21#name=test&token=fixture';
  const message=ctx.journalNoticeText(row,link);
  assert.match(message,/테스트B 회원님/);assert.match(message,/개인운동 숙제/);assert.ok(message.endsWith(link));
  assert.doesNotMatch(message,/다음 수업/);
});
test('only changed or added workout categories queue notices; feedback or deletion alone does not',()=>{
  const a={id:1,name:'스쿼트',routineType:'pt',weight:'20'},b={id:2,name:'레그프레스',routineType:'homework',weight:'10'};
  assert.deepEqual(changedJournalKinds([a,b],[a,b]),[]);
  assert.deepEqual(changedJournalKinds([a,b],[a]),[]);
  assert.deepEqual(changedJournalKinds([a],[a,b]),['homework']);
  assert.deepEqual(changedJournalKinds([a,b],[{...a,weight:'25'},b]),['pt']);
  assert.deepEqual(changedJournalKinds([a,b],[{...a,videoId:'direct:fixture'},b]),['pt']);
  assert.deepEqual(changedJournalKinds([a,b],[a,{...b,completedSets:[true]}]),[]);
});
test('both successful save routes enqueue after verification; no automatic share or fake delivery receipt',()=>{
  assert.match(quick,/await persist\(\);api\.onSaved\(job\.lesson\.date,job\.lesson\)/);
  assert.match(quick,/api\.onSaved\(lesson\.date,lesson\)/);
  assert.match(detail,/savedFeedback\?\.status !== 'success'[\s\S]*?onJournalSaved\?\.\(kinds\)/);
  assert.match(app,/queueCoachJournalNotices\(lesson\.member,date,\['pt'\]\)/);
  assert.match(src,/share\.onclick=async\(\)=>/);
  assert.match(src,/await navigator\.share\(\{text:message\}\)/);
  assert.match(src,/AbortError/);
  assert.match(src,/sent\.onclick=\(\)=>/);
  assert.match(src,/resolveMemberToken\(row\.member\)/);
  assert.match(app,/localStorage\.removeItem\(coachJournalNoticeKey\)/);
  assert.match(app,/noticeMessage\.value=''/);
});
test('share preview resolves current member only; cancel is not sent; explicit confirmation marks one row',async()=>{
  const row={member:'테스트A',date:'2026-12-21',kind:'pt',created:now,status:'pending'};
  const other={...row,member:'테스트B'};
  let stored=JSON.stringify([row,other]), resolved=[], exchanged=[], copied=[], cancelled=true;
  const elements=new Map(['back','status','message','share','copy','sent'].map(id=>['#journal-notice-'+id,{disabled:true,value:'',textContent:''}]));
  const root={isConnected:true,querySelector:s=>elements.get(s)||{textContent:''}};
  const doc={getElementById:id=>id==='journal-notice-preview'?root:id==='modal-backdrop'?{classList:{contains:()=>true}}:null};
  const runtime=vm.createContext({state:{appMode:'coach',isLive:true,trainerPassword:'fixture'},coachLoginVersion:1,document:doc,
    localStorage:{getItem:()=>stored,setItem:(_,value)=>{stored=value}},window:{confirm:()=>true,location:{origin:'https://example.test'}},
    openModal(){},escapeHtml:s=>s,showToast(){},renderAll(){},closeModal(){},
    resolveMemberToken:async member=>{resolved.push(member);return 'fixture-'+member},
    memberLinkUrl:(_,member,token,date)=>'https://example.test/?date='+date+'#name='+member+'&token='+token,
    navigator:{share:async({text})=>{if(cancelled)throw Object.assign(new Error('cancel'),{name:'AbortError'});exchanged.push(text)}},
    copyTextSafe:async text=>{copied.push(text);return true}});
  vm.runInContext(src+'\nglobalThis.preview=openCoachJournalNotice;',runtime);
  await runtime.preview(row);
  assert.deepEqual(resolved,['테스트A']);
  assert.ok(elements.get('#journal-notice-message').value.includes('fixture-테스트A'));
  assert.ok(!elements.get('#journal-notice-message').value.includes('테스트B'));
  const share=elements.get('#journal-notice-share'),sent=elements.get('#journal-notice-sent');
  assert.equal(share.disabled,false);
  await share.onclick();assert.equal(sent.disabled,true);assert.equal(JSON.parse(stored)[0].status,'pending');
  cancelled=false;await share.onclick();assert.equal(sent.disabled,false);assert.equal(exchanged.length,1);
  assert.equal(JSON.parse(stored)[0].status,'pending'); // Hand-off to chooser is not delivery.
  sent.onclick();assert.equal(JSON.parse(stored)[0].status,'sent');assert.equal(JSON.parse(stored)[1].status,'pending');
  assert.doesNotMatch(stored,/fixture-|token=/);
});
