// tdarrSkipTest
const details = () => ({
  id: 'Tdarr_Plugin_Custom_Language_Filter',
  Stage: 'Pre-processing',
  Name: 'Custom - Audio Language Filter',
  Type: 'Video',
  Operation: 'Transcode',
  Description: `
  Audio:
  - Keeps only allowed languages
  - Keeps best single track per language (lossless > highest bitrate)
  - No AC3 core pairing — Opus plugin handles transcoding
  - Falls back to keeping ALL audio if none have recognised language tags

  Subtitles:
  - Keeps ALL subtitle tracks regardless of language

  Allowed audio: eng, jpn, swe, ger, spa, kor, chi, nor, dan, fra
  `,
  Version: '2.7',
  Tags: 'audio,subtitles,language,filter',
  Inputs: [],
});

const plugin = (file) => {
  const response = {
    processFile: false,
    preset: '',
    container: `.${file.container}`,
    handBrakeMode: false,
    FFmpegMode: true,
    reQueueAfter: false,
    infoLog: '',
  };

  try {
    const rawStreams = file.ffProbeData.streams;
    const streams = Array.isArray(rawStreams)
      ? rawStreams
      : Object.values(rawStreams);

    streams.forEach((s, i) => {
      if (s.index === undefined) s.index = i;
    });

    const allowedAudioLangs = [
      'eng', 'jpn', 'swe', 'ger', 'spa', 'kor', 'chi', 'nor', 'dan', 'fra',
    ];

    const allowedLangs = [
      ...allowedAudioLangs,
      'ita', 'nld', 'pol', 'fin', 'tur', 'ara',
      'por', 'hin', 'urd', 'ben', 'ind', 'rus', 'tha',
    ];

    const langAliases = {
      'en': 'eng',
      'ja': 'jpn', 'jp': 'jpn',
      'sv': 'swe',
      'de': 'ger', 'deu': 'ger',
      'es': 'spa',
      'fr': 'fra',
      'ko': 'kor',
      'zh': 'chi', 'zho': 'chi', 'cmn': 'chi',
      'no': 'nor', 'nb': 'nor', 'nob': 'nor', 'nn': 'nor', 'nno': 'nor',
      'da': 'dan',
      'it': 'ita',
      'nl': 'nld',
      'pl': 'pol',
      'fi': 'fin',
      'tr': 'tur',
      'ar': 'ara',
      'pt': 'por', 'pt-br': 'por',
      'hi': 'hin',
      'ur': 'urd',
      'bn': 'ben',
      'id': 'ind',
      'ru': 'rus',
      'th': 'tha',
    };

    const normalizeLang = (lang) => {
      if (!lang) return null;
      const l = lang.toLowerCase().split('-')[0];
      if (allowedLangs.includes(l)) return l;
      return langAliases[l] || null;
    };

    const losslessCodecs = [
      'flac', 'alac', 'truehd', 'mlp',
      'pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_bluray',
    ];

    const videoCodecs = ['hevc', 'h264', 'av1', 'vp9', 'vp8', 'mpeg2video', 'mpeg4'];
    const audioCodecs = ['eac3', 'ac3', 'aac', 'truehd', 'dts', 'flac', 'opus', 'mp3', 'alac', 'vorbis'];
    const subtitleCodecs = ['subrip', 'ass', 'ssa', 'hdmv_pgs_subtitle', 'dvd_subtitle', 'webvtt', 'mov_text'];

    const videoStreams = [];
    const audioStreams = [];
    const subtitleStreams = [];

    streams.forEach(s => {
      const ct = s.codec_type || '';
      const cn = (s.codec_name || '').toLowerCase();

      if (ct === 'video' || videoCodecs.includes(cn)) {
        if (cn !== 'mjpeg' && cn !== 'png') videoStreams.push(s);
      } else if (ct === 'audio' || audioCodecs.includes(cn)) {
        audioStreams.push(s);
      } else if (ct === 'subtitle' || subtitleCodecs.includes(cn)) {
        subtitleStreams.push(s);
      } else if (s.tags && (s.tags.language || s.tags.title)) {
        subtitleStreams.push(s);
      }
    });

    response.infoLog += `Streams: ${videoStreams.length} video, ${audioStreams.length} audio, ${subtitleStreams.length} subtitle\n`;

    // ─── AUDIO ──────────────────────────────────────────────────────

    const audioByLang = {};
    audioStreams.forEach((stream, i) => {
      const lang = normalizeLang(stream.tags && stream.tags.language);
      const key = (lang && allowedAudioLangs.includes(lang)) ? lang : '__unknown__';
      if (!audioByLang[key]) audioByLang[key] = [];
      audioByLang[key].push({ stream, i });
    });

    const keepAudio = new Set();
    const hasRecognisedLang = Object.keys(audioByLang).some(k => k !== '__unknown__');

    if (!hasRecognisedLang) {
      response.infoLog += 'No recognised audio language tags — keeping all audio.\n';
      audioStreams.forEach((_, i) => keepAudio.add(i));
    } else {
      Object.entries(audioByLang).forEach(([lang, tracks]) => {
        if (lang === '__unknown__') {
          response.infoLog += `Skip ${tracks.length} audio track(s) with no language tag.\n`;
          return;
        }

        // Pick best single track: lossless > highest bitrate
        // AC3 core companions are intentionally NOT kept — Opus plugin handles transcoding
        const lossless = tracks.find(t =>
          losslessCodecs.includes((t.stream.codec_name || '').toLowerCase())
        );

        if (lossless) {
          keepAudio.add(lossless.i);
          response.infoLog += `Keep audio [${lang}]: lossless ${lossless.stream.codec_name} (idx ${lossless.stream.index})\n`;
          return;
        }

        const best = tracks.reduce((a, b) =>
          parseInt(b.stream.bit_rate || 0) > parseInt(a.stream.bit_rate || 0) ? b : a
        );
        keepAudio.add(best.i);
        response.infoLog += `Keep audio [${lang}]: ${best.stream.codec_name || '?'} ${best.stream.bit_rate || '?'}bps (idx ${best.stream.index})\n`;
      });

      audioStreams.forEach((s, i) => {
        if (!keepAudio.has(i)) {
          response.infoLog += `Remove audio [${(s.tags && s.tags.language) || 'unknown'}] (idx ${s.index})\n`;
        }
      });
    }

    // ─── SUBTITLES ───────────────────────────────────────────────────
    const keepSubs = new Set();
    subtitleStreams.forEach((s, i) => {
      keepSubs.add(i);
      response.infoLog += `Keep subtitle [${(s.tags && s.tags.language) || 'unknown'}]: ${s.codec_name || '?'} (idx ${s.index})\n`;
    });

    // ─── CHECK CHANGES ───────────────────────────────────────────────
    const audioChange = audioStreams.some((_, i) => !keepAudio.has(i));
    const subChange = subtitleStreams.some((_, i) => !keepSubs.has(i));

    if (!audioChange && !subChange) {
      response.infoLog += 'No changes needed, skipping.\n';
      return response;
    }

    // ─── FFMPEG MAP ───────────────────────────────────────────────────
    let mapArgs = videoStreams.map(v => `-map 0:${v.index}`).join(' ');
    keepAudio.forEach(i => { mapArgs += ` -map 0:${audioStreams[i].index}`; });
    keepSubs.forEach(i => { mapArgs += ` -map 0:${subtitleStreams[i].index}`; });

    response.processFile = true;
    response.preset = `,${mapArgs} -c copy`;
    response.infoLog += `\nKeeping ${keepAudio.size} audio, ${keepSubs.size} subtitle tracks.\n`;

  } catch (err) {
    response.infoLog += `Error: ${err.message}\n`;
  }

  return response;
};

module.exports.details = details;
module.exports.plugin = plugin;
