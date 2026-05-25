const config = {
  jumpHost: process.env.MCP_JUMP_HOST ?? "jump-server",
  innerHost: process.env.MCP_INNER_HOST ?? "ubuntu@172.30.7.249",
  sshKey: process.env.MCP_SSH_KEY ?? "/Users/monishbalusu/Downloads/ubuntu_key_staging.pem",
  defaultLogPrefix: process.env.MCP_LOG_PREFIX ?? "/eks/prod/default/",
  maxBuffer: Number(process.env.MCP_MAX_BUFFER ?? 10 * 1024 * 1024),
  execTimeoutMs: Number(process.env.MCP_EXEC_TIMEOUT_MS ?? 120_000),
  /** Parallel filter-log-events workers on the remote host (same API call per group). */
  scanParallel: Math.max(1, Number(process.env.MCP_SCAN_PARALLEL ?? 16)),
  /** Broad scans: insights | exact | auto (insights, fallback to exact). Trace always uses exact. */
  scanMode: String(process.env.MCP_SCAN_MODE ?? "auto").toLowerCase(),
  /** Log groups per CloudWatch Logs Insights query (AWS max 50). */
  insightsBatchSize: Math.min(50, Math.max(1, Number(process.env.MCP_INSIGHTS_BATCH_SIZE ?? 50))),
  /** Min log groups before low-volume warning on long scans. */
  volumeMinGroupsScanned: Math.max(1, Number(process.env.MCP_VOLUME_MIN_GROUPS ?? 20)),
  /** Rough expected events per 72h cluster-wide broad ERROR scan (tune per env). */
  volumeBaselineEventsPer72h: Math.max(1, Number(process.env.MCP_VOLUME_BASELINE_72H ?? 50)),
  /** Minutes ± around eventTimestamp for point-in-time fetch. */
  pointInTimeWindowMinutes: Math.max(1, Number(process.env.MCP_POINT_WINDOW_MIN ?? 10)),
};

export { config };
