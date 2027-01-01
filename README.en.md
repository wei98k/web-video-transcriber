# Web Video Transcriber

[中文](README.md) | [Verification](VERIFICATION.md)

Chrome desktop 116+, MV3. The following online checks apply to ea5b2a1, not every player on each site.

YouTube: real-time English speech on an ordinary watch page worked for over two minutes without toolbar authorization. Wait for ads to finish. **Shorts transcription is not supported yet**: the sample had audio but no speech was detected. Turn on captions manually and restart if desired; the disabled-caption hint did not appear in our check. No caption API requests or setting changes.

TikTok: English speech on ordinary www.tiktok.com/@creator/video/numericID detail pages is supported. Two lessons completed; short words and pronunciation examples can be misrecognized. No home, profile or live routes.

Xiaohongshu: **currently unsupported**. Both discovery samples used unbounded MediaStream players. Live content could not be ruled out; neither was transcribed. Finite-duration fixtures do not establish online support.

Select Simplified Chinese (default) or English manually in 语音语言. Other languages are unsupported. There is no automatic language detection or specific unsupported-language warning. A mismatch can produce incorrect text or a no-speech message with a language-switch hint.

These sites use showing tracks or visible captions first, then captureStream with whole-tab capture as a fallback. No direct media requests or fast mode. Restart after switching videos; refresh a detail page if the button is absent after in-site navigation. Direct audio needs no toolbar gesture, but playback under screen lock was not tested. Keep the computer awake, playback running and panel open. Authorization or save dialogs can require user action. Stop at restrictions; no live, encrypted or gated content.

Some Bilibili videos support fast transcription without playback. Other ordinary videos require real-time playback, as did the Douyin samples. Access restrictions stop processing. SRT export was not checked in the latest round; see [earlier tests](VERIFICATION.md).

## Development reloads

The reload tool and background probe are for source development only and excluded from distribution builds. Reloading under screen lock was verified; playback and transcription under screen lock were not.

Normal reload skips the same build. After upgrading legacy builds normally, use `pnpm exec node dev.mjs reload ID --force` only for an intentional same-build reload. Status includes the worker's in-memory boot ID and installation event. A natural wake can change the ID; force requires acceptance, a different ID and an update event. The permission gate still applies.

The owner manually reloads once to bootstrap. On macOS with Chrome already running, automation previously authorized and this checkout loaded unpacked, finish tasks first and run `fnm use`, then `pnpm exec node dev.mjs status ID` or `pnpm exec node dev.mjs reload ID` with the actual extension ID. Refresh existing video tabs separately. Before each future extension commit run `pnpm exec node dev.mjs stamp` and commit the stamp together with the change. The CLI opens a temporary internal page, resolves Chrome's loaded version_name to its introducing commit using full Git history, and checks the checkout. Keep the tree clean and unchanged throughout. Manifest differences except versions block reload; obtain consent before manual intervention. Only `pnpm exec node dev.mjs pack release.zip` produces the distribution archive without the developer page and stamp. Do not distribute the source ZIP as a release. See Verification for lock-screen limitations.

## Install from GitHub

With access to the [repository](https://github.com/wei98k/web-video-transcriber), select Code → Download ZIP and extract. Open `chrome://extensions`, enable Developer mode, click Load unpacked and select **extension** (contains manifest.json), not the repository root. Keep the folder in place. No build, keys or first-run downloads. Reload the extension and refresh open video pages after updating.

## Use

Click the toolbar icon, select the speech language, then 本地文件 for local media. Use a short Chrome-decodable file up to 256 MiB; decoding uses memory proportional to duration. Some containers/codecs will not work.

On a standard detail page at www.bilibili.com or www.douyin.com (including modal_id), wait for the player to load. Click 转文字 on the page or 转写当前视频 in the panel. Use only authorized public videos. Stop at login, verification, trials, membership, payment or DRM. Automatic detection of such restrictions is incomplete. No signature generation, quality changes, unlocking, media export, batching or OCR.

The source label identifies the selected mode. Showing native subtitle tracks take priority, then visible player captions found at startup (sampled during playback with approximate timing). Burned-in, hidden, dynamic or custom captions can be missed.

Fast mode starts at zero without playback. Bilibili requires existing playback metadata, matching video/part, duration and a DASH track already requested by the player. No platform API calls. Douyin uses only the current player's currentSrc; interleaved video may require substantial media traffic. Only original HTTPS addresses on the designated CDNs are considered. No credentials, redirects or alternative URLs. Ambiguous network failures stop processing because they cannot be distinguished from rejected redirects.

Ordinary videos without a usable address (blob: or missing metadata), range support or compatible codec fall back to real time. Default: pause, rewind and prepare capture before playback. Uncheck 从头开始 beforehand to keep the current position. Play manually if prompted. Use normal speed. captureStream is preferred; if unavailable, tabCapture records **all tab sounds** and routes them back to speakers. Silence other sources. If denied, click the toolbar icon on that tab and retry. Buffering, muting, autoplay and capture latency may affect timing or lose words.

Keep the panel open. Progress and time remaining are estimates. Results arrive in blocks. 结束并整理 flushes live input; 取消 discards the task. Switching videos/tabs or refreshing resets web work. Click completed text to seek, 复制全文 to copy or TXT/SRT to export.

## Privacy and licenses

Bilibili fast mode uses an isolated content script under native CORS rules. It requires an existing successful request for the current track and readable HTTP 206 responses. Visible Content-Range values are always verified. Only when the initial field is unavailable can a clear single-track fragmented MP4 be checked against its initialization boxes, global sidx and individual fragments. This index path has only been tested in isolation. Refusals, redirects, CORS blocks, contradictory fields and unverifiable structures stop processing. The panel consumes bounded chunks over a private extension port.

A Douyin blob source uses live transcription with an estimated duration. No detected speech yields an explicit message. Keep normal speed; faster playback was an isolated experiment only.

Reload at chrome://extensions and review new permissions: scripting and www.bilibili.com read existing playback information on demand; *.bilivideo.com and *.douyinvod.com permit read-only media range GETs on rotating CDN subdomains. Beyond Bilibili and Douyin, button scripts match only the additional video paths above. sidePanel provides UI; activeTab and tabCapture enable authorized tab audio.

Fast mode requests up to 512 KiB at a time with no-store, keeping transient buffers and container indexes in memory. Roughly five seconds of PCM are acknowledged before the next block. No backend, telemetry, disk writes of media or persistent cache. Transcripts stay in memory unless copied or exported. Sites, the OS and browser have their own network and storage behavior. Code, WASM, VAD and models are bundled. Demuxing uses Mediabunny ([MPL-2.0](extension/MEDIA-LICENSE.txt), source in NOTICE).

This project and [tinyasr including models](https://github.com/dkaraush/tinyasr) use [Apache-2.0](LICENSE); Silero VAD uses [MIT](extension/SILERO-LICENSE.txt). Retain the licenses and [NOTICE](extension/NOTICE) with upstream revision, changes and dataset credits.
