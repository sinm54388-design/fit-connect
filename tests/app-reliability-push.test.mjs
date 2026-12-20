import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto as crypto} from 'node:crypto';
import {quickRetryDelay} from '../cloudflare-assets/fit-coach-quick-register.mjs';

test('automatic retry is bounded and does not retry credentials or validation errors',()=>{
  assert.equal(quickRetryDelay({status:503},0),2000);
  assert.equal(quickRetryDelay({cause:new TypeError('Failed to fetch')},1),5000);
  assert.equal(quickRetryDelay(new Error('영상 전송 실패 (502)'),2),12000);
  assert.equal(quickRetryDelay({status:503},3),null);
  assert.equal(quickRetryDelay({status:403},0),null);
  assert.equal(quickRetryDelay(new Error('영상 전송 실패 (415)'),0),null);
  assert.equal(quickRetryDelay(new Error('영상 연결 운동을 선택하세요'),0),null);
});

const source=fs.readFileSync(new URL('../cloudflare-worker.js',import.meta.url),'utf8');
const context=vm.createContext({crypto,URL,TextEncoder,TextDecoder,Uint8Array,Response,Headers,Request,AbortSignal,performance,btoa,atob,fetch:()=>{throw Error('network not allowed in tests')}});
const module=new vm.SourceTextModule(source+'\nexport {pushConfig,pushEndpoint,validPushSubscription,encryptPush,pushAuthorization,pushSubscriptionAction,pushConcat,pushHkdf,b64url};',{context});
await module.link(()=>assert.fail('unexpected import'));await module.evaluate();
const worker=module.namespace;
const encode=bytes=>Buffer.from(bytes).toString('base64url');
const text=value=>new TextEncoder().encode(value);
const keys=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
const publicKey=new Uint8Array(await crypto.subtle.exportKey('raw',keys.publicKey));
const auth=crypto.getRandomValues(new Uint8Array(16));
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/synthetic-token',keys:{p256dh:encode(publicKey),auth:encode(auth)}};

test('push rejects untrusted destinations and malformed subscriptions',()=>{
  for(const url of ['http://fcm.googleapis.com/x','https://evil.test/x','https://fcm.googleapis.com.evil.test/x','https://fcm.googleapis.com:444/x','https://user@fcm.googleapis.com/x','https://127.0.0.1/x'])assert.equal(worker.pushEndpoint(url),null);
  assert.ok(worker.validPushSubscription(sub));
  assert.equal(worker.validPushSubscription({...sub,keys:{...sub.keys,auth:'x'}}),null);
  assert.equal(worker.pushConfig({}),null);
});

test('encrypted web push can be independently decrypted by recipient using RFC 8291',async()=>{
  const message={kind:'pt',tag:'fit-pt-2026-12-21'};
  const bytes=await worker.encryptPush(sub,message);
  assert.equal(bytes[20],65);
  assert.equal(new DataView(bytes.buffer,bytes.byteOffset+16,4).getUint32(0),4096);
  const salt=bytes.slice(0,16),serverPublic=bytes.slice(21,86);
  const imported=await crypto.subtle.importKey('raw',serverPublic,{name:'ECDH',namedCurve:'P-256'},false,[]);
  const shared=await crypto.subtle.deriveBits({name:'ECDH',public:imported},keys.privateKey,256);
  const hkdf=async(secret,sl,info,length)=>{
    const key=await crypto.subtle.importKey('raw',secret,'HKDF',false,['deriveBits']);
    return crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:sl,info},key,length*8);
  };
  const ikm=await hkdf(shared,auth,Buffer.concat([text('WebPush: info\0'),publicKey,serverPublic]),32);
  const cek=await hkdf(ikm,salt,text('Content-Encoding: aes128gcm\0'),16);
  const nonce=await hkdf(ikm,salt,text('Content-Encoding: nonce\0'),12);
  const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['decrypt']);
  const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce},key,bytes.slice(86)));
  assert.equal(plain.at(-1),2);assert.deepEqual(JSON.parse(new TextDecoder().decode(plain.slice(0,-1))),message);
});

test('VAPID public config never returns private key; JWT signature and audience valid',async()=>{
  const signing=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',signing.privateKey);
  const config=worker.pushConfig({FIT_MEDIA:{},FIT_PUSH_VAPID_JWK:JSON.stringify(jwk),FIT_PUSH_SUBJECT:'mailto:test@example.com'});
  const result=await worker.pushSubscriptionAction({}, {}, {action:'pushConfig'},config);
  const body=await result.json();assert.deepEqual(Object.keys(body).sort(),['available','publicKey','status']);assert.equal(body.publicKey,config.publicKey);
  const header=await worker.pushAuthorization(config,new URL(sub.endpoint));
  const jwt=header.match(/t=([^,]+)/)[1];const [h,c,signature]=jwt.split('.');
  const claims=JSON.parse(Buffer.from(c,'base64url'));assert.equal(claims.aud,'https://fcm.googleapis.com');
  assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},signing.publicKey,Buffer.from(signature,'base64url'),text(h+'.'+c)));
});

test('subscription is scoped to member, does not transfer or unsubscribe another member',async()=>{
  const map=new Map();
  const bucket={get:async k=>map.has(k)?{text:async()=>map.get(k),json:async()=>JSON.parse(map.get(k))}:null,
    put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k),list:async({prefix})=>({objects:[...map.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))})};
  const env={FIT_MEDIA:bucket},config={publicKey:'test'};
  const a={id:'a',worker_link_generation:'1'},b={id:'b',worker_link_generation:'1'};
  assert.equal((await worker.pushSubscriptionAction(env,a,{action:'pushSubscribe',subscription:sub},config)).status,200);
  assert.equal((await worker.pushSubscriptionAction(env,b,{action:'pushSubscribe',subscription:sub},config)).status,409);
  assert.equal((await worker.pushSubscriptionAction(env,b,{action:'pushUnsubscribe',subscription:sub},config)).status,409);
  assert.equal(map.size,2);
  assert.equal((await worker.pushSubscriptionAction(env,a,{action:'pushUnsubscribe',subscription:sub},config)).status,200);
  assert.equal(map.size,0);
});

import {coachRoutineDraftFields,restoreCoachRoutineDraft} from '../cloudflare-assets/fit-coach-detail.mjs';
test('routine recovery excludes video secrets and never overwrites changed server baseline',()=>{
  const now=1000000,base=[{id:1,name:'스쿼트',weight:'20',videoUrl:'https://example.test/signed?token=secret',routineType:'pt'}];
  const baseline=JSON.stringify(coachRoutineDraftFields(base));
  assert.ok(!baseline.includes('secret'));
  const saved={updated:now,baseline,routines:coachRoutineDraftFields([{...base[0],weight:'25'}])};
  const restored=restoreCoachRoutineDraft(saved,base,now);
  assert.equal(restored[0].weight,'25');assert.equal(restored[0].videoUrl,base[0].videoUrl);
  assert.equal(restoreCoachRoutineDraft(saved,[{...base[0],weight:'30'}],now),null);
  assert.equal(restoreCoachRoutineDraft(saved,base,now+8*86400000),null);
});
