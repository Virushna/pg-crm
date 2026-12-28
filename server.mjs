import http from "node:http";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateInitialState } from "./data/seed.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3456);
const DB_PATH = path.join(__dirname, "data", "pg-db.json");
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

let dbCache = null;

async function loadDb() {
  if (dbCache) return dbCache;
  if (existsSync(DB_PATH)) {
    const raw = await fs.readFile(DB_PATH, "utf-8");
    dbCache = JSON.parse(raw);
    return dbCache;
  }
  dbCache = generateInitialState();
  await saveDb();
  return dbCache;
}

async function saveDb() {
  await fs.mkdir(path.dirname(DB_PATH), { recursive: true });
  await fs.writeFile(DB_PATH, JSON.stringify(dbCache, null, 2), "utf-8");
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString("utf-8");
  return raw ? JSON.parse(raw) : {};
}

function findNextAvailableBed(room, membersInRoom) {
  const taken = new Set(membersInRoom.map((m) => Number(m.bedNumber)));
  for (let b = 1; b <= room.capacity; b++) {
    if (!taken.has(b)) return b;
  }
  return membersInRoom.length + 1;
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function randomizeRoomsAndMembers(db) {
  // Keep 30 rooms and align existing members (e.g. 60 members) across rooms with 0, 2, 3, or 4 occupancy
  const totalMembers = db.members.length;
  const rooms = db.rooms;
  if (rooms.length === 0) return;

  // Build valid slot counts (0, 2, 3, 4) across rooms summing to totalMembers (when possible)
  // Default pattern for 30 rooms & 60 members: eight 0s, ten 2s, eight 3s, four 4s = 60
  let counts = [];
  if (rooms.length === 30 && totalMembers === 60) {
    counts = [
      ...Array(8).fill(0),
      ...Array(10).fill(2),
      ...Array(8).fill(3),
      ...Array(4).fill(4)
    ];
    counts = shuffleArray(counts);
  } else {
    // Generic fallback distribution respecting capacities
    counts = Array(rooms.length).fill(0);
    let remaining = totalMembers;
    const order = shuffleArray([...Array(rooms.length).keys()]);
    for (const idx of order) {
      if (remaining <= 0) break;
      const cap = rooms[idx].capacity;
      const assign = Math.min(cap, remaining);
      counts[idx] = assign;
      remaining -= assign;
    }
  }

  // Adjust room capacities (3 or 4 sharing) so every room holds its assigned count
  rooms.forEach((room, i) => {
    const c = counts[i];
    if (c === 4) {
      room.capacity = 4;
    } else if (c === 3) {
      room.capacity = Math.random() < 0.6 ? 3 : 4;
    } else {
      room.capacity = Math.random() < 0.55 ? 3 : 4;
    }
  });

  // Re-align all members into the randomized rooms
  const shuffledMembers = shuffleArray(db.members);
  let cursor = 0;
  rooms.forEach((room, i) => {
    const c = counts[i];
    for (let bed = 1; bed <= c; bed++) {
      if (cursor < shuffledMembers.length) {
        shuffledMembers[cursor].roomNumber = room.number;
        shuffledMembers[cursor].bedNumber = bed;
        shuffledMembers[cursor].rentAmount = room.rentPerBed;
        cursor++;
      }
    }
  });
}

function formatWhatsAppMessage(template, member, pgProfile) {
  return template
    .replaceAll("{name}", member.name)
    .replaceAll("{room}", member.roomNumber)
    .replaceAll("{bed}", String(member.bedNumber || ""))
    .replaceAll("{amount}", Number(member.rentAmount || 0).toLocaleString("en-IN"))
    .replaceAll("{pgName}", pgProfile.name || "Our PG")
    .replaceAll("{month}", pgProfile.billingMonth || "")
    .replaceAll("{upiId}", pgProfile.upiId || "");
}

async function handleApi(req, res, pathname) {
  const db = await loadDb();

  // GET /api/state
  if (req.method === "GET" && pathname === "/api/state") {
    return sendJson(res, 200, db);
  }

  // PUT /api/profile
  if (req.method === "PUT" && pathname === "/api/profile") {
    const body = await readJsonBody(req);
    db.pgProfile = { ...db.pgProfile, ...body };
    await saveDb();
    return sendJson(res, 200, { ok: true, pgProfile: db.pgProfile });
  }

  // PUT /api/whatsapp/config
  if (req.method === "PUT" && pathname === "/api/whatsapp/config") {
    const body = await readJsonBody(req);
    db.whatsappConfig = { ...db.whatsappConfig, ...body };
    await saveDb();
    return sendJson(res, 200, { ok: true, whatsappConfig: db.whatsappConfig });
  }

  // POST /api/rooms (Add room)
  if (req.method === "POST" && pathname === "/api/rooms") {
    const body = await readJsonBody(req);
    const number = String(body.number || "").trim();
    if (!number) return sendJson(res, 400, { error: "Room number is required." });
    if (db.rooms.some((r) => r.number === number)) {
      return sendJson(res, 400, { error: `Room ${number} already exists.` });
    }
    const newRoom = {
      id: `room-${Date.now()}`,
      number,
      floor: Number(body.floor || 1),
      capacity: Math.max(1, Number(body.capacity || 3)),
      rentPerBed: Math.max(0, Number(body.rentPerBed || 7000)),
      type: body.type || "Non-AC",
      notes: body.notes || ""
    };
    db.rooms.push(newRoom);
    db.rooms.sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
    await saveDb();
    return sendJson(res, 201, { ok: true, room: newRoom });
  }

  // PUT /api/rooms/:id (Update room)
  if (req.method === "PUT" && pathname.startsWith("/api/rooms/")) {
    const id = decodeURIComponent(pathname.slice("/api/rooms/".length));
    const room = db.rooms.find((r) => r.id === id);
    if (!room) return sendJson(res, 404, { error: "Room not found." });

    const body = await readJsonBody(req);
    const currentOccupants = db.members.filter((m) => m.roomNumber === room.number);
    const nextCapacity = body.capacity !== undefined ? Number(body.capacity) : room.capacity;

    if (nextCapacity < currentOccupants.length) {
      return sendJson(res, 400, {
        error: `Cannot reduce capacity to ${nextCapacity}; room currently has ${currentOccupants.length} members.`
      });
    }

    const oldNumber = room.number;
    const nextNumber = body.number !== undefined ? String(body.number).trim() : room.number;
    if (nextNumber !== oldNumber && db.rooms.some((r) => r.number === nextNumber)) {
      return sendJson(res, 400, { error: `Room ${nextNumber} already exists.` });
    }

    room.number = nextNumber;
    room.floor = body.floor !== undefined ? Number(body.floor) : room.floor;
    room.capacity = nextCapacity;
    room.rentPerBed = body.rentPerBed !== undefined ? Number(body.rentPerBed) : room.rentPerBed;
    room.type = body.type !== undefined ? body.type : room.type;
    room.notes = body.notes !== undefined ? body.notes : room.notes;

    if (nextNumber !== oldNumber) {
      currentOccupants.forEach((m) => {
        m.roomNumber = nextNumber;
      });
    }
    if (body.syncMemberRents) {
      currentOccupants.forEach((m) => {
        m.rentAmount = room.rentPerBed;
      });
    }

    await saveDb();
    return sendJson(res, 200, { ok: true, room });
  }

  // DELETE /api/rooms/:id
  if (req.method === "DELETE" && pathname.startsWith("/api/rooms/")) {
    const id = decodeURIComponent(pathname.slice("/api/rooms/".length));
    const roomIdx = db.rooms.findIndex((r) => r.id === id);
    if (roomIdx === -1) return sendJson(res, 404, { error: "Room not found." });
    const room = db.rooms[roomIdx];
    const occupants = db.members.filter((m) => m.roomNumber === room.number);
    if (occupants.length > 0) {
      return sendJson(res, 400, {
        error: `Move or remove the ${occupants.length} member(s) in Room ${room.number} before deleting it.`
      });
    }
    db.rooms.splice(roomIdx, 1);
    await saveDb();
    return sendJson(res, 200, { ok: true });
  }

  // POST /api/members (Add member)
  if (req.method === "POST" && pathname === "/api/members") {
    const body = await readJsonBody(req);
    const name = String(body.name || "").trim();
    const phone = String(body.phone || "").replace(/[^\d]/g, "");
    const roomNumber = String(body.roomNumber || "").trim();

    if (!name || !phone || !roomNumber) {
      return sendJson(res, 400, { error: "Name, WhatsApp phone number, and room are required." });
    }

    const room = db.rooms.find((r) => r.number === roomNumber);
    if (!room) return sendJson(res, 404, { error: `Room ${roomNumber} not found.` });

    const occupants = db.members.filter((m) => m.roomNumber === roomNumber);
    if (occupants.length >= room.capacity) {
      return sendJson(res, 400, { error: `Room ${roomNumber} is already full (${room.capacity}/${room.capacity}).` });
    }

    const bedNumber = body.bedNumber ? Number(body.bedNumber) : findNextAvailableBed(room, occupants);
    const rentStatus = body.rentStatus === "paid" ? "paid" : "unpaid";

    const newMember = {
      id: `mem-${Date.now()}`,
      name,
      phone,
      roomNumber,
      bedNumber,
      rentAmount: body.rentAmount !== undefined ? Number(body.rentAmount) : room.rentPerBed,
      dueDay: Number(body.dueDay || db.pgProfile.dueDayOfMonth || 5),
      rentStatus,
      paidDate: rentStatus === "paid" ? (body.paidDate || new Date().toISOString().slice(0, 10)) : null,
      paymentMethod: rentStatus === "paid" ? (body.paymentMethod || "UPI") : null,
      joinedDate: body.joinedDate || new Date().toISOString().slice(0, 10),
      occupation: body.occupation || "",
      lastRemindedAt: null,
      reminderCount: 0
    };

    db.members.push(newMember);
    await saveDb();
    return sendJson(res, 201, { ok: true, member: newMember });
  }

  // POST /api/members/:id/payment
  if (req.method === "POST" && pathname.endsWith("/payment") && pathname.startsWith("/api/members/")) {
    const id = decodeURIComponent(pathname.slice("/api/members/".length, -"/payment".length));
    const member = db.members.find((m) => m.id === id);
    if (!member) return sendJson(res, 404, { error: "Member not found." });

    const body = await readJsonBody(req);
    const nextStatus = body.rentStatus || (member.rentStatus === "paid" ? "unpaid" : "paid");
    member.rentStatus = nextStatus;
    if (nextStatus === "paid") {
      member.paidDate = body.paidDate || new Date().toISOString().slice(0, 10);
      member.paymentMethod = body.paymentMethod || "UPI";
    } else {
      member.paidDate = null;
      member.paymentMethod = null;
    }

    await saveDb();
    return sendJson(res, 200, { ok: true, member });
  }

  // PUT /api/members/:id (Update member / transfer room)
  if (req.method === "PUT" && pathname.startsWith("/api/members/")) {
    const id = decodeURIComponent(pathname.slice("/api/members/".length));
    const member = db.members.find((m) => m.id === id);
    if (!member) return sendJson(res, 404, { error: "Member not found." });

    const body = await readJsonBody(req);
    const targetRoomNumber = body.roomNumber !== undefined ? String(body.roomNumber).trim() : member.roomNumber;
    const room = db.rooms.find((r) => r.number === targetRoomNumber);
    if (!room) return sendJson(res, 404, { error: `Room ${targetRoomNumber} not found.` });

    if (targetRoomNumber !== member.roomNumber) {
      const occupants = db.members.filter((m) => m.roomNumber === targetRoomNumber && m.id !== member.id);
      if (occupants.length >= room.capacity) {
        return sendJson(res, 400, { error: `Room ${targetRoomNumber} is already full (${room.capacity}/${room.capacity}).` });
      }
      member.roomNumber = targetRoomNumber;
      member.bedNumber = body.bedNumber ? Number(body.bedNumber) : findNextAvailableBed(room, occupants);
    } else if (body.bedNumber !== undefined) {
      member.bedNumber = Number(body.bedNumber);
    }

    if (body.name !== undefined) member.name = String(body.name).trim();
    if (body.phone !== undefined) member.phone = String(body.phone).replace(/[^\d]/g, "");
    if (body.rentAmount !== undefined) member.rentAmount = Number(body.rentAmount);
    if (body.occupation !== undefined) member.occupation = String(body.occupation);
    if (body.joinedDate !== undefined) member.joinedDate = body.joinedDate;
    if (body.rentStatus !== undefined) {
      member.rentStatus = body.rentStatus;
      if (body.rentStatus === "paid") {
        member.paidDate = body.paidDate || member.paidDate || new Date().toISOString().slice(0, 10);
        member.paymentMethod = body.paymentMethod || member.paymentMethod || "UPI";
      } else {
        member.paidDate = null;
        member.paymentMethod = null;
      }
    }

    await saveDb();
    return sendJson(res, 200, { ok: true, member });
  }

  // DELETE /api/members/:id
  if (req.method === "DELETE" && pathname.startsWith("/api/members/")) {
    const id = decodeURIComponent(pathname.slice("/api/members/".length));
    const idx = db.members.findIndex((m) => m.id === id);
    if (idx === -1) return sendJson(res, 404, { error: "Member not found." });
    db.members.splice(idx, 1);
    await saveDb();
    return sendJson(res, 200, { ok: true });
  }

  // POST /api/rents/new-month (Start new billing cycle)
  if (req.method === "POST" && pathname === "/api/rents/new-month") {
    const body = await readJsonBody(req);
    if (body.billingMonth) {
      db.pgProfile.billingMonth = body.billingMonth;
    }
    db.members.forEach((m) => {
      m.rentStatus = "unpaid";
      m.paidDate = null;
      m.paymentMethod = null;
    });
    await saveDb();
    return sendJson(res, 200, { ok: true, state: db });
  }

  // POST /api/whatsapp/log-reminder
  if (req.method === "POST" && pathname === "/api/whatsapp/log-reminder") {
    const body = await readJsonBody(req);
    const memberIds = Array.isArray(body.memberIds) ? body.memberIds : [body.memberId].filter(Boolean);
    const nowIso = new Date().toISOString();
    const channel = body.channel || "wa_link";

    const updated = [];
    for (const id of memberIds) {
      const m = db.members.find((item) => item.id === id);
      if (m) {
        m.lastRemindedAt = nowIso;
        m.reminderCount = (m.reminderCount || 0) + 1;
        updated.push(m.id);
        db.reminderLogs.unshift({
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          memberId: m.id,
          memberName: m.name,
          phone: m.phone,
          roomNumber: m.roomNumber,
          amount: m.rentAmount,
          channel,
          sentAt: nowIso
        });
      }
    }
    db.reminderLogs = db.reminderLogs.slice(0, 200);
    await saveDb();
    return sendJson(res, 200, { ok: true, updatedCount: updated.length });
  }

  // POST /api/whatsapp/cloud-send (Optional direct Meta WhatsApp Business Cloud API integration)
  if (req.method === "POST" && pathname === "/api/whatsapp/cloud-send") {
    const body = await readJsonBody(req);
    const { memberIds = [] } = body;
    const { cloudApiPhoneNumberId, cloudApiAccessToken, template } = db.whatsappConfig;

    if (!cloudApiPhoneNumberId || !cloudApiAccessToken) {
      return sendJson(res, 400, {
        error: "WhatsApp Cloud API Phone Number ID and Access Token are not configured yet. Use Direct WhatsApp Link mode or enter API credentials in WhatsApp Settings."
      });
    }

    const targets = db.members.filter((m) => memberIds.includes(m.id));
    const results = [];
    const nowIso = new Date().toISOString();

    for (const member of targets) {
      const messageText = formatWhatsAppMessage(template, member, db.pgProfile);
      try {
        const resp = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(cloudApiPhoneNumberId)}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cloudApiAccessToken}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to: member.phone.replace(/[^\d]/g, ""),
              type: "text",
              text: { body: messageText }
            })
          }
        );
        const data = await resp.json();
        if (!resp.ok) {
          results.push({ memberId: member.id, name: member.name, ok: false, error: data?.error?.message || "API Error" });
        } else {
          member.lastRemindedAt = nowIso;
          member.reminderCount = (member.reminderCount || 0) + 1;
          db.reminderLogs.unshift({
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            memberId: member.id,
            memberName: member.name,
            phone: member.phone,
            roomNumber: member.roomNumber,
            amount: member.rentAmount,
            channel: "cloud_api",
            sentAt: nowIso
          });
          results.push({ memberId: member.id, name: member.name, ok: true });
        }
      } catch (err) {
        results.push({ memberId: member.id, name: member.name, ok: false, error: err.message });
      }
    }

    db.reminderLogs = db.reminderLogs.slice(0, 200);
    await saveDb();
    return sendJson(res, 200, { ok: true, results });
  }

  // POST /api/admin/randomize
  if (req.method === "POST" && pathname === "/api/admin/randomize") {
    randomizeRoomsAndMembers(db);
    await saveDb();
    return sendJson(res, 200, { ok: true, state: db });
  }

  // POST /api/admin/reset-demo
  if (req.method === "POST" && pathname === "/api/admin/reset-demo") {
    dbCache = generateInitialState();
    await saveDb();
    return sendJson(res, 200, { ok: true, state: dbCache });
  }

  // POST /api/admin/clear-members (Keep rooms, clear demo members to onboard real PG tenants)
  if (req.method === "POST" && pathname === "/api/admin/clear-members") {
    db.members = [];
    db.reminderLogs = [];
    await saveDb();
    return sendJson(res, 200, { ok: true, state: db });
  }

  // POST /api/admin/import
  if (req.method === "POST" && pathname === "/api/admin/import") {
    const body = await readJsonBody(req);
    if (!Array.isArray(body.rooms) || !Array.isArray(body.members)) {
      return sendJson(res, 400, { error: "Invalid backup JSON: expected rooms and members arrays." });
    }
    dbCache = {
      ...generateInitialState(),
      ...body
    };
    await saveDb();
    return sendJson(res, 200, { ok: true, state: dbCache });
  }

  return sendJson(res, 404, { error: "API route not found." });
}

export const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = urlObj.pathname;

    if (pathname.startsWith("/api/")) {
      return await handleApi(req, res, pathname);
    }

    let filePath = pathname === "/" ? path.join(PUBLIC_DIR, "index.html") : path.join(PUBLIC_DIR, pathname);
    // Prevent path traversal
    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }

    if (!existsSync(filePath)) {
      filePath = path.join(PUBLIC_DIR, "index.html");
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store"
    });
    res.end(content);
  } catch (err) {
    console.error("Server error:", err);
    sendJson(res, 500, { error: err.message || "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`PG CRM Server running at http://localhost:${PORT}`);
});
