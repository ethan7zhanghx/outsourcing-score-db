#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Read-only database summary for the local export UI."""

import argparse
import json
import sqlite3
from datetime import datetime
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "scores.db"

EXPORT_FILES = [
    {"id": "1", "name": "员工积分排行榜.csv"},
    {"id": "2", "name": "项目准确率.csv"},
    {"id": "3", "name": "项目积分.csv"},
    {"id": "4", "name": "项目参与准确率.csv"},
    {"id": "5", "name": "组项目平均积分.csv"},
    {"id": "6", "name": "考试积分.csv"},
    {"id": "7", "name": "个人积分明细.csv"},
]

COUNT_TABLES = [
    "employees",
    "months",
    "projects",
    "exams",
    "practices",
    "employee_monthly_scores",
    "employee_project_records",
    "employee_sampling_records",
    "employee_infoflow_links",
]


def table_count(cur, table_name):
    try:
        row = cur.execute(f"SELECT COUNT(*) FROM {table_name}").fetchone()
        return int(row[0])
    except sqlite3.Error:
        return None


def read_summary(db_path):
    db_path = Path(db_path).resolve()
    stat = db_path.stat()

    conn = sqlite3.connect(db_path)
    try:
        cur = conn.cursor()
        months = cur.execute(
            """
            SELECT month_id, year, month, COALESCE(label, year || '-' || month) AS label
            FROM months
            ORDER BY year, month
            """
        ).fetchall()

        counts = [
            {"table": table_name, "count": table_count(cur, table_name)}
            for table_name in COUNT_TABLES
        ]
    finally:
        conn.close()

    return {
        "database": {
            "path": str(db_path),
            "sizeBytes": stat.st_size,
            "modifiedAt": datetime.fromtimestamp(stat.st_mtime).isoformat(timespec="seconds"),
        },
        "months": [
            {
                "id": row[0],
                "key": f"{row[1]}-{row[2]}",
                "year": row[1],
                "month": row[2],
                "label": row[3],
            }
            for row in months
        ],
        "counts": counts,
        "exportFiles": EXPORT_FILES,
    }


def main():
    parser = argparse.ArgumentParser(description="Read local score database summary")
    parser.add_argument("--db", default=str(DEFAULT_DB), help="SQLite database path")
    args = parser.parse_args()

    print(json.dumps(read_summary(args.db), ensure_ascii=False))


if __name__ == "__main__":
    main()
