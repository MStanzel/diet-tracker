// Workout data: loads everything the Workouts tab needs and does the math. No UI here.
import { todayISO, addDays, parseISO } from './calc.js';

export const TYPES = ['Strength', 'Pilates', 'Cardio', 'Stretch'];
export const GROUPS = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Full body'];
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MEASURES = [['waist', 'Waist', 'in'], ['chest', 'Chest', 'in'], ['hips', 'Hips', 'in'], ['arm', 'Arm', 'in'],
  ['thigh', 'Thigh', 'in'], ['calf', 'Calf', 'in'], ['neck', 'Neck', 'in'], ['bodyfat', 'Body fat', '%']];

let builtin = null;
const loadBuiltin = async () => (builtin ||= await (await fetch('data/exercises.json')).json());

export async function loadWk(db) {
  await flushPending(db).catch(() => {}); // workouts finished without signal
  const [lib, d] = await Promise.all([loadBuiltin(), db.loadWorkouts()]);
  const custom = d.exercises.map((e) => ({ ...e, custom: 1, muscles: [], also: [], steps: [] }));
  const pend = pendingWorkouts();
  const have = new Set(pend.map((p) => p.workout.id));
  const all = [...custom, ...lib];
  const wk = {
    exercises: all, exById: Object.fromEntries(all.map((e) => [e.id, e])),
    routines: d.routines, items: {}, measurements: d.measurements,
    workouts: [...d.workouts.filter((w) => !have.has(w.id)), ...pend.map((p) => p.workout)].sort((a, b) => ((b.date + (b.started_at || '')) > (a.date + (a.started_at || '')) ? 1 : -1)),
    sets: {}, unsynced: pend.length,
  };
  for (const i of [...d.routineItems].sort((a, b) => a.position - b.position)) (wk.items[i.routine_id] ||= []).push(i);
  const sets = [...d.sets.filter((s) => !have.has(s.workout_id)), ...pend.flatMap((p) => p.sets)];
  for (const s of sets.sort((a, b) => a.position - b.position || a.set_no - b.set_no)) (wk.sets[s.workout_id] ||= []).push(s);
  return wk;
}
export const exOf = (wk, id, name) => wk.exById[id] || { id, name: name || 'Deleted exercise', type: 'Strength', group: 'Full body', track: 'weight', muscles: [], also: [], steps: [], gone: 1 };

// ---------- workouts saved on the phone until they reach the database ----------
const PEND = 'wk-pending', ACTIVE = 'wk-active';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } };
export const pendingWorkouts = () => read(PEND, []);
export const getActive = () => read(ACTIVE, null);
export const setActive = (a) => write(ACTIVE, a);
export async function saveWorkoutSafely(db, workout, sets) {
  write(PEND, [...pendingWorkouts().filter((p) => p.workout.id !== workout.id), { workout, sets }]);
  try { await flushPending(db); return true; } catch { return false; }
}
let flushing = null;
export function flushPending(db) { // one at a time; a second caller waits for the same run, then checks again
  const run = async () => {
    for (const p of pendingWorkouts()) {
      await db.saveWorkout(p.workout, p.sets);
      write(PEND, pendingWorkouts().filter((x) => x.workout.id !== p.workout.id));
    }
  };
  const mineRun = (flushing || Promise.resolve()).catch(() => {}).then(run);
  flushing = mineRun;
  return mineRun;
}
export const dropPending = (id) => write(PEND, pendingWorkouts().filter((p) => p.workout.id !== id));

// ---------- formatting ----------
export function fmtSec(s) {
  s = Math.max(0, Math.round(Number(s) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}
export const wt = (w) => String(Math.round(Number(w) * 100) / 100);
export function fmtSet(s) {
  if (s.seconds) return fmtSec(s.seconds);
  return Number(s.weight) ? `${wt(s.weight)} × ${s.reps ?? 0}` : `${s.reps ?? 0} reps`;
}
export function fmtTarget(it, ex) {
  const side = ex.sides ? ' each side' : '';
  if (ex.track === 'time') return ex.session && it.sets === 1 ? fmtSec(it.seconds || 0) : `${it.sets} × ${fmtSec(it.seconds || 30)}${side}`;
  return `${it.sets} × ${it.reps || 10}${side}${it.weight ? ` @ ${wt(it.weight)} lb` : ''}`;
}

// ---------- history ----------
export const mine = (wk, pid) => wk.workouts.filter((w) => w.person_id === pid);
// Sets of the most recent workout that had this exercise
export function lastSets(wk, pid, exId, beforeId) {
  for (const w of mine(wk, pid)) {
    if (w.id === beforeId) continue;
    const s = (wk.sets[w.id] || []).filter((x) => x.exercise_id === exId);
    if (s.length) return { date: w.date, sets: s };
  }
  return null;
}
export const est1RM = (s) => (Number(s.weight) && s.reps ? (s.reps === 1 ? Number(s.weight) : Number(s.weight) * (1 + Math.min(s.reps, 15) / 30)) : 0);
// One number that says how good a set was, for bests and charts
export const score = (s, track) => (track === 'time' ? Number(s.seconds) || 0 : Number(s.weight) ? est1RM(s) : 0);
export function bests(sets) {
  const b = { weight: null, reps: null, seconds: null, e1rm: 0 };
  for (const s of sets) {
    if (Number(s.weight) && s.reps && (!b.weight || Number(s.weight) > Number(b.weight.weight) || (Number(s.weight) === Number(b.weight.weight) && s.reps > b.weight.reps))) b.weight = s;
    if (!Number(s.weight) && s.reps && (!b.reps || s.reps > b.reps.reps)) b.reps = s;
    if (s.seconds && (!b.seconds || s.seconds > b.seconds.seconds)) b.seconds = s;
    b.e1rm = Math.max(b.e1rm, est1RM(s));
  }
  return b;
}
export function historyFor(wk, pid, exId) { // oldest first
  return mine(wk, pid).map((w) => ({ date: w.date, id: w.id, sets: (wk.sets[w.id] || []).filter((s) => s.exercise_id === exId) }))
    .filter((x) => x.sets.length).reverse();
}
// New personal bests in a finished workout, compared with everything before it
export function newBests(wk, pid, sets, workoutId) {
  const out = [];
  for (const id of new Set(sets.map((s) => s.exercise_id))) {
    const old = historyFor(wk, pid, id).filter((h) => h.id !== workoutId).flatMap((h) => h.sets);
    if (!old.length) continue;
    const a = bests(old), b = bests(sets.filter((s) => s.exercise_id === id)), ex = exOf(wk, id, sets.find((s) => s.exercise_id === id).exercise_name);
    if (ex.session) continue;
    if (b.weight && (!a.weight || Number(b.weight.weight) > Number(a.weight.weight))) out.push(`${ex.name}: ${wt(b.weight.weight)} lb`);
    else if (b.e1rm > a.e1rm * 1.001 && a.e1rm) out.push(`${ex.name}: ${fmtSet(sets.filter((s) => s.exercise_id === id).sort((x, y) => est1RM(y) - est1RM(x))[0])}`);
    else if (b.reps && !a.weight && (!a.reps || b.reps.reps > a.reps.reps)) out.push(`${ex.name}: ${b.reps.reps} reps`);
    else if (b.seconds && a.seconds && b.seconds.seconds > a.seconds.seconds) out.push(`${ex.name}: ${fmtSec(b.seconds.seconds)}`);
  }
  return out;
}

// ---------- schedule, streaks, nudges ----------
export const weekStart = (iso) => addDays(iso, -((parseISO(iso).getDay() + 6) % 7)); // Monday
export const routinesFor = (wk, pid) => wk.routines.filter((r) => !r.archived && (!r.people?.length || r.people.includes(pid)));
export const planned = (wk, pid, iso) => routinesFor(wk, pid).filter((r) => (r.days?.[pid] || []).includes(parseISO(iso).getDay()));
export function weekStreak(wk, pid) { // weeks in a row with at least one workout; this week only adds to it
  const weeks = new Set(mine(wk, pid).map((w) => weekStart(w.date)));
  let w = weekStart(todayISO()), n = 0;
  if (weeks.has(w)) n++;
  for (w = addDays(w, -7); weeks.has(w); w = addDays(w, -7)) n++;
  return n;
}
export function nudge(wk, pid) { // a muscle group you normally train that has gone quiet
  const today = todayISO(), last = {}, count = {};
  for (const w of mine(wk, pid)) {
    if (w.date < addDays(today, -60)) break;
    for (const g of new Set((wk.sets[w.id] || []).map((s) => exOf(wk, s.exercise_id)).filter((e) => !e.session && !e.gone && e.group !== 'Full body').map((e) => e.group))) {
      last[g] = last[g] || w.date; count[g] = (count[g] || 0) + 1;
    }
  }
  const quiet = Object.keys(last).filter((g) => count[g] >= 2)
    .map((g) => [g, Math.round((parseISO(today) - parseISO(last[g])) / 864e5)]).filter((x) => x[1] >= 8).sort((a, b) => b[1] - a[1])[0];
  return quiet ? `It's been ${quiet[1]} days since you trained ${quiet[0].toLowerCase()}.` : '';
}

// Plates for one side of the bar, heaviest first
export function plates(total, bar, have = [45, 35, 25, 10, 5, 2.5]) {
  let left = Math.round(((total - bar) / 2) * 100) / 100; const out = [];
  if (left < 0) return { out, left };
  for (const p of have) while (left >= p - 1e-9) { out.push(p); left = Math.round((left - p) * 100) / 100; }
  return { out, left };
}
export function searchExercises(list, q) {
  const ws = q.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
  return list.filter((e) => { const n = `${e.name} ${e.alias || ''} ${e.type} ${e.equip || ''} ${(e.muscles || []).join(' ')}`.toLowerCase().replace(/[^a-z0-9 ]+/g, ' '); return ws.every((w) => n.includes(w) || n.replace(/ /g, '').includes(w)); });
}
