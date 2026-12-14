import { sendPhoto, telegramOptions } from '../ui/telegram.js'
import { periodFor, reportNames } from '../ui/schedule.js'
import { generateReport } from './report.js'
import { duration } from '../ui/poster-markup.js'

function result(status, message) {
  return { status, message }
}

function notificationBody(period, summary) {
  const range = period.from === period.through ? period.from : period.from + ' 至 ' + period.through
  const lines = [
    '📅 **统计周期** ' + range + '（北京时间）',
    '⏱ **观影时长** ' + duration(summary.seconds),
    '▶️ **播放次数** ' + summary.plays + ' 次',
  ]
  for (const [heading, rows] of [['🎬 **电影排行**', summary.movies], ['📺 **剧集排行**', summary.series]]) {
    if (!rows?.length) continue
    lines.push('', heading)
    rows.slice(0, 3).forEach((row, index) => {
      const title = Array.from(String(row.title).replace(/[\r\n\t]+/g, ' ').trim())
      const name = title.slice(0, 28).join('').replace(/[\\`*_{}\[\]()#+.!<>|~]/g, ' ') + (title.length > 28 ? '…' : '')
      lines.push((index + 1) + '）' + name + ' · ' + duration(row.seconds))
    })
  }
  return lines.join('\n')
}

export async function deliver(ctx, config, kind, now, generate = generateReport, review) {
  if (config.transport === 'host') return result('failed', '请保存 Bot 直传设置以启用新版推送')
  const period = periodFor(kind, now)
  const scope = config.botId && config.botId !== 'legacy' ? config.botId + ':' : ''
  const key = 'delivery:' + scope + kind + ':' + config.userId + ':' + period.from
  const prior = await ctx.storage.get(key)
  const rejectedImage = prior?.status === 'unknown' && /wrong type of the web page content/i.test(prior.detail || '')
  if (rejectedImage) prior.status = 'rejected'
  const previousAttempt = prior?.attempt || 1
  const ticket = key + ':' + previousAttempt
  const unknown = detail => ({
    ...result('unknown', 'Telegram 投递结果未确认 · ' + detail),
    ticket,
  })
  if (prior?.status === 'sent' && prior.photo === true) return result('duplicate', '本期海报已推送')
  const awaitingPhoto = prior?.status === 'sent'
  if (review && ((!awaitingPhoto && prior?.status !== 'unknown') || review.ticket !== ticket)) {
    return result('failed', '待核对的报告已变更，请重新查看当前报告状态')
  }
  if (awaitingPhoto || prior?.status === 'unknown') {
    if (review?.action === 'received') {
      await ctx.storage.set(key, { status: 'sent', attempt: previousAttempt, photo: true })
      return result('sent', '已标记为收到海报，本期不会再推送')
    }
    if (review?.action !== 'retry') {
      if (awaitingPhoto) return { ...result('image-unconfirmed', prior.detail || '本期摘要已发送，海报未确认。若只收到文字，可补发海报'), ticket }
      return unknown(prior.detail || '上次投递待核对，请查看 Telegram')
    }
  }
  const attempt = awaitingPhoto || prior?.status === 'unknown' || prior?.status === 'rejected' ? previousAttempt + 1 : previousAttempt
  telegramOptions(config)
  const report = await generate(ctx, config, kind, now)
  if (!report.png) return result('empty', '本期没有播放记录')
  const owner = config.userName ? Array.from(config.userName).slice(0, 48).join('') + ' · ' : ''
  const caption = owner + 'Emby ' + reportNames[kind] + '\n' + notificationBody(period, report.summary).replace(/\*\*/g, '')
  await ctx.storage.set(key, { status: 'unknown', attempt }, prior ? undefined : 0)
  try {
    await sendPhoto(ctx, config, report.png, caption)
  } catch (error) {
    const detail = error.message
    if (error.rejected) {
      await ctx.storage.set(key, { status: 'rejected', attempt })
      return result('failed', detail)
    }
    await ctx.storage.set(key, { status: 'unknown', attempt, detail })
    return { ...unknown(detail), ticket: key + ':' + attempt }
  }
  await ctx.storage.set(key, { status: 'sent', attempt, photo: true })
  return result('sent', 'Telegram 已确认收到海报')
}
