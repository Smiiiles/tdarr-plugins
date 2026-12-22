"use strict";
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.plugin = exports.measureAss = exports.details = void 0;
var details = function () { return ({
    name: 'Fill Subtitle Languages & Measure ASS Size',
    description: "\n  Fills in the language of subtitle tracks that have none (or \"und\") from Tdarr's MediaInfo scan, and measures the\n  dialogue font size of ASS/SSA subtitles so files with hard to read subtitles can be found.\n  The size is stored in TDARR_SUB_RATIO and TDARR_SUB_SMALL file tags. The subtitles themselves are not changed.\n  Only changes MKV files, in place with mkvpropedit.\n  ",
    style: {
        borderColor: 'orange',
    },
    tags: 'subtitle',
    isStartPlugin: false,
    pType: '',
    requiresVersion: '2.11.01',
    sidebarPosition: -1,
    icon: '',
    inputs: [
        {
            label: 'Fill In Subtitle Languages',
            name: 'backfillSubtitleLanguages',
            type: 'boolean',
            defaultValue: 'true',
            inputUI: {
                type: 'switch',
            },
            tooltip: 'Set the language of subtitle tracks with no language (or und) from the MediaInfo scan, if it has one.',
        },
        {
            label: 'Measure ASS Subtitle Size',
            name: 'measureSubtitles',
            type: 'boolean',
            defaultValue: 'true',
            inputUI: {
                type: 'switch',
            },
            tooltip: "Measure the dialogue font size of ASS/SSA subtitles as a share of the video height and store it in a\n      TDARR_SUB_RATIO file tag. Tracks below the threshold are also listed in a TDARR_SUB_SMALL tag.",
        },
        {
            label: 'Subtitle Languages To Measure',
            name: 'measureLanguages',
            type: 'string',
            defaultValue: 'eng,en,swe,sv',
            inputUI: {
                type: 'text',
                displayConditions: {
                    logic: 'AND',
                    sets: [{ logic: 'AND', inputs: [{ name: 'measureSubtitles', value: 'true', condition: '===' }] }],
                },
            },
            tooltip: 'Comma separated subtitle language codes to measure.',
        },
        {
            label: 'Small Subtitle Threshold',
            name: 'smallThreshold',
            type: 'number',
            defaultValue: '0.06',
            inputUI: {
                type: 'text',
                displayConditions: {
                    logic: 'AND',
                    sets: [{ logic: 'AND', inputs: [{ name: 'measureSubtitles', value: 'true', condition: '===' }] }],
                },
            },
            tooltip: 'Font size as a share of the subtitle canvas height below which a track counts as small, e.g. 0.06.',
        },
    ],
    outputs: [
        {
            number: 1,
            tooltip: 'Continue to next plugin',
        },
    ],
}); };
exports.details = details;
// Styles and lines that aren't dialogue: signs, titles, karaoke, songs, and positioned/drawn lines.
// Non-letter boundaries prevent matching dialogue styles like "Subtitle", "Subtitles" or "Design".
var SKIP_STYLE = /(?:^|[^a-zA-Z])(?:signs?|titles?|titres?|kara(?:oke)?|songs?|lyrics?|insert|op|ed)(?![a-zA-Z])/i;
var SKIP_TEXT = /\\(pos|move|kf|ko|k|K|clip|iclip|org|p[1-9])/;
// Finds the style used by most dialogue lines and returns its font size and the script's canvas height.
var measureAss = function (text) {
    var resX = 0;
    var resY = 0;
    var section = '';
    var styleFmt = [];
    var eventFmt = [];
    var sizes = {};
    var counts = {};
    text.split(/\r?\n/).forEach(function (raw) {
        var line = raw.replace(/^\uFEFF/, '');
        var _a = line.split(':'), key = _a[0], rest = _a.slice(1);
        var value = rest.join(':').trim();
        if (/^\[.*\]$/.test(line.trim())) {
            section = line.trim().toLowerCase();
        }
        else if (/^PlayResX$/i.test(key)) {
            resX = parseInt(value, 10);
        }
        else if (/^PlayResY$/i.test(key)) {
            resY = parseInt(value, 10);
        }
        else if (/^Format$/i.test(key)) {
            var fields = value.split(',').map(function (x) { return x.trim().toLowerCase(); });
            if (section.includes('styles'))
                styleFmt = fields;
            else if (section.includes('events'))
                eventFmt = fields;
        }
        else if (/^Style$/i.test(key)) {
            var parts = value.split(',');
            var nameIdx = styleFmt.includes('name') ? styleFmt.indexOf('name') : 0;
            var sizeIdx = styleFmt.includes('fontsize') ? styleFmt.indexOf('fontsize') : 2;
            sizes[(parts[nameIdx] || '').trim()] = parseFloat(parts[sizeIdx]);
        }
        else if (/^Dialogue$/i.test(key)) {
            var parts = value.split(',');
            var fieldCount = eventFmt.length || 10;
            var styleIdx = eventFmt.includes('style') ? eventFmt.indexOf('style') : 3;
            var dialogue = parts.slice(fieldCount - 1).join(',');
            var styleName = (parts[styleIdx] || '').trim().replace(/^\*/, '');
            if (SKIP_STYLE.test(styleName) || SKIP_TEXT.test(dialogue))
                return;
            counts[styleName] = (counts[styleName] || 0) + 1;
        }
    });
    // ASS defaults when PlayResY is missing
    if (!resY) {
        if (!resX)
            resY = 288;
        else
            resY = resX === 1280 ? 1024 : Math.round((resX * 3) / 4);
    }
    var mainStyle = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    if (!mainStyle || !sizes[mainStyle])
        return null;
    return { resY: resY, mainStyle: mainStyle, fontSize: sizes[mainStyle] };
};
exports.measureAss = measureAss;
var xmlEsc = function (v) { return String(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
var mergeTagXml = function (existingXml, ratioVal, smallVal) {
    var newSimples = __spreadArray([
        "    <Simple>\n      <Name>TDARR_SUB_RATIO</Name>\n      <String>".concat(xmlEsc(ratioVal), "</String>\n    </Simple>")
    ], (smallVal
        ? ["    <Simple>\n      <Name>TDARR_SUB_SMALL</Name>\n      <String>".concat(xmlEsc(smallVal), "</String>\n    </Simple>")]
        : []), true).join('\n');
    var newTag = "  <Tag>\n".concat(newSimples, "\n  </Tag>\n");
    if (!existingXml || !/<Tags[\s>]/i.test(existingXml)) {
        return '<?xml version="1.0" encoding="UTF-8"?>\n'
            + "<!DOCTYPE Tags SYSTEM \"matroskatags.dtd\">\n<Tags>\n".concat(newTag, "</Tags>\n");
    }
    // Drop the tags of single tracks: "--tags global:" leaves those in the file alone, and mkvpropedit doesn't write the
    // global tags correctly when they are in the XML. Then strip previous TDARR_SUB_RATIO / TDARR_SUB_SMALL entries and
    // any Tag block left with no Simples.
    var cleaned = existingXml
        .replace(/<Tag>[\s\S]*?<\/Tag>\s*/gi, function (tag) { return (/<Track(?:UID|Number)>/i.test(tag) ? '' : tag); })
        .replace(/<Simple>\s*<Name>TDARR_SUB_(?:RATIO|SMALL)<\/Name>[\s\S]*?<\/Simple>\s*/gi, '')
        .replace(/<Tag>\s*(?:<Targets\s*\/>\s*|<Targets>[\s\S]*?<\/Targets>\s*)?<\/Tag>\s*/gi, '');
    return cleaned.replace(/<\/Tags>/i, "".concat(newTag, "</Tags>"));
};
// Undetermined, no linguistic content, uncoded and multiple languages
var isPlaceholder = function (language) { return ['', 'und', 'zxx', 'mis', 'mul']
    .includes(String(language || '').trim().toLowerCase().split(/[-_]/)[0]); };
var plugin = function (args) {
    var lib = require('../../../../../methods/lib')();
    // eslint-disable-next-line @typescript-eslint/no-unused-vars,no-param-reassign
    args.inputs = lib.loadDefaultValues(args.inputs, details);
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    var spawnSync = require('child_process').spawnSync;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    var fs = require('fs');
    var done = { outputFileObj: args.inputFileObj, outputNumber: 1, variables: args.variables };
    var filePath = args.inputFileObj._id;
    if (!/\.mkv$/i.test(filePath)) {
        args.jobLog('Not an MKV file, skipping.\n');
        return done;
    }
    var fileObj = args.inputFileObj;
    var rawStreams = (fileObj.ffProbeData && fileObj.ffProbeData.streams) || [];
    var streams = Array.isArray(rawStreams) ? rawStreams : Object.values(rawStreams);
    var subtitleStreams = streams.filter(function (s) { return s.codec_type === 'subtitle'; });
    var runMkvpropedit = function (mkvArgs) {
        var res = spawnSync(args.mkvpropeditPath, __spreadArray([filePath], mkvArgs, true), { encoding: 'utf8', timeout: 60000 });
        if (res.status === 0 || res.status === 1)
            return true;
        args.jobLog("mkvpropedit failed: ".concat(res.stderr || res.stdout || res.error, "\n"));
        return false;
    };
    if (args.inputs.backfillSubtitleLanguages === true) {
        var tracks_1 = (fileObj.mediaInfo && fileObj.mediaInfo.track)
            || (fileObj.meta && fileObj.meta.mediaInfo && fileObj.meta.mediaInfo.track) || [];
        var langArgs_1 = [];
        var filled_1 = [];
        subtitleStreams.forEach(function (s, i) {
            var currentLang = String((s.tags && s.tags.language) || '').toLowerCase();
            if (!isPlaceholder(currentLang))
                return;
            var mi = tracks_1.find(function (t) { return String(t.StreamOrder) === String(s.index); });
            if (!mi || isPlaceholder(mi.Language))
                return;
            args.jobLog("Setting language of subtitle track ".concat(i + 1, " to ").concat(mi.Language, "\n"));
            // "language" sets both the old ISO 639-2 element that ffprobe reads and the IETF one.
            langArgs_1.push('--edit', "track:s".concat(i + 1), '--set', "language=".concat(mi.Language));
            filled_1.push({ s: s, language: mi.Language });
        });
        if (langArgs_1.length > 0) {
            if (!runMkvpropedit(langArgs_1))
                throw new Error('mkvpropedit failed');
            // update the scan data in memory, so the size is measured in the same run
            filled_1.forEach(function (f) { f.s.tags = Object.assign({}, f.s.tags, { language: f.language }); });
        }
    }
    if (args.inputs.measureSubtitles !== true)
        return done;
    var languages = String(args.inputs.measureLanguages).split(',').map(function (l) { return l.trim().toLowerCase(); })
        .filter(function (l) { return l.length > 0; });
    var formatTags = ((fileObj.ffProbeData && fileObj.ffProbeData.format && fileObj.ffProbeData.format.tags)
        || {});
    var targets = subtitleStreams
        .map(function (s, i) { return ({ s: s, trackNum: i + 1, lang: String((s.tags && s.tags.language) || '').toLowerCase() }); })
        .filter(function (t) { return ['ass', 'ssa'].includes(String(t.s.codec_name || '').toLowerCase()) && (languages.includes(t.lang) || languages.includes(t.lang.split(/[-_]/)[0])); });
    if (Object.keys(formatTags).some(function (k) { return k.toUpperCase() === 'TDARR_SUB_RATIO'; })) {
        args.jobLog('Subtitle size already measured.\n');
        return done;
    }
    if (targets.length === 0) {
        args.jobLog('No ASS/SSA subtitles to measure.\n');
        return done;
    }
    var results = [];
    var small = [];
    targets.forEach(function (t) {
        var extract = spawnSync(args.ffmpegPath, ['-nostdin', '-v', 'error', '-i', filePath, '-map', "0:".concat(t.s.index), '-t', '600', '-c', 'copy', '-f', 'ass', '-'], { encoding: 'utf8', timeout: 180000, maxBuffer: 64 * 1024 * 1024 });
        var size = extract.status === 0 ? measureAss(extract.stdout) : null;
        if (!size) {
            args.jobLog("Could not measure subtitle track ".concat(t.trackNum, "\n"));
            return;
        }
        var ratio = size.fontSize / size.resY;
        var entry = "s".concat(t.trackNum, " ").concat(t.lang, " ").concat(ratio.toFixed(3), " ").concat(size.mainStyle);
        results.push(entry);
        if (ratio < Number(args.inputs.smallThreshold))
            small.push(entry);
    });
    if (results.length === 0)
        return done;
    // mkvpropedit replaces all global tags, so the existing ones are read first and written back too.
    var mkvextract = (args.mkvpropeditPath || 'mkvpropedit').replace(/mkvpropedit(\.exe)?$/i, 'mkvextract$1');
    var existing = spawnSync(mkvextract, [filePath, 'tags', '-'], { encoding: 'utf8', timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
    if (existing.status !== 0 && existing.status !== 1) {
        args.jobLog("Could not read the existing tags, so none are written: ".concat(existing.stderr || existing.stdout || existing.error, "\n"));
        return done;
    }
    var ratioText = results.join('; ');
    var smallTracks = small.join('; ');
    var tagFile = "".concat(filePath, ".tdarr_subtags.xml");
    fs.writeFileSync(tagFile, mergeTagXml(existing.stdout, ratioText, smallTracks));
    var written = runMkvpropedit(['--tags', "global:".concat(tagFile)]);
    fs.unlinkSync(tagFile);
    var smallText = smallTracks ? " | TDARR_SUB_SMALL=".concat(smallTracks) : '';
    if (written)
        args.jobLog("TDARR_SUB_RATIO=".concat(ratioText).concat(smallText, "\n"));
    return done;
};
exports.plugin = plugin;
