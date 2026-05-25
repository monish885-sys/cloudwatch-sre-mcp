import {
  bullet,
  collectTopSignals,
  MAX_EVENTS_PER_SERVICE,
  MAX_SERVICES,
  shortTime,
  truncateMsg,
} from "./format-brief.js";

function serviceIdFromLogGroup(logGroup, prefix) {
  const id = logGroup.startsWith(prefix)
    ? logGroup.slice(prefix.length)
    : logGroup.split("/").filter(Boolean).pop() ?? logGroup;
  return id.replace(/\/$/, "") || logGroup;
}

function normalizeEvents(rawEvents) {
  if (!Array.isArray(rawEvents)) return [];
  return rawEvents
    .map((event) => ({
      timestampMs: Number(event.t),
      timestamp: Number.isFinite(Number(event.t))
        ? new Date(Number(event.t)).toISOString()
        : "unknown",
      message: String(event.m ?? "").trim(),
    }))
    .filter((event) => event.message.length > 0)
    .sort((a, b) => b.timestampMs - a.timestampMs);
}

function buildScanReport({ prefix, filterPattern, limit, hoursBack, startedAt, completedAt, groupsScanned, rows, parseWarnings }) {
  const services = rows
    .map((row) => {
      const events = normalizeEvents(row.events);
      return {
        logGroup: row.logGroup,
        serviceId: serviceIdFromLogGroup(row.logGroup, prefix),
        events,
        errorCount: events.length,
      };
    })
    .filter((service) => service.errorCount > 0)
    .sort((a, b) => b.errorCount - a.errorCount || a.serviceId.localeCompare(b.serviceId));

  const totalEvents = services.reduce((sum, service) => sum + service.errorCount, 0);

  return {
    scan: {
      completedAt: completedAt.toISOString(),
      durationSeconds: Math.round((completedAt - startedAt) / 1000),
      logGroupPrefix: prefix,
      filterPattern,
      hoursBack,
    },
    summary: {
      logGroupsScanned: groupsScanned,
      servicesWithErrors: services.length,
      totalEvents,
    },
    services,
    parseWarnings,
  };
}

function formatServiceBlock(service) {
  const latest = service.events[0];
  const head = `**${service.serviceId}** · ${service.errorCount} hit(s) · latest ${shortTime(latest?.timestamp)} UTC`;
  const shown = service.events.slice(0, MAX_EVENTS_PER_SERVICE);
  const lines = shown.map(
    (e) => `\`${shortTime(e.timestamp)}\` ${truncateMsg(e.message)}`
  );
  if (service.errorCount > MAX_EVENTS_PER_SERVICE) {
    lines.push(`_+${service.errorCount - MAX_EVENTS_PER_SERVICE} more in this service_`);
  }
  return [head, bullet(lines)].join("\n");
}

function formatScanBrief(report, { title, emptyText }) {
  const { scan, summary, services, parseWarnings } = report;
  const headline = `## ${title} · ${summary.servicesWithErrors} service(s) · ${summary.totalEvents} event(s) · last ${scan.hoursBack}h · ${scan.durationSeconds}s`;

  if (summary.totalEvents === 0) {
    return [
      headline,
      "",
      emptyText ?? `_No matches in ${summary.logGroupsScanned} log groups._`,
    ].join("\n");
  }

  const signals = collectTopSignals(services);
  const sections = [
    headline,
    "",
    signals.length > 0 ? `**Signals:** ${signals.join(", ")}` : "**Signals:** none detected",
    "",
    "### What failed",
  ];

  const visible = services.slice(0, MAX_SERVICES);
  for (const service of visible) {
    sections.push("", formatServiceBlock(service));
  }

  if (services.length > MAX_SERVICES) {
    sections.push("", `_${services.length - MAX_SERVICES} more service(s) with errors — narrow prefix or trace search._`);
  }

  if (parseWarnings.length > 0) {
    sections.push("", `_${parseWarnings.length} parse warning(s) omitted._`);
  }

  return sections.join("\n").trimEnd();
}

function formatHumanReport(report) {
  return formatScanBrief(report, {
    title: "App log scan",
    emptyText: "_No errors in scanned log groups for this window._",
  });
}

function formatCleanReport(report) {
  return formatScanBrief(report, {
    title: "App log scan",
    emptyText: `_Clear — ${report.summary.logGroupsScanned} log groups, no matches._`,
  });
}

function formatFailureReport({ error }) {
  return [
    "## Scan failed",
    "",
    truncateMsg(String(error?.message ?? error), 400),
  ].join("\n");
}

export {
  buildScanReport,
  formatCleanReport,
  formatFailureReport,
  formatHumanReport,
  formatScanBrief,
  serviceIdFromLogGroup,
};
