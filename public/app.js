const $ = (q) => document.querySelector(q);
const usd = (c) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    c / 100,
  );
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
      data.unshift({ ...cmd, status: states[app][0], id: data.length + 1 });
    else if (app === "supply" && row?.status === "Pending") {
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
    if (ticket === sequence) message.textContent = err.message;
  }
}
function render() {
  const supply = app === "supply";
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
        `<article><small>${name}</small><strong>${v}</strong><div class="bars">${states[app].map((s, j) => `<i style="width:${100 * (grouped[j].length / (rows.length || 1))}%;opacity:${i === j ? 1 : 0.25}"></i>`).join("")}</div></article>`,
    )
    .join("");
  const filter = $("#status").value,
    q = $("input[type=search]").value.toLowerCase().trim();
  const visible = rows.filter(
    (r) =>
      (filter === "All" || r.status === filter) &&
      [r.title, r.area, r.asset, r.priority, r.id, r.po ? "PO-" + r.po : ""]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
  const action = (r, label, kind = "") =>
    `<button data-index="${rows.indexOf(r)}" class="${kind}">${label}</button>`;
  const badge = (name, color) => `<em class="c${color}">${safe(name)}</em>`;
  const list = $("#records");
  if (supply) {
    list.innerHTML =
      visible
        .map(
          (r) =>
            `<article class="line"><div><small>REQ-${r.id} · ${safe(r.area)}</small><h3>${safe(r.title)}</h3></div><div><b>${usd(r.qty * r.cents)}</b><small>${r.qty} × ${usd(r.cents)}</small></div><div>${badge(r.status, states.supply.indexOf(r.status))}</div><div>${r.status === "Pending" ? action(r, "Review") : r.po ? "PO-" + r.po : "—"}</div></article>`,
        )
        .join("") || "<article>No requests found</article>";
  } else {
    list.innerHTML = states.shift
      .map((stage, i) => {
        const cards = visible.filter((r) => r.status === stage);
        return `<div class="lane"><h3>${stage} · ${cards.length}</h3>${cards.map((r) => `<article>${badge(r.priority, ["High", "Low", "Normal"].indexOf(r.priority))}<small>${safe(r.asset)}</small><h3>${safe(r.title)}</h3>${(r.history || []).map((h) => "<p>" + safe(h.note) + "</p>").join("")}${i < 2 ? action(r, i ? "Close order" : "Start work", "muted") : ""}</article>`).join("") || "<p>No orders</p>"}</div>`;
      })
      .join("");
  }
}
function openForm(row) {
  selected = row;
  const supply = app === "supply";
  $("h2").textContent = row
    ? row.title
    : supply
      ? "New requisition"
      : "New work order";
  const options = (name, label, items) =>
    `<label>${label}<select name="${name}">${items.map((x) => "<option>" + x + "</option>").join("")}</select></label>`;
  const title = (label) =>
    `<label>${label}<input name="title" required maxlength="80" pattern=".*\\S.*"></label>`;
  $("#fields").innerHTML = row
    ? supply
      ? `<p>${row.qty} × ${usd(row.cents)} · ${usd(row.qty * row.cents)}</p>` +
        options("action", "Decision", ["Approved", "Declined"])
      : title(row.status === "Open" ? "Initial assessment" : "Resolution note")
    : supply
      ? title("Item") +
        options("area", "Department", ["Workshop", "Logistics", "Facilities"]) +
        '<label>Quantity<input name="qty" required type="number" min="1" max="1000" value="1"></label><label>Unit price (USD)<input name="price" required type="number" min=".01" max="100000" step=".01"></label>'
      : title("Task") +
        options("asset", "Asset", [
          "Pump 04",
          "Truck 17",
          "Motor 08",
          "Generator 02",
        ]) +
        options("priority", "Priority", ["Normal", "High", "Low"]);
  $("[role=alert]").textContent = "";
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
        : { action: "create", ...data },
    );
  } finally {
    $("#save").disabled = false;
  }
};
$("#records").onclick = (e) => {
  if (e.target.dataset.index !== undefined)
    openForm(rows[e.target.dataset.index]);
};
$("#new").onclick = () => openForm(null);
$("dialog button").onclick = () => $("dialog").close();
$("#refresh").onclick = () => sync();
$("input[type=search]").oninput = render;
$("#status").onchange = render;
function route() {
  $("dialog").close();
  app = "supply";
  document.body.className = app;
  const supply = app === "supply";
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
    .map((x) => "<option>" + x + "</option>")
    .join("");
  $("input[type=search]").value = "";
  rows = [];
  render();
  sync();
}

route();
