import { generateKeyPairSync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const names = ['FIT_PUSH_VAPID_JWK', 'FIT_PUSH_SUBJECT'];
const worker = 'fit-connect';
const required = ['SUPABASE_URL','SUPABASE_SECRET_KEY','TRAINER_PASSWORD','MEMBER_SESSION_SECRET'];

export function planProvision(existing, contact) {
  if (!Array.isArray(existing) || existing.some(row => !row || typeof row.name !== 'string')) throw Error('Invalid secret list');
  const keys = new Set(existing.map(row => row.name));
  if (required.some(key => !keys.has(key))) throw Error('Existing production secrets missing; aborting');
  const count = names.filter(key => keys.has(key)).length;
  if (count === 2) return {mode:'preserve'};
  if (count !== 0) throw Error('Partial push configuration; refusing to rotate or overwrite');
  if (!/^mailto:[^\s@]+@[^\s@]+$/.test(contact || '')) throw Error('Protected production contact is missing or invalid');
  return {mode:'initialize',contact};
}
export function makePushSecrets(contact) {
  const {privateKey} = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  return {FIT_PUSH_VAPID_JWK:JSON.stringify(privateKey.export({format:'jwk'})),FIT_PUSH_SUBJECT:contact};
}
function wrangler(args) {
  const result = spawnSync('npx',['--yes','wrangler@4.176.0',...args],{
    encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:180000,
    env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}
  });
  // Never emit raw CLI output or errors: secret-related diagnostics might include values.
  if (result.status !== 0 || result.error) throw Error('Cloudflare command failed; check authorized runner connectivity and permissions');
  return result.stdout;
}
export function runProvision({command=wrangler,contact=process.env.FIT_PUSH_CONTACT,makeSecrets=makePushSecrets,tempRoot=tmpdir()}={}) {
  const list = () => JSON.parse(command(['secret','list','--name',worker,'--format','json']));
  const before = list();
  const plan = planProvision(before,contact);
  const args = ['deploy','--name',worker];
  let scratch;
  try {
    if (plan.mode === 'initialize') {
      scratch=mkdtempSync(join(tempRoot,'fit-push-'));
      const file=join(scratch,'secrets.json');
      writeFileSync(file,JSON.stringify(makeSecrets(plan.contact)),{mode:0o600,flag:'wx'});
      command([...args,'--secrets-file',file]);
    } else command(args);
  } finally {
    if(scratch)rmSync(scratch,{recursive:true,force:true});
  }
  const after = new Set(list().map(item=>item.name));
  if ([...before.map(item=>item.name),...names].some(key=>!after.has(key))) throw Error('Post-deploy secret-name verification failed');
  return plan.mode;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    // Only the explicitly approved production job may call this entry point.
    if (process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REF!=='refs/heads/main'||process.env.FIT_PUSH_PROVISION_APPROVED!=='true') throw Error('Approved central main deployment required');
    if (!process.env.CLOUDFLARE_API_TOKEN||!process.env.CLOUDFLARE_ACCOUNT_ID) throw Error('Protected Cloudflare credentials missing');
    const mode=runProvision();
    console.log('Push secret names verified after deployment: '+mode);
  } catch {
    console.error('Push provisioning stopped safely or post-deploy verification failed. No secret values logged.');
    process.exitCode=1;
  }
}
