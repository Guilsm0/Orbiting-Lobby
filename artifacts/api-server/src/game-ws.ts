import { WebSocketServer, WebSocket } from "ws";
import { IncomingMessage } from "http";
import { Server } from "http";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { logger } from "./lib/logger";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

// ─── boneco.json ───
const BONECO_PATH = path.join(PUBLIC_DIR, "boneco.json");
const DEFAULT_BONECO = {
  scale: 1,
  headDiam: 0.62, headH: 0.48, headPX: 0, headPY: 0.69, headPZ: 0,
  torsoW: 0.92, torsoH: 1.1, torsoD: 0.43, torsoPX: 0, torsoPY: -0.1, torsoPZ: 0,
  armLW: 0.48, armLH: 1.1, armLD: 0.4, armLPX: -0.66, armLPY: -0.1, armLPZ: 0,
  armRW: 0.48, armRH: 1.1, armRD: 0.4, armRPX: 0.66, armRPY: -0.1, armRPZ: 0,
  legLW: 0.45, legLH: 1.1, legLD: 0.45, legLPX: -0.23, legLPY: -1.15, legLPZ: 0,
  legRW: 0.45, legRH: 1.1, legRD: 0.45, legRPX: 0.23, legRPY: -1.15, legRPZ: 0,
};
const NUM_LIMITS: Record<string, [number, number]> = {
  scale: [0.1, 5],
  headDiam: [0.05, 5], headH: [0.05, 5],
  torsoW: [0.05, 5], torsoH: [0.05, 5], torsoD: [0.05, 5],
  armLW: [0.05, 5], armLH: [0.05, 5], armLD: [0.05, 5],
  armRW: [0.05, 5], armRH: [0.05, 5], armRD: [0.05, 5],
  legLW: [0.05, 5], legLH: [0.05, 5], legLD: [0.05, 5],
};
const POS_RANGE: [number, number] = [-10, 10];

function loadBoneco() {
  try {
    const raw = fs.readFileSync(BONECO_PATH, "utf8");
    return Object.assign({}, DEFAULT_BONECO, JSON.parse(raw));
  } catch {
    fs.writeFileSync(BONECO_PATH, JSON.stringify(DEFAULT_BONECO, null, 2));
    return { ...DEFAULT_BONECO };
  }
}

function validateAndMergeBoneco(input: Record<string, unknown>) {
  if (!input || typeof input !== "object") throw new Error("payload inválido");
  const out = { ...DEFAULT_BONECO } as Record<string, number>;
  for (const key of Object.keys(DEFAULT_BONECO)) {
    if (input[key] === undefined) continue;
    const v = Number(input[key]);
    if (!Number.isFinite(v)) throw new Error(`campo ${key} não é número`);
    const lim = NUM_LIMITS[key] || POS_RANGE;
    if (v < lim[0] || v > lim[1]) throw new Error(`campo ${key} fora do limite [${lim[0]}, ${lim[1]}]`);
    out[key] = v;
  }
  return out;
}

let bonecoCache = loadBoneco();

function saveBoneco(cfg: Record<string, number>) {
  bonecoCache = cfg;
  try { fs.writeFileSync(BONECO_PATH, JSON.stringify(cfg, null, 2)); } catch {}
}

// ─── Room types ───
interface PlayerData {
  id: string;
  name: string;
  ws: WebSocket;
}

interface Room {
  name: string;
  password: string | null;
  maxPlayers: number;
  hideTime: number;
  seekTime: number;
  worldBoundsMin: number;
  worldBoundsMax: number;
  hostId: string;
  players: Map<string, PlayerData>;
  started: boolean;
  phase: string;
  remaining: number;
  tickInterval: NodeJS.Timeout | null;
  roles?: Record<string, string>;
  // tokens for rejoin (open-server launched matches)
  rejoinTokens?: Map<string, { role: string; name: string }>; // token → {role, name}
}

// ─── Pending match rejoin tokens ───
// roomId → Map<token, { role, name }>
const pendingRejoin = new Map<string, Map<string, { role: string; name: string }>>();

// ─── Open Server Slots ───
interface OpenSlot {
  id: string;
  maxPlayers: number;
  kind: "bots" | "multi";
  players: Map<string, { id: string; name: string; ws: WebSocket }>;
  countdown: NodeJS.Timeout | null;
  timeLeft: number;
}

const OPEN_SLOTS: OpenSlot[] = [
  { id: "slot-1", maxPlayers: 1, kind: "bots",  players: new Map(), countdown: null, timeLeft: 30 },
  { id: "slot-2", maxPlayers: 2, kind: "multi", players: new Map(), countdown: null, timeLeft: 30 },
  { id: "slot-3", maxPlayers: 3, kind: "multi", players: new Map(), countdown: null, timeLeft: 30 },
  { id: "slot-4", maxPlayers: 4, kind: "multi", players: new Map(), countdown: null, timeLeft: 30 },
];

// ─── Regular rooms ───
const rooms = new Map<string, Room>();
const clients = new Map<WebSocket, { id: string; name: string | null; roomId: string | null; openSlotId: string | null }>();
let nextId = 1;

function genId() { return String(nextId++); }
function genRoomId() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }
function genToken() { return Math.random().toString(36).slice(2, 14) + Math.random().toString(36).slice(2, 14); }

function sendTo(ws: WebSocket, msg: unknown) {
  try { ws.send(JSON.stringify(msg)); } catch {}
}

function broadcast(roomId: string, msg: unknown, excludeWs?: WebSocket) {
  const room = rooms.get(roomId);
  if (!room) return;
  const data = JSON.stringify(msg);
  for (const [, p] of room.players) {
    if (p.ws !== excludeWs) {
      try { p.ws.send(data); } catch {}
    }
  }
}

function broadcastAll(msg: unknown) {
  const data = JSON.stringify(msg);
  for (const [ws] of clients) {
    if ((ws as WebSocket).readyState === 1) {
      try { ws.send(data); } catch {}
    }
  }
}

function roomInfo(room: Room, roomId: string) {
  return {
    id: roomId,
    name: room.name,
    maxPlayers: room.maxPlayers,
    playerCount: room.players.size,
    hasPassword: !!room.password,
    hostId: room.hostId,
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name })),
  };
}

function openSlotInfo(slot: OpenSlot) {
  return {
    id: slot.id,
    maxPlayers: slot.maxPlayers,
    kind: slot.kind,
    playerCount: slot.players.size,
    timeLeft: slot.timeLeft,
    counting: slot.countdown !== null,
  };
}

function broadcastOpenSlotState() {
  const data = JSON.stringify({
    type: "openSlotState",
    slots: OPEN_SLOTS.map(openSlotInfo),
  });
  for (const [ws] of clients) {
    if ((ws as WebSocket).readyState === 1) {
      try { ws.send(data); } catch {}
    }
  }
}

function startSlotCountdown(slot: OpenSlot) {
  if (slot.countdown) return;
  slot.timeLeft = 30;
  const tickMsg = (t: number) => JSON.stringify({ type: "slotCountdown", slotId: slot.id, timeLeft: t });
  for (const [, p] of slot.players) { try { p.ws.send(tickMsg(slot.timeLeft)); } catch {} }
  broadcastOpenSlotState();

  slot.countdown = setInterval(() => {
    slot.timeLeft -= 1;
    for (const [, p] of slot.players) { try { p.ws.send(tickMsg(slot.timeLeft)); } catch {} }
    broadcastOpenSlotState();
    if (slot.timeLeft <= 0) launchSlot(slot);
  }, 1000);
}

function stopSlotCountdown(slot: OpenSlot) {
  if (slot.countdown) { clearInterval(slot.countdown); slot.countdown = null; }
  slot.timeLeft = 30;
}

/**
 * Launch a slot:
 * - Solo (bots): send startGame with sp config directly, no room created
 * - Multiplayer: create a real Room so playerMove/relay works after redirect+rejoin
 */
function launchSlot(slot: OpenSlot) {
  if (slot.countdown) { clearInterval(slot.countdown); slot.countdown = null; }
  const playerEntries = [...slot.players.entries()]; // [id, playerData]
  if (playerEntries.length === 0) return;

  const seed = Math.random().toString(36).slice(2, 8);

  if (slot.kind === "bots") {
    // Solo with bots — no room needed, just fire-and-forget
    for (const [, p] of slot.players) {
      sendTo(p.ws, {
        type: "startGame",
        myRole: "hider",
        roles: { [p.id]: "hider" },
        seed,
        hideTime: 30,
        seekTime: 120,
        worldBoundsMin: 50,
        worldBoundsMax: 250,
        sp: {
          enabled: true,
          difficulty: "medium",
          hiderBots: 2,
          seekerBots: 1,
          hideTime: 30,
          seekTime: 120,
          flashInterval: 20,
          flashDuration: 2,
          bounds: 250,
        },
      });
    }
  } else {
    // Multiplayer: create a real Room so in-game relay works post-redirect
    const roomId = genRoomId();
    const playerIds = playerEntries.map(([id]) => id);
    const seekerIdx = Math.floor(Math.random() * playerIds.length);
    const roles: Record<string, string> = {};
    playerIds.forEach((pid, i) => { roles[pid] = i === seekerIdx ? "seeker" : "hider"; });

    const room: Room = {
      name: `OpenServer-${roomId}`,
      password: null,
      maxPlayers: slot.maxPlayers,
      hideTime: 30,
      seekTime: 180,
      worldBoundsMin: 100,
      worldBoundsMax: 400,
      hostId: playerIds[0]!,
      players: new Map(),
      started: true,
      phase: "hide",
      remaining: 30,
      tickInterval: null,
      roles,
      rejoinTokens: new Map(),
    };

    // Generate a rejoin token per player, add them to room right now
    const tokenMap = new Map<string, { role: string; name: string }>();
    for (const [pid, pdata] of playerEntries) {
      const token = genToken();
      tokenMap.set(token, { role: roles[pid]!, name: pdata.name });
      room.players.set(pid, pdata);

      // Update client record so relay works immediately
      const client = clients.get(pdata.ws);
      if (client) { client.roomId = roomId; client.openSlotId = null; }

      sendTo(pdata.ws, {
        type: "startGame",
        myRole: roles[pid],
        roles,
        seed,
        hideTime: 30,
        seekTime: 180,
        worldBoundsMin: 100,
        worldBoundsMax: 400,
        matchRoomId: roomId,      // so client can rejoin after redirect
        rejoinToken: token,       // unique per player
      });
    }

    pendingRejoin.set(roomId, tokenMap);
    rooms.set(roomId, room);

    // Start phase ticker
    room.tickInterval = setInterval(() => {
      if (!rooms.has(roomId)) { clearInterval(room.tickInterval!); return; }
      room.remaining -= 1;
      if (room.remaining <= 0) {
        if (room.phase === "hide") {
          room.phase = "seek";
          room.remaining = room.seekTime;
        } else {
          room.phase = "ended";
          broadcast(roomId, { type: "gameEnded", winner: "hider" });
          clearInterval(room.tickInterval!);
          room.tickInterval = null;
          room.started = false;
          rooms.delete(roomId);
          pendingRejoin.delete(roomId);
          return;
        }
      }
      broadcast(roomId, { type: "phaseTick", phase: room.phase, remaining: room.remaining });
    }, 1000);

    logger.info({ roomId, players: playerIds.length }, "Open server match created");
  }

  // Clear slot
  slot.players.clear();
  slot.timeLeft = 30;
  broadcastOpenSlotState();
}

export function setupGameWebSocket(server: Server) {
  const wss = new WebSocketServer({ server });

  wss.on("connection", (ws: WebSocket, _req: IncomingMessage) => {
    const clientId = genId();
    clients.set(ws, { id: clientId, name: null, roomId: null, openSlotId: null });

    sendTo(ws, { type: "connected", id: clientId });
    sendTo(ws, { type: "bonecoSnapshot", data: bonecoCache });
    sendTo(ws, { type: "openSlotState", slots: OPEN_SLOTS.map(openSlotInfo) });

    ws.on("message", (raw: Buffer) => {
      let msg: Record<string, unknown>;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      const client = clients.get(ws);
      if (!client) return;

      switch (msg["type"] as string) {

        case "setName":
          client.name = String(msg["name"] || "Jogador").slice(0, 24);
          break;

        case "getBoneco":
          sendTo(ws, { type: "bonecoSnapshot", data: bonecoCache });
          break;

        case "setBoneco": {
          try {
            const cfg = validateAndMergeBoneco(msg["data"] as Record<string, unknown> || {});
            saveBoneco(cfg);
            broadcastAll({ type: "bonecoUpdated", data: cfg });
          } catch (e: unknown) {
            sendTo(ws, { type: "error", msg: "Boneco inválido: " + String(e) });
          }
          break;
        }

        // ─── Rejoin a match after page redirect (open server launch) ───
        case "rejoinMatch": {
          const roomId = String(msg["roomId"] || "");
          const token = String(msg["token"] || "");
          const tokenMap = pendingRejoin.get(roomId);
          if (!tokenMap || !tokenMap.has(token)) {
            sendTo(ws, { type: "error", msg: "Token de partida inválido ou expirado" });
            break;
          }
          const matchInfo = tokenMap.get(token)!;
          const room = rooms.get(roomId);
          if (!room) {
            sendTo(ws, { type: "error", msg: "Partida não encontrada" });
            break;
          }
          // Replace the old (disconnected) player socket entry or add fresh
          room.players.set(clientId, { id: clientId, name: matchInfo.name, ws });
          client.roomId = roomId;
          client.name = matchInfo.name;
          // Remove used token
          tokenMap.delete(token);
          sendTo(ws, {
            type: "matchRejoined",
            roomId,
            myRole: matchInfo.role,
            roles: room.roles,
            phase: room.phase,
            remaining: room.remaining,
          });
          logger.info({ roomId, clientId }, "Client rejoined match after redirect");
          break;
        }

        case "listRooms": {
          const list = [...rooms.entries()]
            .filter(([, r]) => !r.started && !r.name.startsWith("OpenServer-"))
            .map(([id, r]) => roomInfo(r, id));
          sendTo(ws, { type: "roomList", rooms: list });
          break;
        }

        case "createRoom": {
          const roomId = genRoomId();
          const room: Room = {
            name: String(msg["name"] || "Sala").slice(0, 32),
            password: (msg["password"] as string) || null,
            maxPlayers: Math.max(2, Math.min(20, Number(msg["maxPlayers"]) || 10)),
            hideTime: Math.max(10, Math.min(120, Number(msg["hideTime"]) || 30)),
            seekTime: Math.max(30, Math.min(600, Number(msg["seekTime"]) || 180)),
            worldBoundsMin: Math.max(50, Math.min(500, Number(msg["worldBoundsMin"]) || 100)),
            worldBoundsMax: Math.max(200, Math.min(2000, Number(msg["worldBoundsMax"]) || 500)),
            hostId: clientId,
            players: new Map(),
            started: false,
            phase: "lobby",
            remaining: 0,
            tickInterval: null,
          };
          room.players.set(clientId, { id: clientId, name: client.name || "Host", ws });
          rooms.set(roomId, room);
          client.roomId = roomId;
          sendTo(ws, { type: "roomCreated", roomId, room: roomInfo(room, roomId) });
          logger.info({ roomId, name: room.name }, "Room created");
          break;
        }

        case "joinRoom": {
          const room = rooms.get(msg["roomId"] as string);
          if (!room) { sendTo(ws, { type: "error", msg: "Sala não encontrada" }); break; }
          if (room.players.size >= room.maxPlayers) { sendTo(ws, { type: "error", msg: "Sala cheia" }); break; }
          if (room.password && msg["password"] !== room.password) { sendTo(ws, { type: "error", msg: "Senha incorreta" }); break; }
          if (room.started) { sendTo(ws, { type: "error", msg: "Partida já iniciada" }); break; }
          const rId = msg["roomId"] as string;
          room.players.set(clientId, { id: clientId, name: client.name || "Jogador", ws });
          client.roomId = rId;
          sendTo(ws, { type: "joinedRoom", roomId: rId, room: roomInfo(room, rId) });
          broadcast(rId, { type: "playerJoined", player: { id: clientId, name: client.name }, room: roomInfo(room, rId) }, ws);
          break;
        }

        case "leaveRoom": {
          const rId = client.roomId;
          if (!rId) break;
          const room = rooms.get(rId);
          if (room) {
            room.players.delete(clientId);
            if (room.players.size === 0) {
              if (room.tickInterval) { clearInterval(room.tickInterval); room.tickInterval = null; }
              rooms.delete(rId);
            } else {
              if (room.hostId === clientId) room.hostId = room.players.keys().next().value!;
              broadcast(rId, { type: "playerLeft", playerId: clientId, room: roomInfo(room, rId) });
            }
          }
          client.roomId = null;
          break;
        }

        case "startGame": {
          const rId = client.roomId;
          const room = rooms.get(rId!);
          if (!room || room.hostId !== clientId) break;
          room.started = true;
          const playerIds = [...room.players.keys()];
          const seekerId = playerIds[Math.floor(Math.random() * playerIds.length)];
          const roles: Record<string, string> = {};
          for (const pid of playerIds) roles[pid] = pid === seekerId ? "seeker" : "hider";
          room.roles = roles;
          // Send each player their specific role
          for (const [pid, pdata] of room.players) {
            sendTo(pdata.ws, {
              type: "gameStarted", roles,
              myRole: roles[pid],
              hideTime: room.hideTime, seekTime: room.seekTime,
              worldBoundsMin: room.worldBoundsMin, worldBoundsMax: room.worldBoundsMax,
              seed: Math.random().toString(36).slice(2, 8),
            });
          }
          room.phase = "hide";
          room.remaining = room.hideTime;
          if (room.tickInterval) clearInterval(room.tickInterval);
          room.tickInterval = setInterval(() => {
            if (!rooms.has(rId!)) { clearInterval(room.tickInterval!); return; }
            room.remaining -= 1;
            if (room.remaining <= 0) {
              if (room.phase === "hide") { room.phase = "seek"; room.remaining = room.seekTime; }
              else if (room.phase === "seek") {
                room.phase = "ended";
                broadcast(rId!, { type: "gameEnded", winner: "hider" });
                clearInterval(room.tickInterval!); room.tickInterval = null; room.started = false;
                return;
              }
            }
            broadcast(rId!, { type: "phaseTick", phase: room.phase, remaining: room.remaining });
          }, 1000);
          broadcast(rId!, { type: "phaseTick", phase: room.phase, remaining: room.remaining });
          break;
        }

        case "playerMove": {
          const rId = client.roomId;
          if (!rId) break;
          broadcast(rId, { type: "playerMove", id: clientId, ...(msg["data"] as object) }, ws);
          break;
        }

        case "playerPose": {
          const rId = client.roomId;
          if (!rId) break;
          broadcast(rId, { type: "playerPose", id: clientId, pose: msg["pose"] }, ws);
          break;
        }

        case "camo": {
          const rId = client.roomId;
          if (!rId) break;
          broadcast(rId, { type: "camo", id: clientId, color: msg["color"] || null, on: !!msg["on"] }, ws);
          break;
        }

        case "hitPlayer": {
          const rId = client.roomId;
          if (!rId) break;
          broadcast(rId, { type: "playerHit", id: clientId, targetId: msg["targetId"] });
          break;
        }

        case "chat": {
          const rId = client.roomId;
          if (!rId) break;
          broadcast(rId, { type: "chat", id: clientId, name: client.name, text: String(msg["text"] || "").slice(0, 200) });
          break;
        }

        // ─── Open Server Slot handling ───
        case "joinOpenSlot": {
          const slotId = msg["slotId"] as string;
          const slot = OPEN_SLOTS.find(s => s.id === slotId);
          if (!slot) { sendTo(ws, { type: "error", msg: "Slot não encontrado" }); break; }

          // Leave previous slot if any
          if (client.openSlotId) {
            const prevSlot = OPEN_SLOTS.find(s => s.id === client.openSlotId);
            if (prevSlot) {
              prevSlot.players.delete(clientId);
              if (prevSlot.players.size < (prevSlot.kind === "bots" ? 1 : 2)) stopSlotCountdown(prevSlot);
            }
          }

          slot.players.set(clientId, { id: clientId, name: client.name || "Jogador", ws });
          client.openSlotId = slotId;

          sendTo(ws, { type: "joinedOpenSlot", slotId, slotInfo: openSlotInfo(slot) });
          broadcastOpenSlotState();

          if (slot.kind === "bots" && slot.players.size >= 1) {
            startSlotCountdown(slot);
          } else if (slot.kind === "multi" && slot.players.size >= 2) {
            startSlotCountdown(slot);
          }
          break;
        }

        case "leaveOpenSlot": {
          const slotId = client.openSlotId;
          if (!slotId) break;
          const slot = OPEN_SLOTS.find(s => s.id === slotId);
          if (slot) {
            slot.players.delete(clientId);
            if (slot.players.size < (slot.kind === "bots" ? 1 : 2)) stopSlotCountdown(slot);
          }
          client.openSlotId = null;
          broadcastOpenSlotState();
          break;
        }

        case "getOpenSlots":
          sendTo(ws, { type: "openSlotState", slots: OPEN_SLOTS.map(openSlotInfo) });
          break;
      }
    });

    ws.on("close", () => {
      const client = clients.get(ws);
      if (client) {
        if (client.roomId) {
          const room = rooms.get(client.roomId);
          if (room) {
            room.players.delete(clientId);
            if (room.players.size === 0) {
              if (room.tickInterval) { clearInterval(room.tickInterval); room.tickInterval = null; }
              // Only delete non-pending rooms (open-server rooms stay alive for rejoin)
              if (!pendingRejoin.has(client.roomId)) rooms.delete(client.roomId);
            } else {
              if (room.hostId === clientId) room.hostId = room.players.keys().next().value!;
              broadcast(client.roomId, { type: "playerLeft", playerId: clientId, room: roomInfo(room, client.roomId) });
            }
          }
        }
        if (client.openSlotId) {
          const slot = OPEN_SLOTS.find(s => s.id === client.openSlotId);
          if (slot) {
            slot.players.delete(clientId);
            if (slot.players.size < (slot.kind === "bots" ? 1 : 2)) stopSlotCountdown(slot);
            broadcastOpenSlotState();
          }
        }
      }
      clients.delete(ws);
    });
  });

  logger.info("Game WebSocket server attached");
}
