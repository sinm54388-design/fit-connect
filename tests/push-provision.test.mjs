import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { planProvision, makePushSecrets, runProvision } from '../scripts/deploy-with-push.mjs';
const required=['SUPABASE_URL','SUPABASE_SECRET_KEY','TRAINER_PASSWORD','MEMBER_SESSION_SECRET'].map(name=>({name}));
const push=['FIT_PUSH_VAPID_JWK','FIT_PUSH_SUBJECT'].map(name=>({name}));
const contact='mailto:test@example.com';
test('provision plan fails closed for partial config, missing preexisting secrets or invalid contact',()=>{
  assert.equal(planProvision(required,contact).mode,'initialize');
  assert.equal(planProvision([...required,...push],'').mode,'preserve');
  assert.throws(()=>planProvision([...required,push[0]],contact),/Partial/);
  assert.throws(()=>planProvision([],contact),/missing/);
  assert.throws(()=>planProvision(required,'https://example.com'),/contact/);
});
test('dedicated P-256 key signs and verifies without exposing its private value',()=>{
  const secret=makePushSecrets(contact);
  const jwk=JSON.parse(secret.FIT_PUSH_VAPID_JWK);
  assert.equal(jwk.kty,'EC');assert.equal(jwk.crv,'P-256');
  const key=createPrivateKey({key:jwk,format:'jwk'});
  const data=Buffer.from('synthetic test');
  assert.ok(verify('sha256',data,createPublicKey(key),sign('sha256',data,key)));
  assert.equal(secret.FIT_PUSH_SUBJECT,contact);
});
test('one deployment adds only push secrets in protected file and removes it afterwards',()=>{
  let file, deployed=false;
  const command=args=>{
    if(args[0]==='secret')return JSON.stringify(deployed?[...required,...push]:required);
    assert.equal(args[0],'deploy');file=args.at(-1);
    assert.equal(statSync(file).mode&0o777,0o600);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(file,'utf8'))).sort(),push.map(x=>x.name).sort());
    deployed=true;return '';
  };
  assert.equal(runProvision({command,contact}),'initialize');
  assert.equal(existsSync(file),false);
});
test('existing key is never regenerated and failed deployment cleans temporary data',()=>{
  let file;
  assert.equal(runProvision({command:args=>{if(args[0]==='secret')return JSON.stringify([...required,...push]);assert.deepEqual(args,['deploy','--name','fit-connect']);return ''},makeSecrets:()=>assert.fail('rotation')}),'preserve');
  assert.throws(()=>runProvision({contact,command:args=>{if(args[0]==='secret')return JSON.stringify(required);file=args.at(-1);throw Error('synthetic failure')}}),/synthetic failure/);
  assert.equal(existsSync(file),false);
});
