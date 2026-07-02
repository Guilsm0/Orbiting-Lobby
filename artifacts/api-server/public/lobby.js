let ws=null, myId=null, myRoomId=null, isHost=false, myRole='hider';
let worldBoundsMin=100, worldBoundsMax=500, gameSeed='aaaaaa', gameHideTime=30;

// ─── Open server state ───
window._openSlots = [];
window._myOpenSlotId = null;

function getWsUrl(){
  const loc = window.location;
  if(loc.protocol==='file:') return null;
  const proto = loc.protocol==='https:'?'wss:':'ws:';
  return `${proto}//${loc.host}`; // proxy-aware: same host/port as page
}

function connectWS(){
  const url = getWsUrl();
  if(!url){ document.getElementById('ws-status').innerText='● modo offline'; return; }
  ws = new WebSocket(url);
  ws.onopen = ()=>{
    document.getElementById('ws-status').className='ok';
    document.getElementById('ws-status').innerText='● conectado';
    // If returning from open-server match, rejoin immediately
    checkRejoinMatch();
  };
  ws.onclose = ()=>{ document.getElementById('ws-status').className='err'; document.getElementById('ws-status').innerText='● desconectado'; setTimeout(connectWS,3000); };
  ws.onerror = ()=>{ document.getElementById('ws-status').className='err'; document.getElementById('ws-status').innerText='● erro ws'; };
  ws.onmessage = (e)=>{
    const msg = JSON.parse(e.data);
    switch(msg.type){
      case 'connected':
        myId=msg.id; window.myId=myId;
        wsSend({type:'setName',name:document.getElementById('player-name').value.trim()||'Jogador'});
        break;
      case 'roomList': renderRoomList(msg.rooms); break;
      case 'roomCreated': myRoomId=msg.roomId; isHost=true; enterLobby(msg.room); break;
      case 'joinedRoom': myRoomId=msg.roomId; isHost=false; enterLobby(msg.room); break;
      case 'playerJoined': case 'playerLeft': updateLobbyPlayers(msg.room); break;

      case 'gameStarted':
      case 'startGame':
        startGame(msg);
        break;

      // Rejoin confirmed — server says we're back in the match
      case 'matchRejoined':
        myRoomId = msg.roomId;
        myRole = msg.myRole || 'hider';
        // Fire game start with restored data
        const rejoinData = {
          worldBoundsMin: 100,
          worldBoundsMax: 400,
          gameSeed: 'open',
          gameHideTime: 30,
          myRole,
          roles: msg.roles || {},
        };
        window.pendingStartData = rejoinData;
        if(typeof window._runLaunch==='function') window._runLaunch(rejoinData);
        window.dispatchEvent(new CustomEvent('camaleomGameStart', { detail: rejoinData }));
        break;

      case 'error': alert('❌ '+msg.msg); break;
      case 'playerMove': if(window.relayMove) window.relayMove(msg); break;
      case 'playerPose':
        if(window.otherPlayers && window.otherPlayers.has(msg.id)){
          window.otherPlayers.get(msg.id).currentPose = msg.pose;
        } else if(window._relayPose){ window._relayPose(msg.id, msg.pose); }
        break;
      case 'phaseTick':
        if(window._mpOnPhaseTick) window._mpOnPhaseTick(msg);
        break;
      case 'camo':
        if(window._mpApplyRemoteCamo) window._mpApplyRemoteCamo(msg.id, msg.color, msg.on);
        break;
      case 'gameEnded':
        if(window._mpOnPhaseTick) window._mpOnPhaseTick({ phase:'ended', remaining:0, winner: msg.winner });
        break;
      case 'bonecoSnapshot':
      case 'bonecoUpdated':
        window._bonecoCfg = Object.assign({}, window.DEFAULT_BONECO_CFG || {}, msg.data || {});
        if(window._rebuildPreviewBoneco) window._rebuildPreviewBoneco();
        break;

      // ─── Open server ───
      case 'openSlotState':
        window._openSlots = msg.slots || [];
        if(window._onOpenSlotState) window._onOpenSlotState(msg.slots);
        break;
      case 'joinedOpenSlot':
        window._myOpenSlotId = msg.slotId;
        break;
      case 'slotCountdown':
        if(window._onSlotCountdown) window._onSlotCountdown(msg.slotId, msg.timeLeft);
        break;
    }
  };
}

function wsSend(obj){ if(ws && ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify(obj)); }
window.wsSend = wsSend;
connectWS();

// ─── Rejoin match after returning from mapa-lobby redirect ───
function checkRejoinMatch(){
  try {
    const raw = sessionStorage.getItem('pendingMatchRejoin');
    if(!raw) return;
    sessionStorage.removeItem('pendingMatchRejoin');
    const { roomId, token, nick } = JSON.parse(raw);
    if(nick) document.getElementById('player-name').value = nick;
    wsSend({ type: 'setName', name: nick || 'Jogador' });
    wsSend({ type: 'rejoinMatch', roomId, token });
  } catch(e) {}
}

// ─── Check for pending solo/bot start from mapa-lobby ───
(function checkPendingStart(){
  try {
    const raw = sessionStorage.getItem('pendingGameStart');
    if(raw){
      sessionStorage.removeItem('pendingGameStart');
      const data = JSON.parse(raw);
      setTimeout(() => {
        window.pendingStartData = data;
        if(typeof window._runLaunch==='function') window._runLaunch(data);
        window.dispatchEvent(new CustomEvent('camaleomGameStart', { detail: data }));
      }, 1800);
    }
  } catch(e) {}
})();

const SCREENS = ['main-menu','create-room-screen','join-room-screen','waiting-lobby','solo-screen'];
function showScreen(id){ SCREENS.forEach(s=>document.getElementById(s).classList.add('hidden')); document.getElementById(id).classList.remove('hidden'); }
function togglePasswordField(){ const p=document.getElementById('room-privacy').value==='private'; document.getElementById('password-group').classList.toggle('hidden',!p); }

document.getElementById('bounds-min-sl').addEventListener('input',function(){ document.getElementById('bounds-min-val').innerText=this.value+'m'; if(parseInt(this.value)>parseInt(document.getElementById('bounds-max-sl').value)) document.getElementById('bounds-max-sl').value=this.value; });
document.getElementById('bounds-max-sl').addEventListener('input',function(){ document.getElementById('bounds-max-val').innerText=this.value+'m'; if(parseInt(this.value)<parseInt(document.getElementById('bounds-min-sl').value)) document.getElementById('bounds-min-sl').value=this.value; });

function createRoom(){
  const name=document.getElementById('room-name').value.trim()||'Sala Selva';
  const privacy=document.getElementById('room-privacy').value;
  const password=privacy==='private'?(document.getElementById('room-password').value||null):null;
  const maxPlayers=parseInt(document.getElementById('max-players').value)||10;
  const hideTime=parseInt(document.getElementById('hide-time').value)||30;
  const seekTimeEl=document.getElementById('seek-time');
  const seekTime=seekTimeEl?(parseInt(seekTimeEl.value)||180):180;
  const wbMin=parseInt(document.getElementById('bounds-min-sl').value)||100;
  const wbMax=parseInt(document.getElementById('bounds-max-sl').value)||500;
  wsSend({type:'setName',name:document.getElementById('player-name').value.trim()||'Jogador'});
  if(getWsUrl()){ wsSend({type:'createRoom',name,password,maxPlayers,hideTime,seekTime,worldBoundsMin:wbMin,worldBoundsMax:wbMax}); }
  else{ worldBoundsMin=wbMin; worldBoundsMax=wbMax; gameSeed=Math.random().toString(36).slice(2,8); gameHideTime=hideTime; myRole='seeker'; startGameOffline(); }
}

function fetchRooms(){ wsSend({type:'listRooms'}); showScreen('join-room-screen'); }
function renderRoomList(rooms){
  const c=document.getElementById('room-list-container');
  if(!rooms.length){ c.innerHTML='<p style="color:var(--text-muted);font-size:.9rem;">Nenhuma sala disponível.</p>'; return; }
  c.innerHTML=rooms.map(r=>`<div class="room-item" onclick="joinRoomById('${r.id}','${r.hasPassword}')">
    <div class="room-details">
      <span class="room-title">${r.name} ${r.hasPassword?'🔒':'🔓'}</span>
      <span class="room-info">Host: ${r.players[0]?.name||'?'}</span>
    </div>
    <span class="room-status">${r.playerCount}/${r.maxPlayers} Vagas</span>
  </div>`).join('');
}
function joinRoomById(roomId, hasPassword){
  let pass=null;
  if(hasPassword==='true') pass=prompt('Senha da sala:');
  wsSend({type:'setName',name:document.getElementById('player-name').value.trim()||'Jogador'});
  wsSend({type:'joinRoom',roomId,password:pass});
}
function enterLobby(room){
  showScreen('waiting-lobby');
  document.getElementById('lobby-room-name-display').innerText=`Arena: ${room.name}`;
  document.getElementById('start-game-btn').classList.toggle('hidden', room.hostId!==myId && !isHost);
  updateLobbyPlayers(room);
  updateProbs(room.maxPlayers);
}
function updateLobbyPlayers(room){
  const pl=document.getElementById('players-list-container');
  pl.innerHTML=(room.players||[]).map(p=>`<span class="player-pill${p.id===room.hostId?' host':''}">${p.id===room.hostId?'👑 ':'👤 '}${p.name}</span>`).join('');
  updateProbs(room.maxPlayers);
}
function updateProbs(max){
  const sp=(1/max*100).toFixed(1), hp=(100-parseFloat(sp)).toFixed(1);
  document.getElementById('prob-seeker').innerText=sp+'%';
  document.getElementById('prob-hider').innerText=hp+'%';
  document.getElementById('prob-bar-seeker').style.width=sp+'%';
  document.getElementById('prob-bar-hider').style.width=hp+'%';
}
function leaveRoom(){ wsSend({type:'leaveRoom'}); myRoomId=null; isHost=false; showScreen('main-menu'); }
function requestStartGame(){ wsSend({type:'startGame'}); }

function startGame(msg){
  worldBoundsMin = msg.worldBoundsMin || msg.boundsMin || 100;
  worldBoundsMax = msg.worldBoundsMax || msg.boundsMax || 500;
  gameSeed = msg.seed || 'jungle';
  gameHideTime = msg.hideTime || 30;
  // Server sends explicit myRole per player — use it directly
  if(msg.myRole) myRole = msg.myRole;
  else if(msg.roles && myId && msg.roles[myId]) myRole = msg.roles[myId];
  else if(msg.role) myRole = msg.role;
  else myRole = 'hider';

  const startData = {
    worldBoundsMin, worldBoundsMax, gameSeed, gameHideTime, myRole,
    roles: msg.roles || {},
    sp: msg.sp || null,
  };
  window.pendingStartData = startData;
  if(typeof window._runLaunch==='function') window._runLaunch(startData);
  window.dispatchEvent(new CustomEvent('camaleomGameStart', { detail: startData }));
}

function startGameOffline(){
  const data = { worldBoundsMin, worldBoundsMax, gameSeed, gameHideTime:30, myRole:'seeker' };
  window.pendingStartData = data;
  window.dispatchEvent(new CustomEvent('camaleomGameStart', { detail: data }));
}

/* ─── START SOLO GAME ─── */
function startSoloGame(){
  const cfg = {
    enabled: true,
    difficulty: document.getElementById('sp-difficulty').value,
    hiderBots: parseInt(document.getElementById('sp-hider-bots').value),
    seekerBots: parseInt(document.getElementById('sp-seeker-bots').value),
    hideTime: parseInt(document.getElementById('sp-hide-time').value),
    seekTime: parseInt(document.getElementById('sp-seek-time').value),
    flashInterval: parseInt(document.getElementById('sp-flash-interval').value),
    flashDuration: 2,
    bounds: parseInt(document.getElementById('sp-bounds').value)
  };
  window.pendingStartData = {
    worldBoundsMin: 50,
    worldBoundsMax: cfg.bounds,
    gameSeed: Math.random().toString(36).slice(2,8),
    myRole: 'hider',
    sp: cfg
  };
  window.dispatchEvent(new CustomEvent('camaleomGameStart', { detail: window.pendingStartData }));
}

/* ─── OPEN SERVER (mapa lobby) ─── */
function openMapaLobby(){
  const name = document.getElementById('player-name').value.trim() || 'Jogador';
  wsSend({type:'setName', name});
  try { sessionStorage.setItem('playerNick', name); } catch(e) {}
  window.location.href = 'mapa-lobby.html';
}
window.openMapaLobby = openMapaLobby;
