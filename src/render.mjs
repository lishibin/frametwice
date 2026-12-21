import { spawn, execFile } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { access, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { shoot } from './browser.mjs';
import { mountStage } from './stage.mjs';
import { rate, writeSound } from './audio.mjs';
import { captions, invariant, timeline } from './story.mjs';
import { writePlayer } from './review.mjs';
const run = promisify(execFile);
const codec = [
  '-c:v',
  'libx264',
  '-preset',
  'veryfast',
  '-crf',
  '16',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
];

export async function toolsReady() {
  const { stdout } = await run('ffmpeg', ['-hide_banner', '-encoders']);
  for (const enc of ['libx264', 'aac', 'gif'])
    invariant(stdout.includes(enc), 'FFmpeg needs ' + enc + ' support.');
  await run('ffprobe', ['-version']);
}

export async function probe(file, frames, width, height, fps) {
  const { stdout } = await run('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_name,width,height,nb_frames,codec_type,duration',
    '-of',
    'json',
    file,
  ]);
  const { streams } = JSON.parse(stdout),
    v = streams.find((s) => s.codec_type === 'video'),
    a = streams.find((s) => s.codec_type === 'audio');
  invariant(
    v?.codec_name === 'h264' && v.width === width && v.height === height && Number(v.nb_frames) === frames,
    'Unexpected picture dimensions or frame count in ' + path.basename(file),
  );
  invariant(
    a?.codec_name === 'aac' && Math.abs(Number(a.duration) - frames / fps) < 0.12,
    'Audio duration mismatch in ' + path.basename(file),
  );
  return { width, height, frames, seconds: frames / fps };
}

async function encode({ page, file, pcm, fps, frames, log }) {
  const proc = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-c:v',
      'mjpeg',
      '-i',
      'pipe:0',
      '-f',
      's16le',
      '-ar',
      String(rate),
      '-ac',
      '2',
      '-i',
      pcm,
      '-map',
      '0:v',
      '-map',
      '1:a',
      ...codec,
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      file,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let errors = '',
    broken = null;
  proc.stderr.setEncoding('utf8');
  proc.stderr.on('data', (s) => {
    errors = (errors + s).slice(-2048);
  });
  proc.stdin.on('error', (err) => {
    broken = err;
  });
  const finish = once(proc, 'close')
    .then(([code]) => code)
    .catch((e) => {
      broken = e;
      return -1;
    });
  try {
    for (let i = 0; i < frames; i++) {
      if (broken || proc.exitCode !== null)
        throw Error('Video encoder stopped. ' + (errors || broken?.message));
      const encoded = await page.evaluate((index) => window.paintFrame(index), i);
      const buf = Buffer.from(encoded, 'base64');
      invariant(buf.length > 1000, 'Empty frame ' + i);
      if (!proc.stdin.write(buf)) await once(proc.stdin, 'drain');
      if ((i + 1) % Math.ceil(frames / 4) === 0)
        log?.(path.basename(file) + '  ' + Math.round((100 * (i + 1)) / frames) + '%');
    }
    proc.stdin.end();
    const code = await finish;
    invariant(!code && !broken, 'Video encoding failed. ' + (errors || broken?.message));
  } catch (e) {
    if (proc.exitCode === null) proc.kill('SIGTERM');
    await finish;
    throw e;
  }
}

async function renderOne(browser, story, capture, track, settings) {
  const { dir, temp, fps, quick, voice, log } = settings;
  const { view: v, records } = capture;
  const [width, height] = quick ? (v.key === 'wide' ? [1280, 720] : [720, 1280]) : v.video;
  const base = (v.key === 'wide' ? 'landscape' : 'portrait') + '-' + v.lang;
  const asset = path.join(dir, base),
    pcm = path.join(temp, base + '.pcm');
  const frames = track.at(-1).end;
  await writeSound(pcm, story, v.lang, track, fps, voice, temp);
  await writeFile(asset + '.srt', captions(story, v.lang, fps));
  const page = await browser.newPage();
  try {
    await page.evaluate(mountStage, {
      product: story.product,
      shots: story.shots,
      view: v,
      records,
      track,
      fps,
      width,
      height,
    });
    const still = await page.evaluate(
      (i) => window.paintFrame(i, 'png'),
      Math.floor(track[0].frames * 0.72),
    );
    await writeFile(asset + '.png', Buffer.from(still, 'base64'));
    await encode({ page, file: asset + '.mp4', pcm, fps, frames, log });
  } finally {
    await page.close();
  }
  const media = await probe(asset + '.mp4', frames, width, height, fps);
  return {
    key: v.key,
    base,
    lang: v.lang,
    viewport: [v.width, v.height],
    ...media,
    shots: records.map(({ checks, focus, hit, download }, index) => ({
      start: track[index].start / fps,
      caption: story.shots[index].caption[v.lang],
      action: story.shots[index].action?.kind || 'show',
      focus,
      hit,
      checks,
      ...(download ? { download } : {}),
    })),
  };
}

async function comparison(browser, results, { dir, temp, fps, quick, log }) {
  const [w, t] = results;
  const page = await browser.newPage();
  const bg = path.join(temp, 'layout.png');
  try {
    const png = await page.evaluate(
      ({ desktop, phone }) => {
        const c = document.createElement('canvas');
        c.width = 1920;
        c.height = 1080;
        const g = c.getContext('2d');
        g.fillStyle = '#f4f4ee';
        g.fillRect(0, 0, 1920, 1080);
        g.fillStyle = '#112f2c';
        g.font = '700 40px Arial';
        g.fillText('FrameTwice', 146, 96);
        g.fillStyle = '#157b5f';
        g.beginPath();
        g.roundRect(76, 61, 38, 37, 5);
        g.fill();
        g.fillStyle = '#8bc9ad';
        g.beginPath();
        g.roundRect(119, 49, 14, 49, 4);
        g.fill();
        g.fillStyle = '#102d2a';
        g.font = '700 76px Arial';
        g.fillText('One walkthrough. Two layouts.', 72, 200);
        g.font = '500 27px Menlo, Consolas, monospace';
        g.fillStyle = '#3c5e58';
        g.fillText('Desktop   ' + desktop + ' px', 76, 992);
        g.fillText('Mobile   ' + phone + ' px', 1340, 1040);
        return c.toDataURL('image/png').split(',')[1];
      },
      { desktop: w.viewport.join(' × '), phone: t.viewport.join(' × ') },
    );
    await writeFile(bg, Buffer.from(png, 'base64'));
  } finally {
    await page.close();
  }
  const file = path.join(dir, 'together.mp4');
  const [width, height] = quick ? [1280, 720] : [1920, 1080];
  log?.('Building the split-screen comparison and README GIF');
  const filter = [
    '[1:v]scale=1216:684:flags=lanczos[left]',
    '[2:v]scale=504:896:flags=lanczos[right]',
    '[0:v][left]overlay=76:252:shortest=1[desk]',
    '[desk][right]overlay=1340:92:shortest=1,scale=' + width + ':' + height + '[out]',
  ].join(';');
  await run('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-loop',
    '1',
    '-framerate',
    String(fps),
    '-i',
    bg,
    '-i',
    path.join(dir, w.base + '.mp4'),
    '-i',
    path.join(dir, t.base + '.mp4'),
    '-filter_complex',
    filter,
    '-map',
    '[out]',
    '-map',
    '1:a',
    ...codec,
    '-c:a',
    'copy',
    file,
  ]);
  const info = await probe(file, w.frames, width, height, fps);
  await run('ffmpeg', [
    '-loglevel',
    'error',
    '-ss',
    '0.8',
    '-i',
    file,
    '-frames:v',
    '1',
    path.join(dir, 'together.png'),
  ]);
  // A single global palette keeps unchanged UI areas stable from frame to frame.
  await run('ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    file,
    '-filter_complex',
    'fps=8,scale=920:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff:max_colors=192[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
    '-loop',
    '0',
    path.join(dir, 'README.gif'),
  ]);
  return { base: 'together', ...info };
}

export async function recordBoth(browser, story, url, opts) {
  const takes = [];
  for (const key of ['wide', 'tall']) takes.push(await shoot(browser, story, url, key, opts));
  return takes;
}
export async function render(browser, story, url, out, opts = {}) {
  await toolsReady();
  const fps = opts.quick ? 15 : 30;
  const track = timeline(story.shots, fps);
  const target = path.resolve(out);
  const exists = async (file) =>
    access(file).then(
      () => true,
      () => false,
    );
  invariant(!(await exists(target)), 'Output already exists. Choose a new --out directory.');
  // Validate both replays first. Failed assertions can never produce a finished movie.
  const takes = await recordBoth(browser, story, url, { ...opts, frames: true });
  await mkdir(path.dirname(target), { recursive: true });
  const temp = await mkdtemp(path.join(tmpdir(), 'frametwice-'));
  let dir;
  try {
    dir = await mkdtemp(target + '.partial-');
    const settings = { ...opts, dir, temp, fps };
    const results = [];
    for (const capture of takes) results.push(await renderOne(browser, story, capture, track, settings));
    const pair = await comparison(browser, results, settings);
    const report = { version: 1, product: story.product, fps, voice: Boolean(opts.voice), results, pair };
    await writeFile(path.join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    const portable = await writePlayer(report, dir);
    opts.log?.(
      portable
        ? 'Standalone player includes all exports.'
        : 'Large export. Keep the player next to the media files.',
    );
    invariant(!(await exists(target)), 'Output appeared during the render. Choose another directory.');
    await rename(dir, target);
    dir = null;
    return { report, target };
  } finally {
    await rm(temp, { recursive: true, force: true });
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
