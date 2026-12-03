/**
 * Smart Hub Personal Preview background service (docs/decisions/tizen.md, tv-parity.md).
 * Reads hub-preview.json written by the foreground app into wgt-private, pushes it with
 * webapis.preview.setPreviewData, then exits. System may also wake this service about every
 * 10 minutes; the same file is used then.
 */
var PREVIEW_FILE = "hub-preview.json";
var PRIVATE_DIR = "wgt-private";

function onStart() {}

function onExit() {}

function exitSoon() {
    try {
        tizen.application.getCurrentApplication().exit();
    } catch (e) {
        // Already exiting.
    }
}

function emptyPreview() {
    return { sections: [] };
}

function readPreviewFile(done) {
    tizen.filesystem.resolve(
        PRIVATE_DIR,
        function (dir) {
            var file;
            try {
                file = dir.resolve(PREVIEW_FILE);
            } catch (err) {
                done(emptyPreview());
                return;
            }
            file.openStream(
                "r",
                function (stream) {
                    var text = "";
                    try {
                        if (stream.bytesAvailable > 0) text = stream.read(stream.bytesAvailable);
                    } catch (readErr) {
                        stream.close();
                        done(emptyPreview());
                        return;
                    }
                    stream.close();
                    try {
                        done(JSON.parse(text));
                    } catch (parseErr) {
                        done(emptyPreview());
                    }
                },
                function () {
                    done(emptyPreview());
                },
            );
        },
        function () {
            done(emptyPreview());
        },
        "rw",
    );
}

function setPreview(data) {
    var payload = JSON.stringify({ sections: (data && data.sections) || [] });
    try {
        webapis.preview.setPreviewData(
            payload,
            function () {
                exitSoon();
            },
            function () {
                exitSoon();
            },
        );
    } catch (err) {
        exitSoon();
    }
}

function onRequest() {
    readPreviewFile(setPreview);
}

module.exports = {
    onStart: onStart,
    onRequest: onRequest,
    onExit: onExit,
};
