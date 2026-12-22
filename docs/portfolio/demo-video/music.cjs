// music.cjs <take> <out.wav>   Original background track, synthesised here, so it carries no third-party licence.
// Reads the bar length from info.json (written by render.cjs), which keeps the music in step with the edit.
const fs = require("node:fs"), path = require("node:path"); const { chromium } = require("./lib.cjs");
const [take, out] = process.argv.slice(2);
(async () => {
  const info = JSON.parse(fs.readFileSync(path.join(take, "info.json"), "utf8")), browser = await chromium.launch(), page = await browser.newPage();
  const [wav, peak] = await page.evaluate(async ({ duration, title, bars, loops = 16 }) => {
    const RATE = 48000, bar = title / 1000, beat = bar / 4, length = duration / 1000, ctx = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE);
    let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // same track on every run
    const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
    const node = (type, props = {}) => { const n = ctx[`create${type}`](); for (const [k, v] of Object.entries(props)) n[k] instanceof AudioParam ? (n[k].value = v) : (n[k] = v); return n; };
    const master = node("Gain", { gain: 1 }), dry = node("Gain", { gain: 0.8 }), wet = node("Gain", { gain: 0.42 });
    const room = ctx.createBuffer(2, RATE * 3.2, RATE);
    for (const c of [0, 1]) { const d = room.getChannelData(c); let low = 0; for (let i = 0; i < d.length; i++) { const k = i / d.length; low += (rand() * 2 - 1 - low) * (0.5 - 0.42 * k); d[i] = low * (1 - k) ** 3.2; } }
    const reverb = node("Convolver", { buffer: room }), air = node("BiquadFilter", { type: "highpass", frequency: 180 });
    dry.connect(master); reverb.connect(air).connect(wet).connect(master); master.connect(ctx.destination);
    const bus = (pan) => { const p = node("StereoPanner", { pan }); p.connect(dry); p.connect(reverb); return p; };
    // Soft electric piano, for the opening notes and the final chord only.
    function key(at, midi, velocity, pan = 0, ring = 2.6) {
      const to = bus(pan);
      for (const [ratio, level, decay] of [[1, 1, 1], [2, 0.22, 0.6], [3, 0.07, 0.35], [4.01, 0.05, 0.18]]) {
        const o = node("Oscillator", { frequency: hz(midi) * ratio }), g = node("Gain", { gain: 0 });
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(velocity * level, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + ring * decay + 0.05);
        o.connect(g).connect(to); o.start(at); o.stop(at + ring * decay + 0.1);
      }
    }
    // Warm pad under each chord, overlapping the next one.
    function pad(at, notes, level, hold) {
      notes.forEach((midi, i) => { for (const cents of [-6, 5]) {
        const o = node("Oscillator", { type: "triangle", frequency: hz(midi), detune: cents }), f = node("BiquadFilter", { type: "lowpass", frequency: 850 }), g = node("Gain", { gain: 0 });
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + 1.1); g.gain.setValueAtTime(level, at + hold - 0.3); g.gain.linearRampToValueAtTime(0, at + hold + 1.4);
        o.connect(f).connect(g).connect(bus((i / (notes.length - 1) - 0.5) * 0.9 + cents / 40)); o.start(at); o.stop(at + hold + 1.5);
      } });
    }
    function bass(at, midi, level, hold) {
      for (const [ratio, amount] of [[1, 1], [2, 0.3]]) { const o = node("Oscillator", { frequency: hz(midi) * ratio }), g = node("Gain", { gain: 0 });
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level * amount, at + 0.06); g.gain.linearRampToValueAtTime(level * amount * 0.55, at + hold * 0.7); g.gain.linearRampToValueAtTime(0, at + hold); o.connect(g).connect(dry); o.start(at); o.stop(at + hold + 0.05); }
    }
    // Everything below is the lo-fi beat between the title and the end card. It runs through one soft clipper, like a tape bus.
    const curve = (drive) => Float32Array.from({ length: 2049 }, (_, i) => Math.tanh(((i - 1024) / 1024) * drive) / Math.tanh(drive));
    const tape = node("WaveShaper", { curve: curve(1.6), oversample: "2x" }), dull = node("BiquadFilter", { type: "lowpass", frequency: 9500, Q: 0.5 }), level = node("Gain", { gain: 0.26 });
    tape.connect(dull).connect(level).connect(master);
    const send = (from, amount) => { const g = node("Gain", { gain: amount * 0.26 }); from.connect(g).connect(reverb); };
    const drums = node("Gain", { gain: 1 }), duck = node("Gain", { gain: 1 }); // duck: the kick pushes the bass down for a moment
    drums.connect(tape); duck.connect(tape);
    // Round bass with overtones that still carry on laptop and phone speakers.
    const warm = node("WaveShaper", { curve: curve(2.4) }), round = node("BiquadFilter", { type: "lowpass", frequency: 600 }), low = node("Gain", { gain: 0.105 }); warm.connect(round).connect(low).connect(duck);
    function sub(at, midi, velocity, hold) {
      const g = node("Gain", { gain: 0 }); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(velocity, at + 0.012); g.gain.linearRampToValueAtTime(velocity * 0.6, at + hold * 0.7); g.gain.linearRampToValueAtTime(0, at + hold);
      for (const [type, amount] of [["sine", 0.75], ["triangle", 0.35]]) { const o = node("Oscillator", { type, frequency: hz(midi) }), v = node("Gain", { gain: amount }); o.connect(v).connect(g); o.start(at); o.stop(at + hold + 0.02); }
      g.connect(warm);
    }
    const noise = ctx.createBuffer(1, RATE, RATE), grain = noise.getChannelData(0); for (let i = 0; i < RATE; i++) grain[i] = rand() * 2 - 1;
    function hiss(at, velocity, type, frequency, ring, pan = 0, room = 0) {
      const n = node("BufferSource", { buffer: noise }), f = node("BiquadFilter", { type, frequency, Q: 0.7 }), g = node("Gain", { gain: 0 }), p = node("StereoPanner", { pan });
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(velocity, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + ring); n.connect(f).connect(g).connect(p).connect(drums); if (room) send(p, room);
      n.start(at, rand() * 0.5); n.stop(at + ring + 0.02);
    }
    function drop(at, velocity, from, to, fall, ring) {
      const o = node("Oscillator"), g = node("Gain", { gain: 0 }); o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + fall);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(velocity, at + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, at + ring); o.connect(g).connect(drums); o.start(at); o.stop(at + ring + 0.02);
    }
    function kick(at, velocity) {
      drop(at, velocity, 150, 52, 0.07, 0.3); hiss(at, velocity * 0.12, "lowpass", 2500, 0.02);
      duck.gain.setValueAtTime(1, at); duck.gain.linearRampToValueAtTime(1 - 0.45 * velocity, at + 0.02); duck.gain.linearRampToValueAtTime(1, at + 0.17);
    }
    function snare(at, velocity) { drop(at, velocity * 0.45, 240, 180, 0.04, 0.12); hiss(at, velocity * 1.5, "bandpass", 1900, 0.17, 0, 0.35); hiss(at, velocity * 0.36, "highpass", 5000, 0.11, 0, 0.2); }
    const hat = (at, velocity, open) => hiss(at, velocity, "highpass", 7000, open ? 0.2 : 0.045, 0.22);
    // Whole bars of 4/4 fill the app footage, about 81 beats per minute. Chords are bass note plus pad voicing.
    const LOOP = loops, bm = (bars * bar) / LOOP, six = bm / 16, at = (n, i) => bar + n * bm + i * six + (i % 2 ? six * 0.24 : 0); // swung sixteenths
    const G9 = [31, [54, 57, 59, 62]], Fs = [30, [52, 57, 61, 64]], E9 = [28, [54, 55, 59, 62]], A13 = [33, [55, 59, 61, 66]], D9 = [38, [54, 57, 61, 64]], B9 = [35, [54, 57, 61, 62]];
    const cycle = [G9, Fs, E9, A13, D9, B9, E9, A13], song = Array.from({ length: LOOP }, (_, n) => (n >= LOOP - 2 ? cycle[n - LOOP + 8] : cycle[n % 8])); // always ends on the two chords that lead home
    const ghosts = [[3,11,15],[7,15],[3,15],[3,7,15],[],[3,11,15],[7,11],[3,7,11,15],[3],[7,11],[3,7,11],[3,15],[3,7,11,15],[3,15],[15],[7], [3, 11], [7]]; // quiet off-beat hats in each bar
    song.forEach(([root, chord], n) => {
      const last = n === LOOP - 1, stop = last ? 8 : 16, turn = n % 4 === 3 && !last, t = (i) => at(n, i), odd = n % 2; // the last bar stops halfway, so the end card arrives on its own
      pad(t(0), chord, 0.011, bm - 0.3);
      for (const [i, m, v, hold] of odd ? [[0, root, 1, 5], [7, root, 0.8, 2], [10, root + 12, 0.75, 2], [13, root + 7, 0.8, 2.5]] : [[0, root, 1, 5], [6, root + 7, 0.7, 1.5], [7, root, 0.85, 3], [10, root, 0.9, 4]]) if (i < stop) sub(t(i), m < 33 ? m + 12 : m, v, hold * six);
      for (const [i, v] of odd ? [[0, 0.8], [7, 0.55], [10, 0.7]] : [[0, 0.8], [3, 0.45], [10, 0.75]]) if (i < stop) kick(t(i), v);
      for (const i of [4, 12]) if (i < stop) snare(t(i) + 0.014, 0.62); // a hair late: the relaxed hip-hop backbeat
      for (const [i, v] of turn ? [[14, 0.3], [15, 0.42]] : odd ? [[9, 0.12]] : [[15, 0.12]]) if (i < stop) snare(t(i), v);
      for (let i = 0; i < stop; i++) if (i % 2 === 0 || ghosts[n % ghosts.length].includes(i)) hat(t(i) + rand() * 0.005, (i % 4 === 2 ? 0.2 : i % 2 ? 0.08 : 0.13) * (0.85 + rand() * 0.3), i === 14 && odd && !turn);
    });
    // Faint record crackle under the beat, gone before the final chord.
    const dust = ctx.createBuffer(1, Math.ceil(bars * bar * RATE), RATE), specks = dust.getChannelData(0); for (let i = 0; i < specks.length; i++) { if (rand() < 0.00022) { const v = (rand() * 2 - 1) * rand(); for (let j = 0; j < 40 && i + j < specks.length; j++) specks[i + j] += v * Math.exp(-j / 7) * (rand() * 2 - 1); } }
    const needle = node("BufferSource", { buffer: dust }), faint = node("Gain", { gain: 0 }); faint.gain.setValueAtTime(0, bar); faint.gain.linearRampToValueAtTime(0.075, bar + 0.6); faint.gain.setValueAtTime(0.075, bars * bar + bar - 1.4); faint.gain.linearRampToValueAtTime(0, bars * bar + bar); needle.connect(faint).connect(master); needle.start(bar);
    // The opening bar.
    pad(0, [57, 61, 64, 66], 0.013 * 0.75, bar); key(0, 62, 0.094 * 0.95, -0.3); key(beat * 2, 69, 0.094 * 0.95, -0.3);
    const end = bars + 1; pad(end * bar, [57, 61, 64, 66], 0.015, 2.6); bass(end * bar, 38, 0.062, 4.6);
    [50, 57, 62, 66, 73, 76].forEach((midi, i) => key(end * bar + i * 0.09, midi, 0.09 - i * 0.008, (i - 2.5) / 6, 5));
    master.gain.setValueAtTime(0, 0); master.gain.linearRampToValueAtTime(1, 0.5); master.gain.setValueAtTime(1, length - 2.2); master.gain.linearRampToValueAtTime(0, length - 0.05);
    const audio = await ctx.startRendering(), L = audio.getChannelData(0), R = audio.getChannelData(1), pcm = new Int16Array(L.length * 2);
    let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); const gain = Math.min(2.14, 0.8 / peak); // quiet: it sits behind the captions
    for (let i = 0; i < L.length; i++) { pcm[2 * i] = L[i] * gain * 32767; pcm[2 * i + 1] = R[i] * gain * 32767; }
    const bytes = new Uint8Array(pcm.buffer); let s = ""; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return [btoa(s), peak];
  }, info);
  const body = Buffer.from(wav, "base64"), head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + body.length, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(48000, 24); head.writeUInt32LE(192000, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(body.length, 40);
  fs.writeFileSync(out, Buffer.concat([head, body])); await browser.close(); console.log("bar", (info.title / 1000).toFixed(3), "s, peak", peak.toFixed(3), "end chord at", (info.close / 1000).toFixed(2), "s");
})().catch((e) => { console.error(e.message.slice(0, 600)); process.exit(1); });
