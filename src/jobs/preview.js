import { profiles, accountConfig, previewKey } from '../ui/schedule.js'
import { loadReport } from './report.js'

export async function run(ctx, input) {
  const config = profiles(await ctx.settings.get())
  const { botId, userId, kind } = input
  const bot = config.bots.find(item => item.id === botId)
  const account = accountConfig(config, bot, userId)
  const report = await loadReport(ctx, account, kind, Date.now())
  const { emby, recordingZone } = account
  await ctx.storage.set(previewKey(botId, userId, kind), { emby, userId, recordingZone, report })
  await ctx.storage.set('last-preview', { botId, userId, kind })
  return report
}

export function recover() {
  return { action: 'resume' }
}
