// tdarrSkipTest
const details = () => ({
  id: 'Tdarr_Plugin_Custom_File_Size_Check',
  Stage: 'Pre-processing',
  Name: 'Custom - File Size Check',
  Type: 'Video',
  Operation: 'Transcode',
  Description: 'Checks source for corruption (missing video or audio stream, exiftool scan errors, stream/container duration mismatch, implausibly low bitrate for resolution) and checks new file size against the original on every cycle (regardless of whether a transcode occurred). If corruption is detected, or the result falls outside the specified bounds, writes a hidden TDARR_SIZE_FAIL container tag (invisible in Jellyfin) instead of throwing, so the Combined_HEVC_Opus_Transcode plugin will permanently skip re-encoding this file on future cycles. Prevents repeated bloat/shrink failures, infinite reprocessing loops, and silent pass-through of corrupted sources.',
  Version: '2.2',
  Tags: 'post-processing,filter',
  Inputs: [
    {
      name: 'upperBound',
      type: 'number',
      defaultValue: 110,
      inputUI: { type: 'text' },
      tooltip: 'Upper bound % size for the new file. E.g. 110 means error if new file is larger than 110% of original.',
    },
    {
      name: 'lowerBound',
      type: 'number',
      defaultValue: 40,
      inputUI: { type: 'text' },
      tooltip: 'Lower bound % size for the new file. E.g. 40 means error if new file is smaller than 40% of original.',
    },
  ],
});

const plugin = (file, librarySettings, inputs, otherArguments) => {
  const lib = require('../methods/lib')();
  inputs = lib.loadDefaultValues(inputs, details);

  const response = {
    processFile: false,
    preset: '',
    handBrakeMode: false,
    FFmpegMode: true,
    reQueueAfter: true,
    infoLog: '',
  };

  const { spawnSync } = require('child_process');
  const fs = require('fs');

  const origFile = otherArguments.originalLibraryFile;

  const tagOriginal = (tagName, reasonTagName, reason) => {
    const tmpTagFile = origFile.file + '.tdarr_tags.xml';
    if (fs.existsSync(tmpTagFile)) fs.unlinkSync(tmpTagFile);
    let kept = '';
    const ex = spawnSync('mkvextract', [origFile.file, 'tags', tmpTagFile]);
    // mkvextract exits with 1 on warnings and writes no file when there are no tags
    if (ex.status !== 0 && ex.status !== 1) {
      response.infoLog += 'Not tagging the original: its existing tags could not be read, and tagging would remove them.\n';
      return;
    }
    if (fs.existsSync(tmpTagFile)) {
      const strip = new RegExp('<Simple>\\s*<Name>(' + tagName + '|' + reasonTagName + ')</Name>[\\s\\S]*?</Simple>\\s*', 'g');
      const blocks = fs.readFileSync(tmpTagFile, 'utf8').match(/<Tag>[\s\S]*?<\/Tag>/g) || [];
      kept = blocks.filter((t) => !/<TrackUID>/.test(t)).map((t) => t.replace(strip, '')).filter((t) => /<Simple>/.test(t)).join('\n');
    }
    const esc = String(reason).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE Tags SYSTEM "matroskatags.dtd">\n<Tags>\n' + kept + '\n  <Tag>\n    <Simple>\n      <Name>' + tagName + '</Name>\n      <String>1</String>\n    </Simple>\n    <Simple>\n      <Name>' + reasonTagName + '</Name>\n      <String>' + esc + '</String>\n    </Simple>\n  </Tag>\n</Tags>\n';
    fs.writeFileSync(tmpTagFile, xml);
    spawnSync('mkvpropedit', [origFile.file, '--tags', 'global:' + tmpTagFile]);
    fs.unlinkSync(tmpTagFile);
  };

  // --- Corruption check runs first, before size math, since a corrupted
  // source with no video stream produces zero transcode and a 100% size
  // ratio that would otherwise sail straight past the size bound checks.
  const detectCorruption = () => {
    const reasons = [];
    const streams = (origFile.ffProbeData && origFile.ffProbeData.streams) || [];

    // #1: missing video stream
    if (origFile.meta && origFile.meta.Error) {
      reasons.push(`ExifTool scan error: ${origFile.meta.Error}`);
    }

    const hasVideoStream = streams.some((s) => s.codec_type === 'video');

    if (!hasVideoStream || origFile.fileMedium !== 'video' || !origFile.video_codec_name) {
      reasons.push(
        `No video stream detected in source (fileMedium=${origFile.fileMedium || 'unknown'}, `
        + `video_codec_name=${origFile.video_codec_name || 'none'}, `
        + `ffProbe video streams=${streams.filter((s) => s.codec_type === 'video').length})`
      );
    }

    // #2: per-stream duration vs container duration mismatch (>50% off)
    const containerDuration = parseFloat(
      origFile.ffProbeData && origFile.ffProbeData.format && origFile.ffProbeData.format.duration
    );
    if (containerDuration && containerDuration > 0) {
      streams.forEach((s) => {
        if ((s.codec_type === 'video' || s.codec_type === 'audio') && s.duration) {
          const streamDuration = parseFloat(s.duration);
          if (streamDuration > 0) {
            const diffRatio = Math.abs(streamDuration - containerDuration) / containerDuration;
            if (diffRatio > 0.5) {
              reasons.push(
                `Stream duration mismatch: ${s.codec_type} stream index ${s.index} duration=`
                + `${streamDuration.toFixed(1)}s vs container duration=${containerDuration.toFixed(1)}s `
                + `(${(diffRatio * 100).toFixed(0)}% diff)`
              );
            }
          }
        }
      });
    }

    // #3: implausibly low bitrate for declared resolution. Thresholds are
    // set deliberately low so no legitimate encode should ever trip this.
    const videoStream = streams.find((s) => s.codec_type === 'video');
    if (videoStream) {
      const height = videoStream.height || 0;
      let bitrateKbps = null;

      if (videoStream.bit_rate) {
        bitrateKbps = parseInt(videoStream.bit_rate, 10) / 1000;
      } else if (
        origFile.ffProbeData && origFile.ffProbeData.format && origFile.ffProbeData.format.bit_rate
      ) {
        // Fallback to overall container bitrate (includes audio too, so
        // this is intentionally more forgiving than a pure video figure).
        bitrateKbps = parseInt(origFile.ffProbeData.format.bit_rate, 10) / 1000;
      }

      if (bitrateKbps !== null && bitrateKbps > 0) {
        let floorKbps = 80;
        if (height >= 2000) floorKbps = 1500;
        else if (height >= 1000) floorKbps = 400;
        else if (height >= 500) floorKbps = 150;

        if (bitrateKbps < floorKbps) {
          reasons.push(
            `Video bitrate implausibly low: ${bitrateKbps.toFixed(0)}kbps for height=${height}px `
            + `(floor=${floorKbps}kbps)`
          );
        }
      }
    }

    // #4: no audio stream. Every library file should carry at least one
    // audio track; a video-only file is a broken release or a bad remux.
    if (!streams.some((s) => s.codec_type === 'audio')) {
      reasons.push('No audio stream detected in source');
    }

    return reasons;
  };

  const corruptionReasons = detectCorruption();
  if (corruptionReasons.length > 0) {
    const reason = `Source appears corrupted: ${corruptionReasons.join('; ')}`;

    tagOriginal('TDARR_SIZE_FAIL', 'TDARR_SIZE_FAIL_REASON', reason);

    // Only delete file.file if it's a distinct cache/output file, never
    // the original source (no-transcode corrupted files share the path).
    if (file.file && file.file !== origFile.file) {
      try { fs.unlinkSync(file.file); } catch (e) { /* already gone / not critical */ }
    }

    throw new Error(reason);
  }

  if (!file.file_size || !origFile.file_size) {
    throw new Error('No file size to compare, failing the size check.');
  }

  const newSize = file.file_size;
  const oldSize = origFile.file_size;
  const ratio = parseInt((newSize / oldSize) * 100, 10);
  const sizeText = `New file has size ${newSize.toFixed(3)} MB which is ${ratio}% of original file size: ${oldSize.toFixed(3)} MB`;
  const getBound = (bound) => (bound / 100) * oldSize;

  // Read encode metadata tags written by Combined_HEVC_Opus_Transcode
  const readEncodeMetadata = () => {
    try {
      const tmpReadFile = file.file + '.tdarr_meta_read.xml';
      const result = spawnSync('mkvextract', [file.file, 'tags', tmpReadFile]);
      if (result.status !== 0 || !fs.existsSync(tmpReadFile)) return {};
      const xml = fs.readFileSync(tmpReadFile, 'utf8');
      fs.unlinkSync(tmpReadFile);
      const get = (name) => {
        const m = xml.match(new RegExp('<Name>' + name + '</Name>\\s*<String>([^<]+)</String>'));
        return m ? m[1].trim() : null;
      };
      return {
        cqp: get('TDARR_LAST_CQP'),
        encoder: get('TDARR_LAST_ENCODER'),
        src10bit: get('TDARR_LAST_SRC_10BIT'),
        srcBitrate: get('TDARR_LAST_SRC_BITRATE_MBPS'),
      };
    } catch (e) {
      return {};
    }
  };

  const encMeta = readEncodeMetadata();
  const encContext = [
    encMeta.cqp ? `CQP=${encMeta.cqp}` : null,
    encMeta.encoder ? `encoder=${encMeta.encoder}` : null,
    encMeta.src10bit !== null ? `10bit=${encMeta.src10bit}` : null,
    encMeta.srcBitrate ? `src=${encMeta.srcBitrate}Mbps` : null,
  ].filter(Boolean).join(' ');

  const failJob = (boundLabel, boundPct, comparisonText) => {
    const reason = `Output ${comparisonText} (${boundLabel}=${boundPct}%). ${sizeText}. ${encContext}`.trim();

    tagOriginal('TDARR_SIZE_FAIL', 'TDARR_SIZE_FAIL_REASON', reason);

    // Delete the bad output so it doesn't sit in cache forever.
    try { fs.unlinkSync(file.file); } catch (e) { /* already gone / not critical */ }

    // Throwing fails the job, which stops Tdarr from moving this file
    // over the original. The original is left exactly as it was.
    throw new Error(reason);
  };

  if (newSize > getBound(inputs.upperBound)) {
    failJob('upperBound', inputs.upperBound, 'exceeded upperBound');
  } else if (newSize < getBound(inputs.lowerBound)) {
    failJob('lowerBound', inputs.lowerBound, 'below lowerBound');
  } else {
    response.infoLog += `Size check passed. ${sizeText}\n`;
  }

  return response;
};

module.exports.details = details;
module.exports.plugin = plugin;
