/* eslint-disable */
const details = () => ({
  id: 'Tdarr_Plugin_Custom_Opus_Adaptive_Surround',
  Stage: 'Pre-processing',
  Name: 'Custom - Adaptive Opus Audio Transcoder',
  Type: 'Audio',
  Operation: 'Transcode',
  Description: `  Adaptive Opus transcoding plugin.

  Audio:
  - Opus always copied
  - Lossless (TrueHD, FLAC, ALAC, PCM) always transcoded to Opus
  - DTS family always transcoded to Opus
  - Stereo lossless/DTS: 160k
  - Stereo AAC/MP3/Vorbis: copy if <=256kbps, 192k if >256kbps, 256k if >384kbps
  - Stereo AC3: copy if <=320kbps, 192k if >320kbps, 256k if >448kbps
  - Stereo EAC3: copy if <=384kbps, 192k if >384kbps, 256k if >512kbps
  - 5.1 lossless/DTS: 288k
  - 5.1 AAC/MP3/Vorbis: copy if <=384kbps, else 288k
  - 5.1 AC3: copy if <=448kbps, else 288k
  - 5.1 EAC3: copy if <=512kbps, else 288k
  - 7.1 lossless/DTS: 448k
  - 7.1 AAC/MP3/Vorbis: copy if <=512kbps, else 448k
  - 7.1 AC3: copy if <=576kbps, else 448k
  - 7.1 EAC3: copy if <=640kbps, else 448k
  Preserves video/subtitles/container
  Uses libopus VBR10
  `,
  Version: '3.5',
  Tags: 'audio,opus,tiered,fixed',
  Inputs: [],
});

const plugin = (file) => {
  const response = {
    processFile: false,
    preset: '',
    container: `.${file.container}`,
    FFmpegMode: true,
    infoLog: '',
  };

  const streams = Array.isArray(file.ffProbeData.streams)
    ? file.ffProbeData.streams
    : Object.values(file.ffProbeData.streams);

  const audioStreams = streams.filter(s => s.codec_type === 'audio');
  const lossless = ['flac', 'alac', 'truehd', 'mlp', 'pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_bluray'];
  const dtsFamily = ['dts', 'dts_hd_ma', 'dts-hd_ma', 'dca'];

  let ffmpeg = '';
  let process = false;

  audioStreams.forEach((s, i) => {
    const codec = (s.codec_name || '').toLowerCase();
    const br = parseInt(s.bit_rate || 0, 10);
    const ch = parseInt(s.channels || 2, 10);
    const isLossless = lossless.includes(codec);
    const isSurround51 = ch >= 6 && ch < 8;
    const isSurround71 = ch >= 8;

    if (codec === 'opus') {
      ffmpeg += ` -c:a:${i} copy `;
      return;
    }

    if (isLossless || dtsFamily.includes(codec)) {
      process = true;
      const target = isSurround71 ? '448k' : isSurround51 ? '288k' : '160k';
      ffmpeg += ` -c:a:${i} libopus -b:a:${i} ${target} -vbr on -compression_level 10 -mapping_family 1 `;
      return;
    }

    const isAC3 = codec === 'ac3';
    const isEAC3 = codec === 'eac3';

    if (isSurround71) {
      let copyThreshold = 512000;
      if (isAC3) copyThreshold = 576000;
      if (isEAC3) copyThreshold = 640000;
      if (br <= copyThreshold) { ffmpeg += ` -c:a:${i} copy `; }
      else { process = true; ffmpeg += ` -c:a:${i} libopus -b:a:${i} 448k -vbr on -compression_level 10 -mapping_family 1 `; }
    } else if (isSurround51) {
      let copyThreshold = 384000;
      if (isAC3) copyThreshold = 448000;
      if (isEAC3) copyThreshold = 512000;
      if (br <= copyThreshold) { ffmpeg += ` -c:a:${i} copy `; }
      else { process = true; ffmpeg += ` -c:a:${i} libopus -b:a:${i} 288k -vbr on -compression_level 10 -mapping_family 1 `; }
    } else {
      let highThreshold = 384000;
      let lowThreshold = 256000;
      if (isAC3) { highThreshold = 448000; lowThreshold = 320000; }
      if (isEAC3) { highThreshold = 512000; lowThreshold = 384000; }
      if (br > highThreshold) { process = true; ffmpeg += ` -c:a:${i} libopus -b:a:${i} 256k -vbr on -compression_level 10 -mapping_family 1 `; }
      else if (br > lowThreshold) { process = true; ffmpeg += ` -c:a:${i} libopus -b:a:${i} 192k -vbr on -compression_level 10 -mapping_family 1 `; }
      else { ffmpeg += ` -c:a:${i} copy `; }
    }
  });

  if (!process) return response;

  response.processFile = true;
  response.preset = `-map 0 -c:v copy ${ffmpeg.trim()} -c:s copy`;
  return response;
};

module.exports.details = details;
module.exports.plugin = plugin;
