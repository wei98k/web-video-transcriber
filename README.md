# 听笺 · Web Video Transcriber

[English](README.en.md) | [验收记录](VERIFICATION.md)

Chrome 116+ 桌面版 MV3 扩展。简中 / 英文。以下三站为实验性适配，新版只做隔离测试，尚不支持线上使用。

YouTube：直接打开 www.youtube.com/watch 或 /shorts/ 下的普通视频，点「转文字」。优先显示中的原生轨、可见字幕，识别到字幕开关关闭时提示自行开启。不代开或请求字幕接口。否则先试 captureStream，连续约 3 秒无有效声音或取声失败时尝试 tabCapture（整个标签页，可能须点工具栏图标授权）。新增站点均不请求媒体，换片须重新启动；从站内首页进入未出现按钮时刷新详情页。不支持直播、年龄限制或其他受限内容；检查依赖可见标记，遇限制请停止。

TikTok：仅 www.tiktok.com/@作者/video/数字ID 详情页。原生字幕或播放器可见字幕优先，否则本地边播边转（captureStream，失败再尝试 tabCapture）。不匹配首页、作者页或直播页。

小红书：仅 www.xiaohongshu.com/explore/笔记ID 和 /discovery/item/笔记ID 的普通有限时长视频笔记。不支持图文、首页流和此次发现页实测的 MediaStream 播放器。

语音语言需手选。无结果时按提示在「语音语言」切换再试；标题、音乐名不能可靠判断原声语言。

## 私仓开发版

首次从旧版升级由负责人手动重载一次。macOS 上须已运行 Chrome、已加载本仓库 extension、已有自动化许可。用实际扩展 ID 替换 ID，先结束转写。重载会打断任务，须另刷新已有视频标签。

~~~sh
fnm use
pnpm exec node dev.mjs status ID
pnpm exec node dev.mjs reload ID
pnpm exec node dev.mjs pack release.zip
~~~

后续每次修改扩展须在提交前运行 `pnpm exec node dev.mjs stamp` 并随修改一起提交。CLI 经新窗口内部页读取 Chrome 已加载的 version_name，用唯一标记查 Git 提交，不以磁盘 HEAD 代替。须有完整历史，保持目录干净，操作中不要改文件。清单除版本外有差异即拒绝自动重载，须负责人先征得同意再手动处理。仅分发 pack 产物，不把源码 ZIP 当发布包。锁屏边界见验收记录。

## 手动安装

1. 有仓库访问权限的用户打开 [GitHub 仓库](https://github.com/wei98k/web-video-transcriber)，点 Code → Download ZIP，解压。也可直接使用检出的代码。
2. 在 Chrome 打开 `chrome://extensions`，打开开发者模式，点「加载已解压的扩展程序」。
3. 选里面含 manifest.json 的 **extension** 文件夹，不选外层目录。不要移动此目录。无需编译、密钥或首次下载。更新时替换文件，点扩展卡片上的重新加载，刷新视频页。

## 使用

- 点工具栏听笺图标打开侧栏，选语言和「本地文件」。使用 Chrome 能解码的音视频（最多 256 MiB，建议短文件，整段在内存解码；部分视频容器或编码不支持）。
- 在 www.bilibili.com 或 www.douyin.com 普通视频详情页（含抖音 modal_id）等待播放器加载，点页面「转文字」或侧栏「转写当前视频」。只处理获准使用的普通公开视频。遇登录、验证码、试看、会员、付费或 DRM 立即停止；自动检测只能覆盖部分标记，不能判断所有授权。无签名生成、切换清晰度、解锁、批量、媒体导出或 OCR。
- 侧栏标明来源。优先显示中的原生字幕轨；启动时匹配到可见字幕元素则边播边记录（时间估算）。内嵌、自绘、未开启或动态加载的字幕可能漏读。
- 默认快速模式从 0 秒开始，无需播放。B 站只检查当前文档已有播放信息、视频 ID、分 P、时长及浏览器已请求过的 DASH 音轨；不调用平台 API。抖音只看当前播放器 currentSrc，合并音视频可能需要读取较多视频数据。只接受指定 HTTPS 媒体域的原地址，不携带凭据、不跟随重定向、不尝试备用地址。访问失败无法区分重定向和网络故障时也停止。
- 普通视频没有可核实的地址（如 blob:、播放信息失效）、不支持分段或编码不可解时自动边播边转。默认暂停并回到开头，取声准备好后播放；可事先取消勾选从头开始。若浏览器阻止自动播放，按提示手动播放。请用正常速度并保持侧栏打开。优先 captureStream，失败尝试 tabCapture，后者采集**整个标签页**并接回扬声器；关闭同页其他声音。如 Chrome 拒绝，请点击工具栏扩展图标授权重试。缓冲、静音、自动切集及取声延迟可能影响时间或漏字。
- 百分比及剩余时间为估算；文字按块出现。边播边转可点「结束并整理」输出尾段。「取消」丢弃任务。换片、刷新或切换标签页重置网页任务。完成后点文字定位，复制全文或导出 TXT/SRT。

## 隐私与许可

B 站快速模式由视频页内的隔离内容脚本按浏览器原生 CORS 规则请求，侧栏仅通过扩展内部端口按需读取并在本地识别。须有当前音轨的成功请求记录，且返回可读的 206。可见的 Content-Range 始终严格核对；仅首段读不到此字段时，尝试验证单音轨分片 MP4 的初始化段、全局 sidx 和各片段。拒绝、跳转、跨域阻断、字段矛盾或结构无法核实时停止，不换请求环境。索引路线仅做过隔离验证。

抖音若只提供 blob 地址则使用边播边转，面板显示预计用时。没有清晰语音时提示“没检测到人声”。倍速只作隔离试验，真实转写请保持正常速度。

升级时在 chrome://extensions 重新加载听笺并按提示确认：scripting 与 www.bilibili.com 站点访问用于单击后读取当前文档的播放信息；*.bilivideo.com、*.douyinvod.com 用于只读分段 GET，因 CDN 子域不固定而使用通配。除 www.bilibili.com 和 www.douyin.com 外，仅在上方列出的新增视频路径注入按钮。sidePanel 显示界面，activeTab / tabCapture 用于用户授权的标签音频。

快速模式按 512 KiB 请求，内存中短暂保留分段及容器索引，约每 5 秒 PCM 等识别完成再继续。媒体使用 no-store，不写磁盘、不复用跨任务缓存。文本随任务留在内存，主动复制或导出才写出。无后台服务器或遥测；浏览器、操作系统与平台自身的缓存及网络行为不在此保证内。代码、WASM、VAD 和模型均随包提供。媒体解封装使用 Mediabunny（[MPL-2.0](extension/MEDIA-LICENSE.txt)，源码见 NOTICE）。

本项目与 [tinyasr 及模型](https://github.com/dkaraush/tinyasr) 使用 [Apache-2.0](LICENSE)，Silero VAD 使用 [MIT](extension/SILERO-LICENSE.txt)。版本、训练集署名、改动和第三方出处见 [NOTICE](extension/NOTICE)，分发时保留。开发测试见 [验收记录](VERIFICATION.md)。
