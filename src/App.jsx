import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Archive,
  CalendarDays,
  Check,
  Database,
  Download,
  FileDown,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  TableProperties,
  UserPlus,
  Users,
} from "lucide-react";
import { getPrimaryDownload } from "./downloadAction.js";
import { buildManageSummaryUrl } from "./manageFilters.js";

const DEFAULT_FILE = "7";
const TABS = [
  { id: "import", label: "数据导入" },
  { id: "manage", label: "数据管理" },
  { id: "export", label: "数据导出" },
];

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatTime(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

async function apiJson(url, options = {}) {
  const response = await fetch(url, options);
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "请求失败");
  }
  return payload;
}

function Stat({ icon: Icon, label, value, tone }) {
  return (
    <div className="stat">
      <div className={`statIcon ${tone}`}>
        <Icon size={18} />
      </div>
      <div>
        <div className="statLabel">{label}</div>
        <div className="statValue">{value}</div>
      </div>
    </div>
  );
}

function TogglePill({ active, children, onClick }) {
  return (
    <button className={`pill ${active ? "active" : ""}`} type="button" onClick={onClick}>
      {active && <Check size={14} />}
      <span>{children}</span>
    </button>
  );
}

function TextInput({ label, value, onChange, placeholder, type = "text", required = false }) {
  return (
    <label className="formField">
      <span>
        {label}
        {required && <b>*</b>}
      </span>
      <input type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function SelectField({ label, value, onChange, children, required = false }) {
  return (
    <label className="formField">
      <span>
        {label}
        {required && <b>*</b>}
      </span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  );
}

function ImportPanel() {
  return (
    <section className="panel emptyPanel">
      <div className="panelHeader">
        <div>
          <h2>数据导入</h2>
          <p>后续接入项目、考试、练习和人员批量导入。</p>
        </div>
        <Database size={22} />
      </div>
    </section>
  );
}

function ManagePanel() {
  const [data, setData] = useState(null);
  const [monthId, setMonthId] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("all");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("active");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [linkDrafts, setLinkDrafts] = useState({});
  const [moveDraft, setMoveDraft] = useState({ employee_id: "", group_id: "", note: "" });
  const manageRequestId = useRef(0);
  const [newEmployee, setNewEmployee] = useState({
    name: "",
    email: "",
    group_id: "",
    infoflow_url: "",
    note: "",
  });

  async function loadManage(filters = {}) {
    const requestId = manageRequestId.current + 1;
    const nextFilters = {
      monthId,
      search,
      status,
      ...filters,
    };

    manageRequestId.current = requestId;
    setLoading(true);
    setError("");
    try {
      const payload = await apiJson(buildManageSummaryUrl(nextFilters));
      if (requestId !== manageRequestId.current) return null;

      setData(payload);
      if (!nextFilters.monthId && payload.selected_month_id) {
        setMonthId(String(payload.selected_month_id));
      }
      if (!newEmployee.group_id && payload.groups?.length) {
        setNewEmployee((current) => ({ ...current, group_id: String(payload.groups[0].group_id) }));
      }
      return payload;
    } catch (err) {
      if (requestId === manageRequestId.current) {
        setError(err.message);
      }
      return null;
    } finally {
      if (requestId === manageRequestId.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        loadManage({ monthId, search, status });
      },
      search.trim() ? 250 : 0
    );

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthId, search, status]);

  const employees = data?.employees || [];
  const groups = data?.groups || [];
  const groupedTeams = useMemo(() => {
    const map = new Map();
    for (const group of groups) {
      if (!map.has(group.team_name)) map.set(group.team_name, []);
      map.get(group.team_name).push(group);
    }
    return [...map.entries()];
  }, [groups]);

  const visibleEmployees = employees.filter((employee) => {
    if (selectedGroupId !== "all" && String(employee.group_id || "") !== selectedGroupId) return false;
    return true;
  });

  async function mutate(endpoint, payload) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await apiJson(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operator: "local-ui", ...payload }),
      });
      setMessage(`已保存，日志批次：${result.batch_id}`);
      await loadManage({ monthId, search, status });
      return result;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function addEmployee(event) {
    event.preventDefault();
    const result = await mutate("/api/manage/add-employee", {
      ...newEmployee,
      month_id: Number(monthId || data?.selected_month_id),
      group_id: Number(newEmployee.group_id),
    });
    if (result) {
      setNewEmployee({ name: "", email: "", group_id: newEmployee.group_id, infoflow_url: "", note: "" });
    }
  }

  async function saveLink(employee) {
    const url = (linkDrafts[employee.employee_id] ?? employee.infoflow_url ?? "").trim();
    if (!url) {
      setError("如流链接不能为空");
      return;
    }
    await mutate("/api/manage/upsert-infoflow", {
      employee_id: employee.employee_id,
      infoflow_url: url,
    });
  }

  async function saveMove(event) {
    event.preventDefault();
    if (!moveDraft.employee_id || !moveDraft.group_id) {
      setError("请选择员工和目标小组");
      return;
    }
    await mutate("/api/manage/assign-group", {
      employee_id: Number(moveDraft.employee_id),
      month_id: Number(monthId),
      group_id: Number(moveDraft.group_id),
      note: moveDraft.note,
    });
    setMoveDraft({ employee_id: "", group_id: "", note: "" });
  }

  async function markResigned(employee) {
    const ok = window.confirm(`确认将 ${employee.name} 标记为离职？`);
    if (!ok) return;
    await mutate("/api/manage/mark-resigned", {
      employee_id: employee.employee_id,
      resign_date: today(),
      note: "界面标记离职",
    });
  }

  async function rollback(batchId) {
    const ok = window.confirm(`确认回滚批次 ${batchId}？`);
    if (!ok) return;
    await mutate("/api/manage/rollback", { batch_id: batchId });
  }

  return (
    <section className="manageLayout">
      <div className="panel manageMain">
        <div className="panelHeader">
          <div>
            <h2>成员管理</h2>
            <p>所有写操作都会生成数据库备份和回滚日志。</p>
          </div>
          <Users size={22} />
        </div>

        <div className="manageFilters">
          <SelectField label="月份" value={monthId} onChange={(value) => setMonthId(value)}>
            {(data?.months || []).map((month) => (
              <option key={month.month_id} value={month.month_id}>
                {month.label}
              </option>
            ))}
          </SelectField>
          <SelectField label="状态" value={status} onChange={setStatus}>
            <option value="active">在职</option>
            <option value="resigned">离职</option>
            <option value="all">全部</option>
          </SelectField>
          <label className="formField searchField">
            <span>搜索</span>
            <div className="inputWithIcon">
              <Search size={16} />
              <input value={search} placeholder="姓名或邮箱" onChange={(event) => setSearch(event.target.value)} />
            </div>
          </label>
          <button
            className="iconButton filterButton"
            type="button"
            onClick={() => loadManage({ monthId, search, status })}
            disabled={loading}
          >
            {loading ? <Loader2 size={18} className="spin" /> : <RefreshCw size={18} />}
            <span>刷新</span>
          </button>
        </div>

        {error && <div className="alert">{error}</div>}
        {message && <div className="success">{message}</div>}

        <div className="groupBar">
          <TogglePill active={selectedGroupId === "all"} onClick={() => setSelectedGroupId("all")}>
            全部
          </TogglePill>
          {groups.map((group) => (
            <TogglePill
              key={group.group_id}
              active={selectedGroupId === String(group.group_id)}
              onClick={() => setSelectedGroupId(String(group.group_id))}
            >
              {group.group_name}
            </TogglePill>
          ))}
        </div>

        <div className="tableWrap">
          <table className="dataTable">
            <thead>
              <tr>
                <th>员工</th>
                <th>当前小组</th>
                <th>状态</th>
                <th>如流链接</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {visibleEmployees.map((employee) => (
                <tr key={employee.employee_id}>
                  <td>
                    <strong>{employee.name}</strong>
                    <span>{employee.email || "-"}</span>
                    <small>ID {employee.employee_id}</small>
                  </td>
                  <td>
                    <strong>{employee.group_name || "未分组"}</strong>
                    <span>{employee.leader_name ? `组长：${employee.leader_name}` : ""}</span>
                  </td>
                  <td>
                    <span className={`statusBadge ${employee.status}`}>{employee.status}</span>
                    {employee.resign_date && <span>{employee.resign_date}</span>}
                  </td>
                  <td>
                    <input
                      className="linkInput"
                      value={linkDrafts[employee.employee_id] ?? employee.infoflow_url ?? ""}
                      placeholder="baidu://message?id=..."
                      onChange={(event) =>
                        setLinkDrafts((current) => ({ ...current, [employee.employee_id]: event.target.value }))
                      }
                    />
                  </td>
                  <td>
                    <div className="rowActions">
                      <button type="button" onClick={() => saveLink(employee)} disabled={saving}>
                        保存链接
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setMoveDraft({
                            employee_id: String(employee.employee_id),
                            group_id: String(employee.group_id || groups[0]?.group_id || ""),
                            note: "",
                          })
                        }
                      >
                        调组
                      </button>
                      {employee.status !== "resigned" && (
                        <button className="dangerText" type="button" onClick={() => markResigned(employee)} disabled={saving}>
                          离职
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!visibleEmployees.length && (
                <tr>
                  <td colSpan="5" className="emptyCell">
                    暂无成员
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <aside className="manageSide">
        <form className="panel sideCard" onSubmit={addEmployee}>
          <div className="sideTitle">
            <UserPlus size={18} />
            <h3>新增成员</h3>
          </div>
          <TextInput
            label="姓名"
            value={newEmployee.name}
            onChange={(value) => setNewEmployee((current) => ({ ...current, name: value }))}
            required
          />
          <TextInput
            label="邮箱"
            value={newEmployee.email}
            onChange={(value) => setNewEmployee((current) => ({ ...current, email: value }))}
            placeholder="name@example.com"
          />
          <SelectField
            label="小组"
            value={newEmployee.group_id}
            onChange={(value) => setNewEmployee((current) => ({ ...current, group_id: value }))}
            required
          >
            {groups.map((group) => (
              <option key={group.group_id} value={group.group_id}>
                {group.group_name}
              </option>
            ))}
          </SelectField>
          <TextInput
            label="如流链接"
            value={newEmployee.infoflow_url}
            onChange={(value) => setNewEmployee((current) => ({ ...current, infoflow_url: value }))}
            placeholder="baidu://message?id=..."
          />
          <TextInput
            label="备注"
            value={newEmployee.note}
            onChange={(value) => setNewEmployee((current) => ({ ...current, note: value }))}
          />
          <button className="primaryButton" type="submit" disabled={saving || !newEmployee.name || !newEmployee.group_id}>
            <Save size={18} />
            <span>保存成员</span>
          </button>
        </form>

        <form className="panel sideCard" onSubmit={saveMove}>
          <div className="sideTitle">
            <Users size={18} />
            <h3>调整分组</h3>
          </div>
          <SelectField label="员工" value={moveDraft.employee_id} onChange={(value) => setMoveDraft((current) => ({ ...current, employee_id: value }))}>
            <option value="">选择员工</option>
            {employees.map((employee) => (
              <option key={employee.employee_id} value={employee.employee_id}>
                {employee.name} · {employee.email || employee.employee_id}
              </option>
            ))}
          </SelectField>
          <SelectField label="目标小组" value={moveDraft.group_id} onChange={(value) => setMoveDraft((current) => ({ ...current, group_id: value }))}>
            <option value="">选择小组</option>
            {groups.map((group) => (
              <option key={group.group_id} value={group.group_id}>
                {group.group_name}
              </option>
            ))}
          </SelectField>
          <TextInput label="备注" value={moveDraft.note} onChange={(value) => setMoveDraft((current) => ({ ...current, note: value }))} />
          <button className="primaryButton subtle" type="submit" disabled={saving || !moveDraft.employee_id || !moveDraft.group_id}>
            <Save size={18} />
            <span>保存分组</span>
          </button>
        </form>

        <div className="panel sideCard">
          <div className="sideTitle">
            <History size={18} />
            <h3>变更日志</h3>
          </div>
          <div className="batchList">
            {(data?.recent_batches || []).map((batch) => (
              <div key={batch.batch_id} className="batchItem">
                <strong>{batch.description || batch.operation}</strong>
                <span>{batch.created_at}</span>
                <small>{batch.batch_id}</small>
                {batch.rolled_back_at ? (
                  <em>已回滚</em>
                ) : (
                  batch.operation !== "rollback" && (
                    <button type="button" onClick={() => rollback(batch.batch_id)} disabled={saving}>
                      <RotateCcw size={14} />
                      回滚
                    </button>
                  )
                )}
              </div>
            ))}
            {!(data?.recent_batches || []).length && <div className="emptySmall">暂无日志</div>}
          </div>
        </div>
      </aside>
    </section>
  );
}

function ExportPanel({ summary, reloadSummary }) {
  const [selectedMonths, setSelectedMonths] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState([DEFAULT_FILE]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportResult, setExportResult] = useState(null);
  const [showTables, setShowTables] = useState(false);

  const exportFiles = summary?.exportFiles || [];
  const months = summary?.months || [];
  const counts = summary?.counts || [];
  const primaryDownload = getPrimaryDownload(exportResult);

  const selectedMonthText = useMemo(() => {
    if (!selectedMonths.length) return "全部月份";
    return selectedMonths.join("、");
  }, [selectedMonths]);

  const selectedFileNames = useMemo(
    () =>
      selectedFiles
        .map((id) => exportFiles.find((file) => file.id === id)?.name)
        .filter(Boolean),
    [selectedFiles, exportFiles]
  );

  function toggleMonth(monthKey) {
    setSelectedMonths((current) =>
      current.includes(monthKey) ? current.filter((item) => item !== monthKey) : [...current, monthKey].sort()
    );
  }

  function toggleFile(fileId) {
    setSelectedFiles((current) => {
      if (current.includes(fileId)) {
        const next = current.filter((item) => item !== fileId);
        return next.length ? next : [DEFAULT_FILE];
      }
      return [...current, fileId].sort();
    });
  }

  async function runExport() {
    setExporting(true);
    setExportError("");
    setExportResult(null);
    try {
      const payload = await apiJson("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ months: selectedMonths, files: selectedFiles }),
      });
      setExportResult(payload);
    } catch (error) {
      setExportError(error.message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="layout">
      <div className="panel exportPanel">
        <div className="panelHeader">
          <div>
          <h2>数据导出</h2>
            <p>{summary?.database.path || "读取数据库中..."}</p>
          </div>
          <button className="iconOnly" type="button" onClick={reloadSummary}>
            <RefreshCw size={18} />
          </button>
        </div>

        <div className="fieldBlock">
          <div className="fieldTitle">月份</div>
          <div className="pillRow">
            <TogglePill active={selectedMonths.length === 0} onClick={() => setSelectedMonths([])}>
              全部
            </TogglePill>
            {months.map((month) => (
              <TogglePill key={month.key} active={selectedMonths.includes(month.key)} onClick={() => toggleMonth(month.key)}>
                {month.key}
              </TogglePill>
            ))}
          </div>
        </div>

        <div className="fieldBlock">
          <div className="fieldTitle">文件</div>
          <div className="toolbar">
            <button type="button" onClick={() => setSelectedFiles(exportFiles.map((file) => file.id))}>
              全选
            </button>
            <button type="button" onClick={() => setSelectedFiles([DEFAULT_FILE])}>
              默认
            </button>
          </div>
          <div className="fileGrid">
            {exportFiles.map((file) => (
              <button
                key={file.id}
                className={`fileOption ${selectedFiles.includes(file.id) ? "selected" : ""}`}
                type="button"
                onClick={() => toggleFile(file.id)}
              >
                <span className="fileNumber">{file.id}</span>
                <span>{file.name}</span>
                {selectedFiles.includes(file.id) && <Check size={16} />}
              </button>
            ))}
          </div>
        </div>

        <div className="exportSummary">
          <div>
            <span>月份</span>
            <strong>{selectedMonthText}</strong>
          </div>
          <div>
            <span>文件</span>
            <strong>{selectedFileNames.length ? selectedFileNames.join("、") : "-"}</strong>
          </div>
        </div>

        <button className="primaryButton" type="button" onClick={runExport} disabled={exporting || !summary}>
          {exporting ? <Loader2 size={18} className="spin" /> : <Download size={18} />}
          <span>{exporting ? "导出中" : "开始导出"}</span>
        </button>

        {exportError && <div className="alert">{exportError}</div>}

        {exportResult && (
          <div className="resultBox">
            <div className="resultHeader">
              <div>
                <h3>导出完成</h3>
                <p>{exportResult.generatedFiles.length} 个 CSV 文件</p>
              </div>
              <a className="zipButton" href={primaryDownload.url}>
                {primaryDownload.kind === "zip" ? <Archive size={16} /> : <FileDown size={16} />}
                <span>{primaryDownload.label}</span>
              </a>
            </div>
            <div className="downloadList">
              {exportResult.generatedFiles.map((file) => (
                <a key={file.name} href={file.url}>
                  <span>{file.name}</span>
                  <span>{formatBytes(file.sizeBytes)}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      <aside className="sidePanel">
        <button className="sideToggle" type="button" onClick={() => setShowTables((value) => !value)}>
          <span>数据表概览</span>
          <TableProperties size={18} className={showTables ? "open" : ""} />
        </button>
        <div className={`tableCounts ${showTables ? "visible" : ""}`}>
          {counts.map((item) => (
            <div key={item.table} className="countRow">
              <span>{item.table}</span>
              <strong>{item.count ?? "-"}</strong>
            </div>
          ))}
        </div>
      </aside>
    </section>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState("manage");
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState("");
  const [loadingSummary, setLoadingSummary] = useState(true);

  async function loadSummary() {
    setLoadingSummary(true);
    setSummaryError("");
    try {
      setSummary(await apiJson("/api/summary"));
    } catch (error) {
      setSummaryError(error.message);
    } finally {
      setLoadingSummary(false);
    }
  }

  useEffect(() => {
    loadSummary();
  }, []);

  const counts = summary?.counts || [];
  return (
    <main className="appShell">
      <section className="topBar">
        <div>
          <p className="eyebrow">SQLite Control Console</p>
          <h1>外包管理数据库</h1>
        </div>
        <button className="iconButton" type="button" onClick={loadSummary} disabled={loadingSummary}>
          {loadingSummary ? <Loader2 size={18} className="spin" /> : <RefreshCw size={18} />}
          <span>刷新</span>
        </button>
      </section>

      <section className="statsGrid">
        <Stat icon={Database} label="数据库文件" value={summary ? formatBytes(summary.database.sizeBytes) : "-"} tone="blue" />
        <Stat icon={CalendarDays} label="月份" value={summary ? `${summary.months.length} 个` : "-"} tone="teal" />
        <Stat icon={Users} label="员工" value={counts.find((item) => item.table === "employees")?.count ?? "-"} tone="amber" />
        <Stat icon={Activity} label="更新时间" value={summary ? formatTime(summary.database.modifiedAt) : "-"} tone="violet" />
      </section>

      {summaryError && <div className="alert">{summaryError}</div>}

      <nav className="mainTabs">
        {TABS.map((tab) => (
          <button key={tab.id} className={activeTab === tab.id ? "active" : ""} type="button" onClick={() => setActiveTab(tab.id)}>
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "import" && <ImportPanel />}
      {activeTab === "manage" && <ManagePanel />}
      {activeTab === "export" && <ExportPanel summary={summary} reloadSummary={loadSummary} />}
    </main>
  );
}
