// Run from the repository root with Node.js 24. Creates a disposable database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
const cfg = JSON.parse(readFileSync(new URL("config.json", import.meta.url)));
test("Private data, persistence, restore and session rotation", async () => {
  const dir = mkdtempSync(join(tmpdir(), cfg.id + "-"));
  const port = cfg.port + 18000;
  const origin = "http://127.0.0.1:" + port;
  let child;
  async function start() {
    child = spawn(
      process.execPath,
      [fileURLToPath(new URL("server.mjs", import.meta.url))],
      {
        env: {
          ...process.env,
          DATA_DIR: dir,
          HOST: "127.0.0.1",
          PORT: port,
          PUBLIC_ORIGIN: origin,
          REGISTRATION: "open",
        },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("Startup failed");
      }),
    ]);
  }
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const ended = once(child, "exit");
      child.kill();
      await ended;
    }
  }
  const query = async (path, code, cookie = "", data) => {
    const r = await fetch(origin + path, {
      method: data ? "POST" : "GET",
      headers: { "Content-Type": "application/json", origin, cookie },
      body: data ? JSON.stringify(data) : undefined,
    });
    assert.equal(r.status, code, path);
    return {
      cookie: r.headers.get("set-cookie")?.split(";")[0],
      body: path === "/app" ? await r.text() : await r.json(),
    };
  };
  try {
    await start();
    const credentials = { username: "workspace", password: randomUUID() };
    await query("/app", 401);
    const { cookie } = await query("/register", 200, "", credentials);
    assert.ok((await query("/app", 200, cookie)).body.includes("localStorage"));
    await query("/register", 409, "", credentials);
    await query("/login", 401, "", { ...credentials, password: randomUUID() });
    const first = {
      username: credentials.username,
      version: 0,
      values: { [cfg.keys[0]]: '{"sample":1}' },
    };
    await query("/save", 200, cookie, first);
    await query("/save", 409, cookie, first);
    const other = await query("/register", 200, "", {
      ...credentials,
      username: "other",
    });
    assert.deepEqual(other.body.values, {});
    await query("/save", 409, other.cookie, first);
    await query("/save", 200, cookie, { ...first, version: 1, values: {} });
    await stop();
    await start();
    const restored = await query("/restore", 200, cookie, {
      username: credentials.username,
      version: 2,
      target: 1,
    });
    assert.deepEqual(restored.body.values, first.values);
    const next = randomUUID();
    const rotated = await query("/password", 200, cookie, {
      ...credentials,
      next,
    });
    await query("/session", 401, cookie);
    await query("/logout", 200, rotated.cookie, {});
    await query("/session", 401, rotated.cookie);
    await query("/login", 401, "", credentials);
    await query("/login", 200, "", { ...credentials, password: next });
  } finally {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
