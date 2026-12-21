# FrameTwice

**Give your coding agent one product walkthrough. Get a desktop video, a vertical video and a README GIF.**

**[Watch the 16-second demo](https://lishibin.github.io/frametwice/?lang=en)** · [Compare the clicks at 4.6 s](https://lishibin.github.io/frametwice/?lang=en&view=both&t=4.6) · [Downloads](https://github.com/lishibin/frametwice/releases) · [简体中文](README.zh-CN.md)

[![The same Locale Pinch walkthrough in two layouts, first showing a truncated German label, then a CSS fix, a French label and an exported test.](media/frametwice.gif)](https://lishibin.github.io/frametwice/?lang=en)

**[Request a demo for your app](https://github.com/lishibin/frametwice/issues/new?template=demo-pilot.yml)** · I'm looking for 3 open-source web projects. Share a public repo and one action to demonstrate. Selected maintainers get both videos and the storyboard. I'll ask before publishing your clips.

[Agent instructions](skills/frametwice/SKILL.md) · [Storyboard format](STORY.md) · [Working example](examples/locale-pinch/story.json)

FrameTwice opens your web app twice in fresh browser contexts. It measures each layout, performs the actions and checks their outcomes. A missing mobile control or a failed assertion stops the export at the exact shot.

## Try the bundled 16-second demo

You'll need Node.js 20+, FFmpeg with libx264 and AAC, ffprobe, and Chrome or Playwright Chromium. Install a Chinese font such as Noto Sans CJK SC for the Chinese example. No API key, model server or account is needed to render the example.

```sh
git clone --depth 1 https://github.com/lishibin/frametwice.git
cd frametwice
npm ci
npm run doctor
npm run demo
```

If the browser is missing, run `npx playwright install chromium`. If you use an existing browser in a nonstandard location, set `FRAMETWICE_CHROME` to its executable.

Open the printed `index.html`. You can switch between the two videos at the same timestamp, jump to any shot and save the files. Exports of up to 32 MiB of media are embedded in this single HTML file. Keep larger exports with their media files.

| Output | Included by default |
| --- | --- |
| Landscape MP4 | 1920 × 1080, English captions, 30 fps |
| Portrait MP4 | 1080 × 1920, Chinese captions, 30 fps |
| Comparison MP4 and GIF | Both layouts playing together |
| SRT, posters and JSON | Timed subtitles, preview images and a record of the checks |

The demo uses a local fixture named Locale Pinch. The four shots check English and German label widths, apply a CSS preview, select French and confirm the downloaded test filename. There are 11 checks for each layout. Pixel measurements can vary with fonts.

## Make a video for your app

Open this checkout with your coding agent. Give it [the skill](skills/frametwice/SKILL.md), your demo URL and a short brief. For example, when using a local test app with a filter and a CSV export, try the following.

> Read skills/frametwice/SKILL.md. Show how to filter the sample orders at http://localhost:3000 and export the results. Use a 16-second story. Verify the filter and download. Make an English landscape demo and a Chinese portrait demo.

The agent writes a plain JSON file from the actual controls. You can edit and replay it without calling a model. To work manually, run these commands after saving a story in a local directory.

```sh
node src/cli.mjs inspect http://localhost:3000
node src/cli.mjs check story.json
node src/cli.mjs render story.json --out my-release
```

Use a new output directory. Omit `--out` for a timestamped directory. Add `--quick` for a 720p, 15 fps draft. The default soundtrack is synthesized locally. Optional `--voice` reads the captions using installed macOS voices for a local preview.

### Optional local planning with Ollama

If you already have a local Ollama model with structured output support, set `MODEL` to its installed name. The experimental planner sends the brief and the initial control inventory to the local Ollama endpoint. It writes a draft only.

```sh
node src/cli.mjs plan http://localhost:3000 --model "$MODEL" --brief "Show the order filter" --out orders.draft.json
```

Review the actions, selectors and assertions before running `check` or `render`. Hidden menus and localized routes may require edits. See [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs).

## How it works

Playwright captures the actual page before and after actions. The camera uses text bounds and the target element to choose a crop. A canvas renderer creates pointer cues, motion and captions. FFmpeg encodes the movies. The portrait take uses a narrower browser viewport and runs the story independently. A desktop browser at phone width is an approximation of a phone.

Use this workflow for short, state-based web demonstrations. It does not preserve continuous animations, native dialogs, microphone input or full browser sessions. Both views share one action order. You can use different target selectors for each layout.

Only use trusted stories and authorized demos with disposable data. **Each check and render repeats actions twice.** Even a check can modify backend state. Local targets are the default. Adding `--allow-remote` permits external HTTPS sites and network resources. Review anything visible in a clip or its report before sharing. No publishing command is included.

## Development

```sh
npm test
npm run check
npm run test:browser
```

The browser suite verifies a deliberate mobile failure as well as successful replays. To test the bundled export player, pass its output folder to `node test/browser.mjs PATH_TO_EXPORT`.

If an action works on desktop and breaks in the portrait view, a small sanitized HTML fixture, viewport and expected outcome make a useful issue.

[MIT](LICENSE)
