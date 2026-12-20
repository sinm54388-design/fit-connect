# Architecture Decision Records (ADR)

## ADR-001: Git-Backed AI-Agnostic Collaboration State
- **Date**: 2026-12-18
- **Status**: Accepted
- **Decision**: Store all shared AI memory, task state, file locks, backlog, error history, and handoff logs in `.ai/` inside the GitHub repository, managed via a zero-dependency CLI (`scripts/ai-collab.mjs`).
- **Rationale**: Requires zero paid third-party services, works identically for ChatGPT Work, Gemini Pro, and any future AI agent, and provides full Git version history and rollback.

## ADR-002: Centralized Production Deployment via GitHub Actions
- **Date**: 2026-12-18
- **Status**: Accepted
- **Decision**: Production deployment to Cloudflare Workers is executed exclusively by `.github/workflows/deploy-production.yml` on `main`, gated by GitHub Environment (`production`) human approval and automated pre/post-deployment regression verification (`scripts/verify-deployment.mjs`).
- **Rationale**: Eliminates AI-specific deployment lock-in, keeps all production credentials out of AI sessions, blocks unverified code, and enables automatic rollback via `wrangler rollback`.

## ADR-003: Automation Deduplication Boundary
- **Date**: 2026-12-18
- **Status**: Accepted
- **Decision**: Maintain `.ai/AUTOMATION_REGISTRY.json` as the single source of truth for scheduled tasks. Cloudflare Worker Cron (`0 3 * * *`) retains exclusive ownership of member/coach daily automation; GitHub Actions scheduled workflows are strictly limited to read-only health monitoring and AI handoff staleness alerts.
