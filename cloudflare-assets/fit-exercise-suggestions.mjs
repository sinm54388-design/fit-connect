// Member-scoped exercise name suggestions. No data is persisted here.
const normalizeName = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const normalizeAlias = value => normalizeName(value).replace(/[-_]+/g,'');
const equivalentNames = [
  ['스쿼트','백스쿼트','바벨스쿼트','바벨백스쿼트','squat','backsquat','barbellsquat','barbellbacksquat'],
  ['벤치프레스','바벨벤치프레스','플랫벤치프레스','플랫바벨벤치프레스','benchpress','barbellbenchpress','flatbenchpress','flatbarbellbenchpress'],
  ['랫풀다운','렛풀다운','랫풀','렛풀','latpulldown'],
  ['푸쉬업','푸시업','pushup','pressup'],
  ['힙쓰러스트','힙스러스트','hipthrust'],
  ['루마니안데드리프트','루마니안데드','romaniandeadlift','rdl'],
  ['사이드레터럴레이즈','사이드래터럴레이즈','측면레터럴레이즈','sidelateralraise','lateralraise']
];
const equivalentKey = value => {
  const key=normalizeAlias(value);
  const group=equivalentNames.find(names=>names.includes(key));
  return group ? group[0] : '';
};
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
export function buildExerciseSuggestions(insights,date) {
  if (insights?.status !== 'success' || insights.scheduleAsOf !== date || !Array.isArray(insights.exerciseLibrary)) return [];
  const result = new Map();
  for (const item of insights.exerciseLibrary) {
    const name = String(item?.name || '').trim(), key = normalizeName(name);
    if (!key || !validDate(item.lastDate) || item.lastDate > date) continue;
    const videoKey = name.toLowerCase().replace(/\s+/g,'');
    const guides = Object.hasOwn(insights.ptVideoGuides || {},videoKey) ? insights.ptVideoGuides[videoKey] : [];
    const video = Array.isArray(guides) && guides.some(g=>g && validDate(g.date) && g.date < date && (g.videoId || g.videoUrl));
    const prior=record=>record&&validDate(record.date)&&record.date<date&&Array.isArray(record.groups)?record:null;
    const entry = {name,ptRecord:prior(item.lastPtRecord),homeworkRecord:prior(item.lastHomeworkRecord),date:item.lastDate,ptDate:validDate(item.lastPtDate)&&item.lastPtDate<=date?item.lastPtDate:'',weight:item.lastWeight,reps:item.lastReps,video};
    if (!result.has(key) || result.get(key).date<=entry.date) result.set(key,entry);
  }
  return [...result.values()].sort((a,b)=>Number(Boolean(b.ptDate))-Number(Boolean(a.ptDate))||(b.ptDate||b.date).localeCompare(a.ptDate||a.date)||b.date.localeCompare(a.date)||a.name.localeCompare(b.name,'ko'));
}
export function filterExerciseSuggestions(entries,query,limit=6) {
  const key=normalizeName(query);
  const alias=equivalentKey(query);
  return entries.filter(e=>!key||normalizeName(e.name).includes(key)||(alias&&equivalentKey(e.name)===alias)).sort((a,b)=>{
    if(!key)return 0;
    const rank=e=>normalizeName(e.name)===key?0:normalizeName(e.name).startsWith(key)?1:normalizeName(e.name).includes(key)?2:alias&&equivalentKey(e.name)===alias?3:4;
    return rank(a)-rank(b);
  }).slice(0,limit);
}
export function formatRoutineReference(record) {
  if(!record)return '';
  const kind=record.type==='homework'?'개인운동':'PT';
  const groups=Array.isArray(record.groups)?record.groups:[];
  const numbers=groups.map(g=>[
    g.weight!==''&&g.weight!=null?g.weight+'kg':'중량 미기록',
    g.reps!==''&&g.reps!=null?g.reps+'회':'횟수 미기록',
    g.sets?g.sets+'세트':'세트 미기록'
  ].join(' × ')).join(' / ');
  const progress=record.type==='homework'?(record.completed===null?' · 완료 확인 안 됨':record.sets?' · '+record.completed+'/'+record.sets+'세트 완료':record.completed?' · '+record.completed+'세트 완료':' · 미완료'):'';
  return kind+' '+record.date.slice(5).replace('-','/')+' · '+numbers+progress;
}
// DOM nodes and textContent are used instead of interpolating member-entered names.
export function mountExerciseSuggestions(root,{input,onChoose}) {
  let entries=[],status='loading',locked=false;
  const heading=document.createElement('p');
  heading.className='text-[11px] font-bold text-[#475569]';
  heading.textContent='이 회원의 이전 운동';
  const list=document.createElement('div');
  list.className='grid grid-cols-1 gap-1';
  const feedback=document.createElement('p');
  feedback.className='text-[11px] text-[#64748B]';
  feedback.setAttribute('role','status');
  root.replaceChildren(heading,list,feedback);
  function render(){
    list.replaceChildren();
    if(status!=='ready'){feedback.textContent=status==='loading'?'이전 운동 불러오는 중…':status==='idle'?'회원을 선택하면 이전 운동이 표시됩니다.':'이전 운동을 불러오지 못했어요. 직접 입력할 수 있어요.';return;}
    const q=input.value.trim();
    const found=filterExerciseSuggestions(entries,q,q?6:3);
    feedback.textContent=found.length?'':(entries.length?'일치하는 운동이 없어요. 직접 입력할 수 있어요.':'이전 운동 기록이 없어요. 직접 입력할 수 있어요.');
    for(const item of found){
      const button=document.createElement('button');
      button.type='button';button.disabled=locked;
      button.className='tap-scale rounded-xl bg-white border border-[#E2E8F0] px-3 py-2 flex items-center justify-between gap-2 text-left w-full';
      const left=document.createElement('span');
      left.className='min-w-0 flex-1';
      const name=document.createElement('strong');
      name.className='block break-words text-[12px] text-[#111827]';
      name.textContent=item.name;
      const info=document.createElement('span');
      info.className='block text-[11px] text-[#475569]';
      const references=[item.ptRecord,item.homeworkRecord].filter(Boolean);
      left.append(name);
      if(references.length){for(const record of references){const line=document.createElement('span');line.className='block text-[11px] text-[#475569] break-words';line.textContent=formatRoutineReference(record);left.append(line);}}
      else {info.textContent=item.date.slice(5).replace('-','/')+' 최근 기록'+(item.weight!==''&&item.weight!=null?' · '+item.weight+'kg':'')+(item.reps!==''&&item.reps!=null?' × '+item.reps+'회':'');left.append(info);}
      button.append(left);
      if(item.video){const icon=document.createElement('span');icon.className='text-[11px] font-bold text-[#0F766E] shrink-0';icon.textContent='▶ PT 영상';button.append(icon);}
      const plus=document.createElement('span');plus.className='text-[#1D4ED8] font-bold shrink-0';plus.textContent='＋';plus.setAttribute('aria-hidden','true');button.append(plus);
      button.addEventListener('click',()=>{if(!locked)onChoose(item.name);});
      list.append(button);
    }
  }
  input.addEventListener('input',render);
  render();
  return {setEntries(value,nextStatus='ready'){entries=Array.isArray(value)?value:[];status=nextStatus;render();},setLocked(value){locked=!!value;render();},refresh:render};
}
