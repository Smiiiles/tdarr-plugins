# Contributing

Thanks for wanting to help. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug

Open an [issue](https://github.com/Smiiiles/tdarr-plugins/issues). Describe what you did, what you expected and what happened instead. Also say which plugin, your Tdarr version and GPU, and include the job report. Leave out paths, IPs, keys or anything else you don't want public.

## Making a change

1. Fork the repo and branch off `main`.
2. Install your copy from the clone into a test Tdarr container, then run the plugin on a small test library, including files it should skip:

   ~~~
   ./install.sh <container>
   ~~~

3. Check the syntax:

   ~~~
   for f in classic/*.js flow/*/*/*/index.js; do node --check "$f"; done
   ~~~

4. If users will notice the change, add a line under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md).
5. Open a pull request that says what changed and how you tested it.

Open an issue first for bigger changes or new features, so we can agree on the approach before you spend time on it.

The flow plugins, except Hardlink Filter, come from the upstream pull requests listed in the README. Once those are merged, fix bugs in [Tdarr_Plugins](https://github.com/HaveAGitGat/Tdarr_Plugins) too.

## Be careful with

These can ruin media files:

- anything that deletes or replaces media files
- ffmpeg arguments that could produce broken or bloated output

Say in the pull request if your change touches any of these, and why.

## License

By contributing, you agree that your contributions are licensed under the GPL-3.0, the same as the rest of the project.

If you contribute code or text you didn't write, say where it's from and make sure its license allows it.
