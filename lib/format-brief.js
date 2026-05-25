const MSG_MAX = 140;
const MAX_SERVICES = 8;
const MAX_EVENTS_PER_SERVICE = 3;

function truncateMsg(value, max = MSG_MAX) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function shortTime(isoOrMs) {
  if (!isoOrMs) return "??:??";
  const d = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return "??:??";
  return d.toISOString().slice(11, 19);
}

function detectSignals(text) {
  const t = String(text ?? "");
  const signals = [];
  if (/oom|out of memory|oomkilled/i.test(t)) signals.push("OOM");
  if (/timeout|timed out|ETIMEDOUT/i.test(t)) signals.push("timeout");
  if (/ECONNREFUSED|connection refused|connect ENOENT/i.test(t)) signals.push("conn-refused");
  if (/502|503|504|bad gateway|gateway timeout/i.test(t)) signals.push("gateway");
  if (/pool|too many connections|max_connections/i.test(t)) signals.push("db-pool");
  if (/denied|unauthorized|403|AccessDenied/i.test(t)) signals.push("auth");
  if (/ENOMEM|memory/i.test(t)) signals.push("memory");
  if (/ERROR|Exception|FATAL/i.test(t)) signals.push("error");
  return [...new Set(signals)];
}

function collectTopSignals(services, limit = 5) {
  const counts = new Map();
  for (const service of services) {
    for (const event of service.events ?? []) {
      for (const signal of detectSignals(event.message)) {
        counts.set(signal, (counts.get(signal) ?? 0) + 1);
      }
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => `${name} (${count})`);
}

function bullet(lines) {
  return lines.map((line) => `- ${line}`).join("\n");
}

export {
  MAX_EVENTS_PER_SERVICE,
  MAX_SERVICES,
  bullet,
  collectTopSignals,
  detectSignals,
  shortTime,
  truncateMsg,
};
