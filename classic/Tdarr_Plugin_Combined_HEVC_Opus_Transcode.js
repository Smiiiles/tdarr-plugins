// tdarrSkipTest
const details = () => ({
  id: 'Tdarr_Plugin_Combined_HEVC_Opus_Transcode',
  Stage: 'Pre-processing',
  Name: 'Custom - VAAPI HEVC 8-bit + Opus Transcode',
  Type: 'Video',
  Operation: 'Transcode',
  Description: `  Single-pass combined plugin handling bitrate filtering, video transcoding, and audio transcoding.

  Video:
  - AV1 files: video copied, audio still processed
  - Files below bitrate floor skipped entirely
  - HEVC files below bitrate threshold: video copied, audio still processed
  - HEVC files above threshold: re-encoded via VAAPI (CQP value)
  - Non-HEVC files below threshold: video copied, audio still processed
  - Non-HEVC files above threshold: re-encoded via VAAPI (CQP value)
  - Thresholds (HEVC): 4K HDR >25Mbps, 4K SDR >20Mbps, 1080p HDR >12Mbps,
                1080p SDR >10Mbps, 720p >4Mbps, SD >2Mbps
  - Thresholds (non-HEVC): 4K HDR >20Mbps, 4K SDR >15Mbps, 1080p HDR >8Mbps,
                1080p SDR >6Mbps, 720p >3Mbps, SD >1.5Mbps

  Bitrate floor (skip entirely if below):
  - 4K HDR >12Mbps, 4K SDR >8Mbps
  - 1080p HDR >5Mbps, 1080p SDR >3Mbps
  - 720p HDR >2Mbps, 720p SDR >1.5Mbps
  - SD >0.8Mbps

  Audio:
  - Lossless (TrueHD, FLAC, ALAC, PCM) always transcoded to Opus
  - DTS family always transcoded to Opus
  - Stereo lossless/DTS: 160k
  - Stereo AAC/MP3/Vorbis/Opus: copy if <=256kbps, else 144k
  - Stereo AC3: copy if <=320kbps, 192k if >320kbps, 256k if >448kbps
  - Stereo EAC3/AC-4: copy if <=384kbps, 192k if >384kbps, 256k if >512kbps
  - 5.1 lossless/DTS: 288k
  - 5.1 AAC/MP3/Vorbis/Opus: copy if <=384kbps, else 288k
  - 5.1 AC3: copy if <=448kbps, else 288k
  - 5.1 EAC3/AC-4: copy if <=512kbps, else 288k
  - 7.1 lossless/DTS: 448k
  - 7.1 AAC/MP3/Vorbis/Opus: copy if <=512kbps, else 448k
  - 7.1 AC3: copy if <=576kbps, else 448k
  - 7.1 EAC3/AC-4: copy if <=640kbps, else 448k
  - Atmos detected on EAC3/AC-4 (any channel count): copy threshold raised to
    672kbps stereo / 832kbps 5.1 / 1024kbps 7.1, TrueHD/DTS:X untouched
  `,
  Version: '2.22',
  Tags: 'video,audio,hevc,vaapi,opus,combined',
  Inputs: [
    {
      name: 'cqp',
      type: 'number',
      defaultValue: 20,
      inputUI: {
        type: 'text',
      },
      tooltip: 'CQP value for HEVC VAAPI encoding. Lower = better quality, higher = smaller file. Recommended range: 18-28.',
    },
  ],
});

const plugin = (file, librarySettings, inputs, otherArguments) => {
  const lib = require('../methods/lib')();
  inputs = lib.loadDefaultValues(inputs, details);

  const response = {
    processFile: false,
    preset: '',
    container: '.mkv',
    handBrakeMode: false,
    FFmpegMode: true,
    reQueueAfter: false,
    infoLog: '',
  };

  try {
    const { spawnSync } = require('child_process');
    const fs = require('fs');
    const rawStreams = file.ffProbeData.streams;
    const streams = Array.isArray(rawStreams)
      ? rawStreams
      : Object.values(rawStreams);

    streams.forEach((s, i) => { if (s.index === undefined) s.index = i; });

    const videoCodecNames = ['hevc', 'h264', 'av1', 'vp9', 'vp8', 'mpeg2video', 'mpeg4'];
    const audioCodecNames = ['eac3', 'ac3', 'ac4', 'aac', 'truehd', 'dts', 'flac', 'opus', 'mp3', 'alac', 'vorbis'];

    const videoStream = streams.find(s =>
      s.codec_type === 'video' ||
      (videoCodecNames.includes((s.codec_name || '').toLowerCase()) &&
        (s.codec_name || '').toLowerCase() !== 'mjpeg')
    );

    if (!videoStream) {
      response.infoLog += 'No video stream found, skipping.\n';
      return response;
    }

    const videoCodec = (videoStream.codec_name || '').toLowerCase();
    const pixFmt = (videoStream.pix_fmt || '').toLowerCase();
    const is10bit = pixFmt.includes('10le') || pixFmt.includes('10be');
    if (is10bit) response.infoLog += `10-bit pixel format detected (${pixFmt}).\n`;

    const dvSideData = (videoStream.side_data_list || []).find(
      (sd) => sd.dv_profile !== undefined,
    );
    const dvProfile = dvSideData ? Number(dvSideData.dv_profile) : null;
    const dvCompat = dvSideData && dvSideData.dv_bl_signal_compatibility_id !== undefined
      ? Number(dvSideData.dv_bl_signal_compatibility_id)
      : null;
    if (dvProfile !== null) {
      response.infoLog += `Dolby Vision RPU present (profile ${dvProfile}, BL compat ${dvCompat === null ? 'n/a' : dvCompat}).\n`;
    }

    const transferChar = (videoStream.color_transfer || '').toLowerCase();
    const isPQ = transferChar === 'smpte2084';
    const isHLG = transferChar === 'arib-std-b67';

    let hasHdr10Plus = false;
    let hdr10PlusKnown = true;
    if (isPQ || isHLG) {
      try {
        const hdrProbe = spawnSync('ffprobe', [
          '-v', 'error',
          '-select_streams', 'v:0',
          '-read_intervals', '%+#48',
          '-show_frames',
          '-show_entries', 'frame=side_data_list',
          '-of', 'json',
          file.file,
        ], { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' });
        if (hdrProbe.status !== 0 || typeof hdrProbe.stdout !== 'string') {
          hdr10PlusKnown = false;
        } else {
          // ffprobe can exit without an error code even if it could not decode any frame
          hdr10PlusKnown = (JSON.parse(hdrProbe.stdout).frames || []).length > 0;
          hasHdr10Plus = /SMPTE ?2094-40/i.test(hdrProbe.stdout);
        }
      } catch (err) {
        hdr10PlusKnown = false;
        response.infoLog += `Warning: HDR10+ frame probe threw: ${err.message}\n`;
      }
      response.infoLog += `PQ/HLG source. HDR10+ present: ${hdr10PlusKnown ? hasHdr10Plus : 'UNKNOWN'}\n`;
    }

    let reEncodeVideo = true;

    // ─── SIZE-FAIL MARKER CHECK ────────────────────────────────────
    // If a previous transcode attempt produced output outside the size
    // bounds set in Custom_File_Size_Check, that plugin writes a hidden
    // TDARR_SIZE_FAIL container tag. Honor it permanently to prevent
    // repeated bloat/shrink failures and infinite reprocessing loops.
    let hasSizeFailMarker = false;
    try {
      const tmpProbeFile = file.file + '.tdarr_tags_probe.xml';
      const probe = spawnSync('mkvextract', [file.file, 'tags', tmpProbeFile]);
      if (probe.status === 0 && fs.existsSync(tmpProbeFile)) {
        const tagsXml = fs.readFileSync(tmpProbeFile, 'utf8');
        if (tagsXml.includes('TDARR_SIZE_FAIL')) {
          hasSizeFailMarker = true;
        }
        fs.unlinkSync(tmpProbeFile);
      }
    } catch (err) {
      response.infoLog += `Warning: could not check for size-fail marker: ${err.message}\n`;
    }

    if (hasSizeFailMarker) {
      response.infoLog += 'TDARR_SIZE_FAIL marker present on this file (a previous transcode attempt produced output outside acceptable size bounds). Skipping video re-encode permanently. Audio will still be processed.\n';
      reEncodeVideo = false;
    } else if (dvProfile !== null) {
      response.infoLog += `Dolby Vision detected (profile ${dvProfile}). No hardware encoder can carry the RPU, and dovi_tool is not present in this container, so re-encoding would silently destroy DV. Skipping video re-encode. Audio will still be processed.\n`;
      reEncodeVideo = false;
    } else if (!hdr10PlusKnown) {
      response.infoLog += 'PQ/HLG source but HDR10+ presence could not be determined. Failing closed and skipping video re-encode. Audio will still be processed.\n';
      reEncodeVideo = false;
    } else if (hasHdr10Plus) {
      response.infoLog += 'HDR10+ dynamic metadata detected. hdr10plus_tool is not present in this container, so re-encoding would strip it permanently. Skipping video re-encode. Audio will still be processed.\n';
      reEncodeVideo = false;
    } else if (is10bit) {
      response.infoLog += '10-bit source detected - RX 480 cannot encode 10-bit HEVC and the format=nv12 conversion strips HDR color metadata. Skipping video re-encode to preserve HDR. Audio will still be processed.\n';
      reEncodeVideo = false;
    } else if (videoCodec === 'av1') {
      response.infoLog += 'AV1 file, copying video, audio will still be processed.\n';
      reEncodeVideo = false;
    }

    // ─── BITRATE FLOOR CHECK ────────────────────────────────────────

    const bitrateMbps = (file.bit_rate / 1000 / 1000);
    const height = videoStream.height || 0;
    const resolution = file.video_resolution || '';

    const isHDR = (() => {
      const colorTransfer = (videoStream.color_transfer || '').toLowerCase();
      const colorPrimaries = (videoStream.color_primaries || '').toLowerCase();
      const hasDOVI = Array.isArray(videoStream.side_data_list) &&
        videoStream.side_data_list.some(s =>
          s.side_data_type && s.side_data_type.toLowerCase().includes('dovi')
        );
      return hasDOVI ||
        colorTransfer === 'smpte2084' ||
        colorTransfer === 'arib-std-b67' ||
        colorPrimaries === 'bt2020';
    })();

    let floor = 0;
    if (resolution === '4KUHD' || resolution === 'DCI4K' || height >= 2160) {
      floor = isHDR ? 12 : 8;
    } else if (resolution === '1080p' || height >= 1080) {
      floor = isHDR ? 5 : 3;
    } else if (resolution === '720p' || height >= 720) {
      floor = isHDR ? 2 : 1.5;
    } else {
      floor = 0.8;
    }

    response.infoLog += `Resolution: ${resolution || height + 'px'}, HDR: ${isHDR}, Bitrate: ${bitrateMbps.toFixed(2)} Mbps, Floor: ${floor} Mbps\n`;

    if (bitrateMbps < floor) {
      response.infoLog += 'File below bitrate floor, skipping video processing. Audio will still be processed.\n';
      reEncodeVideo = false;
    }

    // ─── ALREADY-ENCODED-THIS-CQP GUARD ──────────────────────────────
    // Prevents infinite transcode loop: if this file was already encoded
    // with hevc_vaapi at this exact CQP (often moments ago, same job cycle),
    // re-encoding again at the same setting won't shrink it further.
    let alreadyEncodedSameCqp = false;
    try {
      const fmtTags = (file.ffProbeData && file.ffProbeData.format && file.ffProbeData.format.tags) || {};
      const lastCqp = fmtTags['TDARR_LAST_CQP'];
      const lastEncoder = fmtTags['TDARR_LAST_ENCODER'] || '';
      const encoderCodecMap = {
        hevc_vaapi: 'hevc',
        hevc_qsv: 'hevc',
        hevc_nvenc: 'hevc',
        h264_vaapi: 'h264',
        h264_qsv: 'h264',
        h264_nvenc: 'h264',
        av1_vaapi: 'av1',
        av1_qsv: 'av1',
        av1_nvenc: 'av1',
      };
      const lastEncoderName = String(lastEncoder).split(':')[0];
      const lastEncoderCodec = encoderCodecMap[lastEncoderName];
      if (lastEncoderCodec !== undefined
        && lastEncoderCodec === videoCodec
        && lastCqp !== undefined
        && parseInt(lastCqp, 10) === parseInt(inputs.cqp, 10)) {
        alreadyEncodedSameCqp = true;
        response.infoLog += `File already encoded with ${lastEncoderName} at CQP ${inputs.cqp} previously; will not re-encode again at the same setting.\n`;
      } else if (lastEncoder && lastEncoderCodec === undefined) {
        response.infoLog += `Warning: TDARR_LAST_ENCODER "${lastEncoderName}" is not in the known encoder map, so the re-encode loop guard cannot evaluate it.\n`;
      }
    } catch (err) {
      response.infoLog += `Warning: could not check TDARR_LAST_CQP tag: ${err.message}\n`;
    }

    // ─── VIDEO DECISION ─────────────────────────────────────────────

    if (alreadyEncodedSameCqp) {
      reEncodeVideo = false;
    } else if (videoCodec === 'hevc') {
      let threshold = 999;
      if (resolution === '4KUHD' || resolution === 'DCI4K' || height >= 2160) {
        threshold = isHDR ? 25 : 20;
      } else if (resolution === '1080p' || height >= 1080) {
        threshold = isHDR ? 12 : 10;
      } else if (resolution === '720p' || height >= 720) {
        threshold = 4;
      } else {
        threshold = 2;
      }

      response.infoLog += `HEVC threshold: ${threshold} Mbps\n`;

      if (bitrateMbps < threshold) {
        reEncodeVideo = false;
        response.infoLog += 'HEVC under threshold, copying video. Audio will still be processed.\n';
      } else {
        response.infoLog += reEncodeVideo
          ? 'HEVC above threshold, will re-encode video.\n'
          : 'HEVC above threshold, but an earlier guard already disabled re-encoding.\n';
      }

    } else {
      let threshold = 999;
      if (resolution === '4KUHD' || resolution === 'DCI4K' || height >= 2160) {
        threshold = isHDR ? 20 : 15;
      } else if (resolution === '1080p' || height >= 1080) {
        threshold = isHDR ? 8 : 6;
      } else if (resolution === '720p' || height >= 720) {
        threshold = 3;
      } else {
        threshold = 1.5;
      }

      response.infoLog += `Non-HEVC codec (${videoCodec}), threshold: ${threshold} Mbps\n`;

      if (bitrateMbps < threshold) {
        reEncodeVideo = false;
        response.infoLog += 'Non-HEVC under threshold, copying video. Audio will still be processed.\n';
      } else {
        response.infoLog += reEncodeVideo
          ? 'Non-HEVC above threshold, will re-encode video.\n'
          : 'Non-HEVC above threshold, but an earlier guard already disabled re-encoding.\n';
      }
    }


    // ─── AUDIO LOGIC ────────────────────────────────────────────────

    const losslessCodecs = ['flac', 'alac', 'truehd', 'mlp', 'pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_bluray'];
    const dtsFamily = ['dts', 'dts_hd_ma', 'dts-hd_ma', 'dca'];

    const audioStreams = streams.filter(s =>
      s.codec_type === 'audio' ||
      audioCodecNames.includes((s.codec_name || '').toLowerCase())
    );

    let audioArgs = '';
    let audioNeedsProcessing = false;

    // Build explicit per-stream subtitle metadata mapping (language, title, etc).
    // ffmpeg's -map_metadata:s:s 0:s:s only copies the FIRST matching subtitle's
    // metadata to ALL output subtitles, so each subtitle index must be mapped
    // individually to preserve per-stream language tags correctly.
    const subtitleStreams = streams.filter(s => s.codec_type === 'subtitle');
    let subtitleMetadataArgs = '';
    subtitleStreams.forEach((s, i) => {
      subtitleMetadataArgs += `-map_metadata:s:s:${i} 0:s:s:${i} `;
    });

    audioStreams.forEach((stream, index) => {
      const codec = (stream.codec_name || '').toLowerCase();
      const bitrate = parseInt(stream.bit_rate || 0, 10) || parseInt((stream.tags && (stream.tags['BPS-eng'] || stream.tags['BPS'])) || 0, 10);
      const channels = parseInt(stream.channels || 2, 10);
      const isLossless = losslessCodecs.includes(codec);
      const isSurround51 = channels >= 6 && channels < 8;
      const isSurround71 = channels >= 8;
      response.infoLog += `Audio ${index}: codec=${codec}, bitrate=${bitrate}, channels=${channels} — `;

      if (isLossless || dtsFamily.includes(codec)) {
        let targetBitrate = isSurround71 ? '448k' : isSurround51 ? '288k' : '160k';
        audioArgs += `-c:a:${index} libopus -b:a:${index} ${targetBitrate} -vbr on -compression_level 10 -mapping_family 1 -map_metadata:s:a:${index} -1 -metadata:s:a:${index} language=${stream.tags && stream.tags.language ? stream.tags.language : 'und'} -metadata:s:a:${index} title="${targetBitrate.replace('k','')}kbps" -metadata:s:a:${index} BPS=${parseInt(targetBitrate.replace('k',''),10)*1000} `;
        response.infoLog += `transcode to Opus ${targetBitrate} (lossless/DTS)\n`;
        audioNeedsProcessing = true;
        return;
      }


            // Unknown bitrate on lossy codec: transcode rather than risk a bad copy
      if (bitrate === 0) {
        let targetBitrate = isSurround71 ? '448k' : isSurround51 ? '288k' : '192k';
        let tbNum = parseInt(targetBitrate.replace('k',''), 10);
        audioArgs += '-c:a:' + index + ' libopus -b:a:' + index + ' ' + targetBitrate + ' -vbr on -compression_level 10 -mapping_family 1 -map_metadata:s:a:' + index + ' -1 -metadata:s:a:' + index + ' language=' + (stream.tags && stream.tags.language ? stream.tags.language : 'und') + ' -metadata:s:a:' + index + ' title="' + tbNum + 'kbps" -metadata:s:a:' + index + ' BPS=' + (tbNum * 1000) + ' ';
        response.infoLog += 'transcode to Opus ' + targetBitrate + ' (unknown bitrate, assuming over threshold)\n';
        audioNeedsProcessing = true;
        return;
      }
      const isAC3 = codec === 'ac3';
      const isEAC3 = codec === 'eac3';
      const isAC4 = codec === 'ac4';
      const isAtmos = (isEAC3 || isAC4) && /atmos/i.test(JSON.stringify(stream));
      if (isAtmos) response.infoLog += 'Atmos detected on ' + codec + ', raising copy threshold — ';

      if (isSurround71) {
        let copyThreshold = 512000;
        if (isAC3) copyThreshold = 576000;
        if (isEAC3 || isAC4) copyThreshold = 640000;
        if (isAtmos) copyThreshold = 1024000;
        if (bitrate <= copyThreshold) {
          audioArgs += `-c:a:${index} copy -map_metadata:s:a:${index} 0:s:a:${index} `;
          response.infoLog += `copy (surround 7.1, under ${copyThreshold/1000}kbps threshold)\n`;
        } else {
          audioArgs += `-c:a:${index} libopus -b:a:${index} 448k -vbr on -compression_level 10 -mapping_family 1 -map_metadata:s:a:${index} -1 -metadata:s:a:${index} language=${stream.tags && stream.tags.language ? stream.tags.language : 'und'} -metadata:s:a:${index} title="448kbps" -metadata:s:a:${index} BPS=448000 `;
          response.infoLog += "transcode to Opus 448k (surround 7.1, over threshold)\n";
          audioNeedsProcessing = true;
        }
      } else if (isSurround51) {
        let copyThreshold = 384000;
        if (isAC3) copyThreshold = 448000;
        if (isEAC3 || isAC4) copyThreshold = 512000;
        if (isAtmos) copyThreshold = 832000;
        if (bitrate <= copyThreshold) {
          audioArgs += `-c:a:${index} copy -map_metadata:s:a:${index} 0:s:a:${index} `;
          response.infoLog += `copy (surround 5.1, under ${copyThreshold/1000}kbps threshold)\n`;
        } else {
          audioArgs += `-c:a:${index} libopus -b:a:${index} 288k -vbr on -compression_level 10 -mapping_family 1 -map_metadata:s:a:${index} -1 -metadata:s:a:${index} language=${stream.tags && stream.tags.language ? stream.tags.language : 'und'} -metadata:s:a:${index} title="288kbps" -metadata:s:a:${index} BPS=288000 `;
          response.infoLog += 'transcode to Opus 288k (surround 5.1, over threshold)\n';
          audioNeedsProcessing = true;
        }
      } else {
        let highThreshold = 384000;
        let lowThreshold = 256000;
        if (isAC3) { highThreshold = 448000; lowThreshold = 320000; }
        if (isEAC3 || isAC4) { highThreshold = 512000; lowThreshold = 384000; }
        if (isAtmos) { highThreshold = 672000; lowThreshold = 672000; }

        if (bitrate > highThreshold) {
          audioArgs += `-c:a:${index} libopus -b:a:${index} 144k -vbr on -compression_level 10 -mapping_family 1 -map_metadata:s:a:${index} -1 -metadata:s:a:${index} language=${stream.tags && stream.tags.language ? stream.tags.language : 'und'} -metadata:s:a:${index} title="144kbps" -metadata:s:a:${index} BPS=144000 `;
          response.infoLog += 'transcode to Opus 144k (stereo, over high threshold)\n';
          audioNeedsProcessing = true;
        } else if (bitrate > lowThreshold) {
          audioArgs += `-c:a:${index} libopus -b:a:${index} 144k -vbr on -compression_level 10 -mapping_family 1 -map_metadata:s:a:${index} -1 -metadata:s:a:${index} language=${stream.tags && stream.tags.language ? stream.tags.language : 'und'} -metadata:s:a:${index} title="144kbps" -metadata:s:a:${index} BPS=144000 `;
          response.infoLog += 'transcode to Opus 144k (stereo, over low threshold)\n';
          audioNeedsProcessing = true;
        } else {
          audioArgs += `-c:a:${index} copy -map_metadata:s:a:${index} 0:s:a:${index} `;
          response.infoLog += `copy (stereo, under ${lowThreshold/1000}kbps threshold)\n`;
        }
      }
    });

    if (!reEncodeVideo && !audioNeedsProcessing) {
      response.infoLog += 'Nothing to do, skipping.\n';
      return response;
    }


    // ─── FINAL PRESET ───────────────────────────────────────────────

    let videoArgs;
    if (reEncodeVideo) {
      if (is10bit) {
        videoArgs = `-hwaccel_device /dev/dri/renderD128 -init_hw_device vaapi=va:/dev/dri/renderD128 -filter_hw_device va ,-filter_complex "[0:v]format=nv12[fmt];[fmt]hwupload[up]" -map "[up]" -map 0:a? -map 0:s? -c:v hevc_vaapi -rc_mode CQP -qp ${inputs.cqp} -metadata:s:v:0 title="CQP ${inputs.cqp}"`;
        response.infoLog += 'Using software decode + VAAPI encode (10-bit input).\n';
      } else {
        videoArgs = `-hwaccel vaapi -hwaccel_device /dev/dri/renderD128 -hwaccel_output_format vaapi ,-map 0 -vf scale_vaapi=format=nv12 -c:v hevc_vaapi -rc_mode CQP -qp ${inputs.cqp} -metadata:s:v:0 title="CQP ${inputs.cqp}"`;
      }
    } else {
      videoArgs = ',-map 0 -c:v copy';
    }

    let outputTagArgs = '';
    const opusIdx = [...audioArgs.matchAll(/-c:a:(\d+) libopus/g)].map((m) => parseInt(m[1], 10));
    if (opusIdx.length > 0) {
      const srcAudio = ((file.ffProbeData && file.ffProbeData.streams) || []).filter((st) => st.codec_type === 'audio');
      const srcList = opusIdx.map((i) => `${i}:${srcAudio[i] && srcAudio[i].codec_name ? srcAudio[i].codec_name : 'unknown'}`).join(',');
      outputTagArgs += ` -metadata TDARR_LAST_AUDIO_ENCODER=libopus -metadata TDARR_LAST_AUDIO_SRC=${srcList}`;
      response.infoLog += `Will tag output with TDARR_LAST_AUDIO_SRC=${srcList} only if encode succeeds.\n`;
    }
    if (reEncodeVideo) {
      const encoderPath = 'hevc_vaapi:/dev/dri/renderD128';
      outputTagArgs += ` -metadata TDARR_LAST_CQP=${inputs.cqp} -metadata TDARR_LAST_ENCODER=${encoderPath} -metadata TDARR_LAST_SRC_10BIT=${is10bit ? '1' : '0'} -metadata TDARR_LAST_SRC_BITRATE_MBPS=${bitrateMbps.toFixed(2)}`;
      response.infoLog += `Will tag output with TDARR_LAST_CQP=${inputs.cqp} encoder=${encoderPath} only if encode succeeds.\n`;
    }

    response.processFile = true;
    response.preset = `${videoArgs} ${audioArgs.trim()} -c:s copy ${subtitleMetadataArgs}-map -0:t -max_muxing_queue_size 9999${outputTagArgs}`;
    response.infoLog += `\nFinal preset: ${response.preset}\n`;

  } catch (err) {
    console.log(err);
    response.infoLog += `Error in combined plugin: ${err.message}\n`;
    response.processFile = false;
  }

  return response;
};

module.exports.details = details;
module.exports.plugin = plugin;
