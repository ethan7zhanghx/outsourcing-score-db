import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCRIPT_PATH = ROOT / "scripts" / "member_management.py"


def load_manager():
    spec = importlib.util.spec_from_file_location("member_management", SCRIPT_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def create_test_db(path):
    conn = sqlite3.connect(path)
    try:
        conn.executescript(
            """
            CREATE TABLE months (
                month_id INTEGER PRIMARY KEY AUTOINCREMENT,
                year INTEGER NOT NULL,
                month INTEGER NOT NULL,
                label TEXT,
                UNIQUE (year, month)
            );
            CREATE TABLE teams (
                team_id INTEGER PRIMARY KEY AUTOINCREMENT,
                team_name TEXT NOT NULL UNIQUE
            );
            CREATE TABLE groups_tbl (
                group_id INTEGER PRIMARY KEY AUTOINCREMENT,
                group_name TEXT NOT NULL UNIQUE
            );
            CREATE TABLE group_month_config (
                config_id INTEGER PRIMARY KEY AUTOINCREMENT,
                group_id INTEGER NOT NULL,
                month_id INTEGER NOT NULL,
                team_id INTEGER NOT NULL,
                leader_name TEXT,
                UNIQUE (group_id, month_id)
            );
            CREATE TABLE employees (
                employee_id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT,
                status TEXT NOT NULL DEFAULT 'active',
                resign_date TEXT
            );
            CREATE TABLE employee_month_group (
                assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                month_id INTEGER NOT NULL,
                group_id INTEGER NOT NULL,
                UNIQUE (employee_id, month_id)
            );
            CREATE TABLE personnel_changes (
                change_id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                change_type TEXT NOT NULL,
                from_group_id INTEGER,
                to_group_id INTEGER,
                from_leader TEXT,
                to_leader TEXT,
                effective_date TEXT NOT NULL,
                note TEXT,
                recorded_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
            );
            CREATE TABLE operation_logs (
                log_id INTEGER PRIMARY KEY AUTOINCREMENT,
                operator TEXT,
                operation TEXT NOT NULL,
                table_name TEXT,
                record_id INTEGER,
                before_value TEXT,
                after_value TEXT,
                operated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
            );
            """
        )
        conn.execute("INSERT INTO months(year, month, label) VALUES (2026, 6, '2026年6月')")
        conn.execute("INSERT INTO teams(team_name) VALUES ('一队')")
        conn.execute("INSERT INTO groups_tbl(group_name) VALUES ('一队1组')")
        conn.execute("INSERT INTO groups_tbl(group_name) VALUES ('一队2组')")
        conn.execute(
            "INSERT INTO group_month_config(group_id, month_id, team_id, leader_name) VALUES (1, 1, 1, '组长甲')"
        )
        conn.execute(
            "INSERT INTO group_month_config(group_id, month_id, team_id, leader_name) VALUES (2, 1, 1, '组长乙')"
        )
        conn.commit()
    finally:
        conn.close()


class MemberManagementTest(unittest.TestCase):
    def test_add_employee_writes_assignment_infoflow_log_and_rolls_back(self):
        manager = load_manager()
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "scores.db"
            create_test_db(db_path)

            result = manager.add_employee(
                db_path,
                {
                    "name": "新同学",
                    "email": "new@example.com",
                    "month_id": 1,
                    "group_id": 2,
                    "infoflow_url": "baidu://message?id=new",
                    "operator": "tester",
                    "note": "新增入组",
                },
            )

            self.assertIn("batch_id", result)
            employee_id = result["employee_id"]

            conn = sqlite3.connect(db_path)
            try:
                employee = conn.execute(
                    "SELECT name, email, status FROM employees WHERE employee_id=?",
                    (employee_id,),
                ).fetchone()
                assignment = conn.execute(
                    "SELECT group_id FROM employee_month_group WHERE employee_id=? AND month_id=1",
                    (employee_id,),
                ).fetchone()
                link = conn.execute(
                    "SELECT infoflow_url FROM employee_infoflow_links WHERE employee_id=?",
                    (employee_id,),
                ).fetchone()
                entry_count = conn.execute(
                    "SELECT COUNT(*) FROM db_change_entries WHERE batch_id=?",
                    (result["batch_id"],),
                ).fetchone()[0]
            finally:
                conn.close()

            self.assertEqual(employee, ("新同学", "new@example.com", "active"))
            self.assertEqual(assignment, (2,))
            self.assertEqual(link, ("baidu://message?id=new",))
            self.assertGreaterEqual(entry_count, 4)

            rollback = manager.rollback_batch(db_path, result["batch_id"], operator="tester")
            self.assertEqual(rollback["rolled_back_batch_id"], result["batch_id"])

            conn = sqlite3.connect(db_path)
            try:
                remaining = conn.execute(
                    "SELECT COUNT(*) FROM employees WHERE employee_id=?",
                    (employee_id,),
                ).fetchone()[0]
            finally:
                conn.close()
            self.assertEqual(remaining, 0)

    def test_assign_group_and_mark_resigned_are_reversible(self):
        manager = load_manager()
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "scores.db"
            create_test_db(db_path)

            conn = sqlite3.connect(db_path)
            try:
                conn.execute(
                    "INSERT INTO employees(name, email, status) VALUES ('张三', 'z@example.com', 'active')"
                )
                employee_id = conn.execute("SELECT employee_id FROM employees WHERE name='张三'").fetchone()[0]
                conn.execute(
                    "INSERT INTO employee_month_group(employee_id, month_id, group_id) VALUES (?, 1, 1)",
                    (employee_id,),
                )
                conn.commit()
            finally:
                conn.close()

            move = manager.assign_employee_group(
                db_path,
                {
                    "employee_id": employee_id,
                    "month_id": 1,
                    "group_id": 2,
                    "operator": "tester",
                    "note": "调组",
                },
            )
            resigned = manager.mark_employee_resigned(
                db_path,
                {
                    "employee_id": employee_id,
                    "resign_date": "2026-06-08",
                    "operator": "tester",
                    "note": "离职",
                },
            )

            conn = sqlite3.connect(db_path)
            try:
                current = conn.execute(
                    """
                    SELECT e.status, e.resign_date, emg.group_id
                    FROM employees e
                    JOIN employee_month_group emg ON emg.employee_id=e.employee_id
                    WHERE e.employee_id=?
                    """,
                    (employee_id,),
                ).fetchone()
            finally:
                conn.close()
            self.assertEqual(current, ("resigned", "2026-06-08", 2))

            manager.rollback_batch(db_path, resigned["batch_id"], operator="tester")
            manager.rollback_batch(db_path, move["batch_id"], operator="tester")

            conn = sqlite3.connect(db_path)
            try:
                restored = conn.execute(
                    """
                    SELECT e.status, e.resign_date, emg.group_id
                    FROM employees e
                    JOIN employee_month_group emg ON emg.employee_id=e.employee_id
                    WHERE e.employee_id=?
                    """,
                    (employee_id,),
                ).fetchone()
            finally:
                conn.close()
            self.assertEqual(restored, ("active", None, 1))

    def test_infoflow_link_updates_by_employee_id_not_name(self):
        manager = load_manager()
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "scores.db"
            create_test_db(db_path)

            conn = sqlite3.connect(db_path)
            try:
                conn.execute("INSERT INTO employees(name, email) VALUES ('同名', 'a@example.com')")
                conn.execute("INSERT INTO employees(name, email) VALUES ('同名', 'b@example.com')")
                first_id = conn.execute(
                    "SELECT employee_id FROM employees WHERE email='a@example.com'"
                ).fetchone()[0]
                second_id = conn.execute(
                    "SELECT employee_id FROM employees WHERE email='b@example.com'"
                ).fetchone()[0]
                conn.commit()
            finally:
                conn.close()

            manager.upsert_infoflow_link(
                db_path,
                {
                    "employee_id": second_id,
                    "infoflow_url": "baidu://message?id=second",
                    "operator": "tester",
                },
            )

            conn = sqlite3.connect(db_path)
            try:
                rows = conn.execute(
                    "SELECT employee_id, infoflow_url FROM employee_infoflow_links ORDER BY employee_id"
                ).fetchall()
            finally:
                conn.close()

            self.assertEqual(rows, [(second_id, "baidu://message?id=second")])
            self.assertNotEqual(first_id, second_id)


if __name__ == "__main__":
    unittest.main()
