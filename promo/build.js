/* Build the final promo: cut takes, snap cuts to the music grid, burn captions, mix music.
   Usage: node promo/build.js */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const config = require('./config.js');
const OUT = path.join(ROOT, 'promo/out');
const TMP = path.join(OUT, 'tmp');
const FPS = config.output.fps;
fs.mkdirSync(TMP, { recursive: true });

const beatsPath = path.join(OUT, 'beats.json');
const beats = fs.existsSync(beatsPath) ? JSON.parse(fs.readFileSync(beatsPath, 'utf8')).beats : null;
const musicStart = config.music.trimStart;

function snap(t) {
  if (!beats) return t;
  // map video time -> music time (music starts at trimStart of the track), snap to nearest beat
  const target = t + musicStart;
  let best = null;
  for (const b of beats) { if (best === null || Math.abs(b - target) < Math.abs(best - target)) best = b; }
  if (best === null || Math.abs(best - target) > 0.16) return t;
  return +(best - musicStart).toFixed(3);
}

const shots = config.edit.map(s => ({ ...s }));
// snap cumulative boundaries, keep at least 0.5s per shot
let acc = 0;
const bounds = [0];
for (const s of shots) { acc += (s.to - (s.from || 0)); bounds.push(acc); }
for (let i = 1; i < bounds.length - 1; i++) {
  const snapped = snap(bounds[i]);
  if (snapped - bounds[i - 1] >= 0.5) bounds[i] = snapped;
}
// re-derive durations from snapped bounds
const timeline = [];
for (let i = 0; i < shots.length; i++) timeline.push({ ...shots[i], start: bounds[i], dur: +(bounds[i + 1] - bounds[i]).toFixed(3) });
const total = bounds[bounds.length - 1];
console.log('timeline:', timeline.map(t => `${t.take || 'card'} ${t.start.toFixed(2)}+${t.dur.toFixed(2)}`).join(' | '));
console.log('total', total.toFixed(2), 's');

function run(args) { execFileSync('ffmpeg', args, { stdio: ['ignore', 'inherit', 'inherit'] }); }

// 1) segments
const segFiles = [];
timeline.forEach((s, i) => {
  const file = path.join(TMP, `seg-${String(i).padStart(2, '0')}.mp4`);
  const frames = Math.max(1, Math.round(s.dur * FPS));
  const vf = [`scale=${config.output.width}:${config.output.height}:flags=lanczos`, `fps=${FPS}`, 'format=yuv420p'];
  let input;
  if (s.endcard) {
    input = ['-loop', '1', '-t', String(s.dur), '-framerate', String(FPS), '-i', path.join(OUT, 'cards/endcard.png')];
    vf.splice(0, 1, `scale=${Math.round(config.output.width * 1.12)}:${Math.round(config.output.height * 1.12)}:flags=lanczos`);
    vf.push(`zoompan=z='1+0.0009*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${config.output.width}x${config.output.height}:fps=${FPS}`);
    vf.push('format=yuv420p');
  } else {
    const dir = path.join(ROOT, config.capture.outDir, s.take);
    const fromFrame = Math.round((s.from || 0) * FPS);
    input = ['-framerate', String(FPS), '-start_number', String(fromFrame), '-i', path.join(dir, '%04d.jpg')];
    // slow push-in for the title card
    if (s.zoom) {
      const ay = s.zoomY || 0.5;
      vf.push(`zoompan=z='1+${((s.zoom - 1) / Math.max(1, frames)).toFixed(6)}*on':x='iw/2-(iw/zoom/2)':y='ih*${ay}-(ih/zoom/2)':d=1:s=${config.output.width}x${config.output.height}:fps=${FPS}`);
      vf.push('format=yuv420p');
    }
  }
  run(['-y', '-v', 'error', ...input, '-frames:v', String(frames), '-vf', vf.join(','),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', '-r', String(FPS), file]);
  segFiles.push(file);
});

// 2) concat
const listFile = path.join(TMP, 'list.txt');
fs.writeFileSync(listFile, segFiles.map(f => `file '${f}'`).join('\n'));
const base = path.join(TMP, 'base.mp4');
run(['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', base]);

// 3) captions + music
const caps = config.captions.map(c => {
  const shot = timeline[c.shot];
  const start = +(shot.start + (c.offset || 0)).toFixed(3);
  const end = +Math.min(start + c.dur, shot.start + shot.dur).toFixed(3);
  return { ...c, start, end };
}).filter(c => c.end > c.start + 0.2);
for (const c of caps) console.log(`caption ${c.id} ${c.start}s -> ${c.end}s`);

const inputs = ['-i', base];
caps.forEach(c => inputs.push('-loop', '1', '-t', String(total), '-framerate', String(FPS), '-i', path.join(OUT, `cards/cap-${c.id}.png`)));

let filter = '';
let cur = '0:v';
caps.forEach((c, i) => {
  const inIdx = i + 1;
  const fadeIn = Math.min(0.45, (c.end - c.start) * 0.35);
  const fadeOut = Math.min(0.45, (c.end - c.start) * 0.35);
  filter += `[${inIdx}:v]format=rgba,fade=t=in:st=${c.start}:d=${fadeIn}:alpha=1,fade=t=out:st=${(c.end - fadeOut).toFixed(3)}:d=${fadeOut}:alpha=1[cap${i}];`;
  filter += `[${cur}][cap${i}]overlay=0:0:enable='between(t,${c.start},${c.end})'[v${i}];`;
  cur = `v${i}`;
});
filter += `[${cur}]fade=t=in:st=0:d=0.35,fade=t=out:st=${(total - 0.5).toFixed(2)}:d=0.5,format=yuv420p[vout]`;

// music bed for this duration
const musicFilter = [
  `atrim=${musicStart}:${(musicStart + total).toFixed(3)}`,
  'asetpts=PTS-STARTPTS',
  `volume=${config.music.gainDb}dB`,
  `afade=t=in:st=0:d=${config.music.fadeIn}`,
  `afade=t=out:st=${(total - config.music.fadeOut).toFixed(2)}:d=${config.music.fadeOut}`,
].join(',');
run(['-y', '-v', 'error', '-i', path.join(ROOT, config.music.file), '-af', musicFilter, '-c:a', 'pcm_s16le', '-ar', '44100', path.join(TMP, 'music.wav')]);

// impact sfx synthesised at the EMP hit and the blackout, so cuts land with a thud
function takeTimeToVideo(take, t) {
  const shot = timeline.find(s => s.take === take && (s.from || 0) <= t && t <= (s.from || 0) + s.dur + 0.01);
  if (!shot) return null;
  return shot.start + (t - (shot.from || 0));
}
function markTime(take, id, fallback) {
  const f = path.join(ROOT, config.capture.outDir, take, 'marks.json');
  if (fs.existsSync(f)) {
    const m = JSON.parse(fs.readFileSync(f, 'utf8')).marks.find(x => x.id === id);
    if (m) return m.frame / FPS;
  }
  return fallback;
}
const hits = [];
const empT = takeTimeToVideo('chase', markTime('chase', 'emp', 4.0));
if (empT) hits.push({ t: empT, amp: 0.55, freq: 58 });
const offT = takeTimeToVideo('power', markTime('power', 'awaken', 6.0));
if (offT) hits.push({ t: offT, amp: 0.75, freq: 46 });
const hitsAt = hits.map(h => h.t);

function synthSFX(hits) {
  const sr = 44100, n = Math.ceil(total * sr);
  const buf = new Float32Array(n);
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
  for (const h of hits) {
    const start = Math.floor(h.t * sr);
    // sub drop
    for (let i = 0; i < sr * 1.4 && start + i < n; i++) {
      const t = i / sr;
      const f = h.freq * (1 + 0.35 * Math.exp(-t / 0.05));
      const env = Math.exp(-t / 0.32) * h.amp;
      buf[start + i] += Math.sin(2 * Math.PI * f * t) * env;
    }
    // noise transient
    let lp = 0;
    for (let i = 0; i < sr * 0.22 && start + i < n; i++) {
      const t = i / sr;
      lp += 0.08 * (rnd() - lp);
      buf[start + i] += lp * Math.exp(-t / 0.045) * h.amp * 0.9;
    }
  }
  // write 16-bit stereo wav
  const data = Buffer.alloc(n * 4);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(buf[i]));
  const g = peak > 0.9 ? 0.9 / peak : 1;
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, buf[i] * g));
    const s = Math.round(v * 32767);
    data.writeInt16LE(s, i * 4); data.writeInt16LE(s, i * 4 + 2);
  }
  const hdr = Buffer.alloc(44);
  hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + data.length, 4); hdr.write('WAVE', 8);
  hdr.write('fmt ', 12); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22);
  hdr.writeUInt32LE(sr, 24); hdr.writeUInt32LE(sr * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34);
  hdr.write('data', 36); hdr.writeUInt32LE(data.length, 40);
  const file = path.join(TMP, 'sfx.wav');
  fs.writeFileSync(file, Buffer.concat([hdr, data]));
  return file;
}
const sfx = synthSFX(hits);
console.log('impact sfx at', hitsAt.map(t => t.toFixed(2)).join(', '), 's');

const finalName = 'blackout-dawn-promo.mp4';
const finalPath = path.join(OUT, finalName);
run(['-y', '-v', 'error', ...inputs, '-i', path.join(TMP, 'music.wav'), '-i', sfx,
  '-filter_complex', `${filter};[${caps.length + 1}:a][${caps.length + 2}:a]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9[aout]`,
  '-map', '[vout]', '-map', '[aout]',
  '-c:v', 'libx264', '-preset', config.output.preset, '-crf', String(config.output.crf),
  '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS),
  '-c:a', 'aac', '-b:a', config.output.audioBitrate, '-ar', '44100',
  '-t', total.toFixed(3), '-movflags', '+faststart', finalPath]);
console.log('done ->', finalPath);

fs.writeFileSync(path.join(OUT, 'timeline.json'), JSON.stringify({ total, timeline, captions: caps }, null, 1));
