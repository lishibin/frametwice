// Runs in an isolated blank page. All motion uses a frame index, not wall time.
// Captured page images and strings are data, never scripts or HTML.
export async function mountStage({ product, shots, view, records, track, fps, width, height }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d', { alpha: false });
  const tall = view.key === 'tall',
    zh = view.lang === 'zh';
  const W = tall ? 1080 : 1920,
    H = tall ? 1920 : 1080;
  const panel = tall ? { x: 52, y: 363, w: 976, h: 1282 } : { x: 128, y: 240, w: 1664, h: 767 };
  const ratio = panel.w / panel.h;
  const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => {
    t = clamp(t);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const out = (t) => 1 - (1 - clamp(t)) ** 3;
  const middle = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const font = 'Arial, "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const mono = 'Menlo, Consolas, monospace';
  const ink = '#0b2727',
    chalk = '#fbfcf6',
    mint = '#8ee3c2',
    white = '#ffffff',
    gold = '#ffcc85';
  const total = track.at(-1).end;
  const round = (x, y, w, h, r) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  };
  const box = (x, y, w, h, r, fill) => {
    c.fillStyle = fill;
    round(x, y, w, h, r);
    c.fill();
  };
  function label(text, x, y, px, weight, color, align = 'left', family = font, max = Infinity) {
    c.font = weight + ' ' + px + 'px ' + family;
    if (c.measureText(text).width > max)
      c.font = weight + ' ' + (px * max) / c.measureText(text).width + 'px ' + family;
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillText(text, x, y);
  }
  async function decode(frame) {
    if (!frame) return;
    const img = new Image();
    img.src = 'data:image/png;base64,' + frame.image;
    await img.decode();
    frame.bitmap = img;
    delete frame.image;
  }
  for (const record of records) {
    await decode(record.before);
    await decode(record.after);
  }
  function camera(frame, center, w) {
    w = clamp(w, 1, Math.min(frame.w, frame.h * ratio));
    const h = w / ratio;
    return {
      x: clamp(center.x - w / 2, frame.x, frame.x + frame.w - w),
      y: clamp(center.y - h / 2, frame.y, frame.y + frame.h - h),
      w,
      h,
    };
  }
  // Search nearby framings for a resting composition that doesn't slice a
  // glyph or control in half. Keep the subject in the frame whenever it fits.
  function protect(frame, anchor, preferred) {
    if (!frame.edges?.length) return preferred;
    let best = preferred,
      score = Infinity;
    const dx = tall ? [0, -0.025, 0.025] : [0, -0.02, 0.02, -0.06, 0.06, -0.12, 0.12];
    for (const zoom of [1, 1.025, 0.975, 1.055, 0.94, 1.12, 1.2, 1.35]) {
      for (const mx of dx)
        for (let row = -12; row <= 12; row++) {
          const center = {
            x: preferred.x + preferred.w * (0.5 + mx),
            y: preferred.y + preferred.h * (0.5 + row / 100),
          };
          const q = camera(frame, center, preferred.w * zoom);
          const l = q.x,
            r = l + q.w,
            t = q.y,
            b = t + q.h;
          if (
            (anchor.w < preferred.w && (anchor.x < l - 1 || anchor.x + anchor.w > r + 1)) ||
            (anchor.h < preferred.h && (anchor.y < t - 1 || anchor.y + anchor.h > b + 1))
          )
            continue;
          let cost = Math.abs(mx) * 4 + Math.abs(row) * 0.04 + Math.abs(zoom - 1) * 2.2;
          if (cost >= score) continue;
          for (const [x0, y0, x1, y1] of frame.edges) {
            if (x1 <= l || x0 >= r || y1 <= t || y0 >= b) continue;
            const margin = Math.min(x0 - l, r - x1, y0 - t, b - y1);
            if (margin < 0) cost += 2.5;
            else if (margin < 5) cost += (0.3 * (5 - margin)) / 5;
            if (cost >= score) break;
          }
          if (cost < score) {
            best = q;
            score = cost;
          }
        }
    }
    return best;
  }
  function goal(record) {
    const f = record.focus,
      center = middle(f);
    const w = Math.max(
      f.w * (tall ? 1.07 : 1.09),
      (f.h + (tall ? 26 : 24)) * ratio,
      view.width * (tall ? 0.96 : 0.55),
    );
    return protect(record.after, f, camera(record.after, center, w));
  }
  function mix(a, b, t) {
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) };
  }
  // A click far from the previous focus needs a short pan. Keep the full control in view.
  function actionView(r, prev) {
    if (!r.hit) return goal(r);
    const h = r.hit,
      center = middle(h);
    const exit = r.finish;
    if (
      h.x > exit.x + 8 &&
      h.y > exit.y + 15 &&
      h.x + h.w < exit.x + exit.w - 8 &&
      h.y + h.h < exit.y + exit.h - 15
    ) {
      return protect(r.before, h, camera(r.before, middle(exit), exit.w));
    }
    const scale = Math.max(h.w * 1.18, (h.h + 40) * ratio, Math.min(r.before.w, Math.max(prev.w, exit.w)));
    const b = camera(r.before, middle(prev), scale);
    const mx = Math.min(b.w * 0.08, (b.w - h.w) / 2),
      my = Math.min(b.h * 0.063, (b.h - h.h) / 2);
    const x = clamp(b.x, h.x + h.w + mx - b.w, h.x - mx);
    const y = clamp(b.y, h.y + h.h + my - b.h, h.y - my);
    if (!Number.isFinite(x + y)) return camera(r.before, center, scale);
    return protect(r.before, r.hit, camera(r.before, { x: x + b.w / 2, y: y + b.h / 2 }, scale));
  }
  records.forEach((r, i) => {
    r.finish = goal(r);
    r.start = i
      ? records[i - 1].finish
      : protect(
          r.before || r.after,
          r.hit || r.focus,
          camera(r.before || r.after, middle(r.finish), r.finish.w * 1.06),
        );
    r.action = actionView(r, r.start);
  });
  const screen = (x, y, cam) => ({
    x: panel.x + ((x - cam.x) * panel.w) / cam.w,
    y: panel.y + ((y - cam.y) * panel.h) / cam.h,
  });
  function cursor(r, cam, t, impact) {
    if (!r.hit || t > impact + 0.77) return;
    const progress = ease((t - 0.045) / Math.max(0.2, impact - 0.13)),
      dt = t - impact;
    const end = screen(r.hit.x + r.hit.w * 0.71, r.hit.y + r.hit.h * 0.56, cam);
    const sign = end.x > W / 2 ? -1 : 1;
    const x = end.x + sign * panel.w * 0.235 * (1 - progress) + sign * 68 * ease((dt - 0.23) / 0.54);
    const y =
      end.y +
      (end.y > H / 2 ? -112 : 112) * (1 - progress) +
      Math.sin(progress * Math.PI) * 24 +
      48 * ease((dt - 0.23) / 0.54);
    const k = 1 - 0.19 * Math.exp(-((dt / 0.082) ** 2));
    c.save();
    c.globalAlpha = clamp(t / 0.18) * clamp((0.77 - dt) / 0.31);
    if (dt >= 0 && dt < 0.46) {
      c.save();
      c.globalAlpha = 1 - dt / 0.46;
      c.strokeStyle = '#fa8b32';
      c.lineWidth = 6 * (1 - dt / 0.56);
      c.beginPath();
      c.arc(end.x, end.y, 16 + 52 * out(dt / 0.46), 0, 2 * Math.PI);
      c.stroke();
      c.restore();
    }
    c.translate(x, y);
    c.scale(k, k);
    if (tall) {
      c.fillStyle = 'rgba(249,159,48,.28)';
      c.beginPath();
      c.arc(0, 0, 39, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#d96819';
      c.strokeStyle = white;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(0, 0, 19, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    } else {
      c.shadowColor = 'rgba(0,20,20,.32)';
      c.shadowBlur = 8;
      c.shadowOffsetY = 4;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(5, 49);
      c.lineTo(17, 36);
      c.lineTo(27, 55);
      c.lineTo(37, 50);
      c.lineTo(27, 31);
      c.lineTo(45, 29);
      c.closePath();
      c.lineJoin = 'round';
      c.strokeStyle = white;
      c.lineWidth = 5;
      c.stroke();
      c.shadowColor = 'transparent';
      c.fillStyle = '#112322';
      c.fill();
    }
    c.restore();
  }
  function facts(r) {
    if (r.download) return { label: r.download, color: mint };
    const evidence = r.checks.filter((el) => el.kind === 'overflow' || el.kind === 'fits');
    if (!evidence.length) return null;
    const delta = Math.max(...evidence.map((el) => Math.max(0, el.overflowX, el.overflowY)));
    return { label: zh ? '溢出 ' + delta + ' px' : delta + ' px overflow', color: delta ? gold : mint };
  }
  function title(text, alpha, dy) {
    c.save();
    c.globalAlpha = alpha;
    const max = panel.w - (tall ? 18 : 0);
    let size = tall ? (zh ? 77 : 72) : 79;
    const lines = [];
    if (tall) {
      const words = zh ? [...text] : text.split(' '),
        join = zh ? '' : ' ';
      c.font = '700 ' + size + 'px ' + font;
      if (c.measureText(text).width > max) {
        let best = Infinity,
          pivot = 0;
        for (let i = 1; i < words.length; i++) {
          const a = words.slice(0, i).join(join),
            b = words.slice(i).join(join);
          if (/^[，。！？、.,!?]/.test(b)) continue;
          const score =
            Math.max(c.measureText(a).width, c.measureText(b).width) -
            (/[，。！？.?!]$/.test(a) ? size * 0.6 : 0);
          if (score < best) {
            best = score;
            pivot = i;
          }
        }
        if (pivot) lines.push(words.slice(0, pivot).join(join), words.slice(pivot).join(join));
      }
    }
    if (!lines.length) lines.push(text);
    const y = (tall ? 234 : 157) + dy;
    lines.forEach((line, index) =>
      label(
        line,
        tall ? W / 2 : panel.x - 2,
        y + (index - (lines.length - 1) / 2) * size * 1.17,
        size,
        700,
        chalk,
        tall ? 'center' : 'left',
        font,
        max,
      ),
    );
    c.restore();
  }
  function top(index, t, impact) {
    const left = panel.x,
      right = W - left;
    const y = tall ? 104 : 61;
    box(left, y - 15, 10, 30, 3, mint);
    box(left + 17, y - 15, 10, 30, 3, mint);
    label(product, left + 46, y + 1, tall ? 36 : 34, 700, mint, 'left', font, tall ? 510 : 830);
    const current = t >= impact,
      f = facts(records[current ? index : Math.max(0, index - 1)]);
    if (f) {
      const size = tall ? 30 : 28;
      label(
        f.label,
        right,
        y + 1,
        size,
        600,
        f.color,
        'right',
        f.label.includes('.mjs') ? mono : font,
        tall ? 396 : 580,
      );
    }
  }
  function bottom(index, frame) {
    const y = tall ? 1740 : 1046;
    const outer = panel.x;
    const last = W - outer,
      gap = tall ? 11 : 12;
    const available = panel.w - (tall ? 156 : 136);
    const segment = (available - gap * (track.length - 1)) / track.length;
    for (let j = 0; j < track.length; j++) {
      const x = outer + j * (segment + gap),
        p = clamp((frame + 1 - track[j].start) / track[j].frames);
      box(x, y - 3, segment, 6, 3, '#34514e');
      if (p > 0) box(x, y - 3, Math.max(4, segment * p), 6, 3, mint);
    }
    const num = (x) => String(x).padStart(2, '0');
    label(
      num(index + 1) + ' / ' + num(track.length),
      last,
      y + 1,
      tall ? 28 : 25,
      500,
      '#bfd8d2',
      'right',
      mono,
    );
  }
  function draw(frame) {
    const index = track.findIndex((s) => frame < s.end),
      s = track[index],
      r = records[index];
    const local = frame - s.start,
      t = local / fps,
      impact = s.impact / fps;
    c.setTransform(width / W, 0, 0, height / H, 0, 0);
    c.fillStyle = ink;
    c.fillRect(0, 0, W, H);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    const before = r.before && local < s.impact;
    const pic = before ? r.before : r.after;
    const arrival = ease(t / Math.max(0.25, impact * 0.82));
    let cam = r.hit
      ? before
        ? mix(r.start, r.action, arrival)
        : mix(r.action, r.finish, ease((t - impact - 0.08) / Math.min(0.96, s.seconds * 0.32)))
      : mix(r.start, r.finish, ease(t / Math.max(0.5, s.seconds * 0.92)));
    cam = camera(pic, middle(cam), cam.w);
    const img = pic.bitmap;
    c.save();
    round(panel.x, panel.y, panel.w, panel.h, tall ? 32 : 24);
    c.clip();
    c.fillStyle = white;
    c.fillRect(panel.x, panel.y, panel.w, panel.h);
    const sx = img.naturalWidth / pic.w,
      sy = img.naturalHeight / pic.h;
    c.drawImage(
      img,
      (cam.x - pic.x) * sx,
      (cam.y - pic.y) * sy,
      cam.w * sx,
      cam.h * sy,
      panel.x,
      panel.y,
      panel.w,
      panel.h,
    );
    cursor(r, cam, t, impact);
    c.restore();
    top(index, t, impact);
    const appear = index === 0 ? 1 : out((t + 0.03) / 0.24);
    const disappear =
      frame >= total - 1 || index === track.length - 1 ? 1 : clamp((s.end - frame) / fps / 0.14);
    title(shots[index].caption[view.lang], appear * disappear, 18 * (1 - appear));
    bottom(index, frame);
  }
  window.paintFrame = (i, type = 'jpeg') => {
    draw(i);
    return canvas.toDataURL('image/' + type, 0.963).split(',')[1];
  };
}
