# Member Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add local database member management for adding employees, changing month group assignments, marking employees resigned, importing/updating infoflow links by employee identity, and rolling back write batches.

**Architecture:** All database mutations go through one Python module that wraps each operation in a SQLite transaction, creates a database backup, records a batch row, records before/after JSON for every changed row, and supports rollback by replaying change entries in reverse. The Node API calls this module and the React UI exposes three top-level sections: import, manage, export.

**Tech Stack:** SQLite, Python standard library, Node HTTP API, React/Vite.

---

### Task 1: Database Mutation Layer

**Files:**
- Create: `scripts/member_management.py`
- Test: `tests/test_member_management.py`

- [x] Write failing tests for add employee, assign group, mark resigned, infoflow link update, and rollback.
- [x] Implement log tables `db_change_batches` and `db_change_entries`.
- [x] Implement `add_employee`, `assign_employee_group`, `mark_employee_resigned`, `upsert_infoflow_link`, and `rollback_batch`.
- [x] Verify with `python3 -m unittest tests.test_member_management`.

### Task 2: API Layer

**Files:**
- Modify: `server/api.mjs`
- Modify: `server/db_info.py`

- [x] Add `/api/manage/summary`, `/api/manage/add-employee`, `/api/manage/assign-group`, `/api/manage/mark-resigned`, `/api/manage/upsert-infoflow`, and `/api/manage/rollback`.
- [x] Verify management summary through the Python-backed API path.

### Task 3: React UI

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/styles.css`

- [x] Add top-level tabs for data import, data management, and data export.
- [x] Keep import as a scoped placeholder.
- [x] Move existing export UI into the export tab.
- [x] Add management UI for month selection, group/member list, add employee, assign group, mark resigned, and rollback log.

### Task 4: Final Verification

**Files:**
- Existing verification targets.

- [x] Run `npm test`.
- [x] Run `npm run build`.
- [x] Run `sqlite3 data/scores.db "PRAGMA integrity_check;"`.
- [x] Open local UI and verify management/export sections render.
