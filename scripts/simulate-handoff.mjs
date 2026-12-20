#!/usr/bin/env node
/**
 * End-to-End Multi-AI Handoff & Extensibility Simulation (isolated temp Git repo)
 * Proves:
 *  1. ChatGPT Work claims TASK-001 on ai/chatgpt-work/* and checkpoints
 *  2. Concurrent edit by Gemini Pro on locked file is rejected (LOCK_CONFLICT)
 *  3. ChatGPT Work hits quota_exceeded -> handoff -> resume prompt generated
 *  4. Gemini Pro resumes TASK-001 on ai/gemini-pro/* -> completes & releases lock
 *  5. Gemini Pro claims TASK-002 -> interrupted -> ChatGPT Work resumes cleanly
 *  6. New AI (claude-code) registered dynamically and passes all guardrails
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const REPO_ROOT = process.cwd();
const CLI = path.join(REPO_ROOT, 'scripts', 'ai-collab.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fit-connect-sim-'));

function run(cmd, args, cwd = tmp) {
  return execFileSync(cmd, args, {
    cwd,
    env: { ...process.env, AI_COLLAB_ROOT: cwd },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function cli(args) {
  return JSON.parse(run(process.execPath, [CLI, ...args]));
}

try {
  fs.cpSync(path.join(REPO_ROOT, '.ai'), path.join(tmp, '.ai'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, '.github'), path.join(tmp, '.github'), { recursive: true });
  run('git', ['init', '-b', 'main']);
  run('git', ['config', 'user.email', 'sim@fit-connect.local']);
  run('git', ['config', 'user.name', 'FIT-CONNECT Sim']);
  run('git', ['add', '.']);
  run('git', ['commit', '-m', 'chore: simulation baseline']);

  console.log('=== [STEP 1] ChatGPT Work claims TASK-001 & checkpoints ===');
  const s1 = cli(['claim', '--agent', 'chatgpt-work', '--task', 'TASK-001', '--paths', 'cloudflare-assets/index.html,cloudflare-worker.js']);
  run('git', ['checkout', '-b', s1.branch]);
  const s1cp = cli([
    'checkpoint', '--agent', 'chatgpt-work',
    '--summary', 'Identified stale fit-app.js hash from commit 8aea85f',
    '--files', 'cloudflare-assets/index.html',
    '--test-status', 'fail',
    '--unfinished', 'Run update-asset-versions.cjs;Verify smoke-check.cjs',
    '--next-step', 'Run node scripts/update-asset-versions.cjs',
  ]);
  console.log({ branch: s1.branch, checkpointCommit: s1cp.commit });

  console.log('=== [STEP 2] Verify concurrent lock conflict blocks Gemini Pro ===');
  let conflictBlocked = false;
  try {
    cli(['claim', '--agent', 'gemini-pro', '--task', 'TASK-002', '--paths', 'cloudflare-worker.js']);
  } catch (err) {
    conflictBlocked = String(err.stderr || err.message).includes('LOCK_CONFLICT');
  }
  console.log({ conflictBlocked });
  if (!conflictBlocked) throw new Error('Expected LOCK_CONFLICT was not raised');

  console.log('=== [STEP 3] ChatGPT Work hits quota_exceeded -> Handoff ===');
  const s3 = cli([
    'handoff', '--agent', 'chatgpt-work', '--to', 'gemini-pro',
    '--reason', 'quota_exceeded',
    '--next-step', 'Run node scripts/update-asset-versions.cjs and verify CI',
  ]);
  run('git', ['add', '.ai/']);
  run('git', ['commit', '-m', 'chore(ai): chatgpt-work handoff TASK-001 (quota_exceeded)']);
  console.log({ handoffOk: s3.ok, reason: s3.reason });

  console.log('=== [STEP 4] Gemini Pro resumes TASK-001 & completes ===');
  const s4 = cli(['resume', '--agent', 'gemini-pro', '--task', 'TASK-001']);
  run('git', ['checkout', '-b', s4.newBranch]);
  const s4done = cli(['complete', '--agent', 'gemini-pro', '--task', 'TASK-001', '--summary', 'Synced asset hash and passed checks']);
  run('git', ['add', '.ai/']);
  run('git', ['commit', '-m', 'chore(ai): gemini-pro completed TASK-001']);
  console.log({ resumedFrom: s4.previousOwner, newBranch: s4.newBranch, completed: s4done.ok });

  console.log('=== [STEP 5] Reverse handoff: Gemini Pro -> ChatGPT Work ===');
  cli(['claim', '--agent', 'gemini-pro', '--task', 'TASK-002', '--paths', 'vercel.json']);
  cli(['handoff', '--agent', 'gemini-pro', '--to', 'chatgpt-work', '--reason', 'session_interrupted']);
  const s5 = cli(['resume', '--agent', 'chatgpt-work', '--task', 'TASK-002']);
  console.log({ reverseResumedBy: s5.newOwner, newBranch: s5.newBranch });

  console.log('=== [STEP 6] Extensibility: Register 3rd AI (claude-code) ===');
  const s6 = cli(['register-ai', '--id', 'claude-code', '--name', 'Claude Code', '--provider', 'Anthropic']);
  const val = cli(['validate']);
  console.log({ registeredAgent: s6.agent.id, totalAgents: val.agents, validationOk: val.ok });

  console.log('\nSIMULATION_PASSED: All 6 multi-AI handoff, lock, reverse-handoff, and extensibility scenarios succeeded.');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
