import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { renderPoster } from '../src/jobs/poster.js'
import { periodFor } from '../src/ui/schedule.js'

const executable = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const directory = await mkdtemp(join(tmpdir(), 'emby-poster-check-'))
const chrome = spawn(executable, [
  '--headless', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
  '--user-data-dir=' + directory, 'about:blank',
], { stdio: 'ignore' })
const exited = once(chrome, 'exit')
exited.catch(() => {})
let socket
try {
  let port
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      port = (await readFile(join(directory, 'DevToolsActivePort'), 'utf8')).split('\n')[0]
      break
    } catch {
      await setTimeout(100)
    }
  }
  assert.ok(port, 'Chrome debugging endpoint started')
  const pages = await fetch('http://127.0.0.1:' + port + '/json/list').then(response => response.json())
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await once(socket, 'open')
  let id = 0
  const pending = new Map()
  socket.onmessage = event => {
    const reply = JSON.parse(event.data)
    const request = pending.get(reply.id)
    if (!request) return
    pending.delete(reply.id)
    if (reply.error) request.reject(new Error(reply.error.message))
    else request.resolve(reply.result)
  }
  function command({ method, params }) {
    return new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params }))
    })
  }

  const rows = Array.from({ length: 5 }, (_, index) => ({
    title: '需要裁切的电影和剧集长片名 · '.repeat(8) + index, seconds: 4800,
  }))
  const browser = {
    status: async () => ({ available: true }),
    open: async () => ({ id: 'chromium' }),
    close: async () => {},
    command,
  }
  const png = await renderPoster({ browser }, 'weekly', { from: '2026-12-07', through: '2026-12-13' }, {
    plays: 42, seconds: 14400, movies: rows, series: rows,
  }, '')
  const bytes = Buffer.from(png, 'base64')
  assert.equal(bytes.readUInt32BE(16), 720)
  assert.equal(bytes.readUInt32BE(20), 1218)
  const geometry = await command({ method: 'Runtime.evaluate', params: {
    expression: `(() => {
      const rows = [...document.querySelectorAll('.row')]
      const name = document.querySelector('.item')
      return {
        count: rows.length,
        footer: document.querySelector('footer').getBoundingClientRect().top,
        bottom: rows.at(-1).getBoundingClientRect().bottom,
        clipped: name.scrollWidth > name.clientWidth
      }
    })()`, returnByValue: true,
  } })
  const layout = geometry.result.value
  assert.equal(layout.count, 10)
  assert.ok(layout.clipped)
  assert.ok(layout.bottom <= layout.footer, JSON.stringify(layout))
  console.log('本机 Chromium 海报验证通过：720×1218，10 条排行，长片名正常裁切，页脚无重叠。')

  const html = await readFile(new URL('../src/ui/index.html', import.meta.url), 'utf8')
  await command({ method: 'Page.navigate', params: { url: 'data:text/html,<!doctype html><title>Plugin test</title>' } })
  for (let attempt = 0; attempt < 40; attempt++) {
    const { result } = await command({ method: 'Runtime.evaluate', params: { expression: 'document.title', returnByValue: true } })
    if (result.value === 'Plugin test') break
    assert.ok(attempt < 39, 'Plugin test document failed to load')
    await setTimeout(50)
  }
  const frame = await command({ method: 'Page.getFrameTree' })
  await command({ method: 'Page.setDocumentContent', params: {
    frameId: frame.frameTree.frame.id,
    html: '<iframe title="DIAN115 test"></iframe>',
  } })
  const host = `<script>window.DIAN115Plugin = {
    settings: { get: async () => ({userId:"viewer",verifiedUsers:[{id:"viewer",name:"观众"},{id:"other",name:"第二位"}]}) },
    storage: { get: async () => null },
    tasks: { run: async () => ({ status: 'succeeded', result: {
      period: { from: '2026-12-13', through: '2026-12-13' },
      summary: { plays: 1, seconds: 3600, movies: [{ title: '预览测试片名', seconds: 3600 }], series: [] }
    } }) }
  }</script>`
  const shell = html.replace('<head>', '<head>' + host)
  await command({ method: 'Runtime.evaluate', params: {
    expression: 'document.querySelector("iframe").srcdoc = ' + JSON.stringify(shell),
    returnByValue: true,
  } })
  for (let attempt = 0; attempt < 40; attempt++) {
    const { result } = await command({ method: 'Runtime.evaluate', params: {
      expression: `(() => {
        const doc = document.querySelector('iframe').contentDocument
        return doc?.querySelector('h1')?.textContent === 'Emby 观影报告'
          && doc.querySelector('[name=dailyTime]')?.value === '09:00'
          && doc.querySelector('[name=weeklyTime]')?.value === '09:00'
          && !doc.querySelector('[data-preview]')?.disabled
      })()`, returnByValue: true,
    } })
    if (result.value === true) {
      await command({ method: 'Runtime.evaluate', params: {
        expression: 'document.querySelector("iframe").contentDocument.querySelector("[data-preview]").click()',
      } })
      console.log('本机 Chromium 插件页验证通过：使用 srcdoc 注入宿主 SDK 后正常挂载，无需加载额外模块。')
      break
    }
    assert.ok(attempt < 39, 'HTML plugin page failed to mount in srcdoc')
    await setTimeout(50)
  }
  const previewResult = await command({ method: 'Runtime.evaluate', params: {
    expression: `(() => {
      const container = document.querySelector('iframe').contentDocument.querySelector('.preview')
      return !container.hidden && container.querySelector('.poster').shadowRoot.textContent.includes('预览测试片名')
    })()`, returnByValue: true,
  } })
  assert.equal(previewResult.result.value, true)
  console.log('本机 Chromium 预览验证通过：宿主没有提供浏览器 API 时，点击预览仍会显示海报。')
  const testActions = await command({ method: 'Runtime.evaluate', params: {
    expression: `(async () => {
      const win = document.querySelector('iframe').contentWindow
      const doc = win.document
      const form = doc.querySelector('form').elements
      form.botToken.value = '1:fixture'
      form.chatId.value = '-42'
      form.proxyMode.value = 'socks5'
      form.proxyMode.onchange()
      form.proxyHost.value = 'proxy.invalid'
      form.proxyPort.value = '7891'
      const calls = []
      win.DIAN115Plugin.http = { request: async request => {
        const method = request.url.split('/').pop()
        calls.push([method, request.proxy, !!request.multipart?.files[0].base64.startsWith('iVBOR')])
        const result = {getMe:{is_bot:true}, getChat:{id:-42}, sendPhoto:{photo:[{}]}}[method]
        return {status:200,data:{ok:true,result}}
      }}
      await doc.querySelector('[data-connect]').onclick()
      await doc.querySelector('[data-photo]').onclick()
      return calls
    })()`, awaitPromise: true, returnByValue: true,
  } })
  assert.deepEqual(testActions.result.value, ['getMe','getChat','sendPhoto'].map(method =>
    [method, 'socks5://proxy.invalid:7891', method === 'sendPhoto']))
  console.log('连接和图片测试按钮通过，模拟 SOCKS5 上传已验证 PNG 内容。')
  const multi = await command({ method: 'Runtime.evaluate', params: {
    expression: `(async () => {
      const win = document.querySelector('iframe').contentWindow
      const doc = win.document
      const form = doc.querySelector('form')
      const field = form.elements
      const saved = []
      win.DIAN115Plugin.settings.set = async data => saved.push(data)
      win.DIAN115Plugin.http.request = async options => ({
        status:200, data:options.url.endsWith('/Users') ? [{Id:'viewer',Name:'观众'},{Id:'other',Name:'第二位'}] : {colums:['probe'],results:[['1']]}
      })
      field.emby.value = 'https://emby.invalid'
      field.apiKey.value = 'fixture'
      await doc.querySelector('[data-probe]').onclick()
      for (const node of doc.querySelectorAll('[data-users] input')) node.checked = true
      await form.onsubmit({preventDefault(){}})
      if (!saved.length) return doc.querySelector('[data-save]').textContent
      doc.querySelector('[data-add]').click()
      field.botToken.value = '2:fixture'
      field.chatId.value = '-72'
      doc.querySelector('[data-users] input').click()
      await form.onsubmit({preventDefault(){}})
      return saved.at(-1).bots.map(bot=>bot.userIds)
    })()`, awaitPromise:true,returnByValue:true,
  } })
  assert.deepEqual(multi.result.value, [['viewer','other'],['viewer']])
  console.log('多选账号、新建 Bot、独立保存已验证。')
  for (const width of [375, 820, 1200]) {
    const check = await command({method:'Runtime.evaluate',params:{
      expression:`(() => {
        const frame = document.querySelector('iframe')
        frame.style.width = '${width}px'
        frame.style.height = '880px'
        const sheet = frame.contentDocument.querySelector('.watch-reports')
        return sheet.scrollWidth - sheet.clientWidth
      })()`,returnByValue:true,
    }})
    assert.ok(check.result.value <= 1, 'horizontal overflow at '+width+': '+check.result.value)
  }
  const cached = {
    emby: 'http://emby.invalid', userId: 'viewer', recordingZone: 'Asia/Shanghai',
    report: {
      period: periodFor('weekly', Date.now()),
      summary: { plays: 1, seconds: 3600, movies: [{ title: '刷新后保留的海报', seconds: 3600 }], series: [] },
    },
  }
  const refreshed = html.replace('<head>', '<head><script>window.DIAN115Plugin = {' +
    'settings:{get:async()=>({emby:"http://emby.invalid",userId:"viewer",verifiedUsers:[{id:"viewer",name:"观众"}]})},' +
    'storage:{get:async key=>key==="last-preview"?{kind:"weekly",botId:"legacy",userId:"viewer"}:key==="preview:legacy:viewer:weekly"?' +
    JSON.stringify(cached) + ':null}}</script>')
  await command({ method: 'Runtime.evaluate', params: {
    expression: 'document.querySelector("iframe").srcdoc = ' + JSON.stringify(refreshed),
  } })
  for (let attempt = 0; attempt < 40; attempt++) {
    const { result } = await command({ method: 'Runtime.evaluate', params: {
      expression: `(() => {
        const doc = document.querySelector('iframe').contentDocument
        const container = doc?.querySelector('.preview')
        return container && !container.hidden && doc.querySelector('[name=kind]').value === 'weekly'
          && container.querySelector('.poster').shadowRoot.textContent.includes('刷新后保留的海报')
      })()`, returnByValue: true,
    } })
    if (result.value === true) {
      console.log('本机 Chromium 刷新验证通过：自动恢复同一账号和统计周期的周报海报。')
      break
    }
    assert.ok(attempt < 39, 'Cached weekly preview failed to restore')
    await setTimeout(50)
  }

} finally {
  socket?.close()
  chrome.kill()
  await exited.catch(() => {})
  await rm(directory, { recursive: true, force: true })
}
