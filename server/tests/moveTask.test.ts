import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Task } from "../types";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "recorder-move-test-"));
process.env.RECORDER_DB_PATH = path.join(tempDir, "recorder.sqlite");

const { createTask, createWeek, getWeekDetail, moveTaskTree, TaskMoveError } = await import("../repository");
const week = createWeek({ label: "week 100", title: "Move Test" });
assert.ok(week);

const plan = week.groups.find((group) => group.key === "plan");
const blocked = week.groups.find((group) => group.key === "blocked");
const schedule = week.groups.find((group) => group.key === "schedule");
assert.ok(plan);
assert.ok(blocked);
assert.ok(schedule);

const taskA = createTask({ weekId: week.id, groupId: plan.id, title: "A" });
const taskB = createTask({ weekId: week.id, groupId: plan.id, title: "B" });
const taskC = createTask({ weekId: week.id, groupId: plan.id, title: "C" });
assert.ok(taskA);
assert.ok(taskB);
assert.ok(taskC);

moveTaskTree(taskC.id, {
  weekId: week.id,
  groupId: plan.id,
  parentId: null,
  insertBeforeTaskId: taskB.id
});
assert.deepEqual(rootTitles(week.id, plan.id), ["A", "C", "B"]);

const childB = createTask({ weekId: week.id, groupId: plan.id, parentId: taskB.id, title: "B child" });
assert.ok(childB);
const grandchildB = createTask({ weekId: week.id, groupId: plan.id, parentId: childB.id, title: "B grandchild" });
assert.ok(grandchildB);

moveTaskTree(childB.id, {
  weekId: week.id,
  groupId: plan.id,
  parentId: null,
  insertBeforeTaskId: taskA.id
});
let movedChild = findTask(week.id, childB.id);
assert.equal(movedChild?.parentId, null);
assert.equal(movedChild?.children[0]?.id, grandchildB.id);
assert.deepEqual(rootTitles(week.id, plan.id), ["B child", "A", "C", "B"]);

moveTaskTree(taskA.id, {
  weekId: week.id,
  groupId: plan.id,
  parentId: taskB.id,
  insertBeforeTaskId: null
});
let movedA = findTask(week.id, taskA.id);
assert.equal(movedA?.parentId, taskB.id);

moveTaskTree(taskB.id, {
  weekId: week.id,
  groupId: blocked.id,
  parentId: null,
  insertBeforeTaskId: null
});
const movedB = findTask(week.id, taskB.id);
const descendantA = findTask(week.id, taskA.id);
assert.equal(movedB?.groupId, blocked.id);
assert.equal(descendantA?.groupId, blocked.id);
assert.deepEqual(rootTitles(week.id, blocked.id), ["B"]);

assert.throws(
  () =>
    moveTaskTree(taskB.id, {
      weekId: week.id,
      groupId: blocked.id,
      parentId: taskA.id,
      insertBeforeTaskId: null
    }),
  TaskMoveError
);

moveTaskTree(taskC.id, {
  weekId: week.id,
  groupId: schedule.id,
  parentId: null,
  insertBeforeTaskId: null
});
assert.deepEqual(rootTitles(week.id, schedule.id), ["C"]);

fs.rmSync(tempDir, { recursive: true, force: true });
console.log("moveTask.test.ts passed");

function rootTitles(weekId: number, groupId: number) {
  const detail = getWeekDetail(weekId);
  assert.ok(detail);
  return detail.groups.find((group) => group.id === groupId)?.tasks.map((task) => task.title) ?? [];
}

function findTask(weekId: number, taskId: number) {
  const detail = getWeekDetail(weekId);
  assert.ok(detail);
  for (const group of detail.groups) {
    const task = findInList(group.tasks, taskId);
    if (task) return task;
  }
  return null;
}

function findInList(tasks: Task[], taskId: number): Task | null {
  for (const task of tasks) {
    if (task.id === taskId) return task;
    const child = findInList(task.children, taskId);
    if (child) return child;
  }
  return null;
}
