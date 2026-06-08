#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Import infoflow chat links into the local SQLite database."""

import argparse
import csv
import json
import sqlite3
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "scores.db"
DEFAULT_LINK_COLUMN = "如流链接"
EMPLOYEE_ID_COLUMNS = ("employee_id", "员工ID", "员工id", "员工编号", "ID", "id")
EMAIL_COLUMNS = ("email", "邮箱", "邮箱地址", "员工邮箱")
NAME_COLUMNS = ("姓名", "name")
LINK_COLUMNS = ("如流链接", "如流聊天链接")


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


def pick_column(fieldnames, candidates):
    for candidate in candidates:
        if candidate in fieldnames:
            return candidate
    return None


def read_link_rows(csv_path, allow_name_match=False):
    with Path(csv_path).open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            raise ValueError("CSV 文件没有表头")

        fieldnames = [name.strip() for name in reader.fieldnames]
        employee_id_column = pick_column(fieldnames, EMPLOYEE_ID_COLUMNS)
        email_column = pick_column(fieldnames, EMAIL_COLUMNS)
        name_column = pick_column(fieldnames, NAME_COLUMNS)
        link_column = pick_column(fieldnames, LINK_COLUMNS)

        if not link_column:
            raise ValueError("CSV 缺少必需字段：如流链接")
        if not employee_id_column and not email_column and not allow_name_match:
            raise ValueError("CSV 缺少员工ID/邮箱字段；姓名匹配仅用于历史数据，请显式开启 allow_name_match")
        if allow_name_match and not employee_id_column and not email_column and not name_column:
            raise ValueError("CSV 缺少可匹配字段：员工ID、邮箱或姓名")

        rows = []
        for row in reader:
            normalized = {(key or "").strip(): (value or "").strip() for key, value in row.items()}
            rows.append(
                {
                    "employee_id": normalized.get(employee_id_column, "") if employee_id_column else "",
                    "email": normalized.get(email_column, "").lower() if email_column else "",
                    "name": normalized.get(name_column, "") if name_column else "",
                    "link": normalized.get(link_column, ""),
                }
            )
        return rows


def employee_identity_index(conn):
    rows = conn.execute("SELECT employee_id, name, email FROM employees").fetchall()
    id_index = {}
    email_index = {}
    name_index = {}
    duplicate_names = set()
    for employee_id, name, email in rows:
        id_index[str(employee_id)] = employee_id
        if email:
            email_index[email.strip().lower()] = employee_id
        if name in name_index:
            duplicate_names.add(name)
        name_index.setdefault(name, []).append(employee_id)
    return id_index, email_index, name_index, duplicate_names


def identity_label(row):
    if row["employee_id"]:
        return f"employee_id:{row['employee_id']}"
    if row["email"]:
        return f"email:{row['email']}"
    if row["name"]:
        return f"name:{row['name']}"
    return "unknown"


def resolve_employee_id(row, id_index, email_index, name_index, duplicate_names, allow_name_match):
    if row["employee_id"]:
        employee_id = id_index.get(row["employee_id"])
        return employee_id, None if employee_id else identity_label(row)
    if row["email"]:
        employee_id = email_index.get(row["email"])
        return employee_id, None if employee_id else identity_label(row)
    if allow_name_match and row["name"]:
        if row["name"] in duplicate_names:
            return None, None
        employee_ids = name_index.get(row["name"])
        return (employee_ids[0], None) if employee_ids else (None, identity_label(row))
    return None, identity_label(row)


def import_infoflow_links(db_path, csv_path, allow_name_match=False):
    csv_path = Path(csv_path).resolve()
    link_rows = read_link_rows(csv_path, allow_name_match=allow_name_match)

    conn = sqlite3.connect(db_path)
    try:
        ensure_schema(conn)
        id_index, email_index, name_index, duplicate_names = employee_identity_index(conn)

        imported = 0
        unmatched = []
        blank_links = []
        duplicate_employee_names = []
        matched_employee_ids = set()
        matched_names = set()

        for row in link_rows:
            label = identity_label(row)
            link = row["link"]
            if not link:
                blank_links.append(label)
                continue

            employee_id, unmatched_label = resolve_employee_id(
                row,
                id_index,
                email_index,
                name_index,
                duplicate_names,
                allow_name_match,
            )
            if allow_name_match and row["name"] in duplicate_names:
                duplicate_employee_names.append(row["name"])
                continue
            if not employee_id:
                unmatched.append(unmatched_label or label)
                continue

            conn.execute(
                """
                INSERT INTO employee_infoflow_links(employee_id, infoflow_url, source_file)
                VALUES (?, ?, ?)
                ON CONFLICT(employee_id) DO UPDATE SET
                    infoflow_url = excluded.infoflow_url,
                    source_file = excluded.source_file,
                    updated_at = datetime('now', 'localtime')
                """,
                (employee_id, link, csv_path.name),
            )
            imported += 1
            matched_employee_ids.add(employee_id)
            if row["name"]:
                matched_names.add(row["name"])

        conn.commit()
        return {
            "total_rows": len(link_rows),
            "imported": imported,
            "unmatched": sorted(set(unmatched)),
            "blank_links": sorted(set(blank_links)),
            "duplicate_employee_names": sorted(set(duplicate_employee_names)),
            "matched_employee_ids": sorted(matched_employee_ids),
            "matched_names": sorted(matched_names),
            "allow_name_match": allow_name_match,
        }
    finally:
        conn.close()


def main():
    parser = argparse.ArgumentParser(description="导入员工ID/邮箱-如流链接 CSV 到本地 SQLite")
    parser.add_argument("csv", help="包含“员工ID”或“邮箱”以及“如流链接”列的 CSV 文件")
    parser.add_argument("--db", default=str(DEFAULT_DB), help="SQLite 数据库路径")
    parser.add_argument(
        "--allow-name-match",
        action="store_true",
        help="允许仅按姓名匹配历史 CSV；默认关闭以避免同名员工误匹配",
    )
    args = parser.parse_args()

    result = import_infoflow_links(args.db, args.csv, allow_name_match=args.allow_name_match)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
