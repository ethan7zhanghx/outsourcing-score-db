#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Member management mutations with detailed change logs and rollback."""

import argparse
import json
import shutil
import sqlite3
import sys
import uuid
from datetime import datetime
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "scores.db"


def now_text():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def ensure_schema(conn):
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS employee_infoflow_links (
            link_id INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_id INTEGER NOT NULL UNIQUE,
            infoflow_url TEXT NOT NULL,
            source_file TEXT,
            imported_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            FOREIGN KEY (employee_id) REFERENCES employees(employee_id)
        )
        """
    )
    conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_employee_infoflow_links_employee_id
        ON employee_infoflow_links(employee_id)
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS db_change_batches (
            batch_id TEXT PRIMARY KEY,
            operation TEXT NOT NULL,
            description TEXT,
            operator TEXT,
            backup_path TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            rolled_back_at TEXT,
            rollback_batch_id TEXT
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS db_change_entries (
            entry_id INTEGER PRIMARY KEY AUTOINCREMENT,
            batch_id TEXT NOT NULL,
            table_name TEXT NOT NULL,
            pk_column TEXT NOT NULL,
            record_pk TEXT NOT NULL,
            action TEXT NOT NULL,
            before_value TEXT,
            after_value TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            FOREIGN KEY (batch_id) REFERENCES db_change_batches(batch_id)
        )
        """
    )
    conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_db_change_entries_batch_id
        ON db_change_entries(batch_id, entry_id)
        """
    )


def backup_database(db_path, batch_id):
    db_path = Path(db_path).resolve()
    backup_dir = db_path.parent / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    backup_path = backup_dir / f"{db_path.stem}.before.{batch_id}.db"
    if db_path.exists():
        shutil.copy2(db_path, backup_path)
    return str(backup_path)


def connect(db_path):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    ensure_schema(conn)
    conn.commit()
    return conn


def row_dict(row):
    if row is None:
        return None
    return {key: row[key] for key in row.keys()}


def json_dump(value):
    if value is None:
        return None
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


def fetch_by_pk(conn, table_name, pk_column, pk_value):
    return row_dict(
        conn.execute(
            f"SELECT * FROM {table_name} WHERE {pk_column} = ?",
            (pk_value,),
        ).fetchone()
    )


def record_change(conn, batch_id, table_name, pk_column, pk_value, action, before, after):
    conn.execute(
        """
        INSERT INTO db_change_entries(
            batch_id, table_name, pk_column, record_pk, action, before_value, after_value
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            batch_id,
            table_name,
            pk_column,
            str(pk_value),
            action,
            json_dump(before),
            json_dump(after),
        ),
    )


def create_batch(conn, batch_id, operation, operator, description, backup_path):
    conn.execute(
        """
        INSERT INTO db_change_batches(batch_id, operation, description, operator, backup_path)
        VALUES (?, ?, ?, ?, ?)
        """,
        (batch_id, operation, description, operator, backup_path),
    )


def run_mutation(db_path, operation, operator, description, mutator):
    batch_id = f"{datetime.now().strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:8]}"
    backup_path = backup_database(db_path, batch_id)
    conn = connect(db_path)
    try:
        conn.execute("BEGIN")
        create_batch(conn, batch_id, operation, operator, description, backup_path)
        result = mutator(conn, batch_id)
        conn.commit()
        result.update({"batch_id": batch_id, "backup_path": backup_path})
        return result
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def require_payload_value(payload, key):
    value = payload.get(key)
    if value is None or value == "":
        raise ValueError(f"缺少必需字段：{key}")
    return value


def get_group_leader(conn, group_id, month_id):
    row = conn.execute(
        """
        SELECT leader_name FROM group_month_config
        WHERE group_id = ? AND month_id = ?
        """,
        (group_id, month_id),
    ).fetchone()
    return row["leader_name"] if row else None


def month_effective_date(conn, month_id):
    row = conn.execute("SELECT year, month FROM months WHERE month_id = ?", (month_id,)).fetchone()
    if not row:
        raise ValueError(f"月份不存在：{month_id}")
    return f"{row['year']}-{int(row['month']):02d}-01"


def insert_personnel_change(conn, batch_id, values):
    cur = conn.execute(
        """
        INSERT INTO personnel_changes(
            employee_id, change_type, from_group_id, to_group_id,
            from_leader, to_leader, effective_date, note
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            values["employee_id"],
            values["change_type"],
            values.get("from_group_id"),
            values.get("to_group_id"),
            values.get("from_leader"),
            values.get("to_leader"),
            values["effective_date"],
            values.get("note"),
        ),
    )
    pk = cur.lastrowid
    record_change(
        conn,
        batch_id,
        "personnel_changes",
        "change_id",
        pk,
        "insert",
        None,
        fetch_by_pk(conn, "personnel_changes", "change_id", pk),
    )
    return pk


def add_employee(db_path, payload):
    name = str(require_payload_value(payload, "name")).strip()
    email = str(payload.get("email") or "").strip()
    month_id = int(require_payload_value(payload, "month_id"))
    group_id = int(require_payload_value(payload, "group_id"))
    infoflow_url = str(payload.get("infoflow_url") or "").strip()
    operator = str(payload.get("operator") or "local").strip()
    note = str(payload.get("note") or "").strip()

    def mutator(conn, batch_id):
        if email:
            duplicate = conn.execute(
                "SELECT employee_id FROM employees WHERE lower(email) = lower(?)",
                (email,),
            ).fetchone()
            if duplicate:
                raise ValueError(f"邮箱已存在：{email}")

        cur = conn.execute(
            "INSERT INTO employees(name, email, status, resign_date) VALUES (?, ?, 'active', NULL)",
            (name, email or None),
        )
        employee_id = cur.lastrowid
        record_change(
            conn,
            batch_id,
            "employees",
            "employee_id",
            employee_id,
            "insert",
            None,
            fetch_by_pk(conn, "employees", "employee_id", employee_id),
        )

        cur = conn.execute(
            """
            INSERT INTO employee_month_group(employee_id, month_id, group_id)
            VALUES (?, ?, ?)
            """,
            (employee_id, month_id, group_id),
        )
        assignment_id = cur.lastrowid
        record_change(
            conn,
            batch_id,
            "employee_month_group",
            "assignment_id",
            assignment_id,
            "insert",
            None,
            fetch_by_pk(conn, "employee_month_group", "assignment_id", assignment_id),
        )

        link_id = None
        if infoflow_url:
            link_id = _upsert_infoflow_link_in_transaction(
                conn,
                batch_id,
                employee_id,
                infoflow_url,
                source_file="member-management",
            )

        insert_personnel_change(
            conn,
            batch_id,
            {
                "employee_id": employee_id,
                "change_type": "join",
                "from_group_id": None,
                "to_group_id": group_id,
                "from_leader": None,
                "to_leader": get_group_leader(conn, group_id, month_id),
                "effective_date": payload.get("effective_date") or month_effective_date(conn, month_id),
                "note": note or "新增成员",
            },
        )

        return {"employee_id": employee_id, "assignment_id": assignment_id, "link_id": link_id}

    return run_mutation(db_path, "add_employee", operator, f"新增成员：{name}", mutator)


def assign_employee_group(db_path, payload):
    employee_id = int(require_payload_value(payload, "employee_id"))
    month_id = int(require_payload_value(payload, "month_id"))
    group_id = int(require_payload_value(payload, "group_id"))
    operator = str(payload.get("operator") or "local").strip()
    note = str(payload.get("note") or "").strip()

    def mutator(conn, batch_id):
        current = conn.execute(
            """
            SELECT * FROM employee_month_group
            WHERE employee_id = ? AND month_id = ?
            """,
            (employee_id, month_id),
        ).fetchone()
        from_group_id = current["group_id"] if current else None

        if current:
            before = row_dict(current)
            conn.execute(
                "UPDATE employee_month_group SET group_id = ? WHERE assignment_id = ?",
                (group_id, current["assignment_id"]),
            )
            after = fetch_by_pk(conn, "employee_month_group", "assignment_id", current["assignment_id"])
            record_change(
                conn,
                batch_id,
                "employee_month_group",
                "assignment_id",
                current["assignment_id"],
                "update",
                before,
                after,
            )
            assignment_id = current["assignment_id"]
        else:
            cur = conn.execute(
                """
                INSERT INTO employee_month_group(employee_id, month_id, group_id)
                VALUES (?, ?, ?)
                """,
                (employee_id, month_id, group_id),
            )
            assignment_id = cur.lastrowid
            record_change(
                conn,
                batch_id,
                "employee_month_group",
                "assignment_id",
                assignment_id,
                "insert",
                None,
                fetch_by_pk(conn, "employee_month_group", "assignment_id", assignment_id),
            )

        insert_personnel_change(
            conn,
            batch_id,
            {
                "employee_id": employee_id,
                "change_type": "group_change",
                "from_group_id": from_group_id,
                "to_group_id": group_id,
                "from_leader": get_group_leader(conn, from_group_id, month_id) if from_group_id else None,
                "to_leader": get_group_leader(conn, group_id, month_id),
                "effective_date": payload.get("effective_date") or month_effective_date(conn, month_id),
                "note": note or "调整分组",
            },
        )

        return {"employee_id": employee_id, "assignment_id": assignment_id}

    return run_mutation(db_path, "assign_employee_group", operator, f"调整成员分组：{employee_id}", mutator)


def mark_employee_resigned(db_path, payload):
    employee_id = int(require_payload_value(payload, "employee_id"))
    resign_date = str(require_payload_value(payload, "resign_date")).strip()
    operator = str(payload.get("operator") or "local").strip()
    note = str(payload.get("note") or "").strip()

    def mutator(conn, batch_id):
        before = fetch_by_pk(conn, "employees", "employee_id", employee_id)
        if not before:
            raise ValueError(f"员工不存在：{employee_id}")

        conn.execute(
            "UPDATE employees SET status = 'resigned', resign_date = ? WHERE employee_id = ?",
            (resign_date, employee_id),
        )
        after = fetch_by_pk(conn, "employees", "employee_id", employee_id)
        record_change(
            conn,
            batch_id,
            "employees",
            "employee_id",
            employee_id,
            "update",
            before,
            after,
        )

        insert_personnel_change(
            conn,
            batch_id,
            {
                "employee_id": employee_id,
                "change_type": "resigned",
                "from_group_id": None,
                "to_group_id": None,
                "from_leader": None,
                "to_leader": None,
                "effective_date": resign_date,
                "note": note or "标记离职",
            },
        )

        return {"employee_id": employee_id}

    return run_mutation(db_path, "mark_employee_resigned", operator, f"标记离职：{employee_id}", mutator)


def _upsert_infoflow_link_in_transaction(conn, batch_id, employee_id, infoflow_url, source_file=None):
    existing = conn.execute(
        "SELECT * FROM employee_infoflow_links WHERE employee_id = ?",
        (employee_id,),
    ).fetchone()

    if existing:
        before = row_dict(existing)
        conn.execute(
            """
            UPDATE employee_infoflow_links
            SET infoflow_url = ?, source_file = ?, updated_at = datetime('now', 'localtime')
            WHERE link_id = ?
            """,
            (infoflow_url, source_file, existing["link_id"]),
        )
        after = fetch_by_pk(conn, "employee_infoflow_links", "link_id", existing["link_id"])
        record_change(
            conn,
            batch_id,
            "employee_infoflow_links",
            "link_id",
            existing["link_id"],
            "update",
            before,
            after,
        )
        return existing["link_id"]

    cur = conn.execute(
        """
        INSERT INTO employee_infoflow_links(employee_id, infoflow_url, source_file)
        VALUES (?, ?, ?)
        """,
        (employee_id, infoflow_url, source_file),
    )
    link_id = cur.lastrowid
    record_change(
        conn,
        batch_id,
        "employee_infoflow_links",
        "link_id",
        link_id,
        "insert",
        None,
        fetch_by_pk(conn, "employee_infoflow_links", "link_id", link_id),
    )
    return link_id


def upsert_infoflow_link(db_path, payload):
    employee_id = int(require_payload_value(payload, "employee_id"))
    infoflow_url = str(require_payload_value(payload, "infoflow_url")).strip()
    operator = str(payload.get("operator") or "local").strip()
    source_file = str(payload.get("source_file") or "member-management").strip()

    def mutator(conn, batch_id):
        employee = fetch_by_pk(conn, "employees", "employee_id", employee_id)
        if not employee:
            raise ValueError(f"员工不存在：{employee_id}")
        link_id = _upsert_infoflow_link_in_transaction(conn, batch_id, employee_id, infoflow_url, source_file)
        return {"employee_id": employee_id, "link_id": link_id}

    return run_mutation(db_path, "upsert_infoflow_link", operator, f"更新如流链接：{employee_id}", mutator)


def restore_row(conn, table_name, pk_column, data):
    columns = list(data.keys())
    if not columns:
        return
    non_pk = [column for column in columns if column != pk_column]
    assignments = ", ".join(f"{column} = ?" for column in non_pk)
    values = [data[column] for column in non_pk]
    values.append(data[pk_column])
    conn.execute(
        f"UPDATE {table_name} SET {assignments} WHERE {pk_column} = ?",
        values,
    )


def insert_row(conn, table_name, data):
    columns = list(data.keys())
    placeholders = ", ".join("?" for _ in columns)
    column_sql = ", ".join(columns)
    conn.execute(
        f"INSERT INTO {table_name}({column_sql}) VALUES ({placeholders})",
        [data[column] for column in columns],
    )


def rollback_batch(db_path, batch_id, operator="local"):
    rollback_id = f"rollback-{datetime.now().strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:8]}"
    backup_path = backup_database(db_path, rollback_id)
    conn = connect(db_path)
    try:
        conn.execute("BEGIN")
        batch = conn.execute(
            "SELECT * FROM db_change_batches WHERE batch_id = ?",
            (batch_id,),
        ).fetchone()
        if not batch:
            raise ValueError(f"找不到 batch：{batch_id}")
        if batch["rolled_back_at"]:
            raise ValueError(f"batch 已回滚：{batch_id}")

        create_batch(
            conn,
            rollback_id,
            "rollback",
            operator,
            f"回滚 batch：{batch_id}",
            backup_path,
        )

        entries = conn.execute(
            """
            SELECT * FROM db_change_entries
            WHERE batch_id = ?
            ORDER BY entry_id DESC
            """,
            (batch_id,),
        ).fetchall()

        for entry in entries:
            table_name = entry["table_name"]
            pk_column = entry["pk_column"]
            record_pk = entry["record_pk"]
            before = json.loads(entry["before_value"]) if entry["before_value"] else None

            if entry["action"] == "insert":
                conn.execute(f"DELETE FROM {table_name} WHERE {pk_column} = ?", (record_pk,))
            elif entry["action"] == "update":
                if before is None:
                    conn.execute(f"DELETE FROM {table_name} WHERE {pk_column} = ?", (record_pk,))
                else:
                    restore_row(conn, table_name, pk_column, before)
            elif entry["action"] == "delete":
                if before is not None:
                    insert_row(conn, table_name, before)
            else:
                raise ValueError(f"未知变更动作：{entry['action']}")

        conn.execute(
            """
            UPDATE db_change_batches
            SET rolled_back_at = ?, rollback_batch_id = ?
            WHERE batch_id = ?
            """,
            (now_text(), rollback_id, batch_id),
        )
        conn.commit()
        return {
            "batch_id": rollback_id,
            "rolled_back_batch_id": batch_id,
            "entries_reverted": len(entries),
            "backup_path": backup_path,
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def read_manage_summary(db_path, month_id=None, search=None, status="all"):
    conn = connect(db_path)
    try:
        months = [
            dict(row)
            for row in conn.execute(
                """
                SELECT month_id, year, month, COALESCE(label, year || '-' || month) AS label
                FROM months
                ORDER BY year, month
                """
            ).fetchall()
        ]
        if month_id is None and months:
            month_id = months[-1]["month_id"]

        teams = [
            dict(row)
            for row in conn.execute(
                """
                SELECT team_id, team_name
                FROM teams
                ORDER BY team_id
                """
            ).fetchall()
        ]
        groups = [
            dict(row)
            for row in conn.execute(
                """
                SELECT
                    g.group_id,
                    g.group_name,
                    gc.month_id,
                    gc.leader_name,
                    t.team_id,
                    t.team_name,
                    COUNT(emg.employee_id) AS member_count
                FROM groups_tbl g
                JOIN group_month_config gc ON gc.group_id = g.group_id
                JOIN teams t ON t.team_id = gc.team_id
                LEFT JOIN employee_month_group emg
                       ON emg.group_id = g.group_id
                      AND emg.month_id = gc.month_id
                WHERE gc.month_id = ?
                GROUP BY g.group_id, gc.month_id, t.team_id
                ORDER BY t.team_id, g.group_id
                """,
                (month_id,),
            ).fetchall()
        ]

        clauses = []
        params = [month_id]
        if status != "all":
            clauses.append("e.status = ?")
            params.append(status)
        if search:
            clauses.append("(e.name LIKE ? OR e.email LIKE ?)")
            params.extend([f"%{search}%", f"%{search}%"])
        where_extra = (" AND " + " AND ".join(clauses)) if clauses else ""

        employees = [
            dict(row)
            for row in conn.execute(
                f"""
                SELECT
                    e.employee_id,
                    e.name,
                    e.email,
                    e.status,
                    e.resign_date,
                    emg.assignment_id,
                    emg.month_id,
                    emg.group_id,
                    g.group_name,
                    gc.leader_name,
                    l.infoflow_url
                FROM employees e
                LEFT JOIN employee_month_group emg
                       ON emg.employee_id = e.employee_id
                      AND emg.month_id = ?
                LEFT JOIN groups_tbl g ON g.group_id = emg.group_id
                LEFT JOIN group_month_config gc
                       ON gc.group_id = emg.group_id
                      AND gc.month_id = emg.month_id
                LEFT JOIN employee_infoflow_links l ON l.employee_id = e.employee_id
                WHERE 1=1 {where_extra}
                ORDER BY
                    CASE WHEN emg.group_id IS NULL THEN 1 ELSE 0 END,
                    emg.group_id,
                    e.status,
                    e.name
                """,
                params,
            ).fetchall()
        ]

        batches = [
            dict(row)
            for row in conn.execute(
                """
                SELECT
                    batch_id, operation, description, operator, backup_path,
                    created_at, rolled_back_at, rollback_batch_id
                FROM db_change_batches
                ORDER BY created_at DESC
                LIMIT 30
                """
            ).fetchall()
        ]

        return {
            "selected_month_id": month_id,
            "months": months,
            "teams": teams,
            "groups": groups,
            "employees": employees,
            "recent_batches": batches,
        }
    finally:
        conn.close()


ACTION_MAP = {
    "summary": lambda db_path, payload: read_manage_summary(
        db_path,
        month_id=payload.get("month_id"),
        search=payload.get("search"),
        status=payload.get("status", "all"),
    ),
    "add-employee": add_employee,
    "assign-group": assign_employee_group,
    "mark-resigned": mark_employee_resigned,
    "upsert-infoflow": upsert_infoflow_link,
    "rollback": lambda db_path, payload: rollback_batch(
        db_path,
        require_payload_value(payload, "batch_id"),
        operator=payload.get("operator", "local"),
    ),
}


def main():
    parser = argparse.ArgumentParser(description="本地成员管理")
    parser.add_argument("action", choices=sorted(ACTION_MAP.keys()))
    parser.add_argument("--db", default=str(DEFAULT_DB))
    parser.add_argument("--payload-json", help="JSON payload; omitted means read stdin")
    args = parser.parse_args()

    if args.payload_json:
        payload = json.loads(args.payload_json)
    else:
        raw = sys.stdin.read().strip()
        payload = json.loads(raw) if raw else {}

    result = ACTION_MAP[args.action](args.db, payload)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
