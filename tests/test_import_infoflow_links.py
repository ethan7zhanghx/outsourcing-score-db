import csv
import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCRIPT_PATH = ROOT / "scripts" / "import_infoflow_links.py"


def load_importer():
    spec = importlib.util.spec_from_file_location("import_infoflow_links", SCRIPT_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ImportInfoflowLinksTest(unittest.TestCase):
    def test_imports_links_by_employee_email_and_skips_unmatched_rows(self):
        importer = load_importer()

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "scores.db"
            csv_path = Path(tmp) / "links.csv"

            conn = sqlite3.connect(db_path)
            try:
                conn.execute(
                    """
                    CREATE TABLE employees (
                        employee_id INTEGER PRIMARY KEY AUTOINCREMENT,
                        name TEXT NOT NULL,
                        email TEXT
                    )
                    """
                )
                conn.executemany(
                    "INSERT INTO employees(name, email) VALUES (?, ?)",
                    [
                        ("张三", "zhangsan@example.com"),
                        ("李四", "lisi@example.com"),
                    ],
                )
                conn.commit()
            finally:
                conn.close()

            with csv_path.open("w", newline="", encoding="utf-8-sig") as f:
                writer = csv.writer(f)
                writer.writerow(["邮箱", "姓名", "如流链接"])
                writer.writerow(["zhangsan@example.com", "张三", "baidu://message?id=zhangsan"])
                writer.writerow(["missing@example.com", "王五", "baidu://message?id=wangwu"])
                writer.writerow(["lisi@example.com", "李四", ""])

            result = importer.import_infoflow_links(db_path, csv_path)

            self.assertEqual(result["total_rows"], 3)
            self.assertEqual(result["imported"], 1)
            self.assertEqual(result["unmatched"], ["email:missing@example.com"])
            self.assertEqual(result["blank_links"], ["email:lisi@example.com"])

            conn = sqlite3.connect(db_path)
            try:
                rows = conn.execute(
                    """
                    SELECT e.name, l.infoflow_url, l.source_file
                    FROM employee_infoflow_links l
                    JOIN employees e ON e.employee_id = l.employee_id
                    """
                ).fetchall()
            finally:
                conn.close()

            self.assertEqual(rows, [("张三", "baidu://message?id=zhangsan", "links.csv")])

    def test_reimport_updates_existing_employee_link_by_employee_id(self):
        importer = load_importer()

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "scores.db"
            csv_path = Path(tmp) / "links.csv"

            conn = sqlite3.connect(db_path)
            try:
                conn.execute(
                    """
                    CREATE TABLE employees (
                        employee_id INTEGER PRIMARY KEY AUTOINCREMENT,
                        name TEXT NOT NULL,
                        email TEXT
                    )
                    """
                )
                conn.execute("INSERT INTO employees(name, email) VALUES (?, ?)", ("张三", "a@example.com"))
                conn.commit()
            finally:
                conn.close()

            conn = sqlite3.connect(db_path)
            try:
                employee_id = conn.execute("SELECT employee_id FROM employees WHERE email='a@example.com'").fetchone()[0]
            finally:
                conn.close()

            with csv_path.open("w", newline="", encoding="utf-8-sig") as f:
                writer = csv.writer(f)
                writer.writerow(["员工ID", "如流链接"])
                writer.writerow([employee_id, "baidu://message?id=first"])
            importer.import_infoflow_links(db_path, csv_path)

            with csv_path.open("w", newline="", encoding="utf-8-sig") as f:
                writer = csv.writer(f)
                writer.writerow(["员工ID", "如流链接"])
                writer.writerow([employee_id, "baidu://message?id=second"])
            result = importer.import_infoflow_links(db_path, csv_path)

            conn = sqlite3.connect(db_path)
            try:
                rows = conn.execute("SELECT infoflow_url FROM employee_infoflow_links").fetchall()
            finally:
                conn.close()

            self.assertEqual(result["imported"], 1)
            self.assertEqual(rows, [("baidu://message?id=second",)])

    def test_name_matching_requires_explicit_opt_in(self):
        importer = load_importer()

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "scores.db"
            csv_path = Path(tmp) / "links.csv"

            conn = sqlite3.connect(db_path)
            try:
                conn.execute(
                    """
                    CREATE TABLE employees (
                        employee_id INTEGER PRIMARY KEY AUTOINCREMENT,
                        name TEXT NOT NULL,
                        email TEXT
                    )
                    """
                )
                conn.execute("INSERT INTO employees(name, email) VALUES (?, ?)", ("张三", "a@example.com"))
                conn.commit()
            finally:
                conn.close()

            with csv_path.open("w", newline="", encoding="utf-8-sig") as f:
                writer = csv.writer(f)
                writer.writerow(["姓名", "如流链接"])
                writer.writerow(["张三", "baidu://message?id=legacy"])

            with self.assertRaises(ValueError):
                importer.import_infoflow_links(db_path, csv_path)

            result = importer.import_infoflow_links(db_path, csv_path, allow_name_match=True)
            self.assertEqual(result["imported"], 1)
            self.assertTrue(result["allow_name_match"])


if __name__ == "__main__":
    unittest.main()
