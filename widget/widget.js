// Daily check-in: weigh-in and 3 meals logged, by the clock, with a streak of full days.
// Ticks are kept by id. The day turns at 4:00.
const ITEMS = [
  { id: "weigh", name: "Weigh-in", short: "Weigh", hour: 7, verb: "Weighed in", icon: "scales" },
  { id: "breakfast", name: "Breakfast", short: "Bfast", hour: 8, verb: "Logged", icon: "coffee" },
  { id: "lunch", name: "Lunch", short: "Lunch", hour: 12, verb: "Logged", icon: "bread" },
  { id: "dinner", name: "Dinner", short: "Dinner", hour: 18, verb: "Logged", icon: "bowl-food" },
];
const NEAR = 1;
const TURN = 4;
const inDay = h => (h + 24 - TURN) % 24 + TURN;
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
const streak = (markOf, today) => { if (markOf(today) === false) return 0; let n = 0; for (let day = markOf(today) ? today : today - 1; markOf(day) && n < 3660; day--) n++; return n; };
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { icon, font = 15, ...o }) => HStack({ spacing: 6, clip: "capsule", ...o }, icon ? Icon(icon, { font: 17, weight: "semibold", color }) : null, t(label, font, "semibold", { color, padding: { trailing: icon ? 4 : 0 } }));
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    main: (label, action, args, o = {}) => Button({ action, args }, pill(label, ground, { height: 40, padding: { horizontal: 16 }, background: ink, ...o })),
    quiet: (label, action, args, o = {}) => Button({ action, args }, pill(label, ink, { height: 32, padding: { horizontal: 12 }, border: { color: { color: ink, opacity: 0.2 }, width: 1 }, ...o })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const PEACH = { light: "#FED2A0", dark: "#FED2A0" };
const { t, second, main, quiet, ground, well, root } = system({ ground: { light: "#930660", dark: "#61073F" }, well: { light: "#79014E", dark: "#49022E" }, ink: { light: "#FFFFFF", dark: "#FFFFFF" }, gray: { light: "#FFFFFFC7", dark: "#FFFFFFB8" }, accent: PEACH, muted: { light: "#FFFFFFBF", dark: "#FFFFFF9E" } });
const INK = root.color, FAINT = { color: INK, opacity: 0.2 }, LEFT = { textAlign: "leading", maxWidth: "infinity", frameAlign: "leading" };

const key = (ms, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(ms).setHours(new Date(ms).getHours() < TURN ? -12 : 12));
const iso = d => new Date(d * DAY).toISOString().slice(0, 10);
const doneOf = ctx => (ctx.state.day === key(ctx.now, ctx.timeZone) ? ctx.state.done.filter(id => ITEMS.some(m => m.id === id)) : []);
const hourOf = ms => { const d = new Date(ms); return inDay(d.getHours()) + d.getMinutes() / 60; };
// What is due: the latest open item whose time has come, else the first one still to come
const nextOf = (ctx, done) => { const h = hourOf(ctx.now), open = ITEMS.filter(m => !done.includes(m.id)); return open.filter(m => h >= m.hour - NEAR).at(-1) ?? open[0]; };
const streakOf = (ctx, done) => {
  const today = dayOf(key(ctx.now, ctx.timeZone)), log = ctx.state.log;
  return streak(d => (d === today ? (done.length === ITEMS.length ? true : undefined) : (log[iso(d)] ?? 0) >= 1), today);
};
const days = n => n + (n === 1 ? " day" : " days");

function setDone(ctx, id, on) {
  const s = ctx.state, k = key(ctx.now, ctx.timeZone), cur = doneOf(ctx);
  if (cur.includes(id) === on) return;
  const others = cur.filter(x => x !== id);
  Object.assign(s, { day: k, done: on ? [...others, id] : others });
  s.log = Object.fromEntries([...Object.entries(s.log).filter(([d]) => d !== k).slice(-365), [k, s.done.length / ITEMS.length]]);
}

widget = {
  layout: 2,
  initialState: { day: "", done: [], log: {} },
  refreshMinutes: 60,
  actions: {
    mark(ctx, a) { setDone(ctx, a.id, a.on); },
    markNext(ctx) { const next = nextOf(ctx, doneOf(ctx)); if (next) setDone(ctx, next.id, true); },
  },
  timeline(ctx) {
    const d = new Date(ctx.now), at = h => new Date(d.getFullYear(), d.getMonth(), d.getDate() + (d.getHours() + d.getMinutes() / 60 >= h ? 1 : 0), 0, Math.round(h * 60)).getTime() + 1000;
    return [...new Set([TURN, ...ITEMS.flatMap(m => [m.hour - NEAR, m.hour, m.hour + NEAR])].map(h => h % 24))].map(h => ({ at: at(h), state: {} })).sort((a, b) => a.at - b.at);
  },
  relevantNow(ctx) { const done = doneOf(ctx), h = hourOf(ctx.now); return ITEMS.some(m => !done.includes(m.id) && h >= m.hour - NEAR && h < m.hour + NEAR); },
  render(ctx) {
    const f = ctx.family, W = ctx.width, H = ctx.height, xl = f === "extraLarge", wide = f === "extraWide";
    const done = doneOf(ctx), n = done.length, all = n === ITEMS.length, next = nextOf(ctx, done), hour = hourOf(ctx.now), run = streakOf(ctx, done);
    const clock = h => (ctx.units.hours === 12 ? (Math.floor(h) % 12 || 12) + (h % 24 < 12 ? " AM" : " PM") : String(Math.floor(h) % 24).padStart(2, "0") + ":00");
    const due = next && hour >= next.hour;
    const title = all ? "All checked in" : next.name;
    const sub = all ? (run > 1 ? days(run) + " in a row" : "Day complete") : due ? "Due now · " + clock(next.hour) : "Next · " + clock(next.hour);
    const name = (size, s = title) => t(s, size, "semibold", { minScale: 0.8, ...LEFT, accentable: true });
    const line = s => second(s, 15, { ...LEFT, minScale: 0.87, ...(all || due ? { color: PEACH } : {}) });
    const base = { ...root, align: "leading", spacing: 0 };
    const flame = run > 0 ? HStack({ spacing: 4, fixedSize: true }, Icon("fire", { font: 17, style: "fill", color: PEACH, label: "Streak" }), t(days(run), 15, "semibold")) : null;
    // The day strip: a track through evenly spaced stops, filled up to now
    const fillTo = cols => { const k = ITEMS.findIndex(m => m.hour > hour); if (k === 0) return 0; if (k < 0) return cols - 1; const a = ITEMS[k - 1], b = ITEMS[k]; return k - 1 + (hour - a.hour) / (b.hour - a.hour); };
    const stop = (m, d, withIcon) => { const on = done.includes(m.id), isNext = !all && next.id === m.id;
      return ZStack({ width: d, height: d }, Circle({ fill: on ? PEACH : ground }), on ? null : Circle({ stroke: isNext ? PEACH : INK, lineWidth: isNext ? 3 : 2 }),
        on ? Icon("check", { font: d > 24 ? 17 : 13, weight: "bold", color: ground, label: "Done, " + m.name })
          : withIcon ? Icon(m.icon, { font: 17, color: isNext ? PEACH : INK, label: "Not done, " + m.name }) : Text("", { hidden: true })); };
    // Each stop carries its own half-segments of the bar, so the bar is part of its button
    const strip = (w, d, cell, bar = 6) => { const step = w / ITEMS.length, p = fillTo(ITEMS.length);
      const seg = (from, show) => { const frac = Math.max(0, Math.min(1, (p - from) * 2));
        return ZStack({ align: "leading", width: step / 2, height: bar, hidden: !show }, Rectangle({ fill: FAINT }), Rectangle({ fill: { color: INK, opacity: 0.45 }, width: frac * step / 2 })); };
      const track = (m, i) => ZStack({ width: step, height: d }, HStack({ spacing: 0 }, seg(i - 0.5, i > 0), seg(i, i < ITEMS.length - 1)), stop(m, d, d >= 32));
      return HStack({ spacing: 0, width: w }, ITEMS.map((m, i) => VStack({ spacing: 2, width: step }, cell ? cell(m, track(m, i)) : track(m, i)))); };
    // Small: the same strip from margin to margin, first and last stop on the edges
    const edgeStrip = (w, d) => { const gap = (w - d) / (ITEMS.length - 1);
      return ZStack({ align: "topLeading", width: w, height: d, frameAlign: "topLeading" },
        Capsule({ fill: FAINT, width: w - d, height: 6, offset: { x: d / 2, y: d / 2 - 3 } }),
        Capsule({ fill: { color: INK, opacity: 0.45 }, width: Math.max(6, fillTo(ITEMS.length) * gap), height: 6, offset: { x: d / 2, y: d / 2 - 3 } }),
        ITEMS.map((m, i) => ZStack({ width: d, height: d, offset: { x: i * gap, y: 0 } }, stop(m, d)))); };
    if (f === "small") {
      const ticked = ITEMS.find(m => m.id === done[n - 1]), undo = ticked && (all || !(hour >= next.hour - NEAR));
      return VStack({ ...base, padding: { horizontal: 4, top: 4 } },
        VStack({ spacing: 4 }, line(all ? (run > 0 ? days(run) + " streak" : "Day complete") : due ? "Due · " + clock(next.hour) : "Next · " + clock(next.hour)), name(17, undo && !all ? ticked.name + " done" : title)),
        Spacer({ minLength: 0 }),
        HStack({ padding: { bottom: 10 } }, edgeStrip(114, 18)),
        (undo ? quiet : main)(undo ? "Undo" : next.verb, "mark", { id: (undo ? ticked : next).id, on: !undo }, { height: 40, maxWidth: "infinity", margin: { horizontal: -4 } }));
    }
    const col = (m, s, small) => { const on = done.includes(m.id);
      return VStack({ spacing: 6 }, Button({ action: "mark", args: { id: m.id, on: !on } }, s),
        t(small ? m.short : m.name, 13, "semibold", { opacity: on ? 0.75 : 1 }), small ? null : second(clock(m.hour), 13)); };
    const head = (size) => VStack({ align: "leading", spacing: 2, maxWidth: "infinity" }, HStack({ maxWidth: "infinity" }, line(sub), flame), name(size));
    if (f === "medium") {
      const R = 96, ring = ZStack({ width: R, height: R },
        Circle({ stroke: FAINT, lineWidth: 10 }),
        Circle({ stroke: PEACH, lineWidth: 10, lineCap: "round", trim: [0, n / ITEMS.length], rotation: -90 }),
        VStack({ spacing: 8 }, t(n + " of " + ITEMS.length, 20, "bold", { contentTransition: "numericText" }), second("done", 15)));
      return HStack({ ...base, spacing: 16, align: "center" }, ring,
        VStack({ align: "leading", spacing: 0, maxWidth: "infinity", maxHeight: "infinity" }, head(20), Spacer({ minLength: 8 }), strip(W - 40 - R - 16, 36, (m, s) => Button({ action: "mark", args: { id: m.id, on: !done.includes(m.id) } }, s), 6)));
    }

    // large, extra large, iPad wide: hero, a large ring, the labelled day strip; extra large adds 4 weeks
    const today = dayOf(key(ctx.now, ctx.timeZone)), span = 28;
    const past = Array.from({ length: span }, (_, i) => { const d = today - span + 1 + i; return i === span - 1 ? n / ITEMS.length : ctx.state.log[iso(d)] ?? 0; });
    const cw = wide ? (W - 72) / 2 - 8 : W - 40;
    const ringOf = R => ZStack({ width: R, height: R },
      Circle({ stroke: FAINT, lineWidth: 14 }),
      Circle({ stroke: PEACH, lineWidth: 14, lineCap: "round", trim: [0, n / ITEMS.length], rotation: -90 }),
      VStack({ spacing: 4 }, t(n + " of " + ITEMS.length, 34, "bold", { contentTransition: "numericText" }), second("checked in", 15)));
    const labelled = strip(cw, 36, (m, s) => col(m, s, false), 6);
    const grid = Math.min(cw, 7 * 34);
    const history = VStack({ spacing: 8, maxWidth: "infinity" }, HStack({ maxWidth: "infinity" }, second("Last 4 weeks", 13), Spacer(), second(run > 0 ? days(run) + " streak" : "No streak yet", 13)),
      Dots({ data: past, columns: 7, gap: 0.3, shape: "circle", color: PEACH, empty: well, today: span - 1, width: grid, height: grid / 7 * 4, frameAlign: "leading" }));
    if (wide) return HStack({ ...base, spacing: 32, align: "top" },
      VStack({ width: cw + 8, maxHeight: "infinity", spacing: 0, padding: { horizontal: 4 } }, head(28), Spacer({ minLength: 8 }), ringOf(200), Spacer({ minLength: 8 })),
      VStack({ width: cw + 8, maxHeight: "infinity", spacing: 0, padding: { horizontal: 4 } }, labelled, Spacer({ minLength: 16 }), history, Spacer({ minLength: 0 })));
    return VStack({ ...base, padding: { horizontal: 4, top: 4 } }, head(28), Spacer({ minLength: 12 }), ringOf(xl ? 150 : 140),
      Spacer({ minLength: 12 }), labelled, xl ? Spacer({ minLength: 16 }) : null, xl ? history : null, xl ? Spacer({ minLength: 0 }) : null);
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const n = doneOf(ctx).length; return Gauge({ value: n, min: 0, max: ITEMS.length, valueLabel: String(n), label: "Check-in", style: "circularCapacity" }); },
    rectangular: ctx => { const done = doneOf(ctx), next = nextOf(ctx, done);
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
        Text("Check-in", { font: 15, weight: "semibold", lineLimit: 1 }),
        Text(next ? "Next: " + next.name : "All done today", { font: 15, lineLimit: 1, minScale: 0.6 }),
        Progress({ value: done.length, total: ITEMS.length })); },
    inline: ctx => Text(doneOf(ctx).length + " of " + ITEMS.length + " checked in", { lineLimit: 1 }),
  },
  control: ctx => { const n = doneOf(ctx).length; return { title: n === ITEMS.length ? "All done" : "Check in next", value: n + " of " + ITEMS.length + " done", icon: "check", action: "markNext" }; },
};
