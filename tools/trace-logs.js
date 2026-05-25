import { config } from "../lib/config.js";
import { formatScanMarkdown } from "../lib/run-cluster-scan.js";
import { toolError, toolResult } from "../lib/response.js";
import {
  formatFallbackAttempts,
  runTraceSearchWithFallback,
} from "../lib/trace-search-fallback.js";
import { assertHoursBack, assertTraceId } from "../lib/validate.js";

const alternateIdProperties = {
  studentId: {
    type: "string",
    description:
      "Optional student/user id from OTel or app logs. Server auto-retries when traceId returns zero events.",
  },
  spanId: {
    type: "string",
    description: "Optional OpenTelemetry spanId (16 hex chars typical).",
  },
  correlationId: {
    type: "string",
    description: "Optional correlationId if different from traceId.",
  },
  requestId: {
    type: "string",
    description: "Optional requestId / x-request-id substring.",
  },
  parentSpanId: {
    type: "string",
    description: "Optional parentSpanId from OTel context.",
  },
  taskProgressId: {
    type: "string",
    description: "Optional taskProgressId when traceId is absent in logs.",
  },
  journeyId: { type: "string", description: "Optional journeyId." },
};

const definition = {
  name: "search_logs_by_trace",
  description:
    "Traces a request across EKS microservice log groups by traceId and optional OTel fields (studentId, spanId, correlationId). Uses exact per-group filter-log-events. When the primary trace returns zero events, the server automatically retries alternate IDs and widens hoursBack / logGroupPrefix — do not invent logs; read the tool markdown and Automated search attempts section.",
  inputSchema: {
    type: "object",
    properties: {
      traceId: {
        type: "string",
        description: "traceId, correlationId, or requestId substring to search for.",
      },
      ...alternateIdProperties,
      logGroupPrefix: {
        type: "string",
        description: "Prefix for EKS log groups to scan.",
        default: "/eks/prod/default/",
      },
      limitPerService: {
        type: "number",
        description: "Max events per log group (default: 10).",
        default: 10,
      },
      hoursBack: {
        type: "number",
        description: "Initial lookback in hours; server may widen to 24/96/168 on empty (default: 6).",
        default: 6,
      },
    },
  },
};

async function execute(args = {}) {
  if (!args.traceId && !args.taskProgressId && !args.journeyId) {
    return toolError({
      error: new Error("Provide traceId, taskProgressId, or journeyId"),
    });
  }
  const traceId = args.traceId ? assertTraceId(args.traceId) : undefined;
  const prefix = args.logGroupPrefix ?? config.defaultLogPrefix;
  const limit = args.limitPerService ?? 10;
  const hoursBack = assertHoursBack(args.hoursBack, 6);
  const startedAt = new Date();

  try {
    const result = await runTraceSearchWithFallback({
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

    const { report, scanEngine, matchedId, matchedLabel, attempts, exhausted } =
      result;
    const title =
      matchedLabel === "traceId"
        ? `Trace \`${matchedId}\``
        : `Trace search (matched **${matchedLabel}** \`${matchedId}\`)`;

    let markdown = formatScanMarkdown(report, {
      title,
      emptyText: exhausted
        ? `_No logs matched any provided id after automated widening (see attempts below)._`
        : `_No logs contain this id in the last ${hoursBack}h._`,
    });
    markdown += formatFallbackAttempts(attempts);

    return toolResult({
      markdown,
      data: {
        tool: definition.name,
        traceId,
        matchedId,
        matchedLabel,
        summary: report.summary,
        scanEngine,
        attempts,
        exhausted,
      },
    });
  } catch (error) {
    return toolError({ error, meta: { traceId } });
  }
}

export { definition, execute };
