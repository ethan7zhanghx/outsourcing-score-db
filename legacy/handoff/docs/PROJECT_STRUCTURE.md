# 项目结构说明

本项目当前由两部分组成：

- 一个 React 单文件界面源码，用于外包团队成绩、月份、人员和项目数据展示/管理。
- 一个 SQLite 数据库，保存人员、队伍、小组、项目、考试、练习、评分、奖惩和日志数据。

目前目录不是 Git 仓库，也还没有完整的前端工程脚手架，例如 `package.json`、Vite 配置、路由配置或 UI 组件源码。

## 当前结构

```text
外包管理数据库/
├── README.md
├── data/
│   └── scores.db              # SQLite 3 数据库文件
├── docs/
│   ├── OPERATIONS_HANDOFF.md  # 交接与日常操作手册
│   ├── PROJECT_STRUCTURE.md   # 项目结构和数据模型说明
│   └── schema.sql             # 从 scores.db 导出的数据库结构
├── exports/
│   └── README.md              # 导出 CSV 的放置说明
├── incoming/
│   └── README.md              # 原始输入文件和附件说明
├── references/
│   └── README.md              # 业务规则和系统说明放置说明
├── scripts/
│   └── README.md              # 本地维护脚本说明
└── src/
    └── App.jsx                # React 单文件应用源码
```

## 目录职责

### `src/`

存放前端源码。

当前只有 `App.jsx`，它是从原来的 `1.js` 重命名并移动过来的 React 组件文件。该文件依赖：

- `react`
- `xlsx`
- `sonner`
- `lucide-react`
- `@/components/ui/*` 这一组 UI 组件别名

因为项目根目录暂时没有前端构建配置，这个文件还不能直接在当前目录运行。后续如果要恢复为可运行应用，建议补齐 Vite/React 工程结构，并把 `@/components/ui/*` 对应组件纳入项目。

### `data/`

存放业务数据文件。

- `scores.db`：SQLite 数据库主体。

建议在修改数据库前先复制备份，例如：

```bash
cp data/scores.db data/scores.backup.db
```

### `docs/`

存放项目说明、数据库结构和后续设计文档。

- `OPERATIONS_HANDOFF.md`：前任交接内容整理后的日常操作手册。
- `PROJECT_STRUCTURE.md`：当前文件。
- `schema.sql`：使用 `sqlite3 data/scores.db .schema` 导出的数据库 schema，方便不打开数据库也能查看表结构。

### `incoming/`

存放原始输入文件和交接附件，例如项目结果、考试结果、练习结果、人员变动、如流链接 CSV、管理员名单等。

### `exports/`

存放导出后准备上传到随心搭的 CSV。交接中提到需要按月份导出，例如 `2026-5.csv`。

### `scripts/`

存放本地数据库维护、导入和导出脚本。交接中提到的 `export_stats.py` 应放在这里。

### `references/`

存放业务规则和外部系统说明，例如“随心搭-使用方案”“武汉积分方案（试运行）”、示例 CSV 和操作截图。

## 数据库使用

查看表：

```bash
sqlite3 data/scores.db ".tables"
```

查看数据库结构：

```bash
sqlite3 data/scores.db ".schema"
```

查看某张表记录数：

```bash
sqlite3 data/scores.db "SELECT COUNT(*) FROM employees;"
```

## 数据规模概览

截至本次整理，数据库中主要数据量如下：

| 表 | 记录数 | 说明 |
| --- | ---: | --- |
| `months` | 3 | 月份维度，包含 2026 年 4 月、5 月、6 月 |
| `employees` | 105 | 员工/外包人员基础信息 |
| `teams` | 3 | 队伍 |
| `groups_tbl` | 12 | 小组 |
| `projects` | 9 | 项目 |
| `exams` | 2 | 考试 |
| `practices` | 1 | 练习 |
| `employee_monthly_scores` | 300 | 员工月度汇总分 |
| `employee_project_records` | 424 | 员工项目评分记录 |
| `employee_sampling_records` | 156 | 抽检/采样评分记录 |
| `item_annotation_records` | 0 | 题目级标注记录，当前为空 |
| `operation_logs` | 1 | 操作日志 |

## 数据库模块划分

### 基础维度

- `months`：月份维度，`year + month` 唯一。
- `teams`：队伍，如一队、二队、三队。
- `groups_tbl`：小组，如一队1组、二队4组。
- `employees`：人员基础信息，包含姓名、邮箱、在职状态、离职日期。
- `annotation_types`：标注类型，目前有 `GSB`、`SFT`。

### 月度组织关系

- `group_month_config`：某个小组在某个月归属哪个队伍，以及对应组长。
- `employee_month_group`：员工在某个月归属哪个小组。
- `personnel_changes`：人员异动记录，记录调组、负责人变化、生效日期和备注。

这组表说明人员组织关系是按月管理的，不是简单的静态归属。

### 业务任务

- `projects`：项目基础信息，关联月份，可配置标注类型、是否质检、质检模式。
- `exams`：考试任务，关联月份。
- `practices`：练习任务，关联月份。
- `project_items`：项目题目明细，保存题号、问题、原始问题、回复、RAG 内容等。

项目表中的 `check_mode` 目前包含类似 `full` 和 `sampling` 的模式，用来区分全量评分和抽检评分。

### 员工成绩记录

- `employee_project_records`：员工在项目中的成绩，按 `employee_id + project_id + role` 唯一。
- `employee_sampling_records`：员工在抽检项目中的成绩，结构类似项目记录，但包含抽检结果场景、严重错误数等。
- `employee_exam_records`：员工考试成绩。
- `employee_practice_records`：员工练习成绩。
- `employee_monthly_scores`：月度汇总成绩，包含练习分、考试分、项目分、排名加扣分、人工奖惩、总分、评级、准确率、标注数量。

### 题目级标注

- `item_annotation_records`：题目级标注结果，关联 `project_items` 和 `employees`，包含角色、得分、原因、错误类型、是否正确、是否严重错误。

当前这张表为空，说明现有数据主要在员工项目汇总层，而不是题目明细标注层。

### 评分规则

- `scoring_tiers`：通用准确率分档规则。
- `project_scoring_tiers`：按标注类型配置的项目准确率分档规则。
- `severe_error_rules`：严重错误扣分规则。
- `sampling_scoring_rules`：抽检场景评分规则。
- `ranking_reward_rules`：排名奖励规则。

这些表都带有 `effective_from` 字段，说明规则支持按生效时间演进。

### 奖惩与审计

- `rewards_penalties`：按月记录员工或小组的奖惩。
- `operation_logs`：操作日志，记录操作人、操作类型、表名、记录 ID、变更前后值和操作时间。

## 后续建议

- 补齐前端工程脚手架，让 `src/App.jsx` 可以本地运行。
- 将 `src/App.jsx` 拆分为组件、工具函数、数据处理模块和样式模块。
- 从交接附件补齐 `scripts/export_stats.py`、如流链接 CSV、管理员名单和业务规则文档。
- 增加数据库迁移脚本或初始化脚本，避免只能依赖现有 `scores.db`。
- 为常用查询建立视图，例如月度排行榜、员工月度明细、项目成绩明细。
- 增加数据库备份目录和导入导出脚本。
