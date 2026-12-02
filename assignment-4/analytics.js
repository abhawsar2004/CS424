// FocusTrace analytics core.
// Pure functions with no DOM access, so the same code runs in the browser
// (window.FocusAnalytics) and in Node (require) for the reproducible findings script.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FocusAnalytics = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const TASK_TYPES = ["Studying", "Assignments", "Reading", "Meeting", "Other"];
  // The form's "Homework/Assignments" and "Writing" answers are grouped as "Assignments"
  // (both are graded coursework, and Writing alone had only 10 sessions). The CSV is unchanged.
  const TASK_GROUPS = { "Homework/Assignments": "Assignments", Writing: "Assignments" };
  const LOCATIONS = ["Home", "Library", "Cafe", "Other"];
  const NOISE_LEVELS = ["Very Quiet", "Quiet", "Moderate", "Noisy"];

  // ---------- CSV ----------
  function parseCsv(text) {
    const rows = [];
    let row = [], field = "", quoted = false;
    text = text.replace(/^﻿/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    const [header, ...body] = rows.filter((r) => r.length > 1);
    return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
  }

  const toMinute = (t) => { const [h, m, s = 0] = t.split(":").map(Number); return h * 60 + m + s / 60; };

  function cleanSessions(records) {
    return records.map((r, i) => {
      const first = Number(r.Time_to_First_Distraction);
      return {
        id: i,
        date: r.Date,
        month: r.Date.slice(0, 7),
        start: toMinute(r.Start_Time),
        startLabel: r.Start_Time.slice(0, 5),
        endLabel: r.End_Time.slice(0, 5),
        task: TASK_GROUPS[r.Task_Type] || (TASK_TYPES.includes(r.Task_Type) ? r.Task_Type : "Other"),
        rawTask: r.Task_Type,
        interest: Number(r.Task_Interest),
        difficulty: Number(r.Task_Difficulty),
        firstDistraction: first,
        neverDistracted: first === 0,
        distractions: Number(r.Num_Distractions),
        focus: Number(r.Focus_Rating),
        location: r.Location,
        noise: r.Noise_Level,
        people: r.People_Present,
        sleep: Number(r.Sleep_Hours),
        sleepImputed: r.Sleep_Hours_imputed === "True",
        caffeine: r.Caffeine || "None",
        strategies: r.Focus_Strategies || "None",
        effectiveness: Number(r.Effectiveness),
        duration: Number(r.Total_Duration_Minutes),
      };
    });
  }

  // ---------- small stats ----------
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  function quantile(sorted, p) {
    if (!sorted.length) return NaN;
    const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  const median = (xs) => quantile([...xs].sort((a, b) => a - b), 0.5);

  // Deterministic PRNG so the interface and the findings script give identical numbers.
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Median and interquartile range (25th–75th percentile, linear interpolation).
  // Used everywhere in the interface: focus is an ordinal 1–10 rating and distraction counts are skewed,
  // so the median and the spread of the middle half describe a typical session better than the mean.
  function summary(xs) {
    const sorted = [...xs].sort((a, b) => a - b);
    return { n: sorted.length, median: quantile(sorted, 0.5), q1: quantile(sorted, 0.25), q3: quantile(sorted, 0.75), min: sorted[0], max: sorted[sorted.length - 1] };
  }

  // Percentile bootstrap CI for the mean.
  function bootstrapMeanCI(xs, { resamples = 2000, level = 0.95, seed = 424 } = {}) {
    if (xs.length < 2) return { mean: xs.length ? xs[0] : NaN, lo: NaN, hi: NaN, n: xs.length };
    const rand = mulberry32(seed), n = xs.length, means = new Float64Array(resamples);
    for (let b = 0; b < resamples; b++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += xs[Math.floor(rand() * n)];
      means[b] = sum / n;
    }
    means.sort();
    const a = (1 - level) / 2;
    return { mean: mean(xs), lo: quantile(means, a), hi: quantile(means, 1 - a), n };
  }

  // ---------- kernel density over the time of day ----------
  const DAY = 24 * 60;
  const SQRT2PI = Math.sqrt(2 * Math.PI);

  // Gaussian kernel density of start times (minutes after midnight), in sessions per minute per session.
  // The day is circular, so each kernel also wraps across midnight (11:30 PM sits next to 12:30 AM).
  function circularKde(times, bandwidth, grid) {
    return grid.map((t) => {
      let sum = 0;
      for (const x of times) for (const k of [-1, 0, 1]) { const z = (t - x + k * DAY) / bandwidth; sum += Math.exp(-0.5 * z * z); }
      return times.length ? sum / (times.length * bandwidth * SQRT2PI) : 0;
    });
  }

  // Silverman's rule of thumb: 0.9 · min(SD, IQR / 1.34) · n^(−1/5). A starting point, not an answer:
  // it assumes one roughly normal peak, and our start times have several.
  function silvermanBandwidth(times) {
    if (times.length < 2) return 60;
    const sorted = [...times].sort((a, b) => a - b);
    const sd = Math.sqrt(mean(sorted.map((x) => (x - mean(sorted)) ** 2)));
    const iqr = quantile(sorted, 0.75) - quantile(sorted, 0.25);
    return 0.9 * Math.min(sd, iqr / 1.34 || sd) * Math.pow(sorted.length, -0.2);
  }

  // Smoothed share of sessions with an "event" (e.g. distracted early) at each time of day:
  // a kernel-weighted average, Σ w·event / Σ w. Also returns how many sessions start per hour nearby,
  // so the interface can grey out stretches of the day with too little data.
  function smoothedShare(sessions, isEvent, bandwidth, grid) {
    const all = sessions.map((s) => s.start), hits = sessions.filter(isEvent).map((s) => s.start);
    const dAll = circularKde(all, bandwidth, grid), dHit = circularKde(hits, bandwidth, grid);
    return grid.map((t, i) => {
      const perHour = dAll[i] * all.length * 60;
      return { t, perHour, share: perHour > 0 ? (dHit[i] * hits.length * 60) / perHour : NaN };
    });
  }

  return {
    TASK_TYPES, LOCATIONS, NOISE_LEVELS,
    parseCsv, cleanSessions, mean, median, quantile, summary, bootstrapMeanCI, mulberry32,
    circularKde, silvermanBandwidth, smoothedShare,
  };
});
