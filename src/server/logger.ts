export type LogEventName =
  | "auth.signup"
  | "auth.login"
  | "auth.login_failed"
  | "auth.locked"
  | "auth.logout"
  | "auth.rate_limited"
  | "ai.requested"
  | "ai.failed"
  | "payment.initiated"
  | "payment.verified"
  | "payment.failed";

export interface LogEntry {
  event: LogEventName;
  userId: string;
  timestamp: string;
}

const ALLOWED_EVENTS: ReadonlySet<LogEventName> = new Set<LogEventName>([
  "auth.signup",
  "auth.login",
  "auth.login_failed",
  "auth.locked",
  "auth.logout",
  "auth.rate_limited",
  "ai.requested",
  "ai.failed",
  "payment.initiated",
  "payment.verified",
  "payment.failed",
]);

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

const recordedLogs: LogEntry[] = [];

export function logEvent(event: LogEventName, payload: { userId: string }): LogEntry {
  if (!ALLOWED_EVENTS.has(event)) {
    throw new Error("Disallowed log event name.");
  }

  if (typeof payload.userId !== "string" || !SAFE_ID_PATTERN.test(payload.userId)) {
    throw new Error("Log payload barred by PRD Q14: identifiers only.");
  }

  const entry: LogEntry = {
    event,
    userId: payload.userId,
    timestamp: new Date().toISOString(),
  };

  recordedLogs.push(entry);
  return entry;
}

export function getRecordedLogs(): ReadonlyArray<LogEntry> {
  return [...recordedLogs];
}

export function clearRecordedLogs(): void {
  recordedLogs.length = 0;
}
