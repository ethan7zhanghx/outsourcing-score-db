export function buildManageSummaryUrl({ monthId = "", search = "", status = "" } = {}) {
  const params = new URLSearchParams();
  const normalizedMonthId = String(monthId).trim();
  const normalizedSearch = String(search).trim();
  const normalizedStatus = String(status).trim();

  if (normalizedMonthId) params.set("month_id", normalizedMonthId);
  if (normalizedSearch) params.set("search", normalizedSearch);
  if (normalizedStatus) params.set("status", normalizedStatus);

  const query = params.toString();
  return query ? `/api/manage/summary?${query}` : "/api/manage/summary";
}
