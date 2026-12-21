// Push every secret the Worker reads from the current environment into Cloudflare.
//   cd devices && CLOUDFLARE_API_TOKEN=… node put-secrets.mjs
// Reads names from .dev.vars.example. Skips empty values. Never prints a secret.

import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const names = readFileSync(join(here, ".dev.vars.example"), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("=")[0]);

const envName = process.argv.includes("--staging") ? "staging" : null;
let pushed = 0;
for (const name of names) {
    const value = process.env[name];
    if (!value) continue;
    const args = ["wrangler", "secret", "put", name, "--config", join(here, "wrangler.jsonc")];
    if (envName) args.push("--env", envName);
    const result = spawnSync("npx", args, { input: value, stdio: ["pipe", "inherit", "inherit"], cwd: here });
    if (result.status !== 0) process.exit(result.status ?? 1);
    pushed += 1;
}
console.log(`Set ${pushed} secrets on the ${envName ?? "production"} Worker.`);
