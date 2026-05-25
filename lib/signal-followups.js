import { detectSignals } from "./format-brief.js";

const INFRA_SIGNALS = new Set([
  "timeout",
  "conn-refused",
  "gateway",
  "db-pool",
  "OOM",
  "memory",
]);

const SIGNAL_TO_TOOLS = {
  timeout: ["get_k8s_pod_health", "get_aws_infra_metrics", "scan_infrastructure_logs"],
  "conn-refused": ["get_k8s_pod_health", "scan_infrastructure_logs"],
  gateway: ["get_aws_infra_metrics", "scan_infrastructure_logs"],
  "db-pool": ["get_aws_infra_metrics", "scan_infrastructure_logs"],
  OOM: ["get_k8s_pod_health", "get_k8s_cluster_events"],
  memory: ["get_k8s_pod_health", "get_k8s_cluster_events"],
  auth: ["search_logs_by_trace"],
  error: ["search_logs_by_trace"],
};

function reportHasInfraSymptoms(report) {
  for (const service of report?.services ?? []) {
    for (const event of service.events ?? []) {
      const signals = detectSignals(event.message);
      if (signals.some((signal) => INFRA_SIGNALS.has(signal))) {
        return true;
      }
    }
  }
  return false;
}

function collectSignalsFromReport(report) {
  const found = new Set();
  for (const service of report?.services ?? []) {
    for (const event of service.events ?? []) {
      for (const signal of detectSignals(event.message)) {
        found.add(signal);
      }
    }
  }
  return [...found];
}

function suggestedFollowUps(report, { hasTraceId = false } = {}) {
  const tools = new Set();
  if (hasTraceId) {
    tools.add("search_logs_by_trace");
  }
  for (const signal of collectSignalsFromReport(report)) {
    for (const tool of SIGNAL_TO_TOOLS[signal] ?? []) {
      tools.add(tool);
    }
  }
  if (reportHasInfraSymptoms(report)) {
    tools.add("get_k8s_cluster_events");
    tools.add("get_k8s_pod_health");
    tools.add("scan_infrastructure_logs");
  }
  tools.delete("investigate_incident");
  return [...tools];
}

export {
  collectSignalsFromReport,
  INFRA_SIGNALS,
  reportHasInfraSymptoms,
  suggestedFollowUps,
};
