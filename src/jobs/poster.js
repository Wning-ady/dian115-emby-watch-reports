import { posterHeight, WIDTH, posterHTML } from '../ui/poster-markup.js'

function reportedError(error) {
  return String(error?.message || error || '宿主未返回原因')
    .replace(/https?:\/\/[^\s)]+/gi, '[地址已省略]')
    .replace(/[\r\n]+/g, ' ').slice(0, 320)
}

export async function renderPoster(ctx, kind, period, summary, cover) {
  let session
  let stage = '检查运行包'
  try {
    const status = await ctx.browser.status()
    if (!status.available) {
      throw new Error(status.error || '运行包未就绪，状态 ' + (status.state || '未知'))
    }
    stage = '打开浏览器会话'
    session = (await ctx.browser.open({ profile: 'emby-report-poster' })).id
    if (!session) throw new Error('宿主未返回会话 ID')
    const command = (method, params = {}) => {
      stage = method
      return ctx.browser.command({ session, method, params, timeout_seconds: 25 })
    }
    const { frameTree } = await command('Page.getFrameTree')
    if (!frameTree?.frame?.id) throw new Error('Chromium 未返回主页面')
    await command('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: posterHeight(summary), deviceScaleFactor: 1, mobile: false })
    await command('Page.setDocumentContent', { frameId: frameTree.frame.id, html: posterHTML(kind, period, summary, cover) })
    const ready = await command('Runtime.evaluate', {
      expression: 'Promise.race([Promise.all([document.fonts.ready, ...Array.from(document.images, img => img.decode().catch(() => {}))]), new Promise(resolve => setTimeout(resolve, 2500))]).then(() => Boolean(document.querySelector(".hero")))',
      awaitPromise: true, returnByValue: true,
    })
    if (ready.exceptionDetails || ready.result?.value !== true) throw new Error('海报内容未就绪')
    const image = await command('Page.captureScreenshot', { format: 'png' })
    if (!image.data?.startsWith('iVBORw0KGgo') || image.data.length > 4 * 1024 * 1024) throw new Error('返回的 PNG 无效或过大')
    return image.data
  } catch (error) {
    const detail = reportedError(error)
    const guidance = error?.status === 403 || /permission|forbidden|权限|授权/i.test(detail)
      ? '。请在该插件的权限管理中开启浏览器控制' : ''
    throw new Error('生成推送海报失败（' + stage + '） · ' + detail + guidance)
  } finally {
    if (session) {
      try { await ctx.browser.close(session) } catch {}
    }
  }
}
