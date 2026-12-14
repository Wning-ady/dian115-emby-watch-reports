import { periodFor } from '../ui/schedule.js'
import { coverImage, readReport } from './emby.js'
import { rankedWorks } from '../ui/poster-markup.js'
import { renderPoster } from './poster.js'

export async function loadReport(ctx, config, kind, now) {
  const period = periodFor(kind, now)
  const summary = await readReport(ctx, config, period)
  summary.userName = config.userName || ''
  if (!summary.plays) return { period, summary }
  const cover = await Promise.all(rankedWorks(summary).slice(0, 2).map(async item => {
    const backdrop = await coverImage(ctx, config, item.id)
    return backdrop || await coverImage(ctx, config, item.id, 'Primary')
  }))
  return { period, summary, cover }
}

export async function generateReport(ctx, config, kind, now) {
  const report = await loadReport(ctx, config, kind, now)
  if (!report.summary.plays) return report
  return { ...report, png: await renderPoster(ctx, kind, report.period, report.summary, report.cover) }
}
