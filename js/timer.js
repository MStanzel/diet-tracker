// Sounds, countdowns and the standalone Timer (countdown, stopwatch, intervals).
// Everything runs off the clock, so timers stay right even if the phone slows the page down.
import { useState, useEffect, useRef } from '../vendor/vendor.js';
import { html, Sheet, NumInput } from './ui.js';
import { fmtSec } from './wkdata.js';

let ac;
export function unlockSound() { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { /* no sound */ } }
export function beep(freq = 880, ms = 130, n = 1) {
  try { navigator.vibrate?.(n > 1 ? [200, 100, 200] : 60); } catch { /* fine */ }
  if (!ac || ac.state !== 'running') return;
  for (let i = 0; i < n; i++) {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * (ms + 90) / 1000;
    o.frequency.value = freq; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + ms / 1000 + 0.02);
  }
}
export function useNow(on = true, every = 200) {
  const [, set] = useState(0);
  useEffect(() => { if (!on) return; const t = setInterval(() => set((x) => x + 1), every); return () => clearInterval(t); }, [on, every]);
  return Date.now();
}
export function useWakeLock(on) { // keep the screen on
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock, off = false;
    const get = () => { if (document.visibilityState === 'visible' && !off) navigator.wakeLock.request('screen').then((l) => { if (off) l.release(); else lock = l; }).catch(() => {}); };
    get(); document.addEventListener('visibilitychange', get);
    return () => { off = true; document.removeEventListener('visibilitychange', get); lock?.release?.().catch(() => {}); };
  }, [on]);
}

export function TimeInput({ value, onChange }) { // minutes and seconds, since phone number pads have no ":"
  const v = Math.round(Number(value) || 0), m = Math.floor(v / 60), s = v % 60;
  return html`<span class="timein"><${NumInput} aria-label="minutes" value=${m} onChange=${(x) => onChange(Math.max(0, Math.round(x || 0)) * 60 + s)} /><i>m</i>
    <${NumInput} aria-label="seconds" value=${s} onChange=${(x) => onChange(m * 60 + Math.max(0, Math.round(x || 0)))} /><i>s</i></span>`;
}

// Runs a list of phases [{label, sec, kind: 'ready'|'work'|'rest'}] one after another
export function PhaseTimer({ title, phases, onClose, onDone, cue }) {
  const [st, setSt] = useState({ i: 0, end: Date.now() + phases[0].sec * 1000, paused: null });
  const [done, setDone] = useState(false);
  const last = useRef(null), fin = useRef(false), worked = useRef(0);
  useNow(!done && !st.paused, 100); useWakeLock(!done);
  const p = phases[st.i], left = Math.max(0, (st.paused ?? st.end - Date.now()) / 1000), shown = Math.ceil(left - 0.05);
  const finish = (sec) => { if (fin.current) return; fin.current = true; setDone(true); onDone?.(sec); };
  const next = (skip) => {
    if (p.kind === 'work') worked.current += skip ? p.sec - left : p.sec;
    if (st.i + 1 >= phases.length) { beep(1175, 220, 3); return finish(Math.round(worked.current)); }
    const n = phases[st.i + 1]; beep(n.kind === 'work' ? 1175 : 587, 260, n.kind === 'work' ? 1 : 2);
    last.current = null; setSt({ i: st.i + 1, end: Date.now() + n.sec * 1000, paused: null });
  };
  useEffect(() => {
    if (done || st.paused != null) return;
    if (left <= 0) next(); else if (shown <= 3 && shown !== last.current) { last.current = shown; beep(780, 90); }
  });
  const R = 120, C = 2 * Math.PI * R, pct = left / p.sec, after = phases[st.i + 1];
  return html`<${Sheet} full title=${title} onClose=${onClose}
    footer=${done ? html`<button class="btn" onClick=${onClose}>Done</button>` : html`
      <button class="btn secondary" onClick=${() => { unlockSound(); setSt(st.paused == null ? { ...st, paused: left * 1000 } : { ...st, end: Date.now() + st.paused, paused: null }); }}>${st.paused == null ? 'Pause' : 'Resume'}</button>
      <button class="btn secondary" onClick=${() => next(true)}>Skip</button>
      <button class="btn" onClick=${() => { if (p.kind === 'work') worked.current += p.sec - left; finish(Math.round(worked.current)); onClose(); }}>Stop</button>`}>
    <div class=${'phase ' + (done ? 'work' : p.kind)}>
      <h2>${done ? 'Finished 🎉' : p.label}</h2>
      <div class="bigring"><svg viewBox="0 0 270 270"><circle cx="135" cy="135" r=${R} class="track" /><circle cx="135" cy="135" r=${R} class="go" stroke-dasharray=${`${(done ? 1 : pct) * C} ${C}`} /></svg>
        <b>${done ? fmtSec(worked.current) : left > 59.5 ? fmtSec(shown) : shown}</b></div>
      <p class="muted">${done ? 'total work time' : after ? `Next: ${after.label} · ${fmtSec(after.sec)}` : 'Last one'}</p>
      ${cue && !done && html`<p>${cue}</p>`}
    </div><//>`;
}
export function holdPhases(sec, sides, long) {
  if (long) return [{ label: 'Go', sec, kind: 'work' }];
  const r = { label: 'Get ready', sec: 5, kind: 'ready' };
  return sides ? [r, { label: 'First side', sec, kind: 'work' }, { label: 'Switch sides', sec: 5, kind: 'ready' }, { label: 'Second side', sec, kind: 'work' }] : [r, { label: 'Hold', sec, kind: 'work' }];
}

export function TimerScreen({ ctx }) {
  const p0 = ctx.prefs.timer || {};
  const [mode, setMode] = useState(p0.mode || 'down');
  const [down, setDown] = useState(p0.down || 60);
  const [iv, setIv] = useState(p0.iv || { work: 40, rest: 20, rounds: 8 });
  const [run, setRun] = useState(null);
  const [sw, setSw] = useState({ t0: null, acc: 0, laps: [] });
  useNow(!!sw.t0, 100); useWakeLock(!!sw.t0);
  const el = sw.acc + (sw.t0 ? Date.now() - sw.t0 : 0);
  const go = (phases, title) => { unlockSound(); ctx.prefs.timer = { mode, down, iv }; ctx.savePrefs(); setRun({ phases, title }); };
  const total = iv.rounds * (iv.work + iv.rest) - iv.rest;
  return html`
    <div class="chips">${[['down', 'Countdown'], ['iv', 'Intervals'], ['sw', 'Stopwatch']].map(([k, l]) => html`<button class=${'chip' + (mode === k ? ' on' : '')} onClick=${() => setMode(k)}>${l}</button>`)}</div>
    ${mode === 'down' && html`<div class="card">
      <h2 style="margin-bottom:10px">Countdown</h2>
      <div class="chips">${[30, 45, 60, 90, 120, 300, 600].map((s) => html`<button class=${'chip' + (down === s ? ' on' : '')} onClick=${() => setDown(s)}>${s < 60 ? s + ' sec' : fmtSec(s)}</button>`)}</div>
      <div class="row" style="margin:8px 0 14px"><${TimeInput} value=${down} onChange=${setDown} /></div>
      <button class="btn block" disabled=${down < 1} onClick=${() => go([{ label: 'Get ready', sec: 5, kind: 'ready' }, { label: 'Go', sec: down, kind: 'work' }], 'Countdown')}>Start</button></div>`}
    ${mode === 'iv' && html`<div class="card">
      <h2>Intervals</h2><p class="small muted" style="margin:2px 0 12px">Work, rest, repeat. Good for circuits, HIIT and Pilates flows.</p>
      <div class="row between" style="margin-bottom:10px"><b>Work</b><${TimeInput} value=${iv.work} onChange=${(v) => setIv({ ...iv, work: v })} /></div>
      <div class="row between" style="margin-bottom:10px"><b>Rest</b><${TimeInput} value=${iv.rest} onChange=${(v) => setIv({ ...iv, rest: v })} /></div>
      <div class="row between" style="margin-bottom:14px"><b>Rounds</b><${NumInput} style="width:80px;text-align:center" aria-label="rounds" value=${iv.rounds} onChange=${(v) => setIv({ ...iv, rounds: Math.min(99, Math.max(1, Math.round(v || 1))) })} /></div>
      <button class="btn block" disabled=${iv.work < 1} onClick=${() => { const ph = [{ label: 'Get ready', sec: 5, kind: 'ready' }];
        for (let i = 1; i <= iv.rounds; i++) { ph.push({ label: `Round ${i} of ${iv.rounds}`, sec: iv.work, kind: 'work' }); if (i < iv.rounds && iv.rest > 0) ph.push({ label: 'Rest', sec: iv.rest, kind: 'rest' }); }
        go(ph, 'Intervals'); }}>Start · ${fmtSec(total)}</button></div>`}
    ${mode === 'sw' && html`<div class="card" style="text-align:center">
      <div class="swatch">${fmtSec(Math.floor(el / 1000))}<small>.${Math.floor((el % 1000) / 100)}</small></div>
      <div class="row"><button class="btn secondary grow" onClick=${() => (sw.t0 ? setSw({ ...sw, laps: [el, ...sw.laps] }) : setSw({ t0: null, acc: 0, laps: [] }))}>${sw.t0 ? 'Lap' : 'Reset'}</button>
        <button class="btn grow" onClick=${() => setSw(sw.t0 ? { ...sw, t0: null, acc: el } : { ...sw, t0: Date.now() })}>${sw.t0 ? 'Stop' : 'Start'}</button></div>
      ${sw.laps.map((l, i) => html`<div class="row between small" style="margin-top:8px"><span class="muted">Lap ${sw.laps.length - i}</span><span>${fmtSec(Math.floor((l - (sw.laps[i + 1] || 0)) / 1000))}</span></div>`)}</div>`}
    <p class="small muted">Timers beep and buzz. Keep the app open: phones mute web apps once the screen is off, so the app keeps the screen on while a timer runs.</p>
    ${run && html`<${PhaseTimer} title=${run.title} phases=${run.phases} onClose=${() => setRun(null)} />`}`;
}
