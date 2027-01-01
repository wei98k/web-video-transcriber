# 验收记录 / Verification

## 已登录 Chrome 片段实测（2027-01-01）

版本 dfc6c13，独立窗口，简中模式。各取一段而非整片转写。时长为播放器总时长，计时为启动后到手动结束的约数，不含后续导出操作。首条仅有进度读数。跳转以点击首段后读取播放器时间验证。TXT、SRT 分别点击，出现系统保存框后取消，不在用户目录落盘；不代表已核对线上文件内容。

| 公开视频 | 时长 | 来源 | 片段用时 / 段数 | 明显问题或观察（无人工逐字稿） | 跳转 | TXT | SRT |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [B站 宇宙起源](https://www.bilibili.com/video/BV1zGjU6jEh6/) | 11:41 | 直接取声 | ≥16 秒 / 2 | 实为英语旁白，简中模式输出英文，末句截断 | 67.6s | 弹框 | 弹框 |
| [B站 ChatGPT 指南](https://www.bilibili.com/video/BV13P5y6JErd/) | 16:31 | 直接取声 | 26 秒 / 6 | “疑心”“系列用力”疑似错词 | 8.0s | 弹框 | 弹框 |
| [B站 地球演化](https://www.bilibili.com/video/BV1ub4y1K7SE/) | 10:15 | 直接取声 | 14 秒 / 3 | 末句截断，未见明显整句错误 | 19.4s | 弹框 | 弹框 |
| [抖音 ChatGPT 与 Codex](https://www.douyin.com/video/7689090701405078137) | 10:02 | 直接取声 | 18 秒 / 5 | 两个工具名正确，“老板”疑为“老版” | 8.5s | 弹框 | 弹框 |
| [抖音 ChatGPT Agent](https://www.douyin.com/video/7529851945612266803) | 04:48 | 直接取声 | 11 秒 / 3 | 工具名正确，“奇迹之歌的了”不通顺 | 7.9s | 弹框 | 弹框 |
| [抖音 AI 视频创作](https://www.douyin.com/video/7612634681493802267) | 51:11 | 直接取声 | 13 秒 / 3 | 开头半句，后段连贯 | 6.8s | 弹框 | 弹框 |

额外失败样本：[抖音宇宙科普](https://www.douyin.com/video/7403366987448978700)（08:13）直接取声约 12 秒和 18 秒均提示未识别到语音，原因未确定，无法验证跳转和导出。另一个候选 7721717792614071987 提示视频不存在，未开始识别。

B 站首条点击复制后侧栏显示已复制全文，未读剪贴板。换片后旧稿清空，第三条中途取消后显示已取消，重新开始成功，刷新后旧稿清空。抖音播放器静音时仍能直接取声。所有成功片段均未自然触发字幕或 tabCapture，未验证后者回放可听性。未修改播放器或绕过 Chrome 授权强制触发。

在线网络证据仅为页面 Resource Timing 的主机、计数与 transferSize 抽样，非完整抓包。B 站见 data.bilibili.com 57 条、api.bilibili.com 37 条；抖音见 www.douyin.com 18 条共 134878 字节。跨域大小多为 0，不能解读为没有流量。未采集 URL 参数、Cookie、请求头或正文。无法据此判断扩展 Worker 或侧栏的全部流量，也不能证明线上无外传。

## 初期隔离测试

隔离的 Chromium（Playwright 1.58.2），未使用日常浏览器配置。插件页面在独立标签页中测试，不等同真实侧栏全链路。

| 场景 | 取声、时间 | 结果及缺口 |
| --- | --- | --- |
| 简中 MP3，约 33.3 秒 | 离线文件解码 + tinyasr，4.32 秒含加载 | 9 段。对照参考稿：日期、数量、金额和百分比数字化且含义正确，ChatGPT → Chats G、Claude Code → Clotcode、GitHub → GitHug，部分标点不同 |
| 英文 | 模型初始化和中文负例 | 未用英文语音评测准确率 |
| 文件交互 | 离线 | 取消、重选、定位末段 27.92 秒、TXT / SRT 下载、刷新清空通过；剪贴板未单独验收 |
| 隔离模拟播放器，不是平台实测 | 本地页面 + 显示字幕；无字幕则直接取声约 18 秒，总计 20.44 秒 | 页面按钮读到字幕；刷新清空；音频整理出 5 段，启动前开头漏字；完成后切换、转写中断网切换清空。未验证实际标签页声音回放 |
| B 站 **未验证** | BV1zGjU6jEh6，11:41，未取声 | 访客提示登录、试看 30 秒即停止；0/3 完成，无耗时或错词数据 |
| 抖音 **未验证** | 7403366987448978700，8:13，未取声 | 出现扫码和验证码登录即停止；0/3 完成，无耗时或错词数据 |

网络检查：离线测试监听 Chromium 上下文 HTTP(S) 请求与面板 WebSocket，无外部请求；仅包内资源。未做系统级数据包审计或真实网站网络归因。以上是早期访客测试，不将模拟结果视为平台通过。

## Reproduce

No build is required. Load only the extension folder. For tests, use Node as pinned in .node-version, pnpm and an isolated Playwright Chromium installation:

```sh
fnm use
pnpm install --frozen-lockfile
pnpm test
pnpm exec playwright install chromium
pnpm exec node smoke.mjs /path/to/short-mandarin-speech.mp3
```

Supply your own Mandarin speech; fixtures and screenshots are not committed. The smoke test launches an isolated browser, disables networking for local recognition, checks cancellation, transcript, seeking, exports, reload and request events, then closes the temporary context.
