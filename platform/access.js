"use strict";
const $ = (q) => document.querySelector(q);
const info = JSON.parse($("#settings").textContent);
const local = info.mode === "device";
let lang = localStorage.getItem("bravo.lang") === "es" ? "es" : "en";
const t = (a, b) => (lang === "es" ? b : a);
const translate = () => {
  document.documentElement.lang = lang;
  document
    .querySelectorAll("[data-en]")
    .forEach((x) => (x.textContent = x.dataset[lang]));
  document
    .querySelectorAll("[lang][type=button]")
    .forEach((x) => x.setAttribute("aria-pressed", x.lang === lang));
};
const msg = {
  credentials: [
    "Check the username and password.",
    "Revisa el usuario y la contraseña.",
  ],
  invalid: [
    "Use a valid username and a password of 12–128 characters.",
    "Usa un nombre válido y una contraseña de 12 a 128 caracteres.",
  ],
  taken: ["This username is taken.", "Este usuario ya está registrado."],
  conflict: [
    "Another tab saved changes. Export your work before reloading.",
    "Otra pestaña guardó cambios. Exporta tu trabajo antes de recargar.",
  ],
  login: [
    "Session expired. Sign in again.",
    "Tu sesión venció. Ingresa de nuevo.",
  ],
  service: [
    "Could not connect or save. Check storage and connection.",
    "No se pudo conectar o guardar. Revisa el espacio y la conexión.",
  ],
  wait: [
    "Too many attempts. Wait a minute.",
    "Demasiados intentos. Espera un minuto.",
  ],
  limit: [
    "This workspace is full. Export a copy.",
    "El espacio está lleno. Exporta una copia.",
  ],
  closed: ["Registration is closed.", "El registro está cerrado."],
  mismatch: ["Passwords do not match.", "Las contraseñas no coinciden."],
};
function explain(e) {
  return t(...(msg[e.message] || msg.service));
}
function changeLang(code) {
  lang = code;
  localStorage.setItem("bravo.lang", code);
  translate();
}
document
  .querySelectorAll("button[lang]")
  .forEach((x) => (x.onclick = () => changeLang(x.lang)));
translate();
let registering = false,
  guest = false,
  account,
  secret,
  salt,
  queue = Promise.resolve(),
  pending = 0,
  failure = "";
const fail = (m) => {
  throw Error(m);
};
function mode(create) {
  registering = create;
  $("#confirm").hidden = !create;
  $("#repeat").required = create;
  $("#password").autocomplete = create ? "new-password" : "current-password";
  $("#loginTab").setAttribute("aria-pressed", !create);
  $("#registerTab").setAttribute("aria-pressed", create);
  $("#signin").hidden = create;
  $("#signup").hidden = !create;
  $("#message").textContent = "";
}
$("#loginTab").onclick = () => mode(false);
$("#registerTab").onclick = () => mode(true);
mode(false);
async function request(url, body) {
  const r = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await r.json();
  if (!r.ok) fail(data.error);
  return data;
}
const enc = new TextEncoder();
function b64(a) {
  let s = "";
  for (let i = 0; i < a.length; i += 8192)
    s += String.fromCharCode(...a.subarray(i, i + 8192));
  return btoa(s);
}
const binary = (s) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const deviceKey = (name) => "account:v1:" + info.id + ":" + name;
async function derive(password, s) {
  const material = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: s, iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function unlock(name, password) {
  const item = JSON.parse(localStorage.getItem(deviceKey(name)));
  if (!item) fail("credentials");
  const key = await derive(password, binary(item.salt));
  try {
    const bytes = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: binary(item.iv),
        additionalData: enc.encode(deviceKey(name)),
      },
      key,
      binary(item.data),
    );
    return {
      record: JSON.parse(new TextDecoder().decode(bytes)),
      key,
      s: binary(item.salt),
    };
  } catch {
    fail("credentials");
  }
}
async function persistDevice(record, previous, key = secret, s = salt) {
  const iv = random(12),
    id = deviceKey(record.username);
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(id) },
    key,
    enc.encode(JSON.stringify(record)),
  );
  const current = JSON.parse(localStorage.getItem(id));
  if ((current?.version ?? -1) !== previous)
    fail(previous === -1 ? "taken" : "conflict");
  localStorage.setItem(
    id,
    JSON.stringify({
      iv: b64(iv),
      salt: b64(s),
      data: b64(new Uint8Array(data)),
      version: record.version,
    }),
  );
}
async function authenticate(name, password) {
  if (!local)
    return request(registering ? "/register" : "/login", {
      username: name,
      password,
    });
  if (registering) {
    salt = random(16);
    secret = await derive(password, salt);
    const record = { username: name, version: 0, values: {}, history: [] };
    await persistDevice(record, -1);
    return record;
  }
  const result = await unlock(name, password);
  secret = result.key;
  salt = result.s;
  return result.record;
}
function status() {
  $("#sync").textContent =
    failure ||
    (pending
      ? t("Saving…", "Guardando…")
      : guest
        ? t("Guest · temporary", "Invitado · temporal")
        : local
          ? t("On this device", "En este dispositivo")
          : t("Saved · SQLite", "Guardado · SQLite"));
  $("#sync").classList.toggle("error", !!failure);
  $("#retry").hidden = !failure;
}
async function save(values, target) {
  let next;
  if (local) {
    const history = account.history.slice(0, 2);
    if (account.version)
      history.unshift({
        version: account.version,
        saved: Date.now(),
        values: account.values,
      });
    next = { ...account, values, version: account.version + 1, history };
    await persistDevice(next, account.version);
  } else
    next = await request(target ? "/restore" : "/save", {
      username: account.username,
      version: account.version,
      values: target ? undefined : values,
      target,
    });
  account = next;
}
let working = {};
function schedule() {
  if (guest) return;
  const copy = { ...working };
  pending++;
  status();
  queue = queue.then(async () => {
    try {
      await save(copy);
      failure = "";
    } catch (e) {
      failure = explain(e);
    } finally {
      pending--;
      status();
    }
  });
}
$("#retry").onclick = schedule;
window.addEventListener("beforeunload", (e) => {
  if (pending || failure) {
    e.preventDefault();
    e.returnValue = true;
  }
});
window.workspace = {
  getItem(k) {
    return k === "bravo.lang" ? lang : (working[k] ?? null);
  },
  setItem(k, v) {
    if (k === "bravo.lang") {
      changeLang(v);
      status();
      return;
    }
    if (working[k] === v) return;
    working[k] = v;
    schedule();
  },
};
let source;
function frame() {
  working = { ...account.values };
  $("#app").srcdoc = source
    .replaceAll("localStorage.", "parent.workspace.")
    .replace(
      'const offline = location.protocol === "file:";',
      "const offline = true;",
    )
    .replaceAll(
      'href="https://fernando-bravox.github.io/fernando-bravox/"',
      'target="_top" href="https://fernando-bravox.github.io/fernando-bravox/"',
    );
}
$("#app").onload = () => {
  try {
    for (const a of $("#app").contentDocument.links)
      if (a.href.includes("fernando-bravox.github.io")) a.target = "_top";
  } catch {}
};
async function enter(data) {
  const response = await fetch(local ? "apps/" + info.id + ".html" : "/app", {
    cache: "no-store",
  });
  if (!response.ok) fail("service");
  source = await response.text();
  account = data;
  $("#welcome").hidden = true;
  $("#desk").hidden = false;
  $("#auth").reset();
  $("#user").textContent = guest ? t("Guest", "Invitado") : account.username;
  $("#manage").hidden = guest;
  $("#location").textContent = guest
    ? t("Temporary session", "Sesión temporal")
    : local
      ? t("Device account", "Cuenta local")
      : "SQLite";
  document.body.classList.add("active");
  status();
  frame();
}
$("#auth").onsubmit = async (e) => {
  e.preventDefault();
  const button = $("#submit");
  button.disabled = true;
  $("#message").textContent = "";
  try {
    const name = $("#username").value.toLowerCase(),
      password = $("#password").value;
    if (registering && password !== $("#repeat").value) fail("mismatch");
    guest = false;
    await enter(await authenticate(name, password));
  } catch (e) {
    $("#message").textContent = explain(e);
  } finally {
    button.disabled = false;
  }
};
$("#guest").onclick = async () => {
  guest = true;
  try {
    await enter({ username: "guest", values: {}, version: 0, history: [] });
  } catch (e) {
    $("#message").textContent = explain(e);
  }
};
$("#exit").onclick = async () => {
  await queue;
  if (failure && !confirm(t("Leave without saving?", "¿Salir sin guardar?")))
    return;
  try {
    if (!local) await request("/logout", {});
    failure = "";
    location.reload();
  } catch (e) {
    $("#sync").textContent = explain(e);
  }
};
$("#download").onclick = () => {
  const a = document.createElement("a");
  const values = Object.fromEntries(
    Object.entries(working).map(([k, v]) => [k, JSON.parse(v)]),
  );
  a.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          { app: info.id, version: account.version, values },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  a.download = info.id + "-export.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$("#open").onclick = async () => {
  $("#panel").showModal();
  summary();
  $("#notice").textContent = "";
  $("#history").replaceChildren();
  await queue;
  $("#who").textContent = t("Version ", "Versión ") + account.version;
  for (const item of account.history) {
    const b = document.createElement("button");
    b.textContent =
      t("Restore", "Restaurar") +
      " #" +
      item.version +
      " · " +
      new Date(item.saved).toLocaleString(lang);
    b.className = "soft";
    b.onclick = async () => {
      if (
        failure ||
        !confirm(t("Restore this version?", "¿Restaurar esta versión?"))
      )
        return;
      b.disabled = true;
      try {
        await save(item.values, item.version);
        frame();
        $("#panel").close();
        status();
      } catch (e) {
        $("#notice").textContent = explain(e);
      } finally {
        b.disabled = false;
      }
    };
    $("#history").append(b);
  }
  if (!account.history.length)
    $("#history").textContent = t(
      "Earlier versions will appear after changes.",
      "Las versiones anteriores aparecerán al guardar cambios.",
    );
};
$("#close").onclick = () => $("#panel").close();
$("#panel").onclose = () => $("#change").reset();
$("#change").onsubmit = async (e) => {
  e.preventDefault();
  const password = $("#current").value,
    next = $("#new").value;
  $("#changeBtn").disabled = true;
  try {
    await queue;
    if (local) {
      await unlock(account.username, password);
      const s = random(16),
        key = await derive(next, s),
        record = { ...account, version: account.version + 1 };
      await persistDevice(record, account.version, key, s);
      account = record;
      secret = key;
      salt = s;
    } else
      await request("/password", {
        username: account.username,
        password,
        next,
      });
    $("#change").reset();
    $("#notice").textContent = t(
      "Password updated.",
      "Contraseña actualizada.",
    );
  } catch (e) {
    $("#notice").textContent = explain(e);
  } finally {
    $("#changeBtn").disabled = false;
  }
};
if (!local)
  request("/session")
    .then(enter)
    .catch((e) => {
      if (e.message !== "login") $("#message").textContent = explain(e);
    });
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});

function summary() {
  const stats = $("#stats");
  stats.replaceChildren();
  const docs = Object.values(working).map((x) => JSON.parse(x));
  if (!docs.length) return;
  const rows = docs.flat();
  const list = (key) => docs.flatMap((x) => x[key] || []);
  const count = (arr, test) => arr.filter(test).length;
  const metric = (en, es, value) => {
    const wrapper = document.createElement("div"),
      title = document.createElement("span"),
      num = document.createElement("b");
    title.textContent = t(en, es);
    num.textContent = value;
    wrapper.append(num, title);
    stats.append(wrapper);
  };
  const total = (arr, field) =>
    new Intl.NumberFormat(lang === "es" ? "es-EC" : "en-US", {
      style: "currency",
      currency: "USD",
    }).format(arr.reduce((sum, x) => sum + x[field], 0) / 100);
  switch (info.id) {
    case "folio": {
      const open = list("bills").filter((x) => !x.paid && !x.void);
      metric("Open invoices", "Facturas pendientes", open.length);
      metric("Due", "Por cobrar", total(open, "amount"));
      break;
    }
    case "pico":
      metric("Transactions", "Movimientos", list("entries").length);
      metric("Shortcuts", "Pagos frecuentes", list("shortcuts").length);
      break;
    case "tally":
      metric("Batches", "Lotes", list("batches").length);
      metric(
        "Exceptions",
        "Diferencias",
        count(list("report"), (x) => x.status !== "Matched"),
      );
      break;
    case "asist":
      metric("Enrollments", "Matrículas", list("rosters").flat().length);
      metric("Sessions", "Clases", Object.keys(docs[0].sessions).length);
      break;
    case "supply":
      metric(
        "For review",
        "Por revisar",
        count(rows, (x) => x.status === "Pending"),
      );
      metric(
        "Approved",
        "Aprobadas",
        count(rows, (x) => x.status === "Approved"),
      );
      break;
    case "shift":
      metric(
        "In progress",
        "En curso",
        count(rows, (x) => x.status === "In progress"),
      );
      metric(
        "Closed",
        "Cerradas",
        count(rows, (x) => x.status === "Closed"),
      );
      break;
    case "study":
      metric(
        "Pending",
        "Pendientes",
        count(rows, (x) => !x.done),
      );
      metric(
        "Completed",
        "Completadas",
        count(rows, (x) => x.done),
      );
      break;
    case "forum":
      metric("Topics", "Temas", rows.length);
      metric(
        "Replies",
        "Respuestas",
        rows.flatMap((x) => x.replies || []).length,
      );
      break;
    case "axle":
      metric("Vehicles", "Vehículos", list("units").length);
      metric(
        "Ready",
        "Disponibles",
        count(list("units"), (x) => x.history[0]?.result === "Ready"),
      );
      break;
    case "relay":
      metric(
        "Active",
        "Activos",
        count(list("issues"), (x) => x.stage !== 2),
      );
      metric(
        "Resolved",
        "Resueltos",
        count(list("issues"), (x) => x.stage === 2),
      );
      break;
  }
}
