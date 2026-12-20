const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync('cloudflare-assets/fit-app.js','utf8');
const section=app.slice(app.indexOf('    // Install guidance is device-local'),app.indexOf('    function renderMemberView()'));
function harness(ua, {platform='',touch=0,installed=false,mode='member',verified=true}={}) {
  const db=new Map(), sessionDb=new Map(), events={}, nodes=new Map(), context=vm.createContext({
    URL,URLSearchParams,setTimeout,clearTimeout,navigator:{userAgent:ua,platform,maxTouchPoints:touch,standalone:installed},
    window:{addEventListener:(k,v)=>events[k]=v,matchMedia:()=>({matches:false})},
    localStorage:{getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)},
    sessionStorage:{getItem:k=>sessionDb.get(k),setItem:(k,v)=>sessionDb.set(k,v)},
    state:{appMode:mode,isLive:true,token:'test-only',loading:false,dayReadError:null,mealReadVerified:verified},
    document:{getElementById:id=>nodes.get(id)},
  });
  vm.runInContext(section,context);
  return {context,db,sessionDb,events,nodes,eval:s=>vm.runInContext(s,context)};
}
test('mobile detection supports iPhone, iPad desktop UA, Android and KakaoTalk',()=>{
  for (const [ua,opts,expected] of [
    ['iPhone Safari',{},'ios'],['Macintosh Safari',{platform:'MacIntel',touch:5},'ios'],
    ['Android Chrome',{},'android'],['Windows Chrome',{},'desktop']
  ]) assert.equal(harness(ua,opts).eval('fitInstallDevice().platform'),expected);
  assert.equal(harness('iPhone KAKAOTALK').eval('fitInstallDevice().webview'),true);
  assert.equal(harness('Android Chrome wv').eval('fitInstallDevice().webview'),true);
});
test('uninstalled member guide remains reachable after dismissal, desktop-site mode and unverified day',()=>{
  const h=harness('iPhone Safari');
  assert.match(h.eval('renderFitInstallBanner()'),/홈 화면에 앱처럼 추가하기/);
  assert.match(h.eval('renderFitInstallBanner()'),/id="fit-install-dismiss"/);
  h.eval('dismissFitInstallGuide()');
  assert.match(h.eval('renderFitInstallBanner()'),/id="fit-install-reopen"/);
  assert.doesNotMatch(h.eval('renderFitInstallBanner()'),/id="fit-install-dismiss"/);
  assert.equal(h.db.get('fit_install_guide_dismissed_v1'),'1');
  for(const [ua,opts] of [['iPhone Safari',{verified:false}],['Windows Chrome',{}]]) {
    assert.match(harness(ua,opts).eval('renderFitInstallBanner()'),/id="fit-install-reopen"/);
  }
  assert.equal(harness('iPhone Safari',{mode:'coach'}).eval('renderFitInstallBanner()'),'');
  const reopened=harness('iPhone Safari');reopened.db.set('fit_install_guide_dismissed_v1','1');
  assert.match(reopened.eval('renderFitInstallBanner()'),/id="fit-install-reopen"/);
  assert.doesNotMatch(reopened.eval('renderFitInstallBanner()'),/id="fit-install-dismiss"/);
});
test('installed iOS or standalone app hides guide; native Android appinstalled hides this tab through reload',()=>{
  const ios=harness('iPhone Safari',{installed:true});
  assert.equal(ios.eval('renderFitInstallBanner()'),'');
  const android=harness('Android Chrome');
  android.context.window.matchMedia=()=>({matches:true});
  assert.equal(android.eval('renderFitInstallBanner()'),'');
  const normal=harness('Android Chrome');let markup='existing';
  normal.nodes.set('fit-install-banner',{set outerHTML(v){markup=v;}});
  normal.events.appinstalled();
  assert.equal(markup,'');assert.equal(normal.eval('renderFitInstallBanner()'),'');
  assert.equal(normal.sessionDb.get('fit_install_completed_in_tab_v1'),'1');
  const reloaded=harness('Android Chrome');
  reloaded.sessionDb.set('fit_install_completed_in_tab_v1','1');
  assert.equal(reloaded.eval('renderFitInstallBanner()'),'');
  const dismissed=harness('Android Chrome');dismissed.eval('dismissFitInstallGuide()');
  assert.match(dismissed.eval('renderFitInstallBanner()'),/id="fit-install-reopen"/);
});
test('dismissal replaces expanded banner in place and rebinds the persistent controls',()=>{
  const h=harness('Android Chrome');let markup='',bound=0;
  h.nodes.set('fit-install-banner',{set outerHTML(v){markup=v;}});
  h.nodes.set('fit-install-open',{set onclick(v){bound++;}});
  h.nodes.set('fit-install-reopen',{set onclick(v){bound++;}});
  h.eval('dismissFitInstallGuide()');
  assert.match(markup,/id="fit-install-reopen"/);assert.doesNotMatch(markup,/id="fit-install-dismiss"/);assert.equal(bound,2);
});
test('platform steps include actual menu wording and webview exit',()=>{
  const h=harness('iPhone Safari');
  assert.match(JSON.stringify(h.eval("fitInstallSteps('ios',true)")),/외부 브라우저.*공유.*홈 화면에 추가.*웹 앱으로 열기/);
  assert.match(JSON.stringify(h.eval("fitInstallSteps('android',false)")),/Chrome.*홈 화면에 추가.*설치/);
  assert.match(app,/id="fit-install-reopen"/);
});
test('native Android installation prompt is captured only for supported Android browser',()=>{
  for(const [ua,expected] of [['Android Chrome',true],['Android KAKAOTALK',false],['Windows Chrome',false]]) {
    const h=harness(ua);let prevented=false;
    h.events.beforeinstallprompt({preventDefault(){prevented=true;}});
    assert.equal(prevented,expected);
  }
});
test('recovery accepts only same-origin member links and never accepts a bare URL or foreign credentials',()=>{
  const h=harness('iPhone Safari'), origin='https://fit.example';
  const parse=raw=>h.context.parseFitInstallMemberLink(raw,origin);
  assert.equal(parse(origin+'/#name=Test&token=sample').token,'sample');
  assert.equal(parse(origin+'/v2?name=Test&token=sample').name,'Test');
  for (const invalid of [origin, 'https://evil.example/#name=Test&token=sample',origin+'/api/records#name=Test&token=sample',origin+'/#name=Test',origin+'/#token=sample',origin+'/#name=Test&token='+ 'x'.repeat(201),'javascript:alert(1)']) assert.equal(parse(invalid),null);
  assert.match(app,/location.replace\(memberLinkUrl\(location.origin \+ '\/', parsed.name, parsed.token\)\)/);
});
test('both device choices are visible in either guide, with explicit contrast and narrow-screen layout',()=>{
  const h=harness('Android Chrome');
  let html='';
  h.context.openModal=(_,markup)=>{html=markup;};
  h.context.document.querySelectorAll=()=>[];
  for (const platform of ['android','ios']) {
    h.context.openFitInstallGuide(platform);
    assert.match(html,/data-fit-install-platform="ios"[^>]+>\s*<strong>아이폰 · 아이패드<\/strong>/);
    assert.match(html,/data-fit-install-platform="android"[^>]+>\s*<strong>갤럭시 · 안드로이드<\/strong>/);
    assert.match(html,/아이폰·아이패드와 갤럭시 모두 이용할 수 있어요/);
    assert.match(html,new RegExp('data-fit-install-platform="'+platform+'" aria-pressed="true"'));
  }
  const css=fs.readFileSync('cloudflare-assets/index.html','utf8');
  assert.match(css,/\.fit-install-platforms\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css,/\.fit-install-platform\s*\{[^}]*color: #302C26; background: #F7F4EE/);
  assert.match(css,/\.fit-install-platform\[aria-pressed="true"\]\s*\{[^}]*color: #FFFFFF; background: #49463D/);
  assert.match(css,/@media \(max-width: 340px\).*grid-template-columns: 1fr/);
});

function installAccount(h, requests, db, member='QA') {
  Object.assign(h.context.state,{memberName:member,session:'fixture-session',selectedDate:'2026-12-20'});
  h.context.location=new URL('https://fit-connect.sinm54388.workers.dev/');
  h.context.postRecords=async payload=>{
    requests.push(payload);
    const key=payload.member+':'+payload.platform;
    if(payload.installed===true) db.set(key,true);
    return {installed:db.get(key)===true};
  };
}
test('iOS standalone launch syncs install to separate Safari storage; other member/platform stays visible',async()=>{
  const accountDB=new Map(), requests=[];
  const native=harness('iPhone Safari',{installed:true});
  installAccount(native,requests,accountDB);
  await native.eval('syncFitInstallStatus()');
  assert.equal(native.eval('renderFitInstallBanner()'),'');
  assert.equal(native.eval('renderFitInstallHelp()'),'');
  assert.equal(requests[0].installed,true);
  const browser=harness('iPhone Safari');
  installAccount(browser,requests,accountDB);
  assert.match(browser.eval('renderFitInstallBanner()'),/앱 설치 방법/); // immediately reachable while status loads
  await browser.eval('syncFitInstallStatus()');
  assert.equal(browser.eval('renderFitInstallBanner()'),'');
  assert.match(browser.eval('renderFitInstallHelp()'),/앱 설치 방법 · 다른 기기에서 설치하기/);
  assert.equal(browser.db.size,0); // independent Safari storage
  for(const [ua,member] of [['iPhone Safari','OTHER'],['Android Chrome','QA']]){
    const h=harness(ua);installAccount(h,requests,accountDB,member);
    await h.eval('syncFitInstallStatus()');
    assert.match(h.eval('renderFitInstallBanner()'),/홈 화면에 앱처럼 추가하기/);
  }
});
test('Galaxy browser installed related apps API detects this PWA and ignores unrelated apps',async()=>{
  const db=new Map(), requests=[];
  for(const [id,expected] of [['https://fit-connect.sinm54388.workers.dev/',true],['https://other.example/',false]]){
    const h=harness('Android Chrome');installAccount(h,requests,db,id);
    h.context.navigator.getInstalledRelatedApps=async()=>[{platform:'webapp',id}];
    await h.eval('syncFitInstallStatus()');
    assert.equal(h.eval('renderFitInstallBanner()')==='',expected);
    assert.equal(requests.at(-1).installed,expected?true:undefined);
  }
});
test('Galaxy standalone sync works even if browser has no detection API, and errors leave guide accessible',async()=>{
  const db=new Map(),requests=[];
  const native=harness('Android Chrome');installAccount(native,requests,db);
  native.context.window.matchMedia=()=>({matches:true});
  await native.eval('syncFitInstallStatus()');
  assert.equal(requests[0].installed,true);
  const samsung=harness('Android SamsungBrowser');installAccount(samsung,requests,db);
  await samsung.eval('syncFitInstallStatus()');
  assert.equal(samsung.eval('renderFitInstallBanner()'),'');
  assert.match(samsung.eval('renderFitInstallHelp()'),/다른 기기/);
  const failure=harness('iPhone Safari');installAccount(failure,requests,db);
  failure.context.postRecords=async()=>{throw Error('offline')};
  await failure.eval('syncFitInstallStatus()');
  assert.match(failure.eval('renderFitInstallBanner()'),/홈 화면에 앱처럼 추가하기/);
});
test('returning to browser refreshes account flag; stale response cannot affect another member',async()=>{
  const db=new Map(),requests=[],h=harness('iPhone Safari');installAccount(h,requests,db);
  await h.eval('syncFitInstallStatus()');
  assert.match(h.eval('renderFitInstallBanner()'),/홈 화면에 앱처럼 추가하기/);
  db.set('QA:ios',true);
  await h.eval('syncFitInstallStatus(true)');
  assert.equal(h.eval('renderFitInstallBanner()'),'');
  let complete;
  h.context.postRecords=()=>new Promise(resolve=>{complete=resolve});
  const pending=h.eval('syncFitInstallStatus(true)');
  h.context.state.memberName='OTHER';
  complete({installed:true});await pending;
  assert.equal(h.eval('fitInstallPreviouslyLaunched()'),false);
});
test('manifest has stable root id and self-related webapp for browser-native detection',()=>{
  const m=JSON.parse(fs.readFileSync('cloudflare-assets/manifest.webmanifest','utf8'));
  assert.equal(m.id,'/');assert.equal(m.start_url,'/');assert.equal(m.display,'standalone');
  assert.deepEqual(m.related_applications,[{platform:'webapp',url:'/manifest.webmanifest',id:'https://fit-connect.sinm54388.workers.dev/'}]);
  assert.equal(m.prefer_related_applications,false);
});

test('uninstalled mobile member can open the guide immediately even while native/app account status never settles',async()=>{
  const h=harness('Android Chrome'),requests=[],db=new Map();
  installAccount(h,requests,db);
  h.context.navigator.getInstalledRelatedApps=()=>new Promise(()=>{});
  h.context.postRecords=()=>new Promise(()=>{});
  void h.eval('syncFitInstallStatus()');
  assert.match(h.eval('renderFitInstallBanner()'),/id="fit-install-open"/);
  assert.match(h.eval('renderFitInstallBanner()'),/아이폰 · 아이패드 · 갤럭시 모두 가능/);
  let html='';
  h.context.openModal=(_,markup)=>{html=markup;};
  h.context.document.querySelectorAll=()=>[];
  h.eval('openFitInstallGuide()');
  assert.match(html,/data-fit-install-platform="ios"/);
  assert.match(html,/data-fit-install-platform="android"/);
});
test('confirmed account suppression still exposes a manual install link by the top home card',()=>{
  const h=harness('iPhone Safari');installAccount(h,[],new Map());
  h.eval('fitInstallSync={scope:fitInstallScope(),installed:true,pending:false}');
  assert.equal(h.eval('renderFitInstallBanner()'),'');
  assert.match(h.eval('renderFitInstallHelp()'),/앱 설치 방법/);
  assert.ok(app.indexOf('id="fit-install-help-slot"') - app.indexOf('id="fit-install-slot"') < 200);
});
test('native related apps timeout does not prevent checking the member server',async()=>{
  const h=harness('Android Chrome'),requests=[];
  installAccount(h,requests,new Map());
  h.context.navigator.getInstalledRelatedApps=()=>new Promise(()=>{});
  h.context.setTimeout=(fn)=>{fn();return 123;};
  h.context.clearTimeout=()=>{};
  await h.eval('syncFitInstallStatus()');
  assert.equal(requests.length,1);
  assert.match(h.eval('renderFitInstallBanner()'),/홈 화면에 앱처럼 추가하기/);
});

test('top install button invokes Android native install prompt directly once, not a guide first',async()=>{
  const h=harness('Android Chrome');
  let clicks=0, prevent=0, guide=0;
  let resolveChoice;
  h.context.openFitInstallGuide=()=>{guide++;};
  h.events.beforeinstallprompt({
    preventDefault(){prevent++;},
    prompt(){clicks++; return Promise.resolve();},
    userChoice:new Promise(r=>{resolveChoice=r;})
  });
  let primary;
  h.nodes.set('fit-install-open',{set onclick(fn){primary=fn;}});
  h.eval('bindFitInstallControls()');
  assert.match(h.eval('renderFitInstallBanner()'),/앱 바로 설치하기/);
  const pending=primary();
  assert.equal(clicks,1); // immediate in the click before any await
  assert.equal(guide,0);
  await primary();
  assert.equal(clicks,1);
  resolveChoice({outcome:'accepted'});await pending;
  assert.equal(prevent,1);
  assert.equal(guide,0);
  assert.equal(h.eval('fitIsInstalled()'),false); // accepting is not an installed signal
  h.events.appinstalled();
  assert.equal(h.eval('renderFitInstallBanner()'),'');
});
test('iPhone, Android without native prompt, and in-app browsers open short manual guidance',async()=>{
  for(const ua of ['iPhone Safari','Android Chrome','Android KAKAOTALK']){
    const h=harness(ua);let guide=0;
    h.context.openFitInstallGuide=()=>{guide++;};
    await h.eval('requestFitInstall()');
    assert.equal(guide,1);
    assert.equal(h.eval("fitInstallSteps('ios',false).length"),3);
  }
});
test('Android native prompt dismissal or failure falls back to manual guide and is not marked installed',async()=>{
  for(const failure of [true,false]){
    const h=harness('Android Chrome');let guide=0;
    h.context.openFitInstallGuide=()=>{guide++;};
    h.events.beforeinstallprompt({preventDefault(){},prompt(){if(failure)throw Error('unavailable');return Promise.resolve();},userChoice:Promise.resolve({outcome:'dismissed'})});
    await h.eval('requestFitInstall()');
    assert.equal(guide,1);
    assert.equal(h.eval('fitIsInstalled()'),false);
    assert.equal(h.eval('fitInstallPrompt'),null);
  }
});
test('already installed app and coach mode do not trigger installation',async()=>{
  for(const opts of [{mode:'coach'},{installed:true}]){
    const h=harness('Android Chrome',opts);let called=0;
    h.context.openFitInstallGuide=()=>{called++;};
    h.events.beforeinstallprompt({preventDefault(){},prompt(){called++;}});
    await h.eval('requestFitInstall()');assert.equal(called,0);
  }
});
test('manifest includes real 192 and 512 pixel PNG for installable Android app',()=>{
  const m=JSON.parse(fs.readFileSync('cloudflare-assets/manifest.webmanifest','utf8'));
  for(const size of [192,512]){
    const icon=m.icons.find(i=>i.sizes===size+'x'+size && i.type==='image/png');
    assert.ok(icon);
    const bytes=fs.readFileSync('cloudflare-assets'+icon.src);
    assert.equal(bytes.readUInt32BE(16),size);
    assert.equal(bytes.readUInt32BE(20),size);
  }
});
