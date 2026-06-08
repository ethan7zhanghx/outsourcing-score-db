#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Thin export wrapper for the local app.

All CSV rows are produced by scripts/export_stats.py. This wrapper only chooses
the database path, output directory, selected files, and optional zip archive.
"""

import argparse
import importlib.util
import os
import sqlite3
import zipfile
from datetime import datetime
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "scores.db"
DEFAULT_OUT = ROOT / ".local" / "exports" / "manual"
CANONICAL_SCRIPT = ROOT / "scripts" / "export_stats.py"


def load_canonical_exporter():
    spec = importlib.util.spec_from_file_location("canonical_export_stats", CANONICAL_SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def export_files(db_path, out_dir, months_filter, target_files):
    module = load_canonical_exporter()
    exporters = {
        "1": module.export_employee_ranking,
        "2": module.export_project_accuracy,
        "3": module.export_project_scores,
        "4": module.export_project_participation_accuracy,
        "5": module.export_group_project_avg,
        "6": module.export_exam_scores,
        "7": module.export_personal_detail,
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        cur = conn.cursor()
        for file_id in sorted(target_files):
            exporters[file_id](cur, str(out_dir), months_filter)
    finally:
        conn.close()


def zip_csvs(out_dir, zip_path):
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for csv_path in sorted(out_dir.glob("*.csv")):
            archive.write(csv_path, csv_path.name)


def main():
    parser = argparse.ArgumentParser(description="Export local score database CSV files")
    parser.add_argument("--db", default=str(DEFAULT_DB), help="SQLite database path")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="CSV output directory")
    parser.add_argument("--months", metavar="YYYY-M", nargs="+", help="month filters")
    parser.add_argument(
        "--files",
        metavar="N",
        nargs="+",
        choices=["1", "2", "3", "4", "5", "6", "7"],
        help="file numbers to export; defaults to the canonical script default",
    )
    parser.add_argument("--zip", dest="zip_path", help="optional zip archive path")
    args = parser.parse_args()

    db_path = Path(args.db).resolve()
    out_dir = Path(args.out).resolve()
    months_filter = args.months or []
    target_files = set(args.files) if args.files else {"7"}

    print(f"\n数据库：{db_path}")
    print(f"输出目录：{out_dir}")
    print(f"月份筛选：{', '.join(months_filter) if months_filter else '全部'}")
    print(f"{'─'*40}")

    export_files(db_path, out_dir, months_filter, target_files)

    if args.zip_path:
        zip_path = Path(args.zip_path).resolve()
        zip_csvs(out_dir, zip_path)
        print(f"  ✓ {zip_path.name}  ({zip_path.stat().st_size} bytes)")

    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"{'─'*40}")
    print(f"✅ 全部导出完成  [{ts}]")
    print(f"   目录：{out_dir}\n")


if __name__ == "__main__":
    main()
