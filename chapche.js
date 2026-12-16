
(()=>{
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const icon=(n,cls='')=>`<svg class="icon ${cls}"><use href="#i-${n}"/></svg>`;
const pad=n=>String(n).padStart(2,'0');
const uid=()=>globalThis.crypto?.randomUUID?.()||'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nl2br=s=>esc(s).replace(/\n/g,'<br>');
const clone=o=>JSON.parse(JSON.stringify(o));
const dateKey=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const localISO=d=>`${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parseDate=s=>new Date(s);
const dayStart=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const addMinutes=(d,n)=>new Date(d.getTime()+n*60000);
const addMonths=(d,n)=>{const x=new Date(d);x.setMonth(x.getMonth()+n);return x};
const minutesBetween=(a,b)=>Math.max(0,Math.round((b-a)/60000));
const sameDay=(a,b)=>dateKey(a)===dateKey(b);
const yen=n=>Math.round(n).toLocaleString('ja-JP');
const fmtTime=d=>`${pad(d.getHours())}:${pad(d.getMinutes())}`;
const week='日月火水木金土';
const fmtDate=d=>`${d.getMonth()+1}月${d.getDate()}日（${week[d.getDay()]}）`;
const typeInfo={class:{label:'授業',icon:'book',color:'#6480e8'},shift:{label:'バイト',icon:'briefcase',color:'#e99b51'},personal:{label:'私用',icon:'user',color:'#a472d2'},assignment:{label:'課題',icon:'file',color:'#df6871'},study:{label:'資格勉強',icon:'spark',color:'#2a9b83'}};
const DEFAULT_PERIODS={1:['09:00','10:40'],2:['10:55','12:35'],3:['13:15','14:55'],4:['15:10','16:50'],5:['17:00','18:40'],6:['18:50','20:30']};
const DEFAULT_SETTINGS={prep:45,universityTravel:25,yearlyLimit:1030000,alarmEnabled:true,notificationAsked:false,periods:clone(DEFAULT_PERIODS)};
const STORAGE='chapche-clean-v1'; // Keep the original key so existing user data survives the rename.
function createSeed(){
  const now=new Date();
  return {
    version:1,
    settings:clone(DEFAULT_SETTINGS),
    jobs:[],
    events:[],
    tasks:[],
    messages:[{id:uid(),role:'ai',html:'こんにちは！<b>Hibi</b>です。<br>予定の追加・確認・変更・削除を会話でお手伝いします。「明日18時から飲み会」「来週の空き時間は？」のように話しかけてください。足りない情報はこちらから質問します。<br><span style="font-size:10px;color:#718079">時間割やシフトは、画像ボタンからスクショを送るとAIが読み取ります。</span>',text:'こんにちは！Hibiです。予定の追加・確認・変更・削除を会話でお手伝いします。「明日18時から飲み会」「来週の空き時間は？」のように話しかけてください。足りない情報はこちらから質問します。時間割やシフトは、画像ボタンからスクショを送るとAIが読み取ります。',at:localISO(now)}],
    alarmFired:''
  };
}
function normalizeState(s){s.settings={...clone(DEFAULT_SETTINGS),...(s.settings||{})};const pp={};for(let p=1;p<=6;p++){const v=s.settings.periods?.[p];pp[p]=Array.isArray(v)&&/^\d{2}:\d{2}$/.test(v[0]||'')&&/^\d{2}:\d{2}$/.test(v[1]||'')?[v[0],v[1]]:clone(DEFAULT_PERIODS[p])}s.settings.periods=pp;if(!Array.isArray(s.messages))s.messages=[];return s}
function getPeriods(){return state?.settings?.periods||DEFAULT_PERIODS}
let state;try{const saved=JSON.parse(localStorage.getItem(STORAGE));state=saved&&saved.version===1&&Array.isArray(saved.events)&&Array.isArray(saved.jobs)&&Array.isArray(saved.tasks)?normalizeState(saved):createSeed()}catch(e){state=createSeed()}
let viewMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),selectedDate=dayStart(new Date()),activeView='calendar',currentImport=null,typing=false,pendingDeletion=null;
let lastMutationSnapshot=null;
function persist(){try{const safe={...state,messages:(state.messages||[]).map(m=>m.image?{...m,image:null}:m)};localStorage.setItem(STORAGE,JSON.stringify(safe));$('#saveState').textContent='保存しました';clearTimeout(persist.t);persist.t=setTimeout(()=>$('#saveState').textContent='自動保存',1200)}catch(e){$('#saveState').textContent='保存容量に注意'}}
function toast(text,warning=false){const el=document.createElement('div');el.className='toast';el.innerHTML=`${icon(warning?'alert':'check')}<span>${esc(text)}</span>`;$('#toastWrap').append(el);setTimeout(()=>el.remove(),3300)}
function eventDates(e){return{start:parseDate(e.start),end:parseDate(e.end)}}
function eventsOn(day){const k=dateKey(day);return state.events.filter(e=>dateKey(parseDate(e.start))===k).sort((a,b)=>parseDate(a.start)-parseDate(b.start))}
function eventCost(e){if(e.type!=='shift')return 0;const j=state.jobs.find(x=>x.id===e.jobId);if(!j)return 0;const {start,end}=eventDates(e);return Math.max(0,(minutesBetween(start,end)-(e.breakMinutes||0))/60*j.wage)}
function salaryFor(y,m){const list=state.events.filter(e=>{if(e.type!=='shift')return false;const d=parseDate(e.start);return d.getFullYear()===y&&d.getMonth()===m});const total=list.reduce((s,e)=>s+eventCost(e),0);const mins=list.reduce((s,e)=>{const x=eventDates(e);return s+minutesBetween(x.start,x.end)-(e.breakMinutes||0)},0);return{total,mins,count:list.length,list}}
function yearSalary(y){return state.events.reduce((s,e)=>e.type==='shift'&&parseDate(e.start).getFullYear()===y?s+eventCost(e):s,0)}
function overlaps(a,b){return a.start<b.end&&b.start<a.end}
function findConflicts(start,end,excludeId=null){return state.events.filter(e=>e.id!==excludeId&&(()=>{const x=eventDates(e);return overlaps({start,end},x)})())}
function alarmForDay(day){const from=dayStart(day),to=addDays(from,1);const list=state.events.filter(e=>{const d=parseDate(e.start);return d>=from&&d<to}).sort((a,b)=>parseDate(a.start)-parseDate(b.start));if(!list.length)return null;const event=list[0],start=parseDate(event.start);let travel=0;if(event.type==='class')travel=+state.settings.universityTravel||0;else if(event.type==='shift')travel=+(state.jobs.find(j=>j.id===event.jobId)?.travel||0);else if(event.location&&event.location!=='自宅')travel=+(event.travel||0);const prep=+state.settings.prep||0,wake=addMinutes(start,-travel-prep);return{event,start,travel,prep,wake}}function nextAlarm(){return alarmForDay(addDays(dayStart(new Date()),1))}
function switchView(name){activeView=name;$$('.view').forEach(v=>v.classList.toggle('active',v.id==='view-'+name));$$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.nav===name));if(name==='calendar'){renderSummary();renderCalendar()}if(name==='settings')renderSettings();if(name==='chat'){renderChat();setTimeout(()=>$('#chatInput').focus(),100)}window.scrollTo({top:0,behavior:'smooth'})}
$$('[data-nav]').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.nav)));
$('#topAlarmBtn').addEventListener('click',()=>switchView('settings'));
function renderSummary(){const now=new Date(),s=salaryFor(now.getFullYear(),now.getMonth());$('#monthSalary').textContent=yen(s.total);$('#monthHours').textContent=`${(s.mins/60).toFixed(1).replace('.0','')}時間`;$('#monthShifts').textContent=`${s.count}シフト`;const ys=yearSalary(now.getFullYear()),limit=+state.settings.yearlyLimit||1030000,remain=Math.max(0,limit-ys),pct=Math.min(100,ys/limit*100);$('#incomeRemaining').textContent=yen(remain)+'円';$('#incomeYearTotal').textContent=`今年の登録分 ${yen(ys)}円`;$('#incomePercent').textContent=Math.round(pct)+'%';$('#incomeRing').style.strokeDashoffset=314.16*(1-pct/100);const a=nextAlarm(),on=state.settings.alarmEnabled;$('#alarmStatus').textContent=on?'自動計算 ON':'停止中';$('#toggleAlarmBtn').querySelector('span').textContent=on?'ON':'OFF';if(a){$('#alarmTime').textContent=fmtTime(a.wake);$('#alarmMeta').textContent=`明日の${a.event.title} ${fmtTime(a.start)}開始 · 移動${a.travel}分＋準備${a.prep}分`;$('#sideAlarmTime').textContent=fmtTime(a.wake);$('#sideAlarmMeta').textContent=`${fmtTime(a.start)} ${a.event.title}`}else{$('#alarmTime').textContent='--:--';$('#alarmMeta').textContent='明日の予定がまだありません';$('#sideAlarmTime').textContent='--:--';$('#sideAlarmMeta').textContent='明日の予定なし'}const upcoming=state.events.filter(e=>['assignment','study'].includes(e.type)&&parseDate(e.start)>now).length;$('#aiInsight').innerHTML=upcoming?`課題を最優先に、今後の空き時間へ<b>${upcoming}コマ</b>の学習枠を確保しています。` : '課題や資格の目標をチャットに送ると、空き時間へ学習枠を自動配置します。';}
function renderCalendar(){$('#monthTitle').textContent=`${viewMonth.getFullYear()}年${viewMonth.getMonth()+1}月`;const first=new Date(viewMonth.getFullYear(),viewMonth.getMonth(),1),start=addDays(first,-first.getDay()),today=dayStart(new Date());let html='';for(let i=0;i<42;i++){const d=addDays(start,i),evs=eventsOn(d),types=[...new Set(evs.map(e=>e.type))];html+=`<button class="day-cell ${d.getMonth()!==viewMonth.getMonth()?'other':''} ${sameDay(d,today)?'today':''} ${sameDay(d,selectedDate)?'selected':''}" data-date="${dateKey(d)}" aria-label="${fmtDate(d)} ${evs.length}件"><span class="day-number">${d.getDate()}</span><span class="dots">${types.slice(0,4).map(t=>`<i class="dot" style="background:${typeInfo[t].color}"></i>`).join('')}</span></button>`}$('#calendarGrid').innerHTML=html;$$('.day-cell').forEach(b=>b.addEventListener('click',()=>{selectedDate=new Date(b.dataset.date+'T00:00:00');if(selectedDate.getMonth()!==viewMonth.getMonth())viewMonth=new Date(selectedDate.getFullYear(),selectedDate.getMonth(),1);renderCalendar();renderTimeline()}));renderTimeline()}
function renderTimeline(){const today=dayStart(new Date());$('#selectedDateTitle').textContent=sameDay(selectedDate,today)?'今日のスケジュール':sameDay(selectedDate,addDays(today,1))?'明日のスケジュール':`${fmtDate(selectedDate)}の予定`;const list=eventsOn(selectedDate);$('#selectedDateSub').textContent=`${selectedDate.getFullYear()}年 · ${list.length}件の予定`;if(!list.length){$('#timeline').innerHTML=`<div class="empty"><div class="empty-icon">${icon('calendar')}</div><p>この日の予定はありません</p><button class="soft-btn" id="emptyAdd">チャットで追加</button></div>`;$('#emptyAdd').onclick=()=>switchView('chat');return}$('#timeline').innerHTML=list.map(e=>{const{start,end}=eventDates(e),info=typeInfo[e.type],cost=eventCost(e);return`<button class="schedule-item" data-event="${e.id}" style="--event-color:${info.color}"><span class="event-time"><b>${fmtTime(start)}</b><span>${fmtTime(end)}</span></span><span class="event-rail"><i></i></span><span class="event-body"><span class="event-title">${esc(e.title)}<span class="type-tag">${info.label}</span></span><span class="event-meta">${e.location?`<span>${icon('pin')}${esc(e.location)}</span>`:''}${e.type==='shift'?`<span>${icon('yen')}+${yen(cost)}円</span>`:''}</span></span></button>`}).join('');$$('.schedule-item').forEach(b=>b.addEventListener('click',()=>openEvent(b.dataset.event)))}
function renderAll(){renderSummary();renderCalendar();if(activeView==='settings')renderSettings()}
function focusCalendarDate(value){const d=value instanceof Date?new Date(value):parseDate(value);if(isNaN(d))return;selectedDate=dayStart(d);viewMonth=new Date(d.getFullYear(),d.getMonth(),1)}
$('#prevMonth').onclick=()=>{viewMonth=new Date(viewMonth.getFullYear(),viewMonth.getMonth()-1,1);renderCalendar()};$('#nextMonth').onclick=()=>{viewMonth=new Date(viewMonth.getFullYear(),viewMonth.getMonth()+1,1);renderCalendar()};$('#todayBtn').onclick=()=>{const n=new Date();selectedDate=dayStart(n);viewMonth=new Date(n.getFullYear(),n.getMonth(),1);renderCalendar()};$('#addScheduleBtn').onclick=()=>switchView('chat');
function openEvent(id){const e=state.events.find(x=>x.id===id);if(!e)return;const{start,end}=eventDates(e),info=typeInfo[e.type],job=state.jobs.find(j=>j.id===e.jobId);$('#eventDetailContent').innerHTML=`<div class="dialog-head"><span style="font-size:11px;color:var(--muted)">予定の詳細</span><button class="dialog-close" data-close="eventDialog">${icon('x')}</button></div><div class="dialog-body" style="--event-color:${info.color}"><div class="event-detail-icon">${icon(info.icon)}</div><div class="event-detail"><h2>${esc(e.title)}</h2><span class="type-tag" style="font-size:9px;background:color-mix(in srgb,var(--event-color) 12%,white);color:var(--event-color);padding:3px 7px;border-radius:6px">${info.label}</span><div class="detail-list"><div class="detail-line">${icon('calendar')}<span>日付</span><b>${fmtDate(start)}</b></div><div class="detail-line">${icon('clock')}<span>時間</span><b>${fmtTime(start)} – ${fmtTime(end)}</b></div>${e.location?`<div class="detail-line">${icon('pin')}<span>場所</span><b>${esc(e.location)}</b></div>`:''}${job?`<div class="detail-line">${icon('yen')}<span>給料</span><b>約${yen(eventCost(e))}円（時給${yen(job.wage)}円）</b></div>`:''}<div class="detail-line">${icon('file')}<span>登録元</span><b>${esc(e.source||'Hibi')}</b></div></div></div></div><div class="dialog-foot"><button class="soft-btn danger" id="deleteEvent">${icon('trash')}削除</button><button class="primary-btn" data-close="eventDialog">閉じる</button></div>`;$('#eventDialog').showModal();$('#deleteEvent').onclick=()=>{state.events=state.events.filter(x=>x.id!==id);persist();$('#eventDialog').close();renderAll();toast('予定を削除しました')}}
document.addEventListener('click',e=>{const c=e.target.closest('[data-close]');if(c)$('#'+c.dataset.close)?.close()});
function renderPeriodSettings(){const pp=getPeriods();$('#periodSettings').innerHTML=[1,2,3,4,5,6].map(p=>`<div class="period-row"><b>${p}限</b><input type="time" id="period${p}Start" value="${pp[p][0]}" aria-label="${p}限 開始"><span>〜</span><input type="time" id="period${p}End" value="${pp[p][1]}" aria-label="${p}限 終了"></div>`).join('');for(let p=1;p<=6;p++){const update=()=>{const s=$('#period'+p+'Start').value,e=$('#period'+p+'End').value;if(!s||!e||e<=s){toast('終了時刻は開始時刻より後にしてください',true);renderPeriodSettings();return}state.settings.periods[p]=[s,e];persist();toast(`${p}限を ${s}–${e} に保存しました`)};$('#period'+p+'Start').addEventListener('change',update);$('#period'+p+'End').addEventListener('change',update)}}
function renderSettings(){renderPeriodSettings();$('#prepInput').value=state.settings.prep;$('#universityTravelInput').value=state.settings.universityTravel;$('#yearLimitInput').value=state.settings.yearlyLimit;$('#alarmEnabledInput').checked=state.settings.alarmEnabled;$('#jobList').innerHTML=state.jobs.length?state.jobs.map(j=>`<div class="job-item"><i class="job-color" style="background:${j.color}"></i><div class="job-info"><b>${esc(j.name)}</b><span>自宅から ${j.travel}分</span></div><div class="job-wage">${yen(j.wage)}円/h</div><div class="job-actions"><button data-edit-job="${j.id}" aria-label="編集">${icon('edit')}</button><button data-delete-job="${j.id}" aria-label="削除">${icon('trash')}</button></div></div>`).join(''):'<div class="help" style="padding:12px 2px">バイト先はまだ登録されていません。「バイト先を追加」から登録してください。</div>';$$('[data-edit-job]').forEach(b=>b.onclick=()=>openJob(b.dataset.editJob));$$('[data-delete-job]').forEach(b=>b.onclick=()=>deleteJob(b.dataset.deleteJob));$('#dataStats').textContent=`${state.events.length}件の予定 · ${state.tasks.length}件の目標 · この端末に保存`;if('Notification' in window&&Notification.permission==='granted')$('#notificationBtn').textContent='通知は許可済み'}
['prep','universityTravel','yearlyLimit'].forEach(k=>{const id={prep:'#prepInput',universityTravel:'#universityTravelInput',yearlyLimit:'#yearLimitInput'}[k];$(id).addEventListener('change',e=>{state.settings[k]=Math.max(0,+e.target.value||0);persist();renderSummary();toast('設定を保存しました')})});$('#alarmEnabledInput').addEventListener('change',e=>{state.settings.alarmEnabled=e.target.checked;persist();renderSummary();toast(e.target.checked?'自動アラームをONにしました':'自動アラームをOFFにしました')});$('#toggleAlarmBtn').onclick=()=>{state.settings.alarmEnabled=!state.settings.alarmEnabled;persist();renderSummary();toast(state.settings.alarmEnabled?'自動アラームをONにしました':'自動アラームをOFFにしました')};
function openJob(id){const j=state.jobs.find(x=>x.id===id);$('#jobId').value=j?.id||'';$('#jobName').value=j?.name||'';$('#jobWage').value=j?.wage||1200;$('#jobTravel').value=j?.travel??20;$('#jobColor').value=j?.color||'#e99b51';$('#jobDialog').showModal();setTimeout(()=>$('#jobName').focus(),100)}$('#addJobBtn').onclick=()=>openJob();$('#jobForm').addEventListener('submit',e=>{e.preventDefault();const id=$('#jobId').value,data={id:id||uid(),name:$('#jobName').value.trim(),wage:+$('#jobWage').value,travel:+$('#jobTravel').value,color:$('#jobColor').value};if(!data.name||data.wage<=0)return;if(id){const i=state.jobs.findIndex(j=>j.id===id);state.jobs[i]={...state.jobs[i],...data}}else state.jobs.push(data);persist();$('#jobDialog').close();renderSettings();renderSummary();toast('バイト先を保存しました')});function deleteJob(id){if(state.events.some(e=>e.jobId===id)){toast('このバイト先のシフトがあるため削除できません',true);return}if(confirm('このバイト先を削除しますか？')){state.jobs=state.jobs.filter(j=>j.id!==id);persist();renderSettings();toast('バイト先を削除しました')}}
function addMessage(m){state.messages.push({id:uid(),at:localISO(new Date()),...m});state.messages=state.messages.slice(-80)}
function renderChat(){const box=$('#chatMessages');box.innerHTML=state.messages.map(m=>`<div class="message ${m.role}">${m.role==='ai'?`<div class="message-avatar">${icon('spark')}</div>`:''}<div class="bubble">${m.role==='user'?(m.image&&/^data:image\//.test(m.image)?`<img class="attachment-img" src="${m.image}" alt="送信した画像">`:'')+nl2br(m.text||''):m.html}</div><span class="message-time">${fmtTime(parseDate(m.at))}</span></div>`).join('')+(typing?`<div class="message ai"><div class="message-avatar">${icon('spark')}</div><div class="bubble"><div class="typing"><i></i><i></i><i></i></div></div></div>`:'');requestAnimationFrame(()=>box.scrollTop=box.scrollHeight)}
function resultCard(title,sub){return`<div class="chat-result"><b>${title}</b><span>${sub}</span></div>`}
function findFreeSlot(day,duration,deadline=null,preferEvening=false){const now=new Date();let ws=new Date(day.getFullYear(),day.getMonth(),day.getDate(),8,0),we=new Date(day.getFullYear(),day.getMonth(),day.getDate(),22,0);if(sameDay(day,now))ws=new Date(Math.max(ws.getTime(),Math.ceil((now.getTime()+30*60000)/900000)*900000));if(deadline&&sameDay(day,deadline))we=new Date(Math.min(we.getTime(),deadline.getTime()));if(we-ws<duration*60000)return null;const busy=eventsOn(day).map(eventDates).filter(x=>x.start<we&&x.end>ws).sort((a,b)=>a.start-b.start);let cursor=ws,slots=[];for(const b of busy){const end=b.end>we?we:b.end;if(b.start>cursor)slots.push({start:new Date(cursor),end:new Date(Math.min(b.start,we))});if(end>cursor)cursor=end;if(cursor>=we)break}if(cursor<we)slots.push({start:new Date(cursor),end:new Date(we)});slots=slots.filter(s=>s.end-s.start>=duration*60000);if(!slots.length)return null;let slot=slots[0];if(preferEvening){const evening=slots.find(s=>s.start.getHours()>=17);if(evening)slot=evening}return{start:slot.start,end:addMinutes(slot.start,duration)}}
function scheduleAssignment(task){let remaining=task.estimateMinutes,sessions=[],deadline=parseDate(task.deadline);const days=[];for(let i=0;i<35;i++){const day=addDays(dayStart(new Date()),i);if(day>deadline)break;days.push(day)}const sessionCount=Math.max(1,Math.ceil(task.estimateMinutes/90)),standard=Math.max(30,Math.ceil(task.estimateMinutes/sessionCount/15)*15);for(let pass=0;pass<4&&remaining>0;pass++){for(const day of days){if(remaining<=0)break;const duration=Math.min(standard,remaining),slot=findFreeSlot(day,duration,deadline,false);if(!slot)continue;const loc=slot.start.getHours()<18?'大学図書館':'自宅';const e={id:uid(),type:'assignment',title:task.title,start:localISO(slot.start),end:localISO(slot.end),location:loc,taskId:task.id,source:'AI自動割り振り'};state.events.push(e);sessions.push(e);remaining-=duration;task.scheduledMinutes=(task.scheduledMinutes||0)+duration}}return{sessions,remaining}}
function scheduleGoal(task,totalMinutes){const now=new Date(),deadline=parseDate(task.deadline),days=Math.max(1,Math.ceil((dayStart(deadline)-dayStart(now))/86400000));const daily=Math.max(15,Math.round(totalMinutes/days)),units=Math.floor(totalMinutes/15);let sessions=[],remaining=totalMinutes,carry=0;for(let i=0;i<Math.min(days,366)&&remaining>0;i++){const day=addDays(dayStart(now),i);if(day>deadline)break;const dayUnits=Math.floor((i+1)*units/days)-Math.floor(i*units/days);let wanted=dayUnits*15+carry;if(wanted<=0)continue;wanted=Math.min(wanted,remaining);const planned=Math.min(wanted,90);let slot=findFreeSlot(day,planned,null,true);if(!slot&&planned>30)slot=findFreeSlot(day,30,null,true);if(!slot){carry=wanted;continue}const duration=Math.min(planned,remaining,minutesBetween(slot.start,slot.end));const e={id:uid(),type:'study',title:task.title,start:localISO(slot.start),end:localISO(addMinutes(slot.start,duration)),location:slot.start.getHours()<18?'大学図書館':'自宅',taskId:task.id,source:'AI自動割り振り'};state.events.push(e);sessions.push(e);remaining-=duration;carry=Math.max(0,wanted-duration)}task.scheduledMinutes=(task.scheduledMinutes||0)+(totalMinutes-remaining);return{sessions,remaining,daily}}
function chatEscape(s){return esc(String(s??''))}
function chatEventLine(e){const{start,end}=eventDates(e),info=typeInfo[e.type]||{label:'予定'};return`${fmtDate(start)} ${fmtTime(start)}–${fmtTime(end)} · ${chatEscape(e.title)}（${info.label}）${e.location?' · '+chatEscape(e.location):''}`}
function chatEventList(list,numbered=false){return`<ol style="margin:7px 0;padding-left:23px">${list.map((e,i)=>`<li style="margin:4px 0">${numbered?`<b>${i+1}.</b> `:''}${chatEventLine(e)}</li>`).join('')}</ol>`}
function updateTaskScheduledMinutes(taskId){if(!taskId)return;const task=state.tasks.find(t=>t.id===taskId);if(!task)return;task.scheduledMinutes=state.events.filter(e=>e.taskId===taskId).reduce((sum,e)=>{const{start,end}=eventDates(e);return sum+minutesBetween(start,end)},0)}
function deleteEventById(id){const e=state.events.find(x=>x.id===id);if(!e)return null;state.events=state.events.filter(x=>x.id!==id);if(e.taskId)updateTaskScheduledMinutes(e.taskId);return e}
function freeSlots(day){const start=new Date(day.getFullYear(),day.getMonth(),day.getDate(),8,0),end=new Date(day.getFullYear(),day.getMonth(),day.getDate(),22,0),busy=eventsOn(day).map(eventDates).filter(x=>x.start<end&&x.end>start).sort((a,b)=>a.start-b.start);let cursor=start,slots=[];for(const b of busy){const bs=b.start<start?start:b.start,be=b.end>end?end:b.end;if(bs-cursor>=30*60000)slots.push({start:new Date(cursor),end:new Date(bs)});if(be>cursor)cursor=be;if(cursor>=end)break}if(end-cursor>=30*60000)slots.push({start:new Date(cursor),end:new Date(end)});return slots}
/* AI chat (ai& API via server.py) */
const AI_ENDPOINT='/api/chat',AI_MAX_ROUNDS=8,AI_HISTORY_LIMIT=20,EVENT_TYPES=Object.keys(typeInfo);
class AIError extends Error{}
const AI_ERR={network:'AIに接続できませんでした。server.py を起動して http://localhost:8787 から開いてください。',config:'AIの設定が完了していません。.env の AIAND_API_KEY を設定して server.py を再起動してください。',bad:'AIの応答を処理できませんでした。もう一度お試しください。'};
async function aiRequest(body){
  let res;
  try{res=await fetch(AI_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}catch(e){throw new AIError(AI_ERR.network)}
  if(res.status===503)throw new AIError(AI_ERR.config);
  if(!res.ok){const text=await res.text().catch(()=>'');console.error('ai& API error',res.status,text);throw new AIError(`AIの応答でエラーが発生しました（${res.status}）。時間をおいてもう一度お試しください。`)}
  let data;try{data=await res.json()}catch(e){throw new AIError(AI_ERR.bad)}
  const message=data?.choices?.[0]?.message;
  if(!message)throw new AIError(AI_ERR.bad);
  return message;
}
function aiParseLocal(s){const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(s||''));if(!m)return null;const d=new Date(+m[1],+m[2]-1,+m[3],+m[4],+m[5]);return isNaN(d)?null:d}
function aiParseDay(s){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s||''));if(!m)return null;const d=new Date(+m[1],+m[2]-1,+m[3]);return isNaN(d)?null:d}
function aiEventJSON(e){return{id:e.id,type:e.type,title:e.title,start:e.start,end:e.end,location:e.location||'',job_id:e.jobId||null}}
function aiPlain(html){return new DOMParser().parseFromString(String(html||''),'text/html').body.textContent.trim()}
function aiConflictBox(list){return list.length?`<div class="warning-box">⚠ ${list.map(x=>chatEscape(x.title)).join('、')}と重複しています。</div>`:''}
function aiSystemPrompt(){
  const now=new Date(),pp=getPeriods(),tz=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const jobs=state.jobs.length?state.jobs.map(j=>`${j.id} / ${j.name} / 時給${j.wage}円 / 移動${j.travel||0}分`).join('\n'):'未登録';
  const from=addDays(dayStart(now),-7),to=addDays(dayStart(now),31);
  const events=state.events.filter(e=>{const d=parseDate(e.start);return d>=from&&d<to}).sort((a,b)=>parseDate(a.start)-parseDate(b.start)).slice(0,80).map(e=>`${e.id} | ${e.type} | ${e.title} | ${e.start}〜${e.end} | ${e.location||''}`).join('\n')||'なし';
  const periods=[1,2,3,4,5,6].map(p=>`${p}限 ${pp[p][0]}-${pp[p][1]}`).join('、');
  return `あなたは予定管理アプリ Hibi の AI秘書です。現在は ${localISO(now)}（${week[now.getDay()]}曜）、タイムゾーンは ${tz} です。
予定種別: class=授業、shift=バイト、personal=私用、assignment=課題、study=資格勉強。
時限表: ${periods}。
バイト先一覧（id / name / 時給 / 移動分）:
${jobs}
直近の予定（今日-7日〜今日+30日、id | type | title | start〜end | location）:
${events}

ルール:
- 日本語で短く、プレーンテキストで答える（Markdown・表・HTMLは使わない）。
- ツールに渡す日時は "YYYY-MM-DDTHH:MM"（タイムゾーンなしのローカル時刻）、日付は "YYYY-MM-DD"。「明日」「来週火曜」などは現在日時から計算する。
- 予定の追加には日付・開始時刻・タイトルが必要。日付か開始時刻が不明・曖昧なときはツールを呼ばずに質問する。終了時刻の指定がなければ開始の1時間後にし、返答でそう伝える。「3限」などは時限表の時刻を使う。
- バイト（shift）は job_id が必須。バイト先を特定できなければ質問する。未登録ならマイページでの登録を案内する。
- 既存予定の変更・削除には必ず id を使う。分からなければ list_events で探し、候補が複数ならユーザーに選んでもらう。id を推測で作らない。
- delete_events を呼ぶと画面に確認ボタンが出る。削除されるのはユーザーがボタンを押したとき。「確認ボタンを押してください」と伝える。
- 締切のある課題は add_assignment、資格・勉強の目標は add_study_goal を使う（空き時間に自動で割り振られる）。所要時間の目安はレポート500字あたり30分。不明なら課題は120分。
- ツール結果に conflicts があれば、重複している予定名を伝える。
- 「元に戻して」と言われたら undo_last_change を呼ぶ。
- ツール結果で成功していない操作を「完了した」と言わない。`;
}
function aiHistory(){
  const out=[];
  for(const m of state.messages.slice(-AI_HISTORY_LIMIT)){
    const role=m.role==='user'?'user':'assistant';
    const content=role==='user'?(m.text||''):(m.text||aiPlain(m.html));
    if(!content.trim())continue;
    const last=out[out.length-1];
    if(last&&last.role===role)last.content+='\n'+content;
    else out.push({role,content});
  }
  while(out.length&&out[0].role==='assistant')out.shift();
  return out;
}
const AI_TOOLS=[
  {type:'function',function:{name:'list_events',description:'期間内の予定を検索する。from/to は YYYY-MM-DD（両端を含む）。',parameters:{type:'object',properties:{from:{type:'string'},to:{type:'string'},type:{type:'string',enum:EVENT_TYPES},keyword:{type:'string'}},required:['from','to']}}},
  {type:'function',function:{name:'find_free_slots',description:'08:00〜22:00 の空き時間を日ごとに返す。',parameters:{type:'object',properties:{from:{type:'string'},to:{type:'string'},min_minutes:{type:'integer'}},required:['from','to']}}},
  {type:'function',function:{name:'add_event',description:'予定を1件追加する。',parameters:{type:'object',properties:{type:{type:'string',enum:EVENT_TYPES},title:{type:'string'},start:{type:'string'},end:{type:'string'},location:{type:'string'},job_id:{type:'string'},break_minutes:{type:'integer'}},required:['type','title','start','end']}}},
  {type:'function',function:{name:'update_event',description:'既存予定を id で更新する。',parameters:{type:'object',properties:{id:{type:'string'},type:{type:'string',enum:EVENT_TYPES},title:{type:'string'},start:{type:'string'},end:{type:'string'},location:{type:'string'},job_id:{type:'string'},break_minutes:{type:'integer'}},required:['id']}}},
  {type:'function',function:{name:'delete_events',description:'既存予定の削除確認を出す。実際の削除はユーザーが確認ボタンを押したとき。',parameters:{type:'object',properties:{ids:{type:'array',items:{type:'string'}}},required:['ids']}}},
  {type:'function',function:{name:'add_assignment',description:'締切のある課題を登録し、空き時間に自動で割り振る。',parameters:{type:'object',properties:{title:{type:'string'},deadline:{type:'string'},estimate_minutes:{type:'integer'}},required:['title','deadline','estimate_minutes']}}},
  {type:'function',function:{name:'add_study_goal',description:'資格・勉強の目標を登録し、空き時間に自動で割り振る。',parameters:{type:'object',properties:{title:{type:'string'},deadline:{type:'string'},total_minutes:{type:'integer'}},required:['title','deadline','total_minutes']}}},
  {type:'function',function:{name:'get_salary',description:'指定年月のバイト給料の概算を返す。',parameters:{type:'object',properties:{year:{type:'integer'},month:{type:'integer',minimum:1,maximum:12}},required:['year','month']}}},
  {type:'function',function:{name:'undo_last_change',description:'直前の変更を取り消す。',parameters:{type:'object',properties:{}}}}
];
function aiValidateEvent(args,current){
  const type=args.type??current?.type;
  if(!EVENT_TYPES.includes(type))return{error:'type が不正です'};
  const title=args.title!==undefined?String(args.title).trim():current?.title;
  if(!title)return{error:'title が空です'};
  const start=args.start!==undefined?aiParseLocal(args.start):current?parseDate(current.start):null;
  const end=args.end!==undefined?aiParseLocal(args.end):current?parseDate(current.end):null;
  if(!start||!end)return{error:'start/end は YYYY-MM-DDTHH:MM で指定してください'};
  if(end<=start)return{error:'end は start より後にしてください'};
  return{type,title,start,end};
}
function aiFindJob(jobId){
  if(!state.jobs.length)return{error:'バイト先が未登録です。マイページで登録するよう案内してください'};
  const job=state.jobs.find(j=>j.id===jobId);
  if(!job)return{error:'job_id が不正です',jobs:state.jobs.map(j=>({id:j.id,name:j.name}))};
  return{job};
}
function aiRunTool(name,args,turn){
  if(name==='list_events'){
    const from=aiParseDay(args.from),to=aiParseDay(args.to);
    if(!from||!to)return{error:'from/to は YYYY-MM-DD で指定してください'};
    const end=addDays(to,1),keyword=String(args.keyword||'').trim().toLowerCase();
    const list=state.events.filter(e=>{const d=parseDate(e.start);return d>=from&&d<end}).filter(e=>!args.type||e.type===args.type).filter(e=>!keyword||(e.title+' '+(e.location||'')).toLowerCase().includes(keyword)).sort((a,b)=>parseDate(a.start)-parseDate(b.start));
    return{count:list.length,truncated:list.length>100,events:list.slice(0,100).map(aiEventJSON)};
  }
  if(name==='find_free_slots'){
    let from=aiParseDay(args.from),to=aiParseDay(args.to);
    if(!from||!to)return{error:'from/to は YYYY-MM-DD で指定してください'};
    if(to<from)[from,to]=[to,from];
    const days=Math.min(31,Math.round((dayStart(to)-dayStart(from))/86400000)+1),min=Math.max(0,+args.min_minutes||0),out=[];
    for(let i=0;i<days;i++){
      const day=addDays(from,i),slots=freeSlots(day).filter(s=>(s.end-s.start)/60000>=min);
      out.push({date:dateKey(day),slots:slots.map(s=>({start:fmtTime(s.start),end:fmtTime(s.end)}))});
    }
    return{window:'08:00-22:00',days:out};
  }
  if(name==='add_event'){
    const v=aiValidateEvent(args,null);if(v.error)return v;
    const{type,title,start,end}=v;let job=null;
    if(type==='shift'){const r=aiFindJob(args.job_id);if(r.error)return r;job=r.job}
    let location=args.location!==undefined?String(args.location).trim():(job?.name||'');
    if(job)location=location||job.name;
    const e={id:uid(),type,title,start:localISO(start),end:localISO(end),location,source:'AIチャット'};
    if(job){e.jobId=job.id;e.breakMinutes=Math.max(0,Math.round(+args.break_minutes||0))}
    const conflicts=findConflicts(start,end);
    state.events.push(e);turn.focus=e.start;
    turn.cards.push(resultCard('追加：'+chatEscape(title),`${fmtDate(start)} ${fmtTime(start)}–${fmtTime(end)}${location?' · '+chatEscape(location):''}${job?` · 見込み +${yen(eventCost(e))}円`:''}`)+aiConflictBox(conflicts));
    turn.log.push(`追加 ${e.id} ${title} ${e.start}〜${e.end}`);
    return{ok:true,event:aiEventJSON(e),conflicts:conflicts.map(aiEventJSON)};
  }
  if(name==='update_event'){
    const e=state.events.find(x=>x.id===args.id);if(!e)return{error:'id の予定が見つかりません'};
    const oldStart=parseDate(e.start),oldEnd=parseDate(e.end),duration=minutesBetween(oldStart,oldEnd);
    const type=args.type!==undefined?args.type:e.type;
    if(!EVENT_TYPES.includes(type))return{error:'type が不正です'};
    const title=args.title!==undefined?String(args.title).trim():e.title;
    if(!title)return{error:'title が空です'};
    const start=args.start!==undefined?aiParseLocal(args.start):oldStart;
    let end=args.end!==undefined?aiParseLocal(args.end):(args.start!==undefined?(start&&addMinutes(start,duration)):oldEnd);
    if(!start||!end)return{error:'start/end は YYYY-MM-DDTHH:MM で指定してください'};
    if(end<=start)return{error:'end は start より後にしてください'};
    const v={type,title,start,end};
    let job=null;const nextType=v.type;
    if(nextType==='shift'){const r=aiFindJob(args.job_id!==undefined?args.job_id:e.jobId);if(r.error)return r;job=r.job}
    const oldTime=e.start,oldEndISO=e.end;
    e.type=nextType;e.title=v.title;e.start=localISO(v.start);e.end=localISO(v.end);
    if(args.location!==undefined)e.location=String(args.location);
    if(nextType==='shift'){e.jobId=job.id;if(args.location===undefined&&!e.location)e.location=job.name;if(args.break_minutes!==undefined)e.breakMinutes=Math.max(0,Math.round(+args.break_minutes||0))}
    else{delete e.jobId;delete e.breakMinutes}
    if(e.taskId&&(e.start!==oldTime||e.end!==oldEndISO))updateTaskScheduledMinutes(e.taskId);
    const conflicts=findConflicts(parseDate(e.start),parseDate(e.end),e.id);
    turn.focus=e.start;
    turn.cards.push(resultCard('変更：'+chatEscape(e.title),chatEventLine(e))+aiConflictBox(conflicts));
    turn.log.push(`変更 ${e.id} ${e.title} ${e.start}〜${e.end}`);
    return{ok:true,event:aiEventJSON(e),conflicts:conflicts.map(aiEventJSON)};
  }
  if(name==='delete_events'){
    const ids=Array.isArray(args.ids)?[...new Set(args.ids)].filter(id=>state.events.some(e=>e.id===id)):[];
    if(!ids.length)return{error:'該当する予定がありません'};
    const list=ids.map(id=>state.events.find(e=>e.id===id));
    const pid=uid();pendingDeletion={id:pid,ids};
    turn.cards.push(`<!--confirm:${pid}--><div class="chat-confirm">次の${list.length}件を削除しますか？${chatEventList(list)}<div class="chat-confirm-actions"><button type="button" class="primary-btn" data-confirm-delete="${pid}">削除する</button><button type="button" class="soft-btn" data-cancel-delete="${pid}">やめる</button></div></div><!--/confirm:${pid}-->`);
    turn.log.push(`削除確認待ち ${ids.join(',')}`);
    return{status:'awaiting_user_confirmation',events:list.map(aiEventJSON)};
  }
  if(name==='add_assignment'){
    const title=String(args.title||'').trim();if(!title)return{error:'title が空です'};
    let d=aiParseLocal(args.deadline);if(!d){const day=aiParseDay(args.deadline);if(day)d=new Date(day.getFullYear(),day.getMonth(),day.getDate(),23,59)}
    if(!d)return{error:'deadline は YYYY-MM-DDTHH:MM で指定してください'};
    if(d<=new Date())return{error:'締切が過去です'};
    const estimateMinutes=Math.min(6000,Math.max(15,Math.round(+args.estimate_minutes||0)));
    const task={id:uid(),type:'assignment',title,deadline:localISO(d),estimateMinutes,scheduledMinutes:0,createdAt:localISO(new Date())};
    state.tasks.push(task);const{sessions,remaining}=scheduleAssignment(task);turn.focus=sessions.length?sessions[0].start:task.deadline;
    const list=sessions.slice(0,3).map(s=>`<li>${chatEventLine(s)}</li>`).join('');
    turn.cards.push(resultCard('課題：'+chatEscape(title),`締切 ${fmtDate(d)} ${fmtTime(d)} · ${sessions.length}コマ配置`)+(list?`<ul style="margin:7px 0;padding-left:23px">${list}</ul>`:'')+(remaining?`<div class="warning-box">空き時間が足りず、あと${remaining}分は未配置です。</div>`:''));
    turn.log.push(`課題 ${task.id} ${title} ${sessions.length}コマ`);
    return{ok:true,task_id:task.id,sessions:sessions.map(aiEventJSON),unscheduled_minutes:remaining};
  }
  if(name==='add_study_goal'){
    const title=String(args.title||'').trim();if(!title)return{error:'title が空です'};
    const day=aiParseDay(args.deadline);if(!day)return{error:'deadline は YYYY-MM-DD で指定してください'};
    const d=new Date(day.getFullYear(),day.getMonth(),day.getDate(),22,0),total=Math.min(30000,Math.max(15,Math.round(+args.total_minutes||0)));
    const task={id:uid(),type:'goal',title,deadline:localISO(d),estimateMinutes:total,scheduledMinutes:0,createdAt:localISO(new Date())};
    state.tasks.push(task);const{sessions,remaining,daily}=scheduleGoal(task,total);turn.focus=sessions.length?sessions[0].start:task.deadline;
    const list=sessions.slice(0,3).map(s=>`<li>${chatEventLine(s)}</li>`).join('');
    turn.cards.push(resultCard('勉強：'+chatEscape(title),`締切 ${fmtDate(d)} · ${sessions.length}コマ配置`)+(list?`<ul style="margin:7px 0;padding-left:23px">${list}</ul>`:'')+(remaining?`<div class="warning-box">空き時間が足りず、あと${remaining}分は未配置です。</div>`:''));
    turn.log.push(`勉強 ${task.id} ${title} ${sessions.length}コマ`);
    return{ok:true,task_id:task.id,sessions_count:sessions.length,first_sessions:sessions.slice(0,5).map(aiEventJSON),daily_minutes:daily,unscheduled_minutes:remaining};
  }
  if(name==='get_salary'){
    const year=+args.year,month=+args.month;
    if(!Number.isInteger(year)||!Number.isInteger(month)||month<1||month>12)return{error:'year/month が不正です'};
    const s=salaryFor(year,month-1),by={};
    s.list.forEach(e=>{const j=state.jobs.find(x=>x.id===e.jobId),name=j?.name||'その他';by[name]=(by[name]||0)+eventCost(e)});
    return{year,month,total_yen:Math.round(s.total),hours:Math.round(s.mins/60*10)/10,shifts:s.count,by_job:Object.entries(by).map(([name,yen])=>({name,yen:Math.round(yen)})),yearly_total_yen:Math.round(yearSalary(year)),yearly_limit_yen:+state.settings.yearlyLimit||1030000,note:'交通費・税金・深夜割増を含まない概算'};
  }
  if(name==='undo_last_change'){
    if(!lastMutationSnapshot)return{error:'元に戻せる操作がありません'};
    state.events=clone(lastMutationSnapshot.events);state.tasks=clone(lastMutationSnapshot.tasks);lastMutationSnapshot=null;pendingDeletion=null;turn.undone=true;
    turn.cards.push(resultCard('元に戻しました','直前の操作を取り消しました'));turn.log.push('元に戻す');
    return{ok:true};
  }
  return{error:'unknown tool'};
}
async function aiTurn(){
  const turn={cards:[],log:[],focus:null,undone:false},before={events:clone(state.events),tasks:clone(state.tasks)};
  const messages=[{role:'system',content:aiSystemPrompt()},...aiHistory()];let reply='',error='';
  try{for(let round=0;;round++){
    if(round>=AI_MAX_ROUNDS)throw new AIError(AI_ERR.bad);
    const msg=await aiRequest({messages,tools:AI_TOOLS}),calls=Array.isArray(msg.tool_calls)?msg.tool_calls:[];
    if(!calls.length){reply=String(msg.content||'').trim();break}
    const a={role:'assistant',content:msg.content??null,tool_calls:calls};if(msg.reasoning_content)a.reasoning_content=msg.reasoning_content;messages.push(a);
    for(const c of calls){let args=null;try{args=JSON.parse(c.function?.arguments||'{}')}catch(e){}
      const result=args&&typeof args==='object'?aiRunTool(c.function?.name,args,turn):{error:'arguments を JSON として読めません'};
      messages.push({role:'tool',tool_call_id:c.id,content:JSON.stringify(result)})}
  }}catch(err){console.error('AI error',err);error=err instanceof AIError?err.message:AI_ERR.bad}
  const changed=JSON.stringify(before.events)!==JSON.stringify(state.events)||JSON.stringify(before.tasks)!==JSON.stringify(state.tasks);
  if(changed){if(!turn.undone)lastMutationSnapshot=before;if(turn.focus)focusCalendarDate(turn.focus);persist();renderAll()}
  const shown=error||reply;
  addMessage({role:'ai',html:(shown?nl2br(shown):'')+turn.cards.join('')||nl2br(AI_ERR.bad),text:(shown||'')+(turn.log.length?'\n[操作ログ] '+turn.log.join(' / '):'')});
}
function aiReplaceConfirm(pid,label){
  const re=new RegExp(`<!--confirm:${pid}-->[\\s\\S]*?<!--/confirm:${pid}-->`,'g');
  for(const m of state.messages){if(m.html&&m.html.includes(`<!--confirm:${pid}-->`)){m.html=m.html.replace(re,`<div class="chat-confirm-done">${esc(label)}</div>`)}}
}
function aiResolveDeletion(pid,confirmed){
  if(typing){toast('AIの応答中です。少し待ってください',true);return}
  if(!pendingDeletion||pendingDeletion.id!==pid){
    aiReplaceConfirm(pid,'期限切れの確認です');toast('この確認は期限切れです。もう一度AIに依頼してください',true);persist();renderChat();return;
  }
  const ids=pendingDeletion.ids;pendingDeletion=null;
  if(!confirmed){aiReplaceConfirm(pid,'キャンセルしました');addMessage({role:'ai',html:'削除をキャンセルしました。',text:'削除をキャンセルしました。'})}
  else{
    const before={events:clone(state.events),tasks:clone(state.tasks)},removed=ids.map(deleteEventById).filter(Boolean);
    if(removed.length){lastMutationSnapshot=before;focusCalendarDate(removed[0].start)}
    aiReplaceConfirm(pid,`${removed.length}件を削除しました`);
    addMessage({role:'ai',html:`<strong>${removed.length}件</strong>の予定を削除しました。${chatEventList(removed)}`,text:`${removed.length}件の予定を削除しました。\n[操作ログ] 削除: ${removed.map(e=>e.id+' '+e.title+' '+e.start).join(' / ')}`});
  }
  persist();renderAll();renderChat();
}
function aiCheckHealth(){
  const el=$('#aiStatus');if(!el)return;
  fetch('/api/health').then(r=>r.ok?r.json():Promise.reject()).then(d=>{
    const online=!!d.configured;
    el.textContent=online?'オンライン':d.ok?'AI未設定':'AI未接続';
    el.classList.toggle('offline',!online);
  }).catch(()=>{el.textContent='AI未接続';el.classList.add('offline')});
}
function aiShrinkImage(dataUrl){
  return new Promise(resolve=>{
    const img=new Image();
    img.onload=()=>{
      try{
        const longest=Math.max(img.naturalWidth,img.naturalHeight);
        if(longest<=2000&&dataUrl.length<4e6){resolve(dataUrl);return}
        const scale=longest>2000?2000/longest:1,canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/jpeg',0.85));
      }catch(e){resolve(dataUrl)}
    };
    img.onerror=()=>resolve(dataUrl);
    img.src=dataUrl;
  });
}
function aiParseJSON(text){
  const s=String(text||'').replace(/```(?:json)?/gi,'').trim(),start=s.indexOf('{'),end=s.lastIndexOf('}');
  if(start<0||end<start)throw new AIError('画像の読み取り結果を解釈できませんでした。');
  try{return JSON.parse(s.slice(start,end+1))}catch(e){throw new AIError('画像の読み取り結果を解釈できませんでした。')}
}
async function aiReadSchedule(kind,dataUrl){
  const pp=getPeriods(),periods=[1,2,3,4,5,6].map(p=>`${p}限 ${pp[p][0]}-${pp[p][1]}`).join('／');
  const jobNames=state.jobs.map(j=>j.name).join('、')||'なし';
  const prompt=kind==='class'
    ?`この画像は大学の時間割です。各コマを読み取り、JSONだけを出力してください。形式: {"rows":[{"title":"科目名","weekday":1,"period":1,"room":"教室"}]}。weekday は 0=日〜6=土、period は 1〜6。時限の時刻: ${periods}。読めないコマは含めないでください。`
    :`この画像はアルバイトのシフト表です。今日は ${dateKey(new Date())} です。各勤務を読み取り、JSONだけを出力してください。形式: {"rows":[{"date":"YYYY-MM-DD","job":"バイト先名（不明なら空文字）","start":"HH:MM","end":"HH:MM","break_minutes":0}]}。年が無ければ今日以降で最も近い日付にしてください。登録済みバイト先: ${jobNames}。`;
  const message=await aiRequest({messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:await aiShrinkImage(dataUrl)}}]}]});
  const data=aiParseJSON(message.content),rows=Array.isArray(data.rows)?data.rows:[],out=[];
  for(const r of rows){
    if(kind==='class'){
      const toInt=v=>typeof v==='number'&&Number.isInteger(v)?v:(typeof v==='string'&&/^\d+$/.test(v.trim())?+v:null);
      const title=String(r?.title||'').trim(),weekday=toInt(r?.weekday),period=toInt(r?.period);
      if(!title||weekday===null||weekday<0||weekday>6||period===null||period<1||period>6)continue;
      out.push({title,weekday,period,room:typeof r.room==='string'?r.room:''});
    }else{
      const date=String(r?.date||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(date))continue;
      const norm=v=>{const m=/^(\d{1,2}):(\d{2})$/.exec(String(v||''));if(!m||+m[1]>23||+m[2]>59)return null;return pad(+m[1])+':'+m[2]};
      const start=norm(r?.start),end=norm(r?.end);if(!start||!end)continue;
      const name=String(r?.job||'').trim();let job=state.jobs.find(j=>j.name===name);if(!job&&name)job=state.jobs.find(j=>j.name.includes(name)||name.includes(j.name));
      if(!job&&state.jobs.length===1)job=state.jobs[0];
      out.push({date,jobId:job?.id||'',start,end,breakMinutes:Math.max(0,Math.round(+r?.break_minutes||0))});
    }
  }
  return out;
}function setChatSending(flag){typing=flag;const btn=$('#sendBtn');btn.disabled=flag;btn.setAttribute('aria-busy',String(flag))}
async function sendChat(){if(typing)return;const input=$('#chatInput'),text=input.value.trim();if(!text){input.focus();return}addMessage({role:'user',text});input.value='';input.style.height='auto';setChatSending(true);persist();renderChat();try{await aiTurn()}catch(err){console.error(err);addMessage({role:'ai',html:nl2br(AI_ERR.bad),text:AI_ERR.bad})}finally{setChatSending(false);persist();renderChat()}}
$('#chatMessages').addEventListener('click',e=>{const ok=e.target.closest('[data-confirm-delete]'),cancel=e.target.closest('[data-cancel-delete]');if(ok)aiResolveDeletion(ok.dataset.confirmDelete,true);else if(cancel)aiResolveDeletion(cancel.dataset.cancelDelete,false)});
$('#sendBtn').addEventListener('click',sendChat);$('#chatForm').addEventListener('submit',e=>{e.preventDefault();sendChat()});$$('.suggestion').forEach(b=>b.addEventListener('click',()=>{if(typing)return;$('#chatInput').value=b.textContent;sendChat()}));setChatSending(false);
$('#chatInput').addEventListener('input',e=>{e.target.style.height='auto';e.target.style.height=Math.min(e.target.scrollHeight,100)+'px'});$('#chatInput').addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Enter'&&!e.shiftKey&&innerWidth>760){e.preventDefault();sendChat()}});
/* Screenshot import (AI vision) */
$('#attachBtn').onclick=()=>$('#attachmentDialog').showModal();let importKind='class';$$('[data-import]').forEach(b=>b.onclick=()=>{importKind=b.dataset.import;$('#attachmentDialog').close();$('#imageFileInput').value='';$('#imageFileInput').click()});$('#imageFileInput').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;if(file.size>12*1024*1024){toast('12MB以下の画像を選んでください',true);return}const dataUrl=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file)});addMessage({role:'user',text:`${importKind==='class'?'時間割':'シフト'}のスクショ`,image:dataUrl});persist();renderChat();switchView('chat');openImport(importKind,dataUrl)});
function emptyClassRow(){return{title:'',weekday:1,period:1,room:''}}
function fillImportRows(rows,message){if(!currentImport)return;currentImport.rows=rows;renderImportRows(rows);const status=$('#ocrStatus');status.className='ocr-status';status.textContent=message||`${rows.length}件を自動入力しました。内容を確認してください。`}
async function openImport(kind,dataUrl){const token=currentImport={kind,rows:[]};$('#importTitle').textContent=kind==='class'?'時間割の内容を確認':'シフトの内容を確認';$('#importPreview').src=dataUrl;$('#ocrStatus').className='ocr-status';$('#ocrStatus').textContent='画像をAIで読み取っています…';renderImportCommon(kind);renderImportRows([]);$('#importDialog').showModal();let rows=[];
  try{rows=await aiReadSchedule(kind,dataUrl);if(currentImport!==token)return;if(rows.length)fillImportRows(rows,`${rows.length}件をAIで読み取りました。内容を確認してください。`);else{$('#ocrStatus').classList.add('warn');$('#ocrStatus').textContent='画像から予定を読み取れませんでした。画像を見ながら入力してください。'}}
  catch(err){if(currentImport!==token)return;console.error('image read error',err);$('#ocrStatus').classList.add('warn');$('#ocrStatus').textContent=err instanceof AIError?err.message:'画像の読み取りに失敗しました。'}
  if(kind==='shift'&&!state.jobs.length){$('#ocrStatus').classList.add('warn');$('#ocrStatus').textContent+='　※先にマイページでバイト先と時給を登録すると、シフトと給料を紐づけられます。'}if(!rows.length)rows.push(kind==='class'?emptyClassRow():{date:dateKey(addDays(new Date(),1)),jobId:state.jobs[0]?.id||'',start:'17:00',end:'22:00',breakMinutes:0});currentImport.rows=rows;renderImportRows(rows)}
function renderImportCommon(kind){if(kind==='class'){const d=addDays(new Date(),1),pp=getPeriods(),times=[1,2,3,4,5,6].map(p=>`${p}限 ${pp[p][0]}–${pp[p][1]}`).join('／');$('#importCommon').innerHTML=`<div class="import-common"><div class="field"><label>繰り返しの開始日</label><input type="date" id="termStart" value="${dateKey(d)}"></div><div class="field"><label>週数</label><input type="number" id="termWeeks" min="1" max="30" value="26"></div></div><div class="help" style="margin:-4px 0 8px">初期値は半年（26週）。時限：${times}</div>`}else $('#importCommon').innerHTML='<p class="help" style="margin:0 0 10px">日付・勤務時間・バイト先を確認してください。給料は登録済みの時給で自動計算されます。</p>'}
function renderImportRows(rows){const kind=currentImport.kind;$('#importRows').innerHTML=rows.map((r,i)=>{if(kind==='class')return`<div class="import-row class-row" data-row="${i}"><div><label>科目名</label><input data-k="title" value="${esc(r.title)}" placeholder="経済学入門" required></div><div><label>曜日</label><select data-k="weekday">${[1,2,3,4,5,6,0].map(d=>`<option value="${d}" ${+r.weekday===d?'selected':''}>${week[d]}曜</option>`).join('')}</select></div><div><label>時限</label><select data-k="period">${[1,2,3,4,5,6].map(p=>`<option value="${p}" ${+r.period===p?'selected':''}>${p}限 ${getPeriods()[p][0]}–${getPeriods()[p][1]}</option>`).join('')}</select></div><div><label>教室</label><input data-k="room" value="${esc(r.room||'')}" placeholder="301"></div><button type="button" class="remove-row" aria-label="行を削除">${icon('trash')}</button></div>`;return`<div class="import-row shift-row" data-row="${i}"><div><label>日付</label><input data-k="date" type="date" value="${r.date}" required></div><div><label>バイト先</label><select data-k="jobId">${state.jobs.map(j=>`<option value="${j.id}" ${r.jobId===j.id?'selected':''}>${esc(j.name)}</option>`).join('')}</select></div><div><label>開始</label><input data-k="start" type="time" value="${r.start}" required></div><div><label>終了</label><input data-k="end" type="time" value="${r.end}" required></div><div><label>休憩(分)</label><input data-k="breakMinutes" type="number" min="0" step="15" value="${r.breakMinutes||0}"></div><button type="button" class="remove-row" aria-label="行を削除">${icon('trash')}</button></div>`}).join('');$$('#importRows [data-k]').forEach(el=>el.addEventListener('input',()=>{const row=el.closest('[data-row]'),i=+row.dataset.row;currentImport.rows[i][el.dataset.k]=el.type==='number'||el.tagName==='SELECT'&&el.dataset.k!=='jobId'?+el.value:el.value}));$$('#importRows .remove-row').forEach(b=>b.onclick=()=>{b.closest('[data-row]').remove();currentImport.rows.splice(+b.closest('[data-row]').dataset.row,1);renderImportRows(currentImport.rows)})}
$('#addImportRow').onclick=()=>{currentImport.rows.push(currentImport.kind==='class'?{title:'',weekday:1,period:1,room:''}:{date:dateKey(addDays(new Date(),1)),jobId:state.jobs[0]?.id||'',start:'17:00',end:'22:00',breakMinutes:0});renderImportRows(currentImport.rows)};$('#importForm').addEventListener('submit',e=>{e.preventDefault();if(!currentImport)return;let added=0,conflicts=0;const rows=currentImport.rows;if(currentImport.kind==='class'){const start=new Date($('#termStart').value+'T00:00:00'),weeks=+$('#termWeeks').value||15;rows.forEach(r=>{if(!r.title?.trim())return;const pp=getPeriods(),p=pp[r.period||1]||DEFAULT_PERIODS[1];for(let w=0;w<weeks;w++){const base=addDays(start,w*7),d=addDays(base,(+r.weekday-base.getDay()+7)%7),s=new Date(`${dateKey(d)}T${p[0]}:00`),en=new Date(`${dateKey(d)}T${p[1]}:00`);if(state.events.some(x=>x.type==='class'&&x.title===r.title&&x.start===localISO(s)))continue;conflicts+=findConflicts(s,en).length;state.events.push({id:uid(),type:'class',title:r.title.trim(),start:localISO(s),end:localISO(en),location:r.room||'',source:'スクショ取込'});added++}})}else{rows.forEach(r=>{if(!r.date||!r.start||!r.end)return;const job=state.jobs.find(j=>j.id===r.jobId);if(!job)return;let s=new Date(`${r.date}T${r.start}:00`),en=new Date(`${r.date}T${r.end}:00`);if(en<=s)en=addDays(en,1);if(state.events.some(x=>x.type==='shift'&&x.jobId===job.id&&x.start===localISO(s)))return;conflicts+=findConflicts(s,en).length;state.events.push({id:uid(),type:'shift',title:`${job.name} シフト`,start:localISO(s),end:localISO(en),jobId:job.id,location:job.name,breakMinutes:+r.breakMinutes||0,source:'スクショ取込'});added++})}if(!added){toast('登録できる行がありません。入力を確認してください',true);return}persist();$('#importDialog').close();selectedDate=dayStart(parseDate(state.events[state.events.length-1].start));viewMonth=new Date(selectedDate.getFullYear(),selectedDate.getMonth(),1);renderAll();switchView('calendar');const msg=`<strong>${added}件</strong>をカレンダーに登録しました。${conflicts?`<div class="warning-box">⚠ ${conflicts}件の重複候補があります。カレンダーで確認してください。</div>`:'重複は見つかりませんでした。'}`;addMessage({role:'ai',html:msg});persist();toast(`${added}件の予定を登録しました`)});
/* alarm, ICS and data */
function icsDate(d){return d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')}function download(name,content,type='text/plain'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}function alarmICS(){const a=nextAlarm();if(!a){toast('明日の予定がないため、アラームを作成できません',true);return}const start=a.wake,end=addMinutes(start,10),stamp=icsDate(new Date());const text=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Hibi//AI Schedule Secretary//JP','CALSCALE:GREGORIAN','BEGIN:VEVENT',`UID:${uid()}@hibi.local`,`DTSTAMP:${stamp}`,`DTSTART:${icsDate(start)}`,`DTEND:${icsDate(end)}`,'SUMMARY:起床アラーム｜Hibi',`DESCRIPTION:${a.event.title} ${fmtTime(a.start)}開始\\n移動${a.travel}分＋準備${a.prep}分`,'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:起きる時間です','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n');download(`hibi-alarm-${dateKey(start)}.ics`,text,'text/calendar;charset=utf-8');toast('アラーム用ICSを書き出しました')}$('#downloadAlarmBtn').onclick=alarmICS;$('#settingsAlarmIcs').onclick=alarmICS;
$('#exportCalendarBtn').onclick=()=>{const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Hibi//AI Schedule Secretary//JP','CALSCALE:GREGORIAN'];state.events.forEach(e=>{const{start,end}=eventDates(e);lines.push('BEGIN:VEVENT',`UID:${e.id}@hibi.local`,`DTSTAMP:${icsDate(new Date())}`,`DTSTART:${icsDate(start)}`,`DTEND:${icsDate(end)}`,`SUMMARY:${e.title.replace(/[,;\n]/g,' ')}`,`LOCATION:${(e.location||'').replace(/[,;\n]/g,' ')}`,`DESCRIPTION:${typeInfo[e.type].label}｜${e.source||'Hibi'}`,'END:VEVENT')});lines.push('END:VCALENDAR');download('hibi-calendar.ics',lines.join('\r\n'),'text/calendar;charset=utf-8');toast('カレンダーを書き出しました')};
$('#salaryDetailBtn').onclick=()=>{const n=new Date(),s=salaryFor(n.getFullYear(),n.getMonth());alert(`${n.getMonth()+1}月の給料内訳\n\n${s.list.map(e=>`${fmtDate(parseDate(e.start))} ${e.title}：${yen(eventCost(e))}円`).join('\n')||'登録シフトなし'}\n\n合計：${yen(s.total)}円\n※交通費・税金・深夜割増を除く概算`)};
$('#notificationBtn').onclick=async()=>{if(!('Notification' in window)){toast('このブラウザは通知に未対応です',true);return}try{const p=await Notification.requestPermission();state.settings.notificationAsked=true;persist();$('#notificationBtn').textContent=p==='granted'?'通知は許可済み':'通知は未許可';toast(p==='granted'?'通知を許可しました':'通知は許可されませんでした',p!=='granted')}catch(e){toast('通知設定を開けませんでした',true)}};
function checkAlarm(){if(!state.settings.alarmEnabled)return;const now=new Date(),today=dayStart(now);const candidates=[alarmForDay(today),alarmForDay(addDays(today,1))].filter(Boolean);const a=candidates.find(x=>Math.abs(now-x.wake)<20000);if(!a)return;const key=localISO(a.wake);if(state.alarmFired===key)return;state.alarmFired=key;persist();$('#ringTime').textContent=fmtTime(a.wake);$('#ringMessage').textContent=`おはようございます。${fmtTime(a.start)}の「${a.event.title}」に間に合う起床時刻です。`;if(!$('#alarmDialog').open)$('#alarmDialog').showModal();if('Notification' in window&&Notification.permission==='granted')new Notification('Hibi｜起床時刻です',{body:`${fmtTime(a.start)} ${a.event.title}（移動${a.travel}分＋準備${a.prep}分）`})}setInterval(checkAlarm,15000);
$('#exportDataBtn').onclick=()=>download(`hibi-backup-${dateKey(new Date())}.json`,JSON.stringify(state,null,2),'application/json');$('#importDataBtn').onclick=()=>$('#jsonFileInput').click();$('#jsonFileInput').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const data=JSON.parse(await f.text());if(data.version!==1||!Array.isArray(data.events)||!Array.isArray(data.jobs))throw 0;state=normalizeState(data);persist();renderAll();renderChat();toast('データを復元しました')}catch(err){toast('バックアップファイルを読み込めませんでした',true)}});$('#resetDataBtn').onclick=()=>{if(confirm('予定・課題・バイト先・設定を初期状態に戻します。よろしいですか？')){state=createSeed();persist();selectedDate=dayStart(new Date());viewMonth=new Date(selectedDate.getFullYear(),selectedDate.getMonth(),1);renderAll();renderChat();toast('初期状態に戻しました')}};
$('#topDate').textContent=new Intl.DateTimeFormat('ja-JP',{year:'numeric',month:'long',day:'numeric',weekday:'long'}).format(new Date());renderAll();renderChat();persist();aiCheckHealth();
})();
