// tdarrSkipTest
const details = () => ({
  id: 'Tdarr_Plugin_HEVC_Bitrate_Filter',
  Stage: 'Pre-processing',
  Name: 'Custom - HEVC Bitrate Filter',
  Type: 'Video',
  Operation: 'Transcode',
  Description: 'Skips HEVC files that are already efficiently encoded based on resolution and HDR status. Only files above the bitrate threshold will be transcoded.',
  Version: '1.02',
  Tags: 'pre-processing,filter,hevc,bitrate',
  Inputs: [],
});

const plugin = (file, librarySettings, inputs, otherArguments) => {
  const lib = require('../methods/lib')();
  inputs = lib.loadDefaultValues(inputs, details);

  try {
    const videoStream = file.ffProbeData.streams.find(s => s.codec_type === 'video');

    if (!videoStream) {
      return { processFile: false, infoLog: 'No video stream found, skipping.\n' };
    }

    const codec = (videoStream.codec_name || '').toLowerCase();

    if (codec !== 'hevc') {
      return { processFile: true, infoLog: `Not HEVC (${codec}), passing through to transcode.\n` };
    }

    const bitrateMbps = file.bit_rate / 1000 / 1000;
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

    let threshold = 999;

    if (resolution === '4KUHD' || resolution === 'DCI4K' || height >= 2160) {
      threshold = isHDR ? 25 : 20;
    } else if (resolution === '1080p' || height >= 1080) {
      threshold = isHDR ? 12 : 8;
    } else if (resolution === '720p' || height >= 720) {
      threshold = 4;
    } else {
      threshold = 2;
    }

    if (bitrateMbps < threshold) {
      return {
        processFile: false,
        infoLog: `HEVC at ${bitrateMbps.toFixed(2)} Mbps is under threshold of ${threshold} Mbps (${resolution || height + 'px'}, HDR: ${isHDR}). Skipping.\n`,
      };
    }

    return {
      processFile: true,
      infoLog: `HEVC at ${bitrateMbps.toFixed(2)} Mbps exceeds threshold of ${threshold} Mbps (${resolution || height + 'px'}, HDR: ${isHDR}). Proceeding.\n`,
    };

  } catch (err) {
    console.log(err);
    return { processFile: true, infoLog: `Error in HEVC bitrate filter: ${err.message}\n` };
  }
};

module.exports.details = details;
module.exports.plugin = plugin;
