function mergeScanReports(primary, secondary) {
  if (!secondary?.services?.length) return primary;
  if (!primary?.services?.length) return secondary;

  const byGroup = new Map();
  for (const service of primary.services) {
    byGroup.set(service.logGroup, { ...service, events: [...(service.events ?? [])] });
  }
  for (const service of secondary.services) {
    const existing = byGroup.get(service.logGroup);
    if (!existing) {
      byGroup.set(service.logGroup, { ...service, events: [...(service.events ?? [])] });
      continue;
    }
    const seen = new Set(existing.events.map((e) => `${e.timestampMs}:${e.message}`));
    for (const event of service.events ?? []) {
      const key = `${event.timestampMs}:${event.message}`;
      if (!seen.has(key)) {
        existing.events.push(event);
        seen.add(key);
      }
    }
    existing.errorCount = existing.events.length;
  }

  const services = [...byGroup.values()]
    .filter((s) => s.errorCount > 0)
    .sort((a, b) => b.errorCount - a.errorCount || a.serviceId.localeCompare(b.serviceId));

  const totalEvents = services.reduce((sum, s) => sum + s.errorCount, 0);

  return {
    ...primary,
    services,
    summary: {
      ...primary.summary,
      servicesWithErrors: services.length,
      totalEvents,
      logGroupsScanned: Math.max(
        primary.summary?.logGroupsScanned ?? 0,
        secondary.summary?.logGroupsScanned ?? 0
      ),
    },
  };
}

export { mergeScanReports };
