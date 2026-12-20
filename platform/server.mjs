import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { scrypt, randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(root, name));
const cfg = JSON.parse(read("config.json"));
const dir = resolve(process.env.DATA_DIR || join(root, "data"));
mkdirSync(dir, { recursive: true, mode: 0o700 });
process.umask(0o077);
const db = new DatabaseSync(join(dir, cfg.id + ".sqlite"));
db.exec(read("schema.sql").toString());
const get = (sql, ...args) => db.prepare(sql).get(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const host = process.env.HOST || "127.0.0.1",
  port = Number(process.env.PORT || cfg.port);
const origin = process.env.PUBLIC_ORIGIN || "http://" + host + ":" + port;
const cookie = cfg.id + "_session";
const assets = {
  "/": ["index.html", "text/html"],
  "/access.js": ["access.js", "text/javascript"],
  "/portal.css": ["portal.css", "text/css"],
  "/cover.jpg": [cfg.cover, "image/jpeg"],
};
const hash = (s) => createHash("sha256").update(s).digest("hex");
const derive = (p, salt) =>
  promisify(scrypt)(p, salt, 64, {
    N: 65536,
    r: 8,
    p: 2,
    maxmem: 96 * 1024 * 1024,
  });
const attempts = new Map();
const validPass = (p) =>
  typeof p === "string" && p.length >= 12 && p.length <= 128;
const sessionUser = (token) =>
  get(
    "SELECT accounts.* FROM accounts JOIN sessions ON sessions.account=accounts.id WHERE token_hash=? AND expires>?",
    hash(token),
    Date.now(),
  );
function state(u) {
  return {
    username: u.username,
    version: u.version,
    values: JSON.parse(u.workspace),
    history: db
      .prepare(
        "SELECT saved,version FROM snapshots WHERE account=? ORDER BY version DESC",
      )
      .all(u.id),
  };
}
function save(u, values) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const n = run(
      "UPDATE accounts SET workspace=?,version=version+1 WHERE id=? AND version=?",
      values,
      u.id,
      u.version,
    );
    if (!n.changes) throw Error("conflict");
    if (u.version > 0)
      run(
        "INSERT INTO snapshots VALUES(?,?,?,?)",
        u.id,
        u.version,
        Date.now(),
        u.workspace,
      );
    run(
      "DELETE FROM snapshots WHERE account=? AND version<=?",
      u.id,
      u.version - 5,
    );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; frame-ancestors 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; object-src 'none'",
  );
  const reply = (code, data, type = "application/json") => {
    res.writeHead(code, { "Content-Type": type });
    res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
  };
  const reject = (code, error) => reply(code, { error });
  const setCookie = (token, ttl) =>
    res.setHeader(
      "Set-Cookie",
      cookie +
        "=" +
        token +
        "; Max-Age=" +
        ttl +
        "; HttpOnly; SameSite=Strict; Path=/" +
        (origin.startsWith("https:") ? "; Secure" : ""),
    );
  try {
    const path = req.url;
    if (req.headers.host !== new URL(origin).host) return reject(403, "origin");
    if (req.method === "GET" && Object.hasOwn(assets, path)) {
      const [file, type] = assets[path];
      return reply(200, read(file), type);
    }
    const token =
      (req.headers.cookie || "")
        .split(/;\s*/)
        .find((s) => s.startsWith(cookie + "="))
        ?.slice(cookie.length + 1) || "";
    if (req.method === "GET") {
      const u = sessionUser(token);
      if (!u) return reject(401, "login");
      if (path === "/app")
        return reply(200, read(cfg.app), "text/plain; charset=utf-8");
      if (path === "/session") return reply(200, state(u));
      return reject(404, "missing");
    }
    if (
      req.method !== "POST" ||
      req.headers.origin !== origin ||
      req.headers["content-type"] !== "application/json"
    )
      return reject(403, "origin");
    let raw = "",
      size = 0;
    req.setEncoding("utf8");
    for await (const part of req) {
      size += Buffer.byteLength(part);
      if (size > 1100000) return reject(413, "limit");
      raw += part;
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return reject(400, "invalid");
    }
    if (!body || typeof body !== "object") return reject(400, "invalid");
    if (path === "/logout") {
      run("DELETE FROM sessions WHERE token_hash=?", hash(token));
      setCookie("", 0);
      return reply(200, {});
    }
    if (path === "/login" || path === "/register" || path === "/password") {
      const ip = req.socket.remoteAddress,
        now = Date.now();
      for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
      const count = attempts.get(ip) || { n: 0, until: now + 60000 };
      attempts.set(ip, count);
      if (++count.n > 18) return reject(429, "wait");
      const username = String(body.username || "").toLowerCase();
      if (!/^[a-z0-9_.-]{3,32}$/.test(username) || !validPass(body.password))
        return reject(400, "invalid");
      let user = get("SELECT * FROM accounts WHERE username=?", username);
      if (path === "/register") {
        if (process.env.REGISTRATION === "closed") return reject(403, "closed");
        const salt = randomBytes(16).toString("hex"),
          digest = (await derive(body.password, salt)).toString("hex");
        if (
          !run(
            "INSERT OR IGNORE INTO accounts(username,salt,digest,created) VALUES(?,?,?,?)",
            username,
            salt,
            digest,
            now,
          ).changes
        )
          return reject(409, "taken");
        user = get("SELECT * FROM accounts WHERE username=?", username);
      } else {
        const key = await derive(body.password, user?.salt || "missing");
        if (!user || !timingSafeEqual(key, Buffer.from(user.digest, "hex")))
          return reject(401, "credentials");
        if (path === "/password") {
          if (sessionUser(token)?.id !== user.id || !validPass(body.next))
            return reject(403, "invalid");
          const salt = randomBytes(16).toString("hex"),
            digest = (await derive(body.next, salt)).toString("hex");
          if (
            !run(
              "UPDATE accounts SET salt=?,digest=? WHERE id=? AND digest=?",
              salt,
              digest,
              user.id,
              user.digest,
            ).changes
          )
            return reject(409, "conflict");
          run("DELETE FROM sessions WHERE account=?", user.id);
        } else if (
          get("SELECT digest FROM accounts WHERE id=?", user.id).digest !==
          user.digest
        )
          return reject(401, "credentials");
      }
      const next = randomBytes(32).toString("hex");
      run(
        "DELETE FROM sessions WHERE expires<=? OR token_hash=?",
        now,
        hash(token),
      );
      run(
        "INSERT INTO sessions VALUES(?,?,?)",
        hash(next),
        user.id,
        now + 28800000,
      );
      setCookie(next, 28800);
      return reply(
        200,
        state(get("SELECT * FROM accounts WHERE id=?", user.id)),
      );
    }
    const u = sessionUser(token);
    if (!u) return reject(401, "login");
    if (body.username !== u.username || body.version !== u.version)
      return reject(409, "conflict");
    let values;
    if (path === "/restore") {
      values = get(
        "SELECT workspace FROM snapshots WHERE account=? AND version=?",
        u.id,
        body.target,
      )?.workspace;
      if (!values) return reject(404, "missing");
    } else if (path === "/save") {
      const v = body.values;
      if (
        !v ||
        typeof v !== "object" ||
        Array.isArray(v) ||
        Object.keys(v).length > 5
      )
        return reject(400, "invalid");
      for (const [k, x] of Object.entries(v)) {
        if (!cfg.keys.includes(k) || typeof x !== "string")
          return reject(400, "invalid");
        try {
          const parsed = JSON.parse(x);
          if (!parsed || typeof parsed !== "object")
            return reject(400, "invalid");
        } catch {
          return reject(400, "invalid");
        }
      }
      values = JSON.stringify(v);
      if (Buffer.byteLength(values) > 1000000) return reject(413, "limit");
    } else return reject(404, "missing");
    save(u, values);
    return reply(200, state(get("SELECT * FROM accounts WHERE id=?", u.id)));
  } catch (e) {
    if (!res.headersSent)
      reject(
        e.message === "conflict" ? 409 : 500,
        e.message === "conflict" ? "conflict" : "service",
      );
  }
}).listen(port, host, () => console.log(cfg.id + " · " + origin));
