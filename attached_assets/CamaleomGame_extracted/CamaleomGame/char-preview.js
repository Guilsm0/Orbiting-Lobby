import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const DEFAULT_BONECO_CFG = window.DEFAULT_BONECO_CFG || {
  scale:1,
  headDiam:0.62, headH:0.48, headPX:0, headPY:0.69, headPZ:0,
  torsoW:0.92, torsoH:1.1, torsoD:0.43, torsoPX:0, torsoPY:-0.1, torsoPZ:0,
  armLW:0.48, armLH:1.1, armLD:0.4, armLPX:-0.66, armLPY:-0.1, armLPZ:0,
  armRW:0.48, armRH:1.1, armRD:0.4, armRPX:0.66,  armRPY:-0.1, armRPZ:0,
  legLW:0.45, legLH:1.1, legLD:0.45, legLPX:-0.23, legLPY:-1.15, legLPZ:0,
  legRW:0.45, legRH:1.1, legRD:0.45, legRPX:0.23,  legRPY:-1.15, legRPZ:0,
};
window.DEFAULT_BONECO_CFG = DEFAULT_BONECO_CFG;
if(!window._bonecoCfg) window._bonecoCfg = { ...DEFAULT_BONECO_CFG };

function criarBonecoR9() {
  const cfg = window._bonecoCfg || DEFAULT_BONECO_CFG;
  const m = { ...DEFAULT_BONECO_CFG, ...cfg };

  const rootGroup = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xD8D8D8, roughness: 0.9, metalness: 0 });

  function parte(geo, pai, px, py, pz) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(px, py, pz);
    pai.add(mesh);
    return mesh;
  }

  parte(new THREE.BoxGeometry(m.torsoW, m.torsoH, m.torsoD), rootGroup, m.torsoPX, m.torsoPY, m.torsoPZ);
  const r = m.headDiam / 2;
  parte(new THREE.CylinderGeometry(r, r, m.headH, 32), rootGroup, m.headPX, m.headPY, m.headPZ);

  const ombroEsq = new THREE.Group();
  ombroEsq.position.set(m.armLPX, m.armLPY + m.armLH / 2, m.armLPZ);
  rootGroup.add(ombroEsq);
  parte(new THREE.BoxGeometry(m.armLW, m.armLH, m.armLD), ombroEsq, 0, -m.armLH / 2, 0);

  const ombroDir = new THREE.Group();
  ombroDir.position.set(m.armRPX, m.armRPY + m.armRH / 2, m.armRPZ);
  rootGroup.add(ombroDir);
  parte(new THREE.BoxGeometry(m.armRW, m.armRH, m.armRD), ombroDir, 0, -m.armRH / 2, 0);

  const quadrilEsq = new THREE.Group();
  quadrilEsq.position.set(m.legLPX, m.legLPY + m.legLH / 2, m.legLPZ);
  rootGroup.add(quadrilEsq);
  parte(new THREE.BoxGeometry(m.legLW, m.legLH, m.legLD), quadrilEsq, 0, -m.legLH / 2, 0);

  const quadrilDir = new THREE.Group();
  quadrilDir.position.set(m.legRPX, m.legRPY + m.legRH / 2, m.legRPZ);
  rootGroup.add(quadrilDir);
  parte(new THREE.BoxGeometry(m.legRW, m.legRH, m.legRD), quadrilDir, 0, -m.legRH / 2, 0);

  const menorPeY = Math.min(m.legLPY - m.legLH / 2, m.legRPY - m.legRH / 2);
  rootGroup.position.y = -menorPeY;

  const s = Math.max(0.1, Number(m.scale) || 1);
  rootGroup.scale.setScalar(s);

  return { modelo: rootGroup, pivots: { ombroEsq, ombroDir, quadrilEsq, quadrilDir } };
}

const ANIMS = {
  EmPe: { duration: 2, loop: false, keyframes: [ { time:0.0017, values:{ rootRotX:0, rootPosY:0, ombroEsqX:0, ombroDirX:0, quadEsqX:0, quadDirX:0 } } ] },
  Andando: {
    duration: 2, loop: true,
    keyframes: [
      { time:0,      values:{ rootRotX:0, rootPosY:0, ombroEsqX:0,    ombroDirX:0,    quadEsqX:0,    quadDirX:0    } },
      { time:0.2731, values:{ rootRotX:0, rootPosY:0, ombroEsqX:0.31, ombroDirX:-0.27,quadEsqX:-0.32,quadDirX:0.34 } },
      { time:0.5204, values:{ rootRotX:0, rootPosY:0, ombroEsqX:-0.3, ombroDirX:0.25, quadEsqX:0.4,  quadDirX:-0.36} },
      { time:0.7983, values:{ rootRotX:0, rootPosY:0, ombroEsqX:0.36, ombroDirX:-0.24,quadEsqX:-0.26,quadDirX:0.36 } },
      { time:1.0501, values:{ rootRotX:0, rootPosY:0, ombroEsqX:-0.36,ombroDirX:0.21, quadEsqX:0.24, quadDirX:-0.47} },
      { time:1.3149, values:{ rootRotX:0, rootPosY:0, ombroEsqX:0.33, ombroDirX:-0.24,quadEsqX:-0.37,quadDirX:0.36 } },
      { time:1.5819, values:{ rootRotX:0, rootPosY:0, ombroEsqX:-0.5, ombroDirX:0.21, quadEsqX:0.33, quadDirX:-0.52} },
      { time:1.8292, values:{ rootRotX:0, rootPosY:0, ombroEsqX:0.47, ombroDirX:-0.49,quadEsqX:-0.37,quadDirX:0.29 } },
      { time:1.9956, values:{ rootRotX:0, rootPosY:0, ombroEsqX:-0.21,ombroDirX:0.16, quadEsqX:0.1,  quadDirX:-0.18} }
    ]
  },
  Sentando: {
    duration: 2, loop: false,
    keyframes: [
      { time:0.0017, values:{ rootRotX:0,     rootPosY:0,     ombroEsqX:0,    ombroDirX:0,    quadEsqX:0,     quadDirX:0     } },
      { time:0.3146, values:{ rootRotX:-0.01, rootPosY:-0.96, ombroEsqX:0.02, ombroDirX:-0.02,quadEsqX:-1.52, quadDirX:-1.53 } },
      { time:0.6123, values:{ rootRotX:-0.01, rootPosY:-0.96, ombroEsqX:0.18, ombroDirX:0.32, quadEsqX:-1.52, quadDirX:-1.53 } }
    ]
  },
  Deitando: {
    duration: 2, loop: false,
    keyframes: [
      { time:0.0017, values:{ rootRotX:0,     rootPosY:0,     ombroEsqX:0,     ombroDirX:0,     quadEsqX:0,    quadDirX:0    } },
      { time:0.3146, values:{ rootRotX:0,     rootPosY:0,     ombroEsqX:-0.57, ombroDirX:0,     quadEsqX:0.53, quadDirX:0    } },
      { time:0.6057, values:{ rootRotX:-0.03, rootPosY:-0.86, ombroEsqX:-0.59, ombroDirX:-0.02, quadEsqX:1.59, quadDirX:1.62 } },
      { time:0.9275, values:{ rootRotX:1.57,  rootPosY:-1.5,  ombroEsqX:0,     ombroDirX:-0.02, quadEsqX:-0.01,quadDirX:-0.02} }
    ]
  }
};

function sample(anim, t) {
  const kfs = anim.keyframes;
  if (kfs.length === 1) return { ...kfs[0].values };
  let a = kfs[0], b = kfs[kfs.length - 1];
  for (let i = 0; i < kfs.length - 1; i++) {
    if (t >= kfs[i].time && t <= kfs[i+1].time) { a = kfs[i]; b = kfs[i+1]; break; }
  }
  const span = b.time - a.time;
  const frac = span < 0.0001 ? 1 : (t - a.time) / span;
  const out = {};
  for (const k of Object.keys(a.values)) out[k] = a.values[k] + (b.values[k] - a.values[k]) * frac;
  return out;
}

const SEQ = [
  { name:'EmPe',     holdAfter:1.2 },
  { name:'Andando',  holdAfter:3.5 },
  { name:'Sentando', holdAfter:2.0 },
  { name:'Deitando', holdAfter:2.0 },
];
let seqIdx = 0, animTime = 0, holding = false, holdTimer = 0;

function seqAtual() { return SEQ[seqIdx]; }
function animAtual() { return ANIMS[seqAtual().name]; }

function proximaAnim() {
  seqIdx = (seqIdx + 1) % SEQ.length;
  animTime = 0; holding = false; holdTimer = 0;
}

const smooth = { rootRotX:0, rootPosY:0, ombroEsqX:0, ombroDirX:0, quadEsqX:0, quadDirX:0 };
const LERP = 7;

const panel = document.getElementById('char-panel');
if (!panel) throw new Error('char-panel não encontrado');

const canvas = document.getElementById('char-canvas');
const W = 330, H = 460;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
try { renderer.outputColorSpace = THREE.SRGBColorSpace; } catch(e) {}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, W / H, 0.1, 50);
camera.position.set(0.35, 1.43, 6.8);
camera.lookAt(-0.1, 1.43, 0);

scene.add(new THREE.AmbientLight(0xc8c8d0, 2.0));
const keyL = new THREE.DirectionalLight(0xffffff, 3.5);
keyL.position.set(2, 5, 4);
keyL.castShadow = true;
scene.add(keyL);
const fillL = new THREE.DirectionalLight(0xe0e0ff, 0.7);
fillL.position.set(-3, 1.5, -2);
scene.add(fillL);
const backL = new THREE.DirectionalLight(0xffffff, 0.5);
backL.position.set(0, 1.5, -5);
scene.add(backL);

let { modelo, pivots } = criarBonecoR9();
scene.add(modelo);

let baseY = modelo.position.y;

function applySmooth() {
  modelo.rotation.x  = smooth.rootRotX;
  modelo.position.y  = baseY + smooth.rootPosY;
  pivots.ombroEsq.rotation.x  = smooth.ombroEsqX;
  pivots.ombroDir.rotation.x  = smooth.ombroDirX;
  pivots.quadrilEsq.rotation.x = smooth.quadEsqX;
  pivots.quadrilDir.rotation.x = smooth.quadDirX;
}

/* Reconstrói o boneco da preview quando a config global mudar (Editor). */
window._rebuildPreviewBoneco = function(){
  const oldYaw = modelo ? modelo.rotation.y : 0;
  if(modelo) scene.remove(modelo);
  const rebuilt = criarBonecoR9();
  modelo = rebuilt.modelo;
  pivots = rebuilt.pivots;
  baseY = modelo.position.y;
  modelo.rotation.y = oldYaw;
  scene.add(modelo);
};

let targetYaw = 0, pressing = false;
const maxTurn = Math.PI * 0.55;
const charWrap = document.getElementById('char-canvas-wrap');
charWrap.style.touchAction = 'none';
charWrap.style.cursor = 'pointer';

function setYaw(clientX) {
  const rect = canvas.getBoundingClientRect();
  const rel = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  targetYaw = (rel - 0.5) * 2 * maxTurn;
}
charWrap.addEventListener('pointerdown', e => { pressing = true; setYaw(e.clientX); });
charWrap.addEventListener('pointermove', e => { if (pressing) setYaw(e.clientX); });
window.addEventListener('pointerup',     () => { pressing = false; });
window.addEventListener('pointercancel', () => { pressing = false; });

const lobbyLayer = document.getElementById('lobby-layer');
let lastT = 0;

function loop(t) {
  requestAnimationFrame(loop);
  if (lobbyLayer && lobbyLayer.classList.contains('hidden')) return;

  const dt = Math.min((t - lastT) / 1000, 0.05);
  lastT = t;

  const anim = animAtual();
  const lastKf = anim.keyframes[anim.keyframes.length - 1];

  if (!holding) {
    animTime += dt;
    if (anim.loop) {
      if (animTime >= anim.duration) animTime -= anim.duration;
    } else {
      if (animTime >= lastKf.time) { animTime = lastKf.time; holding = true; holdTimer = 0; }
    }
  } else {
    holdTimer += dt;
    if (holdTimer >= seqAtual().holdAfter) proximaAnim();
  }

  const sampleT = anim.loop ? animTime : Math.min(animTime, lastKf.time);
  const target = sample(anim, sampleT);

  const lf = Math.min(LERP * dt, 1);
  for (const k of Object.keys(smooth)) smooth[k] += (target[k] - smooth[k]) * lf;

  applySmooth();
  modelo.rotation.y += (targetYaw - modelo.rotation.y) * 0.12;

  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
