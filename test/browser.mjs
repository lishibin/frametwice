import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, access, copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { launch, inspect, shoot } from '../src/browser.mjs';
import { recordBoth, render } from '../src/render.mjs';
import { loadStory, validate } from '../src/story.mjs';

const temp = await mkdtemp(path.join(tmpdir(), 'frametwice-test-'));
const browser = await launch();
try {
  const { story, url } = await loadStory('examples/locale-pinch/story.json');
  const inventory = await inspect(browser, url);
  assert.ok(inventory.wide.controls.some((x) => x.selector === '#fix'));
  assert.ok(inventory.tall.controls.some((x) => x.selector === '#locale'));
  assert.ok(inventory.tall.controls.every((x) => x.selector !== '#fromUrl'));
  const takes = await recordBoth(browser, story, url, { frames: false });
  const [en, zh] = takes;
  assert.ok(en.records[0].focus.w > zh.records[0].focus.w * 2);
  assert.notEqual(en.records[1].hit.y, zh.records[1].hit.y);
  for (const t of takes) {
    assert.ok(t.records[0].checks.at(-1).overflowX > 0);
    assert.equal(t.records[1].checks.at(-1).overflowX, 0);
    assert.equal(t.records[2].checks.at(-1).overflowX, 0);
    assert.equal(t.records[3].download, 'example.spec.mjs');
  }
  console.log('PASS  Two real page layouts, 22 outcome checks, two downloads');
  const bad = structuredClone(story);
  bad.shots.at(-1).expect[0].value = { en: 'example.spec.mjs', zh: 'wrong-name.mjs' };
  const folder = path.join(temp, 'must-not-exist');
  await assert.rejects(
    render(browser, bad, url, folder),
    /tall · shot 4.*\nExpected a download named wrong-name\.mjs/,
  );
  await assert.rejects(access(folder));
  console.log('PASS  Wrong expected filename on mobile stops the render before publication');
  const alt = path.join(temp, 'another.html');
  await writeFile(
    alt,
    '<!doctype html><meta charset=utf-8><input id="q"><output id="echo">Waiting</output><script>document.querySelector("#q").oninput=e=>document.querySelector("#echo").textContent=e.target.value</script>',
  );
  const input = validate({
    version: 1,
    product: 'Echo',
    source: 'another.html',
    shots: [
      {
        seconds: 2,
        caption: { en: 'Type a city', zh: '输入城市' },
        focus: '#echo',
        action: { kind: 'fill', target: '#q', value: 'Berlin' },
        expect: [
          { kind: 'value', selector: '#q', value: 'Berlin' },
          { kind: 'text', selector: '#echo', value: 'Berlin' },
        ],
      },
    ],
  });
  const filled = await shoot(browser, input, pathToFileURL(alt), 'tall', { frames: false });
  assert.equal(filled.records[0].checks.length, 2);
  console.log('PASS  Text input and observation on an independent page');
  if (process.argv[2]) {
    const dir = path.resolve(process.argv[2]);
    const report = JSON.parse(await readFile(path.join(dir, 'report.json'), 'utf8'));
    const shotsDir = process.argv[3];
    if (shotsDir) await mkdir(shotsDir, { recursive: true });
    const p = await browser.newPage({
      viewport: { width: 1366, height: 840 },
      acceptDownloads: true,
      locale: 'zh-CN',
    });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e));
    const isolated = path.join(temp, 'standalone.html');
    await copyFile(path.join(dir, 'index.html'), isolated);
    await p.goto(pathToFileURL(isolated).href);
    p.setDefaultTimeout(7000);
    await p.waitForFunction(() => document.querySelector('video').readyState >= 1);
    if (shotsDir) await p.screenshot({ path: path.join(shotsDir, 'desktop.png'), fullPage: true });
    assert.equal(await p.locator('#chapters button').count(), report.results[0].shots.length);
    await p.locator('#chapters button').nth(2).click();
    await p.waitForFunction(
      () => document.querySelector('video').currentTime >= 7.5 && !document.querySelector('video').paused,
    );
    await p.locator('video').evaluate((v) => v.pause());
    const t = await p.locator('video').evaluate((v) => v.currentTime);
    const next = async (i) => {
      await p.locator('#nav button').nth(i).click();
      await p.waitForFunction((v) => {
        const video = document.querySelector('video');
        return video.readyState >= 2 && Math.abs(video.currentTime - v) < 0.2;
      }, t);
    };
    await next(2);
    assert.equal(await p.locator('video').evaluate((v) => v.videoWidth), report.results[1].width);
    await next(1);
    await next(0);
    await p.locator('#language').click();
    for (const [selector, name] of [
      ['#save', 'together.mp4'],
      ['#gif', 'README.gif'],
      ['#srt0', 'landscape-en.srt'],
      ['#srt1', 'portrait-zh.srt'],
      ['#json', 'report.json'],
    ]) {
      const [download] = await Promise.all([p.waitForEvent('download'), p.click(selector)]);
      assert.equal(download.suggestedFilename(), name);
      assert.equal(await download.failure(), null);
      const bytes = await readFile(await download.path());
      assert.ok(bytes.equals(await readFile(path.join(dir, name))), name + ' must match the disk export');
    }
    for (const width of [1366, 980, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 840 });
      for (const mode of [0, 1, 2]) {
        await p.locator('#nav button').nth(mode).click();
        await p.waitForFunction(() => document.querySelector('video').readyState >= 1);
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        assert.equal(await p.isVisible('#notice'), false);
        if (shotsDir && width === 390 && mode === 2)
          await p.screenshot({ path: path.join(shotsDir, 'phone.png'), fullPage: true });
      }
    }
    assert.equal(errors.length, 0);
    console.log(
      'PASS  Isolated HTML, playback, cue seeking, synchronized switching, five exact downloads and five screen sizes',
    );
  }
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}
