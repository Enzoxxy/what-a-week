# Recorder 日程管理

本地运行的个人周计划与日程管理应用。主数据存储为 SQLite，`hisrotry_plan.md` 用作历史计划导入来源。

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

## 数据

- SQLite 文件：`data/recorder.sqlite`
- 历史导入文件：`hisrotry_plan.md`
- 导出接口预留：`/api/export/markdown`、`/api/export/json`
