# Recorder 日程管理

本地运行的个人周计划与日程管理应用。前端使用 React + Vite，后端使用 Express + SQLite，`hisrotry_plan.md` 用作历史计划导入来源。

## 功能

- 按周管理任务，支持新增、编辑、删除周计划。
- 任务支持多级子任务、完成/废弃状态、备注、链接和日程事件展示。
- 支持未完成任务顺延到下一周。
- 支持从历史 Markdown 重新导入样例数据。
- 支持任务拖拽移动：
  - 同级任务可拖拽调整顺序。
  - 任务可拖入其他任务下成为子任务。
  - 任务可跨任务组移动。
  - 拖拽任务会携带全部子任务一起移动，并保持子任务内部层级。
  - 每个任务栏左侧拖拽时会出现一级任务投放区，可将子任务提升为一级任务。

## 运行

```bash
npm install
npm run dev
```

网页端默认地址：

```text
http://localhost:5173/
```

API 默认地址：

```text
http://localhost:3001/
```

## 常用命令

```bash
npm test
npm run build
npm run import:history
```

`npm test` 会运行 Markdown 解析测试和任务移动规则测试。移动测试使用临时 SQLite 文件，不会修改 `data/recorder.sqlite`。

## 数据

- SQLite 文件：`data/recorder.sqlite`
- 历史导入文件：`hisrotry_plan.md`
- 可通过环境变量 `RECORDER_DB_PATH` 指定 SQLite 文件路径，便于测试或本地隔离数据。

## API

主要接口：

- `GET /api/weeks`：获取周列表。
- `GET /api/weeks/:id`：获取周详情。
- `POST /api/weeks`：创建周。
- `PATCH /api/weeks/:id`：更新周信息。
- `DELETE /api/weeks/:id`：删除周及其任务。
- `POST /api/weeks/:id/rollover`：顺延未完成任务。
- `POST /api/tasks`：创建任务。
- `PATCH /api/tasks/:id`：更新任务标题、备注等信息。
- `PATCH /api/tasks/:id/status`：切换任务状态。
- `PATCH /api/tasks/:id/move`：移动任务树。
- `DELETE /api/tasks/:id`：删除任务。
- 导出接口预留：`/api/export/markdown`、`/api/export/json`

任务移动请求体：

```ts
{
  weekId: number;
  groupId: number;
  parentId: number | null;
  insertBeforeTaskId: number | null;
}
```

移动接口会校验目标周、目标任务组、父任务和插入位置，禁止把任务移动到自身或自身后代下面。跨任务组移动时，整棵子任务树会同步更新任务组。
