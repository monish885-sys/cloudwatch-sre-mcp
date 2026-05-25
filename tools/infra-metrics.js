import { buildMetricsCommand } from "../lib/build-scan-command.js";
import { assessMetricHealth, parseMetricsJson } from "../lib/parse-metrics.js";
import { formatMetricsReport } from "../lib/format-metrics.js";
import { runRemoteScript } from "../lib/remote.js";
import { toolError, toolResult } from "../lib/response.js";
import {
  assertDimensions,
  assertHoursBack,
  assertMetricName,
  assertMetricNamespace,
} from "../lib/validate.js";

const definition = {
  name: "get_aws_infra_metrics",
  description:
    "Queries AWS CloudWatch metrics for infrastructure failures (e.g. RDS CPUUtilization, DatabaseConnections, ALB HTTPCode_Target_5XX_Count).",
  inputSchema: {
    type: "object",
    properties: {
      metricName: {
        type: "string",
        description: "e.g. CPUUtilization, DatabaseConnections, HTTPCode_Target_5XX_Count",
      },
      namespace: {
        type: "string",
        description: "e.g. AWS/RDS, AWS/ApplicationELB, AWS/EC2",
      },
      dimensions: {
        type: "array",
        description: "CloudWatch dimensions, e.g. [{\"name\":\"DBInstanceIdentifier\",\"value\":\"prod-db\"}]",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            value: { type: "string" },
          },
          required: ["name", "value"],
        },
      },
      hoursBack: {
        type: "number",
        description: "Lookback window in hours (default: 1).",
        default: 1,
      },
      period: {
        type: "number",
        description: "Metric period in seconds (default: 300).",
        default: 300,
      },
    },
    required: ["metricName", "namespace", "dimensions"],
  },
};

async function execute(args = {}) {
  const namespace = assertMetricNamespace(args.namespace);
  const metricName = assertMetricName(args.metricName);
  const dimensions = assertDimensions(args.dimensions);
  const hoursBack = assertHoursBack(args.hoursBack, 1);
  const period = Number(args.period ?? 300);
  if (!Number.isFinite(period) || period < 60 || period > 3600) {
    throw new Error("period must be between 60 and 3600 seconds");
  }

  try {
    const remoteScript = buildMetricsCommand({
      namespace,
      metricName,
      dimensions,
      hoursBack,
      period,
    });
    const { stdout } = await runRemoteScript(remoteScript);
    const { datapoints } = parseMetricsJson(stdout);
    const health = assessMetricHealth({ namespace, metricName, datapoints });
    const { markdown, data } = formatMetricsReport({
      namespace,
      metricName,
      dimensions,
      hoursBack,
      datapoints,
      health,
    });

    return toolResult({ markdown, data: { tool: definition.name, ...data } });
  } catch (error) {
    return toolError({ error, meta: { namespace, metricName } });
  }
}

export { definition, execute };
