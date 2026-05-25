import { writeFileSync } from "fs";
import { handleToolCall } from "../tools/registry.js";

const tool = process.argv[2] ?? "scan_all_services_for_errors";
const args = JSON.parse(process.argv[3] ?? "{}");

const result = await handleToolCall(tool, args);
const text = result.content[0].text;
console.log(text);

if (process.env.SAVE_JSON) {
  const match = text.match(/## Structured data[\s\S]*```json\n([\s\S]*?)\n```/);
  if (match) {
    writeFileSync(process.env.SAVE_JSON, match[1]);
  }
}
