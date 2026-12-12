export async function renderWeightPanel(root,request,anchor,coach=false,onChange){
  let days=30, rows=[], edit=null, busy=false, sequence=0;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const button=(label,fn)=>{const b=el('button',label,'rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold');b.type='button';b.onclick=fn;return b;};
  const status=el('p','','text-sm text-gray-500');status.setAttribute('role','status');
  const controls=el('div',undefined,'flex gap-2');const chart=el('div',undefined,'space-y-2');const list=el('div',undefined,'space-y-2');
  const form=el('form',undefined,'space-y-2');const date=el('input');date.type='date';date.value=anchor;date.max=new Date(Date.now()+9*3600000).toISOString().slice(0,10);date.required=true;date.className='w-full p-3 border rounded-xl';
  const kg=el('input');kg.type='number';kg.inputMode='decimal';kg.min='0.1';kg.max='99999.9';kg.step='0.1';kg.required=true;kg.placeholder='예: 78.4';kg.className='w-full p-3 border rounded-xl';
  const save=el('button','체중 기록하기','w-full p-3 rounded-xl hero-navy text-white font-bold');save.type='submit';
  const cancel=button('새 기록',()=>{edit=null;date.value=anchor;kg.value='';save.textContent='체중 기록하기';});
  for(const n of [date,kg]){const l=el('label',n===date?'측정 날짜':'체중 (kg)','block text-sm font-bold');l.append(n);form.append(l);}form.append(save,cancel);
  root.replaceChildren(controls,status,chart,...(coach?[]:[form]),list);
  const setBusy=v=>{busy=v;root.querySelectorAll('button,input').forEach(n=>n.disabled=v);};
  const load=async()=>{const seq=++sequence;setBusy(true);status.textContent='불러오는 중…';try{const r=await request('weightList',{days});if(!root.isConnected||seq!==sequence)return;if(r.status!=='success')throw Error();rows=Array.isArray(r.records)?r.records:[];draw();status.textContent='';}catch{status.textContent='기록을 불러오지 못했어요. 다시 시도해 주세요.';}finally{if(seq===sequence)setBusy(false);}};
  controls.append(button('최근 7일',()=>{days=7;load();}),button('최근 30일',()=>{days=30;load();}),button('새로고침',load));
  function draw(){
    chart.replaceChildren();list.replaceChildren();
    const valid=rows.filter(r=>Number.isFinite(Number(r.weight_kg))&&/^\d{4}-\d{2}-\d{2}$/.test(r.recorded_on));
    chart.append(el('p',valid.length?'최근 '+valid.at(-1).recorded_on+' · '+Number(valid.at(-1).weight_kg).toFixed(1)+' kg':'아직 기록이 없어요','text-lg font-bold'));
    if(valid.length){
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 320 135');svg.setAttribute('role','img');svg.setAttribute('aria-label','날짜별 체중 기록 그래프');svg.style.width='100%';
      const vals=valid.map(r=>Number(r.weight_kg)),min=Math.min(...vals)-0.5,max=Math.max(...vals)+0.5;
      const start=Date.parse(anchor+'T00:00:00Z')-(days-1)*86400000;
      const pts=valid.map(r=>[42+265*(Date.parse(r.recorded_on+'T00:00:00Z')-start)/((days-1)*86400000),15+95*(max-Number(r.weight_kg))/(max-min)]);
      for(const [x,y] of pts){const c=document.createElementNS(svg.namespaceURI,'circle');c.setAttribute('cx',x);c.setAttribute('cy',y);c.setAttribute('r','4');c.setAttribute('fill','#0F766E');svg.append(c);}
      for(const [value,y] of [[max,15],[min,110]]){const t=document.createElementNS(svg.namespaceURI,'text');t.setAttribute('x','0');t.setAttribute('y',String(y));t.setAttribute('font-size','10');t.textContent=value.toFixed(1);svg.append(t);}
      chart.append(svg,el('p','측정일만 표시 · kg · '+days+'일','text-xs text-gray-500'));
    }
    for(const r of [...valid].reverse()){
      const line=el('div',undefined,'flex items-center justify-between gap-2 border-b py-2');line.append(el('span',r.recorded_on+' · '+Number(r.weight_kg).toFixed(1)+' kg','text-sm font-bold'));
      if(!coach){line.append(button('수정',()=>{edit=r;date.value=r.recorded_on;kg.value=r.weight_kg;save.textContent='수정 저장';kg.focus();}),button('삭제',async()=>{if(confirm(r.recorded_on+' 체중 기록을 삭제할까요?'))await mutate('weightDelete',{id:r.id,version:r.version});}));}list.append(line);
    }
  }
  async function mutate(action,payload){if(busy)return;setBusy(true);status.textContent='저장 중…';try{const r=await request(action,payload);if(r.status!=='success'){status.textContent='저장하지 못했어요. 중복 또는 변경된 기록인지 새로고침 후 확인해 주세요.';return;}edit=null;kg.value='';date.value=anchor;save.textContent='체중 기록하기';await load();onChange?.();}catch{status.textContent='응답을 확인하지 못했어요. 새로고침 후 기록을 확인해 주세요.';}finally{setBusy(false);}}
  form.onsubmit=e=>{e.preventDefault();const value=Number(kg.value);if(!date.value||!kg.value||!Number.isFinite(value)||value<=0)return;mutate(edit?'weightUpdate':'weightCreate',{recorded_on:date.value,weight_kg:value,...(edit?{id:edit.id,version:edit.version}:{})});};
  await load();
}

// Home quick entry keeps all measurements in the same private records API.
export async function renderQuickWeight(root,request,today,openHistory){
  const err=root.querySelector('[data-weight-status]'), content=root.querySelector('[data-weight-content]');
  const history=root.querySelector('[data-weight-history]'), badge=root.querySelector('[data-weight-badge]');
  let todayRow=null, busy=false, editing=false;
  if(!err||!content||!badge||!history)return;
  history.onclick=openHistory;
  const draw=()=>{
    if(!root.isConnected)return;
    badge.textContent=todayRow?'기록 완료':'';badge.classList.toggle('hidden',!todayRow);
    if(todayRow&&!editing){
      content.innerHTML='<div class="flex items-center justify-between gap-3 rounded-2xl bg-[#F5F5F0] px-4 py-3"><div class="min-w-0"><p class="text-[11px] font-medium text-[#64748B]">오늘 기록</p><div class="flex items-baseline gap-1"><strong class="text-[32px] leading-tight font-extrabold tracking-tight tabular-nums text-[#192D48]" data-weight-value></strong><span class="text-[13px] font-semibold text-[#64748B]">kg</span></div></div><button type="button" data-weight-edit class="tap-scale shrink-0 rounded-xl bg-white border border-[#DCE2EA] px-5 min-h-[44px] text-[13px] font-bold text-[#192D48]">수정</button></div>';
      content.querySelector('[data-weight-value]').textContent=Number(todayRow.weight_kg).toFixed(1);
      content.querySelector('[data-weight-edit]').onclick=()=>{editing=true;draw();content.querySelector('input')?.focus();};
      return;
    }
    content.innerHTML='<form class="flex items-center gap-3 rounded-2xl bg-[#F5F5F0] px-4 py-3"><label class="flex-1 min-w-0"><span class="block text-[11px] font-medium text-[#64748B]">현재 체중</span><span class="flex items-baseline gap-1"><input aria-label="오늘 체중 (kg)" inputmode="decimal" type="number" min="0.1" max="99999.9" step="0.1" required placeholder="00.0" class="min-w-0 w-full bg-transparent text-[32px] leading-tight font-extrabold tracking-tight tabular-nums outline-none text-[#192D48] placeholder:text-[#7086A3] focus-visible:ring-2 focus-visible:ring-[#7086A3] rounded-md"><span class="text-[13px] font-semibold text-[#64748B]">kg</span></span></label><button type="submit" class="tap-scale shrink-0 rounded-xl bg-[#192D48] px-4 min-h-[48px] text-[13px] font-extrabold text-white">기록하기</button></form>';
    const form=content.querySelector('form'),input=form.querySelector('input'),save=form.querySelector('button');
    if(todayRow)input.value=Number(todayRow.weight_kg).toFixed(1);
    form.onsubmit=async e=>{
      e.preventDefault();if(busy)return;
      const value=Number(input.value);
      if(!input.value||!Number.isFinite(value)||value<=0||Math.abs(value*10-Math.round(value*10))>1e-7){err.textContent='체중을 소수점 한 자리까지 입력해 주세요.';return;}
      busy=true;input.disabled=save.disabled=true;save.textContent='저장 중';err.textContent='';
      try{
        const payload={recorded_on:today,weight_kg:value,...(todayRow?{id:todayRow.id,version:todayRow.version}:{})};
        const res=await request(todayRow?'weightUpdate':'weightCreate',payload);
        if(res.status!=='success'||!res.record)throw Error('저장 실패');
        todayRow=res.record;editing=false;draw();err.textContent='오늘 체중이 저장됐어요.';
      }catch{err.textContent='저장 여부를 확인하지 못했어요. 기록 내역에서 확인해 주세요.';}
      finally{busy=false;input.disabled=save.disabled=false;save.textContent='기록하기';}
    };
  };
  try{
    const result=await request('weightList',{days:30});
    if(!root.isConnected)return;
    if(result.status!=='success')throw Error();
    const rows=Array.isArray(result.records)?result.records:[];
    todayRow=rows.find(r=>r.recorded_on===today)||null;
    const recent=rows.at(-1);
    err.textContent=recent&&recent.recorded_on!==today?'최근 기록 · '+recent.recorded_on.slice(5).replace('-','.')+' · '+Number(recent.weight_kg).toFixed(1)+' kg':'';
    draw();
  }catch{err.textContent='기록을 불러오지 못했어요.';content.innerHTML='<button type="button" data-weight-retry class="text-[13px] font-bold text-[#192D48]">다시 불러오기 ↻</button>';content.querySelector('button').onclick=()=>renderQuickWeight(root,request,today,openHistory);}
}
