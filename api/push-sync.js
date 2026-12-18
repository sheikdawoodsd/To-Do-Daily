"use strict";
// POST /api/push-sync  { subscription, events: [{id, at, title, body, tag}] }
// Replaces the list of upcoming notifications for ONE device. The device is identified only by its push subscription
// (its endpoint is an unguessable secret and the auth key must match), so nobody can change another device's list.
// POST { subscription, events: [] } clears everything for that device.
const { redis, subId, validSubscription, cleanEvents, sameHost, limited, send, readBody, clientIp } = require("./_push");

module.exports = async function handler(req, res) {
    if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { error: "method_not_allowed" }); }
    if (!sameHost(req)) return send(res, 403, { error: "forbidden" });
    if (limited("ip:" + clientIp(req), 60, 60 * 1000)) return send(res, 429, { error: "rate_limited" });
    const body = await readBody(req);
    const sub = validSubscription(body && body.subscription);
    const now = Date.now();
    const events = body ? cleanEvents(body.events, now) : null;
    if (!sub || !events) return send(res, 400, { error: "bad_request" });
    const id = subId(sub.endpoint);
    if (limited("sub:" + id, 20, 60 * 1000)) return send(res, 429, { error: "rate_limited" });
    try {
        const stored = await redis(["GET", `ps:sub:${id}`]);
        if (stored) {
            let old = null; try { old = JSON.parse(stored); } catch {}
            if (old && old.s && old.s.keys && old.s.keys.auth !== sub.keys.auth) return send(res, 403, { error: "forbidden" });   // same endpoint, different keys: not the owner
        }
        const oldIds = (await redis(["HKEYS", `ps:ev:${id}`])) || [];
        const commands = [];
        oldIds.forEach(eid => commands.push(["ZREM", "ps:due", `${id}|${eid}`]));
        commands.push(["DEL", `ps:ev:${id}`]);
        if (!events.length) {
            commands.push(["DEL", `ps:sub:${id}`]);
        } else {
            commands.push(["SET", `ps:sub:${id}`, JSON.stringify({ s: sub, seen: now })]);
            events.forEach(e => {
                commands.push(["HSET", `ps:ev:${id}`, e.id, JSON.stringify({ title: e.title, body: e.body, tag: e.tag })]);
                commands.push(["ZADD", "ps:due", String(e.at), `${id}|${e.id}`]);
            });
        }
        await redis(commands, true);
        return send(res, 200, { ok: true, count: events.length });
    } catch (error) {
        if (error && error.code === "not_configured") return send(res, 503, { error: "not_configured" });
        console.error("push-sync failed", error && error.message);
        return send(res, 502, { error: "storage_error" });
    }
};
