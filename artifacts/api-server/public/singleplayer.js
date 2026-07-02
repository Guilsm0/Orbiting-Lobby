import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SP = {
  active:false, cfg:null, phase:'idle', timer:0,
  flashTimer:0, flashing:false, flashElapsed:0,
  initialHiderCount:0, remainingHiders:0,
  bots:new Map(),                // id -> botRec
  endTriggered:false,
  humanRole:'hider', humanCamouflaged:false, humanCamoColor:null,
  inSeekerView:false, seekerViewIdx:0, savedCam:null,
  ctx:null,
  toastTimer:null,
};
window._SP = SP;

const DIFF = {
  easy:    { detectMul:0.55, scanRange:34, shootRange:11, hiderReact:0.45, hiderCamoOk:0.7, scanFov:0.55 },
  medium:  { detectMul:0.85, scanRange:46, shootRange:13, hiderReact:0.70, hiderCamoOk:0.85, scanFov:0.65 },
  hard:    { detectMul:1.20, scanRange:58, shootRange:16, hiderReact:0.95, hiderCamoOk:0.95, scanFov:0.75 },
};

/* ─── Utilidades ─── */
function rand(a,b){ return a + Math.random()*(b-a); }
function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
function dist2D(x1,z1,x2,z2){ const dx=x2-x1, dz=z2-z1; return Math.sqrt(dx*dx+dz*dz); }

/* Verifica linha de visão entre dois pontos no plano XZ
   contra obstáculos (árvores) da grade de colisão */
function losClear(world, ax, az, bx, bz){
  const dx=bx-ax, dz=bz-az, len=Math.sqrt(dx*dx+dz*dz);
  if(len<0.5) return true;
  const nx=dx/len, nz=dz/len;
  // Amostragem ao longo do segmento
  const samples = Math.min(28, Math.max(6, Math.floor(len/2.2)));
  for(let s=1; s<samples; s++){
    const f = s/samples;
    const px = ax + dx*f, pz = az + dz*f;
    const cols = world.getCollisionsNear(px, pz, 2.4);
    for(const c of cols){
      if(c.radius < 0.34) continue; // só arbustos pequenos não bloqueiam visão
      const cd = dist2D(c.x, c.z, px, pz);
      if(cd < c.radius * 0.85) return false;
    }
  }
  return true;
}

/* Procura um ponto de esconderijo próximo a uma árvore/arbusto */
function findHidingSpot(world, originX, originZ, maxRadius){
  for(let attempt=0; attempt<26; attempt++){
    const ang = Math.random()*Math.PI*2;
    const r = rand(8, maxRadius);
    const x = originX + Math.cos(ang)*r;
    const z = originZ + Math.sin(ang)*r;
    // Distância da origem do mundo
    if(Math.sqrt(x*x+z*z) > world.boundsMax-6) continue;
    const cols = world.getCollisionsNear(x,z, 6);
    // Quer encostar a uma cobertura média/grande
    let near = null;
    for(const c of cols){ if(c.radius>=0.32 && dist2D(c.x,c.z,x,z) < 4){ near = c; break; } }
    if(!near) continue;
    // Aproxima do tronco
    const dxv = x-near.x, dzv = z-near.z, m=Math.sqrt(dxv*dxv+dzv*dzv)||1;
    return { x: near.x + (dxv/m)*(near.radius+0.9), z: near.z + (dzv/m)*(near.radius+0.9) };
  }
  // fallback: ponto aleatório dentro do mapa
  const ang = Math.random()*Math.PI*2;
  const r = rand(15, Math.min(60, world.boundsMax-8));
  return { x: Math.cos(ang)*r, z: Math.sin(ang)*r };
}

/* ─── Aviso flutuante (toast) ─── */
function spToast(msg, duration=2200){
  const el = $('sp-toast');
  if(el) {
    el.textContent = msg;
    el.classList.add('show');
    if(SP.toastTimer) clearTimeout(SP.toastTimer);
    SP.toastTimer = setTimeout(()=> el.classList.remove('show'), duration);
  }
}

/* ─── HUD timer / contadores ─── */
function updateTimerHUD(){
  const t = $('sp-timer'); if(!t) return;
  t.classList.toggle('active', SP.active && SP.phase !== 'ended');
  t.classList.toggle('seek-phase', SP.phase==='seek');
  const phaseLabel = SP.phase==='hide' ? 'Esconder' : (SP.phase==='seek' ? 'Buscar' : '—');
  $('sp-timer-phase').textContent = phaseLabel;
  const sec = Math.max(0, Math.ceil(SP.timer));
  const mm = Math.floor(sec/60), ss = sec%60;
  $('sp-timer-time').textContent = `${mm}:${ss.toString().padStart(2,'0')}`;
}
function updateHidersBadge(){
  const b = $('sp-hiders-badge'); if(!b) return;
  b.classList.toggle('show', SP.active && SP.phase==='seek');
  $('sp-hiders-count').textContent = SP.remainingHiders;
}

/* ─── Spawn de bots ─── */
let _botCounter = 0;
function spawnBot(role){
  const id = `bot_${++_botCounter}`;
  if(typeof window._spawnRemotePlayer !== 'function') return null;
  window._spawnRemotePlayer(id);
  const item = SP.ctx.otherPlayers.get(id);
  if(!item) return null;

  // Posição inicial
  const ang = Math.random()*Math.PI*2;
  const r = role==='seeker' ? rand(10, 20) : rand(18, 38);
  const sx = Math.cos(ang)*r, sz = Math.sin(ang)*r;
  const sy = SP.ctx.world.heightFn(sx, sz) + 1.65; // y reportado é altura câmera
  item.targetPos.set(sx, sy, sz);
  item.currentPos.set(sx, sy-1.65, sz);
  item.targetYaw = Math.random()*Math.PI*2;
  item.currentYaw = item.targetYaw;
  item.initialized = true;

  // Cor base do bot
  if(role==='seeker'){
    item.material.color.setHex(0xc8381a);
  } else {
    item.material.color.setHex(0xD8D8D8);
  }

  const bot = {
    id, role, isAlive:true,
    item,
    targetSpot: null, arriveTimer: 0,
    state: role==='seeker' ? 'idle' : 'goToSpot',
    pose: 'EmPe',
    camouflaged:false, camoColor:null,
    actionTimer: rand(0.5, 2.0),
    detectionScore: 0, lockedTargetId: null,
    aimTimer: 0,
    seekerYawTarget: Math.random()*Math.PI*2,
    wanderTimer: 0,
    fleeTimer: 0,
  };
  SP.bots.set(id, bot);
  return bot;
}

function despawnBotVisual(bot){
  const item = SP.ctx.otherPlayers.get(bot.id);
  if(item && item.modelo){
    SP.ctx.scene.remove(item.modelo);
  }
  SP.ctx.otherPlayers.delete(bot.id);
}

/* ─── Iniciar Singleplayer ─── */
async function initSingleplayer(cfg){
  let tries = 80;
  while(!window._gameCtx && tries-->0) await sleep(60);
  if(!window._gameCtx){ console.error('[SP] gameCtx not ready'); return; }
  SP.ctx = window._gameCtx;
  SP.cfg = cfg;
  SP.active = true;
  SP.phase = 'hide';
  SP.timer = cfg.hideTime;
  SP.flashTimer = cfg.flashInterval;
  SP.flashing = false; SP.flashElapsed = 0;
  SP.bots.clear();
  SP.endTriggered = false;
  SP.humanRole = 'hider';
  SP.humanCamouflaged = false;
  SP.humanCamoColor = null;
  SP.inSeekerView = false;
  SP.seekerViewIdx = 0;
  SP.savedCam = null;
  SP.initialHiderCount = cfg.hiderBots + 1;
  SP.remainingHiders = cfg.hiderBots + 1;
  _botCounter = 0;

  // Cria bots
  for(let i=0;i<cfg.hiderBots;i++) spawnBot('hider');
  for(let i=0;i<cfg.seekerBots;i++) spawnBot('seeker');

  // Mostra HUD
  $('camo-btn').classList.add('show');
  $('camo-btn').classList.add('ready');
  $('seeker-view-btn').classList.add('show');
  updateTimerHUD();
  updateHidersBadge();

  // Hide fire-button for hider (mantém regra do jogo base)
  setLocalRoleUI('hider');

  // Hook frame & shoot handler
  window._spOnFrame = onFrame;
  window._spOnHumanHit = onHumanHit;

  spToast(`🌿 Esconda-se! ${cfg.hideTime}s — dificuldade ${cfg.difficulty.toUpperCase()}`);
}

/* ─── Atualiza UI do papel local ─── */
function setLocalRoleUI(role){
  SP.humanRole = role;
  window.myRole = role;
  const badge = $('role-badge');
  if(badge) badge.innerHTML = role==='seeker' ? '🔴 Buscador' : '🟢 Escondedor';
  const fb = $('fire-button');
  if(fb){
    if(role==='seeker'){ fb.textContent='🔫'; fb.classList.remove('hider'); }
    else { fb.textContent=''; fb.classList.add('hider'); }
  }
  if(window._fpGroup) window._fpGroup.visible = (role==='seeker');
  // Camo só pra hider
  $('camo-btn').classList.toggle('show', SP.active && role==='hider');
}

/* ─── Aplica camuflagem visual no jogador (boneco) ─── */
function applyCamoToBot(bot){
  if(!bot || !bot.item || !bot.item.material) return;
  if(!bot.camoColor){
    // Cor \"do chão\" — mistura entre verde escuro e marrom
    const blend = Math.random();
    const r = 0.18*blend + 0.32*(1-blend);
    const g = 0.32*blend + 0.18*(1-blend);
    const b = 0.14;
    bot.camoColor = new THREE.Color(r,g,b);
  }
  bot.item.material.color.copy(bot.camoColor);
  bot.camouflaged = true;
}
function clearCamoVisual(bot){
  if(!bot || !bot.item || !bot.item.material) return;
  if(bot.role==='seeker') bot.item.material.color.setHex(0xc8381a);
  else bot.item.material.color.setHex(0xD8D8D8);
}

/* ─── Loop principal (chamado pelo motor) ─── */
function onFrame(dt){
  if(!SP.active) return;
  if(SP.phase==='ended') return;

  // Timer principal
  SP.timer -= dt;
  if(SP.phase==='hide' && SP.timer<=0){
    startSeekPhase();
  } else if(SP.phase==='seek' && SP.timer<=0){
    endGame(true, 'O tempo do buscador acabou!');
    return;
  }
  updateTimerHUD();

  // Flash event durante seek
  if(SP.phase==='seek'){
    if(SP.flashing){
      SP.flashElapsed += dt;
      if(SP.flashElapsed >= SP.cfg.flashDuration){
        endFlash();
      }
    } else {
      SP.flashTimer -= dt;
      // Aviso de flash quando faltam 3s
      const warn = $('sp-flash-warn');
      if(SP.flashTimer<=3 && SP.flashTimer>0){
        warn.classList.add('show');
        $('sp-flash-cd').textContent = Math.ceil(SP.flashTimer);
      } else {
        warn.classList.remove('show');
      }
      if(SP.flashTimer<=0) startFlash();
    }
  }

  // AI dos bots
  for(const bot of SP.bots.values()){
    if(!bot.isAlive) continue;
    if(bot.role==='hider') updateHiderBot(bot, dt);
    else updateSeekerBot(bot, dt);
  }

  // Câmera em visão buscador
  if(SP.inSeekerView){
    const seekers = activeSeekers();
    if(seekers.length===0){ exitSeekerView(); }
    else {
      const idx = SP.seekerViewIdx % seekers.length;
      const sb = seekers[idx];
      const it = sb.item;
      const tx = it.targetPos.x, tz = it.targetPos.z;
      const ty = it.targetPos.y; // y já é altura da câmera
      SP.ctx.camera.position.set(tx, ty, tz);
      const yaw = it.targetYaw;
      SP.ctx.camera.rotation.order='YXZ';
      SP.ctx.camera.rotation.y = yaw;
      SP.ctx.camera.rotation.x = 0;
    }
  }

  updateHidersBadge();
}

function activeSeekers(){
  const arr = [];
  for(const b of SP.bots.values()){ if(b.role==='seeker' && b.isAlive) arr.push(b); }
  return arr;
}
function activeHiderBots(){
  const arr = [];
  for(const b of SP.bots.values()){ if(b.role==='hider' && b.isAlive) arr.push(b); }
  return arr;
}

/* ─── Transição para fase de busca ─── */
function startSeekPhase(){
  SP.phase = 'seek';
  SP.timer = SP.cfg.seekTime;
  SP.flashTimer = SP.cfg.flashInterval;
  spToast(`🔍 Os buscadores começaram a procurar! ${SP.cfg.seekTime}s`, 2800);
  // Aplica lentidão no jogador escondedor (drástica)
  applyHiderSlow(true);
  // Bots hiders já se camuflaram automaticamente (no momento que se posicionaram).
  // Tornam-se imóveis (Deitando) durante a busca.
  for(const bot of activeHiderBots()){
    bot.state = 'hidden';
    bot.pose = 'Deitando';
    bot.item.currentPose = 'Deitando';
    bot.item.isMoving = false;
  }
}

/* ─── Lentidão / força do escondedor humano ─── */
function applyHiderSlow(slow){
  const c = SP.ctx?.controls;
  if(!c) return;
  if(slow){
    if(!c._spOrigSpeed){ c._spOrigSpeed = true; }
    c._SP_SLOW = true;
  } else {
    c._SP_SLOW = false;
  }
}

/* ─── Flash event ─── */
function startFlash(){
  SP.flashing = true; SP.flashElapsed = 0;
  $('sp-flash-overlay').classList.add('flashing');
  $('sp-flash-warn').classList.remove('show');
  // Limpa camuflagem visual de todos os hiders (brilho branco)
  for(const bot of SP.bots.values()){
    if(bot.role!=='hider' || !bot.isAlive) continue;
    if(bot.item && bot.item.material){
      bot._preFlashColor = bot.item.material.color.clone();
      bot.item.material.color.setHex(0xffffff);
    }
  }
  // Camuflagem do humano também é exposta visualmente (overlay branco já cobre tudo)
  SP.humanFlashExposed = true;
}
function endFlash(){
  SP.flashing = false; SP.flashElapsed = 0;
  SP.flashTimer = SP.cfg.flashInterval;
  $('sp-flash-overlay').classList.remove('flashing');
  // Após flash: pintura de camuflagem volta ao normal automaticamente
  for(const bot of SP.bots.values()){
    if(bot.role!=='hider' || !bot.isAlive) continue;
    if(bot.camouflaged && bot.camoColor && bot.item.material){
      bot.item.material.color.copy(bot.camoColor);
    } else if(bot._preFlashColor && bot.item.material){
      bot.item.material.color.copy(bot._preFlashColor);
    }
    bot._preFlashColor = null;
  }
  SP.humanFlashExposed = false;
}

/* ─── AI Hider Bot ─── */
function updateHiderBot(bot, dt){
  const world = SP.ctx.world;
  const item = bot.item;

  if(SP.phase==='hide'){
    if(bot.state==='goToSpot' && !bot.targetSpot){
      bot.targetSpot = findHidingSpot(world, item.targetPos.x, item.targetPos.z, 35);
      bot.arriveTimer = 0;
    }
    if(bot.state==='goToSpot'){
      moveBotToward(bot, bot.targetSpot.x, bot.targetSpot.z, dt, 2.8);
      const d = dist2D(item.targetPos.x, item.targetPos.z, bot.targetSpot.x, bot.targetSpot.z);
      if(d < 1.0){
        bot.state = 'settling';
        item.isMoving = false;
        bot.arriveTimer = 0.2;
        bot.pose = 'Deitando';
        item.currentPose = 'Deitando';
      }
    } else if(bot.state==='settling'){
      bot.arriveTimer -= dt;
      if(bot.arriveTimer<=0){
        // Aplica camuflagem (precisão depende da dificuldade)
        const okProb = DIFF[SP.cfg.difficulty].hiderCamoOk;
        if(Math.random() < okProb){
          applyCamoToBot(bot);
        } else {
          // Camuflagem fraca: aplica tom genérico
          bot.camoColor = new THREE.Color(0.35, 0.35, 0.28);
          applyCamoToBot(bot);
          bot.camouflaged = false; // contava como camo \"ruim\"
        }
        bot.state = 'hidden';
      }
    }
  } else if(SP.phase==='seek'){
    // Fica deitado/parado. Se um seeker vem muito perto e olhar pra ele, talvez fugir.
    const seekers = activeSeekers();
    let threat = null, minD = 999;
    for(const s of seekers){
      const d = dist2D(item.targetPos.x, item.targetPos.z, s.item.targetPos.x, s.item.targetPos.z);
      if(d<minD){ minD=d; threat=s; }
    }
    const react = DIFF[SP.cfg.difficulty].hiderReact;
    if(threat && minD < 6 && Math.random() < react*dt*0.7){
      // tenta fugir 1 vez
      if(bot.fleeTimer<=0){
        bot.fleeTimer = 2.5;
        bot.pose = 'EmPe';
        item.currentPose = 'EmPe';
        bot.state = 'fleeing';
        // novo alvo afastando do threat
        const dx = item.targetPos.x - threat.item.targetPos.x;
        const dz = item.targetPos.z - threat.item.targetPos.z;
        const m = Math.sqrt(dx*dx+dz*dz)||1;
        bot.targetSpot = {
          x: item.targetPos.x + (dx/m)*14,
          z: item.targetPos.z + (dz/m)*14,
        };
      }
    }
    if(bot.state==='fleeing'){
      moveBotToward(bot, bot.targetSpot.x, bot.targetSpot.z, dt, 1.8); // lento por estar em seek
      bot.fleeTimer -= dt;
      if(bot.fleeTimer<=0){
        bot.state = 'hidden';
        bot.pose = 'Deitando';
        item.currentPose = 'Deitando';
        item.isMoving = false;
      }
    }
  }
}

/* ─── Movimentação genérica de um bot ─── */
function moveBotToward(bot, tx, tz, dt, speed){
  const item = bot.item;
  const dx = tx - item.targetPos.x;
  const dz = tz - item.targetPos.z;
  const d = Math.sqrt(dx*dx+dz*dz);
  if(d<0.05) return;
  const nx = dx/d, nz = dz/d;
  // Colisões básicas com árvores
  let mvx = nx*speed*dt, mvz = nz*speed*dt;
  const cols = SP.ctx.world.getCollisionsNear(item.targetPos.x, item.targetPos.z, 1.5);
  for(const c of cols){
    const ndx = (item.targetPos.x + mvx) - c.x;
    const ndz = (item.targetPos.z + mvz) - c.z;
    const nd = Math.sqrt(ndx*ndx+ndz*ndz)||0.001;
    const minD = c.radius + 0.55;
    if(nd < minD){
      const push = (minD-nd)/nd;
      mvx += ndx*push; mvz += ndz*push;
    }
  }
  let nx2 = item.targetPos.x + mvx;
  let nz2 = item.targetPos.z + mvz;
  // Limites do mundo
  const dd = Math.sqrt(nx2*nx2 + nz2*nz2);
  if(dd > SP.ctx.world.boundsMax - 2){
    const sc = (SP.ctx.world.boundsMax-2)/dd;
    nx2 *= sc; nz2 *= sc;
  }
  item.targetPos.x = nx2;
  item.targetPos.z = nz2;
  item.targetPos.y = SP.ctx.world.heightFn(nx2, nz2) + 1.65;
  item.targetYaw = Math.atan2(dx, dz);
  item.isMoving = true;
}

/* ─── AI Seeker Bot ─── */
function updateSeekerBot(bot, dt){
  const item = bot.item;
  const world = SP.ctx.world;
  const D = DIFF[SP.cfg.difficulty];

  if(SP.phase==='hide'){
    // Espera (gira lentamente, olha em volta — sem buscar ainda)
    item.targetYaw += dt*0.5;
    item.isMoving = false;
    bot.pose = 'EmPe';
    item.currentPose = 'EmPe';
    return;
  }

  // Fase seek
  // 1) Procura visíveis (humano + bots hiders)
  const cands = [];
  // humano
  if(SP.humanRole==='hider'){
    cands.push({
      id:'_human_',
      x: SP.ctx.controls.pos.x, z: SP.ctx.controls.pos.z,
      camouflaged: SP.humanCamouflaged && !SP.flashing,
      pose: window._currentPose || 'EmPe',
    });
  }
  for(const hb of activeHiderBots()){
    cands.push({
      id: hb.id,
      x: hb.item.targetPos.x, z: hb.item.targetPos.z,
      camouflaged: hb.camouflaged && !SP.flashing,
      pose: hb.pose,
    });
  }

  let bestTarget = null, bestScore = -1;
  for(const c of cands){
    const d = dist2D(item.targetPos.x, item.targetPos.z, c.x, c.z);
    if(d > D.scanRange) continue;
    // FOV: ângulo entre yaw do seeker e direção até o alvo
    const dirAng = Math.atan2(c.x - item.targetPos.x, c.z - item.targetPos.z);
    let dyaw = dirAng - item.targetYaw;
    while(dyaw > Math.PI) dyaw -= Math.PI*2;
    while(dyaw < -Math.PI) dyaw += Math.PI*2;
    const fovMax = Math.PI * D.scanFov;
    if(Math.abs(dyaw) > fovMax) continue;
    if(!losClear(world, item.targetPos.x, item.targetPos.z, c.x, c.z)) continue;
    // Score: melhor = mais próximo e centro do FOV
    let score = (D.scanRange - d) * (1 - Math.abs(dyaw)/fovMax);
    if(c.camouflaged) score *= 0.35;
    if(c.pose==='Deitando') score *= 0.7;
    if(SP.flashing) score *= 2.2; // tudo brilhando ⇒ fácil de ver
    if(score > bestScore){ bestScore = score; bestTarget = c; }
  }

  if(bestTarget){
    bot.detectionScore += dt * D.detectMul * (bestScore/30 + 0.4);
    bot.lockedTargetId = bestTarget.id;
  } else {
    bot.detectionScore = Math.max(0, bot.detectionScore - dt*0.4);
    bot.lockedTargetId = null;
  }

  // Estado: caça (detecção alta) ou patrulha (baixa)
  const huntThreshold = 1.0;
  if(bot.detectionScore >= huntThreshold && bestTarget){
    // Aproxima e tenta atirar
    const d = dist2D(item.targetPos.x, item.targetPos.z, bestTarget.x, bestTarget.z);
    if(d <= D.shootRange){
      // mira: alinha yaw
      const dirAng = Math.atan2(bestTarget.x - item.targetPos.x, bestTarget.z - item.targetPos.z);
      item.targetYaw = dirAng;
      item.isMoving = false;
      bot.pose = 'EmPe'; item.currentPose = 'EmPe';
      bot.aimTimer += dt;
      // Tempo para \"atirar\" (mais rápido em dificuldade alta)
      const fireDelay = SP.cfg.difficulty==='hard' ? 0.5 : (SP.cfg.difficulty==='medium' ? 0.9 : 1.4);
      if(bot.aimTimer >= fireDelay){
        bot.aimTimer = 0;
        botShootAt(bot, bestTarget);
      }
    } else {
      // aproxima
      moveBotToward(bot, bestTarget.x, bestTarget.z, dt, 4.0);
      bot.aimTimer = 0;
    }
  } else {
    // Patrulha — vagueia
    bot.wanderTimer -= dt;
    if(bot.wanderTimer<=0 || !bot.targetSpot){
      const ang = Math.random()*Math.PI*2;
      const r = rand(12, Math.min(40, world.boundsMax-10));
      bot.targetSpot = { x: Math.cos(ang)*r, z: Math.sin(ang)*r };
      bot.wanderTimer = rand(4, 8);
    }
    moveBotToward(bot, bot.targetSpot.x, bot.targetSpot.z, dt, 2.6);
    bot.aimTimer = 0;
  }
}

/* ─── Tiro do bot seeker ─── */
function botShootAt(bot, target){
  // Visual: tracer
  const THREEctx = window.THREE || THREE;
  const tracerGeo = new THREE.CylinderGeometry(.008,.008, 1.5, 4);
  tracerGeo.rotateX(Math.PI/2);
  const tracer = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({color:0xff8844, transparent:true, opacity:.85}));
  const origin = bot.item.targetPos.clone();
  origin.y -= 0.4;
  const dir = new THREE.Vector3(target.x - origin.x, 0, target.z - origin.z).normalize();
  tracer.position.copy(origin);
  tracer.lookAt(origin.clone().add(dir));
  SP.ctx.scene.add(tracer);
  setTimeout(()=> SP.ctx.scene.remove(tracer), 110);

  // SFX do tiro (reutiliza)
  if(typeof window.playShootSound==='function') window.playShootSound();

  // Conversão: alvo vira buscador
  if(target.id==='_human_'){
    convertHumanToSeeker(bot);
  } else {
    convertHiderBotToSeeker(target.id);
  }
}

function convertHiderBotToSeeker(botId){
  const bot = SP.bots.get(botId);
  if(!bot || !bot.isAlive || bot.role!=='hider') return;
  bot.role = 'seeker';
  bot.state = 'idle';
  bot.pose = 'EmPe';
  bot.item.currentPose = 'EmPe';
  bot.camouflaged = false;
  if(bot.item.material) bot.item.material.color.setHex(0xc8381a);
  bot.detectionScore = 0;
  bot.aimTimer = 0;
  SP.remainingHiders = Math.max(0, SP.remainingHiders - 1);
  spToast(`🔄 Um escondedor virou buscador!`, 2200);
  checkWinConditions();
}

function convertHumanToSeeker(byBot){
  if(SP.humanRole==='seeker') return;
  SP.humanCamouflaged = false;
  SP.humanCamoColor = null;
  setLocalRoleUI('seeker');
  SP.remainingHiders = Math.max(0, SP.remainingHiders - 1);
  applyHiderSlow(false); // recupera velocidade
  // Esconde botão camo, mostra fire
  $('camo-btn').classList.remove('show');
  spToast('💥 Você foi atingido! Agora é um BUSCADOR! Ajude a converter o resto!', 3500);
  checkWinConditions();
}

function onHumanHit(targetId){
  // Humano (agora seeker) acertou um alvo
  const bot = SP.bots.get(targetId);
  if(bot && bot.isAlive && bot.role==='hider'){
    convertHiderBotToSeeker(targetId);
  }
}

function checkWinConditions(){
  if(SP.phase==='ended') return;
  // Buscadores vencem se todos os hiders iniciais foram convertidos
  // Considera vitória do humano se ele continua escondedor e não há mais hiders restantes? Na verdade
  // se humano virou seeker, ele \"perdeu o papel\" mas a partida continua. O humano vence só se a fase 
  // termina sem que todos sejam convertidos antes do tempo.
  // Vitória dos buscadores: todos os hiders convertidos
  if(SP.remainingHiders <= 0){
    endGame(false, 'Todos os escondedores foram capturados!');
  }
}

function endGame(humanWon, msg){
  if(SP.phase==='ended') return;
  SP.phase = 'ended';
  SP.endTriggered = true;
  applyHiderSlow(false);
  // Mensagem
  const overlay = $('sp-end-overlay');
  const inner = $('sp-end-inner');
  inner.classList.toggle('lose', !humanWon);
  $('sp-end-title').textContent = humanWon ? '🌿 Vitória!' : '💀 Derrota';
  $('sp-end-sub').textContent = msg || (humanWon ? 'Você sobreviveu!' : 'Foi convertido');
  const stats = $('sp-end-stats');
  const totalHiders = SP.initialHiderCount;
  const captured = totalHiders - SP.remainingHiders;
  stats.innerHTML = `
    <div>🎯 Dificuldade: <b>${SP.cfg.difficulty.toUpperCase()}</b></div>
    <div>🟢 Escondedores restantes: <b>${SP.remainingHiders}/${totalHiders}</b></div>
    <div>🔴 Capturados/Convertidos: <b>${captured}</b></div>
    <div>⏱ Tempo de busca: <b>${SP.cfg.seekTime}s</b></div>
    <div>🤖 Seu papel final: <b>${SP.humanRole.toUpperCase()}</b></div>
  `;
  overlay.classList.add('show');
}

/* ─── Camo QTE (Quick Time Event) do humano ─── */
let QTE = null;
function startCamoQTE(){
  if(SP.humanRole!=='hider' || SP.phase==='ended') return;
  if(QTE && QTE.running) return;
  // Zona aleatória
  const overlay = $('camo-qte-overlay');
  const zone = $('camo-qte-zone');
  const marker = $('camo-qte-marker');
  const track = $('camo-qte-track');
  for(const i of [1,2,3]){
    $('camo-qte-hit-'+i).classList.remove('ok','fail');
  }
  function placeZone(){
    const w = 14 + Math.random()*8; // largura em %
    const left = 8 + Math.random()*(82 - w);
    zone.style.left = left + '%';
    zone.style.width = w + '%';
    return { left, width: w };
  }
  QTE = {
    running:true, hits:0, dir:1, t:0, speed: 0.55 + Math.random()*0.25,
    zoneInfo: placeZone(),
  };
  overlay.classList.add('show');
  // Pausa controle FPS para evitar input cruzado
  if(SP.ctx?.controls) SP.ctx.controls._spPaused = true;

  function tick(now){
    if(!QTE || !QTE.running){ return; }
    const last = QTE._last || now; QTE._last = now;
    const dt = Math.min(0.05, (now-last)/1000);
    QTE.t += dt * QTE.speed * QTE.dir;
    if(QTE.t > 1){ QTE.t = 1; QTE.dir = -1; }
    if(QTE.t < 0){ QTE.t = 0; QTE.dir = 1; }
    marker.style.left = (QTE.t*100) + '%';
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  const btn = $('camo-qte-btn');
  const cancel = $('camo-qte-cancel');
  const onTap = ()=>{
    if(!QTE || !QTE.running) return;
    const pos = QTE.t * 100;
    const left = QTE.zoneInfo.left, width = QTE.zoneInfo.width;
    const ok = (pos >= left && pos <= left+width);
    QTE.hits += ok ? 1 : 0;
    const idx = ok ? QTE.hits : (QTE.hits+1);
    if(ok){
      $('camo-qte-hit-'+idx).classList.add('ok');
    } else {
      // fail visual + reset cadeia
      for(let i=1;i<=3;i++) $('camo-qte-hit-'+i).classList.remove('ok');
      QTE.hits = 0;
      $('camo-qte-hit-1').classList.add('fail');
      setTimeout(()=> $('camo-qte-hit-1').classList.remove('fail'), 350);
    }
    QTE.zoneInfo = placeZone();
    QTE.speed = 0.55 + Math.random()*0.35;
    if(QTE.hits >= 3){
      finishCamoQTE(true);
    }
  };
  const onCancel = ()=> finishCamoQTE(false);
  btn.onclick = onTap;
  cancel.onclick = onCancel;
}

function finishCamoQTE(success){
  if(!QTE) return;
  QTE.running = false; QTE = null;
  $('camo-qte-overlay').classList.remove('show');
  if(SP.ctx?.controls) SP.ctx.controls._spPaused = false;
  if(success){
    // Aplica camuflagem ao humano
    SP.humanCamouflaged = true;
    // Define cor de camuflagem para superfície (verdes/marrons)
    const c = new THREE.Color(0.22 + Math.random()*0.12, 0.35 + Math.random()*0.08, 0.16);
    SP.humanCamoColor = c;
    // Visualmente: aplica um pequeno overlay verde por 1s pra feedback
    spToast('🦎 Camuflado! Suas chances de ser visto caíram drasticamente.', 2500);
    // Cooldown de 14s
    const btn = $('camo-btn');
    btn.classList.add('cooldown');
    btn.classList.remove('ready');
    btn.classList.add('active-state');
    setTimeout(()=>{
      btn.classList.remove('cooldown');
      btn.classList.add('ready');
    }, 14000);
  } else {
    spToast('❌ Camuflagem cancelada', 1200);
  }
}

/* ─── Visão do buscador ─── */
function enterSeekerView(){
  const seekers = activeSeekers();
  if(seekers.length===0){
    spToast('Nenhum buscador ativo no momento.', 1500);
    return;
  }
  if(!SP.savedCam){
    SP.savedCam = {
      pos: SP.ctx.camera.position.clone(),
      rotY: SP.ctx.controls.yaw,
      rotX: SP.ctx.controls.pitch,
    };
  }
  SP.inSeekerView = true;
  SP.seekerViewIdx = SP.seekerViewIdx % seekers.length;
  $('seeker-view-indicator').classList.add('show');
  $('seeker-cycle').classList.add('show');
  $('seeker-view-btn').classList.add('active-state');
  $('seeker-view-idx').textContent = '#'+(SP.seekerViewIdx+1)+'/'+seekers.length;
  // Pausa controle FPS local
  if(SP.ctx?.controls) SP.ctx.controls._spPaused = true;
}
function exitSeekerView(){
  if(!SP.inSeekerView) return;
  SP.inSeekerView = false;
  $('seeker-view-indicator').classList.remove('show');
  $('seeker-cycle').classList.remove('show');
  $('seeker-view-btn').classList.remove('active-state');
  if(SP.savedCam){
    SP.ctx.camera.position.copy(SP.savedCam.pos);
    SP.ctx.controls.yaw = SP.savedCam.rotY;
    SP.ctx.controls.pitch = SP.savedCam.rotX;
    SP.savedCam = null;
  }
  if(SP.ctx?.controls) SP.ctx.controls._spPaused = false;
}
function cycleSeekerView(dir){
  const seekers = activeSeekers();
  if(seekers.length===0){ exitSeekerView(); return; }
  SP.seekerViewIdx = (SP.seekerViewIdx + dir + seekers.length) % seekers.length;
  $('seeker-view-idx').textContent = '#'+(SP.seekerViewIdx+1)+'/'+seekers.length;
}

/* ─── Botões UI ─── */
function wireUI(){
  $('camo-btn').addEventListener('click', ()=> startCamoQTE());
  $('seeker-view-btn').addEventListener('click', ()=>{
    if(SP.inSeekerView) exitSeekerView();
    else enterSeekerView();
  });
  $('seeker-prev').addEventListener('click', ()=> cycleSeekerView(-1));
  $('seeker-next').addEventListener('click', ()=> cycleSeekerView(1));
  $('seeker-exit').addEventListener('click', ()=> exitSeekerView());
  $('sp-end-back').addEventListener('click', ()=>{
    location.reload();
  });
}
wireUI();

/* ─── Atalho: aplicar \"lentidão\" no controle existente
       Substitui a velocidade base do MobileFPS através de patch leve ─── */
function patchControlsSlowness(){
  const tryPatch = ()=>{
    const ctrl = window._gameCtx?.controls;
    if(!ctrl){ setTimeout(tryPatch, 200); return; }
    if(ctrl._spPatched) return;
    ctrl._spPatched = true;
    const orig = ctrl.update.bind(ctrl);
    ctrl.update = function(dt, world){
      if(this._spPaused){
        // congela inputs (joystick virtual)
        const savedJsActive = this.jsActive;
        this.jsActive = false;
        orig(dt*0.001, world); // ainda chama com dt ínfimo para manter câmera viva
        this.jsActive = savedJsActive;
        return;
      }
      if(this._SP_SLOW){
        // Reduz dt para diminuir velocidade efetiva, mantém física do pulo via salto reduzido
        const fakeDt = dt * 0.35;
        const origVy = this.vy;
        // limita altura de pulo: corta velocidade vertical excedente
        if(this.vy > 2.6) this.vy = 2.6;
        orig(fakeDt, world);
        // Também aplica gravidade extra \"manualmente\" para compensar o dt menor
        // (mantém física simples — sem hack adicional pra evitar bugs).
      } else {
        orig(dt, world);
      }
    };
    // patch jump
    const origJump = ctrl.jump.bind(ctrl);
    ctrl.jump = function(){
      if(this._SP_SLOW){
        if(this.onGround){ this.vy = 2.6; this.onGround = false; }
      } else origJump();
    };
  };
  tryPatch();
}
patchControlsSlowness();

/* ─── Aciona singleplayer ao iniciar a partida com `sp.enabled` ─── */
window.addEventListener('camaleomGameStart', e=>{
  const data = e.detail || {};
  if(!data.sp || !data.sp.enabled) return;
  initSingleplayer(data.sp);
});

/* Caso o usuário tenha clicado SP antes do listener anexar (já tem pendingStartData) */
if(window.pendingStartData?.sp?.enabled){
  initSingleplayer(window.pendingStartData.sp);
}
