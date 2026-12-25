# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.4.0] - 2026-12-25

If you use Fill Subtitle Languages & Measure ASS Size in a flow, replace it with the two new plugins below. The installer doesn't remove the old one, so existing flows keep working until you do.

### Added

- Fill Subtitle Languages (flow): the language half of the old plugin, unchanged.
- Check ASS Subtitle Size (flow): the measuring half. Files with small subtitles now get their own output, and the result is stored in the flow variables `assSubtitleRatio` and `assSubtitleSmall`.

### Changed

- Check ASS Subtitle Size measures every language by default, instead of only English and Swedish.
- Check ASS Subtitle Size only writes the `TDARR_SUB_RATIO` and `TDARR_SUB_SMALL` tags when Write MKV Tags is on. It's off by default. Files that already have the tags are measured again instead of skipped.

### Removed

- Fill Subtitle Languages & Measure ASS Size (flow), split into the two plugins above.

## [1.3.1] - 2026-12-23

Update if you use Clean Media Renames as a flow plugin. Version 1.3.0 could cut words from a title, and the rename is permanent.

### Changed

- Clean Media Renames (flow): `{edition-Final Cut}` becomes `{Final Cut}`, and IDs like `{imdb-tt1234567}` stay after the year.
- Set Video & Audio Track Titles (flow): bitrates below 1 Mbps are written in kbps, instead of only those below 700 kbps. IDs like `{imdb-tt1234567}` are left out of the title.

### Fixed

- Clean Media Renames (flow): titles like `Deal With It`, `Mad Max`, `Charlotte's Web` and `[REC]` are no longer cut.
- Clean Media Renames (flow): SDR video no longer keeps an HDR label from the old filename, and HDR10+ is read from MediaInfo or the filename.
- Set Video & Audio Track Titles (flow): titles like `Charlotte's Web`, `[REC]` and `1917` are written in full.

## [1.3.0] - 2026-12-22

If you use the flow plugins, check two defaults after updating: Rescan After Rename in Clean Media Renames is now off, and Primary Languages is now only `eng`.

### Added

- Fill Subtitle Languages & Measure ASS Size as a flow plugin. The subtitle part of Set Video & Audio Track Titles (flow) moved here.
- Clean Media Renames (flow): an edition gets its own `{Edition}` part in the name.
- Set Video & Audio Track Titles (flow): title templates, and Refresh Track Statistics First, so the bitrates are right after a transcode. It reads the whole file once and can be turned off.
- Audio Language Filter (flow): a Prefer setting (lossless, channels or bitrate). Commentary and descriptive tracks rank last.

### Changed

- Clean Media Renames (flow): Rescan After Rename is off by default, and Primary Languages is `eng` instead of `eng,swe`.
- Set Video & Audio Track Titles (flow): audio titles include the language, and the channel layout is added to every track by default instead of only Atmos tracks.
- Audio Language Filter (flow) is now called Keep Best Audio Stream Per Language in the flow editor.

### Fixed

- File Size Check: tags on chapters and attachments are kept when a file is tagged with `TDARR_SIZE_FAIL`. If the existing tags can't be read the file is not tagged, instead of losing them.
- HEVC Bitrate Filter (flow) and VAAPI HEVC + Opus Transcode: the video is kept when the HDR10+ check can't read any frames, instead of being treated as not HDR10+.
- HEVC Bitrate Filter (flow): Dolby Vision is also recognised by the codec tag in MP4 files, and the HDR10+ check skips cover art.
- Set Video & Audio Track Titles (classic): season, chapter and binary tags are kept when the subtitle size is written.
- Adaptive Opus Audio Transcoder (flow): never transcodes its own output again, and keeps the tags of the other streams.
- Clean Media Renames (flow): handles short names like `Show.Name.S01E02.mkv` and editions before the year, and doesn't overwrite another file that already has the new name.

## [1.2.3] - 2026-12-03

### Fixed

- File Size Check fails the check when a file size is missing, instead of passing it.

## [1.2.2] - 2026-12-03

### Fixed

- `install.sh` also copies flow plugins into the node's flat `LocalFlowPlugins/<plugin>/<version>/` layout, so the node finds them.

## [1.2.1] - 2026-12-03

### Changed

- File Size Check uses Tdarr's own scan data, so exiftool is no longer needed. `--deps` only installs mkvtoolnix now.

## [1.2.0] - 2026-12-03

### Added

- Hardlink Filter as a flow plugin. Unlike Tdarr's Check For Hardlinks it logs the skipped files, so they can be requeued later.

## [1.1.0] - 2026-12-03

### Added

- Flow plugins: HEVC Bitrate Filter, Audio Language Filter, Adaptive Opus Audio Transcoder, Set Video & Audio Track Titles, Clean Media Renames and File Size Check. They show up under Local in the flow editor.
- `install.sh` installs classic and flow plugins. `--classic` or `--flow` installs only one kind.

### Changed

- Classic plugins moved to `classic/`.

## [1.0.0] - 2026-11-29

### Added

- First release: ten classic plugins for Tdarr's transcode stack and an `install.sh` that copies them into the container.

[unreleased]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.4.0...HEAD
[1.4.0]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.2.3...v1.3.0
[1.2.3]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.2.2...v1.2.3
[1.2.2]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Smiiiles/tdarr-plugins/releases/tag/v1.0.0
