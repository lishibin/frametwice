import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validate, sourceURL, timeline, captions, viewFor } from '../src/story.mjs';
import { plan, toStory, catalog } from '../src/director.mjs';
import { soundtrack, rate } from '../src/audio.mjs';
import { reviewPage } from '../src/review.mjs';

const original = JSON.parse(
  await readFile(new URL('../examples/locale-pinch/story.json', import.meta.url)),
);
const mutate = (fn) => {
  const story = structuredClone(original);
  fn(story);
  return story;
};
test('the bundled story has two different layouts and localized page URLs', () => {
  const source = sourceURL('index.html');
  const s = validate(original);
  assert.equal(viewFor(s, source, 'wide').url.search, '?ui=en');
  assert.equal(viewFor(s, source, 'tall').url.search, '?ui=zh');
  assert.equal(viewFor(s, source, 'tall').width, 390);
  assert.equal(source.search, '');
});
test('unknown actions, unchecked downloads and missing outcomes fail', () => {
  assert.throws(() => validate(mutate((s) => (s.shots[1].action.kind = 'script'))), /unsupported/);
  assert.throws(() => validate(mutate((s) => (s.shots[1].action.command = 'unknown'))), /unknown/);
  assert.throws(() => validate(mutate((s) => s.shots.at(-1).expect.shift())), /filename/);
  assert.throws(() => validate(mutate((s) => (s.shots[1].expect = []))), /outcome/);
  assert.throws(() => validate(mutate((s) => (s.shots[0].caption.en = ''))), /caption/);
  assert.throws(() => validate(mutate((s) => (s.shots[1].focus = { wide: 'div' }))), /tall/);
  assert.throws(() => validate(mutate((s) => (s.shots[0].seconds = Infinity))), /seconds/);
});
test('restrict inputs to local pages unless explicitly enabled', () => {
  assert.equal(sourceURL('http://127.0.0.1:3141/').port, '3141');
  assert.equal(sourceURL('http://[::1]/').hostname, '[::1]');
  assert.equal(sourceURL('https://example.org', undefined, true).protocol, 'https:');
  for (const x of [
    'https://example.org',
    'http://localhost.example.org',
    'file:///tmp/data.json',
    'https://me:pw@localhost',
    'data:text/html,hi',
  ])
    assert.throws(() => sourceURL(x));
  assert.throws(() => sourceURL('http://example.org', undefined, true));
});
test('frame boundaries stay contiguous and SRT follows actual frame times', () => {
  for (const fps of [15, 30]) {
    const t = timeline(original.shots, fps);
    assert.equal(t.at(-1).end, 16 * fps);
    for (let i = 1; i < t.length; i++) assert.equal(t[i - 1].end, t[i].start);
    assert.equal(t[0].impact, 0);
    assert.ok(t[1].impact > 0 && t[1].impact < t[1].frames);
    assert.match(captions(original, 'zh', fps), /00:00:16,000/);
    assert.match(captions(original, 'en', fps), /Export a Playwright test/);
  }
});
test('audio is sample-aligned, has a signal, and is reproducible', () => {
  const t = timeline([{ seconds: 2, action: { kind: 'click' } }], 30);
  const a = soundtrack(t, 30);
  assert.equal(a.length, rate * 2 * 4);
  assert.deepEqual(a, soundtrack(t, 30));
  let peak = 0;
  for (let n = 0; n < a.length; n += 2) peak = Math.max(peak, Math.abs(a.readInt16LE(n)));
  assert.ok(peak > 1500 && peak < 32767);
});
const wide = {
  title: 'Demo',
  controls: [
    { selector: '#go', label: 'Open', kind: 'button' },
    { selector: '#lang', label: 'Language', kind: 'select', options: [{ value: 'de', label: 'Deutsch' }] },
  ],
  landmarks: [{ selector: '#message', label: 'Hello' }],
};
const inventory = {
  wide: { ...wide, controls: [...wide.controls, { selector: '#desktop', kind: 'button' }] },
  tall: wide,
};
const draft = {
  product: 'Demo',
  shots: [
    {
      action: 'show',
      target: 'e2',
      focus: 'e2',
      value: '',
      en: 'A new project',
      zh: '新项目',
      proof: 'visible',
      proofTarget: 'e2',
      expected: '',
    },
    {
      action: 'click',
      target: 'e0',
      focus: 'e2',
      value: '',
      en: 'Open the view',
      zh: '打开视图',
      proof: 'text',
      proofTarget: 'e2',
      expected: 'Ready',
    },
  ],
};
test('local Ollama adapter sends a constrained JSON request and maps known IDs only', async () => {
  const result = await plan({
    inventory,
    source: './index.html',
    brief: 'Open the view',
    model: 'local-fixture',
    fetcher: async (url, init) => {
      assert.equal(url, 'http://127.0.0.1:11434/api/chat');
      const request = JSON.parse(init.body);
      assert.equal(request.format.properties.shots.type, 'array');
      assert.ok(!init.body.includes('#desktop') && !init.body.includes('#go'));
      return { ok: true, json: async () => ({ message: { content: JSON.stringify(draft) } }) };
    },
  });
  assert.deepEqual(result.shots[1].action, { target: '#go', kind: 'click' });
  assert.equal(result.shots[0].focus, '#message');
  assert.equal(catalog(inventory).length, 3);
});
test('unknown targets, fabricated options, and malformed model data are rejected', async () => {
  const bad = (props) =>
    toStory(
      inventory,
      { ...draft, shots: [draft.shots[0], { ...draft.shots[1], ...props }] },
      'index.html',
    );
  assert.throws(() => bad({ target: 'e80' }), /missing/);
  assert.throws(() => bad({ action: 'select', target: 'e1', value: 'fr' }), /option/);
  assert.throws(() => bad({ action: 'click', target: 'e2' }), /region/);
  await assert.rejects(
    plan({
      inventory,
      source: 'index.html',
      brief: 'Open',
      model: 'fake',
      fetcher: async () => ({ ok: true, json: async () => ({}) }),
    }),
    /JSON storyboard/,
  );
});
test('captions are data in the portable review page', () => {
  const page = reviewPage({ product: '</script><h1>abc</h1>' });
  assert.ok(!page.includes('</script><h1>'));
  assert.ok(page.includes('\\u003c/script>'));
  assert.equal(page.split('</script>').length, 2);
});
