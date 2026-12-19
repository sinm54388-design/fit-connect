// Member-scoped exercise name suggestions. No data is persisted here.
const normalizeName = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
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
    const entry = {name,date:item.lastDate,ptDate:validDate(item.lastPtDate)&&item.lastPtDate<=date?item.lastPtDate:'',weight:item.lastWeight,reps:item.lastReps,video};
    if (!result.has(key) || result.get(key).date<=entry.date) result.set(key,entry);
  }
  return [...result.values()].sort((a,b)=>Number(Boolean(b.ptDate))-Number(Boolean(a.ptDate))||(b.ptDate||b.date).localeCompare(a.ptDate||a.date)||b.date.localeCompare(a.date)||a.name.localeCompare(b.name,'ko'));
}
export function filterExerciseSuggestions(entries,query,limit=6) {
  const key=normalizeName(query);
  return entries.filter(e=>!key||normalizeName(e.name).includes(key)).sort((a,b)=>{
    if(!key)return 0;
    const rank=e=>normalizeName(e.name)===key?0:normalizeName(e.name).startsWith(key)?1:2;
    return rank(a)-rank(b);
  }).slice(0,limit);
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
      info.textContent=item.date.slice(5).replace('-','/')+' 최근 기록'+(item.weight!==''&&item.weight!=null?' · '+item.weight+'kg':'')+(item.reps!==''&&item.reps!=null?' × '+item.reps+'회':'');
      left.append(name,info);button.append(left);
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
