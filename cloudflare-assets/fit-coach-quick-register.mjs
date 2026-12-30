import { buildExerciseSuggestions, mountExerciseSuggestions } from './fit-exercise-suggestions.mjs?v=2';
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
const statStart = /(?:맨몸|체중)(?=\s|\d)|\d+(?:[.,]\d+)?(?=\s*(?:kg|킬로|키로|회|번|reps?|세트|셋|sets?))|(?<=\s)\d+(?:[.,]\d+)?(?![\d.,])(?=\s*(?:\d|[×xX*\/]|$))/giu;

// A slash-separated angle in a movement name (90/90 호흡) is neither
// a date nor a set separator. Bare numbers before name words (45 도,
// 2 단계, 360 호흡) are not the beginning of the prescription.
function findStatStart(clause) {
  for (const match of clause.matchAll(statStart)) {
    const at = match.index;
    if (at === 0) continue;
    if (/^\d+(?:[.,]\d+)?(?:\s*\/\s*\d+(?:[.,]\d+)?)+\s+(?=[가-힣A-Za-z])/u.test(clause.slice(at))) continue;
    return at;
  }
  return -1;
}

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
  const possibleDate = body.match(dateAtStart);
  const slashParts = possibleDate?.[1].match(/^(\d{1,2})\/(\d{1,2})$/);
  // Values outside even the day range cannot be calendar shorthand.
  const trailing = slashParts && slashParts.slice(1).some(n => Number(n)>31) ? null : possibleDate;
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
    const first = findStatStart(clause);
    if (first < 1) throw new Error('‘' + clause.slice(0, 32) + '’에서 운동 이름과 수치를 찾지 못했어요.');
    const name = clause.slice(0, first).trim();
    if (!name || name.length > 100 || /[-+−]$/.test(name)) {
      throw new Error('운동 이름과 세트를 확인해 주세요.');
    }
    const sets = clause.slice(first).split('/').flatMap((entry) => {
      const result = parseSets(entry, name);
      guessed ||= result.guessed;
      return result.sets;
    });
    const existing = exercises.find(item => compact(item.name) === compact(name));
    if ((existing?.sets.length ?? 0) + sets.length > 30 || (!existing && exercises.length >= 15)) throw new Error('수업 한 건에 최대 15종목, 종목당 30세트를 적을 수 있어요.');
    if (existing) existing.sets.push(...sets);
    else exercises.push({ name, sets });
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

// Retry only transport/server faults, never authorization or invalid input.
export function quickRetryDelay(error, attempts) {
  const cause=error?.cause || error;
  const status=Number(error?.status || cause?.status || String(cause?.message||'').match(/\(([45]\d\d)\)$/)?.[1] || 0);
  if(attempts>=3 || (status && status!==408 && status!==429 && status<500))return null;
  if(status===408||status===429||status>=500||['TypeError','AbortError','TimeoutError'].includes(cause?.name) ||
    /network|fetch|timeout|네트워크|전송이 끝난 뒤|apps_script_5/i.test(String(cause?.message||'')))return [2000,5000,12000][attempts];
  return null;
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

export async function prepareQuickVideo(file, api, controller, onProgress, onReady, preserveQuality = false) {
  let timer;
  let finished = false;
  try {
    const fallback = new Promise(resolve => {
      timer = setTimeout(() => {
        resolve({ file, optimization: 'deadline' });
        controller.abort();
      }, api.preparationBudget ? api.preparationBudget(file, preserveQuality) : file.size <= 50_000_000 ? 3000 : 10000);
    });
    const job = Promise.resolve().then(() => api.prepare(file, controller.signal, (stage, percent) => {
      if (!finished && !controller.signal.aborted) onProgress(stage, percent);
    }, preserveQuality)).catch(() => ({ file, optimization: 'error' }));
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

// Only copy exercise prescriptions. Never copy IDs, videos, completion or notes.
export function previousPtDraft(history, date) {
  const prior=history?.status==='success'?history.previousPt:null;
  if(!prior||!/^\d{4}-\d{2}-\d{2}$/.test(prior.date)||prior.date>=date||!Array.isArray(prior.exercises)||!prior.exercises.length)return null;
  const lines=prior.exercises.map(item=>{
    const name=String(item?.name||'').trim();
    if(!name||!Array.isArray(item.groups)||!item.groups.length)throw Error('이전 일지에 확인이 필요한 운동 수치가 있어요. 직접 입력해 주세요.');
    const groups=item.groups.map(g=>quickExerciseLine(name,g.weight==null?'':String(g.weight),String(g.reps??''),String(g.sets??'')));
    return [groups[0],...groups.slice(1).map(line=>line.slice(name.length).trim())].join(' / ');
  });
  const text=lines.join('\n');
  if(text.length>3500)throw Error('이전 일지가 너무 길어요. 직접 입력해 주세요.');
  return {date:prior.date,text};
}

// Keep one line per exercise when adding another block of sets, without changing
// the values or ordering of its existing sets or any unrelated diary lines.
export function appendQuickExercise(text, name, kg, reps, count) {
  name = name.trim();
  const newLine = quickExerciseLine(name, kg, reps, count);
  const newStats = newLine.slice(name.length).trim();
  const lines = text.trimEnd().split('\n');
  const matching = [];
  for (let index = 0; index < lines.length; index++) {
    const normalized = lines[index].normalize('NFKC').trim();
    const first = normalized.search(statStart);
    if (first > 0 && compact(normalized.slice(0, first)) === compact(name)) {
      const stats = normalized.slice(first).trim();
      // Manual input may contain multiple exercises on one line. Only append
      // to a standalone, valid set block; the parser handles mixed clauses.
      try { for (const entry of stats.split('/')) parseSets(entry, name); }
      catch { continue; }
      matching.push({ index, stats });
    }
  }
  if (!matching.length) return [text.trimEnd(), newLine].filter(Boolean).join('\n');
  const first = matching[0].index;
  lines[first] = [lines[first].trimEnd(), ...matching.slice(1).map(item => item.stats), newStats].join(' / ');
  const duplicates = new Set(matching.slice(1).map(item => item.index));
  return lines.filter((_, index) => !duplicates.has(index)).join('\n');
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

// Capture at the camera's HD resolution rather than relying on the iOS file
// picker's opaque capture/transcode preset. No canvas resizing or second encode.
export const quickCameraConstraints = {
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } },
  audio: true
};
export function quickCameraOptions(Recorder, width, height) {
  const mimeType = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find(type => Recorder.isTypeSupported(type));
  return { ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: Math.min(width, height) >= 1080 ? 6_500_000 : 4_500_000,
    audioBitsPerSecond: 128_000 };
}

const quickDraftDb = 'fit-connect-coach-quick-v1';
const quickDraftKey = 'workspace';
const quickDraftLifetime = 7 * 86400_000;
let localWrite = Promise.resolve();
function quickDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(quickDraftDb, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('임시 저장소를 열지 못했어요.'));
  });
}
async function quickDbOperation(mode, operation) {
  const db = await quickDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', mode);
      const request = operation(tx.objectStore('drafts'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error || request.error || new Error('임시 저장 실패'));
    });
  } finally { db.close(); }
}
function diskEntry(entry) {
  return { file: entry.file, exercise: entry.exercise, preserveQuality: !!entry.preserveQuality,
    ...(entry.upload?.id ? {upload: {id:entry.upload.id, ...(entry.upload.file ? {file:entry.upload.file} : {})}} : {}) };
}
export function quickWorkspaceSnapshot(session) {
  return { version: 1, updated: Date.now(), recents: (session.recents || []).slice(0,12),
    draft: session.value ? {...session.value, videos: (session.value.videos || []).map(diskEntry)} : null,
    pending: session.pending ? {lesson:session.pending.lesson, entries:session.pending.entries.map(diskEntry)} : null };
}
export async function loadQuickWorkspace(session) {
  if (session.loaded) return;
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    const acquired = await new Promise((resolve,reject)=>{
      navigator.locks.request('fit-connect-quick-workspace',{ifAvailable:true},lock=>{
        if(!lock){resolve(false);return;}
        return new Promise(release=>{session.releaseWorkspace=release;resolve(true);});
      }).catch(reject);
    });
    if(!acquired)throw new Error('다른 탭에서 빠른 기록을 작성 중이에요. 그 탭을 닫고 다시 열어 주세요.');
  }
  session.loaded = true;
  try {
    await localWrite;
    const saved = await quickDbOperation('readonly', store => store.get(quickDraftKey));
    if (saved?.version === 1 && Date.now() - saved.updated <= quickDraftLifetime) {
      session.value = saved.draft; session.recents = saved.recents || [];
      if (saved.pending) {
        for (const entry of saved.pending.entries || []) {
          if (entry.upload?.id) entry.upload.restored = true;
        }
        session.pending = {...saved.pending, status:'전송이 중단됐어요. 이어서 등록을 눌러 주세요.'};
      }
    } else if(saved) {await quickDbOperation('readwrite',store=>store.delete(quickDraftKey));}
    session.diskState = 'ready';
  } catch { session.diskState = 'error'; }
}
export function persistQuickWorkspace(session) {
  if (session.revoked) return Promise.resolve(false);
  const snapshot = quickWorkspaceSnapshot(session);
  const diskRevision=session.diskRevision=(session.diskRevision||0)+1;
  session.diskState = 'saving';
  const operation = localWrite.then(() => {
    if (session.revoked) return false;
    return quickDbOperation('readwrite', store => store.put(snapshot, quickDraftKey)).then(()=>true);
  });
  localWrite = operation.catch(()=>{});
  return operation.then(ok=>{if (!session.revoked && session.diskRevision===diskRevision) session.diskState=ok?'ready':'error';return ok;},
    ()=>{if (!session.revoked && session.diskRevision===diskRevision) session.diskState='error';return false;});
}
export async function clearQuickWorkspace(session) {
  session.revoked = true;
  clearTimeout(session.retryTimer);
  session.retryCleanup?.();
  const operation = localWrite.then(()=>quickDbOperation('readwrite', store => store.delete(quickDraftKey)));
  localWrite = operation.catch(()=>{});
  try { await operation; return true; } catch { session.revoked=false;return false; } finally {if(session.revoked){session.releaseWorkspace?.();session.releaseWorkspace=null;}}
}

export function openCoachQuickRegistration(api) {
  const session = api.sessionDraft || {};
  if (session.busy) return;
  const restored = session.value;
  api.open('수업 중 빠른 기록', `
    <form id="coach-quick-form" class="text-[#111827]">
      <div class="cq-context">
        <label>회원
          <select id="coach-quick-member"><option value="">직접 입력 / 불러오는 중</option></select>
        </label>
        <label>수업 날짜 <input id="coach-quick-date" type="date" required></label>
      </div>
      <div id="coach-quick-composer" class="cq-card">
        <label class="cq-label">운동 선택
          <select id="coach-quick-exercise"><option value="">운동 선택</option>${['스쿼트','레그프레스','벤치프레스','랫풀다운','시티드로우','숄더프레스','데드리프트','푸시업','레그컬','레그익스텐션','덤벨프레스','사이드레터럴레이즈'].map(name => '<option value="' + name + '">' + name + '</option>').join('')}<option value="__custom">직접 입력</option></select>
          <input id="coach-quick-custom" placeholder="운동 이름 입력" class="hidden">
        </label>
        <div class="space-y-1 rounded-xl bg-[#F4F6F9] p-2"><input id="coach-quick-exercise-search" aria-label="이 회원의 이전 운동 검색" placeholder="이 회원의 이전 운동 검색" class="w-full rounded-xl bg-white px-3 py-2 text-[13px]" /><div id="coach-quick-exercise-suggestions" class="space-y-1"></div></div>
        <div class="cq-section-label">운동 영상 <span id="coach-quick-video-count">0 / 4개</span></div>
        <div class="cq-camera">
          <button id="coach-quick-camera-button" type="button" class="tap-scale hero-navy text-white"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-4v12l-6-4"/></svg> 바로 촬영하기</button>
          <button id="coach-quick-album-button" type="button">앨범 선택</button>
        </div>
        <dialog id="coach-quick-capture-panel" style="position:fixed;inset:0;margin:auto;width:min(94vw,780px);max-height:94dvh;padding:14px;border:0;border-radius:16px;background:#fff;color:#172b46;overflow:auto">
          <p id="coach-quick-capture-status" role="status" class="text-[14px] font-bold">카메라 연결 중…</p>
          <video id="coach-quick-capture-preview" autoplay muted playsinline style="display:block;width:100%;height:auto;max-height:64dvh;object-fit:contain;background:#111827;border-radius:12px;margin:8px 0"></video>
          <div class="cq-camera">
            <button id="coach-quick-capture-record" type="button" class="hero-navy text-white" disabled>촬영 시작</button>
            <button id="coach-quick-capture-cancel" type="button">취소</button>
          </div>
          <button id="coach-quick-capture-fallback" type="button" class="w-full text-[13px] font-bold p-3">기기 기본 카메라 사용</button>
        </dialog>
        <div class="cq-section-label">운동 수치 <button id="coach-quick-previous" type="button">지난 수치 불러오기</button></div>
        <div class="cq-steppers">
          ${[['weight','중량','kg','decimal','0','1200','any','','—'],['reps','횟수','회','numeric','1','100','1','12',''],['count','세트','세트','numeric','1','30','1','3','']].map(([key,name,unit,mode,min,max,step,value,placeholder]) => `
            <div class="cq-step">
              <label for="coach-quick-${key}">${name}<small>${unit}</small></label>
              <button type="button" id="coach-quick-${key}-minus" aria-label="${name} 줄이기">−</button>
              <input id="coach-quick-${key}" type="number" min="${min}" max="${max}" step="${step}" inputmode="${mode}" value="${value}" placeholder="${placeholder}">
              <button type="button" id="coach-quick-${key}-plus" aria-label="${name} 늘리기">+</button>
            </div>`).join('')}
        </div>
        <div id="coach-quick-history-hint" class="text-[12px] text-[#475569]"></div>
        <div class="cq-camera">
          <button id="coach-quick-add-more" type="button" class="cq-add tap-scale">＋ 세트 추가</button>
          <button id="coach-quick-add" type="button" class="cq-add tap-scale">운동 완료 · 다음 운동</button>
        </div>
        <dialog id="coach-quick-play-panel" style="position:fixed;inset:0;margin:auto;width:min(94vw,780px);max-height:94dvh;padding:14px;border:0;border-radius:16px;background:#fff;color:#172b46;overflow:auto">
          <p id="coach-quick-play-info" role="status" class="text-[13px] font-bold">영상 확인</p>
          <video id="coach-quick-play-video" controls playsinline preload="metadata" style="display:block;width:100%;max-height:65dvh;object-fit:contain;background:#111827;border-radius:12px;margin:8px 0"></video>
          <button id="coach-quick-play-close" type="button" class="cq-add">닫기</button>
        </dialog>
      </div>
      <div class="cq-card cq-recorded">
        <div class="cq-section-label">기록한 운동 <span><button id="coach-quick-undo" type="button" class="text-[#294e80] px-2 py-2" disabled>실행 취소</button> <span id="coach-quick-record-count">0개</span></span></div>
        <button id="coach-quick-copy-pt" type="button" class="cq-add tap-scale">지난 PT 일지 불러오기</button>
        <p id="coach-quick-record-preview" aria-live="polite">아직 추가한 운동이 없어요.</p>
        <details id="coach-quick-manual">
          <summary>직접 입력 · 수정</summary>
          <label for="coach-quick-text" class="cq-label">운동 기록 (회원 직접 입력 포함)</label>
          <textarea id="coach-quick-text" rows="3" maxlength="3500" placeholder="예: 회원명 벤치프레스 40kg 12회 3세트"></textarea>
          <p class="text-[11px] text-[#475569]">중량을 비우면 미입력으로 저장됩니다. 키보드 음성 받아쓰기도 가능해요.</p>
        </details>
      </div>
      <input id="coach-quick-camera" type="file" accept="video/*" capture="environment" class="hidden" aria-label="영상 촬영">
      <input id="coach-quick-video" type="file" multiple accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" class="hidden" aria-label="앨범에서 영상 선택">
      <p id="coach-quick-attachment" aria-live="polite" class="hidden rounded-xl border border-[#DCE5EE] bg-[#F8FAFC] p-3 text-[13px]"></p>
      <div id="coach-quick-target-label" class="hidden space-y-2"></div>
      <div id="coach-quick-vision-panel" class="hidden space-y-2 rounded-xl border border-[#E2E8F0] p-3">
        <label class="flex gap-2 text-[12px] text-[#475569]"><input id="coach-quick-vision-consent" type="checkbox">회원 동의를 받은 영상의 작은 프레임 3장을 Cloudflare AI로 분석하는 것을 확인했습니다. 원본 영상과 이름은 보내지 않습니다.</label>
        <button id="coach-quick-vision" type="button" class="w-full rounded-xl bg-[#EFF6FF] p-3 text-[13px] font-bold text-[#1D4ED8]" disabled>AI가 영상별 운동 종목 추천</button>
        <p id="coach-quick-vision-result" role="status" class="text-[11px] text-[#475569]">AI 추천은 확인용이며 일지는 자동 등록되지 않습니다.</p>
      </div>
      <div id="coach-quick-summary" class="hidden space-y-2 rounded-xl bg-[#EFF6FF] p-3 text-[14px]"></div>
      <div class="cq-bottom">
        <div id="coach-quick-pending" class="hidden rounded-xl border border-[#DCE5EE] bg-[#F8FAFC] p-2 text-[12px]">
          <p id="coach-quick-pending-status" role="status"></p>
          <div class="cq-camera mt-1"><button id="coach-quick-pending-retry" type="button" class="hidden cq-add">이어서 등록</button><button id="coach-quick-pending-discard" type="button" class="hidden cq-add">전송 대기 삭제</button></div>
        </div>
        <p id="coach-quick-status" role="status" class="text-[13px] text-[#475569]"></p>
        <div class="cq-actions">
          <button id="coach-quick-discard" type="button">초기화</button>
          <button id="coach-quick-review" type="submit" class="tap-scale hero-navy text-white">수업 종료 · 내용 확인</button>
          <button id="coach-quick-save" type="button" class="hidden tap-scale hero-navy text-white">일지에 등록</button>
        </div>
        <p id="coach-quick-draft-note" class="cq-draft-note">기기 임시 저장 준비 중</p>
      </div>
    </form>
  `, true);
  const form = document.getElementById('coach-quick-form');
  const find = (name) => form.querySelector('#coach-quick-' + name);
  const input = find('text'), fileInput = find('video'), label = find('target-label');
  const cameraInput = find('camera'), cameraButton = find('camera-button'), albumButton = find('album-button'), videoCount = find('video-count');
  const dateInput = find('date'), memberInput = find('member');
  const manual = find('manual'), recordPreview = find('record-preview'), recordCount = find('record-count');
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
  const previous = find('previous'), copyPt=find('copy-pt'), discard = find('discard'), more = find('add-more'), undo = find('undo');
  const hintLabel = find('history-hint'), diskNote = find('draft-note');
  let pendingSet = restored?.pendingSet ?? true, undoState = restored?.undoState || null, internalEdit = false;
  const historyCache = new Map();
  const exerciseSearch=find('exercise-search');
  let suggestionRevision=0, suggestionMember='', suggestionDate='';
  const exercisePicker=mountExerciseSuggestions(find('exercise-suggestions'),{input:exerciseSearch,onChoose:name=>{
    if(busy||suggestionMember!==memberInput.value||suggestionDate!==dateInput.value||!suggestionMember)return;
    const known=Array.from(exercise.options).some(opt=>opt.value===name);
    exercise.value=known?name:'__custom';
    custom.value=known?'':name;
    exercise.dispatchEvent(new Event('change'));
    exerciseSearch.value=name;
    exercisePicker.refresh();
  }});
  function clearExerciseSuggestions(){
    suggestionRevision++;suggestionMember='';suggestionDate='';
    exerciseSearch.value='';exercisePicker.setEntries([],memberInput.value?'loading':'idle');
  }
  async function refreshExerciseSuggestions(){
    if(!form.isConnected)return;
    clearExerciseSuggestions();
    const version=suggestionRevision,member=memberInput.value,date=dateInput.value;
    if(!member||!date)return;
    if(!api.exerciseHistory){exercisePicker.setEntries([],'error');return;}
    try{
      const result=await api.exerciseHistory(member,date);
      if(version!==suggestionRevision||!form.isConnected||memberInput.value!==member||dateInput.value!==date)return;
      const valid=result?.status==='success'&&result.scheduleAsOf===date;
      if(valid){suggestionMember=member;suggestionDate=date;}
      exercisePicker.setEntries(buildExerciseSuggestions(result,date),valid?'ready':'error');
    }catch{if(version===suggestionRevision&&form.isConnected)exercisePicker.setEntries([],'error');}
  }
  void initialMembers.then(refreshExerciseSuggestions);
  const adjustments = [['weight',weight,2.5,0,1200],['reps',reps,1,1,100],['count',count,1,1,30]];
  const stepButtons = [];
  const currentName = () => (exercise.value === '__custom' ? custom.value : exercise.value).trim();
  let revision = 0;
  let cueDraft=restored?.cueDraft || null;
  function diskStatus() {
    if (!api.persist) return;
    diskNote.textContent = session.diskState === 'error' ? '기기 임시 저장 실패 · 창을 닫지 말고 등록해 주세요.'
      : session.diskState === 'saving' ? '기기 임시 저장 중…' : '기기 임시 저장 · 새로고침 후 복원 (최대 7일)';
  }
  function persist() {
    if (!api.persist) return Promise.resolve(true);
    const task = api.persist();
    diskStatus();
    return Promise.resolve(task).then(ok=>{diskStatus();return ok;},()=>{diskStatus();return false;});
  }
  function remember() {
    revision++;
    session.value = {
      member: boundMember,
      date: dateInput.value, text: input.value, exercise: exercise.value, custom: custom.value,
      weight: weight.value, reps: reps.value, count: count.value, videos: videoEntries, cueDraft, pendingSet, undoState
    };
    void persist();
  }
  const defaultExercises = ['스쿼트','레그프레스','벤치프레스','랫풀다운','시티드로우','숄더프레스','데드리프트','푸시업','레그컬','레그익스텐션','덤벨프레스','사이드레터럴레이즈'];
  function showRecent() {
    if (!api.persist) return;
    const selected = exercise.value;
    const recent = (session.recents||[]).filter(name=>typeof name==='string' && name && name!=='__custom').slice(0,12);
    exercise.replaceChildren(option('운동 선택',''),...recent.map(name=>option('최근 · '+name,name)),
      ...defaultExercises.filter(name=>!recent.includes(name)).map(name=>option(name,name)),option('직접 입력','__custom'));
    exercise.value=selected;
  }
  showRecent();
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
        pendingSet=true; clearReview(); remember();
      });
    }
  }
  async function loadPrevious(automatic=false) {
    if (busy || !api.history || (automatic&&!pendingSet)) return;
    const member=memberInput.value, date=dateInput.value, name=currentName();
    if (!member || !name) { if(!automatic)setStatus('회원과 운동을 먼저 선택해 주세요.'); return; }
    const at=revision;
    if(!automatic)setStatus('최근 운동 기록을 확인하고 있어요.');
    try {
      const key=JSON.stringify([member,date]);
      let request=historyCache.get(key);
      if(!request){request=Promise.resolve(api.history(member,date));if(api.autoHistory)historyCache.set(key,request);}
      const history=await request;
      if(history?.status!=='success')historyCache.delete(key);
      if (revision!==at || !form.isConnected || busy || memberInput.value!==member || dateInput.value!==date || currentName()!==name) return;
      const hint=history?.status==='success' ? history.previous?.[name.toLowerCase()] : null;
      if (!hint || !/^\d{4}-\d{2}-\d{2}$/.test(hint.date) || hint.date>=date) {hintLabel.textContent='이전 운동 기록 없음';if(!automatic)setStatus('이전 운동 기록이 없어요.');return;}
      if(hint.mixed){hintLabel.textContent='직전 기록은 중량·횟수가 다른 세트예요. 위 이전 운동 목록에서 세트 구성을 참고해 주세요.';if(!automatic)setStatus('세트별로 수치를 입력해 주세요.');return;}
      const w=String(hint.weight ?? '').trim(), r=String(hint.reps ?? '').trim(), s=Number(hint.sets);
      if (w && /^\d+(?:\.\d+)?$/.test(w) && Number(w)<=1200) weight.value=w;
      if (/^\d+$/.test(r) && Number(r)>=1 && Number(r)<=100) reps.value=String(Number(r));
      if(Number.isInteger(s)&&s>=1&&s<=30)count.value=String(s);
      hintLabel.textContent=(hint.type==='homework'?'지난 개인운동':'지난 기록')+' · '+hint.date+' · '+(w?w+'kg · ':'')+(r?r+'회':'')+(Number.isInteger(s)&&s>=1&&s<=30?' · '+s+'세트':'');
      pendingSet=true;clearReview();remember();if(!automatic)setStatus(hint.date+' 최근 운동 기록을 참고했어요. 오늘 수치를 확인해 주세요.');
    } catch { historyCache.delete(JSON.stringify([member,date]));if(revision===at && form.isConnected && !automatic) setStatus('이전 기록을 불러오지 못했어요. 직접 입력해 주세요.'); }
  }
  previous.addEventListener('click',()=>loadPrevious(false));
  copyPt.addEventListener('click',async()=>{
    if(busy||copyPt.disabled||!api.history)return;
    const member=memberInput.value,date=dateInput.value;
    if(!member||!date){setStatus('회원과 날짜를 먼저 선택해 주세요.');return;}
    if(input.value.trim()||currentName()||videoEntries.length){setStatus('기존 임시 기록을 보호하기 위해 빈 일지에서만 불러올 수 있어요.');return;}
    const at=revision;
    copyPt.disabled=true;setStatus('지난 PT 일지를 확인하고 있어요.');
    try{
      const history=await api.history(member,date);
      if(revision!==at||!form.isConnected||busy||memberInput.value!==member||dateInput.value!==date)return;
      if(history?.status!=='success')throw Error('지난 PT 일지를 조회하지 못했어요.');
      const prior=previousPtDraft(history,date);
      if(!prior){setStatus('이 날짜 이전에 등록된 PT 일지가 없어요.');return;}
      const lesson=parseWorkout(quickWorkoutText(prior.text,member),new Date(),[member],date);
      if(lesson.member!==member||lesson.date!==date)throw Error('이전 운동 이름을 확인해 주세요.');
      if(!confirm(prior.date+' PT 일지의 운동 '+lesson.exercises.length+'개를 불러올까요? 영상과 코칭 메모는 복사하지 않아요.'))return;
      undoState={text:input.value,exercise:exercise.value,custom:custom.value,weight:weight.value,reps:reps.value,count:count.value,pendingSet};
      input.value=prior.text;manual.open=true;
      internalEdit=true;input.dispatchEvent(new Event('input'));internalEdit=false;
      setStatus(prior.date+' PT 일지를 불러왔어요. 오늘 실제 수치를 수정하고 확인 후 등록해 주세요.');
    }catch(error){if(revision===at&&form.isConnected&&!busy)setStatus(error.message||'지난 PT 일지를 불러오지 못했어요.');}
    finally{if(form.isConnected)copyPt.disabled=busy;}
  });
  function resetDraft(){
    for(const entry of videoEntries)entry.preparation?.controller.abort();
    videoEntries=[];cueDraft=null;input.value='';exercise.value='';custom.value='';weight.value='';
    reps.value='12';count.value='3';custom.classList.add('hidden');resetVisionReview();
    pendingSet=true;undoState=null;hintLabel.textContent='';clearReview();showAttachment('');updateTarget();boundMember=memberInput.value;session.value=null;revision++;void persist();
  }
  discard.addEventListener('click',()=>{
    if(busy || !confirm('아직 등록하지 않은 운동과 영상 첨부를 초기화할까요?'))return;
    resetDraft();void refreshExerciseSuggestions();
  });
  function addExercise(keep=false) {
    const name = (exercise.value === '__custom' ? custom.value : exercise.value).trim();
    if (!name) { if (exercise.value === '__custom') throw new Error('운동 이름을 입력해 주세요.'); return false; }
    if (!pendingSet && !keep) {exercise.value='';custom.value='';custom.classList.add('hidden');weight.value='';pendingSet=true;hintLabel.textContent='';updateTarget();remember();return true;}
    if (!pendingSet && keep) throw new Error('중량·횟수·세트를 바꾼 뒤 추가하거나 운동을 완료해 주세요.');
    const kg = weight.value.trim();
    if (!weight.validity.valid || (kg && (!Number.isFinite(Number(kg)) || Number(kg) < 0 || Number(kg) > 1200))) throw new Error('중량을 확인해 주세요.');
    const next = appendQuickExercise(input.value, name, kg, reps.value, count.value);
    if (next.length > 3500) throw new Error('운동 기록이 너무 길어요.');
    undoState={text:input.value,exercise:exercise.value,custom:custom.value,weight:weight.value,reps:reps.value,count:count.value,pendingSet};
    input.value = next;
    session.recents=[name,...(session.recents||[]).filter(item=>item!==name)].slice(0,12);
    showRecent();
    if (!keep) {exercise.value='';custom.value='';custom.classList.add('hidden');weight.value='';hintLabel.textContent='';}
    pendingSet=!keep;
    internalEdit=true; input.dispatchEvent(new Event('input'));internalEdit=false;
    return true;
  }
  add.addEventListener('click', () => {
    if (busy) return;
    try { if (!addExercise()) setStatus('운동 이름을 먼저 선택해 주세요.'); else setStatus('운동을 추가했어요. 다음 운동을 선택해 주세요.'); }
    catch (error) { setStatus(error.message); }
  });
  more.addEventListener('click',()=>{if(busy)return;try{if(!addExercise(true))setStatus('운동 이름을 먼저 선택해 주세요.');else setStatus('세트를 추가했어요. 다음 수치를 입력하거나 운동을 완료해 주세요.');}catch(error){setStatus(error.message);}});
  undo.addEventListener('click',()=>{if(busy||!undoState)return;const old=undoState;undoState=null;input.value=old.text;exercise.value=old.exercise;custom.value=old.custom;weight.value=old.weight;reps.value=old.reps;count.value=old.count;pendingSet=old.pendingSet;custom.classList.toggle('hidden',exercise.value!=='__custom');internalEdit=true;input.dispatchEvent(new Event('input'));internalEdit=false;setStatus('마지막 운동 기록을 취소했어요.');});
  exercise.addEventListener('change', () => { custom.classList.toggle('hidden', exercise.value !== '__custom'); pendingSet=true;hintLabel.textContent='';if(api.autoHistory){weight.value='';reps.value='12';count.value='3';}clearReview();updateTarget();remember();if(api.autoHistory)void loadPrevious(true); });
  [custom, weight, reps, count].forEach(control => control.addEventListener('input', () => { pendingSet=true;clearReview(); if(control===custom)updateTarget(); remember(); }));
  custom.addEventListener('change',()=>{if(api.autoHistory)void loadPrevious(true);});
  memberInput.addEventListener('change', () => {
    // Invalidate prior-member results before the blocking discard confirmation.
    clearExerciseSuggestions();
    const old=boundMember;
    if(old && old!==memberInput.value && (input.value.trim() || currentName() || videoEntries.length)){
      if(!confirm('회원 변경 시 기존 임시 운동·영상 기록을 비울까요?')){memberInput.value=old;void refreshExerciseSuggestions();return;}
      resetDraft();
    }
    boundMember=memberInput.value;
    manual.open = !boundMember;
    clearReview();updateTarget();remember();void refreshExerciseSuggestions();if(api.autoHistory)void loadPrevious(true);
  });
  function lock(locked) {
    busy = locked; session.busy = locked;
    [input, memberInput, dateInput, fileInput, cameraInput, ...label.querySelectorAll('select,button'), ...summary.querySelectorAll('textarea'), review, save, exercise, custom, weight, reps, count, add, more, undo, previous, copyPt, discard, ...stepButtons].forEach((control) => { control.disabled = locked; });
    exerciseSearch.disabled=locked;exercisePicker.setLocked(locked);
    updateVideoControls();
    if(session.notify)session.notify();
  }
  function clearReview() {
    draft = null;
    review.classList.remove('hidden');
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
    undo.disabled=busy||!undoState;
    cameraButton.disabled = albumButton.disabled = busy || videoEntries.length >= 4;
    cameraButton.style.opacity = albumButton.style.opacity = cameraButton.disabled ? '0.5' : '1';
    visionPanel.classList.toggle('hidden',!api.suggestExercise||!videoEntries.length);
    visionConsent.disabled=busy;
    visionButton.disabled=busy||!visionConsent.checked||!videoEntries.length;
  }
  function updateTarget() {
    const lines = input.value.trim().split(/\n/).map(line=>line.trim()).filter(Boolean);
    recordCount.textContent = lines.length ? lines.length + '줄' : '0개';
    recordPreview.textContent = lines.join('\n') || '아직 추가한 운동이 없어요.';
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
      const preview = document.createElement('button');
      preview.type='button';preview.className='rounded-lg px-2 py-1 text-[13px] text-[#294e80]';preview.textContent='미리보기';
      preview.disabled=busy;preview.addEventListener('click',()=>openVideoPreview(entry.file));
      header.append(title, remove, preview);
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
      updateTarget();remember();
    }finally{visionConsent.checked=false;lock(false);}
  });
  function openVideoPreview(file) {
    if(busy)return;
    const panel=find('play-panel'),video=find('play-video'),info=find('play-info');
    if(!panel.showModal)return;
    const url=URL.createObjectURL(file);
    lock(true);
    const close=()=>{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url);if(panel.open)panel.close();lock(false);};
    panel.oncancel=e=>{e.preventDefault();close();};
    find('play-close').onclick=close;
    info.textContent='영상 확인 · '+describeFile(file);
    video.onloadedmetadata=()=>{info.textContent=video.videoWidth+' × '+video.videoHeight+' · '+describeFile(file);};
    video.onerror=()=>{info.textContent='이 기기에서 미리 재생하지 못했어요. 원본 파일은 유지돼요.';};
    video.src=url;panel.showModal();
  }
  input.addEventListener('input', () => { if(!internalEdit)undoState=null;clearReview(); updateTarget(); remember(); });
  dateInput.addEventListener('change', () => { hintLabel.textContent='';clearReview(); updateTarget(); remember();void refreshExerciseSuggestions();if(api.autoHistory)void loadPrevious(true); });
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
      const compressed = !first.preserveQuality && result.file.size < first.file.size;
      showAttachment(videoEntries.length + '개 첨부 완료 · ' + (compressed ? '첫 영상 압축 완료' : '원본 전송 준비 완료') + ' · 등록 내용 확인 후 전송');
    }, first.preserveQuality);
  }
  function attachFiles(source) {
    const files = Array.from(source.files || []);
    source.value = '';
    attachVideoFiles(files, source === cameraInput);
  }
  function attachVideoFiles(files, captured = false) {
    if (busy || !files.length) return;
    try {
      const offset=videoEntries.length;
      videoEntries = appendQuickVideos(videoEntries, files, api.validVideo);
      // A single clip captured from the current exercise belongs to that explicitly selected exercise.
      const target=currentName();
      if (captured) for (const entry of videoEntries.slice(offset)) entry.preserveQuality = true;
      if(captured && files.length===1 && target && !videoEntries.slice(0,offset).some(entry=>entry.exercise===target)){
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
  // Keep native capture as a deliberate fallback (permissions, older Safari,
  // unsupported recorder); preserve those files too.
  async function startCamera() {
    const panel = find('capture-panel'), preview = find('capture-preview'), status = find('capture-status');
    const record = find('capture-record'), cancel = find('capture-cancel'), fallback = find('capture-fallback');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined' || !panel.showModal) {
      cameraInput.click(); return;
    }
    let stream, recorder, chunks = [], bytes = 0, ended = false, discarded = false, limitTimer;
    const stopTracks = () => { stream?.getTracks().forEach(track => track.stop()); };
    const finish = () => {
      if (ended) return;
      ended = true;
      clearTimeout(limitTimer);
      window.removeEventListener('pagehide', abandon);
      document.removeEventListener('visibilitychange', hidden);
      stopTracks(); preview.srcObject = null;
      if (panel.open) panel.close();
      lock(false);
    };
    const abandon = () => {
      discarded = true;
      if (recorder?.state === 'recording') recorder.stop();
      finish();
    };
    const stop = () => {
      if (recorder?.state === 'recording') {
        record.disabled = true; cancel.disabled = true;
        status.textContent = '촬영 영상 저장 중…'; recorder.stop();
      }
    };
    const hidden = () => { if (document.hidden) { if (recorder?.state === 'recording') stop(); else if (!recorder) abandon(); } };
    lock(true);
    record.disabled = true; cancel.disabled = false; fallback.disabled = false;
    record.textContent = '촬영 시작'; status.textContent = '카메라 연결 중…';
    panel.showModal();
    window.addEventListener('pagehide', abandon);
    document.addEventListener('visibilitychange', hidden);
    panel.oncancel = event => { event.preventDefault(); if (!recorder) abandon(); };
    cancel.onclick = () => { if (!recorder || confirm('현재 촬영 중인 영상만 취소할까요?')) abandon(); };
    fallback.onclick = () => { if (!recorder) { abandon(); cameraInput.click(); } };
    try {
      stream = await navigator.mediaDevices.getUserMedia(quickCameraConstraints);
      if (ended || !form.isConnected) { stopTracks(); finish(); return; }
      preview.srcObject = stream;
      await preview.play();
      if (ended) return;
      const track = stream.getVideoTracks()[0];
      const settings = track.getSettings();
      const width = settings.width || preview.videoWidth, height = settings.height || preview.videoHeight;
      if (!width || !height) throw new Error('해상도 확인 실패');
      status.textContent = '촬영 해상도 ' + width + ' × ' + height + (Math.min(width,height) < 720 ? ' · 화질이 낮아요. 기본 카메라 또는 앨범을 권장해요.' : ' · 원본 화질 유지');
      record.disabled = false;
      record.onclick = () => {
        if (ended) return;
        if (recorder) { stop(); return; }
        try {
          recorder = new MediaRecorder(stream, quickCameraOptions(MediaRecorder, width, height));
          recorder.ondataavailable = event => {
            if (event.data.size) { chunks.push(event.data); bytes += event.data.size; }
            if (bytes >= 88_000_000) stop();
          };
          recorder.onerror = () => { abandon(); setStatus('촬영에 실패했어요. 기본 카메라 또는 앨범으로 다시 시도해 주세요.'); };
          recorder.onstop = () => {
            const mime = (recorder.mimeType || chunks[0]?.type || '').split(';')[0].toLowerCase();
            const file = new File(chunks, '촬영-' + Date.now() + (mime === 'video/mp4' ? '.mp4' : '.webm'), { type: mime });
            finish();
            if (discarded || !form.isConnected) return;
            if (!['video/mp4','video/webm'].includes(mime) || !file.size || file.size > 100_000_000) {
              setStatus('촬영 영상을 저장하지 못했어요. 100MB 이하로 다시 촬영하거나 앨범을 이용해 주세요.'); return;
            }
            attachVideoFiles([file], true);
          };
          recorder.start(500);
          // Keep the file below the existing 100MB upload limit even when
          // an encoder delivers infrequent chunks (notably mobile Safari).
          limitTimer = setTimeout(stop, 85_000);
          record.textContent = '촬영 종료 · 첨부';
          fallback.disabled = true;
          status.textContent = '촬영 중 · ' + width + ' × ' + height + ' · 최대 85초 / 100MB';
        } catch {
          abandon(); setStatus('이 기기에서 고화질 촬영을 시작하지 못했어요. 기본 카메라 또는 앨범을 이용해 주세요.');
        }
      };
      track.addEventListener('ended', () => { if (recorder) stop(); else abandon(); }, { once: true });
    } catch {
      stopTracks();
      if (ended) return;
      status.textContent = '카메라를 사용할 수 없어요. 권한을 확인하거나 기기 기본 카메라를 사용해 주세요.';
    }
  }
  cameraButton.addEventListener('click', () => { if (!cameraButton.disabled) void startCamera(); });
  albumButton.addEventListener('click', () => { if (!albumButton.disabled) fileInput.click(); });
  cameraInput.addEventListener('change', () => attachFiles(cameraInput));
  fileInput.addEventListener('change', () => attachFiles(fileInput));
  manual.open = !boundMember;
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
    review.classList.add('hidden');
    summary.scrollIntoView?.({block:'nearest'});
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
          entry.upload = { onStage, preserveQuality: !!entry.preserveQuality, ...(entry.preparation ? { prepared: entry.preparation.promise } : {}) };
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
  const pendingPanel=find('pending'),pendingStatus=find('pending-status'),retry=find('pending-retry'),discardPending=find('pending-discard');
  function renderPending() {
    const job=session.pending;
    pendingPanel.classList.toggle('hidden',!job);
    pendingStatus.textContent=job ? job.lesson.member+' · '+job.lesson.date+' · '+(job.status||'등록 대기') : '';
    const canRetry=!!job&&!job.running;
    retry.classList.toggle('hidden',!canRetry);
    retry.style.display=canRetry?'':'none';
    retry.disabled=busy||!canRetry;
    discardPending.classList.toggle('hidden',!canRetry);
    discardPending.style.display=canRetry?'':'none';
    discardPending.disabled=retry.disabled;
    if (!job && session.lastResult) { pendingPanel.classList.remove('hidden');pendingStatus.textContent=session.lastResult; }
  }
  session.notify=renderPending;
  function notifyPending(){session.notify?.();api.onQueueChange?.();}
  async function runPending() {
    const job=session.pending;
    if(!job||job.running||session.revoked)return;
    clearTimeout(session.retryTimer);
    if(navigator.onLine===false){job.status='인터넷 연결 대기 · 연결되면 자동으로 이어서 등록';job.waitingOnline=true;notifyPending();return;}
    job.waitingOnline=false;job.running=true;
    job.status='등록 중…';notifyPending();
    try{
      for(const [index,entry] of job.entries.entries()){
        entry.upload ||= {};
        entry.upload.preserveQuality=!!entry.preserveQuality;
        entry.upload.onPrepared=async()=>{if(!await persist()) throw new Error('영상 재시도용 임시 저장에 실패했어요. 다시 등록해 주세요.');};
        entry.upload.onStage=(stage,percent)=>{
          job.status='영상 '+(index+1)+'/'+job.entries.length+' · '+stage+(Number.isFinite(percent)?' '+percent+'%':'');
          notifyPending();
          if(entry.upload.id!==entry.persistedId){entry.persistedId=entry.upload.id;void persist();}
        };
      }
      const execute=()=>saveCoachBatch(job.lesson,job.entries,api);
      if(typeof navigator!=='undefined' && navigator.locks?.request) await navigator.locks.request('fit-connect-quick-upload',execute);
      else await execute();
      if(session.revoked)return;
      session.pending=null;
      session.lastResult=job.lesson.member+' · '+job.lesson.date+' · 등록 완료 · 영상 '+job.entries.length+'개 연결';
      await persist();api.onSaved(job.lesson.date,job.lesson);
    }catch(error){
      const delay=quickRetryDelay(error,job.retryAttempts||0);
      job.status=(error?.status===403?'코치 로그인 확인 필요':(error.message||'전송 실패'))+' · 이어서 등록해 주세요.';
      if(delay!==null && !session.revoked){
        job.retryAttempts=(job.retryAttempts||0)+1;
        job.waitingOnline=true;
        job.status=navigator.onLine===false?'인터넷 연결 대기 · 연결되면 자동 재시도':'일시적인 전송 오류 · 자동 재시도 대기';
        if(navigator.onLine!==false)session.retryTimer=setTimeout(()=>void runPending(),delay);
      }
      await persist();
    }finally{job.running=false;notifyPending();}
  }
  retry.addEventListener('click',()=>{if(!busy){if(session.pending)session.pending.retryAttempts=0;void runPending();}});
  session.retryCleanup?.();
  const resumeOnline=()=>{if(session.pending?.waitingOnline&&!session.pending.running&&!session.revoked)void runPending();};
  if(typeof window!=='undefined'){window.addEventListener('online',resumeOnline);session.retryCleanup=()=>window.removeEventListener('online',resumeOnline);}
  if(session.pending?.status?.startsWith('전송이 중단됐어요.')&&!session.pending.running)void runPending();
  discardPending.addEventListener('click',async()=>{
    if(busy||!session.pending||session.pending.running||!confirm('미완료 전송만 삭제할까요? 이미 서버에 등록된 일지와 영상은 그대로 유지됩니다.'))return;
    const job=session.pending;clearTimeout(session.retryTimer);session.pending=null;session.lastResult='';
    if(!await persist()){session.pending=job;setStatus('대기 기록을 삭제하지 못했어요. 다시 시도해 주세요.');}
    notifyPending();
  });
  diskStatus();renderPending();api.onQueueChange?.();
  save.addEventListener('click', async () => {
    if (!draft || busy) return;
    if(session.pending){setStatus('이전 수업 영상 전송을 완료한 뒤 등록해 주세요. 다음 수업 입력은 계속할 수 있어요.');return;}
    lock(true);
    setStatus('일지에 등록하고 있어요.');
    try {
      const { lesson, entries } = draft;
      if(api.background && entries.length) {
        // Commit the immutable member/date/plan and files before unlocking the next draft.
        const oldValue=session.value;
        session.pending={lesson,entries,status:'전송 준비 중'};
        session.value=null;session.lastResult='';
        if(!await persist()){
          session.pending=null;session.value=oldValue;
          await persist();
          setStatus('기기 임시 저장 실패 · 현재 화면에서 영상 전송을 완료할게요.');
        } else {
          videoEntries=[];resetDraft();renderPending();
          setStatus('영상은 전송 중이에요. 다음 수업 기록을 시작해도 돼요.');
          void runPending();
          return;
        }
      }
      const result = await saveCoachBatch(lesson, entries, api);
      setStatus((result.alreadySaved ? '이미 등록된 수업이에요.' : lesson.member + ' · ' + lesson.date + ' 일지에 등록했어요.') + (entries.length ? ' · 영상 ' + entries.length + '개 연결 완료' : ''));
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
      cueDraft=null;session.value=null;pendingSet=true;undoState=null;revision++;void persist();
      resetVisionReview();
      review.classList.remove('hidden');
      updateTarget();
      label.replaceChildren();
      showAttachment(entries.length ? '영상 ' + entries.length + '개 등록 완료' : '');
      api.onSaved(lesson.date,lesson);
      void refreshExerciseSuggestions();
    } catch (error) { announceError(error); }
    finally {
      lock(false);
    }
  });
}

