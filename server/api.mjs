import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API_PORT = Number(process.env.API_PORT || 4174);
const PYTHON = process.env.PYTHON || "python3";
const DB_PATH = path.join(ROOT, "data", "scores.db");
const EXPORT_ROOT = path.join(ROOT, ".local", "exports");

const EXPORT_FILES = new Map([
  ["1", "员工积分排行榜.csv"],
  ["2", "项目准确率.csv"],
  ["3", "项目积分.csv"],
  ["4", "项目参与准确率.csv"],
  ["5", "组项目平均积分.csv"],
  ["6", "考试积分.csv"],
  ["7", "个人积分明细.csv"],
]);

function json(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Access-Control-Allow-Origin": "*",
  });
  res.end(body);
}

function text(res, statusCode, body) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Access-Control-Allow-Origin": "*",
  });
  res.end(body);
}

function run(command, args, input = "") {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const error = new Error(stderr || stdout || `Command failed with code ${code}`);
        error.stdout = stdout;
        error.stderr = stderr;
        error.code = code;
        reject(error);
      }
    });
    if (input) {
      child.stdin.write(input);
    }
    child.stdin.end();
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString();
      if (body.length > 1024 * 1024) {
        reject(new Error("Request body is too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function normalizeFiles(files) {
  if (!Array.isArray(files) || files.length === 0) {
    return ["7"];
  }

  const unique = [...new Set(files.map(String))];
  const invalid = unique.filter((fileId) => !EXPORT_FILES.has(fileId));
  if (invalid.length) {
    throw new Error(`Invalid export file id: ${invalid.join(", ")}`);
  }
  return unique.sort();
}

function normalizeMonths(months) {
  if (!Array.isArray(months) || months.length === 0) {
    return [];
  }

  const unique = [...new Set(months.map(String).map((month) => month.trim()).filter(Boolean))];
  const invalid = unique.filter((month) => !/^\d{4}-\d{1,2}$/.test(month));
  if (invalid.length) {
    throw new Error(`Invalid month: ${invalid.join(", ")}`);
  }
  return unique;
}

function exportId() {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");
  const suffix = Math.random().toString(36).slice(2, 8);
  return `export-${stamp}-${suffix}`;
}

function attachmentHeaders(filename, contentType) {
  const encoded = encodeURIComponent(filename);
  return {
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename*=UTF-8''${encoded}`,
    "Access-Control-Allow-Origin": "*",
  };
}

async function handleSummary(res) {
  const result = await run(PYTHON, ["server/db_info.py", "--db", DB_PATH]);
  json(res, 200, JSON.parse(result.stdout));
}

async function handleExport(req, res) {
  const payload = await readBody(req);
  const months = normalizeMonths(payload.months);
  const files = normalizeFiles(payload.files);
  const id = exportId();
  const outDir = path.join(EXPORT_ROOT, id);
  const zipPath = path.join(EXPORT_ROOT, `${id}.zip`);

  mkdirSync(outDir, { recursive: true });

  const args = ["server/export_db.py", "--db", DB_PATH, "--out", outDir, "--zip", zipPath];
  if (months.length) {
    args.push("--months", ...months);
  }
  if (files.length) {
    args.push("--files", ...files);
  }

  const result = await run(PYTHON, args);
  const generatedFiles = readdirSync(outDir)
    .filter((filename) => filename.endsWith(".csv"))
    .sort()
    .map((filename) => {
      const filePath = path.join(outDir, filename);
      return {
        name: filename,
        sizeBytes: statSync(filePath).size,
        url: `/downloads/${id}/${encodeURIComponent(filename)}`,
      };
    });

  json(res, 200, {
    id,
    months,
    files,
    generatedFiles,
    zipUrl: `/downloads/${id}.zip`,
    stdout: result.stdout,
  });
}

async function runManagementAction(action, payload) {
  const result = await run(
    PYTHON,
    ["scripts/member_management.py", action, "--db", DB_PATH],
    JSON.stringify(payload || {})
  );
  return JSON.parse(result.stdout);
}

async function handleManageSummary(res, url) {
  const payload = {};
  const monthId = url.searchParams.get("month_id");
  if (monthId) {
    payload.month_id = Number(monthId);
  }
  const search = url.searchParams.get("search");
  if (search) {
    payload.search = search;
  }
  const status = url.searchParams.get("status");
  if (status) {
    payload.status = status;
  }
  json(res, 200, await runManagementAction("summary", payload));
}

async function handleManageMutation(req, res, action) {
  const payload = await readBody(req);
  json(res, 200, await runManagementAction(action, payload));
}

function handleDownload(req, res, pathname) {
  const relative = decodeURIComponent(pathname.replace(/^\/downloads\//, ""));

  if (relative.endsWith(".zip") && !relative.includes("/")) {
    const zipPath = path.join(EXPORT_ROOT, relative);
    if (!existsSync(zipPath)) {
      text(res, 404, "Download not found");
      return;
    }
    res.writeHead(200, attachmentHeaders(relative, "application/zip"));
    createReadStream(zipPath).pipe(res);
    return;
  }

  const parts = relative.split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    text(res, 404, "Download not found");
    return;
  }

  const [id, filename] = parts;
  if (path.basename(filename) !== filename || !filename.endsWith(".csv")) {
    text(res, 400, "Invalid filename");
    return;
  }

  const filePath = path.join(EXPORT_ROOT, id, filename);
  if (!existsSync(filePath)) {
    text(res, 404, "Download not found");
    return;
  }

  res.writeHead(200, attachmentHeaders(filename, "text/csv; charset=utf-8"));
  createReadStream(filePath).pipe(res);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  try {
    if (req.method === "GET" && url.pathname === "/api/summary") {
      await handleSummary(res);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/export") {
      await handleExport(req, res);
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/manage/summary") {
      await handleManageSummary(res, url);
      return;
    }

    const manageActions = new Map([
      ["/api/manage/add-employee", "add-employee"],
      ["/api/manage/assign-group", "assign-group"],
      ["/api/manage/mark-resigned", "mark-resigned"],
      ["/api/manage/upsert-infoflow", "upsert-infoflow"],
      ["/api/manage/rollback", "rollback"],
    ]);
    if (req.method === "POST" && manageActions.has(url.pathname)) {
      await handleManageMutation(req, res, manageActions.get(url.pathname));
      return;
    }

    if (req.method === "GET" && url.pathname.startsWith("/downloads/")) {
      handleDownload(req, res, url.pathname);
      return;
    }

    text(res, 404, "Not found");
  } catch (error) {
    json(res, 500, {
      error: error.message,
      stdout: error.stdout || "",
      stderr: error.stderr || "",
    });
  }
});

server.listen(API_PORT, "127.0.0.1", () => {
  console.log(`Local export API listening on http://127.0.0.1:${API_PORT}`);
});
