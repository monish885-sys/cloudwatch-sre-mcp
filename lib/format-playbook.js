import { bullet, collectTopSignals, shortTime, truncateMsg } from "./format-brief.js";
import { collectSignalsFromReport } from "./signal-followups.js";
import { formatVolumeWarnings } from "./scan-volume-check.js";

const MAX_FACT_LINES = 20;
const MAX_TIMELINE = 15;

function buildTimelineFacts(report) {
  const entries = [];
  for (const service of report?.services ?? []) {
    for (const event of service.events ?? []) {
      entries.push({
        timeUtc: event.timestamp,
        serviceId: service.serviceId,
        message: truncateMsg(event.message, 200),
      });
    }
  }
  entries.sort((a, b) => new Date(a.timeUtc) - new Date(b.timeUtc));
  return entries.slice(-MAX_TIMELINE);
}

function buildInvestigationFacts({
  ids,
  report,
  steps,
  matchedId,
  matchedLabel,
  scanEngine,
  infraChecked,
  exhausted,
  volumeWarnings,
}) {
  const totalEvents = report?.summary?.totalEvents ?? 0;
  const services =
    report?.services?.slice(0, 8).map((s) => ({
      serviceId: s.serviceId,
      eventCount: s.errorCount,
      latestMessage: truncateMsg(s.events?.[0]?.message, 160),
    })) ?? [];

  return {
    totalEvents,
    matchedSearch: matchedId
      ? { label: matchedLabel ?? "traceId", value: matchedId }
      : null,
    traceExhausted: exhausted ?? false,
    services,
    signals: collectSignalsFromReport(report),
    topSignals: collectTopSignals(report?.services ?? []),
    scanEngine,
    infraChecked: Boolean(infraChecked),
    playbookSteps: steps,
    idsProvided: Object.fromEntries(
      Object.entries(ids ?? {}).filter(([, v]) => v != null && v !== "")
    ),
    volumeWarnings: volumeWarnings ?? [],
  };
}

function formatFactsMarkdown(facts) {
  const lines = [
    `**Total log events:** ${facts.totalEvents}`,
    facts.matchedSearch
      ? `**Matched search:** ${facts.matchedSearch.label} = \`${facts.matchedSearch.value}\``
      : "**Matched search:** none",
    facts.traceExhausted
      ? "**Trace widening:** exhausted (see playbook steps)"
      : "",
    facts.signals.length > 0
      ? `**Signals:** ${facts.signals.join(", ")}`
      : "**Signals:** none detected",
    facts.services.length > 0
      ? `**Services with hits:** ${facts.services.map((s) => `${s.serviceId} (${s.eventCount})`).join(", ")}`
      : "**Services with hits:** none",
    "",
    "**Playbook steps (server ran automatically):**",
    bullet(
      facts.playbookSteps.map(
        (s) =>
          `${s.name}: ${s.detail}${s.events != null ? ` · ${s.events} event(s)` : ""}`
      )
    ),
  ].filter(Boolean);

  return lines.join("\n");
}

function formatTimelineTable(timeline) {
  if (!timeline.length) {
    return "_No log lines to put in the timeline table._";
  }
  const rows = [
    "| Time (UTC) | Service | Event |",
    "|------------|---------|-------|",
    ...timeline.map(
      (e) =>
        `| ${shortTime(e.timeUtc)} | ${e.serviceId} | ${e.message.replace(/\|/g, "\\|")} |`
    ),
  ];
  return rows.join("\n");
}

function formatPlaybookReport({
  facts,
  timeline,
  k8sEventsMarkdown,
  k8sPodsMarkdown,
  infraLogsMarkdown,
  durationSeconds,
}) {
  const sections = [
    "## Automated investigation (playbook complete)",
    "",
    "**TEXT FIRST:** Print Facts and Timeline in chat before any Canvas. Data completeness beats UI formatting.",
    "",
    `**Duration:** ${durationSeconds}s · **Your job:** Write the final RCA using **only** the Facts and Timeline below. Do not invent log lines.`,
    "",
    "### Facts (source of truth)",
    formatFactsMarkdown(facts),
    "",
    "### Timeline (chronological)",
    formatTimelineTable(timeline),
    formatVolumeWarnings(facts.volumeWarnings),
  ];

  if (facts.infraChecked) {
    sections.push("", "### Infrastructure (auto-collected)");
    if (k8sEventsMarkdown?.trim()) {
      sections.push("", "#### Kubernetes events", k8sEventsMarkdown.trim());
    }
    if (k8sPodsMarkdown?.trim()) {
      sections.push("", "#### Pod health", k8sPodsMarkdown.trim());
    }
    if (infraLogsMarkdown?.trim()) {
      sections.push("", "#### Infra logs", infraLogsMarkdown.trim());
    }
  }

  sections.push(
    "",
    "### Instructions for the chat model",
    bullet([
      "Call **no further MCP tools** unless the user asks a new question.",
      "Root cause must name a **service** and **failure mode** from Facts/Timeline.",
      "If totalEvents is 0, say investigation found no matching logs and list playbook steps tried.",
      "Cascade check: if Service A shows 5xx/timeout, inspect Service B logs at the same UTC timestamps.",
      "Do **not** build or edit Canvas until Facts/Timeline are complete in chat.",
      "Output: Root cause · Timeline table (can copy above) · Mermaid sequence · Fixes · Evidence.",
    ])
  );

  return sections.join("\n").trimEnd();
}

export {
  buildInvestigationFacts,
  buildTimelineFacts,
  formatPlaybookReport,
};
