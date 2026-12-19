"use strict";
// Service worker: lets TO DO Daily open fast and work offline.
// Bump CACHE_VERSION whenever the app files change.
const CACHE_VERSION = "todo-daily-v16";
const SHELL = [
    "/", "index.html", "verify.html", "profile.html", "todo.html", "account.html",
    "style.css", "auth.js", "verify.js", "profile.js", "todo.js", "account.js", "config.js", "pwa.js", "emoji.js", "cloud.js",
    "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then(cache => Promise.all(SHELL.map(url => cache.add(url).catch(() => {}))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", event => {
    const request = event.request;
    const url = new URL(request.url);
    // Never touch API calls (email codes, Google sign-in) or other websites.
    if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

    if (request.mode === "navigate") {
        // Pages: try the network first so updates show up, fall back to the cache offline.
        event.respondWith(
            fetch(request).then(response => {
                const copy = response.clone();
                caches.open(CACHE_VERSION).then(cache => cache.put(request, copy));
                return response;
            }).catch(() => caches.match(request).then(hit => hit || caches.match("index.html")))
        );
        return;
    }

    // Files (css, js, icons): network first so updates reach the app on the next open; cache when offline.
    event.respondWith(
        fetch(request).then(response => {
            if (response.ok) {
                const copy = response.clone();
                caches.open(CACHE_VERSION).then(cache => cache.put(request, copy));
            }
            return response;
        }).catch(() => caches.match(request))
    );
});

self.addEventListener("notificationclick", event => {
    event.notification.close();
    const target = (event.notification.data && event.notification.data.url) || "todo.html";
    event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
        for (const client of list) { if ("focus" in client) return client.focus(); }
        return self.clients.openWindow(target);
    }));
});

// Web Push: the server sends a message at the exact time of a reminder/task/alarm, even when the app is closed.
// iOS requires every push to show a notification, so one is always shown.
self.addEventListener("push", event => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch { try { data = { body: event.data.text() }; } catch {} }
    const title = String(data.title || "TO DO Daily").slice(0, 120);
    const options = {
        body: String(data.body || "").slice(0, 300),
        icon: "icons/icon-192.png",
        badge: "icons/icon-192.png",
        tag: String(data.tag || "todo-daily"),
        renotify: true,
        silent: false,
        vibrate: [300, 150, 300, 150, 600],
        data: { url: "todo.html" }
    };
    event.waitUntil(self.registration.showNotification(title, options));
});
