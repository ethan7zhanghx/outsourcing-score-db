import test from "node:test";
import assert from "node:assert/strict";

import { getPrimaryDownload } from "../src/downloadAction.js";

test("uses the CSV as primary download when one file was generated", () => {
  const action = getPrimaryDownload({
    zipUrl: "/downloads/example.zip",
    generatedFiles: [
      {
        name: "个人积分明细.csv",
        url: "/downloads/example/个人积分明细.csv",
      },
    ],
  });

  assert.deepEqual(action, {
    label: "下载 CSV",
    url: "/downloads/example/个人积分明细.csv",
    filename: "个人积分明细.csv",
    kind: "csv",
  });
});

test("uses the ZIP as primary download when multiple files were generated", () => {
  const action = getPrimaryDownload({
    zipUrl: "/downloads/example.zip",
    generatedFiles: [
      { name: "项目积分.csv", url: "/downloads/example/项目积分.csv" },
      { name: "个人积分明细.csv", url: "/downloads/example/个人积分明细.csv" },
    ],
  });

  assert.deepEqual(action, {
    label: "下载 ZIP",
    url: "/downloads/example.zip",
    filename: "导出文件.zip",
    kind: "zip",
  });
});
