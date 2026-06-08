export function getPrimaryDownload(exportResult) {
  const files = exportResult?.generatedFiles || [];

  if (files.length === 1) {
    return {
      label: "下载 CSV",
      url: files[0].url,
      filename: files[0].name,
      kind: "csv",
    };
  }

  return {
    label: "下载 ZIP",
    url: exportResult?.zipUrl || "",
    filename: "导出文件.zip",
    kind: "zip",
  };
}
