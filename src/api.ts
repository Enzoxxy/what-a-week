import type { Task, TaskMoveInput, TaskStatus, Week, WeekDetail } from "./types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    },
    ...init
  });

  if (!response.ok) {
    const message = await response.text();
    let parsedError = "";
    try {
      const parsed = JSON.parse(message) as { error?: string };
      parsedError = parsed.error ?? "";
    } catch {
      // Fall through to the raw response text when the body is not JSON.
    }
    throw new Error(parsedError || message || response.statusText);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export const api = {
  weeks: () => request<Week[]>("/api/weeks"),
  week: (id: number) => request<WeekDetail>(`/api/weeks/${id}`),
  createWeek: (label: string) =>
    request<WeekDetail>("/api/weeks", {
      method: "POST",
      body: JSON.stringify({ label })
    }),
  updateWeek: (id: number, input: Partial<Pick<Week, "label" | "title" | "rangeText" | "sortOrder">>) =>
    request<WeekDetail>(`/api/weeks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  deleteWeek: (id: number) =>
    request<void>(`/api/weeks/${id}`, {
      method: "DELETE"
    }),
  importHistory: () =>
    request<{ importedWeeks: number; weeks: Week[] }>("/api/import/history-plan", {
      method: "POST",
      body: JSON.stringify({ mode: "replace" })
    }),
  rollover: (id: number) =>
    request<WeekDetail>(`/api/weeks/${id}/rollover`, {
      method: "POST"
    }),
  createTask: (input: { weekId: number; groupId: number; parentId?: number | null; title: string; note?: string }) =>
    request<Task>("/api/tasks", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  updateTask: (id: number, input: Partial<{ title: string; note: string }>) =>
    request<Task>(`/api/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  setTaskStatus: (id: number, status: TaskStatus) =>
    request<Task>(`/api/tasks/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    }),
  moveTask: (id: number, input: TaskMoveInput) =>
    request<Task>(`/api/tasks/${id}/move`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  deleteTask: (id: number) =>
    request<void>(`/api/tasks/${id}`, {
      method: "DELETE"
    })
};
