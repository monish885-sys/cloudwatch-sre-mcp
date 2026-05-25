const includeAgentData = process.env.MCP_INCLUDE_AGENT_DATA === "1";

function compactAgentData(data) {
  if (!data || typeof data !== "object") return undefined;
  const {
    tool,
    summary,
    facts,
    timeline,
    health,
    warningCount,
    unhealthyPodCount,
    oomPodCount,
    traceId,
    topWarnings,
    pods,
    peak,
    latest,
    durationSeconds,
  } = data;
  const compact = { tool };
  if (facts) compact.facts = facts;
  if (timeline) compact.timeline = timeline;
  if (summary) compact.summary = summary;
  if (durationSeconds !== undefined) compact.durationSeconds = durationSeconds;
  if (health) compact.health = health;
  if (warningCount !== undefined) compact.warningCount = warningCount;
  if (unhealthyPodCount !== undefined) compact.unhealthyPodCount = unhealthyPodCount;
  if (oomPodCount !== undefined) compact.oomPodCount = oomPodCount;
  if (traceId) compact.traceId = traceId;
  if (peak !== undefined) compact.peak = peak;
  if (latest) compact.latest = latest;
  return compact;
}

function toolResult({ markdown, data, isError = false }) {
  const sections = [markdown.trimEnd()];

  if (includeAgentData && data !== undefined) {
    const compact = compactAgentData(data);
    if (compact && Object.keys(compact).length > 1) {
      sections.push("", `<agent-data>${JSON.stringify(compact)}</agent-data>`);
    }
  }

  return {
    content: [{ type: "text", text: sections.join("\n") }],
    ...(isError ? { isError: true } : {}),
  };
}

function toolError({ error, meta }) {
  const markdown = [
    "## Failed",
    "",
    String(error?.message ?? error).split("\n")[0],
    meta?.namespace ? `\n_ns:_ \`${meta.namespace}\`` : "",
    meta?.traceId ? `\n_trace:_ \`${meta.traceId}\`` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return toolResult({ markdown, data: meta, isError: true });
}

export { toolError, toolResult };
