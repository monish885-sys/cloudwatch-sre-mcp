function parseMetricsJson(stdout) {
  const parseWarnings = [];
  let payload;

  try {
    payload = JSON.parse(stdout.trim());
  } catch {
    return {
      datapoints: [],
      label: "",
      parseWarnings: ["Could not parse CloudWatch metrics JSON"],
    };
  }

  const datapoints = (Array.isArray(payload?.Datapoints) ? payload.Datapoints : [])
    .map((dp) => ({
      timestamp: dp.Timestamp ?? "",
      average: dp.Average ?? null,
      maximum: dp.Maximum ?? null,
      minimum: dp.Minimum ?? null,
      sum: dp.Sum ?? null,
      unit: dp.Unit ?? payload?.Label ?? "",
    }))
    .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));

  return {
    datapoints,
    label: payload?.Label ?? "",
    parseWarnings,
  };
}

function assessMetricHealth({ namespace, metricName, datapoints }) {
  if (datapoints.length === 0) {
    return { status: "unknown", reason: "No datapoints in the selected window" };
  }

  const latest = datapoints[datapoints.length - 1];
  const peak = datapoints.reduce((max, dp) => Math.max(max, Number(dp.maximum ?? dp.average ?? 0)), 0);

  const cpuMetrics = ["CPUUtilization", "CPUUtilizationMaximum"];
  const connMetrics = ["DatabaseConnections", "ActiveConnectionCount", "ClientConnections"];
  const errorMetrics = ["HTTPCode_Target_5XX_Count", "HTTPCode_ELB_5XX_Count", "5XXError"];

  if (namespace.includes("RDS") && cpuMetrics.includes(metricName) && peak >= 85) {
    return { status: "critical", reason: `RDS ${metricName} peaked at ${peak}%`, peak, latest };
  }

  if (namespace.includes("RDS") && connMetrics.includes(metricName) && peak >= 80) {
    return { status: "warning", reason: `High connection pressure (${peak})`, peak, latest };
  }

  if (errorMetrics.includes(metricName) && Number(latest.sum ?? latest.maximum ?? 0) > 0) {
    return { status: "critical", reason: "Elevated 5xx errors detected", peak, latest };
  }

  return { status: "ok", reason: "No threshold breach detected in window", peak, latest };
}

export { assessMetricHealth, parseMetricsJson };
