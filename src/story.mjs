import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const views = Object.freeze({
  wide: { width: 1200, height: 900, video: [1920, 1080], scale: 2, lang: 'en' },
  tall: { width: 390, height: 844, video: [1080, 1920], scale: 3, lang: 'zh' },
});

export function invariant(ok, message) {
  if (!ok) throw new Error(message);
}

function object(value, at, fields) {
  invariant(value && typeof value === 'object' && !Array.isArray(value), at + ' must be an object');
  for (const k of Object.keys(value)) invariant(fields.includes(k), at + ' has an unknown field ' + k);
}

function text(value, at, max = 180) {
  invariant(
    typeof value === 'string' && value.trim() && value.length <= max && !/[\x00-\x1F]/u.test(value),
    at + ' must be 1–' + max + ' characters on one line',
  );
}

function selector(s, at) {
  if (typeof s === 'string') return text(s, at, 400);
  object(s, at, ['wide', 'tall']);
  for (const name in views) text(s[name], at + '.' + name, 400);
}
export const pick = (value, name) => (typeof value === 'string' ? value : value[name]);

export function sourceURL(input, baseDir = process.cwd(), allowRemote = false) {
  text(input, 'source', 2048);
  const url =
    /^[a-z][a-z\d+.-]*:/i.test(input) && !/^[a-z]:[\\/]/i.test(input)
      ? new URL(input)
      : pathToFileURL(path.resolve(baseDir, input));
  invariant(!url.username && !url.password, 'Do not put credentials in URLs.');
  if (url.protocol === 'file:') {
    invariant(
      !url.hostname && /\.(?:html?|xhtml)$/i.test(fileURLToPath(url)),
      'Only local .html files are supported.',
    );
    return url;
  }
  const local = ['localhost', '[::1]', '127.0.0.1'].includes(url.hostname);
  invariant(
    local ? ['http:', 'https:'].includes(url.protocol) : allowRemote && url.protocol === 'https:',
    'Use local HTML, localhost, or supply --allow-remote for your own HTTPS demo site.',
  );
  return url;
}

export function validate(story) {
  object(story, 'story', ['version', 'product', 'source', 'views', 'shots']);
  invariant(story.version === 1, 'story.version must be 1');
  text(story.product, 'product', 32);
  text(story.source, 'source', 2048);
  if (story.views !== undefined) {
    object(story.views, 'views', ['wide', 'tall']);
    for (const [key, v] of Object.entries(story.views)) {
      object(v, key, ['lang', 'query']);
      if (v.lang !== undefined) invariant(['zh', 'en'].includes(v.lang), 'lang must be zh or en');
      if (v.query !== undefined) {
        invariant(
          v.query && typeof v.query === 'object' && !Array.isArray(v.query),
          'query must be an object',
        );
        for (const [k, x] of Object.entries(v.query)) {
          text(k, 'query key', 64);
          text(x, 'query value', 256);
        }
      }
    }
  }
  invariant(
    Array.isArray(story.shots) && story.shots.length >= 1 && story.shots.length <= 20,
    'Use 1–20 shots',
  );
  let duration = 0;
  story.shots.forEach((s, i) => {
    const at = 'Shot ' + (i + 1);
    object(s, at, ['seconds', 'caption', 'focus', 'action', 'expect', 'settleMs']);
    invariant(Number.isFinite(s.seconds) && s.seconds >= 2 && s.seconds <= 12, at + ' needs 2–12 seconds');
    duration += s.seconds;
    object(s.caption, at + ' caption', ['en', 'zh']);
    text(s.caption.en, at + ' caption.en', 90);
    text(s.caption.zh, at + ' caption.zh', 44);
    selector(s.focus, at + ' focus');
    if (s.settleMs !== undefined)
      invariant(
        Number.isInteger(s.settleMs) && s.settleMs >= 0 && s.settleMs <= 5000,
        at + ' settleMs must be 0–5000',
      );
    if (s.action !== undefined) {
      const a = s.action;
      object(a, at + ' action', ['kind', 'target', 'value']);
      invariant(['click', 'fill', 'select', 'download'].includes(a.kind), at + ' unsupported action');
      selector(a.target, at + ' action.target');
      if (a.kind === 'select' || a.kind === 'fill') {
        invariant(
          typeof a.value === 'string' && a.value.length <= 240,
          at + ' action requires a short string value',
        );
      } else invariant(a.value === undefined, at + ' does not take an action value');
    }
    invariant(
      Array.isArray(s.expect) && s.expect.length && s.expect.length <= 8,
      at + ' requires 1–8 outcome checks',
    );
    for (const c of s.expect) {
      object(c, at + ' check', ['kind', 'selector', 'value']);
      invariant(
        ['visible', 'text', 'fits', 'overflow', 'value', 'download'].includes(c.kind),
        at + ' unsupported check',
      );
      if (c.kind !== 'download') selector(c.selector, at + ' check.selector');
      else invariant(s.action?.kind === 'download', at + ' download check requires download action');
      if (['text', 'value', 'download'].includes(c.kind)) {
        if (typeof c.value === 'string') text(c.value, at + ' check value', 240);
        else {
          object(c.value, at + ' localized value', ['en', 'zh']);
          text(c.value.en, at + ' value.en', 240);
          text(c.value.zh, at + ' value.zh', 240);
        }
      } else invariant(c.value === undefined, at + ' unexpected value on ' + c.kind);
    }
    if (s.action?.kind === 'download')
      invariant(
        s.expect.some((c) => c.kind === 'download'),
        at + ' must check downloaded filename',
      );
  });
  invariant(duration <= 120, 'Use up to 120 seconds of footage.');
  return story;
}

export async function loadStory(file, allowRemote = false) {
  const story = validate(JSON.parse(await readFile(file, 'utf8')));
  const url = sourceURL(story.source, path.dirname(path.resolve(file)), allowRemote);
  return { story, url };
}

export function viewFor(story, url, key) {
  const settings = story.views?.[key] ?? {};
  const u = new URL(url);
  for (const [k, v] of Object.entries(settings.query ?? {})) u.searchParams.set(k, v);
  return { ...views[key], key, lang: settings.lang ?? views[key].lang, url: u };
}

export function timeline(shots, fps) {
  let frame = 0,
    elapsed = 0;
  return shots.map((s, index) => {
    elapsed += s.seconds;
    const start = frame;
    frame = Math.round(elapsed * fps);
    const frames = frame - start;
    const impact = s.action ? Math.round(Math.min(1.13, s.seconds * 0.31) * fps) : 0;
    return { index, start, end: frame, frames, impact, seconds: frames / fps };
  });
}

function timecode(seconds) {
  const ms = Math.round(seconds * 1000);
  return (
    [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
      .map((x) => String(x).padStart(2, '0'))
      .join(':') +
    ',' +
    String(ms % 1000).padStart(3, '0')
  );
}
export function captions(story, lang, fps) {
  return timeline(story.shots, fps)
    .map(({ index, start, end }) =>
      [
        index + 1,
        timecode(start / fps) + ' --> ' + timecode(end / fps),
        story.shots[index].caption[lang],
        '',
      ].join('\n'),
    )
    .join('\n');
}
