"use strict";

// Cloud accounts and data (Supabase). One email = one private account; its data is kept on the server for life
// and follows the person to any device. The URL and publishable key below are public by design: they can only
// do what the database row-level-security rules allow (a signed-in person can touch ONLY their own row).
(function () {
    const SUPABASE_URL = "https://hsuolqptzfjvhygsztck.supabase.co";
    const SUPABASE_KEY = "sb_publishable_h7XELh3Xi9uVK6fQAOxo_Q_fbSRkKNp";
    const MAX_BYTES = 2500000;
    const ls = (() => { try { return window.localStorage; } catch { return null; } })();
    if (!ls) return;
    const rawSet = Storage.prototype.setItem;
    const rawRemove = Storage.prototype.removeItem;
    const lib = window.supabase;
    const client = lib && lib.createClient ? lib.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }) : null;

    const sessionEmail = () => (ls.getItem("todoDaily_session") || "").toLowerCase();
    const EXCLUDE = /^(todoDaily_session|todoDaily_accounts|todoDaily_lastTheme|todoDaily_cloud|todoDaily_pushSynced_)/;
    function belongsTo(key, email) {
        return key.startsWith("todoDaily_") && !EXCLUDE.test(key) && (key.endsWith("_" + email) || key.includes("_" + email + "_"));
    }
    function userKeys(email) { const out = []; for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && belongsTo(k, email)) out.push(k); } return out; }
    function readAccounts() { try { const v = JSON.parse(ls.getItem("todoDaily_accounts") || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; } }
    const dirtyKey = e => `todoDaily_cloudDirty_${e}`, atKey = e => `todoDaily_cloudAt_${e}`;

    function buildBlob(email) {
        const acc = { ...(readAccounts()[email] || {}) };
        delete acc.password; delete acc.verificationCode; delete acc.verificationExpires;
        const keys = {};
        for (const k of userKeys(email)) keys[k] = ls.getItem(k);
        let blob = { v: 1, account: acc, keys };
        if (JSON.stringify(blob).length > MAX_BYTES) { // drop the chat history first if the data is too big
            for (const k of Object.keys(keys)) if (/_chat_/.test(k)) delete keys[k];
            blob = { v: 1, account: acc, keys };
        }
        return blob;
    }
    function applyBlob(email, blob) {
        const data = blob && typeof blob === "object" ? blob : {};
        const keys = data.keys && typeof data.keys === "object" ? data.keys : {};
        for (const k of userKeys(email)) rawRemove.call(ls, k);
        for (const [k, v] of Object.entries(keys)) if (belongsTo(k, email) && typeof v === "string") rawSet.call(ls, k, v);
        const accounts = readAccounts();
        const old = accounts[email] || {};
        accounts[email] = { ...old, ...(data.account || {}), email, verified: true };
        delete accounts[email].password;
        rawSet.call(ls, "todoDaily_accounts", JSON.stringify(accounts));
    }

    async function currentSession() { if (!client) return null; try { const { data } = await client.auth.getSession(); return data && data.session || null; } catch { return null; } }
    async function fetchRow() {
        const { data, error } = await client.from("user_data").select("data,updated_at").maybeSingle();
        if (error) throw error;
        return data;
    }
    async function push(email) {
        if (!client) return false;
        const session = await currentSession();
        if (!session || (session.user.email || "").toLowerCase() !== email) return false;
        try {
            const { data, error } = await client.from("user_data").upsert({ user_id: session.user.id, data: buildBlob(email) }, { onConflict: "user_id" }).select("updated_at").single();
            if (error) throw error;
            rawSet.call(ls, atKey(email), String(Date.parse(data.updated_at) || Date.now()));
            rawRemove.call(ls, dirtyKey(email));
            return true;
        } catch { return false; }
    }

    let timer = null;
    function markDirty(email) { try { rawSet.call(ls, dirtyKey(email), "1"); } catch {} clearTimeout(timer); timer = setTimeout(() => push(email), 3000); }
    Storage.prototype.setItem = function (k, v) {
        const r = rawSet.call(this, k, v);
        try { if (this === ls && typeof k === "string") { const e = sessionEmail(); if (e && (belongsTo(k, e) || k === "todoDaily_accounts") && client) markDirty(e); } } catch {}
        return r;
    };
    Storage.prototype.removeItem = function (k) {
        const r = rawRemove.call(this, k);
        try { if (this === ls && typeof k === "string") { const e = sessionEmail(); if (e && belongsTo(k, e) && client) markDirty(e); } } catch {}
        return r;
    };

    async function legacyMigrate(email) {
        // Accounts made before cloud sync kept their password on this phone. Move it into a real account once.
        const acc = readAccounts()[email];
        if (!acc || typeof acc.password !== "string" || acc.password.length < 6) return false;
        let res = await client.auth.signInWithPassword({ email, password: acc.password });
        if (res.error && /invalid login/i.test(res.error.message || "")) res = await client.auth.signUp({ email, password: acc.password });
        if (!res.data || !res.data.session) return false;
        const accounts = readAccounts(); if (accounts[email]) { delete accounts[email].password; rawSet.call(ls, "todoDaily_accounts", JSON.stringify(accounts)); }
        return true;
    }

    async function checkNow(allowReload) {
        const email = sessionEmail(); if (!email || !client || !navigator.onLine) return;
        let session = await currentSession();
        if (!session) { try { if (!(await legacyMigrate(email))) return; } catch { return; } session = await currentSession(); if (!session) return; }
        if ((session.user.email || "").toLowerCase() !== email) return;
        try {
            const row = await fetchRow();
            if (!row) { await push(email); return; }
            const remoteAt = Date.parse(row.updated_at) || 0, localAt = Number(ls.getItem(atKey(email))) || 0;
            // Another device saved newer data: take it (page-load housekeeping writes must not overwrite it).
            if (remoteAt > localAt) {
                clearTimeout(timer); rawRemove.call(ls, dirtyKey(email));
                applyBlob(email, row.data); rawSet.call(ls, atKey(email), String(remoteAt));
                if (allowReload && Date.now() - (Number(sessionStorage.getItem("tdCloudReloaded")) || 0) > 15000) { sessionStorage.setItem("tdCloudReloaded", String(Date.now())); location.reload(); }
            } else if (ls.getItem(dirtyKey(email))) await push(email);
        } catch {}
    }

    function mapError(err) {
        const m = (err && err.message || "").toLowerCase();
        if (m.includes("invalid login")) return "Incorrect password for this email. Use the password you chose when you first created the account.";
        if (m.includes("already registered") || m.includes("already been registered")) return "This email is already registered. Please login.";
        if (m.includes("email not confirmed")) return "Email confirmation is switched on in the server. Ask the app owner to turn it off.";
        if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Please wait a minute and try again.";
        if (m.includes("password")) return "Password must be at least 6 characters.";
        if (m.includes("fetch") || m.includes("network")) return "No internet connection. Please try again.";
        return "Something went wrong. Please try again.";
    }

    window.TDCloud = {
        available: !!client,
        async signUp(email, password) {
            if (!client) return { error: "Cloud service is not available right now." };
            // The server creates the account already confirmed (no email code), then we sign in.
            try {
                const res = await fetch(SUPABASE_URL + "/functions/v1/signup", { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY }, body: JSON.stringify({ email, password }) });
                if (res.status === 409) {
                    // Already registered: do not create again, just sign in with the password given.
                    const li = await window.TDCloud.signIn(email, password);
                    if (li.ok) return { ok: true, existing: true, found: li.found };
                    return { error: "This email is already registered. Please login with your password." };
                }
                if (res.status === 429) return { error: "Too many attempts. Please wait a minute and try again." };
                if (res.status === 400) return { error: "Please check your email and password (at least 6 characters)." };
                if (!res.ok) return { error: "Could not create the account. Please try again." };
            } catch { return { error: "No internet connection. Please try again." }; }
            const { error } = await client.auth.signInWithPassword({ email, password });
            if (error) return { error: mapError(error) };
            return { ok: true };
        },
        async signIn(email, password) {
            if (!client) return { error: "Cloud service is not available right now." };
            let { error } = await client.auth.signInWithPassword({ email, password });
            if (error && /invalid login/i.test(error.message || "")) {
                // An account created on this phone before cloud sync: create its cloud account with the same password.
                const legacy = readAccounts()[email];
                if (legacy && legacy.password === password) {
                    const up = await client.auth.signUp({ email, password });
                    if (up.data && up.data.session) { error = null; const a = readAccounts(); delete a[email].password; rawSet.call(ls, "todoDaily_accounts", JSON.stringify(a)); await push(email); return { ok: true, found: false }; }
                }
            }
            if (error) return { error: mapError(error) };
            // Bring this person's data onto this device.
            try {
                const row = await fetchRow();
                if (row) { applyBlob(email, row.data); rawSet.call(ls, atKey(email), String(Date.parse(row.updated_at) || Date.now())); rawRemove.call(ls, dirtyKey(email)); return { ok: true, found: true }; }
            } catch { return { error: "Could not load your data. Please check your internet and try again." }; }
            return { ok: true, found: false };
        },
        async changePassword(password) {
            if (!client || !(await currentSession())) return { error: "Please log in again, then try once more." };
            if (typeof password !== "string" || password.length < 6 || password.length > 72) return { error: "Password must be 6 to 72 characters." };
            const { error } = await client.auth.updateUser({ password });
            return error ? { error: mapError(error) } : { ok: true };
        },
        push, checkNow,
        async signOutAndClear(email) {
            // Save everything first; only remove it from this phone once it is safely on the server.
            if (client) {
                const saved = (await currentSession()) ? await push(email) : false;
                if (!saved && userKeys(email).length) return false;
                try { await client.auth.signOut(); } catch {}
            }
            for (const k of userKeys(email)) rawRemove.call(ls, k);
            rawRemove.call(ls, atKey(email)); rawRemove.call(ls, dirtyKey(email));
            const accounts = readAccounts(); delete accounts[email]; rawSet.call(ls, "todoDaily_accounts", JSON.stringify(accounts));
            return true;
        },
        async deleteCloudData() { try { if (client && await currentSession()) { await client.from("user_data").delete().not("user_id", "is", null); await client.auth.signOut(); } } catch {} }
    };

    document.addEventListener("visibilitychange", () => {
        const e = sessionEmail(); if (!e || !client) return;
        if (document.visibilityState === "hidden") { if (ls.getItem(dirtyKey(e))) push(e); } else checkNow(true);
    });
    window.addEventListener("pagehide", () => { const e = sessionEmail(); if (e && client && ls.getItem(dirtyKey(e))) push(e); });
    window.addEventListener("online", () => checkNow(false));
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => checkNow(true)); else checkNow(true);
})();
