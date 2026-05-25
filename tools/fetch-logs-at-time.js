import { fetchLogsAtTime } from "../lib/fetch-logs-at-time.js";
import { formatScanMarkdown } from "../lib/run-cluster-scan.js";
import { checkVolumeWarning, formatVolumeWarnings } from "../lib/scan-volume-check.js";
import { toolError, toolResult } from "../lib/response.js";
import { assertTraceId } from "../lib/validate.js";

const definition = {
  name: "fetch_logs_at_time",
  description:
    "Fetches logs from one log group in a narrow time window around a known CloudWatch timestamp (use when the console shows the event time but trace search returns 0).",
  inputSchema: {
    type: "object",
    properties: {
      logGroupName: {
        type: "string",
        description: "Exact log group, e.g. /eks/prod/default/schoolai-service",
      },
      eventTimestamp: {
        type: "string",
        description: "ISO UTC time from CloudWatch, e.g. 2026-05-24T05:46:28.677Z",
      },
      filterPattern: {
        type: "string",
        description: "Optional filter; default searches traceId or taskProgressId if provided.",
      },
      traceId: { type: "string" },
      taskProgressId: { type: "string" },
      windowMinutes: {
        type: "number",
        description: "Minutes before/after eventTimestamp (default 10).",
      },
      limit: { type: "number", default: 50 },
    },
    required: ["logGroupName", "eventTimestamp"],
  },
};

async function execute(args = {}) {
  const logGroupName = String(args.logGroupName ?? "").trim();
  let filterPattern = args.filterPattern;
  if (!filterPattern) {
    if (args.traceId) filterPattern = `"${assertTraceId(args.traceId)}"`;
    else if (args.taskProgressId) filterPattern = `"${String(args.taskProgressId).trim()}"`;
    else filterPattern = "?ERROR ?Exception ?FATAL";
  }

  try {
    const { report, scanEngine, centerTimeMs, windowMinutes } = await fetchLogsAtTime({
      logGroupName,
      filterPattern,
      eventTimestamp: args.eventTimestamp,
      limit: args.limit ?? 50,
      windowMinutes: args.windowMinutes,
    });

    const warnings = checkVolumeWarning(report, {
      hoursBack: 1,
      scanEngine,
    });

    let markdown = formatScanMarkdown(report, {
      title: `Point-in-time · ${logGroupName}`,
      emptyText: `_No events in ±${windowMinutes}m around ${new Date(centerTimeMs).toISOString()}._`,
    });
    markdown += formatVolumeWarnings(warnings);

    return toolResult({
      markdown,
      data: {
        tool: definition.name,
        summary: report.summary,
        scanEngine,
        centerTimeMs,
        volumeWarnings: warnings,
      },
    });
  } catch (error) {
    return toolError({ error, meta: { logGroupName } });
  }
}

export { definition, execute };
