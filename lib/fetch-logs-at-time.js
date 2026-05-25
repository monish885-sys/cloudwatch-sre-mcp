import { buildPointInTimeScanCommand } from "./build-scan-command.js";
import { config } from "./config.js";
import { filterReportEvents } from "./error-filter.js";
import { buildScanReport } from "./format-report.js";
import { parseScanStdout } from "./parse-scan.js";
import { runRemoteScript } from "./remote.js";

function parseEventTimestampMs(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

async function fetchLogsAtTime({
  logGroupName,
  filterPattern,
  eventTimestamp,
  limit = 50,
  windowMinutes = config.pointInTimeWindowMinutes,
  startedAt = new Date(),
}) {
  const centerTimeMs = parseEventTimestampMs(eventTimestamp);
  if (!centerTimeMs) {
    throw new Error("eventTimestamp must be a valid ISO time or epoch ms");
  }
  if (!logGroupName?.startsWith("/")) {
    throw new Error("logGroupName must be an absolute CloudWatch log group path");
  }

  const remoteScript = buildPointInTimeScanCommand({
    logGroupName,
    filterPattern,
    limit,
    centerTimeMs,
    windowMinutes,
  });
  const { stdout } = await runRemoteScript(remoteScript);
  const completedAt = new Date();
  const { rows, groupsScanned, parseWarnings } = parseScanStdout(stdout);
  let report = buildScanReport({
    prefix: logGroupName,
    filterPattern,
    limit,
    hoursBack: Math.ceil((windowMinutes * 2) / 60) || 1,
    startedAt,
    completedAt,
    groupsScanned,
    rows,
    parseWarnings,
  });
  report = filterReportEvents(report);
  return { report, scanEngine: "point-in-time", centerTimeMs, windowMinutes };
}

export { fetchLogsAtTime, parseEventTimestampMs };
