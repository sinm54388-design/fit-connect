import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('./cloudflare-assets/v2.html', import.meta.url), 'utf8');
const bootstrap = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const source = fs.readFileSync(new URL('./cloudflare-assets/fit-app.js', import.meta.url), 'utf8')
  .replace('    initLiveMemberData();\n', '');
const coachDetail = fs.readFileSync(new URL('./cloudflare-assets/fit-coach-detail.mjs', import.meta.url), 'utf8');
const exerciseSuggestions = fs.readFileSync(new URL('./cloudflare-assets/fit-exercise-suggestions.mjs', import.meta.url), 'utf8');
const foodCatalog = fs.readFileSync(new URL('./cloudflare-assets/fit-food-catalog.mjs', import.meta.url), 'utf8');
const workerSource = fs.readFileSync(new URL('./cloudflare-worker.js', import.meta.url), 'utf8');
const date = '2026-11-19';

function app(fetch, query = '&date=' + date, storage = new Map(), pageUrl, earlyRequest = false) {
  const elements = new Map();
  const document = {
    addEventListener() {}, querySelector() { return null; },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, {
        addEventListener() {}, querySelectorAll() { return []; }, replaceChildren() {},
        classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} }, style: {}
      });
      return elements.get(id);
    }
  };
  const location = new URL(pageUrl ?? 'https://fixture.test/?name=QA&token=fixture' + query);
  const context = vm.createContext({
    URL, URLSearchParams, Blob, Uint8Array, TextEncoder, atob, structuredClone, fetch, document, location,
    navigator: {}, setTimeout, clearTimeout, ...(earlyRequest ? { AbortController } : {}), FormData, console, performance,
    requestAnimationFrame() {},
    sessionStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    },
    window: { location, addEventListener() {}, crypto, isSecureContext: earlyRequest },
    history: { replaceState: (_, __, url) => { location.href = url.href; } }
  });
  vm.runInContext(bootstrap, context);
  vm.runInContext(source, context, {
    async importModuleDynamically(specifier) {
      const modules = { '/fit-coach-detail.mjs': coachDetail, '/fit-food-catalog.mjs': foodCatalog };
      const modulePath = new URL(specifier, 'https://fixture.test').pathname;
      assert.ok(Object.hasOwn(modules, modulePath), 'Unexpected dynamic module ' + specifier);
      const module = new vm.SourceTextModule(modules[modulePath], { context });
      await module.link(specifier => {
        assert.equal(new URL(specifier, 'https://fixture.test').pathname, '/fit-exercise-suggestions.mjs');
        return new vm.SourceTextModule(exerciseSuggestions, { context });
      });
      await module.evaluate();
      return module;
    }
  });
  const run = expression => vm.runInContext(expression, context);
  run('state.isLive = true; state.workoutReadVerified = true; globalThis.messages = []; showToast = message => messages.push(message); renderAll = () => {};');
  return run;
}

test('old and new member links hide credentials immediately and restore only the matching tab', () => {
  const storage = new Map();
  const unused = () => assert.fail('No API request expected');
  const first = app(unused, undefined, storage, 'https://fixture.test/?member=QA&token=legacy&date=' + date);
  const cleanUrl = 'https://fixture.test/?date=' + date + '#name=QA';
  assert.equal(first('location.href'), cleanUrl);
  assert.equal(first('state.token'), 'legacy');
  assert.equal(first('state.selectedDate'), date);
  const reopened = app(unused, undefined, storage, cleanUrl);
  assert.equal(reopened('state.token'), 'legacy');
  const anotherMember = app(unused, undefined, storage, 'https://fixture.test/#name=Other');
  assert.equal(anotherMember('state.token'), '');
  const shared = first("memberLinkUrl(location.origin, 'QA', 'token+with&symbols')");
  assert.equal(new URL(shared).search, '');
  assert.equal(first('extractTokenValue(' + JSON.stringify(shared) + ')'), 'token+with&symbols');
  const second = app(unused, undefined, storage, shared);
  assert.equal(second('location.href'), 'https://fixture.test/#name=QA');
  assert.equal(second('state.token'), 'token+with&symbols');
});

test('one session exchange handles concurrent expired records requests', async () => {
  let exchanges = 0;
  const run = app(async (_, request) => {
    const body = JSON.parse(request.body);
    if (body.action === 'memberSession') {
      exchanges++;
      return Response.json({ status: 'success', session: 'renewed', exp: Date.now() + 3600000 });
    }
    return body.session === 'renewed' ? Response.json({}) :
      Response.json({ status: 'denied', code: 'session_invalid' }, { status: 403 });
  });
  run("state.session = 'expired'; state.sessionExpires = Date.now() + 3600000;");
  await run("Promise.all(['read', 'memberInsights', 'columnList'].map(action => postRecords({action, member: state.memberName, date: state.selectedDate, session: state.session})))");
  assert.equal(exchanges, 1);
  assert.equal(run('state.session'), 'renewed');
});

test('both JSON APIs validate browser origin and content type before reading the body', async () => {
  const mod = new vm.SourceTextModule(workerSource, {
    context: vm.createContext({ URL, Response, performance })
  });
  await mod.link(() => {});
  await mod.evaluate();
  for (const path of ['/api/records', '/api/apps-script']) {
    const send = (type, origin) => mod.namespace.default.fetch(new Request('https://fixture.test' + path, {
      method: 'POST', headers: { 'Content-Type': type, ...(origin ? { Origin: origin } : {}) }, body: '{'
    }), {});
    assert.equal((await send('application/json','https://other.test')).status, 403);
    assert.equal((await send('application/json','null')).status, 403);
    assert.equal((await send('text/plain','https://fixture.test')).status, 415);
    assert.equal((await send('application/json; charset=UTF-8','https://fixture.test')).status, 400);
    assert.equal((await send('application/json')).status, 400);
  }
});

test('member session survives a reload, stays bound to the link, and renews after rejection', async () => {
  const storage = new Map();
  let exchanges = 0;
  const fetch = async (_, request) => {
    const body = JSON.parse(request.body);
    if (body.action === 'memberSession') {
      exchanges++;
      return Response.json({ status: 'success', session: 'signed-' + exchanges, exp: Date.now() + 3600000 });
    }
    return body.session === 'signed-1'
      ? Response.json({ status: 'denied', code: 'session_invalid' }, { status: 403 })
      : Response.json({ status: 'success', session: body.session });
  };

  const initial = app(fetch, undefined, storage);
  assert.equal(await initial("memberSession(state.memberName, state.selectedDate)"), 'signed-1');
  assert.ok(!storage.get('fit_member_session_v1').includes('"token":"fixture"'));

  const reopened = app(fetch, undefined, storage);
  assert.equal(await reopened("memberSession(state.memberName, state.selectedDate)"), 'signed-1');
  assert.equal(exchanges, 1);
  const result = await reopened("postRecords({ action: 'read', member: state.memberName, date: state.selectedDate, session: state.session })");
  assert.equal(result.session, 'signed-2');

  const changedLink = app(fetch, undefined, storage);
  changedLink("state.token = 'different-link'");
  assert.equal(await changedLink("memberSession(state.memberName, state.selectedDate)"), 'signed-3');
});

test('an older or denied date read cannot remain on the current screen', async () => {
  let releaseOldRead;
  const oldRead = new Promise(resolve => { releaseOldRead = resolve; });
  const run = app(async (url, request) => {
    const body = JSON.parse(request.body);
    if (url === '/api/apps-script') return Response.json({ status: 'success' });
    if (body.action !== 'read') return Response.json({ status: 'success' });
    if (body.date === date) return oldRead;
    if (body.date === '2026-11-21') return Response.json({ status: 'denied', code: 'unauthorized' }, { status: 403 });
    return Response.json({ headerMessage: 'newer' });
  });
  run("state.session = 'valid'; state.sessionExpires = Date.now() + 3600000;");
  const older = run('loadMemberDateData(state.selectedDate)');
  await run("state.selectedDate = '2026-11-20'; loadMemberDateData(state.selectedDate)");
  releaseOldRead(Response.json({ headerMessage: 'older' }));
  await older;
  assert.equal(run('state.record.headerMessage'), 'newer');
  await run("state.selectedDate = '2026-11-21'; loadMemberDateData(state.selectedDate)");
  assert.equal(run('state.mealReadVerified'), false);
  assert.equal(run('state.record.headerMessage'), '');
  assert.equal(run('state.dayReadError.denied'), true);
  assert.equal(run('state.dayReadError.cached'), false);
});

test('member day retries a transient failure once and preserves the selected date', async () => {
  const calls = [];
  const run = app(async (url, request) => {
    assert.equal(url, '/api/records');
    const body = JSON.parse(request.body);
    calls.push(body.date);
    if (calls.length === 1) return Response.json({status:'error',code:'fixture_unavailable'},{status:502});
    return Response.json({nativeDaily:true,headerMessage:'recovered',routines:[]});
  });
  run("state.nativeDaily=true; state.session='fixture'; state.loading=true;");
  await run("loadMemberDateData(state.selectedDate)");
  assert.deepEqual(calls,[date,date]);
  assert.equal(run('state.selectedDate'),date);
  assert.equal(run('state.record.headerMessage'),'recovered');
  assert.equal(run('state.dayReadError'),null);
  assert.equal(run('state.mealReadVerified'),true);
});

test('member day stays unverified after a second failure and marks the matching cache read-only', async () => {
  let attempts=0;
  const run=app(async () => {
    attempts++;
    return Response.json({status:'error',code:'fixture_unavailable'},{status:503});
  });
  run(`state.nativeDaily=true; state.session='fixture'; state.workoutReadVerified=true;
    globalThis.localStorage={ getItem(key) {
      return key === 'fit_cache_v2_QA_'+state.selectedDate ? JSON.stringify({record:{headerMessage:'cached day'}}):null;
    } };`);
  await run("loadMemberDateData(state.selectedDate)");
  assert.equal(attempts,2);
  assert.equal(run('state.dayReadError.cached'),true);
  assert.equal(run('state.dayReadError.denied'),false);
  assert.equal(run('state.record.headerMessage'),'cached day');
  assert.equal(run('state.mealReadVerified || state.workoutReadVerified'),false);
});

test('member magazine renders while the privacy modal and other requests are pending', async () => {
  let finishInsights;
  const insights = new Promise(resolve => { finishInsights = resolve; });
  const columns = ['트레이닝', '영양/식단', '회복/습관'].map(category => ({
    title: '오늘의 ' + category, category, published_at: date,
  }));
  const run = app(async (_, request) => {
    const { action } = JSON.parse(request.body);
    if (action === 'memberSession') {
      return Response.json({ status: 'success', session: 'verified', exp: Date.now() + 3600000, daily: { nativeDaily: true } });
    }
    if (action === 'memberInsights') return insights;
    if (action === 'columnList') return Response.json({ status: 'success', columns });
    return Response.json({ status: 'success', videos: [] });
  });
  run(`
    const frames = [];
    requestAnimationFrame = callback => frames.push(callback);
    document.getElementById('modal-backdrop').classList.contains = name => name === 'flex';
    const magazine = document.getElementById('home-magazine-list');
    let renderCount = 0;
    renderAll = () => { renderCount++; };
    let openedArticle;
    const button = { dataset: { colidx: '1' }, addEventListener(_, callback) { this.click = callback; } };
    magazine.querySelectorAll = () => [button];
    openMagazineModal = index => { openedArticle = index; };
  `);
  await run('loadMemberDateData(state.selectedDate)');
  const pending = run('frames.shift()(); frames.shift()();');
  try {
    await new Promise(resolve => setImmediate(resolve));
    for (const { title } of columns) assert.ok(run('magazine.innerHTML').includes(title));
    run('button.click()');
    assert.equal(run('openedArticle'), 1);
    assert.equal(run('renderCount'), 1);
  } finally {
    finishInsights(Response.json({ status: 'success', workoutDays: [date] }));
    await pending;
  }
});

test('cold member date reuses its authenticated record and loads optional calls after paint', async () => {
  const calls = [];
  const legacyCalls = [];
  const run = app(async (url,request)=>{
    if (url === '/api/apps-script') {
      legacyCalls.push(JSON.parse(request.body).date);
      return Response.json({ status: 'success' });
    }
    const body = JSON.parse(request.body);
    calls.push({action:body.action,session:body.session,includeDaily:body.includeDaily,date:body.date});
    if (body.action==='memberSession')
      return Response.json({
        status:'success',session:'verified',exp:Date.now()+3600000,
        daily:{headerMessage:'canonical coach note',coachFeedbackStored:true},
        legacyDaily:{routines:[{name:'latest routine'}]}
      });
    if (body.action==='read') return Response.json({headerMessage:'today first'});
    if (body.action==='memberInsights') return Response.json({status:'success',workoutDays:[body.date]});
    if (body.action==='directVideoList') return Response.json({status:'success',videos:[]});
    return Response.json({status:'success',columns:[],days:[]});
  }, undefined, undefined, undefined, true);
  assert.deepEqual(calls.map(item => item.action), ['memberSession']);
  run('globalThis.frames = []; globalThis.requestAnimationFrame = cb => frames.push(cb); refreshMemberSummaries = () => {};');
  await run('loadMemberDateData(state.selectedDate)');
  assert.deepEqual(calls.map(item=>item.action),['memberSession']);
  assert.equal(calls[0].includeDaily,true);
  assert.deepEqual(legacyCalls,[]);
  assert.equal(run('state.record.headerMessage'),'canonical coach note');
  assert.equal(run('state.record.routines[0].name'),'latest routine');
  assert.equal(run('state.loading'),false);
  run('frames.shift()(); frames.shift()();');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.filter(item=>item.action==='columnList').length,1);
  assert.equal(calls.find(item=>item.action==='columnList').date,date);
  assert.ok(calls.slice(1).every(item=>item.session==='verified'));
  await run("state.selectedDate = '2026-11-20'; loadMemberDateData(state.selectedDate)");
  assert.deepEqual(legacyCalls,['2026-11-20']);
  run('frames.shift()(); frames.shift()();');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.filter(item=>item.action==='columnList').length,1);
  assert.equal(calls.filter(item=>item.action==='directVideoList').length,1);
  assert.equal(calls.filter(item=>item.action==='workoutHistory').length,0);
  assert.equal(run('state.workoutDays[0]'),'2026-11-20');
  await run("memberVideoVersion++; state.selectedDate = '2026-11-21'; loadMemberDateData(state.selectedDate)");
  run('frames.shift()(); frames.shift()();');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.filter(item=>item.action==='directVideoList').length,2);
});

test('HTTP 200 denial does not trigger a full-record write or a success', async () => {
  const calls = [];
  const run = app(async (_, request) => {
    calls.push(JSON.parse(request.body));
    return Response.json({ status: 'denied' });
  });
  assert.equal(await run("savePatchLive({diet:{water:500}})"), false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, 'patchData');
  assert.equal(calls[0].data, undefined);
  assert.match(run('messages.at(-1)'), /저장을 확인하지 못했어요/);
});

test('meal form waits for the selected photo before saving', async () => {
  const run = app(() => assert.fail('No API request expected'));
  run(`
    openModal = () => {};
    closeModal = () => {};
    state.mealReadVerified = true;
    state.record.diet.snack = {};
    const getElement = document.getElementById.bind(document);
    document.getElementById = id => {
      const element = getElement(id);
      element.events ||= {};
      element.dataset ||= {};
      element.classList.toggle ||= () => {};
      element.addEventListener = (type, callback) => { element.events[type] = callback; };
      return element;
    };
    const submitButton = { textContent: '식단 저장하기' };
    document.querySelector = selector => selector === '#meal-form button[type="submit"]' ? submitButton : null;
    document.querySelectorAll = () => [];
    let completePhoto;
    compressImageFile = () => new Promise(resolve => { completePhoto = resolve; });
    const saves = [];
    saveMealLive = async (...args) => { saves.push(args); };
    openMealModal('snack','간식');
    document.getElementById('mf-desc').value = '테스트 메뉴';
    document.getElementById('mf-cal').value = '1';
    const picker = document.getElementById('meal-photo-input');
    const form = document.getElementById('meal-form');
    const submit = () => form.events.submit({ preventDefault() {} });
    const picking = picker.events.change({ target: { files: [new Blob(['test'])] } });
    submit();
  `);
  assert.equal(run('submitButton.disabled'), true);
  assert.equal(run('saves.length'), 0);
  await run("completePhoto('data:image/jpeg;base64,AAAA'); picking;");
  assert.equal(run('submitButton.disabled'), false);
  run('submit()');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(run('saves.length'), 1);
  assert.deepEqual(Array.from(run('saves[0][4]')), ['data:image/jpeg;base64,AAAA']);
});

test('meal save scopes both writes and only uploads a newly selected photo', async () => {
  const calls = [];
  let denied = true;
  const run = app(async (url, request) => {
    const data = JSON.parse(request.body);
    calls.push([url, data]);
    if (url === '/api/apps-script') return Response.json({ status: 'success' });
    return denied ? Response.json({ status: 'denied' }) :
      Response.json({ status: 'success', data: { diet: data.diet } });
  });
  run("state.session='valid'; globalThis.meal={desc:'밥',cal:'100',foods:[{name:'밥'}],photos:['https://old-photo.test/rice']};");
  await assert.rejects(run("saveMealLive('QA', state.selectedDate, 'lunch', meal, '')"));
  denied = false;
  await run("saveMealLive('QA', state.selectedDate, 'lunch', meal, 'data:image/jpeg;base64,AAAA')");
  const patch = { diet: { lunch: { desc: '밥', cal: '100', foods: [{ name: '밥' }] } } };
  assert.deepEqual(calls[0][1].patch, patch);
  assert.deepEqual(calls[1][1].diet, patch.diet);
  assert.deepEqual(calls[2][1].patch, patch);
  assert.deepEqual(calls[3][1].diet.lunch.photos, ['data:image/jpeg;base64,AAAA']);
  assert.equal(calls[3][1].session, 'valid');

  calls.length = 0;
  run('state.nativeDaily = true;');
  await run("saveMealLive('QA', state.selectedDate, 'lunch', meal, '')");
  await run("saveMealLive('QA', state.selectedDate, 'lunch', meal, 'data:image/jpeg;base64,AAAA')");
  assert.deepEqual(calls.map(([url]) => url), ['/api/records', '/api/records']);
  assert.deepEqual(calls[0][1].diet, patch.diet);
  assert.deepEqual(calls[1][1].diet.lunch.photos, ['data:image/jpeg;base64,AAAA']);
});

test('coach dashboard appears before legacy links and preserves the active member list', async () => {
  let finishLegacy;
  const legacy = new Promise(resolve => { finishLegacy = resolve; });
  const run = app(async (url, request) => {
    const body = JSON.parse(request.body);
    if (body.action === 'listMembers') return legacy;
    assert.equal(url, '/api/records');
    if (body.action === 'verify') return Response.json({ status: 'success' });
    if (body.action === 'memberSession') return Response.json({ status: 'success', session: 'verified-link' });
    if (body.action === 'trainerOverview') {
      return Response.json({ status: 'success', members: [{ name: 'QA', pendingWorkout: true }] });
    }
    assert.equal(body.action, 'listMembersFast');
    return Response.json({ status: 'success', members: ['QA'], nativeMembers: ['QA'], archivedMembers: ['Archived'] });
  });
  run('closeModal = () => {};');
  const opened = await Promise.race([
    run("enterCoachWithPassword('coach-fixture', false)"),
    new Promise(resolve => setImmediate(() => resolve(false)))
  ]);
  assert.equal(opened, true);
  assert.equal(run('state.appMode'), 'coach');
  assert.equal(run('state.coachNativeOverview'), true);
  assert.equal(run('state.trainerOverview[0].pendingWorkout'), true);
  finishLegacy(Response.json({ status: 'success', members: [
    { name: 'QA', token: 'fixture-link' }, { name: 'Archived', token: 'archived-link' }
  ] }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(run('state.trainerOverview.length'), 1);
  assert.equal(await run("resolveMemberToken('QA')"), 'fixture-link');
});

test('coach date changes request only the overview and keep the latest date, tab, filter, and links', async () => {
  const calls = [];
  let finishOlder;
  const older = new Promise(resolve => { finishOlder = resolve; });
  const run = app(async (_, request) => {
    const body = JSON.parse(request.body);
    calls.push(body);
    if (body.date === '2026-11-20') return older;
    if (body.date === '2026-11-22') return new Response(null, { status: 403 });
    return Response.json({ status: 'success', members: [{ name: 'QA', lastDate: body.date }] });
  });
  run(`state.appMode = 'coach'; state.trainerPassword = 'coach-cookie'; state.coachNativeOverview = true;
    state.coachOverviewDate = state.selectedDate; state.coachTab = 'members'; state.coachFilter = 'diet';
    state.trainerOverview = [{ name: 'QA', token: 'fixture-link' }];`);

  const first = run("selectCoachDate('2026-11-20')");
  assert.match(run('renderCoachView()'), /현황을 불러오는 중/);
  await run("selectCoachDate('2026-11-21')");
  finishOlder(Response.json({ status: 'success', members: [{ name: 'QA', lastDate: '2026-11-20' }] }));
  await first;
  await run("selectCoachDate('2026-11-21')");

  assert.deepEqual(calls.filter(c=>c.action==='trainerOverview'), [
    { action: 'trainerOverview', date: '2026-11-20' },
    { action: 'trainerOverview', date: '2026-11-21' }
  ]);
  assert.equal(run('state.selectedDate'), '2026-11-21');
  assert.equal(run('state.coachOverviewDate'), '2026-11-21');
  assert.equal(run('state.trainerOverview[0].lastDate'), '2026-11-21');
  assert.equal(run('state.trainerOverview[0].token'), 'fixture-link');
  assert.equal(run('state.coachTab'), 'members');
  assert.equal(run('state.coachFilter'), 'diet');

  await run("selectCoachDate('2026-11-22')");
  assert.match(run('renderCoachView()'), /코치 로그인이 필요해요/);
  assert.equal(run('state.trainerPassword'), '');
  assert.equal(run('state.trainerOverview.length'), 0);
});

test('coach overview uses a stable second sort key across record pages', async () => {
  const members = Array.from({ length: 25 }, (_, i) => ({ id: String(i + 1), name: 'QA ' + (i + 1) }));
  const records = Array.from({ length: 45 }, (_, i) => {
    const recordDate = new Date(Date.parse(date) - i * 86400000).toISOString().slice(0, 10);
    return members.slice(0, -1).map(({ id }) => ({
      member_id: id, record_date: recordDate, routines: [{ completedSets: [true] }],
    }));
  }).flat();
  const pageQueries = [];
  const fetch = async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/fit_members')) return Response.json(members);
    if (!pathname.endsWith('/fit_daily_records')) return Response.json([]);
    const offset = Number(searchParams.get('offset'));
    pageQueries.push({ offset, order: searchParams.get('order') });
    return Response.json(records.slice(offset, offset + Number(searchParams.get('limit'))));
  };
  const mod = new vm.SourceTextModule(workerSource, {
    context: vm.createContext({ URL, Request, Response, AbortSignal, TextEncoder, performance, fetch }),
  });
  await mod.link(() => {});
  await mod.evaluate();
  const response = await mod.namespace.default.fetch(new Request('https://fixture.test/api/records', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'trainerOverview', date, password: 'coach-fixture' }),
  }), { SUPABASE_URL: 'https://fixture-db.supabase.co', SUPABASE_SECRET_KEY: 'fixture', TRAINER_PASSWORD: 'coach-fixture' });
  assert.equal(response.status, 200);
  const overview = await response.json();
  assert.equal(overview.members.length, 25);
  assert.equal(overview.members[0].weeklyWorkoutDays, 7);
  assert.equal(overview.members.at(-1).weeklyWorkoutDays, 0);
  assert.deepEqual(pageQueries, [
    { offset: 0, order: 'record_date.desc,member_id.asc' },
    { offset: 1000, order: 'record_date.desc,member_id.asc' },
  ]);
});

test('coach replaces a rejected cached link with a verified existing link', async () => {
  const calls = [];
  let validReplacement = true;
  const run = app(async (url, request) => {
    const body = JSON.parse(request.body);
    calls.push([url, body.action]);
    if (url === '/api/apps-script') {
      assert.equal(body.action, 'getMemberLink');
      return Response.json({status:'success',url:'https://fixture.test/?name=QA&token=current-link'});
    }
    assert.equal(body.action, 'memberSession');
    assert.equal(body.member, 'QA');
    return body.token === 'current-link' && validReplacement
      ? Response.json({status:'success',session:'checked'})
      : Response.json({status:'denied',code:'unauthorized'},{status:403});
  });
  run("state.appMode='coach'; state.trainerPassword='coach-fixture'; state.trainerOverview=[{name:'QA',token:'old-link'}];");
  assert.equal(await run("resolveMemberToken('QA')"),'current-link');
  assert.equal(run('state.trainerOverview[0].token'),'current-link');
  assert.deepEqual(calls.map(([,action])=>action),['memberSession','getMemberLink','memberSession']);
  validReplacement = false;
  assert.equal(await run("resolveMemberToken('QA')"),'');
});

test('coach starts the clipboard write during the tap and confirms only after it succeeds', async () => {
  const run = app(() => assert.fail('No API request expected'));
  const copy = run(`
    state.appMode = 'coach';
    state.trainerPassword = 'fixture-coach';
    let resolveToken, finishClipboard, copiedLink;
    const pendingToken = new Promise(resolve => { resolveToken = resolve; });
    const clipboardReady = new Promise(resolve => { finishClipboard = resolve; });
    resolveMemberToken = () => pendingToken;
    globalThis.ClipboardItem = class { constructor(data) { this.data = data; } };
    navigator.clipboard = {
      write([item]) {
        copiedLink = item.data['text/plain'].then(blob => blob.text());
        return Promise.all([copiedLink, clipboardReady]);
      }
    };
    copyMemberLink('QA');
  `);
  assert.equal(run('Boolean(copiedLink)'), true);
  run("resolveToken('verified-fixture-token')");
  const link = new URL(await run('copiedLink'));
  assert.equal(new URLSearchParams(link.hash.slice(1)).get('token'), 'verified-fixture-token');
  assert.equal(run("messages.some(message => message.includes('복사했어요'))"), false);
  run('finishClipboard()');
  await copy;
  assert.equal(run('messages.at(-1)'), '회원 전용 링크를 복사했어요.');
});

test('coach shows the selectable link when clipboard writes fail and can retry with a tap', async () => {
  const run = app(() => assert.fail('No API request expected'));
  await run(`
    state.appMode = 'coach';
    state.trainerPassword = 'fixture-coach';
    resolveMemberToken = async () => 'verified-fixture-token';
    globalThis.ClipboardItem = class { constructor() {} };
    navigator.clipboard = { write: async () => { throw new Error('User activation required'); } };
    let fallbackTitle;
    openModal = title => { fallbackTitle = title; };
    let retryCopy;
    document.getElementById('member-link-copy-retry').addEventListener = (_, callback) => { retryCopy = callback; };
    copyMemberLink('QA');
  `);
  assert.equal(run('fallbackTitle'), '회원 전용 링크');
  assert.equal(run("messages.some(message => message.includes('복사했어요'))"), false);
  const shownLink = new URL(run("document.getElementById('member-link-copy-value').value"));
  assert.equal(new URLSearchParams(shownLink.hash.slice(1)).get('token'), 'verified-fixture-token');
  await run(`
    let retriedLink;
    navigator.clipboard.writeText = async link => { retriedLink = link; };
    retryCopy();
  `);
  assert.equal(run('retriedLink'), shownLink.href);
  assert.equal(run("document.getElementById('member-link-copy-value').value"), '');
  assert.equal(run('messages.at(-1)'), '회원 전용 링크를 복사했어요.');
});

test('coach patches target the selected member with coach auth and preserve unrelated fields', async () => {
  const calls = [];
  const run = app(async (_, request) => {
    calls.push(JSON.parse(request.body));
    return Response.json({ status: 'success' });
  });
  run("state.appMode = 'coach'; state.trainerPassword = 'fixture-coach';");
  assert.equal(await run("savePatchLive({routines:[],feedback:{workout:'확인'}}, 'target')"), true);
  assert.deepEqual(calls, [{
    member: 'target', date, password: 'fixture-coach',
    data: { routines: [], feedback: { workout: '확인' } }
  }]);
});

test('coach detail loads the native PT week with one compact request', async () => {
  const calls = [];
  const run = app(async (url, request) => {
    assert.equal(url, '/api/records');
    const body = JSON.parse(request.body);
    calls.push(body.action);
    if (body.action === 'workoutHistory') return Response.json({ status: 'success', previous: {} });
    if (body.action === 'memberInsights') return Response.json({ status: 'success', scheduleAsOf: body.date, exerciseLibrary: [] });
    if (body.action === 'coachPtWeek') {
      const schedules = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [
        `2026-11-${15 + i}`, { ptScheduled: true, ptTime: i === 1 ? '20:00' : '19:00' }
      ]));
      return Response.json({ status: 'success', schedules });
    }
    assert.equal(body.date, '2026-11-18');
    return Response.json({ nativeDaily: true, ptScheduled: true, ptTime: '19:00' });
  });
  run("state.appMode='coach'; state.trainerPassword='coach-fixture';");
  const result = await run("fetchMemberForCoach('target','2026-11-18')");
  assert.equal(result.daily.ptTime, '19:00');
  const week = await result.weekPtRequest;
  assert.equal(week['2026-11-16'].ptTime, '20:00');
  assert.equal(week['2026-11-18'], undefined);
  assert.deepEqual(calls.sort(), ['coachPtWeek', 'memberInsights', 'read', 'workoutHistory']);
});

test('PT week API is coach-only and projects just this member’s seven schedule dates', async () => {
  let scheduleRequests = 0;
  const fetch = async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fit_members')) {
      assert.equal(parsed.searchParams.get('name'), 'eq.target');
      return Response.json([{ id: 'fixture-id', worker_link_sha256: 'fixture-digest', is_archived: false }]);
    }
    assert.ok(parsed.pathname.endsWith('/fit_daily_records'));
    assert.equal(parsed.searchParams.get('member_id'), 'eq.fixture-id');
    assert.deepEqual(parsed.searchParams.getAll('record_date'), ['gte.2026-11-29', 'lte.2026-12-05']);
    assert.equal(parsed.searchParams.get('select'), 'record_date,pt_scheduled:data->ptScheduled,pt_time:data->>ptTime');
    scheduleRequests++;
    return Response.json([{ record_date: '2026-12-02', pt_scheduled: true, pt_time: ' 18:30 ' }]);
  };
  const mod = new vm.SourceTextModule(workerSource, {
    context: vm.createContext({ fetch, URL, Response, Request, Headers, TextEncoder, TextDecoder, AbortSignal, performance, crypto, btoa, atob })
  });
  await mod.link(() => {});
  await mod.evaluate();
  const env = { TRAINER_PASSWORD: 'coach-fixture', MEMBER_SESSION_SECRET: 'fixture-member-session-key-for-tests',
    SUPABASE_URL: 'https://fixture-db.supabase.co', SUPABASE_SECRET_KEY: 'fixture' };
  const dispatch = auth => mod.namespace.default.fetch(new Request('https://fixture.test/api/records', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'coachPtWeek', member: 'target', date: '2026-12-01', ...auth })
  }), env);
  assert.equal((await dispatch({ session: 'fixture-member-session' })).status, 403);
  assert.equal((await dispatch({ token: 'fixture-member-link' })).status, 403);
  assert.equal(scheduleRequests, 0);
  const response = await dispatch({ password: 'coach-fixture' });
  assert.equal(response.status, 200);
  const { schedules } = await response.json();
  assert.equal(Object.keys(schedules).length, 7);
  assert.deepEqual(schedules['2026-12-02'], { ptScheduled: true, ptTime: '18:30' });
  assert.deepEqual(schedules['2026-11-29'], { ptScheduled: false, ptTime: '' });
  assert.equal(scheduleRequests, 1);
});

test('coach PT times are edited, saved, and read by the selected date', async () => {
  const first = '2026-11-16';
  const second = '2026-11-18';
  const added = '2026-11-20';
  const legacy = new Map([
    [first, { ptScheduled: true, ptTime: '18:00', routines: [{ name: '스쿼트' }] }],
    [second, { ptScheduled: true, ptTime: '20:00' }]
  ]);
  const writes = [];
  let releaseWeek;
  const week = new Promise(resolve => { releaseWeek = resolve; });
  const run = app(async (url, request) => {
    const body = JSON.parse(request.body);
    if (url === '/api/records') {
      const data = body.date === first ? { ptScheduled: true, ptTime: '16:00' } : {};
      return Response.json({ status: 'success', ...data });
    }
    if (body.action === 'read') {
      if (body.date !== second) await week;
      return Response.json({ status: 'success', data: legacy.get(body.date) || {} });
    }
    writes.push(body);
    const patch = body.patch || body.data;
    if (body.date === added && body.action === 'patchData') {
      // Simulates an older Apps Script acknowledging a patch that omitted PT fields.
      return Response.json({ status: 'success' });
    }
    legacy.set(body.date, { ...legacy.get(body.date), ...patch });
    return Response.json({ status: 'success' });
  });
  run(`state.appMode = 'coach'; state.trainerPassword = 'coach-fixture';
    globalThis.nodes = new Map();
    globalThis.node = id => {
      if (!nodes.has(id)) nodes.set(id, {
        isConnected: true, dataset: {}, value: '', disabled: false,
        classList: { add() {}, remove() {}, contains() { return true; }, toggle() {} },
        addEventListener(event, handler) { this[event] = handler; },
        setAttribute() {}, replaceChildren() {}, append() {}, querySelector: node, querySelectorAll() { return []; }
      });
      return nodes.get(id);
    };
    document.getElementById = node;
    document.querySelectorAll = () => [];
    openModal = (_, content) => { globalThis.modalHtml = content; };
    hydrateDirectImages = () => {};
    Object.defineProperty(node('cd-pt-schedule'), 'outerHTML', {
      set(html) { globalThis.scheduleHtml = html; }
    });
    node('cd-record-week').parentElement = node('detail-root');
    node('cd-new-name').parentElement = { after() {} };
    document.createElement = tag => ({ tagName:tag, addEventListener() {}, setAttribute() {}, replaceChildren() {}, append() {} });
    node('cd-pt-schedule').querySelectorAll = () => [node('add-day')];
    node('add-day').dataset.ptday = '${added}';
  `);
  await run(`openCoachDetailSheet('target', '${second}')`);
  assert.match(run('modalHtml'), /이번 주 일정을 불러오는 중/);
  assert.match(run('modalHtml'), new RegExp(`data-pt-time="${second}" value="20:00"`));
  releaseWeek();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(run('scheduleHtml'), new RegExp(`data-pt-time="${first}" value="18:00"`));
  assert.match(run('scheduleHtml'), new RegExp(`data-pt-time="${second}" value="20:00"`));
  run(`node('cd-pt-schedule').input({ target: { dataset: { ptTime: '${second}' }, value: ' 20:30 ' } });
    node('add-day').click();
    node('cd-pt-schedule').input({ target: { dataset: { ptTime: '${added}' }, value: '17:15' } });`);
  await run("node('cd-save-pt-days').click()");
  assert.deepEqual(writes.map(({ date, patch, data }) => [date, patch || data]), [
    [second, { ptScheduled: true, ptTime: '20:30' }],
    [added, { ptScheduled: true, ptTime: '17:15' }],
    [added, { ptScheduled: true, ptTime: '17:15' }]
  ]);
  assert.ok(writes.every(write => write.member === 'target' && write.password === 'coach-fixture'));
  assert.deepEqual(legacy.get(first).routines, [{ name: '스쿼트' }]);
  await run("node('cd-save-pt-days').click()");
  assert.equal(writes.length, 3);

  run("node('add-day').click()");
  await run("node('cd-save-pt-days').click()");
  assert.deepEqual(writes.at(-1).data, { ptScheduled: false, ptTime: '' });
  assert.equal(legacy.get(added).ptScheduled, false);

  run("state.appMode = 'member'; state.trainerPassword = ''; state.session = 'member-fixture'; state.sessionExpires = Date.now() + 3600000; state.memberTab = 'lesson';");
  for (const [day, time] of [[first, '18:00'], [second, '20:30']]) {
    await run(`state.selectedDate = '${day}'; loadMemberDateData(state.selectedDate)`);
    assert.equal(run('state.record.ptTime'), time);
    assert.match(run('renderMemberView()'), new RegExp(`${time} 수업`));
  }
  await run(`state.selectedDate = '${added}'; loadMemberDateData(state.selectedDate)`);
  assert.equal(run('state.record.ptScheduled'), false);
  assert.equal(run('state.record.ptTime'), '');
});

test('a failed set write is restored after reload without replacing coach routine edits', async () => {
  const store = new Map();
  const offline = app(async () => { throw Error('offline'); }, undefined, store);
  offline("state.record.routines=[{id:'exercise',routineType:'homework',sets:2,completedSets:[true,false]}]; enqueueWorkoutSave(state.record.routines[0], [0])");
  await offline("retryWorkoutSave(); flushWorkoutSave(workoutSaveJobs.values().next().value)");
  assert.equal([...store.keys()].filter(key => key.startsWith('fit_workout_draft_v1_')).length, 1);
  const calls = [];
  const reopened = app(async (_, request) => {
    calls.push(JSON.parse(request.body));
    return Response.json({ status: 'success' });
  }, undefined, store);
  reopened("state.record.routines=[{id:'exercise',routineType:'homework',sets:2,weight:40,completedSets:[false,true]}]; restoreWorkoutSave()");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reopened('state.record.routines[0].completedSets[0]'), true);
  assert.equal(reopened('state.record.routines[0].weight'), 40);
  assert.equal(reopened('state.record.routines[0].completedSets[1]'), true);
  assert.equal(calls[0].action, 'setProgressBatch');
  assert.deepEqual(calls[0].changes, [{ id: 'exercise', index: 0, checked: true }]);
  assert.equal(calls[0].date, date);
  assert.ok([...store.keys()].every(key => !key.startsWith('fit_workout_draft_v1_')));
});

test('photo merge prefers the stored photo, preserves food fields and honors tombstones', () => {
  const run = app(() => { throw Error('unexpected network request'); }, '&date=2026-13-01');
  assert.equal(run('state.selectedDate'), run('getTodayKST()'));
  run(`
    globalThis.oldDiet = {lunch:{desc:'old',photo:'https://old.test/image'},water:0};
    globalThis.newDiet = {lunch:{desc:'new',foods:[{name:'밥'}],photos:['direct:new']},water:250};
  `);
  assert.equal(run("mergeDietRecords(oldDiet,newDiet).lunch.photos[0]"), 'direct:new');
  assert.equal(run("mergeDietRecords(oldDiet,newDiet).lunch.foods[0].name"), '밥');
  assert.equal(run("mergeDietRecords(oldDiet,newDiet).water"), 0);
  assert.equal(run("extractPhotoSrc(mergeDietRecords(oldDiet,newDiet,['lunch']).lunch)"), '');
});

test('upload finish retries reuse the transferred file and playback sign calls are shared', async () => {
  const actions = [];
  let finishCount = 0;
  const run = app(async (_, request) => {
    const body = JSON.parse(request.body);
    actions.push(body);
    if (body.action === 'directVideoBegin') return Response.json({ status: 'success', url: 'https://storage.test/put' });
    if (body.action === 'directVideoFinish') {
      if (++finishCount === 1) return Response.json({ status: 'error' }, { status: 502 });
      return Response.json({ status: 'success' });
    }
    return Response.json({ status: 'success', url: 'https://storage.test/play.mp4' });
  });
  run("state.session='valid'; globalThis.attempt={}; globalThis.puts=0; globalThis.prepares=0; globalThis.sentSize=0; prepareDirectVideo=async()=>{prepares++;return {size:40,type:'video/mp4'}}; xhrVideoTransfer=async (_,file)=>{puts++;sentSize=file.size;return {ok:true}};");
  const upload = "uploadDirectVideoFile({size:100,type:'video/mp4',name:'QA.mp4'}, 'QA','fixture','',null,attempt)";
  await assert.rejects(run(upload));
  run("state.selectedDate='2026-11-20'");
  const id = await run(upload);
  assert.equal(run('puts'), 1);
  assert.equal(run('prepares'), 1);
  assert.equal(actions[0].size, 40);
  assert.equal(run('sentSize'), 40);
  assert.equal(actions[1].id, actions[2].id);
  assert.ok(actions.every(item => item.date === date));
  await run(`Promise.all([resolvePlayableVideoUrl('${id}'),resolvePlayableVideoUrl('${id}')])`);
  assert.equal(actions.filter(item => item.action === 'directVideoPlay').length, 1);
  await run(`resolvePlayableVideoUrl('${id}', undefined, undefined, state.selectedDate, true)`);
  assert.equal(actions.filter(item => item.action === 'directVideoPlay').length, 2);
  assert.match(run("buildVideoPlayerHtml('https://storage.test/play.mp4')"), /autoplay muted playsinline/);
});

test('member list playback hints avoid click-time grant requests and stay scoped to the live session', async () => {
  const actions=[];
  const run=app(async (_,request)=>{
    const body=JSON.parse(request.body); actions.push(body);
    if(body.action==='directVideoList') return Response.json({status:'success',
      videos:[{id:'direct:a'},{id:'direct:b'},{id:'direct:c'}],
      playbackHints:[{id:'direct:a',url:'https://fixture.test/api/media?grant=fixture'},
        {id:'direct:b',url:'https://wrong.test/api/media?grant=fixture'},
        {id:'direct:unknown',url:'https://fixture.test/api/media?grant=fixture'}]});
    return Response.json({status:'success',url:'https://storage.test/fallback.mp4'});
  });
  run("state.session='valid'");
  const videos=await run("loadMemberVideos({member:state.memberName,date:state.selectedDate,session:state.session},state.token)");
  assert.equal(videos.length,3);
  assert.ok(videos.every(video=>!Object.hasOwn(video,'url')));
  assert.equal(actions[0].playbackHints,true);
  assert.equal(await run("resolvePlayableVideoUrl('direct:a')"),'https://fixture.test/api/media?grant=fixture');
  assert.equal(actions.length,1,'no request on first click');
  assert.equal(await run("resolvePlayableVideoUrl('direct:b')"),'https://storage.test/fallback.mp4');
  assert.equal(await run("resolvePlayableVideoUrl('direct:unknown')"),'https://storage.test/fallback.mp4');
  assert.equal(await run("resolvePlayableVideoUrl('direct:a',undefined,undefined,state.selectedDate,true)"),'https://storage.test/fallback.mp4');
  run("state.session='new-session'");
  await run("resolvePlayableVideoUrl('direct:a')");
  assert.equal(actions.filter(action=>action.action==='directVideoPlay').length,4);
});

test('late member list response cannot prime a new session or a different member', async () => {
  let finish;
  const run=app(()=>new Promise(resolve=>{finish=resolve}));
  run("state.session='old-session'");
  const pending=run("loadMemberVideos({member:state.memberName,date:state.selectedDate,session:state.session},state.token)");
  run("state.session='new-session'; state.memberName='Other'");
  finish(Response.json({status:'success',videos:[{id:'direct:a'}],playbackHints:[{id:'direct:a',url:'https://fixture.test/api/media?grant=fixture'}]}));
  await pending;
  assert.equal(run("videoPlayUrlCache.has('direct:a')"),false);
});

test('concurrent worker requests share one member ID lookup and keep projects isolated', async () => {
  const context = vm.createContext({});
  vm.runInContext(workerSource.slice(workerSource.indexOf('const memberCache'),workerSource.indexOf('function shiftDay')),context);
  const lookup = vm.runInContext('lookupMember',context);
  let calls = 0;
  const query = async () => [{id:++calls}];
  assert.deepEqual(await Promise.all([
    lookup('project-a','member',query),lookup('project-a','member',query)
  ]),[1,1]);
  assert.equal(await lookup('project-b','member',query),2);
  assert.equal(await lookup('project-a','member',query),1);
});

test('a combined member session and daily read performs one account lookup and protects archived members', async () => {
  const calls = [];
  let accepted = true;
  let archived = false;
  let rpcAvailable = true;
  let native = false;
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fixture'))),
    byte => byte.toString(16).padStart(2,'0')).join('');
  const fetch = async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'script.google.com') {
      calls.push('token');
      return Response.json(accepted ? { routines:[{name:'fresh routine'}] } : {status:'denied'});
    }
    assert.equal(parsed.hostname, 'fixture-db.supabase.co');
    calls.push(parsed.pathname.split('/').at(-1));
    if (parsed.pathname.endsWith('/fit_member_day_snapshot')) {
      assert.equal(parsed.searchParams.get('p_name'), 'QA');
      assert.equal(parsed.searchParams.get('p_date'), date);
      return rpcAvailable
        ? Response.json({member:{id:'fixture-member',is_archived:archived,worker_link_sha256:native?digest:null},daily:[{data:{headerMessage:'fixture'}}],photos:[],feedback:[]})
        : Response.json({code:'PGRST202'}, {status:404});
    }
    if (parsed.pathname.endsWith('/fit_members')) return Response.json([{ id:'fixture-member', is_archived:archived, worker_link_sha256:native?digest:null }]);
    if (parsed.pathname.endsWith('/fit_columns')) {
      assert.equal(parsed.searchParams.get('status'), 'eq.published');
      return Response.json([{ id: 'fixture-column', title: '오늘의 매거진' }]);
    }
    if (parsed.pathname.endsWith('/fit_worker_save_day')) {
      assert.equal(new Headers(options.headers).get('x-fit-record-writer'), 'fit-connect-worker');
      const body = JSON.parse(options.body);
      assert.equal(body.p_member_id,'fixture-member');
      assert.equal(body.p_date,date);
      assert.equal(body.p_action,'setProgressBatch');
      assert.equal(body.p_trainer,false);
      return Response.json({});
    }
    assert.equal(parsed.searchParams.get('member_id'), 'eq.fixture-member');
    assert.equal(parsed.searchParams.get('record_date'), 'eq.' + date);
    return Response.json(parsed.pathname.endsWith('/fit_daily_records') ? [{ data:{ headerMessage:'fixture' } }] : []);
  };
  const mod = new vm.SourceTextModule(workerSource, {
    context: vm.createContext({ fetch, URL, Response, Request, Headers, TextEncoder, TextDecoder, AbortSignal, performance, crypto, btoa, atob })
  });
  await mod.link(() => {});
  await mod.evaluate();
  const dispatch = (token='fixture', path='records', extra={}) => mod.namespace.default.fetch(new Request('https://fixture.test/api/'+path, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action:'memberSession', includeDaily:true, member:'QA', date, token, ...extra})
  }), { SUPABASE_URL:'https://fixture-db.supabase.co', SUPABASE_SECRET_KEY:'fixture', MEMBER_SESSION_SECRET:'fixture-session-key-for-local-tests' });

  const response = await dispatch();
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.session);
  assert.equal(data.daily.headerMessage, 'fixture');
  assert.equal(data.legacyDaily.routines[0].name, 'fresh routine');
  assert.deepEqual(calls, ['fit_member_day_snapshot','token','fit_meal_feedback']);

  calls.length = 0;
  rpcAvailable = false;
  const fallback = await dispatch();
  assert.equal(fallback.status, 200);
  assert.equal((await fallback.json()).daily.headerMessage, 'fixture');
  assert.deepEqual(calls.slice(0,3), ['fit_member_day_snapshot','fit_members','token']);
  assert.ok(calls.includes('fit_daily_records'));
  rpcAvailable = true;

  calls.length = 0;
  archived = true;
  const denied = await dispatch();
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, 'member_archived');
  assert.deepEqual(calls, ['fit_member_day_snapshot']);

  calls.length = 0;
  archived = false;
  accepted = false;
  const invalid = await dispatch();
  assert.equal(invalid.status, 403);
  assert.equal((await invalid.json()).code, 'unauthorized');
  assert.deepEqual(calls, ['fit_member_day_snapshot','token']);

  calls.length = 0;
  native = true;
  const fast = await dispatch();
  assert.equal(fast.status, 200);
  const fastBody = await fast.json();
  assert.equal(fastBody.daily.nativeDaily,true);
  assert.ok(!JSON.stringify(fastBody).includes(digest));
  assert.deepEqual(calls,['fit_member_day_snapshot','fit_meal_feedback']);

  calls.length = 0;
  const magazine = await dispatch('fixture', 'records', {action:'columnList', date:undefined});
  assert.equal(magazine.status, 200);
  assert.equal((await magazine.json()).columns[0].id, 'fixture-column');
  assert.equal((await dispatch('wrong', 'records', {action:'columnList', date:undefined})).status, 403);

  calls.length = 0;
  assert.equal((await dispatch('wrong-fixture')).status,403);
  assert.deepEqual(calls,['fit_member_day_snapshot']);

  calls.length = 0;
  const update = {action:'setProgressBatch',changes:[{id:'h',index:0,checked:true}]};
  assert.equal((await dispatch('wrong-fixture','apps-script', update)).status,403);
  assert.deepEqual(calls,['fit_members']);
  calls.length = 0;
  const write = await dispatch('fixture','apps-script',update);
  assert.equal(write.status,200);
  assert.equal((await write.json()).status,'success');
  assert.deepEqual(calls,['fit_members','fit_worker_save_day']);
});

test('Worker retries a check-in write conflict and preserves intervening record fields', async () => {
  const originalVersion = '2026-11-19T04:00:00.000Z';
  const currentVersion = '2026-11-19T04:00:01.000Z';
  let reads = 0;
  let patches = 0;
  let memberLookups = 0;
  const fetch = async (url, init = {}) => {
    const target = new URL(url);
    if (target.pathname.endsWith('/fit_members')) {
      memberLookups++;
      return Response.json([{ id: 'test-member' }]);
    }
    if (init.method !== 'PATCH') {
      reads++;
      return Response.json([{ id: 'row', updated_at: reads === 1 ? originalVersion : currentVersion,
        data: { diet: { water: reads === 1 ? 500 : 1000 }, dailyCheckin: { diet: 'done' } } }]);
    }
    patches++;
    assert.equal(new Headers(init.headers).get('x-fit-record-writer'), 'fit-connect-worker');
    if (patches === 1) {
      assert.equal(target.searchParams.get('updated_at'), 'eq.' + originalVersion);
      return Response.json([]);
    }
    assert.equal(target.searchParams.get('updated_at'), 'eq.' + currentVersion);
    return Response.json([{ data: JSON.parse(init.body).data }]);
  };
  const mod = new vm.SourceTextModule(workerSource, {
    context: vm.createContext({ fetch, URL, Response, Request, Headers, TextEncoder, TextDecoder, AbortSignal, performance, crypto, btoa, atob })
  });
  await mod.link(() => {});
  await mod.evaluate();
  const response = await mod.namespace.default.fetch(new Request('https://fixture.test/api/records', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'dailyCheckin', password: 'fixture', member: 'QA', date, checkin: { mood: 'good', cardioMinutes: 25 } })
  }), { TRAINER_PASSWORD: 'fixture', SUPABASE_URL: 'https://storage-fixture.supabase.co', SUPABASE_SECRET_KEY: 'fixture' });
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(patches, 2);
  assert.equal(data.diet.water, 1000);
  assert.equal(data.dailyCheckin.diet, 'done');
  assert.equal(data.dailyCheckin.mood, 'good');
  assert.equal(data.dailyCheckin.cardioMinutes, 25);
  assert.equal(memberLookups, 1);
});

test('Worker diet save preserves another writer’s new day and confirms the photo', async () => {
  const memberId = 'fixture-diet-member';
  const image = 'data:image/jpeg;base64,AAAA';
  const version = '2026-11-19T01:00:01.000Z';
  let row;
  let photo;
  const writes = [];
  const fetch = async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/fit_member_day_snapshot')) {
      return Response.json({member:{id:memberId,is_archived:false},daily:row?[row]:[],photos:photo?[photo]:[],feedback:[]});
    }
    if (pathname.endsWith('/fit_members')) return Response.json([{ id: memberId }]);
    if (pathname.endsWith('/fit_meal_photos')) {
      if (init.method === 'POST') {
        photo = JSON.parse(init.body);
        return Response.json([photo]);
      }
      return Response.json(photo ? [photo] : []);
    }
    if (pathname.endsWith('/fit_coach_feedback') || pathname.endsWith('/fit_meal_feedback')) return Response.json([]);
    assert.ok(pathname.endsWith('/fit_daily_records'), pathname);
    if (!init.method) return Response.json(row ? [row] : []);
    writes.push(init.method);
    const body = JSON.parse(init.body);
    if (init.method === 'POST') {
      assert.equal(init.headers.Prefer, 'return=representation');
      row = {
        id: 'fixture-row', updated_at: version,
        data: { routines: [{ id: 'keep' }], diet: { breakfast: { desc: '기존 아침' } } }
      };
      return new Response(null, { status: 409 });
    }
    assert.equal(searchParams.get('updated_at'), 'eq.' + version);
    assert.equal(new Headers(init.headers).get('x-fit-record-writer'), 'fit-connect-worker');
    assert.equal(body.data.diet.lunch.photos.length, 0);
    row = { id: row.id, ...body };
    return Response.json([row]);
  };
  const mod = new vm.SourceTextModule(workerSource, {
    context: vm.createContext({ fetch, URL, Response, Request, Headers, TextEncoder, TextDecoder, AbortSignal, performance, crypto, btoa, atob })
  });
  await mod.link(() => {});
  await mod.evaluate();
  const env = { TRAINER_PASSWORD: 'fixture', SUPABASE_URL: 'https://diet-fixture.supabase.co', SUPABASE_SECRET_KEY: 'fixture' };
  const request = (action, extra) => mod.namespace.default.fetch(new Request('https://fixture.test/api/records', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: 'fixture', member: 'QA Diet', date, ...extra })
  }), env);
  const saved = await request('dietSave', { diet: { lunch: { desc: '밥', foods: [{ name: '밥' }], photos: [image] } } });
  assert.equal(saved.status, 200);
  const read = await request('read');
  assert.equal(read.status, 200);
  const record = await read.json();
  assert.deepEqual(writes, ['POST', 'PATCH']);
  assert.equal(record.routines[0].id, 'keep');
  assert.equal(record.diet.breakfast.desc, '기존 아침');
  assert.equal(record.diet.lunch.foods[0].name, '밥');
  assert.equal(record.diet.lunch.photos[0], image);
});

test('video optimization keeps HDR and small savings intact and checks MP4 output before switching files', async () => {
  class Input {
    constructor({ source }) {
      this.metadata = source.file.metadata;
      this.video = {
        getDisplayWidth: async () => this.metadata.width,
        getDisplayHeight: async () => this.metadata.height,
        hasHighDynamicRange: async () => this.metadata.hdr,
        canDecode: async () => this.metadata.supported !== false
      };
      this.audio = this.metadata.audio ? [{ getCodec: async () => this.metadata.audioCodec || 'aac' }] : [];
    }
    async getDurationFromMetadata() { return this.metadata.duration; }
    async getPrimaryVideoTrack() { return this.video; }
    async getVideoTracks() { return [this.video]; }
    async getAudioTracks() { return this.audio; }
    dispose() {}
  }
  let encodedMetadata;
  let converted = 0;
  let stripAudio = false;
  const moduleExports = {
    Input, MP4: {}, QTFF: {}, WEBM: {}, BufferTarget: class {}, Mp4OutputFormat: class {},
    Output: class { constructor({ target }) { this.target = target; } },
    BlobSource: class { constructor(file) { this.file = file; } },
    Conversion: {
      async init({ input, output, video, audio }) {
        converted++;
        const [track] = await input.getAudioTracks();
        const sourceCodec = await track.getCodec();
        const audioOptions = await audio(track);
        assert.deepEqual(JSON.parse(JSON.stringify(audioOptions)), sourceCodec === 'aac'
          ? { codec: 'aac' } : { codec: 'aac', bitrate: 128_000 });
        assert.equal(video.codec, 'avc');
        assert.equal(video.hardwareAcceleration, 'prefer-hardware');
        assert.deepEqual([video.width, video.height], [1080, 1920]);
        return {
          isValid: true, utilizedTracks: [...await input.getVideoTracks(), ...await input.getAudioTracks()],
          async execute() {
            output.target.buffer = new ArrayBuffer(12_000_000);
            encodedMetadata = { duration: 24, width: video.width, height: video.height, audio: !stripAudio };
            this.onProgress(0.5);
          }
        };
      }
    }
  };
  const context = vm.createContext({
    File: class {
      constructor([bytes], name, { type }) {
        Object.assign(this, { size: bytes.byteLength, name, type, metadata: encodedMetadata });
      }
    }
  });
  const dependency = new vm.SyntheticModule(Object.keys(moduleExports), function () {
    for (const [name, value] of Object.entries(moduleExports)) this.setExport(name, value);
  }, { context });
  const source = fs.readFileSync(new URL('./cloudflare-assets/fit-video-encode.mjs', import.meta.url), 'utf8');
  const module = new vm.SourceTextModule(source, { context });
  await module.link(() => dependency);
  await module.evaluate();
  const compress = module.namespace.compressIfWorthwhile;
  const sourceVideo = { name: 'portrait.MOV', size: 36_000_000, metadata: {
    duration: 24, width: 2160, height: 3840, audio: true
  } };
  const signal = new AbortController().signal;
  const small = { ...sourceVideo, size: 15_000_000 };
  const hdr = { ...sourceVideo, metadata: { ...sourceVideo.metadata, hdr: true } };
  assert.equal(await compress(small, signal, () => {}), small);
  const reasons = [];
  const onFallback = reason => reasons.push(reason);
  assert.equal(await compress(hdr, signal, () => {}, 0, { onFallback }), hdr);
  const unsupported = { ...sourceVideo, metadata: { ...sourceVideo.metadata, supported: false } };
  assert.equal(await compress(unsupported, signal, () => {}), unsupported);
  assert.equal(converted, 0);
  const progress = [];
  const estimates = [];
  const result = await compress(sourceVideo, signal, percent => progress.push(percent), 0, {
    onEstimate: size => estimates.push(size)
  });
  assert.ok(estimates[0] < sourceVideo.size * 0.7);
  assert.equal(result.type, 'video/mp4');
  assert.equal(result.size, 12_000_000);
  assert.deepEqual(progress, [50]);
  const nonAac = { ...sourceVideo, metadata: { ...sourceVideo.metadata, audioCodec: 'opus' } };
  assert.equal((await compress(nonAac, signal, () => {})).type, 'video/mp4');
  stripAudio = true;
  assert.equal(await compress(sourceVideo, signal, () => {}, 0, { onFallback }), sourceVideo);
  assert.deepEqual(reasons, ['hdr', 'verification']);
});

test('large uploads send data during creation and resume from Storage’s confirmed offset', async () => {
  const { sendResumableVideo } = await import('./cloudflare-assets/fit-video-transfer.mjs');
  const chunk = 6 * 1024 * 1024;
  const file = new Blob([new Uint8Array(chunk * 2 + 1200)]);
  const endpoint = 'https://storage.fixture.test/storage/v1/upload/resumable/sign';
  const location = endpoint + '/fixture-1';
  const options = { tusEndpoint: endpoint, uploadToken: 'test-only', objectName: 'member-fixture/clip.mp4' };
  const job = {};
  const phases = [];
  const requests = [];
  const progress = [];
  let serverOffset = 0;
  const transfer = async (url, body, headers, onProgress, method) => {
    requests.push(method);
    assert.equal(headers['x-signature'], 'test-only');
    if (method === 'POST') {
      assert.equal(url, endpoint);
      assert.equal(headers['Upload-Length'], String(file.size));
      assert.equal(body.size, chunk);
      serverOffset = chunk;
      return { ok: true, location, offset: String(serverOffset) };
    }
    assert.equal(url, location);
    if (method === 'HEAD') return { ok: true, offset: String(serverOffset) };
    assert.equal(Number(headers['Upload-Offset']), serverOffset);
    serverOffset += body.size;
    onProgress(99, body.size);
    if (serverOffset === chunk * 2) throw new Error('connection dropped after the chunk was accepted');
    return { ok: true, offset: String(serverOffset) };
  };
  assert.equal(await sendResumableVideo(file, 'video/mp4', options, job, transfer,
    (_percent, loaded) => progress.push(loaded), message => phases.push(message)), true);
  assert.deepEqual(requests, ['POST', 'PATCH', 'HEAD', 'PATCH']);
  assert.equal(serverOffset, file.size);
  assert.equal(job.tusUrl, location);
  assert.equal(progress.at(-1), file.size);
  assert.match(phases[0], /이어서 전송/);
});

test('clean fallback leaves the resumable URL unset and never forwards the signature across hosts', async () => {
  const { sendResumableVideo } = await import('./cloudflare-assets/fit-video-transfer.mjs');
  const endpoint = 'https://storage.fixture.test/storage/v1/upload/resumable/sign';
  const options = { tusEndpoint: endpoint, uploadToken: 'test-only', objectName: 'member-fixture/clip.mov' };
  const job = {};
  const file = new Blob([new Uint8Array(1024)]);
  assert.equal(await sendResumableVideo(file, 'video/quicktime', options, job,
    async () => ({ ok: false, status: 404 }), () => {}, () => {}), false);
  assert.equal(job.tusUrl, undefined);
  await assert.rejects(sendResumableVideo(file, 'video/quicktime', options, job,
    async () => ({ ok: true, location: 'https://other.fixture.test/path' }), () => {}, () => {}), /이어 올리기 주소/);
  assert.equal(job.tusUrl, undefined);
});

test('the video file picker accepts common iPhone recordings and rejects documents', () => {
  const run = app(async () => Response.json({}));
  assert.equal(run("normalizeVideoMime({name:'IMG_2134.MOV',type:''})"), 'video/quicktime');
  assert.equal(run("normalizeVideoMime({name:'export.m4v',type:'video/x-m4v'})"), 'video/mp4');
  assert.equal(run("normalizeVideoMime({name:'document.pdf',type:'application/pdf'})"), '');
  assert.match(source, /id="member-vid-file" type="file"/);
});

test('large videos can upload with or without compression and report the active limit', async () => {
  const calls = [];
  let legacy = false;
  const run = app(async (_, request) => {
    const body = JSON.parse(request.body);
    calls.push(body);
    if (legacy && body.action === 'directVideoBegin') {
      return Response.json({ code: 'video_size_limit' }, { status: 413 });
    }
    return Response.json({ status: 'success', url: 'https://storage.fixture.test/put' });
  });
  const upload = "uploadDirectVideoFile({name:'original.mov',size:64_000_000},'QA','fixture','',null)";
  run("state.session='valid'; xhrVideoTransfer=async()=>({ok:true}); prepareDirectVideo=async()=>({name:'compact.mp4',type:'video/mp4',size:15_000_000});");
  await run(upload);
  assert.equal(calls[0].size, 15_000_000);
  run("prepareDirectVideo=async file=>file;");
  await run(upload);
  assert.equal(calls[2].size, 64_000_000);
  await assert.rejects(run("uploadDirectVideoFile({name:'original.mov',size:100_000_001},'QA','fixture','',null)"), /영상은 100MB까지/);
  assert.equal(calls.length, 4);
  legacy = true;
  await assert.rejects(run(upload), /현재 저장소는 영상 50MB까지/);
});

test('contextual workout points match recorded exercises and rotate without a calendar expiry', () => {
  const run = app(async () => Response.json({}));
  const point = (d,routines,insights={}) => JSON.parse(run('JSON.stringify(getDailyWorkoutPoint('+JSON.stringify(d)+','+JSON.stringify({routines})+','+JSON.stringify(insights)+'))'));
  const date='2026-12-23';
  const squat=point(date,[{name:'바벨 백스쿼트'}]);
  assert.equal(squat.day,'수요일');
  assert.equal(squat.kind,'exercise');
  assert.match(squat.note,/바벨 백스쿼트:.*(?:발바닥|발 압력)/);
  assert.deepEqual(squat,point(date,[{name:'바벨 백스쿼트'}]));
  const pull=point(date,[{name:'싸이맥스 풀다운'}]);
  assert.match(pull.note,/싸이맥스 풀다운:.*(?:등 근육|팔꿈치)/);
  assert.doesNotMatch(pull.note,/스쿼트/);
  const rdl=point(date,[{name:'루마니안 데드리프트'}]);
  assert.match(rdl.note,/고관절/);
  assert.doesNotMatch(rdl.note,/바닥에서 힘/);
  const unknown=point(date,[{name:'미등록 종목 2'}]);
  assert.equal(unknown.kind,'general');
  assert.doesNotMatch(unknown.note,/스쿼트|랫풀다운|벤치프레스/);
  const days=Array.from({length:4},(_,i)=>new Date(Date.UTC(2026,11,23+i)).toISOString().slice(0,10));
  const multi=days.map(d=>point(d,[{name:'스쿼트'},{name:'벤치프레스'}]).note);
  assert.equal(new Set(multi).size,4);
  assert.equal(point('2028-01-01',[{name:'벤치프레스'}]).kind,'pending');
  const fallback=Array.from({length:24},(_,i)=>point(new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10),[{name:'미등록'}]).note);
  assert.equal(new Set(fallback).size,24);
});

test('historical automatic workout guidance retains the former rolling window, including changing records', () => {
  const run=app(async()=>Response.json({}));
  const point=(date,routines,insights={})=>JSON.parse(run('JSON.stringify(getDailyWorkoutPoint('+JSON.stringify(date)+','+JSON.stringify({routines})+','+JSON.stringify(insights)+'))'));
  const dateAt=i=>new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  const scenarios=[
    ()=>[{name:'스쿼트'}],
    ()=>[{name:'업라이트로우'}],
    ()=>[{name:'미등록 종목 2'}],
    ()=>[],
    i=>i%3===0?[]:i%3===1?[{name:'스쿼트'},{name:'벤치프레스'}]:[{name:'레그프레스'}]
  ];
  for(const scenario of scenarios){
    const points=Array.from({length:100},(_,i)=>point(dateAt(i),scenario(i)).homeNote);
    for(let i=30;i<points.length;i++)assert.equal(new Set(points.slice(i-30,i+1)).size,31);
  }
  const previous={name:'스쿼트',lastPtCue:{date:'2026-07-29',note:'직접 입력한 기존 큐'}};
  const prior=Array.from({length:32},(_,i)=>point(dateAt(i),[{name:'스쿼트'}],{scheduleAsOf:dateAt(i),exerciseLibrary:[previous]}));
  assert.equal(new Set(prior.map(p=>p.homeNote)).size,32);
  for(const p of prior){assert.equal(p.kind,'history');assert.match(p.note,/직접 입력한 기존 큐/);}
  const manual=point(dateAt(0),[{name:'스쿼트',note:'오늘 직접 작성한 큐'}]);
  assert.equal(manual.note,'스쿼트 · 오늘 직접 작성한 큐');
  assert.equal(manual.kind,'manual');
});

test('empty diaries review only date-scoped recent prior PT or completed personal records', ()=>{
  const run=app(async()=>Response.json({}));
  const date='2026-12-30';
  const point=(routines,insights)=>JSON.parse(run('JSON.stringify(getDailyWorkoutPoint('+JSON.stringify(date)+','+JSON.stringify({routines})+','+JSON.stringify(insights)+'))'));
  const history=[
    {name:'스쿼트',lastPtRecord:{date:'2026-12-20',type:'pt'}},
    {name:'벤치프레스',lastHomeworkRecord:{date:'2026-12-28',type:'homework',completed:2}},
    {name:'데드리프트',lastHomeworkRecord:{date:'2026-12-29',type:'homework',completed:0}},
    {name:'레그프레스',lastPtRecord:{date:'2026-12-31',type:'pt'}},
    {name:'숄더프레스',lastPtRecord:{date:'2026-11-01',type:'pt'}}
  ];
  const insights={scheduleAsOf:date,exerciseLibrary:history,dailyCoaching:{date,title:'관절의 지렛대와 저항',body:'관절에서 저항까지 거리가 달라지면 같은 무게에서도 필요한 힘이 달라져요. 가벼운 무게로 움직임을 비교해요.'}};
  const review=point([],insights);
  assert.equal(review.homeTopic,'최근 운동 복습 · 자동 가이드');
  assert.match(review.note,/벤치프레스 다시 할 때는/);
  assert.doesNotMatch(review.note,/데드리프트|레그프레스|숄더프레스/);
  const pt=point([],{...insights,exerciseLibrary:[history[0]]});
  assert.match(pt.note,/스쿼트 다시 할 때는/);
  assert.doesNotMatch(point([],{...insights,scheduleAsOf:'2026-12-29'}).note,/다시 할 때는/);
  assert.doesNotMatch(point([],{...insights,exerciseLibrary:history.slice(2)}).note,/다시 할 때는/);
  assert.match(point([{name:'레그프레스'}],insights).note,/레그프레스 할 때는 발 전체로 발판을 밀어보세요/);
  assert.equal(point([{name:'미등록 종목'}],insights).kind,'general');
});

test('new editions display only an exact-date published topic and never rotate old automatic content', ()=>{
  const run=app(async()=>Response.json({}));
  const point=(date,routines,insights={})=>JSON.parse(run('JSON.stringify(getDailyWorkoutPoint('+JSON.stringify(date)+','+JSON.stringify({routines})+','+JSON.stringify(insights)+'))'));
  const date='2026-12-30',topic={date,title:'관절의 지렛대와 저항',body:'관절에서 저항까지 거리가 달라지면 같은 무게에서도 필요한 힘이 달라져요. 가벼운 무게로 움직임을 비교해요.'};
  const published={scheduleAsOf:date,dailyCoaching:topic};
  assert.match(point(date,[{name:'스쿼트'}],published).note,/가벼운 무게로 움직임을 비교해요.*스쿼트 할 때는 발바닥이 들리지 않는 깊이까지만 앉아보세요/);
  assert.equal(point(date,[],published).note,topic.body);
  assert.equal(point(date,[],{...published,scheduleAsOf:'2026-12-29'}).kind,'pending');
  assert.equal(point('2027-01-31',[{name:'스쿼트'}],published).kind,'pending');
  assert.equal(point(date,[{name:'스쿼트'}]).kind,'pending');
  assert.equal(point(date,[{name:'스쿼트',note:'직접 입력한 문구'}],published).note,'스쿼트 · 직접 입력한 문구');
  assert.equal(point(date,[{name:'스쿼트'}],{scheduleAsOf:date,exerciseLibrary:[{name:'스쿼트',lastPtCue:{date:'2026-12-28',note:'직접 작성한 지난 큐'}}]}).kind,'history');
});

test('new coaching copy is short and conversational, without internal titles or duplicated guide labels', ()=>{
  const run=app(async()=>Response.json({}));
  const cues=JSON.parse(run('JSON.stringify(WORKOUT_GUIDANCE.map(e=>e[2]))'));
  assert.equal(cues.length,34);
  for(const cue of cues){assert.ok(typeof cue==='string'&&cue.length<60);assert.match(cue,/세요\.$/);}
  assert.equal(new Set(cues).size,34);
  const date='2026-12-30',topic={date,title:'내부 분류용 주제',body:'무게를 내릴 때도 힘을 풀지 말아 보세요. 내리는 동작도 운동이에요.'};
  const msg=JSON.parse(run('JSON.stringify(getDailyWorkoutPoint('+JSON.stringify(date)+',{routines:[{name:"레그프레스"}]},'+JSON.stringify({scheduleAsOf:date,dailyCoaching:topic})+'))'));
  assert.ok(msg.note.length<125);
  assert.doesNotMatch(msg.note,/내부 분류용|오늘의 새 주제|기록 운동 체크|자동 체크/);
  assert.equal(msg.note,topic.body+' 레그프레스 할 때는 발 전체로 발판을 밀어보세요.');
});

test('current and prior PT cues take priority with exact aliases and date guards', () => {
  const run=app(async()=>Response.json({}));
  const point=(routines,insights={})=>JSON.parse(run('JSON.stringify(getDailyWorkoutPoint("2026-12-23",'+JSON.stringify({routines})+','+JSON.stringify(insights)+'))'));
  const history={scheduleAsOf:'2026-12-23',exerciseLibrary:[
    {name:'바벨 백스쿼트',lastPtCue:{date:'2026-12-21',note:'발 압력 기억하기'}},
    {name:'프론트스쿼트',lastPtCue:{date:'2026-12-24',note:'미래 피드백'}},
    {name:'벤치프레스',lastPtCue:{date:'2026-12-22',note:'다른 운동 메모'}}
  ]};
  let result=point([{name:'스쿼트',note:'오늘 직접 작성한 큐잉'}],history);
  assert.equal(result.kind,'manual');assert.match(result.note,/오늘 직접 작성한 큐잉/);
  result=point([{name:'스쿼트',routineType:'homework'}],history);
  assert.equal(result.kind,'history');assert.match(result.note,/지난 12\/21 PT: 발 압력 기억하기/);
  assert.equal(point([{name:'프론트스쿼트'}],history).kind,'exercise');
  assert.equal(point([{name:'스미스스쿼트'}],history).kind,'exercise');
  assert.equal(point([{name:'스쿼트'}],{...history,scheduleAsOf:'2026-12-22'}).kind,'exercise');
  assert.equal(point([],history).kind==='history',false);
});

test('member history exposes only earlier PT cues, not homework or same-day notes as previous feedback',()=>{
  const segment=(src,start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
  const ctx=vm.createContext({});
  vm.runInContext(segment(workerSource,'function shiftDay(', '// Read-only trainer dashboard')+
    segment(workerSource,'function weekMonday(', 'async function memberRowsAscending')+
    segment(workerSource,'function buildMemberInsights(', 'async function handleRecords'),ctx);
  const row=(date,routines)=>({date,data:{routines}});
  const rows=[
    row('2026-12-19',[{name:'스쿼트',note:'이전 큐',routineType:'pt'}]),
    row('2026-12-21',[{name:'스쿼트',note:'최신 PT 큐',routineType:'pt'}]),
    row('2026-12-22',[{name:'스쿼트',note:'개인운동 메모',routineType:'homework'}]),
    row('2026-12-23',[{name:'스쿼트',note:'당일 큐',routineType:'pt'}])
  ];
  const lib=JSON.parse(JSON.stringify(ctx.buildMemberInsights(rows,'2026-12-23'))).exerciseLibrary;
  assert.deepEqual(lib[0].lastPtCue,{date:'2026-12-21',note:'최신 PT 큐'});
  assert.equal(ctx.buildMemberInsights([row('2026-12-22',[{name:'스쿼트',routineType:'homework',note:'본인 메모'}])],'2026-12-23').exerciseLibrary[0].lastPtCue,null);
});

test('home preserves manual coach feedback, contextual content and existing controls without promises',()=>{
  const run=app(async()=>Response.json({}));
  const data=JSON.parse(run('JSON.stringify({workout:WORKOUT_GUIDANCE.flatMap(e=>e[1]), general:GENERAL_WORKOUT_POINTS, habits:MEMBER_HOME_HABIT_TIPS})'));
  for(const note of [...data.workout,...data.general,...data.habits])assert.equal(run('isSelfDirectedMemberTip('+JSON.stringify(note)+')'),true,note);
  assert.equal(new Set([...data.workout,...data.general]).size,data.workout.length+data.general.length);
  for(const unsafe of ['다음 수업 때 같이 확인해요.', '코치에게 알려주세요.', '다음 상담에 함께 볼게요.', '질문해보세요.', '영상 남겨주세요.']){
    assert.equal(run('isSelfDirectedMemberTip('+JSON.stringify(unsafe)+')'),false);
  }
  run("state.memberTab='report';state.loading=false;state.selectedDate='2026-12-23';state.record.headerMessage='';state.record.feedback={};state.record.routines=[{name:'스쿼트'}]");
  const html=run('renderMemberView()');
  assert.match(html,/FROM 명진 트레이너[\s\S]*수요일 운동 포인트 · 자동 가이드[\s\S]*스쿼트:/);
  assert.match(html,/fb-react-btn/);
  assert.equal((html.match(/id="go-lesson"/g)||[]).length,1);
  assert.doesNotMatch(html,/일어선 뒤 몸을 먼저 안정시키고/);
  run("state.record.headerMessage='다음 수업 때 직접 확인해요.';state.record.routines=[{name:'스쿼트',note:'발 압력 유지 <확인>'}]");
  const withManual=run('renderMemberView()');
  assert.match(withManual,/다음 수업 때 직접 확인해요[\s\S]*코치 핵심 큐잉[\s\S]*발 압력 유지 &lt;확인&gt;/);
  assert.doesNotMatch(withManual,/자동 가이드/);
  run("state.record.headerMessage=' ';state.record.feedback.workout='개인 운동 피드백';state.record.routines=[]");
  const manualOnly=run('renderMemberView()');
  assert.match(manualOnly,/개인 운동 피드백/);assert.doesNotMatch(manualOnly,/자동 가이드/);
  assert.match(source,/getMemberManualCoachNote\(\) \|\| getDailyWorkoutPoint\(state.selectedDate, state.record, state.insights\).note/);
});

test('app shell preserves five member tabs and reserves the quick-action space only when available', () => {
  const run = app(async () => Response.json({}));
  run("state.appMode='member'; state.memberTab='report'; state.loading=false; state.dayReadError=null; renderBottomNav()");
  assert.match(run("document.getElementById('bottom-nav').className"), /fit-has-quick-action/);
  const nav = run("document.getElementById('bottom-nav').innerHTML");
  assert.equal((nav.match(/class="m-nav-btn/g) || []).length, 5);
  assert.equal((nav.match(/aria-current="page"/g) || []).length, 1);
  assert.match(nav, /data-tab="report" aria-current="page"/);
  run("state.loading=true; renderBottomNav()");
  assert.doesNotMatch(run("document.getElementById('bottom-nav').className"), /fit-has-quick-action/);
  assert.equal(run("document.getElementById('member-fab-wrap').style.display"), 'none');
  assert.match(run("renderMemberView()"), /fit-loading.*role="status"/);
  run("state.loading=false; state.appMode='coach'; state.coachTab='coaching'; state.trainerPassword='fixture'; state.coachOverviewDate=state.selectedDate; state.trainerOverview=[{name:'QA',ptScheduled:true,ptTime:'18:00'}]; renderBottomNav()");
  assert.equal((run("document.getElementById('bottom-nav').innerHTML").match(/class="c-nav-btn/g) || []).length, 2);
  const coach = run('renderCoachView()');
  assert.equal((coach.match(/id="coach-quick-registration"/g) || []).length, 1);
  assert.ok(coach.indexOf('id="coach-quick-registration"') < coach.indexOf('코칭 브리핑'));
  assert.match(html, /#bottom-nav\.fit-has-quick-action \{ padding-right: 60px/);
  assert.match(html, /#member-fab-wrap \{ z-index: 41; bottom: calc\(8px/);
  assert.match(html, /prefers-reduced-motion: reduce/);
  assert.match(html, /aria-controls="fab-menu" aria-expanded="false"/);
  assert.match(html, /aria-busy="true"/);
  assert.match(source, /if \(!busy && renderedScreenKey !== screenKey\)/);
  assert.match(source, /if \(busy\) renderedScreenKey = undefined/);
});

test('PT lessons are complete and read-only while personal workouts retain set controls', () => {
  const run = app(async () => Response.json({}));
  run(`state.memberTab='lesson'; state.lessonView='today'; state.loading=false;
    state.record.routines=[{id:'pt', name:'PT 기록', sets:2, routineType:'pt', completedSets:[false, false]},
      {id:'legacy', name:'이전 수업', sets:3}];`);
  const ptOnly = run('renderMemberView()');
  assert.match(ptOnly, /수업 완료/);
  assert.match(ptOnly, /오늘 운동 종목 \(2\/2\)/);
  assert.doesNotMatch(ptOnly, /class="routine-(?:set-)?toggle|workout-save-status/);
  assert.doesNotMatch(ptOnly, /모두 체크/);

  run("state.record.routines.push({id:'homework',name:'개인운동',sets:3,routineType:'homework',completedSets:[true,false,false]});");
  const combined = run('renderMemberView()');
  assert.match(combined, /data-ridx="2" class="routine-toggle /);
  assert.match(combined, /data-set-ridx="2" data-set-idx="0"/);
  assert.doesNotMatch(combined, /data-set-ridx="[01]"/);
  assert.equal(run("enqueueWorkoutSave(state.record.routines[0],[0]); workoutSaveJobs.size"), 0);
  run("state.record.ptScheduled=true; state.record.ptTime='20:00'; state.record.routines=state.record.routines.slice(-1);");
  const homeworkOnly = run('renderMemberView()');
  assert.match(homeworkOnly, /20:00 수업/);
  assert.match(homeworkOnly, /PT 수업 일지는 아직 등록되지 않았어요/);
  run("state.record.routines.push({name:'PT 확인', routineType:'pt'});");
  assert.match(run('renderMemberView()'), /PT 수업 일지가 등록됐어요/);
});

test('coach video management fetches ten videos from the selected day in Korea time', async () => {
  const calls = [];
  const context = vm.createContext({
    URL, TextEncoder, TextDecoder, crypto, Headers, Response, Request, AbortSignal, performance,
    setTimeout, clearTimeout, console,
    fetch: async url => {
      const parsed = new URL(url);
      if (parsed.pathname === '/rest/v1/fit_members') return Response.json([{ id: 'test-member' }]);
      assert.equal(parsed.pathname, '/rest/v1/fit_direct_videos');
      calls.push(parsed.searchParams);
      // Model PostgREST MIME filtering against real stored values, rather than
      // returning fixtures regardless of the query. A dot after `video` is not
      // the MIME separator, and silently produced an empty list in production.
      const rows = Array.from({ length: parsed.searchParams.has('offset') ? 11 : 2 }, (_, i) => ({
        id: 'video-' + i, name: 'Video ' + i,
        mime: ['video/mp4', 'video/quicktime', 'video/webm'][i % 3]
      }));
      const filter = parsed.searchParams.get('mime');
      if (!filter) return Response.json(rows);
      rows.push({ id: 'photo', name: 'Photo', mime: 'image/jpeg' });
      assert.ok(filter.startsWith('like.'));
      const prefix = filter.slice(5, -1);
      return Response.json(rows.filter(row => row.mime.startsWith(prefix)));
    }
  });
  const mod = new vm.SourceTextModule(workerSource, { context });
  await mod.link(() => assert.fail('Unexpected module dependency'));
  await mod.evaluate();
  const env = { SUPABASE_URL: 'https://test.supabase.co', SUPABASE_SECRET_KEY: 'test-only', TRAINER_PASSWORD: 'coach-fixture' };
  const list = details => mod.namespace.default.fetch(new Request('https://fixture.test/api/records', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      action: 'directVideoList', member: 'Test member', password: 'coach-fixture', date, ...details
    })
  }), env);
  const first = await (await list({ page: 0 })).json();
  assert.equal(first.videos.length, 10);
  assert.equal(first.hasNext, true);
  assert.deepEqual(calls[0].getAll('created_at'), ['gte.2026-11-18T15:00:00.000Z', 'lt.2026-11-19T15:00:00.000Z']);
  assert.equal(calls[0].get('member_id'), 'eq.test-member');
  assert.equal(calls[0].get('mime'), 'like.video/*');
  assert.equal(calls[0].get('state'), 'eq.ready');
  assert.ok(first.videos.every(row => row.name.startsWith('Video ')));
  assert.equal(calls[0].get('limit'), '11');
  await list({ page: 5 });
  assert.equal(calls[1].get('offset'), '50');
  assert.equal((await list({ page: -1 })).status, 400);
  const legacy = await (await list({})).json();
  assert.equal(legacy.videos.length, 2);
  assert.equal(calls[2].has('created_at'), false);
});


test('quick registration uploads video and releases its lock on failure', async () => {
  const start = source.indexOf('async upload(file, member, exercise, upload) {');
  const end = source.indexOf('onSaved(date,lesson)', start);
  assert.ok(start >= 0 && end > start);
  let attempts = 0;
  const { upload, isBusy } = vm.runInNewContext(`
    let videoUploadInFlight = false;
    const requireCoach = () => {};
    const adapter = { ${source.slice(start, end)} };
    ({ upload: adapter.upload, isBusy: () => videoUploadInFlight });
  `, {
    async uploadDirectVideoFile(file, member, token, exercise, progress) {
      attempts++;
      if (attempts === 1) throw new Error('network failure');
      progress(50);
      return 'direct:test';
    }
  });
  const progress = [];
  const options = { onStage: (label, percent) => progress.push(percent) };
  await assert.rejects(upload({}, '테스트회원', '숄더 프레스', options), /network failure/);
  assert.equal(isBusy(), false);
  assert.equal(await upload({}, '테스트회원', '숄더 프레스', options), 'direct:test');
  assert.deepEqual(progress, [50]);
  assert.equal(isBusy(), false);
});


test('quick registration accepts informal Korean set notation safely', async () => {
  const { parseWorkout } = await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const now = new Date('2026-11-24T15:10:00Z');
  const names = ['테스트회원', '테스트회원둘'];
  const parse = (text) => parseWorkout(text, now, names);
  const base = parse('테스트회원 오늘 수업. 숄더 프레스 15kg 15회 4세트');
  for (const line of [
    '테스트회원 숄더 프레스 15키로 15번 4셋',
    '테 스트 회원 숄더 프레스 15 15 4',
    '테스트회원님 숄더 프레스 15x15x4'
  ]) {
    const workout = parse(line);
    assert.equal(workout.member, base.member);
    assert.equal(workout.date, base.date);
    assert.deepEqual(workout.exercises, base.exercises);
  }
  assert.equal(parse('어제, 테스트회원둘 숄더프레스 15 15 4').member, '테스트회원둘');
  assert.equal(parse('테스트회원 11/18 푸시업 맨몸 12 3').date, '2026-11-18');
  assert.equal(parse('테스트회원 숄더프레스 15회 4세트').exercises[0].sets[0].weightMissing, true);
  assert.equal(parse('테스트회원 숄더 프레스 15kg 15회 4세트, 영상은 숄더프레스').videoExercise, '숄더 프레스');
  assert.throws(() => parse('다른회원 숄더프레스 15 15 4'), /회원 이름/);
  assert.throws(() => parse('테스트회원 숄더프레스 -15kg 15회 4세트'));
  assert.throws(() => parse('테스트회원 숄더프레스 15kg 15회 4.5세트'));
  assert.throws(() => parseWorkout('테스트회원 스쿼트 40 10 3', now, ['테스트회원', '테 스트 회원']), /같은 회원/);
});


test('quick registration preserves numeric exercise names, calendar dates and multiple set groups', async () => {
  const {parseWorkout}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const parse=text=>parseWorkout('테스트회원 '+text,new Date('2026-12-21T03:00:00Z'),['테스트회원']);
  for(const name of ['90/90 호흡','벽 90/90 호흡','360 호흡','벤치 45 도 프레스','스쿼트 2 단계','1.5 레프 스쿼트','레그프레스 45도','3D 로우','벽 360 호흡']){
    const parsed=parse(name+' 20kg 10회 3세트 / 30kg 8회 1세트, 영상은 '+name);
    assert.equal(parsed.date,'2026-12-21');
    assert.equal(parsed.exercises[0].name,name);
    assert.equal(parsed.videoExercise,name);
    assert.deepEqual(parsed.exercises[0].sets,[...Array.from({length:3},()=>({weight_kg:20,reps:10})),{weight_kg:30,reps:8}]);
  }
  assert.equal(parse('11/18 90/90 호흡 12회 3세트').date,'2026-11-18');
  assert.equal(parse('90/90 호흡 12회 3세트').exercises[0].sets[0].weightMissing,true);
  assert.equal(parse('스쿼트20kg 10회 3세트').exercises[0].name,'스쿼트');
  assert.equal(parse('스쿼트 20 10 3').exercises[0].sets.length,3);
  assert.throws(()=>parse('스쿼트 20 10 3 4'));
  assert.throws(()=>parse('스쿼트 -20kg 10회 3세트'));
  assert.throws(()=>parse('2026-02-30 스쿼트 20 10 3'),/날짜/);
});

test('video upload reuses preparation started before save and reports transfer size', async () => {
  const start = source.indexOf('function videoRemuxBudget(');
  const end = source.indexOf('function applyCachedMemberData', start);
  assert.ok(start >= 0 && end > start);
  const calls = [];
  const original = { size: 4_200_000, name: 'test.mov', type: 'video/quicktime' };
  const prepared = { size: 2_100_000, name: 'test.mp4', type: 'video/mp4' };
  let time = 0;
  const upload = vm.runInNewContext(source.slice(start, end) + '\n uploadDirectVideoFile', {
    performance: { now: () => ++time }, setTimeout: (_fn, delay) => { assert.equal(delay, 6000); return 1; }, clearTimeout: () => {},
    state: { trainerPassword: 'coach-cookie' },
    normalizeVideoMime: (file) => file.type,
    makeUuidV4: () => 'test-video',
    MAX_VIDEO_UPLOAD_BYTES: 100_000_000,
    VIDEO_COMPRESSION_TARGET_BYTES: 50_000_000,
    videoSizeLabel: String,
    async postRecords(request) {
      calls.push(request.action);
      if (request.action === 'directVideoBegin') {
        assert.equal(request.size, prepared.size);
        return { status: 'success', url: 'https://example.test/put', storage: 'r2', partBytes: 6 * 1024 * 1024 };
      }
      return { status: 'success' };
    },
    async xhrVideoTransfer(url, file) {
      assert.equal(file, prepared);
      calls.push('transfer');
      return { ok: true };
    }
  });
  const job = { date: '2026-11-25', id:'test-video', preserveQuality:true, prepared: Promise.resolve({ file: prepared }), onPrepared: async()=>{assert.equal(job.file,prepared);assert.equal(job.id,'test-video');calls.push('persist');} };
  assert.equal(await upload(original, '테스트회원', '', '스쿼트', undefined, job), 'direct:test-video');
  assert.deepEqual(calls, ['persist', 'directVideoBegin', 'transfer', 'directVideoFinish']);
  assert.equal(job.timing.originalBytes, original.size);
  assert.equal(job.timing.sentBytes, prepared.size);
  assert.ok(job.timing.transfer > 0);
});


test('reissued member links expire and replace both the previous token and its sessions', async () => {
  const name = 'Fixture member';
  const oldToken = 'fixture-old-link';
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(oldToken)));
  const account = { id: 'fixture-id', is_archived: false, worker_link_generation: null, worker_link_expires_at: null,
    worker_link_sha256: Array.from(digest, value => value.toString(16).padStart(2, '0')).join('') };
  let writes = 0;
  const db = async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.hostname, 'link-fixture.supabase.co');
    if (parsed.pathname.endsWith('/fit_members')) {
      if (options.method === 'PATCH') {
        const patch = JSON.parse(options.body);
        assert.equal(parsed.searchParams.get('is_archived'), 'eq.false');
        assert.equal(parsed.searchParams.get('worker_link_generation'),
          account.worker_link_generation ? 'eq.' + account.worker_link_generation : 'is.null');
        assert.equal(patch.access_token_hash, null);
        assert.ok(Date.parse(patch.worker_link_expires_at) > Date.now());
        writes++;
        Object.assign(account, patch);
        return Response.json([account]);
      }
      return Response.json(parsed.searchParams.get('name') === 'eq.' + name ? [account] : []);
    }
    if (parsed.pathname.endsWith('/fit_columns')) return Response.json([]);
    assert.fail('Unexpected database route ' + parsed.pathname);
  };
  const mod = new vm.SourceTextModule(workerSource, {
    context: vm.createContext({ fetch: db, URL, Response, Request, Headers, TextEncoder, TextDecoder, AbortSignal,
      performance, crypto, btoa, atob })
  });
  await mod.link(() => {});
  await mod.evaluate();
  const origin = 'https://fit-fixture.test';
  const env = { SUPABASE_URL: 'https://link-fixture.supabase.co', SUPABASE_SECRET_KEY: 'fixture',
    MEMBER_SESSION_SECRET: 'fixture-member-link-secret-for-testing-only', TRAINER_PASSWORD: 'coach-fixture' };
  const send = (path, payload, cookie) => mod.namespace.default.fetch(new Request(origin + '/api/' + path, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ date, ...payload })
  }), env);
  const authenticate = token => send('records', { action: 'memberSession', member: name, token });
  const initial = await authenticate(oldToken);
  assert.equal(initial.status, 200);
  const oldSession = (await initial.json()).session;
  const denied = await send('records', { action: 'memberLinkRotate', name, member: name, session: oldSession });
  assert.equal(denied.status, 403);
  assert.equal(writes, 0);
  const login = await send('records', { action: 'verify', password: 'coach-fixture' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const rotated = await send('records', { action: 'memberLinkRotate', name }, cookie);
  assert.equal(rotated.status, 200);
  const current = await rotated.json();
  assert.equal(writes, 1);
  assert.match(current.token, /^fc2_/);
  assert.notEqual(current.token, oldToken);
  assert.equal((await authenticate(oldToken)).status, 403);
  assert.equal((await send('apps-script', { action: 'read', member: name, token: oldToken })).status, 403);
  assert.equal((await send('records', { action: 'columnList', member: name, session: oldSession })).status, 403);
  const restored = await send('apps-script', { action: 'getMemberLink', name }, cookie);
  assert.equal((await restored.json()).token, current.token);
  const renewed = await authenticate(current.token);
  assert.equal(renewed.status, 200);
  const activeSession = (await renewed.json()).session;
  assert.equal((await send('records', { action: 'columnList', member: name, session: activeSession })).status, 200);
  assert.equal((await send('records', { action: 'columnList', member: 'Different member', session: activeSession })).status, 403);
  account.worker_link_expires_at = new Date(Date.now() - 1000).toISOString();
  const expired = await authenticate(current.token);
  assert.equal(expired.status, 403);
  assert.equal((await expired.json()).code, 'link_expired');
  assert.equal((await send('records', { action: 'columnList', member: name, session: activeSession })).status, 403);
  const expiredLink = await send('apps-script', { action: 'getMemberLink', name }, cookie);
  assert.deepEqual(await expiredLink.json(), { status: 'success', code: 'link_expired' });
});

test('quick registration member selection avoids typing the member and retains exercise order', async () => {
  const { parseWorkout, quickWorkoutText } = await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const names = ['테스트회원', '다른회원'];
  const now = new Date('2026-12-09T03:00:00Z');
  const body = '스쿼트 40 10 3\n벤치프레스 20 12회 3세트';
  const result = parseWorkout(quickWorkoutText(body, names[0]), now, names, '2026-12-04');
  assert.equal(result.member, names[0]);
  assert.equal(result.date, '2026-12-04');
  assert.deepEqual(result.exercises.map(x => x.name), ['스쿼트', '벤치프레스']);
  assert.equal(result.exercises[1].sets.length, 3);
  assert.equal(quickWorkoutText('테스트회원 스쿼트 40 10 3', ''), '테스트회원 스쿼트 40 10 3');

});

test('quick registration numeric selectors preserve the entered values and optional weight', async () => {
  const { quickExerciseLine, parseWorkout } = await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const body = [quickExerciseLine('스쿼트','40','12','3'), quickExerciseLine('푸시업','','15','4')].join('\n');
  const result = parseWorkout('테스트회원 '+body, new Date(), ['테스트회원'], '2026-12-09');
  assert.equal(result.exercises[0].sets.length, 3);
  assert.equal(result.exercises[0].sets[0].weight_kg, 40);
  assert.equal(result.exercises[1].sets.length, 4);
  assert.equal(result.exercises[1].sets[0].reps, 15);
  assert.equal(result.exercises[1].sets[0].weightMissing, true);
  assert.throws(() => quickExerciseLine('스쿼트','-1','12','3'));
  assert.throws(() => quickExerciseLine('스쿼트','','0','3'));
});

test('quick registration batch links three videos and retries only unfinished uploads', async () => {
  const { parseWorkout, saveCoachBatch, validateVideoTargets } = await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const lesson = parseWorkout('테스트회원 스쿼트 40 12 3\n벤치프레스 30 10 3\n랫풀다운 25 15 3', new Date(), ['테스트회원'], '2026-12-09');
  const entries = lesson.exercises.map(({name},i)=>({exercise:name,file:{name:i+'.mov'},upload:{onStage(){}}}));
  let rows = [{id:1,name:'기존 운동'}], calls=[], fail=true;
  const api = {read:async()=>({nativeDaily:true,routines:rows}),write:async(member,date,items)=>{for(const item of items){const i=rows.findIndex(r=>r.id===item.id); if(i<0)rows.push(item);else rows[i]={...rows[i],...item};}},upload:async(file,member,name,upload)=>{calls.push(name);if(name==='벤치프레스'&&fail)throw new Error('network');return 'direct:'+upload.id;}};
  assert.throws(()=>validateVideoTargets(lesson,[entries[0],entries[0]]),/서로 다른/);
  await assert.rejects(saveCoachBatch(lesson,entries,api),/영상 2\/3/);
  fail=false;
  await saveCoachBatch(lesson,entries,api);
  assert.deepEqual(calls,['스쿼트','벤치프레스','벤치프레스','랫풀다운']);
  assert.equal(rows.length,4);
  assert.deepEqual(rows.slice(1).map(x=>x.name),lesson.exercises.map(x=>x.name));
  assert.equal(new Set(rows.slice(1).map(x=>x.videoId)).size,3);
  assert.ok(rows.slice(1).every(x=>x.videoId.startsWith('direct:')));
  await saveCoachBatch(lesson,entries,api);
  assert.equal(calls.length,4);
});

test('quick registration supports four videos and rejects five', async () => {
  const {parseWorkout,saveCoachBatch,validateVideoTargets}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const lesson=parseWorkout('테스트회원 스쿼트 40 12 3\n벤치프레스 30 10 3\n랫풀다운 25 15 3\n숄더프레스 15 12 3',new Date(),['테스트회원'],'2026-12-09');
  const entries=lesson.exercises.map(({name},i)=>({exercise:name,file:{name:i+'.mov'},upload:{onStage(){}}}));
  assert.throws(()=>validateVideoTargets(lesson,[...entries,entries[0]]),/최대 4개/);
  let rows=[], calls=0;
  const api={read:async()=>({nativeDaily:true,routines:rows}),write:async(m,d,items)=>{for(const item of items){const i=rows.findIndex(r=>r.id===item.id);if(i<0)rows.push(item);else rows[i]=item;}},upload:async(f,m,n,u)=>{calls++;return 'direct:'+u.id;}};
  await saveCoachBatch(lesson,entries,api); await saveCoachBatch(lesson,entries,api);
  assert.equal(calls,4);assert.equal(new Set(rows.map(r=>r.videoId)).size,4);assert.deepEqual(rows.map(r=>r.name),lesson.exercises.map(x=>x.name));
});

test('quick registration clears compression progress even on fallback or stalled encoder', async () => {
  const {prepareQuickVideo}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const file={size:23_600_000}, compressed={size:12_000_000};
  let ready=[], progress=[];
  await prepareQuickVideo(file,{prepare:async(f,s,report)=>{report('압축',80);return {file:compressed};}},new AbortController(),(...args)=>progress.push(args),r=>ready.push(r));
  assert.equal(ready[0].file,compressed);
  const controller=new AbortController();
  const result=await prepareQuickVideo(file,{prepare:async(f,s,report)=>{report('압축',80);return new Promise(()=>{});}},controller,(...args)=>progress.push(args),r=>ready.push(r));
  assert.equal(result.file,file);assert.equal(result.optimization,'deadline');assert.equal(controller.signal.aborted,true);assert.equal(ready.length,2);assert.equal(ready[1].file,file);
});

test('quick registration camera and album append without losing prior mapping, maximum four', async () => {
  const {appendQuickVideos}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const video = name => ({name, size:1000,type:'video/quicktime'});
  const valid = f => f.type.startsWith('video/');
  let entries = appendQuickVideos([], [video('camera.mov')], valid);
  entries[0].exercise='스쿼트';
  const first=entries[0];
  entries=appendQuickVideos(entries,[video('album.mov'),video('album2.mov')],valid);
  entries=appendQuickVideos(entries,[video('camera2.mov')],valid);
  assert.equal(entries.length,4);
  assert.equal(entries[0],first);
  assert.equal(entries[0].exercise,'스쿼트');
  assert.equal(appendQuickVideos(entries,[],valid),entries);
  assert.throws(()=>appendQuickVideos(entries,[video('extra.mov')],valid),/최대 4개/);
  assert.throws(()=>appendQuickVideos(entries.slice(0,1),[{name:'bad.jpg',size:10,type:'image/jpeg'}],valid),/100MB/);
  assert.equal(entries.length,4);
  const source=fs.readFileSync(new URL('./cloudflare-assets/fit-coach-quick-register.mjs',import.meta.url),'utf8');
  assert.match(source,/id="coach-quick-camera" type="file" accept="video\/\*" capture="environment"/);
  assert.match(source,/id="coach-quick-video" type="file" multiple/);
});

test('meal review check is coach-only, scoped, and supports cancel without changing feedback', async () => {
  const stamp='2026-12-09T10:00:00.000Z';
  const calls=[];
  const fetch=async(url,init={})=>{
    const path=new URL(url).pathname;
    if(path.endsWith('/fit_members'))return Response.json([{id:'test-member'}]);
    if(path.endsWith('/fit_mark_meal_checked')){
      const body=JSON.parse(init.body);calls.push(body);
      return Response.json(body.p_checked?stamp:null);
    }
    throw Error(path);
  };
  const mod=new vm.SourceTextModule(workerSource,{context:vm.createContext({fetch,URL,Response,Request,Headers,TextEncoder,TextDecoder,AbortSignal,performance,crypto,btoa,atob})});
  await mod.link(()=>{});await mod.evaluate();
  const env={TRAINER_PASSWORD:'fixture',SUPABASE_URL:'https://meal-review-fixture.supabase.co',SUPABASE_SECRET_KEY:'fixture',MEMBER_SESSION_SECRET:'fixture-member-session-secret-long'};
  const send=(extra)=>mod.namespace.default.fetch(new Request('https://fixture.test/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'coachMealCheck',member:'QA',date,mealKey:'breakfast',checked:true,...extra})}),env);
  assert.equal((await send({password:'wrong'})).status,403);
  assert.equal((await send({session:'invalid'})).status,403);
  assert.equal((await send({password:'fixture',mealKey:'invalid'})).status,400);
  const response=await send({password:'fixture'});
  assert.equal(response.status,200);assert.equal((await response.json()).checkedAt,stamp);
  const cancel=await send({password:'fixture',checked:false});
  assert.equal(cancel.status,200);assert.equal((await cancel.json()).invalidated,true);
  assert.deepEqual(calls,[{p_member:'test-member',p_date:date,p_meal:'breakfast',p_checked:true},{p_member:'test-member',p_date:date,p_meal:'breakfast',p_checked:false}]);
  assert.match(coachDetail,/data-meal-check/);assert.match(source,/신명진 트레이너가 확인했어요/);
});

test('quick registration saves separate coach cues and preserves existing notes on retry', async () => {
  const {parseWorkout,saveCoachBatch}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const lesson=parseWorkout('테스트회원 스쿼트 40 12 3\n랫풀다운 25 15 3',new Date(),['테스트회원'],'2026-12-09');
  lesson.exercises[0].note='발바닥 3점 지지\n천천히 하강';
  lesson.exercises[1].note='팔꿈치를 아래로';
  let rows=[{id:1,name:'기존 운동',note:'기존 큐잉'}];
  const api={read:async()=>({nativeDaily:true,routines:rows}),write:async(_,__,items)=>{rows.push(...items);}};
  await saveCoachBatch(lesson,[],api);
  assert.deepEqual(rows.map(r=>r.note),['기존 큐잉','발바닥 3점 지지\n천천히 하강','팔꿈치를 아래로']);
  await saveCoachBatch(lesson,[],api);
  assert.equal(rows.length,3);
});

test('past PT diary is a visible compact shortcut below workout note; todays PT stays prominent', () => {
  const run=app(async()=>Response.json({}));
  run("state.memberTab='report'; state.loading=false; state.selectedDate=getTodayKST(); state.record.routines=[]; state.record.ptScheduled=false; state.insights={latestPt:{date:'2026-12-07',count:3}};");
  const past=run('renderMemberView()');
  assert.match(past,/id="home-pt-diary" data-diary-date="2026-12-07" class="tap-scale/);
  assert.ok(past.indexOf('오늘 운동노트</h1>') < past.indexOf('id="home-pt-diary"'));
  assert.ok(past.indexOf('id="home-pt-diary"') < past.indexOf('id="home-magazine-list"'));
  assert.doesNotMatch(past,/오늘 할 일|home-quick-workout|home-quick-diet/);
  assert.match(past,/background:#0D756C/);
  assert.match(past,/최근 PT 일지[\s\S]*3개 종목[\s\S]*다시 보기/);
  run("state.record.routines=[{id:'hw',name:'개인운동',routineType:'homework',sets:3}];");
  const hw=run('renderMemberView()');
  assert.ok(hw.indexOf('id="btn-home-mission"') < hw.indexOf('id="home-pt-diary"'));
  run("state.record.ptScheduled=true; state.record.ptTime='20:00';");
  const scheduled=run('renderMemberView()');
  assert.ok(scheduled.indexOf('id="home-pt-schedule"') < scheduled.indexOf('id="home-pt-diary"'));
  run("state.record.routines.push({id:'pt',name:'스쿼트',routineType:'pt',sets:3});");
  const today=run('renderMemberView()');
  assert.match(today,/id="home-pt-diary"[^>]+class="card-teal/);
  assert.ok(today.indexOf('id="home-pt-diary"') < today.indexOf('id="home-magazine-list"'));
  assert.doesNotMatch(today,/오늘 할 일|home-quick-workout|home-quick-diet/);
  assert.equal((today.match(/id="home-pt-diary"/g)||[]).length,1);
});

test('home omits detailed statistics and hydration controls while diet retains hydration and calories', () => {
  const run=app(async()=>Response.json({}));
  run("state.memberTab='report'; state.loading=false; state.record.diet.water=750;");
  const home=run('renderMemberView()');
  assert.doesNotMatch(home,/상세 통계|id="btn-water-minus"|data-wml=|id="go-diet"|id="go-lesson-2"/);
  assert.match(home,/id="home-magazine-list"/);
  run("state.memberTab='diet';");
  const diet=run('renderMemberView()');
  assert.match(diet,/오늘 섭취 칼로리/);
  assert.match(diet,/오늘 수분 채우기/);
  assert.match(diet,/0\.75L/);
  assert.match(diet,/id="btn-water-minus"/);
  for (const ml of [250,500,1000]) assert.ok(diet.includes('data-wml="'+ml+'"'));
});

test('compact home weight card preserves palette, history, instructions and accessible controls', () => {
  const run=app(async()=>Response.json({}));
  run("state.memberTab='report'; state.isLive=true; state.loading=false; state.dayReadError=false;");
  const home=run('renderMemberView()');
  const card=home.match(/<section id="home-weight-quick"[\s\S]*?<\/section>/)?.[0];
  assert.ok(card);
  assert.match(card,/data-weight-badge role="status"/);
  assert.match(card,/min-h-\[48px\]/);
  assert.doesNotMatch(card,/<svg/);
  assert.ok(card.indexOf("weight-measure-guide") < card.indexOf("data-weight-history"));
  assert.match(card,/data-weight-history/);
  assert.match(card,/아침 공복, 같은 체중계/);
  assert.doesNotMatch(card,/min-h-\[78px\]/);
  const css=fs.readFileSync('cloudflare-assets/v2.tailwind.css','utf8');
  assert.match(css,/#home-weight-quick\{background:#29476c;border-color:#29476c;display:grid;gap:3px;padding:6px 12px\}/);
  const weight=fs.readFileSync('cloudflare-assets/fit-weight.mjs','utf8').split('export async function renderQuickWeight')[1];
  assert.match(weight,/aria-label="오늘 체중 \(kg\)"/);
  assert.match(weight,/min-h-\[44px\]/);
  assert.match(weight,/>저장<\/button>/);
  assert.match(weight,/data-weight-edit/);
});

test('weight records use authenticated member scope, reject coach writes and stale versions', async () => {
  const token='weight-fixture';
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),v=>v.toString(16).padStart(2,'0')).join('');
  const account={id:'fixture-member',is_archived:false,worker_link_sha256:digest,worker_link_generation:null,worker_link_expires_at:null};
  const id='00000000-0000-4000-8000-000000000001';let row=null,writes=0;
  const db=async(url,opts)=>{
    const u=new URL(url);
    if(u.pathname.endsWith('/fit_members'))return Response.json(u.searchParams.get('name')==='eq.QA'?[account]:[]);
    assert.ok(u.pathname.endsWith('/fit_weight_records'));
    if(opts.method==='POST'){writes++;const body=JSON.parse(opts.body);assert.equal(body.member_id,account.id);if(row)return Response.json({}, {status:409});row={...body,id,version:1};return Response.json([row]);}
    assert.equal(u.searchParams.get('member_id'),'eq.'+account.id);
    if(opts.method==='PATCH'||opts.method==='DELETE'){writes++;if(!row||u.searchParams.get('id')!=='eq.'+id||u.searchParams.get('version')!=='eq.'+row.version)return Response.json([]);if(opts.method==='DELETE'){const old=row;row=null;return Response.json([old]);}row={...row,...JSON.parse(opts.body)};return Response.json([row]);}
    const from=u.searchParams.get('recorded_on');
    const to=u.searchParams.getAll('recorded_on').at(-1);
    return Response.json(row&&(!from||row.recorded_on>=from.slice(4))&&(!to||row.recorded_on<=to.slice(4))?[row]:[]);
  };
  const mod=new vm.SourceTextModule(workerSource,{context:vm.createContext({fetch:db,URL,Response,Request,Headers,TextEncoder,TextDecoder,AbortSignal,performance,crypto,btoa,atob})});await mod.link(()=>{});await mod.evaluate();
  const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SECRET_KEY:'fixture',MEMBER_SESSION_SECRET:'fixture-member-link-secret-for-testing-only',TRAINER_PASSWORD:'coach-fixture'};
  const send=(action,extra={})=>mod.namespace.default.fetch(new Request('https://fixture.test/api/records',{method:'POST',headers:{Origin:'https://fixture.test','Content-Type':'application/json'},body:JSON.stringify({action,member:'QA',date,...extra})}),env);
  const auth=await send('memberSession',{token});assert.equal(auth.status,200);const {session}=await auth.json();
  const create={session,recorded_on:date,weight_kg:78.4,member_id:'other'};
  assert.equal((await send('weightCreate',create)).status,200);
  assert.equal((await (await send('weightList',{session,days:1})).json()).records.length,1);
  assert.equal((await (await send('weightList',{session,days:1,date:'2026-11-20'})).json()).records.length,0);
  assert.equal((await (await send('weightList',{password:'coach-fixture',days:1})).json()).records.length,1);
  assert.equal((await send('weightCreate',create)).status,409);
  assert.equal((await send('weightCreate',{...create,weight_kg:-1})).status,400);
  assert.equal((await send('weightList',{session,member:'Other'})).status,403);
  assert.equal((await send('weightCreate',{password:'coach-fixture',recorded_on:date,weight_kg:78})).status,403);
  assert.equal((await send('weightList',{password:'coach-fixture'})).status,200);
  assert.equal((await send('weightUpdate',{...create,id,version:1,weight_kg:78.6})).status,200);
  assert.equal((await send('weightDelete',{session,id,version:1})).status,409);
  assert.equal((await send('weightDelete',{session,id,version:2})).status,200);
  assert.equal((await send('weightList',{session})).headers.get('cache-control'),'no-store');
  assert.equal(writes,5);
});

test('lossless MOV compatibility pass produces MP4 and keeps original if aborted', async () => {
  const {remuxCompatibleMov}=await import('./cloudflare-assets/fit-video-encode.mjs');
  const fixture = Buffer.from('AAAAFGZ0eXBxdCAgAAACAHF0ICAAAAAId2lkZQAAAvdtZGF0AAACrQYF//+p3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTEgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MzoweDExMyBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MSBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0zIGJfcHlyYW1pZD0yIGJfYWRhcHQ9MSBiX2JpYXM9MCBkaXJlY3Q9MSB3ZWlnaHRiPTEgb3Blbl9nb3A9MCB3ZWlnaHRwPTIga2V5aW50PTI1MCBrZXlpbnRfbWluPTQgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAAVZYiEABL//vet34FNwys1a7fdt0/BAAAACUGaI2xBD/6rgAAAAAhBnkF4gj8voQAAAAgBnmJqQQ81IAAAAzhtb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAAD6AABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAACpHRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAD6AAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAIAAAACAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAA+gAACAAAAEAAAAAAhxtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAEAAAABAAH//AAAAAAAtaGRscgAAAABtaGxydmlkZQAAAAAAAAAAAAAAAAxWaWRlb0hhbmRsZXIAAAHHbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAALGhkbHIAAAAAZGhscnVybCAAAAAAAAAAAAAAAAALRGF0YUhhbmRsZXIAAAAkZGluZgAAABxkcmVmAAAAAAAAAAEAAAAMdXJsIAAAAAEAAAFbc3RibAAAAKtzdHNkAAAAAAAAAAEAAACbYXZjMQAAAAAAAAABAAAAAEZGTVAAAAIAAAACAAAgACAASAAAAEgAAAAAAAAAARVMYXZjNjEuMTkuMTAxIGxpYngyNjQAAAAAAAAAAAAAABj//wAAADVhdmNDAWQACv/hABhnZAAKrNlJbARAAAADAEAAAAMCA8SJZYABAAZo6+PLIsD9+PgAAAAAEHBhc3AAAAABAAAAAQAAABhzdHRzAAAAAAAAAAEAAAAEAAAQAAAAABRzdHNzAAAAAAAAAAEAAAABAAAAKGN0dHMAAAAAAAAAAwAAAAEAACAAAAAAAQAAQAAAAAACAAAQAAAAABxzdHNjAAAAAAAAAAEAAAABAAAABAAAAAEAAAAkc3RzegAAAAAAAAAAAAAABAAAAsoAAAANAAAADAAAAAwAAAAUc3RjbwAAAAAAAAABAAAAJAAAACB1ZHRhAAAAGKlzd3IADFXETGF2ZjYxLjcuMTAz','base64');
  const source=new File([fixture],'fixture.mov',{type:'video/quicktime'});
  const converted=await remuxCompatibleMov(source,new AbortController().signal);
  assert.notEqual(converted,source);
  assert.equal(converted.type,'video/mp4');
  assert.equal(converted.name,'fixture.mp4');
  const cancelled=new AbortController();cancelled.abort();
  await assert.rejects(remuxCompatibleMov(source,cancelled.signal));
});

test('failed video reloads signed address once then offers manual retry', async () => {
  const run=app(async()=>Response.json({}));
  run(`document.getElementById('modal-backdrop').classList.contains=()=>true;
    globalThis.calls=[]; globalThis.listeners={}; globalThis.manual=null;
    globalThis.video={isConnected:true,readyState:4,paused:false,addEventListener:(n,fn)=>{listeners[n]=fn}};
    globalThis.slot={isConnected:true,innerHTML:'',querySelector:s=>s==='video'?video:s==='[data-video-retry]'?{addEventListener:(_,fn)=>manual=fn}:null};
    resolvePlayableVideoUrl=async(id,auth,member,date,fresh)=>{calls.push({id,member,date,fresh});return 'https://fixture.test/video.mp4'};
  `);
  await run("mountReliableVideo(slot,'','direct:fixture','QA','2026-12-04',{session:'test'})");
  assert.equal(run('calls.length'),1);
  run("listeners.error()");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(run('calls.length'),2);
  assert.equal(run('calls[1].fresh'),true);
  run("listeners.error()");
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(run('slot.innerHTML'),/다시 재생하기/);
  assert.equal(run('calls.length'),2);
  run('manual()');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(run('calls.length'),3);
});

test('video startup timeout follows download progress but stays bounded and stops on the first frame', async () => {
  const run=app(async()=>Response.json({}));
  run(`document.getElementById('modal-backdrop').classList.contains=()=>true;
    globalThis.calls=[]; globalThis.listeners={}; globalThis.timers=new Map(); globalThis.clock=0; globalThis.serial=0;
    Date.now=()=>clock;
    setTimeout=(fn,ms)=>{const id=++serial;timers.set(id,{fn,due:clock+ms});return id};
    clearTimeout=id=>timers.delete(id);
    globalThis.advance=ms=>{clock+=ms;for(const [id,t] of [...timers])if(t.due<=clock){timers.delete(id);t.fn()}};
    globalThis.video={isConnected:true,readyState:0,paused:false,addEventListener:(n,fn)=>{listeners[n]=fn}};
    globalThis.slot={isConnected:true,innerHTML:'',querySelector:s=>s==='video'?video:null};
    resolvePlayableVideoUrl=async(id,auth,member,date,fresh)=>{calls.push(fresh);return 'https://fixture.test/video.mp4'};`);
  const mount="mountReliableVideo(slot,'','direct:fixture','QA','2026-12-04',{session:'test'})";
  await run(mount);
  run('advance(7000); listeners.progress(); advance(7000); listeners.progress(); advance(7000); listeners.progress(); advance(7000); listeners.progress()');
  assert.equal(run('calls.length'),1,'active download should survive 28 seconds without restarting');
  assert.equal(run('Math.min(...[...timers.values()].map(t=>t.due))'),30000);
  run('advance(2000)');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(run('calls.length'),2,'hard deadline still retries once');
  run('listeners.loadeddata(); advance(40000)');
  assert.equal(run('calls.length'),2,'first frame cancels startup timer');
  await run(mount);
  run('advance(7999); listeners.waiting(); advance(1)');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(run('calls.length'),4,'no download progress still retries at 8 seconds');
  run('listeners.loadeddata()');
});

test('coach member quick actions are first and outside tab panels', () => {
  const root=coachDetail.indexOf('id="cd-app-detail"');
  const nav=coachDetail.indexOf('class="cd-member-nav"',root);
  const tabs=coachDetail.indexOf('class="cd-tabs"',root);
  for (const id of ['cd-jump-reply','cd-preview-member','cd-copy-link','cd-reissue-link','cd-copy-handover']) {
    const marker='id="'+id+'"';
    const index=coachDetail.indexOf(marker,root);
    assert.ok(index>root && index<nav && index<tabs,id);
    assert.equal(coachDetail.split(marker).length,2,id);
  }
});

test('member video library defaults to exercise groups, preserves aliases and separates variants', () => {
  const run = app(() => assert.fail('No API request expected'));
  const videos = [
    {id:'direct:a', createdAt:'2026-12-10T00:00:00Z',question:'스쿼트'},
    {id:'direct:b', createdAt:'2026-12-14T00:00:00Z',question:'바벨 백스쿼트'},
    {id:'direct:c', createdAt:'2026-12-13T00:00:00Z',question:'벤치프레스'},
    {id:'direct:d', createdAt:'2026-12-12T00:00:00Z',question:'프론트스쿼트'},
    {id:'direct:e', createdAt:'2026-12-11T00:00:00Z',question:'회원 자세 체크 영상',name:'IMG_001.mp4'},
    {id:'direct:a', createdAt:'2026-12-10T00:00:00Z',question:'스쿼트'}
  ];
  run('state.directVideos = '+JSON.stringify(videos));
  assert.equal(run('state.memberVideoView.part'),'all');
  const grouped = run('renderMemberVideoLibrary()');
  assert.match(grouped,/data-video-part="all" aria-pressed="true"/);
  assert.match(grouped,/data-video-exercise="스쿼트"[\s\S]*?스쿼트[\s\S]*?2개[\s\S]*?data-dvid="direct:b"[\s\S]*?data-dvid="direct:a"/);
  assert.match(grouped,/data-video-exercise="프론트스쿼트"/);
  assert.match(grouped,/종목 미확인 영상/);
  assert.equal([...grouped.matchAll(/data-dvid="/g)].length,5);
  run("state.memberVideoView={part:'하체',videoLimit:10}");
  const legs = run('renderMemberVideoLibrary()');
  assert.equal([...legs.matchAll(/data-dvid="/g)].length,3);
  assert.doesNotMatch(legs,/data-dvid="direct:c"/);
  run("state.memberVideoView={part:'복근',videoLimit:10}");
  assert.match(run('renderMemberVideoLibrary()'),/이 부위에 분류된 영상이 없어요/);
  run("state.memberVideoView={part:'recent',videoLimit:3}");
  const recent=run('renderMemberVideoLibrary()');
  assert.deepEqual([...recent.matchAll(/data-dvid="([^"]+)"/g)].map(m=>m[1]),['direct:b','direct:c','direct:d']);
  assert.match(recent,/영상 더 보기/);
  run("state.memberVideoView={part:'all',videoLimit:2}");
  assert.match(run('renderMemberVideoLibrary()'),/종목 더 보기/);
  run("state.memberVideoView.videoLimit=12");
  assert.equal([...run('renderMemberVideoLibrary()').matchAll(/data-dvid="/g)].length,5);
  run("state.trainerPassword='test'");
  assert.match(run('renderMemberVideoLibrary()'),/data-dvdelid="direct:a"/);
});

test('direct capture requests HD, prioritizes MP4, and preserves camera quality through preparation and upload', async () => {
  const {quickCameraConstraints,quickCameraOptions,prepareQuickVideo} = await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  assert.equal(quickCameraConstraints.video.width.ideal,1920);
  assert.equal(quickCameraConstraints.video.height.ideal,1080);
  assert.equal(quickCameraConstraints.video.facingMode.ideal,'environment');
  assert.equal(quickCameraConstraints.audio,true);
  const mp4={isTypeSupported:type=>type.startsWith('video/mp4')};
  assert.match(quickCameraOptions(mp4,1080,1920).mimeType,/^video\/mp4/);
  assert.equal(quickCameraOptions(mp4,1080,1920).videoBitsPerSecond,6_500_000);
  assert.equal(quickCameraOptions(mp4,1280,720).videoBitsPerSecond,4_500_000);
  const webm={isTypeSupported:type=>type.startsWith('video/webm')};
  assert.match(quickCameraOptions(webm,1920,1080).mimeType,/^video\/webm/);
  const file={type:'video/mp4',size:48_000_000};
  const start=source.indexOf('function videoRemuxBudget('),end=source.indexOf('async function uploadDirectVideoFile(',start);
  const prepare=vm.runInNewContext(source.slice(start,end)+'\nprepareDirectVideo',{
    normalizeVideoMime:f=>f.type, VideoEncoder:class{},VideoDecoder:class{},AbortController,setTimeout,clearTimeout
  });
  const timing={};
  assert.equal(await prepare(file,()=>{},timing,undefined,true),file);
  assert.equal(timing.optimization,'capture-original');
  const result=await prepareQuickVideo(file,{prepare:async(f,_signal,_report,preserve)=>{
    assert.equal(preserve,true);return {file:f,optimization:'capture-original'};
  }},new AbortController(),()=>{},()=>{},true);
  assert.equal(result.file,file);
});


test('capture watchdogs allow lossless remux past the old three-second deadline', async () => {
  const start=source.indexOf('function videoRemuxBudget(');
  const end=source.indexOf('async function prepareDirectVideo(',start);
  const budget=vm.runInNewContext(source.slice(start,end)+'\nvideoPreparationBudget', {VIDEO_COMPRESSION_TARGET_BYTES:50_000_000});
  assert.deepEqual([4_000_000,48_000_000,80_000_000].map(size=>budget({size},true)),[6000,13000,13000]);
  assert.deepEqual([4_000_000,80_000_000].map(size=>budget({size},false)),[3000,10000]);
  const quickSource=fs.readFileSync(new URL('./cloudflare-assets/fit-coach-quick-register.mjs',import.meta.url),'utf8');
  const quickStart=quickSource.indexOf('export async function prepareQuickVideo(');
  const quickEnd=quickSource.indexOf('export function quickWorkoutText(',quickStart);
  let timer,delay,complete;
  const quick=vm.runInNewContext(quickSource.slice(quickStart,quickEnd).replace('export ','')+'\nprepareQuickVideo',{
    setTimeout(fn,ms){timer=fn;delay=ms;return 1;},clearTimeout(){timer=undefined;}
  });
  const file={size:4_000_000,type:'video/quicktime'},remuxed={size:4_000_000,type:'video/mp4'};
  let controller=new AbortController();
  const api={preparationBudget:budget,prepare:()=>new Promise(resolve=>{complete=resolve;})};
  const pending=quick(file,api,controller,()=>{},()=>{},true);
  await Promise.resolve();
  assert.equal(delay,6000);
  // At 4s the old 3s watchdog would have selected the original.
  assert.ok(delay>4000);
  complete({file:remuxed,optimization:'compatible-mp4'});
  assert.equal((await pending).file,remuxed);
  assert.equal(controller.signal.aborted,false);
  assert.equal(timer,undefined);
  controller=new AbortController();
  const fallback=quick(file,api,controller,()=>{},()=>{},true);
  await Promise.resolve();
  timer();
  assert.equal((await fallback).file,file);
  assert.equal(controller.signal.aborted,true);
});

test('fragmented camera MP4 becomes flat fast-start MP4 with preserved video dimensions and duration', async () => {
  const {remuxCompatibleMov}=await import('./cloudflare-assets/fit-video-encode.mjs');
  const {Input,BlobSource,MP4}=await import('./cloudflare-assets/vendor/mediabunny-1.66.2.mjs');
  const fixture=Buffer.from('AAAAHGZ0eXBpc281AAACAGlzbzVpc282bXA0MQAAAuVtb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAAAAAABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAB6HRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAIAAAACAAAAAAAYRtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAEAAAAAAAFXEAAAAAAAtaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAEvbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAA73N0YmwAAACjc3RzZAAAAAAAAAABAAAAk2F2YzEAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAIAAgAEgAAABIAAAAAAAAAAEVTGF2YzYxLjE5LjEwMSBsaWJ4MjY0AAAAAAAAAAAAAAAY//8AAAAtYXZjQwFCwAr/4QAWZ0LACtolsBEAAAMAAQAAAwAEDxImoAEABGjOD8gAAAAQcGFzcAAAAAEAAAABAAAAEHN0dHMAAAAAAAAAAAAAABBzdHNjAAAAAAAAAAAAAAAUc3RzegAAAAAAAAAAAAAAAAAAABBzdGNvAAAAAAAAAAAAAAAobXZleAAAACB0cmV4AAAAAAAAAAEAAAABAAAAAAAAAAAAAAAAAAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2MS43LjEwMwAAAHBtb29mAAAAEG1maGQAAAAAAAAAAQAAAFh0cmFmAAAAHHRmaGQAAgA4AAAAAQAAIAAAAAJlAQEAAAAAABR0ZmR0AQAAAAAAAAAAAAAAAAAAIHRydW4AAAIFAAAAAgAAAHgCAAAAAAACZQAAAAoAAAJ3bWRhdAAAAlEGBf//TdxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjQgcjMxMDggMzFlMTlmOSAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjMgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0wIHJlZj0xIGRlYmxvY2s9MDowOjAgYW5hbHlzZT0wOjAgbWU9ZGlhIHN1Ym1lPTAgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MCBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTAgOHg4ZGN0PTAgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9MCB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0wIHdlaWdodHA9MCBrZXlpbnQ9MiBrZXlpbnRfbWluPTEgc2NlbmVjdXQ9MCBpbnRyYV9yZWZyZXNoPTAgcmM9Y3JmIG1idHJlZT0wIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTAAgAAAAAxliIQ6JigACQLJ114AAAAGQZogEqLAAAAAcG1vb2YAAAAQbWZoZAAAAAAAAAACAAAAWHRyYWYAAAAcdGZoZAACADgAAAABAAAgAAAAABEBAQAAAAAAFHRmZHQBAAAAAAAAAAAAQAAAAAAgdHJ1bgAAAgUAAAACAAAAeAIAAAAAAAARAAAACgAAACNtZGF0AAAADWWIggMomKAALC8nXXgAAAAGQZogEqLAAAAAVm1mcmEAAAA+dGZyYQEAAAAAAAABAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAMBAQEBAAAAAAAAQAAAAAAAAAAF6AEBAQAAABBtZnJvAAAAAAAAAFY=','base64');
  const original=new File([fixture],'capture.mp4',{type:'video/mp4'});
  const signal=new AbortController().signal;
  const before=new Input({formats:[MP4],source:new BlobSource(original)});
  assert.equal(await before.getDurationFromMetadata(),null);
  const duration=await before.computeDuration(); before.dispose();
  const converted=await remuxCompatibleMov(original,signal);
  assert.notEqual(original,converted);
  const bytes=Buffer.from(await converted.arrayBuffer());
  assert.ok(bytes.indexOf('moov')<bytes.indexOf('mdat'));
  assert.equal(bytes.indexOf('moof'),-1);
  const after=new Input({formats:[MP4],source:new BlobSource(converted)});
  assert.equal(await after.getDurationFromMetadata(),duration);
  const video=await after.getPrimaryVideoTrack();
  assert.equal(await video.getDisplayWidth(),32);assert.equal(await video.getDisplayHeight(),32);
  after.dispose();
  assert.equal(await remuxCompatibleMov(converted,signal),converted);
});

test('video URL warming deduplicates requests and never reuses another credential or member', async () => {
  const run=app(async()=>Response.json({}));
  run(`state.appMode='member'; state.session='session-1'; globalThis.calls=[];
    postRecords=async payload=>{calls.push(payload);return {url:'https://fixture.test/video.mp4'}};
    globalThis.button={dataset:{dvid:'direct:fixture'}};`);
  run('warmVideoButton(button)');
  await run("resolvePlayableVideoUrl('direct:fixture',{session:'session-1'},state.memberName)");
  assert.equal(run('calls.length'),1);
  await run("resolvePlayableVideoUrl('direct:fixture',{session:'session-2'},state.memberName)");
  assert.equal(run('calls.length'),2);
  await run("resolvePlayableVideoUrl('direct:fixture',{session:'session-2'},'Other')");
  assert.equal(run('calls.length'),3);
  await run("resolvePlayableVideoUrl('direct:fixture',{session:'session-2'},'Other',state.selectedDate,true)");
  assert.equal(run('calls.length'),4);
  run("state.session=''; warmVideoButton(button)");
  assert.equal(run('calls.length'),4);
});

test('direct video grant recovers a stalled foreground request with one bounded duplicate', async () => {
  const run=app(async()=>Response.json({}));
  run(`globalThis.calls=0; globalThis.finishFirst=null;
    globalThis.grant=createVideoGrantRequest(()=>++calls===1
      ? new Promise(resolve=>{finishFirst=resolve}) : Promise.resolve('recovered'),15);
    grant.prioritize(()=>true);`);
  assert.equal(await run('grant.promise'),'recovered');
  assert.equal(run('calls'),2);
  run("finishFirst('late')");
  assert.equal(await run('grant.promise'),'recovered');
});

test('video grant does not duplicate fast, background, closed or denied requests', async () => {
  const run=app(async()=>Response.json({}));
  run(`globalThis.calls=0; globalThis.grant=createVideoGrantRequest(
    ()=>{calls++;return Promise.resolve('fast')},10); grant.prioritize(()=>true)`);
  assert.equal(await run('grant.promise'),'fast');
  await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal(run('calls'),1);
  for (const mode of ['background','closed']) {
    run(`calls=0; globalThis.finishFirst=null; globalThis.open=true;
      grant=createVideoGrantRequest(()=>{calls++;return new Promise(resolve=>{finishFirst=resolve})},10);
      ${mode==='closed'?'grant.prioritize(()=>open); open=false;':''}`);
    await new Promise(resolve=>setTimeout(resolve,25));
    assert.equal(run('calls'),1,mode);
    run("finishFirst('ok')");
    assert.equal(await run('grant.promise'),'ok');
  }
  run(`calls=0; grant=createVideoGrantRequest(()=>{calls++;throw Object.assign(new Error('denied'),{status:403})},10);
    grant.prioritize(()=>true)`);
  await assert.rejects(run('grant.promise'),/denied/);
  assert.equal(run('calls'),1);
});

test('video grant retries transient foreground failure but never loops or retries a background failure', async () => {
  const run=app(async()=>Response.json({}));
  run(`globalThis.calls=0; globalThis.grant=createVideoGrantRequest(
    ()=>{calls++;throw Object.assign(new Error('offline'),{status:503})},1000);
    grant.prioritize(()=>true)`);
  await assert.rejects(run('grant.promise'),/offline/);
  assert.equal(run('calls'),2);
  run(`calls=0; grant=createVideoGrantRequest(()=>{calls++;throw new Error('offline')},10)`);
  await assert.rejects(run('grant.promise'),/offline/);
  assert.equal(run('calls'),1);
});

test('coach can copy the previous PT day in stored order without copying homework or private metadata',async()=>{
  const mod=new vm.SourceTextModule(workerSource+'\nexport {buildWorkoutHistory};');
  await mod.link(()=>{});await mod.evaluate();
  const rows=[
    {record_date:'2026-12-30',routines:[{name:'오늘 운동',sets:3,reps:12,weight:15}]},
    {record_date:'2026-12-29',routines:[{name:'숙제',routineType:'homework',sets:2,reps:12,weight:30,completedSets:[true]}]},
    {record_date:'2026-12-27',routines:[
      {name:'90/90 호흡',routineType:'pt',sets:2,reps:10,note:'private',videoId:'secret'},
      {name:'스쿼트',routineType:'pt',setDetails:[{weight:0,reps:10},{weight:40,reps:8},{weight:40,reps:8}],completedSets:[true,true,true]},
      {name:'개인운동',routineType:'homework',sets:3,reps:10}
    ]},
    {record_date:'2026-12-25',routines:[{name:'오래된 운동',sets:3,reps:12,weight:30}]}
  ];
  const read=async(path)=>{assert.ok(path.includes('member_id=eq.fixture-id'));return rows;};
  const coach=await mod.namespace.buildWorkoutHistory(read,'fixture-id','2026-12-30','2026-12',true);
  const member=await mod.namespace.buildWorkoutHistory(read,'fixture-id','2026-12-30','2026-12');
  assert.equal(member.previousPt,undefined);
  assert.equal(coach.previousPt.date,'2026-12-27');
  assert.deepEqual(JSON.parse(JSON.stringify(coach.previousPt.exercises.map(x=>x.name))),['90/90 호흡','스쿼트']);
  assert.doesNotMatch(JSON.stringify(coach.previousPt),/private|secret|completedSets|개인운동/);
  const {previousPtDraft,parseWorkout,quickWorkoutText}=await import('./cloudflare-assets/fit-coach-quick-register.mjs');
  const draft=previousPtDraft(coach,'2026-12-30');
  assert.equal(draft.text,'90/90 호흡 10회 2세트\n스쿼트 0kg 10회 1세트 / 40kg 8회 2세트');
  const edited=draft.text.replace('40kg','45kg');
  const lesson=parseWorkout(quickWorkoutText(edited,'테스트회원'),new Date(),['테스트회원'],'2026-12-30');
  assert.equal(lesson.date,'2026-12-30');
  assert.equal(lesson.exercises[0].sets[0].weightMissing,true);
  assert.deepEqual(lesson.exercises[1].sets.map(s=>s.weight_kg),[0,45,45]);
  assert.equal(previousPtDraft(coach,'2026-12-27'),null);
  assert.equal(previousPtDraft({status:'error'},'2026-12-30'),null);
  assert.throws(()=>previousPtDraft({status:'success',previousPt:{date:'2026-12-27',exercises:[{name:'스쿼트',groups:[{reps:'',sets:3}]}]}},'2026-12-30'));
});
