'use strict';

/**
 * server/src/early-hints.js — HTTP 103 Early Hints helper for fast First Paint / LCP.
 * Emits Link headers only when the underlying Node response stream supports writeEarlyHints().
 */
function sendEarlyHints(req, res, ver) {
    if (!req || !res || typeof res.writeEarlyHints !== 'function') return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const v = encodeURIComponent(String(ver || '14.0.0'));
    try {
        res.writeEarlyHints({
            link: [
                `</dist/splash.min.css?v=${v}>; rel=preload; as=style`,
                `</dist/boot.min.js?v=${v}>; rel=preload; as=script`,
                `</assets/yasd3d_logo_fast.jpg?v=${v}>; rel=preload; as=image`,
                '</assets/fonts/cinzel-latin.woff2>; rel=preload; as=font; type="font/woff2"; crossorigin'
            ]
        });
        return true;
    } catch (_) {
        return false;
    }
}

module.exports = { sendEarlyHints };
