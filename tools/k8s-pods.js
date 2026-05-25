import { formatK8sPodsReport } from "../lib/format-k8s.js";
import { parseK8sPodsJson } from "../lib/parse-k8s.js";
import { runRemoteScript } from "../lib/remote.js";
import { toolError, toolResult } from "../lib/response.js";
import { assertNamespace } from "../lib/validate.js";

const definition = {
  name: "get_k8s_pod_health",
  description:
    "Lists pods in a namespace with restart counts, not-ready containers, and OOMKilled signals — use when app logs show timeouts or connection refused.",
  inputSchema: {
    type: "object",
    properties: {
      namespace: {
        type: "string",
        description: "Kubernetes namespace to inspect.",
        default: "default",
      },
    },
  },
};

async function execute(args = {}) {
  const namespace = assertNamespace(args.namespace ?? "default");

  const remoteScript = [
    "set -euo pipefail",
    `kubectl get pods -n ${namespace} -o json`,
  ].join("\n");

  try {
    const { stdout } = await runRemoteScript(remoteScript);
    const { pods, parseWarnings } = parseK8sPodsJson(stdout);
    const { markdown, data } = formatK8sPodsReport({ namespace, pods, parseWarnings });

    return toolResult({ markdown, data: { tool: definition.name, ...data } });
  } catch (error) {
    return toolError({ error, meta: { namespace } });
  }
}

export { definition, execute };
