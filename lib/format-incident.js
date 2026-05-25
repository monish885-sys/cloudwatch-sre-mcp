import { bullet, shortTime, truncateMsg } from "./format-brief.js";
import { collectSignalsFromReport, suggestedFollowUps } from "./signal-followups.js";

const MAX_TIMELINE = 12;

function buildTimeline(report, { traceId } = {}) {
  const entries = [];
  for (const service of report?.services ?? []) {
    for (const event of service.events ?? []) {
      entries.push({
        timestampMs: event.timestampMs,
        timestamp: event.timestamp,
        serviceId: service.serviceId,
        message: event.message,
      });
    }
  }

  entries.sort((a, b) => a.timestampMs - b.timestampMs);

  if (entries.length === 0 && traceId) {
    return [`_No log lines for trace \`${traceId}\` in this window._`];
  }

  if (entries.length === 0) {
    return ["_No application errors in the scanned window._"];
  }

  const shown = entries.slice(-MAX_TIMELINE);
  return shown.map(
    (entry) =>
      `\`${shortTime(entry.timestamp)}\` **${entry.serviceId}** — ${truncateMsg(entry.message, 120)}`
  );
}

function inferRootCauseHint(
  report,
  { traceId, matchedId, matchedLabel, traceFallbackAttempts, infraChecked }
) {
  const signals = collectSignalsFromReport(report);
  if (traceId && (report?.summary?.totalEvents ?? 0) === 0) {
    const tried = traceFallbackAttempts?.length ?? 0;
    return tried > 0
      ? `No logs matched after ${tried} automated server attempts (traceId, studentId, spanId, widened hours/prefix). Verify ids and retention — do not invent log lines.`
      : `No logs matched trace \`${traceId}\`; pass studentId/spanId or verify the ID.`;
  }
  if (
    traceId &&
    matchedLabel &&
    matchedLabel !== "traceId" &&
    (report?.summary?.totalEvents ?? 0) > 0
  ) {
    return `Primary traceId had no hits; logs matched **${matchedLabel}** \`${matchedId}\`.`;
  }
  if ((report?.summary?.totalEvents ?? 0) === 0) {
    return "No application errors found in the scanned log groups for this window.";
  }
  const top = signals[0];
  const services = report?.services?.slice(0, 3).map((s) => s.serviceId) ?? [];
  const serviceHint = services.length > 0 ? ` Affected: ${services.join(", ")}.` : "";
  if (top && infraChecked) {
    return `Likely ${top}-related issue.${serviceHint} Infra checks were run because logs showed infra-style symptoms.`;
  }
  if (top) {
    return `Strongest signal: **${top}**.${serviceHint} Run infra tools if not already included.`;
  }
  return `Errors across ${report.summary.servicesWithErrors} service(s).${serviceHint}`;
}

function formatInvestigateReport({
  traceId,
  matchedId,
  matchedLabel,
  traceFallbackAttempts,
  logMarkdown,
  report,
  scanEngine,
  k8sEventsMarkdown,
  k8sPodsMarkdown,
  infraLogsMarkdown,
  infraChecked,
  durationSeconds,
}) {
  const timeline = buildTimeline(report, { traceId });
  const followUps = suggestedFollowUps(report, { hasTraceId: Boolean(traceId) });
  const rootHint = inferRootCauseHint(report, {
    traceId,
    matchedId,
    matchedLabel,
    traceFallbackAttempts,
    infraChecked,
  });

  const sections = [
    "## Incident investigation",
    "",
    `**Mode:** ${traceId ? `trace (\`${traceId}\`)` : "broad error scan"} · **Engine:** ${scanEngine} · **Duration:** ${durationSeconds}s`,
    "",
    "**Root cause (hint):**",
    rootHint,
    "",
    "### Timeline",
    bullet(timeline),
    "",
    "### Application logs",
    logMarkdown.trim(),
  ];

  if (infraChecked) {
    sections.push("", "### Infrastructure follow-up");
    if (k8sEventsMarkdown) {
      sections.push("", "#### Kubernetes events", k8sEventsMarkdown.trim());
    }
    if (k8sPodsMarkdown) {
      sections.push("", "#### Pod health", k8sPodsMarkdown.trim());
    }
    if (infraLogsMarkdown) {
      sections.push("", "#### Infra logs", infraLogsMarkdown.trim());
    }
  }

  if (followUps.length > 0) {
    sections.push(
      "",
      "### Suggested next tools",
      bullet(followUps.map((tool) => `\`${tool}\``))
    );
  }

  return sections.join("\n").trimEnd();
}

export { buildTimeline, formatInvestigateReport, inferRootCauseHint };
