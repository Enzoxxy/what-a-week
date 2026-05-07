export type TaskStatus = "open" | "completed" | "abandoned";
export type TaskOrigin = "history-import" | "manual" | "rollover";

export interface Week {
  id: number;
  label: string;
  title: string;
  rangeText: string;
  sortOrder: number;
}

export interface TaskGroup {
  id: number;
  weekId: number;
  key: string;
  name: string;
  sortOrder: number;
  tasks: Task[];
}

export interface TaskLink {
  id: number;
  taskId: number;
  label: string;
  url: string;
}

export interface ScheduleTime {
  id: number;
  taskId: number;
  dateText: string | null;
  weekday: string | null;
  startTime: string | null;
  endTime: string | null;
  rawText: string;
}

export interface Task {
  id: number;
  weekId: number;
  groupId: number;
  parentId: number | null;
  title: string;
  status: TaskStatus;
  origin: TaskOrigin;
  note: string;
  rawText: string;
  sortOrder: number;
  isSchedule: boolean;
  links: TaskLink[];
  scheduleTimes: ScheduleTime[];
  children: Task[];
}

export interface TaskMoveInput {
  weekId: number;
  groupId: number;
  parentId: number | null;
  insertBeforeTaskId: number | null;
}

export interface WeekDetail extends Week {
  groups: TaskGroup[];
}

export interface ParsedWeek {
  label: string;
  title: string;
  rangeText: string;
  sortOrder: number;
  groups: ParsedGroup[];
}

export interface ParsedGroup {
  sourceHeading: string;
  key: string;
  name: string;
  sortOrder: number;
  tasks: ParsedTask[];
}

export interface ParsedTask {
  title: string;
  status: TaskStatus;
  note: string;
  rawText: string;
  sortOrder: number;
  groupKey: string;
  links: Array<Omit<TaskLink, "id" | "taskId">>;
  scheduleTimes: Array<Omit<ScheduleTime, "id" | "taskId">>;
  children: ParsedTask[];
}
