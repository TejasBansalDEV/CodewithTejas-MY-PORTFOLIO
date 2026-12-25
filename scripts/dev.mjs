// Starts everything for development: the site, the Go service and the Python one.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const env = { ...process.env, LOCAL_SERVICES: "1" };
for (const f of [".env.local", ".env"])
  if (existsSync(f)) for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }

const python = process.platform === "win32" ? "python" : "python3";
const start = (name, cmd, args, need) => {
  const p = spawn(cmd, args, { env, stdio: "inherit", shell: process.platform === "win32" });
  p.on("error", () => console.log(`\n${name} is not running (${cmd} is not installed). ${need}\n`));
  return p;
};
const running = [
  start("The GitHub reader", "go", ["run", "./scripts/goserver", "4101"], "Everything else works; install Go to list repositories while developing."),
  start("The link reader", python, ["api/link.py", "4102"], "Everything else works; install Python to add Blogger links while developing."),
  start("The site", process.execPath, ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)], ""),
];
const stop = () => running.forEach((p) => p.kill());
running[2].on("exit", (code) => (stop(), process.exit(code ?? 0)));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
