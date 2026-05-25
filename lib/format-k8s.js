import { bullet, shortTime, truncateMsg } from "./format-brief.js";

const MAX_EVENTS = 8;
const MAX_PODS = 6;

function formatK8sEventsReport({ namespace, events, parseWarnings }) {
  const warnings = events.filter(
    (e) =>
      e.type === "Warning" ||
      /fail|error|oom|kill|evict|backoff|unhealthy/i.test(`${e.reason} ${e.message}`)
  );
  const shown = (warnings.length > 0 ? warnings : events).slice(0, MAX_EVENTS);

  const lines = [
    `## K8s events · ns \`${namespace}\` · ${warnings.length} warning(s) of ${events.length}`,
    "",
  ];

  if (shown.length === 0) {
    lines.push("_No events in this window._");
  } else {
    lines.push(
      bullet(
        shown.map(
          (e) =>
            `\`${shortTime(e.lastTimestamp)}\` **${e.reason || e.type}** ${e.kind}/${e.name} — ${truncateMsg(e.message, 100)}`
        )
      )
    );
  }

  if (warnings.length > MAX_EVENTS) {
    lines.push("", `_${warnings.length - MAX_EVENTS} more warning(s)._`);
  }
  if (parseWarnings.length > 0) {
    lines.push("", `_${parseWarnings.length} parse warning(s)._`);
  }

  return {
    markdown: lines.join("\n").trimEnd(),
    data: {
      namespace,
      warningCount: warnings.length,
      topWarnings: warnings.slice(0, MAX_EVENTS),
    },
  };
}

function formatK8sPodsReport({ namespace, pods, parseWarnings }) {
  const oom = pods.filter((p) => p.oomKilled);
  const lines = [
    `## Pod health · ns \`${namespace}\` · ${pods.length} unhealthy · ${oom.length} OOM`,
    "",
  ];

  if (pods.length === 0) {
    lines.push("_All pods look healthy (Running, no restarts/OOM in view)._");
  } else {
    lines.push(
      bullet(
        pods.slice(0, MAX_PODS).map((p) => {
          const flags = [
            p.phase !== "Running" ? p.phase : null,
            p.oomKilled ? "OOMKilled" : null,
            p.restartCount > 0 ? `${p.restartCount} restarts` : null,
          ]
            .filter(Boolean)
            .join(", ");
          return `**${p.name}** · ${flags || "degraded"} · node ${p.node || "?"}`;
        })
      )
    );
    if (pods.length > MAX_PODS) {
      lines.push("", `_${pods.length - MAX_PODS} more unhealthy pod(s)._`);
    }
  }

  if (parseWarnings.length > 0) {
    lines.push("", `_${parseWarnings.length} parse warning(s)._`);
  }

  return {
    markdown: lines.join("\n").trimEnd(),
    data: {
      namespace,
      unhealthyPodCount: pods.length,
      oomPodCount: oom.length,
      pods: pods.slice(0, MAX_PODS),
    },
  };
}

export { formatK8sEventsReport, formatK8sPodsReport };
