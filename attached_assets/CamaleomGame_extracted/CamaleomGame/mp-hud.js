/* ════════════════════════════════════════════════════════════════
   mp-hud.js — HUD do multiplayer (timer, camuflagem, espectador,
   3ª pessoa). Carregado depois de engine.js. Reusa elementos do
   overlay SP (#sp-timer, #camo-qte-overlay, #seeker-view-btn, etc.).
═══════════════════════════════════════════════════════════════════ */
(function(){
  const $ = id => document.getElementById(id);

  const MPHUD = {
    active: false,
    phase: 'idle',           // 'hide' | 'seek' | 'ended'
    remaining: 0,
    role: 'hider',
    camouflaged: false,
    camoColor: null,
    inSeekerView: false,
    seekerViewIdx: 0,
    savedCam: null,
    thirdPerson: false,
  };
  window._MPHUD = MPHUD;

  /* ─────────── TIMER / FASE ─────────── */
  function updateTimerHUD(){
    const t = $('sp-timer'); if(!t) return;
    t.classList.toggle('active', MPHUD.active && MPHUD.phase !== 'ended');
    t.classList.toggle('seek-phase', MPHUD.phase === 'seek');
    const phaseLabel = MPHUD.phase==='hide' ? 'ESCONDER' :
                       MPHUD.phase==='seek' ? 'BUSCAR' : '—';
    const phaseEl = $('sp-timer-phase'); if(phaseEl) phaseEl.textContent = phaseLabel;
    const sec = Math.max(0, Math.ceil(MPHUD.remaining));
    const mm = Math.floor(sec/60), ss = sec%60;
    const timeEl = $('sp-timer-time'); if(timeEl) timeEl.textContent = `${mm}:${ss.toString().padStart(2,'0')}`;
  }

  function showButtonsForRole(){
    // Camuflagem só para hider
    const camo = $('camo-btn');
    if(camo){
      const visible = MPHUD.active && MPHUD.role === 'hider' && MPHUD.phase !== 'ended';
      camo.classList.toggle('show', visible);
      camo.classList.toggle('hidden', !visible);
      camo.classList.toggle('ready', visible && !MPHUD.camouflaged);
      camo.classList.toggle('active-state', MPHUD.camouflaged);
    }
    // Espectar: visível para qualquer um (hider pode espiar, seeker fica desativado)
    const sv = $('seeker-view-btn');
    if(sv){
      const visible = MPHUD.active && MPHUD.role !== 'seeker' && MPHUD.phase === 'seek';
      sv.classList.toggle('show', visible);
      sv.classList.toggle('hidden', !visible);
    }
    // 3ª pessoa: sempre durante a partida
    const tp = $('third-person-btn');
    if(tp){
      const visible = MPHUD.active && MPHUD.phase !== 'ended';
      tp.classList.toggle('show', visible);
      tp.classList.toggle('hidden', !visible);
      tp.classList.toggle('active-state', MPHUD.thirdPerson);
    }
  }

  function toast(text, dur=2200){
    let el = $('mp-toast');
    if(!el){
      el = document.createElement('div');
      el.id = 'mp-toast';
      el.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);background:rgba(0,0,0,.75);color:#fff;padding:10px 16px;border-radius:8px;font:600 14px Outfit,sans-serif;z-index:9999;pointer-events:none;opacity:0;transition:opacity .2s;';
      document.body.appendChild(el);
    }
    el.textContent = text; el.style.opacity = '1';
    clearTimeout(el._t); el._t = setTimeout(()=> el.style.opacity='0', dur);
  }

  /* ─────────── INÍCIO / FIM DE PARTIDA ─────────── */
  function onGameStart(detail){
    MPHUD.active = true;
    MPHUD.phase = 'hide';
    MPHUD.remaining = detail.hideTime || 30;
    MPHUD.role = detail.myRole || 'hider';
    MPHUD.camouflaged = false; MPHUD.camoColor = null;
    MPHUD.inSeekerView = false; MPHUD.thirdPerson = false;
    updateTimerHUD();
    showButtonsForRole();
  }

  function onPhaseTick(msg){
    MPHUD.phase = msg.phase || MPHUD.phase;
    MPHUD.remaining = msg.remaining || 0;
    updateTimerHUD();
    showButtonsForRole();
    if(MPHUD.phase === 'ended'){
      MPHUD.active = false;
      updateTimerHUD();
      showButtonsForRole();
      const winner = msg.winner || 'hider';
      showEndOverlay(winner);
    }
  }

  function showEndOverlay(winner){
    const ov = $('sp-end-overlay'); if(!ov) return;
    const title = $('sp-end-title'), sub = $('sp-end-sub');
    const humanWon = (winner === MPHUD.role) || (winner==='hider' && MPHUD.role==='hider');
    if(title) title.textContent = humanWon ? '🌿 Vitória!' : '💀 Fim de jogo';
    if(sub) sub.textContent = winner==='hider' ? 'Os escondedores sobreviveram.' : 'O buscador encontrou todos.';
    ov.classList.remove('hidden');
    ov.classList.add('show');
    const back = $('sp-end-back');
    if(back) back.onclick = ()=> location.reload();
  }

  /* ─────────── CAMUFLAGEM (QTE) ─────────── */
  const CAMO_COLORS = ['#3a5a2a','#2d4f1f','#4a6b34','#6b5a35','#3f5c43','#2b4030','#5a4a2a'];
  function pickCamoColor(){
    const ground = ['#3a5a2a','#4a6b34','#2d4f1f','#5a6e3c'];
    return ground[Math.floor(Math.random()*ground.length)];
  }

  let _qte = null;
  function openCamoQTE(){
    if(_qte) return;
    const overlay = $('camo-qte-overlay');
    const zone = $('camo-qte-zone');
    const marker = $('camo-qte-marker');
    const btn = $('camo-qte-btn');
    const cancel = $('camo-qte-cancel');
    if(!overlay || !zone || !marker || !btn || !cancel) return;
    for(let i=1;i<=3;i++) $('camo-qte-hit-'+i).classList.remove('ok','fail');
    overlay.classList.remove('hidden'); overlay.classList.add('show');
    // Configura zona verde aleatória
    function setupZone(){
      const left = 15 + Math.random()*60;     // 15-75 %
      const width = 14 + Math.random()*8;     // 14-22 %
      zone.style.left = left+'%';
      zone.style.width = width+'%';
      return { left, width };
    }
    let zoneCfg = setupZone();
    let hits = 0;
    let t = 0;
    let dir = 1;
    let speed = 60; // %/s
    let raf;
    function loop(){
      const now = performance.now();
      if(!loop._last) loop._last = now;
      const dt = (now - loop._last) / 1000; loop._last = now;
      t += dt * speed * dir;
      if(t >= 100){ t = 100; dir = -1; }
      if(t <= 0){ t = 0; dir = 1; }
      marker.style.left = t+'%';
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);

    function stop(success){
      if(success){
        hits++;
        $('camo-qte-hit-'+hits).classList.add('ok');
        if(hits >= 3){ cleanup(true); return; }
        zoneCfg = setupZone();
        speed += 12;
      } else {
        hits = 0;
        for(let i=1;i<=3;i++) $('camo-qte-hit-'+i).classList.remove('ok');
        $('camo-qte-hit-1').classList.add('fail');
        setTimeout(()=> $('camo-qte-hit-1').classList.remove('fail'), 350);
      }
    }
    function cleanup(success){
      cancelAnimationFrame(raf);
      overlay.classList.remove('show');
      overlay.classList.add('hidden');
      btn.removeEventListener('click', onStop);
      cancel.removeEventListener('click', onCancel);
      _qte = null;
      if(success){
        const color = pickCamoColor();
        MPHUD.camouflaged = true; MPHUD.camoColor = color;
        toast('🦎 Camuflado!', 1800);
        showButtonsForRole();
        if(window.wsSend) window.wsSend({type:'camo', color, on:true});
        // tinta o boneco local
        const ctx = window._gameCtx;
        if(ctx && ctx.localMesh && ctx.localMesh.material){
          ctx.localMesh.material.color.set(color);
        }
      }
    }
    function onStop(){
      const pos = t; // 0-100
      const ok = pos >= zoneCfg.left && pos <= (zoneCfg.left + zoneCfg.width);
      stop(ok);
    }
    function onCancel(){ cleanup(false); }
    btn.addEventListener('click', onStop);
    cancel.addEventListener('click', onCancel);
    _qte = { cleanup };
  }

  function toggleCamo(){
    if(!MPHUD.active || MPHUD.role !== 'hider'){ return; }
    if(MPHUD.camouflaged){
      MPHUD.camouflaged = false; MPHUD.camoColor = null;
      toast('Camuflagem removida', 1400);
      showButtonsForRole();
      if(window.wsSend) window.wsSend({type:'camo', on:false});
      const ctx = window._gameCtx;
      if(ctx && ctx.localMesh && ctx.localMesh.material){
        ctx.localMesh.material.color.set(0xD8D8D8);
      }
    } else {
      openCamoQTE();
    }
  }

  /* ─────────── ESPECTAR BUSCADOR ─────────── */
  function seekerIds(){
    const ctx = window._gameCtx;
    if(!ctx) return [];
    const ids = [];
    for(const [id, item] of ctx.otherPlayers){
      if(item.role === 'seeker') ids.push(id);
    }
    return ids;
  }

  function enterSeekerView(){
    const ctx = window._gameCtx;
    if(!ctx) return;
    const seekers = seekerIds();
    if(seekers.length === 0){ toast('Nenhum buscador para espectar', 1600); return; }
    MPHUD.inSeekerView = true;
    MPHUD.seekerViewIdx = MPHUD.seekerViewIdx % seekers.length;
    MPHUD.savedCam = {
      pos: ctx.camera.position.clone(),
      rot: ctx.camera.rotation.clone(),
      ctrlPos: ctx.controls.pos.clone(),
      ctrlYaw: ctx.controls.yaw,
      ctrlPitch: ctx.controls.pitch,
    };
    ctx.controls.setGameActive(false);
    $('seeker-view-indicator').classList.add('show');
    $('seeker-view-indicator').classList.remove('hidden');
    $('seeker-cycle').classList.add('show');
    $('seeker-view-idx').textContent = '#'+(MPHUD.seekerViewIdx+1)+'/'+seekers.length;
  }

  function exitSeekerView(){
    if(!MPHUD.inSeekerView) return;
    MPHUD.inSeekerView = false;
    const ctx = window._gameCtx;
    if(ctx && MPHUD.savedCam){
      ctx.controls.pos.copy(MPHUD.savedCam.ctrlPos);
      ctx.controls.yaw = MPHUD.savedCam.ctrlYaw;
      ctx.controls.pitch = MPHUD.savedCam.ctrlPitch;
      ctx.controls.setGameActive(true);
    }
    MPHUD.savedCam = null;
    $('seeker-view-indicator').classList.remove('show');
    $('seeker-view-indicator').classList.add('hidden');
  }

  function cycleSeeker(dir){
    const seekers = seekerIds();
    if(seekers.length === 0){ exitSeekerView(); return; }
    MPHUD.seekerViewIdx = (MPHUD.seekerViewIdx + dir + seekers.length) % seekers.length;
    $('seeker-view-idx').textContent = '#'+(MPHUD.seekerViewIdx+1)+'/'+seekers.length;
  }

  // Chamado pelo loop do engine a cada frame
  window._mpHudFrame = function(dt){
    if(!MPHUD.inSeekerView) return;
    const ctx = window._gameCtx; if(!ctx) return;
    const seekers = seekerIds();
    if(seekers.length === 0){ exitSeekerView(); return; }
    const id = seekers[MPHUD.seekerViewIdx % seekers.length];
    const item = ctx.otherPlayers.get(id);
    if(!item || !item.modelo){ return; }
    // Câmera em 3ª pessoa atrás do seeker
    const yaw = item.currentYaw;
    const headY = item.currentPos.y + item.baseY + 1.6;
    const back = 3.6;
    ctx.camera.position.set(
      item.currentPos.x - Math.sin(yaw) * back,
      headY + 0.8,
      item.currentPos.z - Math.cos(yaw) * back
    );
    ctx.camera.lookAt(item.currentPos.x, headY, item.currentPos.z);
  };

  /* ─────────── 3ª PESSOA (LOCAL) ─────────── */
  function toggleThirdPerson(){
    MPHUD.thirdPerson = !MPHUD.thirdPerson;
    const ctx = window._gameCtx;
    if(ctx && ctx.localMesh) ctx.localMesh.visible = MPHUD.thirdPerson;
    if(ctx && ctx.fpGroup)   ctx.fpGroup.visible    = !MPHUD.thirdPerson;
    window._thirdPerson = MPHUD.thirdPerson;
    showButtonsForRole();
    toast(MPHUD.thirdPerson ? '🎥 3ª pessoa' : '👁 1ª pessoa', 1000);
  }

  /* ─────────── ENGAJAMENTO ─────────── */
  function bindButtons(){
    const camo = $('camo-btn');
    if(camo){
      camo.addEventListener('click', toggleCamo);
      camo.addEventListener('touchstart', e=>{ e.preventDefault(); toggleCamo(); });
    }
    const sv = $('seeker-view-btn');
    if(sv) sv.addEventListener('click', ()=>{
      if(MPHUD.inSeekerView) exitSeekerView();
      else enterSeekerView();
    });
    const prev = $('seeker-prev'); if(prev) prev.addEventListener('click', e=>{ e.stopPropagation(); cycleSeeker(-1); });
    const next = $('seeker-next'); if(next) next.addEventListener('click', e=>{ e.stopPropagation(); cycleSeeker(1); });
    const ex = $('seeker-exit'); if(ex) ex.addEventListener('click', e=>{ e.stopPropagation(); exitSeekerView(); });
    const tp = $('third-person-btn');
    if(tp){
      tp.addEventListener('click', toggleThirdPerson);
      tp.addEventListener('touchstart', e=>{ e.preventDefault(); toggleThirdPerson(); });
    }
  }

  // Aplica camuflagem em remote player
  window._mpApplyRemoteCamo = function(id, color, on){
    const ctx = window._gameCtx; if(!ctx) return;
    const item = ctx.otherPlayers.get(id);
    if(!item || !item.material) return;
    item.material.color.set(on ? (color || '#3a5a2a') : 0xD8D8D8);
  };

  // Define role do remote player (vindo do gameStarted.roles)
  window._mpSetRemoteRole = function(id, role){
    const ctx = window._gameCtx; if(!ctx) return;
    const item = ctx.otherPlayers.get(id);
    if(item) item.role = role;
    else {
      // se ainda não spawnou, guarda para quando spawnar
      window._mpPendingRoles = window._mpPendingRoles || {};
      window._mpPendingRoles[id] = role;
    }
  };

  window._mpOnGameStart = onGameStart;
  window._mpOnPhaseTick = onPhaseTick;
  window._mpBindButtons = bindButtons;

  document.addEventListener('DOMContentLoaded', bindButtons);
  if(document.readyState !== 'loading') bindButtons();
})();
