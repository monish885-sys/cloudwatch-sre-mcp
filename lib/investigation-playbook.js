import { config } from "./config.js";
import { DEFAULT_BROAD_FILTER } from "./error-filter.js";
import { extractOtelIdsFromText, inferLogGroupPrefix, mergeIncidentIds } from "./extract-otel-ids.js";
import { fetchLogsAtTime } from "./fetch-logs-at-time.js";
import {
  buildInvestigationFacts,
  buildTimelineFacts,
  formatPlaybookReport,
} from "./format-playbook.js";
import { mergeScanReports } from "./merge-scan-reports.js";
import { runClusterScan } from "./run-cluster-scan.js";
import { reportHasInfraSymptoms, collectSignalsFromReport } from "./signal-followups.js";
import { runTraceSearchWithFallback } from "./trace-search-fallback.js";
import { toolText } from "./tool-text.js";
import { assertHoursBack, assertNamespace, assertTraceId } from "./validate.js";

const BROAD_HOURS_WIDEN = [24, 96, 168];

async function runBroadScanSafe({ prefix, hoursBack, limit, startedAt, scanMode, _widened = false }) {
  try {
    return await runClusterScan({
      prefix,
      filterPattern: DEFAULT_BROAD_FILTER,
      limit,
      hoursBack,
      startedAt,
      mode: scanMode,
      isTrace: false,
    });
  } catch (error) {
    if (_widened) throw error;
    return runClusterScan({
      prefix,
      filterPattern: DEFAULT_BROAD_FILTER,
      limit: Math.min(50, limit * 2),
      hoursBack: Math.min(168, Math.max(hoursBack * 2, 24)),
      startedAt,
      mode: "exact",
      isTrace: false,
      _widened: true,
    });
  }
}

/**
 * Deterministic investigation — no LLM chooses the next tool.
 */
async function runInvestigationPlaybook(args = {}, { toolModules } = {}) {
  const startedAt = new Date();
  const steps = [];
  const extracted = extractOtelIdsFromText(args.query ?? "");
  const rawIds = mergeIncidentIds(extracted, args);
  const ids = {};
  if (rawIds.traceId) ids.traceId = assertTraceId(rawIds.traceId);
  if (rawIds.studentId) ids.studentId = rawIds.studentId;
  if (rawIds.spanId) ids.spanId = rawIds.spanId;
  if (rawIds.parentSpanId) ids.parentSpanId = rawIds.parentSpanId;
  if (rawIds.correlationId) ids.correlationId = rawIds.correlationId;
  if (rawIds.requestId) ids.requestId = rawIds.requestId;
  if (rawIds.taskProgressId) ids.taskProgressId = rawIds.taskProgressId;
  if (rawIds.journeyId) ids.journeyId = rawIds.journeyId;

  const eventTimestamp = rawIds.eventTimestamp ?? args.eventTimestamp;
  const namespace = assertNamespace(args.namespace ?? "default");
  const prefix =
    args.logGroupPrefix ??
    inferLogGroupPrefix(args.query ?? "", undefined) ??
    config.defaultLogPrefix;
  const logGroupForPointInTime = args.logGroupName ?? prefix.replace(/\/$/, "");
  const isSpecificLogGroup =
    logGroupForPointInTime.startsWith("/") &&
    !/^\/eks\/prod\/default$/i.test(logGroupForPointInTime);
  const scanMode = args.scanMode ?? config.scanMode;
  const limit = args.limitPerService ?? (ids.traceId || ids.taskProgressId ? 10 : 5);
  const isTrace = Boolean(ids.traceId || ids.taskProgressId || ids.journeyId);
  const hoursBack = assertHoursBack(args.hoursBack, isTrace ? 6 : 1);
  const checkInfra = args.checkInfra !== false;

  let report;
  let scanEngine = "exact";
  let volumeWarnings = [];
  let matchedId = ids.traceId ?? ids.taskProgressId;
  let matchedLabel = ids.traceId ? "traceId" : "taskProgressId";
  let traceFallbackAttempts = [];
  let exhausted = false;

  if (isTrace) {
    const traceResult = await runTraceSearchWithFallback({
      ...ids,
      logGroupPrefix: prefix,
      limit,
      hoursBack,
      startedAt,
    });
    report = traceResult.report;
    scanEngine = traceResult.scanEngine;
    matchedId = traceResult.matchedId;
    matchedLabel = traceResult.matchedLabel;
    traceFallbackAttempts = traceResult.attempts ?? [];
    exhausted = traceResult.exhausted ?? false;
    steps.push({
      name: "trace_search_with_fallback",
      detail: `prefix ${prefix}, initial ${hoursBack}h`,
      events: report.summary.totalEvents,
    });
  } else {
    ({ report, scanEngine, volumeWarnings } = await runBroadScanSafe({
      prefix,
      hoursBack,
      limit,
      startedAt,
      scanMode,
    }));
    steps.push({
      name: "broad_error_scan",
      detail: `${hoursBack}h · ${prefix}`,
      events: report.summary.totalEvents,
    });
  }

  if (eventTimestamp && isSpecificLogGroup) {
    try {
      const filterPattern = ids.traceId
        ? `"${ids.traceId}"`
        : ids.taskProgressId
          ? `"${ids.taskProgressId}"`
          : DEFAULT_BROAD_FILTER;
      const point = await fetchLogsAtTime({
        logGroupName: logGroupForPointInTime,
        filterPattern,
        eventTimestamp,
        limit: Math.max(limit, 30),
      });
      steps.push({
        name: "point_in_time_fetch",
        detail: `${eventTimestamp} ±${point.windowMinutes}m · ${logGroupForPointInTime}`,
        events: point.report.summary.totalEvents,
      });
      if (point.report.summary.totalEvents > 0) {
        report = mergeScanReports(report, point.report);
        scanEngine = point.scanEngine;
        exhausted = false;
      }
    } catch (error) {
      steps.push({
        name: "point_in_time_fetch_failed",
        detail: String(error.message ?? error).slice(0, 120),
        events: 0,
      });
    }
  }

  if (report.summary.totalEvents === 0) {
    const widenPrefix = config.defaultLogPrefix;
    for (const hb of BROAD_HOURS_WIDEN) {
      const { report: broadReport, scanEngine: broadEngine, volumeWarnings: vw } =
        await runBroadScanSafe({
          prefix: widenPrefix,
          hoursBack: hb,
          limit: Math.max(limit, 15),
          startedAt,
          scanMode: "exact",
        });
      volumeWarnings = [...volumeWarnings, ...(vw ?? [])];
      steps.push({
        name: `broad_error_scan_${hb}h`,
        detail: `${widenPrefix} (exact, widened)`,
        events: broadReport.summary.totalEvents,
      });
      if (broadReport.summary.totalEvents > 0) {
        report = mergeScanReports(report, broadReport);
        scanEngine = broadEngine;
        break;
      }
    }
  }

  const signals = collectSignalsFromReport(report);
  const runInfra =
    checkInfra &&
    toolModules &&
    (report.summary.totalEvents === 0 ||
      reportHasInfraSymptoms(report) ||
      signals.some((s) => ["timeout", "gateway", "OOM", "db-pool", "conn-refused"].includes(s)));

  let k8sEventsMarkdown;
  let k8sPodsMarkdown;
  let infraLogsMarkdown;

  if (runInfra) {
    const infraHours = Math.min(Math.max(hoursBack, 2), 24);
    const [eventsResult, podsResult, infraResult] = await Promise.all([
      toolModules.k8sEvents.execute({ namespace, limit: 15 }),
      toolModules.k8sPods.execute({ namespace }),
      toolModules.infraLogs.execute({ hoursBack: infraHours }),
    ]);
    k8sEventsMarkdown = toolText(eventsResult);
    k8sPodsMarkdown = toolText(podsResult);
    infraLogsMarkdown = toolText(infraResult);
    steps.push({
      name: "infrastructure_checks",
      detail: `namespace ${namespace}`,
      events: null,
    });
  }

  const durationSeconds = Math.round((Date.now() - startedAt.getTime()) / 1000);
  const timeline = buildTimelineFacts(report);
  const facts = buildInvestigationFacts({
    ids,
    report,
    steps,
    matchedId,
    matchedLabel,
    scanEngine,
    infraChecked: runInfra,
    exhausted,
    volumeWarnings,
  });

  const markdown = formatPlaybookReport({
    facts,
    timeline,
    k8sEventsMarkdown,
    k8sPodsMarkdown,
    infraLogsMarkdown,
    durationSeconds,
  });

  return {
    markdown,
    data: {
      tool: "sre_investigate",
      facts,
      timeline,
      summary: report.summary,
      traceFallbackAttempts,
      volumeWarnings,
      durationSeconds,
    },
  };
}

export { runInvestigationPlaybook };
