# Story format · version 1

A story is a UTF-8 JSON file with an ordered list of shots. Use the [working Locale Pinch story](examples/locale-pinch/story.json) as a starting point. It points to an HTML file in the same directory.

## Minimal example

Save this next to the bundled `index.html`. Replace the source, selectors and expected outcomes for your own app.

```json
{
  "version": 1,
  "product": "Locale Pinch",
  "source": "./index.html",
  "views": {
    "wide": { "lang": "en", "query": { "ui": "en" } },
    "tall": { "lang": "zh", "query": { "ui": "zh" } }
  },
  "shots": [
    {
      "seconds": 3,
      "caption": { "en": "The translation clips.", "zh": "德语按钮被截断" },
      "focus": ".preview",
      "expect": [
        { "kind": "fits", "selector": "#base .label" },
        { "kind": "overflow", "selector": "#target .label" }
      ]
    },
    {
      "seconds": 4,
      "caption": { "en": "Let the button grow.", "zh": "让按钮跟着文字变宽" },
      "action": { "kind": "click", "target": "#fix" },
      "focus": { "wide": "#target", "tall": ".preview" },
      "expect": [
        { "kind": "text", "selector": "#state", "value": { "en": "Fix preview", "zh": "修复预览" } },
        { "kind": "fits", "selector": "#target .label" }
      ]
    }
  ]
}
```

## Target and outputs

- `source` accepts a path to a local HTML file relative to the story, a local file URL or a loopback web URL. Pass `--allow-remote` explicitly for an authorized HTTPS site. Supply URL parameters for an HTML path through `query`.
- `views` is optional. Wide defaults to a 1200 × 900 CSS pixel viewport and English captions. Tall defaults to 390 × 844 and Chinese captions. `lang` sets browser locale and caption language. A product must provide its own language support. `query` passes the product's real URL parameters and does not translate the page.
- `product` is the on-screen brand, up to 32 characters. Provide 1–20 shots, 2–12 seconds each, at most 120 seconds total.
- Captions have both `en` and `zh`. The English limit is 90 characters and the Chinese limit is 44. Prefer 40 and 16 respectively for readability.
- A target, focus or check selector may be a single CSS string or an object with `wide` and `tall` strings. Each must resolve to exactly one visible element. `focus` controls the destination of the camera after the action.
- Use `settleMs` from 0 to 5000 for UI transitions. The default is 100. The UI should expose its ready state to a check. For determinism, pre-seed the app and avoid live feeds.

## Actions

Omit `action` to show the current screen. Each shot accepts one action. Its result becomes the starting state of the next shot in that browser context.

| Kind | Fields | Behavior |
| --- | --- | --- |
| `click` | `target` | Click a control in the current tab |
| `fill` | `target`, `value` | Replace a field with example text |
| `select` | `target`, `value` | Pick a native select option by its value |
| `download` | `target` | Click and wait for a completed download in the temporary browser profile |

## Checks

Each shot needs 1–8 checks. All must pass before rendering begins. Check failures include the view and the one-based shot number.

| Kind | Contract |
| --- | --- |
| `visible` | A unique, visible `selector` exists |
| `text` | Its rendered text contains `value` after whitespace is collapsed |
| `value` | The input or select has the exact `value` |
| `fits` | The element has positive width and height and no internal horizontal or vertical overflow |
| `overflow` | At least one scroll dimension exceeds the internal box dimension |
| `download` | The same shot used a download action and its suggested filename equals `value`. No selector is required. |

Expected values can be strings or localized objects with keys `en` and `zh`. Select the actual text box for layout checks. These checks cannot diagnose occlusion, intentional truncation, or the validity of downloaded file contents.

## Constraints

Use trusted pages and stories with disposable data. Every rehearsal and export repeats the actions in two separate Chrome contexts. A remote backend can still share state between contexts. Local mode restricts browser requests to the app origin or local files. This is not a sandbox for untrusted HTML. Remote mode enables external network activity.

The renderer crops high-resolution browser captures to the selected subject and animates the camera and pointer. Continuous screen recording, native dialogs, screen audio, complex gestures, popups and cross-origin iframe targets are outside this first version. Use Latin and Simplified Chinese fonts that actually cover your captions.
