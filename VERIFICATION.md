# 验收记录 / Verification

## 0.2.0 线上首测：未通过，已停止（2027-01-01）

实际加载版本为 b1241bc 对应的 0.2.0。独立新窗口内通过 Chrome 扩展详情页确认听笺已启用，www.bilibili.com、*.bilivideo.com、*.douyinvod.com 和 www.douyin.com 访问开关均已打开；Chrome 生效权限中有 scripting。未更改设置或刷新扩展。开始前未发现其他 www.bilibili.com 标签页。

| 样本 | 时长 | 路径 / 是否无需播放 | 耗时 / 字数 | 首尾、准确度及错误 | TXT / SRT |
| --- | --- | --- | --- | --- | --- |
| [B站 地球演化](https://www.bilibili.com/video/BV1ub4y1K7SE/) | 10:15 | 页面转文字，进入快速路径后报错；播放器当时正在播放，未验证脱离播放 | 进度约 01:01 点击、01:06 检查已停止，非精确计时；未完成，0 字 | 无稿，无法评估 | 均未导出 |
| B 站另两条 | 未测 | 停止后未打开 | 无 | 未验证 | 未验证 |
| 抖音长片及另两条 | 未测 | 停止后未打开 | 无 | 未验证 | 未验证 |
| [抖音 7403366987448978700](https://www.douyin.com/video/7403366987448978700) | 本轮未测 | 停止后未打开 | 无 | 原两段未检出语音原因未知 | 未验证 |

真实侧栏显示“访问限制、重定向或媒体来源无法确认，已停止”。这是快速路径共用的终止错误，不证明具体 HTTP 状态、会员限制、CDN 重定向或时长不匹配。未进一步请求或回退规避，已关闭本次自开标签页和独立窗口并确认不存在。线上未取得扩展面板、页面脚本、Worker 或后台网络事件，不能判断有无上传；不以页面资源计时或隔离测试替代。

后续仅在本地将快速模式终止原因细分为 HTTP 状态、媒体地址变化、类型、分段范围、保护标记、时长不符等，网络失败与被拒绝的跳转仍不能可靠区分。未记录媒体地址、参数或原始错误。未解决或归因本次线上取声失败；该诊断改动需重新加载后才能在线验证，未代刷新。

诊断更新后 6 项单测通过（含模拟 HTTP 403、网络异常、无效范围，不泄露原地址）。隔离 Chromium 重测短样本，快速、正常回退、拒绝重定向、会员提示停止、换片、定位、字幕均通过，临时上下文已关闭并断言零剩余页面。

## 0.2 隔离验证（2027-01-01，非线上验收）

以下只在 Playwright 1.58.2 启动的独立临时 Chromium、空白配置中执行。浏览器禁用后台联网、屏蔽 DNS，详情页与 CDN 请求均由本地路由模拟，非真实平台数据。panel.html 在独立扩展标签运行，不代表真实侧栏和账号交互。测试结束关闭整个临时上下文并断言剩余页面为零。未打开用户 Chrome、未登录、未访问线上视频。

### 短样本与回归

- 本机语音系统朗读自拟英文：“The weather is nice today. We are going to the park. Please open the window and read the book.” 生成双声道反相、幅度各为原始的 5%、Opus/MP4、57,848 字节。旧等权混音会抵消；新路径检测声道功率，必要时选较强声道，低峰值有限增益。不是背景降噪或声源分离。
- 模拟 B 站页面已有 DASH 条目和实际资源记录、抖音 currentSrc，两者的播放器均暂停在 0 秒，快速模式各得两段，首词 The、末词 book 均在，首两句合并、末尾省略号，未发现明显词义错误。B 站模拟用同一 MP4 作音轨，不验证真实分片布局、签名有效期、AAC 解码或 CDN 行为。
- 模拟抖音媒体不支持 Range 时自动退回直接取声，从已定位的中间位置回到 0 秒，首句和末句均在。点击定位、页面按钮优先字幕、取消、换片清空、拒绝 302（未发出目标请求）、会员提示停止均通过。未验证 tabCapture 权限、系统回放音质、真实验证码、付费页或 DRM。页面文字和播放器保护标记仅作保守检查，不保证识别所有限制。
- 本地文件离线重选、取消、跳转和刷新清空通过。实际写入 Chromium 临时下载文件，读回 UTF-8 TXT 96 字节、SRT 161 字节，各 2 段。逐段对照面板文字，并检查 SRT 序号、时间格式、起点单调及正时长；未写入日常下载目录。单测覆盖信号抵消、短句、时间、域名/协议/端口、保护标记及原模型校验。
- 抖音 7403366987448978700 未取得可合法离线复现的原声，原两段失败原因仍未知。已增加静音、低电平、有声音但人声不清的差异提示。反相与低音量合成样本成功并不能确定该视频存在此问题。背景声、人声占比、具体音量和声道相关性待允许线上复核。

### 50 分钟快速模式

隔离模拟抖音页，播放器始终暂停于 0 秒。3,000 秒单声道 Opus/MP4，每分钟开头同一段英语，其余静音，不是 50 分钟连续讲话。媒体 3,668,800 字节，面板分 7 次读取同等字节，另有模拟页面播放器自身加载 1 次。点击至完成 **500.646 秒**（含模型加载，期间同机并行短测试），增量输出共 **100 段**，首段 00:00:00，末段 00:49:03，后续静音至结束。

macOS 每 500 ms 用 ps 采样该独立测试进程的 Chromium 后代 RSS 之和（排除 Node 和采样命令，按 1024 KiB/MiB 取整）。启动前页面已载入时 **858 MiB**，采样峰值 **1,001 MiB**，较基线高 **143 MiB**，释放识别 Worker 后 **327 MiB**。含浏览器、渲染、GPU、模型等，共享页可能重复计数，受内存压缩、调度及回收影响，可能漏掉瞬时峰值；不是扩展独占内存或上界。分段限制的是媒体和待识别 PCM，不是文字或容器索引。此次用本轮开发中版本，后续加固了重定向、保护标记、并发分段和状态处理；最终版本复测短样本，未重跑长样本。

### 网络范围

隔离脚本用浏览器上下文请求事件及 CDP Network 对面板、网页（包括注入脚本）、识别 Worker 及已启动的扩展 service worker 监听；Worker 启动时先附加再继续。没有 offscreen 文档。检查方法、来源、是否携带正文及传输大小，不保存协议日志，不读取 Cookie、个人资料或请求正文。模拟路由只用固定测试地址及 Range 生成响应。独立的文件测试设为离线。

一次 B 站模拟中面板 1 个 CDN GET，CDP 58,006 字节，Worker 包内 4 请求 36,224,828 字节；抖音含取消、换片、拒绝跳转、自动回退的一轮中面板 3 个 CDN GET，共 58,006 字节，Worker 包内 20 请求 145,787,399 字节。两轮各有页面自身媒体 GET 1 次 58,006 字节。CDP 大小含协议开销，未完成请求可为 0。没有发现扩展音频或文字上传、外部 POST、WebSocket 或后台外部请求。并非系统抓包：附加前启动流量、后台重启、原生侧栏、站点自身脚本与真实线上请求未覆盖，网页事件不一定能区分注入脚本和页面自身。

### 复现

使用下方的 Node、pnpm 和 Playwright 安装步骤。另需 macOS 本地 Samantha 语音及含 libopus 的 FFmpeg；fixture 仅在忽略目录生成，不随仓库分发。构建产物已随包提交，只有重新生成媒体库时才执行 `pnpm exec node vendor.mjs`。

```sh
mkdir -p .qa
say -v Samantha -o .qa/english.aiff 'The weather is nice today. We are going to the park. Please open the window and read the book.'
ffmpeg -i .qa/english.aiff -af 'pan=stereo|c0=0.05*c0|c1=-0.05*c0' -c:a libopus -movflags +faststart .qa/short.mp4
ffmpeg -i .qa/english.aiff -af 'aresample=16000,apad=whole_len=960000,aloop=loop=49:size=960000' -c:a libopus -movflags +faststart .qa/long.mp4
pnpm exec node smoke.mjs .qa/short.mp4 extension en
pnpm exec node isolated.mjs .qa/short.mp4 bili
pnpm exec node isolated.mjs .qa/short.mp4 regress
pnpm exec node isolated.mjs .qa/long.mp4
```

以下是旧版本记录，不作为 0.2 线上结果。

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
