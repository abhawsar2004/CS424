# FocusTrace · Assignment 4

**FocusTrace** is a linked visual analytics dashboard for exploring our **80 self-recorded focus sessions** (September 21 – October 10, 2026). It brings together the two Assignment 3 prototypes-first distraction by task type and focus/distractions by location across the day, and adds date/month filtering, a task type × location heatmap, coordinated hover and details  on demand, median and interquartile range (IQR) summaries per hour rates, and (for extra credit) an interactive circular kernel density estimate *KDE) of when focus slips

![Full dashboard](screenshots/overview.png)

## How to run it & Reproduce Results

### Run the Dashboard Locally

You only need **Python 3** and a web browser. D3 v7.9 is already in `vendor/`, so no external installations or internet connection are required:

```bash
git clone https://github.com/abhawsar2004/CS424.git
cd CS424
python3 -m http.server 8424
```
Open **http://localhost:8424/assignment-4/**. Start the server from the repository root(CS424), not from `assignment-4/`, because the page loads `../data/cleaned_data.csv`. Opening `index.html` directly via file:// will fail due to browser restrictions on local CSV fetches.

### Reproduce the Findings
Requires Node.js 18+ (no external packages):

```bash
node assignment-4/analysis/findings.js
```

| File | Purpose |
| --- | --- |
| `index.html`, `styles.css` | Layout, controls, and styling |
| `dashboard.js` | All D3 views, coordinated filtering/brushing/hover, and the session details drawer |
| `analytics.js` | CSV parsing, medians and IQRs, seeded helpers, and  circular KDE with Silverman's rule (shared by the dashboard and the findings.js so both numbers match. |
| `analysis/findings.js` | Prints every numerical and statistic for Task 2 and Extra Cerdit |
| `task2_analysis.py` | Initial noise-level analysis reference in Finding 5 |
| `vendor/d3.min.js` | D3 v7.9.2 (ISC license) |
| `screenshots/` | Evidence screenshots embedded below |
| `../data/cleaned_data.csv` | Cleaned 80-session dataset from Assignment 2 (left unchanged by the app) |

(Implemented as a stand alone static web application rather than Curio.)
---

## Task 1 · Final Visual Analytics Interface

### Views

| View | Question it supports | What's on screen |
| --- | --- | --- |
| **Sessions by Time of Day** | When do sessions start, and how does task mix vary by hour? | Hourly bars stacked by task time with a single line key (Studying · Assignments · Reading · Meeting · Other) showing counts. Clicking a task filtersl dragging across bars sets  time of day window.   |
| **Time of Day vs. Minutes to First Distraction** | Does start time relate to how quickly focus is first broken? | One mark per session at its start time. Sessions with no distraction sit in a separate "no distr." band at the top instead of    0 minutes. Dragging across the chart to set a time-of-day window. |
| **Distraction by Task Type** *(new)* | Do tasks differ in interruption timing, counts, rates or focus? or | One row per task with a session dot per record, an IQR bar (25th–75th percentile),a median tick, and n. Clicking a row to filters by task. |
| **Distraction by Location** | Does location affect focus or distractions?| Same beeswarm +media/IQR strip plot layout, with one per row location. Clicking a row filters by location |
| **Task Type × Location** *(new)* | Is a location difference really a task difference? | Heatmap of the **median** of the selected measur with n in every cell and a color key. Cells with n < 3 sessions keep n but stay uncolored ("too few"), so one session cannot set the darkest color. Hover shows the IQR and range; clicking filters by both task and location. |
| **Current Selection** | How does this active subset compare with all sessions? | Noise filter chips (with counts), card for **Focus, Min to 1st Distraction, Distractions, and Distractions/hr** (each with IQR and all-sessions median), and removable active filter chips. |
| **Session Details** *(details on demand)* | What happened in an individual session? | Slide-over panel at bottom-right when clicking any mark. Shows focus, distractions, time to first distraction, and effectiveness, plus noise, people, interest/difficulty, sleep (flagged when imputed during cleaning), caffeine, strategies, and early-distraction status under the density panel's cutoff. **‹ Prev / Next › (or arrow keys)** step through current selection sessions in time order; **Esc or ✕ closes it**. |
| **When in the Day Does Focus Slip?** *(extra credit)* | Are sessions started at some times of day more likely to be interrupted early? | Share of sessions distracted within a cutoff, smoothed across the day with a circular KDE. Two sliders set cutoff and smoothing; a data strip shows local session support (< 0.75 sessions/hr shaded as "too few sessions"), a rug shows every session, and four raw-count tiles underneath allow direct checking. |

![Cafe selected, one session pinned: every view updates](screenshots/linked_selection.png)

### Controls & Task Grouping

The top bar holds only the date filter, every other control sits next to the views it affects.

![Dates dropdown with Sep and Oct 2026 selected](screenshots/controls_dates.png)

- **Dates (top bar).** Dropdown defaulting to **All dates**, letting you select months from 2026 through 2046, grouped by year (with a year checkbox to toggle all 12 months). Populated months show counts: empty months are disabled (greyed out). and a pill shows the active session count.
- **Time of day (on the two time charts).** Dragging across the *Sessions by Time of Day* snaps to whole hours; dragging across the timeline snaps to 15 minute). The active window appears as a clear button (e.g., "9:00 AM–12:00 PM · Show all hours").
- **Noise (in the Current Selection card).** Toggle any combination of the four noise levels, Each displaying its sessions count.
- **Compare by (above the task and location views).** Switches the task, location, and heatmap views between *minutes to first distraction*, *number of distractions*, *distractions per hour*, and *focus rating*.
- **Early cutoff and smoothing (in the density panel).** Two slider (plus Silverman suggestion)s; see the Extra Credit Section.

**Task grouping.** When loading ../data/cleaned_data.csv in analytics.js (without modifying the CSV), Homework/Assignments (14) and Writing (10) are grouped into Assignments (24) because both are graded coursework and Writing alone was small. Charts show five categories (Studying, Assignments, Reading, Meeting, Other), while Session Details still displays the original sub-label (e.g., "Assignments (Writing)".

### How Requirements and Evaluation Feedback Are Addressed

1. **Multiple complementary views.** Time (date and time of day), task type, location, the task × location, and the time-of-day density each address distinct part of our questions.
2. **Coordinated interaction.** All views share one filter state (screenshot below:). Each view leaves its own filter out of its visible categories/range, and it dims excluded sessions, so context stays visible. Hovering outlines the same session across the timeline, both strip plots, and the density panel's rug.
3. **Meaningful interactions.** Supports multi-facet filtering (dates/months, time window, noise, task, location), brushing (hourly bars, timeline, density panel), comparison (KPIs against all sessions, or across months/windows), metric switching, and details on demand (tooltips and session details drawer).
4. **New functionality since Assignment 3.** Adds task strip plots, the task × location heatmap, date/month filtering, distractions-per-hour normalization, automatic medians and IQRs, linked hover, the session details drawer, and interactive circular KDE smoothing.e.
5. **Integrated interface.** Single layout with a minimal date-only sticky top bar, one task key, and consistent task colors paired with distinct shapes so color is never the only cue
6.  **Refinements from Assignment 3 & early A4 (Before → After):**
  - Computed medians/IQRs & per-hour normalization (from Angela's A3 study, where raw dot comparisons scored 2/20 vs. 12/20   with normalized comparison):
    - **Before:** unaggregated points or raw counts without spread or rate normalization.
    - **After:** strip plots and selection cards show medians and IQRs (Q1–Q3), and **Distractions per hour** accounts for   differences in session duration.

---

## Task 2 · What we found

Unless noted otherwise, start from **Reset all** (all dates, all day, all noise levels). All figures comes from `node assignment-4/analysis/findings.js`.

**Why medians and IDRs.** We report **median** (Q1–Q3) to match the interface. Focus (1–10) is ordinal, and distraction counts and durations are right-skewed (where a single long or high-distraction session pulls the mean). With small subgroups, we treat differences as notable primarily when medians shift and IQRs have limited overlap.

### Finding 1 · Meetings have the fewest distractions, but only because they're short

**Question.** Do some kinds of tasks get interrupted sooner or more often than others? (Domain Question 2; Angela's A3 study)

**Process.** In *Distraction by Task Type* we switched **Compare by** to *Number of distractions*, then *Distractions per hour*, then *Minutes to first distraction*, and comparing the median ticks and session lengths in Session Details.

| Task | n | Distractions per session | Distractions per hour | Session length (min) | Min to 1st distraction | 1st within 5 min |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Studying | 34 | 10.5 (3–18) | 6.2 (2.1–10.9) | 110 (71–166) | 7 (5–13) | 11 of 33 |
| Assignments | 24 | 11.5 (5.8–17.5) | 8.6 (4.4–12.2) | 115 (64–136) | 6 (4–11) | 9 of 23 |
| Reading | 10 | 9 (4.3–14.3) | 8.6 (4.8–10.2) | 65 (60–84) | 7.5 (5.3–14.8) | 3 of 10 |
| Meeting | 9 | **3 (2–6)** | 5.5 (2–7.2) | **55 (30–60)** | 6 (5–12) | 3 of 8 |
| Other | 3 | 14 (9.5–17.5) | 9.3 (5.5–11) | 100 (95–140) | 5 (4–20) | 2 of 3 |

| Distractions per session | Distractions per hour |
| --- | --- |
| ![](screenshots/f1_task_count.png) | ![](screenshots/f1_task_rate.png) |

**Finding.** By raw count, meetings had a median of 3 distractions (IQR 2–6, below all other tasks' medians of 9–14). Per hour, that gap largely disappears: meetings had 5.5 distractions/hr vs. 6.2 for Studying, with overlapping per-hour IQRs across tasks. Meetings look less distracting largely because they are short (55 min median vs. 110–115 min for Studying and Assignments). Time to first distraction is also similar across tasks (5–7.5 min medians).By count, meetings stand out. A typical meeting had 3 distractions, compared with 9–14 for every other task, and the meetings' IQR (2–6) sits below all of the others. Per hour, that gap mostly goes away. Meetings have a median of 5.5 per hour, close to Studying's 6.2, and the per-hour IQRs of all tasks overlap. Meetings only *look* less distracting because they're short: a typical meeting lasted 55 minutes, against about 110 for studying or assignments. How soon the first distraction comes is also similar across tasks, with medians of 5–7.5 minutes. Assignments and Reading have the highest per-hour medians (8.6), but their IQRs overlap Studying's.

**Interpretation and limitations.** Session length strongly affects raw counts, so distraction comparisons in this dataset should inspect per-hour rates. Grouping Homework/Assignments and Writing as Assignments may hide differences between them, distraction counts are self-reported, and meeting dynamics may shape what counts as or is noticed as a distractionTask type alone doesn't seem to set how quickly or how often people get distracted, but session length strongly affects raw counts. Any comparison of distraction counts in this dataset should be per hour. Grouping Homework and Writing as Assignments hides any difference between those two. Distraction counts are self-reported estimates. Meetings also involve other people, which could change both what counts as a distraction and whether people notice one.

### Finding 2 · The Library has the highest focus, but people also chose more interesting tasks there

**Question.** How do focus and distractions change by location? (Domain Question 3).

**Process.** We set **Compare by** to Focus rating on Distraction by Location, checked the Task Type × Location heatmap to compare Home and Library on the same task, and clicked Library to inspect its selection card, tasks, interest levels, and noise breakdown.

| Location | n | Focus | Distractions per session | Distractions per hour | Task interest | Noise (VQ / Q / M / N) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 34 | 6 (5–7) | 10 (3–17.8) | 6 (3.4–10.2) | 6 (4–7) | 9 / 14 / 11 / 0 |
| Library | 17 | **7 (7–8)** | 11 (3–19) | 7.9 (3–11.1) | **7 (7–8)** | 9 / 7 / 1 / 0 |
| Cafe | 7 | 6 (5–6.5) | 12 (9.5–19.5) | 9.2 (8.5–11.4) | 6 (5–7) | 0 / 0 / 5 / 2 |
| Other | 22 | 7 (5–8.8) | 8.5 (3–14.5) | 6.8 (2.3–13.9) | 6 (6–7) | 2 / 15 / 4 / 1 |

| Focus by location | Task × location (median focus) |
| --- | --- |
| ![](screenshots/f2_location_focus.png) | ![](screenshots/f2_heatmap_focus.png) |

**Finding.** Library sessions had a median focus of 7 (IQR 7–8; only 2 of 17 rated ≤ 5, vs. 11 of 34 at Home, median 6, IQR 5–7). Within-task heatmap comparisons also favor Library over Home for Studying (7 vs. 6.5), Assignments (7 vs. 5), and Reading (8 vs. 5.5). Library sessions did not have fewer distractions (11 vs. 10 per session), but they had higher task interest (7 vs. 6) and low noise (16 of 17 Very Quiet or Quiet)..

**Interpretation and limitations.** Higher focus without fewer distractions could reflect faster recovery after interruptions or interest shaping perceived focus. Reading cells have only 3–4 sessions each, and self-selection into locations may pair the library with more engaging tasks.

### Finding 3 · In October, studying sessions got distracted much sooner

**Question.** Did focus or distractions change over the collection period? (Enabled by the new date filter)

**Process.** In  **Dates** we selected **Sep 2026**,(n=56) and then **Oct 2026** (n=24), comparing the *Current* selection and *Sessions by Time of Day* .Because task mix differed (all 9 meetings were in September), we repeated the comparison with **Studying** .

| Month | Filter | n | Focus | Distractions per session | Min to 1st distraction | 1st within 10 min |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Sep | All tasks | 56 | 7 (5–8) | 7 (3–16.3) | 7 (5–15) | 34 of 54 |
| Oct | All tasks | 24 | 7 (5.8–8) | 12.5 (8.5–22.3) | 6 (5–8.5) | 18 of 23 |
| Sep | Studying | 23 | 7 (5–8) | 4 (3–17) | 9 (5–18.8) | 12 of 22 |
| Oct | Studying | 11 | 7 (6–7.5) | **13 (9–26.5)** | **6 (5–7)** | **11 of 11** |

| Studying · September | Studying · October |
| --- | --- |
| ![](screenshots/f3_studying_sep.png) | ![](screenshots/f3_studying_oct.png) |

**Finding.** Across all tasks, October had higher distraction counts (12.5 vs. 7), partly because September contained all 9 short meetings. Within Studying, every October study session (11 of 11) had its first distraction within 10 minutes (IQR 5–7 min vs. 12 of 22 in September, where several sessions lasted 20–45 minutes before a first distraction), and median distractions jumped from 4 to 13. Median Studying focus stayed at 7 in both months.

**Interpretation and limitations.** While consistent with heavier coursework later in the term, October Studying has n = 11, the CSV has no participant ID to link individuals over time, and sleep imputation differed across months (15 imputed in September vs. 2 in October).

### Finding 4 · Evening sessions rarely make it past 10 minutes *(extra credit example)*

**Question.** Are sessions started at some times of day more likely to be interrupted early? ( Combines time-of-day and   first distraction questions).

**Process.** In *When in the Day Does Focus Slip?* we held the cutoff at **10 min** varied smoothing from **20 min to 2 h**, tested **5 min** and **15 min** cutoffs, checked raw-count tiles under the chart, and filtered to **Studying**.

![Density panel at 1 h smoothing, 10 min cutoff](screenshots/f4_kde_60.png)

| Started | Within 5 min | Within 10 min | Within 15 min |
| --- | ---: | ---: | ---: |
| Morning (5 AM–12 PM) | 8 of 26 (31%) | 14 of 26 (54%) | 20 of 26 (77%) |
| Afternoon (12–5 PM) | 10 of 25 (40%) | 15 of 25 (60%) | 18 of 25 (72%) |
| Evening (5–9 PM) | 5 of 13 (38%) | **10 of 13 (77%)** | 10 of 13 (77%) |
| Night (9 PM–5 AM) | 5 of 16 (31%) | **13 of 16 (81%)** | 15 of 16 (94%) |

Smoothed share distracted within 10 minutes:

| Smoothing | 9 AM | Noon | 3 PM | 7 PM | 10 PM |
| --- | ---: | ---: | ---: | ---: | ---: |
| 20 min | 58% | **7%** | 79% | 99% | 86% |
| 1 h | 61% | 37% | 69% | 80% | 79% |
| 2 h | 55% | 52% | 65% | 76% | 79% |

| 20 min smoothing: a "noon dip" from 5 sessions | 2 h smoothing: just the trend |
| --- | --- |
| ![](screenshots/f4_kde_20.png) | ![](screenshots/f4_kde_120.png) |

**Finding.** Sessions started in the evening (77%) or night (81%) were more likely to be distracted within 10 minutes than morning (54%) or afternoon (60%) sessions. At 1h–2h smoothing, the curve rises from ~55–60% in the morning to ~76–80% in the evening, and holds within Studying (11 of 13 evening/night vs. 12 of 21 daytime). At a 5-minute cutoff, shares are flatter (31–40%), showing that evening sessions aren't interrupted instantly, but rarely last past 10 minutes (10 of 14 sessions reaching ≥ 20 min started before 5 PM). At 20-minute smoothing, a sharp "noon dip" (7%) comes from only 5 sessions around 11:30 AM–1:00 PM (4 holding past 10 minutes), which smooths out at wider bandwidths near Silverman's suggestion (~2 h).


**Interpretation and limitations.** Later sessions may involve greater fatigue or lower task commitment, neither of which was measured. Evening (n = 13) and night (n = 16) groups are small, night mixes late-evening and early-morning hours, and regions below 0.75 sessions/hr (~1:30–5:30 AM) are shaded as "too few sessions"..

### Finding 5 · Quieter sessions had higher focus *(from Amithi's first A4 version)*

**Question.** Do quieter sessions have fewer distractions and higher focus? (Dmain Question 1)

**Process.** We toggled individual **Noise** chip in *Current Selection* checked early distractions on the timeline, and compared metrics from findings.js alongside task2_analysis.py.

| Noise level | Sessions | Focus | Distractions per session | 1st distraction ≤ 10 min |
| --- | ---: | ---: | ---: | ---: |
| Very Quiet | 20 | 7 (6–8) | 12.5 (3–19) | 13 of 18 |
| Quiet | 36 | 7 (6–8) | 7.5 (3–15.3) | 21 of 35 |
| Moderate | 21 | 6 (5–7) | 10 (5–18) | 15 of 21 |
| Noisy | 3 | 4 (4–4.5) | 13 (11.5–15.5) | 3 of 3 |

**Finding.** Very Quiet and Quiet sessions both had a median focus of 7 (IQR 6–8), above Moderate (6) and the three Noisy sessions (4). Quiet sessions had the lowest median distractions (7.5) and lowest share of distractions within 10 minutes (60%, 21 of 35).

**Interpretation and limitations.** All three Noisy sessions occurred at a Cafe or Other location, confounding noise with location, and n = 3 is too small for firm conclusions on Noisy sessions alone..

### A question we couldn't answer

**Does the same person focus better after more sleep?** The dataset has no participant ID to connect one person's sessions, and 17 of the 80 sleep values were filled in during cleaning, leaving insufficient evidence to test within-person sleep effects.

---

## Extra credit · Interactive density estimation of when focus slips

**What it is.** *When in the Day Does Focus Slip?* estimates, every 5 minutes across the day, the share of nearby sessions distracted within a cutoff using a circular Gaussian kernel smoother: each session adds a Gaussian bump weighted by proximity, with ±24h wrap-around so 11:30 PM and 12:30 AM are neighbors, computing Σ (bump × distracted early) / Σ bump .

![Density panel: 10 min cutoff, 1 h smoothing](screenshots/f4_kde_60.png)

**How it connects to our questions.** Models early-distraction risk continuously across the 24-hour cycle (instead of single sessions or fixed time blocks) and updates under every active date, noise, task, and location filter

**Why it's more than another chart.** Users interactively adjust two analytical parameters—kernel bandwidth and the "early" distraction cutoff—to test sensitivity, backed by low-support masking and raw-count checks.

**Controls & built in checks.**
- **Smoothing (bandwidth), 15 min to 3 h.** Sets bump width from fine local fluctuations to broad trend.
- **"Use suggestion" for Silverman's rule of thumb:** Computes 0.9 · min(SD, IQR/1.34) · n^(−1/5) on the filtered set as a starting guide (noting multi-peaked start times). 
- **Early cutoff, 3–20 min.** Sets what counts as distracted early.
- **Reliability and linking:** A thin data strip shows local session rate and shades/fades regions below 0.75 sessions/hr ("too few sessions"); hover shows share and density; a rug shows each session (red = early, violet = not) with linked hover/click; four period tiles show raw proportions; and dragging sets a shared time window.
  
**Analytical example.** [Finding 4](#finding-4--evening-sessions-rarely-make-it-past-10-minutes-extra-credit-example). Changing the bandwidth separated a real pattern (the evening rise, present from 1 to 2 hours of smoothing) from an artifact (the noon dip, present only at narrow smoothing, from 5 sessions). Changing the cutoff showed that the evening effect is about lasting past 10 minutes, not about instant distraction.

**Code & reproducibility:** Implemented in analytics.js (circularKde, silvermanBandwidth, smoothedShare) and dashboard.js (initKdeChart, renderKde), and reproduced via node assignment-4/analysis/findings.js.y.

**Limitations:** Small sample sizes (80 total; 29 from 5 PM–5 AM); no single ground-truth bandwidth; most first distractions cluster between 3 and 8 minutes (46 of 74), making cutoffs in that range sensitive; 6 undistracted sessions count as not early; and estimates describe observed logs rather than predicting future sessions.


## Task 3 · How the design changed

1. **Assignment 2 (static Vega-Lite).** Separate charts for location, time of day, and noise ([`vis/`](../vis/)). Each answered one question, but you couldn't connect a pattern in one to a subset in another.
2. **Assignment 3 (two interactive prototypes plus a study).**
   - *Angela, first distraction by task type.* With the static dot chart, participants scored **2/20** because they compared raw dot heights. With a brush plus a percentage bar chart that normalized each task for them, they scored **12/20**. **Lesson: compute the comparison for people.** In A4, every strip plot marks the median and the middle half of sessions, with n, and we added the per-hour measure.
   - *Amithi, focus by location across the day.* Picking a time range helped with the longer-range question (3/10 → 5/10), and participants wanted exact cutoffs. **Lesson: make time windows precise and easy to set.**
3. **A4 version 1** (Amithi, [commit `1395f08`](https://github.com/abhawsar2004/CS424/commit/1395f08)). A timeline with two typed time ranges (**Set A / Set B**) and two side-by-side location charts, filtered by noise. When we tested it, the Set A / Set B toggle was confusing. You had to choose a set *before* dragging, and dragging with the other set active looked like nothing happened. Task type, one of our four questions, wasn't in the interface at all, and there was no way to look at specific dates.
4. **A4 final (this version).**
   - The A/B toggle became **one brushable time window** that snaps to whole hours (or 15 minutes on the timeline). You compare two windows by dragging one, then the other, and the selection card shows the numbers against all sessions. A first try also had preset buttons (Morning, Afternoon, Evening, Night) in the top bar, but we removed them to keep the top bar uncluttered.
   - We added **date filtering**. A first try (month chips, From/To day pickers, and a sessions-per-day bar chart) cluttered the top bar, and the per-day bars were hard to read. We replaced it with **one month/year multi-select dropdown and a session count**, and swapped the per-day chart for **sessions by time of day**, stacked by task type, which supports our time-of-day question directly.
   - We **decluttered the top bar** down to the date filter. Time of day is set by dragging on the time charts. Noise moved into the Current Selection card, the measure switch sits above the views it changes.
   - We **grouped Homework/Assignments and Writing as Assignments** (five task types), with the task key on one line.
   - We added **task type** as a strip plot and a **task × location heatmap**, so a location effect can be checked within one task (Finding 2).
   - **One color per task type** now runs through every view, with a fixed palette whose colorblind separation we checked with a validator script. Each task also has its own shape, because five colors on a scatter plot can't all be told apart with color alone.
   - We **replaced k-means clustering with density estimation** for the extra credit. Our first extra-credit panel grouped sessions into "profiles" with k-means, plus a PCA projection and a silhouette chart. It was hard to read, the groups were weak (silhouette about 0.2), and it answered a question we hadn't asked. The density panel answers our time-of-day question directly, has only two sliders, and shows its own reliability.
   - We **switched from means to medians and IQRs**. An earlier version drew the mean with a 95% bootstrap interval. Since focus is an ordinal rating and distraction counts are skewed, the median and the middle half of sessions describe a typical session better. In the heatmap, a single 35-minute session had made one cell the darkest, so cells with fewer than 3 sessions are now left uncolored.
   - Never-distracted sessions moved to their own band at the top of the timeline instead of sitting at "0 minutes", which reads as *instantly* distracted.

## Task 4 · Technical challenges

- **Cross-filtering without losing context.** Each view leaves its own filter out of its data and dims what that filter excludes. For example, the task chart still shows every task while you've filtered to Reading. Applying every filter to every view made the clicked row empty out everything else, so you couldn't click your way back.
- **Two brushes, one time window.** The same time window can be set from the hour bars or from the timeline, and cleared from either chart or from the Current Selection card. So each brush only *captures* a drag. When the drag ends, the brush clears itself and both charts redraw the window from the shared state as shaded rectangles, which keeps the two charts and the filter chips in sync. The filter code still supports windows that wrap past midnight. *(This follows the midnight-splitting approach from Amithi's version 1.)*
- **Dot strips with stacked values.** Focus ratings are whole numbers, so many sessions share a value. A greedy beeswarm places each dot at the nearest open vertical offset, and each row grows to fit its tallest stack.
- **The same numbers in the browser and in the report.** All statistics (median and IQR, the circular kernel density, Silverman's rule) live in `analytics.js`, which works as a browser script and as a Node module. It uses a seeded random number generator, so the interface and `findings.js` give exactly the same results.
- **A kernel that wraps around midnight.** A plain Gaussian KDE would treat 11:45 PM and 12:15 AM as 24 hours apart and pull the line down at both edges of the chart. Each kernel is summed at its start time and at ±24 hours, so the density is continuous across midnight.
- **Showing when the line can't be trusted.** A smoothed share is a ratio, and where almost no sessions start, a single session can push it to 0% or 100%. The panel computes the number of sessions per hour nearby alongside the share, then fades the line and shades the background wherever that number is below 0.75.
- **Zero means "never distracted".** The form uses 0 minutes to mean *no distraction*. These sessions are left out of the first-distraction measure, drawn in their own band on the timeline, and counted as "not early" in the density panel.

## Individual contributions

- **Angela George.** Rebuilt the dashboard into the final linked version: the task type view, task × location heatmap, date, month, and time-of-day filters, linked hover and details on demand, the per-hour measure and median/IQR summaries, the density-estimation panel (`analytics.js`), Findings 1–4, `analysis/findings.js`, and this README.
- **Amithi Bhawsar.** Built A4 version 1 (timeline, location comparison, time-range controls, noise filter, midnight handling), Finding 5, and `task2_analysis.py`.
- **Mariam.** Cleaned up, streamlined, formatted assignment-4/README.md for final submission. Doubled checked the final dashboards from the feedback we got from assignment 3 by testing it with few concerns people had mentioned and making sure the final dashboard resolved them all. 
