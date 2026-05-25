function parseK8sEventsJson(stdout) {
  const parseWarnings = [];
  let payload;

  try {
    payload = JSON.parse(stdout.trim());
  } catch {
    return { events: [], parseWarnings: ["Could not parse kubectl events JSON output"] };
  }

  const items = Array.isArray(payload?.items) ? payload.items : [];

  const events = items
    .map((item) => ({
      type: item.type ?? "Unknown",
      reason: item.reason ?? "",
      message: item.message ?? "",
      namespace: item.metadata?.namespace ?? "",
      name: item.involvedObject?.name ?? item.metadata?.name ?? "",
      kind: item.involvedObject?.kind ?? "",
      count: Number(item.count) || 1,
      firstTimestamp: item.firstTimestamp ?? item.eventTime ?? item.metadata?.creationTimestamp ?? "",
      lastTimestamp: item.lastTimestamp ?? item.metadata?.creationTimestamp ?? "",
    }))
    .sort((a, b) => String(b.lastTimestamp).localeCompare(String(a.lastTimestamp)));

  return { events, parseWarnings };
}

function parseK8sPodsJson(stdout) {
  const parseWarnings = [];
  let payload;

  try {
    payload = JSON.parse(stdout.trim());
  } catch {
    return { pods: [], parseWarnings: ["Could not parse kubectl pods JSON output"] };
  }

  const items = Array.isArray(payload?.items) ? payload.items : [];

  const pods = items
    .map((item) => {
      const statuses = (item.status?.containerStatuses ?? []).map((cs) => ({
        name: cs.name,
        ready: cs.ready,
        restartCount: cs.restartCount ?? 0,
        state: cs.state?.waiting?.reason ?? cs.state?.terminated?.reason ?? "Running",
        oomKilled: cs.lastState?.terminated?.reason === "OOMKilled",
      }));

      return {
        name: item.metadata?.name ?? "",
        namespace: item.metadata?.namespace ?? "",
        phase: item.status?.phase ?? "Unknown",
        node: item.spec?.nodeName ?? "",
        restartCount: statuses.reduce((sum, s) => sum + s.restartCount, 0),
        containers: statuses,
        oomKilled: statuses.some((s) => s.oomKilled),
        unhealthy: statuses.some((s) => !s.ready || s.restartCount > 0 || s.oomKilled),
      };
    })
    .filter((pod) => pod.unhealthy || pod.phase !== "Running")
    .sort((a, b) => b.restartCount - a.restartCount);

  return { pods, parseWarnings };
}

export { parseK8sEventsJson, parseK8sPodsJson };
