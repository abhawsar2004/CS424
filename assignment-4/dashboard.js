/* FocusTrace dashboard (Assignment 4).
 * Linked views over one shared `state`. Each view owns some filters; it shows every session
 * that passes the *other* filters and dims the ones its own filter excludes (cross-filtering). */
"use strict";

const A = window.FocusAnalytics;
const DATA_URL = "../data/cleaned_data.csv";
const DAY = 24 * 60;

// Categorical slots from the validated reference palette, assigned in fixed order (each task keeps the
// color it had before Homework/Assignments and Writing were merged into "Assignments").
// Five task types exceed the 3-slot all-pairs cap for scatter forms, so every scatter mark
// also gets a task-specific shape (secondary encoding).
const TASK_COLORS = ["#257de0", "#f47230", "#f2a600", "#ee7fac", "#008a17"];
const TASK_SHAPES = [d3.symbolCircle, d3.symbolSquare, d3.symbolDiamond, d3.symbolStar, d3.symbolWye];
// Task key layout: one line.
const TASK_KEY_ROWS = [["Studying", "Assignments", "Reading", "Meeting", "Other"]];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const YEARS_AHEAD = 20;
// Density panel: two outcome colors (red / violet, a validated pair) kept apart from the task colors.
const EARLY_COLOR = "#ec4647", HELD_COLOR = "#6a4ce2";
const MIN_PER_HOUR = 0.75; // below this many sessions per hour nearby, the smoothed share is drawn as unreliable
const taskColor = d3.scaleOrdinal(A.TASK_TYPES, TASK_COLORS);
const taskShape = d3.scaleOrdinal(A.TASK_TYPES, TASK_SHAPES);

const MEASURES = {
  first: {
    label: "Minutes to first distraction", short: "1st distraction",
    unit: "min", get: (s) => s.firstDistraction, include: (s) => !s.neverDistracted, domain: [0, 46],
    note: "Sessions with no distraction are left out of this measure.",
  },
  count: {
    label: "Number of distractions", short: "Distractions",
    unit: "", get: (s) => s.distractions, include: () => true, domain: [0, 51], note: "",
  },
  rate: {
    label: "Distractions per hour", short: "Per hour",
    unit: "/h", get: (s) => (s.distractions / s.duration) * 60, include: () => true, domain: [0, 25],
    note: "Corrects for session length (a 3-hour session has more time to be interrupted).",
  },
  focus: {
    label: "Focus rating (1–10)", short: "Focus",
    unit: "", get: (s) => s.focus, include: () => true, domain: [0.5, 10.5], note: "",
  },
};

const state = {
  months: new Set(), // "YYYY-MM" keys; empty = all dates
  time: null, timePreset: "all",
  noise: new Set(A.NOISE_LEVELS),
  task: null, location: null,
  measure: "first",
  threshold: 10, bandwidth: 60, // density panel: "early" cutoff (min) and kernel bandwidth (min)
  pinned: null,
};

let sessions = [], dates = [];
const byId = (id) => document.getElementById(id);
const fmt1 = d3.format(".1f");
const fmtM = d3.format(".1~f"); // medians: "6", "6.5"

// ---------------- filtering ----------------
function inTime(s, range) {
  if (!range) return true;
  const [a, b] = range;
  return a <= b ? s.start >= a && s.start < b : s.start >= a || s.start < b;
}
const FILTERS = {
  date: (s) => state.months.size === 0 || state.months.has(s.month),
  time: (s) => inTime(s, state.time),
  noise: (s) => state.noise.has(s.noise),
  task: (s) => !state.task || s.task === state.task,
  location: (s) => !state.location || s.location === state.location,
};
const passes = (s, except = []) => Object.entries(FILTERS).every(([k, f]) => except.includes(k) || f(s));
const selected = () => sessions.filter((s) => passes(s));

function colorOf(s) {
  return taskColor(s.task);
}
const symbolPath = (s, size = 64) => d3.symbol(taskShape(s.task), size)();

function setState(patch) {
  Object.assign(state, patch);
  renderAll();
}

// ---------------- tooltip + linked hover ----------------
const tooltip = byId("tooltip");
function showTip(event, s) {
  tooltip.innerHTML = `<strong>${s.task}</strong> · ${s.location}<br>
    <span class="muted">${d3.timeFormat("%a %b %-d")(new Date(s.date + "T12:00"))}, ${fmtClock(s.start)} · ${s.duration} min</span><br>
    Focus <strong>${s.focus}</strong>/10 · ${s.distractions} distractions<br>
    First distraction: ${s.neverDistracted ? "none" : s.firstDistraction + " min"}<br>
    <span class="muted">${s.noise}</span>`;
  tooltip.hidden = false;
  moveTip(event);
  d3.selectAll(`.mark[data-id="${s.id}"]`).classed("hl", true).raise();
}
function moveTip(event) {
  const pad = 14, w = tooltip.offsetWidth, h = tooltip.offsetHeight;
  let x = event.clientX + pad, y = event.clientY + pad;
  if (x + w > innerWidth - 8) x = event.clientX - w - pad;
  if (y + h > innerHeight - 8) y = event.clientY - h - pad;
  tooltip.style.left = `${x}px`; tooltip.style.top = `${y}px`;
}
function hideTip() { tooltip.hidden = true; d3.selectAll(".mark.hl").classed("hl", false); }
function bindMark(sel) {
  sel.attr("data-id", (s) => s.id)
    .on("mouseenter", (e, s) => showTip(e, s))
    .on("mousemove", moveTip)
    .on("mouseleave", hideTip)
    .on("click", (e, s) => { e.stopPropagation(); setState({ pinned: state.pinned === s.id ? null : s.id }); });
}
const fmtClock = (m) => { const h = Math.floor(m / 60) % 24, mm = String(Math.round(m % 60)).padStart(2, "0"); return `${h % 12 || 12}:${mm} ${h < 12 ? "AM" : "PM"}`; };

// ---------------- filter bar ----------------
function chip(container, { label, pressed, onClick, title }) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "chip"; b.textContent = label;
  b.setAttribute("aria-pressed", pressed ? "true" : "false");
  if (title) b.title = title;
  b.addEventListener("click", onClick);
  container.appendChild(b);
}

// ---------- date dropdown (months × years) ----------
let monthCounts = new Map();
const monthKey = (y, m) => `${y}-${String(m + 1).padStart(2, "0")}`;
const monthLabel = (key) => { const [y, m] = key.split("-"); return `${MONTH_NAMES[Number(m) - 1]} ${y}`; };

function initDateDropdown() {
  monthCounts = d3.rollup(sessions, (v) => v.length, (s) => s.month);
  const firstYear = Number(d3.min(sessions, (s) => s.date).slice(0, 4));
  const years = d3.range(firstYear, firstYear + YEARS_AHEAD + 1);
  const panel = byId("date-panel"), button = byId("date-button");
  panel.innerHTML = `<div class="dd-top">
      <label class="dd-all"><input type="radio" name="dd-all" id="dd-all"> All dates <span class="dd-n">${sessions.length}</span></label>
      <button type="button" id="dd-done" class="dd-done">Done</button>
    </div>
    <p class="dd-hint">Pick one or more months. Months with no sessions are shown greyed out.</p>
    <div class="dd-years">${years.map((y) => {
      const total = d3.sum(d3.range(12), (m) => monthCounts.get(monthKey(y, m)) || 0);
      return `<fieldset class="dd-year">
        <legend><label><input type="checkbox" class="dd-yearbox" data-year="${y}"> ${y}</label><span class="dd-n">${total ? `${total} sessions` : ""}</span></legend>
        <div class="dd-months">${d3.range(12).map((m) => {
          const k = monthKey(y, m), n = monthCounts.get(k) || 0;
          return `<label class="dd-month ${n ? "" : "empty"}"><input type="checkbox" class="dd-monthbox" value="${k}"> ${MONTH_NAMES[m]}${n ? `<span class="dd-n">${n}</span>` : ""}</label>`;
        }).join("")}</div></fieldset>`;
    }).join("")}</div>`;

  const open = (yes) => { panel.hidden = !yes; button.setAttribute("aria-expanded", String(yes)); };
  button.addEventListener("click", (e) => { e.stopPropagation(); open(panel.hidden); });
  byId("dd-done").addEventListener("click", () => open(false));
  document.addEventListener("click", (e) => { if (!byId("date-dropdown").contains(e.target)) open(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { open(false); button.focus(); } });
  byId("dd-all").addEventListener("change", () => setState({ months: new Set() }));
  panel.querySelectorAll(".dd-monthbox").forEach((box) => box.addEventListener("change", () => {
    const next = new Set(state.months);
    box.checked ? next.add(box.value) : next.delete(box.value);
    setState({ months: next });
  }));
  panel.querySelectorAll(".dd-yearbox").forEach((box) => box.addEventListener("change", () => {
    const next = new Set(state.months);
    d3.range(12).forEach((m) => { const k = monthKey(box.dataset.year, m); box.checked ? next.add(k) : next.delete(k); });
    setState({ months: next });
  }));
}

function renderDateDropdown() {
  const panel = byId("date-panel");
  byId("dd-all").checked = state.months.size === 0;
  panel.querySelectorAll(".dd-monthbox").forEach((box) => { box.checked = state.months.has(box.value); });
  panel.querySelectorAll(".dd-yearbox").forEach((box) => {
    const on = d3.range(12).filter((m) => state.months.has(monthKey(box.dataset.year, m))).length;
    box.checked = on === 12; box.indeterminate = on > 0 && on < 12;
  });
  const keys = [...state.months].sort();
  byId("date-button-label").textContent = !keys.length ? "All dates" : keys.length <= 2 ? keys.map(monthLabel).join(", ") : `${keys.length} months selected`;
  const n = sessions.filter((s) => FILTERS.date(s)).length;
  byId("date-count").textContent = `${n} session${n === 1 ? "" : "s"}`;
}

function renderFilterBar() {
  renderDateDropdown();

  // Time of day is set by dragging across either time chart; show a clear button next to them when active.
  ["clear-time", "clear-time-2"].forEach((id) => {
    const b = byId(id);
    b.hidden = !state.time;
    if (state.time) b.textContent = `${fmtClock(state.time[0])}–${fmtClock(state.time[1])} · Show all hours`;
  });

  // These controls live next to the views they affect, not in the top bar.
  const nc = byId("noise-chips"); nc.innerHTML = "";
  A.NOISE_LEVELS.forEach((n) => chip(nc, {
    label: `${n} (${sessions.filter((s) => s.noise === n).length})`, pressed: state.noise.has(n),
    onClick: () => {
      const next = new Set(state.noise);
      if (next.has(n) && next.size > 1) next.delete(n); else next.add(n);
      setState({ noise: next });
    },
  }));

  const mm = byId("measure-chips"); mm.innerHTML = "";
  Object.entries(MEASURES).forEach(([k, m]) => chip(mm, { label: m.label, pressed: state.measure === k, onClick: () => setState({ measure: k }) }));

}

function renderTaskKey() {
  const el = byId("task-key"); el.innerHTML = "";
  TASK_KEY_ROWS.forEach((row) => {
    const line = document.createElement("div");
    line.className = "task-key-row";
    row.forEach((t) => {
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("aria-pressed", state.task === t ? "true" : "false");
      b.title = state.task === t ? `Show all task types` : `Filter to ${t}`;
      b.innerHTML = `<svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true"><path d="${d3.symbol(taskShape(t), 70)()}" fill="${taskColor(t)}"/></svg>${t} <span class="key-n">${sessions.filter((s) => s.task === t).length}</span>`;
      b.onclick = () => setState({ task: state.task === t ? null : t });
      line.appendChild(b);
    });
    el.appendChild(line);
  });
}

// ---------------- sessions by time of day (hour histogram, brushable) ----------------
const hrs = {};
function initHours() {
  const el = byId("hours-chart"); el.innerHTML = "";
  const W = el.clientWidth, H = 170, m = { t: 22, r: 8, b: 26, l: 34 };
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H);
  const x = d3.scaleBand(d3.range(24), [m.l, W - m.r]).paddingInner(0.14);
  const maxHour = d3.max(d3.rollups(sessions, (v) => v.length, (s) => Math.floor(s.start / 60)), (d) => d[1]);
  const y = d3.scaleLinear([0, maxHour], [H - m.b, m.t]).nice();
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r))).call((g) => g.select(".domain").remove()).call((g) => g.selectAll(".tick line").attr("class", "grid"));
  svg.append("text").attr("class", "axis-title").attr("x", m.l - 30).attr("y", 10).text("Sessions started ↑");
  const hourLabel = (h) => (h === 0 ? "12 AM" : h === 12 ? "Noon" : h < 12 ? `${h} AM` : `${h - 12} PM`);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickValues(d3.range(0, 24, 3)).tickFormat(hourLabel).tickSizeOuter(0))
    .call((g) => g.selectAll(".tick").attr("transform", (h) => `translate(${x(h)},0)`)); // label sits at the hour boundary
  // Closing boundary: the last bar is 11 PM–12 AM, so label the right edge too.
  const end = svg.append("g").attr("class", "axis").attr("transform", `translate(${x(23) + x.step()},${H - m.b})`);
  end.append("line").attr("y2", 6).attr("stroke", "#d9d6e4");
  end.append("text").attr("y", 9).attr("dy", "0.71em").attr("text-anchor", "end").attr("font-size", 10).text("12 AM");
  const win = svg.append("g");
  const bars = svg.append("g");
  const brush = d3.brushX().extent([[m.l, m.t], [W - m.r, H - m.b]]).on("end", (e) => {
    if (!e.sourceEvent) return;
    hrs.brushG.call(brush.move, null);
    if (!e.selection) { setState({ time: null, timePreset: "all" }); return; }
    const step = x.step(), toHour = (px) => (px - m.l) / step;
    const a = Math.max(0, Math.floor(toHour(e.selection[0]) + 0.2)), b = Math.min(24, Math.ceil(toHour(e.selection[1]) - 0.2));
    if (b > a) setState({ time: [a * 60, b * 60], timePreset: "custom" });
  });
  const brushG = svg.append("g").attr("class", "brush").call(brush);
  Object.assign(hrs, { svg, x, y, bars, win, brushG, m, H, hourLabel });
}
function renderHours() {
  const { x, y, bars, win, m, H, hourLabel } = hrs;
  const pool = sessions.filter((s) => passes(s, ["time"]));
  const rows = [];
  d3.groups(pool, (s) => Math.floor(s.start / 60)).forEach(([h, list]) => {
    let y0 = 0;
    A.TASK_TYPES.forEach((t) => {
      const n = list.filter((s) => s.task === t).length;
      if (n) { rows.push({ h, t, y0, y1: y0 + n, list }); y0 += n; }
    });
  });
  const inWin = (h) => inTime({ start: h * 60 }, state.time);
  bars.selectAll("rect").data(rows, (d) => `${d.h}|${d.t}`).join("rect")
    .attr("class", (d) => `day-bar ${inWin(d.h) ? "" : "off"}`)
    .attr("x", (d) => x(d.h)).attr("width", x.bandwidth())
    .attr("y", (d) => y(d.y1) + 1).attr("height", (d) => Math.max(0, y(d.y0) - y(d.y1) - 1))
    .attr("rx", 2).attr("fill", (d) => taskColor(d.t))
    .on("mouseenter", (e, d) => {
      const parts = A.TASK_TYPES.map((t) => [t, d.list.filter((s) => s.task === t).length]).filter((p) => p[1]);
      tooltip.innerHTML = `<strong>${hourLabel(d.h)}–${hourLabel((d.h + 1) % 24)}</strong><br>${d.list.length} session${d.list.length > 1 ? "s" : ""} started<br><span class="muted">${parts.map((p) => `${p[0]} ${p[1]}`).join(" · ")}</span>`;
      tooltip.hidden = false; moveTip(e);
    }).on("mousemove", moveTip).on("mouseleave", hideTip);
  const xm = (min) => x(0) + (min / 60) * x.step();
  const segs = !state.time ? [] : state.time[0] <= state.time[1] ? [state.time] : [[state.time[0], DAY], [0, state.time[1]]];
  win.selectAll("rect").data(segs).join("rect").attr("class", "window")
    .attr("x", (d) => xm(d[0]) - 2).attr("width", (d) => xm(d[1]) - xm(d[0])).attr("y", m.t - 6).attr("height", H - m.b - m.t + 6);
}

// ---------------- timeline ----------------
const tl = {};
function initTimeline() {
  const el = byId("timeline-chart"); el.innerHTML = "";
  const W = el.clientWidth, H = 310, m = { t: 44, r: 10, b: 34, l: 52 };
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H);
  const x = d3.scaleLinear([0, DAY], [m.l, W - m.r]);
  const bandY = m.t - 12; // "never distracted" band
  const y = d3.scaleLinear([0, 46], [H - m.b, m.t + 8]);
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r))).call((g) => g.select(".domain").remove()).call((g) => g.selectAll(".tick line").attr("class", "grid"));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickValues(d3.range(0, DAY + 1, 180)).tickFormat((v) => (v === 0 || v === DAY ? "12 AM" : v === 720 ? "Noon" : fmtClock(v).replace(":00", ""))).tickSizeOuter(0));
  svg.append("text").attr("class", "axis-title").attr("x", m.l - 40).attr("y", 10).text("Minutes to first distraction ↑");
  svg.append("text").attr("class", "band-label").attr("x", m.l - 6).attr("y", bandY + 4).attr("text-anchor", "end").text("no distr.");
  svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", bandY + 9).attr("y2", bandY + 9).attr("stroke", "#e7e4f0").attr("stroke-dasharray", "3 3");
  const windows = svg.append("g");
  const brush = d3.brushX().extent([[m.l, m.t - 20], [W - m.r, H - m.b]]).on("end", (e) => {
    if (!e.sourceEvent) return;
    tl.brushG.call(brush.move, null);
    if (!e.selection) { setState({ time: null, timePreset: "all" }); return; }
    const [a, b] = e.selection.map((px) => Math.round(x.invert(px) / 15) * 15);
    if (b - a < 15) return;
    setState({ time: [a, b], timePreset: "custom" });
  });
  const brushG = svg.append("g").attr("class", "brush").call(brush);
  const marks = svg.append("g");
  svg.on("click", () => {});
  Object.assign(tl, { svg, x, y, bandY, windows, marks, brushG });
}
function renderTimeline() {
  const { x, y, bandY, windows, marks } = tl;
  const pool = sessions.filter((s) => passes(s, ["time"]));
  const segs = !state.time ? [] : state.time[0] <= state.time[1] ? [state.time] : [[state.time[0], DAY], [0, state.time[1]]];
  windows.selectAll("rect").data(segs).join("rect").attr("class", "window")
    .attr("x", (d) => x(d[0])).attr("width", (d) => x(d[1]) - x(d[0])).attr("y", bandY - 10).attr("height", y(0) - bandY + 10);
  marks.selectAll("path").data(pool, (s) => s.id).join("path")
    .attr("class", (s) => `mark ${inTime(s, state.time) ? "" : "off"} ${state.pinned === s.id ? "pinned" : ""}`)
    .attr("d", (s) => symbolPath(s, 70))
    .attr("transform", (s) => `translate(${x(s.start)},${s.neverDistracted ? bandY : y(s.firstDistraction)})`)
    .attr("fill", colorOf)
    .call(bindMark);
}

// ---------------- dot-strip rows (task type / location) ----------------
function beeswarm(values, x, r) {
  // Greedy dodge: place each dot at the smallest vertical offset that avoids overlap.
  const placed = [];
  return values.map((v) => {
    const cx = x(v.value);
    let dy = 0;
    for (let step = 0; step < 60; step++) {
      dy = step === 0 ? 0 : Math.ceil(step / 2) * (step % 2 ? -1 : 1) * (r * 1.9);
      if (!placed.some((p) => Math.abs(p.cx - cx) < r * 2 && Math.abs(p.dy - dy) < r * 1.9)) break;
    }
    placed.push({ cx, dy });
    return { ...v, cx, dy };
  });
}

function renderStrip(elId, key, categories, owner) {
  const el = byId(elId); el.innerHTML = "";
  const M = MEASURES[state.measure];
  const W = el.clientWidth, labelW = 132, nW = 44, m = { t: 6, r: 12, b: 34 };
  const x = d3.scaleLinear(M.domain, [labelW, W - m.r - nW]);
  const r = 4.6;
  const pool = sessions.filter((s) => passes(s, [owner]) && M.include(s));
  const rows = categories.map((c) => {
    const list = pool.filter((s) => s[key] === c).sort((a, b) => M.get(a) - M.get(b) || a.id - b.id);
    const swarm = beeswarm(list.map((s) => ({ s, value: M.get(s) })), x, r);
    const spread = swarm.length ? d3.max(swarm, (d) => Math.abs(d.dy)) : 0;
    const st = A.summary(list.map(M.get));
    return { c, list, swarm, spread, st };
  });
  const rowH = rows.map((rw) => Math.max(46, rw.spread * 2 + r * 2 + 22));
  const H = m.t + d3.sum(rowH) + m.b;
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H);
  let yOff = m.t;
  const ownVal = state[owner];
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(state.measure === "focus" ? 10 : 8).tickSize(-(H - m.b - m.t))).call((g) => g.select(".domain").remove())
    .call((g) => g.selectAll(".tick line").attr("class", "grid"));
  svg.append("text").attr("class", "axis-title").attr("x", W - m.r - nW).attr("y", H - 4).attr("text-anchor", "end").text(M.label);
  rows.forEach((rw, i) => {
    const h = rowH[i], cy = yOff + (h - 16) / 2 + 2;
    const g = svg.append("g");
    const on = ownVal === rw.c;
    const toggle = () => setState({ [owner]: on ? null : rw.c });
    g.append("rect").attr("class", `row-bg ${on ? "on" : ""}`).attr("x", 0).attr("y", yOff).attr("width", W).attr("height", h).attr("rx", 6).on("click", toggle);
    g.append("text").attr("class", `row-label ${on ? "on" : ""}`).attr("x", 6).attr("y", cy + 4).text(rw.c).on("click", toggle)
      .append("title").text(`Click to ${on ? "clear" : "filter to"} ${rw.c}`);
    g.append("text").attr("class", "row-n").attr("x", W - m.r).attr("y", cy + 4).attr("text-anchor", "end").text(`n=${rw.list.length}`);
    const dim = (s) => (ownVal && s[key] !== ownVal);
    g.append("g").selectAll("path").data(rw.swarm).join("path")
      .attr("class", (d) => `mark ${dim(d.s) ? "off" : ""} ${state.pinned === d.s.id ? "pinned" : ""}`)
      .attr("d", (d) => symbolPath(d.s, 62))
      .attr("transform", (d) => `translate(${d.cx},${cy + d.dy})`)
      .attr("fill", (d) => colorOf(d.s))
      .datum((d) => d.s).call(bindMark);
    if (rw.list.length) {
      // Middle half of sessions (25th–75th percentile) as a bar, median as a tick.
      const { median, q1, q3 } = rw.st, by = yOff + h - 9;
      const iqr = g.append("g");
      iqr.append("rect").attr("class", "iqr").attr("x", x(q1)).attr("width", Math.max(2, x(q3) - x(q1))).attr("y", by - 3).attr("height", 6).attr("rx", 3);
      iqr.append("line").attr("class", "median-tick").attr("x1", x(median)).attr("x2", x(median)).attr("y1", by - 6).attr("y2", by + 6);
      iqr.append("title").text(`${rw.c}: median ${fmtM(median)}; middle half of sessions between ${fmtM(q1)} and ${fmtM(q3)} (n=${rw.list.length})`);
      const flip = x(q3) > W - m.r - nW - 110;
      g.append("text").attr("class", "mean-label").attr("x", flip ? x(q1) - 8 : x(q3) + 8).attr("y", by + 4).attr("text-anchor", flip ? "end" : "start")
        .text(`median ${fmtM(median)}`).append("tspan").attr("class", "iqr-label").text(`  ·  IQR ${fmtM(q1)}–${fmtM(q3)}`);
    }
    yOff += h;
  });
  return pool.length;
}

function renderTaskAndLocation() {
  const M = MEASURES[state.measure];
  const sub = `Each dot is a session. The bar spans the middle half of sessions (25th–75th percentile); the tick is the median. ${M.note}`;
  byId("task-title").textContent = `${M.short === "Focus" ? "Focus" : "Distraction"} by Task Type`;
  byId("loc-title").textContent = `${M.short === "Focus" ? "Focus" : "Distraction"} by Location`;
  byId("task-sub").textContent = `${sub} Click a task to filter.`;
  byId("loc-sub").textContent = `${sub} Click a location to filter.`;
  renderStrip("task-chart", "task", A.TASK_TYPES, "task");
  renderStrip("loc-chart", "location", A.LOCATIONS, "location");
}

// ---------------- heatmap ----------------
const MIN_CELL_N = 3; // cells with fewer sessions are shown but not colored: too few to compare
function renderHeatmap() {
  const el = byId("heat-chart"); el.innerHTML = "";
  const M = MEASURES[state.measure];
  const pool = sessions.filter((s) => passes(s, ["task", "location"]) && M.include(s));
  const W = el.clientWidth, m = { t: 26, r: 0, b: 44, l: 110 };
  const x = d3.scaleBand(A.LOCATIONS, [m.l, W - m.r]).paddingInner(0.05);
  const cellH = 46, H = m.t + cellH * A.TASK_TYPES.length + m.b;
  const y = d3.scaleBand(A.TASK_TYPES, [m.t, H - m.b]).paddingInner(0.08);
  const cells = A.TASK_TYPES.flatMap((t) => A.LOCATIONS.map((l) => {
    const st = A.summary(pool.filter((s) => s.task === t && s.location === l).map(M.get));
    return { t, l, ...st };
  }));
  const solid = cells.filter((c) => c.n >= MIN_CELL_N);
  const ext = solid.length ? d3.extent(solid, (c) => c.median) : [0, 1];
  if (ext[0] === ext[1]) ext[1] = ext[0] + 1;
  const color = d3.scaleSequential(ext, d3.interpolateRgb("#efe9ff", "#3d1f8f"));
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H);
  svg.append("g").selectAll("text").data(A.LOCATIONS).join("text").attr("class", "row-label").attr("text-anchor", "middle")
    .attr("x", (d) => x(d) + x.bandwidth() / 2).attr("y", m.t - 10).text((d) => d);
  svg.append("g").selectAll("text").data(A.TASK_TYPES).join("text").attr("class", "row-label").attr("text-anchor", "start")
    .attr("x", 0).attr("y", (d) => y(d) + y.bandwidth() / 2 + 4).text((d) => d);
  const sel = (c) => (!state.task || state.task === c.t) && (!state.location || state.location === c.l);
  const fillOf = (c) => (!c.n ? "#fafafc" : c.n < MIN_CELL_N ? "#f1f0f5" : color(c.median));
  const dark = (c) => c.n >= MIN_CELL_N && d3.lab(color(c.median)).l < 58;
  const g = svg.append("g").selectAll("g").data(cells).join("g");
  g.append("rect").attr("class", (c) => `cell ${sel(c) ? "" : "off"} ${state.task === c.t && state.location === c.l ? "sel" : ""}`)
    .attr("x", (c) => x(c.l)).attr("y", (c) => y(c.t)).attr("width", x.bandwidth()).attr("height", y.bandwidth()).attr("rx", 5)
    .attr("fill", fillOf).attr("stroke-dasharray", (c) => (c.n && c.n < MIN_CELL_N ? "3 3" : null)).attr("stroke", (c) => (c.n && c.n < MIN_CELL_N ? "#cfcbe0" : null))
    .on("click", (e, c) => {
      const same = state.task === c.t && state.location === c.l;
      setState({ task: same ? null : c.t, location: same ? null : c.l });
    })
    .on("mouseenter", (e, c) => {
      tooltip.innerHTML = `<strong>${c.t} · ${c.l}</strong><br>` + (c.n
        ? `${M.label}: median ${fmtM(c.median)}<br>Middle half: ${fmtM(c.q1)}–${fmtM(c.q3)} · range ${fmtM(c.min)}–${fmtM(c.max)}<br>${c.n} session${c.n > 1 ? "s" : ""}${c.n < MIN_CELL_N ? '<br><span class="muted">Too few sessions to compare, so not colored</span>' : ""}`
        : "No sessions");
      tooltip.hidden = false; moveTip(e);
    }).on("mousemove", moveTip).on("mouseleave", hideTip);
  const cx = (c) => x(c.l) + x.bandwidth() / 2, cy = (c) => y(c.t) + y.bandwidth() / 2;
  const withData = g.filter((c) => c.n);
  withData.append("text").attr("class", "cell-text").attr("x", cx).attr("y", (c) => cy(c) + 1).attr("text-anchor", "middle")
    .style("fill", (c) => (dark(c) ? "#fff" : c.n < MIN_CELL_N ? "#9d98b0" : "#1c1833")).text((c) => fmtM(c.median));
  withData.append("text").attr("class", "cell-n").attr("x", cx).attr("y", (c) => cy(c) + 15).attr("text-anchor", "middle")
    .style("fill", (c) => (dark(c) ? "#e6e0ff" : c.n < MIN_CELL_N ? "#9d98b0" : "#3f3a55")).text((c) => (c.n < MIN_CELL_N ? `n=${c.n} · too few` : `n=${c.n}`));
  g.filter((c) => !c.n).append("text").attr("class", "cell-n").attr("x", cx).attr("y", (c) => cy(c) + 4).attr("text-anchor", "middle").style("fill", "#c3bfd2").text("no sessions");

  // Color key
  const kw = Math.min(260, W - m.l), kx = m.l, ky = H - 26;
  const defs = svg.append("defs"), gid = "heat-grad";
  const grad = defs.append("linearGradient").attr("id", gid);
  grad.append("stop").attr("offset", "0%").attr("stop-color", color(ext[0]));
  grad.append("stop").attr("offset", "100%").attr("stop-color", color(ext[1]));
  svg.append("rect").attr("x", kx).attr("y", ky).attr("width", kw).attr("height", 8).attr("rx", 4).attr("fill", `url(#${gid})`);
  svg.append("text").attr("class", "band-label").attr("x", kx).attr("y", ky + 22).text(`${fmtM(ext[0])} (lower)`);
  svg.append("text").attr("class", "band-label").attr("x", kx + kw).attr("y", ky + 22).attr("text-anchor", "end").text(`${fmtM(ext[1])} (higher)`);
  svg.append("text").attr("class", "band-label").attr("x", kx - 8).attr("y", ky + 8).attr("text-anchor", "end").text(`Median ${M.short.toLowerCase()}`);
  byId("heat-sub").textContent = `Median ${M.label.toLowerCase()} for each task at each place (darker = higher). Cells with fewer than ${MIN_CELL_N} sessions are left uncolored. Click a cell to filter both.`;
}

// ---------------- summary + details ----------------
function renderSummary() {
  const sel = selected();
  byId("dataset-size").innerHTML = `Showing <strong>${sel.length}</strong> of ${sessions.length} sessions`;
  const all = sessions;
  const stat = (list, f) => (list.length ? f(list) : NaN);
  const med = (list, get) => (list.length ? A.summary(list.map(get)) : null);
  const distracted = (l) => l.filter((s) => !s.neverDistracted);
  const kpis = [
    { label: "Median focus (1–10)", cur: med(sel, (s) => s.focus), all: med(all, (s) => s.focus) },
    { label: "Median min to 1st distraction", cur: med(distracted(sel), (s) => s.firstDistraction), all: med(distracted(all), (s) => s.firstDistraction) },
    { label: "Median distractions", cur: med(sel, (s) => s.distractions), all: med(all, (s) => s.distractions) },
    { label: "Median distractions per hour", cur: med(sel, (s) => (s.distractions / s.duration) * 60), all: med(all, (s) => (s.distractions / s.duration) * 60) },
  ];
  byId("kpis").innerHTML = kpis.map((k) => `<div class="kpi"><div class="kpi-label">${k.label}</div>
    <div class="kpi-value">${k.cur ? fmtM(k.cur.median) : "–"}</div>
    <div class="kpi-delta">${k.cur ? `middle half ${fmtM(k.cur.q1)}–${fmtM(k.cur.q3)}` : "no sessions"}<br>all sessions: ${fmtM(k.all.median)}</div></div>`).join("");
  const af = byId("active-filters"); af.innerHTML = "";
  const items = [];
  if (state.months.size) items.push({ t: `Dates: ${[...state.months].sort().map(monthLabel).join(", ")}`, clear: { months: new Set() } });
  if (state.time) items.push({ t: `Time: ${fmtClock(state.time[0])}–${fmtClock(state.time[1])}`, clear: { time: null, timePreset: "all" } });
  if (state.noise.size < A.NOISE_LEVELS.length) items.push({ t: `Noise: ${[...state.noise].join(", ")}`, clear: { noise: new Set(A.NOISE_LEVELS) } });
  if (state.task) items.push({ t: `Task: ${state.task}`, clear: { task: null } });
  if (state.location) items.push({ t: `Location: ${state.location}`, clear: { location: null } });
  if (!items.length) af.innerHTML = '<span class="none">No filters: all sessions shown.</span>';
  items.forEach((it) => chip(af, { label: `${it.t}  ✕`, pressed: true, title: "Remove this filter", onClick: () => setState(it.clear) }));
}

// Sessions in the current selection, in time order (for Prev / Next in the details panel).
const browseOrder = () => selected().sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);

function renderDetails() {
  const panel = byId("details-panel"), el = byId("details");
  if (state.pinned === null) { panel.hidden = true; return; }
  panel.hidden = false;
  const s = sessions[state.pinned];
  const order = browseOrder(), pos = order.findIndex((d) => d.id === s.id);
  byId("details-pos").textContent = pos >= 0 ? `${pos + 1} of ${order.length}` : "outside selection";
  byId("prev-session").disabled = pos <= 0;
  byId("next-session").disabled = pos < 0 || pos >= order.length - 1;
  const [eh, em] = s.endLabel.split(":").map(Number);
  const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  el.innerHTML = `<div class="details-title">
      <svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true"><path d="${symbolPath(s, 110)}" fill="${colorOf(s)}"/></svg>
      <div><h3>${s.task} · ${s.location}</h3>
      <p>${d3.timeFormat("%A, %b %-d, %Y")(new Date(s.date + "T12:00"))} · ${fmtClock(s.start)}–${fmtClock(eh * 60 + em)} (${s.duration} min)${s.rawTask !== s.task ? ` · form answer: ${s.rawTask}` : ""}</p></div>
    </div>
    <div class="details-stats">
      <div><span>${s.focus}<small>/10</small></span>Focus</div>
      <div><span>${s.distractions}</span>Distractions</div>
      <div><span>${s.neverDistracted ? "–" : s.firstDistraction}<small>${s.neverDistracted ? "" : " min"}</small></span>${s.neverDistracted ? "Never distracted" : "To 1st distraction"}</div>
      <div><span>${s.effectiveness}<small>/5</small></span>Effectiveness</div>
    </div>
    <dl>
      ${row("Noise", s.noise)}
      ${row("People present", s.people)}
      ${row("Interest / difficulty", `${s.interest} / ${s.difficulty} (out of 10)`)}
      ${row("Sleep", `${s.sleep} h${s.sleepImputed ? ' <span class="raw-task">(filled in during cleaning)</span>' : ""}`)}
      ${row("Caffeine", s.caffeine)}
      ${row("Strategies", s.strategies)}
      ${row(`Distracted within ${state.threshold} min?`, isEarly(s) ? "Yes (early)" : s.neverDistracted ? "No, never distracted" : "No")}
    </dl>`;
}

function initDetailsPanel() {
  const step = (dir) => {
    const order = browseOrder(), pos = order.findIndex((d) => d.id === state.pinned);
    const next = order[pos + dir];
    if (next) setState({ pinned: next.id });
  };
  byId("prev-session").addEventListener("click", () => step(-1));
  byId("next-session").addEventListener("click", () => step(1));
  byId("close-details").addEventListener("click", () => setState({ pinned: null }));
  document.addEventListener("keydown", (e) => {
    if (state.pinned === null || e.target.closest("input, select")) return;
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "ArrowRight") step(1);
  });
}

// ---------------- density panel: share distracted early by time of day ----------------
const isEarly = (s) => !s.neverDistracted && s.firstDistraction <= state.threshold;
const fmtBw = (m) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h${Math.round(m % 60) ? ` ${Math.round(m % 60)} min` : ""}`);
const PERIODS = [["Morning", 300, 720, "5 AM–12 PM"], ["Afternoon", 720, 1020, "12–5 PM"], ["Evening", 1020, 1260, "5–9 PM"], ["Night", 1260, 300, "9 PM–5 AM"]];
const kde = {};

function initKdeControls() {
  const th = byId("th-slider"), bw = byId("bw-slider");
  th.addEventListener("input", () => setState({ threshold: Number(th.value) }));
  bw.addEventListener("input", () => setState({ bandwidth: Number(bw.value) }));
  byId("bw-use").addEventListener("click", () => setState({ bandwidth: Math.min(180, Math.max(15, Math.round(kde.rule / 5) * 5)) }));
}

function initKdeChart() {
  const el = byId("kde-chart"); el.innerHTML = "";
  const W = el.clientWidth, m = { t: 6, r: 12, b: 26, l: 44 };
  const densH = 26, gap = 14, shareH = 200, rugH = 22;
  const sTop = m.t + densH + gap, rugTop = sTop + shareH + 8;
  const H = rugTop + rugH + m.b;
  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H);
  const x = d3.scaleLinear([0, DAY], [m.l, W - m.r]);
  const yD = d3.scaleLinear([0, 1], [m.t + densH, m.t]);
  const yS = d3.scaleLinear([0, 1], [sTop + shareH, sTop]);
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(yS).ticks(4).tickFormat(d3.format(".0%")).tickSize(-(W - m.l - m.r))).call((g) => g.select(".domain").remove()).call((g) => g.selectAll(".tick line").attr("class", "grid"));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${rugTop + rugH})`)
    .call(d3.axisBottom(x).tickValues(d3.range(0, DAY + 1, 180)).tickFormat((v) => (v === 0 || v === DAY ? "12 AM" : v === 720 ? "Noon" : fmtClock(v).replace(":00", ""))).tickSizeOuter(0));
  svg.append("text").attr("class", "band-label").attr("x", m.l - 6).attr("y", m.t + densH - 4).attr("text-anchor", "end").text("data");
  svg.append("text").attr("class", "band-label").attr("x", m.l - 6).attr("y", rugTop + 15).attr("text-anchor", "end").text("sessions");
  const g = {
    win: svg.append("g"), dens: svg.append("g"), low: svg.append("g"), base: svg.append("g"),
    line: svg.append("g"), rug: svg.append("g"), hover: svg.append("g").attr("pointer-events", "none"),
  };
  const brush = d3.brushX().extent([[m.l, sTop], [W - m.r, sTop + shareH]]).on("end", (e) => {
    if (!e.sourceEvent) return;
    kde.brushG.call(brush.move, null);
    if (!e.selection) { setState({ time: null, timePreset: "all" }); return; }
    const [a, b] = e.selection.map((px) => Math.round(x.invert(px) / 15) * 15);
    if (b - a >= 15) setState({ time: [a, b], timePreset: "custom" });
  });
  const brushG = svg.append("g").attr("class", "brush").call(brush);
  g.rug.raise(); g.hover.raise();
  svg.on("mousemove", (e) => {
    const [px, py] = d3.pointer(e);
    g.hover.selectAll("*").remove();
    if (px < m.l || px > W - m.r || py < sTop || py > sTop + shareH) { if (!e.target.closest(".mark")) hideTip(); return; }
    const t = Math.round(x.invert(px) / 5) * 5, pt = kde.res.find((d) => d.t === t);
    if (!pt) return;
    g.hover.append("line").attr("x1", x(t)).attr("x2", x(t)).attr("y1", sTop).attr("y2", sTop + shareH).attr("stroke", "#1c1833").attr("stroke-opacity", 0.3).attr("stroke-dasharray", "3 3");
    const few = pt.perHour < MIN_PER_HOUR || Number.isNaN(pt.share);
    if (!few) g.hover.append("circle").attr("cx", x(t)).attr("cy", yS(pt.share)).attr("r", 4.5).attr("fill", EARLY_COLOR).attr("stroke", "#fff").attr("stroke-width", 2);
    tooltip.innerHTML = `<strong>Around ${fmtClock(t % DAY)}</strong><br>` + (few
      ? '<span class="muted">Too few sessions start near this time to estimate.</span>'
      : `${Math.round(pt.share * 100)}% distracted within ${state.threshold} min<br><span class="muted">${fmt1(pt.perHour)} sessions per hour nearby</span>`);
    tooltip.hidden = false; moveTip(e);
  }).on("mouseleave", () => { g.hover.selectAll("*").remove(); hideTip(); });
  Object.assign(kde, { svg, x, yD, yS, g, brushG, m, W, sTop, shareH, rugTop, rugH, densH });
}

function renderKde() {
  const { x, yD, yS, g, sTop, shareH, rugTop } = kde;
  byId("th-slider").value = state.threshold; byId("bw-slider").value = state.bandwidth;
  byId("th-value").textContent = `${state.threshold} min`;
  byId("bw-value").textContent = fmtBw(state.bandwidth);
  const pool = sessions.filter((s) => passes(s, ["time"]));
  kde.pool = pool;
  kde.rule = A.silvermanBandwidth(pool.map((s) => s.start));
  byId("bw-rule").textContent = `Suggested smoothing: ${fmtBw(Math.round(kde.rule / 5) * 5)}`;
  byId("bw-rule").title = "Silverman's rule of thumb, recalculated for the sessions you've selected";
  const grid = d3.range(0, DAY + 1, 5);
  const res = pool.length ? A.smoothedShare(pool, isEarly, state.bandwidth, grid) : grid.map((t) => ({ t, perHour: 0, share: NaN }));
  kde.res = res;
  const overall = pool.length ? pool.filter(isEarly).length / pool.length : NaN;

  const segs = !state.time ? [] : state.time[0] <= state.time[1] ? [state.time] : [[state.time[0], DAY], [0, state.time[1]]];
  g.win.selectAll("rect").data(segs).join("rect").attr("class", "window")
    .attr("x", (d) => x(d[0])).attr("width", (d) => x(d[1]) - x(d[0])).attr("y", sTop).attr("height", shareH);

  // how much data the line rests on (small grey strip)
  yD.domain([0, Math.max(1, d3.max(res, (d) => d.perHour))]);
  g.dens.selectAll("path").data([res]).join("path").attr("class", "dens-area")
    .attr("d", d3.area().x((d) => x(d.t)).y0(yD(0)).y1((d) => yD(d.perHour)).curve(d3.curveBasis));

  // shade stretches with too little data; the line is simply not drawn there
  const lowRuns = [];
  let run = null;
  res.forEach((d) => {
    const low = d.perHour < MIN_PER_HOUR;
    if (low && !run) run = [d.t, d.t];
    if (low) run[1] = d.t;
    if (!low && run) { lowRuns.push(run); run = null; }
  });
  if (run) lowRuns.push(run);
  g.low.selectAll("rect").data(lowRuns).join("rect").attr("class", "low-data")
    .attr("x", (d) => x(d[0])).attr("width", (d) => Math.max(1, x(d[1]) - x(d[0]))).attr("y", sTop).attr("height", shareH);
  g.low.selectAll("text").data(lowRuns.filter((d) => x(d[1]) - x(d[0]) > 70)).join("text").attr("class", "band-label low-label")
    .attr("x", (d) => (x(d[0]) + x(d[1])) / 2).attr("y", sTop + shareH / 2).attr("text-anchor", "middle").text("too few sessions");

  g.base.selectAll("*").remove();
  if (!Number.isNaN(overall)) {
    g.base.append("line").attr("x1", x(0)).attr("x2", x(DAY)).attr("y1", yS(overall)).attr("y2", yS(overall)).attr("stroke", "#8d88a0").attr("stroke-dasharray", "4 4");
    g.base.append("text").attr("class", "band-label baseline-label").attr("x", x(DAY) - 4).attr("y", yS(overall) - 6).attr("text-anchor", "end")
      .text(`average ${Math.round(overall * 100)}%`);
  }

  const line = d3.line().defined((d) => !Number.isNaN(d.share) && d.perHour >= MIN_PER_HOUR).x((d) => x(d.t)).y((d) => yS(d.share)).curve(d3.curveBasis);
  g.line.selectAll("path").data([res]).join("path").attr("fill", "none").attr("stroke", EARLY_COLOR).attr("stroke-width", 2.5).attr("stroke-linejoin", "round").attr("d", line);

  g.rug.selectAll("rect").data(pool, (s) => s.id).join("rect")
    .attr("class", (s) => `mark rug ${inTime(s, state.time) ? "" : "off"} ${state.pinned === s.id ? "pinned" : ""}`)
    .attr("x", (s) => x(s.start) - 1.5).attr("width", 3).attr("rx", 1.5)
    .attr("y", (s) => (isEarly(s) ? rugTop : rugTop + 11)).attr("height", 10)
    .attr("fill", (s) => (isEarly(s) ? EARLY_COLOR : HELD_COLOR))
    .call(bindMark);

  byId("kde-note").innerHTML = `<span><i class="key-sw" style="background:${EARLY_COLOR}"></i>Distracted within ${state.threshold} min</span>
    <span><i class="key-sw" style="background:${HELD_COLOR}"></i>Held focus longer</span>
    <span><i class="key-sw low"></i>Too few sessions to estimate</span>`;
  renderPeriods();
}

// Raw counts by part of the day (no smoothing), so any bump in the line can be checked.
function renderPeriods() {
  const pool = kde.pool || [];
  const inP = (s, a, b) => (a < b ? s.start >= a && s.start < b : s.start >= a || s.start < b);
  byId("kde-periods").innerHTML = '<span class="period-caption">Raw counts</span>' + PERIODS.map(([name, a, b, span]) => {
    const l = pool.filter((s) => inP(s, a, b)), e = l.filter(isEarly).length;
    return `<div class="period-tile" title="${name} (${span}): ${e} of ${l.length} sessions distracted within ${state.threshold} min">
      <span class="pt-name">${name}</span><span class="pt-val">${l.length ? Math.round((100 * e) / l.length) + "%" : "–"}</span><span class="pt-n">${e} of ${l.length}</span></div>`;
  }).join("");
}

// ---------------- render loop ----------------
function renderAll() {
  hideTip();
  renderFilterBar();
  renderTaskKey();
  renderHours();
  renderTimeline();
  renderTaskAndLocation();
  renderHeatmap();
  renderSummary();
  renderDetails();
  renderKde();
}

function initCharts() { initHours(); initTimeline(); initKdeChart(); }

async function main() {
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error(res.statusText);
    sessions = A.cleanSessions(A.parseCsv(await res.text()));
  } catch (err) {
    byId("load-status").textContent = "Could not load ../data/cleaned_data.csv. Start a local server from the repo folder (python3 -m http.server 8424) and open /assignment-4/.";
    return;
  }
  dates = [...new Set(sessions.map((s) => s.date))].sort();
  byId("load-status").hidden = true;
  byId("dashboard").hidden = false;
  initDateDropdown();
  initDetailsPanel();
  initKdeControls();
  // Charts are redrawn on every click, so the hovered element can disappear before "mouseleave" fires.
  // Hide the tooltip whenever the pointer is not over a chart mark, and on scroll.
  document.addEventListener("mousemove", (e) => { if (!tooltip.hidden && !e.target.closest(".mark, .day-bar, .cell, #kde-chart")) hideTip(); });
  addEventListener("scroll", () => { if (!tooltip.hidden) hideTip(); }, { passive: true });
  ["clear-time", "clear-time-2"].forEach((id) => byId(id).addEventListener("click", () => setState({ time: null, timePreset: "all" })));
  byId("reset-all").addEventListener("click", () => setState({
    months: new Set(), time: null, timePreset: "all", noise: new Set(A.NOISE_LEVELS),
    task: null, location: null, pinned: null,
  }));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setState({ pinned: null }); });
  initCharts();
  renderAll();
  let t;
  addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => { initCharts(); renderAll(); }, 150); });
  // Expose state for reproducible screenshots / debugging.
  window.focusTrace = { state, setState, sessions: () => sessions, renderAll };
}

main();
