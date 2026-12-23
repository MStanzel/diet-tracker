// Workout builder.
import { useState } from '../vendor/vendor.js';
import { html, Sheet, toast, NumInput } from './ui.js';
import { uuid } from './db.js';
import { DAY_NAMES, exOf, fmtTarget } from './wkdata.js';
import { ExerciseList, ExerciseDetail, Thumb } from './exercises.js';
import { TimeInput } from './timer.js';

const P = (...ids) => ids.map((i) => 'pilates_' + i);
export const TEMPLATES = [
  { name: 'Pilates Mat Basics', about: 'About 15 minutes, beginner friendly', ex: P('chestlift', 'toetaps', 'shoulderbridge', 'singlelegstretch', 'spinestretch', 'swan', 'birddog', 'childspose') },
  { name: 'Pilates Classic Mat', about: 'About 25 minutes, the traditional order', ex: P('hundred', 'rollup', 'legcircle', 'rollingball', 'singlelegstretch', 'doublelegstretch', 'scissors', 'lowerlift', 'crisscross', 'spinestretch', 'saw', 'swan', 'sidekick', 'teaser', 'swimming', 'legpullfront') },
  { name: 'Pilates Hips & Glutes', about: 'About 15 minutes', ex: P('shoulderbridge', 'clamshell', 'sidelegraise', 'sidekick', 'singlelegkick', 'swimming', 'mermaid') },
];
export function newItem(ex) {
  const p = ex.type === 'Pilates';
  return { id: uuid(), exercise_id: ex.id, link_next: false, sets: ex.session || p || ex.type === 'Stretch' ? 1 : 3, reps: ex.track === 'time' ? null : ex.dose || 10,
    seconds: ex.track === 'time' ? ex.dose || 30 : null, weight: null, rest_sec: ex.session ? 0 : p || ex.type === 'Stretch' ? 15 : ex.track === 'weight' ? 90 : 60 };
}

export function RoutineEditor({ ctx, wk, reloadWk, routine, onClose }) {
  const isNew = !routine.id;
  const [r, setR] = useState({ id: routine.id || uuid(), name: routine.name || '', notes: routine.notes || '', people: routine.people || [ctx.person.id], days: routine.days || {}, archived: false });
  const [items, setItems] = useState(() => (routine.template ? routine.template.map((id) => newItem(exOf(wk, id))) : (wk.items[routine.id] || []).map((i) => ({ ...i }))));
  const [open, setOpen] = useState(null);
  const [picking, setPicking] = useState(false);
  const [about, setAbout] = useState(null);
  const [dirty, setDirty] = useState(isNew && items.length > 0);
  const [busy, setBusy] = useState(false);
  const upR = (p) => { setDirty(true); setR({ ...r, ...p }); };
  const upI = (l) => { setDirty(true); setItems(l); };
  const patch = (i, p) => upI(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i, d) => { const l = [...items]; [l[i], l[i + d]] = [l[i + d], l[i]]; upI(l); };
  const save = async ({ copy, archived } = {}) => {
    setBusy(true);
    try {
      const id = copy ? uuid() : r.id;
      const rows = items.map((x, i) => ({ id: copy ? uuid() : x.id, routine_id: id, position: i, exercise_id: x.exercise_id, link_next: !!x.link_next && i < items.length - 1,
        sets: Math.max(1, Math.round(x.sets || 1)), reps: x.reps ? Math.round(x.reps) : null, seconds: x.seconds ? Math.round(x.seconds) : null, weight: x.weight || null, rest_sec: Math.round(x.rest_sec || 0) }));
      const days = Object.fromEntries(Object.entries(copy ? {} : r.days).filter(([p]) => r.people.includes(p)));
      await ctx.db.saveRoutine({ id, name: (copy ? r.name + ' (copy)' : r.name).trim(), notes: r.notes, people: r.people, days, archived: archived ?? false }, rows);
      await reloadWk(); toast(copy ? 'Copy created' : archived ? 'Workout archived' : 'Workout saved'); onClose();
    } catch (e) { toast("Couldn't save: " + e.message); }
    setBusy(false);
  };
  return html`<${Sheet} full title=${isNew ? 'New workout' : 'Edit workout'} onClose=${() => (!dirty || confirm('Close without saving your changes?')) && onClose()}
    footer=${html`<button class="btn" disabled=${busy || !r.name.trim() || !items.length || !r.people.length} onClick=${() => save()}>${busy ? 'Saving…' : 'Save workout'}</button>`}>
    <label class="field"><span>Workout name</span><input value=${r.name} placeholder="e.g. Push Day" onInput=${(e) => upR({ name: e.target.value })} /></label>
    <div class="card"><h2>Exercises</h2>
      ${!items.length && html`<div class="empty">Add the exercises in the order you do them.</div>`}
      <ul class="list">${items.map((it, i) => {
        const ex = exOf(wk, it.exercise_id), linked = it.link_next && i < items.length - 1, prev = i > 0 && items[i - 1].link_next;
        return html`<li key=${it.id} class=${'ritem' + (linked || prev ? ' linked' : '')}>
          <div class="row" onClick=${() => setOpen(open === it.id ? null : it.id)}><${Thumb} ex=${ex} />
            <div class="grow"><div class="name">${ex.name}</div><div class="small muted">${fmtTarget(it, ex)}${it.rest_sec && !linked ? ` · rest ${it.rest_sec}s` : ''}</div></div>
            <span class="muted">${open === it.id ? '▴' : '▾'}</span></div>
          ${open === it.id && html`<div class="redit">
            <div class="row"><label>Sets<${NumInput} value=${it.sets} onChange=${(v) => patch(i, { sets: v })} /></label>
              ${ex.track === 'time' ? html`<label class="wide">Time${ex.sides ? ' each side' : ''}<${TimeInput} value=${it.seconds} onChange=${(v) => patch(i, { seconds: v })} /></label>`
                : html`<label>Reps${ex.sides ? '/side' : ''}<${NumInput} value=${it.reps} onChange=${(v) => patch(i, { reps: v })} /></label>`}
              ${ex.track === 'weight' && html`<label>Start lb<${NumInput} placeholder="–" value=${it.weight} onChange=${(v) => patch(i, { weight: v })} /></label>`}
              <label>Rest sec<${NumInput} value=${it.rest_sec} onChange=${(v) => patch(i, { rest_sec: v })} /></label></div>
            ${i < items.length - 1 && html`<label class="check"><input type="checkbox" checked=${!!it.link_next} onChange=${(e) => patch(i, { link_next: e.target.checked })} />Superset with the next exercise</label>`}
            <div class="row small"><button class="btn ghost" disabled=${i === 0} onClick=${() => move(i, -1)}>↑ Up</button><button class="btn ghost" disabled=${i === items.length - 1} onClick=${() => move(i, 1)}>↓ Down</button>
              <button class="btn ghost" onClick=${() => setAbout(ex)}>How to</button><button class="btn danger" style="padding:8px" onClick=${() => upI(items.filter((_, j) => j !== i))}>Remove</button></div></div>`}
          ${linked && html`<div class="linktag">⇅ no rest, straight into the next</div>`}</li>`;
      })}</ul>
      <button class="btn secondary block" style="margin-top:8px" onClick=${() => setPicking(true)}>+ Add exercise</button>
      ${items.length > 1 && html`<p class="small muted" style="margin:8px 0 0">For a circuit, turn on "Superset" for every exercise except the last.</p>`}</div>
    <div class="card"><h2>Who does this, and when?</h2>
      ${ctx.people.map((p) => { const on = r.people.includes(p.id), d = r.days[p.id] || []; return html`<div>
        <label class="check"><input type="checkbox" checked=${on} onChange=${(e) => upR({ people: e.target.checked ? [...r.people, p.id] : r.people.filter((x) => x !== p.id) })} /><b style=${`color:${p.color}`}>${p.name}</b></label>
        ${on && html`<div class="days">${[1, 2, 3, 4, 5, 6, 0].map((n) => html`<button class=${d.includes(n) ? 'on' : ''} aria-pressed=${d.includes(n)} onClick=${() => upR({ days: { ...r.days, [p.id]: d.includes(n) ? d.filter((x) => x !== n) : [...d, n] } })}>${DAY_NAMES[n]}</button>`)}</div>`}</div>`; })}
      <p class="small muted" style="margin:8px 0 0">Days are optional. They show what's planned today and track your week.</p></div>
    <label class="field"><span>Notes (optional)</span><textarea style="min-height:80px" value=${r.notes} onInput=${(e) => upR({ notes: e.target.value })} /></label>
    ${!isNew && html`<div class="row"><button class="btn secondary grow" onClick=${() => save({ copy: true })}>Duplicate</button>
      <button class="btn danger" onClick=${() => confirm('Archive this workout? Your history stays.') && save({ archived: true })}>Archive</button></div>`}
    ${picking && html`<${Sheet} full title="Add exercises" onClose=${() => setPicking(false)} closeLabel="Done">
      <${ExerciseList} ctx=${ctx} wk=${wk} reloadWk=${reloadWk} pickLabel="Add to workout" onPick=${(ex) => { setDirty(true); setItems((l) => [...l, newItem(ex)]); toast(`Added ${ex.name}`); }} /><//>`}
    ${about && html`<${ExerciseDetail} ctx=${ctx} wk=${wk} ex=${about} onClose=${() => setAbout(null)} />`}
  <//>`;
}
