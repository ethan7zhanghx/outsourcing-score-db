import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const viteBin = path.join(ROOT, "node_modules", ".bin", process.platform === "win32" ? "vite.cmd" : "vite");

if (!existsSync(viteBin)) {
  console.error("Vite is not installed. Run npm install first.");
  process.exit(1);
}

const children = [
  spawn("node", ["server/api.mjs"], { cwd: ROOT, stdio: "inherit" }),
  spawn(viteBin, ["--host", "127.0.0.1"], { cwd: ROOT, stdio: "inherit" }),
];

function stopAll(signal) {
  for (const child of children) {
    if (!child.killed) {
      child.kill(signal);
    }
  }
}

for (const child of children) {
  child.on("exit", (code) => {
    if (code && code !== 0) {
      stopAll("SIGTERM");
      process.exit(code);
    }
  });
}

process.on("SIGINT", () => {
  stopAll("SIGINT");
  process.exit(0);
});

process.on("SIGTERM", () => {
  stopAll("SIGTERM");
  process.exit(0);
});
