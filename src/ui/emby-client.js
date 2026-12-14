import { baseURL } from './schedule.js'

export const identifier = /^[a-z0-9_-]{1,80}$/i

export async function request(ctx, config, path, options = {}) {
  const root = baseURL(config.emby)
  if (!config.apiKey || /[\r\n]/.test(config.apiKey)) throw new Error('请填写 Emby API Key')
  const base = /\/emby$/i.test(root) ? root : root + '/emby'
  let response
  try {
    response = await ctx.http.request({
      response_type: 'json', omit_body: true, timeout_seconds: 12,
      max_bytes: 4 * 1024 * 1024, ...options, url: base + path,
      headers: { 'X-Emby-Token': config.apiKey },
      follow_redirects: false,
    })
  } catch {
    throw new Error('无法访问 Emby，请检查地址及 DIAN115 到 Emby 的网络')
  }
  if (response.status === 401 || response.status === 403) throw new Error('Emby 拒绝访问，请检查 API Key 和权限')
  if (response.status === 404 && path.startsWith('/user_usage_stats/')) throw new Error('未找到 Playback Reporting 接口，请检查 Emby 插件')
  if (response.status !== 200) throw new Error('Emby 请求失败（HTTP ' + response.status + '）')
  return response
}

export async function query(ctx, config, sql, expected) {
  const response = await request(ctx, config, '/user_usage_stats/submit_custom_query', {
    method: 'POST', json: { CustomQueryString: sql, ReplaceUserId: false },
  })
  const data = response.data
  const columns = data?.colums ?? data?.columns
  if (!Array.isArray(columns) || !Array.isArray(data.results) ||
      (columns.length === 0 && data.results.length > 0) || /^error/i.test(data.message || '') ||
      (columns.length > 0 && columns.join(',') !== expected) ||
      (!columns.length && data.message && !/^query executed|^no rows|^success/i.test(data.message))) {
    throw new Error('Playback Reporting 查询失败或返回格式不兼容')
  }
  return data.results
}

export async function probe(ctx, config) {
  const users = (await request(ctx, config, '/Users')).data
  if (!Array.isArray(users)) throw new Error('Emby 用户列表格式不兼容')
  await query(ctx, config, 'SELECT COUNT(PauseDuration) AS probe FROM PlaybackActivity', 'probe')
  return users.filter(user => identifier.test(user.Id ?? '')).map(user => ({ id: user.Id, name: user.Name || user.Id }))
}

