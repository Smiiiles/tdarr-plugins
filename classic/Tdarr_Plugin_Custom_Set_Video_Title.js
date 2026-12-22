// tdarrSkipTest
const details = () => ({
  id: 'Tdarr_Plugin_Custom_Set_Video_Title',
  Stage: 'Pre-processing',
  Name: 'Custom - Set Video & Audio Track Titles',
  Type: 'Video',
  Operation: 'Transcode',
  Description: 'Sets video track title from filename and post-transcode bitrate. Sets audio track titles to bitrate, plus channel layout if Atmos. Backfills missing subtitle language tags from MediaInfo scan data. Uses mkvpropedit. Skips if titles already match.',
  Version: '3.1',
  Tags: 'metadata,title',
  Inputs: [],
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
    const path = require('path');
    const { execSync } = require('child_process');

    const rawStreams = file.ffProbeData.streams;
    const streams = Array.isArray(rawStreams) ? rawStreams : Object.values(rawStreams);
    streams.forEach((s, i) => { if (s.index === undefined) s.index = i; });

    const videoCodecNames = ['hevc', 'h264', 'av1', 'vp9', 'vp8', 'mpeg2video', 'mpeg4'];
    const videoStream = streams.find(s =>
      s.codec_type === 'video' ||
      (videoCodecNames.includes((s.codec_name || '').toLowerCase()) &&
        (s.codec_name || '').toLowerCase() !== 'mjpeg')
    );

    if (!videoStream) {
      response.infoLog += 'No video stream, skipping.\n';
      return response;
    }

    // VIDEO TITLE
    const filename = path.basename(file._id || '').replace(/\.[^.]+$/, '').replace(/-TdarrCacheFile-[a-zA-Z0-9_-]+/gi, '');

    const isBracketedMovieTitle = /^\[[^\]]+\](?!\s)/.test(filename) && /\(\d{4}(?:-\d{4})?\)/.test(filename);

    // ─── COMPREHENSIVE TOKEN STRIP (ported from Clean_Media_Renames) ──
    const stripAllTokens = (s) => s
      .replace(/\b(Rus|Eng|Ger|Fre|Spa|Ita|Por|Jpn|Chi|Kor|Ara|Pol|Dut|Swe|Nor|Dan|Fin|Tur|Heb|Hin|Vie|Tha)\b/g, '')
      .replace(/\b(TV-MA|TV-14|TV-PG|TV-G|TV-Y7|TV-Y|MA15\+|R18\+|M15\+|NC-17|PG-13|MA)\b/g, '')
      .replace(/\bH\.?264\b/gi, '')
      .replace(/\bH\s264\b/gi, '')
      .replace(/\bx264\b/gi, '')
      .replace(/\bAVC\b/gi, '')
      .replace(/\bH\.?265\b/gi, '')
      .replace(/\bH\s265\b/gi, '')
      .replace(/\bx265\b/gi, '')
      .replace(/\bHEVC\b/gi, '')
      .replace(/\bAV1\b/gi, '')
      .replace(/\bHi10P?\b/gi, '')
      .replace(/\b10bit\b/gi, '')
      .replace(/\b[248]K\b/gi, '')
      .replace(/\b[248]K\b/gi, '')
      .replace(/\b(WEB-DL|WEBDL|WEBRip|WEB-Rip|WEB|BluRay|Blu-Ray|Bluray|BDRip|BDRemux|BD)[-\s]?(?=\d{3,4}p)/gi, '')
      .replace(/\b(AMZN|DSNP|NF|CR|WEB-DL|WEBDL|WEBRip|WEB-Rip|BluRay|Blu-Ray|Bluray|BDRemux|BD[-\s]?Remux|BluRay[-\s]?Remux|REMUX|BDRip|BD|UHD|Hybrid|HDTV|PDTV|DVD|SDTV|HDCAM)\b/gi, '')
      .replace(/(?<![a-zA-Z])WEB(?![-a-zA-Z])/g, '')
      .replace(/\bREPACK\b/gi, '')
      .replace(/\bPROPER\b/gi, '')
      .replace(/\bREAL\b/gi, '')
      .replace(/\bRERIP\b/gi, '')
      .replace(/\bDDPA\b/gi, '')
      .replace(/(?<![a-zA-Z])MAX(?![a-zA-Z])/g, '')
      .replace(/(?<![SE]\d)\bv[23]\b(?!\d)/gi, '')
      .replace(/\bVOSTFR\b/gi, '')
      .replace(/\bVOSTA\b/gi, '')
      .replace(/\bVOSTDE\b/gi, '')
      .replace(/\bVOSTES\b/gi, '')
      .replace(/\bVFF\b/g, '')
      .replace(/(?<![a-zA-Z])VF(?![a-zA-Z])/g, '')
      .replace(/\bMSubs?\b/gi, '')
      .replace(/\bMulti-?Subs?\b/gi, '')
      .replace(/\bDTS[-\s]?HD[-\s]?MA\b/gi, '')
      .replace(/\bDTS[-\s]?HD[-\s]?HRA\b/gi, '')
      .replace(/\bDTS[-\s]?HD\b/gi, '')
      .replace(/\bDTS:X\b/gi, '')
      .replace(/\bDTS\b/gi, '')
      .replace(/\bTrueHD\b/gi, '')
      .replace(/\bAtmos\b/gi, '')
      .replace(/\bDDP\s*5[\s.]?1\b/gi, '')
      .replace(/\bDDP\s*2[\s.]?0\b/gi, '')
      .replace(/\bDDP\b/gi, '')
      .replace(/\bDD\+\b/gi, '')
      .replace(/\bDD\s*5[\s.]?1\b/gi, '')
      .replace(/\bDD\s*7[\s.]?1\b/gi, '')
      .replace(/\bDD\s*2[\s.]?0\b/gi, '')
      .replace(/\bDD\b/gi, '')
      .replace(/\bEAC3\b/gi, '')
      .replace(/\bAC3\s*5[\s.]?1\b/gi, '')
      .replace(/\bAC3\s*2[\s.]?0\b/gi, '')
      .replace(/\bAC3\b/gi, '')
      .replace(/\bAAC\s*2[\s.]?0\b/gi, '')
      .replace(/\bAAC\b/gi, '')
      .replace(/\bFLAC\s*2[\s.]?0\b/gi, '')
      .replace(/\bFLAC\b/gi, '')
      .replace(/\bOpus\s*2[\s.]?0\b/gi, '')
      .replace(/\bOpus\b/gi, '')
      .replace(/\bMP3\b/gi, '')
      .replace(/\b5[\s.]1\b/gi, '')
      .replace(/\b7[\s.]1\b/gi, '')
      .replace(/\b2[\s.]0\b/gi, '')
      .replace(/\bDual-?Audio\b/gi, '')
      .replace(/\bDUAL(?!-Audio)\b/gi, '')
      .replace(/\bMulti-?Audio\b/gi, '')
      .replace(/\bMULTi\b/gi, '')
      .replace(/\bHDR10\+\b/gi, '')
      .replace(/\bHDR10\b/gi, '')
      .replace(/\bHDR\b/gi, '')
      .replace(/\bDolby\s*Vision\b/gi, '')
      .replace(/(?<![a-zA-Z])DV(?![a-zA-Z])/g, '')
      .replace(/\bHLG\b/gi, '')
      .replace(/\biT\b/g, '')
      .replace(/\s*\+\s*/g, ' ')
      .replace(/\b\d{3,4}p\b/gi, '')
      .replace(/\(\s*[-\s]*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/-[a-zA-Z0-9][a-zA-Z0-9_-]*$/, '')
      .replace(/^[,\-\s]+|[,\-\s]+$/g, '')
      .trim();

    const epCodeMatch = filename.match(/\b(S\d{2}[\s]?E\d{2}(?:[-+]E\d{2})?)\b/i);
    const episodeCode = epCodeMatch ? epCodeMatch[1].toUpperCase() : '';

    let seriesPart = '';
    let episodePart = '';

    if (epCodeMatch) {
      seriesPart = filename.substring(0, filename.indexOf(epCodeMatch[1]))
        .replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|vs)\.(?=\s)/gi, '$1DOT')
        .replace(/\.([a-z]{2,4})(?=\s|-|$)/gi, 'DOT$1')
        .replace(/[._]/g, ' ')
        .replace(/DOT/g, '.')
        .replace(/[-\s]+$/, '')
        .trim();

      const afterCode = filename.substring(filename.indexOf(epCodeMatch[1]) + epCodeMatch[1].length);
      episodePart = afterCode
        .replace(/[\[\(].*$/, '')
        .replace(/^\s*-\s*/, '')
        .replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|vs)\.(?=\s)/gi, '$1DOT')
        .replace(/\.([a-z]{2,4})(?=\s|-|$)/gi, 'DOT$1')
        .replace(/[._]/g, ' ')
        .replace(/DOT/g, '.')
        .trim();

      // Strip all known release/quality tokens from episode title
      episodePart = stripAllTokens(episodePart);
    } else {
      seriesPart = filename
        .replace(/\([^)]*(?:WEB|Bluray|Remux|HDTV|HEVC|H\.264|AV1|HDR|DDP|AC3|DTS|TrueHD|FLAC|Opus|\d{3,4}p)[^)]*\)/gi, '')
        .replace(/\(\d{4}(?:-\d{4})?\)/g, '')
        .replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|vs)\.(?=\s)/gi, '$1DOT')
        .replace(/\.([a-z]{2,4})(?=\s|-|$)/gi, 'DOT$1')
        .replace(/[._]/g, ' ')
        .replace(/DOT/g, '.');
      seriesPart = stripAllTokens(seriesPart);
    }

    let sourceTag = '';
    if (/\b(BDRemux|BD[-\s]?Remux|BluRay[-\s]?Remux|Remux)\b/i.test(filename)) {
      sourceTag = 'Bluray';
    } else if (/\b(BDRip|BluRay|Blu-Ray|Bluray)\b|\bBD(?=[-\s]?\d{3,4}p)/i.test(filename)) {
      sourceTag = 'Bluray';
    } else if (/\b(WEB-DL|WEBDL|WEBRip|WEB-Rip|WEB)\b/i.test(filename)) {
      sourceTag = 'WEB';
    } else if (/\bHDTV\b/i.test(filename)) {
      sourceTag = 'HDTV';
    }

    // ─── RELEASE GROUP EXTRACTION (ported from Clean_Media_Renames) ──
    const TECH_TOKEN_RE = /^(?:\d{3,4}p|4k|8k|hevc|h\.?26[45]|avc|x26[45]|av1|vp9|vp8|webdl|web-?dl|webrip|web-?rip|web|bluray|blu-?ray|bdrip|bdremux|bd|remux|hdtv|pdtv|sdtv|dvd|hdcam|opus|flac|dts(?:-?hd)?(?:-?ma|-?hra)?|dts:x|truehd|atmos|ac3|eac3|ddp\d?(?:\.\d)?|dd\+?|aac|mp3|pcm|alac|hdr10\+?|hdr|dv|hlg|multi-?audio|dual-?audio|multi|dual|uhd|hybrid|repack|proper|real|rerip)$/i;
    const isTechToken = (str) => TECH_TOKEN_RE.test((str || '').trim());

    let releaseGroupTag = '';

    const parenGroupMatch = filename.match(/\(([^()]*(?:WEB|Bluray|Remux|HDTV|PDTV|DVD|SDTV|HEVC|H\.264|AV1|HDR|DDP|AC3|DTS|TrueHD|FLAC|Opus|\d{3,4}p)[^()]*)\)/i);
    if (parenGroupMatch) {
      const inner = parenGroupMatch[1];
      const lastSepIdx = inner.lastIndexOf(' - ');
      if (lastSepIdx !== -1) {
        let candidate = inner.slice(lastSepIdx + 3).trim();
        const stuckPrefix = candidate.match(/^(\d{3,4}p|HEVC|H\.264|AVC|AV1|WEBDL|WEBRip|WEB|BluRay|Bluray|Remux|HDTV|Opus|FLAC|DTS|TrueHD|AC3|EAC3|DDP|AAC)-(.+)$/i);
        if (stuckPrefix) candidate = stuckPrefix[2];
        if (candidate.length >= 2 && !isTechToken(candidate) && !/\s{2,}/.test(candidate)) {
          releaseGroupTag = candidate;
        }
      }
    }

    if (!releaseGroupTag && !isBracketedMovieTitle) {
      const leadingBracketMatch = filename.match(/^\[([^\]]+)\]\s*/);
      if (leadingBracketMatch && !isTechToken(leadingBracketMatch[1].trim())) {
        releaseGroupTag = leadingBracketMatch[1].trim();
      }
    }

    if (!releaseGroupTag) {
      const GROUP_NAME_SRC = '[a-zA-Z0-9\\u0400-\\u04FF_-]+(?: [a-zA-Z0-9\\u0400-\\u04FF_-]+)*';
      const TECH_PREFIX_SRC = '(?:\\d{3,4}p|HEVC|H\\.264|AVC|AV1|WEBDL|WEBRip|WEB|BluRay|Bluray|Remux|HDTV|Opus|FLAC|DTS|TrueHD|AC3|EAC3|DDP|AAC)';
      const groupChainRegex = new RegExp('(?:' + TECH_PREFIX_SRC + '-)+(' + GROUP_NAME_SRC + ')$', 'i');
      const releaseGroupMatch = filename.match(groupChainRegex);
      if (releaseGroupMatch && releaseGroupMatch[1].trim().length >= 2 && !isTechToken(releaseGroupMatch[1])) {
        releaseGroupTag = releaseGroupMatch[1].trim();
      }
    }

    if (/^sonarr$/i.test(releaseGroupTag.trim())) releaseGroupTag = '';

    const roundTo16 = (bps) => {
      const kbps = bps / 1000;
      return Math.round(kbps / 16) * 16;
    };

    const videoBps = parseInt((videoStream.tags && (videoStream.tags["BPS-eng"] || videoStream.tags["BPS"])) || 0, 10) || parseInt(videoStream.bit_rate || 0, 10) || file.bit_rate;
    const bitrateKbps = videoBps / 1000;
    let bitratePart = "";
    if (bitrateKbps > 0) {
      if (bitrateKbps < 700) {
        bitratePart = `${roundTo16(videoBps)}kbps`;
      } else {
        const roundedBitrate = Math.round((bitrateKbps / 1000) * 2) / 2;
        bitratePart = `${roundedBitrate}Mbps`;
      }
    }

    const titleParts = epCodeMatch ? [] : [seriesPart];
    if (episodeCode) titleParts.push(episodeCode);
    if (episodePart) titleParts.push(episodePart);

    const suffixParts = [];
    if (releaseGroupTag) suffixParts.push(releaseGroupTag);
    if (bitratePart) suffixParts.push(bitratePart);
    if (sourceTag) suffixParts.push(sourceTag);

    const prefix = titleParts.filter(Boolean).join(' - ');
    const suffix = suffixParts.filter(Boolean).join(' - ');
    let newVideoTitle = prefix && suffix ? prefix + ' | ' + suffix : prefix || suffix;

    // AUDIO TITLES
    const audioStreams = streams.filter(s => s.codec_type === 'audio');

    // CHECK CURRENT TITLES + BITRATES VIA FFPROBE
    let currentVideoTitle = (videoStream.tags && videoStream.tags.title) || '';
    let currentAudioTitles = audioStreams.map(s => (s.tags && s.tags.title) || '');

    try {
      const raw = execSync(
        `/usr/lib/jellyfin-ffmpeg/ffprobe -v quiet -print_format json -show_streams "${file._id}"`,
        { timeout: 15000 }
      ).toString();
      const probed = JSON.parse(raw);
      const probedStreams = Array.isArray(probed.streams) ? probed.streams : Object.values(probed.streams || {});
      const probedVideo = probedStreams.find(s => s.codec_type === 'video');
      if (probedVideo) {
        currentVideoTitle = (probedVideo.tags && probedVideo.tags.title) || '';
      }
      const probedAudio = probedStreams.filter(s => s.codec_type === 'audio');
      currentAudioTitles = probedAudio.map(s => (s.tags && s.tags.title) || '');
      probedAudio.forEach((s, i) => {
        if (!audioStreams[i]) return;
        const br = parseInt(s.bit_rate || 0, 10) || parseInt((s.tags && (s.tags['BPS-eng'] || s.tags['BPS'])) || 0, 10);
        if (br) audioStreams[i].bit_rate = br;
      });
    } catch (probeErr) {
      response.infoLog += `ffprobe fallback failed, using cached titles: ${probeErr.message}\n`;
    }

    const audioCodecLosslessCodecs = ['flac', 'alac', 'truehd', 'mlp', 'pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_bluray'];
    const ffProbeBlob = JSON.stringify(file.ffProbeData || {}).toLowerCase();
    const buildAudioCodecTag = (s) => {
      const codec = (s.codec_name || '').toLowerCase();
      const channels = parseInt(s.channels || 2, 10);
      const isLossless = audioCodecLosslessCodecs.includes(codec);
      if (!isLossless && channels <= 2) return '';

      const profile = (s.profile || '').toLowerCase();
      const isAtmos = /atmos/.test(profile) || /atmos/.test(ffProbeBlob);
      const isDtsX = /dts:?x/.test(profile) || /dts:?x/.test(ffProbeBlob);

      let codecLabel = '';
      if (codec === 'eac3') codecLabel = 'DDP';
      else if (codec === 'ac3') codecLabel = 'AC3';
      else if (codec === 'truehd') codecLabel = 'TrueHD';
      else if (codec === 'dts') {
        if (isDtsX) codecLabel = 'DTS:X';
        else if (profile.includes('dts-hd ma')) codecLabel = 'DTS-HD MA';
        else if (profile.includes('dts-hd hra')) codecLabel = 'DTS-HD HRA';
        else codecLabel = 'DTS';
      } else if (codec === 'flac') codecLabel = 'FLAC';
      else if (codec === 'alac') codecLabel = 'ALAC';
      else if (codec.startsWith('pcm')) codecLabel = 'PCM';
      else if (codec === 'opus') codecLabel = 'Opus';
      else codecLabel = codec.toUpperCase();

      const channelLabel = channels === 8 ? '7.1' : channels === 6 ? '5.1' : channels === 2 ? '2.0' : `${channels}ch`;

      let tag;
      if (codecLabel === 'DTS:X') {
        tag = channels >= 6 ? `DTS:X ${channelLabel}` : 'DTS:X';
      } else if (isLossless) {
        tag = channels >= 6 ? `${codecLabel} ${channelLabel}` : codecLabel;
      } else {
        tag = codec === 'eac3' ? `DDP ${channelLabel}` : `${codecLabel} ${channelLabel}`;
      }

      if (isAtmos && !/atmos/i.test(tag)) tag = `${tag} Atmos`;
      return tag;
    };

    const ffProbeBlobAtmos = JSON.stringify(file.ffProbeData || {}).toLowerCase();
    const audioTitles = audioStreams.map(s => {
      const br = parseInt(s.bit_rate || 0, 10) || parseInt((s.tags && (s.tags['BPS-eng'] || s.tags['BPS'])) || 0, 10);
      const bitrateLabel = br > 0 ? `${roundTo16(br)}kbps` : '';
      const profile = (s.profile || '').toLowerCase();
      const isAtmos = /atmos/.test(profile) || /atmos/.test(ffProbeBlobAtmos);
      if (!isAtmos) return bitrateLabel;
      const channels = parseInt(s.channels || 2, 10);
      const channelLabel = channels === 8 ? '7.1' : channels === 6 ? '5.1' : channels === 2 ? '2.0' : channels === 1 ? '1.0' : `${channels}ch`;
      return [bitrateLabel, channelLabel].filter(Boolean).join(' - ');
    });

    // BACKFILL MISSING SUBTITLE LANGUAGE TAGS FROM MEDIAINFO SCAN
    const subtitleStreams = streams.filter(s => s.codec_type === 'subtitle');
    const mediaInfoTracks = (file.meta && file.meta.mediaInfo && Array.isArray(file.meta.mediaInfo.track)) ? file.meta.mediaInfo.track : [];
    const mediaInfoByStreamOrder = {};
    mediaInfoTracks.forEach(t => {
      if (t.StreamOrder !== undefined) mediaInfoByStreamOrder[String(t.StreamOrder)] = t;
    });
    const subtitleLanguageEdits = [];
    subtitleStreams.forEach((s, i) => {
      const currentLang = ((s.tags && s.tags.language) || '').toLowerCase();
      if (currentLang && currentLang !== 'und') return;
      const mi = mediaInfoByStreamOrder[String(s.index)];
      if (!mi || !mi.Language) return;
      subtitleLanguageEdits.push({ trackNum: i + 1, ietf: mi.Language, title: (s.tags && s.tags.title) || '' });
    });

    // SUBTITLE SIZE CHECK (detect-only, never modifies subtitle tracks)
    try {
      const fs = require('fs');
      const { spawnSync } = require('child_process');
      const FFPROBE = '/usr/lib/jellyfin-ffmpeg/ffprobe';
      const FFMPEG = '/usr/lib/jellyfin-ffmpeg/ffmpeg';
      const SMALL = 0.06;
      const LANGS = ['eng', 'en', 'swe', 'sv'];
      const SKIP_STYLE = /sign|title|titre|kara|song|lyric|insert|\b(op|ed)\b|^(op|ed)[\s_\d-]/i;
      const SKIP_TEXT = /\\(pos|move|kf|ko|k|K|clip|iclip|org|p[1-9])/;
      const xmlEsc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      if (subtitleLanguageEdits.length > 0) {
        response.infoLog += 'Sub size check: waiting for language backfill first.\n';
      } else {
        const fmt = JSON.parse(execSync(`${FFPROBE} -v quiet -print_format json -show_format "${file._id}"`, { timeout: 15000 }).toString());
        const globalTags = (fmt.format && fmt.format.tags) || {};
        const already = Object.keys(globalTags).some(k => k.toUpperCase() === 'TDARR_SUB_RATIO');
        const targets = subtitleStreams
          .map((st, i) => ({ st, trackNum: i + 1, lang: ((st.tags && st.tags.language) || '').toLowerCase() }))
          .filter(t => ['ass', 'ssa'].includes((t.st.codec_name || '').toLowerCase()) && LANGS.includes(t.lang));
        if (already) {
          response.infoLog += 'Sub size check: already done.\n';
        } else if (targets.length === 0) {
          response.infoLog += 'Sub size check: no English/Swedish ASS tracks.\n';
        } else {
          const results = [];
          targets.forEach(t => {
            let txt = '';
            try {
              txt = execSync(`${FFMPEG} -nostdin -v error -i "${file._id}" -map 0:${t.st.index} -t 600 -c copy -f ass -`, { timeout: 180000, maxBuffer: 64 * 1024 * 1024 }).toString();
            } catch (e) {
              response.infoLog += `Sub size check: extract failed for s${t.trackNum}: ${e.message}\n`;
              return;
            }
            let resX = 0;
            let resY = 0;
            let section = '';
            let styleFmt = null;
            let eventFmt = null;
            const sizes = {};
            const counts = {};
            txt.split(/\r?\n/).forEach(raw => {
              const l = raw.replace(/^\uFEFF/, '');
              if (/^\[.*\]$/.test(l.trim())) { section = l.trim().toLowerCase(); return; }
              let m;
              if ((m = l.match(/^PlayResX:\s*(\d+)/i))) { resX = parseInt(m[1], 10); return; }
              if ((m = l.match(/^PlayResY:\s*(\d+)/i))) { resY = parseInt(m[1], 10); return; }
              if (/^Format:/i.test(l)) {
                const f = l.replace(/^Format:\s*/i, '').split(',').map(x => x.trim().toLowerCase());
                if (section.includes('styles')) styleFmt = f;
                else if (section.includes('events')) eventFmt = f;
                return;
              }
              if (/^Style:/i.test(l)) {
                const parts = l.replace(/^Style:\s*/i, '').split(',');
                const ni = styleFmt && styleFmt.indexOf('name') >= 0 ? styleFmt.indexOf('name') : 0;
                const si = styleFmt && styleFmt.indexOf('fontsize') >= 0 ? styleFmt.indexOf('fontsize') : 2;
                sizes[(parts[ni] || '').trim()] = parseFloat(parts[si]);
                return;
              }
              if (/^Dialogue:/i.test(l)) {
                const parts = l.replace(/^Dialogue:\s*/i, '').split(',');
                const n = eventFmt ? eventFmt.length : 10;
                const sti = eventFmt && eventFmt.indexOf('style') >= 0 ? eventFmt.indexOf('style') : 3;
                const text = parts.slice(n - 1).join(',');
                const styleName = (parts[sti] || '').trim().replace(/^\*/, '');
                if (SKIP_STYLE.test(styleName) || SKIP_TEXT.test(text)) return;
                counts[styleName] = (counts[styleName] || 0) + 1;
              }
            });
            if (!resY) resY = resX ? (resX === 1280 ? 1024 : Math.round(resX * 3 / 4)) : 288;
            const main = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
            if (!main || !sizes[main]) {
              response.infoLog += `Sub size check: no dialogue style found for s${t.trackNum}\n`;
              return;
            }
            results.push({ t, main, ratio: sizes[main] / resY });
          });
          if (results.length === 0) {
            response.infoLog += 'Sub size check: nothing measured, will retry next pass.\n';
          } else {
            const entry = r => `s${r.t.trackNum} ${r.t.lang} ${r.ratio.toFixed(3)} ${r.main}`;
            // mkvpropedit replaces all global tags, so the existing ones are read first and written back too
            const existing = spawnSync('mkvextract', [file._id, 'tags', '-'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
            if (existing.status !== 0 && existing.status !== 1) throw new Error('could not read the existing tags, so none are written');
            const kept = (existing.stdout.match(/<Tag>[\s\S]*?<\/Tag>/g) || [])
              .filter(t => !/<TrackUID>/.test(t))
              .map(t => t.replace(/<Simple>\s*<Name>TDARR_SUB_(?:RATIO|SMALL)<\/Name>[\s\S]*?<\/Simple>\s*/g, ''))
              .filter(t => /<Simple>/.test(t)).join('\n');
            const merged = {};
            merged.TDARR_SUB_RATIO = results.map(entry).join('; ');
            const small = results.filter(r => r.ratio < SMALL);
            if (small.length) merged.TDARR_SUB_SMALL = small.map(entry).join('; ');
            const simples = Object.keys(merged).map(k => `    <Simple>\n      <Name>${xmlEsc(k)}</Name>\n      <String>${xmlEsc(merged[k])}</String>\n    </Simple>\n`).join('');
            const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE Tags SYSTEM "matroskatags.dtd">\n<Tags>\n${kept}\n  <Tag>\n${simples}  </Tag>\n</Tags>\n`;
            const tmpTagFile = file._id + '.tdarr_subtags.xml';
            fs.writeFileSync(tmpTagFile, xml);
            const r = spawnSync('mkvpropedit', [file._id, '--tags', 'global:' + tmpTagFile]);
            fs.unlinkSync(tmpTagFile);
            if (r.status === 0) {
              response.infoLog += `Sub size check: TDARR_SUB_RATIO=${merged.TDARR_SUB_RATIO}${small.length ? ` | TDARR_SUB_SMALL=${merged.TDARR_SUB_SMALL}` : ''}\n`;
            } else {
              response.infoLog += `Sub size check: mkvpropedit failed: ${(r.stderr || '').toString()}\n`;
            }
          }
        }
      }
    } catch (subErr) {
      response.infoLog += `Sub size check error: ${subErr.message}\n`;
    }

    // DECIDE WHAT NEEDS UPDATING
    const cqpMatch = currentVideoTitle.match(/- CQP \d+$/);
    if (cqpMatch && !newVideoTitle.includes('CQP')) {
      newVideoTitle = newVideoTitle + ' ' + cqpMatch[0];
    }
    const videoTitleCorrect = newVideoTitle && currentVideoTitle === newVideoTitle;
    const audioTitlesCorrect = audioTitles.every((t, i) => !t || currentAudioTitles[i] === t);

    if (videoTitleCorrect && audioTitlesCorrect && subtitleLanguageEdits.length === 0) {
      response.infoLog += 'All titles already correct, skipping.\n';
      return response;
    }

    // BUILD MKVPROPEDIT COMMAND
    let mkvArgs = `"${file._id}"`;

    if (newVideoTitle && !videoTitleCorrect) {
      response.infoLog += `Setting video title: "${newVideoTitle}"\n`;
      mkvArgs += ` --edit track:v1 --set name="${newVideoTitle}"`;
    }

    audioStreams.forEach((s, i) => {
      const newTitle = audioTitles[i];
      if (!newTitle) return;
      if (currentAudioTitles[i] === newTitle) return;
      response.infoLog += `Setting audio track ${i + 1} title: "${newTitle}"\n`;
      mkvArgs += ` --edit track:a${i + 1} --set name="${newTitle}"`;
    });

    subtitleLanguageEdits.forEach(({ trackNum, ietf, title }) => {
      response.infoLog += `Backfilling missing language tag for subtitle track ${trackNum} (title: "${title}"): language-ietf=${ietf}\n`;
      mkvArgs += ` --edit track:s${trackNum} --set language-ietf=${ietf}`;
    });

    try {
      const mkvCmd = `mkvpropedit ${mkvArgs}`;
      response.infoLog += `Running: ${mkvCmd}\n`;
      const result = execSync(mkvCmd, { timeout: 30000 }).toString();
      response.infoLog += `mkvpropedit output: ${result}\n`;
      response.processFile = false;
    } catch (mkvErr) {
      const stderrText = mkvErr.stderr ? mkvErr.stderr.toString() : '(no stderr)';
      const stdoutText = mkvErr.stdout ? mkvErr.stdout.toString() : '(no stdout)';
      response.infoLog += `mkvpropedit failed: ${mkvErr.message}\nSTDERR: ${stderrText}\nSTDOUT: ${stdoutText}\nCODE: ${mkvErr.status}\n`;
      response.processFile = false;
    }

  } catch (err) {
    console.log(err);
    response.infoLog += `Error: ${err.message}\n`;
    response.processFile = false;
  }

  return response;
};

module.exports.details = details;
module.exports.plugin = plugin;
