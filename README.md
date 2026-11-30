<h1 align="center">Tdarr plugins</h1>

<p align="center">
  <a href="https://github.com/Smiiiles/tdarr-plugins/releases/latest"><img src="https://img.shields.io/github/v/release/Smiiiles/tdarr-plugins" alt="Latest release"></a>
  <a href="https://github.com/Smiiiles/tdarr-plugins/stargazers"><img src="https://img.shields.io/github/stars/Smiiiles/tdarr-plugins" alt="GitHub stars"></a>
  <a href="https://github.com/Smiiiles/tdarr-plugins/commits/main"><img src="https://img.shields.io/github/last-commit/Smiiiles/tdarr-plugins" alt="Last commit"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Smiiiles/tdarr-plugins" alt="License"></a>
  <a href="https://ko-fi.com/smiiles"><img src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white" alt="Support on Ko-fi"></a>
</p>

Classic Tdarr plugins for a home media server: AMD/Intel VAAPI HEVC transcoding with Opus audio, track titles, filename cleanup and safety checks against bloated or broken output.

Built for and tested on my own Tdarr setup (Linux, Docker, AMD RX 480).

## Plugins

| Plugin | Stage | What it does |
| --- | --- | --- |
| `Custom_Hardlink_Filter` | Pre-processing | Skips files with more than one hardlink (torrent still seeding) and logs them for a later requeue. Cache files bypass the check. |
| `Custom_Image_Removal` | Pre-processing | Removes embedded image streams (cover art etc.) without requeueing. |
| `Custom_Language_Filter` | Pre-processing | Filters on audio track languages. See the description in the plugin for the exact rules. |
| `Combined_HEVC_Opus_Transcode` | Pre-processing | Single pass: bitrate filter, VAAPI HEVC 8-bit video encode and Opus audio encode. |
| `Custom_Set_Video_Title` | Pre-processing | Sets the video track title from the filename and post-transcode bitrate, sets audio track titles to bitrate (plus layout if Atmos) and backfills missing subtitle language tags. Uses `mkvpropedit`. |
| `Clean_Media_Renames` | Post-processing | Rebuilds the filename as `Title - SxxExx - Episode (Source-Resolution HDR Codec Audio)` and tells Sonarr/Radarr to rescan. |
| `Custom_File_Size_Check` | Pre-processing | Checks the source for corruption and the new file size against the original. On failure it writes a hidden `TDARR_SIZE_FAIL` container tag so the transcode plugin skips the file for good, instead of looping. |
| `Custom_Modified_Date_Filter` | Pre-processing | Filters files by modified date. Cache files bypass the check. |
| `Custom_Opus_Adaptive_Surround` | Pre-processing | Standalone Opus audio transcoder with bitrate based on channel layout. |
| `HEVC_Bitrate_Filter` | Pre-processing | Skips HEVC files that are already efficiently encoded for their resolution and HDR status. |

## Stack order I use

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

- Tdarr with classic plugin stacks (tested on 3.10.00)
- A VAAPI capable GPU exposed to the container (`/dev/dri/renderD128`). HDR 10-bit sources are not re-encoded, because older AMD cards like the RX 480 only encode 8-bit HEVC.
- `ffmpeg` and `ffprobe` (included in the Tdarr image)
- `mkvpropedit` from MKVToolNix
- `exiftool` for the corruption check

## Installing it

On the Docker host. It copies the plugins into both folders of the container named `tdarr` and warns about missing tools:

~~~
curl -fsSL https://github.com/Smiiiles/tdarr-plugins/releases/latest/download/install.sh | bash
~~~

For another container name, or `--deps` to also install mkvtoolnix and exiftool inside the container (gone again when the container is recreated):

~~~
curl -fsSL https://github.com/Smiiiles/tdarr-plugins/releases/latest/download/install.sh | bash -s -- mytdarr --deps
~~~

By hand: copy the `.js` files into **both** plugin folders inside the Tdarr container:

~~~
/app/server/Tdarr/Plugins/Local/
/app/Tdarr_Node/assets/app/plugins/Local/
~~~

No restart is needed. Add the plugins to your library's transcode stack.

Keep backup copies **outside** `Local/`. Tdarr 3.10 reads every file in that folder, and a `.bak` copy with the same plugin id makes the plugin show up as "Read error" in the stack.

## Clean_Media_Renames inputs

| Input | Example |
| --- | --- |
| `sonarr_url` | `http://192.168.1.10:8989` |
| `sonarr_api_key` | Sonarr > Settings > General > Security |
| `radarr_url` | `http://192.168.1.10:7878` |
| `radarr_api_key` | Radarr > Settings > General > Security |

Leave a pair empty to skip that app. The plugin uses the Sonarr/Radarr history to find the release source for the filename, and triggers a rescan after renaming so the file does not show as missing.

## A few notes

- This is a side project, maintained when time allows. Bug reports and pull requests are welcome. If something breaks, say which plugin, your Tdarr version and GPU, and include the job report. That helps a lot when trying to reproduce it.

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to get started. Everyone taking part in the project is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Support

If it's useful to you, starring the repo or buying me a coffee on [Ko-fi](https://ko-fi.com/smiiles) helps keep it going.

Questions, bugs or feature requests: open an [issue](https://github.com/Smiiiles/tdarr-plugins/issues), or email [smiles.foil072@passinbox.com](mailto:smiles.foil072@passinbox.com).

## License

GPL-3.0, see [LICENSE](LICENSE).

Written with Claude Opus 5.5 (Medium).
