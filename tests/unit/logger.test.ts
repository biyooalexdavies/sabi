import { describe, it, expect } from "vitest";
import { logEvent, getRecordedLogs, clearRecordedLogs } from "@/server/logger";

describe("Q14 Privacy Log Door", () => {
  it("Q14 records allowed event names with safe opaque identifiers only", () => {
    clearRecordedLogs();
    logEvent("auth.signup", { userId: "usr_12345" });
    const logs = getRecordedLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0]?.event).toBe("auth.signup");
    expect(logs[0]?.userId).toBe("usr_12345");
  });

  it("Q14 rejects planted email addresses, phone numbers, names, and free text in log calls", () => {
    clearRecordedLogs();
    expect(() => logEvent("auth.login", { userId: "chiamaka.planted@unilag.edu.ng" })).toThrow();
    expect(() => logEvent("auth.login", { userId: "+2348012345678" })).toThrow();
    expect(() => logEvent("auth.login", { userId: "Chiamaka Obi Planted Name" })).toThrow();
    expect(() =>
      logEvent("auth.login", { userId: "What is opportunity cost in economics?" }),
    ).toThrow();
    expect(getRecordedLogs()).toHaveLength(0);
  });
});
