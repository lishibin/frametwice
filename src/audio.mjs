import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
const run = promisify(execFile);
export const rate = 48000;
const pi = Math.PI;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// An original, deterministic bed and UI cues. No samples or downloads.
export function soundtrack(track, fps, { duck = false } = {}) {
  const seconds = track.at(-1).end / fps,
    n = Math.round(rate * seconds);
  const a = new Float32Array(n * 2);
  let seed = 537381;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  function add(when, duration, pan, gain, signal) {
    const start = Math.round(when * rate),
      samples = Math.min(n - start, Math.round(duration * rate));
    const l = Math.sqrt((1 - pan) * 0.5) * gain,
      r = Math.sqrt((1 + pan) * 0.5) * gain;
    for (let j = 0; j < samples; j++) {
      const k = start + j;
      if (k < 0) continue;
      const t = j / rate;
      const y = signal(t) * Math.min(1, j / 60, (samples - j) / 340);
      a[k * 2] += y * l;
      a[k * 2 + 1] += y * r;
    }
  }
  function key(t, pitch, amp, pan, len) {
    const w = 2 * pi * hz(pitch);
    add(t, len, pan, amp, (x) => {
      const tone = Math.sin(x * w + 0.36 * Math.exp(-18 * x) * Math.sin(2 * x * w));
      return (
        (1 - Math.exp(-230 * x)) *
        Math.exp((-3.1 * x) / len) *
        (0.84 * tone + 0.12 * Math.sin(x * w * 2.004) + 0.04 * Math.sin(x * w * 3.01) * Math.exp(-9 * x))
      );
    });
  }
  // Dmaj9, F#m7, Bm9, Gmaj9. Resolve the phrase on a held D.
  const chords = [
    [38, 54, 57, 61, 64],
    [42, 52, 57, 61, 66],
    [35, 50, 54, 57, 61],
    [31, 50, 54, 57, 62],
  ];
  const top = [76, 73, 69, 71, 73, 69, 66, 69, 71, 73, 78, 76, 74, 69, 66, 62];
  const gain = duck ? 0.32 : 1;
  for (let bar = 0; bar * 2 < seconds; bar++) {
    const c = chords[bar % 4],
      time = bar * 2;
    key(time, c[0], 0.129 * gain, 0, 1.92);
    for (let j = 1; j < 5; j++) key(time + 0.022 * j, c[j], 0.042 * gain, j % 2 ? 0.36 : -0.36, 1.93);
    key(time + 0.25, top[(bar * 2) % 16], 0.06 * gain, -0.18, 0.97);
    key(time + (bar % 2 ? 1.25 : 1), top[(bar * 2 + 1) % 16], 0.046 * gain, 0.22, 1);
    if (time + 2 < seconds - 0.1) key(time + 1.625, c[3] + 12, 0.019 * gain, 0.34, 0.44);
    for (const beat of [0, 1]) {
      add(
        time + beat,
        0.26,
        0,
        0.102 * gain,
        (x) => Math.sin(2 * pi * (53 * x + 1.25 * (1 - Math.exp(-42 * x)))) * Math.exp(-16 * x),
      );
      add(time + beat + 0.25, 0.08, beat ? -0.27 : 0.27, 0.018 * gain, (x) => noise() * Math.exp(-69 * x));
      add(
        time + beat + 0.5,
        0.12,
        -0.12,
        0.025 * gain,
        (x) => (noise() + 0.25 * Math.sin(x * 2 * pi * 352)) * Math.exp(-38 * x),
      );
    }
  }
  for (const { start, impact, index } of track)
    if (impact) {
      const t = (start + impact) / fps;
      add(
        t,
        0.062,
        0,
        0.1,
        (x) => (0.44 * noise() + Math.sin(2 * pi * x * (1110 - 6700 * x))) * Math.exp(-84 * x),
      );
      key(t + 0.03, index === track.length - 1 ? 81 : 78, 0.071, 0.02, 0.246);
      if (index === track.length - 1) key(t + 0.182, 86, 0.071, -0.06, 0.54);
    }
  const bytes = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, (n - i) / (0.59 * rate), i / (0.022 * rate));
    for (let ch = 0; ch < 2; ch++)
      bytes.writeInt16LE(Math.round(32765 * fade * Math.tanh(a[2 * i + ch] * 1.8)), i * 4 + ch * 2);
  }
  return bytes;
}

// Optional, local macOS read-through. Timing is derived from the exported SRT.
export async function voiceover(story, lang, track, fps, dir) {
  if (process.platform !== 'darwin')
    throw Error('--voice needs macOS say. Omit it for music and captions.');
  const pcm = Buffer.alloc(4 * Math.round((rate * track.at(-1).end) / fps));
  const voice =
    lang === 'zh'
      ? process.env.FRAMETWICE_ZH_VOICE || 'Ting-Ting'
      : process.env.FRAMETWICE_EN_VOICE || 'Samantha';
  for (const t of track) {
    const prefix = path.join(dir, lang + '-' + t.index);
    const words = story.shots[t.index].caption[lang];
    await writeFile(prefix + '.txt', words);
    await run('/usr/bin/say', [
      '-v',
      voice,
      '-r',
      lang === 'zh' ? '202' : '179',
      '-o',
      prefix + '.aiff',
      '-f',
      prefix + '.txt',
    ]);
    const { stdout: len } = await run('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      prefix + '.aiff',
    ]);
    const speed = Math.max(1, parseFloat(len) / (t.seconds - 0.43));
    if (!Number.isFinite(speed) || speed > 1.52)
      throw Error('Shorten the narration or extend shot ' + (t.index + 1));
    const { stdout: bytes } = await run(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        prefix + '.aiff',
        '-af',
        'atempo=' + speed + ',loudnorm=I=-17:TP=-2:LRA=7',
        '-ar',
        String(rate),
        '-ac',
        '2',
        '-f',
        's16le',
        'pipe:1',
      ],
      { encoding: 'buffer', maxBuffer: 8_000_000 },
    );
    bytes.copy(
      pcm,
      Math.round(rate * (t.start / fps + 0.18)) * 4,
      0,
      Math.floor((t.seconds - 0.22) * rate) * 4,
    );
  }
  return pcm;
}

export async function writeSound(file, story, lang, track, fps, voice, dir) {
  const pcm = soundtrack(track, fps, { duck: voice });
  if (voice) {
    const speech = await voiceover(story, lang, track, fps, dir);
    for (let i = 0; i < pcm.length; i += 2) {
      const v = pcm.readInt16LE(i) + speech.readInt16LE(i);
      pcm.writeInt16LE(Math.max(-32000, Math.min(32000, v)), i);
    }
  }
  await writeFile(file, pcm);
}
