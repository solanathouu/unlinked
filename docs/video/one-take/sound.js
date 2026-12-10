// The mix, v3: the voice-over (ElevenLabs, voice/vo.json, placed by cut.js in window.VOICE), the ElevenLabs Music
// track chosen on 2026-12-09 (music/track.mp3) laid out by cut.js in window.MUSIC, and a few effects made here.
// The music sits low: about -21 LUFS between the lines and about -31 LUFS under the voice (-16 LUFS), and while the
// voice speaks it is also carved by 4 dB around 2.5 kHz so the voice does not sound muffled (lesson of 16/11).
// buildAudio() returns a 48 kHz stereo WAV as base64; the final loudness (-14 LUFS) is set by ffmpeg afterwards.
'use strict';
async function buildAudio() {
  const sr = 48000, ac = new OfflineAudioContext(2, Math.ceil(sr * window.DUR), sr);
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const master = ac.createGain(); master.gain.value = 1; master.connect(ac.destination);
  const fx = ac.createGain(); fx.gain.value = .35; fx.connect(master);
  const noise = ac.createBuffer(1, sr * 2, sr); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = hash(i * .731 + .1) * 2 - 1; }
  const dB = (x) => Math.pow(10, x / 20);
  const load = async (u) => ac.decodeAudioData(await (await fetch(u)).arrayBuffer());

  // ----- voice -----
  const VG = dB(7); // the takes measure about -23 LUFS: +7 dB puts the voice near -16 LUFS
  const vbus = ac.createGain(); vbus.gain.value = VG;
  const air = ac.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 7000; air.gain.value = 2; // a little air (v4 takes, 16/11)
  // a gentle compressor: the takes peak near -1 dBFS before the +7 dB, so the loudest syllables are held down
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 6; comp.ratio.value = 3; comp.attack.value = .005; comp.release.value = .15;
  vbus.connect(air); air.connect(comp); comp.connect(master);
  for (const v of window.VOICE) {
    const b = await load(v.file), s = ac.createBufferSource(); s.buffer = b; s.connect(vbus); s.start(v.t);
  }

  // ----- music -----
  const M = window.MUSIC, track = await load('music/track.mp3');
  const FREE = dB(-8), DUCK = dB(-18);
  const mus = ac.createGain(); mus.gain.value = 0;
  const carve = ac.createBiquadFilter(); carve.type = 'peaking'; carve.frequency.value = 2500; carve.Q.value = .8; carve.gain.value = 0;
  mus.connect(carve); carve.connect(master);
  // the level: free between the lines, ducked under the voice (150 ms down before a line, 350 ms up after it)
  mus.gain.setValueAtTime(FREE, 0);
  const lines = window.VOICE.map((v) => [v.t, v.t + v.speech]).sort((a, b) => a[0] - b[0]);
  const merged = []; for (const [a, b] of lines) { const l = merged[merged.length - 1]; if (l && a - l[1] < .9) l[1] = Math.max(l[1], b); else merged.push([a, b]); }
  for (const [a, b] of merged) {
    mus.gain.setValueAtTime(FREE, Math.max(0, a - .2)); mus.gain.linearRampToValueAtTime(DUCK, a - .05);
    carve.gain.setValueAtTime(0, Math.max(0, a - .2)); carve.gain.linearRampToValueAtTime(-4, a - .05);
    mus.gain.setValueAtTime(DUCK, b + .05); mus.gain.linearRampToValueAtTime(FREE, b + .4);
    carve.gain.setValueAtTime(-4, b + .05); carve.gain.linearRampToValueAtTime(0, b + .4);
  }
  const part = (from, at, dur, dest, fadeIn = .012, fadeOut = .012) => {
    const s = ac.createBufferSource(); s.buffer = track; const g = ac.createGain();
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + fadeIn);
    g.gain.setValueAtTime(1, at + dur - fadeOut); g.gain.linearRampToValueAtTime(0, at + dur);
    s.connect(g); g.connect(dest); s.start(at, from, dur + .02); return s;
  };
  // the teaser: the track's first bars through a low-pass that opens, then a tape stop and silence until the drop
  {
    const s = ac.createBufferSource(); s.buffer = track;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.1;
    lp.frequency.setValueAtTime(500, M.M0); lp.frequency.exponentialRampToValueAtTime(1600, M.stopAt);
    const g = ac.createGain(); g.gain.setValueAtTime(0, M.M0); g.gain.linearRampToValueAtTime(1, M.M0 + .6);
    s.playbackRate.setValueAtTime(1, M.stopAt); s.playbackRate.exponentialRampToValueAtTime(.08, M.stopAt + .32);
    g.gain.setValueAtTime(1, M.stopAt); g.gain.linearRampToValueAtTime(0, M.stopAt + .34);
    s.connect(lp); lp.connect(g); g.connect(mus); s.start(M.M0, 0); s.stop(M.stopAt + .36);
  }
  // from the drop to the end of bar 36, then bars 33-36 again, then on from bar 37 (the break) at the track's time
  const dropT = M.ENTER - M.M0;
  part(dropT, M.ENTER, M.repFrom - M.ENTER, mus, .003);
  const repLen = M.repTrack[1] - M.repTrack[0];
  part(M.repTrack[0], M.repFrom, repLen, mus);
  // the break: a low-pass that closes, then opens on the last beat before the return
  const bk = ac.createBiquadFilter(); bk.type = 'lowpass'; bk.Q.value = 1.2; bk.frequency.value = 20000; bk.connect(mus);
  bk.frequency.setValueAtTime(20000, M.BREAK); bk.frequency.exponentialRampToValueAtTime(420, M.BREAK + .35);
  bk.frequency.setValueAtTime(420, M.RET - 60 / 132); bk.frequency.exponentialRampToValueAtTime(18000, M.RET - .02);
  part(M.after, M.BREAK, M.HIT - M.BREAK + .03, bk, .012, .03);
  // the last hit: a strong downbeat of the same track (bar 41) for one beat, ringing out through a reverb that dies
  // before the last frame; the voice has ended before it
  {
    const ir = ac.createBuffer(2, sr * 2.2, sr);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (hash(i * 1.37 + ch * 9.1) * 2 - 1) * Math.pow(1 - i / d.length, 4); }
    const verb = ac.createConvolver(); verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = .5; verb.connect(vg); vg.connect(master);
    const h = ac.createBufferSource(); h.buffer = track;
    const hg = ac.createGain(); const lvl = FREE * 1.4;
    hg.gain.setValueAtTime(lvl, M.HIT); hg.gain.setValueAtTime(lvl, M.HIT + .28); hg.gain.exponentialRampToValueAtTime(.0005, M.HIT + .8);
    h.connect(hg); hg.connect(master); hg.connect(verb);
    h.start(M.HIT, M.hitFrom, .85);
  }
  mus.gain.setValueAtTime(mus.gain.value, M.HIT - .01);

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
    whoosh: (e) => whoosh(e.t - (e.lead || .3), e.t, e.amp || .2),
    key: (e) => { nz(e.t, .03, .5, 3400, 'bandpass', 3); tone(e.t, 180, .05, .25, 'sine', 90); },
    click: (e) => { nz(e.t, .02, .45, 4200, 'bandpass', 4); tone(e.t, 900, .03, .12, 'triangle'); },
    stamp: (e) => { const a = e.amp || 1; tone(e.t, 120, .14, .55 * a, 'sine', 50); nz(e.t, .06, .45 * a, 2000, 'bandpass', 1.2); },
    typing: (e) => { for (let i = 0; i < e.n; i++) { const t = e.t + i / e.cps + (hash(i * 3.3) - .5) * .01; nz(t, .018, .14 * (.7 + hash(i) * .6), 3600 + hash(i * 1.7) * 1800, 'bandpass', 4); } },
    rewind: (e) => { whoosh(e.t, e.t1, .16, 7000, 900); for (let t = e.t; t < e.t1; t += .045) nz(t, .03, .05, 2500 + hash(t) * 2000, 'bandpass', 5); },
  };
  for (const e of window.SFX) SFX[e.k](e);
  // nothing after the end (never cut inside a note: the hit's tail is over before it)
  master.gain.setValueAtTime(1, window.DUR - .2); master.gain.linearRampToValueAtTime(0, window.DUR);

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
