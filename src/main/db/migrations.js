/**
 * 数据库迁移脚本清单。
 * 规则：只追加、不修改已发布的迁移；每个版本号只跑一次，由 migrations 表记录。
 */

export const MIGRATIONS = [
  {
    version: 1,
    name: 'init-core-tables',
    up(conn) {
      conn.exec(`
        CREATE TABLE questions (
          id               INTEGER PRIMARY KEY AUTOINCREMENT,
          type             TEXT NOT NULL,
          title            TEXT NOT NULL,
          content          TEXT NOT NULL,
          reference_answer TEXT,
          followups        TEXT,
          tags             TEXT,
          difficulty       INTEGER NOT NULL DEFAULT 2,
          source           TEXT DEFAULT 'builtin',
          favorite         INTEGER NOT NULL DEFAULT 0,
          created_at       TEXT NOT NULL,
          updated_at       TEXT NOT NULL
        );

        CREATE TABLE sessions (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          title         TEXT NOT NULL,
          config        TEXT,
          timer_enabled INTEGER NOT NULL DEFAULT 0,
          status        TEXT NOT NULL DEFAULT 'in_progress',
          started_at    TEXT NOT NULL,
          finished_at   TEXT,
          total_score   REAL,
          summary       TEXT
        );

        CREATE TABLE session_items (
          id                INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id        INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
          question_id       INTEGER REFERENCES questions(id) ON DELETE SET NULL,
          order_index       INTEGER NOT NULL,
          question_snapshot TEXT NOT NULL,
          answer_text       TEXT,
          answer_mode       TEXT DEFAULT 'keyboard',
          duration_sec      INTEGER DEFAULT 0,
          self_score        INTEGER,
          self_note         TEXT,
          ai_score          REAL,
          ai_detail         TEXT,
          ai_model          TEXT,
          created_at        TEXT NOT NULL
        );

        CREATE TABLE settings (
          key   TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE INDEX idx_questions_type ON questions(type);
        CREATE INDEX idx_session_items_session ON session_items(session_id);
      `)
    }
  },
  {
    version: 2,
    name: 'question-status',
    up(conn) {
      // active：正式题目；draft：AI 生成后待人工确认的草稿
      conn.exec(`
        ALTER TABLE questions ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
        CREATE INDEX idx_questions_status ON questions(status);
      `)
    }
  },
  {
    version: 3,
    name: 'quality-templates-plans',
    up(conn) {
      // 质量评分是题库的附加信息，题目被删除时一并消失，不需要单独表
      conn.exec(`
        ALTER TABLE questions ADD COLUMN quality_score REAL;
        ALTER TABLE questions ADD COLUMN quality_detail TEXT;
        ALTER TABLE questions ADD COLUMN quality_model TEXT;

        CREATE TABLE paper_templates (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          name       TEXT NOT NULL,
          config     TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE review_plans (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          name       TEXT NOT NULL,
          tag        TEXT,
          days       TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `)
    }
  },
  {
    version: 4,
    name: 'resumes',
    up(conn) {
      // 简历只保存解析出的纯文本与结构化信息，不保留原始文件
      conn.exec(`
        CREATE TABLE resumes (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          name       TEXT NOT NULL,
          file_name  TEXT,
          file_type  TEXT NOT NULL DEFAULT 'paste',
          source     TEXT NOT NULL DEFAULT 'upload',
          raw_text   TEXT NOT NULL,
          profile    TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE resume_matches (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          resume_id  INTEGER NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
          jd_text    TEXT NOT NULL,
          result     TEXT NOT NULL,
          ai_model   TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX idx_resume_matches_resume ON resume_matches(resume_id);
      `)
    }
  }
]
