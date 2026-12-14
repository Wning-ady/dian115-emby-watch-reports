import { officialAPI, telegramOptions, testConnection, sendPhoto } from './telegram.js'
import { posterHeight, WIDTH, posterHTML } from './poster-markup.js'
import { probe } from './emby-client.js'
import { baseURL, nextReport, periodFor, reportNames, profiles, newBot, previewKey, validTime } from './schedule.js'

const style = `
.watch-reports{height:100%;overflow:auto;overscroll-behavior:contain;padding:20px clamp(14px,4vw,36px) calc(28px + env(safe-area-inset-bottom,0px));color:var(--app-text,#29232c);background:var(--app-bg,#f9f6f3);font:15px/1.5 system-ui,sans-serif}
.watch-reports *{box-sizing:border-box}.watch-reports [hidden]{display:none!important}
.watch-reports .layout{max-width:920px;margin:auto}.watch-reports nav,.watch-reports .actions{display:flex;gap:8px;flex-wrap:wrap}
.watch-reports h1{font-size:clamp(25px,5vw,38px);line-height:1.2;margin:20px 0 14px}.watch-reports h2{font-size:19px;margin:0 0 14px}
.watch-reports .card{margin-top:14px;padding:clamp(14px,3vw,24px);border:1px solid var(--app-border,#dfd6d1);border-radius:14px;background:var(--app-surface,#fff)}
.watch-reports label:not(.toggle){display:grid;gap:4px;margin-bottom:10px}.watch-reports .toggle{display:flex;align-items:center;gap:8px;min-height:44px}
.watch-reports input:not([type=checkbox]),.watch-reports button,.watch-reports select{font:inherit;min-height:44px;border:1px solid var(--app-border,#c9bdba);border-radius:8px;padding:7px 10px;color:inherit;background:var(--app-surface,#fff);min-width:0}
.watch-reports button{cursor:pointer}.watch-reports button:disabled{opacity:.55;cursor:wait}.watch-reports .primary{color:white;background:#6b3d61;border-color:#6b3d61}
.watch-reports :focus-visible{outline:2px solid var(--app-accent,#885a7f);outline-offset:2px}
.watch-reports .schedules{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:16px}
.watch-reports fieldset{border:1px solid var(--app-border,#dfd6d1);border-radius:10px;min-width:0;margin:0;padding:12px}
.watch-reports legend{font-weight:650}.watch-reports output,.watch-reports .hint{color:var(--app-text-secondary,#675b69)}
.watch-reports .preview{position:relative;width:min(100%,580px);margin:15px auto 0;border-radius:10px;overflow:hidden}
.watch-reports .preview .poster{display:block;border:0;width:720px;transform-origin:0 0}
.watch-reports .status{overflow-wrap:anywhere;min-height:1.5em;margin:10px 0 0}.watch-reports [data-menu]{display:none}
@media(max-width:768px),(max-height:500px) and (hover:none) and (pointer:coarse){.watch-reports [data-menu]:not([hidden]){display:inline-block}}

.watch-reports{--line:var(--app-border,#d9dcd9);--muted:var(--app-text-secondary,#626b68);font-size:14px;background:var(--app-bg,#f4f5f2)}
.watch-reports .layout{max-width:1160px}.watch-reports h1{font-size:25px;margin:14px 0 22px}
.watch-reports .workspace{display:grid;grid-template-columns:minmax(310px, .9fr) minmax(340px,1.1fr);gap:22px;align-items:start}
.watch-reports .card{margin:0;border-radius:12px;padding:20px;min-width:0}
.watch-reports .toolbar,.watch-reports .bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.watch-reports .bar{justify-content:space-between}.watch-reports .toolbar{margin-bottom:18px}
.watch-reports .toolbar select{flex:1;font-weight:600}.watch-reports button.primary{background:#12624f;border-color:#12624f;color:white}
.watch-reports button:hover{filter:brightness(.94)}.watch-reports label{font-weight:500}
.watch-reports input,.watch-reports select{width:100%;font-weight:400;accent-color:#197660}
.watch-reports input[type=checkbox]{width:18px;height:18px;flex:none}
.watch-reports details{border-top:1px solid var(--line);padding:13px 0}
.watch-reports summary{font-weight:600;cursor:pointer;font-size:16px;line-height:32px}
.watch-reports details[open] summary{margin-bottom:12px}
.watch-reports .accounts{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:7px;padding-bottom:12px}
.watch-reports .accounts label{border:1px solid var(--line);border-radius:8px;padding:6px 9px;overflow-wrap:anywhere}
.watch-reports .accounts label:has(:checked){background:color-mix(in srgb,#218568 10%,transparent);border-color:#398974}
.watch-reports .hint,.watch-reports output{font-size:13px;color:var(--muted);overflow-wrap:anywhere}
.watch-reports .status{white-space:pre-line}.watch-reports .status:empty{display:none}
.watch-reports .preview{width:100%;border-radius:9px}
.watch-reports .pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.watch-reports .pair label,.watch-reports .schedules fieldset{min-width:0}
.watch-reports .empty{margin:18px 0 0;padding:46px 14px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:9px}
.watch-reports .empty:has(+.preview:not([hidden])){display:none}
.watch-reports .report{position:sticky;top:0}
.watch-reports .actions button{flex:auto}.watch-reports .save{width:100%}
@media(max-width:820px){.watch-reports .workspace{grid-template-columns:minmax(0,1fr)}.watch-reports .report{position:static;grid-row:1}.watch-reports .card{padding:15px}.watch-reports .schedules{grid-template-columns:1fr}}

`

export function mount(element, ctx) {
  element.innerHTML = `<main class="watch-reports"><style>${style}</style><div class="layout">
    <nav><button type="button" data-menu hidden>主菜单</button><button type="button" data-close hidden>返回插件中心</button></nav>
    <div class="bar"><h1>Emby 观影报告</h1><button data-add type="button">＋ 新建 Bot</button></div>
    <div class="toolbar"><select aria-label="当前 Bot" data-bots></select><span class="hint" data-count></span></div>
    <div class="workspace">
    <form class="card" autocomplete="off" aria-labelledby="watch-settings-title"><h2 id="watch-settings-title">Bot 设置</h2>
      <label>Bot 名称<input name="botName" maxlength="40" required></label>
      <details data-emby><summary>Emby 连接 · 所有 Bot 共用</summary>
      <label>Emby 地址<input name="emby" type="url" placeholder="http://emby:8096" required></label>
      <label>Emby API Key<input name="apiKey" type="password" autocomplete="new-password" placeholder="留空保留已保存的 Key"></label>
      <label>Playback Reporting 记录时区<input name="recordingZone" placeholder="Asia/Shanghai" required></label>

      <button type="button" data-probe>测试 Emby 并读取用户</button>
      <p class="status" data-settings-status role="status"></p>
      </details>
      <details open><summary>观影账号</summary><div class="accounts" data-users></div></details>
      <details data-bot-settings><summary>Telegram 与代理</summary>
      <label>Bot Token<input name="botToken" type="password" autocomplete="new-password" placeholder="填写机器人 Token"></label>
      <label>接收会话 Chat ID<input name="chatId" type="text" placeholder="用户或群组数字 ID"></label>
      <label>代理模式<select name="proxyMode"><option value="system">跟随宿主</option><option value="http">HTTP</option><option value="socks5">SOCKS5</option><option value="direct">直连</option></select></label>
      <div data-proxy hidden>
        <label>代理主机<input name="proxyHost" placeholder="Mihomo 的 IP 或主机名"></label>
        <label>代理端口<input name="proxyPort" type="number" min="1" max="65535"></label>
      </div>
      <label>Telegram API 根地址（可选）<input name="telegramApi" type="url" placeholder="https://api.telegram.org"></label>
      <p class="hint">自定义 API 会收到 Bot Token 和海报，请仅填写可信地址。直传使用插件自己的排期。</p>
      <div class="actions"><button type="button" data-connect>测试连接</button><button type="button" data-photo>测试图片发送</button></div>
      <p class="status" data-telegram role="status"></p>
      </details><details open><summary>自动推送</summary><p class="hint">推送时间使用北京时间。日报与周报可分别开启。</p>
      <div class="schedules">
        <fieldset><legend>日报</legend><label class="toggle"><input name="dailyEnabled" type="checkbox">开启日报</label>
          <label>每天推送时间<input name="dailyTime" type="time" required></label><output data-daily></output><div class="hint" data-last-daily></div></fieldset>
        <fieldset><legend>周报</legend><label class="toggle"><input name="weeklyEnabled" type="checkbox">开启周报</label>
          <label>推送日期<select name="weeklyDay"><option value="1">周一</option><option value="2">周二</option><option value="3">周三</option><option value="4">周四</option><option value="5">周五</option><option value="6">周六</option><option value="0">周日</option></select></label>
          <label>推送时间<input name="weeklyTime" type="time" required></label><output data-weekly></output><div class="hint" data-last-weekly></div></fieldset>
      </div>
      </details><button type="submit" class="primary save">保存当前 Bot</button><p class="status" data-save role="status"></p>
    </form>
    <section class="card report" aria-labelledby="watch-preview-title"><h2 id="watch-preview-title">海报预览</h2>
      <div class="pair"><label>预览账号<select data-account></select></label><label>报告类型<select name="kind"><option value="daily">日报 · 昨天</option><option value="weekly">周报 · 上一自然周</option></select></label></div>
      <div class="actions"><button type="button" data-preview>生成预览</button><button type="button" class="primary" data-send>发送当前账号</button><button type="button" data-all>发送全部已选</button></div>
      <p class="status" data-report-status role="status"></p><div class="actions" data-review hidden><button type="button" data-received>已收到</button><button type="button" data-retry>确认未收到，重试</button></div><div class="empty">选择账号和周期后生成海报</div><div class="preview" hidden><div class="poster" aria-label="Emby 观影报告海报"></div></div>
    </section>
    </div></div></main>`
  const find = selector => element.querySelector(selector)
  const form = find('form')
  const field = name => form.elements.namedItem(name)
  const connectionStatus = find('[data-settings-status]')
  const reportStatus = find('[data-report-status]')
  const reviewActions = find('[data-review]')
  let reviewTicket = null

  function showDelivery(result) {
    reviewTicket = ['unknown', 'image-unconfirmed'].includes(result?.status) ? result.ticket : null
    reviewActions.hidden = !reviewTicket
    find('[data-received]').textContent = '已收到海报'
    find('[data-retry]').textContent = result?.status === 'image-unconfirmed' ? '只收到文字，补发海报' : '确认未收到，重试'
    status(reportStatus, result?.message || '本次任务没有返回投递结果')
  }
  const preview = find('.preview')
  const frame = preview.querySelector('.poster')
  const posterRoot = frame.attachShadow({ mode: 'open' })
  const resize = new ResizeObserver(() => {
    if (!preview.hidden) frame.style.transform = 'scale(' + preview.clientWidth / WIDTH + ')'
  })
  resize.observe(preview)

  const kind = find('[name=kind]')
  let disposed = false
  let saved
  let tested

  for (const [selector, method] of [['[data-menu]', 'openSidebar'], ['[data-close]', 'close']]) {
    const button = find(selector)
    if (typeof ctx.navigation?.[method] === 'function') {
      button.hidden = false
      button.onclick = () => ctx.navigation[method]()
    }
  }

  function status(target, message) {
    if (!disposed) target.textContent = message
  }

  const bots = find('[data-bots]')
  const account = find('[data-account]')
  const add = find('[data-add]')
  let data
  let dirty = false
  let generation = 0
  function selectedIds() {
    return Array.from(find('[data-users]').querySelectorAll('input:checked'), node => node.value)
  }

  function users(list, selected) {
    const group = find('[data-users]')
    group.replaceChildren()
    for (const user of list) {
      const label = document.createElement('label')
      label.className = 'toggle'
      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.checked = selected.includes(user.id)
      checkbox.value = user.id
      label.append(checkbox, document.createTextNode(user.name))
      group.append(label)
    }
    if (!list.length) group.textContent = '请先测试 Emby 连接并读取账号'
    updateCount()
  }

  function updateCount() {
    find('[data-count]').textContent = '已选 ' + selectedIds().length + ' 个账号'
  }

  function clearPreview() {
    generation++
    preview.hidden = true
    posterRoot.replaceChildren()
    reviewActions.hidden = true
    reviewTicket = null
    status(reportStatus, '')
  }

  function activate(bot, preferred) {
    clearPreview()
    tested = null
    saved = { ...data, ...bot }
    dirty = false
    const options = data.bots.some(item => item.id === bot.id) ? data.bots : [...data.bots, bot]
    bots.replaceChildren(...options.map(item => new Option(item.name, item.id)))
    bots.value = bot.id
    field('botName').value = bot.name
    for (const name of ['emby', 'proxyMode', 'proxyHost', 'proxyPort', 'telegramApi', 'recordingZone', 'dailyTime', 'weeklyTime', 'weeklyDay', 'chatId']) field(name).value = saved[name] || (name === 'weeklyDay' ? '0' : '')
    for (const name of ['dailyEnabled', 'weeklyEnabled']) field(name).checked = saved[name]
    field('apiKey').value = ''
    field('botToken').value = ''
    field('botToken').placeholder = saved.botToken ? '已保存，留空保留' : '填写机器人 Token'
    find('[data-emby]').open = !data.verifiedUsers.length
    find('[data-bot-settings]').open = !bot.botToken
    users(data.verifiedUsers, bot.userIds)
    const choices = data.verifiedUsers.filter(user => bot.userIds.includes(user.id))
    account.replaceChildren(...choices.map(user => new Option(user.name, user.id)))
    if (choices.some(user => user.id === preferred)) account.value = preferred
    if (!choices.length) account.add(new Option('请先勾选并保存', ''))
    for (const target of [telegramStatus, connectionStatus, find('[data-save]')]) status(target, '')
    displayProxy()
    repaint()
    refreshReport()
  }

  form.oninput = () => {
    dirty = true
    updateCount()
    status(find('[data-save]'), '有未保存的修改')
  }
  function canSwitch() {
    return !dirty || window.confirm('放弃当前未保存的修改？')
  }
  bots.onchange = () => {
    if (!canSwitch()) { bots.value = saved.id; return }
    activate(data.bots.find(bot => bot.id === bots.value))
  }
  add.onclick = () => {
    if (!canSwitch()) return
    const id = Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-')
    activate(newBot(id, 'Bot ' + (data.bots.length + 1)))
    dirty = true
    field('botName').select()
  }

  function connection() {
    const emby = baseURL(field('emby').value)
    const entered = field('apiKey').value.trim()
    if (saved.emby && emby !== saved.emby && !entered) throw new Error('更换 Emby 地址时请重新输入 API Key')
    return { emby, apiKey: entered || saved.apiKey }
  }

  function sameConnection(a, b) {
    return a?.emby === b?.emby && a?.apiKey === b?.apiKey
  }

  function repaint() {
    for (const mode of ['daily', 'weekly']) {
      const next = nextReport(saved, mode, Date.now())
      find('[data-' + mode + ']').textContent = next === '已关闭' ? next : '下次推送 ' + next
    }
  }

  async function showLastDeliveries() {
    await Promise.all(['daily', 'weekly'].map(async mode => {
      const version = generation
      const target = find('[data-last-' + mode + ']')
      target.textContent = ''
      if (!account.value) return
      const last = await ctx.storage.get(['latest', saved.id, account.value, mode].join(':'))
      if (version !== generation) return
      if (!disposed && last?.message) {
        const time = new Date(last.at + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
        find('[data-last-' + mode + ']').textContent = '最近一次 ' + time + ' · ' + last.message
      }
    }))
  }

  async function perform(button, target, action) {
    if (button.disabled) return
    const locked = [button, bots, add, account, kind, ...element.querySelectorAll('form input, form select, form button, .report button')]
    const enabled = [...new Set(locked)].filter(control => !control.disabled)
    enabled.forEach(control => { control.disabled = true })
    try {
      await action()
    } catch (error) {
      status(target, error.message || '操作失败')
    } finally {
      if (!disposed) {
        enabled.forEach(control => { control.disabled = false })
        displayProxy()
      }
    }
  }

  const telegramStatus = find('[data-telegram]')
  function displayProxy() {
    const enabled = ['http', 'socks5'].includes(field('proxyMode').value)
    find('[data-proxy]').hidden = !enabled
    field('proxyPort').disabled = !enabled
  }
  field('proxyMode').onchange = displayProxy

  function telegramForm() {
    const values = { transport: 'direct' }
    for (const name of ['chatId', 'proxyMode', 'proxyHost', 'proxyPort', 'telegramApi']) {
      values[name] = field(name).value.trim()
    }
    const entered = field('botToken').value.trim()
    const api = values.telegramApi || officialAPI
    if (!entered && api !== (saved.telegramApi || officialAPI) && saved.botToken) {
      throw new Error('更换 API 地址时请重新填写 Bot Token')
    }
    values.botToken = entered || saved.botToken || ''
    return values
  }

  const connect = find('[data-connect]')
  connect.onclick = () => perform(connect, telegramStatus, async () => {
    status(telegramStatus, '正在验证机器人和会话…')
    status(telegramStatus, await testConnection(ctx, telegramForm()))
  })
  const photo = find('[data-photo]')
  photo.onclick = () => perform(photo, telegramStatus, async () => {
    const config = telegramForm()
    telegramOptions(config)
    const canvas = document.createElement('canvas')
    canvas.width = 720
    canvas.height = 360
    const painter = canvas.getContext('2d')
    painter.fillStyle = '#171317'
    painter.fillRect(0, 0, 720, 360)
    painter.fillStyle = '#ff6559'
    painter.font = 'bold 36px sans-serif'
    painter.fillText('EMBY', 48, 85)
    painter.fillStyle = '#fff'
    painter.font = 'bold 46px sans-serif'
    painter.fillText('观影报告 · 图片发送测试', 48, 195)
    painter.font = '24px sans-serif'
    painter.fillText('Telegram Bot', 48, 278)
    status(telegramStatus, '正在上传测试图片…')
    await sendPhoto(ctx, config, canvas.toDataURL('image/png').split(',')[1], 'Emby 观影报告 · 图片发送测试')
    status(telegramStatus, 'Telegram 已确认收到测试图片，请保存设置')
  })

  const probeButton = find('[data-probe]')
  probeButton.onclick = () => perform(probeButton, connectionStatus, async () => {
    const current = connection()
    status(connectionStatus, '正在检查 Emby 和 Playback Reporting…')
    const list = await probe(ctx, current)
    if (disposed) return
    tested = { ...current, users: list }
    users(list, current.emby === saved.emby ? selectedIds() : [])
    dirty = true
    status(connectionStatus, list.length ? '连接成功，请选择要统计的账号' : '连接成功，但没有可选择的 Emby 用户')
  })

  form.onsubmit = event => {
    event.preventDefault()
    return perform(form.querySelector('[type=submit]'), find('[data-save]'), async () => {
      const current = connection()
      const userIds = selectedIds()
      const name = field('botName').value.trim()
      if (!name) throw new Error('请填写 Bot 名称')
      const dailyEnabled = field('dailyEnabled').checked
      const weeklyEnabled = field('weeklyEnabled').checked
      const dailyTime = field('dailyTime').value
      const weeklyTime = field('weeklyTime').value
      const weeklyDay = Number(field('weeklyDay').value)
      const telegram = telegramForm()
      if (dailyEnabled || weeklyEnabled || telegram.botToken || telegram.chatId) telegramOptions(telegram)
      const recordingZone = field('recordingZone').value.trim()
      new Intl.DateTimeFormat('zh-CN', { timeZone: recordingZone })
      if (!current.apiKey || !userIds.length) throw new Error('请测试连接并勾选 Emby 账号')
      const verified = sameConnection(tested, current) ? tested.users : saved.verifiedUsers
      if ((!sameConnection(tested, current) && !sameConnection(saved, current)) || !userIds.every(id => verified?.some(user => user.id === id))) {
        throw new Error('请先用当前连接测试 Emby 并读取用户')
      }
      if (!validTime(dailyTime) || !validTime(weeklyTime)) throw new Error('请填写有效的日报和周报时间')
      if (dailyEnabled || weeklyEnabled) {
        if (!(await ctx.browser.status()).available) throw new Error('请先安装 DIAN115 共享浏览器运行包')
      }
      const bot = { ...telegram, id: saved.id, name, userIds, dailyEnabled, weeklyEnabled, dailyTime, weeklyTime, weeklyDay }
      const others = data.bots.filter(item => item.id !== bot.id)
      if (others.some(item => item.name === name)) throw new Error('请使用不同的 Bot 名称')
      if (bot.botToken && others.some(item => item.botToken === bot.botToken && item.chatId === bot.chatId)) throw new Error('该机器人和会话已经配置，请在已有 Bot 中添加账号')
      const changedServer = data.emby && data.emby !== current.emby
      if (changedServer && others.some(item => item.userIds.length)) throw new Error('多个 Bot 共用 Emby，切换服务器前请先核对所有账号绑定')
      const updated = data.bots
        .filter(item => item.id === bot.id || item.botToken || item.userIds.length)
        .map(item => item.id === bot.id ? bot : item)
      if (!updated.some(item => item.id === bot.id)) updated.push(bot)
      const next = { ...current, recordingZone, verifiedUsers: verified, bots: updated }
      await ctx.settings.set(next)
      if (disposed) return
      data = next
      activate(bot, account.value)
      status(find('[data-save]'), '已保存 ' + name + ' · ' + userIds.length + ' 个账号')
    })
  }

  async function task(job, selection, review, all = false) {
    if (dirty) throw new Error('请先保存当前 Bot')
    if (!account.value) throw new Error('请先选择账号并保存')
    const key = job + ':' + Date.now() + ':' + Math.random().toString(36).slice(2)
    let run = await ctx.tasks.run(job, key, { kind: selection, botId: saved.id, ...(all ? {} : { userId: account.value }), ...(review ? { review } : {}) })
    const deadline = Date.now() + 1810000
    while (!disposed && (run.status === 'queued' || run.status === 'running') && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 900))
      if (!disposed) run = await ctx.tasks.get(run.id)
    }
    if (disposed) return
    if (run.status === 'attention_required') throw new Error('任务中断待核对，请先查看 Telegram 和任务记录')
    if (run.status !== 'succeeded') throw new Error(run.error || run.message || '任务尚未完成，请稍后查看任务结果')
    return run.result
  }

  function displayPreview(selection, report) {
    const { period, summary, cover } = report
    const range = period.from === period.through ? period.from : period.from + ' 至 ' + period.through
    if (!summary.plays) {
      preview.hidden = true
      status(reportStatus, range + ' · 本期没有播放记录')
      return
    }
    const markup = posterHTML(selection, period, summary, cover)
    const parsed = new DOMParser().parseFromString(markup, 'text/html')
    const style = parsed.querySelector('style')
    const height = posterHeight(summary)
    preview.style.aspectRatio = WIDTH + ' / ' + height
    frame.style.height = height + 'px'
    posterRoot.replaceChildren(style, parsed.querySelector('.sheet'))
    preview.hidden = false
    frame.style.transform = 'scale(' + preview.clientWidth / WIDTH + ')'
    status(reportStatus, range)
  }

  async function restorePreview(selection) {
    const version = generation
    if (!account.value) return
    const cached = await ctx.storage.get(previewKey(saved.id, account.value, selection))
    if (disposed || version !== generation || !cached?.report?.period || !preview.hidden) return
    if (cached.emby !== saved.emby || cached.userId !== account.value ||
        cached.recordingZone !== saved.recordingZone ||
        cached.report.period.from !== periodFor(selection, Date.now()).from) return
    displayPreview(selection, cached.report)
  }

  function refreshReport() {
    clearPreview()
    restorePreview(kind.value).catch(() => {})
    showLastDeliveries().catch(() => {})
  }

  const previewButton = find('[data-preview]')
  previewButton.onclick = () => perform(previewButton, reportStatus, async () => {
    preview.hidden = true
    reviewActions.hidden = true
    const selection = kind.value
    status(reportStatus, '正在生成' + reportNames[selection] + '…')
    const result = await task('preview', selection)
    if (!disposed && kind.value === selection) displayPreview(selection, result)
  })
  async function sendReport(button, action) {
    return perform(button, reportStatus, async () => {
      const selection = kind.value
      const ticket = reviewTicket
      if (action && !ticket) return
      if (action === 'retry' && !window.confirm('确认已检查 Telegram，且未收到本期海报？')) return
      reviewActions.hidden = true
      status(reportStatus, action === 'received' ? '正在确认投递结果…' : '正在生成并发送' + reportNames[selection] + '…')
      if (dirty) throw new Error('请先保存当前 Bot')
      const current = telegramForm()
      if (action !== 'received' && (saved.transport === 'host' || Object.keys(current).some(name =>
        name !== 'transport' && current[name] !== (saved[name] || '')))) {
        throw new Error('请先保存 Telegram Bot 和代理设置')
      }
      if (action !== 'received') telegramOptions(saved)
      if (action !== 'received') {
        const report = await task('preview', selection)
        if (disposed || kind.value !== selection) return
        displayPreview(selection, report)
        if (!report.summary.plays) return
        status(reportStatus, '正在发送到 Telegram…')
      }
      const result = await task('delivery', selection, action ? { action, ticket } : null)
      if (!disposed && kind.value === selection) {
        showDelivery(result[0])
        await showLastDeliveries().catch(() => {})
      }
    })
  }

  const sendButton = find('[data-send]')
  const received = find('[data-received]')
  const retry = find('[data-retry]')
  sendButton.onclick = () => sendReport(sendButton)
  received.onclick = () => sendReport(received, 'received')
  retry.onclick = () => sendReport(retry, 'retry')
  kind.onchange = refreshReport
  account.onchange = refreshReport
  const all = find('[data-all]')
  all.onclick = () => perform(all, reportStatus, async () => {
    if (dirty) throw new Error('请先保存当前 Bot')
    if (!saved.userIds.length) throw new Error('请先勾选账号并保存')
    if (!window.confirm('通过 ' + saved.name + ' 分别推送 ' + saved.userIds.length + ' 个账号的' + reportNames[kind.value] + '？')) return
    status(reportStatus, '正在按账号分别发送…')
    const rows = await task('delivery', kind.value, null, true)
    if (!disposed) {
      status(reportStatus, rows.map(row => row.name + ' · ' + row.message).join('\n'))
      await showLastDeliveries()
    }
  })

  const controls = [...element.querySelectorAll('form input,form select,form button,[data-preview],[data-send],[data-add],[data-bots],[data-all]')]
  controls.forEach(control => { control.disabled = true })
  Promise.all([ctx.settings.get(), ctx.storage.get('last-preview').catch(() => null)]).then(([value, last]) => {
    if (disposed) return
    data = profiles(value)
    controls.forEach(control => { control.disabled = false })
    if (last?.kind === 'weekly') kind.value = 'weekly'
    activate(data.bots.find(bot => bot.id === last?.botId) || data.bots[0], last?.userId)
  }).catch(() => status(reportStatus, '无法读取插件设置，请重新打开页面'))
  const timer = setInterval(() => {
    if (!saved) return
    repaint()
    showLastDeliveries().catch(() => {})
  }, 30000)
  return () => {
    disposed = true
    resize.disconnect()
    clearInterval(timer)
    element.replaceChildren()
  }
}
