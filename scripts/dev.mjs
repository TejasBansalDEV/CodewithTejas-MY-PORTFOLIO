// Runs the site on your computer, with the Go and Python helpers beside it.
//   npm run dev       while changing the code: every edit shows at once
//   npm run preview   the finished site at full speed, the way visitors get it
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const preview = process.argv[2] === "--preview";
const rest = process.argv.slice(preview ? 3 : 2);
const env = { ...process.env, LOCAL_SERVICES: "1" };
for (const f of [".env.local", ".env"])
  if (existsSync(f)) for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m?.[2] && !env[m[1]]) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }

if (!env.ADMIN_PASSWORD && process.stdin.isTTY) {
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  const said = (await ask.question("\nChoose a password for your /admin page: ")).trim();
  ask.close();
  if (said) {
    appendFileSync(".env.local", `\nADMIN_PASSWORD="${said}"\n`);
    env.ADMIN_PASSWORD = said;
    console.log("Saved in .env.local, which stays on this computer.\n");
  }
}

// With no database filled in, everything is kept in a folder called .data.
const connected = env.DATABASE || env.DBBYTE_API_KEY || env.FIREBASE_SERVICE_ACCOUNT || env.DATABASE_URL || env.POSTGRES_URL;
if (!connected) env.DATABASE = "files";

// No shell in between: on Windows, Node lives in "C:\Program Files" and a shell would trip over the space.
const run = (cmd, args) => spawn(cmd, args, { env, stdio: "inherit" });
const next = (...args) => run(process.execPath, ["node_modules/next/dist/bin/next", ...args]);
const helper = (name, cmd, args, need) => {
  const p = run(cmd, args);
  p.on("error", () => console.log(`\n${name} is not running, because ${cmd} is not installed. ${need}\n`));
  return p;
};

if (preview) {
  console.log("Building your site. This takes about half a minute…\n");
  const code = await new Promise((done) => next("build").on("exit", done));
  if (code) process.exit(code);
}
const running = [
  helper("The GitHub reader", "go", ["run", "./scripts/goserver", "4101"], "Install Go from https://go.dev to see your repositories here."),
  helper("The link reader", process.platform === "win32" ? "python" : "python3", ["api/link.py", "4102"], "Install Python to add Blogger links here."),
  // Its own port, so the preview's offline copy never gets in the way of development.
  preview ? next("start", "-p", "4000", ...rest) : next("dev", ...rest),
];
const stop = () => running.forEach((p) => p.kill());
running[2].on("exit", (code) => (stop(), process.exit(code ?? 0)));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
