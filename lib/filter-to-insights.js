/**
 * Converts CloudWatch Logs filter patterns to Insights regex for broad scans.
 * Quoted patterns (trace IDs) return null — use exact filter-log-events instead.
 */
function filterPatternToInsightsRegex(filterPattern) {
  const trimmed = String(filterPattern ?? "").trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return null;
  }

  const tokens = trimmed
    .split(/\s+/)
    .map((token) => token.replace(/^\?/, "").trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return "ERROR|Exception|fail|REJECT";
  }

  return tokens
    .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
}

export { filterPatternToInsightsRegex };
