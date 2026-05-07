import fs from "node:fs";
import type Database from "better-sqlite3";
import { getDb, historyPlanPath } from "./db";
import { parseHistoryPlan } from "./parser";
import type {
  ParsedGroup,
  ParsedTask,
  ParsedWeek,
  ScheduleTime,
  Task,
  TaskGroup,
  TaskLink,
  TaskMoveInput,
  TaskOrigin,
  TaskStatus,
  Week,
  WeekDetail
} from "./types";

const BASE_GROUPS = [
  { key: "inherited", name: "继承任务", sortOrder: 10 },
  { key: "plan", name: "本周计划", sortOrder: 20 },
  { key: "schedule", name: "日程事件", sortOrder: 30 },
  { key: "blocked", name: "等待/阻塞", sortOrder: 40 }
];

type Row = Record<string, unknown>;
type TaskRow = Omit<Task, "links" | "scheduleTimes" | "children" | "isSchedule"> & { isSchedule: 0 | 1 };
type TaskPositionRow = Pick<Task, "id" | "weekId" | "groupId" | "parentId" | "sortOrder">;
const TASK_STATUSES: TaskStatus[] = ["open", "completed", "abandoned"];

export class TaskMoveError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 400 | 404 = 400
  ) {
    super(message);
  }
}

export function listWeeks(): Week[] {
  const db = getDb();
  return db
    .prepare(
      "SELECT id, label, title, range_text AS rangeText, sort_order AS sortOrder FROM weeks ORDER BY sort_order, id"
    )
    .all() as Week[];
}

export function getWeekDetail(id: number): WeekDetail | null {
  const db = getDb();
  const week = db
    .prepare(
      "SELECT id, label, title, range_text AS rangeText, sort_order AS sortOrder FROM weeks WHERE id = ?"
    )
    .get(id) as Week | undefined;

  if (!week) {
    return null;
  }

  const groups = db
    .prepare(
      "SELECT id, week_id AS weekId, key, name, sort_order AS sortOrder FROM task_groups WHERE week_id = ? ORDER BY sort_order, id"
    )
    .all(id) as Array<Omit<TaskGroup, "tasks">>;

  const tasks = db
    .prepare(
      `SELECT
        id, week_id AS weekId, group_id AS groupId, parent_id AS parentId,
        title, status, origin, note, raw_text AS rawText, sort_order AS sortOrder,
        is_schedule AS isSchedule
      FROM tasks
      WHERE week_id = ?
      ORDER BY sort_order, id`
    )
    .all(id) as TaskRow[];

  const links = db
    .prepare("SELECT id, task_id AS taskId, label, url FROM task_links WHERE task_id = ? ORDER BY id");
  const schedules = db.prepare(
    `SELECT id, task_id AS taskId, date_text AS dateText, weekday, start_time AS startTime, end_time AS endTime, raw_text AS rawText
     FROM schedule_times WHERE task_id = ? ORDER BY id`
  );

  const taskMap = new Map<number, Task>();
  for (const row of tasks) {
    taskMap.set(row.id, {
      ...row,
      isSchedule: Boolean(row.isSchedule),
      links: links.all(row.id) as TaskLink[],
      scheduleTimes: schedules.all(row.id) as ScheduleTime[],
      children: []
    });
  }

  const groupedTasks = new Map<number, Task[]>();
  for (const task of taskMap.values()) {
    if (task.parentId && taskMap.has(task.parentId)) {
      taskMap.get(task.parentId)!.children.push(task);
    } else {
      const list = groupedTasks.get(task.groupId) ?? [];
      list.push(task);
      groupedTasks.set(task.groupId, list);
    }
  }

  return {
    ...week,
    groups: groups.map((group) => ({
      ...group,
      tasks: groupedTasks.get(group.id) ?? []
    }))
  };
}

export function createWeek(input: { label: string; title?: string; rangeText?: string }) {
  const db = getDb();
  const sortOrder = extractWeekNumber(input.label) ?? listWeeks().length + 1;
  const result = db
    .prepare("INSERT INTO weeks (label, title, range_text, sort_order) VALUES (?, ?, ?, ?)")
    .run(input.label, input.title?.trim() || input.label, input.rangeText?.trim() || "", sortOrder);
  const weekId = Number(result.lastInsertRowid);
  ensureBaseGroups(db, weekId);
  return getWeekDetail(weekId);
}

export function updateWeek(
  id: number,
  input: Partial<{ label: string; title: string; rangeText: string; sortOrder: number }>
) {
  const existing = getWeekDetail(id);
  if (!existing) {
    return null;
  }

  const next = {
    label: input.label?.trim() || existing.label,
    title: input.title?.trim() || existing.title,
    rangeText: input.rangeText === undefined ? existing.rangeText : input.rangeText.trim(),
    sortOrder: Number.isFinite(input.sortOrder) ? Number(input.sortOrder) : existing.sortOrder
  };

  getDb()
    .prepare("UPDATE weeks SET label = ?, title = ?, range_text = ?, sort_order = ? WHERE id = ?")
    .run(next.label, next.title, next.rangeText, next.sortOrder, id);
  return getWeekDetail(id);
}

export function deleteWeek(id: number) {
  const result = getDb().prepare("DELETE FROM weeks WHERE id = ?").run(id);
  return result.changes > 0;
}

export function createTask(input: {
  weekId: number;
  groupId: number;
  parentId?: number | null;
  title: string;
  status?: TaskStatus;
  origin?: TaskOrigin;
  note?: string;
}) {
  const db = getDb();
  const status = isTaskStatus(input.status) ? input.status : "open";
  const sortOrder = nextTaskSortOrder(db, input.weekId, input.groupId, input.parentId ?? null);
  const result = db
    .prepare(
      `INSERT INTO tasks
        (week_id, group_id, parent_id, title, status, origin, note, raw_text, sort_order, is_schedule)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      input.weekId,
      input.groupId,
      input.parentId ?? null,
      input.title.trim(),
      status,
      input.origin ?? "manual",
      input.note?.trim() ?? "",
      input.title.trim(),
      sortOrder
    );
  return getTask(Number(result.lastInsertRowid));
}

export function updateTask(
  id: number,
  input: Partial<{
    title: string;
    note: string;
    status: TaskStatus;
    groupId: number;
    parentId: number | null;
  }>
) {
  const existing = getTask(id);
  if (!existing) {
    return null;
  }
  const next = {
    title: input.title?.trim() ?? existing.title,
    note: input.note?.trim() ?? existing.note,
    status: isTaskStatus(input.status) ? input.status : existing.status,
    groupId: input.groupId ?? existing.groupId,
    parentId: input.parentId === undefined ? existing.parentId : input.parentId
  };
  getDb()
    .prepare(
      `UPDATE tasks
       SET title = ?, note = ?, status = ?, group_id = ?, parent_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    )
    .run(next.title, next.note, next.status, next.groupId, next.parentId, id);
  return getTask(id);
}

export function moveTaskTree(id: number, input: TaskMoveInput) {
  const db = getDb();
  const task = getTaskPosition(db, id);
  if (!task) {
    throw new TaskMoveError("Task not found", 404);
  }

  if (!Number.isFinite(input.weekId) || !Number.isFinite(input.groupId)) {
    throw new TaskMoveError("weekId and groupId are required");
  }

  if (task.weekId !== input.weekId) {
    throw new TaskMoveError("Task does not belong to the target week");
  }

  const targetGroup = db
    .prepare("SELECT id, week_id AS weekId FROM task_groups WHERE id = ?")
    .get(input.groupId) as { id: number; weekId: number } | undefined;
  if (!targetGroup || targetGroup.weekId !== input.weekId) {
    throw new TaskMoveError("Target group not found", 404);
  }

  const parentId = input.parentId ?? null;
  if (parentId === id) {
    throw new TaskMoveError("Cannot move a task under itself");
  }

  if (parentId !== null) {
    const parent = getTaskPosition(db, parentId);
    if (!parent || parent.weekId !== input.weekId) {
      throw new TaskMoveError("Target parent not found", 404);
    }
    if (isTaskDescendant(db, id, parentId)) {
      throw new TaskMoveError("Cannot move a task under its descendant");
    }
  }

  const insertBeforeTaskId = input.insertBeforeTaskId ?? null;
  if (insertBeforeTaskId === id) {
    return getTask(id);
  }
  if (insertBeforeTaskId !== null) {
    const insertBefore = getTaskPosition(db, insertBeforeTaskId);
    if (
      !insertBefore ||
      insertBefore.weekId !== input.weekId ||
      insertBefore.groupId !== input.groupId ||
      insertBefore.parentId !== parentId
    ) {
      throw new TaskMoveError("Insert position is not in the target list", 400);
    }
  }

  const tx = db.transaction(() => {
    const sourceSiblingIds = getSiblingIds(db, task.weekId, task.groupId, task.parentId, id);
    const targetSiblingIds = getSiblingIds(db, input.weekId, input.groupId, parentId, id);
    const insertIndex =
      insertBeforeTaskId === null ? targetSiblingIds.length : targetSiblingIds.indexOf(insertBeforeTaskId);
    if (insertIndex < 0) {
      throw new TaskMoveError("Insert position is not in the target list", 400);
    }

    targetSiblingIds.splice(insertIndex, 0, id);
    db.prepare(
      `UPDATE tasks
       SET group_id = ?, parent_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    ).run(input.groupId, parentId, id);
    updateDescendantGroups(db, id, input.groupId);

    const sameSiblingList = task.groupId === input.groupId && task.parentId === parentId;
    if (!sameSiblingList) {
      rewriteSortOrders(db, sourceSiblingIds);
    }
    rewriteSortOrders(db, targetSiblingIds);
  });

  tx();
  return getTask(id);
}

export function deleteTask(id: number) {
  const result = getDb().prepare("DELETE FROM tasks WHERE id = ?").run(id);
  return result.changes > 0;
}

export function importHistoryPlan(mode: "replace" | "merge" = "merge") {
  const markdown = fs.readFileSync(historyPlanPath, "utf8");
  const weeks = parseHistoryPlan(markdown);
  const db = getDb();
  const importTx = db.transaction(() => {
    if (mode === "replace") {
      db.prepare("DELETE FROM weeks").run();
    }
    for (const week of weeks) {
      upsertParsedWeek(db, week, mode);
    }
  });
  importTx();
  return {
    importedWeeks: weeks.length,
    weeks: listWeeks()
  };
}

export function importHistoryPlanIfEmpty() {
  const count = getDb().prepare("SELECT COUNT(*) AS count FROM weeks").get() as { count: number };
  if (count.count === 0 && fs.existsSync(historyPlanPath)) {
    return importHistoryPlan("merge");
  }
  return null;
}

export function rolloverWeek(weekId: number) {
  const db = getDb();
  const source = getWeekDetail(weekId);
  if (!source) {
    return null;
  }

  const nextNumber = (extractWeekNumber(source.label) ?? source.sortOrder) + 1;
  const nextLabel = `week ${nextNumber}`;
  const tx = db.transaction(() => {
    let nextWeek = db
      .prepare("SELECT id FROM weeks WHERE label = ?")
      .get(nextLabel) as { id: number } | undefined;
    if (!nextWeek) {
      const created = db
        .prepare("INSERT INTO weeks (label, title, range_text, sort_order) VALUES (?, ?, '', ?)")
        .run(nextLabel, nextLabel, nextNumber);
      nextWeek = { id: Number(created.lastInsertRowid) };
      ensureBaseGroups(db, nextWeek.id);
    }

    const inheritedGroup = ensureGroup(db, nextWeek.id, "inherited", "继承任务", 10);
    db.prepare("DELETE FROM tasks WHERE week_id = ? AND group_id = ? AND origin = 'rollover'").run(
      nextWeek.id,
      inheritedGroup.id
    );

    const openRoots = flattenOpenForRollover(source.groups.flatMap((group) => group.tasks));
    for (let i = 0; i < openRoots.length; i += 1) {
      insertRolloverTask(db, nextWeek.id, inheritedGroup.id, null, openRoots[i], i + 1);
    }
    return nextWeek.id;
  });

  const nextWeekId = tx();
  return getWeekDetail(nextWeekId);
}

export function exportMarkdownStub() {
  return {
    status: "reserved",
    message: "Markdown export interface is reserved for the next iteration."
  };
}

export function exportJson() {
  return {
    weeks: listWeeks().map((week) => getWeekDetail(week.id))
  };
}

function upsertParsedWeek(db: Database.Database, week: ParsedWeek, mode: "replace" | "merge") {
  const existing = db.prepare("SELECT id FROM weeks WHERE label = ?").get(week.label) as
    | { id: number }
    | undefined;
  let weekId: number;
  if (existing) {
    weekId = existing.id;
    if (mode === "merge") {
      db.prepare("DELETE FROM task_groups WHERE week_id = ?").run(weekId);
    }
    db.prepare("UPDATE weeks SET title = ?, range_text = ?, sort_order = ? WHERE id = ?").run(
      week.title,
      week.rangeText,
      week.sortOrder,
      weekId
    );
  } else {
    const result = db
      .prepare("INSERT INTO weeks (label, title, range_text, sort_order) VALUES (?, ?, ?, ?)")
      .run(week.label, week.title, week.rangeText, week.sortOrder);
    weekId = Number(result.lastInsertRowid);
  }

  ensureBaseGroups(db, weekId);
  for (const group of week.groups) {
    const groupRow = ensureGroup(db, weekId, group.key, group.name, group.sortOrder);
    group.tasks.forEach((task, index) => insertParsedTask(db, weekId, groupRow.id, null, task, index + 1));
  }
}

function insertParsedTask(
  db: Database.Database,
  weekId: number,
  groupId: number,
  parentId: number | null,
  task: ParsedTask,
  sortOrder: number
) {
  const taskGroup = ensureGroupForTask(db, weekId, task);
  const result = db
    .prepare(
      `INSERT INTO tasks
        (week_id, group_id, parent_id, title, status, origin, note, raw_text, sort_order, is_schedule)
       VALUES (?, ?, ?, ?, ?, 'history-import', ?, ?, ?, ?)`
    )
    .run(
      weekId,
      parentId ? groupId : taskGroup.id,
      parentId,
      task.title,
      task.status,
      task.note,
      task.rawText,
      sortOrder,
      task.scheduleTimes.length > 0 ? 1 : 0
    );
  const taskId = Number(result.lastInsertRowid);
  insertTaskExtras(db, taskId, task.links, task.scheduleTimes);
  task.children.forEach((child, index) => insertParsedTask(db, weekId, groupId, taskId, child, index + 1));
}

function insertRolloverTask(
  db: Database.Database,
  weekId: number,
  groupId: number,
  parentId: number | null,
  task: Task,
  sortOrder: number
) {
  const result = db
    .prepare(
      `INSERT INTO tasks
        (week_id, group_id, parent_id, title, status, origin, note, raw_text, sort_order, is_schedule)
       VALUES (?, ?, ?, ?, 'open', 'rollover', ?, ?, ?, ?)`
    )
    .run(weekId, groupId, parentId, task.title, task.note, task.rawText, sortOrder, task.isSchedule ? 1 : 0);
  const taskId = Number(result.lastInsertRowid);
  insertTaskExtras(db, taskId, task.links, task.scheduleTimes);
  flattenOpenForRollover(task.children).forEach((child, index) =>
    insertRolloverTask(db, weekId, groupId, taskId, child, index + 1)
  );
}

function insertTaskExtras(
  db: Database.Database,
  taskId: number,
  links: Array<Pick<TaskLink, "label" | "url">>,
  schedules: Array<Omit<ScheduleTime, "id" | "taskId">>
) {
  for (const link of links) {
    db.prepare("INSERT INTO task_links (task_id, label, url) VALUES (?, ?, ?)").run(taskId, link.label, link.url);
  }
  for (const schedule of schedules) {
    db.prepare(
      `INSERT INTO schedule_times (task_id, date_text, weekday, start_time, end_time, raw_text)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(taskId, schedule.dateText, schedule.weekday, schedule.startTime, schedule.endTime, schedule.rawText);
  }
}

function ensureBaseGroups(db: Database.Database, weekId: number) {
  for (const group of BASE_GROUPS) {
    ensureGroup(db, weekId, group.key, group.name, group.sortOrder);
  }
}

function ensureGroup(db: Database.Database, weekId: number, key: string, name: string, sortOrder: number) {
  const existing = db
    .prepare("SELECT id, key, name, sort_order AS sortOrder FROM task_groups WHERE week_id = ? AND key = ?")
    .get(weekId, key) as { id: number; key: string; name: string; sortOrder: number } | undefined;
  if (existing) {
    return existing;
  }
  const result = db
    .prepare("INSERT INTO task_groups (week_id, key, name, sort_order) VALUES (?, ?, ?, ?)")
    .run(weekId, key, name, sortOrder);
  return { id: Number(result.lastInsertRowid), key, name, sortOrder };
}

function ensureGroupForTask(db: Database.Database, weekId: number, task: ParsedTask) {
  const meta = BASE_GROUPS.find((group) => group.key === task.groupKey) ?? BASE_GROUPS[1];
  return ensureGroup(db, weekId, meta.key, meta.name, meta.sortOrder);
}

function getTask(id: number): Task | null {
  const detail = getDb()
    .prepare(
      `SELECT id, week_id AS weekId, group_id AS groupId, parent_id AS parentId,
        title, status, origin, note, raw_text AS rawText, sort_order AS sortOrder, is_schedule AS isSchedule
       FROM tasks WHERE id = ?`
    )
    .get(id) as TaskRow | undefined;
  if (!detail) {
    return null;
  }
  const db = getDb();
  return {
    ...detail,
    isSchedule: Boolean(detail.isSchedule),
    links: db.prepare("SELECT id, task_id AS taskId, label, url FROM task_links WHERE task_id = ?").all(id) as TaskLink[],
    scheduleTimes: db
      .prepare(
        `SELECT id, task_id AS taskId, date_text AS dateText, weekday, start_time AS startTime, end_time AS endTime, raw_text AS rawText
         FROM schedule_times WHERE task_id = ?`
      )
      .all(id) as ScheduleTime[],
    children: []
  };
}

function getTaskPosition(db: Database.Database, id: number) {
  return db
    .prepare(
      `SELECT id, week_id AS weekId, group_id AS groupId, parent_id AS parentId, sort_order AS sortOrder
       FROM tasks WHERE id = ?`
    )
    .get(id) as TaskPositionRow | undefined;
}

function nextTaskSortOrder(db: Database.Database, weekId: number, groupId: number, parentId: number | null) {
  const row = db
    .prepare(
      `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next
       FROM tasks
       WHERE week_id = ? AND group_id = ? AND parent_id IS ?`
    )
    .get(weekId, groupId, parentId) as { next: number };
  return row.next;
}

function getSiblingIds(
  db: Database.Database,
  weekId: number,
  groupId: number,
  parentId: number | null,
  excludeTaskId: number
) {
  return (
    db
      .prepare(
        `SELECT id
         FROM tasks
         WHERE week_id = ? AND group_id = ? AND parent_id IS ? AND id != ?
         ORDER BY sort_order, id`
      )
      .all(weekId, groupId, parentId, excludeTaskId) as Array<{ id: number }>
  ).map((row) => row.id);
}

function rewriteSortOrders(db: Database.Database, taskIds: number[]) {
  const statement = db.prepare("UPDATE tasks SET sort_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?");
  taskIds.forEach((taskId, index) => statement.run(index + 1, taskId));
}

function isTaskDescendant(db: Database.Database, ancestorId: number, taskId: number) {
  const row = db
    .prepare(
      `WITH RECURSIVE descendants(id) AS (
        SELECT id FROM tasks WHERE parent_id = ?
        UNION ALL
        SELECT tasks.id FROM tasks JOIN descendants ON tasks.parent_id = descendants.id
      )
      SELECT id FROM descendants WHERE id = ? LIMIT 1`
    )
    .get(ancestorId, taskId) as { id: number } | undefined;
  return Boolean(row);
}

function updateDescendantGroups(db: Database.Database, taskId: number, groupId: number) {
  db.prepare(
    `WITH RECURSIVE descendants(id) AS (
      SELECT id FROM tasks WHERE parent_id = ?
      UNION ALL
      SELECT tasks.id FROM tasks JOIN descendants ON tasks.parent_id = descendants.id
    )
    UPDATE tasks
    SET group_id = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id IN (SELECT id FROM descendants)`
  ).run(taskId, groupId);
}

function flattenOpenForRollover(tasks: Task[]): Task[] {
  const result: Task[] = [];
  for (const task of tasks) {
    if (task.status === "open") {
      result.push(task);
    } else {
      result.push(...flattenOpenForRollover(task.children));
    }
  }
  return result;
}

function extractWeekNumber(label: string) {
  const match = label.match(/week\s+(\d+)/i);
  return match ? Number.parseInt(match[1], 10) : null;
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && TASK_STATUSES.includes(value as TaskStatus);
}
