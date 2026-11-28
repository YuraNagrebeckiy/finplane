/**
 * UI test (needs jsdom): round 2 — new home (two buttons, nearest goal, finance blocks that navigate),
 * plan calendar (Gantt: month / year, struck-out past days, 🎯 goals), debts «was / left».
 * The page clock is fixed at 20 Nov 2026, 10:00 so the calendar can be checked exactly.
 * Usage: node tests/ui-round2.cjs [index.html]
 */
const { JSDOM } = require("jsdom");
const fs = require("fs"); const path = require("path");
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, "..", "index.html"), "utf8");
let fails = 0; const check = (n, c, x) => { console.log((c ? "  ok   " : "  FAIL ") + n + (c ? "" : "  → " + x)); if (!c) fails++; };
const tick = ms => new Promise(r => setTimeout(r, ms));
const KEY = "fin_navigator_yuri_katarina_v4";
const norm = t => String(t).replace(/\u00a0|\u202f/g, " ").replace(/\s+/g, " ").trim();
const goal = (id, title, year, month, day, amount) => ({ id, title, year, month, day, amount, currency: "RUB", category: "Быт и Ремонт", isMain: false, status: "Запланировано", addedBy: "Юрий" });
const it = (type, name, amount) => ({ id: "i" + Math.random().toString(36).slice(2, 7), type, categoryName: name, amount });
async function boot(saved) {
  const errors = [];
  const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://example.test/finplane/",
    beforeParse(w) {
      let now = new Date(2026, 10, 20, 10, 0, 0).getTime();
      w.__setNow = d => { now = d.getTime(); };
      const Real = w.Date;
      w.Date = class FD extends Real { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
      w.addEventListener("error", e => errors.push(e.message));
      w.localStorage.setItem(KEY, JSON.stringify({ currentUser: "Юрий", ...saved }));
      w.fetch = () => Promise.reject(new TypeError("offline")); w.alert = () => {}; w.confirm = () => true; w.prompt = () => null; w.scrollTo = () => {};
      w.Element.prototype.scrollIntoView = function () { w.__scrolledTo = this.id; };
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
    } });
  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded")); await tick(300);
  return { w: dom.window, d: dom.window.document, errors };
}
const GOALS = () => [goal("gC", "Усилитель (просрочено)", 2026, "Ноябрь", 15, 7000), goal("gA", "Зимняя резина", 2026, "Ноябрь", 28, 12000), goal("gB", "Отпуск в Узбекистане", 2027, "Январь", 15, 5000)];
const LOGS = () => [{ id: "b1", date: "2026-11-16", user: "Юрий", mode: "income", income: 20000, items: [it("investment", "LQDT", 20000)], totalExpenses: 0, investedRemainder: 20000, cashAdded: 0 }];
const LOANS = () => [{ id: "l4", creditor: "Мама — Евро", currency: "EUR", initial: 1300, paid: 180, manual: 250, deadline: "" }];

(async () => {
  console.log("# new home");
  { const { w, d, errors } = await boot({ goals: GOALS(), loans: LOANS(), budgetLogs: LOGS() });
    const home = d.getElementById("tab-home"), kids = [...home.children];
    check("first on the home page: two buttons side by side", kids[0].id === "homeActions" && kids[0].querySelectorAll("button").length === 2 && /grid-cols-2/.test(kids[0].className), kids[0].id);
    check("buttons are «Пополнение» and «Изменение баланса»", /Пополнение/.test(kids[0].children[0].textContent) && /Изменение баланса/.test(kids[0].children[1].textContent), kids[0].textContent);
    const idx = id => kids.findIndex(k => k.id === id || k.querySelector("#" + id));
    check("order: buttons → overdue goals → nearest goal → finance blocks", idx("overdueGoals") === 1 && idx("nextGoalCard") === 2 && idx("cardCapitalRub") === 3, [idx("overdueGoals"), idx("nextGoalCard"), idx("cardCapitalRub")].join());
    check("forecast warnings moved into a collapsed block at the bottom", !!d.getElementById("homeForecast") && d.getElementById("homeForecast").contains(d.getElementById("planAlerts")) && kids.indexOf(d.getElementById("homeForecast")) > idx("cardCapitalRub"), "");
    kids[0].children[0].click(); await tick(20);
    check("«Пополнение» opens the budget window in income mode", !d.getElementById("budgetModal").classList.contains("hidden") && w.eval("currentBudgetModalMode") === "income", w.eval("currentBudgetModalMode"));
    w.closeBudgetModal(); kids[0].children[1].click(); await tick(20);
    check("«Изменение баланса» opens it as «расход из наличных»", !d.getElementById("budgetModal").classList.contains("hidden") && w.eval("currentBudgetModalMode") === "cash_expense", w.eval("currentBudgetModalMode"));
    w.closeBudgetModal();
    d.getElementById("cardCashWallet").closest(".card-modern").click(); await tick(120);
    check("tap on the cash block goes to its section", !d.getElementById("tab-stats").classList.contains("hidden") && w.__scrolledTo === "statCashRemaining", String(w.__scrolledTo));
    w.switchTab("home"); d.getElementById("cardCapitalRub").closest(".card-modern").click(); await tick(120);
    check("tap on the piggy bank goes to the budget section", !d.getElementById("tab-stats").classList.contains("hidden") && w.__scrolledTo === "statTotalPiggyBank", String(w.__scrolledTo));
    w.switchTab("home"); d.getElementById("cardEuroRubEq").closest(".card-modern").click(); await tick(120);
    check("tap on the euro block goes to debts and accounts", !d.getElementById("tab-loans").classList.contains("hidden"), "");
    check("the tab is now called «Цели и план»", /Цели и план/.test(d.getElementById("tabBtn-goals").textContent), d.getElementById("tabBtn-goals").textContent);
    check("no JavaScript errors", errors.length === 0, errors.join(" | "));
  }

  console.log("\n# plan calendar (Gantt)");
  { const { w, d, errors } = await boot({ goals: GOALS(), loans: LOANS(), budgetLogs: LOGS() });
    const box = d.getElementById("planCalendar"), title = () => box.querySelector("[data-cal-title]").textContent;
    const click = act => box.querySelector(`[data-cal-act="${act}"]`).click();
    check("the nearest month is shown first", title() === "Ноябрь 2026", title());
    check("the month has one column per day (30)", box.querySelectorAll("[data-cal-day]").length === 30, String(box.querySelectorAll("[data-cal-day]").length));
    const past = [...box.querySelectorAll("[data-cal-day]")].filter(e => e.textContent === "✕");
    check("every past day is crossed out (1–19 → 19 crosses)", past.length === 19 && past.every(e => Number(e.getAttribute("data-cal-day")) < 20), String(past.length));
    check("today (20) is highlighted and not crossed out", /bg-emerald-600/.test(box.querySelector('[data-cal-day="20"]').className) && box.querySelector('[data-cal-day="20"]').textContent === "20", "");
    check("a goal of this month is a 🎯 at its day (28)", box.querySelector('[data-cal-cell="gA:28"]').textContent === "🎯", box.querySelector('[data-cal-cell="gA:28"]').outerHTML.slice(0, 120));
    check("an overdue goal is shown with ⏰ at its day (15)", box.querySelector('[data-cal-cell="gC:15"]').textContent === "⏰", "");
    check("funded goal bar is green, unfunded would be amber", /bg-emerald-300/.test(box.querySelector('[data-cal-cell="gA:25"]').className), box.querySelector('[data-cal-cell="gA:25"]').className);
    check("a goal of another month is not in this month's rows", !box.querySelector('[data-cal-goal="gB"]'), "");
    check("«back» is disabled in the current month", box.querySelector('[data-cal-act="prev"]').disabled, "");
    click("next");
    check("next month: December without goals says so", title() === "Декабрь 2026" && /целей нет/.test(box.textContent) && ![...box.querySelectorAll("[data-cal-day]")].some(e => e.textContent === "✕"), title());
    click("next");
    check("January 2027 shows its goal 🎯 on the 15th, no crossed-out days", title() === "Январь 2027" && box.querySelector('[data-cal-cell="gB:15"]').textContent === "🎯", title());
    check("you can scroll only up to the last existing goal", box.querySelector('[data-cal-act="next"]').disabled, "");
    click("prev"); click("prev"); check("and back to the current month", title() === "Ноябрь 2026", title());
    click("mode-year");
    check("year view: 12 months, 2026", title() === "2026" && box.querySelectorAll("[data-cal-month]").length === 12, title());
    check("year view: past months are struck out, the current one is highlighted", /line-through/.test(box.querySelector('[data-cal-month="9"]').className) && /bg-emerald-600/.test(box.querySelector('[data-cal-month="10"]').className), "");
    check("year view: goals are in their months (🎯 Nov, ⏰ for the overdue one)", box.querySelector('[data-cal-cell="gA:m10"]').textContent === "🎯" && box.querySelector('[data-cal-cell="gC:m10"]').textContent === "⏰", "");
    click("next");
    check("year view: 2027 has the January goal", title() === "2027" && box.querySelector('[data-cal-cell="gB:m0"]').textContent === "🎯" && box.querySelector('[data-cal-act="next"]').disabled, title());
    click("mode-month");
    check("switching back returns to the nearest month", title() === "Ноябрь 2026", title());
    w.__setNow(new Date(2026, 10, 21, 0, 5, 0)); w.renderPlanCalendar_();
    check("next day: one more day is crossed out automatically (20 crosses), 21 is today", [...box.querySelectorAll("[data-cal-day]")].filter(e => e.textContent === "✕").length === 20 && /bg-emerald-600/.test(box.querySelector('[data-cal-day="21"]').className), "");
    check("no JavaScript errors", errors.length === 0, errors.join(" | "));
  }

  console.log("\n# debts: was / left");
  { const linked = { ...goal("gE", "Закрытие валютного долга перед мамой (1 120 €)", 2027, "Ноябрь", 15, 1120), currency: "EUR", category: "Долги", loanId: "l4" };
    const { d } = await boot({ goals: [...GOALS(), linked], loans: LOANS(), budgetLogs: LOGS() });
    const row = norm(d.querySelector('[data-debt="l4"]').textContent);
    check("the euro debt shows «Было 1 300 € · возвращено 430 € · осталось 870 €»", /Было 1 300 € · возвращено 430 € · осталось 870 €/.test(row), row);
    check("and the remaining amount in red with a fill bar", /Осталось 870 €/.test(row) && /width:33%/.test(d.querySelector('[data-debt="l4"] .h-full').getAttribute("style")), d.querySelector('[data-debt="l4"] .h-full').getAttribute("style"));
  }
  console.log(fails ? "\n" + fails + " FAILED" : "\nAll round-2 UI checks passed");
  process.exit(fails ? 1 : 0);
})();
