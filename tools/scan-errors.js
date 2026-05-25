import { config } from "../lib/config.js";
import { DEFAULT_BROAD_FILTER } from "../lib/error-filter.js";
import { formatScanMarkdown, runClusterScan } from "../lib/run-cluster-scan.js";
import { toolError, toolResult } from "../lib/response.js";
import { assertHoursBack } from "../lib/validate.js";

const definition = {
  name: "scan_all_services_for_errors",
  description:
    "Scans all AWS EKS microservice log groups under a prefix for recent errors. Uses CloudWatch Logs Insights when possible (fast), with parallel filter-log-events fallback. Returns a short summary with top signals and sample log lines.",
  inputSchema: {
    type: "object",
    properties: {
      limitPerService: {
        type: "number",
        description: "Maximum error log events to fetch per log group (default: 5).",
        default: 5,
      },
      filterPattern: {
        type: "string",
        description: "CloudWatch Logs filter pattern.",
        default: DEFAULT_BROAD_FILTER,
      },
      logGroupPrefix: {
        type: "string",
        description: "Prefix for EKS log groups to scan.",
        default: "/eks/prod/default/",
      },
      hoursBack: {
        type: "number",
        description: "Only include events from the last N hours (default: 1).",
        default: 1,
      },
      scanMode: {
        type: "string",
        enum: ["auto", "insights", "exact"],
        description: "auto = Insights with exact fallback; exact = parallel filter-log-events only.",
      },
    },
  },
};

async function execute(args = {}) {
  const limit = args.limitPerService ?? 5;
  const filterPattern = args.filterPattern ?? DEFAULT_BROAD_FILTER;
  const prefix = args.logGroupPrefix ?? config.defaultLogPrefix;
  const hoursBack = assertHoursBack(args.hoursBack, 1);
  const startedAt = new Date();

  try {
    const { report, scanEngine, volumeWarnings } = await runClusterScan({
      prefix,
      filterPattern,
      limit,
      hoursBack,
      startedAt,
      mode: args.scanMode ?? config.scanMode,
      isTrace: false,
    });

    const markdown = formatScanMarkdown(report, {
      title: "App log scan",
      emptyText: "_No errors in scanned log groups for this window._",
      useCleanWhenEmpty: true,
      scanEngine,
      volumeWarnings,
    });

    return toolResult({
      markdown,
      data: { tool: definition.name, summary: report.summary, scanEngine },
    });
  } catch (error) {
    return toolError({ error, meta: { logGroupPrefix: prefix } });
  }
}

export { definition, execute };
