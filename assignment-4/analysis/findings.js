// Reproduces every number in the Task 2 and extra-credit sections of the README.
// Uses the same analytics.js as the dashboard, so the numbers match what the interface shows.
// Run from the repo folder:  node assignment-4/analysis/findings.js
"use strict";
const fs = require("fs");
const path = require("path");
const A = require("../analytics.js");

const csv = fs.readFileSync(path.join(__dirname, "..", "..", "data", "cleaned_data.csv"), "utf8");
const S = A.cleanSessions(A.parseCsv(csv));
const f1 = (x) => (Number.isNaN(x) ? "–" : x.toFixed(1));
const rate = (s) => (s.distractions / s.duration) * 60;
// Median (25th–75th percentile), the same statistic the interface draws.
const fm = (x) => (Number.isNaN(x) || x === undefined ? "–" : String(+x.toFixed(1)));
const ci = (list, get) => {
  const s = A.summary(list.map(get));
  return s.n ? `${fm(s.median)} (${fm(s.q1)}–${fm(s.q3)})` : "–";
};
const distracted = (list) => list.filter((s) => !s.neverDistracted);
const header = (t) => console.log(`\n=== ${t} ===`);

header("Finding 1 - Distraction by task type (all dates, all day, all noise levels)");
console.log("All values: median (25th–75th percentile)");
console.log("Task | n | distractions/session | distractions/hour | session min | min to 1st | first within 5 min");
for (const t of A.TASK_TYPES) {
  const l = S.filter((s) => s.task === t), d = distracted(l);
  console.log([t, l.length, ci(l, (s) => s.distractions), ci(l, rate), ci(l, (s) => s.duration),
    ci(d, (s) => s.firstDistraction), `${d.filter((s) => s.firstDistraction <= 5).length}/${d.length}`].join(" | "));
}

header("Finding 2 - Focus by location, and the task/interest mix behind it");
console.log("Location | n | focus | distractions/session | distractions/hour | task interest | noise (VQ/Q/M/N)");
for (const L of A.LOCATIONS) {
  const l = S.filter((s) => s.location === L);
  console.log([L, l.length, ci(l, (s) => s.focus), ci(l, (s) => s.distractions), ci(l, rate), ci(l, (s) => s.interest),
    A.NOISE_LEVELS.map((n) => l.filter((s) => s.noise === n).length).join("/")].join(" | "));
}
console.log("Heatmap cells (Focus measure, median): Home vs Library for the same task");
for (const t of ["Studying", "Assignments", "Reading"]) {
  const row = ["Home", "Library"].map((L) => { const l = S.filter((s) => s.task === t && s.location === L); return `${L} ${ci(l, (s) => s.focus)} (n=${l.length})`; });
  console.log(`  ${t}: ${row.join(", ")}`);
}

header("Finding 3 - September vs October (Dates dropdown)");
console.log("Month | filter | n | focus | distractions/session | min to 1st | first within 10 min");
for (const [label, keep] of [["all tasks", () => true], ["Studying only", (s) => s.task === "Studying"]]) {
  for (const m of ["2026-09", "2026-10"]) {
    const l = S.filter((s) => s.month === m && keep(s)), d = distracted(l);
    console.log([m, label, l.length, ci(l, (s) => s.focus), ci(l, (s) => s.distractions), ci(d, (s) => s.firstDistraction), `${d.filter((s) => s.firstDistraction <= 10).length}/${d.length}`].join(" | "));
  }
}
for (const m of ["2026-09", "2026-10"]) {
  const l = S.filter((s) => s.month === m);
  console.log(`${m} task mix: ${A.TASK_TYPES.map((t) => `${t} ${l.filter((s) => s.task === t).length}`).join(", ")}`);
}

header("Finding 4 / Extra credit - share distracted early by time of day (density panel)");
const early = (th) => (s) => !s.neverDistracted && s.firstDistraction <= th;
const PERIODS = [["Morning 5 AM-12 PM", 300, 720], ["Afternoon 12-5 PM", 720, 1020], ["Evening 5-9 PM", 1020, 1260], ["Night 9 PM-5 AM", 1260, 300]];
const inP = (s, a, b) => (a < b ? s.start >= a && s.start < b : s.start >= a || s.start < b);
console.log(`Silverman rule-of-thumb bandwidth: ${f1(A.silvermanBandwidth(S.map((s) => s.start)))} min`);
console.log("Raw counts (no smoothing): sessions distracted within the cutoff / sessions started in the period");
for (const th of [5, 10, 15]) {
  console.log(`  within ${th} min: ` + PERIODS.map(([n, a, b]) => {
    const l = S.filter((s) => inP(s, a, b)), e = l.filter(early(th)).length;
    return `${n} ${e}/${l.length} (${Math.round((100 * e) / l.length)}%)`;
  }).join(" | "));
}
const times = [8, 9, 10, 12, 15, 18, 19, 21, 22];
console.log("Smoothed share distracted within 10 min, at each hour (sessions per hour nearby in brackets):");
for (const bw of [20, 60, 120]) {
  const r = A.smoothedShare(S, early(10), bw, times.map((h) => h * 60));
  console.log(`  bandwidth ${bw} min: ` + r.map((d) => `${d.t / 60}:00 ${Math.round(d.share * 100)}% [${f1(d.perHour)}]`).join(", "));
}
for (const th of [5, 15]) {
  const r = A.smoothedShare(S, early(th), 60, times.map((h) => h * 60));
  console.log(`  cutoff ${th} min, bandwidth 60: ` + r.map((d) => `${d.t / 60}:00 ${Math.round(d.share * 100)}%`).join(", "));
}
const noon = S.filter((s) => s.start >= 690 && s.start < 780);
console.log(`Sessions starting 11:30 AM-1 PM: ${noon.length}; distracted within 10 min: ${noon.filter(early(10)).length}`);
console.log("Studying only, within 10 min:");
for (const [n, keep] of [["day (5 AM-5 PM)", (s) => s.start >= 300 && s.start < 1020], ["evening + night (5 PM-5 AM)", (s) => !(s.start >= 300 && s.start < 1020)]]) {
  const l = S.filter((s) => s.task === "Studying" && keep(s));
  console.log(`  ${n}: ${l.filter(early(10)).length}/${l.length}`);
}
const held = (a, b) => S.filter((s) => inP(s, a, b) && !s.neverDistracted && s.firstDistraction >= 20).length;
console.log(`Sessions whose first distraction came after 20+ min: day (5 AM-5 PM) ${held(300, 1020)}, evening + night ${held(1020, 300)}`);

header("Finding 5 - Noise level (toggle one Noise chip at a time)");
console.log("Noise | n | focus | distractions/session | min to 1st | first within 10 min");
for (const n of A.NOISE_LEVELS) {
  const l = S.filter((s) => s.noise === n), d = distracted(l);
  console.log([n, l.length, ci(l, (s) => s.focus), ci(l, (s) => s.distractions), ci(d, (s) => s.firstDistraction), `${d.filter((s) => s.firstDistraction <= 10).length}/${d.length}`].join(" | "));
}
