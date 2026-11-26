// tdarrSkipTest
const details = () => ({
  id: 'Tdarr_Plugin_Custom_Hardlink_Filter',
  Stage: 'Pre-processing',
  Name: 'Custom - Hardlink Filter',
  Type: 'Video',
  Operation: 'Filter',
  Description: 'Skips files with more than one hardlink (torrent still seeding) and logs them for nightly requeue. Cache files bypass this check.',
  Version: '1.0',
  Tags: 'pre-processing,filter',
  Inputs: [],
});

const plugin = (file, librarySettings, inputs, otherArguments) => {
  const fs = require('fs');
  const response = {
    processFile: true,
    infoLog: '',
  };

  if (file.file && file.file.includes('TdarrCacheFile')) {
    response.infoLog += 'Cache file detected, bypassing hardlink filter.';
    return response;
  }

  let links = 1;
  try {
    links = fs.statSync(file.file).nlink;
  } catch (err) {
    response.infoLog += `stat failed (${err.message}), skipping to be safe.`;
    response.processFile = false;
    return response;
  }

  if (links > 1) {
    response.infoLog += `File has ${links} hardlinks (torrent still seeding). Skipping until Cleanuparr removes it.`;
    response.processFile = false;
    try {
      fs.appendFileSync('/app/server/hardlink_skipped.txt', `${file.file}\n`);
    } catch (err) {
      response.infoLog += ` Could not log path: ${err.message}`;
    }
  } else {
    response.infoLog += 'Single link, moving to next plugin.';
  }

  return response;
};

module.exports.details = details;
module.exports.plugin = plugin;
