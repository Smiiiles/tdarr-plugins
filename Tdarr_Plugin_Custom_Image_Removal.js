/* eslint-disable */
const details = () => ({
  id: 'Tdarr_Plugin_Custom_Image_Removal',
  Stage: 'Pre-processing',
  Name: 'Custom - Remove Image Streams No Requeue',
  Type: 'Video',
  Operation: 'Transcode',
  Description: 'Removes embedded image streams (cover art etc) without requeueing.',
  Version: '1.1',
  Tags: 'pre-processing,image,remux',
  Inputs: [],
});
const plugin = (file, librarySettings, inputs, otherArguments) => {
  const response = {
    processFile: false,
    preset: '',
    container: `.${file.container}`,
    handBrakeMode: false,
    FFmpegMode: true,
    reQueueAfter: false,
    infoLog: '',
  };
  const imageStreams = file.ffProbeData.streams.filter(
    s => s.codec_type === 'video' && (s.codec_name === 'mjpeg' || s.codec_name === 'png')
  );
  if (imageStreams.length === 0) {
    response.infoLog += 'No image streams found, skipping.\n';
    return response;
  }
  const mapExclusions = imageStreams.map(s => `-map -0:${s.index}`).join(' ');
  response.processFile = true;
  response.reQueueAfter = false;
  response.preset = `,-map 0 ${mapExclusions} -c copy -max_muxing_queue_size 9999`;
  response.infoLog += `Found ${imageStreams.length} image stream(s), removing.\n`;
  return response;
};
module.exports.details = details;
module.exports.plugin = plugin;
