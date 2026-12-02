# Curio prototype (extra credit)

**Analytical question:** Which task types lose focus most often within a given time window, and were those sessions
rated lower on focus?

## Dataflow

```
Data Loading ──► Data Transformation ──► Vega-Lite: dot strip + share chart   (brush "win")
 (load.py)        (prepare.py)       └─► Vega-Lite: focus ratings             ◄── interaction edge
```

| Node | File | What it does |
|---|---|---|
| Data Loading | `load.py` | Reads `data/cleaned_data.csv` |
| Data Transformation | `prepare.py` | Keeps the 74 sessions that had a distraction in the 5 main task types, puts them in 5-minute bins, lays the dots out so each one is visible, adds n per task |
| Vega-Lite (main) | `spec_main.json` | Dot strip with an interval brush. The linked bar chart recomputes each task's % of sessions in the window (dynamic aggregation) |
| Vega-Lite (linked) | `spec_linked.json` | The same sessions placed by self-rated focus. Curio's interaction edge marks the brushed sessions (`interacted = '1'`), which turn dark |

`focustrace_task_type.json` is the whole dataflow in one file.

## How to run

1. Install Curio from git, as the assignment requires (not pip):
   ```bash
   git clone https://github.com/urban-toolkit/curio.git
   cd curio
   conda create -n curio python=3.12
   conda activate curio
   pip install -r requirements.txt
   conda install -c conda-forge nodejs=26
   python curio.py start
   ```
   The first start builds the frontend, which takes a few minutes. Then open http://localhost:8080.
2. **File → Load dataflow** and pick `focustrace_task_type.json`.
3. In the **Data Loading** node's Code tab, set `CSV_PATH` to the full path of `CS424/data/cleaned_data.csv` on your
   computer.
4. Click **Run All** (bottom of the Tools panel).
5. Drag across the dot strip. The bars on the right update, and the matching sessions light up in the focus chart.
   Double-click to clear.

If the focus chart doesn't highlight anything, the interaction edge didn't load. Draw it again from the top handle of
the main Vega-Lite node to the top handle of the focus node.

**Note:** the share chart counts whole 5-minute bins, while Curio's edge highlights by the exact brushed range.
Start and end the brush in the gaps between bins and the two always agree.

## Screenshots / video to submit

Put these in `screenshots/`:
- the whole canvas
- the brush at 10–29 min with bars and highlights showing
- a short screen recording of brushing two different windows
