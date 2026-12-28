const state = {
  pgProfile: {},
  whatsappConfig: {},
  rooms: [],
  members: [],
  reminderLogs: [],
  ui: {
    activeTab: "dashboard",
    roomFilter: "all",
    roomFloor: "all",
    roomCapacity: "all",
    roomSearch: "",
    rentFilter: "all",
    memberFloor: "all",
    memberSearch: "",
    inspectedRoomNumber: null,
    selectedUnpaidIds: new Set(),
    queueList: [],
    queueIndex: 0
  }
};

// Theme Initialization
function initTheme() {
  const saved = localStorage.getItem("stayos-theme") || "dark";
  applyTheme(saved);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("stayos-theme", theme);
  document.getElementById("themeIconSun")?.classList.toggle("hidden", theme === "light");
  document.getElementById("themeIconMoon")?.classList.toggle("hidden", theme === "dark");
}

function formatINR(num) {
  return "₹" + Number(num || 0).toLocaleString("en-IN");
}

function getInitials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showToast(msg) {
  const container = document.getElementById("toastContainer");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function api(url, options = {}) {
  const resp = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || "Request failed");
  }
  return data;
}

function buildWhatsAppMessage(member, customTemplate) {
  const tpl = customTemplate ?? state.whatsappConfig.template ?? "";
  const p = state.pgProfile || {};
  return tpl
    .replaceAll("{name}", member.name || "Resident")
    .replaceAll("{room}", member.roomNumber || "-")
    .replaceAll("{bed}", String(member.bedNumber || "1"))
    .replaceAll("{amount}", Number(member.rentAmount || 0).toLocaleString("en-IN"))
    .replaceAll("{pgName}", p.name || "Our PG")
    .replaceAll("{month}", p.billingMonth || "")
    .replaceAll("{upiId}", p.upiId || "Ask at reception");
}

function buildWaUrl(phone, text) {
  let digits = String(phone || "").replace(/[^\d]/g, "");
  if (digits.length === 10) {
    digits = (state.whatsappConfig.defaultCountryCode || "91") + digits;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

async function loadState() {
  const data = await api("/api/state");
  state.pgProfile = data.pgProfile || {};
  state.whatsappConfig = data.whatsappConfig || {};
  state.rooms = data.rooms || [];
  state.members = data.members || [];
  state.reminderLogs = data.reminderLogs || [];

  const unpaidIds = state.members.filter((m) => m.rentStatus !== "paid").map((m) => m.id);
  state.ui.selectedUnpaidIds = new Set(unpaidIds);

  renderAll();
}

function getRoomMap() {
  const map = new Map();
  for (const r of state.rooms) {
    map.set(r.number, { ...r, occupants: [] });
  }
  for (const m of state.members) {
    const entry = map.get(m.roomNumber);
    if (entry) entry.occupants.push(m);
  }
  for (const entry of map.values()) {
    entry.occupants.sort((a, b) => (a.bedNumber || 0) - (b.bedNumber || 0));
  }
  return map;
}

function populateDynamicFloorFilters() {
  const floors = [...new Set(state.rooms.map((r) => Number(r.floor)))].sort((a, b) => a - b);
  for (const selectId of ["roomFloorSelect", "memberFloorFilter"]) {
    const sel = document.getElementById(selectId);
    const prev = sel.value || "all";
    sel.innerHTML =
      `<option value="all">All Floors</option>` +
      floors.map((f) => `<option value="${f}">Floor ${f}</option>`).join("");
    if ([...sel.options].some((o) => o.value === prev)) {
      sel.value = prev;
    }
  }
}

function renderAll() {
  populateDynamicFloorFilters();
  renderSidebarAndHeader();
  renderKpisAndRings();
  renderDashboard();
  renderRoomsTab();
  renderMembersTab();
  renderWhatsAppTab();
  renderSettingsTab();
  if (state.ui.inspectedRoomNumber) {
    renderRoomDrawer(state.ui.inspectedRoomNumber);
  }
}

function renderSidebarAndHeader() {
  document.getElementById("sidebarPgName").textContent = state.pgProfile.name || "StayOS CRM";
  document.getElementById("sidebarMonth").textContent = state.pgProfile.billingMonth || "-";
  document.getElementById("navRoomsPill").textContent = state.rooms.length;
  document.getElementById("navMembersPill").textContent = state.members.length;

  const paidCount = state.members.filter((m) => m.rentStatus === "paid").length;
  const unpaidCount = state.members.length - paidCount;
  const paidPct = state.members.length > 0 ? Math.round((paidCount / state.members.length) * 100) : 0;

  document.getElementById("navUnpaidPill").textContent = unpaidCount;
  document.getElementById("sidebarCollectionPct").textContent = `${paidPct}%`;
  document.getElementById("sidebarCollectionFill").style.width = `${paidPct}%`;
  document.getElementById("sidebarCollectionFoot").textContent = `${paidCount} paid • ${unpaidCount} pending`;
}

function renderKpisAndRings() {
  const totalBeds = state.rooms.reduce((sum, r) => sum + Number(r.capacity || 0), 0);
  const totalMembers = state.members.length;
  const occPct = totalBeds > 0 ? Math.round((totalMembers / totalBeds) * 100) : 0;
  const vacPct = Math.max(0, 100 - occPct);

  const paidMembers = state.members.filter((m) => m.rentStatus === "paid");
  const unpaidMembers = state.members.filter((m) => m.rentStatus !== "paid");
  const paidAmt = paidMembers.reduce((s, m) => s + Number(m.rentAmount || 0), 0);
  const unpaidAmt = unpaidMembers.reduce((s, m) => s + Number(m.rentAmount || 0), 0);
  const totalExpectedAmt = paidAmt + unpaidAmt;
  const collectionPct = totalExpectedAmt > 0 ? Math.round((paidAmt / totalExpectedAmt) * 100) : 0;
  const unpaidPct = Math.max(0, 100 - collectionPct);

  const roomMap = getRoomMap();
  let emptyRooms = 0;
  let partialRooms = 0;
  let vacantBeds = 0;
  for (const r of roomMap.values()) {
    const free = Math.max(0, r.capacity - r.occupants.length);
    vacantBeds += free;
    if (r.occupants.length === 0) emptyRooms++;
    else if (free > 0) partialRooms++;
  }

  document.getElementById("kpiTotalMembers").textContent = `${totalMembers}`;
  document.getElementById("kpiCapacitySub").textContent =
    `Out of ${totalBeds} beds across ${state.rooms.length} rooms (${occPct}%)`;
  document.getElementById("kpiOccBar").style.width = `${occPct}%`;

  document.getElementById("kpiPaidCount").textContent = `${paidMembers.length}`;
  document.getElementById("kpiPaidAmount").textContent = `${formatINR(paidAmt)} collected`;
  document.getElementById("kpiPaidBar").style.width = `${collectionPct}%`;

  document.getElementById("kpiUnpaidCount").textContent = `${unpaidMembers.length}`;
  document.getElementById("kpiUnpaidAmount").textContent = `${formatINR(unpaidAmt)} pending dues`;
  document.getElementById("kpiUnpaidBar").style.width = `${unpaidPct}%`;

  document.getElementById("kpiVacantBeds").textContent = `${vacantBeds} Beds`;
  document.getElementById("kpiVacantRoomsSub").textContent =
    `${emptyRooms} empty rooms • ${partialRooms} partial rooms`;
  document.getElementById("kpiVacancyBar").style.width = `${vacPct}%`;

  // Radial SVG Donuts (circumference = 2 * PI * 48 ≈ 301.6)
  const circumference = 301.6;
  const rentArcLen = (collectionPct / 100) * circumference;
  const occArcLen = (occPct / 100) * circumference;

  document.getElementById("rentDonutArc").setAttribute("stroke-dasharray", `${rentArcLen} ${circumference}`);
  document.getElementById("rentDonutPct").textContent = `${collectionPct}%`;
  document.getElementById("ringPaidLabel").textContent = formatINR(paidAmt);
  document.getElementById("ringDueLabel").textContent = formatINR(unpaidAmt);

  document.getElementById("occDonutArc").setAttribute("stroke-dasharray", `${occArcLen} ${circumference}`);
  document.getElementById("occDonutPct").textContent = `${occPct}%`;
  document.getElementById("ringOccBeds").textContent = `${totalMembers} beds`;
  document.getElementById("ringFreeBeds").textContent = `${vacantBeds} beds`;
}

function renderDashboard() {
  const roomMap = getRoomMap();
  const roomsArr = [...roomMap.values()];

  // Occupancy buckets
  const countBuckets = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const r of roomsArr) {
    const c = r.occupants.length;
    countBuckets[c] = (countBuckets[c] || 0) + 1;
  }

  const boxes = [
    { label: "Free (0)", val: countBuckets[0] || 0 },
    { label: "2-Member", val: countBuckets[2] || 0 },
    { label: "3-Member", val: countBuckets[3] || 0 },
    { label: "4-Member", val: countBuckets[4] || 0 }
  ];
  if (countBuckets[1] > 0) {
    boxes.splice(1, 0, { label: "1-Member", val: countBuckets[1] });
  }
  document.getElementById("occupancyDistribution").innerHTML = boxes
    .map(
      (b) => `
      <div class="dist-box">
        <strong>${b.val}</strong>
        <span>${escapeHtml(b.label)}</span>
      </div>`
    )
    .join("");

  // Interactive 30-Room Architectural Building Matrix (Top floor down!)
  const floorsDesc = [...new Set(roomsArr.map((r) => Number(r.floor)))].sort((a, b) => b - a);
  const matrixEl = document.getElementById("buildingMatrix");
  matrixEl.innerHTML = floorsDesc
    .map((fl) => {
      const fRooms = roomsArr
        .filter((r) => Number(r.floor) === fl)
        .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
      const fBeds = fRooms.reduce((s, r) => s + r.capacity, 0);
      const fOcc = fRooms.reduce((s, r) => s + r.occupants.length, 0);
      const fFree = Math.max(0, fBeds - fOcc);

      const tilesHtml = fRooms
        .map((r) => {
          const isEmpty = r.occupants.length === 0;
          const pips = [];
          for (let i = 0; i < r.capacity; i++) {
            const occ = r.occupants[i];
            if (occ) {
              pips.push(`<i class="bed-pip ${occ.rentStatus === "paid" ? "paid" : "unpaid"}"></i>`);
            } else {
              pips.push(`<i class="bed-pip free"></i>`);
            }
          }
          return `
            <div class="matrix-room-tile ${isEmpty ? "tile-empty" : ""}" data-inspect-room="${escapeHtml(r.number)}" title="Room ${escapeHtml(r.number)} • ${r.occupants.length}/${r.capacity} occupied">
              <span class="matrix-room-num">${escapeHtml(r.number)}</span>
              <div class="matrix-pips">${pips.join("")}</div>
              <span class="matrix-room-cap">${r.occupants.length}/${r.capacity}</span>
            </div>
          `;
        })
        .join("");

      return `
        <div class="building-floor-band">
          <div class="floor-band-header">
            <span>FLOOR 0${fl}</span>
            <span class="mono">${fOcc}/${fBeds} Occupied • ${fFree} Vacant</span>
          </div>
          <div class="floor-rooms-strip">${tilesHtml}</div>
        </div>
      `;
    })
    .join("");

  // Pending Rent Action Queue
  const unpaid = state.members.filter((m) => m.rentStatus !== "paid");
  const unpaidEl = document.getElementById("dashboardUnpaidList");
  if (unpaid.length === 0) {
    unpaidEl.innerHTML = `<p class="muted-small">All residents have settled rent for this billing cycle.</p>`;
  } else {
    unpaidEl.innerHTML = unpaid
      .map(
        (m) => `
        <div class="compact-item">
          <div class="resident-row-left">
            <div class="avatar-circle">${escapeHtml(getInitials(m.name))}</div>
            <div>
              <div class="compact-item-title">
                <span>${escapeHtml(m.name)}</span>
                <span class="badge badge-unpaid mono">Rm ${escapeHtml(m.roomNumber)}</span>
              </div>
              <div class="compact-item-sub mono">${formatINR(m.rentAmount)} • +${escapeHtml(m.phone)}</div>
            </div>
          </div>
          <div class="btn-row">
            <button class="btn btn-sm btn-whatsapp" data-wa-single="${escapeHtml(m.id)}">Remind</button>
            <button class="btn btn-sm btn-glass" data-toggle-pay="${escapeHtml(m.id)}">Mark Paid</button>
          </div>
        </div>`
      )
      .join("");
  }

  // Vacant Rooms Quick Admission Grid
  const vacantRooms = roomsArr.filter((r) => r.occupants.length < r.capacity);
  const vacantGridEl = document.getElementById("dashboardVacantGrid");
  if (vacantRooms.length === 0) {
    vacantGridEl.innerHTML = `<p class="muted-small">100% full occupancy across all rooms.</p>`;
  } else {
    vacantGridEl.innerHTML = vacantRooms
      .map((r) => {
        const free = r.capacity - r.occupants.length;
        const isEmpty = r.occupants.length === 0;
        return `
          <div class="vacant-mini-card" data-assign-room="${escapeHtml(r.number)}">
            <div class="vacant-mini-top">
              <span class="mono">Room ${escapeHtml(r.number)}</span>
              <span class="badge ${isEmpty ? "badge-empty" : "badge-partial"}">
                ${isEmpty ? `Free (${r.capacity})` : `${free} free`}
              </span>
            </div>
            <div class="muted-small">Floor ${r.floor} • ${r.capacity}-Sharing • ${escapeHtml(r.type)}</div>
            <div class="muted-small mono">${formatINR(r.rentPerBed)} / bed</div>
          </div>
        `;
      })
      .join("");
  }
}

// Slide-Over Room Inspector Drawer
function openRoomDrawer(roomNumber) {
  state.ui.inspectedRoomNumber = roomNumber;
  renderRoomDrawer(roomNumber);
  document.getElementById("roomDrawerBackdrop").classList.remove("hidden");
}

function renderRoomDrawer(roomNumber) {
  const roomMap = getRoomMap();
  const r = roomMap.get(roomNumber);
  if (!r) return;

  const occ = r.occupants.length;
  const free = Math.max(0, r.capacity - occ);

  document.getElementById("drawerRoomMeta").textContent =
    `FLOOR ${r.floor} • ${r.capacity}-SHARING • ${r.type.toUpperCase()}`;
  document.getElementById("drawerRoomTitle").textContent = `Room ${r.number}`;
  document.getElementById("drawerEditRoomBtn").dataset.editRoom = r.id;

  document.getElementById("drawerRoomStats").innerHTML = `
    <div class="dist-box"><strong>${occ}/${r.capacity}</strong><span>Occupied</span></div>
    <div class="dist-box"><strong>${free}</strong><span>Vacant Beds</span></div>
    <div class="dist-box"><strong>${formatINR(r.rentPerBed)}</strong><span>Per Bed</span></div>
  `;

  const slots = [];
  const usedIds = new Set();
  for (let b = 1; b <= r.capacity; b++) {
    let m = r.occupants.find((item) => Number(item.bedNumber) === b && !usedIds.has(item.id));
    if (!m) m = r.occupants.find((item) => !usedIds.has(item.id));
    if (m) {
      usedIds.add(m.id);
      const isPaid = m.rentStatus === "paid";
      slots.push(`
        <div class="bed-slot occupied">
          <div class="bed-member-info">
            <div class="bed-avatar-sm">${escapeHtml(getInitials(m.name))}</div>
            <div class="bed-member-text">
              <span class="bed-member-name">Bed ${b} • ${escapeHtml(m.name)}</span>
              <span class="muted-small mono">${formatINR(m.rentAmount)} • +${escapeHtml(m.phone)}</span>
            </div>
          </div>
          <div class="bed-actions">
            <button class="mini-pill-btn ${isPaid ? "is-paid" : "is-unpaid"}" data-toggle-pay="${escapeHtml(m.id)}">
              ${isPaid ? "Paid" : "Unpaid"}
            </button>
            ${!isPaid ? `<button class="mini-pill-btn wa-mini" data-wa-single="${escapeHtml(m.id)}">WA</button>` : ""}
            <button class="mini-pill-btn" data-edit-member="${escapeHtml(m.id)}">Edit</button>
          </div>
        </div>
      `);
    } else {
      slots.push(`
        <div class="bed-slot vacant" data-assign-room="${escapeHtml(r.number)}" data-assign-bed="${b}">
          <span>+ Bed ${b} Available — Assign Resident</span>
          <span>Onboard →</span>
        </div>
      `);
    }
  }
  document.getElementById("drawerBedsList").innerHTML = slots.join("");
}

function renderRoomsTab() {
  const roomMap = getRoomMap();
  const roomsArr = [...roomMap.values()];

  const emptyC = roomsArr.filter((r) => r.occupants.length === 0).length;
  const partialC = roomsArr.filter((r) => r.occupants.length > 0 && r.occupants.length < r.capacity).length;
  const fullC = roomsArr.filter((r) => r.occupants.length >= r.capacity).length;
  const vacantC = emptyC + partialC;

  const filterLabels = {
    all: `All Rooms (${roomsArr.length})`,
    vacant: `Vacant Beds (${vacantC})`,
    empty: `Free Rooms (${emptyC})`,
    partial: `Partial (${partialC})`,
    full: `Full (${fullC})`
  };
  document.querySelectorAll("#roomStatusFilters .chip").forEach((btn) => {
    const key = btn.dataset.roomFilter;
    if (filterLabels[key]) btn.textContent = filterLabels[key];
    btn.classList.toggle("active", state.ui.roomFilter === key);
  });

  const q = state.ui.roomSearch.toLowerCase();
  const filtered = roomsArr.filter((r) => {
    const occ = r.occupants.length;
    if (state.ui.roomFilter === "vacant" && occ >= r.capacity) return false;
    if (state.ui.roomFilter === "empty" && occ !== 0) return false;
    if (state.ui.roomFilter === "partial" && (occ === 0 || occ >= r.capacity)) return false;
    if (state.ui.roomFilter === "full" && occ < r.capacity) return false;

    if (state.ui.roomFloor !== "all" && String(r.floor) !== state.ui.roomFloor) return false;
    if (state.ui.roomCapacity === "3" && r.capacity !== 3) return false;
    if (state.ui.roomCapacity === "4" && r.capacity !== 4) return false;
    if (state.ui.roomCapacity === "other" && (r.capacity === 3 || r.capacity === 4)) return false;

    if (q) {
      const matchRoom = r.number.toLowerCase().includes(q) || r.type.toLowerCase().includes(q);
      const matchMember = r.occupants.some((m) => m.name.toLowerCase().includes(q) || m.phone.includes(q));
      if (!matchRoom && !matchMember) return false;
    }
    return true;
  });

  const gridEl = document.getElementById("roomsGrid");
  if (filtered.length === 0) {
    gridEl.innerHTML = `<div class="card"><p class="muted-small">No rooms match the active filters.</p></div>`;
    return;
  }

  gridEl.innerHTML = filtered
    .map((r) => {
      const occ = r.occupants.length;
      const free = Math.max(0, r.capacity - occ);
      const statusClass = occ === 0 ? "status-empty" : free > 0 ? "status-partial" : "status-full";
      const badgeClass = occ === 0 ? "badge-empty" : free > 0 ? "badge-partial" : "badge-full";
      const badgeText =
        occ === 0 ? `Free (0/${r.capacity})` : free > 0 ? `${free} Open (${occ}/${r.capacity})` : `Full (${occ}/${r.capacity})`;

      const slotsHtml = [];
      const usedMemberIds = new Set();

      for (let b = 1; b <= r.capacity; b++) {
        let member = r.occupants.find((m) => Number(m.bedNumber) === b && !usedMemberIds.has(m.id));
        if (!member) member = r.occupants.find((m) => !usedMemberIds.has(m.id));
        if (member) {
          usedMemberIds.add(member.id);
          const isPaid = member.rentStatus === "paid";
          slotsHtml.push(`
            <div class="bed-slot occupied">
              <div class="bed-member-info">
                <div class="bed-avatar-sm">${escapeHtml(getInitials(member.name))}</div>
                <div class="bed-member-text">
                  <span class="bed-member-name">B${b} • ${escapeHtml(member.name)}</span>
                  <span class="muted-small mono">${formatINR(member.rentAmount)} • +${escapeHtml(member.phone)}</span>
                </div>
              </div>
              <div class="bed-actions">
                <button class="mini-pill-btn ${isPaid ? "is-paid" : "is-unpaid"}" title="Toggle Payment" data-toggle-pay="${escapeHtml(member.id)}">
                  ${isPaid ? "Paid" : "Due"}
                </button>
                ${
                  !isPaid
                    ? `<button class="mini-pill-btn wa-mini" title="Send WhatsApp Reminder" data-wa-single="${escapeHtml(member.id)}">WA</button>`
                    : ""
                }
                <button class="mini-pill-btn" title="Edit Resident" data-edit-member="${escapeHtml(member.id)}">Edit</button>
              </div>
            </div>
          `);
        } else {
          slotsHtml.push(`
            <div class="bed-slot vacant" data-assign-room="${escapeHtml(r.number)}" data-assign-bed="${b}">
              <span>+ Bed ${b} Vacant — Assign Resident</span>
              <span>+ Add</span>
            </div>
          `);
        }
      }

      return `
        <div class="room-card ${statusClass}">
          <div class="room-card-header">
            <div>
              <div class="room-title">
                <span class="mono">Room ${escapeHtml(r.number)}</span>
                <span class="room-type-tag">${escapeHtml(r.type)}</span>
              </div>
              <div class="room-meta">Floor ${r.floor} • ${r.capacity}-Sharing • <span class="mono">${formatINR(r.rentPerBed)}</span>/bed</div>
            </div>
            <div class="btn-row">
              <span class="badge ${badgeClass} mono">${badgeText}</span>
              <button class="mini-pill-btn" title="Configure Room" data-edit-room="${escapeHtml(r.id)}">Config</button>
            </div>
          </div>
          <div class="beds-stack">${slotsHtml.join("")}</div>
        </div>
      `;
    })
    .join("");
}

function renderMembersTab() {
  const paidC = state.members.filter((m) => m.rentStatus === "paid").length;
  const unpaidC = state.members.length - paidC;

  const labels = {
    all: `All Residents (${state.members.length})`,
    paid: `Paid (${paidC})`,
    unpaid: `Yet to Pay (${unpaidC})`
  };
  document.querySelectorAll("#memberRentFilters .chip").forEach((btn) => {
    const key = btn.dataset.rentFilter;
    if (labels[key]) btn.textContent = labels[key];
    btn.classList.toggle("active", state.ui.rentFilter === key);
  });

  const roomByNum = new Map(state.rooms.map((r) => [r.number, r]));
  const q = state.ui.memberSearch.toLowerCase();

  const filtered = state.members
    .filter((m) => {
      if (state.ui.rentFilter === "paid" && m.rentStatus !== "paid") return false;
      if (state.ui.rentFilter === "unpaid" && m.rentStatus === "paid") return false;
      if (state.ui.memberFloor !== "all") {
        const rm = roomByNum.get(m.roomNumber);
        if (!rm || String(rm.floor) !== state.ui.memberFloor) return false;
      }
      if (q) {
        const hay = `${m.name} ${m.phone} ${m.roomNumber} ${m.occupation || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true }) || a.bedNumber - b.bedNumber);

  const tbody = document.getElementById("membersTableBody");
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted-small">No residents match your active filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((m) => {
      const isPaid = m.rentStatus === "paid";
      const rm = roomByNum.get(m.roomNumber);
      const reminderInfo = m.lastRemindedAt
        ? `${m.reminderCount || 1}x • ${new Date(m.lastRemindedAt).toLocaleDateString()}`
        : "—";

      return `
        <tr>
          <td>
            <div class="resident-row-left">
              <div class="avatar-circle">${escapeHtml(getInitials(m.name))}</div>
              <div>
                <strong>${escapeHtml(m.name)}</strong>
                <div class="muted-small">${escapeHtml(m.occupation || "Resident")}</div>
              </div>
            </div>
          </td>
          <td>
            <strong class="mono">Room ${escapeHtml(m.roomNumber)}</strong> <span class="muted-small mono">• Bed ${m.bedNumber || 1}</span>
            <div class="muted-small">${rm ? `Floor ${rm.floor} • ${rm.capacity}-Sharing` : ""}</div>
          </td>
          <td class="mono">+${escapeHtml(m.phone)}</td>
          <td class="mono"><strong>${formatINR(m.rentAmount)}</strong></td>
          <td>
            ${
              isPaid
                ? `<span class="badge badge-paid">Paid</span><div class="muted-small mono">${escapeHtml(m.paidDate || "")} • ${escapeHtml(m.paymentMethod || "UPI")}</div>`
                : `<span class="badge badge-unpaid">Yet to Pay</span>`
            }
          </td>
          <td class="muted-small mono">${escapeHtml(reminderInfo)}</td>
          <td class="text-right">
            <div class="btn-row" style="justify-content:flex-end">
              <button class="btn btn-sm ${isPaid ? "btn-glass" : "btn-primary"}" data-toggle-pay="${escapeHtml(m.id)}">
                ${isPaid ? "Undo Paid" : "Mark Paid"}
              </button>
              ${
                !isPaid
                  ? `<button class="btn btn-sm btn-whatsapp" data-wa-single="${escapeHtml(m.id)}">WhatsApp</button>`
                  : ""
              }
              <button class="btn btn-sm btn-glass" data-edit-member="${escapeHtml(m.id)}">Edit</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderWhatsAppTab() {
  const unpaid = state.members.filter((m) => m.rentStatus !== "paid");
  const mode = state.whatsappConfig.mode || "wa_link";

  const banner = document.getElementById("whatsappModeBanner");
  if (mode === "cloud_api") {
    banner.innerHTML = `<strong>Meta Cloud API Active</strong> — Selected reminders dispatch automatically via server webhook.`;
  } else {
    banner.innerHTML = `<strong>Instant Deep-Link Mode Active</strong> — Zero API keys required. Dispatch opens personalized WhatsApp messages in a guided queue.`;
  }

  const listEl = document.getElementById("whatsappUnpaidChecklist");
  if (unpaid.length === 0) {
    listEl.innerHTML = `<p class="muted-small">All residents are paid up! Zero pending reminders.</p>`;
  } else {
    listEl.innerHTML = unpaid
      .map((m) => {
        const checked = state.ui.selectedUnpaidIds.has(m.id) ? "checked" : "";
        return `
          <div class="check-item">
            <input type="checkbox" class="wa-check" data-id="${escapeHtml(m.id)}" ${checked} />
            <div class="avatar-circle">${escapeHtml(getInitials(m.name))}</div>
            <div class="check-item-body">
              <div class="compact-item-title">${escapeHtml(m.name)} <span class="muted-small mono">• Rm ${escapeHtml(m.roomNumber)}</span></div>
              <div class="compact-item-sub mono">+${escapeHtml(m.phone)} • <strong>${formatINR(m.rentAmount)}</strong></div>
            </div>
            <button class="btn btn-sm btn-whatsapp" data-wa-single="${escapeHtml(m.id)}">Send</button>
          </div>
        `;
      })
      .join("");
  }

  const tplInput = document.getElementById("waTemplateInput");
  if (document.activeElement !== tplInput) {
    tplInput.value = state.whatsappConfig.template || "";
  }
  updateLivePreview();

  const modeSelect = document.getElementById("waModeSelect");
  modeSelect.value = mode;
  document.getElementById("cloudApiFields").classList.toggle("hidden", mode !== "cloud_api");
  document.getElementById("waPhoneNumberId").value = state.whatsappConfig.cloudApiPhoneNumberId || "";
  document.getElementById("waAccessToken").value = state.whatsappConfig.cloudApiAccessToken || "";

  const logEl = document.getElementById("reminderLogList");
  if (!state.reminderLogs || state.reminderLogs.length === 0) {
    logEl.innerHTML = `<p class="muted-small">No outreach messages dispatched yet.</p>`;
  } else {
    logEl.innerHTML = state.reminderLogs
      .slice(0, 15)
      .map(
        (l) => `
        <div class="log-row">
          <span><strong>${escapeHtml(l.memberName)}</strong> <span class="mono">(Rm ${escapeHtml(l.roomNumber)})</span></span>
          <span class="muted-small mono">${new Date(l.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        </div>`
      )
      .join("");
  }
}

function updateLivePreview() {
  const sampleMember = state.members.find((m) => m.rentStatus !== "paid") || {
    name: "Aarav Sharma",
    roomNumber: "103",
    bedNumber: 1,
    rentAmount: 7500
  };
  document.getElementById("previewAvatar").textContent = getInitials(sampleMember.name);
  document.getElementById("previewContactName").textContent = `${sampleMember.name} • Rm ${sampleMember.roomNumber}`;
  const currentTpl = document.getElementById("waTemplateInput").value;
  document.getElementById("waLivePreview").textContent = buildWhatsAppMessage(sampleMember, currentTpl);
}

function renderSettingsTab() {
  const p = state.pgProfile;
  document.getElementById("profName").value = p.name || "";
  document.getElementById("profAddress").value = p.address || "";
  document.getElementById("profPhone").value = p.ownerPhone || "";
  document.getElementById("profUpi").value = p.upiId || "";
  document.getElementById("profMonth").value = p.billingMonth || "";
  document.getElementById("profDueDay").value = p.dueDayOfMonth || 5;
}

function switchTab(tabName) {
  state.ui.activeTab = tabName;
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === `tab-${tabName}`);
  });

  const titles = {
    dashboard: ["Command Center", "Real-time occupancy, monthly rent telemetry & automated resident outreach"],
    rooms: ["Rooms & Beds Explorer", "Inspect 3-sharing & 4-sharing inventory, toggle rent statuses, and allocate beds"],
    members: ["Residents & Rent Ledger", "Complete directory of active PG residents, monthly collections & outreach logs"],
    whatsapp: ["WhatsApp Reminder Studio", "Craft dynamic templates with live phone preview & dispatch fee reminders"],
    settings: ["PG Configuration", "Customize property identity, UPI handle, backups & transition to production data"]
  };
  const [title, sub] = titles[tabName] || titles.dashboard;
  document.getElementById("pageTitle").textContent = title;
  document.getElementById("pageSubtitle").textContent = sub;
}

// Modals
function openMemberModal({ memberId = null, prefillRoom = null, prefillBed = null } = {}) {
  const modal = document.getElementById("memberModal");
  const roomMap = getRoomMap();
  const member = memberId ? state.members.find((m) => m.id === memberId) : null;

  document.getElementById("memberModalTitle").textContent = member ? `Edit Resident — ${member.name}` : "Onboard New Resident";
  document.getElementById("memId").value = member ? member.id : "";
  document.getElementById("memName").value = member ? member.name : "";
  document.getElementById("memPhone").value = member ? member.phone : "91";
  document.getElementById("memOccupation").value = member ? member.occupation || "" : "";
  document.getElementById("memRentStatus").value = member ? member.rentStatus : "unpaid";
  document.getElementById("memPaymentMethod").value = member?.paymentMethod || "UPI";

  const roomSelect = document.getElementById("memRoomSelect");
  roomSelect.innerHTML = [...roomMap.values()]
    .map((r) => {
      const occ = r.occupants.length;
      const isCurrentRoom = member && member.roomNumber === r.number;
      const free = r.capacity - occ;
      const disabled = !isCurrentRoom && free <= 0 ? "disabled" : "";
      const label = `Room ${r.number} (Fl ${r.floor} • ${r.capacity}-Share • ${free > 0 ? `${free} open` : "FULL"}) — ${formatINR(r.rentPerBed)}`;
      return `<option value="${escapeHtml(r.number)}" ${disabled}>${escapeHtml(label)}</option>`;
    })
    .join("");

  const targetRoom =
    member?.roomNumber ||
    prefillRoom ||
    [...roomMap.values()].find((r) => r.occupants.length < r.capacity)?.number ||
    "";
  if (targetRoom) roomSelect.value = targetRoom;

  const selRoomObj = roomMap.get(roomSelect.value);
  document.getElementById("memRent").value = member ? member.rentAmount : selRoomObj?.rentPerBed || 7000;
  roomSelect.dataset.prefillBed = prefillBed || "";

  document.getElementById("deleteMemberBtn").classList.toggle("hidden", !member);
  modal.classList.remove("hidden");
}

function openRoomModal(roomId = null) {
  const modal = document.getElementById("roomModal");
  const room = roomId ? state.rooms.find((r) => r.id === roomId) : null;

  document.getElementById("roomModalTitle").textContent = room ? `Configure Room ${room.number}` : "Create New PG Room";
  document.getElementById("rmId").value = room ? room.id : "";
  document.getElementById("rmNumber").value = room ? room.number : "";
  document.getElementById("rmFloor").value = room ? room.floor : 1;
  document.getElementById("rmCapacity").value = room ? String(room.capacity) : "3";
  document.getElementById("rmType").value = room ? room.type : "Non-AC";
  document.getElementById("rmRent").value = room ? room.rentPerBed : 7000;
  document.getElementById("rmSyncRents").checked = false;
  document.getElementById("syncMemberRentsWrap").classList.toggle("hidden", !room);
  document.getElementById("deleteRoomBtn").classList.toggle("hidden", !room);

  modal.classList.remove("hidden");
}

// WhatsApp Dispatchers
async function sendSingleWhatsAppReminder(memberId) {
  const member = state.members.find((m) => m.id === memberId);
  if (!member) return;

  if (state.whatsappConfig.mode === "cloud_api") {
    try {
      const res = await api("/api/whatsapp/cloud-send", {
        method: "POST",
        body: JSON.stringify({ memberIds: [member.id] })
      });
      const r0 = res.results?.[0];
      showToast(r0?.ok ? `Cloud API reminder sent to ${member.name}` : `API Error: ${r0?.error || "Failed"}`);
      await loadState();
    } catch (err) {
      showToast(err.message);
    }
    return;
  }

  const msg = buildWhatsAppMessage(member);
  window.open(buildWaUrl(member.phone, msg), "_blank", "noopener,noreferrer");
  await api("/api/whatsapp/log-reminder", {
    method: "POST",
    body: JSON.stringify({ memberId: member.id, channel: "wa_link" })
  });
  showToast(`WhatsApp reminder opened for ${member.name}`);
  await loadState();
}

async function launchReminderQueue(memberIds) {
  const list = state.members.filter((m) => memberIds.includes(m.id));
  if (list.length === 0) {
    showToast("Select at least one unpaid resident first.");
    return;
  }

  if (state.whatsappConfig.mode === "cloud_api") {
    try {
      const res = await api("/api/whatsapp/cloud-send", {
        method: "POST",
        body: JSON.stringify({ memberIds: list.map((m) => m.id) })
      });
      const okCount = (res.results || []).filter((r) => r.ok).length;
      showToast(`Dispatched ${okCount}/${list.length} Cloud API messages.`);
      await loadState();
    } catch (err) {
      showToast(err.message);
    }
    return;
  }

  state.ui.queueList = list;
  state.ui.queueIndex = 0;
  renderQueueStep();
  document.getElementById("waQueueModal").classList.remove("hidden");
}

function renderQueueStep() {
  const list = state.ui.queueList;
  const idx = state.ui.queueIndex;
  if (idx >= list.length) {
    document.getElementById("waQueueModal").classList.add("hidden");
    showToast("All queued WhatsApp reminders dispatched!");
    loadState();
    return;
  }
  const m = list[idx];
  document.getElementById("waQueueProgressText").textContent = `RESIDENT ${idx + 1} OF ${list.length}`;
  document.getElementById("queueMemberName").textContent = m.name;
  document.getElementById("queueMemberMeta").textContent =
    `Room ${m.roomNumber} (Bed ${m.bedNumber || 1}) • +${m.phone} • Due: ${formatINR(m.rentAmount)}`;
  document.getElementById("queueMessagePreview").value = buildWhatsAppMessage(m);
}

// Global Quick Search
const qsInput = document.getElementById("globalQuickSearch");
const qsDropdown = document.getElementById("quickSearchDropdown");

document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    qsInput.focus();
  }
  if (e.key === "Escape") {
    qsDropdown.classList.add("hidden");
    document.getElementById("roomDrawerBackdrop").classList.add("hidden");
  }
});

qsInput.addEventListener("input", () => {
  const q = qsInput.value.trim().toLowerCase();
  if (!q) {
    qsDropdown.classList.add("hidden");
    return;
  }
  const matchedRooms = state.rooms.filter((r) => r.number.toLowerCase().includes(q)).slice(0, 4);
  const matchedMembers = state.members
    .filter((m) => m.name.toLowerCase().includes(q) || m.phone.includes(q) || m.roomNumber.includes(q))
    .slice(0, 6);

  const items = [
    ...matchedRooms.map(
      (r) => `<div class="qs-item" data-inspect-room="${escapeHtml(r.number)}">
        <span><strong>Room ${escapeHtml(r.number)}</strong> • Floor ${r.floor}</span>
        <span class="badge badge-partial">${r.capacity}-Share</span>
      </div>`
    ),
    ...matchedMembers.map(
      (m) => `<div class="qs-item" data-edit-member="${escapeHtml(m.id)}">
        <span><strong>${escapeHtml(m.name)}</strong> • Rm ${escapeHtml(m.roomNumber)}</span>
        <span class="badge ${m.rentStatus === "paid" ? "badge-paid" : "badge-unpaid"}">${m.rentStatus === "paid" ? "Paid" : "Unpaid"}</span>
      </div>`
    )
  ];

  qsDropdown.innerHTML = items.length ? items.join("") : `<div class="qs-item muted-small">No matches found</div>`;
  qsDropdown.classList.remove("hidden");
});

// Delegated Click Handler
document.addEventListener("click", async (e) => {
  if (!e.target.closest(".global-search-wrap")) {
    qsDropdown.classList.add("hidden");
  }

  // Close drawer if clicking backdrop outside drawer
  if (e.target.id === "roomDrawerBackdrop") {
    state.ui.inspectedRoomNumber = null;
    e.target.classList.add("hidden");
    return;
  }

  const navBtn = e.target.closest(".nav-btn");
  if (navBtn) {
    switchTab(navBtn.dataset.tab);
    return;
  }

  const switchBtn = e.target.closest("[data-switch-tab]");
  if (switchBtn) {
    switchTab(switchBtn.dataset.switchTab);
    return;
  }

  const kpiCard = e.target.closest(".kpi-card[data-goto]");
  if (kpiCard) {
    const goto = kpiCard.dataset.goto;
    const filter = kpiCard.dataset.filter;
    if (goto === "members") {
      state.ui.rentFilter = filter;
      renderMembersTab();
      switchTab("members");
    } else if (goto === "rooms") {
      state.ui.roomFilter = filter;
      renderRoomsTab();
      switchTab("rooms");
    }
    return;
  }

  const closeBtn = e.target.closest("[data-close]");
  if (closeBtn) {
    const targetId = closeBtn.dataset.close;
    if (targetId === "roomDrawerBackdrop") state.ui.inspectedRoomNumber = null;
    document.getElementById(targetId).classList.add("hidden");
    return;
  }

  const inspectTile = e.target.closest("[data-inspect-room]");
  if (inspectTile) {
    qsDropdown.classList.add("hidden");
    openRoomDrawer(inspectTile.dataset.inspectRoom);
    return;
  }

  const roomChip = e.target.closest("[data-room-filter]");
  if (roomChip) {
    state.ui.roomFilter = roomChip.dataset.roomFilter;
    renderRoomsTab();
    return;
  }

  const rentChip = e.target.closest("[data-rent-filter]");
  if (rentChip) {
    state.ui.rentFilter = rentChip.dataset.rentFilter;
    renderMembersTab();
    return;
  }

  const tokenChip = e.target.closest("[data-token]");
  if (tokenChip) {
    const ta = document.getElementById("waTemplateInput");
    const token = tokenChip.dataset.token;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, start) + token + ta.value.slice(end);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = start + token.length;
    updateLivePreview();
    return;
  }

  const payBtn = e.target.closest("[data-toggle-pay]");
  if (payBtn) {
    try {
      const res = await api(`/api/members/${encodeURIComponent(payBtn.dataset.togglePay)}/payment`, {
        method: "POST",
        body: JSON.stringify({})
      });
      showToast(`${res.member.name} → ${res.member.rentStatus === "paid" ? "Paid" : "Yet to Pay"}`);
      await loadState();
    } catch (err) {
      showToast(err.message);
    }
    return;
  }

  const waBtn = e.target.closest("[data-wa-single]");
  if (waBtn) {
    await sendSingleWhatsAppReminder(waBtn.dataset.waSingle);
    return;
  }

  const assignCard = e.target.closest("[data-assign-room]");
  if (assignCard) {
    openMemberModal({
      prefillRoom: assignCard.dataset.assignRoom,
      prefillBed: assignCard.dataset.assignBed || null
    });
    return;
  }

  const editMemBtn = e.target.closest("[data-edit-member]");
  if (editMemBtn) {
    qsDropdown.classList.add("hidden");
    openMemberModal({ memberId: editMemBtn.dataset.editMember });
    return;
  }

  const editRoomBtn = e.target.closest("[data-edit-room]");
  if (editRoomBtn && editRoomBtn.dataset.editRoom) {
    openRoomModal(editRoomBtn.dataset.editRoom);
    return;
  }
});

// Theme Toggle Button
document.getElementById("themeToggleBtn").addEventListener("click", () => {
  const curr = document.documentElement.getAttribute("data-theme") || "dark";
  applyTheme(curr === "dark" ? "light" : "dark");
});

// WhatsApp Checklist
document.getElementById("whatsappUnpaidChecklist").addEventListener("change", (e) => {
  if (e.target.classList.contains("wa-check")) {
    const id = e.target.dataset.id;
    if (e.target.checked) state.ui.selectedUnpaidIds.add(id);
    else state.ui.selectedUnpaidIds.delete(id);
  }
});

document.getElementById("selectAllUnpaidBtn").addEventListener("click", () => {
  const unpaid = state.members.filter((m) => m.rentStatus !== "paid");
  if (state.ui.selectedUnpaidIds.size === unpaid.length) state.ui.selectedUnpaidIds.clear();
  else state.ui.selectedUnpaidIds = new Set(unpaid.map((m) => m.id));
  renderWhatsAppTab();
});

document.getElementById("openAddMemberBtn").addEventListener("click", () => openMemberModal());
document.getElementById("membersTabAddBtn").addEventListener("click", () => openMemberModal());
document.getElementById("topAddRoomBtn").addEventListener("click", () => openRoomModal());
document.getElementById("openBulkReminderSidebarBtn").addEventListener("click", () => switchTab("whatsapp"));

document.getElementById("dashStartQueueBtn").addEventListener("click", () => {
  const unpaidIds = state.members.filter((m) => m.rentStatus !== "paid").map((m) => m.id);
  launchReminderQueue(unpaidIds);
});

document.getElementById("startGuidedQueueBtn").addEventListener("click", () => {
  launchReminderQueue([...state.ui.selectedUnpaidIds]);
});

document.getElementById("queueSendNextBtn").addEventListener("click", async () => {
  const m = state.ui.queueList[state.ui.queueIndex];
  if (!m) return;
  const customText = document.getElementById("queueMessagePreview").value;
  window.open(buildWaUrl(m.phone, customText), "_blank", "noopener,noreferrer");
  await api("/api/whatsapp/log-reminder", {
    method: "POST",
    body: JSON.stringify({ memberId: m.id, channel: "wa_link" })
  });
  state.ui.queueIndex++;
  renderQueueStep();
});

document.getElementById("queueSkipBtn").addEventListener("click", () => {
  state.ui.queueIndex++;
  renderQueueStep();
});

document.getElementById("queueCopyBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(document.getElementById("queueMessagePreview").value);
  showToast("Message copied to clipboard!");
});

document.getElementById("memRoomSelect").addEventListener("change", (e) => {
  const rm = state.rooms.find((r) => r.number === e.target.value);
  if (rm && !document.getElementById("memId").value) {
    document.getElementById("memRent").value = rm.rentPerBed;
  }
});

document.getElementById("memberForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("memId").value;
  const roomSelect = document.getElementById("memRoomSelect");
  const payload = {
    name: document.getElementById("memName").value,
    phone: document.getElementById("memPhone").value,
    occupation: document.getElementById("memOccupation").value,
    roomNumber: roomSelect.value,
    rentAmount: Number(document.getElementById("memRent").value),
    rentStatus: document.getElementById("memRentStatus").value,
    paymentMethod: document.getElementById("memPaymentMethod").value
  };
  if (!id && roomSelect.dataset.prefillBed) {
    payload.bedNumber = Number(roomSelect.dataset.prefillBed);
  }

  try {
    if (id) {
      await api(`/api/members/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(payload) });
      showToast("Resident record updated!");
    } else {
      await api("/api/members", { method: "POST", body: JSON.stringify(payload) });
      showToast("Resident onboarded!");
    }
    document.getElementById("memberModal").classList.add("hidden");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("deleteMemberBtn").addEventListener("click", async () => {
  const id = document.getElementById("memId").value;
  if (!id || !confirm("Vacate this resident and release their bed?")) return;
  try {
    await api(`/api/members/${encodeURIComponent(id)}`, { method: "DELETE" });
    document.getElementById("memberModal").classList.add("hidden");
    showToast("Resident vacated.");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("roomForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("rmId").value;
  const payload = {
    number: document.getElementById("rmNumber").value,
    floor: Number(document.getElementById("rmFloor").value),
    capacity: Number(document.getElementById("rmCapacity").value),
    type: document.getElementById("rmType").value,
    rentPerBed: Number(document.getElementById("rmRent").value),
    syncMemberRents: document.getElementById("rmSyncRents").checked
  };

  try {
    if (id) {
      await api(`/api/rooms/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(payload) });
      showToast(`Room ${payload.number} saved!`);
    } else {
      await api("/api/rooms", { method: "POST", body: JSON.stringify(payload) });
      showToast(`Room ${payload.number} created!`);
    }
    document.getElementById("roomModal").classList.add("hidden");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("deleteRoomBtn").addEventListener("click", async () => {
  const id = document.getElementById("rmId").value;
  if (!id || !confirm("Delete this empty room?")) return;
  try {
    await api(`/api/rooms/${encodeURIComponent(id)}`, { method: "DELETE" });
    document.getElementById("roomModal").classList.add("hidden");
    showToast("Room removed.");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("roomFloorSelect").addEventListener("change", (e) => {
  state.ui.roomFloor = e.target.value;
  renderRoomsTab();
});
document.getElementById("roomCapacitySelect").addEventListener("change", (e) => {
  state.ui.roomCapacity = e.target.value;
  renderRoomsTab();
});
document.getElementById("roomSearchInput").addEventListener("input", (e) => {
  state.ui.roomSearch = e.target.value;
  renderRoomsTab();
});
document.getElementById("memberFloorFilter").addEventListener("change", (e) => {
  state.ui.memberFloor = e.target.value;
  renderMembersTab();
});
document.getElementById("memberSearchInput").addEventListener("input", (e) => {
  state.ui.memberSearch = e.target.value;
  renderMembersTab();
});

document.getElementById("newBillingCycleBtn").addEventListener("click", async () => {
  const nextMonth = prompt("Enter billing month (YYYY-MM) to start a fresh collection cycle:", state.pgProfile.billingMonth || "");
  if (!nextMonth) return;
  try {
    await api("/api/rents/new-month", { method: "POST", body: JSON.stringify({ billingMonth: nextMonth }) });
    showToast(`Started billing cycle ${nextMonth}.`);
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("waTemplateInput").addEventListener("input", updateLivePreview);

document.getElementById("saveTemplateBtn").addEventListener("click", async () => {
  try {
    await api("/api/whatsapp/config", {
      method: "PUT",
      body: JSON.stringify({ template: document.getElementById("waTemplateInput").value })
    });
    showToast("WhatsApp template saved!");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("waModeSelect").addEventListener("change", (e) => {
  document.getElementById("cloudApiFields").classList.toggle("hidden", e.target.value !== "cloud_api");
});

document.getElementById("saveWaModeBtn").addEventListener("click", async () => {
  try {
    await api("/api/whatsapp/config", {
      method: "PUT",
      body: JSON.stringify({
        mode: document.getElementById("waModeSelect").value,
        cloudApiPhoneNumberId: document.getElementById("waPhoneNumberId").value.trim(),
        cloudApiAccessToken: document.getElementById("waAccessToken").value.trim()
      })
    });
    showToast("Delivery channel saved!");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("pgProfileForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/api/profile", {
      method: "PUT",
      body: JSON.stringify({
        name: document.getElementById("profName").value.trim(),
        address: document.getElementById("profAddress").value.trim(),
        ownerPhone: document.getElementById("profPhone").value.trim(),
        upiId: document.getElementById("profUpi").value.trim(),
        billingMonth: document.getElementById("profMonth").value,
        dueDayOfMonth: Number(document.getElementById("profDueDay").value || 5)
      })
    });
    showToast("Property profile saved!");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("shuffleDemoBtn").addEventListener("click", async () => {
  try {
    await api("/api/admin/randomize", { method: "POST" });
    showToast("Shuffled 60 residents across the 30 rooms!");
    await loadState();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("exportCsvBtn").addEventListener("click", () => {
  const headers = ["Name", "Room", "Bed", "Phone", "RentAmount", "RentStatus", "PaidDate", "PaymentMethod"];
  const rows = state.members.map((m) => [
    `"${(m.name || "").replaceAll('"', '""')}"`,
    m.roomNumber,
    m.bedNumber || 1,
    m.phone,
    m.rentAmount,
    m.rentStatus,
    m.paidDate || "",
    m.paymentMethod || ""
  ]);
  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `stayos-rents-${state.pgProfile.billingMonth || "ledger"}.csv`;
  a.click();
});

document.getElementById("exportJsonBtn").addEventListener("click", () => {
  const payload = {
    pgProfile: state.pgProfile,
    whatsappConfig: state.whatsappConfig,
    rooms: state.rooms,
    members: state.members,
    reminderLogs: state.reminderLogs
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "stayos-pg-backup.json";
  a.click();
});

document.getElementById("importJsonInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    await api("/api/admin/import", { method: "POST", body: JSON.stringify(parsed) });
    showToast("Database backup restored!");
    await loadState();
  } catch (err) {
    showToast("Import error: " + err.message);
  }
  e.target.value = "";
});

document.getElementById("clearDemoMembersBtn").addEventListener("click", async () => {
  if (!confirm("Vacate all demo residents so you can enter your real PG residents? Your 30 rooms stay intact.")) return;
  await api("/api/admin/clear-members", { method: "POST" });
  showToast("Cleared demo residents. Ready for live onboarding!");
  await loadState();
});

document.getElementById("resetDemoBtn").addEventListener("click", async () => {
  if (!confirm("Reset to default 30-room, 60-member demo dataset?")) return;
  await api("/api/admin/reset-demo", { method: "POST" });
  showToast("Restored 30-room / 60-resident demo!");
  await loadState();
});

initTheme();
loadState().catch((err) => showToast("Failed to load state: " + err.message));
