#!/usr/bin/env node
/**
 * Verifies the MCP server starts and lists tools (stdio handshake).
 * Usage: node --env-file=.env scripts/mcp-smoke-test.mjs
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const transport = new StdioClientTransport({
  command: "node",
  args: [join(root, "index.js")],
  cwd: root,
  env: { ...process.env },
});

const client = new Client({ name: "mcp-smoke-test", version: "1.0.0" });

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  console.log(`OK: connected, ${tools.length} tools`);
  for (const t of tools) {
    console.log(`  - ${t.name}`);
  }
  await client.close();
  process.exit(0);
} catch (error) {
  console.error("FAIL:", error.message ?? error);
  process.exit(1);
}
