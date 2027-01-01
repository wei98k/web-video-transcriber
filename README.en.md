# Web Video Transcriber

[中文](README.md) | [Verification](VERIFICATION.md)

Chrome desktop 116+, MV3, Simplified Chinese and English. Offline local-file recognition tested. Direct player capture was sampled on live Bilibili and Douyin videos, not tested end to end for full videos.

## Install from GitHub

With access to the [private repository](https://github.com/wei98k/web-video-transcriber), select Code → Download ZIP and extract. Open `chrome://extensions`, enable Developer mode, click Load unpacked and select **extension** (contains manifest.json), not the repository root. Keep the folder in place. No build, keys or first-run downloads. Reload the extension and refresh open video pages after updating.

## Use

Click the toolbar icon, select the speech language, then 本地文件 for local media. Use a short Chrome-decodable file up to 256 MiB; decoding uses memory proportional to duration. Some containers/codecs will not work.

On standard video detail pages at www.bilibili.com or www.douyin.com (also modal_id), play an authorized public video at normal speed. Click 转文字 on the page or 转写当前视频 in the panel. Use only unrestricted content; stop at login or verification. No DRM, paid or membership content, signature handling, media downloads, batch extraction or other sites.

The source label indicates a showing native subtitle track, matched visible player subtitles at startup (sampled, approximate timings), live player audio via captureStream, or tabCapture in that order. No OCR; custom or burned-in subtitles may be missed. Live modes start at the current position and can miss the beginning. Buffering and mute can affect timestamps. Tab capture includes **all tab sounds** and routes them back to speakers. If permission fails, click the toolbar icon on that tab and retry.

Keep the panel open and video playing. Results arrive in blocks. 结束并整理 flushes the tail; 取消 discards the task. Switching videos/tabs or refreshing resets web work. Click completed text to seek, 复制全文 to copy or TXT/SRT to export.

## Privacy and licenses

No backend, telemetry or persistent audio/transcript storage. Text leaves memory only on explicit copy/export. Sites and the browser retain their own networking and caching behavior. Scripts match only the two sites; sidePanel provides UI, activeTab and tabCapture enable user-authorized tab audio. All executable code and both models ship locally (~70 MiB extra for offline operation and reproducibility).

This project and [tinyasr including models](https://github.com/dkaraush/tinyasr) use [Apache-2.0](LICENSE); Silero VAD uses [MIT](extension/SILERO-LICENSE.txt). Retain the licenses and [NOTICE](extension/NOTICE) with upstream revision, changes and dataset credits.
