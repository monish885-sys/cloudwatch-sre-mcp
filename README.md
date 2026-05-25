# CloudWatch SRE MCP Server

MCP tool server for production troubleshooting on AWS. **Cursor’s chat model** (e.g. GPT-5.4 mini) runs the ReAct investigation loop; this repo provides **tools only** — no OpenAI API key in the server.

## Quick start

1. `npm install`
2. Configure SSH/AWS (no LLM key):

```bash
cp .env.example .env
# Edit MCP_JUMP_HOST, MCP_SSH_KEY, etc.
```

3. In **Cursor**: set chat model to your mini model (e.g. GPT-5.4 mini), enable **Agent** mode, ensure `aws-multi-logs` MCP is loaded (`.cursor/mcp.json`).
4. `chmod +x scripts/mcp-launch.sh` — handles workspace paths with spaces.
5. `npm run mcp:smoke` — should list **9 tools** (or **1** if `MCP_EXPOSE_SIMPLE_ONLY=1`).
5. **GPT mini / free models:** call `sre_investigate` only (server runs full playbook). **Strong models:** same, or low-level tools.

## Architecture

```
Cursor chat (GPT-5.4 mini, etc.)  →  ReAct Thought/Action/Observation
                                        ↓
                              MCP tools (7) via stdio
                                        ↓
                              SSH → jump host → aws / kubectl
                                        ↓
                              Markdown reports → you synthesize RCA
```

**Not supported in-server:** embedded OpenAI agent, `OPENAI_API_KEY`, `sre_investigate`, HTTP chat UI.

## MCP tools

| Tool | Purpose |
|------|---------|
| **`sre_investigate`** | **Default for GPT mini** — full automated playbook, one call |
| `fetch_logs_at_time` | Point-in-time fetch when console shows timestamp + log group |
| `investigate_incident` | Partial playbook (advanced) |
| `search_logs_by_trace` | Exact trace search |
| `scan_all_services_for_errors` | App error sweep |
| `get_k8s_cluster_events` | Cluster events |
| `get_k8s_pod_health` | Pod health / OOM |
| `get_aws_infra_metrics` | RDS / ALB metrics |
| `scan_infrastructure_logs` | Infra log groups |

## Environment variables

| Variable | Default | Meaning |
|----------|---------|---------|
| `MCP_JUMP_HOST` | `jump-server` | SSH jump host |
| `MCP_SSH_KEY` | (see example) | SSH private key |
| `MCP_LOG_PREFIX` | `/eks/prod/default/` | Default log prefix |
| `MCP_SCAN_MODE` | `auto` | `insights` \| `exact` \| `auto` |
| `MCP_SCAN_PARALLEL` | `16` | Exact scan workers |
| `MCP_EXEC_TIMEOUT_MS` | `120000` | Remote timeout |
| `MCP_INCLUDE_AGENT_DATA` | off | Append compact JSON facts to tool output |
| `MCP_EXPOSE_SIMPLE_ONLY` | off | Only expose `sre_investigate` (mini models) |

## Project layout

```
index.js              MCP stdio server
tools/                One file per MCP tool
lib/                  SSH, scan, parse, format
prompts/sre-system.txt Playbook reference for Cursor agent
.cursorrules          ReAct + tool workflow
```

## Version

**v6.4.0** — Paginated log groups, false-positive filter, widen-on-timeout, `fetch_logs_at_time`, taskProgressId fallback, `mcp-launch.sh` for paths with spaces.

## Chat history & external analysis

For replaying how this project was built and debugged in Cursor:

- [`docs/CHAT_HISTORY_SUMMARY.md`](docs/CHAT_HISTORY_SUMMARY.md) — narrative summary of all agent sessions
- [`docs/INTERACTION_INDEX.json`](docs/INTERACTION_INDEX.json) — machine-readable session index
- [`docs/agent-transcripts/`](docs/agent-transcripts/) — full JSONL transcripts (every user/assistant/tool turn)
