import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export const projectRoot = path.resolve(new URL("..", import.meta.url).pathname);
const defaultDbPath = path.join(projectRoot, "data", "recorder.sqlite");
export const dbPath = process.env.RECORDER_DB_PATH || defaultDbPath;
export const dataDir = path.dirname(dbPath);
export const historyPlanPath = path.join(projectRoot, "hisrotry_plan.md");

let db: Database.Database | null = null;

export function getDb() {
  if (!db) {
    fs.mkdirSync(dataDir, { recursive: true });
    db = new Database(dbPath);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    migrate(db);
  }
  return db;
}

function migrate(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS weeks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      range_text TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS task_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      week_id INTEGER NOT NULL,
      key TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(week_id, key),
      FOREIGN KEY (week_id) REFERENCES weeks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      week_id INTEGER NOT NULL,
      group_id INTEGER NOT NULL,
      parent_id INTEGER,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('open', 'completed', 'abandoned')),
      origin TEXT NOT NULL DEFAULT 'manual',
      note TEXT NOT NULL DEFAULT '',
      raw_text TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_schedule INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (week_id) REFERENCES weeks(id) ON DELETE CASCADE,
      FOREIGN KEY (group_id) REFERENCES task_groups(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS task_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS schedule_times (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL,
      date_text TEXT,
      weekday TEXT,
      start_time TEXT,
      end_time TEXT,
      raw_text TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );
  `);
  migrateTaskStatusConstraint(database);
  repairTaskChildForeignKeys(database);
  migrateStruckThroughTasks(database);
}

function migrateTaskStatusConstraint(database: Database.Database) {
  const row = database
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'tasks'")
    .get() as { sql: string } | undefined;
  if (!row?.sql || row.sql.includes("'abandoned'")) {
    return;
  }

  database.exec(`
    PRAGMA foreign_keys = OFF;
    PRAGMA legacy_alter_table = ON;

    ALTER TABLE tasks RENAME TO tasks_old;

    CREATE TABLE tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      week_id INTEGER NOT NULL,
      group_id INTEGER NOT NULL,
      parent_id INTEGER,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('open', 'completed', 'abandoned')),
      origin TEXT NOT NULL DEFAULT 'manual',
      note TEXT NOT NULL DEFAULT '',
      raw_text TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_schedule INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (week_id) REFERENCES weeks(id) ON DELETE CASCADE,
      FOREIGN KEY (group_id) REFERENCES task_groups(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    INSERT INTO tasks (
      id, week_id, group_id, parent_id, title, status, origin, note, raw_text,
      sort_order, is_schedule, created_at, updated_at
    )
    SELECT
      id, week_id, group_id, parent_id, title, status, origin, note, raw_text,
      sort_order, is_schedule, created_at, updated_at
    FROM tasks_old;

    DROP TABLE tasks_old;

    PRAGMA legacy_alter_table = OFF;
    PRAGMA foreign_keys = ON;
  `);
}

function repairTaskChildForeignKeys(database: Database.Database) {
  recreateChildTableIfNeeded(
    database,
    "task_links",
    `CREATE TABLE task_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    )`,
    "id, task_id, label, url"
  );
  recreateChildTableIfNeeded(
    database,
    "schedule_times",
    `CREATE TABLE schedule_times (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL,
      date_text TEXT,
      weekday TEXT,
      start_time TEXT,
      end_time TEXT,
      raw_text TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    )`,
    "id, task_id, date_text, weekday, start_time, end_time, raw_text"
  );
}

function recreateChildTableIfNeeded(
  database: Database.Database,
  tableName: string,
  createSql: string,
  columns: string
) {
  const row = database
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { sql: string } | undefined;
  if (!row?.sql || !row.sql.includes("tasks_old")) {
    return;
  }

  database.exec(`
    PRAGMA foreign_keys = OFF;
    ALTER TABLE ${tableName} RENAME TO ${tableName}_old;
    ${createSql};
    INSERT INTO ${tableName} (${columns}) SELECT ${columns} FROM ${tableName}_old;
    DROP TABLE ${tableName}_old;
    PRAGMA foreign_keys = ON;
  `);
}

function migrateStruckThroughTasks(database: Database.Database) {
  database
    .prepare(
      `UPDATE tasks
       SET status = 'abandoned', title = TRIM(REPLACE(title, '~~', '')), updated_at = CURRENT_TIMESTAMP
       WHERE raw_text LIKE '~~%'`
    )
    .run();
}
