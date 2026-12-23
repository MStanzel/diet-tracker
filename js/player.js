// The workout itself: check off sets, rest timer, timed holds, supersets, plate calculator.
import { useState, useEffect, useRef } from '../vendor/vendor.js';
import { html, Sheet, toast, NumInput } from './ui.js';
import { uuid } from './db.js';
import { todayISO, fmtDate } from './calc.js';
import { exOf, lastSets, fmtSet, fmtSec, fmtTarget, setActive, saveWorkoutSafely, newBests, plates, wt, dropPending } from './wkdata.js';
import { Demo, ExerciseDetail, ExerciseList } from './exercises.js';
import { TimeInput, PhaseTimer, holdPhases, useNow, useWakeLock, beep, unlockSound } from './timer.js';
import { newItem } from './routines.js';

const mkSet = (o = {}) => ({ id: uuid(), weight: null, reps: null, seconds: null, done: false, ...o });
function entryFor(wk, pid, it) {
  const ex = exOf(wk, it.exercise_id), last = lastSets(wk, pid, ex.id)?.sets || [];
  return { key: uuid(), exercise_id: ex.id, name: ex.name, link: !!it.link_next, rest: it.rest_sec ?? 90, target: fmtTarget(it, ex),
    sets: Array.from({ length: Math.max(1, it.sets || 1) }, (_, i) => {
      const l = last[Math.min(i, last.length - 1)]; // start from what you did last time
      return mkSet({ weight: ex.track === 'weight' ? (l ? l.weight : it.weight) : null, reps: ex.track === 'time' ? null : l?.reps ?? it.reps ?? 10, seconds: ex.track === 'time' ? l?.seconds ?? it.seconds ?? 30 : null });
    }) };
}
export function startWorkout(wk, pid, routine) {
  const a = { id: uuid(), person_id: pid, routine_id: routine?.id || null, name: routine?.name || 'Workout', date: todayISO(), started_at: new Date().toISOString(), idx: 0, notes: '',
    entries: (routine ? wk.items[routine.id] || [] : []).map((it) => entryFor(wk, pid, it)) };
  setActive(a); return a;
}
export function reopenWorkout(wk, w) {
  const by = [];
  for (const s of wk.sets[w.id] || []) {
    let e = by.find((x) => x.pos === s.position);
    if (!e) by.push(e = { pos: s.position, key: uuid(), exercise_id: s.exercise_id, name: s.exercise_name, link: false, rest: 0, target: '', sets: [] });
    e.sets.push(mkSet({ id: s.id, weight: s.weight, reps: s.reps, seconds: s.seconds, done: true }));
  }
  const a = { id: w.id, person_id: w.person_id, routine_id: w.routine_id, name: w.name, date: w.date, started_at: w.started_at, finished_at: w.finished_at, notes: w.notes || '', editing: 1, idx: 0, entries: by };
  setActive(a); return a;
}
const blocksOf = (entries) => { const b = []; entries.forEach((e, i) => { if (i && entries[i - 1].link) b[b.length - 1].push(i); else b.push([i]); }); return b; };

export function Player({ ctx, wk, reloadWk, active, onChange, onClose }) {
  const a = active, pid = a.person_id, person = ctx.people.find((p) => p.id === pid) || ctx.person;
  const ref = useRef(a); ref.current = a;
  const up = (p) => { const n = { ...ref.current, ...p }; ref.current = n; setActive(n); onChange(n); };
  const [about, setAbout] = useState(null);
  const [adding, setAdding] = useState(null); // 'add' or entry index to swap
  const [hold, setHold] = useState(null);
  const [plate, setPlate] = useState(null);
  const [finish, setFinish] = useState(false);
  const [menu, setMenu] = useState(null);
  const now = useNow(true, 250); useWakeLock(true);
  const blocks = blocksOf(a.entries), idx = Math.min(a.idx, Math.max(0, blocks.length - 1)), block = blocks[idx] || [];
  const body = useRef();
  useEffect(() => { body.current?.closest('.body')?.scrollTo(0, 0); }, [idx]);

  // rest timer
  const restLeft = a.restUntil ? (a.restUntil - now) / 1000 : 0, rang = useRef(null);
  useEffect(() => {
    if (!a.restUntil) return;
    const s = Math.ceil(restLeft);
    if (restLeft <= 0) { if (restLeft > -3) beep(1175, 200, 2); up({ restUntil: null }); } else if (s <= 3 && rang.current !== s) { rang.current = s; beep(780, 80); }
  });
  const setEntry = (ei, fn) => up({ entries: ref.current.entries.map((e, i) => (i === ei ? fn(e) : e)) });
  const edit = (ei, si, k, v) => setEntry(ei, (e) => { const old = e.sets[si][k]; // carry a change to the sets after it
    return { ...e, sets: e.sets.map((s, i) => (i === si || (i > si && !s.done && Number(s[k]) === Number(old)) ? { ...s, [k]: v } : s)) }; });
  const mark = (ei, si, val, extra = {}) => {
    unlockSound();
    setEntry(ei, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === si ? { ...s, ...extra, done: val } : s)) }));
    if (!val || a.editing) return;
    const es = ref.current.entries, round = block.every((i) => !es[i].sets[si] || es[i].sets[si].done);
    const more = es.some((e) => e.sets.some((s) => !s.done)), rest = es[block[block.length - 1]].rest;
    if (round && more && rest > 0) { rang.current = null; up({ restUntil: Date.now() + rest * 1000, restTotal: rest }); }
  };
  const go = (d) => up({ idx: Math.max(0, Math.min(blocks.length - 1, idx + d)) });
  const removeEntry = (ei) => { const l = a.entries.filter((_, i) => i !== ei); if (ei > 0 && !a.entries[ei].link && l[ei - 1]) l[ei - 1] = { ...l[ei - 1], link: false }; up({ entries: l, idx: Math.min(idx, Math.max(0, blocksOf(l).length - 1)) }); setMenu(null); };
  const doneSets = a.entries.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0), allSets = a.entries.reduce((n, e) => n + e.sets.length, 0);
  const elapsed = Math.floor((now - new Date(a.started_at || now)) / 1000);
  const lastBlock = idx >= blocks.length - 1;

  return html`<${Sheet} full title=${a.name} closeLabel=${a.editing ? 'Close' : 'Minimize'} onClose=${onClose}
    headerRight=${!a.editing && html`<span class="muted" style="font-variant-numeric:tabular-nums">${fmtSec(elapsed)}</span>`}
    bar=${restLeft > 0 && html`<div class="restbar"><div class="fill" style=${`width:${Math.min(100, (restLeft / a.restTotal) * 100)}%`}></div>
      <b>Rest ${fmtSec(Math.ceil(restLeft))}</b><button onClick=${() => up({ restUntil: Math.max(Date.now() + 1000, a.restUntil - 15000) })}>−15</button><button onClick=${() => up({ restUntil: a.restUntil + 15000, restTotal: a.restTotal + 15 })}>+15</button><button onClick=${() => up({ restUntil: null })}>Skip</button></div>`}
    footer=${html`<button class="btn secondary" disabled=${idx === 0} onClick=${() => go(-1)}>‹ Back</button>
      ${lastBlock ? html`<button class="btn" onClick=${() => setFinish(true)}>${a.editing ? 'Save changes' : 'Finish'}</button>` : html`<button class="btn" onClick=${() => go(1)}>Next ›</button>`}`}>
    <div ref=${body}>
      <div class="row between small muted"><span><b style=${`color:${person.color}`}>${person.name}</b> · ${doneSets} of ${allSets} sets done</span>${!lastBlock && doneSets > 0 && html`<button class="btn ghost small" onClick=${() => setFinish(true)}>Finish</button>`}</div>
      <div class="segs">${blocks.map((b, i) => { const all = b.every((x) => a.entries[x].sets.every((s) => s.done)); return html`<button aria-label=${`Go to ${b.map((x) => a.entries[x].name).join(' and ')}`} class=${(i === idx ? 'cur ' : '') + (all ? 'done' : '')} onClick=${() => up({ idx: i })}></button>`; })}</div>
      ${!a.entries.length && html`<div class="card empty">Add your first exercise to get going.</div>`}
      ${block.length > 1 && html`<div class="linktag" style="margin:6px 0">Superset: do one set of each, then rest</div>`}
      ${block.map((ei) => { const e = a.entries[ei], ex = exOf(wk, e.exercise_id, e.name), last = lastSets(wk, pid, ex.id, a.id), cues = ex.guide?.cues || [], cue = cues.length ? cues[new Date(a.date).getDate() % cues.length] : '';
        return html`<div class="card" key=${e.key}>
          <div class="row between"><h2 class="grow">${ex.name}</h2><button class="btn ghost" aria-label="More" style="padding:4px 10px" onClick=${() => setMenu(menu === e.key ? null : e.key)}>⋯</button></div>
          ${menu === e.key && html`<div class="chips" style="margin-top:6px">
            <button class="chip" onClick=${() => { setAdding(ei); setMenu(null); }}>Swap exercise</button><button class="chip" disabled=${e.sets.length < 2} onClick=${() => setEntry(ei, (x) => ({ ...x, sets: x.sets.slice(0, -1) }))}>Remove last set</button>
            <button class="chip" onClick=${() => (!e.sets.some((s) => s.done) || confirm('Remove this exercise and its finished sets?')) && removeEntry(ei)}>Remove exercise</button></div>`}
          ${block.length === 1 && (ex.img || ex.fig) && html`<div class="playdemo" onClick=${() => setAbout(ex)}><${Demo} ex=${ex} /></div>`}
          <div class="small muted" style="margin-top:6px">${e.target && html`Target ${e.target}`}${last && html`${e.target ? ' · ' : ''}Last time (${fmtDate(last.date, { month: 'short', day: 'numeric' })}): ${last.sets.map(fmtSet).join(', ')}`}</div>
          ${cue && html`<div class="cuebox">💡 ${cue}</div>`}
          <div class=${'sets ' + ex.track}>
            <div class="sethead"><span>Set</span>${ex.track === 'weight' && html`<span>lb</span>`}${ex.track === 'time' ? html`<span>Time${ex.sides ? ' / side' : ''}</span>` : html`<span>Reps${ex.sides ? ' / side' : ''}</span>`}<span></span></div>
            ${e.sets.map((s, si) => html`<div class=${'setrow' + (s.done ? ' done' : '')} key=${s.id}><b>${si + 1}</b>
              ${ex.track === 'weight' && html`<${NumInput} aria-label=${`Set ${si + 1} weight`} placeholder="0" value=${s.weight} onChange=${(v) => edit(ei, si, 'weight', v)} />`}
              ${ex.track === 'time' ? html`<span class="row" style="gap:6px"><${TimeInput} value=${s.seconds} onChange=${(v) => edit(ei, si, 'seconds', v)} />${!s.done && html`<button class="iconbtn" aria-label=${`Start timer for set ${si + 1}`} style="font-size:15px" onClick=${() => { unlockSound(); up({ restUntil: null }); setHold({ ei, si, ex, sec: s.seconds || 30, cue }); }}>▶</button>`}</span>`
                : html`<span class="repbox"><button aria-label="one less" onClick=${() => edit(ei, si, 'reps', Math.max(0, (s.reps || 0) - 1))}>−</button><${NumInput} aria-label=${`Set ${si + 1} reps`} value=${s.reps} onChange=${(v) => edit(ei, si, 'reps', v == null ? null : Math.round(v))} /><button aria-label="one more" onClick=${() => edit(ei, si, 'reps', (s.reps || 0) + 1)}>+</button></span>`}
              <button class="tick" aria-label=${`Set ${si + 1} done`} aria-pressed=${s.done} onClick=${() => mark(ei, si, !s.done)}>✓</button></div>`)}
          </div>
          <div class="row small" style="margin-top:4px;flex-wrap:wrap"><button class="btn ghost" onClick=${() => setEntry(ei, (x) => ({ ...x, sets: [...x.sets, mkSet({ ...x.sets[x.sets.length - 1], id: uuid(), done: !!a.editing })] }))}>+ Set</button>
            <button class="btn ghost" onClick=${() => setAbout(ex)}>How to</button>
            ${ex.equip === 'barbell' && html`<button class="btn ghost" onClick=${() => setPlate((e.sets.find((s) => !s.done) || e.sets[0]).weight || 135)}>Plates</button>`}</div>
        </div>`; })}
      <button class="btn secondary block" onClick=${() => setAdding('add')}>+ Add exercise</button>
    </div>
    ${about && html`<${ExerciseDetail} ctx=${ctx} wk=${wk} ex=${about} pid=${pid} onClose=${() => setAbout(null)} />`}
    ${adding != null && html`<${Sheet} full title=${adding === 'add' ? 'Add exercise' : 'Swap exercise'} onClose=${() => setAdding(null)}><${ExerciseList} ctx=${ctx} wk=${wk} reloadWk=${reloadWk} pickLabel=${adding === 'add' ? 'Add' : 'Use this'}
      onPick=${(ex) => { const lib = { ...wk, exById: { ...wk.exById, [ex.id]: ex } }, n = entryFor(lib, pid, newItem(ex));
        if (adding === 'add') { const l = [...ref.current.entries, n]; up({ entries: l, idx: blocksOf(l).length - 1 }); } else setEntry(adding, (o) => ({ ...n, link: o.link, rest: o.rest })); setAdding(null); }} /><//>`}
    ${hold && html`<${PhaseTimer} title=${hold.ex.name} cue=${hold.cue && '💡 ' + hold.cue} phases=${holdPhases(hold.sec, hold.ex.sides, hold.ex.session)} onClose=${() => setHold(null)}
      onDone=${(sec) => { const each = Math.round(sec / (hold.ex.sides ? 2 : 1)); if (each >= 1) { mark(hold.ei, hold.si, true, { seconds: each }); toast(`Set ${hold.si + 1} done: ${fmtSec(each)}`); } setHold(null); }} />`}
    ${plate != null && html`<${PlateCalc} ctx=${ctx} start=${plate} onClose=${() => setPlate(null)} />`}
    ${finish && html`<${Finish} ctx=${ctx} wk=${wk} reloadWk=${reloadWk} a=${a} elapsed=${elapsed} left=${allSets - doneSets} onClose=${() => setFinish(false)} onEnd=${() => { setActive(null); onChange(null); }} />`}
  <//>`;
}

function Finish({ ctx, wk, reloadWk, a, elapsed, left, onClose, onEnd }) {
  const [name, setName] = useState(a.name), [notes, setNotes] = useState(a.notes), [date, setDate] = useState(a.date), [busy, setBusy] = useState(false), [res, setRes] = useState(null);
  const sets = a.entries.flatMap((e, p) => e.sets.filter((s) => s.done).map((s, i) => ({ id: s.id, workout_id: a.id, exercise_id: e.exercise_id, exercise_name: e.name, position: p, set_no: i + 1, weight: s.weight || null, reps: s.reps, seconds: s.seconds ? Math.round(s.seconds) : null })));
  const vol = sets.reduce((n, s) => n + (Number(s.weight) || 0) * (s.reps || 0), 0);
  const save = async () => {
    setBusy(true);
    const w = { id: a.id, person_id: a.person_id, routine_id: a.routine_id, name: name.trim() || 'Workout', date, started_at: a.started_at || null, finished_at: a.editing ? a.finished_at || null : new Date().toISOString(), notes };
    const pbs = a.editing ? [] : newBests(wk, a.person_id, sets, a.id);
    const ok = await saveWorkoutSafely(ctx.db, w, sets);
    if (!ok) toast('No connection. Saved on this phone, and it will sync later.');
    if (a.editing) { toast('Workout updated'); reloadWk().catch(() => {}); return onEnd(); }
    setRes({ pbs }); setBusy(false);
  };
  const close = () => { if (!res) return onClose(); reloadWk().catch(() => {}); onEnd(); };
  if (res) return html`<${Sheet} title="Nice work! 🎉" onClose=${close} footer=${html`<button class="btn" onClick=${close}>Done</button>`}>
    <div class="grid2"><div class="card"><div class="small muted">Time</div><div class="big">${fmtSec(elapsed)}</div></div><div class="card"><div class="small muted">Sets</div><div class="big">${sets.length}</div></div></div>
    ${vol > 0 && html`<div class="card"><div class="small muted">Total lifted</div><div class="big">${Math.round(vol).toLocaleString()} lb</div></div>`}
    ${res.pbs.length > 0 && html`<div class="card" style="background:var(--accent-soft)"><b>🏆 New personal best${res.pbs.length > 1 ? 's' : ''}</b>${res.pbs.map((x) => html`<div>${x}</div>`)}</div>`}<//>`;
  return html`<${Sheet} title=${a.editing ? 'Save changes' : 'Finish workout'} onClose=${onClose}
    footer=${html`${!a.editing && html`<button class="btn danger" onClick=${() => confirm('Throw this workout away? Nothing will be saved.') && onEnd()}>Discard</button>`}<button class="btn" disabled=${busy || !sets.length} onClick=${save}>${busy ? 'Saving…' : 'Save'}</button>`}>
    ${!sets.length ? html`<p>No sets are checked off yet. Tap ✓ on the sets you finished.</p>` : html`<p style="margin-top:0">${sets.length} set${sets.length > 1 ? 's' : ''} done${left ? `. The ${left} you didn't check off won't be saved.` : '.'}</p>`}
    <label class="field"><span>Name</span><input value=${name} onInput=${(e) => setName(e.target.value)} /></label>
    <label class="field"><span>Date</span><input type="date" value=${date} max=${todayISO()} onChange=${(e) => e.target.value && setDate(e.target.value)} /></label>
    <label class="field"><span>Notes (optional)</span><textarea style="min-height:70px" value=${notes} onInput=${(e) => setNotes(e.target.value)} placeholder="How did it feel?" /></label><//>`;
}

export function PlateCalc({ ctx, start, onClose }) {
  const [w, setW] = useState(Number(start)), [bar, setBar] = useState(ctx.prefs.bar || 45);
  const { out, left } = plates(w || 0, bar), n = {}; out.forEach((p) => { n[p] = (n[p] || 0) + 1; });
  return html`<${Sheet} title="Plate calculator" onClose=${onClose}>
    <label class="field"><span>Total weight (lb)</span><${NumInput} value=${w} onChange=${setW} /></label>
    <div class="chips">${[45, 35, 25, 15].map((b) => html`<button class=${'chip' + (bar === b ? ' on' : '')} onClick=${() => { setBar(b); ctx.prefs.bar = b; ctx.savePrefs(); }}>${b} lb bar</button>`)}</div>
    <div class="card"><div class="small muted">Each side</div>
      ${left < 0 ? html`<div class="big">Less than the bar</div>` : out.length ? html`<div class="platebar">${out.map((p) => html`<span style=${`height:${34 + p}px`}>${p}</span>`)}</div><div>${Object.keys(n).sort((x, y) => y - x).map((p) => `${n[p]} × ${p}`).join('  +  ')}</div>` : html`<div class="big">Just the bar</div>`}
      ${left > 0 && html`<div class="small muted" style="margin-top:6px">Closest you can load: ${wt(w - left * 2)} lb</div>`}</div><//>`;
}

export function QuickLog({ ctx, wk, reloadWk, onClose }) { // classes, runs, anything timed
  const opts = wk.exercises.filter((e) => e.session && !e.archived);
  const top = ['class_pilates_mat', 'class_pilates_reformer', 'class_yoga', 'class_fitness', 'Running_Treadmill', 'Walking_Treadmill', 'Bicycling_Stationary', 'Elliptical_Trainer'].filter((i) => wk.exById[i]);
  const [id, setId] = useState(top[0]), [min, setMin] = useState(50), [date, setDate] = useState(todayISO()), [notes, setNotes] = useState(''), [busy, setBusy] = useState(false);
  const ex = exOf(wk, id);
  const save = async () => {
    setBusy(true); const wid = uuid();
    const ok = await saveWorkoutSafely(ctx.db, { id: wid, person_id: ctx.person.id, routine_id: null, name: ex.name, date, started_at: null, finished_at: new Date().toISOString(), notes },
      [{ id: uuid(), workout_id: wid, exercise_id: id, exercise_name: ex.name, position: 0, set_no: 1, weight: null, reps: null, seconds: Math.round(min * 60) }]);
    toast(ok ? `Logged ${ex.name}` : 'No connection. Saved on this phone, and it will sync later.'); reloadWk().catch(() => {}); onClose();
  };
  return html`<${Sheet} title=${`Log a class or cardio for ${ctx.person.name}`} onClose=${onClose} footer=${html`<button class="btn" disabled=${busy || !min} onClick=${save}>Save</button>`}>
    <label class="field"><span>Activity</span><select value=${id} onChange=${(e) => setId(e.target.value)}>${top.map((i) => html`<option value=${i}>${wk.exById[i].name}</option>`)}<option disabled>──────</option>
      ${opts.filter((e) => !top.includes(e.id)).sort((x, y) => x.name.localeCompare(y.name)).map((e) => html`<option value=${e.id}>${e.name}</option>`)}</select></label>
    <label class="field"><span>Minutes</span><${NumInput} value=${min} onChange=${setMin} /></label>
    <div class="chips">${[20, 30, 45, 50, 60].map((m) => html`<button class=${'chip' + (min === m ? ' on' : '')} onClick=${() => setMin(m)}>${m} min</button>`)}</div>
    <label class="field"><span>Date</span><input type="date" value=${date} max=${todayISO()} onChange=${(e) => e.target.value && setDate(e.target.value)} /></label>
    <label class="field"><span>Notes (optional)</span><input value=${notes} onInput=${(e) => setNotes(e.target.value)} /></label><//>`;
}

export function WorkoutDetail({ ctx, wk, reloadWk, w, onClose, onEdit }) {
  const sets = wk.sets[w.id] || [], ps = [...new Set(sets.map((s) => s.position))];
  const mins = w.started_at && w.finished_at ? Math.round((new Date(w.finished_at) - new Date(w.started_at)) / 60000) : 0;
  const del = async () => { if (!confirm('Delete this workout for good?')) return; dropPending(w.id); try { await ctx.db.deleteWorkout(w.id); await reloadWk(); toast('Workout deleted'); onClose(); } catch (e) { toast("Couldn't delete: " + e.message); } };
  return html`<${Sheet} title=${w.name} onClose=${onClose} footer=${html`<button class="btn danger" onClick=${del}>Delete</button><button class="btn" onClick=${onEdit}>Edit</button>`}>
    <p class="muted small" style="margin-top:0">${fmtDate(w.date, { weekday: 'long', month: 'long', day: 'numeric' })}${mins > 0 && mins < 600 ? ` · ${mins} min` : ''}</p>
    ${ps.map((p) => { const s = sets.filter((x) => x.position === p); return html`<div class="card" style="padding:10px 14px"><b>${exOf(wk, s[0].exercise_id, s[0].exercise_name).name}</b><div class="small">${s.map(fmtSet).join('  ·  ')}</div></div>`; })}
    ${w.notes && html`<p style="white-space:pre-wrap">${w.notes}</p>`}<//>`;
}
