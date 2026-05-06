import type { ParsedGroup, ParsedTask, ParsedWeek, TaskStatus } from "./types";

const GROUPS = {
  inherited: { key: "inherited", name: "继承任务", sortOrder: 10 },
  plan: { key: "plan", name: "本周计划", sortOrder: 20 },
  schedule: { key: "schedule", name: "日程事件", sortOrder: 30 },
  blocked: { key: "blocked", name: "等待/阻塞", sortOrder: 40 }
} as const;

const WAITING_PATTERN = /(等待|阻塞|待资源|待确认|资源分配|待分配)/;
const TIME_PATTERN =
  /(?:(?<date>\d{1,2}月\d{1,2}日)\s*)?(?:(?<weekday>周[一二三四五六日天])\s*)?(?<start>\d{1,2}:\d{2})\s*[-—~～]\s*(?<end>\d{1,2}:\d{2})/;
const LINK_PATTERN = /\[([^\]]+)\]\(([^)]+)\)/g;

interface StackEntry {
  indent: number;
  task: ParsedTask;
}

export function parseHistoryPlan(markdown: string): ParsedWeek[] {
  const weeks: ParsedWeek[] = [];
  let currentWeek: ParsedWeek | null = null;
  let currentGroup: ParsedGroup | null = null;
  let sourceGroupKey: string = GROUPS.plan.key;
  let taskStack: StackEntry[] = [];

  const lines = markdown.split(/\r?\n/);

  for (const line of lines) {
    const weekMatch = line.match(/^#\s+week\s+(\d+)\s*\(([^)]*)\)/i);
    if (weekMatch) {
      currentWeek = {
        label: `week ${weekMatch[1]}`,
        title: `week ${weekMatch[1]}`,
        rangeText: weekMatch[2].trim(),
        sortOrder: Number.parseInt(weekMatch[1], 10),
        groups: []
      };
      weeks.push(currentWeek);
      currentGroup = ensureGroup(currentWeek, GROUPS.plan.key);
      sourceGroupKey = GROUPS.plan.key;
      taskStack = [];
      continue;
    }

    const groupMatch = line.match(/^##\s+(.+?)\s*$/);
    if (groupMatch && currentWeek) {
      const normalized = normalizeSourceGroup(groupMatch[1]);
      currentGroup = ensureGroup(currentWeek, normalized);
      sourceGroupKey = normalized;
      taskStack = [];
      continue;
    }

    const taskMatch = line.match(/^(\s*)-\s+\[([ xX])\]\s+(.+?)\s*$/);
    if (taskMatch && currentWeek) {
      const rawText = taskMatch[3].trim();
      const task = parseTask(rawText, taskMatch[2], sourceGroupKey);
      const effectiveGroup = task.groupKey;
      currentGroup = ensureGroup(currentWeek, effectiveGroup);

      const indent = taskMatch[1].replace(/\t/g, "    ").length;
      while (taskStack.length && taskStack[taskStack.length - 1].indent >= indent) {
        taskStack.pop();
      }

      if (taskStack.length) {
        taskStack[taskStack.length - 1].task.children.push(task);
      } else {
        task.sortOrder = currentGroup.tasks.length + 1;
        currentGroup.tasks.push(task);
      }

      taskStack.push({ indent, task });
    }
  }

  return weeks;
}

function normalizeSourceGroup(source: string): string {
  const value = source.trim().toLowerCase().replace(/\s+/g, " ");
  if (/inherit\s+(form|from)\s+last\s*week/.test(value) || value.includes("lastweek")) {
    return GROUPS.inherited.key;
  }
  return GROUPS.plan.key;
}

function ensureGroup(week: ParsedWeek, key: string): ParsedGroup {
  const groupMeta = Object.values(GROUPS).find((group) => group.key === key) ?? GROUPS.plan;
  let group = week.groups.find((item) => item.key === groupMeta.key);
  if (!group) {
    group = {
      sourceHeading: groupMeta.name,
      key: groupMeta.key,
      name: groupMeta.name,
      sortOrder: groupMeta.sortOrder,
      tasks: []
    };
    week.groups.push(group);
    week.groups.sort((a, b) => a.sortOrder - b.sortOrder);
  }
  return group;
}

function parseTask(rawText: string, checkbox: string, sourceGroupKey: string): ParsedTask {
  const { title, note } = splitNote(rawText);
  const links = extractLinks(note || rawText);
  const schedule = extractSchedule(rawText);
  const status: TaskStatus = isStruckThrough(title) ? "abandoned" : checkbox.toLowerCase() === "x" ? "completed" : "open";
  const groupKey = classifyTask(rawText, sourceGroupKey, Boolean(schedule));

  return {
    title: cleanupTitle(title),
    status,
    note,
    rawText,
    sortOrder: 0,
    groupKey,
    links,
    scheduleTimes: schedule ? [schedule] : [],
    children: []
  };
}

function splitNote(rawText: string): { title: string; note: string } {
  const hashIndex = rawText.indexOf(" #");
  if (hashIndex === -1) {
    return { title: rawText, note: "" };
  }
  return {
    title: rawText.slice(0, hashIndex).trim(),
    note: rawText.slice(hashIndex + 2).trim()
  };
}

function cleanupTitle(title: string): string {
  return title.replace(/^~~|~~$/g, "").trim();
}

function isStruckThrough(title: string): boolean {
  const value = title.trim();
  return value.startsWith("~~") && value.endsWith("~~");
}

function extractLinks(value: string) {
  return Array.from(value.matchAll(LINK_PATTERN)).map((match) => ({
    label: match[1],
    url: match[2]
  }));
}

function extractSchedule(rawText: string) {
  const match = rawText.match(TIME_PATTERN);
  if (!match?.groups) {
    return null;
  }
  return {
    dateText: match.groups.date ?? null,
    weekday: match.groups.weekday ?? null,
    startTime: match.groups.start ?? null,
    endTime: match.groups.end ?? null,
    rawText: match[0]
  };
}

function classifyTask(rawText: string, sourceGroupKey: string, hasSchedule: boolean): string {
  if (sourceGroupKey === GROUPS.inherited.key) {
    return GROUPS.inherited.key;
  }
  if (WAITING_PATTERN.test(rawText)) {
    return GROUPS.blocked.key;
  }
  if (hasSchedule) {
    return GROUPS.schedule.key;
  }
  return GROUPS.plan.key;
}
