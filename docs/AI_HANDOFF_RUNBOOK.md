# FIT-CONNECT 멀티 AI 업무 인계 및 운영 런북

## 1. 사용량 초과 / 작업 중단 시 인계 절차 (ChatGPT Work ↔ Gemini Pro)

### A. 정상 인계 (사용량 임박 또는 세션 종료 전)
현재 작업 중인 AI가 아래 명령을 실행하고 커밋·푸시합니다.
```bash
node scripts/ai-collab.mjs handoff \
  --agent chatgpt-work \
  --to gemini-pro \
  --reason quota_exceeded \
  --unfinished "남은 작업 1;남은 작업 2" \
  --next-step "다음에 바로 실행할 작업"
git add .ai/
git commit -m "chore(ai): handoff active task due to quota limit"
git push
```

### B. 갑작스러운 중단 (응답 끊김 / 브라우저 종료 / 락 미해제)
- `.ai/STATE.json`에는 직전 단계의 체크포인트가 이미 GitHub에 저장되어 있습니다.
- `.ai/LOCKS.json`의 리스(기본 120분)가 만료되거나 `handoff-monitor.yml`이 감지하면 GitHub Issue(`[AI-HANDOFF]`)에 **복붙용 인계 프롬프트**가 자동 생성됩니다.
- 즉시 이어받아야 할 경우, 새 AI 세션에 아래 **원라인 인계 프롬프트**를 붙여넣습니다.

### C. 복붙용 즉시 인계 프롬프트

**ChatGPT Work → Gemini Pro 인계 시 (Gemini Pro에 붙여넣기):**
> `sinm54388-design/fit-connect` 저장소의 `AGENTS.md`, `GEMINI.md`, `.ai/PROJECT_MEMORY.md`, `.ai/STATE.json`, `.ai/BACKLOG.json`, `.ai/ERRORS.json`을 읽고, `node scripts/ai-collab.mjs status`로 마지막 저장 상태를 확인해 줘. ChatGPT Work가 중단한 작업을 `node scripts/ai-collab.mjs resume --agent gemini-pro --task <TASK_ID>`로 인계받아 `ai/gemini-pro/` 브랜치에서 이어서 진행하고, 단계마다 체크포인트 후 PR을 올려 줘.

**Gemini Pro → ChatGPT Work 인계 시 (ChatGPT Work에 붙여넣기):**
> `sinm54388-design/fit-connect` 저장소의 `AGENTS.md`, `.ai/PROJECT_MEMORY.md`, `.ai/STATE.json`, `.ai/BACKLOG.json`, `.ai/ERRORS.json`을 읽고, `node scripts/ai-collab.mjs status`로 마지막 저장 상태를 확인해 줘. Gemini Pro가 중단한 작업을 `node scripts/ai-collab.mjs resume --agent chatgpt-work --task <TASK_ID>`로 인계받아 `ai/chatgpt-work/` 브랜치에서 이어서 진행하고, 단계마다 체크포인트 후 PR을 올려 줘.

---

## 2. 새로운 AI 추가 방법 (확장 구조)
```bash
node scripts/ai-collab.mjs register-ai \
  --id claude-code \
  --name "Claude Code" \
  --provider "Anthropic" \
  --entrypoint "AGENTS.md"
```
등록 즉시 `ai/claude-code/*` 브랜치, 파일 락, 체크포인트, 인계, CI 가드레일이 동일하게 적용됩니다.

---

## 3. 자동 인계의 현실적 한계와 무료 대안
- ChatGPT Work(구독)와 Gemini Pro(구독)는 외부 웹훅으로 서로의 세션을 자동 호출하는 무료 API를 제공하지 않습니다.
- **구현된 무료 대안**:
  1. 모든 상태·기억·오류·락을 GitHub `.ai/`에 실시간 기록 (`scripts/ai-collab.mjs`)
  2. `handoff-monitor.yml`이 중단/만료를 자동 감지해 GitHub Issue에 복붙 프롬프트 발행
  3. 사용자는 다른 AI 창에 프롬프트 1줄만 붙여넣으면 0초 컨텍스트 손실로 즉시 재개

---

## 4. 운영 배포 및 롤백
- **배포**: PR 머지 후 GitHub Actions → `Central Production Deploy (AI-Agnostic)` → `Run workflow` (`main` 브랜치) → 운영자 승인(Environment `production`) → 자동 배포 및 회귀 검증(실패 시 자동 롤백).
- **긴급 롤백**: GitHub Actions → `Safe Production Rollback` → `Run workflow` → 사유 입력 → 승인 즉시 이전 Cloudflare Worker 버전으로 복구.
