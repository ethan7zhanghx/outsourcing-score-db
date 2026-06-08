#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
export_stats.py — 从数据库导出统计 CSV 文件（适配 v4 schema）

输出文件（默认写入脚本同目录的 export/ 子目录）：
  1. 员工积分排行榜.csv
  2. 项目准确率.csv
  3. 项目积分.csv
  4. 项目参与准确率.csv
  5. 组项目平均积分.csv
  6. 考试积分.csv
  7. 个人积分明细.csv

用法：
  python3 export_stats.py                              # 导出全部，月份=全部
  python3 export_stats.py --months 2026-4              # 只导出指定月份
  python3 export_stats.py --months 2026-4 2026-5       # 导出多个月份
  python3 export_stats.py --out /tmp/output            # 自定义输出目录
  python3 export_stats.py --files 1 3 6                # 只导出第1/3/6个文件
"""

import sqlite3
import csv
import os
import argparse
from datetime import datetime

DB_PATH = os.path.abspath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'scores.db')
)
OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'export')

# 判断员工在月份 m 时是否在职：未离职，或离职日期 >= 该月1日
_ACTIVE_IN_MONTH = "(e.resign_date IS NULL OR e.resign_date >= DATE(m.year||'-'||printf('%02d',m.month)||'-01'))"


# ── 工具函数 ──────────────────────────────────────────────────────────────────

def pct(v, digits=2):
    """将 0~1 的小数格式化为百分比字符串，None 返回空串"""
    if v is None:
        return ''
    return f"{v * 100:.{digits}f}%"

def pct_strip(v, digits=2):
    """百分比格式化，尾部零去除但至少保留1位小数（如 100.00% → 100.0%，95.45% → 95.45%）"""
    if v is None:
        return ''
    s = f"{v * 100:.{digits}f}"
    s = s.rstrip('0')
    if s.endswith('.'):
        s += '0'
    return s + '%'

def fmt(v, digits=1, keep_decimal=False):
    """数字保留小数，None 返回空串。
    keep_decimal=True 时整数浮点也保留小数位（如 12.0 → '12.0'）。
    """
    if v is None:
        return ''
    if isinstance(v, float) and v == int(v) and not keep_decimal:
        return str(int(v))
    return f"{v:.{digits}f}" if isinstance(v, float) else str(v)

def write_csv(path, headers, rows):
    """写 CSV，自动创建目录"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.writer(f)
        w.writerow(headers)
        w.writerows(rows)
    print(f"  ✓ {os.path.basename(path)}  ({len(rows)} 行)")


# ── 月份过滤辅助 ──────────────────────────────────────────────────────────────

def _month_cond(months_filter, alias='m'):
    """
    解析 ['2026-4', '2026-5'] 列表，返回 (condition_or_None, params)。
    condition 示例：'(m.year=? AND m.month=?) OR (m.year=? AND m.month=?)'
    """
    if not months_filter:
        return (None, [])
    parts = []
    params = []
    for mf in months_filter:
        try:
            year, month = mf.strip().split('-')
            parts.append(f"({alias}.year = ? AND {alias}.month = ?)")
            params.extend([int(year), int(month)])
        except Exception:
            print(f"⚠️  月份格式有误（应为 YYYY-M，如 2026-4），已忽略：{mf}")
    if not parts:
        return (None, [])
    return (' OR '.join(parts), params)

def _where(months_filter, alias='m', extra=None):
    """
    返回完整 WHERE 子句及参数。
    extra: 额外条件字符串（不含 WHERE/AND），如 'r.participated = 1'
    """
    cond, params = _month_cond(months_filter, alias)
    clauses = []
    if extra:
        clauses.append(extra)
    if cond:
        clauses.append(f"({cond})")
    if not clauses:
        return ('', [])
    return ('WHERE ' + ' AND '.join(clauses), params)


# ── 各 CSV 导出函数 ───────────────────────────────────────────────────────────

def export_employee_ranking(cur, out_dir, months_filter):
    """1. 员工积分排行榜.csv
    列：姓名,组名,练习积分,考试积分,项目积分,排名奖励,扣分,总积分,评级,项目准确率,标注条数
    """
    w, params = _where(months_filter, 'm', extra=_ACTIVE_IN_MONTH)
    sql = f"""
        SELECT
            e.name                  AS 姓名,
            g.group_name            AS 组名,
            s.practice_score        AS 练习积分,
            s.exam_score            AS 考试积分,
            s.project_score         AS 项目积分,
            s.ranking_bonus         AS 排名奖励,
            s.ranking_deduction     AS 扣分,
            s.manual_reward         AS 人工奖惩,
            s.total_score           AS 总积分,
            s.rating                AS 评级,
            s.overall_accuracy_rate AS 项目准确率,
            s.annotation_count      AS 标注条数
        FROM employee_monthly_scores s
        JOIN employees e   ON s.employee_id  = e.employee_id
        JOIN months m      ON s.month_id     = m.month_id
        JOIN employee_month_group emg
                           ON e.employee_id  = emg.employee_id
                          AND emg.month_id   = m.month_id
        JOIN groups_tbl g  ON emg.group_id   = g.group_id
        {w}
        ORDER BY s.total_score DESC, s.overall_accuracy_rate DESC
    """
    rows_raw = cur.execute(sql, params).fetchall()

    headers = ['姓名','组名','练习积分','考试积分','项目积分','排名奖励','扣分',
               '总积分','评级','项目准确率','标注条数']
    rows = []
    for r in rows_raw:
        rows.append([
            r[0], r[1],
            fmt(r[2], keep_decimal=True), fmt(r[3], keep_decimal=True),
            fmt(r[4], keep_decimal=True), fmt(r[5], keep_decimal=True),
            fmt(r[6], keep_decimal=True),
            fmt(r[8], keep_decimal=True),  # r[7] 为 manual_reward，不在输出列中，跳过
            r[9] or '',
            pct_strip(r[10]),
            r[11] if r[11] is not None else ''
        ])
    write_csv(os.path.join(out_dir, '员工积分排行榜.csv'), headers, rows)


def export_project_accuracy(cur, out_dir, months_filter):
    """2. 项目准确率.csv
    列：姓名,组名,项目名,总条目数,正确条目数,项目链接
    包含全检项目（participated=1）和抽检项目（total_items IS NOT NULL）。
    """
    w_full, params_full = _where(months_filter, 'm', extra=f"r.participated = 1 AND {_ACTIVE_IN_MONTH}")
    w_samp, params_samp = _where(months_filter, 'm', extra=f"esr.total_items IS NOT NULL AND {_ACTIVE_IN_MONTH}")

    sql_full = f"""
        SELECT
            e.name,
            g.group_name,
            p.project_name,
            SUM(r.total_items)   AS 总条目数,
            SUM(r.correct_items) AS 正确条目数,
            p.project_url,
            e.employee_id,
            emg.group_id
        FROM employee_project_records r
        JOIN employees e   ON r.employee_id  = e.employee_id
        JOIN projects p    ON r.project_id   = p.project_id
        JOIN months m      ON p.month_id     = m.month_id
        JOIN employee_month_group emg
                           ON e.employee_id  = emg.employee_id
                          AND emg.month_id   = m.month_id
        JOIN groups_tbl g  ON emg.group_id   = g.group_id
        {w_full}
        GROUP BY e.employee_id, p.project_id, e.name, g.group_name,
                 p.project_name, p.project_url, emg.group_id
    """
    sql_samp = f"""
        SELECT
            e.name,
            g.group_name,
            p.project_name,
            SUM(esr.total_items)   AS 总条目数,
            SUM(esr.correct_items) AS 正确条目数,
            p.project_url,
            e.employee_id,
            emg.group_id
        FROM employee_sampling_records esr
        JOIN employees e   ON esr.employee_id = e.employee_id
        JOIN projects p    ON esr.project_id  = p.project_id
        JOIN months m      ON p.month_id      = m.month_id
        JOIN employee_month_group emg
                           ON e.employee_id   = emg.employee_id
                          AND emg.month_id    = m.month_id
        JOIN groups_tbl g  ON emg.group_id    = g.group_id
        {w_samp}
        GROUP BY e.employee_id, p.project_id, e.name, g.group_name,
                 p.project_name, p.project_url, emg.group_id
    """
    full_rows = cur.execute(sql_full, params_full).fetchall()
    samp_rows = cur.execute(sql_samp, params_samp).fetchall()

    all_rows_raw = list(full_rows) + list(samp_rows)
    all_rows_raw.sort(key=lambda r: (r[2], r[7], r[0]))  # project_name, group_id, name

    # 找出在筛选月份内完全没有任何记录的员工
    participated_ids = {r[6] for r in all_rows_raw}
    w2, params2 = _where(months_filter, 'm', extra=_ACTIVE_IN_MONTH)
    sql_all_emp = f"""
        SELECT DISTINCT e.employee_id, e.name, g.group_name, emg.group_id
        FROM employees e
        JOIN employee_monthly_scores s  ON e.employee_id  = s.employee_id
        JOIN months m                   ON s.month_id     = m.month_id
        JOIN employee_month_group emg   ON e.employee_id  = emg.employee_id
                                       AND emg.month_id   = m.month_id
        JOIN groups_tbl g               ON emg.group_id   = g.group_id
        {w2}
        ORDER BY emg.group_id, e.name
    """
    all_emp = cur.execute(sql_all_emp, params2).fetchall()
    no_record_emp = [(name, gname) for eid, name, gname, _ in all_emp
                     if eid not in participated_ids]

    headers = ['姓名','组名','项目名','总条目数','正确条目数','项目链接']
    rows = []
    for r in all_rows_raw:
        rows.append([
            r[0], r[1], r[2],
            fmt(r[3], keep_decimal=True), fmt(r[4], keep_decimal=True),
            r[5] or ''
        ])
    for name, gname in no_record_emp:
        rows.append([name, gname, '', '', '', ''])

    write_csv(os.path.join(out_dir, '项目准确率.csv'), headers, rows)


def export_project_scores(cur, out_dir, months_filter):
    """3. 项目积分.csv
    列：姓名,组名,类型,项目名称,项目链接,项目准确率,项目积分,严重错误扣分,总分
    包含全检项目（employee_project_records）和抽检项目（employee_sampling_records）。
    """
    w, params = _where(months_filter, 'm', extra=_ACTIVE_IN_MONTH)

    # 全检项目：r[0..8] = name, group, '全检', pname, purl, accuracy, base, ded, actual, gid
    sql_full = f"""
        SELECT
            e.name,
            g.group_name,
            '全检'                        AS 类型,
            p.project_name,
            p.project_url,
            CASE WHEN SUM(r.total_items) > 0
                 THEN ROUND(SUM(r.correct_items) * 1.0 / SUM(r.total_items), 4)
                 ELSE NULL END             AS 项目准确率,
            SUM(r.base_score)             AS 项目积分,
            SUM(r.severe_error_deduction) AS 严重错误扣分,
            SUM(r.actual_score)           AS 总分,
            emg.group_id
        FROM employee_project_records r
        JOIN employees e   ON r.employee_id  = e.employee_id
        JOIN projects p    ON r.project_id   = p.project_id
        JOIN months m      ON p.month_id     = m.month_id
        JOIN employee_month_group emg
                           ON e.employee_id  = emg.employee_id
                          AND emg.month_id   = m.month_id
        JOIN groups_tbl g  ON emg.group_id   = g.group_id
        {w}
        GROUP BY e.employee_id, p.project_id, e.name, g.group_name,
                 p.project_name, p.project_url, emg.group_id
    """
    full_rows = cur.execute(sql_full, params).fetchall()

    # 抽检项目：same column layout, accuracy = NULL
    sql_sampling = f"""
        SELECT
            e.name,
            g.group_name,
            '抽检'                        AS 类型,
            p.project_name,
            p.project_url,
            CASE WHEN SUM(r.total_items) > 0
                 THEN ROUND(SUM(r.correct_items) * 1.0 / SUM(r.total_items), 4)
                 ELSE NULL END             AS 项目准确率,
            SUM(r.base_score)             AS 项目积分,
            SUM(r.severe_error_deduction) AS 严重错误扣分,
            SUM(r.actual_score)           AS 总分,
            emg.group_id
        FROM employee_sampling_records r
        JOIN employees e   ON r.employee_id  = e.employee_id
        JOIN projects p    ON r.project_id   = p.project_id
        JOIN months m      ON p.month_id     = m.month_id
        JOIN employee_month_group emg
                           ON e.employee_id  = emg.employee_id
                          AND emg.month_id   = m.month_id
        JOIN groups_tbl g  ON emg.group_id   = g.group_id
        {w}
        GROUP BY e.employee_id, p.project_id, e.name, g.group_name,
                 p.project_name, p.project_url, emg.group_id
    """
    sampling_rows = cur.execute(sql_sampling, params).fetchall()

    combined = list(full_rows) + list(sampling_rows)
    combined.sort(key=lambda r: (r[3], r[9], r[0]))  # project_name, group_id, name

    headers = ['姓名','组名','类型','项目名称','项目链接','项目准确率','项目积分','严重错误扣分','总分']
    rows = []
    for r in combined:
        # r: name, group, type, pname, purl, accuracy, base, ded, actual, gid
        rows.append([
            r[0], r[1], r[2], r[3], r[4] or '',
            pct(r[5]) if r[5] is not None else '',
            fmt(r[6]), fmt(r[7], keep_decimal=True), fmt(r[8], keep_decimal=True)
        ])
    write_csv(os.path.join(out_dir, '项目积分.csv'), headers, rows)


def export_project_participation_accuracy(cur, out_dir, months_filter):
    """4. 项目参与准确率.csv
    列：组名,组长,成员姓名,总条目数,正确条目数,成员准确率
    汇总每名成员在筛选月份内所有项目的总条目数和正确条目数。
    """
    cond, params = _month_cond(months_filter, 'm')
    month_join = "JOIN months m ON combined.month_id = m.month_id"
    month_filter_clause = ""
    if cond:
        month_filter_clause = f"AND ({cond})"

    sql = f"""
        SELECT
            g.group_name                                        AS 组名,
            gc.leader_name                                      AS 组长,
            e.name                                              AS 成员姓名,
            SUM(t)                                              AS 总条目数,
            SUM(c)                                              AS 正确条目数,
            CASE
                WHEN SUM(t) > 0
                THEN ROUND(SUM(c) * 1.0 / SUM(t), 4)
                ELSE NULL
            END                                                 AS 成员准确率
        FROM (
            SELECT r.employee_id, p.month_id,
                   r.total_items AS t, r.correct_items AS c
            FROM employee_project_records r
            JOIN projects p ON r.project_id = p.project_id
            WHERE r.participated = 1
            UNION ALL
            SELECT esr.employee_id, p.month_id,
                   esr.total_items AS t, esr.correct_items AS c
            FROM employee_sampling_records esr
            JOIN projects p ON esr.project_id = p.project_id
            WHERE esr.total_items IS NOT NULL
        ) combined
        JOIN employees e   ON combined.employee_id = e.employee_id
        JOIN employee_month_group emg
                           ON e.employee_id  = emg.employee_id
                          AND emg.month_id   = combined.month_id
        JOIN groups_tbl g  ON emg.group_id   = g.group_id
        JOIN group_month_config gc
                           ON g.group_id     = gc.group_id
                          AND gc.month_id    = combined.month_id
        {month_join}
        WHERE (e.resign_date IS NULL OR e.resign_date >= DATE(m.year||'-'||printf('%02d',m.month)||'-01'))
        {month_filter_clause}
        GROUP BY emg.group_id, e.employee_id, g.group_name, gc.leader_name
        ORDER BY emg.group_id, e.name
    """
    rows_raw = cur.execute(sql, params).fetchall()

    headers = ['组名','组长','成员姓名','总条目数','正确条目数','成员准确率']
    rows = []
    for r in rows_raw:
        rows.append([
            r[0], r[1] or '', r[2],
            fmt(r[3]), fmt(r[4]),
            pct_strip(r[5])
        ])
    write_csv(os.path.join(out_dir, '项目参与准确率.csv'), headers, rows)


def export_group_project_avg(cur, out_dir, months_filter):
    """5. 组项目平均积分.csv
    列：组名,组长,项目名,项目链接,组总积分,参与人数,单项均分,项目平均积分
    包含项目统计行和考试统计行，每组按项目名/考试名排序后输出。
    注：原始文件中"项目平均积分"列为空，保持一致输出空值。
    """
    w, params = _where(months_filter, 'm', extra=f"{_ACTIVE_IN_MONTH} AND r.participated = 1")

    # 全检项目统计行（动态从 employee_project_records 聚合，排除离职人员）
    sql_proj = f"""
        SELECT
            emg.group_id            AS gid,
            g.group_name            AS 组名,
            gc.leader_name          AS 组长,
            p.project_name          AS 项目名,
            p.project_url           AS 项目链接,
            ROUND(SUM(r.actual_score), 4)         AS 组总积分,
            COUNT(DISTINCT r.employee_id)         AS 参与人数,
            CASE
                WHEN COUNT(DISTINCT r.employee_id) > 0
                THEN ROUND(SUM(r.actual_score) * 1.0
                           / COUNT(DISTINCT r.employee_id), 4)
                ELSE 0
            END                     AS 单项均分
        FROM employee_project_records r
        JOIN employees e   ON r.employee_id  = e.employee_id
        JOIN projects p    ON r.project_id   = p.project_id
        JOIN months m      ON p.month_id     = m.month_id
        JOIN employee_month_group emg
                           ON e.employee_id  = emg.employee_id
                          AND emg.month_id   = m.month_id
        JOIN groups_tbl g  ON emg.group_id   = g.group_id
        JOIN group_month_config gc
                           ON g.group_id     = gc.group_id
                          AND gc.month_id    = m.month_id
        {w}
        GROUP BY m.month_id, emg.group_id, p.project_id
    """
    proj_rows = cur.execute(sql_proj, params).fetchall()

    # 抽检项目统计行（来自 employee_sampling_records）
    w3, params3 = _where(months_filter, 'm', extra=_ACTIVE_IN_MONTH)
    sql_sampling = f"""
        SELECT
            emg.group_id            AS gid,
            g.group_name            AS 组名,
            gc.leader_name          AS 组长,
            p.project_name          AS 项目名,
            p.project_url           AS 项目链接,
            ROUND(SUM(r.actual_score), 4)           AS 组总积分,
            COUNT(DISTINCT r.employee_id)           AS 参与人数,
            CASE
                WHEN COUNT(DISTINCT r.employee_id) > 0
                THEN ROUND(SUM(r.actual_score) * 1.0
                           / COUNT(DISTINCT r.employee_id), 4)
                ELSE 0
            END                     AS 单项均分
        FROM employee_sampling_records r
        JOIN employees e   ON r.employee_id  = e.employee_id
        JOIN projects p    ON r.project_id   = p.project_id
        JOIN months m      ON p.month_id     = m.month_id
        JOIN employee_month_group emg
                           ON e.employee_id  = emg.employee_id
                          AND emg.month_id   = m.month_id
        JOIN groups_tbl g  ON emg.group_id   = g.group_id
        JOIN group_month_config gc
                           ON g.group_id     = gc.group_id
                          AND gc.month_id    = m.month_id
        {w3}
        GROUP BY m.month_id, emg.group_id, p.project_id
    """
    sampling_proj_rows = cur.execute(sql_sampling, params3).fetchall()

    # 考试统计行（动态聚合）
    # 参与人数 = 该月该组的所有员工数（含未参与）
    # 组总积分 = SUM(score)，缺失记录视为 0
    w2, params2 = _where(months_filter, 'm', extra=_ACTIVE_IN_MONTH)
    sql_exam = f"""
        SELECT
            emg.group_id            AS gid,
            g.group_name            AS 组名,
            gc.leader_name          AS 组长,
            x.exam_name             AS 项目名,
            x.exam_url              AS 项目链接,
            COALESCE(SUM(r.score), 0) AS 组总积分,
            COUNT(DISTINCT CASE WHEN r.accuracy_rate IS NOT NULL THEN emg.employee_id END) AS 参与人数,
            CASE
                WHEN COUNT(DISTINCT CASE WHEN r.accuracy_rate IS NOT NULL THEN emg.employee_id END) > 0
                THEN ROUND(COALESCE(SUM(r.score), 0) * 1.0
                           / COUNT(DISTINCT CASE WHEN r.accuracy_rate IS NOT NULL THEN emg.employee_id END), 4)
                ELSE 0
            END                     AS 单项均分
        FROM exams x
        JOIN months m  ON x.month_id = m.month_id
        JOIN employee_month_group emg ON emg.month_id = m.month_id
        JOIN employees e   ON emg.employee_id = e.employee_id
        JOIN groups_tbl g  ON emg.group_id  = g.group_id
        JOIN group_month_config gc
                           ON g.group_id    = gc.group_id
                          AND gc.month_id   = m.month_id
        LEFT JOIN employee_exam_records r
                           ON r.exam_id     = x.exam_id
                          AND r.employee_id = emg.employee_id
        {w2}
        GROUP BY m.month_id, emg.group_id, x.exam_id
    """
    exam_rows = cur.execute(sql_exam, params2).fetchall()

    # 合并并按 group_id, 项目名 排序
    combined = list(proj_rows) + list(sampling_proj_rows) + list(exam_rows)
    combined.sort(key=lambda r: (r[0], r[3]))  # gid, 项目名

    headers = ['组名','组长','项目名','项目链接','组总积分','参与人数','单项均分','项目平均积分']
    rows = []
    for r in combined:
        avg = r[7]
        if isinstance(avg, float):
            avg_str = f"{avg:.4f}".rstrip('0')
            if avg_str.endswith('.'):
                avg_str += '0'
        elif avg is None:
            avg_str = ''
        else:
            avg_str = str(avg)
        rows.append([
            r[1], r[2] or '', r[3], r[4] or '',
            fmt(r[5], digits=1, keep_decimal=True),
            r[6] if r[6] is not None else '',
            avg_str,
            ''   # 项目平均积分：原文件为空，保持一致
        ])
    write_csv(os.path.join(out_dir, '组项目平均积分.csv'), headers, rows)


def export_exam_scores(cur, out_dir, months_filter):
    """6. 考试积分.csv
    列：姓名,组名,考试准确率,考试积分
    """
    w, params = _where(months_filter, 'm', extra=_ACTIVE_IN_MONTH)
    sql = f"""
        SELECT
            e.name          AS 姓名,
            g.group_name    AS 组名,
            r.accuracy_rate AS 考试准确率,
            r.score         AS 考试积分
        FROM employee_exam_records r
        JOIN employees e   ON r.employee_id  = e.employee_id
        JOIN exams x       ON r.exam_id      = x.exam_id
        JOIN months m      ON x.month_id     = m.month_id
        JOIN employee_month_group emg
                           ON e.employee_id  = emg.employee_id
                          AND emg.month_id   = m.month_id
        JOIN groups_tbl g  ON emg.group_id   = g.group_id
        {w}
        ORDER BY r.score DESC, r.accuracy_rate DESC, emg.group_id, e.name
    """
    rows_raw = cur.execute(sql, params).fetchall()

    headers = ['姓名','组名','考试准确率','考试积分']
    rows = []
    for r in rows_raw:
        rows.append([
            r[0], r[1],
            pct(r[2], 1) if r[2] is not None else '未参加',
            fmt(r[3])
        ])
    write_csv(os.path.join(out_dir, '考试积分.csv'), headers, rows)


def export_personal_detail(cur, out_dir, months_filter):
    """7. 个人积分明细.csv
    列：姓名,组名,组长,月份,记录类型,名称,链接,总条目数,正确条目数,准确率,
        基础积分,严重错误扣分,实得积分,排名奖励,排名扣分,总积分,备注

    每人每月输出 4 类行：
      - 项目记录（每个项目一行）
      - 考试记录（每场考试一行）
      - 综合准确率（所有项目合计）
      - 汇总（月度积分汇总，含排名奖励/扣分/总积分）
    """
    mc, mp = _month_cond(months_filter, 'm')
    month_where = f"WHERE {mc}" if mc else ""
    month_rows = cur.execute(
        f"SELECT DISTINCT m.month_id, m.label FROM months m {month_where} ORDER BY m.month_id",
        mp
    ).fetchall()

    headers = ['姓名','邮箱','组名','组长','月份','记录类型','名称','链接',
               '总条目数','正确条目数','准确率','基础积分','严重错误扣分',
               '实得积分','排名奖励','排名扣分','总积分','备注']
    all_rows = []

    for month_id, month_label in month_rows:
        # 本月全检项目（抽检项目单独处理，不走 employee_project_records）
        projects = cur.execute(
            "SELECT project_id, project_name, project_url FROM projects "
            "WHERE month_id = ? AND check_mode != 'sampling' ORDER BY project_name",
            (month_id,)
        ).fetchall()
        # 本月抽检项目
        sampling_projects = cur.execute(
            "SELECT project_id, project_name, project_url FROM projects "
            "WHERE month_id = ? AND check_mode = 'sampling' ORDER BY project_name",
            (month_id,)
        ).fetchall()
        # 本月所有考试
        exams = cur.execute(
            "SELECT exam_id, exam_name, exam_url FROM exams "
            "WHERE month_id = ? ORDER BY exam_name",
            (month_id,)
        ).fetchall()
        # 本月所有练习
        practices = cur.execute(
            "SELECT practice_id, practice_name, practice_url FROM practices "
            "WHERE month_id = ? ORDER BY practice_name",
            (month_id,)
        ).fetchall()

        # 本月员工按总积分降序排列，取当月组归属和组长
        month_emp_rows = cur.execute("""
            SELECT e.employee_id, e.name, e.email, g.group_name, gc.leader_name, emg.group_id
            FROM employees e
            JOIN employee_month_group emg
                           ON e.employee_id  = emg.employee_id
                          AND emg.month_id   = ?
            JOIN months m      ON m.month_id     = emg.month_id
            JOIN groups_tbl g  ON emg.group_id   = g.group_id
            JOIN group_month_config gc
                           ON g.group_id     = gc.group_id
                          AND gc.month_id    = emg.month_id
            LEFT JOIN employee_monthly_scores s
                           ON e.employee_id  = s.employee_id
                          AND s.month_id     = ?
            WHERE (e.resign_date IS NULL OR e.resign_date >= DATE(m.year||'-'||printf('%02d',m.month)||'-01'))
            ORDER BY COALESCE(s.total_score, 0) DESC, emg.group_id, e.name
        """, (month_id, month_id)).fetchall()

        for eid, name, email, group_name, leader, _ in month_emp_rows:
            email = email or ''

            # ── 项目行 ────────────────────────────────────────────────────────
            _role_map = {'annotator': '初标', 'quality_checker': '质检', 'full_checker': '全检'}
            for pid, pname, purl in projects:
                recs = cur.execute(
                    "SELECT total_items, correct_items, accuracy_rate, base_score, "
                    "severe_error_deduction, actual_score, participated, note, role "
                    "FROM employee_project_records WHERE employee_id=? AND project_id=? ORDER BY role",
                    (eid, pid)
                ).fetchall()
                if recs:
                    for rec in recs:
                        total, correct, acc, base, ded, actual, part, note, role_val = rec
                        role_label = _role_map.get(role_val, role_val)
                        rtype = f'项目-{role_label}' if len(recs) > 1 else '项目'
                        all_rows.append([
                            name, email, group_name, leader or '', month_label, rtype, pname, purl or '',
                            fmt(total, keep_decimal=True), fmt(correct, keep_decimal=True),
                            pct(acc) if part else '',
                            fmt(base, keep_decimal=True), fmt(ded, keep_decimal=True),
                            fmt(actual, keep_decimal=True),
                            '', '', '', note or ''
                        ])
                else:
                    pass  # 未参与项目不输出

            # ── 考试行 ────────────────────────────────────────────────────────
            for xid, xname, xurl in exams:
                rec = cur.execute(
                    "SELECT accuracy_rate, score FROM employee_exam_records "
                    "WHERE employee_id=? AND exam_id=?",
                    (eid, xid)
                ).fetchone()
                if rec:
                    acc, score = rec
                    all_rows.append([
                        name, email, group_name, leader or '', month_label, '考试', xname, xurl or '',
                        '', '',
                        pct(acc, 1) if acc is not None else '',
                        fmt(score, keep_decimal=True), '', fmt(score, keep_decimal=True),
                        '', '', '', '' if acc is not None else '未参加'
                    ])

            # ── 练习行 ────────────────────────────────────────────────────────
            for prid, prname, prurl in practices:
                rec = cur.execute(
                    "SELECT accuracy_rate, score FROM employee_practice_records "
                    "WHERE employee_id=? AND practice_id=?",
                    (eid, prid)
                ).fetchone()
                if rec:
                    acc, score = rec
                    all_rows.append([
                        name, email, group_name, leader or '', month_label, '练习', prname, prurl or '',
                        '', '',
                        pct(acc, 1) if acc is not None else '',
                        fmt(score, keep_decimal=True), '', fmt(score, keep_decimal=True),
                        '', '', '', ''
                    ])

            # ── 抽检项目行 ────────────────────────────────────────────────────
            _result_map = {
                'all_correct':    '全对',
                'annotator_wrong': '初标有误',
                'has_errors':     '有错误',
            }
            for spid, spname, spurl in sampling_projects:
                srecs = cur.execute(
                    "SELECT role, result_situation, base_score, "
                    "severe_error_deduction, actual_score, "
                    "total_items, correct_items, accuracy_rate "
                    "FROM employee_sampling_records "
                    "WHERE employee_id=? AND project_id=? ORDER BY role",
                    (eid, spid)
                ).fetchall()
                if srecs:
                    for srec in srecs:
                        role_val, result_sit, base, ded, actual, s_total, s_correct, s_acc = srec
                        role_label = _role_map.get(role_val, role_val)
                        rtype = f'抽检-{role_label}' if len(srecs) > 1 else '抽检'
                        result_note = _result_map.get(result_sit, result_sit or '')
                        all_rows.append([
                            name, email, group_name, leader or '', month_label,
                            rtype, spname, spurl or '',
                            fmt(s_total, keep_decimal=True) if s_total is not None else '',
                            fmt(s_correct, keep_decimal=True) if s_correct is not None else '',
                            pct(s_acc) if s_acc is not None else '',
                            fmt(base, keep_decimal=True),
                            fmt(ded, keep_decimal=True),
                            fmt(actual, keep_decimal=True),
                            '', '', '', result_note
                        ])

            # ── 综合准确率行 ──────────────────────────────────────────────────
            agg = cur.execute(
                """SELECT SUM(t), SUM(c) FROM (
                    SELECT total_items AS t, correct_items AS c
                    FROM employee_project_records r
                    JOIN projects p ON r.project_id = p.project_id
                    WHERE r.employee_id=? AND p.month_id=? AND r.participated=1
                    UNION ALL
                    SELECT total_items, correct_items
                    FROM employee_sampling_records esr
                    JOIN projects p ON esr.project_id = p.project_id
                    WHERE esr.employee_id=? AND p.month_id=?
                    AND esr.total_items IS NOT NULL
                )""",
                (eid, month_id, eid, month_id)
            ).fetchone()
            if agg and agg[0]:
                total_all   = agg[0] or 0
                correct_all = agg[1] or 0
                overall_acc = correct_all / total_all if total_all else None
                all_rows.append([
                    name, email, group_name, leader or '', month_label, '综合准确率', '所有项目合计', '',
                    fmt(total_all, keep_decimal=True), fmt(correct_all, keep_decimal=True),
                    pct_strip(overall_acc) if overall_acc is not None else '',
                    '', '', '', '', '', '', ''
                ])

            # ── 汇总行 ────────────────────────────────────────────────────────
            ms = cur.execute(
                "SELECT practice_score, exam_score, project_score, "
                "ranking_bonus, ranking_deduction, total_score, rating "
                "FROM employee_monthly_scores WHERE employee_id=? AND month_id=?",
                (eid, month_id)
            ).fetchone()
            if ms:
                prac, exam_s, proj_s, bonus, r_ded, total_s, _ = ms
                all_rows.append([
                    name, email, group_name, leader or '', month_label, '汇总', '', '',
                    '', '', '', '',
                    '', fmt(proj_s, keep_decimal=True),
                    fmt(bonus, keep_decimal=True), fmt(r_ded, keep_decimal=True),
                    fmt(total_s, keep_decimal=True), ''
                ])

    write_csv(os.path.join(out_dir, '个人积分明细.csv'), headers, all_rows)


# ── 入口 ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description='从数据库导出统计 CSV')
    parser.add_argument('--months', metavar='YYYY-M', nargs='+',
                        help='只导出指定月份（可多个），如 --months 2026-4 2026-5')
    parser.add_argument('--out', metavar='DIR', default=OUT_DIR,
                        help=f'输出目录（默认 {OUT_DIR}）')
    parser.add_argument('--files', metavar='N', nargs='+',
                        choices=['1','2','3','4','5','6','7'],
                        help='只导出指定编号的文件（1~7），不指定则全部导出')
    args = parser.parse_args()

    out_dir       = args.out
    months_filter = args.months or []
    targets       = set(args.files) if args.files else {'7'}

    print(f"\n数据库：{DB_PATH}")
    print(f"输出目录：{out_dir}")
    print(f"月份筛选：{', '.join(months_filter) if months_filter else '全部'}")
    print(f"{'─'*40}")

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    exporters = {
        '1': ('员工积分排行榜',   export_employee_ranking),
        '2': ('项目准确率',       export_project_accuracy),
        '3': ('项目积分',         export_project_scores),
        '4': ('项目参与准确率',   export_project_participation_accuracy),
        '5': ('组项目平均积分',   export_group_project_avg),
        '6': ('考试积分',         export_exam_scores),
        '7': ('个人积分明细',     export_personal_detail),
    }

    for key in sorted(targets):
        label, fn = exporters[key]
        fn(cur, out_dir, months_filter)

    conn.close()

    ts = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    print(f"{'─'*40}")
    print(f"✅ 全部导出完成  [{ts}]")
    print(f"   目录：{out_dir}\n")


if __name__ == '__main__':
    main()
