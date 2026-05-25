import { config } from "../lib/config.js";
import { DEFAULT_BROAD_FILTER } from "../lib/error-filter.js";
import { formatInvestigateReport } from "../lib/format-incident.js";
import { formatScanMarkdown, runClusterScan } from "../lib/run-cluster-scan.js";
import { reportHasInfraSymptoms } from "../lib/signal-followups.js";
import {
  formatFallbackAttempts,
  runTraceSearchWithFallback,
} from "../lib/trace-search-fallback.js";
import { toolText } from "../lib/tool-text.js";
import { toolError, toolResult } from "../lib/response.js";
import { assertHoursBack, assertNamespace, assertTraceId } from "../lib/validate.js";
import * as infraLogs from "./infra-logs.js";
import * as k8sEvents from "./k8s-events.js";
import * as k8sPods from "./k8s-pods.js";

const definition = {
  name: "investigate_incident",
  description:
    "Runs the full SRE playbook in one call: trace search OR broad error scan (CloudWatch Insights with exact fallback), then auto-checks Kubernetes and infra logs when symptoms suggest infrastructure issues.",
  inputSchema: {
    type: "object",
    properties: {
      traceId: {
        type: "string",
        description: "Optional traceId, correlationId, or requestId. When set, runs exact trace search with server-side fallback (studentId, spanId, wider window).",
      },
      studentId: {
        type: "string",
        description: "Optional student/user id for automated retry when traceId is empty in logs.",
      },
      spanId: { type: "string", description: "Optional OpenTelemetry spanId for automated retry." },
      correlationId: {
        type: "string",
        description: "Optional correlationId when different from traceId.",
      },
      requestId: { type: "string", description: "Optional requestId for automated retry." },
      parentSpanId: { type: "string", description: "Optional parentSpanId for automated retry." },
      taskProgressId: { type: "string", description: "Optional taskProgressId for automated retry." },
      journeyId: { type: "string", description: "Optional journeyId for automated retry." },
      eventTimestamp: {
        type: "string",
        description: "ISO UTC time from CloudWatch console for point-in-time fetch.",
      },
      logGroupPrefix: {
        type: "string",
        description: "Prefix for EKS log groups.",
        default: "/eks/prod/default/",
      },
      namespace: {
        type: "string",
        description: "Kubernetes namespace for pod/event checks.",
        default: "default",
      },
      hoursBack: {
        type: "number",
        description: "Lookback window in hours (default: 1 for broad scan, 6 when traceId is set).",
      },
      limitPerService: {
        type: "number",
        description: "Max log events per service/log group.",
      },
      filterPattern: {
        type: "string",
        description: "CloudWatch filter for broad scan (ignored when traceId is set).",
        default: DEFAULT_BROAD_FILTER,
      },
      scanMode: {
        type: "string",
        enum: ["auto", "insights", "exact"],
        description: "Broad scan engine: auto (Insights, fallback exact), insights, or exact only.",
      },
      checkInfra: {
        type: "boolean",
        description: "When true (default), run K8s + infra log checks if logs show timeout/502/OOM/pool symptoms.",
        default: true,
      },
    },
  },
};

async function execute(args = {}) {
  const startedAt = new Date();
  const prefix = args.logGroupPrefix ?? config.defaultLogPrefix;
  const namespace = assertNamespace(args.namespace ?? "default");
  const traceId = args.traceId ? assertTraceId(args.traceId) : undefined;
  const isTrace = Boolean(traceId || args.taskProgressId || args.journeyId);
  const hoursBack = assertHoursBack(args.hoursBack, isTrace ? 6 : 1);
  const limit = args.limitPerService ?? (isTrace ? 10 : 5);
  const filterPattern = traceId
    ? `"${traceId}"`
    : (args.filterPattern ?? DEFAULT_BROAD_FILTER);
  const scanMode = args.scanMode ?? config.scanMode;
  const checkInfra = args.checkInfra !== false;

  let report;
  let scanEngine;
  let traceFallbackAttempts;
  let matchedId = traceId;
  let matchedLabel = "traceId";

  try {
    if (isTrace) {
      const traceResult = await runTraceSearchWithFallback({
        traceId,
        studentId: args.studentId,
        spanId: args.spanId,
        correlationId: args.correlationId,
        requestId: args.requestId,
        parentSpanId: args.parentSpanId,
        taskProgressId: args.taskProgressId,
        journeyId: args.journeyId,
        logGroupPrefix: prefix,
        limit,
        hoursBack,
        startedAt,
      });
      report = traceResult.report;
      scanEngine = traceResult.scanEngine;
      traceFallbackAttempts = traceResult.attempts;
      matchedId = traceResult.matchedId;
      matchedLabel = traceResult.matchedLabel;
    } else {
      ({ report, scanEngine } = await runClusterScan({
        prefix,
        filterPattern,
        limit,
        hoursBack,
        startedAt,
        mode: scanMode,
        isTrace: false,
      }));
    }

    const traceTitle =
      matchedLabel === "traceId"
        ? `Trace \`${matchedId}\``
        : `Trace search (matched **${matchedLabel}** \`${matchedId}\`)`;

    let logMarkdown = formatScanMarkdown(report, {
      title: isTrace ? traceTitle : "App log scan",
      emptyText: isTrace
        ? `_No logs matched any provided id after automated widening._`
        : "_No errors in scanned log groups for this window._",
      useCleanWhenEmpty: !isTrace,
    });
    if (isTrace && traceFallbackAttempts) {
      logMarkdown += formatFallbackAttempts(traceFallbackAttempts);
    }

    const runInfra = checkInfra && reportHasInfraSymptoms(report);
    let k8sEventsMarkdown;
    let k8sPodsMarkdown;
    let infraLogsMarkdown;

    if (runInfra) {
      const [eventsResult, podsResult, infraResult] = await Promise.all([
        k8sEvents.execute({ namespace, limit: 15 }),
        k8sPods.execute({ namespace }),
        infraLogs.execute({ hoursBack: Math.min(hoursBack, 2) }),
      ]);
      k8sEventsMarkdown = toolText(eventsResult);
      k8sPodsMarkdown = toolText(podsResult);
      infraLogsMarkdown = toolText(infraResult);
    }

    const durationSeconds = Math.round((Date.now() - startedAt.getTime()) / 1000);
    const markdown = formatInvestigateReport({
      traceId,
      matchedId,
      matchedLabel,
      traceFallbackAttempts,
      logMarkdown,
      report,
      scanEngine,
      k8sEventsMarkdown,
      k8sPodsMarkdown,
      infraLogsMarkdown,
      infraChecked: runInfra,
      durationSeconds,
    });

    return toolResult({
      markdown,
      data: {
        tool: definition.name,
        traceId,
        scanEngine,
        summary: report.summary,
        infraChecked: runInfra,
        durationSeconds,
      },
    });
  } catch (error) {
    return toolError({ error, meta: { traceId, logGroupPrefix: prefix } });
  }
}

export { definition, execute };
