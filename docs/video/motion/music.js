// The film's score, composed in code (Web Audio, offline): a 128 BPM two-step garage piece in A minor,
// with the riso printer as its percussion (paper feed, roller clicks), and sound effects on the picture's events.
// Every cut of reel.js falls on a bar line of this grid (BAR = 1.875 s). Our own work: no sample, no third-party audio.
'use strict';
async function buildAudio() {
  const sr = 48000, ac = new OfflineAudioContext(2, Math.ceil(sr * DUR), sr);
  const S16 = BEAT / 4, SW = .028; // sixteenth, swing delay on off sixteenths
  const at = (b, s = 0) => bar(b) + s * S16 + (s % 2 ? SW : 0);
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // ----- buses -----
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 3.5; comp.attack.value = .004; comp.release.value = .18;
  const master = ac.createGain(); master.gain.value = .9; master.connect(comp); comp.connect(ac.destination);
  // reverb (generated impulse: decaying stereo noise)
  const ir = ac.createBuffer(2, sr * 2.6, sr);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (hash(i * 1.37 + ch * 9.1) * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
  const verb = ac.createConvolver(); verb.buffer = ir; const verbOut = ac.createGain(); verbOut.gain.value = .32; verb.connect(verbOut); verbOut.connect(master);
  const send = (node, amt) => { const g = ac.createGain(); g.gain.value = amt; node.connect(g); g.connect(verb); };
  const bus = (g, rv = 0) => { const n = ac.createGain(); n.gain.value = g; n.connect(master); if (rv) send(n, rv); return n; };
  const drums = bus(.95, .06), perc = bus(.8, .12), music = bus(.85, .22), bass = bus(.34), lead = bus(.6, .35), fx = bus(.7, .25);
  // delay on the lead (dotted eighth)
  const dl = ac.createDelay(1); dl.delayTime.value = BEAT * .75; const fb = ac.createGain(); fb.gain.value = .33;
  const dlf = ac.createBiquadFilter(); dlf.type = 'lowpass'; dlf.frequency.value = 3200;
  lead.connect(dl); dl.connect(dlf); dlf.connect(fb); fb.connect(dl); const dlo = ac.createGain(); dlo.gain.value = .4; dlf.connect(dlo); dlo.connect(master);
  // music low-pass (opens in the intro, closes in the break)
  const mlp = ac.createBiquadFilter(); mlp.type = 'lowpass'; mlp.Q.value = .9; mlp.connect(music);
  mlp.frequency.setValueAtTime(420, 0); mlp.frequency.exponentialRampToValueAtTime(2600, T.swan + bar(3.5));
  mlp.frequency.setValueAtTime(9000, T.title); mlp.frequency.setValueAtTime(9000, T.brk - .01); mlp.frequency.exponentialRampToValueAtTime(700, T.brk + .6);
  mlp.frequency.exponentialRampToValueAtTime(3000, T.proof - .1); mlp.frequency.setValueAtTime(9000, T.proof);

  const noise = ac.createBuffer(1, sr * 2, sr); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = hash(i * .731 + .1) * 2 - 1; }
  const panTo = (dest, p) => { const s = ac.createStereoPanner(); s.pan.value = p; s.connect(dest); return s; };

  // ----- instruments -----
  function nz(t, dur, amp, f, type, dest, q = 1, a = .001) {
    const s = ac.createBufferSource(); s.buffer = noise;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + a); g.gain.exponentialRampToValueAtTime(.0004, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest); s.start(t, hash(t * 7.3) * 1.5); s.stop(t + dur + .02);
  }
  function kick(t, amp = 1) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(46, t + .11);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .003); g.gain.exponentialRampToValueAtTime(.001, t + .38);
    o.connect(g); g.connect(drums); o.start(t); o.stop(t + .4);
    nz(t, .012, amp * .3, 4000, 'bandpass', drums);
  }
  function clap(t, amp = .55) { [0, .011, .023].forEach((d, i) => nz(t + d, i === 2 ? .17 : .03, amp * (i === 2 ? 1 : .7), 1500, 'bandpass', drums, 1.4)); nz(t, .09, amp * .35, 5200, 'highpass', drums); }
  function rim(t, amp = .3) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = 1750; g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); o.connect(g); g.connect(perc); o.start(t); o.stop(t + .06); nz(t, .025, amp * .6, 2600, 'bandpass', perc, 3); }
  function hat(t, amp = .16, open = false, p = .2) { nz(t, open ? .2 : .035, amp, 8200, 'highpass', panTo(drums, p)); }
  function shaker(t, amp = .07) { nz(t, .045, amp, 6000, 'bandpass', panTo(perc, -.3), 1.2, .012); }
  function crash(t, amp = .3) { nz(t, 2.2, amp, 6500, 'highpass', panTo(drums, .1), .7); nz(t, 1.4, amp * .6, 3800, 'bandpass', panTo(drums, -.2), .8); }
  // the printer: a roller click and a paper-feed thump
  function roller(t, amp = .12, p = 0) { nz(t, .022, amp, 3100 + hash(t) * 900, 'bandpass', panTo(perc, p), 5); }
  function feed(t, amp = .22) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(55, t + .09); g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(.001, t + .16); o.connect(g); g.connect(perc); o.start(t); o.stop(t + .18); nz(t, .06, amp * .5, 700, 'bandpass', perc, 1.5, .008); }
  function sub(t, m, dur, amp = .55, glide = 0) {
    const o = ac.createOscillator(), o2 = ac.createOscillator(), fl = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sine'; o2.type = 'sawtooth'; o.frequency.setValueAtTime(hz(m), t); o2.frequency.setValueAtTime(hz(m), t);
    if (glide) { o.frequency.exponentialRampToValueAtTime(hz(m + glide), t + dur); o2.frequency.exponentialRampToValueAtTime(hz(m + glide), t + dur); }
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(900, t); fl.frequency.exponentialRampToValueAtTime(260, t + .12);
    const g2 = ac.createGain(); g2.gain.value = .35;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .008); g.gain.setValueAtTime(amp * .85, t + dur * .7); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); o2.connect(fl); fl.connect(g2); g2.connect(g); g.connect(bass); o.start(t); o2.start(t); o.stop(t + dur + .02); o2.stop(t + dur + .02);
  }
  // organ stab (the garage chord): detuned square + saw through a band-pass, short
  function stab(t, notes, amp = .09, dur = .16) {
    const fl = ac.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 1300; fl.Q.value = .6;
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .004); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    fl.connect(g); g.connect(mlp);
    notes.forEach((m, i) => ['square', 'sawtooth'].forEach((ty, j) => { const o = ac.createOscillator(); o.type = ty; o.frequency.value = hz(m); o.detune.value = (j ? 9 : -9) + i * 1.5; const p = panTo(fl, (i % 2 ? .3 : -.3)); o.connect(p); o.start(t); o.stop(t + dur + .02); }));
  }
  function pad(t0, t1, notes, amp = .05, bright = 1) {
    const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1400 * bright; fl.Q.value = .5;
    const g = ac.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(amp, t0 + .25); g.gain.setValueAtTime(amp, t1 - .1); g.gain.linearRampToValueAtTime(0, t1 + .35);
    fl.connect(g); g.connect(mlp);
    notes.forEach((m) => [-11, 0, 11].forEach((dt) => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = dt; const p = panTo(fl, dt / 22); o.connect(p); o.start(t0); o.stop(t1 + .4); }));
  }
  // pluck lead: triangle + sine octave, quick decay
  function pluck(t, m, amp = .22, dur = .32) {
    [['triangle', 0, 1], ['sine', 12, .45], ['square', 0, .06]].forEach(([ty, oct, k]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.value = hz(m + oct); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp * k, t + .005); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(lead); o.start(t); o.stop(t + dur + .02); });
  }
  function tone(t, f, dur, amp, type = 'sine', dest = fx, f2 = 0) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type;
    o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .004); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + .02);
  }
  function whoosh(t0, t1, amp = .22, f0 = 300, f1 = 7000) {
    const s = ac.createBufferSource(); s.buffer = noise; s.loop = true;
    const fl = ac.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 2;
    fl.frequency.setValueAtTime(f0, t0); fl.frequency.exponentialRampToValueAtTime(f1, t1);
    const g = ac.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(amp, t1); g.gain.exponentialRampToValueAtTime(.0005, t1 + .18);
    s.connect(fl); fl.connect(g); g.connect(fx); s.start(t0); s.stop(t1 + .22);
  }
  function riser(t0, t1, amp = .2) { whoosh(t0, t1, amp, 200, 9000); tone(t0, 110, t1 - t0, amp * .5, 'sawtooth', fx, 880); }
  function stampFx(t, amp = .5) { tone(t, 120, .12, amp * .6, 'sine', fx, 55); nz(t, .05, amp * .45, 2200, 'bandpass', fx, 1.2); }
  function keys(t0, n, cps, amp = .08) { for (let i = 0; i < n; i++) { const t = t0 + i / cps + (hash(i * 3.3) - .5) * .012; nz(t, .02, amp * (.7 + hash(i) * .6), 3600 + hash(i * 1.7) * 1800, 'bandpass', panTo(fx, (hash(i * 5.1) - .5) * .4), 4); } }

  // ----- harmony: Fmaj7 | G6 | Em7 | Am9, roots and voicings -----
  const PROG = [
    { root: 41, ch: [57, 60, 64, 65] }, // F: A C E F
    { root: 43, ch: [59, 62, 64, 67] }, // G6: B D E G
    { root: 40, ch: [55, 59, 62, 64] }, // Em7: G B D E
    { root: 45, ch: [59, 60, 64, 67] }, // Am9: B C E G
  ];
  const chordAt = (b) => PROG[((Math.floor(b) % 4) + 4) % 4];
  // the motif: two notes far apart, then the steps that bridge them (A ... E, then D C B A)
  const MOTIF = [[0, 69], [3, 76], [6, 74], [8, 72], [10, 71], [12, 69]];
  const motif = (b, amp = .2, transp = 0) => MOTIF.forEach(([s, m]) => pluck(at(b, s), m + transp + 12, amp));

  // ----- sections (bars) -----
  const KICK = [0, 7, 10], KICK_B = [0, 10], CLAP = [4, 12], STAB = [3, 6, 11, 14];
  function groove(b0, b1, o = {}) {
    for (let b = b0; b < b1; b++) {
      const k = (b - b0) % 2 ? KICK : KICK_B;
      if (!o.noKick) k.forEach((s) => kick(at(b, s), s === 0 ? 1 : .8));
      if (!o.noClap) CLAP.forEach((s) => clap(at(b, s)));
      for (let s = 0; s < 16; s++) {
        if (s % 4 === 2) hat(at(b, s), .3, s === 14 && b % 2 === 1, .25);
        else if (o.full && s % 2 === 1) hat(at(b, s), .12, false, -.2);
        if (o.shaker) shaker(at(b, s), s % 2 ? .05 : .03);
      }
      if (o.rim) [3, 13].forEach((s) => rim(at(b, s)));
      const ch = chordAt(b);
      if (!o.noBass) [[0, 3], [3, 2], [6, 2], [10, 3], [13, 2]].forEach(([s, len], i) => sub(at(b, s), ch.root + (i === 2 || i === 4 ? 12 : 0), len * S16 * .95, i ? .42 : .55));
      if (!o.noStab) STAB.forEach((s) => stab(at(b, s), ch.ch.map((m) => m + 12), o.stabAmp ?? .2));
      if (o.arp) for (let s = 0; s < 16; s++) pluck(at(b, s), ch.ch[(s * 3) % 4] + 12, .07, .14);
      // sidechain on the music bus
      k.forEach((s) => { const t = at(b, s); music.gain.setTargetAtTime(.35, t, .004); music.gain.setTargetAtTime(.85, t + .02, .07); });
    }
  }
  function pads(b0, b1, amp = .05, bright = 1) { amp *= 2.2; for (let b = b0; b < b1; b++) pad(bar(b), bar(b + 1), chordAt(b).ch.map((m) => m - 12), amp, bright); }

  // 0-4 hook: the printer as rhythm, the dots printing, a pad opening
  for (let b = 0; b < 8; b++) for (let s = 0; s < 16; s++) {
    if (b < 4 || s % 2 === 0) roller(at(b, s), (s % 4 === 0 ? .14 : .08) * (b < 4 ? 1 : .7), (s % 2 ? .35 : -.35));
    if (s === 0 || s === 8) feed(at(b, s), b < 4 ? .2 : .26);
  }
  pads(0, 8, .045, .8);
  for (let i = 0; i < 70; i++) roller(seg(i / 70, 0, 1) * 1.7 + .05, .05, (hash(i) - .5)); // dots printing
  for (let i = 0; i < 14; i++) roller(1.95 + i * .075, .06, .4);
  [[-.22, .5], [bar(2), .55], [bar(2) + .47, .9], [bar(3), .6]].forEach(([t, a]) => stampFx(Math.max(0, t), a));
  tone(bar(2) + .47, 98, 1.2, .25, 'sine', fx, 49); // the "0" lands
  // 4-8 Swanson: bass and rim come in, motif answers, riser into the drop
  for (let b = 4; b < 8; b++) { sub(bar(b), chordAt(b).root, BAR * .9, .38); [3, 13].forEach((s) => rim(at(b, s), .22)); if (b < 7) [4, 12].forEach((s) => clap(at(b, s), .25)); }
  motif(5, .17); motif(6.5, .14, -2);
  [T.swan + .02, T.swan + bar(2), T.swan + bar(3)].forEach((t) => stampFx(t, .55));
  whoosh(T.swan + .9, T.swan + 1.75, .12, 600, 3000); whoosh(T.swan + 1.6, T.swan + 2.45, .12, 600, 3000);
  for (let s = 8; s < 16; s++) clap(at(7, s), .1 + s * .025);
  riser(bar(7), T.title - BEAT, .22);
  // 8 the drop: the title
  crash(T.title, .32); kick(T.title, 1.15); sub(T.title, 33, 1.4, .6, -3);
  'UNLINKED'.split('').forEach((_, i) => stampFx(T.title + i * .035, .22));
  groove(8, 14, { rim: true });
  pads(8, 14, .035);
  motif(9, .2);
  // question typed (bars 10-12): keys, then a whoosh into the live page
  keys(T.quest + .3, D.question.length, 33, .07);
  whoosh(T.qfoot - 1.0, T.qfoot, .2, 400, 5000);
  stampFx(T.qfoot + 1.0, .25);
  // 14-24 the five agents: full groove, the motif on each agent's entrance
  groove(14, 24, { full: true, rim: true, shaker: true });
  pads(14, 24, .03);
  for (let i = 0; i < 5; i++) { const b = 14 + i * 2; motif(b, .15, [0, 3, 5, 7, 0][i]); stampFx(T.agents + i * 3.75 + .08, .45); whoosh(T.agents + i * 3.75 - .35, T.agents + i * 3.75, .14, 500, 6000); }
  stampFx(T.agents + 15 + 1.3, .5);
  // 24-28 Cypher: arpeggio runs like the queries; 26.5 the live log
  groove(24, 28, { full: true, arp: true, noStab: true });
  keys(T.cypher + .25, 60, 40, .05);
  [0, 1, 2].forEach((k) => stampFx(T.cypher + 2.9 + k * .62, .35));
  whoosh(T.cyfoot - .4, T.cyfoot, .16);
  // 28-32 critic: footage, then the strike (drums drop out for the strike)
  groove(28, 30, { noKick: true, noClap: true, stabAmp: .05 });
  groove(30, 32, { full: true });
  stampFx(T.crFoot + 1.1, .5);
  stampFx(T.crMotion + .02, .5); stampFx(T.crMotion + .35, .5);
  keys(T.crMotion + .45, 90, 80, .035);
  for (let j = 0; j < 4; j++) whoosh(T.crMotion + 1.45 + j * .1, T.crMotion + 1.7 + j * .1, .18, 1800, 600); // pencil strokes
  kick(T.crMotion + 1.95, 1.1); stampFx(T.crMotion + 1.95, .9); crash(T.crMotion + 1.95, .18);
  // 32-38 answer, camera flight, show the cypher
  groove(32, 38, { full: true, rim: true, shaker: true });
  pads(32, 38, .03);
  [0, 1, 2].forEach((i) => stampFx(T.answer + .45 + i * .3, .4));
  motif(33.25, .17, 0);
  whoosh(T.ansfoot + .3, T.ansfoot + 1.6, .2, 300, 2500); // the camera flies
  // 38-40 Relate, three runtimes
  groove(38, 40, { full: true, shaker: true });
  [.3, .5].forEach((d) => stampFx(T.dc + d, .35)); [1.1, 1.32, 1.54].forEach((d) => stampFx(T.dc + d, .4));
  // 40-42 the break: the blue plate, everything drops but the pad and a heartbeat
  whoosh(T.brk - .5, T.brk, .25, 200, 1200); tone(T.brk, 60, 1.6, .35, 'sine', fx, 38);
  pads(40, 42, .03, .6);
  kick(bar(40), .35); kick(bar(40) + BAR * .5, .25); kick(bar(41), .35); kick(bar(41) + BAR * .5, .25);
  pluck(T.brk + .25, 69, .12, .6); pluck(T.brk + bar(1) + .95, 64, .12, .6);
  for (let i = 0; i < 24; i++) roller(T.brk + bar(1) + .9 + i * (BAR * 1.1 - .2) / 24, .07 + i * .004, .2); // the years rolling back
  riser(bar(41.25), T.proof - .05, .2);
  // 42-52 the proof: drop two, bigger
  crash(T.proof, .34); kick(T.proof, 1.15); stampFx(T.proof, .6);
  groove(42, 53, { full: true, rim: true, shaker: true, arp: true });
  pads(42, 52, .045, 1.3);
  for (let i = 0; i < 10; i++) roller(T.proof + .2 + i * .06, .1, .3);
  stampFx(T.proof + 2.2, .35); stampFx(T.proof + 2.65, .35); stampFx(T.proof + 3.0, .7);
  motif(44, .18); motif(48, .18, 3);
  [.55, .95, 1.35].forEach((d) => stampFx(T.bench + d, .4));
  whoosh(T.bench + 2.9, T.bench + 3.5, .14, 500, 2500); tone(T.bench + 3.5, 880, .25, .08, 'triangle');
  stampFx(T.lose + .02, .6); whoosh(T.lose + 1.6, T.lose + 2.2, .14, 2500, 500); stampFx(T.lose + 2.5, .45);
  // 52-58 run it yourself: lighter, then back
  groove(53, 55, { noKick: true, full: true, shaker: true });
  groove(55, 58, { full: true, rim: true, shaker: true });
  pads(53, 58, .03);
  keys(T.run + .3, D.term.cmd1.length + 2, 90, .06);
  for (let i = 0; i < 16; i++) roller(T.run + bar(2) + .25 + i * .09, .07, .2);
  [T.run, T.run + bar(2)].forEach((t) => whoosh(t - .35, t, .14, 500, 5000));
  // 58-59 build, 59 the name lands: the last strong beat, its tail ends before the last frame
  groove(58, 59, { full: true, noStab: true });
  for (let s = 8; s < 16; s++) clap(at(58, s), .08 + s * .03);
  riser(bar(58), T.logo - .03, .24);
  crash(T.logo, .4); kick(T.logo, 1.25); sub(T.logo, 33, 2.6, .6, -2);
  pad(T.logo, T.logo + 3.2, [57, 60, 64, 67, 71], .085, 1.4);
  [69, 76, 74, 72, 71, 69].forEach((m, i) => pluck(T.logo + .2 + i * .14, m + 12, .14 - i * .012, .5));
  'UNLINKED'.split('').forEach((_, i) => stampFx(T.logo + i * .03, .2));
  for (let i = 0; i < 16; i++) roller(T.logo + 2.2 + i * S16 * 2, .06 * (1 - i / 16), (i % 2 ? .3 : -.3));
  master.gain.setValueAtTime(.9, DUR - 2.2); master.gain.linearRampToValueAtTime(0, DUR - .15);

  const buf = await ac.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1), n = L.length;
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = .89 / Math.max(peak, 1e-6);
  const ab = new ArrayBuffer(44 + n * 4), dv = new DataView(ab);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE'); ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); ws(36, 'data'); dv.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { dv.setInt16(44 + i * 4, clamp(L[i] * g, -1, 1) * 32767, true); dv.setInt16(46 + i * 4, clamp(R[i] * g, -1, 1) * 32767, true); }
  const u8 = new Uint8Array(ab); let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(bin);
}
window.buildAudio = buildAudio;
