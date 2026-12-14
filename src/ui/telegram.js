export const officialAPI = 'https://api.telegram.org'

export function telegramOptions(config) {
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(config.botToken || '') || !/^-?\d+$/.test(config.chatId || '')) {
    throw new Error('请填写 Bot Token 和数字 Chat ID')
  }
  let api
  try {
    api = new URL(config.telegramApi || officialAPI)
    if (api.protocol !== 'https:' || api.username || api.password || api.search || api.hash ||
        /\/bot\d+:/i.test(api.pathname)) throw new Error()
  } catch {
    throw new Error('请填写可信的 HTTPS API 根地址，不含 Bot Token 或查询参数')
  }
  const mode = config.proxyMode || 'system'
  const options = { base: api.href.replace(/\/+$/, '') }
  if (mode === 'system') return options
  if (mode === 'direct') return { ...options, proxy: 'direct' }
  const host = config.proxyHost || ''
  const port = Number(config.proxyPort)
  if (!['http', 'socks5'].includes(mode) || !/^[a-z0-9._-]+$/i.test(host) ||
      !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('请输入代理主机名或 IP，以及 1 至 65535 的端口')
  }
  return { ...options, proxy: mode + '://' + host + ':' + port }
}

async function telegramCall(ctx, config, method, payload) {
  const { base, ...network } = telegramOptions(config)
  let response
  try {
    response = await ctx.http.request({
      ...network, ...payload, method: 'POST', url: base + '/bot' + config.botToken + '/' + method,
      response_type: 'json', follow_redirects: false, timeout_seconds: 30, cache_seconds: 0,
    })
  } catch {
    throw new Error('连接 Telegram 失败，请检查代理和 API 地址')
  }
  if (response.data?.ok === true && response.status === 200) return response.data.result
  const code = response.status
  const reason = { 400: '请核对 Chat ID、会话和图片参数', 401: 'Bot Token 无效', 403: '机器人无权发送，请先启动机器人或检查群权限', 404: '检查 API 根地址及 Bot Token', 429: 'Telegram 限流，请稍后再试' }
  const error = new Error('Telegram 请求失败（HTTP ' + code + '） · ' + (reason[code] || '请检查 API 与代理'))
  error.rejected = code >= 400 && code < 500 && response.data?.ok === false
  throw error
}

export async function testConnection(ctx, config) {
  const bot = await telegramCall(ctx, config, 'getMe', { json: {} })
  if (!bot?.is_bot) throw new Error('API 未返回有效机器人')
  const chat = await telegramCall(ctx, config, 'getChat', { json: { chat_id: config.chatId } })
  if (String(chat?.id) !== config.chatId) throw new Error('返回的会话与 Chat ID 不一致')
  return '机器人和接收会话连接成功'
}

export async function sendPhoto(ctx, config, png, caption) {
  const message = await telegramCall(ctx, config, 'sendPhoto', {
    multipart: {
      fields: { chat_id: config.chatId, caption },
      files: [{ field: 'photo', filename: 'report.png', content_type: 'image/png', base64: png }],
    },
  })
  if (!message?.photo?.length) throw new Error('未取得照片回执，请先核对 Telegram')
}
