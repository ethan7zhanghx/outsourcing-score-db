# 外包管理数据库

本项目用于管理本地 SQLite 数据库，并提供导出 CSV 的前端界面。当前版本先支持导出，不包含导入功能。

## 当前结构

```text
外包管理数据库/
├── data/
│   └── scores.db              # 业务 SQLite 数据库
├── legacy/
│   ├── handoff/               # 旧交接文档和占位目录
│   └── suixindai/App.jsx      # 旧随心搭页面备份
├── scripts/
│   └── export_stats.py        # 导出逻辑的唯一准绳
├── server/
│   ├── api.mjs                # 本地 HTTP API
│   ├── db_info.py             # 数据库概览
│   ├── dev.mjs                # 同时启动 API 和 Vite
│   └── export_db.py           # 调用 export_stats.py 的薄包装
├── src/
│   ├── App.jsx                # 本地导出前端
│   ├── main.jsx
│   └── styles.css
├── tests/
│   └── test_export_wrapper.py
├── package.json
└── vite.config.js
```

## 运行

```bash
npm install
npm run dev
```

打开 Vite 输出的本地地址。页面会读取 `data/scores.db`，支持按月份和文件类型导出 CSV，并提供 ZIP 下载。

## 导出一致性

前端导出不重写 SQL。`server/export_db.py` 会直接导入并调用 `scripts/export_stats.py` 中的 7 个导出函数，确保字段、排序、格式化和脚本一致。

验证：

```bash
npm test
```

## 命令行导出

原脚本仍可直接使用：

```bash
python3 scripts/export_stats.py --months 2026-5 --files 7
```
