import { runInvestigationPlaybook } from "../lib/investigation-playbook.js";
import { toolError, toolResult } from "../lib/response.js";
import * as infraLogs from "./infra-logs.js";
import * as k8sEvents from "./k8s-events.js";
import * as k8sPods from "./k8s-pods.js";

const definition = {
  name: "sre_investigate",
  description:
    "PRIMARY tool for GPT mini / cheap models. Runs the full SRE investigation playbook on the server (trace fallback, broad error scans, infra checks) in one call — no multi-step ReAct required. Pass the user message as query and/or explicit ids. You only summarize the Facts and Timeline sections; do not call other MCP tools unless the user asks a follow-up.",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description:
          "Paste the user's incident message or OTel JSON blob; server extracts traceId, studentId, spanId, and service hints.",
      },
      traceId: { type: "string" },
      studentId: { type: "string" },
      spanId: { type: "string" },
      parentSpanId: { type: "string" },
      correlationId: { type: "string" },
      requestId: { type: "string" },
      taskProgressId: { type: "string" },
      journeyId: { type: "string" },
      eventTimestamp: {
        type: "string",
        description: "ISO UTC from CloudWatch UI, e.g. 2026-05-24T05:46:28.677Z",
      },
      logGroupName: {
        type: "string",
        description: "Exact log group for point-in-time fetch when timestamp is known.",
      },
      logGroupPrefix: {
        type: "string",
        description: "EKS log group prefix; inferred from query when omitted.",
      },
      namespace: { type: "string", default: "default" },
      hoursBack: {
        type: "number",
        description: "Initial lookback (trace default 6, broad default 1). Server widens automatically.",
      },
      limitPerService: { type: "number" },
      scanMode: { type: "string", enum: ["auto", "insights", "exact"] },
      checkInfra: { type: "boolean", default: true },
    },
  },
};

async function execute(args = {}) {
  try {
    const result = await runInvestigationPlaybook(args, {
      toolModules: { k8sEvents, k8sPods, infraLogs },
    });
    return toolResult(result);
  } catch (error) {
    return toolError({ error, meta: { query: args.query?.slice?.(0, 80) } });
  }
}

export { definition, execute };
