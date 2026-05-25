# Documentation index

| Document | Purpose |
|----------|---------|
| [CHAT_HISTORY_SUMMARY.md](./CHAT_HISTORY_SUMMARY.md) | Human-readable summary of all 10 Cursor agent sessions |
| [INTERACTION_INDEX.json](./INTERACTION_INDEX.json) | Machine-readable session metadata (trace IDs, topics, tools) |
| [agent-transcripts/](./agent-transcripts/) | Full JSONL logs — every user message, assistant reply, and tool call |
| [critical-error-rca-7d.md](./critical-error-rca-7d.md) | Sample broad-scan RCA (innerscore-chatbot OpenAI key issue) |

## Quick start for external reviewers

1. Read `CHAT_HISTORY_SUMMARY.md` for the project narrative.
2. Pick a session from `INTERACTION_INDEX.json` and open its `.jsonl` file for raw interactions.
3. Clone the repo, copy `.env.example` → `.env`, run `npm install` and replay MCP queries from transcript user messages.
