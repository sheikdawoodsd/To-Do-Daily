"use strict";
// Shared helpers for the push-notification endpoints (files starting with "_" are not public routes).
const crypto = require("crypto");

const MAX_EVENTS = 300;
const HORIZON_MS = 75 * 24 * 3600 * 1000;
// Only real browser push services are accepted, so the server can never be pointed at another website.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /^web\.push\.apple\.com$/, /\.notify\.windows\.com$/, /^push\.services\.mozilla\.com$/];

function redisConfig() {
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
    return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}
// Upstash REST: one command, or many in a pipeline. Returns the raw results.
async function redis(commands, pipeline) {
    const cfg = redisConfig();
    if (!cfg) throw Object.assign(new Error("redis_not_configured"), { code: "not_configured" });
    const response = await fetch(pipeline ? `${cfg.url}/pipeline` : cfg.url, {
        method: "POST", headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
        body: JSON.stringify(commands), signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) throw new Error(`redis ${response.status}`);
    const data = await response.json();
    if (pipeline) return data.map(item => { if (item.error) throw new Error("redis_error"); return item.result; });
    if (data.error) throw new Error("redis_error");
    return data.result;
}
const subId = endpoint => crypto.createHash("sha256").update(endpoint).digest("hex").slice(0, 40);

function validSubscription(sub) {
    if (!sub || typeof sub !== "object" || typeof sub.endpoint !== "string" || sub.endpoint.length > 600) return null;
    let host;
    try { const u = new URL(sub.endpoint); if (u.protocol !== "https:") return null; host = u.hostname; } catch { return null; }
    if (!PUSH_HOSTS.some(re => re.test(host))) return null;
    const keys = sub.keys;
    const b64 = v => typeof v === "string" && /^[A-Za-z0-9_-]+={0,2}$/.test(v);
    if (!keys || !b64(keys.p256dh) || !b64(keys.auth) || keys.p256dh.length < 80 || keys.p256dh.length > 100 || keys.auth.length < 20 || keys.auth.length > 30) return null;
    return { endpoint: sub.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}
// Whatever the browser sends is cut down to plain, bounded fields (no extra fields are ever stored).
function cleanEvents(input, now) {
    if (!Array.isArray(input)) return null;
    const seen = new Set(), out = [];
    for (const e of input.slice(0, MAX_EVENTS)) {
        if (!e || typeof e !== "object") continue;
        const id = String(e.id || "").replace(/[^\w:.-]/g, "").slice(0, 80);
        const at = Number(e.at);
        if (!id || seen.has(id) || !Number.isFinite(at) || at < now - 2 * 60 * 1000 || at > now + HORIZON_MS) continue;
        seen.add(id);
        out.push({ id, at: Math.round(at), title: String(e.title || "TO DO Daily").slice(0, 120), body: String(e.body || "").slice(0, 300), tag: String(e.tag || id).replace(/[^\w:.-]/g, "").slice(0, 80) });
    }
    return out;
}
function sameHost(req) {
    const origin = req.headers.origin;
    if (!origin) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
}
const hits = new Map();
function limited(key, max, windowMs) {
    const now = Date.now(), recent = (hits.get(key) || []).filter(t => now - t < windowMs);
    recent.push(now); hits.set(key, recent);
    if (hits.size > 5000) for (const [k, list] of hits) if (!list.some(t => now - t < windowMs)) hits.delete(k);
    return recent.length > max;
}
function send(res, status, body) {
    res.statusCode = status; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(body));
}
function readBody(req) {
    if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
    if (typeof req.body === "string") { try { return Promise.resolve(JSON.parse(req.body)); } catch { return Promise.resolve(null); } }
    return new Promise(resolve => {
        let raw = "";
        req.on("data", c => { raw += c; if (raw.length > 120000) { req.destroy(); resolve(null); } });
        req.on("end", () => { try { resolve(JSON.parse(raw)); } catch { resolve(null); } });
        req.on("error", () => resolve(null));
    });
}
const clientIp = req => String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
module.exports = { redis, redisConfig, subId, validSubscription, cleanEvents, sameHost, limited, send, readBody, clientIp, MAX_EVENTS };
