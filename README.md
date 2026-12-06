<h1 align="center">Tdarr plugins</h1>

<p align="center">
  <a href="https://github.com/Smiiiles/tdarr-plugins/releases/latest"><img src="https://img.shields.io/github/v/release/Smiiiles/tdarr-plugins" alt="Latest release"></a>
  <a href="https://github.com/Smiiiles/tdarr-plugins/stargazers"><img src="https://img.shields.io/github/stars/Smiiiles/tdarr-plugins" alt="GitHub stars"></a>
  <a href="https://github.com/Smiiiles/tdarr-plugins/commits/main"><img src="https://img.shields.io/github/last-commit/Smiiiles/tdarr-plugins" alt="Last commit"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Smiiiles/tdarr-plugins" alt="License"></a>
  <a href="https://ko-fi.com/smiiles"><img src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white" alt="Support on Ko-fi"></a>
</p>

Tdarr plugins for a home media server: VAAPI HEVC transcoding with Opus audio, track titles, filename cleanup and safety checks against bloated or broken output. Most of them come both as classic plugins for plugin stacks and as flow plugins for Tdarr Flows.

Built for and tested on my own setup: Tdarr 3.11.00 in Docker on Linux, AMD RX 480.

## Plugins

| Plugin | Classic | Flow | What it does |
| --- | :-: | :-: | --- |
| Hardlink Filter | ✓ | ✓ | Skips files with more than one hardlink (torrent still seeding) and logs them for a later requeue. |
| Modified Date Filter | ✓ | | Skips files by modified date. In a flow, run it (or the community `Tdarr_Plugin_tsld_filter_modified_date`) with Tdarr's Run Classic Filter Plugin. |
| HEVC Bitrate Filter | ✓ | ✓ | Decides if the video is worth re-encoding from its codec, resolution, HDR and bitrate. Keeps Dolby Vision, HDR10+, 10-bit and AV1 sources. |
| Image Removal | ✓ | | Removes embedded cover art and other image streams. In a flow, use Tdarr's Remove Stream By Property on video codec `mjpeg,png`. |
| Audio Language Filter | ✓ | ✓ | Keeps one audio stream per language, preferring lossless. |
| Adaptive Opus Audio Transcoder | ✓ | ✓ | Copies or transcodes each audio stream to Opus, with the bitrate based on codec, bitrate and channel layout. |
| VAAPI HEVC + Opus Transcode | ✓ | | Bitrate filter, VAAPI HEVC 8-bit encode and Opus audio in one pass. In a flow, use Tdarr's Set Video Encoder with the plugins above. |
| Set Video & Audio Track Titles | ✓ | ✓ | Sets the video track title from the filename and bitrate, audio track titles to bitrate (plus layout if Atmos) and backfills missing subtitle language tags. Uses `mkvpropedit`, in place. |
| Clean Media Renames | ✓ | ✓ | Rebuilds the filename as `Title - SxxExx - Episode (Source-Resolution HDR Codec Audio)` and tells Sonarr/Radarr to rescan. |
| File Size Check | ✓ | ✓ | Checks the source for corruption and the new file size against the original. On failure it writes a hidden `TDARR_SIZE_FAIL` tag so the file is skipped for good instead of looping. |

Classic plugins are in [classic/](classic), flow plugins in [flow/](flow).

## What they replace

Existing Tdarr plugins that do the same job, alone or chained together. Where it says what they can't do, that's the gap the plugin fills.

- **Hardlink Filter:** Check For Hardlinks (can't log skipped files)
- **Modified Date Filter:** `Tdarr_Plugin_tsld_filter_modified_date` (same check, but it also filters Tdarr's cache files, so a file that was just transcoded earlier in the stack counts as 0 days old and gets stopped. This one lets cache files through.)
- **HEVC Bitrate Filter:** A combo of Check Video Resolution, Check Video Bitrate, Check HDR, Check 10 Bit and Check Video Codec
- **Image Removal:** Remove Stream By Property
- **Audio Language Filter:** Remove Stream By Property (drops languages but can't pick the best stream)
- **Adaptive Opus Audio Transcoder:** A combo of Check Audio Codec, Check Audio Bitrate and Check Channel Count (per file, not per stream)
- **VAAPI HEVC + Opus Transcode:** A combo of Set Video Encoder and everything the plugins above replace
- **Set Video & Audio Track Titles:** Nothing, it's an entirely new feature. Run MKVPropEdit takes no arguments and only adds track statistics tags.
- **Clean Media Renames:** A combo of Rename File, Apply Radarr Or Sonarr Naming Policy and Notify Radarr Or Sonarr
- **File Size Check:** A combo of Compare File Size Ratio, Run Health Check, Check Streams Count, Compare File Duration Ratio and Check Video Bitrate

## Upstream

The flow plugins are submitted to the official [Tdarr_Plugins](https://github.com/HaveAGitGat/Tdarr_Plugins) repo. Once merged they show up under Community in the flow editor and the local copies from here aren't needed anymore.

- [#1067](https://github.com/HaveAGitGat/Tdarr_Plugins/pull/1067) Audio Language Filter and Adaptive Opus Audio Transcoder
- [#1068](https://github.com/HaveAGitGat/Tdarr_Plugins/pull/1068) Clean Media Renames
- [#1069](https://github.com/HaveAGitGat/Tdarr_Plugins/pull/1069) Set Video & Audio Track Titles
- [#1071](https://github.com/HaveAGitGat/Tdarr_Plugins/pull/1071) HEVC Bitrate Filter

File Size Check stays here only. Its upstream PR ([#1072](https://github.com/HaveAGitGat/Tdarr_Plugins/pull/1072)) was closed, since existing nodes like Compare File Size Ratio and Run Health Check cover most of it.

The Hardlink Filter flow plugin stays here only. Tdarr already has [Check For Hardlinks](https://github.com/HaveAGitGat/Tdarr_Plugins/pull/948), but it can't log the skipped files for a later requeue.

## Flow I use

My movie and TV libraries run this flow. The anime flow is the same with quality 19 and a 25% lower size bound.

1. Input File
2. Hardlink Filter. Output 2 is left unconnected, so hardlinked files end the flow here.
3. Begin Command
4. Remove Stream By Property: video codec `mjpeg,png` (cover art)
5. Reorder Streams
6. Set Container: `mkv`
7. Audio Language Filter
8. Adaptive Opus Audio Transcoder
9. HEVC Bitrate Filter. Output 2 skips the video encode and goes straight to Execute.
10. Set Video Encoder: HEVC, VAAPI, quality 20
11. Execute
12. File Size Check, bounds 38-105%. Output 2 goes to Fail Flow, which keeps the original.
13. Replace Original File
14. Clean Media Renames
15. Set Video & Audio Track Titles

## Classic stack

The stack I used before moving to flows:

1. `Custom_Hardlink_Filter`
2. `Custom_Image_Removal`
3. Community: `Tdarr_Plugin_lmg1_Reorder_Streams`
4. Community: `Tdarr_Plugin_MC93_Migz1Remux`
5. `Custom_Language_Filter`
6. `Combined_HEVC_Opus_Transcode`
7. `Custom_Set_Video_Title`
8. `Clean_Media_Renames`
9. `Custom_File_Size_Check`

## Requirements

- Tdarr with plugin stacks or Flows (tested on 3.11.00)
- A VAAPI capable GPU exposed to the container (`/dev/dri/renderD128`). HDR 10-bit sources are not re-encoded, because older AMD cards like the RX 480 only encode 8-bit HEVC.
- `ffmpeg` and `ffprobe` (included in the Tdarr image)
- `mkvpropedit` from MKVToolNix

## Installing it

Run this on the Docker host. It copies the classic and flow plugins into the server and node folders of the container named `tdarr`, and warns about missing tools:

~~~
curl -fsSL https://github.com/Smiiiles/tdarr-plugins/releases/latest/download/install.sh | bash
~~~

Options: a container name, `--classic` or `--flow` to install only one kind, and `--deps` to also install mkvtoolnix inside the container (gone again when the container is recreated):

~~~
curl -fsSL https://github.com/Smiiiles/tdarr-plugins/releases/latest/download/install.sh | bash -s -- mytdarr --flow --deps
~~~

No restart is needed. Classic plugins go in a library's transcode stack. Flow plugins are under Local in the flow editor.

### By hand

Classic: copy the files in `classic/` into **both** folders inside the Tdarr container:

~~~
/app/server/Tdarr/Plugins/Local/
/app/Tdarr_Node/assets/app/plugins/Local/
~~~

Keep backup copies **outside** `Local/`. Tdarr reads every file in that folder, and a `.bak` copy with the same plugin id makes the plugin show up as "Read error" in the stack.

Flow: copy what's inside `flow/` (the category folders) into **both** of these, keeping the folder structure:

~~~
/app/server/Tdarr/Plugins/FlowPlugins/LocalFlowPlugins/
/app/Tdarr_Node/assets/app/plugins/FlowPlugins/LocalFlowPlugins/
~~~

The node also needs each flow plugin at `LocalFlowPlugins/<plugin>/<version>/index.js`, without the category folder and with one `../` less in every `require(...)` path. The install script does this for you.

## Clean Media Renames inputs

Both versions take the same Sonarr/Radarr inputs:

| Input | Example |
| --- | --- |
| `sonarr_url` | `http://192.168.1.10:8989` |
| `sonarr_api_key` | Sonarr > Settings > General > Security |
| `radarr_url` | `http://192.168.1.10:7878` |
| `radarr_api_key` | Radarr > Settings > General > Security |

Leave a pair empty to skip that app. The plugin uses the Sonarr/Radarr history to find the release source for the filename, and triggers a rescan after renaming so the file does not show as missing.

## Notes

- Built for my own setup and fixed when I have time. Issues and pull requests are welcome. If something breaks, say which plugin, classic or flow, your Tdarr version and GPU, and include the job report. That helps a lot when trying to reproduce it.

## Changelog

Every release is listed in [CHANGELOG.md](CHANGELOG.md), which follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to get started. Everyone taking part in the project is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Support

If it's useful to you, starring the repo or buying me a coffee on [Ko-fi](https://ko-fi.com/smiiles) helps keep it going.

Questions, bugs or feature requests: open an [issue](https://github.com/Smiiiles/tdarr-plugins/issues), or email [smiles.foil072@passinbox.com](mailto:smiles.foil072@passinbox.com).

## License

GPL-3.0, see [LICENSE](LICENSE).

Written with Claude Opus 5.5.
