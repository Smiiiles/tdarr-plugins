// tdarrSkipTest
const details = () => ({
  id: 'Tdarr_Plugin_Custom_Modified_Date_Filter',
  Stage: 'Pre-processing',
  Name: 'Custom - Modified Date Filter',
  Type: 'Video',
  Operation: 'Filter',
  Description: 'Filters files by modified date. Cache files (post-transcode) bypass this check and continue to the next plugin.',
  Version: '1.0',
  Tags: 'pre-processing,filter',
  Inputs: [
    {
      name: 'minModifiedDaysOld',
      type: 'number',
      defaultValue: 30,
      inputUI: {
        type: 'text',
      },
      tooltip: `Enter minimum number of days since the file was last modified.
      \\nExample:\\n
       365
       \\nExample:\\n
       30`,
    },
  ],
});

const plugin = (file, librarySettings, inputs, otherArguments) => {
  const lib = require('../methods/lib')();
  inputs = lib.loadDefaultValues(inputs, details);

  const response = {
    processFile: true,
    infoLog: '',
  };

  if (file.file && file.file.includes('TdarrCacheFile')) {
    response.infoLog += 'Cache file detected, bypassing date filter.';
    return response;
  }

  const age = Date.now() - file.statSync.mtimeMs;
  const reqage = Number(inputs.minModifiedDaysOld) * 86400000;

  if (reqage < age) {
    response.infoLog += `File modified date old enough. Moving to next plugin.`;
    response.processFile = true;
  } else {
    response.infoLog += `Skipping, file modified date not old enough.`;
    response.processFile = false;
  }

  return response;
};

module.exports.details = details;
module.exports.plugin = plugin;
