CREATE TABLE months (
            month_id   INTEGER PRIMARY KEY AUTOINCREMENT,
            year       INTEGER NOT NULL,
            month      INTEGER NOT NULL,
            label      TEXT,
            UNIQUE (year, month)
        );
CREATE TABLE sqlite_sequence(name,seq);
CREATE TABLE teams (
            team_id    INTEGER PRIMARY KEY AUTOINCREMENT,
            team_name  TEXT NOT NULL UNIQUE
        );
CREATE TABLE projects (
            project_id   INTEGER PRIMARY KEY AUTOINCREMENT,
            project_name TEXT NOT NULL,
            project_url  TEXT,
            month_id     INTEGER NOT NULL, annotation_type_id INTEGER, has_quality_check INTEGER NOT NULL DEFAULT 0, check_mode TEXT NOT NULL DEFAULT 'full',
            FOREIGN KEY (month_id) REFERENCES months(month_id)
        );
CREATE TABLE exams (
            exam_id   INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_name TEXT NOT NULL,
            exam_url  TEXT,
            month_id  INTEGER NOT NULL,
            FOREIGN KEY (month_id) REFERENCES months(month_id)
        );
CREATE TABLE employee_exam_records (
            record_id   INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_id INTEGER NOT NULL,
            exam_id     INTEGER NOT NULL,
            accuracy_rate REAL,
            score         REAL,
            UNIQUE (employee_id, exam_id),
            FOREIGN KEY (employee_id) REFERENCES employees(employee_id),
            FOREIGN KEY (exam_id)     REFERENCES exams(exam_id)
        );
CREATE TABLE employee_monthly_scores (
            summary_id          INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_id         INTEGER NOT NULL,
            month_id            INTEGER NOT NULL,
            practice_score      REAL DEFAULT 0,
            exam_score          REAL DEFAULT 0,
            project_score       REAL DEFAULT 0,
            ranking_bonus       REAL DEFAULT 0,
            ranking_deduction   REAL DEFAULT 0,
            total_score         REAL,
            rating              TEXT,
            overall_accuracy_rate REAL,
            annotation_count    INTEGER, manual_reward REAL DEFAULT 0,
            UNIQUE (employee_id, month_id),
            FOREIGN KEY (employee_id) REFERENCES employees(employee_id),
            FOREIGN KEY (month_id)    REFERENCES months(month_id)
        );
CREATE TABLE group_month_config (
    config_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id     INTEGER NOT NULL,
    month_id     INTEGER NOT NULL,
    team_id      INTEGER NOT NULL,
    leader_name  TEXT,
    UNIQUE (group_id, month_id),
    FOREIGN KEY (group_id)  REFERENCES groups_tbl(group_id),
    FOREIGN KEY (month_id)  REFERENCES months(month_id),
    FOREIGN KEY (team_id)   REFERENCES teams(team_id)
);
CREATE TABLE employee_month_group (
    assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id   INTEGER NOT NULL,
    month_id      INTEGER NOT NULL,
    group_id      INTEGER NOT NULL,
    UNIQUE (employee_id, month_id),
    FOREIGN KEY (employee_id) REFERENCES employees(employee_id),
    FOREIGN KEY (month_id)    REFERENCES months(month_id),
    FOREIGN KEY (group_id)    REFERENCES groups_tbl(group_id)
);
CREATE TABLE groups_tbl (
    group_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    group_name TEXT NOT NULL UNIQUE
);
CREATE TABLE employees (
    employee_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    email       TEXT
, status TEXT NOT NULL DEFAULT 'active', resign_date TEXT);
CREATE TABLE employee_project_records (
            record_id              INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_id            INTEGER NOT NULL,
            project_id             INTEGER NOT NULL,
            role                   TEXT NOT NULL DEFAULT 'annotator',
            total_items            REAL,
            correct_items          REAL,
            accuracy_rate          REAL,
            base_score             REAL,
            severe_error_deduction REAL DEFAULT 0,
            actual_score           REAL,
            participated           INTEGER DEFAULT 1,
            note                   TEXT,
            UNIQUE (employee_id, project_id, role),
            FOREIGN KEY (employee_id) REFERENCES employees(employee_id),
            FOREIGN KEY (project_id)  REFERENCES projects(project_id)
        );
CREATE TABLE annotation_types (
            type_id     INTEGER PRIMARY KEY AUTOINCREMENT,
            type_name   TEXT NOT NULL UNIQUE,
            description TEXT
        );
CREATE TABLE practices (
            practice_id   INTEGER PRIMARY KEY AUTOINCREMENT,
            practice_name TEXT NOT NULL,
            practice_url  TEXT,
            month_id      INTEGER NOT NULL,
            FOREIGN KEY (month_id) REFERENCES months(month_id)
        );
CREATE TABLE employee_practice_records (
            record_id     INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_id   INTEGER NOT NULL,
            practice_id   INTEGER NOT NULL,
            accuracy_rate REAL,
            score         REAL,
            UNIQUE (employee_id, practice_id),
            FOREIGN KEY (employee_id) REFERENCES employees(employee_id),
            FOREIGN KEY (practice_id) REFERENCES practices(practice_id)
        );
CREATE TABLE project_items (
            item_id              INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id           INTEGER NOT NULL,
            item_no              INTEGER,
            question_id          TEXT,
            question             TEXT,
            original_question    TEXT,
            response             TEXT,
            rag_content          TEXT,
            rag_has_correct_fact INTEGER,
            rag_has_error_info   INTEGER,
            FOREIGN KEY (project_id) REFERENCES projects(project_id)
        );
CREATE TABLE item_annotation_records (
            record_id       INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id         INTEGER NOT NULL,
            employee_id     INTEGER NOT NULL,
            role            TEXT NOT NULL,
            score           REAL,
            reason          TEXT,
            error_type      TEXT,
            is_correct      INTEGER,
            is_severe_error INTEGER NOT NULL DEFAULT 0,
            UNIQUE (item_id, employee_id, role),
            FOREIGN KEY (item_id)     REFERENCES project_items(item_id),
            FOREIGN KEY (employee_id) REFERENCES employees(employee_id)
        );
CREATE TABLE scoring_tiers (
            tier_id        INTEGER PRIMARY KEY AUTOINCREMENT,
            scope          TEXT NOT NULL,
            min_accuracy   REAL NOT NULL,
            max_accuracy   REAL,
            score          REAL NOT NULL,
            effective_from TEXT NOT NULL
        );
CREATE TABLE project_scoring_tiers (
            tier_id            INTEGER PRIMARY KEY AUTOINCREMENT,
            annotation_type_id INTEGER NOT NULL,
            min_accuracy       REAL NOT NULL,
            max_accuracy       REAL,
            score              REAL NOT NULL,
            effective_from     TEXT NOT NULL,
            FOREIGN KEY (annotation_type_id) REFERENCES annotation_types(type_id)
        );
CREATE TABLE severe_error_rules (
            rule_id        INTEGER PRIMARY KEY AUTOINCREMENT,
            role           TEXT NOT NULL,
            deduction      REAL NOT NULL,
            effective_from TEXT NOT NULL
        );
CREATE TABLE sampling_scoring_rules (
            rule_id        INTEGER PRIMARY KEY AUTOINCREMENT,
            situation      TEXT NOT NULL,
            role           TEXT NOT NULL,
            score          REAL NOT NULL,
            is_per_item    INTEGER NOT NULL DEFAULT 0,
            effective_from TEXT NOT NULL
        );
CREATE TABLE ranking_reward_rules (
            rule_id        INTEGER PRIMARY KEY AUTOINCREMENT,
            rank_from      INTEGER NOT NULL,
            rank_to        INTEGER,
            score          REAL NOT NULL,
            effective_from TEXT NOT NULL
        );
CREATE TABLE personnel_changes (
            change_id      INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_id    INTEGER NOT NULL,
            change_type    TEXT NOT NULL,
            from_group_id  INTEGER,
            to_group_id    INTEGER,
            from_leader    TEXT,
            to_leader      TEXT,
            effective_date TEXT NOT NULL,
            note           TEXT,
            recorded_at    TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            FOREIGN KEY (employee_id)   REFERENCES employees(employee_id),
            FOREIGN KEY (from_group_id) REFERENCES groups_tbl(group_id),
            FOREIGN KEY (to_group_id)   REFERENCES groups_tbl(group_id)
        );
CREATE TABLE rewards_penalties (
            rp_id       INTEGER PRIMARY KEY AUTOINCREMENT,
            month_id    INTEGER NOT NULL,
            employee_id INTEGER,
            group_id    INTEGER,
            rp_type     TEXT NOT NULL,
            amount      REAL NOT NULL,
            reason      TEXT,
            recorded_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            FOREIGN KEY (month_id)    REFERENCES months(month_id),
            FOREIGN KEY (employee_id) REFERENCES employees(employee_id),
            FOREIGN KEY (group_id)    REFERENCES groups_tbl(group_id)
        );
CREATE TABLE operation_logs (
            log_id       INTEGER PRIMARY KEY AUTOINCREMENT,
            operator     TEXT,
            operation    TEXT NOT NULL,
            table_name   TEXT,
            record_id    INTEGER,
            before_value TEXT,
            after_value  TEXT,
            operated_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
        );
CREATE TABLE employee_sampling_records (
    record_id              INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id            INTEGER NOT NULL,
    project_id             INTEGER NOT NULL,
    role                   TEXT NOT NULL DEFAULT 'annotator',
    result_situation       TEXT,
    severe_error_count     INTEGER NOT NULL DEFAULT 0,
    base_score             REAL,
    severe_error_deduction REAL DEFAULT 0,
    actual_score           REAL,
    note                   TEXT, total_items  REAL, correct_items REAL, accuracy_rate REAL,
    UNIQUE (employee_id, project_id, role),
    FOREIGN KEY (employee_id) REFERENCES employees(employee_id),
    FOREIGN KEY (project_id)  REFERENCES projects(project_id)
);
