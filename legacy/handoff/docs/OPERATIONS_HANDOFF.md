# 交接与日常操作手册

这份文档整理自前任交接说明，用来指导后续维护武汉文本标注团队的本地 SQLite 数据、导出 CSV，并上传到随心搭系统。

## 系统定位

这是一个用随心搭搭建的团队数据展示系统。随心搭主要负责：

- 上传数据
- 存储数据
- 展示数据
- 导出数据

由于随心搭自带数据库容量有限，当前方案是：

1. 在本地使用 SQLite 管理完整业务数据。
2. 有新项目、新考试、新练习或人员变动时，在本地写 SQL 更新数据库。
3. 使用导出脚本生成指定月份的 CSV。
4. 在随心搭中选择对应月份并上传 CSV。

随心搭页面目前的数据处理逻辑可通过页面上的 `?` 帮助按钮查看。现有处理逻辑被交接为“没有问题”，后续增加功能时应尽量不改现有数据处理方法，除非已经充分理解系统。

## 本地项目资产

当前项目中已经存在：

- `data/scores.db`：本地 SQLite 数据库。
- `src/App.jsx`：随心搭页面中的 React 单文件源码备份。
- `docs/schema.sql`：从数据库导出的 schema。
- `docs/PROJECT_STRUCTURE.md`：数据库结构与项目结构说明。

交接中提到但当前文件夹内尚未找到的附件：

- `export_stats.py`：导出 CSV 文件的脚本。
- 随心搭使用方案。
- 武汉积分方案（试运行）。
- 如流链接 CSV。
- 管理员名单文件。
- 示例导出 CSV。

建议后续放置位置：

- `scripts/export_stats.py`
- `references/随心搭-使用方案.*`
- `references/武汉积分方案（试运行）.*`
- `incoming/如流链接-YYYY-MM-DD.csv`
- `incoming/管理员名单-YYYY-MM-DD.csv`
- `exports/2026-5.csv`

## 日常更新流程

### 1. 接收原始结果文件

把新项目、新考试、新练习或人员变动的原始文件先放入 `incoming/`。

注意：每次项目、考试、练习结果文件的字段名可能不同，不能默认复用同一个读取脚本。处理前必须先检查字段名。

建议检查命令：

```bash
python3 - <<'PY'
import csv
from pathlib import Path

path = Path("incoming/your-file.csv")
with path.open(newline="", encoding="utf-8-sig") as f:
    reader = csv.reader(f)
    print(next(reader))
PY
```

如果是 Excel 文件，需要用 `xlsx`、`openpyxl` 或其他工具先检查表头。

### 2. 备份数据库

修改数据库前先备份：

```bash
cp data/scores.db data/scores.backup.$(date +%Y%m%d-%H%M%S).db
```

### 3. 理解数据库结构

查看表：

```bash
sqlite3 data/scores.db ".tables"
```

查看结构：

```bash
sqlite3 data/scores.db ".schema"
```

也可以直接阅读：

```text
docs/schema.sql
docs/PROJECT_STRUCTURE.md
```

如果不熟悉 SQL，可以先让工具总结数据库架构，再描述要做的业务操作，让它生成 SQL；但执行前必须人工检查字段、月份、人员和项目对应关系。

### 4. 写 SQL 更新本地数据库

常见更新类型：

- 新增月份。
- 新增或更新人员。
- 维护队伍、小组和组长。
- 维护某月人员归属。
- 新增项目、考试、练习。
- 导入项目、抽检、考试、练习成绩。
- 计算或更新月度汇总分。
- 维护奖惩和人员异动。

人员组织关系是按月份管理的，不能只更新静态人员表。相关表：

- `months`
- `teams`
- `groups_tbl`
- `group_month_config`
- `employee_month_group`
- `personnel_changes`

成绩相关表：

- `projects`
- `exams`
- `practices`
- `employee_project_records`
- `employee_sampling_records`
- `employee_exam_records`
- `employee_practice_records`
- `employee_monthly_scores`

规则相关表中有部分冗余，是为了未来接入其他系统并支持在线修改积分规则。如果后续确认不需要在线规则配置，可以考虑清理。

### 5. 导出指定月份 CSV

交接中提到导出命令如下：

```bash
python3 scripts/export_stats.py --months 2026-5
```

注意：当前文件夹内还没有找到 `export_stats.py`，需要从附件补入 `scripts/` 后再执行。

导出的 CSV 必须包含以下字段：

```text
姓名、邮箱、组名、组长、记录类型、名称、链接
总条目数、正确条目数、准确率
基础积分、严重错误扣分、实得积分、排名奖励、排名扣分、总积分
备注
```

`备注` 可用于标注 `未参与` 等状态。

### 6. 上传到随心搭

随心搭数据按月份管理。

上传步骤：

1. 打开随心搭页面。
2. 先选择要上传的月份。
3. 如果没有对应月份，在右上角新建月份。
4. 上传该月份导出的 CSV 文件。
5. 上传后检查页面数据是否符合预期。

不要把不同月份数据混传到同一个月份下。

## 子系统：如流链接

随心搭无法自动读取访问用户的如流链接，因此需要手动维护并上传。

当前源码读取和上传如流链接时使用随心搭 K-V 存储：

- K-V key：`wuhan_team_infoflow_all_links`
- 上传文件字段：`姓名`、`如流链接`

上传方式：

1. 准备包含 `姓名`、`如流链接` 两列的 CSV 或 Excel。
2. 在随心搭页面点击“上传如流链接”。
3. 系统会按姓名更新链接映射。

如流链接获取方法：

1. 在内搜搜索同学姓名。
2. 示例地址：

```text
https://neisou.baidu.com/new/result/neisou?word=孔泽阳&ds=family&tn=family_redirect
```

3. 点击“如流会话”。
4. 复制获得的如流聊天链接。
5. 新人入队时，把新人追加到如流链接表中。

交接中提到截至 6 月 5 日团队约 100 人已有如流链接 CSV，但该 CSV 当前未在项目文件夹内。

## 子系统：管理员

当前系统有管理员列表，需要维护，避免权限和点赞功能出错。

源码中的管理员 K-V key：

```text
wuhan_team_admins
```

当前管理员比普通成员多的能力：

- 管理员可以每天给任意数量的同学点赞。
- 同一天内，同一个管理员只能给同一个人点赞一次。
- 已点赞后再次点击会撤回点赞。

点赞记录的 K-V key 前缀：

```text
wuhan_team_like_v1_
```

当前版本中，所有对文档有编辑权限的人都可以上传并修改系统数据。后续建议改成：只有指定管理员邮箱可以看到或使用上传、修改按钮。随心搭可以读取访问人的邮箱，因此这个权限控制可以实现。

## 风险提醒

- 不要在没备份数据库的情况下直接写 SQL。
- 不要假设每次结果文件字段相同，必须先检查表头。
- 不要直接修改随心搭现有数据处理逻辑，除非已经理解现有逻辑。
- 不要忘记按月份上传 CSV。
- 如果随心搭 K-V 数据量变大，后续功能可考虑继续放在本地系统中完成。
- 管理员名单、如流链接、积分方案和导出脚本目前需要从附件补齐到项目目录。

## 建议的下一步

1. 找回并放入 `scripts/export_stats.py`。
2. 把“随心搭-使用方案”和“武汉积分方案（试运行）”放入 `references/`。
3. 把如流链接 CSV 和管理员名单放入 `incoming/`，文件名带日期。
4. 写一份 `scripts/README.md`，说明每个脚本的输入、输出和执行示例。
5. 后续新增权限控制：上传按钮、管理员配置按钮只对特定邮箱开放。
