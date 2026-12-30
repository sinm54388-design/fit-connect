import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const REPO_ROOT = process.cwd();
const CLI = path.join(REPO_ROOT, 'scripts', 'ai-collab.mjs');

function runCli(args, cwd) {
  return execFileSync(process.execPath, [CLI, ...args], {
    cwd,
    env: { ...process.env, AI_COLLAB_ROOT: cwd },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function makeTempWorkspace(sourceRoot = REPO_ROOT) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fit-ai-collab-'));
  try {
    fs.cpSync(path.join(sourceRoot, '.ai'), path.join(tmp, '.ai'), { recursive: true });
    fs.cpSync(path.join(sourceRoot, '.github'), path.join(tmp, '.github'), { recursive: true });
    // Simulations must create their own leases. Never inherit or clear live
    // task locks; reset only the copied registry in this temporary directory.
    const lockFile = path.join(tmp, '.ai', 'LOCKS.json');
    const locks = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    locks.locks = [];
    fs.writeFileSync(lockFile, JSON.stringify(locks, null, 2) + '\n');
    return tmp;
  } catch (error) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw error;
  }
}

test('1. Repository .ai state, agent registry, and automation deduplication validate cleanly', () => {
  const out = JSON.parse(runCli(['validate'], REPO_ROOT));
  assert.equal(out.ok, true);
  assert.ok(out.agents >= 2);
  assert.ok(out.automationJobs >= 3);
});

test('2. Concurrent file lock conflict is blocked between ChatGPT Work and Gemini Pro', () => {
  const tmp = makeTempWorkspace();
  try {
    const claimOut = JSON.parse(runCli([
      'claim', '--agent', 'chatgpt-work', '--task', 'TASK-001',
      '--paths', 'cloudflare-assets/index.html,cloudflare-worker.js',
    ], tmp));
    assert.equal(claimOut.ok, true);
    assert.match(claimOut.branch, /^ai\/chatgpt-work\/task-001-/);

    // Gemini Pro attempting to claim an overlapping file must fail
    assert.throws(() => {
      runCli([
        'claim', '--agent', 'gemini-pro', '--task', 'TASK-002',
        '--paths', 'cloudflare-worker.js',
      ], tmp);
    }, /LOCK_CONFLICT/);

    // PR lock-check from Gemini branch touching locked file must fail
    assert.throws(() => {
      runCli([
        'lock-check', '--branch', 'ai/gemini-pro/task-002-fix',
        '--files', 'cloudflare-worker.js',
      ], tmp);
    });

    // PR lock-check from Gemini branch touching non-overlapping file must pass
    const okCheck = JSON.parse(runCli([
      'lock-check', '--branch', 'ai/gemini-pro/task-002-fix',
      '--files', 'vercel.json',
    ], tmp));
    assert.equal(okCheck.ok, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('3. Bidirectional handoff: ChatGPT Work quota exceeded -> Gemini Pro resumes -> reverse handoff', () => {
  const tmp = makeTempWorkspace();
  try {
    runCli(['claim', '--agent', 'chatgpt-work', '--task', 'TASK-001', '--paths', 'cloudflare-worker.js'], tmp);
    runCli([
      'checkpoint', '--agent', 'chatgpt-work',
      '--summary', 'Diagnosed stale fit-app.js hash in index.html',
      '--files', 'cloudflare-assets/index.html',
      '--test-status', 'fail',
      '--unfinished', 'Run update-asset-versions.cjs;Re-run smoke checks',
      '--next-step', 'Run node scripts/update-asset-versions.cjs',
    ], tmp);

    // Quota exceeded handoff
    const handoff = JSON.parse(runCli([
      'handoff', '--agent', 'chatgpt-work', '--to', 'gemini-pro',
      '--reason', 'quota_exceeded',
      '--next-step', 'Run node scripts/update-asset-versions.cjs and verify tests',
    ], tmp));
    assert.equal(handoff.ok, true);
    assert.match(handoff.resumePrompt, /TASK-001/);

    // Gemini Pro resumes seamlessly
    const resumed = JSON.parse(runCli(['resume', '--agent', 'gemini-pro', '--task', 'TASK-001'], tmp));
    assert.equal(resumed.ok, true);
    assert.equal(resumed.previousOwner, 'chatgpt-work');
    assert.equal(resumed.newOwner, 'gemini-pro');
    assert.match(resumed.newBranch, /^ai\/gemini-pro\/task-001-/);

    // Gemini Pro completes task and releases lock
    const done = JSON.parse(runCli(['complete', '--agent', 'gemini-pro', '--task', 'TASK-001', '--summary', 'Asset hash synced and verified'], tmp));
    assert.equal(done.ok, true);

    const locks = JSON.parse(fs.readFileSync(path.join(tmp, '.ai', 'LOCKS.json'), 'utf8'));
    assert.equal(locks.locks.length, 0);

    // Reverse direction: Gemini Pro starts TASK-002 -> hands off -> ChatGPT Work resumes
    runCli(['claim', '--agent', 'gemini-pro', '--task', 'TASK-002', '--paths', 'vercel.json'], tmp);
    runCli(['handoff', '--agent', 'gemini-pro', '--to', 'chatgpt-work', '--reason', 'session_interrupted'], tmp);
    const reverseResume = JSON.parse(runCli(['resume', '--agent', 'chatgpt-work', '--task', 'TASK-002'], tmp));
    assert.equal(reverseResume.newOwner, 'chatgpt-work');
    assert.match(reverseResume.newBranch, /^ai\/chatgpt-work\/task-002-/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('4. Error history tracking and resolution works end-to-end', () => {
  const tmp = makeTempWorkspace();
  try {
    const rec = JSON.parse(runCli([
      'record-error', '--agent', 'gemini-pro',
      '--summary', 'Simulated timeout on preview check',
      '--root-cause', 'Transient edge latency',
      '--severity', 'low',
    ], tmp));
    assert.equal(rec.ok, true);
    assert.match(rec.error.id, /^ERR-\d{3}$/);

    const res = JSON.parse(runCli([
      'resolve-error', '--id', rec.error.id,
      '--agent', 'chatgpt-work',
      '--resolution', 'Added retry with backoff',
    ], tmp));
    assert.equal(res.error.status, 'resolved');
    assert.equal(res.error.resolvedBy, 'chatgpt-work');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('5. Extensibility: registering a 3rd AI works identically without code changes', () => {
  const tmp = makeTempWorkspace();
  try {
    const reg = JSON.parse(runCli([
      'register-ai', '--id', 'claude-code', '--name', 'Claude Code', '--provider', 'Anthropic',
    ], tmp));
    assert.equal(reg.ok, true);
    assert.equal(reg.agent.canDeployProduction, false);
    assert.equal(reg.agent.branchPrefix, 'ai/claude-code/');

    const claim = JSON.parse(runCli(['claim', '--agent', 'claude-code', '--task', 'TASK-002', '--paths', 'vercel.json'], tmp));
    assert.match(claim.branch, /^ai\/claude-code\/task-002-/);

    const val = JSON.parse(runCli(['validate'], tmp));
    assert.equal(val.ok, true);
    assert.equal(val.agents, 3);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('6. Security & automation deduplication: no AI has deploy rights and no workflow duplicates Cloudflare 0 3 * * * cron', () => {
  const registry = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, '.ai', 'AGENT_REGISTRY.json'), 'utf8'));
  for (const agent of registry.agents) {
    assert.equal(agent.canDeployProduction, false, `${agent.id} must not hold production deploy rights`);
  }

  const wfDir = path.join(REPO_ROOT, '.github', 'workflows');
  for (const file of fs.readdirSync(wfDir)) {
    const text = fs.readFileSync(path.join(wfDir, file), 'utf8');
    assert.ok(!text.includes("cron: '0 3 * * *'") && !text.includes('cron: "0 3 * * *"'), `${file} must not duplicate Cloudflare Worker cron`);
  }
});


test('7. Simulation fixtures isolate existing active locks without weakening real conflict checks', () => {
  const source = makeTempWorkspace();
  let simulation;
  try {
    const paths = 'cloudflare-assets/index.html,cloudflare-worker.js';
    runCli(['claim', '--agent', 'chatgpt-work', '--task', 'TASK-011', '--paths', paths], source);
    const lockFile = path.join(source, '.ai', 'LOCKS.json');
    const originalLocks = fs.readFileSync(lockFile, 'utf8');

    // The source lease is active and the real CLI still rejects an overlap.
    assert.throws(() => {
      runCli(['claim', '--agent', 'chatgpt-work', '--task', 'TASK-001', '--paths', paths], source);
    }, /LOCK_CONFLICT/);

    simulation = makeTempWorkspace(source);
    const fixtureLocks = JSON.parse(fs.readFileSync(path.join(simulation, '.ai', 'LOCKS.json'), 'utf8'));
    assert.deepEqual(fixtureLocks.locks, []);
    assert.equal(fixtureLocks.schemaVersion, JSON.parse(originalLocks).schemaVersion);
    const claimed = JSON.parse(runCli(['claim', '--agent', 'chatgpt-work', '--task', 'TASK-001', '--paths', paths], simulation));
    assert.equal(claimed.ok, true);
    assert.throws(() => {
      runCli(['claim', '--agent', 'gemini-pro', '--task', 'TASK-002', '--paths', 'cloudflare-worker.js'], simulation);
    }, /LOCK_CONFLICT/);
    assert.equal(fs.readFileSync(lockFile, 'utf8'), originalLocks);
  } finally {
    if (simulation) fs.rmSync(simulation, { recursive: true, force: true });
    fs.rmSync(source, { recursive: true, force: true });
  }
});
