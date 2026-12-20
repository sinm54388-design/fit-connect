#!/usr/bin/env node
/**
 * FIT-CONNECT Multi-AI Collaboration Engine (Zero external dependencies, Node 18+/22+)
 *
 * Commands:
 *   status                                  Show current active task, locks, open errors, and handoff prompt
 *   claim --agent <id> --task <id> [--slug <slug>] [--paths a,b] [--ttl 120]
 *   checkpoint --agent <id> --summary "..." [--files a,b] [--test-status pass|fail|pending] [--test-summary "..."] [--unfinished "a;b"] [--next-step "..."]
 *   handoff --agent <id> --reason "..." [--to <id>] [--next-step "..."] [--unfinished "a;b"]
 *   resume --agent <id> --task <id> [--force-expired]
 *   complete --agent <id> --task <id> [--summary "..."]
 *   record-error --agent <id> --summary "..." --root-cause "..." [--severity high|medium|low] [--workflow "..."] [--repro "..."]
 *   resolve-error --id <ERR-xxx> --agent <id> --resolution "..."
 *   register-ai --id <id> --name "<Name>" --provider "<Provider>" [--entrypoint "<Doc>"]
 *   lock-check --branch <branch> --files <a,b>
 *   check-stale [--output-prompt]
 *   validate
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.env.AI_COLLAB_ROOT ? path.resolve(process.env.AI_COLLAB_ROOT) : process.cwd();
const AI_DIR = path.join(ROOT, '.ai');

const FILES = {
  registry: path.join(AI_DIR, 'AGENT_REGISTRY.json'),
  automation: path.join(AI_DIR, 'AUTOMATION_REGISTRY.json'),
  state: path.join(AI_DIR, 'STATE.json'),
  locks: path.join(AI_DIR, 'LOCKS.json'),
  backlog: path.join(AI_DIR, 'BACKLOG.json'),
  errors: path.join(AI_DIR, 'ERRORS.json'),
  handoffLog: path.join(AI_DIR, 'HANDOFF_LOG.md'),
};

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function appendHandoffLog({ event, taskId, agent, branch, summary }) {
  const safe = (v) => String(v || '-').replace(/\|/g, '/').replace(/\n/g, ' ');
  const line = `| ${nowIso()} | \`${safe(event)}\` | ${safe(taskId)} | \`${safe(agent)}\` | \`${safe(branch)}\` | ${safe(summary)} |\n`;
  fs.appendFileSync(FILES.handoffLog, line, 'utf8');
}

function gitShortSha() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

function splitList(val, sep = ',') {
  if (!val || typeof val !== 'string') return [];
  return val.split(sep).map((s) => s.trim()).filter(Boolean);
}

function getAgent(registry, agentId) {
  const agent = (registry.agents || []).find((a) => a.id === agentId && a.status === 'active');
  if (!agent) {
    throw new Error(`Unknown or inactive AI agent: "${agentId}". Registered active agents: ${(registry.agents || []).filter((a) => a.status === 'active').map((a) => a.id).join(', ')}`);
  }
  return agent;
}

function isLockExpired(lock, nowMs = Date.now()) {
  if (!lock || !lock.expiresAt) return true;
  return Date.parse(lock.expiresAt) <= nowMs;
}

function pathsOverlap(a, b) {
  const norm = (p) => String(p).replace(/^\.\/+/, '').replace(/\/+$/, '');
  const na = norm(a);
  const nb = norm(b);
  if (na === nb) return true;
  if (na.endsWith('/*')) {
    const dir = na.slice(0, -1);
    return nb.startsWith(dir);
  }
  if (nb.endsWith('/*')) {
    const dir = nb.slice(0, -1);
    return na.startsWith(dir);
  }
  return nb.startsWith(na + '/') || na.startsWith(nb + '/');
}

function findConflictingLocks(locksData, targetPaths, excludeTaskId = null, excludeAgent = null) {
  const conflicts = [];
  const nowMs = Date.now();
  for (const lock of locksData.locks || []) {
    if (isLockExpired(lock, nowMs)) continue;
    if (excludeTaskId && lock.taskId === excludeTaskId) continue;
    if (excludeAgent && lock.owner === excludeAgent && (!excludeTaskId || lock.taskId === excludeTaskId)) continue;
    for (const lp of lock.paths || []) {
      for (const tp of targetPaths) {
        if (pathsOverlap(lp, tp)) {
          conflicts.push({ lock, lockedPath: lp, requestedPath: tp });
        }
      }
    }
  }
  return conflicts;
}

function buildResumePrompt(state, backlog) {
  const task = (backlog.tasks || []).find((t) => t.id === state.activeTaskId);
  const targetTask = state.activeTaskId || 'TASK-001';
  const unfinished = (state.unfinishedItems || []).length
    ? state.unfinishedItems.map((x) => `- ${x}`).join('\n')
    : '- Check .ai/BACKLOG.json for next priority item';
  return [
    `[FIT-CONNECT AI 업무 인계 프롬프트]`,
    `이전 AI(${state.currentOwner || state.handoff?.fromAgent || 'unknown'}) 작업이 중단/인계되었습니다.`,
    `1) AGENTS.md, .ai/PROJECT_MEMORY.md, .ai/STATE.json을 읽으세요.`,
    `2) 대상 작업: ${targetTask}${task ? ` (${task.title})` : ''} | 이전 브랜치: ${state.branch || 'main'} | 마지막 커밋: ${state.lastCommitSha}`,
    `3) 실행 명령: node scripts/ai-collab.mjs resume --agent <your-agent-id> --task ${targetTask}`,
    `4) 직전 진행 요약: ${state.progressSummary}`,
    `5) 미완료 항목:\n${unfinished}`,
    `6) 바로 이어갈 다음 작업: ${state.nextStep}`,
  ].join('\n');
}

function cmdStatus() {
  const registry = readJson(FILES.registry);
  const state = readJson(FILES.state);
  const locks = readJson(FILES.locks);
  const backlog = readJson(FILES.backlog);
  const errors = readJson(FILES.errors);

  const activeLocks = (locks.locks || []).filter((l) => !isLockExpired(l));
  const expiredLocks = (locks.locks || []).filter((l) => isLockExpired(l));
  const openErrors = (errors.errors || []).filter((e) => e.status === 'open');

  const out = {
    registeredAgents: (registry.agents || []).map((a) => `${a.id} (${a.status})`),
    activeTaskId: state.activeTaskId,
    currentOwner: state.currentOwner,
    branch: state.branch,
    status: state.status,
    lastCommitSha: state.lastCommitSha,
    handoffRequired: Boolean(state.handoff?.required),
    activeLocks: activeLocks.length,
    expiredLocks: expiredLocks.length,
    openErrors: openErrors.map((e) => `${e.id}: ${e.summary}`),
    todoTasks: (backlog.tasks || []).filter((t) => t.status !== 'done').map((t) => `${t.id} [${t.status}] ${t.title}`),
    nextStep: state.nextStep,
  };
  console.log(JSON.stringify(out, null, 2));
}

function cmdClaim(args) {
  const agentId = args.agent;
  const taskId = args.task;
  if (!agentId || !taskId) throw new Error('Usage: claim --agent <id> --task <TASK-ID> [--slug <slug>] [--paths a,b] [--ttl 120]');

  const registry = readJson(FILES.registry);
  const agent = getAgent(registry, agentId);
  const backlog = readJson(FILES.backlog);
  const locks = readJson(FILES.locks);
  const state = readJson(FILES.state);

  let task = (backlog.tasks || []).find((t) => t.id === taskId);
  if (!task) {
    task = {
      id: taskId,
      title: args.title || `Task ${taskId}`,
      status: 'todo',
      priority: args.priority || 'medium',
      owner: null,
      branch: null,
      scopePaths: splitList(args.paths),
      acceptanceCriteria: [],
      unfinishedItems: [],
      history: [],
    };
    backlog.tasks.push(task);
  }

  const pathsToLock = splitList(args.paths).length ? splitList(args.paths) : (task.scopePaths || []);
  const conflicts = findConflictingLocks(locks, pathsToLock, taskId);
  if (conflicts.length > 0) {
    const detail = conflicts.map((c) => `${c.requestedPath} conflicts with ${c.lock.owner} (${c.lock.taskId}) on ${c.lockedPath}`).join('; ');
    throw new Error(`LOCK_CONFLICT: ${detail}`);
  }

  const slug = (args.slug || task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'work');
  const branch = `${agent.branchPrefix}${taskId.toLowerCase()}-${slug}`;
  const ttlMin = Number(args.ttl || registry.defaultLeaseMinutes || 120);
  const now = nowIso();
  const expiresAt = new Date(Date.now() + ttlMin * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');

  // Remove any expired or same-task locks, add new lease
  locks.locks = (locks.locks || []).filter((l) => !isLockExpired(l) && l.taskId !== taskId);
  if (pathsToLock.length > 0) {
    locks.locks.push({
      taskId,
      owner: agent.id,
      branch,
      paths: pathsToLock,
      acquiredAt: now,
      expiresAt,
    });
  }
  locks.updatedAt = now;

  task.status = 'in_progress';
  task.owner = agent.id;
  task.branch = branch;
  task.scopePaths = pathsToLock;
  task.history = task.history || [];
  task.history.push({ at: now, event: 'claimed', agent: agent.id, branch });
  backlog.updatedAt = now;

  state.updatedAt = now;
  state.activeTaskId = taskId;
  state.currentOwner = agent.id;
  state.branch = branch;
  state.status = 'in_progress';
  state.lastCommitSha = gitShortSha();
  state.progressSummary = `Claimed ${taskId} (${task.title})`;
  state.nextStep = args['next-step'] || `Implement ${taskId} on branch ${branch} and run checkpoint.`;
  state.handoff = { required: false, fromAgent: null, toAgent: null, reason: null, requestedAt: null };

  writeJson(FILES.locks, locks);
  writeJson(FILES.backlog, backlog);
  writeJson(FILES.state, state);
  appendHandoffLog({ event: 'claim', taskId, agent: agent.id, branch, summary: `Claimed task (${pathsToLock.join(', ') || 'no file lock'})` });

  console.log(JSON.stringify({ ok: true, action: 'claim', taskId, agent: agent.id, branch, expiresAt, lockedPaths: pathsToLock }, null, 2));
}

function cmdCheckpoint(args) {
  const agentId = args.agent;
  if (!agentId || !args.summary) throw new Error('Usage: checkpoint --agent <id> --summary "..." [--files a,b] [--test-status pass|fail|pending] [--test-summary "..."] [--unfinished "a;b"] [--next-step "..."]');

  const registry = readJson(FILES.registry);
  const agent = getAgent(registry, agentId);
  const state = readJson(FILES.state);
  const locks = readJson(FILES.locks);
  const backlog = readJson(FILES.backlog);

  if (state.currentOwner && state.currentOwner !== agent.id) {
    throw new Error(`OWNERSHIP_ERROR: Active task ${state.activeTaskId} is owned by ${state.currentOwner}, not ${agent.id}. Run 'resume' first.`);
  }

  const now = nowIso();
  const changedFiles = splitList(args.files);
  const unfinished = args.unfinished ? splitList(args.unfinished, ';') : state.unfinishedItems;

  state.updatedAt = now;
  state.lastCommitSha = gitShortSha();
  state.progressSummary = args.summary;
  if (changedFiles.length) state.changedFiles = Array.from(new Set([...(state.changedFiles || []), ...changedFiles]));
  state.testResults = {
    status: args['test-status'] || state.testResults?.status || 'pending',
    command: args['test-command'] || state.testResults?.command || 'node --experimental-vm-modules scripts/smoke-check.cjs',
    summary: args['test-summary'] || state.testResults?.summary || '',
  };
  state.unfinishedItems = unfinished;
  if (args['next-step']) state.nextStep = args['next-step'];

  // Renew lease TTL on checkpoint
  const ttlMin = Number(registry.defaultLeaseMinutes || 120);
  const expiresAt = new Date(Date.now() + ttlMin * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  for (const lock of locks.locks || []) {
    if (lock.taskId === state.activeTaskId && lock.owner === agent.id) {
      lock.expiresAt = expiresAt;
    }
  }
  locks.updatedAt = now;

  const task = (backlog.tasks || []).find((t) => t.id === state.activeTaskId);
  if (task) {
    task.unfinishedItems = unfinished;
    task.history = task.history || [];
    task.history.push({ at: now, event: 'checkpoint', agent: agent.id, summary: args.summary });
    backlog.updatedAt = now;
  }

  writeJson(FILES.state, state);
  writeJson(FILES.locks, locks);
  writeJson(FILES.backlog, backlog);
  appendHandoffLog({ event: 'checkpoint', taskId: state.activeTaskId, agent: agent.id, branch: state.branch, summary: args.summary });

  console.log(JSON.stringify({ ok: true, action: 'checkpoint', taskId: state.activeTaskId, agent: agent.id, commit: state.lastCommitSha, leaseRenewedUntil: expiresAt }, null, 2));
}

function cmdHandoff(args) {
  const agentId = args.agent;
  if (!agentId || !args.reason) throw new Error('Usage: handoff --agent <id> --reason "quota_exceeded|interrupted|blocked" [--to <agent-id>] [--next-step "..."] [--unfinished "a;b"]');

  const registry = readJson(FILES.registry);
  const agent = getAgent(registry, agentId);
  if (args.to) getAgent(registry, args.to);

  const state = readJson(FILES.state);
  const locks = readJson(FILES.locks);
  const backlog = readJson(FILES.backlog);
  const now = nowIso();

  state.updatedAt = now;
  state.status = 'handoff_ready';
  state.lastCommitSha = gitShortSha();
  if (args.unfinished) state.unfinishedItems = splitList(args.unfinished, ';');
  if (args['next-step']) state.nextStep = args['next-step'];
  state.handoff = {
    required: true,
    fromAgent: agent.id,
    toAgent: args.to || null,
    reason: args.reason,
    requestedAt: now,
  };

  // Release active lock held by handing-off agent for this task so successor can claim cleanly
  locks.locks = (locks.locks || []).filter((l) => !(l.taskId === state.activeTaskId && l.owner === agent.id));
  locks.updatedAt = now;

  const task = (backlog.tasks || []).find((t) => t.id === state.activeTaskId);
  if (task) {
    task.status = 'handoff_ready';
    task.unfinishedItems = state.unfinishedItems;
    task.history = task.history || [];
    task.history.push({ at: now, event: 'handoff', agent: agent.id, reason: args.reason, to: args.to || 'any' });
    backlog.updatedAt = now;
  }

  writeJson(FILES.state, state);
  writeJson(FILES.locks, locks);
  writeJson(FILES.backlog, backlog);
  appendHandoffLog({
    event: 'handoff',
    taskId: state.activeTaskId,
    agent: agent.id,
    branch: state.branch,
    summary: `Handoff (${args.reason}) -> ${args.to || 'any available AI'} | Next: ${state.nextStep}`,
  });

  const resumePrompt = buildResumePrompt(state, backlog);
  console.log(JSON.stringify({ ok: true, action: 'handoff', taskId: state.activeTaskId, from: agent.id, to: args.to || 'any', reason: args.reason, resumePrompt }, null, 2));
}

function cmdResume(args) {
  const agentId = args.agent;
  const taskId = args.task;
  if (!agentId || !taskId) throw new Error('Usage: resume --agent <id> --task <TASK-ID> [--force-expired]');

  const registry = readJson(FILES.registry);
  const agent = getAgent(registry, agentId);
  const state = readJson(FILES.state);
  const locks = readJson(FILES.locks);
  const backlog = readJson(FILES.backlog);

  const task = (backlog.tasks || []).find((t) => t.id === taskId);
  if (!task) throw new Error(`Task not found in BACKLOG.json: ${taskId}`);

  const activeLock = (locks.locks || []).find((l) => l.taskId === taskId && !isLockExpired(l));
  if (activeLock && activeLock.owner !== agent.id && state.status !== 'handoff_ready') {
    throw new Error(`LOCK_HELD: Task ${taskId} is actively locked by ${activeLock.owner} until ${activeLock.expiresAt}. Wait for handoff or lease expiry.`);
  }

  const now = nowIso();
  const prevOwner = state.currentOwner || task.owner;
  const prevBranch = state.branch || task.branch;
  const slug = task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'resume';
  const newBranch = `${agent.branchPrefix}${taskId.toLowerCase()}-${slug}`;
  const ttlMin = Number(registry.defaultLeaseMinutes || 120);
  const expiresAt = new Date(Date.now() + ttlMin * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');

  locks.locks = (locks.locks || []).filter((l) => !isLockExpired(l) && l.taskId !== taskId);
  if ((task.scopePaths || []).length > 0) {
    locks.locks.push({
      taskId,
      owner: agent.id,
      branch: newBranch,
      paths: task.scopePaths,
      acquiredAt: now,
      expiresAt,
    });
  }
  locks.updatedAt = now;

  task.status = 'in_progress';
  task.owner = agent.id;
  task.branch = newBranch;
  task.history = task.history || [];
  task.history.push({ at: now, event: 'resumed', agent: agent.id, fromAgent: prevOwner, fromBranch: prevBranch, branch: newBranch });
  backlog.updatedAt = now;

  state.updatedAt = now;
  state.activeTaskId = taskId;
  state.currentOwner = agent.id;
  state.branch = newBranch;
  state.status = 'in_progress';
  state.lastCommitSha = gitShortSha();
  state.progressSummary = `Resumed ${taskId} from ${prevOwner || 'unassigned'} (${prevBranch || 'main'}). Continuing: ${state.nextStep}`;
  state.handoff = { required: false, fromAgent: prevOwner, toAgent: agent.id, reason: null, requestedAt: null };

  writeJson(FILES.locks, locks);
  writeJson(FILES.backlog, backlog);
  writeJson(FILES.state, state);
  appendHandoffLog({
    event: 'resume',
    taskId,
    agent: agent.id,
    branch: newBranch,
    summary: `Resumed from ${prevOwner || 'none'} (${prevBranch || 'main'}) -> ${state.nextStep}`,
  });

  console.log(JSON.stringify({
    ok: true,
    action: 'resume',
    taskId,
    previousOwner: prevOwner,
    previousBranch: prevBranch,
    newOwner: agent.id,
    newBranch,
    unfinishedItems: state.unfinishedItems,
    nextStep: state.nextStep,
  }, null, 2));
}

function cmdComplete(args) {
  const agentId = args.agent;
  const taskId = args.task;
  if (!agentId || !taskId) throw new Error('Usage: complete --agent <id> --task <TASK-ID> [--summary "..."]');

  const registry = readJson(FILES.registry);
  const agent = getAgent(registry, agentId);
  const state = readJson(FILES.state);
  const locks = readJson(FILES.locks);
  const backlog = readJson(FILES.backlog);
  const now = nowIso();

  const task = (backlog.tasks || []).find((t) => t.id === taskId);
  if (!task) throw new Error(`Task not found: ${taskId}`);

  task.status = 'done';
  task.unfinishedItems = [];
  task.history = task.history || [];
  task.history.push({ at: now, event: 'completed', agent: agent.id, summary: args.summary || 'Completed' });
  backlog.updatedAt = now;

  locks.locks = (locks.locks || []).filter((l) => l.taskId !== taskId);
  locks.updatedAt = now;

  state.updatedAt = now;
  state.status = 'idle';
  state.activeTaskId = null;
  state.currentOwner = null;
  state.lastCommitSha = gitShortSha();
  state.progressSummary = args.summary || `Completed ${taskId}`;
  state.unfinishedItems = [];
  state.nextStep = 'Pick next todo item from .ai/BACKLOG.json';
  state.handoff = { required: false, fromAgent: null, toAgent: null, reason: null, requestedAt: null };

  writeJson(FILES.locks, locks);
  writeJson(FILES.backlog, backlog);
  writeJson(FILES.state, state);
  appendHandoffLog({ event: 'complete', taskId, agent: agent.id, branch: task.branch, summary: state.progressSummary });

  console.log(JSON.stringify({ ok: true, action: 'complete', taskId, agent: agent.id }, null, 2));
}

function cmdRecordError(args) {
  if (!args.agent || !args.summary || !args['root-cause']) {
    throw new Error('Usage: record-error --agent <id> --summary "..." --root-cause "..." [--severity high|medium|low] [--workflow "..."] [--repro "..."]');
  }
  const registry = readJson(FILES.registry);
  const agent = getAgent(registry, args.agent);
  const errors = readJson(FILES.errors);
  const nextNum = (errors.errors || []).length + 1;
  const id = `ERR-${String(nextNum).padStart(3, '0')}`;
  const now = nowIso();
  const entry = {
    id,
    detectedAt: now,
    agent: agent.id,
    commitSha: gitShortSha(),
    workflow: args.workflow || 'manual',
    severity: args.severity || 'medium',
    status: 'open',
    summary: args.summary,
    rootCause: args['root-cause'],
    reproduction: args.repro || '',
    resolution: null,
  };
  errors.errors.push(entry);
  errors.updatedAt = now;
  writeJson(FILES.errors, errors);
  appendHandoffLog({ event: 'error', taskId: id, agent: agent.id, branch: '-', summary: `${id}: ${args.summary}` });
  console.log(JSON.stringify({ ok: true, action: 'record-error', error: entry }, null, 2));
}

function cmdResolveError(args) {
  if (!args.id || !args.agent || !args.resolution) {
    throw new Error('Usage: resolve-error --id ERR-001 --agent <id> --resolution "..."');
  }
  const registry = readJson(FILES.registry);
  const agent = getAgent(registry, args.agent);
  const errors = readJson(FILES.errors);
  const entry = (errors.errors || []).find((e) => e.id === args.id);
  if (!entry) throw new Error(`Error ID not found: ${args.id}`);
  const now = nowIso();
  entry.status = 'resolved';
  entry.resolvedAt = now;
  entry.resolvedBy = agent.id;
  entry.resolution = args.resolution;
  errors.updatedAt = now;
  writeJson(FILES.errors, errors);
  appendHandoffLog({ event: 'error_resolved', taskId: entry.id, agent: agent.id, branch: '-', summary: args.resolution });
  console.log(JSON.stringify({ ok: true, action: 'resolve-error', error: entry }, null, 2));
}

function cmdRegisterAi(args) {
  if (!args.id || !args.name || !args.provider) {
    throw new Error('Usage: register-ai --id <slug> --name "<Display Name>" --provider "<Provider>" [--entrypoint "AGENTS.md"]');
  }
  if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(args.id)) {
    throw new Error(`Invalid agent id "${args.id}". Use lowercase alphanumeric and hyphens only.`);
  }
  const registry = readJson(FILES.registry);
  if ((registry.agents || []).some((a) => a.id === args.id)) {
    throw new Error(`Agent "${args.id}" is already registered.`);
  }
  const newAgent = {
    id: args.id,
    displayName: args.name,
    provider: args.provider,
    branchPrefix: args['branch-prefix'] || `ai/${args.id}/`,
    entrypointDoc: args.entrypoint || 'AGENTS.md',
    canDeployProduction: false,
    capabilities: ['code', 'review', 'test', 'docs', 'triage'],
    status: 'active',
    addedAt: nowIso(),
  };
  registry.agents.push(newAgent);
  writeJson(FILES.registry, registry);
  appendHandoffLog({ event: 'register_ai', taskId: '-', agent: newAgent.id, branch: newAgent.branchPrefix, summary: `Registered new AI agent: ${newAgent.displayName} (${newAgent.provider})` });
  console.log(JSON.stringify({ ok: true, action: 'register-ai', agent: newAgent }, null, 2));
}

function cmdLockCheck(args) {
  const branch = args.branch || '';
  const files = splitList(args.files).filter((f) => !f.startsWith('.ai/'));
  const registry = readJson(FILES.registry);
  const locks = readJson(FILES.locks);

  const matchedAgent = (registry.agents || []).find((a) => a.status === 'active' && branch.startsWith(a.branchPrefix));
  if (branch && !['main', 'master'].includes(branch) && !matchedAgent && branch.startsWith('ai/')) {
    throw new Error(`UNREGISTERED_AI_BRANCH: Branch "${branch}" does not match any active AI prefix in .ai/AGENT_REGISTRY.json.`);
  }

  const conflicts = [];
  const nowMs = Date.now();
  for (const lock of locks.locks || []) {
    if (isLockExpired(lock, nowMs)) continue;
    if (lock.branch === branch) continue;
    for (const lp of lock.paths || []) {
      for (const f of files) {
        if (pathsOverlap(lp, f)) {
          conflicts.push({ file: f, lockedBy: lock.owner, lockBranch: lock.branch, taskId: lock.taskId, lockedPath: lp });
        }
      }
    }
  }
  if (conflicts.length > 0) {
    console.error(JSON.stringify({ ok: false, conflicts }, null, 2));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, branch, agent: matchedAgent?.id || 'human-or-non-ai', checkedFiles: files.length }, null, 2));
}

function cmdCheckStale(args) {
  const state = readJson(FILES.state);
  const locks = readJson(FILES.locks);
  const backlog = readJson(FILES.backlog);
  const expiredLocks = (locks.locks || []).filter((l) => isLockExpired(l));
  const needsHandoff = state.status === 'handoff_ready' || Boolean(state.handoff?.required) || expiredLocks.length > 0;

  const result = {
    needsHandoff,
    status: state.status,
    activeTaskId: state.activeTaskId,
    currentOwner: state.currentOwner,
    expiredLocks: expiredLocks.length,
    resumePrompt: needsHandoff ? buildResumePrompt(state, backlog) : null,
  };
  if (args['output-prompt'] && result.resumePrompt) {
    console.log(result.resumePrompt);
  } else {
    console.log(JSON.stringify(result, null, 2));
  }
}

function cmdValidate() {
  const registry = readJson(FILES.registry);
  const automation = readJson(FILES.automation);
  const state = readJson(FILES.state);
  const locks = readJson(FILES.locks);
  const backlog = readJson(FILES.backlog);
  const errors = readJson(FILES.errors);

  if (!Array.isArray(registry.agents) || registry.agents.length < 2) {
    throw new Error('AGENT_REGISTRY.json must contain at least 2 active AI agents.');
  }
  for (const a of registry.agents) {
    if (a.canDeployProduction !== false) {
      throw new Error(`Security violation: AI agent "${a.id}" must have canDeployProduction=false.`);
    }
    if (!a.branchPrefix || !a.branchPrefix.startsWith('ai/')) {
      throw new Error(`Invalid branchPrefix for agent "${a.id}": ${a.branchPrefix}`);
    }
  }
  if (!Array.isArray(automation.jobs) || !automation.jobs.some((j) => j.id === 'cf-daily-member-automation' && j.exclusive === true)) {
    throw new Error('AUTOMATION_REGISTRY.json must register exclusive Cloudflare Worker daily automation.');
  }
  if (!['idle', 'in_progress', 'handoff_ready', 'blocked'].includes(state.status)) {
    throw new Error(`Invalid STATE.json status: ${state.status}`);
  }
  if (!Array.isArray(locks.locks)) throw new Error('LOCKS.json.locks must be an array.');
  if (!Array.isArray(backlog.tasks)) throw new Error('BACKLOG.json.tasks must be an array.');
  if (!Array.isArray(errors.errors)) throw new Error('ERRORS.json.errors must be an array.');

  // Verify no GitHub Actions workflow duplicates Cloudflare's "0 3 * * *" cron
  const wfDir = path.join(ROOT, '.github', 'workflows');
  if (fs.existsSync(wfDir)) {
    for (const file of fs.readdirSync(wfDir)) {
      if (!file.endsWith('.yml') && !file.endsWith('.yaml')) continue;
      const content = fs.readFileSync(path.join(wfDir, file), 'utf8');
      if (content.includes("cron: '0 3 * * *'") || content.includes('cron: "0 3 * * *"')) {
        throw new Error(`AUTOMATION_DUPLICATION: Workflow ${file} duplicates Cloudflare Worker cron '0 3 * * *'.`);
      }
    }
  }

  console.log(JSON.stringify({
    ok: true,
    agents: registry.agents.length,
    automationJobs: automation.jobs.length,
    tasks: backlog.tasks.length,
    errors: errors.errors.length,
    activeLocks: locks.locks.length,
  }, null, 2));
}

try {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'status';
  const handlers = {
    status: cmdStatus,
    claim: cmdClaim,
    checkpoint: cmdCheckpoint,
    handoff: cmdHandoff,
    resume: cmdResume,
    complete: cmdComplete,
    'record-error': cmdRecordError,
    'resolve-error': cmdResolveError,
    'register-ai': cmdRegisterAi,
    'lock-check': cmdLockCheck,
    'check-stale': cmdCheckStale,
    validate: cmdValidate,
  };
  if (!handlers[cmd]) {
    throw new Error(`Unknown command "${cmd}". Supported: ${Object.keys(handlers).join(', ')}`);
  }
  handlers[cmd](args);
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
}
