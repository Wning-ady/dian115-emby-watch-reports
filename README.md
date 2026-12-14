# <img src="plugin-market/icons/emby.watch-reports.svg" width="40" height="40" align="absmiddle" alt=""> Emby 观影报告推送

在 DIAN115「插件中心 → 管理仓库」添加以下地址，刷新后搜索「Emby 观影报告推送」。

```text
https://raw.githubusercontent.com/Wning-ady/dian115-emby-watch-reports/main/plugin-market/index.json
```

## 插件一览

| 插件 ID | 名称 | 功能 | 版本 |
| --- | --- | --- | --- |
| `emby.watch-reports` | Emby 观影报告推送 | 每个 Telegram Bot 可选择多个 Emby 账号，按账号生成独立海报，展示观影时长、播放次数和电影、剧集排行。日报和周报可分别定时，也可手动预览和发送。 | 0.3.2 |

> **必装依赖**　请先在 Emby Server 安装 Playback Reporting 并重启服务，否则插件无法读取播放记录。

正式版由 DIAN115 编译 MCP 签发，签名作者为 `waning`，格式为 `protected-v4`。v0.3.0 和 v0.3.1 仅供本机调试。

[下载 v0.3.2 正式签名包](https://github.com/Wning-ady/dian115-emby-watch-reports/releases/download/v0.3.2/emby.watch-reports-96f4259e-46d2-40be-baf3-45188735aef6.dian115p) · [查看全部版本](https://github.com/Wning-ady/dian115-emby-watch-reports/releases)

## 第一步：在 Emby 安装 Playback Reporting

1. 用管理员账号打开 Emby 网页端，进入「服务器控制台 → 插件 → 目录（Catalog）」。
2. 找到 **Playback Reporting**，打开详情，点击「安装（Install）」。
3. 安装完成后重启 **Emby Server**。使用 Docker 的用户可在容器管理页面重启 Emby 容器。
4. 返回「插件 → 我的插件（My Plugins）」，确认已列出 Playback Reporting。用需要统计的账号播放一段电影或剧集，停止播放后到 Playback Reporting 中查看记录。

**刚安装时，昨天或上周可能没有数据。** Playback Reporting 从安装启用后开始记录，不会自动补齐此前的播放历史。今天的播放会进入明天的日报，本周的播放会进入下周的周报。没有记录的周期会跳过发送。

参考 [Emby 官方插件安装指南](https://www.emby.media/support/articles/Plugins.html) 和 [Emby 社区关于播放历史的说明](https://emby.media/community/topic/115802-does-emby-save-full-user-play-history/)。

## 第二步：安装 DIAN115 观影报告插件

1. 添加上方自定义仓库并安装插件，或从 [GitHub Releases](https://github.com/Wning-ady/dian115-emby-watch-reports/releases/tag/v0.3.2) 下载正式版 `.dian115p`。
2. 手动安装时，在 DIAN115「插件中心 → 第三方插件」导入正式签名包。
3. 使用支持插件 API 3.10 或更高版本的 DIAN115，确认共享 Chromium 运行包可用，在该插件「更多 → 权限管理与显示」开启「浏览器控制」，用于生成推送图片。
4. 在 Emby 控制台的「API 密钥」页面创建密钥。打开本插件，填写 DIAN115 能访问的 Emby 地址及密钥，点击「测试 Emby 并读取用户」。若提示找不到 Playback Reporting 接口，请检查第一步是否完成，并确认连接的是安装了该插件的服务器。

## 第三步：配置 Telegram 和排期

1. 在「观影账号」勾选一个或多个用户。
2. 在「Telegram 与代理」中填写 Bot Token 和数字 Chat ID，个人聊天先向机器人发送 /start。群组 ID 保留负号。
3. 默认跟随宿主。使用 Mihomo 时选择 HTTP 或 SOCKS5，填写从 DIAN115 容器可达的代理 IP 或主机名以及对应端口。混合端口支持两种协议。直连模式显式跳过宿主代理。
4. Telegram API 留空使用官方服务。自定义地址为可信 HTTPS 根地址，可带路径前缀；该服务将收到 Token、会话 ID 和图片。更换服务需要重新输入 Token。
5. 点「测试连接」核验机器人和会话，再点「测试图片发送」上传一张无观影数据的示例图。两项测试都使用当前输入。点「保存当前 Bot」后再生成和发送实际周报。
6. 日报统计昨天，周报统计上一自然周。按北京时间分别设置星期和时间。发送走 Bot API 的 sendPhoto，附带 PNG 和摘要，无需公网入口。直传按插件自己的排期执行，独立于宿主通知渠道和静默时段。

空周期跳过。网络中断后先检查 Telegram，再确认收到或手动重试。时区默认 Asia/Shanghai，数据库带时区标记的记录按实际偏移转换。

## 多 Bot 和多账号

所有 Bot 共用一个 Emby 连接。原有配置显示为「默认 Bot」。在「观影账号」勾选需要发送的用户，分别设置每个 Bot 的代理、接收会话、日报和周报时间，点击「保存当前 Bot」。新增 Bot 时填写已有 Telegram 机器人的凭据。切换 Bot 可再次编辑。

预览区可选一个账号生成海报、发送当前账号或发送全部已选账号。每个账号一张海报，顶部及消息正文显示用户名。去重按 Bot 配置、账号、报告类型和周期分别计算。一个账号失败时继续处理其余账号。批量发送遇到结果待核对时，选择对应账号再点「发送当前账号」即可查看核对选项。

## 本地检查与打包

```sh
mkdir -p dist
node scripts/build-ui.mjs
node --test tests/report.test.mjs
node tests/poster-chromium.mjs
node ~/.codex/skills/dian-plugin/scripts/check.mjs "$PWD/src" --pack "$PWD/dist/emby-watch-reports-0.3.2-debug.dian115p"
```

浏览器测试默认使用 macOS 的 Google Chrome，可通过 `CHROME_BIN` 指定 Chromium。SQLite 测试使用 Node.js 的 `node:sqlite`，建议 Node.js 24。安装包供本地 DIAN115 调试导入。代码独立实现，Playback Reporting 查询流程参考 [MoviePilot EmbyReporter](https://github.com/thsrite/MoviePilot-Plugins/blob/d73b98f75ed5626e060e820b56e63869ba62cc69/docs/EmbyReporter.md) 和 [Playback Reporting](https://github.com/faush01/playback_reporting)。
