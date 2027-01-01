'use strict';
(() => {
const $ = id => document.getElementById(id);
const chart = $('chart'), wrap = $('chart-wrap'), tooltip = $('chart-tooltip');
const list = $('incident-list'), status = $('register-status'), selection = $('chart-selection');
const filter = $('month-filter'), search = $('record-search');
const names = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const fmt = n => Math.round(n).toLocaleString('en-US');
const fmtDate = v => new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(v+'T00:00:00Z'));
const monthKey = i => data.monthKeys[i] || data.forecastMonths[i-data.months.length];
const monthLabel = i => {const k=monthKey(i);return k?names[Number(k.slice(5))-1]+' '+k.slice(0,4):'';};
const svgNS = 'http://www.w3.org/2000/svg';
let data, mode='all', selectedMonth=null, selectedRecord=null, visible=[], width=0, coords=[], points=[], guides=[];
let dayFilter=null, activeDay=null;
const dayChart=$('daily-chart'), dayScroll=$('daily-scroll'), dayInput=$('daily-date'), dayDetail=$('daily-detail');
const dayNodes=new Map(), dayCounts=new Map();
const dayMs=86400000, isoDay=t=>new Date(t).toISOString().slice(0,10);
const shortDay=d=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
function el(tag,attrs={},parent=chart,text) { const n=document.createElementNS(svgNS,tag); Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,String(v))); if(text!==undefined)n.textContent=text;parent.append(n);return n; }
function text(x,y,v,attrs={},parent=chart){return el('text',{x,y,'font-size':12,...attrs},parent,v)}
function pathOf(p){return p.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');}
function rowMonth(r){return mode==='all'?r.date.slice(0,7):r.month;}
function monthIndex(k){return k&&data.monthKeys.includes(k)?data.monthKeys.indexOf(k):null;}
function link(url,label){const a=document.createElement('a');a.textContent=label;try{const u=new URL(url);if(u.protocol!=='https:')return null;a.href=u.href;}catch{return null;}a.target='_blank';a.rel='noopener noreferrer';return a;}
function info(i){
 if(i>=data.months.length) return {head:monthLabel(i)+' · forecast',detail:fmt(data.forecast[i-data.months.length])+' projected public disclosures if the fitted trend continues. No observed incident records for this month.'};
 const count=data.months[i], month=monthKey(i);
 const r=selectedRecord && selectedRecord.month===month?selectedRecord:null;
 let detail=fmt(count)+' public case and campaign reports'+(data.monthDays[i]<data.monthTotalDays[i]?' through '+fmtDate(data.snapshot)+' (partial month, not a full-month count).':'.');
 if(r) detail+=' Selected: '+r.title+' ('+r.date+'). '+(r.evidence||'');
 else {const examples=data.cases.filter(c=>c.date.startsWith(month)).slice(0,2);if(examples.length)detail+=' Recent records: '+examples.map(e=>e.title).join(' • ')+'.';}
 return {head:monthLabel(i)+' · reported',detail};
}
function showTip(i,node){
 const val=info(i);tooltip.replaceChildren();
 const h=document.createElement('strong');h.textContent=val.head;if(i>=data.months.length)h.className='forecast-tooltip';
 const t=document.createElement('span');t.textContent=val.detail;tooltip.append(h,t);tooltip.hidden=false;
 const r=wrap.getBoundingClientRect(), b=node.getBoundingClientRect(), tw=tooltip.offsetWidth,th=tooltip.offsetHeight;
 const x=Math.max(4,Math.min(r.width-tw-4,b.left-r.left+b.width/2-tw/2));
 let y=b.top-r.top-th-12;if(y<4)y=b.bottom-r.top+10;
 y=Math.max(4,Math.min(r.height-th-4,y));tooltip.style.left=x+'px';tooltip.style.top=y+'px';
 for(const li of list.children) if(i<data.months.length&&li.dataset.month===monthKey(i))li.classList.add('hover-match');
}
function hideTip(){tooltip.hidden=true;list.querySelectorAll('.hover-match').forEach(n=>n.classList.remove('hover-match'));}
function updateHighlight(){
 dayNodes.forEach((node,day)=>{node.classList.toggle('active',day===activeDay);node.setAttribute('aria-pressed',String(day===activeDay));});
 points.forEach(p=>{const active=p.i===selectedMonth;p.node.classList.toggle('active',active);p.node.setAttribute('aria-pressed',String(active));});
 guides.forEach(g=>{const location=g.x(selectedMonth);g.node.setAttribute('x1',location??0);g.node.setAttribute('x2',location??0);g.node.style.display=location==null?'none':'';});
 for(const li of list.children){li.classList.toggle('selected',!!selectedRecord&&li.dataset.key===selectedRecord.key);li.classList.toggle('month-match',selectedMonth!==null&&selectedMonth<data.months.length&&li.dataset.month===monthKey(selectedMonth));const button=li.querySelector('.record-button');if(button)button.setAttribute('aria-pressed',String(li.classList.contains('selected')));}
}
function point(i,x,y,r=3.5,parent=chart){
 const inf=info(i), g=el('g',{class:'chart-point',tabindex:0,role:'button','aria-label':inf.head+'. '+inf.detail,'aria-pressed':'false','data-month':i},parent);
 el('title',{},g,inf.head+'. '+inf.detail);
 el('circle',{cx:x,cy:y,r:12,fill:'transparent',class:'hit'},g);
 el('circle',{cx:x,cy:y,r,fill:i<data.months.length?'var(--cyan)':'var(--orange)',stroke:i<data.months.length?'#0b0814':'var(--panel)','stroke-width':1.4,class:'dot'},g);
 points.push({i,node:g});
 g.addEventListener('mouseenter',()=>showTip(i,g));g.addEventListener('mouseleave',hideTip);
 g.addEventListener('focus',()=>showTip(i,g));g.addEventListener('blur',hideTip);
 g.addEventListener('click',()=>{selectMonth(i);showTip(i,g);});
 g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectMonth(i);showTip(i,g);}else if(e.key==='Escape')hideTip();});
}
function draw(){
 const available=wrap.clientWidth;if(!available||!data)return;
 const W=Math.max(280,Math.floor(available));if(W===width)return;width=W;
 const small=W<670,H=small?280:378;
 chart.replaceChildren();chart.setAttribute('viewBox','0 0 '+W+' '+H);chart.setAttribute('width',W);chart.setAttribute('height',H);
 el('title',{},chart,'Reported disclosures and one exponential forecast, '+monthLabel(0)+' to '+monthLabel(data.months.length+5));
 points=[];guides=[];coords=[];
 const L=small?43:65,R=W-(small?14:30),T=38,B=small?228:315;
 const max=Math.max(1000,Math.ceil(data.forecast[5]/2000)*2000);
 const last=data.months.length+5, anchor=data.anchorIndex; const X=i=>L+(R-L)*i/last, V=v=>B-(B-T)*v/max;
 const split=X(anchor);
 el('rect',{x:split,y:T-9,width:R-split+5,height:B-T+9,rx:5,fill:'#a78bfa',opacity:'.05'});
 text(L,19,small?'REPORTED':'REPORTED MONTHLY DISCLOSURES',{class:'plot-label','font-size':small?10:12});
 text(R,19,small?'FORECAST':'EXPONENTIAL FORECAST',{class:'projection-label','font-size':small?10:12,'text-anchor':'end'});
 const steps=small?4:6;
 for(let i=0;i<=steps;i++){const v=i*max/steps,y=V(v);el('line',{x1:L,x2:R,y1:y,y2:y,class:'axis'});text(L-7,y+4,fmt(v),{'text-anchor':'end','font-size':small?10:12});}
 el('line',{x1:split,x2:split,y1:T-10,y2:B,stroke:'var(--line)','stroke-dasharray':'4 6'});
 const guide=el('line',{x1:0,x2:0,y1:T,y2:B,class:'select-guide',style:'display:none'});guides.push({node:guide,x:i=>i==null?null:X(i)});
 el('path',{d:pathOf(data.months.map((v,i)=>[X(i),V(v)])),class:'actual-line'});

 const f=[];for(let j=0;j<=120;j++){let t=(last-anchor)*j/120;f.push([X(anchor+t),V(data.anchor*Math.exp(data.coefficient*t))]);}
 el('path',{d:pathOf(f),class:'forecast-line'});
 const ticks=small?[...new Set([0,3,6,9,anchor,data.months.length+2,last])].filter(i=>i<=last):Array.from({length:last+1},(_,i)=>i);
 ticks.forEach(i=>text(X(i),B+17,monthLabel(i).slice(0,3)+(i<data.months.length&&data.monthDays[i]<data.monthTotalDays[i]?'*':''),{'text-anchor':'middle','font-size':small?10:12}));
 for(let i=0;i<=last;){let y=monthKey(i).slice(0,4),j=i;while(j<last&&monthKey(j+1).slice(0,4)===y)j++;text((X(i)+X(j))/2,B+34,y,{'text-anchor':'middle',class:'plot-label','font-size':11});i=j+1;}
 data.months.forEach((v,i)=>point(i,X(i),V(v),small?2.8:3.5));
 data.forecast.forEach((v,j)=>{const i=data.months.length+j;point(i,X(i),V(v),small?3.5:4);if((!small&&[0,2,4,5].includes(j))||(small&&[2,5].includes(j)))text(X(i)-5,V(v)-10,fmt(v),{'text-anchor':'end',class:'projection-label','font-size':small?11:14});});
 if(!small){el('line',{x1:L,x2:L+26,y1:367,y2:367,class:'actual-line'});text(L+34,371,'Reported',{'font-size':12});el('line',{x1:L+130,x2:L+156,y1:367,y2:367,class:'forecast-line'});text(L+164,371,'Conditional forecast',{'font-size':12});}
 updateHighlight();
}
function dayDescription(day){
 const count=dayCounts.get(day)||0;
 return fmtDate(day)+': '+fmt(count)+' reported '+(count===1?'disclosure':'disclosures')+'.';
}
function dayPreview(day){
 const examples=data.cases.filter(r=>r.date===day).slice(0,2);
 dayDetail.textContent=dayDescription(day)+(selectedRecord && selectedRecord.date===day?' Selected: '+selectedRecord.title:examples.length?' '+examples.map(r=>r.title).join(' | '):' No source records for this date.');
}
function showActiveDay(){
 if(activeDay && dayNodes.has(activeDay)){
  dayInput.value=activeDay;dayPreview(activeDay);
 } else {
  dayInput.value='';dayDetail.textContent='Choose a date to explore its incidents.';
 }
 $('daily-register').hidden=!dayFilter;
}
function clearDay(){dayFilter=null;activeDay=null;showActiveDay();}
function centerDay(day){
 const marker=dayNodes.get(day);if(!marker)return;
 const box=marker.getBoundingClientRect(),view=dayScroll.getBoundingClientRect();
 dayScroll.scrollLeft+=box.left-view.left+box.width/2-view.width/2;
}
function selectDay(day){
 if(!dayNodes.has(day))return;
 mode='all';$('all-view').setAttribute('aria-pressed','true');$('named-view').setAttribute('aria-pressed','false');
 dayFilter=activeDay=day;selectedMonth=monthIndex(day.slice(0,7));selectedRecord=null;
 $('record-detail').hidden=true;filter.value=day.slice(0,7);search.value='';hideTip();
 showActiveDay();renderList();selection.textContent=dayDescription(day)+' Select an individual record below.';
}
function drawDaily(){
 const last=Date.parse(data.snapshot+'T00:00:00Z'),first=last-89*dayMs;
 const days=Array.from({length:90},(_,i)=>isoDay(first+i*dayMs));
 for(const day of days)dayCounts.set(day,0);
 data.cases.forEach(r=>{if(dayCounts.has(r.date))dayCounts.set(r.date,dayCounts.get(r.date)+1);});
 $('daily-panel').hidden=false;
 $('daily-range').textContent=fmtDate(days[0])+' to '+fmtDate(days.at(-1))+' | '+fmt([...dayCounts.values()].reduce((n,v)=>n+v,0))+' reported disclosures';
 dayInput.min=days[0];dayInput.max=days.at(-1);
 const step=44,L=40,R=22,H=210,T=18,B=174,W=L+step*90+R;
 const max=Math.max(5,Math.ceil(Math.max(...dayCounts.values())/5)*5);
 const X=i=>L+step*(i+.5),Y=v=>B-(B-T)*v/max;
 dayChart.setAttribute('viewBox','0 0 '+W+' '+H);dayChart.setAttribute('width',W);dayChart.setAttribute('height',H);
 el('title',{},dayChart,'90-day daily count of public disclosures');
 for(let i=0;i<=4;i++){const v=max*i/4,y=Y(v);el('line',{x1:L,x2:W-R,y1:y,y2:y,class:'axis'},dayChart);text(L-6,y+4,Number.isInteger(v)?fmt(v):v.toFixed(1),{'text-anchor':'end','font-size':11},dayChart);}
 el('path',{d:pathOf(days.map((d,i)=>[X(i),Y(dayCounts.get(d))])),class:'actual-line'},dayChart);
 days.forEach((day,i)=>{
  const x=X(i),y=Y(dayCounts.get(day));
  const g=el('g',{class:'day-point',tabindex:0,role:'button','aria-label':dayDescription(day),'aria-pressed':'false','data-day':day},dayChart);
  el('title',{},g,dayDescription(day));el('rect',{x:x-step/2,y:T,width:step,height:B-T+32,fill:'transparent',class:'day-hit'},g);
  el('circle',{cx:x,cy:y,r:4,fill:'var(--cyan)',stroke:'#0b0814','stroke-width':1.3,class:'dot'},g);
  text(x,y-9,fmt(dayCounts.get(day)),{'text-anchor':'middle',class:'plot-label','font-size':11},g);
  text(x,B+18,shortDay(day),{'text-anchor':'middle','font-size':10},g);
  dayNodes.set(day,g);
  g.addEventListener('mouseenter',()=>dayPreview(day));g.addEventListener('mouseleave',showActiveDay);
  g.addEventListener('focus',()=>dayPreview(day));g.addEventListener('blur',showActiveDay);
  g.addEventListener('click',()=>selectDay(day));
  g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectDay(day);}});
 });
 dayInput.addEventListener('change',()=>{if(dayNodes.has(dayInput.value)){selectDay(dayInput.value);centerDay(dayInput.value);}});
 $('daily-earlier').addEventListener('click',()=>dayScroll.scrollBy({left:-Math.max(44,dayScroll.clientWidth-44),behavior:'auto'}));
 $('daily-later').addEventListener('click',()=>dayScroll.scrollBy({left:Math.max(44,dayScroll.clientWidth-44),behavior:'auto'}));
 // Latest dates are visible immediately; earlier dates are one swipe or date jump away.
 dayScroll.scrollLeft=dayScroll.scrollWidth-dayScroll.clientWidth;
}
function renderList(){
 const term=search.value.trim().toLocaleLowerCase();let items=mode==='all'?data.cases:data.named;
 visible=items.filter(r=>(!dayFilter||r.date===dayFilter)&&(!filter.value||rowMonth(r)===filter.value)&&(!term||[r.title,r.description,r.date,r.role,r.evidence,r.caveat,r.attackDate].filter(Boolean).join(' ').toLocaleLowerCase().includes(term)));
 const fragment=document.createDocumentFragment();
 visible.forEach((r,index)=>{
  const key=mode==='all'?r.id:'named-'+data.named.indexOf(r);
  const li=document.createElement('li');li.dataset.key=key;li.dataset.month=rowMonth(r);li.dataset.title=r.title;
  const b=document.createElement('button');b.type='button';b.className='record-button';b.setAttribute('aria-pressed','false');
  const date=document.createElement('span');date.className='record-date';date.textContent=r.date;
  const title=document.createElement('span');title.className='record-title';title.textContent=mode==='all'?r.title:r.title+' — '+r.description;
  const meta=document.createElement('span');meta.className='record-meta';meta.textContent=mode==='all'?(r.role.startsWith('supplement:')?'CWU report: '+r.role.slice(12):'Tracker AI role: '+r.role):r.evidence+' · named index, not additional count';
  b.append(date,title,meta);b.addEventListener('click',()=>selectRecord(r,key,true));li.append(b);
  const source=link(r.url,'Source ↗');if(source){source.className='record-source';source.setAttribute('aria-label','Source for '+r.title);li.append(source);}
  fragment.append(li);
 });
 list.replaceChildren(fragment);list.scrollTop=0;
 status.textContent=fmt(visible.length)+' of '+fmt(items.length)+(mode==='all'?' disclosure records':' named organization/sector references (not additional cases)')+(dayFilter?' | '+fmtDate(dayFilter):filter.value?' · '+monthLabel(monthIndex(filter.value)):'')+'.';
 if(!visible.length){const no=document.createElement('li');no.textContent='No matching records. Try resetting the search or date/month filter.';list.append(no);}
 updateHighlight();
}
function recordDetails(r){
 const detail=$('record-detail');detail.replaceChildren();detail.hidden=false;
 const strong=document.createElement('strong');strong.textContent=r.title+' · '+r.date;
 const desc=document.createElement('span');desc.textContent=' '+(r.attackDate?'Attack/detection as reported: '+r.attackDate+'. ':'')+(r.caveat||r.description||'See the source record for attribution details.');detail.append(strong,desc);
}
function selectRecord(r,key,scroll){
 activeDay=dayNodes.has(r.date)?r.date:null;selectedMonth=monthIndex(rowMonth(r));selectedRecord={key,month:rowMonth(r),title:r.title,date:r.date,evidence:r.evidence||((r.role.startsWith('supplement:')?'CWU report: '+r.role.slice(12):'Tracker AI role: '+r.role))};
 selection.textContent=selectedMonth===null?'Selected named reference: '+r.title+' (report month unavailable).':'Selected: '+r.title+' · '+monthLabel(selectedMonth)+' ('+fmt(data.months[selectedMonth])+' reports). '+(mode==='named'?'Cross-reference, not an additional count.':'');
 recordDetails(r);updateHighlight();hideTip();showActiveDay();
 if(scroll){const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';if(activeDay){centerDay(activeDay);$('daily-panel').scrollIntoView({behavior,block:'start'});}else $('chart-panel').scrollIntoView({behavior,block:'start'});}
 // Show exact date in the daily chart and retain the monthly tooltip.
 const marker=points.filter(p=>p.i===selectedMonth).at(-1);if(marker && !activeDay && wrap.getBoundingClientRect().width)showTip(selectedMonth,marker.node);
}
function selectMonth(i){
 const wasDaily=!!dayFilter;clearDay();selectedMonth=i;selectedRecord=null;$('record-detail').hidden=true;
 if(i<data.months.length){filter.value=monthKey(i);search.value='';renderList();selection.textContent=monthLabel(i)+': '+fmt(data.months[i])+' reports. Corresponding records shown below.';}
 else {if(wasDaily){filter.value='';renderList();}selection.textContent=monthLabel(i)+': '+fmt(data.forecast[i-data.months.length])+' projected disclosures. Forecast only, no actual records; the historical register remains unchanged.';updateHighlight();}
}
function setMode(m){clearDay();mode=m;selectedRecord=null;$('record-detail').hidden=true;$('all-view').setAttribute('aria-pressed',String(m==='all'));$('named-view').setAttribute('aria-pressed',String(m==='named'));renderList();}
function reset(){clearDay();search.value='';filter.value='';selectedRecord=null;selectedMonth=null;$('record-detail').hidden=true;selection.textContent='Select a point or a record below to connect it with the chart.';hideTip();renderList();}
async function init(){
 try{
  const response=await fetch('data.json',{cache:'no-cache'});if(!response.ok)throw Error('Data response '+response.status);data=await response.json();
  if(data.cases.length!==data.count||data.months.reduce((a,b)=>a+b,0)!==data.count||new Set(data.cases.map(c=>c.id)).size!==data.count||data.forecast.length!==6||data.monthKeys.length!==data.months.length||data.forecastMonths.length!==6)throw Error('Data integrity check failed');
  $('metric-count').textContent=fmt(data.count);$('metric-forecast').textContent=fmt(data.forecast[5]);$('metric-forecast').nextElementSibling.textContent=monthLabel(data.months.length+5)+' if the trend continues';
  const previous=data.previousUpdate;
  if(previous && Number.isInteger(previous.count) && previous.count>=0 && Number.isFinite(Date.parse(previous.updatedAt))) {
   const delta=data.count-previous.count, dt=new Date(previous.updatedAt);
   const date=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/Los_Angeles'}).format(dt);
   const time=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/Los_Angeles',timeZoneName:'short'}).format(dt);
   $('metric-change').textContent=(delta>0?'+':'')+fmt(delta);
   $('metric-change-label').textContent=(delta>0?'Increase':delta<0?'Decrease':'No change')+' since '+date+' at '+time;
  } else {
   $('metric-change').textContent='—';$('metric-change-label').textContent='Previous update unavailable';
  }
  if(data.updatedAt && Number.isFinite(Date.parse(data.updatedAt))) {
   const dt=new Date(data.updatedAt);
   const date=new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'America/Los_Angeles'}).format(dt);
   const time=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/Los_Angeles',timeZoneName:'short'}).format(dt);
   $('last-updated').textContent=date+' at '+time;$('last-updated').dateTime=data.updatedAt;
  }
  $('source-date').textContent=fmtDate(data.snapshot);$('source-date').dateTime=data.snapshot;
  $('fit-note').textContent='Latest observed month: '+monthLabel(data.months.length-1)+', '+fmt(data.months.at(-1))+' reports through '+fmtDate(data.snapshot)+'. Fit uses '+(data.anchorIndex+1)+' completed months, anchored to '+monthLabel(data.anchorIndex)+': '+data.anchor.toFixed(2)+' x exp('+data.coefficient.toFixed(4)+'t). Partial months are not used as full counts. Reporting and attribution may change.';
  data.monthKeys.forEach((k,i)=>{const o=document.createElement('option');o.value=k;o.textContent=monthLabel(i);filter.append(o);});
  search.addEventListener('input',()=>{selectedRecord=null;$('record-detail').hidden=true;renderList();});
  filter.addEventListener('change',()=>{clearDay();selectedMonth=monthIndex(filter.value);selectedRecord=null;$('record-detail').hidden=true;selection.textContent=selectedMonth===null?'Showing all historical records.':monthLabel(selectedMonth)+': '+fmt(data.months[selectedMonth])+' reports.';hideTip();renderList();});
  $('clear-filter').addEventListener('click',reset);$('all-view').addEventListener('click',()=>setMode('all'));$('named-view').addEventListener('click',()=>setMode('named'));
  data.news.forEach(n=>{
   const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.textContent=n.title;b.addEventListener('click',()=>{const r=data.cases.find(c=>c.id===n.id);if(!r)return;setMode('all');filter.value=r.date.slice(0,7);search.value='';renderList();selectRecord(r,r.id,true);const row=Array.from(list.children).find(l=>l.dataset.key===r.id);if(row)list.scrollTop=Math.max(0,row.offsetTop-list.offsetTop);});
   const time=document.createElement('time');time.textContent=n.date;const p=document.createElement('p');p.textContent=n.detail;li.append(b,time,p);const a=link(n.url,'Read source update ↗');if(a)li.append(a);$('latest-news').append(li);
  });
  draw();drawDaily();renderList();new ResizeObserver(()=>{draw();}).observe(wrap);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip();});
  window.addEventListener('scroll',()=>{if(!selectedRecord)hideTip();},{passive:true});
 }catch(e){console.error('Threat Outlook data:',e);status.textContent='Source records unavailable.';$('register-error').hidden=false;const im=document.createElement('img');im.src='forecast.svg';im.alt='Static disclosure chart and conditional six-month forecast';im.className='fallback-chart';chart.replaceWith(im);}
}
init();
})();
