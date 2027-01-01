# 听笺 · Web Video Transcriber

[English](README.en.md) | [验收记录](VERIFICATION.md)

Chrome 116+ 桌面版 MV3 扩展。简中 / 英文，本地文件已离线实测，B 站、抖音已实测部分公开视频片段的直接取声，非整片验收。

## 手动安装

1. 有仓库访问权限的用户打开 [GitHub 仓库](https://github.com/wei98k/web-video-transcriber)，点 Code → Download ZIP，解压。也可直接使用检出的代码。
2. 在 Chrome 打开 `chrome://extensions`，打开开发者模式，点「加载已解压的扩展程序」。
3. 选里面含 manifest.json 的 **extension** 文件夹，不选外层目录。不要移动此目录。无需编译、密钥或首次下载。更新时替换文件，点扩展卡片上的重新加载，刷新视频页。

## 使用

- 点工具栏听笺图标打开侧栏，选语言和「本地文件」。使用 Chrome 能解码的音视频（最多 256 MiB，建议短文件，整段在内存解码；部分视频容器或编码不支持）。
- 仅在 www.bilibili.com 和 www.douyin.com 的普通视频详情页（含抖音 modal_id）尝试。播放有权处理的公开视频，正常速度，点页面「转文字」或侧栏「转写当前视频」。默认简中。不要用于付费、会员、限制访问或 DRM 内容。遇登录、验证请停止。无签名处理、批量采集、音视频导出、其他站点或 OCR。
- 优先显示中的原生字幕轨；若启动时匹配到播放器可见字幕元素，则逐行记录（时间估算）。未打开、画面内嵌或自绘字幕可能无法读取。否则从当前播放位置通过 captureStream 实时读取，无法读取时尝试 tabCapture，侧栏标来源。后者采集**整个标签页**，会把声音接回扬声器；若 Chrome 拒绝，请在目标页点工具栏扩展图标授权后重试。先关闭同页其他声音。开头、静音、缓冲及页面自动切集可能导致缺字或时间偏移。
- 实时模式需要保持播放和侧栏打开，文字按块出现，点「结束并整理」输出尾段。「取消」丢弃任务。切换视频、刷新或切换标签页会重置网页任务。完成后点文字定位，复制全文或导出 TXT/SRT。

## 隐私与许可

无服务器、分析或持久化音频/文字。只有主动复制或导出才写出文字；浏览器和平台本身仍有常规网络及缓存行为。关闭侧栏释放会话。仅两个站点注入页面按钮，sidePanel 用于界面，activeTab / tabCapture 用于用户授权的标签音频。所有扩展代码、WASM、VAD 和两种模型随包提供，增加约 70 MiB，换取无首次联网和固定版本。

本项目与 [tinyasr 及模型](https://github.com/dkaraush/tinyasr) 使用 [Apache-2.0](LICENSE)，Silero VAD 使用 [MIT](extension/SILERO-LICENSE.txt)。版本、训练集署名、改动和第三方出处见 [NOTICE](extension/NOTICE)，分发时保留。开发测试见 [验收记录](VERIFICATION.md)。
