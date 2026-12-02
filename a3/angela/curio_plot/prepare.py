import pandas as pd

# Same preparation as a3/angela/shared.js, so the Curio chart matches the browser version exactly.
TASKS = ["Studying", "Homework/Assignments", "Reading", "Writing", "Meeting"]

df = input_0.copy()

# keep sessions that had a distraction, and the five main task types ("Other" has only 3 sessions)
df = df[(df["Num_Distractions"] > 0) & (df["Task_Type"].isin(TASKS))].copy()

df["minutes"] = df["Time_to_First_Distraction"].astype(float)
df["bin"] = (df["minutes"] // 5 * 5).astype(int)          # 5-minute bins: 0-4, 5-9, ...

# lay the dots out in a small grid inside each bin (4 per level) so every session is visible
df = df.sort_values("minutes", kind="stable")
i = df.groupby(["Task_Type", "bin"]).cumcount()
df["x"] = df["bin"] + 0.75 + (i % 4) * 1.15
df["level"] = i // 4

df["n"] = df.groupby("Task_Type")["Task_Type"].transform("size")
df["row"] = df["Task_Type"] + " (n=" + df["n"].astype(str) + ")"
df["task_order"] = df["Task_Type"].map({t: k for k, t in enumerate(TASKS)})

cols = ["Task_Type", "row", "task_order", "minutes", "bin", "x", "level", "n",
        "Focus_Rating", "Location", "Start_Time"]
return df[cols].reset_index(drop=True)
