const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync('cloudflare-assets/fit-app.js','utf8');
const section=app.slice(app.indexOf('    // Install guidance is device-local'),app.indexOf('    function renderMemberView()'));
function harness(ua, {platform='',touch=0,installed=false,mode='member',verified=true}={}) {
  const db=new Map(), events={}, nodes=new Map(), context=vm.createContext({
    URL,URLSearchParams,navigator:{userAgent:ua,platform,maxTouchPoints:touch,standalone:installed},
    window:{addEventListener:(k,v)=>events[k]=v,matchMedia:()=>({matches:false})},
    localStorage:{getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)},
    state:{appMode:mode,isLive:true,token:'test-only',loading:false,dayReadError:null,mealReadVerified:verified},
    document:{getElementById:id=>nodes.get(id)},
  });
  vm.runInContext(section,context);
  return {context,db,events,nodes,eval:s=>vm.runInContext(s,context)};
}
test('mobile detection supports iPhone, iPad desktop UA, Android and KakaoTalk',()=>{
  for (const [ua,opts,expected] of [
    ['iPhone Safari',{},'ios'],['Macintosh Safari',{platform:'MacIntel',touch:5},'ios'],
    ['Android Chrome',{},'android'],['Windows Chrome',{},'desktop']
  ]) assert.equal(harness(ua,opts).eval('fitInstallDevice().platform'),expected);
  assert.equal(harness('iPhone KAKAOTALK').eval('fitInstallDevice().webview'),true);
  assert.equal(harness('Android Chrome wv').eval('fitInstallDevice().webview'),true);
});
test('verified members see one dismissible mobile banner; coach, installed and unverified users do not',()=>{
  const h=harness('iPhone Safari');
  assert.match(h.eval('renderFitInstallBanner()'),/설치 방법 보기/);
  h.eval('dismissFitInstallGuide()');
  assert.equal(h.eval('renderFitInstallBanner()'),'');
  assert.equal(h.db.get('fit_install_guide_dismissed_v1'),'1');
  for(const opts of [{mode:'coach'},{verified:false},{installed:true}])assert.equal(harness('iPhone Safari',opts).eval('renderFitInstallBanner()'),'');
  assert.equal(harness('Windows Chrome').eval('renderFitInstallBanner()'),'');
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
