import { buildMultiPrefixScanCommand } from "../lib/build-scan-command.js";
import { buildScanReport, formatScanBrief } from "../lib/format-report.js";
import { parseScanStdout } from "../lib/parse-scan.js";
import { runRemoteScript } from "../lib/remote.js";
import { toolError, toolResult } from "../lib/response.js";
import { assertHoursBack, assertLogPrefixes } from "../lib/validate.js";

const DEFAULT_INFRA_PREFIXES = [
  "/aws/rds/",
  "/aws/eks/",
  "/aws/vpc/flowlogs",
  "/aws/elasticloadbalancing/",
];

const definition = {
  name: "scan_infrastructure_logs",
  description:
    "Scans non-application CloudWatch log groups (RDS, EKS control plane/host, VPC flow logs, load balancers) for systemic infrastructure failures.",
  inputSchema: {
    type: "object",
    properties: {
      logGroupPrefixes: {
        type: "array",
        items: { type: "string" },
        description: "Log group prefixes to scan.",
        default: DEFAULT_INFRA_PREFIXES,
      },
      filterPattern: {
        type: "string",
        description: "CloudWatch Logs filter pattern.",
        default: "?ERROR ?error ?fail ?timeout ?denied ?refused",
      },
      limitPerGroup: {
        type: "number",
        description: "Max events per log group (default: 5).",
        default: 5,
      },
      hoursBack: {
        type: "number",
        description: "Lookback window in hours (default: 1).",
        default: 1,
      },
    },
  },
};

async function execute(args = {}) {
  const prefixes = assertLogPrefixes(args.logGroupPrefixes ?? DEFAULT_INFRA_PREFIXES);
  const filterPattern = args.filterPattern ?? "?ERROR ?error ?fail ?timeout ?denied ?refused";
  const limit = args.limitPerGroup ?? 5;
  const hoursBack = assertHoursBack(args.hoursBack, 1);
  const startedAt = new Date();
  const combinedPrefix = prefixes.join(",");

  try {
    const remoteScript = buildMultiPrefixScanCommand({
      prefixes,
      filterPattern,
      limit,
      hoursBack,
    });
    const { stdout } = await runRemoteScript(remoteScript);
    const completedAt = new Date();
    const { rows, groupsScanned, parseWarnings } = parseScanStdout(stdout);

    const report = buildScanReport({
      prefix: combinedPrefix,
      filterPattern,
      limit,
      hoursBack,
      startedAt,
      completedAt,
      groupsScanned,
      rows,
      parseWarnings,
    });

    const markdown = formatScanBrief(report, {
      title: "Infra logs (RDS/EKS/VPC/ELB)",
      emptyText: "_No infra log matches in this window._",
    });

    return toolResult({
      markdown,
      data: { tool: definition.name, summary: report.summary },
    });
  } catch (error) {
    return toolError({ error, meta: { prefixes } });
  }
}

export { definition, execute };
