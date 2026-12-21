# FrameTwice

**让编程 Agent 为同一项功能制作横版演示、竖版短片和 README 动图。**

**[免安装观看 16 秒演示](https://lishibin.github.io/frametwice/?lang=zh)** · [对比第 4.6 秒的点击位置](https://lishibin.github.io/frametwice/?lang=zh&view=both&t=4.6) · [下载演示文件](https://github.com/lishibin/frametwice/releases) · [English](README.md)

[![Locale Pinch 在桌面和手机宽度下分别执行同一份分镜](media/frametwice.gif)](https://lishibin.github.io/frametwice/?lang=zh)

**[报名试用](https://github.com/lishibin/frametwice/issues/new?template=demo-pilot.yml)** · 招募 3 个开源 Web 项目。提交公开仓库和一个演示动作，入选后可获得横竖版视频与分镜。公开成片前会另行征求同意。

[Agent Skill](skills/frametwice/SKILL.md) · [分镜格式](STORY.md) · [可运行示例](examples/locale-pinch/story.json)

桌面宽度下按钮并排显示，到了手机宽度，按钮可能改成上下排列或收进菜单。FrameTwice 在两个独立浏览器环境里分别操作网页、测量目标位置和验证结果。任意一步失败，程序会指出是哪个画幅、哪个镜头。

## 先用本地示例出片

准备 Node.js 20+、带 libx264 和 AAC 的 FFmpeg、ffprobe、Chrome 或 Playwright Chromium，以及能显示简体中文的字体。运行内置示例不需要模型密钥或云端账号。

```sh
git clone --depth 1 https://github.com/lishibin/frametwice.git
cd frametwice
npm ci
npm run doctor
npm run demo
```

缺少浏览器时可运行 `npx playwright install chromium`。若要指定 Chrome 可执行文件，设置环境变量 `FRAMETWICE_CHROME`。

打开命令输出的 `index.html`。可以跳转镜头、在同一时刻切换横竖版或下载文件。导出素材合计不超过 32 MiB 时，网页会把它们全部嵌入，可以单独复制给别人。更大的导出请保留整个文件夹。

| 产物 | 默认设置 |
| --- | --- |
| 横版 MP4 | 英文字幕，1920 × 1080，30 fps |
| 竖版 MP4 | 中文字幕，1080 × 1920，30 fps |
| 并排对比 MP4 和 GIF | 两个布局同步播放 |
| SRT、PNG、JSON | 字幕、封面和每个镜头的验证记录 |

自带的 Locale Pinch 演示共 16 秒。先展示英文完整而德语被截断，再切换自适应宽度、改用更长的法语，最后触发测试文件下载。四个镜头在每种布局下各有 11 项检查。字体不同可能导致测量数值不同。

## 用自己的产品

用 Codex 或其他编程 Agent 打开本项目，让它读取 `skills/frametwice/SKILL.md`。下面的示例适用于已准备好测试数据的订单系统，把网址和动作换成你的实际场景。

> 请读取 skills/frametwice/SKILL.md。打开 http://localhost:3000，用 16 秒演示筛选订单和下载 CSV。确认筛选生效并检查文件名。输出英文横版、中文竖版和 README 动图。

Agent 负责了解产品、写中英文文案和分镜。Node.js 负责执行分镜、测量页面和渲染，不需要在每次出片时调用模型。你也可以直接改写示例 JSON，命令如下。

```sh
node src/cli.mjs inspect http://localhost:3000
node src/cli.mjs check story.json
node src/cli.mjs render story.json --out my-release
```

输出目录需为新目录，省略 `--out` 会自动创建带时间戳的文件夹。可以加 `--quick` 生成 720p、15 fps 的草稿。默认使用本地合成的配乐和点击音效。macOS 上可选 `--voice` 让已安装的系统语音朗读字幕，供本地试听。环境变量 `FRAMETWICE_ZH_VOICE` 和 `FRAMETWICE_EN_VOICE` 可分别指定语音。

## 用本机 Ollama 起草分镜（可选实验功能）

如果已有支持[结构化输出](https://docs.ollama.com/capabilities/structured-outputs)的本地模型，将 `MODEL` 设为实际安装的名称。此命令会把产品简述和页面的初始控件清单发送到本机 Ollama 接口，只写草稿，不执行模型提议的动作。

```sh
node src/cli.mjs plan http://localhost:3000 --model "$MODEL" --brief "演示筛选订单" --out orders.draft.json
```

先检查动作、选择器和预期结果，再使用 `check` 和 `render`。隐藏菜单、多语言路由和登录状态可能需要手动调整。

## 第一版的边界

- Playwright 获取真实操作前后的网页画面。生成器根据目标元素和文字边界安排取景，绘制指针、转场和字幕，再交给 FFmpeg 编码。适合展示操作前后状态，不保留连续动画、麦克风录音和原生对话框。
- 竖版使用 390 × 844 的桌面浏览器视口，不能替代手机真机测试。两个版本共用动作顺序，允许对同一步设置不同的选择器。
- 仅在可信的演示环境使用。**每次检查和每次导出都会分别执行两遍操作**，新浏览器环境仍可能共用同一后端。使用测试数据，避免真实支付、发送消息和修改正式账号。
- 默认接受本地 HTML 或本机地址。显式加 `--allow-remote` 才开放外部 HTTPS 页面及网络资源。分享前检查画面、分镜和记录是否含有隐私信息。

`npm test` 运行单元测试。`npm run check` 验证示例，`npm run test:browser` 验证成功、失败和独立输入场景。欢迎提交脱敏的最小复现页面。

[MIT 许可证](LICENSE)
