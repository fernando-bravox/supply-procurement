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
      queueMicrotask(() => views.refresh());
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
    .replace(
      /      render\(\);\s*<\/script>\s*<\/body>/,
      "      parent.workspace.setItem(key,JSON.stringify(data));render();</script></body>",
    )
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
  if (source) views.reset();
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
  const docs = Object.entries(working)
    .filter(([key]) => key !== "sections")
    .map(([, x]) => JSON.parse(x));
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
  }
}

// Workspace navigation. The original application stays mounted while changing views.
const views = (() => {
  const T = (x) => {
      let a = String(x).split("|");
      return t(a[0], a[1] || a[0]);
    },
    usd = (c) =>
      new Intl.NumberFormat(lang === "es" ? "es-EC" : "en-US", {
        style: "currency",
        currency: "USD",
      }).format(c / 100);
  const day = (d) =>
      [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0"),
      ].join("-"),
    today = () => day(new Date()),
    month = () => today().slice(0, 7);
  const esc = (v) =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  const node = (id) => document.getElementById(id);
  const app = node("app"),
    desk = node("desk");
  const iconPaths = [
    "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    "M3 5h18v15H3z M3 10h18M9 10v10",
    "M4 4h16v16H4z M8 8h8M8 12h8M8 16h4",
    "M12 3v18M3 12h18 M5 5h14v14H5z",
    "M3 6h18v15H3z M3 10h18 M8 3v5M16 3v5 M8 15h3",
    "M3 21V3 M3 21h18M8 16v-4M13 16V5M18 16V9",
  ];
  const icon = (i) =>
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
    iconPaths[i] +
    '"/></svg>';
  // The project file supplies the tab names, report columns and derived values.
  const courseNames = [
    "Web engineering|Ingeniería web",
    "Data structures|Estructuras de datos",
    "Databases|Bases de datos",
  ];
  const subjects = [
    "Programming|Programación",
    "Networks|Redes",
    "Statistics|Estadística",
    "Other|Otra",
  ];
  const topics = [
    "All discussions|Todos los temas",
    "Development|Desarrollo",
    "Campus life|Vida universitaria",
    "Projects|Proyectos",
  ];
  const titles = {
    supply: [
      "Requests|Solicitudes",
      "Purchase orders|Órdenes de compra",
      "Supplier quotes|Cotizaciones",
      "Deliveries|Entregas",
      "Spend report|Gastos por área",
    ],
  };
  // One row per business record. The detail list and the report use the same source.
  function records(d) {
    const row = (id, name, group, amount, detail, focus = true) => ({
      id: String(id),
      name,
      group,
      amount,
      detail,
      focus,
    });
    const tx = (x) =>
      Array.isArray(x)
        ? x[lang === "es" ? 1 : 0]
        : dictionary[x] && Object.hasOwn(dictionary, x)
          ? T(dictionary[x])
          : String(x ?? "");
    const table = (columns, rows, numerical = false) => ({
      columns: columns.split(";").map(T),
      rows,
      numerical,
    });
    switch (info.id) {
      case "supply":
        return table(
          "ID;Item|Artículo;Department|Área;USD",
          (Array.isArray(d) ? d : []).map((x) =>
            row(
              x.po ? "PO-" + x.po : "REQ-" + x.id,
              tx(x.title),
              tx(x.area),
              x.qty * x.cents,
              tx(x.status) + " · " + x.qty + " × " + usd(x.cents),
              !!x.po,
            ),
          ),
          true,
        );
    }
  }
  const dictionary = {
    Workshop: "Workshop|Taller",
    Facilities: "Facilities|Instalaciones",
    Logistics: "Logistics|Logística",
    Pending: "Pending|Pendiente",
    Approved: "Approved|Aprobada",
    Declined: "Declined|Rechazada",
    "Hydraulic seals": "Hydraulic seals|Sellos hidráulicos",
    "Filter cartridges": "Filter cartridges|Cartuchos de filtro",
    "Ratchet straps": "Ratchet straps|Correas de sujeción",
    "Copper cable": "Copper cable|Cable de cobre",
    "Bearing kit": "Bearing kit|Kit de rodamientos",
  };

  // Each page defines its own inputs and business calculation.
  function feature(rows) {
    const money = (n) => usd(Math.round(Number(n) * 100)),
      num = (key, label, max = 1000000, min = 0, step = "0.01") => [
        key,
        label,
        "number",
        { min, max, step },
      ],
      int = (key, label, min = 1, max = 99999) => num(key, label, max, min, 1);
    const field = (key, label) => [key, label, "text"],
      date = (key, label) => [key, label, "date"],
      pick = (key, label, options) => [key, label, "select", options];
    const links = rows.map((x) => [
      x.id + " · " + x.name,
      x.id + " · " + x.name,
    ]);
    const ref = (label, options = links) => pick("ref", label, options);
    const days = (a, b) =>
      Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
    const cost = (a, b) => Math.round(a * 100) * b;
    switch (info.id) {
      case "supply":
        return {
          help: "Compare supplier offers per request, including freight. The lowest total is highlighted.|Compara ofertas por requisición con transporte incluido. Se identifica el total más bajo.",
          fields: [
            ref(
              "Request|Solicitud",
              rows.map((r) => [r.id, r.id + " · " + r.name]),
            ),
            field("vendor", "Supplier|Proveedor"),
            num("price", "Unit price USD|Precio unitario USD", 1000000, 0.01),
            int("qty", "Units|Unidades"),
            num("freight", "Freight USD|Flete USD"),
            date("date", "Valid until|Válida hasta"),
          ],
          result: (x, all) => {
            const total = (y) =>
              cost(y.price, y.qty) + Math.round(y.freight * 100);
            const group = all.filter(
              (y) => y.ref === x.ref && +y.qty === +x.qty && y.date >= today(),
            );
            return (
              x.vendor +
              " · " +
              usd(total(x)) +
              "\n" +
              x.ref +
              " × " +
              x.qty +
              "\n" +
              (x.date < today()
                ? t("Expired", "Vencida")
                : group.length < 2
                  ? t(
                      "Awaiting comparable offer",
                      "Pendiente de otra oferta comparable",
                    )
                  : total(x) === Math.min(...group.map(total))
                    ? t("Best total", "Mejor total")
                    : usd(total(x) - Math.min(...group.map(total))) +
                      t(" above minimum", " sobre el mínimo"))
            );
          },
        };
    }
  }

  let page = 1,
    scope = "",
    editing = null,
    filter = "",
    q = "",
    period = month(),
    selectedDay = "",
    focused = false;
  let tabs, content, bar;
  const state = () =>
    JSON.parse(working["sections"] || "{}")[scope] || { items: [], events: [] };
  const put = (next) =>
    workspace.setItem(
      "sections",
      JSON.stringify({
        ...JSON.parse(working.sections || "{}"),
        [scope]: next,
      }),
    );
  const names = () => ["Overview|Resumen", ...titles[info.id]].map(T);
  const sourceKey = () => {
    const keys = Object.keys(working).filter((k) => k !== "sections");
    const pick = app.contentDocument?.querySelector("header select");
    return (
      keys.find((k) => pick && k.endsWith("-" + pick.value)) || keys[0] || ""
    );
  };
  function init() {
    if (tabs) return;
    const shell = document.createElement("div");
    shell.id = "workspaceShell";
    app.before(shell);
    shell.innerHTML = '<nav id="sections"></nav><div id="view" hidden></div>';
    shell.append(app);
    tabs = node("sections");
    content = node("view");
    bar = document.createElement("button");
    bar.className = "soft";
    bar.id = "swapLanguage";
    bar.onclick = () => {
      const cache = node("sectionForm")?.dataset.dirty
        ? new FormData(node("sectionForm"))
        : null;
      const next = lang === "es" ? "en" : "es";
      const b = app.contentDocument.querySelector(
        'button[lang="' + next + '"]',
      );
      if (b) b.click();
      else changeLang(next);
      refresh();
      if (cache)
        queueMicrotask(() => {
          const form = node("sectionForm");
          if (form) {
            for (const [key, value] of cache) {
              const el = form.elements.namedItem(key);
              if (el && el.tagName !== "SELECT") el.value = value;
            }
            form.dataset.dirty = "1";
          }
        });
    };
    node("open").before(bar);
    tabs.onclick = (e) => {
      const b = e.target.closest("button");
      if (b) go(+b.dataset.tab);
    };
    content.onclick = (e) => {
      const b = e.target.closest("button");
      if (b && b.type !== "submit") action(b);
    };
    content.onsubmit = submit;
    content.oninput = (e) => {
      if (e.target.id === "searchView") {
        q = e.target.value;
        listResults();
      }
    };
    content.onchange = (e) => {
      if (e.target.id === "groupFilter") {
        filter = e.target.value;
        listResults();
      }
    };
  }
  function go(i) {
    if (i === page) return;
    if (
      content?.querySelector("form[data-dirty]") &&
      !confirm(t("Discard unsaved changes?", "¿Descartar cambios sin guardar?"))
    )
      return;
    page = i;
    q = "";
    filter = "";
    editing = null;
    selectedDay = "";
    focused = false;
    refresh();
    content.scrollTop = 0;
  }
  function refresh() {
    init();
    if (!sourceKey()) {
      page = 1;
    }
    scope = sourceKey() || "main";
    if (guest) node("user").hidden = true;
    bar.textContent = lang === "es" ? "EN" : "ES";
    bar.setAttribute("aria-label", lang === "es" ? "English" : "Español");
    tabs.setAttribute("aria-label", t("Application sections", "Secciones"));
    tabs.innerHTML =
      "<b>" +
      esc(app.title) +
      "</b>" +
      names()
        .map(
          (x, i) =>
            '<button type="button" data-tab="' +
            i +
            '" ' +
            (i === page ? 'aria-current="page"' : "") +
            ">" +
            icon(i) +
            "<span>" +
            esc(x) +
            "</span></button>",
        )
        .join("");
    app.hidden = page !== 1;
    content.hidden = !app.hidden;
    if (app.hidden) render();
  }
  function activeTable() {
    return records(JSON.parse(working[scope] || "{}"));
  }
  const btn = (cmd, label, id = "", primary = false) =>
    '<button type="button" data-cmd="' +
    cmd +
    '" data-id="' +
    esc(id) +
    '" class="' +
    (primary ? "primary" : "soft") +
    '">' +
    esc(label) +
    "</button>";
  const empty = (label) =>
    '<p class="blank">' +
    esc(label || t("No records yet", "Aún no hay registros")) +
    "</p>";
  const nextPage = (i) => btn("go", names()[i] + " →", i);
  function render() {
    const data = activeTable(),
      s = state(),
      a = names(),
      rows = data.rows;
    const context =
      app.contentDocument.querySelector("header select")?.selectedOptions[0]
        ?.textContent;
    const top =
      '<div class="viewTitle"><div><small>' +
      esc(app.title) +
      (context ? " / " + esc(context) : "") +
      "</small><h1>" +
      esc(a[page]) +
      "</h1></div>" +
      (page === 2 || page === 5
        ? btn("csv", t("Export CSV", "Exportar CSV"))
        : nextPage(1)) +
      "</div>";
    let html = "";
    if (page === 0) {
      const upcoming = s.events
        .filter((x) => !x.done)
        .sort((a, b) => a.date.localeCompare(b.date));
      html =
        '<div class="numbers">' +
        [
          [data.columns[1], rows.length, 1],
          [a[2], rows.filter((r) => r.focus).length, 2],
          [a[3], s.items.length, 3],
          [a[4], upcoming.length, 4],
        ]
          .map(
            ([label, n, i]) =>
              '<button data-cmd="go" type="button" data-id="' +
              i +
              '"><span>' +
              esc(i === 1 ? t("Total records", "Total de registros") : label) +
              "</span><strong>" +
              n +
              "</strong></button>",
          )
          .join("") +
        "</div>";
      html +=
        '<div class="panes"><div class="card"><h2>' +
        esc(a[2]) +
        "</h2>" +
        table(data, rows.filter((r) => r.focus).slice(0, 5)) +
        nextPage(2) +
        '</div><div class="card"><h2>' +
        t("Coming up", "Próximos pendientes") +
        "</h2>" +
        (upcoming
          .slice(0, 4)
          .map(
            (x) =>
              '<div class="event"><b>' +
              esc(x.title) +
              "</b><p>" +
              esc(x.date) +
              "</p></div>",
          )
          .join("") ||
          empty(t("Your schedule is clear", "Sin pendientes programados"))) +
        nextPage(4) +
        "</div></div>";
    } else if (page === 2 || page === 5) {
      const all = page === 2 ? rows.filter((r) => r.focus) : rows;
      html =
        '<div class="toolbar"><input id="searchView" type="search" aria-label="' +
        t("Search", "Buscar") +
        '" placeholder="' +
        t("Search records", "Buscar registros") +
        '" value="' +
        esc(q) +
        '"><select id="groupFilter" aria-label="' +
        esc(data.columns[2]) +
        '"><option value="">' +
        t("All", "Todos") +
        "</option>" +
        [...new Set(all.map((r) => r.group))]
          .map(
            (g) =>
              "<option " +
              (g === filter ? "selected" : "") +
              ' value="' +
              esc(g) +
              '">' +
              esc(g) +
              "</option>",
          )
          .join("") +
        "</select>" +
        btn("clear", t("Reset", "Limpiar")) +
        '</div><div id="results"></div>';
    } else if (page === 3 || page === 4) {
      const spec =
        page === 3
          ? feature(rows)
          : {
              help: t(
                "Schedule and track follow-ups. Dates are local.",
                "Programa y controla pendientes con fechas locales.",
              ),
              fields: [
                ["title", "Title|Título", "text"],
                ["date", "Date|Fecha", "date"],
                ["note", "Details|Detalles", "note"],
              ],
            };
      const items =
        page === 3
          ? s.items
          : [...s.events].sort((a, b) => a.date.localeCompare(b.date));
      const item = items.find((x) => x.id === editing) || {};
      const blocked = spec.fields.some(
        (f) => f[2] === "select" && !f[3].length,
      );
      const entryLabels = {
        supply: [
          "New quote|Nueva cotización",
          "Expected delivery|Entrega prevista",
        ],
      };
      const editor =
        '<form class="card" id="sectionForm"><h2>' +
        (editing
          ? t("Edit entry", "Editar registro")
          : T(entryLabels[info.id][page - 3])) +
        "</h2><p>" +
        esc(T(spec.help)) +
        "</p>" +
        (blocked
          ? empty(
              t(
                "Add an eligible record in the main section first.",
                "Agrega un registro disponible en la sección principal.",
              ),
            )
          : spec.fields
              .map(([key, label, type, params]) => {
                const value =
                  item[key] ?? (type === "date" ? selectedDay || today() : "");
                if (
                  type === "select" &&
                  value &&
                  !params.some((o) => (Array.isArray(o) ? o[0] : o) === value)
                )
                  params.unshift([value, value]);
                const control =
                  type === "select"
                    ? '<select required name="' +
                      key +
                      '">' +
                      params
                        .map((o) => {
                          let [id, text] = Array.isArray(o) ? o : [o, T(o)];
                          return (
                            '<option value="' +
                            esc(id) +
                            '" ' +
                            (value === id ? "selected" : "") +
                            ">" +
                            esc(text) +
                            "</option>"
                          );
                        })
                        .join("") +
                      "</select>"
                    : '<input name="' +
                      key +
                      '" type="' +
                      (type === "note" ? "text" : type) +
                      '" ' +
                      (type === "note" ? "" : "required") +
                      ' maxlength="180" ' +
                      (type === "number"
                        ? 'min="' +
                          params.min +
                          '" max="' +
                          params.max +
                          '" step="' +
                          params.step +
                          '"'
                        : "") +
                      ' value="' +
                      esc(value) +
                      '">';
                return "<label>" + esc(T(label)) + control + "</label>";
              })
              .join("") +
            '<button type="submit" class="primary">' +
            t("Save", "Guardar") +
            "</button>") +
        (editing ? btn("cancel", t("Cancel", "Cancelar")) : "") +
        '<p class="error" role="alert"></p></form>';
      const visible =
        page === 4
          ? items.filter((x) => !selectedDay || x.date === selectedDay)
          : items;
      html =
        '<div class="panes"><div>' +
        (page === 4 ? calendar(items) : "") +
        '<div class="cards">' +
        (visible
          .map(
            (x) =>
              '<div class="card ' +
              (x.done ? "complete" : "") +
              '"><p>' +
              esc(x.date || "") +
              '</p><b class="specText">' +
              esc(page === 3 ? spec.result(x, items) : x.title) +
              "</b>" +
              (page === 4 ? "<p>" + esc(x.note) + "</p>" : "") +
              '<div class="actions">' +
              (page === 4
                ? btn(
                    "done",
                    x.done
                      ? t("Reopen", "Reabrir")
                      : t("Complete", "Completar"),
                    x.id,
                    true,
                  )
                : "") +
              btn("edit", t("Edit", "Editar"), x.id) +
              btn("delete", t("Delete", "Eliminar"), x.id) +
              "</div></div>",
          )
          .join("") || empty()) +
        "</div></div>" +
        editor +
        "</div>";
    }
    content.innerHTML = '<div class="surface">' + top + html + "</div>";
    if (node("results")) listResults();
    if (node("sectionForm"))
      node("sectionForm").oninput = () =>
        (node("sectionForm").dataset.dirty = "1");
  }
  function calendar(items) {
    const [y, m] = period.split("-").map(Number),
      first = new Date(y, m - 1, 1);
    let cells = Array.from(
      { length: 7 },
      (_, i) =>
        "<span>" +
        new Date(2025, 8, i + 1).toLocaleDateString(lang, {
          weekday: "short",
        }) +
        "</span>",
    ).join("");
    cells += "<span></span>".repeat((first.getDay() + 6) % 7);
    for (let i = 1; i <= new Date(y, m, 0).getDate(); i++) {
      const d = day(new Date(y, m - 1, i)),
        n = items.filter((x) => !x.done && x.date === d).length;
      cells +=
        '<button type="button" data-cmd="day" data-id="' +
        d +
        '" aria-label="' +
        d +
        " · " +
        n +
        '" aria-pressed="' +
        (selectedDay === d) +
        '" class="' +
        (n ? "marked " : "") +
        (d === today() ? "today" : "") +
        '">' +
        i +
        "</button>";
    }
    return (
      '<div class="card calendar"><div class="actions">' +
      btn("month", "‹", -1) +
      "<b>" +
      esc(first.toLocaleDateString(lang, { month: "long", year: "numeric" })) +
      "</b>" +
      btn("month", "›", 1) +
      btn("day", t("All dates", "Todas las fechas")) +
      '</div><div class="days">' +
      cells +
      "</div></div>"
    );
  }
  function filtered() {
    return activeTable().rows.filter(
      (r) =>
        (page === 5 || r.focus) &&
        (!filter || r.group === filter) &&
        Object.values(r)
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    );
  }
  function table(data, rows) {
    if (!rows.length)
      return empty(t("No matching records", "Sin registros coincidentes"));
    return (
      '<div class="listing"><div class="fields">' +
      data.columns.map((c) => "<span>" + esc(c) + "</span>").join("") +
      "</div>" +
      rows
        .map(
          (r) =>
            '<details><summary class="fields">' +
            [r.id, r.name, r.group, data.numerical ? usd(r.amount) : r.amount]
              .map((v) => "<span>" + esc(v) + "</span>")
              .join("") +
            "</summary><p>" +
            esc(r.detail) +
            "</p>" +
            btn(
              "schedule",
              t("Schedule follow-up", "Programar seguimiento"),
              (r.id + " · " + r.name).slice(0, 175),
            ) +
            "</details>",
        )
        .join("") +
      "</div>"
    );
  }
  function listResults() {
    const data = activeTable(),
      list = filtered();
    const grouped = Array.from(new Set(list.map((r) => r.group))).map((g) => [
      g,
      list.filter((r) => r.group === g),
    ]);
    const charts =
      page === 5 && list.length
        ? '<div class="card chart"><h2>' +
          esc(data.columns[2]) +
          " · " +
          list.length +
          "</h2>" +
          grouped
            .map(
              ([g, items]) =>
                '<div><div class="pair"><b>' +
                esc(g) +
                "</b><span>" +
                items.length +
                (data.numerical
                  ? " · " + usd(items.reduce((n, r) => n + r.amount, 0))
                  : "") +
                '</span></div><progress value="' +
                items.length +
                '" max="' +
                list.length +
                '"></progress></div>',
            )
            .join("") +
          "</div>"
        : "";
    node("results").innerHTML =
      charts +
      '<div class="card"><p>' +
      t("Select a row for details", "Selecciona una fila para ver detalles") +
      "</p>" +
      table(data, list) +
      "</div>";
  }
  function submit(e) {
    e.preventDefault();
    const form = e.target,
      s = state(),
      items = page === 3 ? s.items : s.events;
    const record = {
      id: editing || crypto.randomUUID(),
      ...items.find((x) => x.id === editing),
    };
    for (const [k, v] of new FormData(form)) record[k] = v.trim();
    const spec = page === 3 ? feature(activeTable().rows) : {};
    if (
      Object.entries(record).some(([k, v]) => k !== "note" && v === "") ||
      (spec.valid && !spec.valid(record, items))
    ) {
      form.querySelector(".error").textContent = T(
        spec.error ||
          "Check the values and try again.|Revisa los valores e intenta de nuevo.",
      );
      return;
    }
    if (editing) items[items.findIndex((x) => x.id === editing)] = record;
    else items.unshift(record);
    if (page === 4) {
      selectedDay = record.date;
      period = record.date.slice(0, 7);
    }
    put(s);
    editing = null;
    render();
    content.scrollTop = 0;
  }
  function action(b) {
    const { cmd, id } = b.dataset,
      s = state(),
      items = page === 3 ? s.items : s.events;
    if (cmd === "go") return go(+id);
    if (cmd === "schedule") {
      go(4);
      const form = node("sectionForm");
      form.elements.namedItem("title").value = id;
      form.dataset.dirty = "1";
      form.elements.namedItem("date").focus();
      return;
    }
    if (cmd === "csv") {
      const data = activeTable(),
        rows = [
          [...data.columns, t("Details", "Detalles")],
          ...filtered().map((r) => [
            r.id,
            r.name,
            r.group,
            data.numerical ? (r.amount / 100).toFixed(2) : r.amount,
            r.detail,
          ]),
        ];
      const cell = (v) => {
        const text = String(v);
        return (
          '"' +
          (/^\s*[=+@-]/.test(text) ? "'" : "") +
          text.replaceAll('"', '""') +
          '"'
        );
      };
      const a = document.createElement("a");
      a.download = info.id + "-" + today() + ".csv";
      a.href = URL.createObjectURL(
        new Blob(
          ["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")],
          { type: "text/csv" },
        ),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return;
    }
    if (
      cmd !== "cancel" &&
      node("sectionForm")?.dataset.dirty &&
      !confirm(t("Discard unsaved changes?", "¿Descartar cambios sin guardar?"))
    )
      return;
    if (cmd === "clear") {
      filter = "";
      q = "";
    }
    if (cmd === "delete") {
      if (!confirm(t("Delete this entry?", "¿Eliminar el registro?"))) return;
      items.splice(
        items.findIndex((x) => x.id === id),
        1,
      );
      put(s);
      editing = null;
    }
    if (cmd === "done") {
      const x = items.find((x) => x.id === id);
      x.done = !x.done;
      put(s);
    }
    if (cmd === "edit") editing = id;
    if (cmd === "cancel") editing = null;
    if (cmd === "day") {
      selectedDay = id;
      editing = null;
    }
    if (cmd === "month") {
      const [y, m] = period.split("-").map(Number);
      period = day(new Date(y, m - 1 + Number(id), 1)).slice(0, 7);
      selectedDay = "";
      editing = null;
    }
    render();
    if (cmd === "edit" || cmd === "day")
      node("sectionForm").scrollIntoView({ block: "nearest" });
  }
  return {
    refresh,
    reset() {
      page = 1;
      editing = null;
      selectedDay = "";
      refresh();
    },
  };
})();
