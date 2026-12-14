/* Audio: analyse the music beat grid and render the final mix.
   node promo/audio.js analyse|mix */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const config = require('./config.js');
const OUT = path.join(ROOT, 'promo/out');
fs.mkdirSync(OUT, { recursive: true });

function pcm(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', '22050', '-f', 's16le', '-'], { maxBuffer: 1 << 28 });
  const n = Math.floor(raw.length / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = raw.readInt16LE(i * 2) / 32768;
  return out;
}

function analyse() {
  const file = path.join(ROOT, config.music.file);
  const sr = 22050, hop = 256;
  const x = pcm(file);
  const frames = Math.floor(x.length / hop);
  const env = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    for (let i = 0; i < hop; i++) { const v = x[f * hop + i] || 0; e += v * v; }
    env[f] = Math.sqrt(e / hop);
  }
  // flux
  const flux = new Float32Array(frames);
  for (let f = 1; f < frames; f++) flux[f] = Math.max(0, env[f] - env[f - 1]);
  const fps = sr / hop;
  // autocorrelation over 0.28..1.1 s
  let best = { period: 0.5, score: -1 };
  for (let p = Math.round(0.28 * fps); p <= Math.round(1.1 * fps); p++) {
    let s = 0;
    for (let f = p; f < frames; f++) s += flux[f] * flux[f - p];
    s /= (frames - p);
    if (s > best.score) best = { period: p / fps, score: s };
  }
  // phase: score beats on the grid, allow subdivisions
  let phase = 0, bestPhase = -1;
  for (let off = 0; off < best.period; off += 1 / fps) {
    let s = 0;
    for (let t = off; t < x.length / sr; t += best.period) {
      const f = Math.round(t * fps);
      if (f < frames) s += flux[f];
    }
    if (s > bestPhase) { bestPhase = s; phase = off; }
  }
  const bpm = 60 / best.period;
  const beats = [];
  for (let t = phase; t < x.length / sr + 0.5; t += best.period) beats.push(+t.toFixed(3));
  const res = { duration: x.length / sr, bpm: +bpm.toFixed(2), period: +best.period.toFixed(4), phase: +phase.toFixed(3), beats };
  fs.writeFileSync(path.join(OUT, 'beats.json'), JSON.stringify(res, null, 1));
  console.log(`duration ${res.duration.toFixed(2)}s  bpm ${res.bpm}  period ${res.period}s  phase ${res.phase}s  beats ${beats.length}`);
  return res;
}

// final music bed: trim + gain + fades to the video length
function mix(duration, opts) {
  duration = Number(duration);
  const o = opts || {};
  const src = path.join(ROOT, config.music.file);
  const start = config.music.trimStart;
  const fadeOut = config.music.fadeOut;
  const fadeIn = config.music.fadeIn;
  const gain = config.music.gainDb;
  const dst = path.join(OUT, 'music-bed.m4a');
  const af = [
    `atrim=${start}:${start + duration}`,
    'asetpts=PTS-STARTPTS',
    `volume=${gain}dB`,
    `afade=t=in:st=0:d=${fadeIn}`,
    `afade=t=out:st=${Math.max(0, duration - fadeOut)}:d=${fadeOut}`,
    'loudnorm=I=-14:TP=-1.5:LRA=9',
  ].join(',');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', src, '-af', af, '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', dst]);
  console.log('music bed ->', dst);
  return dst;
}

const cmd = process.argv[2];
if (cmd === 'analyse') analyse();
else if (cmd === 'mix') mix(process.argv[3], {});
else console.log('usage: audio.js analyse|mix <seconds>');
