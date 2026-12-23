// Exercise library: demos (photos or animated figure), form guides, search, add your own.
import { useState, useEffect, useRef, useMemo } from '../vendor/vendor.js';
import { html, Sheet, toast } from './ui.js';
import { uuid } from './db.js';
import { fmtDate } from './calc.js';
import { TYPES, GROUPS, searchExercises, historyFor, fmtSet, bests, wt, fmtSec, mine } from './wkdata.js';

const typeIcon = { Strength: '🏋️', Pilates: '🤸', Cardio: '🏃', Stretch: '🧘' };
export const imgUrl = (e, n) => `img/ex/${encodeURIComponent(e.id)}_${n}.webp`;

// ---------- animated figure (side view), drawn from joint angles ----------
const LEN = { t1: 22, t2: 22, h: 13, ua: 20, fa: 20, th: 30, sh: 30 };
function joints(a) {
  const go = (p, ang, len) => [p[0] + Math.cos(ang * Math.PI / 180) * len, p[1] + Math.sin(ang * Math.PI / 180) * len];
  const hip = [0, 0], mid = go(hip, a.t1, LEN.t1), neck = go(mid, a.t2, LEN.t2), head = go(neck, a.h, LEN.h);
  const el = go(neck, a.ua, LEN.ua), ha = go(el, a.fa, LEN.fa);
  const el2 = go(neck, a.ua2 ?? a.ua, LEN.ua), ha2 = go(el2, a.fa2 ?? a.fa, LEN.fa);
  const kn = go(hip, a.th, LEN.th), ft = go(kn, a.sh, LEN.sh);
  const kn2 = go(hip, a.th2 ?? a.th, LEN.th), ft2 = go(kn2, a.sh2 ?? a.sh, LEN.sh);
  const J = { hip, mid, neck, head, el, ha, el2, ha2, kn, ft, kn2, ft2 };
  const low = Math.min(...Object.entries(J).map(([k, p]) => p[1] - (k === 'head' ? 4 : 0)));
  for (const k in J) J[k] = [J[k][0], J[k][1] - low];
  return J;
}
export function Figure({ fig, still }) {
  const ref = useRef();
  const mix = (t) => { const [a, b] = fig.f, o = {}; for (const k in b) o[k] = (a[k] ?? b[k]) + (b[k] - (a[k] ?? b[k])) * t; return o; };
  const box = useMemo(() => {
    let x0 = 1e9, x1 = -1e9, y1 = 0;
    for (let t = 0; t <= 1; t += 0.1) for (const p of Object.values(joints(mix(t)))) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const w = Math.max(x1 - x0 + 30, (y1 + 34) * 1.5), h = w / 1.5;
    return { x: (x0 + x1) / 2 - w / 2, y: 14 - h, w, h };
  }, [fig]);
  const paths = (t) => {
    const j = joints(mix(t)), l = (...ks) => 'M' + ks.map((k) => `${j[k][0].toFixed(1)},${(-j[k][1]).toFixed(1)}`).join('L');
    return { far: l('neck', 'el2', 'ha2') + l('hip', 'kn2', 'ft2'), body: `M${j.hip[0]},${-j.hip[1]}Q${j.mid[0]},${-j.mid[1]} ${j.neck[0]},${-j.neck[1]}`, near: l('hip', 'kn', 'ft'), arm: l('neck', 'el', 'ha'), head: j.head };
  };
  const p0 = paths(0);
  useEffect(() => {
    if (still) return;
    let raf; const t0 = performance.now(), hold = 350;
    const tick = (now) => {
      const el = ref.current; if (!el) return;
      const full = fig.ms * 2 + hold * 2; let x = (now - t0) % full, t;
      if (x < fig.ms) t = x / fig.ms; else if (x < fig.ms + hold) t = 1; else if (x < fig.ms * 2 + hold) t = 1 - (x - fig.ms - hold) / fig.ms; else t = 0;
      const p = paths(t * t * (3 - 2 * t)), c = el.children;
      c[1].setAttribute('d', p.far); c[2].setAttribute('d', p.near); c[3].setAttribute('d', p.body); c[4].setAttribute('d', p.arm);
      c[5].setAttribute('cx', p.head[0]); c[5].setAttribute('cy', -p.head[1]);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fig, still]);
  return html`<svg class="figure" ref=${ref} viewBox=${`${box.x} ${box.y} ${box.w} ${box.h}`} role="img" aria-label="Animated figure showing the movement">
    <line x1=${box.x} x2=${box.x + box.w} y1="6" y2="6" class="floor" />
    <path d=${p0.far} class="limb far" /><path d=${p0.near} class="limb" /><path d=${p0.body} class="torso" /><path d=${p0.arm} class="limb arm" />
    <circle cx=${p0.head[0]} cy=${-p0.head[1]} r="8" class="head" /></svg>`;
}

export function Demo({ ex }) { // start and end photos, alternating
  const [n, setN] = useState(0);
  const [play, setPlay] = useState(true);
  useEffect(() => { setN(0); if (!ex.img || !play) return; const t = setInterval(() => setN((x) => 1 - x), 1300); return () => clearInterval(t); }, [ex.id, play]);
  if (ex.fig) return html`<div class="demo"><${Figure} fig=${ex.fig} key=${ex.id} /></div>`;
  if (!ex.img) return null;
  return html`<div class="demo" onClick=${() => { if (play) setPlay(false); else setN(1 - n); }}>
    <img src=${imgUrl(ex, 0)} alt=${ex.name + ', start'} style=${`opacity:${n ? 0 : 1}`} /><img src=${imgUrl(ex, 1)} alt=${ex.name + ', end'} style=${`opacity:${n ? 1 : 0}`} />
    <span class="demotag">${n ? 'End' : 'Start'}${play ? '' : ' · tap to switch'}</span></div>`;
}
export function Thumb({ ex }) {
  if (ex.img) return html`<img class="thumb" loading="lazy" src=${imgUrl(ex, 0)} alt="" />`;
  if (ex.fig) return html`<span class="thumb"><${Figure} fig=${ex.fig} still /></span>`;
  return html`<span class="thumb ic">${typeIcon[ex.type] || '🏋️'}</span>`;
}
const cap = (s) => s && s[0].toUpperCase() + s.slice(1);
export const exSub = (e) => [e.type === 'Strength' ? e.group : e.type, e.equip && cap(e.equip)].filter(Boolean).join(' · ');

export function Guide({ ex }) {
  const g = ex.guide, steps = g?.steps || ex.steps || [];
  const list = (t, a, c) => a?.length > 0 && html`<h4>${t}</h4><ul class=${'gl ' + (c || '')}>${a.map((x) => html`<li>${x}</li>`)}</ul>`;
  return html`<div class="guide">
    ${g?.safety && html`<div class="banner">⚠️ ${g.safety}</div>`}
    ${steps.length > 0 && html`<h4>How to do it</h4><ol class="gl">${steps.map((x) => html`<li>${x}</li>`)}</ol>`}
    ${g?.breath && html`<h4>Breathing</h4><p>${g.breath}</p>`}
    ${list('Think about', g?.cues, 'cue')}${list('Common mistakes', g?.avoid, 'bad')}
    ${(g?.easier || g?.harder) && html`<div class="grid2" style="margin-top:12px">
      ${g.easier && html`<div class="card" style="margin:0"><b class="small">Make it easier</b><div class="small">${g.easier}</div></div>`}
      ${g.harder && html`<div class="card" style="margin:0"><b class="small">Make it harder</b><div class="small">${g.harder}</div></div>`}</div>`}
    ${ex.notes && html`<h4>Notes</h4><p style="white-space:pre-wrap">${ex.notes}</p>`}
  </div>`;
}

export function ExerciseDetail({ ctx, wk, ex, pid, onClose, onUse, useLabel, onEdit }) {
  const h = historyFor(wk, pid || ctx.person.id, ex.id), b = bests(h.flatMap((x) => x.sets));
  return html`<${Sheet} full title=${ex.name} onClose=${onClose}
    footer=${(onUse || onEdit) && html`${onEdit && html`<button class="btn secondary" onClick=${onEdit}>Edit</button>`}${onUse && html`<button class="btn" onClick=${onUse}>${useLabel}</button>`}`}>
    <${Demo} ex=${ex} />
    <div class="small muted" style="margin:8px 0">${exSub(ex)}${ex.muscles?.length ? ` · works ${[...ex.muscles, ...(ex.also || [])].slice(0, 5).join(', ')}` : ''}${ex.sides ? ' · each side' : ''}</div>
    ${h.length > 0 && html`<div class="card"><div class="row between"><b>Your history</b><span class="small muted">
      ${b.weight ? `Best ${wt(b.weight.weight)} lb × ${b.weight.reps}` : b.reps ? `Best ${b.reps.reps} reps` : b.seconds ? `Longest ${fmtSec(b.seconds.seconds)}` : ''}</span></div>
      ${h.slice(-4).reverse().map((x) => html`<div class="small" style="margin-top:6px"><span class="muted">${fmtDate(x.date)}:</span> ${x.sets.map(fmtSet).join(', ')}</div>`)}</div>`}
    <${Guide} ex=${ex} />
  <//>`;
}

export function ExerciseList({ ctx, wk, reloadWk, onPick, pickLabel }) {
  const [q, setQ] = useState('');
  const [f, setF] = useState('All');
  const [equip, setEquip] = useState('');
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null);
  const [max, setMax] = useState(40);
  useEffect(() => setMax(40), [q, f, equip]);
  const used = useMemo(() => {
    const m = {}; mine(wk, ctx.person.id).slice(0, 60).forEach((w) => new Set((wk.sets[w.id] || []).map((s) => s.exercise_id)).forEach((id) => { m[id] = (m[id] || 0) + 1; }));
    return m;
  }, [wk, ctx.person.id]);
  const equips = useMemo(() => [...new Set(wk.exercises.map((e) => e.equip).filter(Boolean))].sort(), [wk]);
  let list = wk.exercises.filter((e) => !e.archived);
  if (f === 'Yours') list = list.filter((e) => used[e.id] || e.custom);
  else if (f !== 'All') list = list.filter((e) => (TYPES.includes(f) ? e.type === f : e.type === 'Strength' && e.group === f));
  if (equip) list = list.filter((e) => e.equip === equip);
  if (q.trim()) list = searchExercises(list, q);
  const first = q.trim().toLowerCase();
  // What you do most, then exercises with a full guide, then the rest
  list = [...list].sort((a, b) => (used[b.id] || 0) - (used[a.id] || 0) || !!b.custom - !!a.custom || !!b.guide - !!a.guide
    || (first && b.name.toLowerCase().startsWith(first) - a.name.toLowerCase().startsWith(first)) || a.name.localeCompare(b.name));
  return html`
    <div class="row" style="margin-bottom:8px">
      <div class="search grow"><input type="search" placeholder="Search exercises" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
      <button class="btn" onClick=${() => setForm({ name: q.trim() })}>+ New</button></div>
    <div class="chips">${['All', 'Yours', 'Pilates', 'Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Cardio', 'Stretch'].map((x) =>
      html`<button class=${'chip' + (f === x ? ' on' : '')} onClick=${() => setF(x)}>${x}</button>`)}</div>
    <select aria-label="Equipment" style="margin-bottom:10px" value=${equip} onChange=${(e) => setEquip(e.target.value)}>
      <option value="">Any equipment</option>${equips.map((x) => html`<option value=${x}>${cap(x)}</option>`)}</select>
    <div class="card" style="padding:4px 14px">
      ${list.length === 0 ? html`<div class="empty">${f === 'Yours' && !q ? 'Exercises you log or create show up here.' : 'No match. Tap "+ New" to add it.'}</div>` :
      html`<ul class="list">${list.slice(0, max).map((e) => html`<li class="item" key=${e.id} onClick=${() => (onPick ? onPick(e) : setOpen(e))}>
        <${Thumb} ex=${e} /><div class="grow"><div class="name">${e.name}</div><div class="small muted">${exSub(e)}${e.guide ? ' · full guide' : ''}</div></div>
        ${onPick ? html`<button class="iconbtn" aria-label=${'About ' + e.name} style="font-size:16px" onClick=${(x) => { x.stopPropagation(); setOpen(e); }}>i</button>` : html`<span class="muted">›</span>`}</li>`)}</ul>`}
      ${list.length > max && html`<button class="btn ghost block" onClick=${() => setMax(max + 60)}>Show more (${list.length - max})</button>`}
    </div>
    ${open && html`<${ExerciseDetail} ctx=${ctx} wk=${wk} ex=${open} onClose=${() => setOpen(null)}
      onUse=${onPick && (() => { setOpen(null); onPick(open); })} useLabel=${pickLabel} onEdit=${open.custom && (() => { setForm(open); setOpen(null); })} />`}
    ${form && html`<${ExerciseForm} ctx=${ctx} ex=${form} onClose=${() => setForm(null)} onSaved=${async (e) => { await reloadWk(); setForm(null); if (onPick && !form.id && !e.archived) onPick(e); }} />`}`;
}

function ExerciseForm({ ctx, ex, onClose, onSaved }) {
  const [e, setE] = useState({ id: ex.id || uuid(), name: ex.name || '', type: ex.type || 'Strength', group: ex.group || 'Full body', equip: ex.equip || '', track: ex.track || 'weight', sides: !!ex.sides, notes: ex.notes || '', archived: false });
  const set = (k, v) => setE({ ...e, [k]: v });
  const save = async (extra) => { const o = { ...e, name: e.name.trim(), ...extra }; await ctx.db.saveExercise(o); toast(o.archived ? 'Exercise removed from the list' : 'Exercise saved'); await onSaved({ ...o, custom: 1, muscles: [], also: [], steps: [] }); };
  return html`<${Sheet} title=${ex.id ? 'Edit exercise' : 'New exercise'} onClose=${onClose}
    footer=${html`${ex.id && html`<button class="btn danger" onClick=${() => confirm('Remove this exercise from the list? Workouts you already logged keep it.') && save({ archived: true })}>Remove</button>`}
      <button class="btn" disabled=${!e.name.trim()} onClick=${() => save()}>Save</button>`}>
    <label class="field"><span>Name</span><input value=${e.name} onInput=${(x) => set('name', x.target.value)} placeholder="e.g. Reformer footwork" /></label>
    <span class="small muted">How do you track it?</span>
    <div class="chips" style="margin-top:4px">${[['weight', 'Weight + reps'], ['reps', 'Reps only'], ['time', 'Time']].map(([k, l]) => html`<button class=${'chip' + (e.track === k ? ' on' : '')} onClick=${() => set('track', k)}>${l}</button>`)}</div>
    <div class="grid2">
      <label class="field"><span>Type</span><select value=${e.type} onChange=${(x) => set('type', x.target.value)}>${TYPES.map((t) => html`<option>${t}</option>`)}</select></label>
      <label class="field"><span>Works mostly</span><select value=${e.group} onChange=${(x) => set('group', x.target.value)}>${GROUPS.map((t) => html`<option>${t}</option>`)}</select></label></div>
    <label class="check"><input type="checkbox" checked=${e.sides} onChange=${(x) => set('sides', x.target.checked)} />Done on each side</label>
    <label class="field"><span>Form notes, tips or a video link (optional)</span><textarea style="min-height:100px" value=${e.notes} onInput=${(x) => set('notes', x.target.value)} /></label>
  <//>`;
}
