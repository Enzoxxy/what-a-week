import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragOverEvent,
  DragStartEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { Check, ChevronRight, Clock3, GripVertical, Link2, Plus, RefreshCcw, RotateCcw, Trash2, X } from "lucide-react";
import { CSSProperties, FormEvent, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import type { ScheduleTime, Task, TaskGroup, TaskMoveInput, TaskStatus, Week, WeekDetail } from "./types";

type DropKind = "root" | "before" | "inside" | "after";

interface DropTarget {
  kind: DropKind;
  groupId: number;
  taskId: number | null;
  parentId: number | null;
}

export function App() {
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [selectedWeekId, setSelectedWeekId] = useState<number | null>(null);
  const [detail, setDetail] = useState<WeekDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [activeDropId, setActiveDropId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const scheduleTasks = useMemo(() => {
    if (!detail) return [];
    return detail.groups.flatMap((group) => flattenTasks(group.tasks)).filter((task) => task.scheduleTimes.length > 0);
  }, [detail]);

  async function loadWeeks(nextSelectedId?: number) {
    const data = await api.weeks();
    setWeeks(data);
    const nextId = nextSelectedId ?? selectedWeekId ?? data[data.length - 1]?.id ?? null;
    setSelectedWeekId(nextId);
    if (nextId) {
      setDetail(await api.week(nextId));
    } else {
      setDetail(null);
    }
  }

  async function refreshWeek(id = selectedWeekId) {
    if (!id) return;
    setDetail(await api.week(id));
  }

  useEffect(() => {
    loadWeeks()
      .catch((error: Error) => setMessage(error.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function selectWeek(id: number) {
    setSelectedWeekId(id);
    setDetail(await api.week(id));
  }

  async function importHistory() {
    if (!window.confirm("重新导入样例会覆盖当前数据，继续？")) {
      return;
    }
    setLoading(true);
    try {
      const result = await api.importHistory();
      await loadWeeks(result.weeks[result.weeks.length - 1]?.id);
      setMessage(`已导入 ${result.importedWeeks} 个周计划`);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function rollover() {
    if (!detail) return;
    setLoading(true);
    try {
      const nextWeek = await api.rollover(detail.id);
      await loadWeeks(nextWeek.id);
      setMessage(`${detail.label} 的未完成任务已顺延`);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function createWeek() {
    const next = nextWeekLabel(weeks);
    const week = await api.createWeek(next);
    await loadWeeks(week.id);
  }

  async function updateWeek(input: Partial<Pick<Week, "label" | "title" | "rangeText" | "sortOrder">>) {
    if (!detail) return;
    try {
      const week = await api.updateWeek(detail.id, input);
      await loadWeeks(week.id);
      setMessage("周信息已更新");
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  async function deleteWeek() {
    if (!detail) return;
    const confirmed = window.confirm(`确定删除 ${detail.label}？这会删除该周内所有任务、链接和日程内容。`);
    if (!confirmed) return;

    const currentIndex = weeks.findIndex((week) => week.id === detail.id);
    const nextSelection = weeks[currentIndex + 1] ?? weeks[currentIndex - 1] ?? null;
    try {
      await api.deleteWeek(detail.id);
      await loadWeeks(nextSelection?.id);
      setMessage(`${detail.label} 已删除`);
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  async function createTask(group: TaskGroup, title: string, note = "", parentId?: number | null) {
    if (!detail) return;
    await api.createTask({ weekId: detail.id, groupId: group.id, parentId, title, note });
    await refreshWeek();
  }

  async function updateTask(task: Task, input: Partial<{ title: string; note: string }>) {
    await api.updateTask(task.id, input);
    await refreshWeek();
  }

  async function toggleTask(task: Task) {
    await api.setTaskStatus(task.id, nextTaskStatus(task.status));
    await refreshWeek();
  }

  async function removeTask(task: Task) {
    await api.deleteTask(task.id);
    await refreshWeek();
  }

  function handleDragStart(event: DragStartEvent) {
    if (!detail) return;
    const taskId = Number(event.active.id);
    setActiveTask(findTaskById(detail.groups, taskId));
  }

  function handleDragOver(event: DragOverEvent) {
    setActiveDropId((event.over?.id as string | undefined) ?? null);
  }

  async function handleDragEnd(event: DragEndEvent) {
    const movedTask = activeTask;
    setActiveTask(null);
    setActiveDropId(null);
    if (!detail || !movedTask || !event.over) return;

    const target = event.over.data.current as DropTarget | undefined;
    if (!target || target.taskId === movedTask.id) return;

    const input = buildMoveInput(detail, movedTask, target);
    if (!input || isSameTaskPosition(movedTask, input)) return;

    try {
      await api.moveTask(movedTask.id, input);
      await refreshWeek(detail.id);
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Recorder</p>
          <h1>日程管理</h1>
        </div>
        <div className="top-actions">
          <button className="icon-button" onClick={createWeek} title="新增周">
            <Plus size={18} />
          </button>
          <button className="text-button" onClick={importHistory}>
            <RefreshCcw size={16} />
            重置样例
          </button>
          <button className="text-button primary" onClick={rollover} disabled={!detail}>
            <RotateCcw size={16} />
            顺延
          </button>
        </div>
      </header>

      {message && (
        <div className="toast">
          <span>{message}</span>
          <button onClick={() => setMessage("")} title="关闭">
            <X size={16} />
          </button>
        </div>
      )}

      <section className="workspace">
        <aside className="week-rail">
          {weeks.map((week) => (
            <button
              key={week.id}
              className={week.id === selectedWeekId ? "week-tab active" : "week-tab"}
              onClick={() => selectWeek(week.id)}
            >
              <span>{week.label}</span>
              <small>{week.rangeText || "未设日期"}</small>
            </button>
          ))}
        </aside>

        <section className="main-panel">
          {loading && <div className="empty-state">加载中</div>}
          {!loading && detail && (
            <>
              <div className="week-header">
                <WeekEditor week={detail} onSave={updateWeek} onDelete={deleteWeek} />
                <Progress groups={detail.groups} />
              </div>
              <DndContext
                sensors={sensors}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragCancel={() => {
                  setActiveTask(null);
                  setActiveDropId(null);
                }}
                onDragEnd={handleDragEnd}
              >
                <div className="group-stack">
                  {detail.groups.map((group) => (
                    <TaskGroupView
                      key={group.id}
                      group={group}
                      activeDropId={activeDropId}
                      dragging={Boolean(activeTask)}
                      onCreateTask={(title, note, parentId) => createTask(group, title, note, parentId)}
                      onToggle={toggleTask}
                      onUpdate={updateTask}
                      onDelete={removeTask}
                    />
                  ))}
                </div>
                <DragOverlay>
                  {activeTask && (
                    <div className="drag-overlay">
                      <strong>{activeTask.title}</strong>
                      {activeTask.children.length > 0 && <span>{flattenTasks(activeTask.children).length} 个子任务</span>}
                    </div>
                  )}
                </DragOverlay>
              </DndContext>
            </>
          )}
          {!loading && !detail && <div className="empty-state">暂无周计划</div>}
        </section>

        <aside className="schedule-panel">
          <div className="panel-title">
            <Clock3 size={18} />
            <h2>日程事件</h2>
          </div>
          <div className="schedule-list">
            {scheduleTasks.length === 0 && <div className="empty-state compact">暂无日程</div>}
            {scheduleTasks.map((task) => (
              <article key={task.id} className="schedule-item">
                <time>{formatSchedule(task.scheduleTimes[0])}</time>
                <strong>{task.title}</strong>
                {task.note && <p>{task.note}</p>}
              </article>
            ))}
          </div>
        </aside>
      </section>
    </main>
  );
}

function WeekEditor({
  week,
  onSave,
  onDelete
}: {
  week: WeekDetail;
  onSave: (input: Partial<Pick<Week, "label" | "title" | "rangeText" | "sortOrder">>) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(week.label);
  const [title, setTitle] = useState(week.title);
  const [rangeText, setRangeText] = useState(week.rangeText);
  const [sortOrder, setSortOrder] = useState(String(week.sortOrder));

  useEffect(() => {
    setLabel(week.label);
    setTitle(week.title);
    setRangeText(week.rangeText);
    setSortOrder(String(week.sortOrder));
    setEditing(false);
  }, [week.id, week.label, week.title, week.rangeText, week.sortOrder]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await onSave({
      label,
      title,
      rangeText,
      sortOrder: Number.parseInt(sortOrder, 10)
    });
    setEditing(false);
  }

  if (!editing) {
    return (
      <div className="week-summary">
        <div>
          <h2>{week.title}</h2>
          <p>
            {week.label}
            {week.rangeText ? ` · ${week.rangeText}` : " · 未设日期范围"}
          </p>
        </div>
        <div className="week-actions">
          <button className="text-button" onClick={() => setEditing(true)}>
            编辑
          </button>
          <button className="icon-button danger" onClick={onDelete} title="删除周">
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="week-edit-form" onSubmit={submit}>
      <label>
        周名称
        <input value={label} onChange={(event) => setLabel(event.target.value)} />
      </label>
      <label>
        显示标题
        <input value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label>
        日期范围
        <input value={rangeText} onChange={(event) => setRangeText(event.target.value)} placeholder="04/27-04/30" />
      </label>
      <label>
        排序
        <input value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} inputMode="numeric" />
      </label>
      <div className="week-actions">
        <button className="text-button primary">保存</button>
        <button className="text-button" type="button" onClick={() => setEditing(false)}>
          取消
        </button>
        <button className="icon-button danger" type="button" onClick={onDelete} title="删除周">
          <Trash2 size={16} />
        </button>
      </div>
    </form>
  );
}

function TaskGroupView({
  group,
  activeDropId,
  dragging,
  onCreateTask,
  onToggle,
  onUpdate,
  onDelete
}: {
  group: TaskGroup;
  activeDropId: string | null;
  dragging: boolean;
  onCreateTask: (title: string, note?: string, parentId?: number | null) => Promise<void>;
  onToggle: (task: Task) => Promise<void>;
  onUpdate: (task: Task, input: Partial<{ title: string; note: string }>) => Promise<void>;
  onDelete: (task: Task) => Promise<void>;
}) {
  const [title, setTitle] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    await onCreateTask(title.trim());
    setTitle("");
  }

  return (
    <section className={`task-group ${group.key}`}>
      <header>
        <h3>{group.name}</h3>
        <span>{flattenTasks(group.tasks).filter((task) => task.status === "open").length}</span>
      </header>
      <form className="add-row" onSubmit={submit}>
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="新增任务" />
        <button className="icon-button" title="添加">
          <Plus size={18} />
        </button>
      </form>
      <div className="task-list">
        <RootDropZone group={group} activeDropId={activeDropId} dragging={dragging} />
        {group.tasks.length === 0 && <div className="empty-state compact">暂无任务</div>}
        {group.tasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            group={group}
            level={0}
            activeDropId={activeDropId}
            onCreateTask={onCreateTask}
            onToggle={onToggle}
            onUpdate={onUpdate}
            onDelete={onDelete}
          />
        ))}
      </div>
    </section>
  );
}

function TaskItem({
  task,
  group,
  level,
  activeDropId,
  onCreateTask,
  onToggle,
  onUpdate,
  onDelete
}: {
  task: Task;
  group: TaskGroup;
  level: number;
  activeDropId: string | null;
  onCreateTask: (title: string, note?: string, parentId?: number | null) => Promise<void>;
  onToggle: (task: Task) => Promise<void>;
  onUpdate: (task: Task, input: Partial<{ title: string; note: string }>) => Promise<void>;
  onDelete: (task: Task) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing] = useState(false);
  const [addingChild, setAddingChild] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [note, setNote] = useState(task.note);
  const [childTitle, setChildTitle] = useState("");
  const hasChildren = task.children.length > 0;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    data: { taskId: task.id }
  });
  const dragStyle = transform
    ? ({
        transform: CSS.Translate.toString(transform)
      } as CSSProperties)
    : undefined;

  async function save(event: FormEvent) {
    event.preventDefault();
    await onUpdate(task, { title, note });
    setEditing(false);
  }

  async function addChild(event: FormEvent) {
    event.preventDefault();
    if (!childTitle.trim()) return;
    await onCreateTask(childTitle.trim(), "", task.id);
    setChildTitle("");
    setAddingChild(false);
    setExpanded(true);
  }

  return (
    <div
      ref={setNodeRef}
      className={`task-node ${isDragging ? "dragging" : ""}`}
      style={{ "--level": level, ...dragStyle } as CSSProperties}
    >
      <TaskDropZone
        id={`task:${task.id}:before`}
        className="drop-line"
        target={{ kind: "before", groupId: group.id, taskId: task.id, parentId: task.parentId }}
        activeDropId={activeDropId}
      />
      <div className={`task-row ${task.status === "completed" ? "done" : ""} ${task.status === "abandoned" ? "abandoned" : ""}`}>
        <button className="drag-handle" type="button" title="拖拽移动" {...attributes} {...listeners}>
          <GripVertical size={16} />
        </button>
        <button className="disclosure" onClick={() => setExpanded((value) => !value)} disabled={!hasChildren} title="展开">
          <ChevronRight size={16} className={expanded ? "open" : ""} />
        </button>
        <button className={`check-button ${task.status}`} onClick={() => onToggle(task)} title="完成状态">
          {task.status === "completed" && <Check size={14} />}
          {task.status === "abandoned" && <X size={14} />}
        </button>
        {editing ? (
          <form className="edit-form" onSubmit={save}>
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
            <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="备注" />
            <button className="text-button primary">保存</button>
          </form>
        ) : (
          <button className="task-content" onClick={() => setEditing(true)}>
            <span>{task.title}</span>
            {task.note && <small>{task.note}</small>}
            {task.links.length > 0 && (
              <span className="link-row">
                {task.links.map((link) => (
                  <a key={link.id} href={link.url} onClick={(event) => event.stopPropagation()}>
                    <Link2 size={13} />
                    {link.label}
                  </a>
                ))}
              </span>
            )}
          </button>
        )}
        <button className="icon-button quiet" onClick={() => setAddingChild((value) => !value)} title="子任务">
          <Plus size={16} />
        </button>
        <button className="icon-button danger" onClick={() => onDelete(task)} title="删除">
          <Trash2 size={16} />
        </button>
        <TaskDropZone
          id={`task:${task.id}:inside`}
          className="inside-drop"
          target={{ kind: "inside", groupId: group.id, taskId: task.id, parentId: task.id }}
          activeDropId={activeDropId}
        />
      </div>
      <TaskDropZone
        id={`task:${task.id}:after`}
        className="drop-line"
        target={{ kind: "after", groupId: group.id, taskId: task.id, parentId: task.parentId }}
        activeDropId={activeDropId}
      />
      {addingChild && (
        <form className="child-row" onSubmit={addChild}>
          <input value={childTitle} onChange={(event) => setChildTitle(event.target.value)} placeholder="新增子任务" />
          <button className="text-button primary">添加</button>
        </form>
      )}
      {expanded &&
        task.children.map((child) => (
          <TaskItem
            key={child.id}
            task={child}
            group={group}
            level={level + 1}
            activeDropId={activeDropId}
            onCreateTask={onCreateTask}
            onToggle={onToggle}
            onUpdate={onUpdate}
            onDelete={onDelete}
          />
        ))}
    </div>
  );
}

function RootDropZone({
  group,
  activeDropId,
  dragging
}: {
  group: TaskGroup;
  activeDropId: string | null;
  dragging: boolean;
}) {
  const id = `group:${group.id}:root`;
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: { kind: "root", groupId: group.id, taskId: null, parentId: null } satisfies DropTarget
  });

  return (
    <div
      ref={setNodeRef}
      className={`root-drop-zone ${dragging ? "visible" : ""} ${isOver || activeDropId === id ? "active" : ""}`}
    >
      移为一级任务
    </div>
  );
}

function TaskDropZone({
  id,
  className,
  target,
  activeDropId
}: {
  id: string;
  className: string;
  target: DropTarget;
  activeDropId: string | null;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, data: target });
  return <div ref={setNodeRef} className={`${className} ${isOver || activeDropId === id ? "active" : ""}`} />;
}

function Progress({ groups }: { groups: TaskGroup[] }) {
  const tasks = groups.flatMap((group) => flattenTasks(group.tasks));
  const completed = tasks.filter((task) => task.status === "completed").length;
  const percent = tasks.length ? Math.round((completed / tasks.length) * 100) : 0;
  return (
    <div className="progress">
      <span>{completed}/{tasks.length}</span>
      <div>
        <i style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function flattenTasks(tasks: Task[]): Task[] {
  return tasks.flatMap((task) => [task, ...flattenTasks(task.children)]);
}

function findTaskById(groups: TaskGroup[], taskId: number) {
  for (const group of groups) {
    const task = findTaskInList(group.tasks, taskId);
    if (task) return task;
  }
  return null;
}

function findTaskInList(tasks: Task[], taskId: number): Task | null {
  for (const task of tasks) {
    if (task.id === taskId) return task;
    const child = findTaskInList(task.children, taskId);
    if (child) return child;
  }
  return null;
}

function buildMoveInput(detail: WeekDetail, movedTask: Task, target: DropTarget): TaskMoveInput | null {
  if (target.kind === "inside") {
    if (!target.taskId || target.taskId === movedTask.id || isDescendant(movedTask, target.taskId)) {
      return null;
    }
    return {
      weekId: detail.id,
      groupId: target.groupId,
      parentId: target.taskId,
      insertBeforeTaskId: null
    };
  }

  if (target.kind === "root") {
    return {
      weekId: detail.id,
      groupId: target.groupId,
      parentId: null,
      insertBeforeTaskId: null
    };
  }

  if (!target.taskId || target.taskId === movedTask.id) {
    return null;
  }

  return {
    weekId: detail.id,
    groupId: target.groupId,
    parentId: target.parentId,
    insertBeforeTaskId:
      target.kind === "before" ? target.taskId : getNextSiblingId(detail.groups, target.groupId, target.parentId, target.taskId, movedTask.id)
  };
}

function isSameTaskPosition(task: Task, input: TaskMoveInput) {
  return task.groupId === input.groupId && task.parentId === input.parentId && input.insertBeforeTaskId === task.id;
}

function isDescendant(task: Task, candidateId: number): boolean {
  return task.children.some((child) => child.id === candidateId || isDescendant(child, candidateId));
}

function getNextSiblingId(
  groups: TaskGroup[],
  groupId: number,
  parentId: number | null,
  afterTaskId: number,
  excludeTaskId: number
) {
  const siblings = getSiblingTasks(groups, groupId, parentId).filter((task) => task.id !== excludeTaskId);
  const index = siblings.findIndex((task) => task.id === afterTaskId);
  return index >= 0 ? siblings[index + 1]?.id ?? null : null;
}

function getSiblingTasks(groups: TaskGroup[], groupId: number, parentId: number | null) {
  if (parentId === null) {
    return groups.find((group) => group.id === groupId)?.tasks ?? [];
  }
  return findTaskById(groups, parentId)?.children ?? [];
}

function nextTaskStatus(status: TaskStatus): TaskStatus {
  if (status === "open") return "completed";
  if (status === "completed") return "abandoned";
  return "open";
}

function formatSchedule(schedule?: ScheduleTime) {
  if (!schedule) return "";
  return [schedule.dateText, schedule.weekday, schedule.startTime && schedule.endTime ? `${schedule.startTime}-${schedule.endTime}` : null]
    .filter(Boolean)
    .join(" ");
}

function nextWeekLabel(weeks: Week[]) {
  const max = weeks.reduce((value, week) => {
    const match = week.label.match(/week\s+(\d+)/i);
    return Math.max(value, match ? Number.parseInt(match[1], 10) : 0);
  }, 0);
  return `week ${max + 1}`;
}
