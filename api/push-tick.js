"use strict";
// GET/POST /api/push-tick  (Authorization: Bearer CRON_SECRET) -- called every minute by a scheduler.
// Sends every notification whose time has come, exactly once, and forgets devices the push service says are gone.
const crypto = require("crypto");
const webpush = require("web-push");
const { redis, send } = require("./_push");

function authorized(req) {
    const secret = String(process.env.CRON_SECRET || "");
    const given = String(req.headers.authorization || "");
    if (!secret || secret.length < 16) return false;
    const a = Buffer.from(given), b = Buffer.from(`Bearer ${secret}`);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = async function handler(req, res) {
    if (req.method !== "GET" && req.method !== "POST") return send(res, 405, { error: "method_not_allowed" });
    if (!authorized(req)) return send(res, 401, { error: "unauthorized" });
    const pub = String(process.env.VAPID_PUBLIC_KEY || "").trim(), priv = String(process.env.VAPID_PRIVATE_KEY || "").trim();
    if (!pub || !priv) return send(res, 503, { error: "not_configured" });
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", pub, priv);
    const now = Date.now();
    try {
        const due = (await redis(["ZRANGEBYSCORE", "ps:due", "-inf", String(now), "LIMIT", "0", "40"])) || [];
        let sent = 0, dropped = 0, failed = 0;
        await Promise.all(due.map(async member => {
            const cut = member.indexOf("|"), id = member.slice(0, cut), eid = member.slice(cut + 1);
            const claimed = await redis(["ZREM", "ps:due", member]);   // only one tick can claim an event
            if (claimed !== 1) return;
            const [rawSub, rawEvent] = await redis([["GET", `ps:sub:${id}`], ["HGET", `ps:ev:${id}`, eid]], true);
            await redis(["HDEL", `ps:ev:${id}`, eid]);
            if (!rawSub || !rawEvent) return;
            let sub, event; try { sub = JSON.parse(rawSub).s; event = JSON.parse(rawEvent); } catch { return; }
            try {
                await webpush.sendNotification(sub, JSON.stringify({ title: event.title, body: event.body, tag: event.tag, url: "todo.html" }), { TTL: 3600, urgency: "high", timeout: 8000 });
                sent++;
            } catch (error) {
                if (error && (error.statusCode === 404 || error.statusCode === 410)) {   // the device unsubscribed
                    dropped++;
                    const ids = (await redis(["HKEYS", `ps:ev:${id}`])) || [];
                    await redis([...ids.map(e => ["ZREM", "ps:due", `${id}|${e}`]), ["DEL", `ps:ev:${id}`], ["DEL", `ps:sub:${id}`]], true);
                } else { failed++; console.error("push send failed", error && error.statusCode); }
            }
        }));
        return send(res, 200, { ok: true, due: due.length, sent, dropped, failed });
    } catch (error) {
        if (error && error.code === "not_configured") return send(res, 503, { error: "not_configured" });
        console.error("push-tick failed", error && error.message);
        return send(res, 502, { error: "storage_error" });
    }
};
