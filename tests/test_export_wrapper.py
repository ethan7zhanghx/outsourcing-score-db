import importlib.util
import sqlite3
import subprocess
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "scores.db"
SCRIPT_PATH = ROOT / "scripts" / "export_stats.py"
WRAPPER_PATH = ROOT / "server" / "export_db.py"


class ExportWrapperTest(unittest.TestCase):
    def test_wrapper_matches_canonical_script_for_selected_exports(self):
        with tempfile.TemporaryDirectory() as tmp:
            expected_dir = Path(tmp) / "expected"
            actual_dir = Path(tmp) / "actual"

            self._run_canonical_export(expected_dir, ["2026-5"], ["1", "3", "7"])

            subprocess.run(
                [
                    "python3",
                    str(WRAPPER_PATH),
                    "--db",
                    str(DB_PATH),
                    "--out",
                    str(actual_dir),
                    "--months",
                    "2026-5",
                    "--files",
                    "1",
                    "3",
                    "7",
                ],
                cwd=ROOT,
                check=True,
            )

            expected_files = sorted(path.name for path in expected_dir.glob("*.csv"))
            actual_files = sorted(path.name for path in actual_dir.glob("*.csv"))
            self.assertEqual(expected_files, actual_files)

            for filename in expected_files:
                with self.subTest(filename=filename):
                    expected = (expected_dir / filename).read_bytes()
                    actual = (actual_dir / filename).read_bytes()
                    self.assertEqual(expected, actual)

    def test_export_stats_cli_uses_project_database_by_default(self):
        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp) / "script-output"
            subprocess.run(
                [
                    "python3",
                    str(SCRIPT_PATH),
                    "--out",
                    str(out_dir),
                    "--months",
                    "2026-5",
                    "--files",
                    "7",
                ],
                cwd=ROOT,
                check=True,
            )

            self.assertTrue((out_dir / "个人积分明细.csv").exists())

    def _run_canonical_export(self, out_dir, months, files):
        spec = importlib.util.spec_from_file_location("canonical_export_stats", SCRIPT_PATH)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)

        exporters = {
            "1": module.export_employee_ranking,
            "2": module.export_project_accuracy,
            "3": module.export_project_scores,
            "4": module.export_project_participation_accuracy,
            "5": module.export_group_project_avg,
            "6": module.export_exam_scores,
            "7": module.export_personal_detail,
        }

        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        try:
            cur = conn.cursor()
            for file_id in files:
                exporters[file_id](cur, str(out_dir), months)
        finally:
            conn.close()


if __name__ == "__main__":
    unittest.main()
