// tdarrSkipTest
const details = () => ({
  id: 'Tdarr_Plugin_Clean_Media_Renames',
  Stage: 'Post-processing',
  Name: 'Custom - Clean Media Renames',
  Type: 'Video',
  Operation: 'Transcode',
  Description: 'Cleans filenames after transcoding. Rebuilds filename as: Title - SxxExx - Episode (Source-Resolution HDR Codec Audio).',
  Version: '5.7',
  Tags: 'post-processing,rename,anime,metadata',
  Inputs: [
    {
      name: 'sonarr_url',
      type: 'string',
      defaultValue: '',
      inputUI: { type: 'text' },
      tooltip: 'Sonarr base URL, e.g. http://192.168.1.10:8989. Used to look up the release name and trigger a rescan after renaming. Leave empty to skip Sonarr.',
    },
    {
      name: 'sonarr_api_key',
      type: 'string',
      defaultValue: '',
      inputUI: { type: 'text' },
      tooltip: 'Sonarr API key (Sonarr > Settings > General > Security).',
    },
    {
      name: 'radarr_url',
      type: 'string',
      defaultValue: '',
      inputUI: { type: 'text' },
      tooltip: 'Radarr base URL, e.g. http://192.168.1.10:7878. Used to look up the release name and trigger a rescan after renaming. Leave empty to skip Radarr.',
    },
    {
      name: 'radarr_api_key',
      type: 'string',
      defaultValue: '',
      inputUI: { type: 'text' },
      tooltip: 'Radarr API key (Radarr > Settings > General > Security).',
    },
  ],
});

const CODEC_LOOKUP_JS = "const http = require('http');\nconst p = process.argv[1] || '';\nconst base = p.split('/').pop();\nconst S = { u: process.argv[2] || '', k: process.argv[3] || '' };\nconst R = { u: process.argv[4] || '', k: process.argv[5] || '' };\nconst get = (app, q) => new Promise((res) => {\n  if (!app.u || !app.k) return res(null);\n  const req = http.get(app.u + q, { headers: { 'X-Api-Key': app.k } }, (r) => {\n    let d = '';\n    r.on('data', (c) => { d += c; });\n    r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { res(null); } });\n  });\n  req.on('error', () => res(null));\n  req.setTimeout(10000, () => { req.destroy(); res(null); });\n});\nconst latest = (h, f) => {\n  if (!Array.isArray(h)) return null;\n  let best = null;\n  for (const r of h) {\n    if (r.eventType !== 'downloadFolderImported' || !f(r)) continue;\n    if (!best || String(r.date) > String(best.date)) best = r;\n  }\n  return best ? best.sourceTitle : null;\n};\n(async () => {\n  let out = null;\n  if (/S\\d{2,4}E\\d{2,4}/i.test(base)) {\n    const pr = await get(S, '/parse?path=' + encodeURIComponent(p));\n    if (pr && pr.series && Array.isArray(pr.episodes) && pr.episodes.length) {\n      const ids = new Set(pr.episodes.map((e) => e.id));\n      out = latest(await get(S, '/history/series?seriesId=' + pr.series.id), (r) => ids.has(r.episodeId));\n    }\n  } else {\n    const pr = await get(R, '/parse?title=' + encodeURIComponent(base.replace(/\\.[^.]+$/, '')));\n    if (pr && pr.movie && pr.movie.id) out = latest(await get(R, '/history/movie?movieId=' + pr.movie.id), () => true);\n  }\n  process.stdout.write(out || '');\n})();\n";

const plugin = (file, librarySettings, inputs, otherArguments) => {
  const lib = require('../methods/lib')();
  inputs = lib.loadDefaultValues(inputs, details);
  const arrBase = (u) => (u ? String(u).trim().replace(/\/+$/, '').replace(/\/api\/v3$/, '') + '/api/v3' : '');
  const SONARR = { u: arrBase(inputs.sonarr_url), k: String(inputs.sonarr_api_key || '').trim() };
  const RADARR = { u: arrBase(inputs.radarr_url), k: String(inputs.radarr_api_key || '').trim() };

  try {
    const fs = require('fs');
    const path = require('path');

    const fileNameOld = file._id;
    const dir = path.dirname(fileNameOld);
    const ext = path.extname(fileNameOld);
    let name = path.basename(fileNameOld, ext);

    const revTechRe = /\(([^()]*(?:WEB|Bluray|Remux|HDTV|PDTV|DVD|SDTV|HEVC|H\.264|H\.265|x26[45]|AV1|HDR|DDP|AC3|DTS|TrueHD|FLAC|Opus|\d{3,4}p)[^()]*)\)\s*$/i;
    const revParen = (name.match(revTechRe) || [])[1] || '';
    const revOutside = revParen ? name.replace(revTechRe, '') : name;
    const repackMatch = revParen.match(/\b(?:REPACK|PROPER|RERIP)(\d)?\b/i) || revOutside.match(/\b(?:REPACK|PROPER|RERIP)(\d)?\b/);
    let repackNum = repackMatch ? (repackMatch[1] ? parseInt(repackMatch[1], 10) : 1) : 0;
    if (!repackNum && (/\bREAL\b/i.test(revParen) || /\bREAL\b/.test(revOutside))) repackNum = 1;
    const versionMatch = revParen.match(/\bv([2-9])\b/i)
      || revOutside.match(/(?:S\d{2}E\d{2,4}|\b\d{2,4})v([2-9])\b/i)
      || revOutside.match(/(?<![SE]\d)\bv([2-9])\b(?!\d)/);
    const versionNum = versionMatch ? parseInt(versionMatch[1], 10) : 0;
    const versionTag = versionNum ? `v${versionNum}` : '';
    const repackTag = repackNum > 1 ? `REPACK${repackNum}` : (repackNum ? 'REPACK' : '');

    const isBracketedMovieTitle = /^\[[^\]]+\](?!\s)/.test(name) && /\(\d{4}(?:-\d{4})?\)/.test(name);

    const rawStreams = file.ffProbeData.streams;
    const streams = Array.isArray(rawStreams) ? rawStreams : Object.values(rawStreams);
    streams.forEach((s, i) => { if (s.index === undefined) s.index = i; });

    const videoCodecs = ['hevc', 'h264', 'av1', 'vp9', 'vp8', 'mpeg2video', 'mpeg4'];
    const audioCodecs = ['eac3', 'ac3', 'aac', 'truehd', 'dts', 'flac', 'opus', 'mp3', 'alac', 'vorbis'];

    const videoStream = streams.find(s =>
      s.codec_type === 'video' ||
      (videoCodecs.includes((s.codec_name || '').toLowerCase()) && (s.codec_name || '').toLowerCase() !== 'mjpeg')
    );

    const allAudioStreams = streams.filter(s =>
      s.codec_type === 'audio' ||
      audioCodecs.includes((s.codec_name || '').toLowerCase())
    );

    let audioStream = null;
    if (allAudioStreams.length > 0) {
      audioStream = allAudioStreams.reduce((best, s) => {
        const bestChannels = parseInt(best.channels || 0);
        const sChannels = parseInt(s.channels || 0);
        return sChannels > bestChannels ? s : best;
      });
    }

    const audioLanguages = allAudioStreams.map(s => ((s.tags && s.tags.language) || '').toLowerCase());
    const hasEnglish = audioLanguages.some(l => l === 'eng');
    const hasSwedish = audioLanguages.some(l => l === 'swe');
    const hasPrimaryLanguage = hasEnglish || hasSwedish;
    const distinctAudioLanguages = new Set(audioLanguages.filter(l => l !== ''));
    const isMultiAudio = hasPrimaryLanguage && distinctAudioLanguages.size >= 3;
    const isDualAudio = hasPrimaryLanguage && distinctAudioLanguages.size === 2;

    let codecFamily = '';
    if (videoStream) {
      const c = (videoStream.codec_name || '').toLowerCase();
      if (c.includes('hevc') || c.includes('265')) codecFamily = 'hevc';
      else if (c.includes('av1')) codecFamily = 'av1';
      else if (c.includes('h264') || c.includes('264') || c.includes('avc')) codecFamily = 'h264';
    }
    if (!codecFamily) {
      if (/\bHEVC\b|\b[xh]\.?265\b/i.test(name)) codecFamily = 'hevc';
      else if (/\bAV1\b/i.test(name)) codecFamily = 'av1';
      else if (/\b[xh]\.?264\b|\bAVC\b/i.test(name)) codecFamily = 'h264';
    }
    const CODEC_GENERIC = { hevc: 'HEVC', h264: 'H.264', av1: 'AV1' };
    const CODEC_FAMILY = { x265: 'hevc', 'H.265': 'hevc', HEVC: 'hevc', x264: 'h264', 'H.264': 'h264', AV1: 'av1' };
    const CODEC_NORM = { x265: 'x265', x264: 'x264', h265: 'H.265', h264: 'H.264', avc: 'H.264', hevc: 'HEVC', av1: 'AV1' };
    const findCodecToken = (s) => {
      const m = String(s || '').match(/(?<![A-Za-z0-9])(x26[45]|h[ ._]?26[45]|hevc|avc|av1)(?![A-Za-z0-9])/i);
      return m ? (CODEC_NORM[m[1].toLowerCase().replace(/[ ._]/g, '')] || null) : null;
    };
    const sniffEncoder = (p) => {
      try {
        const fd = fs.openSync(p, 'r');
        const buf = Buffer.alloc(32 * 1024 * 1024);
        const n = fs.readSync(fd, buf, 0, buf.length, 0);
        fs.closeSync(fd);
        const b = buf.subarray(0, n);
        if (b.includes('x265 (build')) return 'x265';
        if (b.includes('x264 - core')) return 'x264';
        return 'none';
      } catch (e) {
        return 'unreadable';
      }
    };
    const arrSourceTitle = (p) => {
      try {
        return require('child_process').execFileSync(process.execPath, ['-e', CODEC_LOOKUP_JS, p, SONARR.u, SONARR.k, RADARR.u, RADARR.k], { timeout: 30000, encoding: 'utf8' }).trim() || null;
      } catch (e) {
        return null;
      }
    };
    let videoCodecTag = '';
    if (codecFamily) {
      const generic = CODEC_GENERIC[codecFamily];
      const fmtTags = (file.ffProbeData && file.ffProbeData.format && file.ffProbeData.format.tags) || {};
      const tagged = Object.keys(fmtTags).some((k) => k.toUpperCase().startsWith('TDARR_LAST_ENCODER'));
      const orig = findCodecToken(path.basename(fileNameOld)) || findCodecToken(arrSourceTitle(fileNameOld));
      const sniffed = (tagged || !orig || orig === 'x264' || orig === 'x265') ? sniffEncoder(fileNameOld) : 'skip';
      const encoderInStream = sniffed === 'x264' || sniffed === 'x265';
      if (tagged && !encoderInStream) videoCodecTag = generic;
      else if (orig) {
        if (CODEC_FAMILY[orig] !== codecFamily) videoCodecTag = generic;
        else if ((orig === 'x264' || orig === 'x265') && sniffed === 'none') videoCodecTag = generic;
        else videoCodecTag = orig;
      } else if (encoderInStream && CODEC_FAMILY[sniffed] === codecFamily) videoCodecTag = sniffed;
      else videoCodecTag = generic;
    }

    let hdrTag = '';
    if (videoStream) {
      const transfer = (videoStream.color_transfer || '').toLowerCase();
      const primaries = (videoStream.color_primaries || '').toLowerCase();
      const sideDataList = Array.isArray(videoStream.side_data_list) ? videoStream.side_data_list : [];

      const hasDV = sideDataList.some(s => (s.side_data_type || '').toLowerCase().includes('dovi'))
        || sideDataList.some(s => (s.side_data_type || '').toLowerCase().includes('dolby'))
        || /\bDV\b/.test(file._id)
        || JSON.stringify(file.ffProbeData).toLowerCase().includes('dovi')
        || JSON.stringify(file.ffProbeData).toLowerCase().includes('dolby vision');
      const hasHDR10Plus = sideDataList.some(s => (s.side_data_type || '').toLowerCase().includes('hdr10+ dynamic metadata'));
      const hasHDR10 = transfer === 'smpte2084' || primaries === 'bt2020' || (file.mediaInfo && JSON.stringify(file.mediaInfo).includes('HDR10'));
      const hasHLG = transfer === 'arib-std-b67';

      if      (hasDV && hasHDR10Plus) hdrTag = 'HDR10+ DV';
      else if (hasDV && hasHDR10)     hdrTag = 'HDR10 DV';
      else if (hasDV)                 hdrTag = 'DV';
      else if (hasHDR10Plus)          hdrTag = 'HDR10+';
      else if (hasHDR10)              hdrTag = 'HDR10';
      else if (hasHLG)                hdrTag = 'HLG';
    }

    if (!hdrTag) {
      if (/\bHDR10\+\b/i.test(name))                               hdrTag = 'HDR10+';
      else if (/\bHDR10\s+DV\b|\bDV\s+HDR10\b/i.test(name))       hdrTag = 'HDR10 DV';
      else if (/\bHDR10\+\s+DV\b|\bDV\s+HDR10\+\b/i.test(name))   hdrTag = 'HDR10+ DV';
      else if (/\bHDR10\b/i.test(name))                             hdrTag = 'HDR10';
      else if (/\bDolby\s*Vision\b/i.test(name))                    hdrTag = 'DV';
      else if (/(?<![a-zA-Z])DV(?![a-zA-Z])/.test(name))            hdrTag = 'DV';
      else if (/\bHLG\b/i.test(name))                               hdrTag = 'HLG';
      else if (/\bHDR\b/i.test(name))                               hdrTag = 'HDR';
    }

    const losslessCodecs = ['flac', 'alac', 'truehd', 'mlp', 'pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_bluray'];

    let audioTag = '';
    if (audioStream) {
      const codec = (audioStream.codec_name || '').toLowerCase();
      const channels = parseInt(audioStream.channels || 2);
      const isLossless = losslessCodecs.includes(codec);
      const isStereoLossy = !isLossless && channels <= 2;

      if (!isStereoLossy) {
        const profile = (audioStream.profile || '').toLowerCase();
        const ffProbeBlob = JSON.stringify(file.ffProbeData || {}).toLowerCase();
        const isAtmos = /atmos/.test(profile) || /atmos/.test(ffProbeBlob);
        const isDtsX = /dts:?x/.test(profile) || /dts:?x/.test(ffProbeBlob);

        let codecLabel = '';
        if (codec === 'eac3') codecLabel = 'DDP';
        else if (codec === 'ac3') codecLabel = 'AC3';
        else if (codec === 'truehd') codecLabel = 'TrueHD';
        else if (codec === 'dts') {
          if      (isDtsX)                         codecLabel = 'DTS:X';
          else if (profile.includes('dts-hd ma'))  codecLabel = 'DTS-HD MA';
          else if (profile.includes('dts-hd hra')) codecLabel = 'DTS-HD HRA';
          else                                      codecLabel = 'DTS';
        }
        else if (codec === 'flac') codecLabel = 'FLAC';
        else if (codec === 'alac') codecLabel = 'ALAC';
        else if (codec.startsWith('pcm')) codecLabel = 'PCM';
        else if (codec === 'opus') codecLabel = 'Opus';
        else codecLabel = codec.toUpperCase();

        const channelLabel = channels === 8 ? '7.1' : channels === 6 ? '5.1' : channels === 2 ? '2.0' : `${channels}ch`;

        if (codecLabel === 'DTS:X') {
          audioTag = channels >= 6 ? `DTS:X ${channelLabel}` : 'DTS:X';
        } else if (isLossless) {
          audioTag = channels >= 6 ? `${codecLabel} ${channelLabel}` : codecLabel;
        } else {
          audioTag = codec === 'eac3' ? `DDP ${channelLabel}` : `${codecLabel} ${channelLabel}`;
        }

        if (isAtmos && !/atmos/i.test(audioTag)) {
          audioTag = `${audioTag} Atmos`;
        }
      }
    }

    let releaseGroupTag = '';
    let sourceTag = '';

    // Manual overrides for files with no parseable release group in the filename
    const KNOWN_RELEASE_GROUPS = {
      'Grand Theft Auto VI - An Extended Look': 'SomniWare',
    };
    for (const knownTitle in KNOWN_RELEASE_GROUPS) {
      if (name.includes(knownTitle)) {
        releaseGroupTag = KNOWN_RELEASE_GROUPS[knownTitle];
        break;
      }
    }

    // Tokens that must NEVER be mistaken for a release group name
    const TECH_TOKEN_RE = /^(?:\d{3,4}p|4k|8k|hevc|h\.?26[45]|avc|x26[45]|av1|vp9|vp8|webdl|web-?dl|webrip|web-?rip|web|bluray|blu-?ray|bdrip|bdremux|bd|remux|hdtv|pdtv|sdtv|dvd|hdcam|opus|flac|dts(?:-?hd)?(?:-?ma|-?hra)?|dts:x|truehd|atmos|ac3|eac3|ddp\d?(?:\.\d)?|dd\+?|aac|mp3|pcm|alac|hdr10\+?|hdr|dv|hlg|multi-?audio|dual-?audio|multi|dual|uhd|hybrid|repack|proper|real|rerip)$/i;
    const isTechToken = (str) => TECH_TOKEN_RE.test((str || '').trim());

    if (/\b(BDRemux|BD[-\s]?Remux|BluRay[-\s]?Remux|Remux)\b/i.test(name)) {
      sourceTag = 'Remux';
    } else if (/\b(BDRip|BluRay|Blu-Ray|Bluray)\b|\bBD(?=[-\s]?\d{3,4}p)/i.test(name)) {
      sourceTag = 'Bluray';
    } else if (/\b(WEB-DL|WEBDL)\b/i.test(name)) {
      sourceTag = 'WEBDL';
    } else if (/\b(WEBRip|WEB-Rip)\b/i.test(name)) {
      sourceTag = 'WEBRip';
    } else if (/\bWEB\b/i.test(name)) {
      sourceTag = 'WEB';
    } else if (/\bHDTV\b/i.test(name)) {
      sourceTag = 'HDTV';
    } else if (/\bPDTV\b/i.test(name)) {
      sourceTag = 'PDTV';
    } else if (/\bDVD\b/i.test(name)) {
      sourceTag = 'DVD';
    } else if (/\bSDTV\b/i.test(name)) {
      sourceTag = 'SDTV';
    } else if (/\bHDCAM\b/i.test(name)) {
      sourceTag = 'HDCAM';
    }

    let yearParens = '';
    const yearMatch = name.match(/\((\d{4}(?:-\d{4})?)\)/);
    if (yearMatch) {
      yearParens = yearMatch[0];
      name = name.replace(yearMatch[0], '').trim();
    }

    const editionPattern = /\b(Extended\s+Cut|Director(?:'?s)?\s+Cut|Theatrical(?:\s+Cut)?|Unrated|Uncut|Special\s+Edition|Ultimate\s+Edition|Redux)\b/gi;
    let editionTag = '';
    const editionMatch = name.match(editionPattern);
    if (editionMatch) {
      editionTag = editionMatch[0].replace(/\s+/g, ' ').trim();
      name = name.replace(editionPattern, '').trim();
    }

    // Catches stuck-on groups like "Title -Some-Group (WEBRip-1080p HEVC)" -
    // space before hyphen, NO space after (unlike normal " - " separators),
    // sitting directly before the trailing tech-info parens block.
    const stuckGroupPattern = /\s-([^\s()][^()]*?)\s*(?=\([^()]*(?:WEB|Bluray|Remux|HDTV|PDTV|DVD|SDTV|HEVC|H\.264|H\.265|x26[45]|AV1|HDR|DDP|AC3|DTS|TrueHD|FLAC|Opus|\d{3,4}p)[^()]*\)\s*$)/i;
    const stuckGroupMatch = name.match(stuckGroupPattern);
    if (stuckGroupMatch) {
      const candidate = stuckGroupMatch[1].trim();
      if (candidate.length >= 2 && !isTechToken(candidate) && !/\s{2,}/.test(candidate)) {
        releaseGroupTag = candidate;
        name = name.replace(stuckGroupPattern, '').trim();
      }
    }

    name = name.replace(/\(([^()]*(?:WEB|Bluray|Remux|HDTV|PDTV|DVD|SDTV|HEVC|H\.264|H\.265|x26[45]|AV1|HDR|DDP|AC3|DTS|TrueHD|FLAC|Opus|\d{3,4}p)[^()]*)\)/gi, (match, inner) => {
      const lastSepIdx = inner.lastIndexOf(' - ');
      if (lastSepIdx !== -1) {
        let candidate = inner.slice(lastSepIdx + 3).trim();
        // strip a tech tag accidentally glued onto the front (e.g. "1080p-Some-Group" -> "Some-Group"),
        // leftover from older corrupted runs
        const stuckPrefix = candidate.match(/^(\d{3,4}p|HEVC|H\.264|H\.265|x26[45]|AVC|AV1|WEBDL|WEBRip|WEB|BluRay|Bluray|Remux|HDTV|Opus|FLAC|DTS|TrueHD|AC3|EAC3|DDP|AAC)-(.+)$/i);
        if (stuckPrefix) candidate = stuckPrefix[2];
        if (candidate.length >= 2 && !isTechToken(candidate) && !/\s{2,}/.test(candidate) && !releaseGroupTag) {
          releaseGroupTag = candidate;
        }
      }
      return '';
    }).trim();

    const stripTechTags = (s) => s
      .replace(/\b(BDRip|BDRemux|BluRay|Blu-Ray|Bluray|WEB-DL|WEBDL|WEBRip|WEB-Rip|HDTV|PDTV|SDTV|HDCAM|DVD)\b/gi, '')
      .replace(/\b(AMZN|DSNP|NF|CR|UHD|Hybrid|REMUX)\b/gi, '')
      .replace(/\biT\b/g, '')
      .replace(/\bWEB[-]?\b/gi, '')
      .replace(/\b(H\.264|x264|AVC|H\.265|x265|HEVC|AV1)\b/gi, '')
      .replace(/\b(TrueHD|DTS-HD MA|DTS-HD HRA|DTS-HD|DTS:X|Atmos)\b/gi, '')
      .replace(/\b(EAC3|AC3|FLAC|AAC|MP3)\b/gi, '')
      .replace(/\bOpus(\s+\d[\d.]*ch)?\b/gi, '')
      .replace(/\bDDP(\s*\d[\d.]*)?/gi, '')
      .replace(/\bHDR10\+?\b/gi, '')
      .replace(/\bHDR\b/gi, '')
      .replace(/\bDolby\s*Vision\b/gi, '')
      .replace(/(?<![a-zA-Z])DV(?![a-zA-Z])/g, '')
      .replace(/\bHLG\b/gi, '')
      .replace(/\b\d{3,4}p\b/gi, '')
      .replace(/\b\d+[\s.]\d+\b/gi, '')
      .replace(/\b\d+ch\b/gi, '')
      .replace(/\d+x\d+/gi, '')
      .replace(/,?\s*Dual[-\s]*Audio\b/gi, '')
      .replace(/,?\s*Multi[-\s]*Audio\b/gi, '')
      .replace(/,?\s*(?:Multi-?Subs?|MSubs?)/gi, '')
      .replace(/,?\s*Multiple Subtitle/gi, '')
      .replace(/\s*\+\s*/g, ' ')
      .trim()
      .replace(/^[,\-\s]+|[,\-\s]+$/g, '')
      .trim();

    name = name.replace(/[(]\s*(?:Multi[-\s]?Subs?|MSubs?|Multiple Subtitles?|Dual[-\s]?Audio|Multi[-\s]?Audio)\s*[)]/gi, "").trim();
    let preservedParens = '';
    const parenMatch = name.match(/\(([^()]+)\)\s*$/);
    if (parenMatch) {
      const inner = stripTechTags(parenMatch[1]);
      if (inner.length > 0) {
        preservedParens = '(' + inner + ')';
      }
      name = name.replace(/\(([^()]+)\)\s*$/, '').trim();
    }

    if (!editionTag && videoStream) {
      const rawTitle = (videoStream.tags && videoStream.tags.title) ? videoStream.tags.title : '';
      const embeddedEdition = rawTitle.match(editionPattern);
      if (embeddedEdition) {
        editionTag = embeddedEdition[0].replace(/\s+/g, ' ').trim();
      }
    }

    // Strip redundant literal "Episode ##" title when it's just the ep code repeated
    name = name.replace(
      /(S\d{2}E\d{2,4}(?:[-+]E\d{2,4})?)[\s._-]*Episode[\s._]*\d{1,3}\b\.?/gi,
      '$1'
    );

    const epSepRegex = /(S\d{2}E\d{2,4}(?:[-+]E\d{2,4})?)[\s-]*(\S)/i;
    const epSepMatch = name.match(epSepRegex);
    if (epSepMatch) {
      name = name.replace(epSepRegex, '$1\x00EP_TITLE_SEP\x00$2');
    }

    const leadingBracketMatch = name.match(/^\[([^\]]+)\]\s*/);
    if (leadingBracketMatch && !isBracketedMovieTitle && !releaseGroupTag && !isTechToken(leadingBracketMatch[1].trim())) {
      releaseGroupTag = leadingBracketMatch[1].trim();
    }
    if (!isBracketedMovieTitle) {
      name = name.replace(/^\[[^\]]+\]\s*/g, '');
    }
    name = name.replace(/\[[A-F0-9]{6,8}\]/gi, '');

    // Group name: letters/digits/underscore, allowing single interior spaces
    // (covers multi-word groups like "Anime Time") but never hyphens, so we
    // can't regress into swallowing an earlier tech token like WEBDL/HDTV.
    const GROUP_NAME_SRC = '[a-zA-Z0-9\\u0400-\\u04FF_.-]+(?: [a-zA-Z0-9\\u0400-\\u04FF_.-]+)*';
    const TECH_PREFIX_SRC = '(?:\\d{3,4}p|HEVC|H\\.264|H\\.265|x26[45]|AVC|AV1|WEBDL|WEBRip|WEB|BluRay|Bluray|Remux|HDTV|Opus|FLAC|DTS|TrueHD|AC3|EAC3|DDP|AAC)';
    const groupChainRegex = new RegExp('(?:' + TECH_PREFIX_SRC + '-)+(' + GROUP_NAME_SRC + ')$', 'i');
    const releaseGroupMatch = name.match(groupChainRegex);
    if (releaseGroupMatch && releaseGroupMatch[1].trim().length >= 2 && !releaseGroupTag && !isTechToken(releaseGroupMatch[1])) {
      releaseGroupTag = releaseGroupMatch[1].trim();
      name = name.replace(groupChainRegex, '').trim();
    }

    name = name.replace(/\b(Rus|Eng|Ger|Fre|Spa|Ita|Por|Jpn|Chi|Kor|Ara|Pol|Dut|Swe|Nor|Dan|Fin|Tur|Heb|Hin|Vie|Tha)\b/g, '');
    name = name.replace(/\b(TV-MA|TV-14|TV-PG|TV-G|TV-Y7|TV-Y|MA15\+|R18\+|M15\+|NC-17|PG-13|MA)\b/g, '');
    name = name.replace(/\bH\.?264\b/gi, '');
    name = name.replace(/\bH\s264\b/gi, '');
    name = name.replace(/\bx264\b/gi, '');
    name = name.replace(/\bAVC\b/gi, '');
    name = name.replace(/\bH\.?265\b/gi, '');
    name = name.replace(/\bH\s265\b/gi, '');
    name = name.replace(/\bx265\b/gi, '');
    name = name.replace(/\bHEVC\b/gi, '');
    name = name.replace(/\bAV1\b/gi, '');
    name = name.replace(/\bHi10P?\b/gi, '');
    name = name.replace(/\b10bit\b/gi, '');
    name = name.replace(/\b[248]K\b/gi, '');


    name = name.replace(
      /\b(WEB-DL|WEBDL|WEBRip|WEB-Rip|WEB|BluRay|Blu-Ray|Bluray|BDRip|BDRemux|BD)[-\s]?(?=\d{3,4}p)/gi,
      ''
    );

    name = name.replace(/\b(AMZN|DSNP|NF|CR|WEB-DL|WEBDL|WEBRip|WEB-Rip|BluRay|Blu-Ray|Bluray|BDRemux|BD[-\s]?Remux|BluRay[-\s]?Remux|REMUX|BDRip|BD|UHD|Hybrid|HDTV|PDTV|DVD|SDTV|HDCAM)\b/gi, '');
    name = name.replace(/\biT\b/g, '');
    name = name.replace(/(?<![a-zA-Z])WEB(?![-a-zA-Z])/g, '');
    name = name.replace(/\b(?:REPACK|PROPER|RERIP)\d?\b/g, '');
    name = name.replace(/\bREAL\b/g, '');
    name = name.replace(/\bDDPA\b/gi, '');
    name = name.replace(/(?<![a-zA-Z])MAX(?![a-zA-Z])/g, '');
    name = name.replace(/(?<![SE]\d)\bv[2-9]\b(?!\d)/gi, '');
    name = name.replace(/(S\d{2}E\d{2,4}(?:[-+]E\d{2,4})?)v\d+/gi, '$1');

    name = name.replace(/\bVOSTFR\b/gi, '');
    name = name.replace(/\bVOSTA\b/gi, '');
    name = name.replace(/\bVOSTDE\b/gi, '');
    name = name.replace(/\bVOSTES\b/gi, '');
    name = name.replace(/\bVFF\b/g, '');
    name = name.replace(/(?<![a-zA-Z])VF(?![a-zA-Z])/g, '');
    name = name.replace(/\bMSubs?\b/gi, '');
    name = name.replace(/\bMulti-?Subs?\b/gi, '');

    name = name.replace(/\bDTS[-\s]?HD[-\s]?MA\b/gi, '');
    name = name.replace(/\bDTS[-\s]?HD[-\s]?HRA\b/gi, '');
    name = name.replace(/\bDTS[-\s]?HD\b/gi, '');
    name = name.replace(/\bDTS:X\b/gi, '');
    name = name.replace(/\bDTS\b/gi, '');
    name = name.replace(/\bTrueHD\b/gi, '');
    name = name.replace(/\bAtmos\b/gi, '');
    name = name.replace(/\bDDP\s*5[\s.]?1\b/gi, '');
    name = name.replace(/\bDDP\s*2[\s.]?0\b/gi, '');
    name = name.replace(/\bDDP\b/gi, '');
    name = name.replace(/\bDD\+\b/gi, '');
    name = name.replace(/\bDD\s*5[\s.]?1\b/gi, '');
    name = name.replace(/\bDD\s*7[\s.]?1\b/gi, '');
    name = name.replace(/\bDD\s*2[\s.]?0\b/gi, '');
    name = name.replace(/\bDD\b/gi, '');
    name = name.replace(/\bEAC3\b/gi, '');
    name = name.replace(/\bAC3\s*5[\s.]?1\b/gi, '');
    name = name.replace(/\bAC3\s*2[\s.]?0\b/gi, '');
    name = name.replace(/\bAC3\b/gi, '');
    name = name.replace(/\bAAC\s*2[\s.]?0\b/gi, '');
    name = name.replace(/\bAAC\b/gi, '');
    name = name.replace(/\bFLAC\s*2[\s.]?0\b/gi, '');
    name = name.replace(/\bFLAC\b/gi, '');
    name = name.replace(/\bOpus\s*2[\s.]?0\b/gi, '');
    name = name.replace(/\bOpus\b/gi, '');
    name = name.replace(/\bMP3\b/gi, '');
    name = name.replace(/\b5[\s.]1\b/gi, '');
    name = name.replace(/\b7[\s.]1\b/gi, '');
    name = name.replace(/\b2[\s.]0\b/gi, '');
    name = name.replace(/\bDual-?Audio\b/gi, '');
    name = name.replace(/\bDUAL(?!-Audio)\b/gi, '');
    name = name.replace(/\bMulti-?Audio\b/gi, '');
    name = name.replace(/\bMULTi\b/gi, '');

    name = name.replace(/\bHDR10\+\b/gi, '');
    name = name.replace(/\bHDR10\b/gi, '');
    name = name.replace(/\bHDR\b/gi, '');
    name = name.replace(/\bDolby\s*Vision\b/gi, '');
    name = name.replace(/(?<![a-zA-Z])DV(?![a-zA-Z])/g, '');
    name = name.replace(/\bHLG\b/gi, '');

    name = name.replace(/\(\s*[-\s]*\)/g, '');
    name = name.trim();

    const hasEpisodeTitle = name.includes('\x00EP_TITLE_SEP\x00');
    const epCodeMatch = name.match(/S\d{2}[\s]?E\d{2,4}(?:[-+]E\d{2,4})?/i); if (epCodeMatch) { name = name.replace(epCodeMatch[0], epCodeMatch[0].replace(/S(\d{2})\s+E(\d{2,4})/, "S$1E$2")); }

    if (epCodeMatch) {
      const epCodeIdx = name.indexOf(epCodeMatch[0]);
      const rawTitlePart = name.substring(0, epCodeIdx);
      const titlePart = rawTitlePart.replace(/\s*-\s*$/, '').trim();
      const titleHasHyphen = /\s-\s/.test(titlePart);
      const hasHyphenBeforeEp = /\s+-\s*$/.test(rawTitlePart);
      const needsHyphen = hasEpisodeTitle || titleHasHyphen;

      if (needsHyphen && !hasHyphenBeforeEp) {
        name = name.replace(/\s+(?=S\d{2}E\d{2})/i, ' - ');
      } else if (!needsHyphen && hasHyphenBeforeEp) {
        name = name.replace(/\s+-\s+(?=S\d{2}E\d{2})/i, ' ');
      }
    }

    name = name.replace(/\x00EP_TITLE_SEP\x00/g, ' - ');

    

    name = name.replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|vs)\.(?=\s)/gi, '$1DOT');
    name = name.replace(/\.([a-z]{2,4})(?=\s|-|pt|$)/gi, 'DOT$1');
    name = name.replace(/[._]/g, ' ');
    name = name.replace(/DOT/g, '.');

    if (!isBracketedMovieTitle) {
      name = name.replace(/\[[^\]]*\]/g, '');
    }

    name = name.replace(/\s*\+\s*/g, ' ').trim();

    name = name.replace(/\s+/g, ' ').trim();
    name = name.replace(/[\s-]+$/, '').trim();
    name = name.replace(/\s+-+\s*$/, '').trim();
    name = name.replace(/(\s+-){2,}/g, ' -').trim();
    name = name.replace(/-{2,}/g, '-');
    name = name.replace(/\s-\s-\s/g, ' - ');

    const resMap = {
      '480p': '480p', '576p': '576p', '720p': '720p',
      '1080p': '1080p', '1440p': '1440p',
      '4KUHD': '2160p', 'DCI4K': '2160p', '8KUHD': '8K',
    };

    const resMatch = name.match(/\b(480p|576p|720p|1080p|1440p|2160p)\b/i);
    const resFallback = resMap[file.video_resolution] || '';
    const resPart = resMatch ? resMatch[0] : resFallback;

    const sourceResPart = sourceTag && resPart
      ? `${sourceTag}-${resPart}`
      : sourceTag || resPart;

    if (!releaseGroupTag || /^(sonarr|radarr|lidarr|readarr)$/i.test(releaseGroupTag.trim())) {
      releaseGroupTag = 'UnknownGroup';
    }

    const suffix = [isMultiAudio ? 'Multi-Audio' : (isDualAudio ? 'Dual-Audio' : ''), sourceResPart, repackTag, hdrTag, videoCodecTag, audioTag, releaseGroupTag ? `- ${releaseGroupTag}` : ''].filter(Boolean).join(' ');
    const suffixFormatted = suffix ? `(${suffix})` : '';

    if (resMatch) {
      name = name.replace(resMatch[0], '').replace(/\s+/g, ' ').trim();
    }

    name = name.replace(/\s+-\s+$/, '').trim();

    let movieVersion = '';
    if (versionTag) {
      const epVer = /(S\d{2}E\d{2,4}(?:[-+]E\d{2,4})?)(?![v\d])/i;
      if (epVer.test(name)) name = name.replace(epVer, `$1${versionTag}`);
      else movieVersion = `[${versionTag}]`;
    }

    const finalParts = [name, yearParens, movieVersion, preservedParens, suffixFormatted].filter(Boolean);
    name = finalParts.join(' ').replace(/\s+/g, ' ').trim();

    const newFileName = path.join(dir, name + ext);

    if (fileNameOld === newFileName) {
      return {
        file,
        removeFromDB: false,
        updateDB: false,
        infoLog: 'Filename already clean, no rename needed.\n',
      };
    }

    fs.renameSync(fileNameOld, newFileName);
    file._id = newFileName;
    file.file = newFileName;

    try {
      const { spawn } = require('child_process');
      const notify = `
const f = ${JSON.stringify(newFileName)};
const targets = ${JSON.stringify([
  { url: SONARR.u, key: SONARR.k, list: 'series', cmd: 'RescanSeries', idKey: 'seriesId' },
  { url: RADARR.u, key: RADARR.k, list: 'movie', cmd: 'RescanMovie', idKey: 'movieId' },
].filter((t) => t.url && t.key))};
(async () => {
  for (const t of targets) {
    const items = await (await fetch(t.url + '/' + t.list + '?apikey=' + t.key)).json();
    const hit = items.find(i => i.path && f.startsWith(i.path + '/'));
    if (hit) {
      await fetch(t.url + '/command?apikey=' + t.key, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: t.cmd, [t.idKey]: hit.id }) });
      return;
    }
  }
})().catch(() => {});
`;
      spawn('node', ['-e', notify], { detached: true, stdio: 'ignore' }).unref();
    } catch (e) {
      console.log('arr notify failed: ' + e.message);
    }

    return {
      file,
      removeFromDB: false,
      updateDB: true,
      infoLog: `Renamed: ${path.basename(fileNameOld)} -> ${path.basename(newFileName)}\n`,
    };

  } catch (err) {
    console.log(err);
    return {
      file,
      removeFromDB: false,
      updateDB: false,
      infoLog: `Error during rename: ${err.message}\n`,
    };
  }
};

module.exports.details = details;
module.exports.plugin = plugin;
