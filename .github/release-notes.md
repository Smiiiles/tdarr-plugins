## Install

On the Docker host, with the container named `tdarr`:

    curl -fsSL https://github.com/Smiiiles/tdarr-plugins/releases/latest/download/install.sh | bash

Options: a container name, `--classic` or `--flow` to install only one kind, and `--deps` to also install mkvtoolnix inside the container:

    curl -fsSL https://github.com/Smiiiles/tdarr-plugins/releases/latest/download/install.sh | bash -s -- mytdarr --flow --deps

No restart is needed. Classic plugins go in a library's transcode stack. Flow plugins are under Local in the flow editor.

## What's new in $VERSION

$CHANGES

## Supported

Tdarr with classic plugin stacks or Flows (tested on 3.11.00), in Docker on Linux. The VAAPI transcode needs an AMD or Intel GPU at `/dev/dri/renderD128`. HDR and 10-bit sources are not re-encoded.

## Files

$FILES

**Full changelog:** [CHANGELOG.md](https://github.com/Smiiiles/tdarr-plugins/blob/main/CHANGELOG.md)
