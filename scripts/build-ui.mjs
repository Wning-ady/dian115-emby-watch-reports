import { readFile, writeFile } from 'node:fs/promises'

const directory = new URL('../src/ui/', import.meta.url)
const modules = ['schedule.js', 'telegram.js', 'emby-client.js', 'poster-markup.js', 'page.js']
const sources = await Promise.all(modules.map(async file => {
  const js = await readFile(new URL(file, directory), 'utf8')
  const inline = js
    .replace(/^import \{[^\n]+\} from ['"]\.\/[\w-]+\.js['"]\n/gm, '')
    .replace(/^export (?=(?:async )?function |const )/gm, '')
  if (/^\s*(?:import|export)\s|\bimport\s*\(|<\/script/i.test(inline)) {
    throw new Error('Cannot embed ' + file)
  }
  return inline
}))
const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Emby 观影报告</title>
<style>html,body,#app{height:100%;margin:0}body{overflow:hidden}</style>
</head>
<body>
<div id="app"></div>
<script>
(() => {
'use strict';
${sources.join('\n')}
let cleanup
function start() {
  if (cleanup || !window.DIAN115Plugin) return
  cleanup = mount(document.getElementById('app'), window.DIAN115Plugin)
}
window.addEventListener('dian115:ready', start)
document.addEventListener('dian115:ready', start)
window.addEventListener('pagehide', event => { if (!event.persisted) cleanup?.() })
start()
})()
</script>
</body>
</html>
`
await writeFile(new URL('index.html', directory), html)
