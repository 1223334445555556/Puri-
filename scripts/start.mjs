import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");
const port = String(process.env.PORT || "3000");
// Always bind all interfaces. Hosting platforms (e.g. Render) set HOSTNAME to the
// container name, which would make the server unreachable from the public proxy.
const hostname = process.env.BIND_HOST || "0.0.0.0";

const child = spawn(
  process.execPath,
  [nextBin, "start", "--hostname", hostname, "--port", port],
  {
    stdio: "inherit",
    env: process.env,
    cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  },
);

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
