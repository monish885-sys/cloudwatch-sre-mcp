import { config } from "./config.js";
import { escapeForRemoteSingleQuotedCommand } from "./remote.js";

/**
 * Resolve log group names by prefix. ONLY `aws logs describe-log-groups` accepts
 * --log-group-name-prefix. filter-log-events and start-query require explicit
 * --log-group-name / --log-group-names per group (see parallelFilterEventsBlock).
 */
function discoverLogGroupsHelperBlock() {
  return [
    "discover_log_groups() {",
    '  local prefix="$1"',
    '  local acc=""',
    '  local token=""',
    "  while true; do",
    '    local page=""',
    '    if [ -n "$token" ]; then',
    '      page=$(aws logs describe-log-groups --log-group-name-prefix "$prefix" --next-token "$token" --query \'[logGroups[*].logGroupName,nextToken]\' --output json 2>/dev/null || echo \'[]\')',
    "    else",
    '      page=$(aws logs describe-log-groups --log-group-name-prefix "$prefix" --query \'[logGroups[*].logGroupName,nextToken]\' --output json 2>/dev/null || echo \'[]\')',
    "    fi",
    '    local names=$(echo "$page" | jq -r \'.[0][]? // empty\' 2>/dev/null || true)',
    '    token=$(echo "$page" | jq -r \'.[1] // empty\' 2>/dev/null || true)',
    '    if [ -n "$names" ]; then',
    '      acc=$(printf \'%s\\n%s\\n\' "$acc" "$names")',
    "    fi",
    '    [ -z "$token" ] || [ "$token" = "null" ] && break',
    "  done",
    '  printf \'%s\\n\' "$acc" | sed \'/^$/d\' | sort -u',
    "}",
  ];
}

function discoverLogGroupsByPrefixLines() {
  return [
    ...discoverLogGroupsHelperBlock(),
    'groups=$(discover_log_groups "$SCAN_PREFIX")',
    `count=$(printf '%s\\n' "$groups" | sed '/^$/d' | wc -l | tr -d ' ')`,
  ];
}

function buildPointInTimeScanCommand({
  logGroupName,
  filterPattern,
  limit,
  centerTimeMs,
  windowMinutes = 10,
}) {
  const halfWindowMs = windowMinutes * 60 * 1000;
  const startMs = centerTimeMs - halfWindowMs;
  const endMs = centerTimeMs + halfWindowMs;
  const safeGroup = escapeForRemoteSingleQuotedCommand(logGroupName);
  const safeFilter = escapeForRemoteSingleQuotedCommand(filterPattern);

  return [
    "set -euo pipefail",
    `LG='${safeGroup}'`,
    `SCAN_FILTER='${safeFilter}'`,
    `SCAN_LIMIT=${limit}`,
    `START_MS=${startMs}`,
    `END_MS=${endMs}`,
    `events=$(aws logs filter-log-events --log-group-name "$LG" --filter-pattern "$SCAN_FILTER" --start-time "$START_MS" --end-time "$END_MS" --limit "$SCAN_LIMIT" --no-cli-pager --query "events[*].{t:timestamp,m:message}" --output json 2>/dev/null || echo "[]")`,
    `echo '{"type":"scan-meta","groupsScanned":1,"scanEngine":"point-in-time"}'`,
    `if [ "$events" != "[]" ] && [ -n "$events" ]; then`,
    `  jq -cn --arg logGroup "$LG" --argjson events "$events" '{logGroup:$logGroup, events:$events}'`,
    "fi",
  ].join("\n");
}

function buildTraceInsightsScanCommand({ prefix, traceToken, limit, hoursBack }) {
  const startTimeMs = hoursBack * 3600 * 1000;
  const safePrefix = escapeForRemoteSingleQuotedCommand(prefix);
  const shortToken = String(traceToken).slice(0, 16).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const fullToken = String(traceToken).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const insightsQuery = `fields @timestamp, @message, @logGroup | filter @message like /${fullToken}/ or @message like /${shortToken}/ | sort @timestamp desc | limit 10000`;

  return [
    "set -euo pipefail",
    `SCAN_PREFIX='${safePrefix}'`,
    `SCAN_LIMIT=${limit}`,
    `SCAN_START_OFFSET=${startTimeMs}`,
    `INSIGHTS_BATCH=${config.insightsBatchSize}`,
    `INSIGHTS_QUERY='${escapeForRemoteSingleQuotedCommand(insightsQuery)}'`,
    ...discoverLogGroupsByPrefixLines(),
    `echo '{"type":"scan-meta","groupsScanned":'"$count"',"scanEngine":"trace-insights"}'`,
    insightsResultsToRowsBlock(),
    "batch_insights_scan",
  ].join("\n");
}

/** Same filter-log-events call per group as before; fan-out only changes wall-clock time. */
function parallelFilterEventsBlock(parallel) {
  return [
    `SCAN_PARALLEL=${parallel}`,
    "export SCAN_FILTER SCAN_LIMIT SCAN_START_OFFSET",
    `printf '%s\\n' "$groups" | sed '/^$/d' | xargs -P "$SCAN_PARALLEL" -n 1 -I {} bash -c '
  lg="$1"
  events=$(aws logs filter-log-events --log-group-name "$lg" --filter-pattern "$SCAN_FILTER" --start-time $(($(date +%s)*1000-SCAN_START_OFFSET)) --limit "$SCAN_LIMIT" --no-cli-pager --query "events[*].{t:timestamp,m:message}" --output json 2>/dev/null || echo "[]")
  if [ "$events" != "[]" ] && [ -n "$events" ]; then
    jq -cn --arg logGroup "$lg" --argjson events "$events" '"'"'{logGroup:$logGroup, events:$events}'"'"'
  fi
' _ {}`,
  ].join("\n");
}

function insightsResultsToRowsBlock() {
  return [
    "emit_insights_rows() {",
    '  local qid="$1"',
    '  aws logs get-query-results --query-id "$qid" --output json | jq -c --argjson lim "$SCAN_LIMIT" \'',
    "    [.results[]? | {",
    '      lg: ([.[] | select(.field==\"@logGroup\")][0].value // \"\"),',
    '      t: (([.[] | select(.field==\"@timestamp\")][0].value) | tonumber? // 0),',
    '      m: ([.[] | select(.field==\"@message\")][0].value // \"\")',
    "    } | select(.lg != \"\" and .m != \"\")]",
    "    | group_by(.lg)",
    "    | .[]",
    "    | {",
    "        logGroup: .[0].lg,",
    "        events: (sort_by(.t) | reverse | .[0:$lim] | map({t: .t, m: .m}))",
    "      }",
    "    | select(.events | length > 0)",
    "  '",
    "}",
    "run_insights_batch() {",
    '  local -a batch=("$@")',
    "  [ ${#batch[@]} -eq 0 ] && return 0",
    '  local end_ts start_ts qid status attempts',
    "  end_ts=$(date +%s)",
    "  start_ts=$((end_ts - SCAN_START_OFFSET / 1000))",
    '  qid=$(aws logs start-query \\',
    '    --log-group-names "${batch[@]}" \\',
    '    --start-time "$start_ts" \\',
    '    --end-time "$end_ts" \\',
    '    --query-string "$INSIGHTS_QUERY" \\',
    "    --query queryId --output text 2>/dev/null) || return 1",
    '  [ -z "$qid" ] || [ "$qid" = "None" ] && return 1',
    '  status="Running"',
    "  attempts=0",
    '  while [ "$status" = "Running" ] && [ "$attempts" -lt 45 ]; do',
    "    sleep 2",
    '    status=$(aws logs get-query-results --query-id "$qid" --query status --output text 2>/dev/null || echo Failed)',
    "    attempts=$((attempts + 1))",
    "  done",
    '  [ "$status" != "Complete" ] && return 1',
    '  emit_insights_rows "$qid"',
    "}",
    "batch_insights_scan() {",
    '  local lg batch_count=0',
    "  batch=()",
    '  while IFS= read -r lg; do',
    '    [ -z "$lg" ] && continue',
    '    batch+=("$lg")',
    "    batch_count=$((batch_count + 1))",
    '    if [ "$batch_count" -ge "$INSIGHTS_BATCH" ]; then',
    '      run_insights_batch "${batch[@]}" || return 1',
    "      batch=()",
    "      batch_count=0",
    "    fi",
    "  done < <(printf '%s\\n' \"$groups\" | sed '/^$/d')",
    '  if [ "$batch_count" -gt 0 ]; then',
    '    run_insights_batch "${batch[@]}" || return 1',
    "  fi",
    "}",
  ].join("\n");
}

function buildInsightsScanCommand({
  prefix,
  insightsRegex,
  limit,
  hoursBack,
  batchSize = config.insightsBatchSize,
}) {
  const startTimeMs = hoursBack * 3600 * 1000;
  const safePrefix = escapeForRemoteSingleQuotedCommand(prefix);
  const safeRegex = escapeForRemoteSingleQuotedCommand(insightsRegex);
  const insightsQuery = `fields @timestamp, @message, @logGroup | filter @message like /${insightsRegex}/ | sort @timestamp desc | limit 10000`;

  return [
    "set -euo pipefail",
    `SCAN_PREFIX='${safePrefix}'`,
    `SCAN_LIMIT=${limit}`,
    `SCAN_START_OFFSET=${startTimeMs}`,
    `INSIGHTS_BATCH=${batchSize}`,
    `INSIGHTS_QUERY='${escapeForRemoteSingleQuotedCommand(insightsQuery)}'`,
    ...discoverLogGroupsByPrefixLines(),
    `echo '{"type":"scan-meta","groupsScanned":'"$count"',"scanEngine":"insights"}'`,
    insightsResultsToRowsBlock(),
    "batch_insights_scan",
  ].join("\n");
}

function buildClusterScanCommand({ prefix, filterPattern, limit, hoursBack }) {
  const startTimeMs = hoursBack * 3600 * 1000;
  const safePrefix = escapeForRemoteSingleQuotedCommand(prefix);
  const safeFilter = escapeForRemoteSingleQuotedCommand(filterPattern);

  return [
    "set -euo pipefail",
    `SCAN_PREFIX='${safePrefix}'`,
    `SCAN_FILTER='${safeFilter}'`,
    `SCAN_LIMIT=${limit}`,
    `SCAN_START_OFFSET=${startTimeMs}`,
    ...discoverLogGroupsByPrefixLines(),
    `echo '{"type":"scan-meta","groupsScanned":'"$count"',"scanEngine":"exact"}'`,
    parallelFilterEventsBlock(config.scanParallel),
  ].join("\n");
}

function buildMultiPrefixScanCommand({ prefixes, filterPattern, limit, hoursBack }) {
  const startTimeMs = hoursBack * 3600 * 1000;
  const safeFilter = escapeForRemoteSingleQuotedCommand(filterPattern);
  const safePrefixes = prefixes
    .map((p) => escapeForRemoteSingleQuotedCommand(p))
    .join(" ");

  return [
    "set -euo pipefail",
    `SCAN_PREFIXES='${safePrefixes}'`,
    `SCAN_FILTER='${safeFilter}'`,
    `SCAN_LIMIT=${limit}`,
    `SCAN_START_OFFSET=${startTimeMs}`,
    ...discoverLogGroupsHelperBlock(),
    `groups=""`,
    `for prefix in $SCAN_PREFIXES; do`,
    `  found=$(discover_log_groups "$prefix")`,
    `  groups=$(printf '%s\\n%s\\n' "$groups" "$found")`,
    `done`,
    `groups=$(printf '%s\\n' "$groups" | sed '/^$/d' | sort -u)`,
    `count=$(printf '%s\\n' "$groups" | sed '/^$/d' | wc -l | tr -d ' ')`,
    `echo '{"type":"scan-meta","groupsScanned":'"$count"',"scanEngine":"exact"}'`,
    parallelFilterEventsBlock(config.scanParallel),
  ].join("\n");
}

function buildMetricsCommand({ namespace, metricName, dimensions, hoursBack, period = 300 }) {
  const dimFlags = dimensions
    .map((d) => `Name=${d.name},Value=${d.value}`)
    .join(" ");
  const safeDimFlags = escapeForRemoteSingleQuotedCommand(dimFlags);
  const safeNs = escapeForRemoteSingleQuotedCommand(namespace);
  const safeMetric = escapeForRemoteSingleQuotedCommand(metricName);

  return [
    "set -euo pipefail",
    `METRIC_NS='${safeNs}'`,
    `METRIC_NAME='${safeMetric}'`,
    `METRIC_DIMS='${safeDimFlags}'`,
    `START_TIME=$(date -u -d '${hoursBack} hours ago' +%Y-%m-%dT%H:%M:%S)`,
    `END_TIME=$(date -u +%Y-%m-%dT%H:%M:%S)`,
    `aws cloudwatch get-metric-statistics --namespace "$METRIC_NS" --metric-name "$METRIC_NAME" --dimensions $METRIC_DIMS --start-time "$START_TIME" --end-time "$END_TIME" --period ${period} --statistics Average Maximum Minimum Sum --output json`,
  ].join("\n");
}

export {
  buildClusterScanCommand,
  buildInsightsScanCommand,
  buildMetricsCommand,
  buildMultiPrefixScanCommand,
  buildPointInTimeScanCommand,
  buildTraceInsightsScanCommand,
};
