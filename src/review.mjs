import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Embedded clips also work on file:// where download links can be cross-origin.
// Keep larger exports linked instead of doubling the size of a long production.
export async function writePlayer(report, dir) {
  const files = ['README.gif', 'report.json'];
  for (const r of [report.pair, ...report.results]) {
    files.push(r.base + '.png', r.base + '.mp4');
    if (r.lang) files.push(r.base + '.srt');
  }
  const bytes = await Promise.all(files.map(async (name) => (await stat(path.join(dir, name))).size));
  const portable = bytes.reduce((a, b) => a + b, 0) <= 32 * 1024 * 1024;
  const assets = {};
  if (portable) for (const name of files) assets[name] = await readFile(path.join(dir, name), 'base64');
  await writeFile(path.join(dir, 'index.html'), reviewPage(report, assets));
  return portable;
}
export function reviewPage(report, assets = {}) {
  const data = JSON.stringify(report).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>FrameTwice</title>
<style>
*{box-sizing:border-box}
:root{--fg:#142c2b;--muted:#50625f;--accent:#006951;--stroke:#d1dcd6;--paper:#f6f7f3}
body{margin:0;background:var(--paper);color:var(--fg);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans SC",Arial,sans-serif}
section,aside{min-width:0}a,button{color:inherit;font:inherit;cursor:pointer}
button{border:0;background:none;text-align:left}
button:focus-visible,a:focus-visible{outline:3px solid #227aa8;outline-offset:2px}
button,a{min-height:44px;touch-action:manipulation}button:active{transform:translateY(1px)}
a{display:inline-flex;align-items:center;gap:8px;text-decoration:none;font-weight:600;font-size:14px;padding:9px 12px;border-radius:7px}
a:hover,button:hover{background:#e6eee7}
header{border-bottom:1px solid var(--stroke);background:white}
.wrap{width:min(1390px,92%);margin:auto}
.flex{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header .wrap{height:70px}
.brand{display:flex;align-items:center;gap:12px;font:700 23px Arial;letter-spacing:-.8px}
.mark{width:29px;height:26px;position:relative}
.mark:before,.mark:after{content:"";position:absolute;bottom:0;background:var(--accent);width:18px;height:19px;border-radius:3px}
.mark:after{right:0;width:7px;height:26px;background:#70bc9e}
#language{padding:8px 12px;border-radius:8px;color:var(--accent);font-weight:600}
h1,h2,p{margin:0}
h1{font-size:clamp(27px,3.4vw,46px);line-height:1.15;letter-spacing:-.045em;overflow-wrap:anywhere}
h2{font-size:18px}
.muted,.checks{color:var(--muted);font-size:14px}
.head{padding-block:32px 21px;align-items:end}
#info{margin-top:8px;font-variant-numeric:tabular-nums}
nav{display:inline-flex;padding:3px;gap:3px;background:#e4ebe6;border-radius:10px;max-width:100%}
nav button{font-size:14px;font-weight:600;white-space:nowrap;border-radius:7px;padding:9px 17px;text-align:center}
nav button[aria-pressed=true]{background:white;color:var(--accent);box-shadow:0 1px 4px #19362a18}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(280px,27%);gap:22px;align-items:start}
.screen{display:grid;place-items:center;background:#102726;border:1px solid #153435;border-radius:12px;overflow:hidden}
video{display:block;max-height:72vh;width:100%;aspect-ratio:16 / 9;object-fit:contain}
.screen.phone video{aspect-ratio:9 / 16;height:min(72vh,850px);max-width:100%}
aside{background:white;border:1px solid var(--stroke);border-radius:12px;overflow:hidden}
aside .flex{padding:19px 18px 15px}
#chapters{max-height:62vh;overflow:auto;scrollbar-width:thin}
.shot{padding:16px 15px 16px 18px;display:grid;width:100%;grid-template-columns:auto 1fr;align-items:start;gap:11px;border-top:1px solid #e1e8e3}
.shot[aria-current=true]{background:#e6f4ed;box-shadow:inset 4px 0 var(--accent);color:#095e49}
.shot time{font:500 13px/1.8 ui-monospace,Consolas,monospace}
.shot b{font-size:15px;font-weight:600;overflow-wrap:anywhere}
.shot small{display:block;font-size:14px;margin-top:5px;color:var(--muted)}
.files{margin-top:12px;gap:4px;justify-content:flex-start}
#save{background:var(--accent);color:white;margin-right:6px;padding:10px 19px}
#save:hover{background:#024e40}
footer{border-top:1px solid var(--stroke);padding:18px 0 30px;margin-top:22px}
#notice{color:#9b3b27;margin-top:12px}
@media(max-width:930px){.grid{grid-template-columns:1fr}.head{padding-top:25px}#chapters{max-height:none}}
@media(max-width:560px){header .wrap{height:58px}.head{display:grid;grid-template-columns:1fr;gap:16px}nav{display:grid;grid-template-columns:1fr 1fr 1fr}nav button{white-space:normal;padding:7px 2px;font-size:14px}.files a{font-size:14px;padding-inline:8px}.grid{gap:12px}.screen.phone video{height:auto;max-height:70vh}}
</style></head>
<body>
<header><div class="wrap flex"><div class="brand"><span class="mark"></span>FrameTwice</div><button id="language">English</button></div></header>
<main class="wrap">
<div class="flex head"><section><h1 id="title"></h1><p class="muted" id="info"></p></section>
<nav id="nav" aria-label="Video"><button type="button"></button><button type="button"></button><button type="button"></button></nav></div>
<div class="grid">
<section>
<div class="screen" id="screen"><video id="movie" controls playsinline preload="metadata"></video></div>
<p id="notice" role="alert" hidden></p>
<div class="files flex">
<a id="save" download></a><a id="gif" download>README.gif</a><a download id="json"></a>
<a id="srt0" download></a><a id="srt1" download></a>
</div>
</section>
<aside><div class="flex"><h2 id="scenes"></h2><span class="checks" id="checks"></span></div><div id="chapters"></div></aside>
</div>
<footer class="muted" id="note"></footer>
</main>
<script>
const report=${data};
const files=${JSON.stringify(assets)};
const $=id=>document.getElementById(id);
const urlCache=new Map();
function media(name) {
  if(urlCache.has(name))return urlCache.get(name);
  if(!files[name])return name;
  const mime={mp4:'video/mp4',gif:'image/gif',srt:'application/x-subrip',json:'application/json',png:'image/png'}[name.split('.').pop()];
  const raw=atob(files[name]),bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
  urlCache.set(name,url);delete files[name];
  return url;
}
const standalone=Boolean(files['together.mp4']);
function link(id,name) {
  const a=$(id);a.href=media(name);a.download=name;
  if(!standalone&&location.protocol==='file:'){a.target='_blank';a.rel='noopener';}
}
link('gif','README.gif');link('json','report.json');
const video=$('movie'),modes=[report.pair,...report.results],tabs=[...$('nav').children];
let en=navigator.language.toLowerCase().startsWith('en'),mode=0;
const t=(cn,us)=>en?us:cn;
const z=n=>String(n).padStart(2,'0');
const spans=s=>z(Math.floor(s/60))+':'+z(Math.floor(s%60));
function update() {
  const list=report.results[0].shots;
  const at=list.findLastIndex(s=>s.start<=video.currentTime+.0002);
  [...$('chapters').children].forEach((btn,index)=>btn.setAttribute('aria-current',String(index===at)));
}
function refresh(){
  const m=modes[mode];
  document.documentElement.lang=en?'en':'zh-CN';$('language').textContent=t('English','中文');
  document.title='FrameTwice · '+report.product;
  $('title').textContent=report.product;
  $('info').textContent=m.width+' × '+m.height+'  ·  '+m.seconds+' s  ·  '+report.fps+' fps  ·  MP4';
  const names=[t('同步对比','Side by side'),t('横版','Landscape'),t('竖版','Portrait')];
  tabs.forEach((btn,i)=>{btn.textContent=names[i];btn.setAttribute('aria-pressed',String(mode===i));});
  $('save').textContent=!standalone&&location.protocol==='file:'?t('打开视频','Open MP4'):t('下载当前视频','Download MP4');
  link('save',m.base+'.mp4');
  $('json').textContent=t('验证记录','Checks');
  report.results.forEach((r,i)=>{link('srt'+i,r.base+'.srt');$('srt'+i).textContent=names[i+1]+' SRT';});
  $('scenes').textContent=t('跳转到镜头','Jump to a shot');
  const list=(mode?[m]:report.results);
  const n=list.flatMap(v=>v.shots.flatMap(s=>s.checks)).length;
  $('checks').textContent=t(n+' 项检查通过',n+' checks passed');
  $('note').textContent=t('同一份分镜在两个浏览器视口中分别执行。切换画幅时会保留播放进度。','The same storyboard ran in two browser viewports. Switch views to compare the same moment.');
  const ref=mode?m:(report.results.find(r=>r.lang===(en?'en':'zh'))||report.results[0]);
  $('chapters').replaceChildren();
  ref.shots.forEach((s,i)=>{
    const b=document.createElement('button'),tm=document.createElement('time'),wrap=document.createElement('div');
    const cap=document.createElement('b'),detail=document.createElement('small');
    b.className='shot';tm.textContent=spans(s.start);cap.textContent=s.caption;
    const checks=list.reduce((n,r)=>n+r.shots[i].checks.length,0);
    const tag={show:t('查看','View'),click:t('点击','Click'),select:t('选择','Select'),fill:t('输入','Fill'),download:t('下载','Download')}[s.action];
    detail.textContent=tag+' · '+t(checks+' 项检查',checks+' checks');
    wrap.append(cap,detail);b.append(tm,wrap);
    b.onclick=()=>{video.currentTime=s.start;video.play().catch(()=>{});};
    $('chapters').append(b);
  });
  update();
}
function select(next) {
  const current=video.currentTime||0, playing=!video.paused&&!video.ended;
  mode=next;refresh();$('notice').hidden=true;
  $('screen').classList.toggle('phone',mode===2);
  video.poster=media(modes[mode].base+'.png');video.src=media(modes[mode].base+'.mp4');
  video.onloadedmetadata=()=>{if(current>0 && current<video.duration)video.currentTime=current;if(playing)video.play().catch(()=>{});update();};
}
video.addEventListener('timeupdate',update);
video.addEventListener('error',()=>{$('notice').hidden=false;$('notice').textContent=t('无法打开视频。请将播放器与导出的 MP4 文件保存在同一个目录。','Keep all the MP4 files beside this player.');});
tabs.forEach((btn,i)=>btn.onclick=()=>{if(mode!==i)select(i);});
$('language').onclick=()=>{en=!en;refresh();};
select(0);
</script></body></html>`;
}
