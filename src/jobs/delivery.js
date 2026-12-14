import { accountConfig, dueReports, profiles, reportNames } from '../ui/schedule.js'
import { deliver } from './send.js'

export async function run(ctx, input) {
  const config = profiles(await ctx.settings.get())
  const now = Date.now()
  const manual = Boolean(input?.kind)
  const bots = manual ? config.bots.filter(bot => bot.id === input.botId) : config.bots
  if (manual && !bots.length) throw new Error('请重新选择 Bot')
  const results = []
  for (const bot of bots) {
    const kinds = manual ? [input.kind] : dueReports(bot, now)
    if (!kinds.length) continue
    const users = manual && input.userId ? [input.userId] : bot.userIds
    if (manual && !users.length) throw new Error('请先勾选 Emby 账号并保存')
    if (input?.review && users.length !== 1) throw new Error('请按账号核对发送结果')
    for (const kind of kinds) {
      for (const userId of users) {
        const name = config.verifiedUsers.find(user => user.id === userId)?.name || '失效账号'
        const row = { botId: bot.id, userId, name, kind }
        try {
          const account = accountConfig(config, bot, userId)
          Object.assign(row, await deliver(ctx, account, kind, now, undefined, input?.review))
        } catch (error) {
          Object.assign(row, { status: 'failed', message: error.message })
        }
        results.push(row)
        await ctx.storage.set(['latest', bot.id, userId, kind].join(':'), { ...row, at: now })
        if (!manual && ['failed', 'unknown', 'skipped'].includes(row.status)) {
          await ctx.task.log([bot.name, name, reportNames[kind], row.message].join(' · '))
        }
      }
    }
  }
  if (results.length) {
    const sent = results.filter(row => row.status === 'sent').length
    await ctx.task.update({ message: '共 ' + results.length + ' 份，已发送 ' + sent + ' 份' })
  }
  return results
}

export function recover() {
  return { action: 'resume' }
}
