# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

[unreleased]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.2.3...HEAD
[1.2.3]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.2.2...v1.2.3
[1.2.2]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/Smiiiles/tdarr-plugins/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Smiiiles/tdarr-plugins/releases/tag/v1.0.0
