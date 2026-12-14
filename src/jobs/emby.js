import { identifier, request, query } from '../ui/emby-client.js'

function sqlDate(timestamp, zone) {
  let parts
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(timestamp)
  } catch {
    // Some embedded engines lack the Intl time-zone database.
    const offset = { 'Asia/Shanghai': 8, UTC: 0 }[zone]
    if (offset === undefined) throw new Error('当前宿主不支持该 Emby 记录时区，请选择北京时间或 UTC')
    return new Date(timestamp + offset * 3600000).toISOString().slice(0, 19).replace('T', ' ')
  }
  const date = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return date.year + '-' + date.month + '-' + date.day + ' ' + date.hour + ':' + date.minute + ':' + date.second
}

export async function readReport(ctx, config, period) {
  if (!identifier.test(config.userId ?? '')) throw new Error('请先选择 Emby 用户')
  const user = config.userId.replace(/-/g, '').toLowerCase()
  const start = sqlDate(period.start, config.recordingZone)
  const end = sqlDate(period.end, config.recordingZone)
  const utcStart = sqlDate(period.start, 'UTC')
  const utcEnd = sqlDate(period.end, 'UTC')
  // SQLite normalizes explicit offsets to UTC. Unmarked imported and local rows
  // use the recording zone selected in the plugin settings.
  const hasOffset = "(UPPER(SUBSTR(DateCreated, -1)) = 'Z' OR (LENGTH(DateCreated) > 19 AND SUBSTR(DateCreated, -6, 1) IN ('+', '-')))"
  const rows = await query(ctx, config, `SELECT ItemId, ItemType, MAX(ItemName) AS title,
    COUNT(*) AS plays, SUM(MAX(0, COALESCE(PlayDuration, 0) - COALESCE(PauseDuration, 0))) AS seconds
    FROM PlaybackActivity
    WHERE LOWER(REPLACE(UserId, '-', '')) = '${user}' AND ItemType IN ('Movie','Episode')
        AND CASE WHEN ${hasOffset}
            THEN datetime(DateCreated) >= '${utcStart}' AND datetime(DateCreated) < '${utcEnd}'
            ELSE datetime(DateCreated) >= '${start}' AND datetime(DateCreated) < '${end}' END
    GROUP BY ItemId, ItemType`, 'ItemId,ItemType,title,plays,seconds')
  const items = rows.map(([id, type, title, plays, seconds]) => ({
    id: String(id ?? ''), type, title: title || '未知片名', plays: Number(plays) || 0, seconds: Number(seconds) || 0,
  }))
  const episodes = items.filter(item => item.type === 'Episode' && identifier.test(item.id))
  const metadata = new Map()
  for (let index = 0; index < episodes.length; index += 60) {
    const ids = episodes.slice(index, index + 60).map(item => item.id)
    try {
      const response = await request(ctx, config, '/Items?Ids=' + encodeURIComponent(ids.join(',')))
      for (const item of response.data?.Items ?? []) metadata.set(String(item.Id), item)
    } catch {
      // Historical entries may no longer exist in the Emby library.
    }
  }
  return summarize(items, metadata)
}

export function summarize(items, metadata) {
  const movies = []
  const series = new Map()
  let plays = 0
  let seconds = 0
  for (const item of items) {
    plays += item.plays
    seconds += item.seconds
    if (item.type === 'Movie') {
      movies.push(item)
      continue
    }
    const entry = metadata.get(item.id)
    const seriesId = entry?.SeriesId
    const key = seriesId ? 'series:' + seriesId : 'episode:' + (item.id || item.title)
    if (!series.has(key)) series.set(key, {
      id: seriesId || item.id, title: (seriesId && entry.SeriesName) || item.title, plays: 0, seconds: 0,
    })
    const row = series.get(key)
    row.plays += item.plays
    row.seconds += item.seconds
  }
  const rank = rows => rows.sort((a, b) => b.seconds - a.seconds || b.plays - a.plays || a.title.localeCompare(b.title)).slice(0, 5)
  return { plays, seconds, works: movies.length + series.size, movies: rank(movies), series: rank([...series.values()]) }
}

export async function coverImage(ctx, config, id, imageType = "Backdrop/0") {
  if (!identifier.test(id ?? '')) return ''
  try {
    const response = await request(ctx, config, '/Items/' + encodeURIComponent(id) + '/Images/' + imageType + '?maxWidth=720&quality=78&format=jpg', {
      response_type: 'base64', omit_body: false, max_bytes: 260000, timeout_seconds: 5,
    })
    const base64 = response.body_base64
    return typeof base64 === 'string' && base64.startsWith('/9j/') ? 'data:image/jpeg;base64,' + base64 : ''
  } catch {
    return ''
  }
}
