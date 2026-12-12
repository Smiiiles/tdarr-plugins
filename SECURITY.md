# Security policy

## Supported versions

Only the latest release gets fixes.

## Scope

This covers the classic and flow plugin JavaScript files and `install.sh` in this repository, especially command execution, ffmpeg argument handling and file deletion or renaming.

Report vulnerabilities in Tdarr, Node.js, ffmpeg or HandBrake to those projects instead, unless the issue comes from how a plugin here invokes them.

## Verifying releases

No compiled binaries are shipped. Release assets include GitHub build provenance attestations and a `SHA256SUMS` file.

- **Attestation:** `gh attestation verify <file> -R Smiiiles/tdarr-plugins`
- **Checksum:** compare the file's SHA-256 hash against `SHA256SUMS` on the release page

## Reporting a vulnerability

Please don't open a public issue. Use one of these instead:

- **GitHub:** open the Security tab and click Report a vulnerability. This creates a private advisory that only you and I can see.
- **Email:** smiles.foil072@passinbox.com

Include what's affected, how to reproduce it and what an attacker could do with it. Confirmed issues get fixed in a new release, and you get credited in the advisory unless you'd rather stay anonymous.
