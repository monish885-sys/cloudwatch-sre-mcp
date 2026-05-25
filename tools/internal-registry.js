import * as infraLogs from "./infra-logs.js";
import * as infraMetrics from "./infra-metrics.js";
import * as k8sEvents from "./k8s-events.js";
import * as k8sPods from "./k8s-pods.js";
import * as investigateIncident from "./investigate-incident.js";
import * as scanErrors from "./scan-errors.js";
import * as fetchLogsAtTime from "./fetch-logs-at-time.js";
import * as sreInvestigate from "./sre-investigate.js";
import * as traceLogs from "./trace-logs.js";

const exposeSimpleOnly = process.env.MCP_EXPOSE_SIMPLE_ONLY === "1";

const allTools = [
  sreInvestigate,
  fetchLogsAtTime,
  investigateIncident,
  scanErrors,
  k8sEvents,
  k8sPods,
  infraMetrics,
  traceLogs,
  infraLogs,
];

const internalTools = exposeSimpleOnly ? [sreInvestigate] : allTools;

const internalMap = new Map(internalTools.map((tool) => [tool.definition.name, tool]));

function listInternalToolDefinitions() {
  return internalTools.map((tool) => tool.definition);
}

async function handleInternalToolCall(name, args) {
  const tool = internalMap.get(name);
  if (!tool) {
    throw new Error(`Unknown internal tool: ${name}`);
  }
  return tool.execute(args ?? {});
}

export { handleInternalToolCall, listInternalToolDefinitions };
