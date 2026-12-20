# Gemini Pro / Gemini CLI Project Entrypoint

This project uses `AGENTS.md` as the single source of truth for all AI agents.

## Immediate Startup Checklist for Gemini
1. Read `AGENTS.md` and `.ai/PROJECT_MEMORY.md`.
2. Run `node scripts/ai-collab.mjs status`.
3. If taking over from another AI (e.g., `chatgpt-work`), run:
   ```bash
   node scripts/ai-collab.mjs resume --agent gemini-pro --task <TASK_ID>
   ```
4. Follow the exact branch prefix `ai/gemini-pro/<task-id>-<slug>` and checkpoint every step via `scripts/ai-collab.mjs`.
