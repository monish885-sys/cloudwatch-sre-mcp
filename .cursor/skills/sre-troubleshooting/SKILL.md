---
name: sre-troubleshooting
description: >-
  SRE RCA via aws-multi-logs MCP. Use sre_investigate for mini models. Text-first;
  Canvas last. Cascade analysis across services.
---

# SRE troubleshooting

## Order of work (non-negotiable)

1. **Data** — `sre_investigate` or `fetch_logs_at_time` (with timestamp from console).
2. **Chat** — Print Facts + Timeline from tool output.
3. **Canvas** — Only after step 2; never burn turns on UI/theme first.

## Primary tool: `sre_investigate`

```json
{
  "query": "paste full message: traceId, taskProgressId, 2026-05-24T05:46:28.677Z, schoolai-service",
  "logGroupPrefix": "/eks/prod/default/schoolai-service"
}
```

Server runs automatically:

- Trace + **taskProgressId** + spanId fallback
- Point-in-time fetch when ISO timestamp + specific log group in query
- Broad scan 24h / 96h / 168h on empty (exact mode on timeout — **widens**, never shrinks)
- Paginated log group discovery (no 50-group cap)
- Filters schema noise (`failedto_ans`, `question_failedto_ans`)
- Volume warnings if too few events vs baseline

## When traceId returns 0 but CloudWatch shows the line

Use **`fetch_logs_at_time`**:

```json
{
  "logGroupName": "/eks/prod/default/schoolai-service",
  "eventTimestamp": "2026-05-24T05:46:28.677Z",
  "taskProgressId": "6a1290b4901ebb2538c695ad"
}
```

## Cascade checkpoint

| Observation | Next step |
|-------------|-----------|
| Upstream 5xx at T | Downstream service logs at same UTC T |
| timeout in service A | B’s logs + `get_k8s_pod_health` |
| auth in webhook | MoEngage path + infra metrics |

## MCP server id

Register as **`aws-multi-logs`** — no spaces. Folder `cloudwatch copy` is OK if `scripts/mcp-launch.sh` is used.

## Canvas / UI

**Low priority.** Completeness of log evidence beats formatting. No linter/theme work until MCP data is in chat.

## Mini models

One tool: `sre_investigate`. Summarize Facts only. No invented log lines.

Optional: `MCP_EXPOSE_SIMPLE_ONLY=1` in `.env`.
