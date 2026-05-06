import { Check, ChevronRight, Clock3, Link2, Plus, RefreshCcw, RotateCcw, Trash2, X } from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import type { ScheduleTime, Task, TaskGroup, TaskStatus, Week, WeekDetail } from "./types";

export function App() {
  const [weeks, setWeeks] = useState<Week[]>([]);
  const [selectedWeekId, setSelectedWeekId] = useState<number | null>(null);
  const [detail, setDetail] = useState<WeekDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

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
              <div className="group-stack">
                {detail.groups.map((group) => (
                  <TaskGroupView
                    key={group.id}
                    group={group}
                    onCreateTask={(title, note, parentId) => createTask(group, title, note, parentId)}
                    onToggle={toggleTask}
                    onUpdate={updateTask}
                    onDelete={removeTask}
                  />
                ))}
              </div>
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
  onCreateTask,
  onToggle,
  onUpdate,
  onDelete
}: {
  group: TaskGroup;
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
        {group.tasks.length === 0 && <div className="empty-state compact">暂无任务</div>}
        {group.tasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            group={group}
            level={0}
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
  onCreateTask,
  onToggle,
  onUpdate,
  onDelete
}: {
  task: Task;
  group: TaskGroup;
  level: number;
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
    <div className="task-node" style={{ "--level": level } as React.CSSProperties}>
      <div className={`task-row ${task.status === "completed" ? "done" : ""} ${task.status === "abandoned" ? "abandoned" : ""}`}>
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
      </div>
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
            onCreateTask={onCreateTask}
            onToggle={onToggle}
            onUpdate={onUpdate}
            onDelete={onDelete}
          />
        ))}
    </div>
  );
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
