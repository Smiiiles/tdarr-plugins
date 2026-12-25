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
exports.plugin = exports.details = void 0;
var details = function () { return ({
    name: 'Fill Subtitle Languages',
    description: "\n  Fills in the language of subtitle tracks that have none (or \"und\") from Tdarr's MediaInfo scan.\n  Only changes MKV files, in place with mkvpropedit.\n  ",
    style: {
        borderColor: 'orange',
    },
    tags: 'subtitle',
    isStartPlugin: false,
    pType: '',
    requiresVersion: '2.11.01',
    sidebarPosition: -1,
    icon: '',
    inputs: [],
    outputs: [
        {
            number: 1,
            tooltip: 'Continue to next plugin',
        },
    ],
}); };
exports.details = details;
// Undetermined, no linguistic content, uncoded and multiple languages
var isPlaceholder = function (language) { return ['', 'und', 'zxx', 'mis', 'mul']
    .includes(String(language || '').trim().toLowerCase().split(/[-_]/)[0]); };
var plugin = function (args) {
    var lib = require('../../../../../methods/lib')();
    // eslint-disable-next-line @typescript-eslint/no-unused-vars,no-param-reassign
    args.inputs = lib.loadDefaultValues(args.inputs, details);
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    var spawnSync = require('child_process').spawnSync;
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
        // update the scan data in memory, so the next plugins in the flow see the language
        filled_1.forEach(function (f) { f.s.tags = Object.assign({}, f.s.tags, { language: f.language }); });
    }
    return done;
};
exports.plugin = plugin;
