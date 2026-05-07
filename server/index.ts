import cors from "cors";
import express from "express";
import {
  createTask,
  createWeek,
  deleteTask,
  deleteWeek,
  exportJson,
  exportMarkdownStub,
  getWeekDetail,
  importHistoryPlan,
  importHistoryPlanIfEmpty,
  isTaskStatus,
  listWeeks,
  moveTaskTree,
  rolloverWeek,
  TaskMoveError,
  updateTask,
  updateWeek
} from "./repository";

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(cors());
app.use(express.json());

importHistoryPlanIfEmpty();

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/weeks", (_req, res) => {
  res.json(listWeeks());
});

app.get("/api/weeks/:id", (req, res) => {
  const week = getWeekDetail(Number(req.params.id));
  if (!week) {
    res.status(404).json({ error: "Week not found" });
    return;
  }
  res.json(week);
});

app.post("/api/weeks", (req, res) => {
  const { label, title, rangeText } = req.body ?? {};
  if (!label || typeof label !== "string") {
    res.status(400).json({ error: "label is required" });
    return;
  }
  try {
    res.status(201).json(createWeek({ label, title, rangeText }));
  } catch (error) {
    res.status(409).json({ error: getErrorMessage(error) });
  }
});

app.patch("/api/weeks/:id", (req, res) => {
  try {
    const week = updateWeek(Number(req.params.id), req.body ?? {});
    if (!week) {
      res.status(404).json({ error: "Week not found" });
      return;
    }
    res.json(week);
  } catch (error) {
    res.status(409).json({ error: getErrorMessage(error) });
  }
});

app.delete("/api/weeks/:id", (req, res) => {
  if (!deleteWeek(Number(req.params.id))) {
    res.status(404).json({ error: "Week not found" });
    return;
  }
  res.status(204).end();
});

app.post("/api/weeks/:id/rollover", (req, res) => {
  const week = rolloverWeek(Number(req.params.id));
  if (!week) {
    res.status(404).json({ error: "Week not found" });
    return;
  }
  res.json(week);
});

app.post("/api/import/history-plan", (req, res) => {
  const mode = req.body?.mode === "replace" ? "replace" : "merge";
  res.json(importHistoryPlan(mode));
});

app.post("/api/tasks", (req, res) => {
  const { weekId, groupId, parentId, title, status, origin, note } = req.body ?? {};
  if (!weekId || !groupId || !title || typeof title !== "string") {
    res.status(400).json({ error: "weekId, groupId and title are required" });
    return;
  }
  res.status(201).json(createTask({ weekId, groupId, parentId, title, status, origin, note }));
});

app.patch("/api/tasks/:id", (req, res) => {
  const task = updateTask(Number(req.params.id), req.body ?? {});
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  res.json(task);
});

app.patch("/api/tasks/:id/status", (req, res) => {
  if (!isTaskStatus(req.body?.status)) {
    res.status(400).json({ error: "Invalid task status" });
    return;
  }
  const status = req.body.status;
  const task = updateTask(Number(req.params.id), { status });
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  res.json(task);
});

app.patch("/api/tasks/:id/move", (req, res) => {
  try {
    const task = moveTaskTree(Number(req.params.id), req.body ?? {});
    res.json(task);
  } catch (error) {
    if (error instanceof TaskMoveError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: getErrorMessage(error) });
  }
});

app.delete("/api/tasks/:id", (req, res) => {
  if (!deleteTask(Number(req.params.id))) {
    res.status(404).json({ error: "Task not found" });
    return;
  }
  res.status(204).end();
});

app.get("/api/export/markdown", (_req, res) => {
  res.json(exportMarkdownStub());
});

app.get("/api/export/json", (_req, res) => {
  res.json(exportJson());
});

app.listen(port, () => {
  console.log(`Recorder API listening on http://localhost:${port}`);
});

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    if (error.message.includes("UNIQUE constraint failed: weeks.label")) {
      return "Week label already exists";
    }
    return error.message;
  }
  return "Unknown error";
}
