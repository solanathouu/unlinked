// The mix: the chosen ElevenLabs Music track (music/track.mp3, film time = track time) plus effects made here
// (whooshes on camera moves, the Enter key, the rewind, the tape stop before the drop, stamps). cut.js lists the
// effects in window.SFX while it builds the shots. buildAudio() returns a 48 kHz stereo WAV as base64; loudness
// is set afterwards by ffmpeg (loudnorm, -14 LUFS).
'use strict';
async function buildAudio() {
  const sr = 48000, ac = new OfflineAudioContext(2, Math.ceil(sr * window.DUR), sr);
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const master = ac.createGain(); master.gain.value = 1; master.connect(ac.destination);
  const fx = ac.createGain(); fx.gain.value = .5; fx.connect(master);
  const noise = ac.createBuffer(1, sr * 2, sr); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = hash(i * .731 + .1) * 2 - 1; }

  // ----- music -----
  const track = await ac.decodeAudioData(await (await fetch('music/track.mp3')).arrayBuffer());
  const M = window.MIX; // { stopAt, dropAt, end } from cut.js
  const mus = ac.createGain(); mus.connect(master);
  // part 1: the teaser, then a tape stop (playback rate and level fall together), then silence until the drop
  const a = ac.createBufferSource(); a.buffer = track;
  const la = ac.createBiquadFilter(); la.type = 'lowpass'; la.Q.value = 1.1;
  la.frequency.setValueAtTime(500, 0); la.frequency.exponentialRampToValueAtTime(1600, M.stopAt);
  const ga = ac.createGain(); a.connect(la); la.connect(ga); ga.connect(mus);
  a.playbackRate.setValueAtTime(1, M.stopAt); a.playbackRate.exponentialRampToValueAtTime(.08, M.stopAt + .32);
  ga.gain.setValueAtTime(1, M.stopAt); ga.gain.linearRampToValueAtTime(0, M.stopAt + .34);
  a.start(0, 0); a.stop(M.stopAt + .36);
  // part 2: from the drop on, the track at its own time
  // the break: the same bars through a low-pass that closes, then opens again on the last beat before the return
  const b = ac.createBufferSource(); b.buffer = track;
  const lb = ac.createBiquadFilter(); lb.type = 'lowpass'; lb.Q.value = 1.2; lb.frequency.value = 20000;
  lb.frequency.setValueAtTime(20000, M.breakFrom); lb.frequency.exponentialRampToValueAtTime(420, M.breakFrom + .35);
  lb.frequency.setValueAtTime(420, M.breakTo - 60 / 132); lb.frequency.exponentialRampToValueAtTime(18000, M.breakTo - .02);
  const gb = ac.createGain(); gb.gain.setValueAtTime(1, M.breakFrom); gb.gain.linearRampToValueAtTime(.8, M.breakFrom + .35);
  gb.gain.setValueAtTime(.8, M.breakTo - .3); gb.gain.linearRampToValueAtTime(1, M.breakTo);
  b.connect(lb); lb.connect(gb); gb.connect(mus);
  b.start(M.dropAt, M.dropAt);
  // the last hit: the track ends quietly on the downbeat of bar 61, so a strong downbeat of the same track (the
  // return, bar 41) is played there for one beat and rings out through a reverb that dies before the last frame
  if (M.hitAt) {
    gb.gain.setValueAtTime(gb.gain.value, M.hitAt - .01); gb.gain.linearRampToValueAtTime(0, M.hitAt + .02);
    const ir = ac.createBuffer(2, sr * 2.2, sr);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (hash(i * 1.37 + ch * 9.1) * 2 - 1) * Math.pow(1 - i / d.length, 4); }
    const verb = ac.createConvolver(); verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = .55; verb.connect(vg); vg.connect(mus);
    const h = ac.createBufferSource(); h.buffer = track;
    const hg = ac.createGain(); hg.gain.setValueAtTime(1.05, M.hitAt); hg.gain.setValueAtTime(1.05, M.hitAt + .28); hg.gain.exponentialRampToValueAtTime(.001, M.hitAt + .75);
    h.connect(hg); hg.connect(mus); hg.connect(verb);
    h.start(M.hitAt, M.hitFrom, .8);
    tone(M.hitAt, 62, 1.4, .5, 'sine', 38); // a low boom under it
  }
  // the end: the hit and its tail, then nothing (never cut inside a note)
  mus.gain.setValueAtTime(1, M.end - .25); mus.gain.linearRampToValueAtTime(0, M.end);

  // ----- effects -----
  function nz(t, dur, amp, f, type, q = 1, at = .001, dest = fx) {
    const s = ac.createBufferSource(); s.buffer = noise;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + at); g.gain.exponentialRampToValueAtTime(.0004, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest); s.start(t, hash(t * 7.3) * 1.5); s.stop(t + dur + .02);
  }
  function tone(t, f, dur, amp, type = 'sine', f2 = 0) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type;
    o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .004); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
    o.connect(g); g.connect(fx); o.start(t); o.stop(t + dur + .02);
  }
  function whoosh(t0, t1, amp = .25, f0 = 400, f1 = 6000) {
    const s = ac.createBufferSource(); s.buffer = noise; s.loop = true;
    const fl = ac.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 1.6;
    fl.frequency.setValueAtTime(f0, t0); fl.frequency.exponentialRampToValueAtTime(f1, t1);
    const g = ac.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(amp, t1); g.gain.exponentialRampToValueAtTime(.0005, t1 + .2);
    s.connect(fl); fl.connect(g); g.connect(fx); s.start(t0); s.stop(t1 + .25);
  }
  const SFX = {
    whoosh: (e) => whoosh(e.t - (e.lead || .3), e.t, e.amp || .22),
    key: (e) => { nz(e.t, .03, .5, 3400, 'bandpass', 3); tone(e.t, 180, .05, .25, 'sine', 90); },
    click: (e) => { nz(e.t, .02, .45, 4200, 'bandpass', 4); tone(e.t, 900, .03, .12, 'triangle'); },
    stamp: (e) => { tone(e.t, 120, .14, .55, 'sine', 50); nz(e.t, .06, .45, 2000, 'bandpass', 1.2); },
    typing: (e) => { for (let i = 0; i < e.n; i++) { const t = e.t + i / e.cps + (hash(i * 3.3) - .5) * .01; nz(t, .018, .18 * (.7 + hash(i) * .6), 3600 + hash(i * 1.7) * 1800, 'bandpass', 4); } },
    // the rewind: a falling band of tape noise under the fast backwards footage
    rewind: (e) => { whoosh(e.t, e.t1, .2, 7000, 900); for (let t = e.t; t < e.t1; t += .045) nz(t, .03, .06, 2500 + hash(t) * 2000, 'bandpass', 5); },
  };
  for (const e of window.SFX) SFX[e.k](e);

  const buf = await ac.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1), n = L.length;
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = peak > .98 ? .98 / peak : 1;
  const ab = new ArrayBuffer(44 + n * 4), dv = new DataView(ab);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE'); ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); ws(36, 'data'); dv.setUint32(40, n * 4, true);
  const cl = (x) => Math.max(-1, Math.min(1, x));
  for (let i = 0; i < n; i++) { dv.setInt16(44 + i * 4, cl(L[i] * g) * 32767, true); dv.setInt16(46 + i * 4, cl(R[i] * g) * 32767, true); }
  const u8 = new Uint8Array(ab); let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(bin);
}
window.buildAudio = buildAudio;
