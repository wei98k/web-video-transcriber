# 验收记录 / Verification

隔离的 Chromium（Playwright 1.58.2），未使用日常浏览器配置。插件页面在独立标签页中测试，不等同真实侧栏全链路。

| 场景 | 取声、时间 | 结果及缺口 |
| --- | --- | --- |
| 简中 MP3，约 33.3 秒 | 离线文件解码 + tinyasr，4.32 秒含加载 | 9 段。对照参考稿：日期、数量、金额和百分比数字化且含义正确，ChatGPT → Chats G、Claude Code → Clotcode、GitHub → GitHug，部分标点不同 |
| 英文 | 模型初始化和中文负例 | 未用英文语音评测准确率 |
| 文件交互 | 离线 | 取消、重选、定位末段 27.92 秒、TXT / SRT 下载、刷新清空通过；剪贴板未单独验收 |
| 隔离模拟播放器，不是平台实测 | 本地页面 + 显示字幕；无字幕则直接取声约 18 秒，总计 20.44 秒 | 页面按钮读到字幕；刷新清空；音频整理出 5 段，启动前开头漏字；完成后切换、转写中断网切换清空。未验证实际标签页声音回放 |
| B 站 **未验证** | BV1zGjU6jEh6，11:41，未取声 | 访客提示登录、试看 30 秒即停止；0/3 完成，无耗时或错词数据 |
| 抖音 **未验证** | 7403366987448978700，8:13，未取声 | 出现扫码和验证码登录即停止；0/3 完成，无耗时或错词数据 |

网络检查：离线测试监听 Chromium 上下文 HTTP(S) 请求与面板 WebSocket，无外部请求；仅包内资源。未做系统级数据包审计或真实网站网络归因。两平台均暂停，不将模拟结果视为平台通过。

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
