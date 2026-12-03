"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.plugin = exports.details = void 0;
var fs = require("fs");
var details = function () { return ({
    name: 'Hardlink Filter',
    description: "\n  Checks if the file has more than one hardlink, for example a torrent that is still seeding.\n  Output 1: single link, continue. Output 2: hardlinked or the check failed, skip it.\n  Hardlinked paths can be appended to a log file for a later requeue.\n  ",
    style: {
        borderColor: 'orange',
    },
    tags: '',
    isStartPlugin: false,
    pType: '',
    requiresVersion: '2.11.01',
    sidebarPosition: -1,
    icon: 'faQuestion',
    inputs: [
        {
            label: 'Log File',
            name: 'logFile',
            type: 'string',
            defaultValue: '/app/server/hardlink_skipped.txt',
            inputUI: { type: 'text' },
            tooltip: 'Hardlinked file paths are appended to this file, one per line. Leave empty to not log.',
        },
    ],
    outputs: [
        {
            number: 1,
            tooltip: 'Single link, continue',
        },
        {
            number: 2,
            tooltip: 'Hardlinked or the check failed, skip',
        },
    ],
}); };
exports.details = details;
var plugin = function (args) {
    var lib = require('../../../../../methods/lib')();
    // eslint-disable-next-line @typescript-eslint/no-unused-vars,no-param-reassign
    args.inputs = lib.loadDefaultValues(args.inputs, details);
    var filePath = args.inputFileObj._id;
    var out = function (n, msg) {
        args.jobLog("".concat(msg, "\n"));
        return { outputFileObj: args.inputFileObj, outputNumber: n, variables: args.variables };
    };
    var links;
    try {
        links = fs.statSync(filePath).nlink;
    }
    catch (err) {
        return out(2, "stat failed (".concat(err.message, "), skipping to be safe"));
    }
    if (links <= 1)
        return out(1, 'Single link, continuing');
    var logFile = String(args.inputs.logFile || '').trim();
    if (logFile) {
        try {
            fs.appendFileSync(logFile, "".concat(filePath, "\n"));
        }
        catch (err) {
            args.jobLog("Could not log path: ".concat(err.message, "\n"));
        }
    }
    return out(2, "File has ".concat(links, " hardlinks (torrent still seeding), skipping"));
};
exports.plugin = plugin;
