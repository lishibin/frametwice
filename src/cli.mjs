#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { invariant, loadStory, sourceURL } from './story.mjs';
import { launch, inspect } from './browser.mjs';
import { plan } from './director.mjs';
import { recordBoth, render, toolsReady } from './render.mjs';

const help = [
  'FrameTwice 0.1  •  one story, two browser layouts',
  '',
  'node src/cli.mjs doctor',
  'node src/cli.mjs demo [--quick] [--voice] [--out NEW_DIRECTORY]',
  'node src/cli.mjs inspect PAGE [--out inventory.json]',
  'node src/cli.mjs plan PAGE --model LOCAL_NAME --brief "..." --out story.json',
  'node src/cli.mjs check story.json',
  'node src/cli.mjs render story.json [--quick] [--voice] [--out NEW_DIRECTORY]',
  '',
  'PAGE is a local HTML file or a loopback URL. --allow-remote permits external HTTPS pages and network assets.',
  'inspect reads the page. plan drafts JSON using local Ollama. check and render replay real actions twice.',
  'Use disposable sample data. --voice opts into installed macOS voices for local previews.',
  '--quick produces 720p at 15 fps instead of 1080p at 30 fps.',
].join('\n');

async function main() {
  const {
    positionals: [cmd, arg, ...more],
    values: o,
  } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      model: { type: 'string' },
      brief: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      'allow-remote': { type: 'boolean' },
      quick: { type: 'boolean' },
      voice: { type: 'boolean' },
    },
  });
  if (!cmd || cmd === 'help' || o.help) {
    console.log(help);
    return;
  }
  invariant(
    ['doctor', 'demo', 'inspect', 'plan', 'render', 'check'].includes(cmd),
    'Unknown command. Use --help.',
  );
  invariant(
    !more.length && (['doctor', 'demo'].includes(cmd) ? !arg : Boolean(arg)),
    'Check your arguments with --help.',
  );
  const opts = { allowRemote: !!o['allow-remote'], quick: !!o.quick, voice: !!o.voice, log: console.log };
  if (opts.voice)
    invariant(
      process.platform === 'darwin',
      '--voice needs macOS say. Remove it to use music and subtitles.',
    );
  if (cmd === 'doctor') await toolsReady();
  let input, url;
  if (['render', 'demo', 'check'].includes(cmd)) {
    const file =
      cmd === 'demo' ? fileURLToPath(new URL('../examples/locale-pinch/story.json', import.meta.url)) : arg;
    input = await loadStory(file, opts.allowRemote);
  }
  if (['inspect', 'plan'].includes(cmd)) url = sourceURL(arg, process.cwd(), opts.allowRemote);
  const browser = await launch();
  try {
    if (cmd === 'doctor') {
      console.log(
        'Node ' + process.version + '  ·  Chromium ' + browser.version() + '  ·  FFmpeg and ffprobe ready',
      );
      const p = await browser.newPage();
      try {
        const fonts = await p.evaluate(() => {
          const c = document.createElement('canvas').getContext('2d');
          c.font = '40px sans-serif';
          const test = (x) => {
            c.clearRect(0, 0, 60, 60);
            c.fillText(x, 1, 42);
            return c.canvas.toDataURL();
          };
          return test('英') !== test('文');
        });
        console.log(
          fonts
            ? 'Chinese glyphs available'
            : 'Install a Simplified Chinese font before exporting Chinese captions.',
        );
      } finally {
        await p.close();
      }
      return;
    }
    if (cmd === 'inspect' || cmd === 'plan') {
      const inventory = await inspect(browser, url, opts);
      let data = inventory;
      if (cmd === 'plan') {
        invariant(o.out, 'Use --out story.json to review the draft before replay.');
        const source =
          url.protocol === 'file:'
            ? path
                .relative(path.dirname(path.resolve(o.out)), fileURLToPath(url))
                .split(path.sep)
                .join('/')
            : url.href;
        data = await plan({ inventory, source, brief: o.brief, model: o.model });
      }
      const value = JSON.stringify(data, null, 2) + '\n';
      if (o.out) {
        await writeFile(o.out, value, { flag: 'wx' });
        console.log('Saved ' + path.resolve(o.out));
      } else process.stdout.write(value);
      if (cmd === 'plan')
        console.log('Review all actions, captions and checks before running check or render.');
      return;
    }
    const { story, url: page } = input;
    if (cmd === 'check') {
      const runs = await recordBoth(browser, story, page, { ...opts, frames: false });
      console.log(
        'Verified ' +
          runs.reduce((a, r) => a + r.records.reduce((n, x) => n + x.checks.length, 0), 0) +
          ' checks across two viewports.',
      );
      return;
    }
    const out = o.out || path.join('out', new Date().toISOString().replaceAll(':', '-'));
    const result = await render(browser, story, page, out, opts);
    console.log('Review ' + path.join(result.target, 'index.html'));
  } finally {
    await browser.close();
  }
}
main().catch((err) => {
  console.error('FrameTwice  ' + err.message);
  process.exitCode = 1;
});
