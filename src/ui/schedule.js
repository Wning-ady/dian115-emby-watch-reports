const DAY = 86400000
const BEIJING = 8 * 3600000

export const reportNames = { daily: '观影日报', weekly: '观影周报' }
export const defaults = {
  emby: '', apiKey: '', proxyMode: 'system', proxyHost: '', proxyPort: '', telegramApi: '', recordingZone: 'Asia/Shanghai', userId: '',
  dailyEnabled: false, dailyTime: '09:00', weeklyEnabled: false, weeklyTime: '09:00', weeklyDay: 1,
}

export function settings(value) {
  return { ...defaults, ...value }
}

export function baseURL(value) {
  try {
    const url = new URL(value)
    if (!/^https?:$/.test(url.protocol) ||
        url.username || url.password || url.search || url.hash) throw new Error()
    return url.href.replace(/\/+$/, '')
  } catch {
    throw new Error('请输入有效的 Emby HTTP(S) 地址')
  }
}

export function validTime(value) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function beijing(now) {
  return new Date(now + BEIJING)
}

export function periodFor(kind, now) {
  if (!Object.prototype.hasOwnProperty.call(reportNames, kind)) throw new Error('未知报告类型')
  const local = beijing(now)
  const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
  const endLocal = kind === 'weekly' ? day - (local.getUTCDay() + 6) % 7 * DAY : day
  const startLocal = endLocal - (kind === 'weekly' ? 7 : 1) * DAY
  const date = millis => new Date(millis).toISOString().slice(0, 10)
  return {
    start: startLocal - BEIJING, end: endLocal - BEIJING,
    from: date(startLocal), through: date(endLocal - DAY),
  }
}

export function dueReports(config, now) {
  const local = beijing(now)
  const time = local.toISOString().slice(11, 16)
  const due = []
  if (config.dailyEnabled && config.dailyTime === time) due.push('daily')
  if (config.weeklyEnabled && config.weeklyTime === time && config.weeklyDay === local.getUTCDay()) due.push('weekly')
  return due
}

export function nextReport(config, kind, now) {
  if (!config[kind + 'Enabled']) return '已关闭'
  const time = config[kind + 'Time']
  if (!validTime(time)) return '时间无效'
  const local = beijing(now)
  const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
  for (let offset = 0; offset <= 7; offset++) {
    const date = new Date(day + offset * DAY)
    if (kind === 'weekly' && date.getUTCDay() !== config.weeklyDay) continue
    const label = date.toISOString().slice(0, 10) + ' ' + time
    if (Date.parse(label.replace(' ', 'T') + ':00+08:00') > now) return label
  }
  return '时间无效'
}


export function newBot(id, name) {
  return {
    id, name, userIds: [], transport: 'direct', botToken: '', chatId: '',
    proxyMode: 'system', proxyHost: '', proxyPort: '', telegramApi: '',
    dailyEnabled: false, dailyTime: '09:00', weeklyEnabled: false, weeklyTime: '09:00', weeklyDay: 1,
  }
}

export function profiles(value) {
  const config = settings(value)
  const shared = {
    emby: config.emby, apiKey: config.apiKey, recordingZone: config.recordingZone,
    verifiedUsers: config.verifiedUsers || [],
  }
  if (config.bots?.length) return { ...shared, bots: config.bots }
  const first = newBot('legacy', '默认 Bot')
  for (const key of Object.keys(first)) {
    if (!['id', 'name', 'userIds'].includes(key) && config[key] != null) first[key] = config[key]
  }
  if (config.userId) first.userIds = [config.userId]
  return { ...shared, bots: [first] }
}

export function accountConfig(config, bot, userId) {
  const user = config.verifiedUsers.find(entry => entry.id === userId)
  if (!user || !bot?.userIds.includes(userId)) throw new Error('账号未绑定到所选 Bot，请刷新账号并保存')
  return {
    ...bot, emby: config.emby, apiKey: config.apiKey, recordingZone: config.recordingZone,
    userId, userName: user.name, botId: bot.id,
  }
}

export function previewKey(botId, userId, kind) {
  return ['preview', botId, userId, kind].join(':')
}
