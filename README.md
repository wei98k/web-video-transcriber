# 听笺 · Web Video Transcriber

[English](README.en.md) | [验收记录](VERIFICATION.md)

Chrome 116+ 桌面版 MV3 扩展。简中 / 英文。0.2 的两个站点流程仅用隔离样本验证，线上整片待验收。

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

升级时在 chrome://extensions 重新加载听笺并按提示确认：scripting 与 www.bilibili.com 站点访问用于单击后读取当前文档的播放信息；*.bilivideo.com、*.douyinvod.com 用于只读分段 GET，因 CDN 子域不固定而使用通配。仅 www.bilibili.com 和 www.douyin.com 注入按钮。sidePanel 显示界面，activeTab / tabCapture 用于用户授权的标签音频。

快速模式按 512 KiB 请求，内存中短暂保留分段及容器索引，约每 5 秒 PCM 等识别完成再继续。媒体使用 no-store，不写磁盘、不复用跨任务缓存。文本随任务留在内存，主动复制或导出才写出。无后台服务器或遥测；浏览器、操作系统与平台自身的缓存及网络行为不在此保证内。代码、WASM、VAD 和模型均随包提供。媒体解封装使用 Mediabunny（[MPL-2.0](extension/MEDIA-LICENSE.txt)，源码见 NOTICE）。

本项目与 [tinyasr 及模型](https://github.com/dkaraush/tinyasr) 使用 [Apache-2.0](LICENSE)，Silero VAD 使用 [MIT](extension/SILERO-LICENSE.txt)。版本、训练集署名、改动和第三方出处见 [NOTICE](extension/NOTICE)，分发时保留。开发测试见 [验收记录](VERIFICATION.md)。
