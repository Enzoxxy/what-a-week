import assert from "node:assert/strict";
import fs from "node:fs";
import { historyPlanPath } from "../db";
import { parseHistoryPlan } from "../parser";

const markdown = fs.readFileSync(historyPlanPath, "utf8");
const weeks = parseHistoryPlan(markdown);

assert.equal(weeks.length, 2);
assert.equal(weeks[0].label, "week 8");
assert.equal(weeks[1].label, "week 9");

const week8Groups = weeks[0].groups.map((group) => group.key);
assert.ok(week8Groups.includes("plan"));
assert.ok(week8Groups.includes("blocked"));

const week9Groups = weeks[1].groups.map((group) => group.key);
assert.ok(week9Groups.includes("inherited"));
assert.ok(week9Groups.includes("plan"));

const scheduleTasks = weeks.flatMap((week) =>
  week.groups.flatMap((group) => group.tasks.flatMap((task) => [task, ...task.children]))
);
assert.ok(scheduleTasks.some((task) => task.scheduleTimes.length > 0));
assert.ok(scheduleTasks.some((task) => task.links.length > 0));
assert.ok(scheduleTasks.some((task) => task.status === "abandoned" && task.title.includes("repo/reference")));

console.log("parser.test.ts passed");
