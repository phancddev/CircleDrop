import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDiagnosticReport,
  clearDiagnosticLogs,
  diagnosticLog,
  getDiagnosticLogs,
} from "@/diagnostics/logger";

describe("diagnostic logger", () => {
  let store: Record<string, unknown>;

  beforeEach(() => {
    store = {};
    chrome.storage.local.get = vi.fn(async () => store);
    chrome.storage.local.set = vi.fn(async (items) => {
      Object.assign(store, items);
    });
    chrome.storage.local.remove = vi.fn(async (key) => {
      delete store[String(key)];
    });
  });

  it("stores useful scanner metadata and redacts sensitive fields", async () => {
    diagnosticLog("info", "graphql.page_parsed", {
      relation: "following",
      count: 24,
      username: "private-user",
      dsUserId: "123",
      requestUrl: "https://www.instagram.com/graphql/query/?secret=value",
    });
    const logs = await getDiagnosticLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0]?.details).toMatchObject({
      relation: "following",
      count: 24,
      username: "[redacted]",
      dsUserId: "[redacted]",
      requestUrl: "[redacted]",
    });
  });

  it("builds a copyable report and clears it", async () => {
    diagnosticLog("warn", "transport.graphql_fallback", {
      relation: "followers",
      errorCode: "graphql-hash-stale",
    });
    const report = await buildDiagnosticReport();
    expect(report).toContain("CircleDrop diagnostic report");
    expect(report).toContain("transport.graphql_fallback");
    await clearDiagnosticLogs();
    expect(await getDiagnosticLogs()).toEqual([]);
  });
});
