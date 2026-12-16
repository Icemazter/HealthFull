// HealthFull Today: calories and protein left, streak and the reminder for now,
// read from the summary the HealthFull app syncs (Goals → Home Screen widget).
const ORIGIN = "https://health-full.vercel.app";
const CODE = "0123456789abcdef0123456789abcdef";   // the widget code shown in HealthFull
// from start.js, as they are
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    round: (icon, label, action, args, o = {}) => Button({ action, args }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o })),
    box: (o, ...kids) => VStack({ align: "leading", spacing: 6, padding: 12, background: well, cornerRadius: 16, ...o }, kids),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const PEACH = { light: "#FED2A0", dark: "#FED2A0" };
const { t, second, round, box, root } = system({ ground: { light: "#930660", dark: "#61073F" }, well: { light: "#79014E", dark: "#49022E" }, ink: { light: "#FFFFFF", dark: "#FFFFFF" }, gray: { light: "#FFFFFFC7", dark: "#FFFFFFB8" }, accent: PEACH, muted: { light: "#FFFFFFBF", dark: "#FFFFFF9E" } });
const INK = root.color, FAINT = { color: INK, opacity: 0.2 }, LEFT = { textAlign: "leading", maxWidth: "infinity", frameAlign: "leading" };
const REFRESH = 30;

// Today's view of the last summary. A summary from an earlier day means a new day: nothing eaten yet.
function viewOf(ctx) {
  const s = ctx.state.snap;
  if (!s) return null;
  const age = dayOf(ctx.now, ctx.timeZone) - dayOf(s.day);
  const today = age === 0, alive = today || (age === 1 && s.entries > 0);
  const eaten = today ? s.kcalEaten : 0, pEaten = today ? s.proteinEaten : 0;
  return { eaten, goal: s.kcalGoal, left: s.kcalGoal - eaten, pEaten, pGoal: s.proteinGoal, pLeft: Math.max(0, s.proteinGoal - pEaten),
    entries: today ? s.entries : 0, weighed: today && s.weighedToday, streak: alive ? s.streak : 0, atRisk: today ? s.streakAtRisk : alive && s.streak > 0 };
}
// The reminder for this hour, as the app picks it
function nudgeOf(v, hour) {
  if (!v.weighed && hour >= 5 && hour < 12 && v.entries <= 1) return { title: "Morning weigh-in", body: "Before breakfast, same time daily.", due: true };
  if (v.entries === 0) {
    if (v.atRisk && hour >= 18) return { title: "Keep your " + v.streak + "-day streak", body: "Log what you ate today, even roughly.", due: true };
    if (hour >= 10) return { title: "Log your first meal", body: "Log as you go: faster, more accurate.", due: true };
  }
  if (v.pGoal > 0 && hour >= 15 && v.pLeft > 0.3 * v.pGoal && v.eaten < v.goal) return { title: v.pLeft + " g protein to go", body: "Skyr, chicken or tuna fit well.", due: true };
  if (v.goal > 0 && v.eaten > 1.1 * v.goal) return { title: (v.eaten - v.goal) + " kcal over today", body: "One day barely moves the trend.", due: false };
  if (v.goal > 0 && v.eaten >= 0.9 * v.goal && (v.pGoal === 0 || v.pEaten >= 0.9 * v.pGoal)) return { title: "On target today", body: "Calories and protein in range.", due: false };
  return { title: v.entries ? "Keep logging" : "Fresh day", body: v.entries ? "Log the rest as you eat." : "Log your meals as you eat.", due: false };
}
const days = n => n + (n === 1 ? " day" : " days");

widget = {
  layout: 2,
  initialState: { snap: null, reason: null, loadedAt: 0 },
  refreshMinutes: REFRESH,
  async load(ctx) {
    const r = await fetch(ORIGIN + "/api/widget?id=" + CODE);
    if (!r.ok) throw new Error("HTTP " + r.status + " for summary: " + (await r.text()).slice(0, 200));
    const j = await r.json();
    if (typeof j.synced !== "boolean") throw new Error("Unexpected summary");
    ctx.state.snap = j.synced ? { day: j.day, kcalEaten: j.kcalEaten, kcalGoal: j.kcalGoal, proteinEaten: j.proteinEaten, proteinGoal: j.proteinGoal, entries: j.entries, streak: j.streak, streakAtRisk: j.streakAtRisk, weighedToday: j.weighedToday } : null;
    ctx.state.reason = j.synced ? null : j.reason ?? "not-synced-yet";
    ctx.state.loadedAt = ctx.now;
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  leftOut: { small: ["refresh"] },
  timeline(ctx) {
    const d = new Date(ctx.now);
    return [5, 10, 12, 15, 18, 24].map(h => { const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 1).getTime(); return { at: at > ctx.now ? at : at + DAY, state: {} }; }).sort((a, b) => a.at - b.at);
  },
  render(ctx) {
    const f = ctx.family, W = ctx.width, v = viewOf(ctx), hour = new Date(ctx.now).getHours();
    const num = n => new Intl.NumberFormat(ctx.locale).format(Math.round(n));
    const base = { ...root, align: "leading", spacing: 0 };
    const over = v && v.left < 0;
    const leftWords = !v ? "–" : num(Math.abs(v.left)) + " kcal";
    const leftLabel = !v ? (ctx.state.reason === "storage-not-configured" ? "Waiting for HealthFull setup" : "Waiting for first sync") : over ? "Calories over" : "Calories left";
    const stale = ctx.state.loadedAt && ctx.now - ctx.state.loadedAt > 2 * REFRESH * 60000;
    const n = v ? nudgeOf(v, hour) : null;

    const ring = (R, lw, inner) => ZStack({ width: R, height: R },
      Circle({ stroke: FAINT, lineWidth: lw }),
      Circle({ stroke: PEACH, lineWidth: lw, lineCap: "round", trim: [0, v && v.goal > 0 ? Math.min(1, v.eaten / v.goal) : 0], rotation: -90, privacy: true }),
      inner);
    const proteinBlock = w => VStack({ align: "leading", spacing: 6, width: w },
      HStack({ maxWidth: "infinity" }, second("Protein", 15), Spacer(), t(v ? num(v.pEaten) + " of " + num(v.pGoal) + " g" : "–", 15, "semibold", { privacy: true, monospacedDigit: true })),
      ZStack({ align: "leading", width: w, height: 8, clip: "capsule" }, Rectangle({ fill: FAINT }), Rectangle({ fill: PEACH, width: v && v.pGoal > 0 ? Math.min(1, v.pEaten / v.pGoal) * w : 0, privacy: true })));
    const streakRow = v && v.streak > 0
      ? HStack({ spacing: 6 }, Icon("fire", { font: 17, style: "fill", color: PEACH, label: "Streak" }), t(days(v.streak) + (v.atRisk ? " · log today to keep it" : " logged in a row"), 15, "semibold", { minScale: 0.85 }))
      : second(v ? "Log today to start a streak" : "Not synced yet", 15, { minScale: 0.85 });
    const refreshBtn = round("arrow-clockwise", "Refresh", "refresh", {}, { frameAlign: "topTrailing" });
    const meta = stale ? HStack({ spacing: 4 }, second("Data from", 13), Text({ date: ctx.state.loadedAt, style: "relative", font: 13, color: root.color, opacity: 0.7 })) : null;

    if (f === "small") {
      const inner = VStack({ spacing: 2 }, t(v ? num(Math.abs(v.left)) : "–", 28, "bold", { contentTransition: "numericText", accentable: true, privacy: true, minScale: 0.7 }), second(over ? "kcal over" : "kcal left", 13));
      return VStack({ ...base, align: "center", spacing: 8 }, ring(90, 10, inner),
        second(v ? num(v.pLeft) + " g protein left" : "Waiting for sync", 15, { privacy: !!v, minScale: 0.8 }));
    }
    const hero = (size) => VStack({ align: "leading", spacing: 2, ...LEFT }, second(leftLabel, 15, { minScale: 0.8 }),
      t(leftWords, size, "bold", { contentTransition: "numericText", accentable: true, privacy: true, minScale: 0.7 }));
    const eatenInner = (big) => VStack({ spacing: 2 }, t(v ? num(v.eaten) : "–", big ? 28 : 20, "bold", { privacy: true, contentTransition: "numericText" }), second(v ? "of " + num(v.goal) : "kcal", 15, { privacy: !!v }));

    if (f === "medium") {
      return ZStack({ ...root, align: "topTrailing" },
        HStack({ spacing: 16, align: "center", ...FULL }, ring(104, 12, eatenInner(false)),
          VStack({ align: "leading", spacing: 6, maxWidth: "infinity" }, hero(28), proteinBlock(W - 40 - 104 - 16 - 8), n ? t(n.title, 15, "semibold", { ...LEFT, color: n.due ? PEACH : root.color, minScale: 0.85 }) : streakRow)),
        refreshBtn);
    }
    // large, extra large, iPad wide
    const xl = f === "extraLarge", wide = f === "extraWide";
    const cw = wide ? (W - 72) / 2 : W - 40;
    const R = xl ? 200 : 120;
    const top = xl
      ? VStack({ spacing: 16, maxWidth: "infinity" }, HStack({ align: "top", maxWidth: "infinity" }, hero(34), refreshBtn), ring(R, 18, eatenInner(true)))
      : HStack({ spacing: 16, align: "center", width: cw }, ring(R, 14, eatenInner(true)), VStack({ align: "leading", spacing: 8, maxWidth: "infinity" }, HStack({ align: "top", maxWidth: "infinity" }, hero(28), refreshBtn), meta));
    const nudgeBox = n ? box({ width: cw, margin: { horizontal: -4 } }, t(n.title, 17, "semibold", { ...LEFT, color: n.due ? PEACH : root.color, minScale: 0.85 }), second(n.body, 15, { ...LEFT, lineLimit: 2 }))
      : box({ width: cw, margin: { horizontal: -4 } }, t("Not connected yet", 17, "semibold", LEFT), second("Numbers appear after the first sync.", 15, { ...LEFT, lineLimit: 2 }));
    if (wide) return HStack({ ...base, spacing: 32, align: "top" },
      VStack({ width: cw, maxHeight: "infinity", spacing: 0 }, top, Spacer({ minLength: 0 })),
      VStack({ width: cw, maxHeight: "infinity", spacing: 16, align: "leading" }, proteinBlock(cw), nudgeBox, streakRow, Spacer({ minLength: 0 })));
    return VStack({ ...base, spacing: 16, padding: { horizontal: 4, top: 4 } }, top, proteinBlock(cw), nudgeBox, streakRow, xl && meta ? meta : null, Spacer({ minLength: 0 }));
  },
  lockScreen: {
    circular: ctx => { const v = viewOf(ctx); return Gauge({ value: v ? Math.min(v.eaten, v.goal) : 0, min: 0, max: v && v.goal > 0 ? v.goal : 1, valueLabel: v ? String(Math.round(Math.abs(v.left))) : "–", label: "kcal", style: "circularCapacity", privacy: true }); },
    rectangular: ctx => { const v = viewOf(ctx);
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
        Text("Calories", { font: 15, weight: "semibold", lineLimit: 1 }),
        Text(!v ? "Waiting for sync" : v.left < 0 ? -v.left + " kcal over" : v.left + " kcal left", { font: 15, lineLimit: 1, minScale: 0.6, privacy: true }),
        Progress({ value: v ? Math.min(v.eaten, v.goal) : 0, total: v && v.goal > 0 ? v.goal : 1, privacy: true })); },
    inline: ctx => { const v = viewOf(ctx); return Text(!v ? "HealthFull: no data" : v.left < 0 ? -v.left + " kcal over" : v.left + " kcal left", { lineLimit: 1, privacy: true }); },
  },
};
