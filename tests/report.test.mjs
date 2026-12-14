import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { dueReports, nextReport, periodFor, settings } from '../src/ui/schedule.js'
import { readReport } from '../src/jobs/emby.js'
import { posterHTML } from '../src/ui/poster-markup.js'
import { deliver } from '../src/jobs/send.js'
import { run } from '../src/jobs/delivery.js'
import { testConnection, telegramOptions, sendPhoto } from '../src/ui/telegram.js'

const monday = Date.parse('2027-01-04T09:00:00+08:00')
const daily = { dailyEnabled: true }
const weekly = { weeklyEnabled: true }
const config = settings({ emby: 'http://emby.invalid', apiKey: 'fixture', userId: 'viewer', botToken: '1:fixture', chatId: '-42' })

test('日报、周报可独立开关和调整时间，同分钟可以都到期', () => {
  assert.deepEqual(dueReports(settings(), monday), [])
  assert.deepEqual(dueReports(settings(daily), monday), ['daily'])
  assert.deepEqual(dueReports(settings(weekly), monday), ['weekly'])
  assert.deepEqual(dueReports(settings({ ...daily, ...weekly }), monday), ['daily', 'weekly'])
  const changed = settings({ ...daily, ...weekly, dailyTime: '10:45', weeklyDay: 3, weeklyTime: '22:10' })
  assert.deepEqual(dueReports(changed, monday), [])
  assert.deepEqual(dueReports(changed, Date.parse('2027-01-04T10:45:00+08:00')), ['daily'])
  const wednesday = Date.parse('2027-01-06T22:10:00+08:00')
  assert.deepEqual(dueReports(changed, wednesday), ['weekly'])
  assert.deepEqual(periodFor('weekly', wednesday), periodFor('weekly', monday))
  assert.equal(nextReport(changed, 'weekly', monday), '2027-01-06 22:10')
  assert.equal(nextReport(changed, 'daily', monday), '2027-01-04 10:45')
})

test('北京时间的零点、新年及自然周边界', () => {
  const midnight = Date.parse('2026-12-31T16:00:00Z')
  assert.equal(periodFor('daily', midnight - 1).from, '2026-12-30')
  assert.equal(periodFor('daily', midnight).from, '2026-12-31')
  assert.equal(periodFor('daily', midnight).end, midnight)
  const week = periodFor('weekly', monday)
  assert.equal(week.from, '2026-12-28')
  assert.equal(week.through, '2027-01-03')
  assert.equal(new Date(week.end).toISOString(), '2027-01-03T16:00:00.000Z')
})

test('运行真实 SQLite 查询以验证账号、时区、半开区间、暂停与剧集聚合', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE PlaybackActivity (DateCreated TEXT, UserId TEXT, ItemId TEXT, ItemType TEXT, ItemName TEXT, PlayDuration INT, PauseDuration INT)')
  const insert = db.prepare('INSERT INTO PlaybackActivity VALUES (?, ?, ?, ?, ?, ?, ?)')
  insert.run('2027-01-03 00:00:00', 'viewer', 'm1', 'Movie', '深夜电影', 600, 100)
  insert.run('2027-01-02 16:00:00Z', 'viewer', 'm1', 'Movie', '深夜电影', 60, 90)
  insert.run('2027-01-03 15:59:59.867Z', 'viewer', 'e1', 'Episode', '剧集第一集', 500, 50)
  insert.run('2027-01-03 23:59:59+08:00', 'viewer', 'e2', 'Episode', '剧集第二集', 400, 70)
  insert.run('2027-01-03 11:00:00', 'viewer', 'lost', 'Episode', '历史条目', 120, 20)
  insert.run('2027-01-03 16:00:00Z', 'viewer', 'm2', 'Movie', '下一期', 999, 0)
  insert.run('2027-01-03 10:00:00', 'other', 'm1', 'Movie', '其他账户', 999, 0)
  insert.run('2027-01-02 15:59:59Z', 'viewer', 'm1', 'Movie', '上一期', 999, 0)
  const context = { http: { request: async options => {
    if (options.url.includes('submit_custom_query')) {
      assert.equal(options.headers['X-Emby-Token'], config.apiKey)
      assert.ok(!options.url.includes(config.apiKey))
      const statement = db.prepare(options.json.CustomQueryString)
      const results = statement.all().map(Object.values)
      return { status: 200, data: { colums: statement.columns().map(column => column.name), results } }
    }
    return { status: 200, data: { Items: [
      { Id: 'e1', SeriesId: 's1', SeriesName: '整部剧' },
      { Id: 'e2', SeriesId: 's1', SeriesName: '整部剧' },
    ] } }
  } } }
  try {
    const report = await readReport(context, config, periodFor('daily', monday))
    assert.equal(report.plays, 5)
    assert.equal(report.seconds, 1380)
    assert.deepEqual(report.movies.map(movie => [movie.title, movie.plays, movie.seconds]), [['深夜电影', 2, 500]])
    assert.deepEqual(report.series.map(series => [series.title, series.seconds]), [['整部剧', 780], ['历史条目', 100]])
    assert.equal((await readReport(context, config, periodFor('daily', monday + 2 * 86400000))).plays, 0)
    await assert.rejects(readReport(context, { ...config, userId: "viewer'" }, periodFor('daily', monday)), /选择 Emby 用户/)
  } finally {
    db.close()
  }
})

function host() {
  const values = new Map()
  const events = []
  return {
    values, events,
    storage: {
      get: async key => values.get(key),
      set: async (key, value, expected) => {
        if (expected === 0 && values.has(key)) throw new Error('conflict')
        values.set(key, value)
      },
    },
    http: { request: async request => {
      events.push(request)
      return { status: 200, data: { ok: true, result: { photo: [{ width: 720 }] } } }
    } },
  }
}

const generate = async () => ({ png: 'fixture-png', summary: { plays: 2, seconds: 100 } })

test('同一周期手动与定时共用去重，日报和周报分别上传', async () => {
  const ctx = host()
  for (const kind of ['daily', 'weekly']) {
    assert.equal((await deliver(ctx, config, kind, monday, generate)).status, 'sent')
    assert.equal((await deliver(ctx, config, kind, monday, generate)).status, 'duplicate')
  }
  assert.equal(ctx.events.length, 2)
})

test('连接测试和 PNG 上传共用 API 根地址与四种代理策略', async () => {
  for (const [mode, expected] of [['system', undefined], ['direct', 'direct'], ['http', 'http://proxy:7891'], ['socks5', 'socks5://proxy:7891']]) {
    const options = { ...config, telegramApi: 'https://gateway.invalid/bot-api/', proxyMode: mode, proxyHost: 'proxy', proxyPort: '7891' }
    const calls = []
    const ctx = { http: { request: async request => {
      calls.push(request)
      const method = request.url.split('/').pop()
      const result = { getMe: {is_bot:true}, getChat: {id:-42}, sendPhoto: {photo:[{}]} }[method]
      return { status: 200, data: { ok:true, result } }
    } } }
    await testConnection(ctx, options)
    await sendPhoto(ctx, options, 'mock', 'test')
    assert.equal(calls.length, 3)
    for (const request of calls) {
      assert.equal(request.proxy, expected)
      assert.equal(request.follow_redirects, false)
      assert.ok(request.url.startsWith('https://gateway.invalid/bot-api/'))
    }
    assert.equal(calls[2].multipart.files[0].base64, 'mock')
  }
  assert.throws(() => telegramOptions({ ...config, proxyMode: 'http', proxyHost: 'proxy', proxyPort: '65536' }))
  assert.throws(() => telegramOptions({ ...config, telegramApi: 'https://user:pass@example.invalid/' }))
})

test('空报告、明确拒绝和未知投递的处理', async () => {
  const ctx = host()
  assert.equal((await deliver(ctx, config, 'daily', monday, async () => ({}))).status, 'empty')
  const send = ctx.http.request
  ctx.http.request = async () => ({ status: 403, data: {ok:false} })
  assert.equal((await deliver(ctx, config, 'daily', monday, generate)).status, 'failed')
  ctx.http.request = async () => { throw new Error('sensitive') }
  const unknown = await deliver(ctx, config, 'daily', monday, generate)
  assert.equal(unknown.status, 'unknown')
  assert.ok(!unknown.message.includes('sensitive'))
  ctx.http.request = send
  assert.equal((await deliver(ctx, config, 'daily', monday, generate)).status, 'unknown')
  assert.equal(ctx.events.length, 0)
  const retry = { action: 'retry', ticket: unknown.ticket }
  assert.equal((await deliver(ctx, config, 'daily', monday, generate, retry)).status, 'sent')
  assert.equal(ctx.events.length, 1)
})

test('不在排期内时，宿主任务只读设置', async () => {
  const ctx = { settings: { get: async () => settings() } }
  assert.deepEqual(await run(ctx, {}), [])
})

test('缺封面使用默认背景，片名按文本处理且可裁切', () => {
  const text = '很长的中文电影名'.repeat(20) + '<img src="unexpected">'
  const html = posterHTML('daily', periodFor('daily', monday), {
    plays: 1, seconds: 12, movies: [{ title: text, seconds: 12 }], series: [],
  }, '')
  assert.match(html, /class="row feature"/)
  assert.match(html, /text-overflow:ellipsis/)
  assert.match(html, /&lt;img/)
  assert.doesNotMatch(html, /<img src="unexpected"/)
})

test('Telegram 摘要按周期、指标和排行分行，并裁切长片名', async () => {
  const ctx = host()
  const rows = Array.from({ length: 5 }, (_, index) => ({ title: '作品' + index + '长片名'.repeat(60), seconds: 3600 }))
  const report = async () => ({ png: 'fixture-png', summary: { plays: 18, seconds: 5460, movies: rows, series: rows } })
  assert.equal((await deliver(ctx, config, 'weekly', monday, report)).status, 'sent')
  const body = ctx.events[0].multipart.fields.caption
  assert.match(body, /统计周期.*2026-12-28 至 2027-01-03/)
  assert.match(body, /观影时长.*1 小时 31 分钟/)
  assert.match(body, /播放次数.*18 次/)
  assert.match(body, /电影排行/)
  assert.match(body, /剧集排行/)
  assert.doesNotMatch(body, /作品3/)
  assert.ok(body.length < 1000)
})

test('旧版取图 400 可直接改用 multipart 上传，直传不创建公开图片', async () => {
  const ctx = host()
  ctx.values.set('delivery:weekly:viewer:2026-12-28', {
    status: 'unknown', detail: '400: wrong type of the web page content',
  })
  const direct = { ...config, transport: 'direct', botToken: '1:fixture', chatId: '-42' }
  ctx.notifications = null
  let uploads = 0
  ctx.http.request = async request => {
    uploads++
    assert.ok(request.url.endsWith('/sendPhoto'))
    assert.equal(request.multipart.fields.chat_id, '-42')
    assert.equal(request.multipart.files[0].base64, 'fixture-png')
    assert.equal(request.multipart.files[0].field, 'photo')
    return { status: 200, data: { ok: true, result: { photo: [{ width: 720 }] } } }
  }
  assert.equal((await deliver(ctx, direct, 'weekly', monday, generate)).status, 'sent')
  assert.equal((await deliver(ctx, direct, 'weekly', monday, generate)).status, 'duplicate')
  assert.equal(uploads, 1)
  assert.equal(ctx.values.has('public-image:weekly'), false)
})

test('只有剧集的周报使用一张主视觉、四行排行，隐藏空榜并收紧画布', async () => {
  const { posterHeight } = await import('../src/ui/poster-markup.js')
  const summary = {
    movies: [], series: Array.from({ length: 5 }, (_, i) => ({ title: '剧集' + i, plays: 1, seconds: 100 - i })),
    plays: 18, seconds: 5460, works: 8,
  }
  const html = posterHTML('weekly', periodFor('weekly', monday), summary, ['data:image/jpeg;base64,/9j/','data:image/jpeg;base64,/9j/'])
  assert.equal(posterHeight(summary), 828)
  assert.equal(html.match(/class="row feature"/g).length, 1)
  assert.equal(html.match(/class="row entry"/g).length, 4)
  assert.equal(html.match(/<img src=/g).length, 2)
  assert.match(html, /8 部/)
  assert.doesNotMatch(html, /电影排行|本期没有播放记录/)
})

test('旧配置升级保留账号与排期，两个 Bot 分别给同一账号推送并独立去重', async () => {
  const { profiles, accountConfig, newBot } = await import('../src/ui/schedule.js')
  const data = profiles({ ...config, weeklyEnabled: true, verifiedUsers: [{id:'viewer',name:'小林'}, {id:'two',name:'小张'}] })
  const first = data.bots[0]
  assert.equal(first.weeklyEnabled, true)
  assert.deepEqual(first.userIds, ['viewer'])
  first.userIds.push('two')
  const second = { ...newBot('b2','备用'), userIds:['viewer'], botToken:'2:fixture', chatId:'-123' }
  data.bots.push(second)
  assert.throws(() => accountConfig(data, second, 'two'))
  const ctx = host()
  for (const bot of data.bots) {
    for (const id of bot.userIds) {
      const target = accountConfig(data, bot, id)
      assert.equal((await deliver(ctx, target, 'weekly', monday, generate)).status, 'sent')
      assert.equal((await deliver(ctx, target, 'weekly', monday, generate)).status, 'duplicate')
    }
  }
  assert.deepEqual(ctx.events.map(item => item.multipart.fields.chat_id), ['-42','-42','-123'])
  assert.match(ctx.events[0].multipart.fields.caption, /小林/)
  assert.match(ctx.events[1].multipart.fields.caption, /小张/)
})

test('批量任务隔离无效账号，并对后续账号继续查询', async () => {
  const ctx = host()
  ctx.settings = {get:async()=>({ ...config, verifiedUsers:[{id:'viewer',name:'小林'}],
    bots:[{...config,id:'b1',userIds:['missing','viewer']}] })}
  ctx.task = {update:async()=>{}}
  ctx.http.request = async () => ({status:200,data:{colums:[],results:[]}})
  const rows = await run(ctx,{botId:'b1',kind:'daily'})
  assert.deepEqual(rows.map(row=>row.status),['failed','empty'])
})
