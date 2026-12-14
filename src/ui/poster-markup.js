import { reportNames } from './schedule.js'

export const WIDTH = 720


function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char])
}

export function duration(seconds) {
  const minutes = Math.floor(seconds / 60)
  if (seconds > 0 && minutes === 0) return '< 1 分钟'
  return minutes >= 60 ? Math.floor(minutes / 60) + ' 小时 ' + minutes % 60 + ' 分钟' : minutes + ' 分钟'
}

export function rankedWorks(summary) {
  const movies = summary.movies.map(item => ({ ...item, category: '电影' }))
  const series = summary.series.map(item => ({ ...item, category: '剧集' }))
  return [...movies, ...series].sort((a, b) => b.seconds - a.seconds || b.plays - a.plays)
}

export function posterHeight(summary) {
  return 516 + Math.max(0, summary.movies.length + summary.series.length - 1) * 78
}

function artwork(source) {
  return /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(source)
    ? `<img src="${source}" alt="">` : ''
}

export function posterHTML(kind, period, summary, cover) {
  const [first, ...remaining] = rankedWorks(summary)
  const images = Array.isArray(cover) ? cover : [cover]
  const range = period.from === period.through ? period.from : period.from + ' — ' + period.through
  const list = remaining.map((row, index) => `
    <article class="row entry">
      <span class="rank">${String(index + 2).padStart(2, '0')}</span>
      ${index === 0 && artwork(images[1]) ? '<div class="still">' + artwork(images[1]) + '</div>' : ''}
      <div class="info"><strong class="item">${escapeHTML(row.title)}</strong>
      <span class="meta">${row.category}${row.plays ? ' · ' + row.plays + ' 次播放' : ''}</span></div>
      <span class="time">${escapeHTML(duration(row.seconds))}</span>
    </article>`).join('')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>
*{box-sizing:border-box}body{margin:0}
.sheet{width:720px;height:${posterHeight(summary)}px;overflow:hidden;background:#121416;color:#fcf9f1;font:20px/1.35 "PingFang SC","Noto Sans CJK SC",sans-serif;font-variant-numeric:tabular-nums}
.hero{height:342px;position:relative;isolation:isolate;background:radial-gradient(ellipse at 75% 10%,#97412e,#4a2424 45%,#121416)}
.hero>img,.hero:after{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 38%;z-index:-2}
.hero:after{content:"";background:linear-gradient(180deg,#050608ca,transparent 41%,#121416 100%),linear-gradient(90deg,#090a0d88,transparent);z-index:-1}
header,footer,.entry,.feature{display:flex;align-items:center}
header{justify-content:space-between;padding:25px 32px;gap:12px}
h1{font-size:24px;margin:0;white-space:nowrap}.owner{max-width:265px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.date{font:17px Arial;color:#f0ece5;white-space:nowrap;margin-left:auto}
.feature{position:absolute;bottom:15px;left:32px;right:32px;justify-content:space-between;gap:18px;align-items:flex-end}
.info{min-width:0;flex:1}.item,.meta{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.feature .item{font-size:43px;line-height:1.35;letter-spacing:-1px}.feature .meta{font-size:18px;color:#ffb591;font-weight:600;margin-bottom:5px}
.time{font-size:20px;font-weight:600;white-space:nowrap}.feature .time{padding-bottom:7px}
.metrics{margin:0 32px;height:108px;display:grid;grid-template-columns:1.5fr 1fr 1fr;align-items:center;border-top:1px solid #464749;border-bottom:1px solid #464749}
.metrics div+div{border-left:1px solid #38393a;padding-left:25px}
.metrics small{display:block;color:#b9bab9;font-size:17px;margin-bottom:4px}
.metrics strong{font-size:29px;font-weight:650}.metrics div:first-child strong{color:#ffad82}
.entry{margin:0 32px;height:78px;gap:18px;border-bottom:1px solid #303235}
.entry .item{font-size:22px}.entry .meta{color:#b5b6b7;font-size:16px;margin-top:3px}
.rank{font:italic 23px Georgia;color:#bbb7b2;width:28px}
.still,.still img{width:88px;height:53px;object-fit:cover;border-radius:5px}
footer{height:66px;padding:0 32px;justify-content:space-between;font-size:16px;color:#aaaeb1}
footer b{font:700 16px Arial;letter-spacing:2px;color:#eaeaea}
</style></head><body><main class="sheet">
<div class="hero">${artwork(images[0])}
<header><span class="owner">${escapeHTML(summary.userName || 'Emby')}</span><h1>${reportNames[kind]}</h1><span class="date">${escapeHTML(range)}</span></header>
<article class="row feature"><div class="info"><span class="meta">01　${first.category}${first.plays ? ' · ' + first.plays + ' 次播放' : ''}</span><strong class="item">${escapeHTML(first.title)}</strong></div><span class="time">${escapeHTML(duration(first.seconds))}</span></article>
</div>
<div class="metrics"><div><small>观影时长</small><strong>${escapeHTML(duration(summary.seconds))}</strong></div>
<div><small>播放次数</small><strong>${summary.plays} 次</strong></div><div><small>观看作品</small><strong>${summary.works ?? remaining.length + 1} 部</strong></div></div>
${list}<footer><span>按观看时长排序 · 北京时间</span><b>EMBY</b></footer></main></body></html>`
}
