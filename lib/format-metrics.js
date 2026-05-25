import { shortTime } from "./format-brief.js";

function formatMetricsReport({
  namespace,
  metricName,
  dimensions,
  hoursBack,
  datapoints,
  health,
}) {
  const dim = dimensions.map((d) => `${d.name}=${d.value}`).join(", ");
  const latest = datapoints[datapoints.length - 1];
  const peak = datapoints.reduce(
    (max, dp) => Math.max(max, Number(dp.maximum ?? dp.average ?? 0)),
    0
  );

  const statusIcon =
    health.status === "critical" ? "🔴" : health.status === "warning" ? "🟡" : "🟢";

  const lines = [
    `## Metrics · ${statusIcon} ${health.status.toUpperCase()}`,
    "",
    `**${namespace}/${metricName}** (${dim}) · last ${hoursBack}h`,
    "",
    `**Verdict:** ${health.reason}`,
  ];

  if (datapoints.length > 0) {
    lines.push(
      `**Latest** (\`${shortTime(latest?.timestamp)}\`): avg ${latest?.average ?? "—"}, max ${latest?.maximum ?? "—"} · **Peak in window:** ${peak}`
    );
  } else {
    lines.push("", "_No datapoints in this window._");
  }

  return {
    markdown: lines.join("\n").trimEnd(),
    data: {
      namespace,
      metricName,
      dimensions,
      health,
      latest,
      peak,
    },
  };
}

export { formatMetricsReport };
