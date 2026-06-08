# scripts

本目录存放本地 SQLite 数据库的维护脚本。

## 导出统计 CSV

```bash
python3 scripts/export_stats.py --months 2026-5 --files 7
```

`export_stats.py` 是导出字段和逻辑的准绳。前端导出也直接调用这里的导出函数。

## 导入如流链接

CSV 默认需要包含员工 ID 或邮箱，并包含如流链接：

```text
员工ID,如流链接
# 或
邮箱,如流链接
```

导入命令：

```bash
python3 scripts/import_infoflow_links.py links.csv --db data/scores.db
```

导入结果写入 `employee_infoflow_links` 表，最终都落到 `employees.employee_id` 上，并用 `employee_id` 保证同一个员工只有一条如流链接记录。

历史 CSV 如果只有姓名列，需要显式加 `--allow-name-match` 才能导入：

```bash
python3 scripts/import_infoflow_links.py old-name-only-links.csv --db data/scores.db --allow-name-match
```
