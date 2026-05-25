function parseScanStdout(stdout) {
  const parseWarnings = [];
  const rows = [];
  let groupsScanned = 0;

  const lines = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    let payload;
    try {
      payload = JSON.parse(line);
    } catch {
      parseWarnings.push(`Skipped non-JSON line: ${line.slice(0, 120)}`);
      continue;
    }

    if (payload.type === "scan-meta") {
      groupsScanned = Number(payload.groupsScanned) || 0;
      continue;
    }

    if (!payload.logGroup) {
      parseWarnings.push(`Skipped JSON object without logGroup: ${line.slice(0, 120)}`);
      continue;
    }

    rows.push({
      logGroup: payload.logGroup,
      events: Array.isArray(payload.events) ? payload.events : [],
    });
  }

  return { rows, groupsScanned, parseWarnings };
}

export { parseScanStdout };
