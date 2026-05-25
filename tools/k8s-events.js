import { formatK8sEventsReport } from "../lib/format-k8s.js";
import { parseK8sEventsJson } from "../lib/parse-k8s.js";
import { runRemoteScript } from "../lib/remote.js";
import { toolError, toolResult } from "../lib/response.js";
import { assertLimit, assertNamespace } from "../lib/validate.js";

const definition = {
  name: "get_k8s_cluster_events",
  description:
    "Fetches recent infrastructure-level Kubernetes events (pod errors, crashes, OOMKilled, evictions) from the EKS cluster via kubectl on the jump host.",
  inputSchema: {
    type: "object",
    properties: {
      namespace: {
        type: "string",
        description: "Kubernetes namespace to query.",
        default: "default",
      },
      limit: {
        type: "number",
        description: "Maximum events to include in the report (default: 20).",
        default: 20,
      },
    },
  },
};

async function execute(args = {}) {
  const namespace = assertNamespace(args.namespace ?? "default");
  const limit = assertLimit(args.limit, { fallback: 20 });
  const remoteScript = [
    "set -euo pipefail",
    `kubectl get events -n ${namespace} --sort-by='.lastTimestamp' -o json`,
  ].join("\n");

  try {
    const { stdout } = await runRemoteScript(remoteScript);
    const { events, parseWarnings } = parseK8sEventsJson(stdout);
    const { markdown, data } = formatK8sEventsReport({
      namespace,
      events: events.slice(0, limit),
      parseWarnings,
    });

    return toolResult({ markdown, data: { tool: definition.name, ...data } });
  } catch (error) {
    return toolError({ error, meta: { namespace } });
  }
}

export { definition, execute };
