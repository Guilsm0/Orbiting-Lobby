import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass }     from "three/addons/postprocessing/RenderPass.js";
import { OutputPass }     from "three/addons/postprocessing/OutputPass.js";

// ─── RNG ───
function mulberry32(seed){ let a=seed>>>0; return function(){ a=(a+0x6d2b79f5)>>>0; let t=a; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return((t^(t>>>14))>>>0)/4294967296; }; }
function hash2(x,y,seed){ let h=(x*374761393+y*668265263+seed*2147483647)|0; h=(h^(h>>>13))*1274126177; return((h^(h>>>16))>>>0)/4294967296; }
function stringSeed(s){ let h=2166136261>>>0; for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);} return h>>>0; }

// ─── Ruído ───
function makeNoise2D(seed){
  const rng=mulberry32(seed); const p=new Uint8Array(256); const perm=new Uint8Array(512);
  for(let i=0;i<256;i++) p[i]=i;
  for(let i=255;i>0;i--){ const j=Math.floor(rng()*(i+1)); [p[i],p[j]]=[p[j],p[i]]; }
  for(let i=0;i<512;i++) perm[i]=p[i&255];
  const fade=t=>t*t*t*(t*(t*6-15)+10), lerp=(a,b,t)=>a+(b-a)*t;
  const grad=(h,x,y)=>{ const u=h&1?x:-x,v=h&2?y:-y; return u+v; };
  return function(x,y){
    const xi=Math.floor(x)&255, yi=Math.floor(y)&255;
    const xf=x-Math.floor(x), yf=y-Math.floor(y);
    const u=fade(xf), v=fade(yf);
    const aa=perm[perm[xi]+yi], ab=perm[perm[xi]+yi+1], ba=perm[perm[xi+1]+yi], bb=perm[perm[xi+1]+yi+1];
    return lerp(lerp(grad(aa,xf,yf),grad(ba,xf-1,yf),u),lerp(grad(ab,xf,yf-1),grad(bb,xf-1,yf-1),u),v);
  };
}
function createHeightFn(seed){
  const n1=makeNoise2D(seed), n2=makeNoise2D(seed^0x12345), n3=makeNoise2D(seed^0x9abcd);
  return(x,z)=>n1(x*.008,z*.008)*6+n2(x*.03,z*.03)*1.6+n3(x*.12,z*.12)*.4;
}

// ─── Geom helpers ───
function setColor(geo,color){ const n=geo.attributes.position.count; const arr=new Float32Array(n*3); for(let i=0;i<n;i++){arr[i*3]=color.r;arr[i*3+1]=color.g;arr[i*3+2]=color.b;} geo.setAttribute("color",new THREE.BufferAttribute(arr,3)); return geo; }
function mergeGeoms(geos){
  let vc=0,ic=0; for(const g of geos){vc+=g.attributes.position.count; ic+=g.index?g.index.count:g.attributes.position.count;}
  const positions=new Float32Array(vc*3),normals=new Float32Array(vc*3),colors=new Float32Array(vc*3),indices=new Uint32Array(ic);
  let vo=0,io=0;
  for(const g of geos){
    const p=g.attributes.position.array,nrm=g.attributes.normal.array,c=g.attributes.color?g.attributes.color.array:null,cnt=g.attributes.position.count;
    for(let i=0;i<cnt*3;i++){positions[vo*3+i]=p[i];normals[vo*3+i]=nrm[i];colors[vo*3+i]=c?c[i]:1;}
    if(g.index){const ia=g.index.array;for(let i=0;i<g.index.count;i++)indices[io+i]=ia[i]+vo;io+=g.index.count;}
    else{for(let i=0;i<cnt;i++)indices[io+i]=i+vo;io+=cnt;}
    vo+=cnt;
  }
  const out=new THREE.BufferGeometry();
  out.setAttribute("position",new THREE.BufferAttribute(positions,3));
  out.setAttribute("normal",new THREE.BufferAttribute(normals,3));
  out.setAttribute("color",new THREE.BufferAttribute(colors,3));
  out.setIndex(new THREE.BufferAttribute(indices,1));
  return out;
}

// ─── Paleta ───
const BARK=new THREE.Color("#3d2a1a"),BARK_L=new THREE.Color("#5a4028"),LEAF_D=new THREE.Color("#1f3d1a"),LEAF_M=new THREE.Color("#2d5a2d"),LEAF_L=new THREE.Color("#4a7c3a"),STONE=new THREE.Color("#6a7060"),STONE_M=new THREE.Color("#52624a");

function makeKapok(){ const h=9+Math.random()*4; const t=new THREE.CylinderGeometry(.35,.7,h,7); t.translate(0,h/2,0); setColor(t,BARK); const p=[t]; for(let i=0;i<5;i++){const r=2.6+Math.random()*1.4;const s=new THREE.IcosahedronGeometry(r,0);s.translate((Math.random()-.5)*2.5,h+Math.random()*1.6,(Math.random()-.5)*2.5);setColor(s,i%2?LEAF_M:LEAF_D);p.push(s);} return mergeGeoms(p); }
function makePalm(){ const h=6+Math.random()*3; const segs=6,p=[]; let px=0,pz=0; const lean=(Math.random()-.5)*.6; for(let i=0;i<segs;i++){const hs=h/segs;const c=new THREE.CylinderGeometry(.18,.22,hs,6);const x=px+lean*.25,z=pz+Math.sin(i)*.05;c.translate(x,(i+.5)*hs,z);setColor(c,BARK_L);p.push(c);px=x;pz=z;} const top=new THREE.Vector3(px+lean*.25,h,pz); const fr=7+Math.floor(Math.random()*3); for(let i=0;i<fr;i++){const ang=(i/fr)*Math.PI*2;const len=2.8+Math.random()*.8;const b=new THREE.BoxGeometry(len,.05,.5);b.translate(len/2,0,0);b.applyMatrix4(new THREE.Matrix4().makeRotationZ(-.35-Math.random()*.2));b.applyMatrix4(new THREE.Matrix4().makeRotationY(ang));b.translate(top.x,top.y,top.z);setColor(b,LEAF_M);p.push(b);} return mergeGeoms(p); }
function makeBushTree(){ const h=3+Math.random()*1.5;const t=new THREE.CylinderGeometry(.2,.35,h,6);t.translate(0,h/2,0);setColor(t,BARK);const p=[t];for(let i=0;i<3;i++){const r=1.4+Math.random()*.8;const s=new THREE.IcosahedronGeometry(r,0);s.translate((Math.random()-.5)*1.5,h+Math.random()*.6,(Math.random()-.5)*1.5);setColor(s,LEAF_M);p.push(s);}return mergeGeoms(p);}
function makeBush(){ const p=[];for(let i=0;i<3;i++){const r=.5+Math.random()*.5;const s=new THREE.IcosahedronGeometry(r,0);s.translate((Math.random()-.5)*.8,r*.7+Math.random()*.2,(Math.random()-.5)*.8);setColor(s,LEAF_D);p.push(s);}return mergeGeoms(p);}
function makeFern(){ const p=[];for(let i=0;i<5;i++){const ang=(i/5)*Math.PI*2;const len=.9+Math.random()*.4;const b=new THREE.BoxGeometry(len,.03,.18);b.translate(len/2,0,0);b.applyMatrix4(new THREE.Matrix4().makeRotationZ(-.4));b.applyMatrix4(new THREE.Matrix4().makeRotationY(ang));b.translate(0,.2,0);setColor(b,LEAF_L);p.push(b);}return mergeGeoms(p);}
function makeFlower(hex){ const p=[];const st=new THREE.CylinderGeometry(.03,.03,.5,4);st.translate(0,.25,0);setColor(st,LEAF_M);p.push(st);const h=new THREE.IcosahedronGeometry(.18,0);h.translate(0,.55,0);setColor(h,new THREE.Color(hex));p.push(h);return mergeGeoms(p);}
function makeRuinPyramid(){ const p=[];for(let i=0;i<4;i++){const w=8-i*1.5,h=1.2;const b=new THREE.BoxGeometry(w,h,w);b.translate(0,h*(i+.5),0);setColor(b,i%2?STONE_M:STONE);p.push(b);}const a=new THREE.BoxGeometry(1.6,.8,1.6);a.translate(0,4*1.2+.4,0);setColor(a,STONE_M);p.push(a);return mergeGeoms(p);}
function makeRuinArch(){ const p=[];const cL=new THREE.BoxGeometry(1,4,1);cL.translate(-2,2,0);setColor(cL,STONE);p.push(cL);const cR=new THREE.BoxGeometry(1,4,1);cR.translate(2,2,0);setColor(cR,STONE);p.push(cR);const t=new THREE.BoxGeometry(5,.8,1);t.translate(0,4.4,0);setColor(t,STONE_M);p.push(t);return mergeGeoms(p);}
function makeRuinColumns(){ const p=[];for(let i=0;i<4;i++){const h=1.5+Math.random()*2.5;const c=new THREE.CylinderGeometry(.4,.45,h,8);const a=(i/4)*Math.PI*2;c.translate(Math.cos(a)*2.5,h/2,Math.sin(a)*2.5);setColor(c,STONE_M);p.push(c);}const b=new THREE.BoxGeometry(7,.4,7);b.translate(0,.2,0);setColor(b,STONE);p.push(b);return mergeGeoms(p);}

const CHUNK=64, SEGS=24;
const VEG_SPEC=[{kind:"kapok",weight:1,minDist:7},{kind:"palm",weight:1,minDist:5},{kind:"bushTree",weight:2,minDist:4},{kind:"bush",weight:3,minDist:2.2},{kind:"fern",weight:3,minDist:1.6},{kind:"flowerRed",weight:1,minDist:1.4},{kind:"flowerYellow",weight:1,minDist:1.4},{kind:"flowerPurple",weight:1,minDist:1.4}];
const COLLISION_RADIUS={kapok:.6,palm:.25,bushTree:.35};

function placeChunk(cx,cz,seed){
  const rng=mulberry32((cx*73856093)^(cz*19349663)^seed); const out=[]; const ox=cx*CHUNK,oz=cz*CHUNK;
  if(hash2(cx,cz,seed^0xa5a5)>.965){ const types=["ruinPyramid","ruinArch","ruinColumns"]; out.push({kind:types[Math.floor(rng()*3)],x:ox+16+rng()*32,z:oz+16+rng()*32,rotY:rng()*Math.PI*2,scale:1}); }
  const cell=1.4, cells=Math.floor(CHUNK/cell), totalW=VEG_SPEC.reduce((a,b)=>a+b.weight,0);
  for(let gx=0;gx<cells;gx++) for(let gz=0;gz<cells;gz++){
    if(rng()>.55) continue;
    const px=ox+gx*cell+rng()*cell, pz=oz+gz*cell+rng()*cell;
    let pick=rng()*totalW, chosen=VEG_SPEC[0]; for(const s of VEG_SPEC){pick-=s.weight;if(pick<=0){chosen=s;break;}}
    let ok=true; for(const p of out){if(p.kind!==chosen.kind)continue;const dx=p.x-px,dz=p.z-pz;if(dx*dx+dz*dz<chosen.minDist*chosen.minDist){ok=false;break;}} if(!ok) continue;
    let nearRuin=false; for(const p of out){if(!p.kind.startsWith("ruin"))continue;const dx=p.x-px,dz=p.z-pz;if(dx*dx+dz*dz<36){nearRuin=true;break;}} if(nearRuin) continue;
    out.push({kind:chosen.kind,x:px,z:pz,rotY:rng()*Math.PI*2,scale:.85+rng()*.35});
  }
  return out;
}

function buildLibrary(){
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:0.9,metalness:0.0});
  const many=(fn,n)=>Array.from({length:n},fn);
  return{ material:mat, variants:{ kapok:many(makeKapok,4), palm:many(makePalm,4), bushTree:many(makeBushTree,4), bush:many(makeBush,3), fern:many(makeFern,3), flowerRed:[makeFlower("#c8392b")], flowerYellow:[makeFlower("#e8c542")], flowerPurple:[makeFlower("#8a4bbf")], ruinPyramid:[makeRuinPyramid()], ruinArch:[makeRuinArch()], ruinColumns:[makeRuinColumns()] }, dispose(){ for(const k in this.variants) for(const g of this.variants[k]) g.dispose(); } };
}

const COLLISION_CELL=8;
let VIEW=4;

class World{
  constructor(scene,seed,boundsMin,boundsMax){
    this.scene=scene;this.seed=seed;this.boundsMin=boundsMin;this.boundsMax=boundsMax;
    this.heightFn=createHeightFn(seed);this.lib=buildLibrary();
    this.terrainMat=new THREE.MeshStandardMaterial({color:new THREE.Color("#2a3d22"),roughness:0.95,metalness:0.0,flatShading:true});
    this.chunks=new Map();this.collisionGrid=new Map();
    this._buildBoundaryWalls();
  }
  key(cx,cz){return cx+","+cz;}
  collisionKey(x,z){return Math.floor(x/COLLISION_CELL)+","+Math.floor(z/COLLISION_CELL);}
  addCollision(x,z,radius){const k=this.collisionKey(x,z);if(!this.collisionGrid.has(k))this.collisionGrid.set(k,[]);this.collisionGrid.get(k).push({x,z,radius});}
  getCollisionsNear(x,z,range){
    const cells=Math.ceil(range/COLLISION_CELL)+1,cx=Math.floor(x/COLLISION_CELL),cz=Math.floor(z/COLLISION_CELL),result=[];
    for(let dx=-cells;dx<=cells;dx++) for(let dz=-cells;dz<=cells;dz++){const k=(cx+dx)+","+(cz+dz);const l=this.collisionGrid.get(k);if(l)for(const item of l){const d2=(item.x-x)**2+(item.z-z)**2;if(d2<=(range+item.radius)**2)result.push(item);}}
    return result;
  }
  _buildBoundaryWalls(){
    const segs=64;
    for(let i=0;i<segs;i++){
      const ang=(i/segs)*Math.PI*2;
      const r=this.boundsMax;
      const x=Math.cos(ang)*r, z=Math.sin(ang)*r;
      const geo=new THREE.CylinderGeometry(.4,.8,12,5);
      geo.translate(x,5,z);
      setColor(geo,new THREE.Color("#1f3d1a"));
      const mesh=new THREE.Mesh(geo,this.lib.material);
      this.scene.add(mesh);
    }
    const ringGeo=new THREE.RingGeometry(this.boundsMax-1,this.boundsMax+1,64);
    ringGeo.rotateX(-Math.PI/2);
    const ringMat=new THREE.MeshBasicMaterial({color:0xff4422,side:THREE.DoubleSide,transparent:true,opacity:.4});
    const ring=new THREE.Mesh(ringGeo,ringMat);
    ring.position.y=.05;
    this.scene.add(ring);
  }
  update(px,pz){ const pcx=Math.floor(px/CHUNK),pcz=Math.floor(pz/CHUNK),need=new Set(); const range=Math.ceil(VIEW); for(let dx=-range;dx<=range;dx++) for(let dz=-range;dz<=range;dz++){const k=this.key(pcx+dx,pcz+dz);need.add(k);if(!this.chunks.has(k))this.create(pcx+dx,pcz+dz);} for(const[k,rec]of this.chunks)if(!need.has(k)){this.drop(rec);this.chunks.delete(k);} }
  create(cx,cz){
    const geo=new THREE.PlaneGeometry(CHUNK,CHUNK,SEGS,SEGS); geo.rotateX(-Math.PI/2);
    const pos=geo.attributes.position,ox=cx*CHUNK,oz=cz*CHUNK;
    for(let i=0;i<pos.count;i++){const x=pos.getX(i)+ox,z=pos.getZ(i)+oz;pos.setY(i,this.heightFn(x,z));}
    geo.computeVertexNormals();
    const terrain=new THREE.Mesh(geo,this.terrainMat); terrain.receiveShadow=true; terrain.position.set(ox,0,oz); this.scene.add(terrain);
    const placements=placeChunk(cx,cz,this.seed); const byKind=new Map();
    for(const p of placements){const a=byKind.get(p.kind);if(a)a.push(p);else byKind.set(p.kind,[p]);}
    const groups=[],dummy=new THREE.Object3D();
    for(const[kind,list]of byKind){const vs=this.lib.variants[kind];const buckets=vs.map(()=>[]);list.forEach((p,i)=>buckets[i%vs.length].push(p));vs.forEach((g,i)=>{const b=buckets[i];if(!b.length)return;const m=new THREE.InstancedMesh(g,this.lib.material,b.length);b.forEach((p,j)=>{const y=this.heightFn(p.x,p.z);dummy.position.set(p.x,y,p.z);dummy.rotation.set(0,p.rotY,0);dummy.scale.setScalar(p.scale);dummy.updateMatrix();m.setMatrixAt(j,dummy.matrix);});m.instanceMatrix.needsUpdate=true;this.scene.add(m);groups.push(m);});}
    for(const p of placements)if(p.kind==="kapok"||p.kind==="palm"||p.kind==="bushTree"){const r=COLLISION_RADIUS[p.kind];if(r)this.addCollision(p.x,p.z,r);}
    this.chunks.set(this.key(cx,cz),{terrain,groups});
  }
  drop(rec){this.scene.remove(rec.terrain);rec.terrain.geometry.dispose();for(const m of rec.groups){this.scene.remove(m);m.dispose();}}
  dispose(){for(const rec of this.chunks.values())this.drop(rec);this.chunks.clear();this.lib.dispose();this.terrainMat.dispose();this.collisionGrid.clear();}
}

// ─── Poses estáticas para outros jogadores ───
const REMOTE_POSES = {
  EmPe:     { rootRotX:0,     rootPosY:0,     ombroEsqX:0,     ombroDirX:0,     quadEsqX:0,     quadDirX:0    },
  Sentando: { rootRotX:-0.01, rootPosY:-0.45, ombroEsqX:0.18,  ombroDirX:0.32,  quadEsqX:-1.52, quadDirX:-1.53},
  Deitando: { rootRotX:1.57,  rootPosY:-0.10, ombroEsqX:0,     ombroDirX:-0.02, quadEsqX:-0.01, quadDirX:-0.02},
};
window._currentPose = 'EmPe';

// ─── Config HUD ───
const DEFAULT_CFG={joystick:{x:.12,y:.78,size:.14},look:{x:.84,y:.75,size:.16},fireSize:80,jumpSize:64};
function loadCfg(){ try{const s=localStorage.getItem("camaleom_hud_v2");if(s){const c=JSON.parse(s);if(c.joystick&&c.look)return c;}}catch(e){} return JSON.parse(JSON.stringify(DEFAULT_CFG)); }
function saveCfg(c){ try{localStorage.setItem("camaleom_hud_v2",JSON.stringify(c));}catch(e){} }
function applyCfg(c){
  const s=document.documentElement.style;
  s.setProperty("--joy-x",c.joystick.x);s.setProperty("--joy-y",c.joystick.y);s.setProperty("--joy-size",c.joystick.size);
  s.setProperty("--lk-x",c.look.x);s.setProperty("--lk-y",c.look.y);s.setProperty("--lk-size",c.look.size);
  s.setProperty("--fire-size",(c.fireSize||80)+"px");
  s.setProperty("--jump-size",(c.jumpSize||64)+"px");
}
function getCfgFromSliders(){
  const g=id=>parseFloat(document.getElementById(id).value);
  return{joystick:{x:g("joy-x-sl"),y:g("joy-y-sl"),size:g("joy-sz-sl")},look:{x:g("lk-x-sl"),y:g("lk-y-sl"),size:g("lk-sz-sl")},fireSize:g("fire-sz-sl"),jumpSize:g("jump-sz-sl")};
}
function setSlidersFromCfg(c){
  try {
    const pairs=[["joy-x-sl","joy-x-val",c.joystick.x],["joy-y-sl","joy-y-val",c.joystick.y],["joy-sz-sl","joy-sz-val",c.joystick.size],["lk-x-sl","lk-x-val",c.look.x],["lk-y-sl","lk-y-val",c.look.y],["lk-sz-sl","lk-sz-val",c.look.size]];
    for(const[slId,valId,v]of pairs){ const sl=document.getElementById(slId); if(sl)sl.value=v; const d=document.getElementById(valId); if(d)d.textContent=parseFloat(v).toFixed(2); }
    const fireSl=document.getElementById("fire-sz-sl"); if(fireSl)fireSl.value=c.fireSize||80;
    const fireVal=document.getElementById("fire-sz-val"); if(fireVal)fireVal.textContent=(c.fireSize||80)+"px";
    const jumpSl=document.getElementById("jump-sz-sl"); if(jumpSl)jumpSl.value=c.jumpSize||64;
    const jumpVal=document.getElementById("jump-sz-val"); if(jumpVal)jumpVal.textContent=(c.jumpSize||64)+"px";
  } catch(e){}
}

// ─── Fire button state ───
const fireState={active:false};
let firePointerId=null, lastShotTime=0;
const FIRE_RATE=140;

function showHitIndicator(text){
  const el=document.getElementById('hit-indicator');
  el.textContent=text; el.classList.add('visible');
  clearTimeout(el._t); el._t=setTimeout(()=>el.classList.remove('visible'),2000);
}

// ─── MobileFPS ───
class MobileFPS{
  constructor(cam,heightFn){
    this.cam=cam;this.heightFn=heightFn;
    this.yaw=0;this.pitch=0;this.pos=new THREE.Vector3(0,2,0);
    this.vy=0;this.onGround=true;
    this.jsActive=false;this.jsDx=0;this.jsDy=0;this.jsRadius=0;
    this._ptrs={};this._camLast={};this._editMode=false;this._editId=null;this._editTarget=null;this._editStart=null;
    this._gameActive=false;this._SENS=.0038;
    this._joyEl=document.getElementById("joystick-container");
        this._joyStick=document.getElementById("joystick-stick");
    this._fireContEl=document.getElementById("fire-button-container");
    this._bindEvents();
    this._spPaused = false; // Patch para Singleplayer
    this._SP_SLOW = false;  // Patch para Singleplayer
    this._spPatched = false;
  }
  setGameActive(v){this._gameActive=v;}
  setEditMode(v){
    this._editMode=v;
    this._joyEl.classList.toggle("editing",v);
    const fb=document.getElementById("fire-button"); if(fb)fb.classList.toggle("editing",v);
    if(v){this.jsActive=false;this._joyStick.style.transform="translate(-50%,-50%)";this._joyEl.classList.remove("active");this._ptrs={};this._camLast={};}
  }
  _joyRect(){return this._joyEl.getBoundingClientRect();}
  _fireRect(){return this._fireContEl?this._fireContEl.getBoundingClientRect():new DOMRect();}
  _inCircle(px,py,rect){const cx=rect.left+rect.width/2,cy=rect.top+rect.height/2,r=rect.width/2*1.2;return(px-cx)**2+(py-cy)**2<=r*r;}
  _bindEvents(){
    const canvas=document.getElementById("c");
    canvas.addEventListener("pointerdown",e=>{
      e.preventDefault();
      if(!this._gameActive) return;
      const px=e.clientX,py=e.clientY,id=e.pointerId;
      if(!document.getElementById("settings-panel").classList.contains("hidden")) return;
      if(this._editMode){
        if(this._inCircle(px,py,this._joyRect())){this._editId=id;this._editTarget="joystick";const c=getCfgFromSliders();this._editStart={px,py,cfgX:c.joystick.x,cfgY:c.joystick.y};}
        else if(this._inCircle(px,py,this._fireRect())){this._editId=id;this._editTarget="look";const c=getCfgFromSliders();this._editStart={px,py,cfgX:c.look.x,cfgY:c.look.y};}
        return;
      }
      const jR=this._joyRect(),fR=this._fireRect();
      if(this._inCircle(px,py,jR)){this._ptrs[id]="joystick";this.jsRadius=jR.width/2;this.jsActive=true;const cx=jR.left+jR.width/2,cy=jR.top+jR.height/2;this.jsDx=px-cx;this.jsDy=py-cy;this._drawJoy();this._joyEl.classList.add("active");}
      else if(this._inCircle(px,py,fR)){this._ptrs[id]="fire";this._camLast[id]={x:px,y:py};}
      else{this._ptrs[id]="camera";this._camLast[id]={x:px,y:py};}
    },{passive:false});
    canvas.addEventListener("pointermove",e=>{
      e.preventDefault();
      if(!this._gameActive) return;
      const px=e.clientX,py=e.clientY,id=e.pointerId;
      if(this._editMode){
        if(this._editId!==id||!this._editTarget||!this._editStart) return;
        const dx=(px-this._editStart.px)/window.innerWidth,dy=(py-this._editStart.py)/window.innerHeight;
        const c=getCfgFromSliders();
        if(this._editTarget==="joystick"){c.joystick.x=Math.max(.05,Math.min(.45,this._editStart.cfgX+dx));c.joystick.y=Math.max(.35,Math.min(.95,this._editStart.cfgY+dy));document.getElementById("joy-x-sl").value=c.joystick.x;document.getElementById("joy-x-val").textContent=c.joystick.x.toFixed(2);document.getElementById("joy-y-sl").value=c.joystick.y;document.getElementById("joy-y-val").textContent=c.joystick.y.toFixed(2);}
        else{c.look.x=Math.max(.55,Math.min(.97,this._editStart.cfgX+dx));c.look.y=Math.max(.30,Math.min(.95,this._editStart.cfgY+dy));if(document.getElementById("lk-x-sl")){document.getElementById("lk-x-sl").value=c.look.x;document.getElementById("lk-x-val").textContent=c.look.x.toFixed(2);document.getElementById("lk-y-sl").value=c.look.y;document.getElementById("lk-y-val").textContent=c.look.y.toFixed(2);}}
        applyCfg(c); return;
      }
      const t=this._ptrs[id];
      if(t==="joystick"){const jR=this._joyRect();this.jsDx=px-(jR.left+jR.width/2);this.jsDy=py-(jR.top+jR.height/2);this._drawJoy();}
      else if(t==="fire"||t==="camera"){const last=this._camLast[id];if(!last)return;const ddx=px-last.x,ddy=py-last.y;last.x=px;last.y=py;this.yaw-=ddx*this._SENS;this.pitch=Math.max(-.5,Math.min(1.0,this.pitch-ddy*this._SENS));}
    },{passive:false});
    const up=e=>{
      const t=this._ptrs[e.pointerId];
      if(t==="joystick"){this.jsActive=false;this.jsDx=0;this.jsDy=0;this._joyStick.style.transform="translate(-50%,-50%)";this._joyEl.classList.remove("active");}
      if(this._editId===e.pointerId){this._editId=null;this._editTarget=null;this._editStart=null;}
      delete this._ptrs[e.pointerId];delete this._camLast[e.pointerId];
    };
    canvas.addEventListener("pointerup",up,{passive:true});
    canvas.addEventListener("pointercancel",up,{passive:true});
  }
  _drawJoy(){
    const r=this.jsRadius,mag=Math.sqrt(this.jsDx**2+this.jsDy**2),clamped=Math.min(mag,r*.7);
    const ang=Math.atan2(this.jsDy,this.jsDx);
    const tx=Math.cos(ang)*clamped,ty=Math.sin(ang)*clamped;
    this._joyStick.style.transform=`translate(calc(-50% + ${tx}px),calc(-50% + ${ty}px))`;
  }
  jump(){if(this.onGround){this.vy=6;this.onGround=false;}}
  update(dt,world){
    if(!this._gameActive) return;
    if(this._spPaused) {
      this.jsActive = false; // congela input físico
      // Mantém o loop da câmera ativo
      this.cam.position.copy(this.pos);
      this.cam.rotation.order="YXZ";this.cam.rotation.y=this.yaw;this.cam.rotation.x=this.pitch;
      return;
    }
    const SPEED=4.8,GRAV=-18;
    let mx=0,mz=0;
    if(this.jsActive&&this.jsRadius>0){const mag=Math.sqrt(this.jsDx**2+this.jsDy**2),norm=Math.min(mag,this.jsRadius)/this.jsRadius;const ang=Math.atan2(this.jsDy,this.jsDx);mx=Math.cos(ang)*norm;mz=Math.sin(ang)*norm;}
    const cy=Math.cos(this.yaw),sy=Math.sin(this.yaw);
    let dx=(cy*mx+sy*mz)*SPEED*dt, dz=(-sy*mx+cy*mz)*SPEED*dt;
    // Slow patch
    if(this._SP_SLOW){ dx*=0.35; dz*=0.35; }

    const nx=this.pos.x+dx,nz=this.pos.z+dz;
    const d=Math.sqrt(nx**2+nz**2);
    if(d>world.boundsMax){const sc=world.boundsMax/d;dx=nx*sc-this.pos.x;dz=nz*sc-this.pos.z;}
    const cols=world.getCollisionsNear(this.pos.x,this.pos.z,1.2);
    for(let iter=0;iter<3;iter++){for(const c of cols){const dx2=(this.pos.x+dx)-c.x,dz2=(this.pos.z+dz)-c.z;const dist=Math.sqrt(dx2**2+dz2**2)||0.001;const minD=c.radius+.52;if(dist<minD){const push=((minD-dist)/dist);dx+=dx2*push;dz+=dz2*push;}}}
    this.pos.x+=dx;this.pos.z+=dz;
    this.vy+=GRAV*dt;this.pos.y+=this.vy*dt;
    const groundLevel=world.heightFn(this.pos.x,this.pos.z);
    const POSE_CAM_H={EmPe:1.65,Sentando:0.75,Deitando:0.30};
    const targetCamH=POSE_CAM_H[window._currentPose||'EmPe']??1.15;
    if(!this._poseH) this._poseH=1.15;
    this._poseH+=(targetCamH-this._poseH)*Math.min(dt*6,1);
    const cameraHeight=groundLevel+this._poseH;
    if(this.pos.y<=cameraHeight){this.pos.y=cameraHeight;this.vy=0;this.onGround=true;}
    this.cam.position.copy(this.pos);
    this.cam.rotation.order="YXZ";this.cam.rotation.y=this.yaw;this.cam.rotation.x=this.pitch;
  }
}

// ─── Fire button events ───
function bindFireEvents(controls,camera,scene,shoot,isSeeker){
  const fireBtn=document.getElementById("fire-button");
  if(!fireBtn) return;
  fireBtn.addEventListener("pointerdown",e=>{
    e.preventDefault();
    firePointerId=e.pointerId;
    fireState.active=true;
    fireBtn.classList.add("pressed");
    controls._ptrs[e.pointerId]="fire";
    controls._camLast[e.pointerId]={x:e.clientX,y:e.clientY};
    if(isSeeker) shoot();
  },{passive:false});
  document.addEventListener("pointermove",e=>{
    if(e.pointerId!==firePointerId||!fireState.active) return;
    const last=controls._camLast[e.pointerId];
    let dx=e.movementX||0, dy=e.movementY||0;
    if(!e.movementX && last){dx=e.clientX-last.x; dy=e.clientY-last.y;}
    if(last){last.x=e.clientX;last.y=e.clientY;}
    controls.yaw-=dx*.0038;
    controls.pitch=Math.max(-.5,Math.min(1.0,controls.pitch-dy*.0038));
    if(isSeeker) shoot();
  });
  document.addEventListener("pointerup",e=>{
    if(e.pointerId!==firePointerId) return;
    firePointerId=null; fireState.active=false;
    fireBtn.classList.remove("pressed");
    delete controls._ptrs[e.pointerId];
    delete controls._camLast[e.pointerId];
  });
}

// ─── Outros jogadores (fantasmas simples) ───
const otherPlayers = new Map();

// ── Construtor do boneco R9 (mesmo modelo do lobby) ──
function criarBonecoR9_game() {
  const m = {
    headDiam:0.62, headH:0.48, headPX:0, headPY:0.69, headPZ:0,
    torsoW:0.92, torsoH:1.1, torsoD:0.43, torsoPX:0, torsoPY:-0.1, torsoPZ:0,
    armLW:0.48, armLH:1.1, armLD:0.4, armLPX:-0.66, armLPY:-0.1, armLPZ:0,
    armRW:0.48, armRH:1.1, armRD:0.4, armRPX:0.66,  armRPY:-0.1, armRPZ:0,
    legLW:0.45, legLH:1.1, legLD:0.45, legLPX:-0.23, legLPY:-1.15, legLPZ:0,
    legRW:0.45, legRH:1.1, legRD:0.45, legRPX:0.23,  legRPY:-1.15, legRPZ:0,
  };
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xD8D8D8, roughness: 0.9, metalness: 0 });
  function p(geo, pai, px, py, pz){
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.set(px, py, pz); pai.add(mesh); return mesh;
  }
  p(new THREE.BoxGeometry(m.torsoW, m.torsoH, m.torsoD), root, m.torsoPX, m.torsoPY, m.torsoPZ);
  const r = m.headDiam / 2;
  p(new THREE.CylinderGeometry(r, r, m.headH, 24), root, m.headPX, m.headPY, m.headPZ);
  const ombroEsq = new THREE.Group();
  ombroEsq.position.set(m.armLPX, m.armLPY + m.armLH/2, m.armLPZ);
  root.add(ombroEsq);
  p(new THREE.BoxGeometry(m.armLW, m.armLH, m.armLD), ombroEsq, 0, -m.armLH/2, 0);
  const ombroDir = new THREE.Group();
  ombroDir.position.set(m.armRPX, m.armRPY + m.armRH/2, m.armRPZ);
  root.add(ombroDir);
  p(new THREE.BoxGeometry(m.armRW, m.armRH, m.armRD), ombroDir, 0, -m.armRH/2, 0);
  const quadEsq = new THREE.Group();
  quadEsq.position.set(m.legLPX, m.legLPY + m.legLH/2, m.legLPZ);
  root.add(quadEsq);
  p(new THREE.BoxGeometry(m.legLW, m.legLH, m.legLD), quadEsq, 0, -m.legLH/2, 0);
  const quadDir = new THREE.Group();
  quadDir.position.set(m.legRPX, m.legRPY + m.legRH/2, m.legRPZ);
  root.add(quadDir);
  p(new THREE.BoxGeometry(m.legRW, m.legRH, m.legRD), quadDir, 0, -m.legRH/2, 0);
  const baseY = -Math.min(m.legLPY - m.legLH/2, m.legRPY - m.legRH/2);
  root.position.y = baseY;
  return { modelo: root, pivots: { ombroEsq, ombroDir, quadEsq, quadDir }, baseY, material: mat };
}

// Keyframes de andar (compartilhados)
const REMOTE_WALK_KFS = [
  { time:0,      ombroEsqX:0,    ombroDirX:0,    quadEsqX:0,    quadDirX:0    },
  { time:0.2731, ombroEsqX:0.31, ombroDirX:-0.27,quadEsqX:-0.32,quadDirX:0.34 },
  { time:0.5204, ombroEsqX:-0.3, ombroDirX:0.25, quadEsqX:0.4,  quadDirX:-0.36},
  { time:0.7983, ombroEsqX:0.36, ombroDirX:-0.24,quadEsqX:-0.26,quadDirX:0.36 },
  { time:1.0501, ombroEsqX:-0.36,ombroDirX:0.21, quadEsqX:0.24, quadDirX:-0.47},
  { time:1.3149, ombroEsqX:0.33, ombroDirX:-0.24,quadEsqX:-0.37,quadDirX:0.36 },
  { time:1.5819, ombroEsqX:-0.5, ombroDirX:0.21, quadEsqX:0.33, quadDirX:-0.52},
  { time:1.8292, ombroEsqX:0.47, ombroDirX:-0.49,quadEsqX:-0.37,quadDirX:0.29 },
  { time:1.9956, ombroEsqX:-0.21,ombroDirX:0.16, quadEsqX:0.1,  quadDirX:-0.18},
];
const REMOTE_WALK_DUR = 2;
function sampleRemoteWalk(t){
  const kfs = REMOTE_WALK_KFS;
  let a = kfs[0], b = kfs[kfs.length-1];
  for (let i=0;i<kfs.length-1;i++){
    if (t>=kfs[i].time && t<=kfs[i+1].time){ a=kfs[i]; b=kfs[i+1]; break; }
  }
  const span = b.time - a.time;
  const frac = span < 0.0001 ? 1 : (t - a.time) / span;
  return {
    ombroEsqX: a.ombroEsqX + (b.ombroEsqX - a.ombroEsqX) * frac,
    ombroDirX: a.ombroDirX + (b.ombroDirX - a.ombroDirX) * frac,
    quadEsqX:  a.quadEsqX  + (b.quadEsqX  - a.quadEsqX)  * frac,
    quadDirX:  a.quadDirX  + (b.quadDirX  - a.quadDirX)  * frac,
  };
}

function relayMove(msg){
  const pData=msg.data||msg;
  const pId=msg.id||msg.playerId;
  if(!pId||pId===window.myId) return;
  const item=otherPlayers.get(pId);
  if(item){
    item.targetPos.set(pData.x, pData.y, pData.z);
    item.targetYaw=pData.yaw||0;
    item.isMoving = !!pData.isMoving;
    if(pData.pose) item.currentPose = pData.pose;
    if(pData.camoColor && item.material){
      item.material.color.set(pData.camoColor);
      item.camoColor = pData.camoColor;
    } else if(pData.camoColor===null && item.camoColor && item.material){
      item.material.color.set(0xD8D8D8);
      item.camoColor = null;
    }
  }
}

// ─── Lançar o jogo ───
let _gameStarted=false;
async function launchGameWorld(gameInitData){
  if(_gameStarted){return;}
  _gameStarted=true;

  const data=gameInitData||{};
  window.myRole=data.myRole||'hider';

  document.getElementById("lobby-layer").style.display="none";
  document.getElementById("game-layer").style.display="block";

  ["joystick-container","jump-btn","pose-btn","fire-button-container","settings-btn"].forEach(id=>{const el=document.getElementById(id);if(el)el.classList.remove("hidden");});

  const fireBtn=document.getElementById("fire-button");
  if(fireBtn){
    if(window.myRole==='seeker'){ fireBtn.textContent='🔫'; fireBtn.classList.remove('hider'); }
    else{ fireBtn.textContent=''; fireBtn.classList.add('hider'); }
  }

  const roleBadge=document.getElementById("role-badge");
  if(window.myRole==='seeker') roleBadge.innerHTML='🔴 Buscador';
  else roleBadge.innerHTML='🟢 Escondedor';

  // ── Notifica HUD do MP (timer, botões camo/3p/espectar) ──
  if(window._mpOnGameStart) window._mpOnGameStart({
    myRole: window.myRole,
    hideTime: data.gameHideTime || data.hideTime || 30,
    roles: data.roles || {},
  });
  // Aplica papéis dos remotos quando spawnarem
  if(data.roles){
    window._mpRolesById = data.roles;
  }

  const seedStr=data.gameSeed||'jungle';
  const boundsMin=data.worldBoundsMin||100;
  const boundsMax=data.worldBoundsMax||500;

  const canvas=document.getElementById("c");
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.setSize(innerWidth,innerHeight);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.1;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;

  const scene=new THREE.Scene();
  const fogCol=new THREE.Color("#0c150c");
  scene.background=fogCol;
  scene.fog=new THREE.FogExp2(fogCol.getHex(),.016);

  const camera=new THREE.PerspectiveCamera(72,innerWidth/innerHeight,.05,400);

  const sun=new THREE.DirectionalLight(0xfff0cc,1.6);
  sun.position.set(60,120,40);
  sun.castShadow=true;
  sun.shadow.mapSize.width=2048;
  sun.shadow.mapSize.height=2048;
  sun.shadow.camera.near=0.5;sun.shadow.camera.far=500;
  sun.shadow.camera.left=-80;sun.shadow.camera.right=80;
  sun.shadow.camera.top=80;sun.shadow.camera.bottom=-80;
  sun.shadow.bias=-0.0003;sun.shadow.normalBias=0.02;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0x707a7a,0.65));
  scene.add(new THREE.HemisphereLight(0xa8bca8,0x5a4a30,0.60));
  const fill=new THREE.DirectionalLight(0xc8d4e0,0.40);
  fill.position.set(-40,30,-20);scene.add(fill);
  const rim=new THREE.DirectionalLight(0xffe0bb,0.28);
  rim.position.set(0,10,-60);scene.add(rim);

  const composer=new EffectComposer(renderer);
  composer.setSize(innerWidth,innerHeight);
  composer.addPass(new RenderPass(scene,camera));
  composer.addPass(new OutputPass());

  const world=new World(scene,stringSeed(seedStr),boundsMin,boundsMax);
  document.getElementById("hud-seed").textContent=seedStr;

  const fpGroup=new THREE.Group();
  camera.add(fpGroup);
  scene.add(camera);

  if(window.myRole==='seeker'){
    const fpArmMat=new THREE.MeshStandardMaterial({color:0x10b981,roughness:.7,metalness:.05});
    const fpArm=new THREE.Mesh(new THREE.BoxGeometry(.08,.08,.35),fpArmMat);
    fpArm.position.set(.12,-.16,-.28);
    fpArm.rotation.set(-.15,-.1,0);
    fpGroup.add(fpArm);
    const addP=(w,h,d,x,y,z,col)=>{ const g=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:col,roughness:.7,metalness:.15})); g.position.set(x,y,z); fpGroup.add(g); };
    addP(.025,.025,.3,.12,-.11,-.42,'#cccccc');
    addP(.05,.05,.22,.12,-.12,-.3,'#eeeeee');
    addP(.04,.06,.15,.12,-.14,-.18,'#aaaaaa');
    addP(.03,.09,.04,.12,-.18,-.28,'#888888');
    addP(.025,.08,.03,.12,-.16,-.32,'#bbbbbb');
  }
  window._fpGroup = fpGroup;

  const controls=new MobileFPS(camera,world.heightFn);
  otherPlayers.clear();

  // ── Boneco LOCAL (para 3ª pessoa) ──
  const localBuilt = criarBonecoR9_game();
  localBuilt.modelo.visible = false; // só aparece em 3ª pessoa
  scene.add(localBuilt.modelo);
  const localMesh = localBuilt.modelo;
  let localWalkTime = 0;

  const cfg=loadCfg(); applyCfg(cfg); setSlidersFromCfg(cfg);

  let fpRecoil=0;

  function shoot(){
    if(window.myRole!=='seeker') return;
    const now=performance.now();
    if(now-lastShotTime<FIRE_RATE) return;
    lastShotTime=now;
    playShootSound();
    fpRecoil=0.08;
    // tracer visual
    const tracerGeo=new THREE.CylinderGeometry(.008,.008,1.5,4);
    tracerGeo.rotateX(Math.PI/2);
    const tracer=new THREE.Mesh(tracerGeo,new THREE.MeshBasicMaterial({color:0xffff44,transparent:true,opacity:.8}));
    const dir=new THREE.Vector3(); camera.getWorldDirection(dir);
    const tip=new THREE.Vector3(.12,-.11,-.55).applyMatrix4(camera.matrixWorld);
    tracer.position.copy(tip); tracer.lookAt(tip.clone().add(dir));
    scene.add(tracer); setTimeout(()=>scene.remove(tracer),80);
    // raycasting simples contra fantasmas remotos
    const rayOrigin=camera.position.clone(), rayDir=dir.clone().normalize();
    for(const[pId,item]of otherPlayers.entries()){
      const d=item.targetPos.clone().sub(rayOrigin);
      const t=d.dot(rayDir);
      if(t<0) continue;
      const closest=rayOrigin.clone().add(rayDir.clone().multiplyScalar(t));
      if(closest.distanceTo(item.targetPos)<0.8){
        if(window.wsSend) window.wsSend({type:'hitPlayer',targetId:pId});
        if(window._spOnHumanHit) window._spOnHumanHit(pId); // SP Hook
        showHitIndicator('💥 ACERTOU ALGUÉM!');
        const flash=new THREE.Mesh(new THREE.IcosahedronGeometry(.15,0),new THREE.MeshBasicMaterial({color:0xff0000,transparent:true,opacity:.9}));
        flash.position.copy(item.targetPos);
        scene.add(flash); setTimeout(()=>scene.remove(flash),150);
        break;
      }
    }
  }

  bindFireEvents(controls,camera,scene,shoot,window.myRole==='seeker');

  window.togglePosePanel = function(){
    const panel = document.getElementById('pose-panel');
    if(panel) panel.classList.toggle('hidden');
  };
  window.selectPose = function(poseName){
    window._currentPose = poseName;
    document.querySelectorAll('.pose-btn-opt').forEach(b => b.classList.remove('ativa'));
    const btn = document.getElementById('pose-opt-' + poseName.toLowerCase());
    if(btn) btn.classList.add('ativa');
    const poseEmoji = { EmPe:'🧍', Sentando:'🪑', Deitando:'🛌' };
    const poseBtn = document.getElementById('pose-btn');
    if(poseBtn) poseBtn.textContent = poseEmoji[poseName] || '🧍';
    const panel = document.getElementById('pose-panel');
    if(panel) panel.classList.add('hidden');
    if(window.wsSend) window.wsSend({type:'playerPose', pose: poseName});
  };
  document.getElementById('c').addEventListener('pointerdown', ()=>{
    const panel = document.getElementById('pose-panel');
    if(panel) panel.classList.add('hidden');
  });

  document.getElementById("jump-btn").addEventListener("click",()=>controls.jump());
  document.getElementById("jump-btn").addEventListener("touchstart",e=>{e.preventDefault();controls.jump();});

  const settingsPanel=document.getElementById("settings-panel");
  const editModeBtn=document.getElementById("edit-mode-btn");
  document.getElementById("settings-btn").addEventListener("click",()=>{
    settingsPanel.classList.toggle("hidden");
    if(!settingsPanel.classList.contains("hidden")){controls.setEditMode(false);editModeBtn.classList.remove("active");}
  });
  document.getElementById("btn-close").addEventListener("click",()=>{settingsPanel.classList.add("hidden");controls.setEditMode(false);editModeBtn.classList.remove("active");});
  document.getElementById("btn-save").addEventListener("click",()=>{saveCfg(getCfgFromSliders());settingsPanel.classList.add("hidden");controls.setEditMode(false);editModeBtn.classList.remove("active");});
  document.getElementById("btn-reset").addEventListener("click",()=>{applyCfg(DEFAULT_CFG);setSlidersFromCfg(DEFAULT_CFG);saveCfg(DEFAULT_CFG);});
  editModeBtn.addEventListener("click",()=>{const next=!controls._editMode;controls.setEditMode(next);editModeBtn.classList.toggle("active",next);if(next)settingsPanel.classList.add("hidden");});

  const SLIDERS=[["joy-x-sl","joy-x-val"],["joy-y-sl","joy-y-val"],["joy-sz-sl","joy-sz-val"],["lk-x-sl","lk-x-val"],["lk-y-sl","lk-y-val"],["lk-sz-sl","lk-sz-val"]];
  for(const[slId,valId]of SLIDERS){
    const sl=document.getElementById(slId);
    if(sl) sl.addEventListener("input",function(){ const d=document.getElementById(valId); if(d)d.textContent=parseFloat(this.value).toFixed(2); applyCfg(getCfgFromSliders()); });
  }
  document.getElementById("fire-sz-sl").addEventListener("input",function(){document.getElementById("fire-sz-val").textContent=this.value+"px";applyCfg(getCfgFromSliders());});
  document.getElementById("jump-sz-sl").addEventListener("input",function(){document.getElementById("jump-sz-val").textContent=this.value+"px";applyCfg(getCfgFromSliders());});

  settingsPanel.addEventListener("pointerdown",e=>e.stopPropagation());
  settingsPanel.addEventListener("pointermove",e=>e.stopPropagation());
  settingsPanel.addEventListener("pointerup",e=>e.stopPropagation());

  controls.setGameActive(true);

  addEventListener("resize",()=>{
    const w=innerWidth,h=innerHeight;
    renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();composer.setSize(w,h);
  });

  let last=performance.now(),acc=0,frames=0;
  const xEl=document.getElementById("hud-x"),zEl=document.getElementById("hud-z"),fpsEl=document.getElementById("hud-fps");
  let sendTick=0, animTime=0;

  /* ── EXPOSE CONTEXT TO SINGLEPLAYER MODULE ── */
  window._gameCtx = { scene, camera, controls, world, otherPlayers, renderer, composer, localMesh, fpGroup };

  function tick(){
    const now=performance.now(),dt=Math.min((now-last)/1000,.05); last=now;

    controls.update(dt,world);
    world.update(controls.pos.x,controls.pos.z);

    const isMoving=controls.jsActive&&(Math.abs(controls.jsDx)>1||Math.abs(controls.jsDy)>1);
    window._playerIsMoving = isMoving;
    if(isMoving&&controls.onGround) setWalkingSound(true);
    else setWalkingSound(false);

    animTime+=dt*(isMoving?12:3);
    const swayX=Math.sin(animTime)*(isMoving?.015:.003);
    const swayY=Math.abs(Math.cos(animTime))*(isMoving?.012:.002)-fpRecoil;
    fpGroup.position.set(swayX,swayY,0);
    if(fpRecoil>0){fpRecoil-=dt*.5;if(fpRecoil<0)fpRecoil=0;}

    for(const item of otherPlayers.values()){
      if(!item.modelo) continue;
      const targetGroundY = item.targetPos.y - 1.65;
      if(!item.initialized){
        item.currentPos.set(item.targetPos.x, targetGroundY, item.targetPos.z);
        item.currentYaw = item.targetYaw;
        item.initialized = true;
      } else {
        const lerp = Math.min(dt * 12, 1);
        item.currentPos.x += (item.targetPos.x - item.currentPos.x) * lerp;
        item.currentPos.y += (targetGroundY     - item.currentPos.y) * lerp;
        item.currentPos.z += (item.targetPos.z - item.currentPos.z) * lerp;
        let dy = item.targetYaw - item.currentYaw;
        while(dy >  Math.PI) dy -= Math.PI*2;
        while(dy < -Math.PI) dy += Math.PI*2;
        item.currentYaw += dy * lerp;
      }
      item.modelo.position.set(item.currentPos.x, item.currentPos.y + item.baseY, item.currentPos.z);
      item.modelo.rotation.y = item.currentYaw + Math.PI;

      const pose = item.currentPose || 'EmPe';
      const useStaticPose = (pose !== 'EmPe') && !item.isMoving;

      if(useStaticPose){
        const pd = REMOTE_POSES[pose];
        if(pd){
          const lf2 = Math.min(5 * dt, 1);
          item.smooth.ombroEsqX += (pd.ombroEsqX - item.smooth.ombroEsqX) * lf2;
          item.smooth.ombroDirX += (pd.ombroDirX - item.smooth.ombroDirX) * lf2;
          item.smooth.quadEsqX  += (pd.quadEsqX  - item.smooth.quadEsqX)  * lf2;
          item.smooth.quadDirX  += (pd.quadDirX  - item.smooth.quadDirX)  * lf2;
          item.smooth.rootRotX  += (pd.rootRotX  - item.smooth.rootRotX)  * lf2;
          item.smooth.rootPosY  += (pd.rootPosY  - item.smooth.rootPosY)  * lf2;
        }
      } else {
        if(item.isMoving){
          item.walkTime = (item.walkTime + dt) % REMOTE_WALK_DUR;
        } else {
          item.walkTime = 0;
        }
        const target = item.isMoving
          ? sampleRemoteWalk(item.walkTime)
          : { ombroEsqX:0, ombroDirX:0, quadEsqX:0, quadDirX:0 };
        const lf = Math.min(10 * dt, 1);
        item.smooth.ombroEsqX += (target.ombroEsqX - item.smooth.ombroEsqX) * lf;
        item.smooth.ombroDirX += (target.ombroDirX - item.smooth.ombroDirX) * lf;
        item.smooth.quadEsqX  += (target.quadEsqX  - item.smooth.quadEsqX)  * lf;
        item.smooth.quadDirX  += (target.quadDirX  - item.smooth.quadDirX)  * lf;
        item.smooth.rootRotX  += (0 - item.smooth.rootRotX) * Math.min(6*dt,1);
        item.smooth.rootPosY  += (0 - item.smooth.rootPosY) * Math.min(6*dt,1);
      }

      item.pivots.ombroEsq.rotation.x = item.smooth.ombroEsqX;
      item.pivots.ombroDir.rotation.x = item.smooth.ombroDirX;
      item.pivots.quadEsq.rotation.x  = item.smooth.quadEsqX;
      item.pivots.quadDir.rotation.x  = item.smooth.quadDirX;
      item.modelo.rotation.x = item.smooth.rootRotX;
      item.modelo.position.y = item.currentPos.y + item.baseY + item.smooth.rootPosY;
    }

    /* ── BONECO LOCAL (3ª pessoa) ── */
    {
      const groundY = controls.pos.y - 1.65;
      localMesh.position.set(controls.pos.x, groundY + localBuilt.baseY, controls.pos.z);
      localMesh.rotation.y = controls.yaw + Math.PI;
      // animação simples andar/parado
      if(isMoving) localWalkTime = (localWalkTime + dt) % REMOTE_WALK_DUR;
      else localWalkTime = 0;
      const tgt = isMoving ? sampleRemoteWalk(localWalkTime)
                           : { ombroEsqX:0, ombroDirX:0, quadEsqX:0, quadDirX:0 };
      localBuilt.pivots.ombroEsq.rotation.x = tgt.ombroEsqX;
      localBuilt.pivots.ombroDir.rotation.x = tgt.ombroDirX;
      localBuilt.pivots.quadEsq.rotation.x  = tgt.quadEsqX;
      localBuilt.pivots.quadDir.rotation.x  = tgt.quadDirX;
    }

    /* ── CÂMERA 3ª PESSOA — orbita ao redor da cabeça ── */
    if(window._thirdPerson && !(window._MPHUD && window._MPHUD.inSeekerView)){
      // Ponto da cabeça: câmera está no nível dos olhos (pos.y),
      // centro da cabeça ligeiramente abaixo
      const headX = controls.pos.x;
      const headY = controls.pos.y - 0.18; // centro da cabeça abaixo dos olhos
      const headZ = controls.pos.z;
      const orbitRadius = 3.2;
      // Pitch: positivo = olhar para cima → câmera vai para baixo (personagem aparece acima)
      const pitch = Math.max(-Math.PI/3.5, Math.min(Math.PI/4, controls.pitch));
      const hDist = Math.cos(pitch) * orbitRadius;
      const vDist = -Math.sin(pitch) * orbitRadius; // invertido: pitch up → câmera desce
      camera.position.set(
        headX - Math.sin(controls.yaw) * hDist,
        headY + vDist + 0.45, // 0.45 de offset base para câmera ficar acima na horizontal
        headZ - Math.cos(controls.yaw) * hDist
      );
      camera.lookAt(headX, headY, headZ);
    }

    /* ── SINGLEPLAYER HOOK ── */
    if(window._spOnFrame) window._spOnFrame(dt);

    /* ── MULTIPLAYER HUD HOOK (espectador etc.) ── */
    if(window._mpHudFrame) window._mpHudFrame(dt);

    composer.render();
    acc+=dt;frames++;
    if(acc>=.5){
      xEl.textContent=Math.round(controls.pos.x);zEl.textContent=Math.round(controls.pos.z);fpsEl.textContent=Math.round(frames/acc);
      acc=0;frames=0;
    }
    sendTick+=dt;
    if(sendTick>.1&&window.wsSend){
      const camoColor = (window._MPHUD && window._MPHUD.camouflaged) ? window._MPHUD.camoColor : null;
      window.wsSend({type:'playerMove',data:{x:controls.pos.x,y:controls.pos.y,z:controls.pos.z,yaw:controls.yaw,isMoving,pose:window._currentPose||'EmPe',camoColor}});
      sendTick=0;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  window._spawnRemotePlayer=function(pId){
    if(otherPlayers.has(pId)) return;
    const built = criarBonecoR9_game();
    scene.add(built.modelo);
    otherPlayers.set(pId,{
      targetPos:new THREE.Vector3(),
      targetYaw:0,
      isMoving:false,
      currentPose:'EmPe',
      modelo: built.modelo,
      pivots: built.pivots,
      baseY: built.baseY,
      material: built.material,
      walkTime: 0,
      smooth: { ombroEsqX:0, ombroDirX:0, quadEsqX:0, quadDirX:0, rootRotX:0, rootPosY:0 },
      currentPos: new THREE.Vector3(),
      currentYaw: 0,
      initialized: false,
      role: (window._mpRolesById && window._mpRolesById[pId]) || 'hider',
      camoColor: null,
    });
  };
}

window._runLaunch=function(data){
  launchGameWorld(data).catch(err=>{
    console.error('[CamaleomGame] ERRO ao iniciar jogo:',err);
    const el=document.createElement('div');
    el.style.cssText='position:fixed;inset:0;z-index:9999;background:#000;color:#f55;font:14px monospace;padding:20px;white-space:pre-wrap;overflow:auto;';
    el.textContent='❌ ERRO AO INICIAR JOGO\n(Tire um print para consertar)\n\n'+(err?.stack||err);
    document.body.appendChild(el);
  });
};

window.addEventListener('camaleomGameStart',(e)=>{
  if(typeof window._runLaunch==='function') window._runLaunch(e.detail);
});

if(window.pendingStartData&&typeof window._runLaunch==='function'){
  window._runLaunch(window.pendingStartData);
}

window.relayMove=function(msg){
  const pId=msg.id||msg.playerId;
  if(!pId||pId===window.myId) return;
  if(!otherPlayers.has(pId)&&window._spawnRemotePlayer) window._spawnRemotePlayer(pId);
  relayMove(msg);
};

window._relayPose=function(pId, pose){
  if(!pId||pId===window.myId) return;
  const item = otherPlayers.get(pId);
  if(item) item.currentPose = pose;
};
