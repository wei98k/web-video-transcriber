# Web Video Transcriber

[中文](README.md) | [Verification](VERIFICATION.md)

Chrome desktop 116+, MV3, Simplified Chinese and English. Version 0.2 has been tested with isolated fixtures only. Full online acceptance is pending.

YouTube: open www.youtube.com/watch?v=… or /shorts/… directly and click 转文字. Showing tracks, visible player captions or tabCapture only (all tab audio; authorize via toolbar). No media requests or fast mode on new sites. Restart on video changes; refresh detail pages reached from unmatched SPA routes. No live, age-gated or restricted content. Detection depends on visible markers; stop at any restriction.

TikTok: www.tiktok.com/@creator/video/numericID detail pages only. Showing tracks or visible player subtitles first, otherwise real-time local captureStream with tabCapture fallback. No home, profile or live routes.

Xiaohongshu: www.xiaohongshu.com/explore/noteID and /discovery/item/noteID video notes with a visible detail player only. No photo notes or home feed. Same captions and real-time audio options as TikTok.

## Install from GitHub

With access to the [private repository](https://github.com/wei98k/web-video-transcriber), select Code → Download ZIP and extract. Open `chrome://extensions`, enable Developer mode, click Load unpacked and select **extension** (contains manifest.json), not the repository root. Keep the folder in place. No build, keys or first-run downloads. Reload the extension and refresh open video pages after updating.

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
