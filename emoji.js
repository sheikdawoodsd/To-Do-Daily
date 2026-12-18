"use strict";
// Shows every emoji as Google's animated Noto emoji. If an image cannot load (offline, blocked), the normal emoji stays.
(() => {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;   // respect "reduce motion"
    const BASE = "https://fonts.gstatic.com/s/e/notoemoji/latest/";
    const PICT = "\\p{Extended_Pictographic}", MOD = "(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])?";
    const RE = new RegExp(`${PICT}${MOD}(?:\\u200D${PICT}${MOD})*`, "gu");
    const SYMBOL_OK = new Set([0x2705, 0x274C, 0x2728, 0x2B50, 0x23F0, 0x231B, 0x26A1, 0x2615, 0x270A, 0x270B, 0x270C, 0x2614, 0x26BD, 0x26C4]);
    const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "OPTION", "TITLE", "NOSCRIPT", "SELECT"]);
    // Plain symbols (like the check mark or arrows) stay as text; only real emoji are replaced.
    const wanted = s => { const cp = s.codePointAt(0); return cp >= 0x1F000 || s.includes("\uFE0F") || SYMBOL_OK.has(cp); };
    const names = s => {
        const parts = Array.from(s).map(c => c.codePointAt(0).toString(16));
        const raw = parts.join("_"), stripped = parts.filter(p => p !== "fe0f").join("_");
        return [...new Set([stripped, raw])];
    };
    function make(glyph) {
        const tries = names(glyph);
        const img = document.createElement("img");
        img.className = "emoji-anim"; img.alt = glyph; img.draggable = false; img.decoding = "async";
        const next = () => {
            const name = tries.shift();
            if (!name) { const keep = document.createElement("span"); keep.dataset.emojiDone = "1"; keep.textContent = glyph; img.replaceWith(keep); return; }
            img.src = `${BASE}${name}/512.webp`;
        };
        img.addEventListener("error", next);
        next();
        return img;
    }
    function convert(node) {
        const text = node.nodeValue;
        if (!text || !RE.test(text)) { RE.lastIndex = 0; return; }
        RE.lastIndex = 0;
        const frag = document.createDocumentFragment();
        let last = 0, changed = false, m;
        while ((m = RE.exec(text))) {
            if (!wanted(m[0])) continue;
            if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
            frag.appendChild(make(m[0])); last = m.index + m[0].length; changed = true;
        }
        RE.lastIndex = 0;
        if (!changed) return;
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        node.replaceWith(frag);
    }
    function scan(root) {
        if (!root) return;
        if (root.nodeType === 3) { const p = root.parentElement; if (p && !SKIP.has(p.tagName) && !p.closest("[data-emoji-done],[contenteditable='true'],.no-emoji")) convert(root); return; }
        if (root.nodeType !== 1 || SKIP.has(root.tagName) || root.closest("[data-emoji-done],.no-emoji")) return;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => {
            const p = n.parentElement;
            return !p || SKIP.has(p.tagName) || p.closest("[data-emoji-done],[contenteditable='true'],.no-emoji") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        } });
        const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach(convert);
    }
    let queue = new Set(), scheduled = false;
    const flush = () => { scheduled = false; const items = [...queue]; queue = new Set(); items.forEach(scan); };
    const observer = new MutationObserver(records => {
        records.forEach(r => {
            if (r.type === "characterData") queue.add(r.target);
            else r.addedNodes.forEach(n => { if (n.nodeType === 1 || n.nodeType === 3) queue.add(n); });
        });
        if (queue.size && !scheduled) { scheduled = true; requestAnimationFrame(flush); }
    });
    const start = () => { scan(document.body); observer.observe(document.body, { childList: true, subtree: true, characterData: true }); };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
