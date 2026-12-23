// Workout and body progress (charts, calendar, personal bests, measurements).
import { useState } from '../vendor/vendor.js';
import { html, NumInput, toast } from './ui.js';
import { todayISO, addDays, parseISO, toISO, fmtDate, r1 } from './calc.js';
import { mine, exOf, historyFor, bests, score, wt, fmtSec, weekStreak, MEASURES, weekStart } from './wkdata.js';
import { LineChart } from './progress.js';

function Calendar({ days, onPick }) {
  const [m, setM] = useState(() => todayISO().slice(0, 7));
  const first = parseISO(m + '-01'), pad = (first.getDay() + 6) % 7, n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), today = todayISO();
  const shift = (d) => setM(toISO(new Date(first.getFullYear(), first.getMonth() + d, 1)).slice(0, 7));
  return html`<div class="card"><div class="row between"><button class="btn ghost" aria-label="Previous month" onClick=${() => shift(-1)}>‹</button><b>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
    <button class="btn ghost" aria-label="Next month" disabled=${m >= today.slice(0, 7)} onClick=${() => shift(1)}>›</button></div>
    <div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => html`<i>${d}</i>`)}${Array.from({ length: pad }, () => html`<span></span>`)}
      ${Array.from({ length: n }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, '0')}`, w = days[d]; return html`<button class=${(w ? 'on ' : '') + (d === today ? 'today' : '')} disabled=${!w} aria-label=${`${fmtDate(d)}${w ? ', ' + w.map((x) => x.name).join(', ') : ''}`} onClick=${() => w && onPick(w[0])}>${i + 1}</button>`; })}</div></div>`;
}

export function WorkoutProgress({ ctx, wk, onOpen }) {
  const pid = ctx.person.id, ws = mine(wk, pid), today = todayISO();
  const [sel, setSel] = useState('');
  if (!ws.length) return html`<div class="card empty">Finish a workout and your charts, calendar and personal bests show up here.</div>`;
  const days = {}; ws.forEach((w) => (days[w.date] ||= []).push(w));
  const counts = {}; ws.forEach((w) => new Set((wk.sets[w.id] || []).map((s) => s.exercise_id)).forEach((id) => { counts[id] = (counts[id] || 0) + 1; }));
  const ids = Object.keys(counts).sort((a, b) => counts[b] - counts[a]), cur = counts[sel] ? sel : ids[0];
  const nameOf = (id) => exOf(wk, id, ws.flatMap((w) => wk.sets[w.id] || []).find((s) => s.exercise_id === id)?.exercise_name).name;
  const ex = exOf(wk, cur), h = cur ? historyFor(wk, pid, cur) : [];
  const loaded = h.some((x) => x.sets.some((s) => Number(s.weight)));
  const val = (x) => (ex.track === 'time' ? Math.max(...x.sets.map((s) => s.seconds || 0)) / (ex.session ? 60 : 1) : loaded ? Math.max(...x.sets.map((s) => Number(s.weight) || 0)) : Math.max(...x.sets.map((s) => s.reps || 0)));
  const est = (x) => Math.max(...x.sets.map((s) => score(s, ex.track)));
  const chart = []; if (h.length) for (let d = h[0].date, end = h[h.length - 1].date; d <= end; d = addDays(d, 1)) chart.push(d);
  const at = Object.fromEntries(h.map((x) => [x.date, x])), showEst = loaded && ex.track === 'weight';
  const wk0 = weekStart(today), mon = today.slice(0, 7), muscles = {};
  for (const w of ws) { if (w.date < addDays(today, -6)) break; for (const s of wk.sets[w.id] || []) { const e = exOf(wk, s.exercise_id); if (!e.session && !e.gone) muscles[e.group] = (muscles[e.group] || 0) + 1; } }
  const mk = Object.keys(muscles).sort((a, b) => muscles[b] - muscles[a]), streak = weekStreak(wk, pid);
  return html`
    <div class="grid3"><div class="card"><div class="big">${ws.filter((w) => w.date >= wk0).length}</div><div class="small muted">this week</div></div><div class="card"><div class="big">${ws.filter((w) => w.date.startsWith(mon)).length}</div><div class="small muted">this month</div></div>
      <div class="card"><div class="big">${streak}</div><div class="small muted">week${streak === 1 ? '' : 's'} in a row</div></div></div>
    <${Calendar} days=${days} onPick=${onOpen} />
    <div class="card chart"><h2 style="margin-bottom:8px">Exercise progress</h2>
      <select aria-label="Exercise" value=${cur} onChange=${(e) => setSel(e.target.value)}>${ids.map((i) => html`<option value=${i}>${nameOf(i)}</option>`)}</select>
      ${chart.length > 1 ? html`<div style="margin-top:10px"><${LineChart} dates=${chart} connect lines=${[...(showEst ? [{ values: chart.map((d) => (at[d] && est(at[d]) ? est(at[d]) : null)), color: 'var(--good)', dash: true }] : []), { values: chart.map((d) => (at[d] ? val(at[d]) : null)), color: 'var(--accent)', dots: true, width: 2 }]} /></div>
        <div class="legend"><span><i style="background:var(--accent)"></i>${ex.track === 'time' ? (ex.session ? 'Minutes' : 'Longest set (seconds)') : loaded ? 'Heaviest set (lb)' : 'Most reps in a set'}</span>${showEst && html`<span><i style="background:var(--good)"></i>Estimated 1-rep max</span>`}</div>`
        : html`<p class="empty">The chart starts after you've done this on two different days.</p>`}</div>
    ${mk.length > 0 && html`<div class="card"><h2 style="margin-bottom:8px">Sets in the last 7 days</h2>${mk.map((g) => html`<div class="row small" style="margin-bottom:6px"><span style="width:76px">${g}</span><div class="bar grow"><div style=${`width:${(muscles[g] / muscles[mk[0]]) * 100}%`}></div></div><b style="width:24px;text-align:right">${muscles[g]}</b></div>`)}</div>`}
    <div class="card"><h2>Personal bests</h2><ul class="list">${ids.filter((i) => !exOf(wk, i).session).slice(0, 30).map((i) => { const b = bests(historyFor(wk, pid, i).flatMap((x) => x.sets)); return html`<li class="item" onClick=${() => { setSel(i); }}><div class="grow name ellipsis">${nameOf(i)}</div>
      <div class="kcal">${b.weight ? `${wt(b.weight.weight)} lb × ${b.weight.reps}` : b.reps ? `${b.reps.reps} reps` : fmtSec(b.seconds?.seconds)}</div></li>`; })}</ul></div>`;
}

export function BodyProgress({ ctx, wk, reloadWk }) {
  const pid = ctx.person.id, today = todayISO(), [kind, setKind] = useState('waist'), [v, setV] = useState(null), [busy, setBusy] = useState(false);
  const [, label, unit] = MEASURES.find((m) => m[0] === kind);
  const all = wk.measurements.filter((m) => m.person_id === pid).sort((a, b) => (a.date < b.date ? -1 : 1)), ms = all.filter((m) => m.kind === kind);
  const save = async (date, value) => { setBusy(true); try { await ctx.db.setMeasure(pid, date, kind, value); await reloadWk(); setV(null); toast(value == null ? 'Removed' : `${label} saved`); } catch (e) { toast("Couldn't save: " + e.message); } setBusy(false); };
  const series = (list, get) => { const o = Object.fromEntries(list.map((x) => [x.date, Number(get(x))])), d = []; if (list.length) for (let x = list[0].date; x <= list[list.length - 1].date; x = addDays(x, 1)) d.push(x); return html`<${LineChart} dates=${d} connect lines=${[{ values: d.map((x) => o[x] ?? null), color: 'var(--accent)', dots: true, width: 2 }]} />`; };
  const ws = ctx.core.weights.filter((w) => w.person_id === pid);
  return html`<div class="card"><h2>${ctx.person.name}'s measurements</h2>
      <div class="chips" style="margin-top:8px">${MEASURES.map(([k, l]) => html`<button class=${'chip' + (k === kind ? ' on' : '')} onClick=${() => { setKind(k); setV(null); }}>${l}</button>`)}</div>
      <div class="row"><${NumInput} key=${kind} aria-label=${label} placeholder=${ms.length ? `Last: ${r1(ms[ms.length - 1].value)}` : label} value=${v} onChange=${setV} /><span class="muted">${unit}</span><button class="btn" disabled=${!v || busy} onClick=${() => save(today, r1(v))}>Save</button></div>
      ${ms.length > 1 && html`<div class="chart" style="margin-top:12px">${series(ms, (x) => x.value)}</div>`}
      <ul class="list" style="margin-top:6px">${ms.slice(-5).reverse().map((m) => html`<li class="item" style="cursor:default"><div class="grow">${fmtDate(m.date)}</div><b>${r1(m.value)} ${unit}</b><button class="btn danger" aria-label="Remove" style="padding:4px 8px" onClick=${() => confirm('Remove this measurement?') && save(m.date, null)}>✕</button></li>`)}</ul></div>
    ${ws.length > 1 && html`<div class="card chart"><h2>${ctx.person.name}'s weight (lb)</h2>${series(ws.filter((w) => w.date >= addDays(today, -365)), (x) => x.weight)}<p class="small muted" style="margin:6px 0 0">Log your weight on the Today tab.</p></div>`}`;
}
