import { dirname } from "path";
import { fileURLToPath } from "url";

/**
 * Slugify names derived from folder paths (no spaces) for MCP registration stability.
 */
function slugifyMcpIdentifier(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "aws-multi-logs";
}

function resolveMcpServerId(explicitId) {
  if (explicitId?.trim()) {
    return slugifyMcpIdentifier(explicitId);
  }
  return slugifyMcpIdentifier(process.env.MCP_SERVER_ID ?? "aws-multi-logs");
}

function warnIfWorkspacePathHasSpaces(projectDir = dirname(fileURLToPath(import.meta.url))) {
  if (/\s/.test(projectDir)) {
    return (
      `WARNING: Project path contains spaces (${projectDir}). ` +
      `Use mcp.json server key "aws-multi-logs" (no spaces) and scripts/mcp-launch.sh. ` +
      `Set MCP_SERVER_ID=aws-multi-logs in .env.`
    );
  }
  return null;
}

export { resolveMcpServerId, slugifyMcpIdentifier, warnIfWorkspacePathHasSpaces };
