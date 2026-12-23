// Workouts tab: train, exercises, timer, progress.
import { useState, useEffect } from '../vendor/vendor.js';
import { html, Sheet } from './ui.js';
import { todayISO, addDays, fmtDate, friendlyDate } from './calc.js';
import { loadWk, getActive, mine, routinesFor, planned, weekStreak, weekStart, nudge, exOf, fmtSec } from './wkdata.js';
import { ExerciseList } from './exercises.js';
import { TimerScreen } from './timer.js';
import { RoutineEditor, TEMPLATES } from './routines.js';
import { Player, startWorkout, reopenWorkout, QuickLog, WorkoutDetail } from './player.js';
import { FoodProgress } from './progress.js';
import { WorkoutProgress, BodyProgress } from './wkprogress.js';

const nSets = (n) => `${n} set${n === 1 ? '' : 's'}`;
let cache = null; // so switching tabs is instant
export function WorkoutsScreen({ ctx }) {
  const [wk, setWk] = useState(cache);
  const [err, setErr] = useState('');
  const { view, setView, sub, setSub } = ctx.wkNav;
  const [active, setAct] = useState(getActive);
  const [playing, setPlaying] = useState(false);
  const [detail, setDetail] = useState(null);
  const reloadWk = async () => { const d = await loadWk(ctx.db); cache = d; setWk(d); setErr(''); };
  const load = () => reloadWk().catch((e) => setErr(e.message));
  useEffect(() => { load(); addEventListener('app-refresh', load); addEventListener('online', load); return () => { removeEventListener('app-refresh', load); removeEventListener('online', load); }; }, []);
  const begin = (a) => { setAct(a); setPlaying(true); };
  const start = (r) => { if (active && !confirm(`"${active.name}" is still in progress. Throw it away and start a new one?`)) return; begin(startWorkout(wk, ctx.person.id, r)); };
  const p = { ctx, wk, reloadWk };
  return html`
    <div class="seg">${[['train', 'Train'], ['ex', 'Exercises'], ['timer', 'Timer'], ['prog', 'Progress']].map(([k, l]) => html`<button class=${view === k ? 'on' : ''} onClick=${() => setView(k)}>${l}</button>`)}</div>
    ${err && html`<div class="banner">Couldn't load the latest workouts: ${err} <button class="btn ghost small" onClick=${load}>Try again</button></div>`}
    ${view === 'prog' && html`<div class="chips">${[['food', 'Food'], ['workouts', 'Workouts'], ['body', 'Body']].map(([k, l]) => html`<button class=${'chip' + (sub === k ? ' on' : '')} onClick=${() => setSub(k)}>${l}</button>`)}</div>`}
    ${view === 'timer' ? html`<${TimerScreen} ctx=${ctx} />` : view === 'prog' && sub === 'food' ? html`<${FoodProgress} ctx=${ctx} />` : !wk ? !err && html`<div class="spinner"></div>`
      : view === 'ex' ? html`<${ExerciseList} ...${p} />`
      : view === 'prog' ? (sub === 'body' ? html`<${BodyProgress} ...${p} />` : html`<${WorkoutProgress} ...${p} onOpen=${setDetail} />`)
      : html`<${Train} ...${p} active=${active} onStart=${start} onResume=${() => setPlaying(true)} onOpen=${setDetail} />`}
    ${playing && active && wk && html`<${Player} ...${p} active=${active} onChange=${(a) => { setAct(a); if (!a) setPlaying(false); }} onClose=${() => setPlaying(false)} />`}
    ${detail && html`<${WorkoutDetail} ...${p} w=${detail} onClose=${() => setDetail(null)} onEdit=${() => { if (active && !confirm(`"${active.name}" is still in progress. Throw it away to edit this one?`)) return; setDetail(null); begin(reopenWorkout(wk, detail)); }} />`}`;
}

function Train({ ctx, wk, reloadWk, active, onStart, onResume, onOpen }) {
  const pid = ctx.person.id, today = todayISO(), ws = mine(wk, pid), routines = routinesFor(wk, pid), plan = planned(wk, pid, today);
  const [edit, setEdit] = useState(null), [quick, setQuick] = useState(false), [tpl, setTpl] = useState(false), [more, setMore] = useState(5), [arch, setArch] = useState(false);
  const did = (d) => ws.filter((w) => w.date === d), w0 = weekStart(today), streak = weekStreak(wk, pid), hint = nudge(wk, pid);
  const doneToday = new Set(did(today).map((w) => w.routine_id)), lastDone = (r) => ws.find((w) => w.routine_id === r.id)?.date;
  const archived = wk.routines.filter((r) => r.archived);
  const others = routines.filter((r) => !plan.includes(r));
  const card = (r, isToday) => { const it = wk.items[r.id] || [], l = lastDone(r), ok = isToday && doneToday.has(r.id); return html`<div class=${'card' + (isToday ? ' today' : '')} key=${r.id}>
    <div class="row between"><div class="grow" onClick=${() => setEdit(r)} style="cursor:pointer"><h2>${r.name}</h2><div class="small muted">${it.length} exercise${it.length === 1 ? '' : 's'}${l ? ` · last done ${friendlyDate(l).replace(/^(Today|Yesterday)$/, (x) => x.toLowerCase())}` : ''}</div></div>
      ${ok ? html`<span class="donetag">✓ Done</span>` : html`<button class="btn" onClick=${() => onStart(r)}>Start</button>`}</div>
    <div class="small muted ellipsis" style="margin-top:6px">${it.map((i) => exOf(wk, i.exercise_id).name).join(', ')}</div>
    <button class="btn ghost small" style="padding:6px 0 0" onClick=${() => setEdit(r)}>Edit</button></div>`; };
  return html`
    ${active && html`<div class="card resume" onClick=${onResume}><div class="grow"><b>${active.name}</b><div class="small">${active.editing ? 'Editing' : 'In progress'} · ${nSets(active.entries.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0))} done</div></div><button class="btn">Resume</button></div>`}
    ${wk.unsynced > 0 && html`<div class="banner">${wk.unsynced} workout${wk.unsynced > 1 ? 's are' : ' is'} saved on this phone and will sync when you're online.</div>`}
    <div class="card"><div class="row between"><b>This week</b><span class="small muted">${streak > 0 ? `🔥 ${streak} week${streak > 1 ? 's' : ''} in a row` : 'Start a streak today'}</span></div>
      <div class="week">${Array.from({ length: 7 }, (_, i) => { const d = addDays(w0, i), n = did(d).length, pl = planned(wk, pid, d).length; return html`<div class=${(d === today ? 'now ' : '') + (n ? 'did' : pl ? 'plan' : '')}><i>${fmtDate(d, { weekday: 'narrow' })}</i><span>${n ? '✓' : ''}</span></div>`; })}</div>
      ${hint && html`<div class="small" style="margin-top:10px">👋 ${hint}</div>`}</div>
    ${plan.length > 0 && html`<h3 class="sec">Planned for today</h3>${plan.map((r) => card(r, true))}`}
    <div class="row between"><h3 class="sec">${ctx.person.name}'s workouts</h3><button class="btn ghost" onClick=${() => setEdit({})}>+ New</button></div>
    ${!routines.length && html`<div class="card"><p style="margin:0 0 12px">Build your workout once, then just tap Start each time.</p><button class="btn block" onClick=${() => setEdit({})}>Build a workout</button></div>`}
    ${others.map((r) => card(r, false))}
    <div class="actions three"><button class="action" onClick=${() => onStart(null)}><span class="ic">⚡</span>Empty workout</button><button class="action" onClick=${() => setQuick(true)}><span class="ic">🤸</span>Class or cardio</button><button class="action" onClick=${() => setTpl(true)}><span class="ic">📋</span>Pilates templates</button></div>
    ${ws.length > 0 && html`<h3 class="sec">Recent</h3><div class="card" style="padding:4px 14px"><ul class="list">${ws.slice(0, more).map((w) => { const s = wk.sets[w.id] || [], one = s.length === 1 && exOf(wk, s[0].exercise_id).session; return html`<li class="item" onClick=${() => onOpen(w)}><div class="grow"><div class="name ellipsis">${w.name}</div><div class="small muted">${friendlyDate(w.date)} · ${one ? fmtSec(s[0].seconds) : nSets(s.length)}</div></div><span class="muted">›</span></li>`; })}</ul>
      ${ws.length > more && html`<button class="btn ghost block" onClick=${() => setMore(more + 20)}>Show more</button>`}</div>`}
    ${archived.length > 0 && html`<button class="chip" onClick=${() => setArch(!arch)}>${arch ? 'Hide' : 'Show'} archived workouts</button>
      ${arch && archived.map((r) => html`<div class="card row between" style="margin-top:8px"><b>${r.name}</b><button class="btn secondary" onClick=${async () => { await ctx.db.saveRoutine({ id: r.id, name: r.name, notes: r.notes || '', people: r.people, days: r.days, archived: false }); await reloadWk(); }}>Restore</button></div>`)}`}
    ${edit && html`<${RoutineEditor} ctx=${ctx} wk=${wk} reloadWk=${reloadWk} routine=${edit} onClose=${() => setEdit(null)} />`}
    ${quick && html`<${QuickLog} ctx=${ctx} wk=${wk} reloadWk=${reloadWk} onClose=${() => setQuick(false)} />`}
    ${tpl && html`<${Sheet} title="Pilates templates" onClose=${() => setTpl(false)}><p class="small muted" style="margin-top:0">Pick one, change anything you like, then save it.</p>
      ${TEMPLATES.map((t) => html`<div class="card row" style="cursor:pointer" onClick=${() => { setTpl(false); setEdit({ name: t.name, template: t.ex }); }}><div class="grow"><b>${t.name}</b><div class="small muted">${t.about} · ${t.ex.length} exercises</div></div><span class="muted">›</span></div>`)}<//>`}`;
}
