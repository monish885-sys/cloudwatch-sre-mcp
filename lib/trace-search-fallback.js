import { buildTraceInsightsScanCommand } from "./build-scan-command.js";
import { config } from "./config.js";
import { buildScanReport } from "./format-report.js";
import { parseScanStdout } from "./parse-scan.js";
import { runRemoteScript } from "./remote.js";
import { runClusterScan } from "./run-cluster-scan.js";
import { assertSearchToken, assertTraceId } from "./validate.js";

const WIDEN_HOURS = [6, 24, 96, 168];

function uniqueHoursBack(initial) {
  const base = Number(initial);
  const ordered = [base, ...WIDEN_HOURS.filter((h) => h > base)];
  return [...new Set(ordered)].sort((a, b) => a - b);
}

function prefixWideningSteps(initialPrefix) {
  const broad = config.defaultLogPrefix;
  const prefix = initialPrefix ?? broad;
  return prefix === broad ? [prefix] : [prefix, broad];
}

function collectSearchIds(args) {
  const candidates = [];
  if (args.traceId) {
    candidates.push(["traceId", assertTraceId(args.traceId)]);
  }
  if (args.taskProgressId) {
    candidates.push([
      "taskProgressId",
      assertSearchToken(args.taskProgressId, "taskProgressId"),
    ]);
  }
  if (args.journeyId) {
    candidates.push(["journeyId", assertSearchToken(args.journeyId, "journeyId")]);
  }
  if (args.studentId) {
    candidates.push(["studentId", assertSearchToken(args.studentId, "studentId")]);
  }
  if (args.spanId) {
    candidates.push(["spanId", assertSearchToken(args.spanId, "spanId")]);
  }
  if (args.correlationId) {
    candidates.push([
      "correlationId",
      assertSearchToken(args.correlationId, "correlationId"),
    ]);
  }
  if (args.requestId) {
    candidates.push(["requestId", assertSearchToken(args.requestId, "requestId")]);
  }
  if (args.parentSpanId) {
    candidates.push([
      "parentSpanId",
      assertSearchToken(args.parentSpanId, "parentSpanId"),
    ]);
  }

  if (candidates.length === 0) {
    throw new Error("At least one of traceId, taskProgressId, or journeyId is required");
  }

  const seen = new Set();
  const ids = [];
  for (const [label, value] of candidates) {
    if (seen.has(value)) continue;
    seen.add(value);
    ids.push({ label, value });
  }
  return ids;
}

async function runTraceInsightsScan({ prefix, traceId, limit, hoursBack, startedAt }) {
  const remoteScript = buildTraceInsightsScanCommand({
    prefix,
    traceToken: traceId,
    limit,
    hoursBack,
  });
  const { stdout } = await runRemoteScript(remoteScript);
  const completedAt = new Date();
  const { rows, groupsScanned, parseWarnings } = parseScanStdout(stdout);
  const report = buildScanReport({
    prefix,
    filterPattern: `insights-trace:${traceId}`,
    limit,
    hoursBack,
    startedAt,
    completedAt,
    groupsScanned,
    rows,
    parseWarnings,
  });
  return { report, scanEngine: "trace-insights" };
}

/**
 * Programmatic widening funnel for trace investigations.
 */
async function runTraceSearchWithFallback({
  traceId,
  studentId,
  spanId,
  correlationId,
  requestId,
  parentSpanId,
  taskProgressId,
  journeyId,
  logGroupPrefix,
  limit,
  hoursBack,
  startedAt = new Date(),
}) {
  const ids = collectSearchIds({
    traceId,
    studentId,
    spanId,
    correlationId,
    requestId,
    parentSpanId,
    taskProgressId,
    journeyId,
  });
  const hoursSteps = uniqueHoursBack(hoursBack);
  const prefixSteps = prefixWideningSteps(logGroupPrefix ?? config.defaultLogPrefix);
  const attempts = [];

  let last = {
    report: null,
    scanEngine: "exact",
    matchedId: ids[0]?.value,
    matchedLabel: ids[0]?.label ?? "traceId",
    hoursBack: hoursSteps[0],
    prefix: prefixSteps[0],
  };

  for (const hb of hoursSteps) {
    for (const prefix of prefixSteps) {
      for (const { label, value } of ids) {
        const patterns =
          label === "traceId"
            ? [`"${value}"`, value.slice(0, 16)]
            : [`"${value}"`];

        for (const filterPattern of patterns) {
          const { report, scanEngine } = await runClusterScan({
            prefix,
            filterPattern,
            limit,
            hoursBack: hb,
            startedAt,
            mode: "exact",
            isTrace: true,
          });
          const events = report.summary.totalEvents;
          attempts.push({
            label,
            value,
            hoursBack: hb,
            prefix,
            events,
            scanEngine,
            filterPattern,
          });
          last = {
            report,
            scanEngine,
            matchedId: value,
            matchedLabel: label,
            hoursBack: hb,
            prefix,
          };
          if (events > 0) {
            return { ...last, attempts, exhausted: false };
          }
        }
      }
    }
  }

  if (traceId) {
    const hb = hoursSteps[hoursSteps.length - 1];
    const prefix = prefixSteps[prefixSteps.length - 1];
    try {
      const { report, scanEngine } = await runTraceInsightsScan({
        prefix,
        traceId,
        limit,
        hoursBack: hb,
        startedAt,
      });
      attempts.push({
        label: "traceId",
        value: traceId,
        hoursBack: hb,
        prefix,
        events: report.summary.totalEvents,
        scanEngine,
        filterPattern: "insights-regex",
      });
      last = {
        report,
        scanEngine,
        matchedId: traceId,
        matchedLabel: "traceId",
        hoursBack: hb,
        prefix,
      };
      if (report.summary.totalEvents > 0) {
        return { ...last, attempts, exhausted: false };
      }
    } catch {
      attempts.push({
        label: "traceId",
        value: traceId,
        hoursBack: hb,
        prefix,
        events: 0,
        scanEngine: "trace-insights-failed",
      });
    }
  }

  return { ...last, attempts, exhausted: true };
}

function formatFallbackAttempts(attempts) {
  if (!attempts?.length) return "";
  const lines = attempts.map(
    (a) =>
      `- **${a.label}** \`${a.value}\` · ${a.hoursBack}h · \`${a.prefix}\` → ${a.events} event(s) (${a.scanEngine})`
  );
  return ["", "**Automated search attempts (server-side):**", ...lines].join("\n");
}

export {
  collectSearchIds,
  formatFallbackAttempts,
  runTraceSearchWithFallback,
  uniqueHoursBack,
};
