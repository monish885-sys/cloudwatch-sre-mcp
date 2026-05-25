import dotenv from "dotenv";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import {
  resolveMcpServerId,
  warnIfWorkspacePathHasSpaces,
} from "./lib/sanitize-identifier.js";
import { handleToolCall, listToolDefinitions } from "./tools/registry.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, ".env") });

const serverId = resolveMcpServerId(process.env.MCP_SERVER_ID);
const pathWarning = warnIfWorkspacePathHasSpaces(__dirname);

const server = new Server(
  {
    name: serverId,
    version: "6.4.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: listToolDefinitions(),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  return handleToolCall(request.params.name, request.params.arguments);
});

async function run() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  const tools = listToolDefinitions();
  if (pathWarning) {
    console.error(pathWarning);
  }
  console.error(
    `AWS SRE MCP Server v6.4.0 · id=${serverId} · ${tools.length} tool(s) · simple-only=${process.env.MCP_EXPOSE_SIMPLE_ONLY === "1"}`
  );
}

run().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
