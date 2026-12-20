const es = {Edit:"Editar", Delete:"Eliminar", "Delete this record?":"¿Eliminar este registro?",
  Workshop: "Taller",
  Logistics: "Logística",
  Facilities: "Instalaciones",
  Pending: "Pendiente",
  Approved: "Aprobada",
  Declined: "Rechazada",
  Open: "Abierta",
  "In progress": "En curso",
  Closed: "Cerrada",
  High: "Alta",
  Low: "Baja",
  Normal: "Normal",
  "Pending review": "Por revisar",
  "Requested value": "Valor solicitado",
  "Committed spend": "Gasto comprometido",
  "Open tickets": "Órdenes abiertas",
  "Hydraulic seals": "Sellos hidráulicos",
  "Filter cartridges": "Cartuchos de filtro",
  "Ratchet straps": "Correas de sujeción",
  "Copper cable": "Cable de cobre",
  "Bearing kit": "Kit de rodamientos",
  "Replace bearing": "Cambiar rodamiento",
  "Inspect coolant lines": "Revisar líneas de refrigerante",
  "Check shaft alignment": "Verificar alineación del eje",
  "Replace oil filter": "Cambiar filtro de aceite",
  "Filter replaced and tested": "Filtro cambiado y probado",
  "Inspection started": "Inspección iniciada",
  Review: "Revisar",
  "Close order": "Cerrar orden",
  "Start work": "Iniciar trabajo",
  "No orders": "Sin órdenes",
  "No requests found": "No se encontraron solicitudes",
  "New requisition": "Nueva requisición",
  "New work order": "Nueva orden de trabajo",
  "Initial assessment": "Diagnóstico inicial",
  "Resolution note": "Nota de cierre",
  Decision: "Decisión",
  Item: "Artículo",
  Department: "Área",
  Quantity: "Cantidad",
  "Unit price (USD)": "Precio unitario (USD)",
  Task: "Tarea",
  Asset: "Equipo",
  Priority: "Prioridad",
  "Pump 04": "Bomba 04",
  "Truck 17": "Camión 17",
  "Generator 02": "Generador 02",
  OFFLINE: "LOCAL",
  "FIREBASE EMULATOR": "EMULADOR DE FIREBASE",
  "SUPPLY   /   PROCUREMENT": "SUPPLY   /   COMPRAS",
  "SHIFT   /   MAINTENANCE": "SHIFT   /   MANTENIMIENTO",
  "Purchase requests": "Requisiciones",
  "Work orders": "Órdenes de trabajo",
  "+ New request": "+ Nueva solicitud",
  "+ New order": "+ Nueva orden",
  All: "Todos",
  "Search records": "Buscar registros",
  "Filter status": "Filtrar por estado",
  "↻ Refresh": "↻ Actualizar",
  Save: "Guardar",
  Close: "Cerrar",
  Operations: "Operaciones",
  "Record changed. Refresh and retry.":
    "El registro cambió. Actualiza y vuelve a intentar.",
  "Invalid order.": "Orden no válida.",
  "Order changed or closed.": "La orden cambió o está cerrada.",
  "Request already processed or missing.":
    "La solicitud ya se procesó o no existe.",
  "Check database setup and retry.": "Verifica la conexión a la base de datos.",
  "Use a description of 1–80 bytes.": "Usa una descripción de 1 a 80 bytes.",
  "Order changed. Refresh and try again.":
    "La orden cambió. Actualiza e inténtalo de nuevo.",
  "Export CSV": "Exportar CSV",
  Print: "Imprimir",
  Status: "Estado",
  History: "Historial",
  Amount: "Total",
  "Purchase order": "Orden de compra",
};
let lang = "en";
function readLanguage() {
  try {
    return localStorage.getItem("bravo.lang") === "es" ? "es" : "en";
  } catch {
    return "en";
  }
}
const t = (v) => (lang === "es" && Object.hasOwn(es, v) ? es[v] : v);
const $ = (q) => document.querySelector(q);
const usd = (c) =>
  new Intl.NumberFormat(lang === "es" ? "es-EC" : "en-US", {
    style: "currency",
    currency: "USD",
  }).format(c / 100);
const safe = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const states = {
  supply: ["Pending", "Approved", "Declined"],
  shift: ["Open", "In progress", "Closed"],
};
let app,
  rows = [],
  selected,
  sequence = 0;
const offline = location.protocol === "file:";
const sample = {
  supply: [
    ["Hydraulic seals", "Workshop", 8, 2650, "Pending"],
    ["Filter cartridges", "Facilities", 12, 4250, "Approved"],
    ["Ratchet straps", "Logistics", 24, 1825, "Pending"],
    ["Copper cable", "Facilities", 4, 23500, "Declined"],
    ["Bearing kit", "Workshop", 6, 11900, "Approved"],
  ],
  shift: [
    ["Replace bearing", "Motor 08", "High", "Open"],
    ["Inspect coolant lines", "Truck 17", "Normal", "Open"],
    ["Check shaft alignment", "Pump 04", "High", "In progress"],
    ["Replace oil filter", "Generator 02", "Low", "Closed"],
  ],
};
function local(cmd) {
  const key = "operations-v1-" + app;
  const data =
    JSON.parse(localStorage.getItem(key)) ||
    sample[app].map(([title, a, b, c, d], i) =>
      d
        ? {
            id: 5 - i,
            title,
            area: a,
            qty: b,
            cents: c,
            status: d,
            po: d === "Approved" ? 5 - i : null,
            amount: b * c,
          }
        : {
            id: 4 - i,
            title,
            asset: a,
            priority: b,
            status: c,
            history:
              c === "Open"
                ? []
                : [
                    {
                      note:
                        c === "Closed"
                          ? "Filter replaced and tested"
                          : "Inspection started",
                    },
                  ],
          },
    );
  if (cmd) {
    const row = data.find((x) => x.id === cmd.id);
    if (cmd.action === "create")
      data.unshift({ ...cmd, status: states[app][0], id: Math.max(0,...data.map(x=>x.id))+1 });
    else if(["update","delete"].includes(cmd.action)){
   if(!row||row.status!==states[app][0])throw Error("Record changed. Refresh and retry.");
   if(cmd.action==="delete")data.splice(data.indexOf(row),1);
   else Object.assign(row,cmd,{status:states[app][0]})
  }else if (app === "supply" && row?.status === "Pending") {
      row.status = cmd.action;
      if (cmd.action === "Approved") {
        row.po = row.id;
        row.amount = row.qty * row.cents;
      }
    } else if (
      app === "shift" &&
      row?.status === cmd.from &&
      row.status !== "Closed"
    ) {
      row.status = row.status === "Open" ? "In progress" : "Closed";
      (row.history ??= []).push({ note: cmd.title });
    } else throw Error("Record changed. Refresh and retry.");
  }
  localStorage.setItem(key, JSON.stringify(data));
  return data;
}
async function sync(cmd) {
  const ticket = ++sequence;
  const message = $(cmd && $("dialog").open ? "[role=alert]" : "[role=status]");
  message.textContent = "";
  try {
    let data;
    if (offline) data = local(cmd);
    else {
      const res = await fetch(
        "api.php?app=" + app,
        cmd
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(cmd),
            }
          : {},
      );
      if(res.status===401){location.replace('account.php?lang='+lang);return;}
      data = await res.json();
      if (!res.ok) throw Error(data.error);
    }
    if (ticket !== sequence) return;
    rows = data;
    if (cmd) {
      $("dialog").close();
      $("input[type=search]").value = "";
      $("#status").value = "All";
    }
    render();
  } catch (err) {
    if (ticket === sequence) message.textContent = t(err.message);
  }
}
function render() {
  const supply = true;
  const grouped = states[app].map((stage) =>
    rows.filter((r) => r.status === stage),
  );
  const total = (group) => usd(group.reduce((n, r) => n + r.qty * r.cents, 0));
  const metrics = supply
    ? [
        ["Pending review", grouped[0].length],
        ["Requested value", total(grouped[0])],
        ["Committed spend", total(grouped[1])],
      ]
    : [
        ["Open tickets", grouped[0].length],
        ["In progress", grouped[1].length],
        ["Closed", grouped[2].length],
      ];
  $("#metrics").innerHTML = metrics
    .map(
      ([name, v], i) =>
        `<article><small>${t(name)}</small><strong>${v}</strong><div class="bars">${states[app].map((s, j) => `<i style="width:${100 * (grouped[j].length / (rows.length || 1))}%;opacity:${i === j ? 1 : 0.25}"></i>`).join("")}</div></article>`,
    )
    .join("");
  const filter = $("#status").value,
    q = $("input[type=search]").value.toLowerCase().trim();
  const visible = rows.filter(
    (r) =>
      (filter === "All" || r.status === filter) &&
      [r.title, r.area, r.asset, r.priority, r.id, r.po ? "PO-" + r.po : ""]
        .map((v) => t(v))
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
  visibleRows = visible;
  const action = (r, label, kind = "") =>
    `<button data-index="${rows.indexOf(r)}" class="${kind}">${t(label)}</button>`;
  const controls=r=>'<div class="controls">'+["Edit","Delete"].map(x=>'<button class="muted" data-op="'+x+'" data-index="'+rows.indexOf(r)+'">'+t(x)+'</button>').join("")+'</div>';
  const badge = (name, color) => `<em class="c${color}">${safe(t(name))}</em>`;
  const list = $("#records");

    list.innerHTML =
      visible
        .map(
          (r) =>
            `<article class="line"><div><small>REQ-${r.id} · ${safe(t(r.area))}</small><h3>${safe(t(r.title))}</h3></div><div><b>${usd(r.qty * r.cents)}</b><small>${r.qty} × ${usd(r.cents)}</small></div><div>${badge(r.status, states.supply.indexOf(r.status))}</div><div>${r.status === "Pending" ? action(r, "Review")+controls(r) : r.po ? "PO-" + r.po : "—"}</div></article>`,
        )
        .join("") || "<article>" + t("No requests found") + "</article>";

}
let editing=null;
function openForm(row,update=null) {
 editing=update;
  selected = row;
  const supply = true;
  $("h2").textContent = t(
    row ? row.title : supply ? "New requisition" : "New work order",
  );
  const options = (name, label, items) =>
    `<label>${t(label)}<select name="${name}">${items.map((x) => `<option value="${x}">${t(x)}</option>`).join("")}</select></label>`;
  const title = (label) =>
    `<label>${t(label)}<input name="title" required maxlength="80" pattern=".*\\S.*"></label>`;
  $("#fields").innerHTML = row
    ? supply
      ? `<p>${row.qty} × ${usd(row.cents)} · ${usd(row.qty * row.cents)}</p>` +
        options("action", "Decision", ["Approved", "Declined"])
      : title(row.status === "Open" ? "Initial assessment" : "Resolution note")
    : supply
      ? title("Item") +
        options("area", "Department", ["Workshop", "Logistics", "Facilities"]) +
        "<label>" +
        t("Quantity") +
        '<input name="qty" required type="number" min="1" max="1000" value="1"></label><label>' +
        t("Unit price (USD)") +
        '<input name="price" required type="number" min=".01" max="100000" step=".01"></label>'
      : title("Task") +
        options("asset", "Asset", [
          "Pump 04",
          "Truck 17",
          "Motor 08",
          "Generator 02",
        ]) +
        options("priority", "Priority", ["Normal", "High", "Low"]);
  $("[role=alert]").textContent = "";
  if(editing){
 $("h2").textContent=t("Edit");
 for(const field of document.querySelectorAll("#fields [name]"))field.value=field.name==="price"?editing.cents/100:editing[field.name]
 }
 $("dialog").showModal();
}
$("form").onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  if (data.qty) {
    data.qty = Number(data.qty);
    data.cents = Math.round(Number(data.price) * 100);
    delete data.price;
  }
  $("#save").disabled = true;
  try {
    await sync(
      selected
        ? { action: "advance", id: selected.id, from: selected.status, ...data }
        : editing?{action:"update",id:editing.id,from:editing.status,...data}:{ action: "create", ...data },
    );
  } finally {
    $("#save").disabled = false;
  }
};
$("#records").onclick = (e) => {
  if (e.target.dataset.index !== undefined)
    {
 const row=rows[e.target.dataset.index];
 if(e.target.dataset.op==="Delete"){if(confirm(t("Delete this record?")))sync({action:"delete",id:row.id,from:row.status})}
 else if(e.target.dataset.op==="Edit")openForm(null,row)
 else openForm(row)
 }
};
$("#new").onclick = () => openForm(null);
$("dialog button").onclick = () => $("dialog").close();
$("#refresh").onclick = () => sync();
$("input[type=search]").oninput = render;
$("#status").onchange = render;
let visibleRows = [];
function localize() {
  const supply = true;
  lang = readLanguage();
  const accountLink=document.querySelector("#account-link"); if(accountLink){accountLink.hidden=offline;accountLink.href="account.php?lang="+lang;accountLink.textContent=lang==="es"?"Mi cuenta":"My account";}
  document.documentElement.lang = lang;
  document
    .querySelectorAll(".langs button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.lang === lang)));
  const status = $("#status").value || "All";
  $("#mode").textContent = offline
    ? "OFFLINE"
    : supply
      ? "MYSQL API"
      : "FIREBASE EMULATOR";
  $("#overline").textContent = supply
    ? "SUPPLY   /   PROCUREMENT"
    : "SHIFT   /   MAINTENANCE";
  $("h1").textContent = supply ? "Purchase requests" : "Work orders";
  $("#new").textContent = supply ? "+ New request" : "+ New order";
  $("#status").innerHTML = ["All", ...states[app]]
    .map((x) => `<option value="${x}">${t(x)}</option>`)
    .join("");

  for (const q of ["#mode", "#overline", "h1", "#new"])
    $(q).textContent = t($(q).textContent);
  document.querySelector("nav a").textContent=lang==="es"?"Portafolio ↗":"Portfolio ↗";
  document.title = (supply ? "Supply" : "Shift") + " · " + $("h1").textContent;
  $("#status").value = status;
  $("#status").setAttribute("aria-label", t("Filter status"));
  const search = $("input[type=search]");
  search.placeholder = t("Search records");
  search.setAttribute("aria-label", search.placeholder);
  $(".brand").textContent = "◫  Supply";
  $("#refresh").textContent = t("↻ Refresh");
  $("#save").textContent = t("Save");
  $("dialog button").setAttribute("aria-label", t("Close"));
  $("footer").textContent =
    lang === "es"
      ? "Datos de ejemplo"
      : "Sample records";
  $("#export").textContent = t("Export CSV");
  $("#print").textContent = t("Print");
  $("[role=status]").textContent = "";
}
document.querySelectorAll(".langs button").forEach(
  (b) =>
    (b.onclick = () => {
      try {
        localStorage.setItem("bravo.lang", b.lang);
      } catch {}
      localize();
      render();
    }),
);
window.addEventListener("pageshow", () => {
  localize();
  render();
});
$("#print").onclick = () => window.print();
$("#export").onclick = () => {
  const supply = true;
  const headers = supply
    ? [
        "ID",
        "Item",
        "Department",
        "Quantity",
        "Unit price (USD)",
        "Amount",
        "Status",
        "Purchase order",
      ]
    : ["ID", "Task", "Asset", "Priority", "Status", "History"];
  const data = visibleRows.map((r) =>
    supply
      ? [
          r.id,
          t(r.title),
          t(r.area),
          r.qty,
          r.cents / 100,
          (r.qty * r.cents) / 100,
          t(r.status),
          r.po || "",
        ]
      : [
          r.id,
          t(r.title),
          t(r.asset),
          t(r.priority),
          t(r.status),
          (r.history || []).map((h) => t(h.note)).join(" / "),
        ],
  );
  const cell = (v) => {
    let x = String(v);
    if (/^\s*[+=@-]/.test(x)) x = "'" + x;
    return '"' + x.replaceAll('"', '""') + '"';
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        "\ufeff" +
          [headers.map(t), ...data]
            .map((row) => row.map(cell).join(","))
            .join("\r\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  a.download = app + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
function route() {
  $("dialog").close();
  app = "supply";
  document.body.className = app;
  const supply = true;
  localize();
  $("input[type=search]").value = "";
  rows = [];
  render();
  sync();
}

route();
