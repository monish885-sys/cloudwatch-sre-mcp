import { spawn } from "child_process";
import { existsSync } from "fs";
import { config } from "./config.js";

function buildSshArgs() {
  const args = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=30"];
  if (config.sshKey && existsSync(config.sshKey)) {
    args.push("-i", config.sshKey);
  }
  args.push(config.jumpHost, "bash", "-s");
  return args;
}

function escapeForRemoteSingleQuotedCommand(value) {
  return String(value).replace(/'/g, `'\"'\"'`);
}

function runRemoteScript(remoteScript) {
  return new Promise((resolve, reject) => {
    // AWS CLI runs on jump-server; inner host (172.30.7.249) is optional fallback only.
    const child = spawn("ssh", buildSshArgs(), { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let killedByTimeout = false;

    const timer = setTimeout(() => {
      killedByTimeout = true;
      child.kill("SIGTERM");
    }, config.execTimeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > config.maxBuffer) {
        child.kill("SIGTERM");
        reject(new Error(`Remote stdout exceeded maxBuffer (${config.maxBuffer} bytes)`));
      }
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });

    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (killedByTimeout) {
        reject(new Error(`Command timed out after ${config.execTimeoutMs}ms`));
        return;
      }
      if (code !== 0) {
        const message = stderr.trim() || `ssh exited with code ${code}${signal ? ` (${signal})` : ""}`;
        const error = new Error(message);
        error.code = code;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });

    child.stdin.write(remoteScript);
    child.stdin.end();
  });
}

export { escapeForRemoteSingleQuotedCommand, runRemoteScript };
