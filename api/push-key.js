"use strict";
// GET /api/push-key -> { key } : the PUBLIC VAPID key the browser needs to subscribe. Never returns anything private.
const { send, redisConfig } = require("./_push");
module.exports = (req, res) => {
    if (req.method !== "GET") { res.setHeader("Allow", "GET"); return send(res, 405, { error: "method_not_allowed" }); }
    const key = String(process.env.VAPID_PUBLIC_KEY || "").trim();
    if (!key || !String(process.env.VAPID_PRIVATE_KEY || "").trim() || !redisConfig()) return send(res, 503, { error: "not_configured" });
    return send(res, 200, { key });
};
