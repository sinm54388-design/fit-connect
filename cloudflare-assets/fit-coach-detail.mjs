import { buildExerciseSuggestions, mountExerciseSuggestions } from './fit-exercise-suggestions.mjs?v=2';
export function homeworkProgress(routine) {
  const total = Math.max(1, Number(routine.sets) || routine.completedSets?.length || 3);
  const done = (Array.isArray(routine.completedSets) ? routine.completedSets : []).slice(0, total).filter(Boolean).length;
  return { total, done, complete: done >= total };
}

export function recordFeedbackDraft(kind,routines,meals) {
  if(kind==='diet'){
    const labels=meals.map(m=>m.label).filter(Boolean);
    return labels.length?labels.join('·')+' 식단을 기록해 주셨네요. 꾸준히 공유해 주셔서 감사해요. 식사 후 포만감이나 컨디션도 함께 알려주세요.':'';
  }
  const done=routines.filter(r=>r.routineType!=='homework'||r.completedSets?.some(Boolean));
  if(!done.length)return '';
  const names=done.map(r=>String(r.name||'').trim()).filter(Boolean).slice(0,3);
  return '운동 기록 '+done.length+'종목을 남겨주셨네요. '+(names.length?names.join('·')+' 진행하면서 ':'운동하면서 ')+'느낀 점이나 불편한 부분이 있었다면 알려주세요. 다음 수업에 참고할게요.';
}

// Store editable exercise fields only, never signed video URLs or authentication data.
export function coachRoutineDraftFields(routines){
  return routines.map(r=>Object.fromEntries(['id','routineType','name','weight','reps','sets','note','completedSets','setDetails']
    .filter(k=>Object.hasOwn(r,k)).map(k=>[k,structuredClone(r[k])])));
}
export function restoreCoachRoutineDraft(saved,live,now=Date.now()){
  if(!saved||!Number.isFinite(saved.updated)||now-saved.updated>7*86400000||saved.updated>now||
    !Array.isArray(saved.routines)||saved.baseline!==JSON.stringify(coachRoutineDraftFields(live)))return null;
  const existing=new Map(live.map(r=>[String(r.id),r]));
  const restored=coachRoutineDraftFields(saved.routines);
  if(restored.some(r=>r.id==null||typeof r.name!=='string'))return null;
  return restored.map(r=>({...existing.get(String(r.id)),...r}));
}
export function changedJournalKinds(before,after){
  const kind=r=>r.routineType==='homework'?'homework':'pt';
  const signature=r=>JSON.stringify([r.name,r.weight,r.reps,r.sets,r.note,r.setDetails,r.videoId,r.videoUrl]);
  const old=new Map(before.map(r=>[String(r.id),r]));
  return [...new Set(after.filter(r=>{const prev=old.get(String(r.id));return !prev||kind(prev)!==kind(r)||signature(prev)!==signature(r);}).map(kind))];
}
export function renderCoachDetailSheet(memberName, detailDate, { daily, history, weekPtMap, weekPtRequest, exerciseSuggestionsRequest, queue = '', onJournalSaved }) {
  const weekDaysList = buildWeekDays(detailDate);
  const initialPtDays = weekPtMap || Object.fromEntries(weekDaysList.map(({ fullDate }) => [
    fullDate, (fullDate === detailDate && getPtSchedule(daily)) || { ptScheduled: false, ptTime: '' }
  ]));
  const ptDaysState = structuredClone(initialPtDays);
  let ptScheduleSaving = false;
  let ptScheduleLoading = Boolean(weekPtRequest);
  let ptScheduleEditor;
  const changedPtDays = () => Object.entries(ptDaysState).filter(([date, draft]) => draft && (
    draft.ptScheduled !== initialPtDays[date].ptScheduled ||
    (draft.ptScheduled && draft.ptTime.trim() !== initialPtDays[date].ptTime)
  ));
  const routines = Array.isArray(daily.routines) ? daily.routines.map(r => structuredClone(r)) : [];
  const expandedSets = {};
  let pendingNewVideoId = '';

  const prevMap = history.previous || {};
  let priorExercises=[], suggestionStatus=exerciseSuggestionsRequest?'loading':'ready', exercisePicker;
  const dietObj = daily.diet || {};
  const mealFeedback={...(daily.mealFeedback||{})};
  const mealReview={...(daily.mealReview||{})};
  const reviewed=k=>!mealReview[k]?.invalidated&&!!(mealReview[k]?.checkedAt||mealFeedback[k]);
  const mealState=k=>mealReview[k]?.checkedAt?'✓ 확인 완료':mealReview[k]?.invalidated?'다시 확인 필요':mealFeedback[k]?'피드백 완료':'피드백 대기';
  const mealList = [['breakfast', '아침'], ['lunch', '점심'], ['dinner', '저녁'], ['snack', '간식']]
    .map(([k, label]) => ({ key: k, label, ...(dietObj[k] || {}) }))
    .filter(m => m.desc || m.cal || (Array.isArray(m.photos) && m.photos.length) || (Array.isArray(m.foods) && m.foods.length));

  const memos = Array.isArray(daily.memos) ? daily.memos : [];
  const lastMemo = memos.length ? memos[memos.length - 1].text : '최근 메모 없음';
  const chk = daily.dailyCheckin || {};
  const memberSummary=(state.trainerOverview||[]).find(m=>m.name===memberName)||{};
  const handoverText = `[FIT-CONNECT 인수인계] ${memberName} 회원님\n- 최근 코멘트: ${daily.headerMessage || '없음'}\n- 주요 중량: ${Object.entries(prevMap).slice(0, 4).map(([k, v]) => `${k} ${v.weight}kg×${v.reps}`).join(', ') || '기록 없음'}\n- 최근 메모: ${lastMemo}`;

  const dietPresets = [
    '탄단지 구성 아주 좋아요 👍',
    '저녁엔 단백질 반찬만 조금 더 챙겨요! 🍗',
    '물 2L 챙기면서 가볍게 유지해 보세요 💧'
  ];

  let replyMsg = daily.headerMessage || daily.feedback?.workout || '';
  let dietMsg = daily.feedback?.diet || '';
  const initialReply = replyMsg;
  const initialDiet = dietMsg;
  let initialRoutines;
  const draftKey='fit_coach_text_draft_v1_'+JSON.stringify([memberName,detailDate]);
  const draftFields=['cd-reply-msg','cd-diet-msg','cd-new-name','cd-new-note','cd-new-weight','cd-new-sets','cd-new-reps','cd-new-type'];
  const routineDraftKey='fit_coach_routine_draft_v1_'+JSON.stringify([memberName,detailDate]);
  const routineDraftBaseline=JSON.stringify(coachRoutineDraftFields(routines));
  function persistRoutineDraft(){
    if(initialRoutines===undefined)return;
    const edited=coachRoutineDraftFields(routines);
    try{
      if(JSON.stringify(edited)!==routineDraftBaseline)localStorage.setItem(routineDraftKey,JSON.stringify({updated:Date.now(),baseline:routineDraftBaseline,routines:edited}));
      else localStorage.removeItem(routineDraftKey);
    }catch{}
  }
  const baselineRoutineIds = routines.filter(r => r.id != null).map(r => String(r.id));
  let uploadsInProgress = 0;
  let videoManagerOpen = false;
  let videoPage = 0;
  let detailDateInput;
  let detailTab = queue==='diet'?'diet':queue==='workout'?'reply':queue==='exercise'?'workout':'overview';
  const members=(state.trainerOverview||[]).map(m=>m.name);
  const memberIndex=members.indexOf(memberName);
  const tabs=[['overview','회원 상세'],['workout','운동'],['diet','식단'],['reply','답글']];

  function renderPtScheduleEditor() {
    return `
      <fieldset id="cd-pt-schedule" ${ptScheduleSaving || ptScheduleLoading ? 'disabled' : ''} class="min-w-0 p-3.5 rounded-2xl bg-[#EFF6FF] space-y-2">
        <h3 class="text-[13px] font-extrabold text-[#1D4ED8]">이번 주 PT 일정</h3>
        <p class="text-[12px] text-[#475569]">수업 날짜를 선택하고 날짜별 시간을 입력하세요.</p>
        <div class="grid grid-cols-7 gap-1">
          ${weekDaysList.map(({ day, date, fullDate }) => {
            const schedule = ptDaysState[fullDate];
            const isOn = Boolean(schedule?.ptScheduled);
            return `
              <button type="button" data-ptday="${fullDate}" aria-label="${formatPtDate(fullDate)} ${day}요일" aria-pressed="${isOn}" ${schedule ? '' : 'disabled'} class="tap-scale py-1.5 rounded-xl flex flex-col items-center justify-center ${isOn ? 'card-teal text-white shadow-sm' : 'bg-white text-[#4B5563]'}">
                <span class="text-[10px] font-bold opacity-80">${day}</span>
                <span class="text-[12px] font-extrabold tabular-nums">${date}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${ptScheduleLoading ? '<p class="text-[11px] text-[#475569]" role="status">이번 주 일정을 불러오는 중…</p>' : Object.values(ptDaysState).includes(null) ? '<p class="text-[11px] text-[#475569]">일부 날짜를 불러오지 못했어요. 회원 상세를 다시 열어 주세요.</p>' : ''}
        ${weekDaysList.filter(({ fullDate }) => ptDaysState[fullDate]).map(({ fullDate, day }) => `
          <label data-pt-row="${fullDate}" class="${ptDaysState[fullDate].ptScheduled ? 'flex' : 'hidden'} items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-1.5">
            <span class="shrink-0 text-[12px] font-bold text-[#111827]">${formatPtDate(fullDate)} (${day})</span>
            <input type="text" data-pt-time="${fullDate}" value="${escapeHtml(ptDaysState[fullDate].ptTime)}" maxlength="40" placeholder="시간 (선택 · 19:00)" class="w-full min-w-0 rounded-lg bg-[#F4F6F9] px-2.5 py-2 text-[12px] text-[#111827]" />
          </label>
        `).join('')}
        <button type="button" id="cd-save-pt-days" class="tap-scale w-full px-3 py-2 rounded-xl card-blue text-white text-[12px] font-extrabold">${ptScheduleSaving ? '저장 중…' : 'PT 일정 저장'}</button>
      </fieldset>
    `;
  }

  function bindPtScheduleEditor() {
    ptScheduleEditor = document.getElementById('cd-pt-schedule');
    if (ptScheduleEditor) {
      ptScheduleEditor.querySelectorAll('[data-ptday]').forEach(button => {
        button.addEventListener('click', () => {
          const date = button.dataset.ptday;
          const draft = ptDaysState[date];
          draft.ptScheduled = !draft.ptScheduled;
          button.setAttribute('aria-pressed', String(draft.ptScheduled));
          for (const className of ['card-teal', 'text-white', 'shadow-sm']) {
            button.classList.toggle(className, draft.ptScheduled);
          }
          for (const className of ['bg-white', 'text-[#4B5563]']) {
            button.classList.toggle(className, !draft.ptScheduled);
          }
          const row = ptScheduleEditor.querySelector(`[data-pt-row="${date}"]`);
          row.classList.toggle('hidden', !draft.ptScheduled);
          row.classList.toggle('flex', draft.ptScheduled);
        });
      });
      ptScheduleEditor.addEventListener('input', e => {
        const date = e.target.dataset.ptTime;
        if (date) ptDaysState[date].ptTime = e.target.value;
      });
    }

    document.getElementById('cd-save-pt-days')?.addEventListener('click', async () => {
      if (ptScheduleSaving) return;
      if (document.getElementById('cd-save-all').disabled) {
        showToast('일지 저장이 끝난 뒤 PT 일정을 저장해 주세요.');
        return;
      }
      if (!state.isLive || !state.trainerPassword) {
        showToast('코치 모드에서 로그인한 뒤 일정을 저장해 주세요.');
        return;
      }
      const changes = changedPtDays();
      if (!changes.length) {
        showToast('변경된 PT 일정이 없어요.');
        return;
      }

      const auth = { password: state.trainerPassword };
      ptScheduleSaving = true;
      ptScheduleEditor.disabled = true;
      ptScheduleEditor.querySelector('#cd-save-pt-days').textContent = '저장 중…';
      const failedDates = [];
      try {
        for (const [date, draft] of changes) {
          const schedule = {
            ptScheduled: draft.ptScheduled,
            ptTime: draft.ptScheduled ? draft.ptTime.trim() : ''
          };
          try {
            await saveCoachPtSchedule(memberName, date, schedule, auth);
            initialPtDays[date] = schedule;
            if (date === detailDate) Object.assign(daily, schedule);
          } catch {
            failedDates.push(formatPtDate(date));
          }
        }
        showToast(failedDates.length
          ? `${failedDates.join(', ')} 일정 저장 실패 · 다시 저장해 주세요.`
          : '날짜별 PT 일정을 저장했어요 ✓');
      } finally {
        ptScheduleSaving = false;
        if (ptScheduleEditor.isConnected) {
          ptScheduleEditor.disabled = false;
          ptScheduleEditor.querySelector('#cd-save-pt-days').textContent = 'PT 일정 저장';
        }
      }
    });
  }

  function renderDetailBody() {
    persistRoutineDraft();
    openModal(`${memberName} 회원님 · 상세 & 바로 답글`, `
      <div id="cd-app-detail" class="space-y-3">
        <!-- Quick Status & Handover -->
        <div class="p-3.5 rounded-2xl hero-navy text-white flex flex-col gap-2">
          <div class="min-w-0">
            <span class="text-[10px] font-bold text-[#5EEAD4]">${detailDate} · 체크인 ${chk.workout === 'done' ? '운동완료' : '기록대기'}</span>
            <p class="text-[13px] font-bold mt-0.5 truncate">최근 메모: ${escapeHtml(lastMemo)}</p>
          </div>
          <div class="flex flex-wrap items-center gap-1">
            <button type="button" id="cd-jump-reply" class="tap-scale px-2 py-1.5 rounded-xl bg-white text-[#1E3A8A] text-[11px] font-extrabold">답글 쓰기</button>
            <button type="button" id="cd-preview-member" class="tap-scale px-2 py-1.5 rounded-xl bg-[#5EEAD4] text-[#0F172A] text-[11px] font-extrabold">👁 보기</button>
            <button type="button" id="cd-copy-link" class="tap-scale px-2 py-1.5 rounded-xl bg-white/15 text-white text-[11px] font-bold">🔗 링크</button>
            <button type="button" id="cd-reissue-link" class="tap-scale px-2 py-1.5 rounded-xl bg-white/15 text-white text-[11px] font-bold">링크 재발급</button>
            <button type="button" id="cd-copy-handover" class="tap-scale px-2 py-1.5 rounded-xl bg-white/15 text-[#5EEAD4] text-[11px] font-bold">인수인계</button>
          </div>
        </div>
        <div class="cd-member-nav"><button type="button" id="cd-prev-member" ${memberIndex<=0?'disabled':''} aria-label="이전 회원">‹ 이전</button><span>${memberIndex>=0?memberIndex+1:0} / ${members.length} 회원</span><button type="button" id="cd-next-member" ${memberIndex<0||memberIndex>=members.length-1?'disabled':''} aria-label="다음 회원">다음 ›</button></div>
        <header class="cd-hero">
          <div class="cd-hero-top"><div class="cd-avatar" aria-hidden="true">${escapeHtml(memberName.slice(0,1))}</div><div><h2>${escapeHtml(memberName)} 회원님</h2><p class="cd-subtitle">${escapeHtml(detailDate)} · 선택 날짜 기록</p></div></div>
          <div class="cd-kpis"><div><span>해당 날짜 체중</span><strong id="cd-weight-value" role="status">불러오는 중…</strong></div><div><span>개인운동</span><strong>${routines.filter(r=>r.routineType==='homework'&&homeworkProgress(r).complete).length}/${routines.filter(r=>r.routineType==='homework').length}</strong></div><div><span>식단 기록</span><strong>${mealList.length}/4</strong></div></div>
          <div class="cd-hero-foot"><span id="cd-pending-count">식단 확인 대기 ${mealList.filter(m=>!reviewed(m.key)).length}건</span><button type="button" id="cd-open-weight">체중 내역 ›</button></div>
        </header>
        <nav class="cd-tabs" aria-label="회원 관리 메뉴">${tabs.map(([key,label])=>`<button type="button" data-cd-tab="${key}" aria-pressed="${detailTab===key}">${label}</button>`).join('')}</nav>
        <div id="cd-record-week" class="min-w-0 p-3.5 rounded-2xl bg-[#EFF6FF] space-y-2">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-[13px] font-extrabold text-[#1D4ED8]">일지·피드백 날짜</h3>
            <label class="flex items-center gap-1">
              <input id="cd-record-date" aria-label="다른 날짜 선택" type="date" value="${escapeHtml(detailDate)}" class="min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-2 py-1 text-[12px] font-bold text-[#111827]" />
            </label>
          </div>
          <div class="grid grid-cols-7 gap-1">
            ${weekDaysList.map(({ day, date, fullDate }) => `
              <button type="button" data-record-day="${fullDate}" aria-label="${formatPtDate(fullDate)} ${day}요일" aria-pressed="${fullDate === detailDate}" class="tap-scale py-1.5 rounded-xl flex flex-col items-center justify-center ${fullDate === detailDate ? 'card-teal text-white shadow-sm' : 'bg-white text-[#4B5563]'}">
                <span class="text-[10px] font-bold opacity-80">${day}</span>
                <span class="text-[12px] font-extrabold tabular-nums">${date}</span>
              </button>
            `).join('')}
          </div>
        </div>
        <section data-cd-panel="overview" class="space-y-3" ${detailTab!=='overview'?'hidden':''}><div class="flex gap-2"><button id="cd-favorite" type="button" class="flex-1 rounded-xl bg-[#F4F6F9] p-3 text-xs font-bold">☆ 즐겨찾기</button></div>
        <details class="rounded-xl bg-[#F8FAFC] p-3"><summary class="text-xs font-bold">회원 특이사항 · 서버 동기화</summary><textarea id="cd-pinned-note" rows="2" class="mt-2 w-full rounded-lg bg-white p-2 text-sm" placeholder="수업 시 참고할 사항" maxlength="1000"></textarea><button id="cd-note-save" type="button" class="w-full rounded-xl bg-[#1D4ED8] py-2 text-xs font-bold text-white">특이사항 저장</button></details>
        <!-- Member snapshot before lengthy details -->
        <div class="rounded-2xl p-3.5 bg-[#EFF6FF] border border-[#DBEAFE]">
          <p class="text-[12px] font-extrabold text-[#1E3A8A]">최근 7일 한눈에 보기</p>
          <div class="grid grid-cols-3 gap-2 mt-2">
            ${[['운동',memberSummary.weeklyWorkoutDays],['식단',memberSummary.weeklyDietDays],['체크인',memberSummary.weeklyCheckinDays]].map(([label,days])=>`<div class="rounded-xl bg-white p-2 text-center"><p class="text-[16px] font-extrabold text-[#1D4ED8]">${Number(days)||0}<span class="text-[10px]">일</span></p><p class="text-[11px] font-bold text-[#475569]">${label}</p></div>`).join('')}
          </div>
          <p class="mt-2 text-[11px] text-[#475569]">미답변 영상 ${Number(memberSummary.directPendingVideos)||0}개 · 마지막 활동 ${escapeHtml(memberSummary.lastDate||'기록 없음')}</p>
        </div>
        <div class="rounded-2xl bg-[#EFF6FF] p-3.5 flex items-center justify-between gap-2">
          <span class="text-[13px] font-extrabold text-[#1D4ED8]">유산소 운동 · 선택 날짜</span>
          <span class="text-[16px] font-extrabold text-[#111827]">${Number.isInteger(chk.cardioMinutes) ? chk.cardioMinutes + '분' : '미기록'}</span>
        </div>
        ${(() => {
          const vp = [...memos].reverse().find(m => m.photo);
          return vp ? `<div class="p-3 rounded-2xl bg-[#EFF6FF] space-y-1.5"><span class="text-[11px] font-extrabold text-[#1D4ED8]">📸 회원 현장 인증 사진</span><img src="${vp.photo}" alt="현장 인증" class="w-full h-36 object-cover rounded-xl" /></div>` : '';
        })()}

        <div class="grid grid-cols-2 gap-2">
          <button type="button" id="cd-open-assessment" class="tap-scale py-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E3A8A] text-[12px] font-extrabold">＋ 움직임 평가</button>
          <button type="button" id="cd-open-report" class="tap-scale py-3 rounded-xl bg-white border border-[#DBEAFE] text-[#1D4ED8] text-[12px] font-extrabold">4주 변화 리포트 ›</button>
        </div>

        ${renderPtScheduleEditor()}
        </section>
        <!-- Today's Diet & Photos -->
        <div id="cd-diet-section" data-cd-panel="diet" ${detailTab!=='diet'?'hidden':''} class="p-3.5 rounded-2xl bg-[#F0FDFA] space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[12px] font-extrabold text-[#0F766E]">선택 날짜 식단 기록 (${mealList.length}끼)</span>
            <span class="text-[11px] font-bold text-[#0F766E]">수분 ${((Number(dietObj.water) || 0) / 1000).toFixed(1)}L</span>
          </div>
          ${mealList.length ? [...mealList].sort((a,b)=>Number(reviewed(a.key))-Number(reviewed(b.key))).map(m => `
            <div class="p-2.5 rounded-xl bg-white space-y-1.5">
              <div class="flex items-center justify-between text-[12px]">
                <span class="font-bold text-[#111827]">${m.label}: ${escapeHtml(m.desc || '사진 기록')}</span>
                ${m.cal ? `<span class="font-bold text-[#0F766E] tabular-nums">${m.cal}kcal</span>` : ''}
              </div>
              ${extractPhotoSrc(m) ? `<button type="button" data-meal-photo-view="${m.key}" aria-label="${m.label} 식단 사진 확대" class="w-full text-left">${renderDirectOrImg(extractPhotoSrc(m), m.label + ' 식단', memberName, 'w-full h-32 object-cover rounded-lg')}<span class="block text-center text-[11px] font-bold text-[#1D4ED8] py-1">🔍 사진 ${extractPhotoSources(m).length}장 크게 보기</span></button><button type="button" data-meal-photo-delete="${m.key}" class="cd-meal-photo-delete w-full py-2 rounded-xl bg-red-50 text-red-700 text-[11px] font-bold">사진만 삭제</button>` : ''}
              <p data-meal-state="${m.key}" class="text-[11px] font-bold text-[#0F766E]">${mealState(m.key)}</p><button type="button" data-meal-check="${m.key}" aria-pressed="${!!mealReview[m.key]?.checkedAt}" class="w-full rounded-xl border border-[#0F766E] py-2.5 text-xs font-bold text-[#0F766E]">${mealReview[m.key]?.checkedAt?'✓ 확인했어요 · 취소':'✓ 확인했어요'}</button><textarea data-meal-reply="${m.key}" maxlength="3000" rows="2" placeholder="${m.label} 피드백 입력" class="w-full rounded-xl bg-[#F4F6F9] p-2 text-sm">${escapeHtml(mealFeedback[m.key]||'')}</textarea><div class="flex flex-wrap gap-1">${dietPresets.map((dp,i)=>`<button type="button" data-meal-preset="${m.key}" data-preset-index="${i}" class="rounded-lg bg-[#F0FDFA] p-2 text-[11px] font-bold">${escapeHtml(dp)}</button>`).join('')}</div><button type="button" data-meal-save="${m.key}" class="w-full rounded-xl bg-[#0F766E] py-2 text-xs font-bold text-white">${m.label} 피드백 저장</button>
            </div>
          `).join('') : '<p class="text-[12px] text-[#6B7280]">아직 오늘 올라온 식단이 없습니다.</p>'}
          <p class="text-[11px] font-bold text-[#475569]">하루 전체 피드백 (선택 · 아래 전체 저장 버튼으로 저장)</p><div class="flex flex-wrap gap-1 pt-1">
            ${dietPresets.map((dp, idx) => `<button type="button" data-dpidx="${idx}" class="cd-dp-btn tap-scale px-2 py-1 rounded-lg bg-white text-[#0F766E] text-[11px] font-bold shadow-sm">+ ${dp.slice(0, 11)}</button>`).join('')}
          </div>
          <button type="button" id="cd-auto-diet" class="w-full rounded-xl bg-white p-2 text-xs font-bold text-[#0F766E]">기록 기반 피드백 초안 만들기</button>
          <input id="cd-diet-msg" value="${escapeHtml(dietMsg)}" placeholder="하루 전체 식단 피드백 (선택)" class="w-full text-[12px] px-3 py-2 rounded-xl bg-white focus:outline-none" />
          ${queue==='diet'?'<button type="button" id="cd-diet-next" class="w-full rounded-xl bg-[#0F766E] py-3 text-sm font-bold text-white">끼니별 저장 후 다음 회원 →</button>':''}
        </div>

        <!-- Routines + Type Toggle + Add Routine -->
        <section data-cd-panel="workout" ${detailTab!=='workout'?'hidden':''} class="space-y-2">
          <div class="flex items-center justify-between gap-1.5 flex-wrap">
            <span class="text-[12px] font-extrabold text-[#1D4ED8]">운동 루틴</span>
            <div class="flex items-center gap-1">
              <button type="button" id="cd-copy-routines-btn" class="tap-scale px-2 py-1 rounded-full bg-[#F4F6F9] text-[#4B5563] text-[11px] font-bold">루틴 복사</button>
              <button type="button" id="cd-paste-routines-btn" class="hidden tap-scale px-2 py-1 rounded-full bg-[#F0FDFA] text-[#0F766E] text-[11px] font-extrabold">붙여넣기</button>
              <button type="button" id="cd-load-prev-btn" class="tap-scale px-2.5 py-1 rounded-full bg-[#EFF6FF] text-[#1D4ED8] text-[11px] font-extrabold">직전 불러오기</button>
            </div>
          </div>
          ${(() => {
            const homework = routines.filter(r => r.routineType === 'homework');
            if (!homework.length) return '';
            const done = homework.filter(r => homeworkProgress(r).complete).length;
            return `<div class="rounded-xl bg-white border border-gray-200 p-3 space-y-1"><div class="flex items-center justify-between gap-2"><span class="text-xs font-bold text-[#475569]">회원 개인운동 진행률</span><span class="text-xs font-extrabold text-[#0F766E]">${done}/${homework.length} 종목 완료</span></div><progress class="w-full h-2 accent-teal-700" value="${done}" max="${homework.length}" aria-label="개인운동 완료 종목"></progress></div>`;
          })()}
          ${routines.length ? routines.map((r, i) => {
            const prev = prevMap[r.name];
            const curW = Number(r.weight) || 0;
            const diff = prev && prev.weight ? curW - Number(prev.weight) : null;
            const isHw = r.routineType === 'homework';
            const setsCount = Math.max(1, Number(r.sets) || 3);
            if (!Array.isArray(r.setDetails) || !r.setDetails.length) {
              r.setDetails = Array.from({ length: setsCount }, () => ({ weight: String(r.weight || ''), reps: String(r.reps || '12') }));
            }
            const isExp = Boolean(expandedSets[i]);
            return `
              <div class="p-3 rounded-2xl bg-[#F4F6F9] space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <button type="button" data-ti="${i}" class="cd-type-btn tap-scale text-[10px] font-extrabold px-2 py-0.5 rounded-full ${isHw ? 'bg-[#F0FDFA] text-[#0F766E]' : 'bg-[#EFF6FF] text-[#1D4ED8]'}">${isHw ? '개인운동' : 'PT 수업'}</button>
                      <p class="text-[13px] font-bold text-[#111827] truncate">${escapeHtml(r.name)}</p>
                      ${diff !== null && diff !== 0 ? `<span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-white text-[#1D4ED8]">${diff > 0 ? '+' + diff : diff}kg</span>` : ''}
                    </div>
                    <div class="flex items-center gap-2 mt-0.5">
                      <p class="text-[11px] text-[#6B7280]">${r.setDetails.length}세트 ${prev?.weight ? `(직전 ${prev.weight}kg)` : ''}</p>
                      <button type="button" data-si="${i}" class="cd-set-toggle text-[11px] font-extrabold text-[#1D4ED8] underline">${isExp ? '세트 접기 ▲' : '세트별 무게·횟수 ▾'}</button>
                    </div>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    <button type="button" data-wi="${i}" data-wd="-2" class="cd-wt-btn w-7 h-7 rounded-lg bg-white text-[#4B5563] font-bold text-xs shadow-sm">-</button>
                    <span class="text-[13px] font-extrabold text-[#1D4ED8] tabular-nums w-10 text-center">${curW}kg</span>
                    <button type="button" data-wi="${i}" data-wd="2" class="cd-wt-btn w-7 h-7 rounded-lg bg-[#1D4ED8] text-white font-bold text-xs shadow-sm">+</button>
                    <button type="button" data-di="${i}" class="cd-del-btn w-7 h-7 rounded-lg bg-red-50 text-red-500 font-bold text-xs ml-0.5" aria-label="종목 삭제">✕</button>
                  </div>
                </div>
                ${isHw ? (() => {
                  const progress = homeworkProgress(r);
                  return `<div class="flex items-center justify-between gap-2 rounded-xl px-3 py-2 ${progress.complete ? 'bg-[#DCFCE7] text-[#166534]' : progress.done ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-white text-[#475569]'}"><span class="text-[12px] font-extrabold">${progress.complete ? '✓ 회원 운동 완료' : progress.done ? '진행 중' : '아직 미완료'}</span><span class="text-[11px] font-bold tabular-nums">${progress.done}/${progress.total} 세트</span></div>`;
                })() : ''}
                ${isExp ? `
                  <div class="space-y-1.5 pt-1 border-t border-gray-200/70">
                    ${r.setDetails.map((sd, sIdx) => `
                      <div class="flex items-center gap-1.5">
                        <span class="text-[11px] font-bold text-[#4B5563] w-10">${sIdx + 1}세트</span>
                        ${isHw ? `<span class="text-[11px] font-bold ${r.completedSets?.[sIdx] ? 'text-[#0F766E]' : 'text-[#64748B]'}" aria-label="${r.completedSets?.[sIdx] ? '회원 완료' : '회원 미완료'}">${r.completedSets?.[sIdx] ? '✓' : '○'}</span>` : ''}
                        <input type="number" step="0.5" min="0" data-ri="${i}" data-si="${sIdx}" value="${escapeHtml(sd.weight || '')}" placeholder="kg" class="cd-sd-wt w-20 text-[12px] font-bold px-2.5 py-1.5 rounded-xl bg-white text-center tabular-nums" />
                        <span class="text-[11px] text-[#6B7280]">kg ×</span>
                        <input type="number" min="1" data-ri="${i}" data-si="${sIdx}" value="${escapeHtml(sd.reps || '12')}" placeholder="회" class="cd-sd-rp w-16 text-[12px] font-bold px-2 py-1.5 rounded-xl bg-white text-center tabular-nums" />
                        <span class="text-[11px] text-[#6B7280]">회</span>
                        ${r.setDetails.length > 1 ? `<button type="button" data-ri="${i}" data-si="${sIdx}" class="cd-sd-del ml-auto w-6 h-6 rounded-lg bg-white text-red-500 text-[11px] font-bold">✕</button>` : ''}
                      </div>
                    `).join('')}
                    <button type="button" data-ri="${i}" class="cd-sd-add tap-scale w-full py-1.5 rounded-xl bg-white text-[#1D4ED8] text-[11px] font-extrabold shadow-sm">+ 세트 추가</button>
                  </div>
                ` : ''}
                <label class="block rounded-xl bg-[#EFF6FF] p-2.5"><span class="block mb-1 text-[12px] font-extrabold text-[#1D4ED8]">코치 핵심 큐잉</span><textarea rows="2" data-ni="${i}" placeholder="회원님이 기억할 자세 · 호흡 · 힘 전달 포인트" class="cd-note-inp w-full text-[16px] px-2.5 py-1.5 rounded-xl bg-white text-[#111827] focus:outline-none">${escapeHtml(r.note || '')}</textarea><span class="text-[11px] text-[#475569]">일지 저장 시 회원 화면에 바로 표시됩니다.</span></label>
                <div class="flex items-center gap-1.5">
                  <input type="url" data-vi="${i}" value="${escapeHtml(r.videoUrl || '')}" placeholder="${r.videoId ? '📹 사진첩 영상이 연결되어 있습니다' : '🎬 영상 링크 또는 오른쪽 버튼으로 사진첩 업로드'}" class="cd-vid-inp flex-1 min-w-0 text-[11px] px-2.5 py-1.5 rounded-xl bg-white text-[#1D4ED8] focus:outline-none" />
                  <label class="tap-scale shrink-0 px-2.5 py-1.5 rounded-xl ${r.videoId ? 'card-teal text-white' : 'bg-[#EFF6FF] text-[#1D4ED8]'} text-[11px] font-extrabold cursor-pointer">
                    <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" data-vfi="${i}" class="cd-vid-file hidden" />
                    <span>${r.videoId ? '📹 변경' : '📹 영상 올리기'}</span>
                  </label>
                  ${(r.videoId || r.videoUrl) ? `<button type="button" data-vdi="${i}" class="cd-vid-del tap-scale shrink-0 px-2.5 py-1.5 rounded-xl bg-red-50 text-red-500 text-[11px] font-extrabold">🗑 삭제</button>` : ''}
                </div>
              </div>
            `;
          }).join('') : '<p class="text-[12px] text-[#6B7280] py-2">등록된 루틴이 없습니다. 아래에서 종목을 추가해 보세요.</p>'}
          <div class="p-3 rounded-2xl bg-[#EFF6FF]/70 space-y-2">
            <div class="flex gap-1.5">
              <select id="cd-new-type" class="text-[11px] font-bold px-2 py-2 rounded-xl bg-white text-[#1D4ED8]">
                <option value="pt">PT 수업</option>
                <option value="homework">개인운동</option>
              </select>
              <input id="cd-new-name" aria-label="운동 이름 검색 또는 직접 입력" placeholder="기존 운동 검색 또는 새 종목 입력" class="min-w-0 flex-1 text-[12px] px-3 py-2 rounded-xl bg-white focus:outline-none" />
            </div>
            <div id="cd-exercise-suggestions" class="space-y-1"></div>
            <input id="cd-new-note" placeholder="핵심 큐잉 메모 (선택)" class="w-full text-[12px] px-3 py-2 rounded-xl bg-white focus:outline-none" />
            <div class="flex items-center gap-1.5">
              <input id="cd-new-video" type="url" placeholder="🎬 시범 영상 링크 또는 오른쪽 버튼으로 올리기" class="flex-1 text-[12px] px-3 py-2 rounded-xl bg-white focus:outline-none" />
              <label class="tap-scale shrink-0 px-3 py-2 rounded-xl bg-white text-[#1D4ED8] text-[11px] font-extrabold shadow-sm cursor-pointer">
                <input id="cd-new-vid-file" type="file" accept="video/mp4,video/quicktime,video/webm,video/*,.m4v" class="hidden" />
                <span id="cd-new-vid-lbl">📹 영상 올리기</span>
              </label>
            </div>
            <div class="flex gap-1.5">
              <input id="cd-new-weight" type="number" min="0" placeholder="무게(kg)" class="w-20 text-[12px] px-2.5 py-2 rounded-xl bg-white" />
              <input id="cd-new-sets" type="number" min="1" value="3" placeholder="세트" class="w-16 text-[12px] px-2.5 py-2 rounded-xl bg-white" />
              <input id="cd-new-reps" type="number" min="1" value="12" placeholder="횟수" class="w-16 text-[12px] px-2.5 py-2 rounded-xl bg-white" />
              <button type="button" id="cd-add-routine-btn" class="tap-scale flex-1 py-2 rounded-xl card-blue text-white text-[12px] font-extrabold">+ 종목 추가</button>
            </div>
          </div>
        </section>

        <!-- Sticky Reply Box -->
        <section data-cd-panel="reply" ${detailTab!=='reply'?'hidden':''} class="cd-review-summary"><strong>답글 전 확인</strong><div><button type="button" data-cd-jump="workout">운동 ${routines.length}종목 ›</button><button type="button" data-cd-jump="diet">식단 ${mealList.length}끼 ›</button></div></section>
        <section data-cd-panel="reply" ${detailTab!=='reply'?'hidden':''} class="cd-reply-box space-y-3">
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-[12px] font-extrabold text-[#111827]">회원 맞춤 피드백</span>
            <button type="button" id="cd-voice-btn" class="tap-scale px-2.5 py-1 rounded-full bg-[#EFF6FF] text-[#1D4ED8] text-[11px] font-bold">음성 입력</button>
          </div>
          <textarea id="cd-reply-msg" rows="3" aria-label="회원 맞춤 피드백" placeholder="회원님께 전할 피드백을 직접 적어 주세요" class="w-full text-[14px] p-3 rounded-2xl bg-[#F4F6F9] focus:outline-none">${escapeHtml(replyMsg)}</textarea>
          <button type="button" id="cd-auto-workout" class="w-full rounded-xl bg-[#EFF6FF] p-2 text-xs font-bold text-[#1D4ED8]">기록 기반 피드백 초안 만들기</button>
          <details id="cd-reply-suggestions" class="rounded-xl bg-[#F8FAFC] px-3 py-2">
            <summary class="cursor-pointer text-[12px] font-bold text-[#475569]">오늘의 예시·빠른 문구</summary>
            <div id="cd-reply-options" class="mt-2 space-y-2"></div>
          </details>
          <div class="cd-reply-secondary">
            <button type="button" id="cd-broadcast-all" class="tap-scale py-3.5 rounded-2xl bg-[#F0FDFA] text-[#0F766E] text-[12px] font-extrabold">
              전체 회원 동일 답글
            </button>
          </div>
        </section>
        ${state.isLive && state.trainerPassword ? `
          <details id="cd-video-manager" data-cd-panel="workout" ${detailTab!=='workout'?'hidden':''} class="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]" ${videoManagerOpen ? 'open' : ''}>
            <summary class="cursor-pointer px-3.5 py-3 text-[13px] font-extrabold text-[#334155]">업로드 영상 관리 <span class="font-semibold text-[#64748B]">· ${escapeHtml(detailDate)}</span></summary>
            <div id="cd-video-page" class="space-y-2 px-3 pb-3"></div>
          </details>
        ` : ''}
        <div class="cd-save-bar"><p id="cd-save-status" role="status">서버 저장 전 · 입력 내용은 이 탭에 임시 보관</p>
            <button type="button" id="cd-save-all" class="tap-scale py-3.5 rounded-2xl hero-navy text-white text-[12px] font-extrabold shadow-lg">
              이 회원만 저장하기
            </button>
          <button type="button" id="cd-save-next" class="tap-scale w-full py-3 rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] text-[12px] font-extrabold">
            저장하고 다음 대기 회원 보기 →
          </button>
        </div>


      </div>
    `, true);

    document.getElementById('cd-diet-next')?.addEventListener('click',()=>{
      if(mealList.some(m=>!reviewed(m.key)||document.querySelector('[data-meal-reply="'+m.key+'"]')?.value.trim()!==(mealFeedback[m.key]||''))){showToast('각 끼니 피드백을 먼저 저장해 주세요');return;}
      const next=state.trainerOverview.find(m=>m.name!==memberName&&m.pendingDiet);
      closeModal();renderAll();if(next)openCoachDetailSheet(next.name,detailDate,'diet');else showToast('식단 확인 대기 회원 없음');
    });
    const panelRoot=document.getElementById('cd-app-detail');
    const setDetailTab=key=>{detailTab=key;panelRoot?.querySelectorAll('[data-cd-panel]').forEach(el=>{el.hidden=el.dataset.cdPanel!==key;});panelRoot?.querySelectorAll('[data-cd-tab]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.cdTab===key)));};
    panelRoot?.querySelectorAll('[data-cd-tab]').forEach(el=>el.addEventListener('click',()=>setDetailTab(el.dataset.cdTab)));

    panelRoot?.querySelectorAll('[data-cd-jump]').forEach(el=>el.onclick=()=>setDetailTab(el.dataset.cdJump));
    const currentQueue=()=>detailTab==='reply'?'workout':detailTab==='diet'?'diet':detailTab==='workout'?'exercise':'';
    const moveMember=offset=>{
      const next=members[memberIndex+offset];
      if(!next)return;
      if(uploadsInProgress||ptScheduleSaving||document.getElementById('cd-save-all').disabled){showToast('저장 또는 업로드가 끝난 뒤 이동해 주세요.');return;}
      const dirty=JSON.stringify(routines)!==initialRoutines||document.getElementById('cd-reply-msg').value!==initialReply||document.getElementById('cd-diet-msg').value!==initialDiet||mealList.some(m=>document.querySelector('[data-meal-reply="'+m.key+'"]')?.value.trim()!==(mealFeedback[m.key]||''))||changedPtDays().length||pendingNewVideoId||['cd-new-name','cd-new-note','cd-new-video','cd-new-weight'].some(id=>document.getElementById(id)?.value.trim());
      if(dirty&&!window.confirm('저장하지 않은 변경이 있어요. 답글 등 기본 입력은 이 탭에 임시 보관되지만, 편집 중인 일지는 저장되지 않습니다. 이동할까요?'))return;
      openCoachDetailSheet(next,detailDate,currentQueue());
    };
    document.getElementById('cd-prev-member').onclick=()=>moveMember(-1);
    document.getElementById('cd-next-member').onclick=()=>moveMember(1);
    const draftRoot=document.getElementById('cd-record-week').parentElement;
    let oldDraft=null;
    try{oldDraft=JSON.parse(sessionStorage.getItem(draftKey)||'null')}catch{}
    if(!oldDraft)try{
      const saved=JSON.parse(localStorage.getItem(draftKey)||'null');
      if(saved?.updated && Date.now()-saved.updated<=7*86400000)oldDraft=saved.fields;
      else if(saved)localStorage.removeItem(draftKey);
    }catch{}
    const captureDraft=()=>{
      const status=document.getElementById('cd-save-status');
      const fields=Object.fromEntries(draftFields.map(id=>[id,document.getElementById(id)?.value||'']));
      let tabSaved=false,deviceSaved=false;
      try{sessionStorage.setItem(draftKey,JSON.stringify(fields));tabSaved=true;}catch{}
      try{localStorage.setItem(draftKey,JSON.stringify({updated:Date.now(),fields}));deviceSaved=true;}catch{}
      if(status)status.textContent=deviceSaved?'이 기기에 임시 보관됨 (7일) · 서버 저장 필요':tabSaved?'이 탭에 임시 보관됨 · 서버 저장 필요':'임시 보관 실패 · 서버 저장 필요';
    };
    draftRoot.addEventListener('input',e=>{if(draftFields.includes(e.target.id))captureDraft();});
    for(const [buttonId,fieldId,kind] of [['cd-auto-diet','cd-diet-msg','diet'],['cd-auto-workout','cd-reply-msg','workout']]){
      document.getElementById(buttonId)?.addEventListener('click',()=>{
        const field=document.getElementById(fieldId);
        if(!field||field.value.trim()){showToast('기존 피드백이 있어 덮어쓰지 않았어요.');return;}
        const draft=recordFeedbackDraft(kind,routines,mealList);
        if(!draft){showToast('아직 초안을 만들 기록이 없어요.');return;}
        field.value=draft;captureDraft();showToast('초안만 작성했어요. 확인 후 저장해 주세요.');
      });
    }

    if(oldDraft&&draftFields.some(id=>typeof oldDraft[id]==='string'&&oldDraft[id]!==document.getElementById(id)?.value)){
      const restore=document.createElement('button');restore.type='button';restore.className='w-full rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800';restore.textContent='이전 작성 중이던 입력 내용 불러오기';
      draftRoot.prepend(restore);
      restore.onclick=()=>{for(const id of draftFields){const el=document.getElementById(id);if(el&&typeof oldDraft[id]==='string')el.value=oldDraft[id];}restore.remove();captureDraft();exercisePicker?.refresh();};
    }
    const favoriteBtn=document.getElementById('cd-favorite');
    const redrawFavorite=()=>{favoriteBtn.textContent=coachPrefsLogin===coachLoginVersion&&coachPrefsServer.get(memberName)?.favorite?'★ 즐겨찾기 해제':'☆ 즐겨찾기 추가';};
    redrawFavorite();favoriteBtn.onclick=async()=>{favoriteBtn.disabled=true;try{await saveCoachPref(memberName,{favorite:!coachPrefsServer.get(memberName)?.favorite});redrawFavorite();renderAll();showToast('즐겨찾기 저장 완료');}catch{showToast('즐겨찾기 저장 실패');}finally{favoriteBtn.disabled=false;}};
    const pinned=document.getElementById('cd-pinned-note'),pinKey='fit_coach_note_v1_'+encodeURIComponent(memberName);
    const serverPref=coachPrefsLogin===coachLoginVersion?coachPrefsServer.get(memberName):null;
    pinned.value=serverPref?.note||'';
    try{if(!serverPref?.note&&sessionStorage.getItem(pinKey))pinned.value=sessionStorage.getItem(pinKey);}catch{}
    const btnNote=document.getElementById('cd-note-save');
    btnNote.onclick=async()=>{btnNote.disabled=true;try{await saveCoachPref(memberName,{note:pinned.value});try{sessionStorage.removeItem(pinKey)}catch{}showToast('특이사항 서버 저장 완료');}catch{showToast('특이사항 저장 실패 · 다시 시도해 주세요');}finally{btnNote.disabled=false;}};
    document.querySelectorAll('[data-meal-preset]').forEach(btn=>btn.onclick=()=>{document.querySelector('[data-meal-reply="'+btn.dataset.mealPreset+'"]').value=dietPresets[Number(btn.dataset.presetIndex)];});
    function refreshMealReview(key){
      document.querySelector('[data-meal-state="'+key+'"]').textContent=mealState(key);
      const button=document.querySelector('[data-meal-check="'+key+'"]');
      const checked=!!mealReview[key]?.checkedAt;
      button.textContent=checked?'✓ 확인했어요 · 취소':'✓ 확인했어요';
      button.setAttribute('aria-pressed',String(checked));
      const pendingCount=document.getElementById('cd-pending-count');if(pendingCount)pendingCount.textContent='식단 확인 대기 '+mealList.filter(m=>!reviewed(m.key)).length+'건';
      const target=state.trainerOverview.find(m=>m.name===memberName);
      if(target&&detailDate===state.selectedDate)target.pendingDiet=mealList.some(m=>!reviewed(m.key));
    }
    document.querySelectorAll('[data-meal-check]').forEach(btn=>btn.onclick=async()=>{
      const key=btn.dataset.mealCheck;
      const saveButton=document.querySelector('[data-meal-save="'+key+'"]');
      btn.disabled=true;saveButton.disabled=true;
      try{
        const res=await postRecords({action:'coachMealCheck',member:memberName,date:detailDate,password:state.trainerPassword,mealKey:key,checked:!mealReview[key]?.checkedAt});
        if(res?.status!=='success')throw Error('저장 실패');
        mealReview[key]={checkedAt:res.checkedAt,invalidated:res.invalidated};
        refreshMealReview(key);showToast(res.checkedAt?'회원에게 확인 표시 완료':'확인 취소 완료');
      }catch{showToast('확인 저장 실패 · 다시 시도해 주세요');}finally{btn.disabled=false;saveButton.disabled=false;}
    });
    document.querySelectorAll('[data-meal-save]').forEach(btn=>btn.onclick=async()=>{
      const key=btn.dataset.mealSave, field=document.querySelector('[data-meal-reply="'+key+'"]'),value=field.value.trim();
      const checkButton=document.querySelector('[data-meal-check="'+key+'"]');btn.disabled=true;checkButton.disabled=true;
      try{const res=await postRecords({action:'coachMealFeedbackSave',member:memberName,date:detailDate,password:state.trainerPassword,mealKey:key,feedback:value});if(res?.status!=='success')throw Error('저장 실패');
        mealFeedback[key]=value;mealReview[key]={checkedAt:res.checkedAt,invalidated:res.invalidated};refreshMealReview(key);
        const target=state.trainerOverview.find(m=>m.name===memberName);if(target&&detailDate===state.selectedDate)target.pendingDiet=mealList.some(m=>!reviewed(m.key));
        showToast('끼니별 피드백 저장 완료');
      }catch{showToast('저장 실패 · 다시 시도해 주세요');}finally{btn.disabled=false;checkButton.disabled=false;}
    });
    const datePicker = detailDateInput = document.getElementById('cd-record-date');
    datePicker.addEventListener('change', () => {
      const nextDate = datePicker.value;
      if (!nextDate || nextDate === detailDate) {
        datePicker.value = detailDate;
        return;
      }
      if (uploadsInProgress || ptScheduleSaving || document.getElementById('cd-save-all').disabled) {
        datePicker.value = detailDate;
        showToast('저장이나 업로드가 끝난 뒤 날짜를 바꿔 주세요.');
        return;
      }
      const changed = JSON.stringify(routines) !== initialRoutines ||
        document.getElementById('cd-reply-msg').value !== initialReply ||
        document.getElementById('cd-diet-msg').value !== initialDiet ||
        ['cd-new-name', 'cd-new-note', 'cd-new-video', 'cd-new-weight'].some(id => document.getElementById(id)?.value.trim()) ||
        pendingNewVideoId || changedPtDays().length;
      if (changed && !window.confirm('저장하지 않은 변경이 있어요. 날짜를 바꿀까요?')) {
        datePicker.value = detailDate;
        return;
      }
      openCoachDetailSheet(memberName, nextDate, detailTab==='reply'?'workout':detailTab==='diet'?'diet':detailTab==='workout'?'exercise':'');
    });
    draftRoot.querySelectorAll('[data-record-day]').forEach(button => {
      button.addEventListener('click', () => {
        datePicker.value = button.dataset.recordDay;
        datePicker.dispatchEvent(new Event('change'));
      });
    });
    const suggestions = document.getElementById('cd-reply-suggestions');
    const replyOptions = document.getElementById('cd-reply-options');
    suggestions.addEventListener('toggle', () => {
      const today = getTodayKST();
      if (!suggestions.open || replyOptions.dataset.date === today) return;
      replyOptions.dataset.date = today;
      const replies = getDailyCoachReplies(today);
      replyOptions.innerHTML = ['빠른 문구', '피드백 예시'].map((label, group) => `
        <div class="space-y-1.5">
          <p class="text-[12px] font-bold text-[#334155]">${label}</p>
          ${replies.slice(group * 4, group * 4 + 4).map(example => `<button type="button" data-quick-tip="${escapeHtml(example)}" class="cd-quick-tip block w-full rounded-lg bg-white px-3 py-2 text-left text-[12px] text-[#1D4ED8]">${escapeHtml(example)}</button>`).join('')}
        </div>`).join('');
    });
    replyOptions.addEventListener('click', e => {
      const button = e.target.closest('[data-quick-tip]');
      if (!button) return;
      const field = document.getElementById('cd-reply-msg');
      const separator = field.value && !field.value.endsWith('\n') ? '\n' : '';
      replyMsg = field.value + separator + button.dataset.quickTip;
      field.value = replyMsg;
      field.focus();
    });
    document.querySelectorAll('[data-meal-photo-view]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const photos = mealList.flatMap(m=>extractPhotoSources(m).map(src=>({...m,photos:[src],photo:''})));
        let index = photos.findIndex(m=>m.key===btn.dataset.mealPhotoView);
        if (index<0 || document.getElementById('cd-photo-viewer')) return;
        const dialog = document.createElement('dialog');
        dialog.id = 'cd-photo-viewer';
        dialog.setAttribute('aria-label', '식단 사진 확대');
        dialog.style.cssText = 'position:fixed;inset:0;margin:auto;width:calc(100% - 24px);max-width:760px;max-height:90vh;border:0;border-radius:18px;padding:12px;background:#fff;color:#111827;box-shadow:0 0 0 100vmax rgba(0,0,0,.65);overflow:auto;';
        dialog.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px"><strong data-photo-title></strong><button type="button" data-photo-close style="padding:10px;min-width:44px" aria-label="사진 닫기">✕</button></div><div data-photo-scroll style="overflow:auto;max-height:65vh;background:#f4f6f9;border-radius:12px"><img data-photo-full alt="" style="display:block;width:100%;max-width:none;height:auto;margin:auto"></div><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px"><button type="button" data-photo-prev style="padding:10px;min-width:44px" aria-label="이전 식단 사진">‹ 이전</button><span data-photo-count style="font-size:13px"></span><button type="button" data-photo-next style="padding:10px;min-width:44px" aria-label="다음 식단 사진">다음 ›</button></div><p data-photo-status role="status" style="font-size:13px;text-align:center">사진 불러오는 중…</p><div style="display:flex;align-items:center;justify-content:center;gap:16px;margin-top:8px"><button type="button" data-photo-minus aria-label="축소" style="padding:10px;min-width:44px">−</button><button type="button" data-photo-reset style="padding:10px">100%</button><button type="button" data-photo-plus aria-label="확대" style="padding:10px;min-width:44px">＋</button></div>';
        const img = dialog.querySelector('[data-photo-full]');
        const status = dialog.querySelector('[data-photo-status]');
        const reset = dialog.querySelector('[data-photo-reset]');
        const minus = dialog.querySelector('[data-photo-minus]');
        const plus = dialog.querySelector('[data-photo-plus]');
        let zoom = 100;
        const setZoom = next => {
          zoom = Math.min(400, Math.max(100, next));
          img.style.width = zoom + '%';
          reset.textContent = zoom + '%';
          minus.disabled = zoom === 100;
          plus.disabled = zoom === 400;
        };
        const prev = dialog.querySelector('[data-photo-prev]'), next = dialog.querySelector('[data-photo-next]');
        const scroll = dialog.querySelector('[data-photo-scroll]');
        let photoVersion=0, touchStart=null;
        dialog.querySelector('[data-photo-close]').onclick = () => dialog.close();
        dialog.addEventListener('close', () => { dialog.remove(); if (btn.isConnected) btn.focus({ preventScroll: true }); }, { once: true });
        dialog.addEventListener('click', event => { if (event.target === dialog) {
          const rect = dialog.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
        } });
        minus.onclick = () => setZoom(zoom - 50);
        plus.onclick = () => setZoom(zoom + 50);
        reset.onclick = () => setZoom(100);
        setZoom(100);
        const showPhoto = async (idx) => {
          if(idx<0||idx>=photos.length) return;
          index=idx;
          const version=++photoVersion, meal=photos[index], source=extractPhotoSrc(meal);
          setZoom(100);
          scroll.scrollTop=0;scroll.scrollLeft=0;
          prev.disabled=index===0;next.disabled=index===photos.length-1;
          dialog.querySelector('[data-photo-count]').textContent=(index+1)+' / '+photos.length;
          dialog.querySelector('[data-photo-title]').textContent=meal.label+' 식단 사진';
          img.alt=meal.label+' 식단 사진';
          img.removeAttribute('src');status.textContent='사진 불러오는 중…';
          img.onload=()=>{if(version===photoVersion)status.textContent='';};
          img.onerror=()=>{if(version===photoVersion)status.textContent='사진을 불러오지 못했어요. 다시 시도해 주세요.';};
          try {
            const url=source.startsWith('direct:')?await resolvePlayableVideoUrl(source,{password:state.trainerPassword},memberName,detailDate):source;
            if(!url)throw new Error('missing photo');
            if(dialog.isConnected&&dialog.open&&version===photoVersion)img.src=url;
          }catch{if(dialog.isConnected&&version===photoVersion)status.textContent='사진을 불러오지 못했어요.';}
        };
        prev.onclick=()=>showPhoto(index-1);next.onclick=()=>showPhoto(index+1);
        scroll.addEventListener('touchstart',e=>{touchStart=zoom===100&&e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;},{passive:true});
        scroll.addEventListener('touchend',e=>{if(!touchStart||zoom!==100)return;const t=e.changedTouches[0],dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;touchStart=null;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5)showPhoto(index+(dx<0?1:-1));},{passive:true});
        dialog.addEventListener('keydown',e=>{if(zoom===100&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();showPhoto(index+(e.key==='ArrowRight'?1:-1));}});
        document.body.append(dialog);
        dialog.showModal();
        await showPhoto(index);
      });
    });
    document.querySelectorAll('.cd-meal-photo-delete').forEach(btn => {
      btn.addEventListener('click', async () => {
        const mealKey = btn.dataset.mealPhotoDelete;
        const label = ({ breakfast: '아침', lunch: '점심', dinner: '저녁', snack: '간식' })[mealKey];
        if (!label || !window.confirm(`${memberName} 회원님의 ${label} 사진을 삭제할까요? 식단 글은 그대로 유지됩니다.`)) return;
        btn.disabled = true;
        btn.textContent = '삭제 중...';
        try {
          const res = await deleteMealPhoto(memberName, detailDate, mealKey, { password: state.trainerPassword });
          if (res?.status !== 'success') throw new Error(res?.code || '삭제 실패');
          showToast(`${label} 사진을 삭제했어요`);
          await openCoachDetailSheet(memberName, detailDate);
        } catch (err) {
          btn.disabled = false;
          btn.textContent = '사진만 삭제';
          showToast('사진 삭제 실패: ' + (err?.message || '네트워크 오류'));
        }
      });
    });
    document.getElementById('cd-open-assessment')?.addEventListener('click',()=>fitOpenCoachAssessment(memberName));
    void fitHydrateDiaryWeight(document.getElementById('cd-weight-value'),memberName,detailDate,true);
    document.getElementById('cd-open-weight')?.addEventListener('click',()=>fitOpenWeight(memberName,true,detailDate));
    document.getElementById('cd-open-report')?.addEventListener('click',()=>fitAssessmentReport(memberName,true));
    document.getElementById('cd-jump-reply')?.addEventListener('click', () => {
      setDetailTab('reply');
      document.getElementById('cd-reply-msg')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.getElementById('cd-reply-msg')?.focus({ preventScroll: true });
    });
    document.getElementById('cd-preview-member').addEventListener('click', async () => {
      // Member preview must navigate to a real member URL. Merely switching
      // appMode in memory leaves the coach URL in the address bar, and a
      // browser refresh resets the page to the wrong member/session.
      const btn = document.getElementById('cd-preview-member');
      if (btn) { btn.disabled = true; btn.textContent = '링크 확인 중…'; }
      try {
        const token = await resolveMemberToken(memberName);
        if (!token) {
          showToast('회원 전용 링크를 확인할 수 없어요. 링크 버튼에서 먼저 연결해 주세요.');
          return;
        }
        // A full navigation also removes any in-memory coach state.
        window.location.assign(memberLinkUrl(window.location.origin + '/', memberName, token, detailDate));
      } catch (error) {
        showToast('회원 화면을 열지 못했어요. 다시 시도해 주세요.');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '👁 보기'; }
      }
    });

    document.getElementById('cd-copy-link').addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await copyMemberLink(memberName);
      } finally {
        button.disabled = false;
      }
    });
    document.getElementById('cd-reissue-link').addEventListener('click', event => reissueMemberLink(memberName, event.currentTarget));

    document.getElementById('cd-copy-handover').addEventListener('click', () => {
      copyTextSafe(handoverText);
      showToast('인수인계 요약이 복사되었어요');
    });

    const pasteBtn = document.getElementById('cd-paste-routines-btn');
    try {
      const copiedRaw = JSON.parse(localStorage.getItem('fit_copied_routines_v2') || '[]');
      if (Array.isArray(copiedRaw) && copiedRaw.length && pasteBtn) {
        pasteBtn.classList.remove('hidden');
        pasteBtn.textContent = `📥 붙여넣기 (${copiedRaw.length})`;
      }
    } catch {}

    hydrateDirectImages(memberName);
    bindPtScheduleEditor();

    document.getElementById('cd-copy-routines-btn').addEventListener('click', () => {
      if (!routines.length) {
        showToast('복사할 루틴 종목이 아직 없어요');
        return;
      }
      try {
        localStorage.setItem('fit_copied_routines_v2', JSON.stringify(routines));
        if (pasteBtn) {
          pasteBtn.classList.remove('hidden');
          pasteBtn.textContent = `📥 붙여넣기 (${routines.length})`;
        }
        showToast(`${routines.length}개 종목을 복사했어요! 다른 회원에서 붙여넣으세요`);
      } catch {
        showToast('루틴 복사에 실패했어요');
      }
    });

    if (pasteBtn) {
      pasteBtn.addEventListener('click', () => {
        replyMsg = document.getElementById('cd-reply-msg').value;
        dietMsg = document.getElementById('cd-diet-msg').value;
        try {
          const copiedRaw = JSON.parse(localStorage.getItem('fit_copied_routines_v2') || '[]');
          if (!Array.isArray(copiedRaw) || !copiedRaw.length) return;
          const cloned = copiedRaw.map((r, idx) => ({
            ...r,
            id: Date.now() + idx,
            completedSets: Array(Math.max(1, Number(r.sets) || (Array.isArray(r.setDetails) ? r.setDetails.length : 3))).fill(false)
          }));
          routines.push(...cloned);
          showToast(`복사한 ${cloned.length}개 종목을 붙여넣었어요!`);
          renderDetailBody();
        } catch {}
      });
    }

    document.getElementById('cd-load-prev-btn').addEventListener('click', async () => {
      replyMsg = document.getElementById('cd-reply-msg').value;
      dietMsg = document.getElementById('cd-diet-msg').value;
      let loaded = [];
      if (state.isLive && state.trainerPassword) {
        const prevDays = (Array.isArray(history.days) ? history.days : [])
          .filter(d => d < detailDate)
          .sort();
        const lastDay = prevDays[prevDays.length - 1];
        if (lastDay) {
          try {
            const prevRaw = await postRecords({ action: 'read', member: memberName, date: lastDay, password: state.trainerPassword });
            const prevDaily = unwrapDailyRecord(prevRaw);
            if (Array.isArray(prevDaily?.routines) && prevDaily.routines.length) {
              loaded = prevDaily.routines.map((r, idx) => ({
                ...r,
                id: Date.now() + idx,
                completedSets: Array(Math.max(1, Number(r.sets) || 3)).fill(false)
              }));
            }
          } catch {}
        }
      }
      if (!loaded.length) {
        const entries = Object.entries(prevMap);
        if (entries.length) {
          loaded = entries.map(([k, v], idx) => ({
            id: Date.now() + idx,
            routineType: 'pt',
            name: k,
            weight: String(v?.weight || ''),
            sets: String(v?.sets || '3'),
            reps: String(v?.reps || '12'),
            note: '',
            completedSets: Array(Math.max(1, Number(v?.sets) || 3)).fill(false)
          }));
        }
      }
      if (!loaded.length) {
        showToast('불러올 직전 수업 루틴 기록이 아직 없어요');
        return;
      }
      routines.splice(0, routines.length, ...loaded);
      showToast(`직전 수업 루틴 ${loaded.length}종목을 불러왔어요!`);
      renderDetailBody();
    });

    document.querySelectorAll('.cd-dp-btn').forEach(b => {
      b.addEventListener('click', () => {
        dietMsg = dietPresets[Number(b.dataset.dpidx)];
        document.getElementById('cd-diet-msg').value = dietMsg;
      });
    });

    document.querySelectorAll('.cd-type-btn').forEach(b => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.ti);
        replyMsg = document.getElementById('cd-reply-msg').value;
        dietMsg = document.getElementById('cd-diet-msg').value;
        routines[idx].routineType = routines[idx].routineType === 'homework' ? 'pt' : 'homework';
        renderDetailBody();
      });
    });

    const nameInput=document.getElementById('cd-new-name');
    exercisePicker=mountExerciseSuggestions(document.getElementById('cd-exercise-suggestions'),{input:nameInput,onChoose:name=>{
      nameInput.value=name;
      nameInput.dispatchEvent(new Event('input',{bubbles:true}));
    }});
    exercisePicker.setEntries(priorExercises,suggestionStatus);
    const previousButton=document.createElement('button');
    previousButton.type='button';previousButton.className='w-full rounded-xl bg-white p-2 text-xs font-bold text-[#1D4ED8]';previousButton.hidden=true;
    nameInput.parentElement.after(previousButton);
    const previous=()=>Object.entries(prevMap).find(([name])=>name.trim().toLowerCase()===nameInput.value.trim().toLowerCase())?.[1];
    nameInput.addEventListener('input',()=>{const p=previous();previousButton.hidden=!p;previousButton.disabled=!!p?.mixed;previousButton.textContent=p?(p.mixed?'직전 기록 · 세트별 중량/횟수는 추천 목록 참고':'직전 기록 불러오기 · '+(p.weight!==undefined&&p.weight!==''?p.weight+'kg':'중량 미기록')+' / '+(p.reps?p.reps+'회':'횟수 미기록')+' / '+(p.sets?p.sets+'세트':'세트 미기록')):'';});
    previousButton.addEventListener('click',()=>{const p=previous();if(!p||p.mixed)return;for(const k of ['weight','sets','reps'])if(p[k]!=null&&String(p[k]).trim()!=='')document.getElementById('cd-new-'+k).value=p[k];});
    document.getElementById('cd-add-routine-btn').addEventListener('click', () => {
      const name = document.getElementById('cd-new-name').value.trim();
      if (!name) { showToast('종목 이름을 입력해 주세요'); return; }
      replyMsg = document.getElementById('cd-reply-msg').value;
      dietMsg = document.getElementById('cd-diet-msg').value;
      const sets = Math.max(1, Number(document.getElementById('cd-new-sets').value) || 3);
      routines.push({
        id: Date.now(),
        routineType: document.getElementById('cd-new-type').value,
        name,
        weight: document.getElementById('cd-new-weight').value.trim(),
        sets: String(sets),
        reps: document.getElementById('cd-new-reps').value.trim() || '12',
        note: document.getElementById('cd-new-note').value.trim(),
        videoUrl: document.getElementById('cd-new-video')?.value.trim() || '',
        ...(pendingNewVideoId ? { videoId: pendingNewVideoId } : {}),
        completedSets: Array(sets).fill(false)
      });
      pendingNewVideoId = '';
      renderDetailBody();
    });

    document.querySelectorAll('.cd-note-inp').forEach(inp => {
      inp.addEventListener('input', e => {
        routines[Number(inp.dataset.ni)].note = e.target.value;
        persistRoutineDraft();
      });
    });

    document.querySelectorAll('.cd-vid-inp').forEach(inp => {
      inp.addEventListener('input', e => {
        routines[Number(inp.dataset.vi)].videoUrl = e.target.value.trim();
      });
    });

    document.querySelectorAll('.cd-vid-del').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ri = Number(btn.dataset.vdi);
        const target = routines[ri];
        if (!target) return;
        const oldVidId = String(target.videoId || '');
        delete target.videoId;
        target.videoUrl = '';
        if (oldVidId) videoPlayUrlCache.delete(oldVidId);
        replyMsg = document.getElementById('cd-reply-msg')?.value || '';
        dietMsg = document.getElementById('cd-diet-msg')?.value || '';
        renderDetailBody();
        showToast('영상을 삭제하고 저장 중입니다...');
        if (oldVidId.startsWith('direct:') && state.trainerPassword) {
          postRecords({ action: 'directVideoDelete', id: oldVidId, member: memberName, date: detailDate, password: state.trainerPassword }).catch(() => {});
        }
        const savedOk = await savePatchLive({ routines }, memberName, detailDate, baselineRoutineIds);
        if (savedOk) showToast('영상이 삭제되고 일지에 반영되었습니다 ✓');
      });
    });

    async function uploadCoachVideo(file, title) {
      clearTimeout(videoUploadStatusTimer);
      document.getElementById('video-upload-retry')?.classList.add('hidden');
      uploadsInProgress++;
      videoUploadInFlight = true;
      setVideoUploadStatus('운동 영상 준비 중', 0);
      try {
        return await uploadDirectVideoFile(file, memberName, '', title, (pct, loaded, total) => {
          setVideoUploadStatus('전송 중 · ' + videoSizeLabel(loaded) + ' / ' + videoSizeLabel(total), pct);
        }, { date: detailDate, onStage: setVideoUploadStatus });
      } catch (err) {
        showToast('영상 업로드 실패: ' + (err?.message || '다시 시도해 주세요'), 5000);
        return '';
      } finally {
        setVideoUploadStatus('', 0, false);
        videoUploadInFlight = false;
        uploadsInProgress--;
      }
    }

    const newVidFile = document.getElementById('cd-new-vid-file');
    newVidFile?.addEventListener('change', async () => {
      const file = newVidFile.files?.[0];
      newVidFile.value = '';
      if (!file) return;
      if (videoUploadInFlight) { showToast('올리고 있는 영상이 끝나면 다시 선택해 주세요'); return; }
      const lbl = document.getElementById('cd-new-vid-lbl');
      const title = document.getElementById('cd-new-name')?.value.trim() || '시범 영상';
      if (lbl) lbl.textContent = '📹 업로드 중…';
      const directId = await uploadCoachVideo(file, title);
      if (!directId) {
        if (lbl) lbl.textContent = pendingNewVideoId ? '📹 업로드됨 ✓' : '📹 영상 올리기';
        return;
      }
      pendingNewVideoId = directId;
      if (lbl) lbl.textContent = '📹 업로드됨 ✓';
      showToast('영상 업로드 완료! + 종목 추가 또는 저장을 눌러주세요 ✓');
      if (videoManagerOpen) loadVideoPage();
    });

    document.querySelectorAll('.cd-vid-file').forEach(inp => {
      inp.addEventListener('change', async () => {
        const file = inp.files?.[0];
        inp.value = '';
        const routine = routines[Number(inp.dataset.vfi)];
        if (!file || !routine) return;
        if (videoUploadInFlight) { showToast('올리고 있는 영상이 끝나면 다시 선택해 주세요'); return; }
        const directId = await uploadCoachVideo(file, routine.name || '');
        if (!directId || !routines.includes(routine)) return;
        routine.videoId = directId;
        routine.videoUrl = '';
        if (detailDateInput?.isConnected && document.getElementById('modal-backdrop').classList.contains('flex')) {
          replyMsg = document.getElementById('cd-reply-msg')?.value ?? replyMsg;
          dietMsg = document.getElementById('cd-diet-msg')?.value ?? dietMsg;
          renderDetailBody();
        }
        showToast('영상 업로드 완료! 저장 중...');
        uploadsInProgress++;
        try {
          const savedOk = await savePatchLive({ routines }, memberName, detailDate, baselineRoutineIds);
          if (savedOk) showToast('영상 업로드 및 수업일지 자동 저장 완료 ✓');
        } finally {
          uploadsInProgress--;
        }
      });
    });

    const videoManager = document.getElementById('cd-video-manager');
    const videoPanel = document.getElementById('cd-video-page');
    let videoRequest = 0;
    async function loadVideoPage() {
      const request = ++videoRequest;
      videoPanel.textContent = '영상을 불러오는 중…';
      try {
        const data = await postRecords({
          action: 'directVideoList', page: videoPage, member: memberName, date: detailDate,
          password: state.trainerPassword
        });
        if (!videoPanel.isConnected || request !== videoRequest) return;
        if (data?.status !== 'success' || !Array.isArray(data.videos)) throw Error('영상 조회 실패');
        const videos = data.videos;
        if (!videos.length && videoPage > 0) {
          videoPage--;
          await loadVideoPage();
          return;
        }
        videoPanel.innerHTML = videos.map((dv, index) => `
          <div class="rounded-xl bg-white p-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate text-[12px] font-bold text-[#111827]">${escapeHtml(dv.name || '운동 영상')}</p>
                ${dv.question ? `<p class="truncate text-[11px] text-[#64748B]">${escapeHtml(dv.question)}</p>` : ''}
              </div>
              <div class="flex shrink-0 gap-1">
                <button type="button" data-dvplay="${index}" class="rounded-lg bg-[#EFF6FF] px-2 py-2 text-[12px] font-bold text-[#1D4ED8]">재생</button>
                <button type="button" data-dvdel="${index}" class="rounded-lg bg-red-50 px-2 py-2 text-[12px] font-bold text-red-600">삭제</button>
              </div>
            </div>
            <div data-dvslot="${index}" class="hidden mt-2"></div>
          </div>`).join('') || '<p class="py-2 text-[12px] text-[#64748B]">이 날짜에 올라온 영상이 없어요.</p>';
        if (videoPage || data.hasNext) {
          videoPanel.insertAdjacentHTML('beforeend', `
            <div class="grid grid-cols-3 items-center gap-2 text-center text-[12px]">
              <button type="button" data-video-step="-1" ${videoPage ? '' : 'disabled'} class="rounded-lg border bg-white px-2 py-2 font-bold disabled:opacity-40">이전</button>
              <span>${videoPage + 1}페이지</span>
              <button type="button" data-video-step="1" ${data.hasNext ? '' : 'disabled'} class="rounded-lg border bg-white px-2 py-2 font-bold disabled:opacity-40">다음</button>
            </div>`);
          videoPanel.querySelectorAll('[data-video-step]').forEach(button => button.addEventListener('click', () => {
            videoPage += Number(button.dataset.videoStep);
            loadVideoPage();
          }));
        }
        videoPanel.querySelectorAll('[data-dvplay]').forEach(button => button.addEventListener('click', async () => {
          const index = Number(button.dataset.dvplay);
          const video = videos[index];
          const slot = videoPanel.querySelector(`[data-dvslot="${index}"]`);
          if (!slot.classList.contains('hidden')) {
            slot.classList.add('hidden');
            slot.replaceChildren();
            button.textContent = '재생';
            return;
          }
          slot.classList.remove('hidden');
          slot.textContent = '영상을 불러오는 중…';
          button.textContent = '닫기';
          try {
            const url = await resolvePlayableVideoUrl(video.id, { password: state.trainerPassword }, memberName, detailDate);
            if (slot.isConnected && videoManager.open && !slot.classList.contains('hidden')) {
              slot.innerHTML = buildVideoPlayerHtml(url);
            }
          } catch {
            slot.textContent = '영상을 불러오지 못했어요.';
          }
        }));
        videoPanel.querySelectorAll('[data-dvdel]').forEach(button => button.addEventListener('click', async () => {
          const video = videos[Number(button.dataset.dvdel)];
          if (!window.confirm(`'${video.name || '운동 영상'}' 영상을 삭제할까요?`)) return;
          button.disabled = true;
          try {
            const result = await postRecords({
              action: 'directVideoDelete', id: video.id, member: memberName,
              date: detailDate, password: state.trainerPassword
            });
            if (result?.status !== 'success') throw Error('삭제 실패');
            videoPlayUrlCache.delete(video.id);
            routines.forEach((routine, index) => {
              if (routine.videoId !== video.id) return;
              delete routine.videoId;
              if (!videoPanel.isConnected) return;
              const field = document.querySelector(`.cd-vid-inp[data-vi="${index}"]`);
              field.placeholder = '🎬 영상 링크 또는 오른쪽 버튼으로 사진첩 업로드';
              const label = document.querySelector(`.cd-vid-file[data-vfi="${index}"]`).closest('label');
              label.classList.remove('card-teal', 'text-white');
              label.classList.add('bg-[#EFF6FF]', 'text-[#1D4ED8]');
              label.querySelector('span').textContent = '📹 영상 올리기';
              if (!routine.videoUrl) document.querySelector(`.cd-vid-del[data-vdi="${index}"]`)?.remove();
            });
            if (pendingNewVideoId === video.id) {
              pendingNewVideoId = '';
              if (videoPanel.isConnected) document.getElementById('cd-new-vid-lbl').textContent = '📹 영상 올리기';
            }
            showToast('영상을 삭제했어요.');
            if (videoPanel.isConnected) await loadVideoPage();
          } catch {
            button.disabled = false;
            showToast('영상을 삭제하지 못했어요. 다시 시도해 주세요.');
          }
        }));
      } catch {
        if (!videoPanel.isConnected || request !== videoRequest) return;
        videoPanel.innerHTML = '<button type="button" class="py-2 text-[12px] font-bold text-[#1D4ED8]">영상 조회 실패 · 다시 시도</button>';
        videoPanel.querySelector('button').addEventListener('click', loadVideoPage);
      }
    }
    if (videoManager) {
      videoManager.addEventListener('toggle', () => {
        videoManagerOpen = videoManager.open;
        if (videoManagerOpen && !videoPanel.hasChildNodes()) loadVideoPage();
        if (!videoManagerOpen) videoPanel.querySelectorAll('video').forEach(video => video.pause());
      });
      if (videoManagerOpen) loadVideoPage();
    }

    document.querySelectorAll('.cd-del-btn').forEach(b => {
      b.addEventListener('click', () => {
        replyMsg = document.getElementById('cd-reply-msg').value;
        dietMsg = document.getElementById('cd-diet-msg').value;
        routines.splice(Number(b.dataset.di), 1);
        renderDetailBody();
      });
    });

    document.querySelectorAll('.cd-set-toggle').forEach(b => {
      b.addEventListener('click', () => {
        replyMsg = document.getElementById('cd-reply-msg').value;
        dietMsg = document.getElementById('cd-diet-msg').value;
        const idx = Number(b.dataset.si);
        expandedSets[idx] = !expandedSets[idx];
        renderDetailBody();
      });
    });

    document.querySelectorAll('.cd-sd-wt').forEach(inp => {
      inp.addEventListener('input', e => {
        const ri = Number(inp.dataset.ri);
        const si = Number(inp.dataset.si);
        routines[ri].setDetails[si].weight = e.target.value;
        const maxW = Math.max(...routines[ri].setDetails.map(x => Number(x.weight) || 0));
        routines[ri].weight = String(maxW || '');
      });
    });

    document.querySelectorAll('.cd-sd-rp').forEach(inp => {
      inp.addEventListener('input', e => {
        const ri = Number(inp.dataset.ri);
        const si = Number(inp.dataset.si);
        routines[ri].setDetails[si].reps = e.target.value;
        routines[ri].reps = String(routines[ri].setDetails[0]?.reps || '12');
      });
    });

    document.querySelectorAll('.cd-sd-del').forEach(b => {
      b.addEventListener('click', () => {
        replyMsg = document.getElementById('cd-reply-msg').value;
        dietMsg = document.getElementById('cd-diet-msg').value;
        const ri = Number(b.dataset.ri);
        const si = Number(b.dataset.si);
        routines[ri].setDetails.splice(si, 1);
        routines[ri].sets = String(routines[ri].setDetails.length);
        if (Array.isArray(routines[ri].completedSets)) routines[ri].completedSets.splice(si, 1);
        renderDetailBody();
      });
    });

    document.querySelectorAll('.cd-sd-add').forEach(b => {
      b.addEventListener('click', () => {
        replyMsg = document.getElementById('cd-reply-msg').value;
        dietMsg = document.getElementById('cd-diet-msg').value;
        const ri = Number(b.dataset.ri);
        const last = routines[ri].setDetails[routines[ri].setDetails.length - 1] || { weight: routines[ri].weight || '', reps: routines[ri].reps || '12' };
        routines[ri].setDetails.push({ weight: String(last.weight || ''), reps: String(last.reps || '12') });
        routines[ri].sets = String(routines[ri].setDetails.length);
        if (!Array.isArray(routines[ri].completedSets)) routines[ri].completedSets = [];
        routines[ri].completedSets.push(false);
        renderDetailBody();
      });
    });

    document.querySelectorAll('.cd-wt-btn').forEach(b => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.wi);
        const delta = Number(b.dataset.wd);
        replyMsg = document.getElementById('cd-reply-msg').value;
        dietMsg = document.getElementById('cd-diet-msg').value;
        const cur = Number(routines[idx].weight) || 0;
        const nextW = String(Math.max(0, cur + delta));
        routines[idx].weight = nextW;
        if (Array.isArray(routines[idx].setDetails)) {
          routines[idx].setDetails.forEach(sd => {
            sd.weight = String(Math.max(0, (Number(sd.weight) || 0) + delta));
          });
        }
        renderDetailBody();
      });
    });

    document.getElementById('cd-voice-btn').addEventListener('click', () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        const rec = new SR();
        rec.lang = 'ko-KR';
        showToast('말씀해 주세요... 🎙');
        rec.onresult = ev => {
          const spoken = ev.results?.[0]?.[0]?.transcript || '';
          if (spoken) {
            replyMsg = spoken;
            document.getElementById('cd-reply-msg').value = spoken;
            showToast('음성이 답글로 입력되었어요');
          }
        };
        rec.start();
      } else {
        replyMsg = `${memberName}님 오늘 ${routines[0]?.name || '루틴'} ${routines[0]?.weight || ''}kg 안정적으로 완료! 다음 회차도 화이팅입니다.`;
        document.getElementById('cd-reply-msg').value = replyMsg;
        showToast('음성 초안이 자동 입력되었어요');
      }
    });

    document.getElementById('cd-broadcast-all').addEventListener('click', async () => {
      const finalReply = document.getElementById('cd-reply-msg').value.trim();
      if (!finalReply) {
        showToast('전체 적용할 코치 한마디를 먼저 선택하거나 입력해 주세요');
        return;
      }
      if (detailDate === state.selectedDate) state.record.headerMessage = finalReply;
      const members = state.trainerOverview || [];
      closeModal();
      triggerConfetti();
      showToast(`전체 ${members.length || 1}명 회원님께 한마디를 통일 적용 중...`);
      renderAll();
      if (state.isLive && members.length) {
        await Promise.allSettled(
          members.map(m => savePatchLive({ headerMessage: finalReply }, m.name, detailDate))
        );
        showToast(`전체 ${members.length}명 회원님께 통일 적용 완료!`);
      } else {
        showToast('전체 회원 한마디 통일 적용 완료!');
      }
    });

    async function saveCoachDetailAndAdvance(goNext) {
      if (ptScheduleSaving) {
        showToast('PT 일정 저장이 끝난 뒤 일지를 저장해 주세요.');
        return;
      }
      const pendingNameEl = document.getElementById('cd-new-name');
      const pendingName = pendingNameEl ? pendingNameEl.value.trim() : '';
      if (pendingName) {
        const pSets = Math.max(1, Number(document.getElementById('cd-new-sets')?.value) || 3);
        const pWt = document.getElementById('cd-new-weight')?.value.trim() || '';
        const pRp = document.getElementById('cd-new-reps')?.value.trim() || '12';
        routines.push({
          id: Date.now(),
          routineType: document.getElementById('cd-new-type')?.value || 'pt',
          name: pendingName,
          weight: pWt,
          sets: String(pSets),
          reps: pRp,
          setDetails: Array.from({ length: pSets }, () => ({ weight: pWt, reps: pRp })),
          note: document.getElementById('cd-new-note')?.value.trim() || '',
          videoUrl: document.getElementById('cd-new-video')?.value.trim() || '',
          ...(pendingNewVideoId ? { videoId: pendingNewVideoId } : {}),
          completedSets: Array(pSets).fill(false)
        });
      }

      const finalReply = document.getElementById('cd-reply-msg').value.trim();
      const finalDiet = document.getElementById('cd-diet-msg').value.trim();
      const patch = {
        headerMessage: finalReply || daily.headerMessage || '',
        routines,
        feedback: {
          ...(daily.feedback || {}),
          ...(finalReply ? { workout: finalReply } : {}),
          ...(finalDiet ? { diet: finalDiet } : {}),
          time: nowTimeHHMM()
        }
      };

      const saveStatus = document.getElementById('cd-save-status');
      if(saveStatus)saveStatus.textContent='서버 저장 중…';
      const saveBtn = document.getElementById('cd-save-all');
      const nextBtn = document.getElementById('cd-save-next');
      if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '저장 중...'; }
      if (nextBtn) { nextBtn.disabled = true; nextBtn.textContent = '저장 중...'; }
      const ok = await savePatchLive(patch, memberName, detailDate, baselineRoutineIds);
      if (!ok) {
        if(saveStatus)saveStatus.textContent='저장 실패 · 다시 시도해 주세요';
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '이 회원만 저장하기'; }
        if (nextBtn) { nextBtn.disabled = false; nextBtn.textContent = '저장하고 다음 대기 회원 보기 →'; }
        return;
      }
      try {
        const savedFeedback = await postRecords({
          action: 'coachFeedbackSave',
          member: memberName, date: detailDate,
          password: state.trainerPassword,
          headerMessage: patch.headerMessage,
          workoutFeedback: patch.feedback.workout || '',
          dietFeedback: patch.feedback.diet || ''
        });
        if (savedFeedback?.status !== 'success')
          throw new Error(savedFeedback?.code || '피드백 서버 저장 실패');
      } catch (err) {
        if(saveStatus)saveStatus.textContent='피드백 저장 확인 실패 · 다시 시도해 주세요';
        // The Apps Script write may already have succeeded. Keep the
        // editor open for retry instead of displaying false success.
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = '다시 저장하기';
        }
        if (nextBtn) { nextBtn.disabled = false; nextBtn.textContent = '저장하고 다음 대기 회원 보기 →'; }
        showToast('피드백 서버 저장 확인 실패: ' + (err?.message || '다시 시도해 주세요'));
        return;
      }

      if(saveStatus)saveStatus.textContent='서버 저장 완료';
      // Alert only after both server writes succeed and a journal kind has added/edited rows.
      try{
        const kinds=changedJournalKinds(JSON.parse(initialRoutines||'[]'),routines);
        if(kinds.length)onJournalSaved?.(kinds);
      }catch{/* A local reminder must never turn a successful save into a failure. */}

      try{sessionStorage.removeItem(draftKey)}catch{}
      try{localStorage.removeItem(draftKey);localStorage.removeItem(routineDraftKey)}catch{}
      const ovTarget = state.trainerOverview.find(x => x.name === memberName);
      if (ovTarget && detailDate === state.selectedDate) {
        if (finalReply) ovTarget.pendingWorkout = false;
        ovTarget.pendingDiet = mealList.some(m=>!reviewed(m.key));
      }
      if (memberName === state.memberName && detailDate === state.selectedDate) {
        state.record = { ...state.record, ...patch };
        saveCachedMemberData(detailDate);
      }
      const nextMember = goNext ? (state.trainerOverview || []).find(m =>
        m.name !== memberName && (m.pendingWorkout || m.pendingDiet || Number(m.directPendingVideos || 0) > 0)) : null;
      closeModal();
      triggerConfetti();
      renderAll();
      if (nextMember) {
        showToast(`${memberName} 저장 완료 · 다음 회원을 여는 중`);
        openCoachDetailSheet(nextMember.name, detailDate, nextMember.pendingDiet?'diet':nextMember.pendingWorkout?'workout':'exercise');
      } else {
        showToast(goNext ? `${memberName} 저장 완료 · 다음 대기 회원 없음 ✓` : `${memberName} 회원님 루틴 · 피드백 저장 완료!`);
      }
    }
    document.getElementById('cd-save-all').addEventListener('click', () => saveCoachDetailAndAdvance(false));
    document.getElementById('cd-save-next').addEventListener('click', () => saveCoachDetailAndAdvance(true));
  }
  renderDetailBody();
  initialRoutines = JSON.stringify(routines);
  try{
    const saved=JSON.parse(localStorage.getItem(routineDraftKey)||'null');
    const recovered=restoreCoachRoutineDraft(saved,routines);
    if(saved&&Date.now()-saved.updated>7*86400000)localStorage.removeItem(routineDraftKey);
    if(recovered){
      const root=document.getElementById('cd-record-week')?.parentElement;
      const button=document.createElement('button');
      button.type='button';button.className='w-full rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800';
      button.textContent='작성 중이던 운동 일지 복원하기 (영상 제외)';
      root?.prepend(button);
      button.onclick=()=>{
        if(JSON.stringify(coachRoutineDraftFields(routines))!==routineDraftBaseline){showToast('현재 편집 내용이 있어 이전 일지 복원을 중단했어요.');return;}
        replyMsg=document.getElementById('cd-reply-msg')?.value||'';
        dietMsg=document.getElementById('cd-diet-msg')?.value||'';
        routines.splice(0,routines.length,...recovered);
        renderDetailBody();showToast('임시 일지를 복원했어요. 내용을 확인하고 저장해 주세요.');
      };
    }else if(saved&&Date.now()-saved.updated<=7*86400000){
      const root=document.getElementById('cd-record-week')?.parentElement;
      const notice=document.createElement('p');notice.className='text-xs text-amber-800';
      notice.textContent='서버 일지가 변경되어 이전 임시 일지를 자동 복원하지 않았어요.';
      root?.prepend(notice);
    }
  }catch{}
  if(exerciseSuggestionsRequest)Promise.resolve(exerciseSuggestionsRequest).then(result=>{
    suggestionStatus=result?.status==='success'&&result.scheduleAsOf===detailDate?'ready':'error';
    priorExercises=buildExerciseSuggestions(result,detailDate);
    exercisePicker?.setEntries(priorExercises,suggestionStatus);
  }).catch(()=>{suggestionStatus='error';exercisePicker?.setEntries([],suggestionStatus);});
  if (weekPtRequest) {
    weekPtRequest.then(schedule => {
      if (!ptScheduleEditor?.isConnected) return;
      Object.assign(initialPtDays, schedule);
      Object.assign(ptDaysState, structuredClone(schedule));
      ptScheduleLoading = false;
      ptScheduleEditor.outerHTML = renderPtScheduleEditor();
      bindPtScheduleEditor();
    });
  }
}