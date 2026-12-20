# FIT-CONNECT Multi-AI Collaboration Instructions (`AGENTS.md`)

This repository is managed by an **AI-agnostic, multi-AI collaborative development system** (currently `chatgpt-work` and `gemini-pro`, extensible via `.ai/AGENT_REGISTRY.json`). No single AI owns development, operations, or production deployment.

## 1. Mandatory Session Start Protocol (Every AI, Every Session)
Before modifying any file, every AI agent **MUST**:
1. Read `.ai/PROJECT_MEMORY.md` (architecture, invariants, forbidden actions).
2. Read `.ai/STATE.json`, `.ai/BACKLOG.json`, `.ai/LOCKS.json`, and `.ai/ERRORS.json`.
3. Run `node scripts/ai-collab.mjs status` to inspect active tasks, locks, and pending handoffs.
4. Work **only** on an independent AI branch (`ai/<agent-id>/<task-id>-<slug>`). Never commit directly to `main`.
5. Acquire a file-scope lock (`node scripts/ai-collab.mjs claim ...` or `resume ...`) before editing files.

## 2. Step-by-Step Checkpointing & Handoff Protocol
To ensure work survives sudden quota limits, session timeouts, or interruptions:
- After **each logical step**, run `node scripts/ai-collab.mjs checkpoint` to record:
  - progress summary, changed files, test results, unfinished items, and exact next step
  - commit & push the checkpoint to your AI branch.
- If approaching usage limits, hitting a blocker, or pausing, run:
  ```bash
  node scripts/ai-collab.mjs handoff --agent <your-agent-id> --reason "quota_exceeded" --next-step "<exact next action>"
  ```
  Commit and push `.ai/STATE.json`, `.ai/LOCKS.json`, `.ai/BACKLOG.json`, and `.ai/HANDOFF_LOG.md`.
- Any successor AI resumes immediately via:
  ```bash
  node scripts/ai-collab.mjs resume --agent <new-agent-id> --task <task-id>
  ```

## 3. Non-Negotiable FIT-CONNECT Invariants
1. **Preserve Existing Service**: Never alter existing FIT-CONNECT UI design, member workflows, performance, or Supabase member data unless explicitly tasked.
2. **Asset Hash Sync**: Whenever `cloudflare-assets/fit-app.js` or `cloudflare-assets/v2.tailwind.css` changes, you **MUST** run `node scripts/update-asset-versions.cjs` and verify `cloudflare-assets/index.html` === `cloudflare-assets/v2.html`.
3. **Zero AI Production Credentials**: Production secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_SECRET_KEY`) live **only** in GitHub Actions Environment (`production`) and Cloudflare Worker Secrets. Never hardcode or paste secrets into code, `.ai/*`, or chat.
4. **No Direct Production Deploys**: Only GitHub Actions (`deploy-production.yml`) on `main` after human approval and passing CI may deploy to production.
5. **No Duplicate Automation**: Do not duplicate the existing Cloudflare Worker cron (`0 3 * * *` -> `scheduledAutomation`). See `.ai/AUTOMATION_REGISTRY.json`.

## 4. Verification Before Opening a PR
Run:
```bash
node --experimental-vm-modules scripts/smoke-check.cjs
node --test tests/ai-collab.test.mjs
node scripts/ai-collab.mjs validate
```
