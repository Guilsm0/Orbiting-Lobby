const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = 3001;
const ROOT = __dirname;
const BONECO_PATH = path.join(ROOT, 'boneco.json');
const ANIMATIONS_PATH = path.join(ROOT, 'animations.json');

/* ───────── Boneco global ───────── */
const DEFAULT_BONECO = {
  scale: 1,
  headDiam: 0.62, headH: 0.48, headPX: 0, headPY: 0.69, headPZ: 0,
  torsoW: 0.92, torsoH: 1.1, torsoD: 0.43, torsoPX: 0, torsoPY: -0.1, torsoPZ: 0,
  armLW: 0.48, armLH: 1.1, armLD: 0.4, armLPX: -0.66, armLPY: -0.1, armLPZ: 0,
  armRW: 0.48, armRH: 1.1, armRD: 0.4, armRPX: 0.66, armRPY: -0.1, armRPZ: 0,
  legLW: 0.45, legLH: 1.1, legLD: 0.45, legLPX: -0.23, legLPY: -1.15, legLPZ: 0,
  legRW: 0.45, legRH: 1.1, legRD: 0.45, legRPX: 0.23, legRPY: -1.15, legRPZ: 0,
};

const NUM_LIMITS = {
  scale: [0.1, 5],
  headDiam: [0.05, 5], headH: [0.05, 5],
  torsoW: [0.05, 5], torsoH: [0.05, 5], torsoD: [0.05, 5],
  armLW: [0.05, 5], armLH: [0.05, 5], armLD: [0.05, 5],
  armRW: [0.05, 5], armRH: [0.05, 5], armRD: [0.05, 5],
  legLW: [0.05, 5], legLH: [0.05, 5], legLD: [0.05, 5],
};
const POS_RANGE = [-10, 10];

function loadBoneco() {
  try {
    const raw = fs.readFileSync(BONECO_PATH, 'utf8');
    return Object.assign({}, DEFAULT_BONECO, JSON.parse(raw));
  } catch {
    fs.writeFileSync(BONECO_PATH, JSON.stringify(DEFAULT_BONECO, null, 2));
    return { ...DEFAULT_BONECO };
  }
}

function validateAndMerge(input) {
  if (!input || typeof input !== 'object') throw new Error('payload inválido');
  const out = { ...DEFAULT_BONECO };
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

function saveBoneco(cfg) {
  bonecoCache = cfg;
  fs.writeFileSync(BONECO_PATH, JSON.stringify(cfg, null, 2));
}

/* ───────── Animações globais (animations.json) ───────── */

// Pose de repouso base (gerada dinamicamente para as medidas padrão)
function makeRestPose() {
  const lly = -1.15 + 1.1 / 2; // legLPY + legLH/2 = -0.60
  const lowestFoot = -1.15 - 1.1 / 2; // -1.70
  const rootY = -lowestFoot; // 1.70
  return {
    root_px: 0, root_py: rootY, root_pz: 0, root_rx: 0, root_ry: 0, root_rz: 0,
    head_px: 0, head_py: 0.69, head_pz: 0, head_rx: 0, head_ry: 0, head_rz: 0,
    torso_px: 0, torso_py: -0.10, torso_pz: 0, torso_rx: 0, torso_ry: 0, torso_rz: 0,
    armL_px: -0.66, armL_py: 0.45, armL_pz: 0, armL_rx: 0, armL_ry: 0, armL_rz: 0,
    armR_px: 0.66, armR_py: 0.45, armR_pz: 0, armR_rx: 0, armR_ry: 0, armR_rz: 0,
    legL_px: -0.23, legL_py: lly, legL_pz: 0, legL_rx: 0, legL_ry: 0, legL_rz: 0,
    legR_px: 0.23, legR_py: lly, legR_pz: 0, legR_rx: 0, legR_ry: 0, legR_rz: 0,
    cam1p_px: 0, cam1p_py: rootY + 0.69, cam1p_pz: 0, cam1p_rx: 0, cam1p_ry: 0, cam1p_rz: 0,
    cam3p_px: 0, cam3p_py: rootY + 0.90, cam3p_pz: 2.8, cam3p_rx: -0.28, cam3p_ry: 3.14, cam3p_rz: 0,
    camera_px: 5.0, camera_py: 3.8, camera_pz: 7.5, camera_rx: -0.45, camera_ry: 0.58, camera_rz: 0,
  };
}

function makeAnim(duration, loop, camera, keyframes) {
  return { duration, loop, camera, keyframes };
}

function buildDefaultAnimations() {
  const R = makeRestPose();
  const lly = R.legL_py;
  const rootY = R.root_py;

  // Idle: leve respiração no tronco (2s, loop)
  const idle = makeAnim(2.0, true, 'cam3p', [
    { time: 0.0, values: { ...R } },
    { time: 1.0, values: { ...R, torso_py: -0.07, head_py: 0.72 } },
    { time: 2.0, values: { ...R } },
  ]);

  // Andar: braços e pernas alternados (1s, loop)
  const walk = makeAnim(1.0, true, 'cam3p', [
    { time: 0.0, values: { ...R, armL_rx: -0.5, armR_rx: 0.5, legL_rx: 0.35, legR_rx: -0.35 } },
    { time: 0.5, values: { ...R, armL_rx: 0.5, armR_rx: -0.5, legL_rx: -0.35, legR_rx: 0.35 } },
    { time: 1.0, values: { ...R, armL_rx: -0.5, armR_rx: 0.5, legL_rx: 0.35, legR_rx: -0.35 } },
  ]);

  // Correr: movimento mais exagerado (0.5s, loop)
  const run = makeAnim(0.5, true, 'cam3p', [
    { time: 0.0, values: { ...R, armL_rx: -0.85, armR_rx: 0.85, legL_rx: 0.65, legR_rx: -0.65, root_py: rootY + 0.05 } },
    { time: 0.25, values: { ...R, armL_rx: 0.85, armR_rx: -0.85, legL_rx: -0.65, legR_rx: 0.65, root_py: rootY + 0.10 } },
    { time: 0.5, values: { ...R, armL_rx: -0.85, armR_rx: 0.85, legL_rx: 0.65, legR_rx: -0.65, root_py: rootY + 0.05 } },
  ]);

  // Atirar: braços levantam para frente (1.5s, sem loop)
  const shoot = makeAnim(1.5, false, 'cam1p', [
    { time: 0.0, values: { ...R } },
    { time: 0.4, values: { ...R, armL_rx: -1.2, armR_rx: -1.2 } },
    { time: 1.1, values: { ...R, armL_rx: -1.2, armR_rx: -1.2 } },
    { time: 1.5, values: { ...R } },
  ]);

  // Pular: agacha → salta → pousa (1.2s, sem loop)
  const jump = makeAnim(1.2, false, 'cam3p', [
    { time: 0.0, values: { ...R } },
    { time: 0.2, values: { ...R, root_py: rootY - 0.25, legL_rx: 0.6, legR_rx: 0.6, armL_rx: 0.3, armR_rx: 0.3 } },
    { time: 0.45, values: { ...R, root_py: rootY + 0.55, legL_rx: -0.2, legR_rx: -0.2, armL_rx: -0.5, armR_rx: -0.5 } },
    { time: 0.85, values: { ...R, root_py: rootY - 0.15, legL_rx: 0.4, legR_rx: 0.4 } },
    { time: 1.2, values: { ...R } },
  ]);

  // Agachar: baixa o personagem (0.5s, sem loop)
  const crouch = makeAnim(0.5, false, 'cam3p', [
    { time: 0.0, values: { ...R } },
    { time: 0.5, values: {
        ...R,
        root_py: rootY - 0.45,
        legL_rx: 1.1, legR_rx: 1.1,
        legL_py: lly + 0.2, legR_py: lly + 0.2,
        torso_py: -0.30,
      }
    },
  ]);

  return { idle, walk, run, shoot, jump, crouch };
}

function loadAnimations() {
  try {
    const raw = fs.readFileSync(ANIMATIONS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    // garante que as 6 animações padrão existem
    const defaults = buildDefaultAnimations();
    for (const name of Object.keys(defaults)) {
      if (!parsed[name]) parsed[name] = defaults[name];
    }
    return parsed;
  } catch {
    const defaults = buildDefaultAnimations();
    fs.writeFileSync(ANIMATIONS_PATH, JSON.stringify(defaults, null, 2));
    return defaults;
  }
}

function validateAnimation(input) {
  if (!input || typeof input !== 'object') throw new Error('animação inválida');
  const name = String(input.name || '').trim();
  if (!name || name.length > 32) throw new Error('nome inválido');
  if (!Array.isArray(input.keyframes)) throw new Error('keyframes deve ser array');
  if (input.keyframes.length > 200) throw new Error('máximo 200 keyframes');
  const duration = Number(input.duration);
  if (!Number.isFinite(duration) || duration <= 0 || duration > 60) throw new Error('duration inválida');
  const loop = !!input.loop;
  const camera = ['cam1p', 'cam3p', 'none'].includes(input.camera) ? input.camera : 'cam3p';
  // valida cada keyframe minimamente
  for (const kf of input.keyframes) {
    if (typeof kf.time !== 'number' || !kf.values || typeof kf.values !== 'object') {
      throw new Error('keyframe malformado');
    }
  }
  return { name, duration, loop, camera, keyframes: input.keyframes };
}

let animationsCache = loadAnimations();

function saveAnimations(data) {
  animationsCache = data;
  fs.writeFileSync(ANIMATIONS_PATH, JSON.stringify(data, null, 2));
}

/* ───────── HTTP server ───────── */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.mjs':  'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg':  'image/svg+xml',
  '.mp3':  'audio/mpeg',
  '.wav':  'audio/wav',
  '.ico':  'image/x-icon',
};

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(obj));
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/' || urlPath === '') urlPath = '/index.html';
  const safe = path.normalize(urlPath).replace(/^([/\\])+/, '');
  const filePath = path.join(ROOT, safe);
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; if (body.length > 5e5) req.destroy(); });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = (req.url || '/').split('?')[0];

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  /* ── Boneco ── */
  if (url === '/boneco.json' && req.method === 'GET') {
    return sendJson(res, 200, bonecoCache);
  }
  if (url === '/boneco.json' && req.method === 'POST') {
    const body = await readBody(req);
    try {
      const input = JSON.parse(body);
      const cfg = validateAndMerge(input);
      saveBoneco(cfg);
      broadcastAll({ type: 'bonecoUpdated', data: cfg });
      console.log('[BONECO] Atualizado pelo Editor');
      return sendJson(res, 200, { ok: true, data: cfg });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: String(e.message || e) });
    }
  }

  /* ── Animações ── */
  if (url === '/animations.json' && req.method === 'GET') {
    return sendJson(res, 200, animationsCache);
  }
  if (url === '/animations.json' && req.method === 'POST') {
    const body = await readBody(req);
    try {
      const input = JSON.parse(body);
      const anim = validateAnimation(input);
      const updated = { ...animationsCache, [anim.name]: anim };
      saveAnimations(updated);
      broadcastAll({ type: 'animationUpdated', name: anim.name, data: anim });
      console.log(`[ANIM] "${anim.name}" salva (${anim.keyframes.length} keyframes)`);
      return sendJson(res, 200, { ok: true, name: anim.name });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: String(e.message || e) });
    }
  }

  return serveStatic(req, res);
});

/* ───────── WebSocket ───────── */
const wss = new WebSocketServer({ server });
const rooms = new Map();
const clients = new Map();
let nextId = 1;

function genId() { return String(nextId++); }
function genRoomId() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }

function broadcast(roomId, msg, excludeWs = null) {
  const room = rooms.get(roomId);
  if (!room) return;
  const data = JSON.stringify(msg);
  for (const [, pdata] of room.players) {
    if (pdata.ws !== excludeWs) {
      try { pdata.ws.send(data); } catch {}
    }
  }
}

function broadcastAll(msg) {
  const data = JSON.stringify(msg);
  for (const ws of wss.clients) {
    if (ws.readyState === 1) { try { ws.send(data); } catch {} }
  }
}

function sendTo(ws, msg) {
  try { ws.send(JSON.stringify(msg)); } catch {}
}

function roomInfo(room, roomId) {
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

wss.on('connection', (ws) => {
  const clientId = genId();
  clients.set(ws, { id: clientId, name: null, roomId: null });
  sendTo(ws, { type: 'connected', id: clientId });
  sendTo(ws, { type: 'bonecoSnapshot', data: bonecoCache });
  sendTo(ws, { type: 'animationsSnapshot', data: animationsCache });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const client = clients.get(ws);
    if (!client) return;

    switch (msg.type) {
      case 'setName':
        client.name = String(msg.name).slice(0, 24) || 'Jogador';
        break;

      case 'getBoneco':
        sendTo(ws, { type: 'bonecoSnapshot', data: bonecoCache });
        break;

      case 'setBoneco': {
        try {
          const cfg = validateAndMerge(msg.data || {});
          saveBoneco(cfg);
          broadcastAll({ type: 'bonecoUpdated', data: cfg });
        } catch (e) {
          sendTo(ws, { type: 'error', msg: 'Boneco inválido: ' + e.message });
        }
        break;
      }

      case 'getAnimations':
        sendTo(ws, { type: 'animationsSnapshot', data: animationsCache });
        break;

      case 'setAnimation': {
        try {
          const anim = validateAnimation(msg.data || {});
          const updated = { ...animationsCache, [anim.name]: anim };
          saveAnimations(updated);
          broadcastAll({ type: 'animationUpdated', name: anim.name, data: anim });
          console.log(`[ANIM WS] "${anim.name}" salva`);
        } catch (e) {
          sendTo(ws, { type: 'error', msg: 'Animação inválida: ' + e.message });
        }
        break;
      }

      case 'listRooms': {
        const list = [...rooms.entries()].map(([id, r]) => roomInfo(r, id));
        sendTo(ws, { type: 'roomList', rooms: list });
        break;
      }

      case 'createRoom': {
        const roomId = genRoomId();
        const room = {
          name: String(msg.name || 'Sala').slice(0, 32),
          password: msg.password || null,
          maxPlayers: Math.max(2, Math.min(20, parseInt(msg.maxPlayers) || 10)),
          hideTime: Math.max(10, Math.min(120, parseInt(msg.hideTime) || 30)),
          seekTime: Math.max(30, Math.min(600, parseInt(msg.seekTime) || 180)),
          worldBoundsMin: Math.max(50, Math.min(500, parseInt(msg.worldBoundsMin) || 100)),
          worldBoundsMax: Math.max(200, Math.min(2000, parseInt(msg.worldBoundsMax) || 500)),
          hostId: clientId,
          players: new Map(),
          started: false,
          phase: 'lobby',
          remaining: 0,
          tickInterval: null,
        };
        room.players.set(clientId, { id: clientId, name: client.name || 'Host', ws });
        rooms.set(roomId, room);
        client.roomId = roomId;
        sendTo(ws, { type: 'roomCreated', roomId, room: roomInfo(room, roomId) });
        console.log(`[ROOM] Criada: ${roomId} — "${room.name}"`);
        break;
      }

      case 'joinRoom': {
        const room = rooms.get(msg.roomId);
        if (!room) { sendTo(ws, { type: 'error', msg: 'Sala não encontrada' }); break; }
        if (room.players.size >= room.maxPlayers) { sendTo(ws, { type: 'error', msg: 'Sala cheia' }); break; }
        if (room.password && msg.password !== room.password) { sendTo(ws, { type: 'error', msg: 'Senha incorreta' }); break; }
        if (room.started) { sendTo(ws, { type: 'error', msg: 'Partida já iniciada' }); break; }
        room.players.set(clientId, { id: clientId, name: client.name || 'Jogador', ws });
        client.roomId = msg.roomId;
        sendTo(ws, { type: 'joinedRoom', roomId: msg.roomId, room: roomInfo(room, msg.roomId) });
        broadcast(msg.roomId, { type: 'playerJoined', player: { id: clientId, name: client.name }, room: roomInfo(room, msg.roomId) }, ws);
        break;
      }

      case 'leaveRoom': {
        const roomId = client.roomId;
        if (!roomId) break;
        const room = rooms.get(roomId);
        if (room) {
          room.players.delete(clientId);
          if (room.players.size === 0) {
            if (room.tickInterval) { clearInterval(room.tickInterval); room.tickInterval = null; }
            rooms.delete(roomId);
          } else {
            if (room.hostId === clientId) room.hostId = room.players.keys().next().value;
            broadcast(roomId, { type: 'playerLeft', playerId: clientId, room: roomInfo(room, roomId) });
          }
        }
        client.roomId = null;
        break;
      }

      case 'startGame': {
        const roomId = client.roomId;
        const room = rooms.get(roomId);
        if (!room || room.hostId !== clientId) break;
        room.started = true;
        const playerIds = [...room.players.keys()];
        const seekerId = playerIds[Math.floor(Math.random() * playerIds.length)];
        const roles = {};
        for (const pid of playerIds) roles[pid] = pid === seekerId ? 'seeker' : 'hider';
        room.roles = roles;
        broadcast(roomId, {
          type: 'gameStarted', roles,
          hideTime: room.hideTime, seekTime: room.seekTime,
          worldBoundsMin: room.worldBoundsMin, worldBoundsMax: room.worldBoundsMax,
          seed: Math.random().toString(36).slice(2, 8),
        });
        room.phase = 'hide';
        room.remaining = room.hideTime;
        if (room.tickInterval) clearInterval(room.tickInterval);
        room.tickInterval = setInterval(() => {
          if (!rooms.has(roomId)) { clearInterval(room.tickInterval); return; }
          room.remaining -= 1;
          if (room.remaining <= 0) {
            if (room.phase === 'hide') { room.phase = 'seek'; room.remaining = room.seekTime; }
            else if (room.phase === 'seek') {
              room.phase = 'ended';
              broadcast(roomId, { type: 'gameEnded', winner: 'hider' });
              clearInterval(room.tickInterval); room.tickInterval = null; room.started = false;
              return;
            }
          }
          broadcast(roomId, { type: 'phaseTick', phase: room.phase, remaining: room.remaining });
        }, 1000);
        broadcast(roomId, { type: 'phaseTick', phase: room.phase, remaining: room.remaining });
        break;
      }

      case 'playerMove': {
        const roomId = client.roomId;
        if (!roomId) break;
        broadcast(roomId, { type: 'playerMove', id: clientId, ...msg.data }, ws);
        break;
      }

      case 'playerPose': {
        const roomId = client.roomId;
        if (!roomId) break;
        broadcast(roomId, { type: 'playerPose', id: clientId, pose: msg.pose }, ws);
        break;
      }

      case 'camo': {
        const roomId = client.roomId;
        if (!roomId) break;
        broadcast(roomId, { type: 'camo', id: clientId, color: msg.color || null, on: !!msg.on }, ws);
        break;
      }

      case 'hitPlayer': {
        const roomId = client.roomId;
        if (!roomId) break;
        broadcast(roomId, { type: 'playerHit', id: clientId, targetId: msg.targetId });
        break;
      }

      case 'chat': {
        const roomId = client.roomId;
        if (!roomId) break;
        broadcast(roomId, { type: 'chat', id: clientId, name: client.name, text: String(msg.text).slice(0, 200) });
        break;
      }
    }
  });

  ws.on('close', () => {
    const client = clients.get(ws);
    if (client?.roomId) {
      const room = rooms.get(client.roomId);
      if (room) {
        room.players.delete(client.id);
        if (room.players.size === 0) {
          if (room.tickInterval) { clearInterval(room.tickInterval); room.tickInterval = null; }
          rooms.delete(client.roomId);
        } else {
          if (room.hostId === client.id) room.hostId = room.players.keys().next().value;
          broadcast(client.roomId, { type: 'playerLeft', playerId: client.id, room: roomInfo(room, client.roomId) });
        }
      }
    }
    clients.delete(ws);
  });
});

server.listen(PORT, () => {
  console.log(`Servidor HTTP + WebSocket rodando na porta ${PORT}`);
  console.log(`  Jogo:     http://SEU_IP:${PORT}/`);
  console.log(`  Editor:   http://SEU_IP:${PORT}/editor.html`);
  console.log(`  Animator: http://SEU_IP:${PORT}/animator.html`);
});
