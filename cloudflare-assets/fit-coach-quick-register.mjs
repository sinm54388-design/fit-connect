const kstDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });

const datePattern = '오늘|어제|20\\d{2}[-./]\\d{1,2}[-./]\\d{1,2}|\\d{1,2}월\\s*\\d{1,2}일|\\d{1,2}/\\d{1,2}';
const dateAtStart = new RegExp('^(' + datePattern + ')(?=[\\s.,:：]|$)');
const compact = (value) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const escapePattern = (value) => value.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&');

function memberAtStart(text, names) {
  const candidates = names.flatMap((name) => {
    const normalized = compact(String(name));
    if (!normalized) return [];
    const pattern = Array.from(normalized, escapePattern).join('\\s*');
    const match = text.match(new RegExp('^' + pattern + '(?=[\\s,:：]|(?:\\s*회원(?:님)?|\\s*님)(?=[\\s,:：]|$)|$)', 'iu'));
    return match ? [{ name, prefix: match[0], length: normalized.length }] : [];
  }).sort((a, b) => b.length - a.length);
  if (candidates[0] && candidates[1]?.length === candidates[0].length) {
    throw new Error('이름이 같은 회원이 있어요. 회원 상세 화면에서 등록해 주세요.');
  }
  if (candidates.length) return candidates[0];
  if (names.length) throw new Error('첫 부분의 회원 이름만 확인해 주세요. 운동 기록은 그대로 두면 돼요.');
  const first = text.match(/^([^\s,:：]+?)(?:님)?(?=[\s,:：]|$)/u);
  return first ? { name: first[1].trim(), prefix: first[0] } : null;
}

const statToken = /맨몸|체중|(?:\d+(?:[.,]\d+)?)\s*(?:킬로그램|킬로|키로|kg|세트|셋트|셋|sets?|번|회|reps?)?/giu;
const statStart = /(?:맨몸|체중)(?=\s|\d)|\d+(?:[.,]\d+)?(?=\s*(?:kg|킬로|키로|회|번|reps?|세트|셋|sets?))|(?<=\s)\d+(?:[.,]\d+)?(?=\s|[×xX*\/]|$)/iu;

function parseSets(entry, name) {
  const fields = {};
  const bare = [];
  let guessed = 0;
  let offset = 0;
  for (const token of entry.matchAll(statToken)) {
    if (!/^[\s×xX*]+$|^$/.test(entry.slice(offset, token.index))) {
      throw new Error(name + '의 숫자를 확인해 주세요. 중량 · 횟수 · 세트 순서로 적으면 돼요.');
    }
    offset = token.index + token[0].length;
    const value = token[0].trim().toLowerCase();
    const number = Number(value.match(/^\d+(?:[.,]\d+)?/)?.[0].replace(',', '.'));
    let field;
    if (value === '맨몸' || value === '체중' || /(?:kg|킬로그램|킬로|키로)$/.test(value)) field = 'weight';
    else if (/(?:회|번|reps?)$/.test(value)) field = 'reps';
    else if (/(?:세트|셋트|셋|sets?)$/.test(value)) field = 'count';
    if (!field) bare.push({ number, at: token.index });
    else {
      if (Object.hasOwn(fields, field)) throw new Error(name + '의 세트가 여러 종류라면 /로 나눠 적어주세요.');
      fields[field] = { number: Number.isNaN(number) ? null : number, at: token.index };
    }
  }
  if (!/^[\s×xX*]*$/.test(entry.slice(offset))) throw new Error(name + '에 적은 운동 수치를 확인해 주세요.');
  const order = ['weight', 'reps', 'count'];
  for (const value of bare) {
    const next = order.find((field) => !Object.hasOwn(fields, field) &&
      order.every((other) => !fields[other] || (order.indexOf(other) < order.indexOf(field) ? fields[other].at < value.at : fields[other].at > value.at)));
    if (!next) throw new Error(name + '의 숫자를 중량 · 횟수 · 세트 순서로 적어주세요.');
    fields[next] = value;
    guessed++;
  }
  const weightMissing = !fields.weight;
  const weight = fields.weight?.number ?? null, reps = fields.reps?.number, count = fields.count?.number ?? 1;
  if ((weight !== null && (!Number.isFinite(weight) || weight < 0 || weight > 1200)) ||
      !Number.isInteger(reps) || reps < 1 || reps > 999 || !Number.isInteger(count) || count < 1 || count > 30) {
    throw new Error(name + '의 중량과 횟수를 확인해 주세요. 예: 15 15 4 또는 맨몸 12번 3셋');
  }
  return { sets: Array.from({ length: count }, () => ({ weight_kg: weight, reps, ...(weightMissing ? { weightMissing: true } : {}) })), guessed: guessed > 0 };
}

export function parseWorkout(text, now = new Date(), names = [], defaultDate = '') {
  text = text.normalize('NFKC').trim();
  if (!text) throw new Error('회원 이름과 운동 내용을 입력해 주세요.');
  const leading = text.match(dateAtStart);
  let body = leading ? text.slice(leading[0].length).replace(/^[\s.,:：]+/, '') : text;
  const head = memberAtStart(body, names);
  if (!head?.name || head.name.length > 50) throw new Error('회원 이름을 입력해 주세요.');
  body = body.slice(head.prefix.length).replace(/^\s*(?:회원(?:님)?|님)(?=\s|[,:：]|$)/u, '').replace(/^[\s,:：]+/, '');
  const trailing = body.match(dateAtStart);
  const rawDate = (leading || trailing)?.[1];
  if (trailing) body = body.slice(trailing[0].length).replace(/^[\s.,:：]+/, '');
  body = body.replace(/^(?:PT\s*)?수업(?:\s*[.,:：]\s*|\s+|$)/iu, '').trim();

  const today = kstDate.format(now);
  let date = defaultDate || today;
  if (rawDate === '오늘') date = today;
  if (rawDate === '어제') date = kstDate.format(new Date(now.getTime() - 86400000));
  else if (rawDate && rawDate !== '오늘') {
    const parts = rawDate.match(/\d+/g);
    date = (parts.length === 2 ? [today.slice(0, 4), ...parts] : parts).map((part) => part.padStart(2, '0')).join('-');
  }
  const day = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) throw new Error('수업 날짜를 확인해 주세요.');

  const clauses = body.split(/(?<!\d)[,，]|[,，](?!\d)|[;\n]+|\.(?=\s|$)|(?<=(?:세트|셋트|셋))\s+(?=[가-힣A-Za-z])/u).map((clause) => clause.trim()).filter(Boolean);
  const exercises = [];
  let videoExercise = '';
  let guessed = false;
  for (const clause of clauses) {
    if (/^영상(?:은|:|：|\s)/.test(clause)) {
      videoExercise = clause.replace(/^영상(?:은|:|：)?\s*/, '').trim();
      continue;
    }
    if (/^(?:올려|등록해|저장해)\s*(?:줘|주세요)?[.!]?$/u.test(clause)) continue;
    const first = clause.search(statStart);
    if (first < 1) throw new Error('‘' + clause.slice(0, 32) + '’에서 운동 이름과 수치를 찾지 못했어요.');
    const name = clause.slice(0, first).trim();
    if (!name || name.length > 100 || /[-+−]$/.test(name) || exercises.some((item) => compact(item.name) === compact(name))) {
      throw new Error('운동 이름과 세트를 확인해 주세요. 같은 종목의 세트는 /로 나눠 적을 수 있어요.');
    }
    const sets = clause.slice(first).split('/').flatMap((entry) => {
      const result = parseSets(entry, name);
      guessed ||= result.guessed;
      return result.sets;
    });
    if (sets.length > 30 || exercises.length >= 15) throw new Error('수업 한 건에 최대 15종목, 종목당 30세트를 적을 수 있어요.');
    exercises.push({ name, sets });
  }
  if (!exercises.length) throw new Error('등록할 운동을 한 종목 이상 입력해 주세요.');
  const matchingVideo = exercises.find(({ name }) => compact(name) === compact(videoExercise));
  return { member: head.name, date, exercises, videoExercise: matchingVideo?.name ?? videoExercise, guessed };
}

async function sessionIds(lesson) {
  const digest = async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  // Same IDs as the private quick-registration page for this exact lesson.
  const plan = lesson.exercises.map(({ name, sets }) => ({
    name, sets: sets.map(({ weight_kg, reps }) => ({ weight: weight_kg === null ? '' : String(weight_kg), reps: String(reps) })),
  }));
  const root = JSON.stringify([lesson.member, lesson.date, '', plan]);
  const ids = await Promise.all(plan.map(async (_, index) => {
    const bytes = await digest(root + ':routine:' + index);
    return bytes.slice(0, 6).reduce((value, byte) => value * 256 + byte, 0) + 100000000000000;
  }));
  const index = plan.findIndex(({ name }) => name === lesson.videoExercise);
  const video = (await digest(root + ':video:' + index)).slice(0, 16);
  video[6] = (video[6] & 15) | 64;
  video[8] = (video[8] & 63) | 128;
  const hex = Array.from(video, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const videoId = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  return { ids, plan, videoId, index };
}

function storedRoutines(record) {
  if (!record?.nativeDaily || (record.routines != null && !Array.isArray(record.routines))) {
    throw new Error('회원 일지 형식을 확인하지 못했어요.');
  }
  const routines = record.routines ?? [];
  if (routines.some((routine) => routine?.id == null)) {
    throw new Error('기존 일지 일부가 자동 추가와 호환되지 않아요. 회원 상세 화면에서 확인해 주세요.');
  }
  return routines;
}

export async function saveCoachSession(lesson, file, upload, api) {
  const { member, date } = lesson;
  const [{ ids, plan, videoId, index }, record] = await Promise.all([sessionIds(lesson), api.read(member, date)]);
  const before = storedRoutines(record);
  const known = new Map(before.map((routine) => [String(routine.id), routine]));
  const newItems = plan.flatMap(({ name, sets }, order) => known.has(String(ids[order])) ? [] : [{
    id: ids[order], routineType: 'pt', name, weight: sets[0].weight, reps: sets[0].reps,
    sets: String(sets.length), setDetails: sets, completedSets: sets.map(() => true), note: String(lesson.exercises[order].note || '').trim(), videoUrl: '',
  }]);
  let expectedVideo = '';
  if (file) {
    if (index < 0) throw new Error('영상이 연결될 운동을 선택해 주세요.');
    const id = ids[index];
    const existing = known.get(String(id));
    expectedVideo = existing?.videoId || 'direct:' + (upload.id || videoId);
    if (existing?.videoId && existing.videoId !== 'direct:' + videoId && existing.videoId !== 'direct:' + upload.id) {
      throw new Error('이 운동에는 이미 다른 영상이 연결돼 있어요. 회원 상세 화면에서 확인해 주세요.');
    }
    if (!existing?.videoId) {
      upload.id ||= videoId;
      upload.date = date;
      let attached;
      try {
        attached = await api.upload(file, member, plan[index].name, upload);
      } catch (error) {
        if (error?.code !== 'upload_conflict' && !String(error?.message).includes('upload_conflict')) throw error;
        // A previously deleted video or differently compressed retry can occupy the old ID.
        // Retry with a fresh UUID, without deleting or overwriting the old media.
        for (const key of ['r2Multipart','r2Completion','transferred','tusUrl','usePut']) delete upload[key];
        upload.id = crypto.randomUUID();
        attached = await api.upload(file, member, plan[index].name, upload);
      }
      expectedVideo = 'direct:' + upload.id;
      if (attached !== expectedVideo) throw new Error('영상 등록을 확인하지 못했어요. 다시 시도해 주세요.');
      const latest = storedRoutines(await api.read(member, date)).find((routine) => String(routine.id) === String(id));
      if (latest?.videoId && latest.videoId !== attached) throw new Error('이 운동에 다른 영상이 연결됐어요. 회원 상세 화면을 확인해 주세요.');
      const pending = newItems.findIndex((routine) => routine.id === id);
      const updated = { ...(latest ?? existing ?? newItems[pending]), videoId: attached };
      if (pending >= 0) newItems[pending] = updated;
      else newItems.push(updated);
    }
  }
  if (newItems.length) await api.write(member, date, newItems);
  const after = storedRoutines(await api.read(member, date));
  if (!ids.every((id) => after.some((routine) => String(routine.id) === String(id)))
      || (file && !after.some((routine) => String(routine.id) === String(ids[index]) && routine.videoId === expectedVideo))) {
    throw new Error('일지에서 등록 결과를 확인하지 못했어요. 같은 내용으로 다시 시도해 주세요.');
  }
  return { alreadySaved: newItems.length === 0 };
}

export function validateVideoTargets(lesson, entries) {
  if (entries.length > 4) throw new Error('영상은 한 번에 최대 4개까지 선택할 수 있어요.');
  const names = new Set(lesson.exercises.map(item => item.name));
  const used = new Set();
  for (const entry of entries) {
    if (!names.has(entry.exercise)) throw new Error('각 영상에 연결할 운동을 선택해 주세요.');
    if (used.has(entry.exercise)) throw new Error('영상마다 서로 다른 운동을 선택해 주세요. 종목당 영상 1개를 연결할 수 있어요.');
    used.add(entry.exercise);
  }
}

export async function saveCoachBatch(lesson, entries, api) {
  validateVideoTargets(lesson, entries);
  if (!entries.length) return saveCoachSession(lesson, null, {}, api);
  let alreadySaved = true;
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    try {
      entry.upload.onStage('등록 중', 0);
      const result = await saveCoachSession({ ...lesson, videoExercise: entry.exercise }, entry.file, entry.upload, api);
      alreadySaved &&= result.alreadySaved;
      entry.upload.onStage('연결 완료', 100);
    } catch (error) {
      throw Object.assign(new Error('영상 ' + (index + 1) + '/' + entries.length + ': ' + error.message), { status: error.status, cause: error });
    }
  }
  const record = storedRoutines(await api.read(lesson.member, lesson.date));
  for (const entry of entries) {
    const { ids, index, videoId } = await sessionIds({ ...lesson, videoExercise: entry.exercise });
    const routine = record.find(item => String(item.id) === String(ids[index]));
    if (!routine || routine.videoId !== 'direct:' + (entry.upload.id || videoId)) throw new Error('전체 영상 연결을 확인하지 못했어요. 같은 내용으로 다시 시도해 주세요.');
  }
  return { alreadySaved };
}

export async function prepareQuickVideo(file, api, controller, onProgress, onReady) {
  let timer;
  let finished = false;
  try {
    const fallback = new Promise(resolve => {
      timer = setTimeout(() => {
        resolve({ file, optimization: 'deadline' });
        controller.abort();
      }, file.size <= 50_000_000 ? 3000 : 10000);
    });
    const job = Promise.resolve().then(() => api.prepare(file, controller.signal, (stage, percent) => {
      if (!finished && !controller.signal.aborted) onProgress(stage, percent);
    })).catch(() => ({ file, optimization: 'error' }));
    const result = await Promise.race([job, fallback]);
    finished = true;
    if (!controller.signal.aborted || result.optimization === 'deadline') onReady(result);
    return result;
  } finally {
    finished = true;
    clearTimeout(timer);
  }
}

export function quickWorkoutText(text, selectedMember) {
  const value = text.trim();
  return selectedMember ? selectedMember + ' ' + value : value;
}

export function quickExerciseLine(name, kg, reps, count) {
  name = name.trim();
  if (!name || /[\n\r;,]/.test(name)) throw new Error('운동 이름을 확인해 주세요.');
  if (kg && (!Number.isFinite(Number(kg)) || Number(kg) < 0 || Number(kg) > 1200)) throw new Error('중량을 확인해 주세요.');
  if (!Number.isInteger(Number(reps)) || Number(reps) < 1 || Number(reps) > 100 || !Number.isInteger(Number(count)) || Number(count) < 1 || Number(count) > 30) throw new Error('횟수와 세트를 확인해 주세요.');
  return name + (kg ? ' ' + Number(kg) + 'kg' : '') + ' ' + reps + '회 ' + count + '세트';
}

export function appendQuickVideos(entries, files, validVideo) {
  if (!files.length) return entries;
  if (entries.length + files.length > 4) throw new Error('영상은 최대 4개까지 첨부할 수 있어요.');
  if (files.some(file => !file.size || file.size > 100_000_000 || !validVideo(file))) throw new Error('각 영상은 100MB 이하 MP4, MOV, WebM만 첨부해 주세요.');
  return [...entries, ...files.map(file => ({ file, exercise: '', upload: null }))];
}

// Only small JPEG thumbnails of local, newly-selected videos are sent, not the
// full clip, filename, audio track, member name or IDs. The user initiates it.
export async function videoVisionStrip(file) {
  const video=document.createElement('video');
  const objectUrl=URL.createObjectURL(file);
  video.muted=true;video.playsInline=true;video.preload='auto';
  const waitFor=(event,ready)=>new Promise((resolve,reject)=>{
    let timer;
    const cleanup=()=>{clearTimeout(timer);video.removeEventListener(event,done);video.removeEventListener('error',fail);};
    const done=()=>{cleanup();resolve();};
    const fail=()=>{cleanup();reject(new Error('영상 프레임을 읽지 못했어요.'));};
    timer=setTimeout(fail,6000);video.addEventListener(event,done,{once:true});video.addEventListener('error',fail,{once:true});
    if(ready?.())done();
  });
  try{
    const loaded=waitFor('loadedmetadata');video.src=objectUrl;await loaded;
    if(!Number.isFinite(video.duration)||video.duration<=0||!video.videoWidth||!video.videoHeight)throw Error('영상 정보를 읽지 못했어요.');
    const canvas=document.createElement('canvas');canvas.width=576;canvas.height=192;
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('프레임 추출을 지원하지 않는 기기예요.');
    ctx.fillStyle='#101010';ctx.fillRect(0,0,576,192);
    for(const [i,fraction] of [0.2,0.5,0.8].entries()){
      const target=Math.min(video.duration-0.01,video.duration*fraction);
      if(Math.abs(video.currentTime-target)>0.001){const seek=waitFor('seeked');video.currentTime=Math.max(0,target);await seek;}
      await waitFor('loadeddata',()=>video.readyState>=2);
      const scale=Math.min(192/video.videoWidth,192/video.videoHeight),w=video.videoWidth*scale,h=video.videoHeight*scale;
      ctx.drawImage(video,i*192+(192-w)/2,(192-h)/2,w,h);
    }
    const image=canvas.toDataURL('image/jpeg',0.65);
    if(!image.startsWith('data:image/jpeg;base64,')||image.length>115000)throw Error('프레임 크기가 너무 커요.');
    return image;
  }finally{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(objectUrl);}
}

export function approvedVisionSuggestion(suggestion,choices,used){
  return typeof suggestion==='string'&&choices.includes(suggestion)&&!used.has(suggestion)?suggestion:'';
}

function option(label, value) { return new Option(label, value); }

export function openCoachQuickRegistration(api) {
  const session = api.sessionDraft || {};
  if (session.busy) return;
  const restored = session.value;
  api.open('수업 중 빠른 기록', `
    <form id="coach-quick-form" class="space-y-3 text-[#111827]">
      <label class="block text-[13px] font-bold">회원 선택
        <select id="coach-quick-member" class="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white p-2 text-[16px]"><option value="">직접 입력 / 회원 목록 불러오는 중</option></select>
      </label>
      <label class="block text-[13px] font-bold">수업 날짜 <input id="coach-quick-date" type="date" required class="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white p-2 text-[16px]"></label>
      <div id="coach-quick-composer" class="space-y-2 rounded-xl border border-[#E2E8F0] p-3">
        <label class="block text-[13px] font-bold">운동
          <select id="coach-quick-exercise" class="mt-1 w-full rounded-lg border border-[#E2E8F0] p-2 text-[16px]"><option value="">운동 선택</option>${['스쿼트','레그프레스','벤치프레스','랫풀다운','시티드로우','숄더프레스','데드리프트','푸시업','레그컬','레그익스텐션','덤벨프레스','사이드레터럴레이즈'].map(name => '<option value="' + name + '">' + name + '</option>').join('')}<option value="__custom">직접 입력</option></select>
          <input id="coach-quick-custom" placeholder="운동 이름 입력" class="hidden mt-1 w-full rounded-lg border border-[#E2E8F0] p-2 text-[16px]">
        </label>
      <div class="flex items-center justify-between text-[13px] font-bold">운동 영상 <span id="coach-quick-video-count" class="font-medium text-[#475569]">0 / 4개</span></div>
      <div class="grid grid-cols-2 gap-2">
        <button id="coach-quick-camera-button" type="button" class="tap-scale hero-navy rounded-xl py-3 text-[14px] font-extrabold text-white">바로 촬영하기</button>
        <button id="coach-quick-album-button" type="button" class="tap-scale rounded-xl border border-[#E2E8F0] bg-white py-3 text-[14px] font-bold">앨범에서 선택</button>
      </div>
        <div class="grid grid-cols-3 gap-2">
          <label class="text-[12px] font-bold">중량(kg)<input id="coach-quick-weight" type="number" min="0" max="1200" step="any" inputmode="decimal" placeholder="선택" class="mt-1 w-full rounded-lg border border-[#E2E8F0] p-2 text-[16px]"></label>
          <label class="text-[12px] font-bold">횟수<select id="coach-quick-reps" class="mt-1 w-full rounded-lg border border-[#E2E8F0] p-2 text-[16px]">${Array.from({length:100},(_,i)=>'<option value="'+(i+1)+'"'+(i===11?' selected':'')+'>'+(i+1)+'회</option>').join('')}</select></label>
          <label class="text-[12px] font-bold">세트<select id="coach-quick-count" class="mt-1 w-full rounded-lg border border-[#E2E8F0] p-2 text-[16px]">${Array.from({length:30},(_,i)=>'<option value="'+(i+1)+'"'+(i===2?' selected':'')+'>'+(i+1)+'세트</option>').join('')}</select></label>
        </div>
        <div class="grid grid-cols-3 gap-2">
          ${[['weight','중량'],['reps','횟수'],['count','세트']].map(([key,name]) => '<div class="grid grid-cols-2 gap-1"><button type="button" id="coach-quick-'+key+'-minus" aria-label="'+name+' 줄이기" class="rounded-lg bg-[#F1F5F9] py-3 text-[18px] font-bold">−</button><button type="button" id="coach-quick-'+key+'-plus" aria-label="'+name+' 늘리기" class="rounded-lg bg-[#F1F5F9] py-3 text-[18px] font-bold">+</button></div>').join('')}
        </div>
        <button id="coach-quick-previous" type="button" class="w-full rounded-lg border border-[#E2E8F0] py-2 text-[13px] font-bold">최근 운동 수치 불러오기</button>
        <button id="coach-quick-add" type="button" class="w-full rounded-lg bg-[#F1F5F9] py-2 text-[13px] font-bold">＋ 운동 기록 후 다음 운동</button>
      </div>
      <label for="coach-quick-text" class="block text-[13px] font-bold">추가한 운동 · 직접 수정 가능</label>
      <textarea id="coach-quick-text" rows="2" maxlength="3500"
        class="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-[16px]"
        placeholder="예: 벤치프레스 40kg 12회 3세트, 랫풀다운 35kg 15회 4세트"></textarea>
      <p class="text-[11px] text-[#475569]">중량을 비워두면 미입력으로 저장됩니다. 키보드 마이크로 음성 받아쓰거나 문장으로 입력할 수 있어요.</p>
      <input id="coach-quick-camera" type="file" accept="video/*" capture="environment" class="hidden" aria-label="영상 촬영">
      <input id="coach-quick-video" type="file" multiple accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" class="hidden" aria-label="앨범에서 영상 선택">
      <p id="coach-quick-attachment" aria-live="polite" class="hidden rounded-xl border border-[#DCE5EE] bg-[#F8FAFC] p-3 text-[13px]"></p>
      <div id="coach-quick-target-label" class="hidden space-y-2"></div>
      <div id="coach-quick-vision-panel" class="hidden space-y-2 rounded-xl border border-[#E2E8F0] p-3">
        <label class="flex gap-2 text-[12px] text-[#475569]"><input id="coach-quick-vision-consent" type="checkbox">회원 동의를 받은 영상의 작은 프레임 3장을 Cloudflare AI로 분석하는 것을 확인했습니다. 원본 영상과 이름은 보내지 않습니다.</label>
        <button id="coach-quick-vision" type="button" class="w-full rounded-xl bg-[#EFF6FF] p-3 text-[13px] font-bold text-[#1D4ED8]" disabled>AI가 영상별 운동 종목 추천</button>
        <p id="coach-quick-vision-result" role="status" class="text-[11px] text-[#475569]">AI 추천은 확인용이며 일지는 자동 등록되지 않습니다.</p>
      </div>
      <button id="coach-quick-review" type="submit" class="tap-scale hero-navy w-full rounded-xl py-3 text-[14px] font-extrabold text-white">수업 종료 · 등록 내용 확인</button>
      <div id="coach-quick-summary" class="hidden space-y-2 rounded-xl bg-[#EFF6FF] p-3 text-[14px]"></div>
      <button id="coach-quick-save" type="button" class="hidden tap-scale hero-navy w-full rounded-xl py-3 text-[14px] font-extrabold text-white">일지에 등록</button>
      <div class="flex items-center justify-between gap-2">
        <p class="text-[11px] text-[#475569]">같은 코치 화면에서 나갔다 돌아와도 임시 기록 유지 · 새로고침 전에 등록하세요.</p>
        <button id="coach-quick-discard" type="button" class="shrink-0 rounded-lg border border-[#E2E8F0] px-2 py-2 text-[12px] font-bold">초기화</button>
      </div>
      <p id="coach-quick-status" role="status" class="text-[13px] text-[#475569]"></p>
    </form>
  `);
  const form = document.getElementById('coach-quick-form');
  const find = (name) => form.querySelector('#coach-quick-' + name);
  const input = find('text'), fileInput = find('video'), label = find('target-label');
  const cameraInput = find('camera'), cameraButton = find('camera-button'), albumButton = find('album-button'), videoCount = find('video-count');
  const dateInput = find('date'), memberInput = find('member');
  const visionPanel=find('vision-panel'),visionConsent=find('vision-consent'),visionButton=find('vision'),visionResult=find('vision-result');

  dateInput.value = restored?.date || api.selectedDate || kstDate.format(new Date());
  const review = find('review'), summary = find('summary'), save = find('save'), status = find('status');
  const setStatus = (value) => { status.textContent = value; };
  const attachment = find('attachment');
  function showAttachment(message) {
    attachment.textContent = message;
    attachment.classList.toggle('hidden', !message);
  }
  const describeFile = (file) => file.name + ' · ' + (file.size / 1_000_000).toFixed(1) + 'MB';
  const announceError = (error) => {
    setStatus(error?.status === 403 ? '코치 로그인이 만료됐어요. FIT-CONNECT에서 다시 로그인해 주세요.' : (error.message || '잠시 후 다시 시도해 주세요.') + ' · 등록 실패. 첨부를 유지했으니 다시 시도해 주세요.');
  };
  let draft, memberList, videoEntries = restored?.videos || [], busy = false;
  let boundMember=restored?.member || '';
  const workoutText = () => quickWorkoutText(input.value, memberInput.value);
  const loadMembers = async () => {
    const result = await api.members(dateInput.value);
    if (!Array.isArray(result?.members) || !Array.isArray(result?.nativeMembers)) throw new Error('회원 목록을 확인하지 못했어요.');
    const selected = memberInput.value || boundMember;
    memberInput.replaceChildren(option('직접 입력', ''), ...result.nativeMembers.slice().sort((a,b) => a.localeCompare(b,'ko')).map(name => option(name,name)));
    memberInput.value = selected;
    if (selected && memberInput.value !== selected) setStatus('임시 기록의 회원을 확인하지 못했어요. 등록 전 회원을 다시 확인해 주세요.');
    memberList = result;
    updateTarget();
    return result;
  };
  const initialMembers = loadMembers().catch(() => null);
  const exercise = find('exercise'), custom = find('custom'), weight = find('weight'), reps = find('reps'), count = find('count'), add = find('add');
  const previous = find('previous'), discard = find('discard');
  const adjustments = [['weight',weight,2.5,0,1200],['reps',reps,1,1,100],['count',count,1,1,30]];
  const stepButtons = [];
  const currentName = () => (exercise.value === '__custom' ? custom.value : exercise.value).trim();
  let revision = 0;
  let cueDraft=restored?.cueDraft || null;
  function remember() {
    revision++;
    session.value = {
      member: boundMember,
      date: dateInput.value, text: input.value, exercise: exercise.value, custom: custom.value,
      weight: weight.value, reps: reps.value, count: count.value, videos: videoEntries, cueDraft
    };
  }
  if (restored) {
    input.value=restored.text; exercise.value=restored.exercise; custom.value=restored.custom;
    weight.value=restored.weight; reps.value=restored.reps; count.value=restored.count;
    custom.classList.toggle('hidden',exercise.value !== '__custom');
  }
  for (const [key,control,step,min,max] of adjustments) {
    for (const [suffix,direction] of [['minus',-1],['plus',1]]) {
      const button=find(key+'-'+suffix);
      stepButtons.push(button);
      button.addEventListener('click',()=>{
        if (busy) return;
        const value=Number(control.value);
        const base=Number.isFinite(value)?value:min;
        control.value=String(Math.min(max,Math.max(min,Math.round((base+step*direction)*1000)/1000)));
        clearReview(); remember();
      });
    }
  }
  previous.addEventListener('click',async()=>{
    if (busy || !api.history) return;
    const member=memberInput.value, date=dateInput.value, name=currentName();
    if (!member || !name) { setStatus('회원과 운동을 먼저 선택해 주세요.'); return; }
    const at=revision;
    setStatus('최근 운동 기록을 확인하고 있어요.');
    try {
      const history=await api.history(member,date);
      if (revision!==at || !form.isConnected || busy || memberInput.value!==member || dateInput.value!==date || currentName()!==name) return;
      const hint=history?.status==='success' ? history.previous?.[name.toLowerCase()] : null;
      if (!hint || !/^\d{4}-\d{2}-\d{2}$/.test(hint.date) || hint.date>=date) {setStatus('이전 운동 기록이 없어요.');return;}
      const w=String(hint.weight ?? '').trim(), r=String(hint.reps ?? '').trim();
      if (w && /^\d+(?:\.\d+)?$/.test(w) && Number(w)<=1200) weight.value=w;
      if (/^\d+$/.test(r) && Number(r)>=1 && Number(r)<=100) reps.value=String(Number(r));
      clearReview();remember();setStatus(hint.date+' 최근 운동 기록을 참고했어요. 오늘 수치를 확인해 주세요.');
    } catch { if(revision===at && form.isConnected) setStatus('이전 기록을 불러오지 못했어요. 직접 입력해 주세요.'); }
  });
  function resetDraft(){
    for(const entry of videoEntries)entry.preparation?.controller.abort();
    videoEntries=[];cueDraft=null;input.value='';exercise.value='';custom.value='';weight.value='';
    reps.value='12';count.value='3';custom.classList.add('hidden');resetVisionReview();
    clearReview();showAttachment('');updateTarget();boundMember=memberInput.value;session.value=null;revision++;
  }
  discard.addEventListener('click',()=>{
    if(busy || !confirm('아직 등록하지 않은 운동과 영상 첨부를 초기화할까요?'))return;
    resetDraft();
  });
  function addExercise() {
    const name = (exercise.value === '__custom' ? custom.value : exercise.value).trim();
    if (!name) { if (exercise.value === '__custom') throw new Error('운동 이름을 입력해 주세요.'); return false; }
    const kg = weight.value.trim();
    if (!weight.validity.valid || (kg && (!Number.isFinite(Number(kg)) || Number(kg) < 0 || Number(kg) > 1200))) throw new Error('중량을 확인해 주세요.');
    const line = quickExerciseLine(name, kg, reps.value, count.value);
    if (input.value.trimEnd().length + line.length + 1 > 3500) throw new Error('운동 기록이 너무 길어요.');
    input.value = [input.value.trimEnd(), line].filter(Boolean).join('\n');
    exercise.value = '';
    custom.value = '';
    custom.classList.add('hidden');
    weight.value = '';
    input.dispatchEvent(new Event('input'));
    return true;
  }
  add.addEventListener('click', () => {
    if (busy) return;
    try { if (!addExercise()) setStatus('운동 이름을 먼저 선택해 주세요.'); }
    catch (error) { setStatus(error.message); }
  });
  exercise.addEventListener('change', () => { custom.classList.toggle('hidden', exercise.value !== '__custom'); clearReview(); updateTarget(); remember(); });
  [custom, weight, reps, count].forEach(control => control.addEventListener('input', () => { clearReview(); if(control===custom)updateTarget(); remember(); }));
  memberInput.addEventListener('change', () => {
    const old=boundMember;
    if(old && old!==memberInput.value && (input.value.trim() || currentName() || videoEntries.length)){
      if(!confirm('회원 변경 시 기존 임시 운동·영상 기록을 비울까요?')){memberInput.value=old;return;}
      resetDraft();
    }
    boundMember=memberInput.value;
    clearReview();updateTarget();remember();
  });
  function lock(locked) {
    busy = locked; session.busy = locked;
    [input, memberInput, dateInput, fileInput, cameraInput, ...label.querySelectorAll('select,button'), ...summary.querySelectorAll('textarea'), review, save, exercise, custom, weight, reps, count, add, previous, discard, ...stepButtons].forEach((control) => { control.disabled = locked; });
    updateVideoControls();
  }
  function clearReview() {
    draft = null;
    summary.classList.add('hidden');
    save.classList.add('hidden');
    setStatus('');
  }
  function resetVisionReview() {
    visionConsent.checked = false;
    visionResult.textContent = 'AI 추천은 확인용이며 일지는 자동 등록되지 않습니다.';
  }
  function updateVideoControls() {
    videoCount.textContent = videoEntries.length + ' / 4개';
    cameraButton.disabled = albumButton.disabled = busy || videoEntries.length >= 4;
    cameraButton.style.opacity = albumButton.style.opacity = cameraButton.disabled ? '0.5' : '1';
    visionPanel.classList.toggle('hidden',!api.suggestExercise||!videoEntries.length);
    visionConsent.disabled=busy;
    visionButton.disabled=busy||!visionConsent.checked||!videoEntries.length;
  }
  function updateTarget() {
    updateVideoControls();
    label.classList.toggle('hidden', !videoEntries.length);
    let parsed;
    try { parsed = parseWorkout(workoutText(), new Date(), memberList?.members, dateInput.value); } catch {}
    const names = parsed?.exercises.map(item => item.name) ?? [];
    const pendingName=currentName();
    const linkNames=pendingName && !names.includes(pendingName) ? [...names,pendingName] : names;
    label.replaceChildren(...videoEntries.map((entry, index) => {
      const row = document.createElement('div');
      row.className = 'block rounded-lg border border-[#E2E8F0] p-2 text-[12px] font-bold';
      const title = document.createElement('p');
      title.textContent = (index + 1) + '. ' + describeFile(entry.file);
      const select = document.createElement('select');
      select.className = 'mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white p-2 text-[16px]';
      select.setAttribute('aria-label', '영상 ' + (index + 1) + ' 연결 운동');
      select.replaceChildren(option('연결할 운동 선택', ''), ...linkNames.map(name => option(name, name)));
      if (!entry.exercise && names.length === 1 && videoEntries.length === 1) entry.exercise = names[0];
      if (!entry.exercise && parsed?.videoExercise && videoEntries.length === 1 && names.includes(parsed.videoExercise)) entry.exercise = parsed.videoExercise;
      select.value = linkNames.includes(entry.exercise) ? entry.exercise : '';
      select.disabled = busy;
      select.addEventListener('change', () => { entry.exercise = select.value; clearReview(); remember(); });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'rounded-lg px-2 py-1 text-[13px] text-[#475569]';
      remove.textContent = '삭제';
      remove.setAttribute('aria-label', '영상 ' + (index + 1) + ' 삭제');
      remove.disabled = busy;
      remove.addEventListener('click', () => {
        if (busy) return;
        entry.preparation?.controller.abort();
        videoEntries = videoEntries.filter(item => item !== entry);
        resetVisionReview();
        clearReview();
        showAttachment(videoEntries.length ? videoEntries.length + '개 첨부 완료' : '');
        updateTarget();
        remember();
        prepareFirst();
      });
      const header = document.createElement('div');
      header.className = 'flex items-center justify-between gap-2';
      header.append(title, remove);
      row.append(header, select);
      return row;
    }));
  }
  visionConsent.addEventListener('change',updateVideoControls);
  visionButton.addEventListener('click',async()=>{
    if(busy||!visionConsent.checked||!api.suggestExercise)return;
    let lesson;
    try{lesson=parseWorkout(workoutText(),new Date(),memberList?.members,dateInput.value);}
    catch(error){visionResult.textContent=error.message;return;}
    const choices=[...new Set(lesson.exercises.map(x=>x.name))];
    if(choices.length<2){visionResult.textContent='운동이 한 종목이면 자동 연결되므로 AI 분석이 필요 없어요.';return;}
    clearReview();lock(true);
    let matched=0,unmatched=0,failed=0;
    try{
      for(const [i,entry] of videoEntries.entries()){
        if(entry.exercise)continue; // Never overwrite manual choices or duplicate targets.
        if(!form.isConnected)break;
        visionResult.textContent='영상 '+(i+1)+'/'+videoEntries.length+' 분석 중…';
        try{
          const image=await videoVisionStrip(entry.file);
          if(!form.isConnected)break;
          const response=await api.suggestExercise(image,choices,dateInput.value);
          if(!form.isConnected)break;
          if(response?.status!=='success'){failed++;continue;}
          const used=new Set(videoEntries.filter(x=>x!==entry).map(x=>x.exercise).filter(Boolean));
          const suggestion=approvedVisionSuggestion(response?.suggestion,choices,used);
          if(suggestion){entry.exercise=suggestion;matched++;}else unmatched++;
        }catch{failed++;}
      }
      visionResult.textContent='AI 추천 '+matched+'개 · 미확인 '+unmatched+'개'+(failed?' · 분석 오류 '+failed+'개. 오류 영상은 다시 시도하거나 직접 연결해 주세요.':'. 운동 연결을 확인한 뒤 등록해 주세요.');
      updateTarget();
    }finally{visionConsent.checked=false;lock(false);}
  });
  input.addEventListener('input', () => { clearReview(); updateTarget(); remember(); });
  dateInput.addEventListener('change', () => { clearReview(); updateTarget(); remember(); });
  function prepareFirst() {
    const first = videoEntries[0];
    if (!first || first.preparation || !api.prepare) return;
    const controller = new AbortController();
    const preparation = { controller };
    first.preparation = preparation;
    preparation.promise = prepareQuickVideo(first.file, api, controller, (stage, percent) => {
      if (videoEntries[0] === first && !busy) showAttachment(videoEntries.length + '개 첨부 · 첫 영상 ' + stage + (Number.isFinite(percent) ? ' ' + percent + '%' : ''));
      if (busy && videoEntries[0] === first) first.upload?.onStage(stage, percent);
    }, result => {
      if (videoEntries[0] !== first) return;
      const compressed = result.file.size < first.file.size;
      showAttachment(videoEntries.length + '개 첨부 완료 · ' + (compressed ? '첫 영상 압축 완료' : '원본 전송 준비 완료') + ' · 등록 내용 확인 후 전송');
    });
  }
  function attachFiles(source) {
    const files = Array.from(source.files || []);
    source.value = '';
    if (busy || !files.length) return;
    try {
      const offset=videoEntries.length;
      videoEntries = appendQuickVideos(videoEntries, files, api.validVideo);
      // A single clip captured from the current exercise belongs to that explicitly selected exercise.
      const target=currentName();
      if(source===cameraInput && files.length===1 && target && !videoEntries.slice(0,offset).some(entry=>entry.exercise===target)){
        videoEntries[offset].exercise=target;
      }
      resetVisionReview();
      clearReview();
      showAttachment(videoEntries.length + '개 첨부 완료 · 운동 연결을 확인해 주세요.');
      updateTarget();
      remember();
      prepareFirst();
    } catch (error) {
      setStatus(error.message + ' 기존 첨부는 유지했어요.');
    }
  }
  cameraButton.addEventListener('click', () => { if (!cameraButton.disabled) cameraInput.click(); });
  albumButton.addEventListener('click', () => { if (!albumButton.disabled) fileInput.click(); });
  cameraInput.addEventListener('change', () => attachFiles(cameraInput));
  fileInput.addEventListener('change', () => attachFiles(fileInput));
  updateTarget();
  if(videoEntries.length){showAttachment(videoEntries.length+'개 임시 첨부 복원');prepareFirst();}
  function renderReview(lesson, entries) {
    const details = [lesson.member + ' · ' + lesson.date];
    if (lesson.guessed) details.push('단위가 없는 숫자는 중량(kg) · 횟수 · 세트 순서로 읽었어요.');
    for (const { name, sets } of lesson.exercises) {
      const descriptions = sets.map(({ weight_kg, reps, weightMissing }) => (weightMissing ? '중량 미입력' : weight_kg === null ? '맨몸' : weight_kg + 'kg') + ' ' + reps + '회');
      details.push(name + ' · ' + (descriptions.every((item) => item === descriptions[0])
        ? descriptions[0] + ' × ' + sets.length + '세트' : descriptions.join(' / ')));
    }
    for (const entry of entries) details.push('영상 · ' + entry.exercise + ' · ' + describeFile(entry.file));
    summary.replaceChildren(...details.map((line) => {
      const item = document.createElement('p');
      item.textContent = line;
      return item;
    }));
    const cueKey=JSON.stringify([lesson.member,lesson.date,lesson.exercises.map(({name,sets})=>({name,sets}))]);
    if(cueDraft?.key!==cueKey)cueDraft={key:cueKey,notes:{}};
    for (const exercise of lesson.exercises) {
      const field = document.createElement('label');
      field.className = 'block text-[13px] font-bold';
      field.textContent = exercise.name + ' · 코치 핵심 큐잉 (선택)';
      const cue = document.createElement('textarea');
      cue.rows = 2;
      cue.maxLength = 1000;
      cue.className = 'mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white p-2 text-[16px]';
      cue.placeholder = '자세, 호흡, 힘 전달 포인트';
      cue.value = Object.hasOwn(cueDraft.notes,exercise.name) ? cueDraft.notes[exercise.name] : (exercise.note || '');
      exercise.note=cue.value.trim();
      cue.addEventListener('input', () => { exercise.note = cue.value.trim(); cueDraft.notes=Object.fromEntries([...Object.entries(cueDraft.notes),[exercise.name,exercise.note]]); remember(); });
      field.append(cue);
      summary.append(field);
    }
    summary.classList.remove('hidden');
    save.classList.remove('hidden');
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    clearReview();
    try {
      if (exercise.value.trim()) addExercise();
      lock(true);
      setStatus('회원 정보를 확인하고 있어요.');
      await initialMembers;
      if (!memberList) await loadMembers();
      if (boundMember && memberInput.value !== boundMember) throw new Error('임시 기록의 회원을 다시 선택해 주세요.');
      if (!Array.isArray(memberList?.members) || !Array.isArray(memberList?.nativeMembers)) throw new Error('회원 목록을 확인하지 못했어요.');
      const lesson = parseWorkout(workoutText(), new Date(), memberList.members, dateInput.value);
      if (!memberList.nativeMembers.includes(lesson.member)) throw new Error('이 회원은 회원 상세 화면에서 일지를 등록해 주세요.');
      dateInput.value = lesson.date;
      updateTarget();
      if (!videoEntries.length && lesson.videoExercise) throw new Error('연결할 운동 영상을 첨부해 주세요.');
      validateVideoTargets(lesson, videoEntries);
      const entries = videoEntries.map((entry, index) => {
        const onStage = (name, percentage) => setStatus('영상 ' + (index + 1) + '/' + videoEntries.length + ' · ' + name + (Number.isFinite(percentage) ? ' · ' + percentage + '%' : ''));
        const context = JSON.stringify([lesson.member, lesson.date, lesson.exercises, entry.exercise]);
        if (entry.context !== context) {
          entry.upload = { onStage, ...(entry.preparation ? { prepared: entry.preparation.promise } : {}) };
          entry.context = context;
        }
        entry.upload.onStage = onStage;
        return entry;
      });
      draft = { lesson, entries };
      renderReview(lesson, entries);
      remember();
      setStatus(entries.length ? entries.length + '개 영상 확인 완료 · 일지에 등록을 누르면 자동으로 차례대로 전송됩니다.' : '등록 내용을 확인한 뒤 일지에 등록을 눌러 주세요.');
    } catch (error) { announceError(error); }
    finally { lock(false); }
  });
  save.addEventListener('click', async () => {
    if (!draft || busy) return;
    lock(true);
    setStatus('일지에 등록하고 있어요.');
    try {
      const { lesson, entries } = draft;
      const result = await saveCoachBatch(lesson, entries, api);
      setStatus((result.alreadySaved ? '이미 등록된 수업이에요.' : lesson.member + ' 회원의 일지에 등록했어요.') + (entries.length ? ' · 영상 ' + entries.length + '개 연결 완료' : ''));
      save.classList.add('hidden');
      draft = null;
      fileInput.value = '';
      cameraInput.value = '';
      input.value = '';
      exercise.value = '';
      custom.value = '';
      custom.classList.add('hidden');
      weight.value = '';
      reps.value = '12';
      count.value = '3';
      summary.classList.add('hidden');
      label.classList.add('hidden');
      videoEntries = [];
      cueDraft=null;session.value=null;revision++;
      resetVisionReview();
      label.replaceChildren();
      showAttachment(entries.length ? '영상 ' + entries.length + '개 등록 완료' : '');
      api.onSaved(lesson.date);
    } catch (error) { announceError(error); }
    finally {
      lock(false);
    }
  });
}
