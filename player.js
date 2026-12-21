'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const film = $('film'),
    v = $('video'),
    q = new URLSearchParams(location.search);
  let zh = q.has('lang') ? q.get('lang') === 'zh' : /^zh/i.test(navigator.language);
  const modes = { both: 'split', wide: 'landscape-en', tall: 'portrait-zh' };
  let mode = Object.hasOwn(modes, q.get('view'))
    ? q.get('view')
    : matchMedia('(max-width: 640px)').matches
      ? 'tall'
      : 'both';
  const clamp = (n) => (Number.isFinite(n) ? Math.max(0, Math.min(16, n)) : 0);
  const points = [0, 3.5, 7.5, 12];
  const schedule = [
    [
      'Find the overflow',
      '找出溢出的文字',
      'The German label needs 58 more pixels in both layouts.',
      '两种宽度下，德语文字都溢出了 58 像素。',
    ],
    [
      'Preview the fix',
      '预览修复效果',
      'Playwright locates the same button separately in each layout.',
      'Playwright 在两种布局下分别定位修复按钮。',
    ],
    [
      'Switch to French',
      '切换为法语',
      'The longer label fits in both layouts.',
      '更长的法语文字在两种布局下都能完整显示。',
    ],
    [
      'Export the test',
      '导出回归测试',
      'Both downloads are named example.spec.mjs.',
      '两个视口下载的文件都叫 example.spec.mjs。',
    ],
  ];
  let pending = clamp(Number(q.get('t'))),
    active = -1,
    loading = false,
    shareTimer,
    copyTimer;
  const by = (a, b) => (zh ? b : a);
  const cn = {
    start: '快速开始',
    h1: '一份分镜，',
    h2: '两版演示视频',
    sub: 'FrameTwice 在两种浏览器宽度下执行同一套操作。切换画幅，查看同一时刻的画面。',
    both: '并排对比',
    wide: '横版',
    tall: '竖版',
    share: '复制当前时刻的链接',
    close: '关闭',
    sound: '声音开',
    pilotTitle: '想为自己的项目做横竖版演示？',
    pilotText: '招募 3 个开源 Web 项目。请通过公开的 GitHub Issue 提供仓库链接和一个演示动作。公开成片前，我会另行征求你的同意。',
    pilotLink: '报名试用 ↗',
    run: '在本地生成这两段视频',
    prereq:
      '需要 Node.js 20+、支持 libx264 和 AAC 的 FFmpeg、ffprobe、Chrome 或 Playwright Chromium，以及简体中文字体。内置示例无需模型密钥。',
    output: '打开生成的 index.html。每次运行都会执行两遍操作，请使用测试数据。',
    copy: '复制',
    guide: '用自己的应用制作演示 ↗',
    files: '示例文件',
    details:
      'Locale Pinch 的两次演示分别使用 1200 × 900 和 390 × 844 的桌面 Chromium 视口。你可以让编程 Agent 为自己的产品编写分镜。',
    enfile: '英文横版视频',
    zhfile: '中文竖版视频',
    pairfile: '并排对比视频',
    gif: 'README 动图',
    story: '分镜脚本',
    report: '验证记录',
    skill: 'Agent 使用说明 ↗',
    feedback: '反馈问题 ↗',
    transcript:
      '示例中德语按钮文字溢出 58 像素。点击预览修复，再切换到更长的法语文案，检查文字能否完整显示。最后在两个视口分别下载 example.spec.mjs。视频只有配乐和点击声。',
  };
  const texts = Array.from(document.querySelectorAll('[data-i]'), (el) => [
    el,
    el.textContent,
    cn[el.dataset.i],
  ]);
  const time = (n) => '0:' + String(Math.floor(n)).padStart(2, '0');
  const mark = (n) => time(n) + (Number.isInteger(n) ? '' : '.5');
  const pos = () => (loading ? pending : clamp(v.currentTime));
  const currentURL = () => {
    const u = new URL(location.href);
    u.hash = '';
    u.search = '';
    u.searchParams.set('lang', zh ? 'zh' : 'en');
    u.searchParams.set('view', mode);
    u.searchParams.set('t', String(Math.min(15.96, Math.round(pos() * 100) / 100)));
    return u.href;
  };
  const aria = (id, txt) => $(id).setAttribute('aria-label', txt);
  function state() {
    const label = v.paused ? by('Play', '播放') : by('Pause', '暂停');
    aria('play', label);
    aria('overlay', label);
    $('play').firstElementChild.className = v.paused ? 'triangle' : 'pause';
    $('overlay').hidden = !v.paused || !!v.error || (!v.ended && pos() > 0.04);
    $('mute').textContent = v.muted ? by('Sound off', '声音关') : by('Sound on', '声音开');
    $('mute').setAttribute('aria-pressed', String(v.muted));
    aria('mute', by('Mute audio', '静音'));
    aria(
      'full',
      document.fullscreenElement ? by('Exit full screen', '退出全屏') : by('Full screen', '全屏'),
    );
    $('full').hidden = !(document.fullscreenEnabled || v.webkitEnterFullscreen);
  }
  function tick() {
    const t = pos(),
      idx = t >= 12 ? 3 : t >= 7.5 ? 2 : t >= 3.5 ? 1 : 0;
    $('time').textContent = time(t);
    $('scrub').value = t;
    $('played').style.width = (100 * t) / 16 + '%';
    $('scrub').setAttribute('aria-valuetext', t.toFixed(1) + by(' seconds', ' 秒'));
    if (idx !== active) {
      active = idx;
      Array.from($('chapters').children).forEach((b, i) =>
        b.setAttribute('aria-current', String(i === active)),
      );
      $('fact').textContent = by(schedule[idx][2], schedule[idx][3]);
    }
  }
  function translate() {
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    document.title = by(
      'FrameTwice · One script, two demo videos',
      'FrameTwice · 一份分镜，两版演示视频',
    );
    $('lang').textContent = by('中文', 'English');
    $('lang').lang = by('zh-CN', 'en');
    for (const [el, a, b] of texts) el.textContent = by(a, b);
    $('docs').href =
      'https://github.com/lishibin/frametwice/blob/main/' +
      by('README.md#make-a-video-for-your-app', 'README.zh-CN.md');
    aria('tabs', by('Video layout', '视频画幅'));
    aria('chapters', by('Jump to a shot', '跳转镜头'));
    aria('scrub', by('Position', '播放进度'));
    aria('manualLink', by('Link', '链接'));
    $('chapters').replaceChildren();
    schedule.forEach(([a, b], i) => {
      const btn = document.createElement('button'),
        stamp = document.createElement('time'),
        title = document.createElement('span');
      btn.type = 'button';
      stamp.textContent = mark(points[i]);
      stamp.dateTime = 'PT' + points[i] + 'S';
      title.textContent = by(a, b);
      btn.append(stamp, title);
      btn.addEventListener('click', () => {
        seek(points[i]);
        play();
      });
      $('chapters').append(btn);
    });
    active = -1;
    status();
    tick();
    state();
  }
  function status() {
    const n = mode === 'both' ? 22 : 11;
    $('nchecks').textContent = by(n + ' checks passed', n + ' 项检查通过');
    document
      .querySelectorAll('#tabs button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === mode)));
    aria(
      'video',
      'Locale Pinch · ' + document.querySelector('[data-view="' + mode + '"][aria-pressed]').textContent,
    );
  }
  function notice(msg = '') {
    $('notice').hidden = !msg;
    $('notice').textContent = msg;
  }
  async function play() {
    if (v.ended || pos() >= 15.998) seek(0);
    notice();
    try {
      await v.play();
    } catch (e) {
      if (e.name !== 'AbortError')
        notice(
          by(
            'Playback paused. Press play or download the MP4 below.',
            '播放已暂停。请点播放或下载下方 MP4。',
          ),
        );
    }
  }
  function toggle() {
    if (v.paused) play();
    else v.pause();
  }
  function seek(value) {
    pending = clamp(value);
    if (v.readyState >= 1) {
      loading = false;
      v.currentTime = pending;
    } else {
      loading = true;
      if (v.preload !== 'auto') {
        v.preload = 'auto';
        v.load();
      }
    }
    tick();
    state();
  }
  function change(next, initial = false) {
    if (!initial && next === mode) return;
    const resume = !v.paused && !v.ended;
    const old = initial ? pending : pos();
    v.pause();
    notice();
    mode = next;
    film.dataset.view = next;
    pending = old;
    loading = true;
    v.poster = 'media/' + modes[next] + '.jpg';
    v.preload = old > 0 || resume ? 'auto' : 'metadata';
    v.src = 'media/' + modes[next] + '.mp4';
    v.load();
    status();
    tick();
    state();
    if (resume) play();
  }
  v.addEventListener('loadedmetadata', () => {
    if (loading) {
      loading = false;
      v.currentTime = pending;
    }
    tick();
    state();
  });
  v.addEventListener('error', () => {
    state();
    notice(
      by(
        'The video could not load. Try a different view or use the MP4 downloads below.',
        '未能载入视频。请切换画幅或下载下方 MP4。',
      ),
    );
  });
  for (const event of ['timeupdate', 'seeking', 'seeked', 'ended']) v.addEventListener(event, tick);
  for (const event of ['play', 'playing', 'pause', 'ended', 'volumechange', 'seeked'])
    v.addEventListener(event, state);
  v.addEventListener('click', toggle);
  v.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      toggle();
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      seek(pos() + (e.key === 'ArrowRight' ? 1 : -1));
    }
  });
  document
    .querySelectorAll('#tabs button')
    .forEach((b) => b.addEventListener('click', () => change(b.dataset.view)));
  $('lang').onclick = () => {
    zh = !zh;
    translate();
  };
  $('play').onclick = $('overlay').onclick = toggle;
  $('mute').onclick = () => {
    v.muted = !v.muted;
    state();
  };
  $('scrub').oninput = (e) => seek(Number(e.target.value));
  $('scrub').onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      seek(pos() + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  };
  document.addEventListener('fullscreenchange', state);
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.fullscreenEnabled) await film.requestFullscreen();
      else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
    } catch {
      notice(by('Full screen is unavailable in this browser.', '当前浏览器不支持全屏。'));
    }
  };
  async function copy(share) {
    const value = share ? currentURL() : $('commands').textContent,
      button = share ? $('share') : $('copy');
    $('manual').hidden = true;
    try {
      await navigator.clipboard.writeText(value);
      button.textContent = by('Copied', '已复制');
      $('msg').textContent = by('Copied to clipboard', '已复制到剪贴板');
      const reset = () => {
        button.textContent = share ? by('Copy link to this moment', cn.share) : by('Copy', cn.copy);
        $('msg').textContent = '';
      };
      if (share) {
        clearTimeout(shareTimer);
        shareTimer = setTimeout(reset, 1650);
      } else {
        clearTimeout(copyTimer);
        copyTimer = setTimeout(reset, 1650);
      }
    } catch {
      if (share) {
        $('manual').hidden = false;
        $('manualLink').value = value;
        $('manualLink').focus();
        $('manualLink').select();
      } else {
        const range = document.createRange();
        range.selectNodeContents($('commands'));
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        button.textContent = by('Select & copy', '请手动复制');
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => (button.textContent = by('Copy', cn.copy)), 2500);
      }
    }
  }
  $('share').onclick = () => copy(true);
  $('copy').onclick = () => copy(false);
  $('close').onclick = () => {
    $('manual').hidden = true;
    $('share').focus();
  };
  translate();
  change(mode, true);
  v.controls = false;
  $('bar').hidden = false;
})();
