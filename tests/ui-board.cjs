/**
 * UI test (needs jsdom): moodboard — floating button, free canvas with notes and images, dragging,
 * green indicators, image sync with a fake server, closing by arrow / Esc / outside click.
 * Usage: node tests/ui-board.cjs [index.html]
 */
const { JSDOM } = require("jsdom");
const fs = require("fs"); const path = require("path");
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, "..", "index.html"), "utf8");
let fails = 0; const check = (n, c, x) => { console.log((c ? "  ok   " : "  FAIL ") + n + (c ? "" : "  → " + x)); if (!c) fails++; };
const tick = ms => new Promise(r => setTimeout(r, ms));
const KEY = "fin_navigator_yuri_katarina_v4", URL_ = "https://script.google.com/macros/s/TEST/exec";
const goal = (id, title, year, month, day, amount) => ({ id, title, year, month, day, amount, currency: "RUB", category: "Быт и Ремонт", isMain: false, status: "Запланировано", addedBy: "Юрий" });
async function boot(server, extra) {
  const errors = [];
  const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://example.test/finplane/",
    beforeParse(w) {
      w.addEventListener("error", e => errors.push(e.message));
      w.localStorage.setItem(KEY, JSON.stringify({ currentUser: "Юрий", webhookUrl: URL_, trackedGoalId: "g1", goals: [goal("g1", "Кухня второй уровень", 2099, "Март", 5, 150000)], loans: [], budgetLogs: [], ...extra }));
      w.fetch = (u, o) => {
        u = String(u); const m = /boardimg=([^&]+)/.exec(u);
        if (o && o.method === "POST") { try { const b = JSON.parse(o.body); if (b.boardImage) server.set(b.boardImage.id, b.boardImage.data); } catch (e) {} return Promise.resolve({ type: "opaque" }); }
        if (m) { const id = decodeURIComponent(m[1]), has = server.has(id); return Promise.resolve({ ok: true, json: async () => /meta=1/.test(u) ? { exists: has } : { exists: has, data: server.get(id) } }); }
        return Promise.reject(new TypeError("offline"));
      };
      w.alert = () => {}; w.confirm = () => true; w.prompt = () => null; w.scrollTo = () => {};
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
    } });
  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded")); await tick(300);
  return { w: dom.window, d: dom.window.document, errors };
}
const stored = w => JSON.parse(w.localStorage.getItem(KEY));
const IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ" + "A".repeat(200);

(async () => {
  console.log("# window and notes");
  { const server = new Map(); const { w, d, errors } = await boot(server);
    const fab = d.getElementById("boardFab"), modal = d.getElementById("boardModal"), open = () => !modal.classList.contains("hidden");
    check("a small square button sits at the bottom right", !!fab && /fixed right-3 bottom-3/.test(fab.className) && /w-11 h-11/.test(fab.className), fab && fab.className);
    fab.click(); await tick(20);
    check("tap opens the moodboard window", open() && /Свободный мудборд/.test(d.getElementById("boardSelect").textContent), "");
    modal.querySelector('[data-board-act="note"]').click();
    check("«＋ Заметка» adds an editable note card", stored(w).boardPins.length === 1 && stored(w).boardPins[0].kind === "note" && stored(w).boardPins[0].key === "free" && !!d.querySelector("[data-pin-text]"), JSON.stringify(stored(w).boardPins));
    const ta = d.querySelector("[data-pin-text]"); ta.value = "Серые фасады, тёплый свет <b>"; ta.dispatchEvent(new w.Event("change", { bubbles: true }));
    check("the text is saved on the device and queued for sync (HTML is not interpreted)", stored(w).boardPins[0].text === "Серые фасады, тёплый свет <b>" && stored(w).syncPending === true && !d.querySelector("[data-pin] b"), JSON.stringify(stored(w).boardPins[0].text));
    d.getElementById("boardSurface").getBoundingClientRect = () => ({ width: 1000, height: 1400, left: 0, top: 0 });
    const handle = d.querySelector("[data-pin] [data-pin-drag]"), x0 = stored(w).boardPins[0].x, y0 = stored(w).boardPins[0].y;
    const ev = (t, x, y) => Object.assign(new w.Event(t, { bubbles: true }), { clientX: x, clientY: y, pointerId: 1 });
    handle.dispatchEvent(ev("pointerdown", 100, 100)); w.dispatchEvent(ev("pointermove", 300, 160)); w.dispatchEvent(ev("pointerup", 300, 160));
    const p1 = stored(w).boardPins[0];
    check("dragging the card moves it freely and the new place is saved (+20 % right, +60 px down)", Math.abs(p1.x - (x0 + 20)) < 0.2 && p1.y === y0 + 60, JSON.stringify([x0, y0, p1.x, p1.y]));
    d.querySelector("[data-pin-del]").click();
    check("✕ removes the card", stored(w).boardPins.length === 0 && !d.querySelector("[data-pin]"), "");
    d.getElementById("boardBack").click(); check("the arrow collapses the window", !open(), modal.className);
    fab.click(); d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); check("Esc collapses it", !open(), "");
    fab.click(); modal.dispatchEvent(new w.MouseEvent("click", { bubbles: true })); check("a click outside the panel collapses it", !open(), "");
    fab.click(); modal.querySelector("div").dispatchEvent(new w.MouseEvent("click", { bubbles: true })); check("a click inside does not", open(), "");
    check("no JavaScript errors", errors.length === 0, errors.join(" | "));
  }

  console.log("\n# images and sync between devices");
  { const server = new Map(); const A = await boot(server);
    const id = await A.w.boardAddImageData_("free", IMG);
    const pin = stored(A.w).boardPins.find(p => p.id === id);
    check("an image becomes a card with its own image id", pin.kind === "img" && /^bi_/.test(pin.imgId) && !("data" in pin), JSON.stringify(pin));
    check("the picture itself is NOT inside the synced data (kept apart)", !JSON.stringify(stored(A.w)).includes("/9j/4AAQ"), "");
    check("it is stored on this device", (await A.w.boardImgGet_(pin.imgId)) === IMG, "");
    await tick(400);
    check("it was uploaded to the server and the queue is empty", server.get(pin.imgId) === IMG && JSON.parse(A.w.localStorage.getItem("fin_board_uploads_v1") || "[]").length === 0, JSON.stringify([...server.keys()]));
    const B = await boot(server, { boardPins: [pin] });
    const got = await B.w.boardFetchRemote_(pin.imgId);
    check("another device downloads it by id and keeps a copy", got === IMG && (await B.w.boardImgGet_(pin.imgId)) === IMG, String(got).slice(0, 30));
    B.w.openBoard("free"); await tick(100);
    check("the card shows the downloaded picture", B.d.querySelector("[data-pin-img]").getAttribute("src") === IMG, B.d.querySelector("[data-pin-img]").outerHTML.slice(0, 100));
    check("no JavaScript errors", A.errors.length === 0 && B.errors.length === 0, A.errors.concat(B.errors).join(" | "));
  }

  console.log("\n# green indicators");
  { const server = new Map(); const { w, d, errors } = await boot(server);
    w.setYearFilter(2099); await tick(30);
    const row = () => d.querySelector('[data-goal-row="g1"]'), btnCls = () => row().querySelector('[onclick^="openBoard"]').className;
    check("a goal without a moodboard is neutral (no dot, grey button)", !/text-emerald-500/.test(row().querySelector("button").innerHTML) && !/bg-emerald-100/.test(btnCls()), btnCls());
    check("the nearest-goal 🖼 button is neutral", !/bg-emerald-100/.test(d.getElementById("nextGoalBoardBtn").className), d.getElementById("nextGoalBoardBtn").className);
    w.boardAddNote_("goal:g1", "плитка и подсветка"); await tick(20);
    check("after the first card the goal row gets a green dot and a green button", /text-emerald-500/.test(row().querySelector("button").innerHTML) && /bg-emerald-100/.test(btnCls()) && /✓/.test(row().textContent), row().querySelector("button").innerHTML.slice(0, 160));
    check("the nearest-goal 🖼 button turns green too", /bg-emerald-100/.test(d.getElementById("nextGoalBoardBtn").className), d.getElementById("nextGoalBoardBtn").className);
    w.openBoard("goal:g1");
    check("opening from the goal shows its own board", d.getElementById("boardSelect").value === "goal:g1" && d.querySelectorAll("[data-pin]").length === 1 && /●/.test(d.getElementById("boardSelect").selectedOptions[0].textContent), d.getElementById("boardSelect").value);
    d.getElementById("boardSelect").value = "free"; d.getElementById("boardSelect").dispatchEvent(new w.Event("change", { bubbles: true }));
    check("the free board is separate (empty)", d.querySelectorAll("[data-pin]").length === 0, "");
    w.closeBoard();
    const lid = w.giftNewList("Новый год"), gid = w.giftAddItem(lid); w.toggleGiftPanel(true); await tick(20);
    const gbtn = () => d.querySelector(`[data-act="board"][data-id="${gid}"]`);
    check("a gift row has a grey 🖼 button when it has no board", /text-slate-300/.test(gbtn().className), gbtn().className);
    w.boardAddNote_("gift:" + gid, "конструктор"); await tick(20);
    check("…and a green one when it has", /text-emerald-600/.test(gbtn().className), gbtn().className);
    gbtn().click(); await tick(20);
    check("tap on the gift 🖼 opens that gift's board", !d.getElementById("boardModal").classList.contains("hidden") && d.getElementById("boardSelect").value === "gift:" + gid, d.getElementById("boardSelect").value);
    check("no JavaScript errors", errors.length === 0, errors.join(" | "));
  }
  console.log(fails ? "\n" + fails + " FAILED" : "\nAll moodboard UI checks passed");
  process.exit(fails ? 1 : 0);
})();
