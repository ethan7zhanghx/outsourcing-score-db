import test from "node:test";
import assert from "node:assert/strict";

import { buildManageSummaryUrl } from "../src/manageFilters.js";

test("builds the manage summary URL from the current filters", () => {
  assert.equal(
    buildManageSummaryUrl({ monthId: "2", search: " 张三 ", status: "active" }),
    "/api/manage/summary?month_id=2&search=%E5%BC%A0%E4%B8%89&status=active"
  );
});

test("omits empty search and month filters", () => {
  assert.equal(
    buildManageSummaryUrl({ monthId: "", search: "   ", status: "all" }),
    "/api/manage/summary?status=all"
  );
});
