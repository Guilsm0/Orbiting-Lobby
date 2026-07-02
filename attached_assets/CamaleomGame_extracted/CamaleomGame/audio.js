const musicList = [
  { title:"A Vida Tá Demais",  local:"musicas/A_vida_ta_demais.mp3",  online:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3" },
  { title:"Até Que Durou",     local:"musicas/Ate_que_durou.mp3",     online:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3" },
  { title:"Eu Já Te Superei",  local:"musicas/Eu_ja_te_superei.mp3",  online:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3" },
  { title:"Já Que Me Ensinou", local:"musicas/Ja_que_me_ensinou.mp3", online:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3" },
  { title:"Se For Amor",       local:"musicas/Se_for_amor.mp3",       online:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3" },
  { title:"Tentei Fazer",      local:"musicas/Tentei_fazer.mp3",      online:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3" },
  { title:"Tá Rocheada",       local:"musicas/Ta_rocheada.mp3",       online:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-7.mp3" }
];
let currentTrackIdx = -1, audioInit = false;
const bgAudio = document.getElementById('bg-audio');
bgAudio.volume = 0.15;
const sfxWalk = document.getElementById('sfx-walk');
const sfxShoot = document.getElementById('sfx-shoot');

function initAudioOnFirstInteraction(){
  if(audioInit) return;
  audioInit = true;
  try { sfxWalk.src = "Efeitos sonoros/Andando.mp3"; sfxWalk.volume = 0.45; sfxWalk.load(); } catch(e){}
  try { sfxShoot.src = "Efeitos sonoros/tiro.mp3"; sfxShoot.volume = 0.6; sfxShoot.load(); } catch(e){}
  playNextTrack();
  bgAudio.addEventListener('ended', playNextTrack);
}

function playNextTrack(){
  if(!musicList.length) return;
  currentTrackIdx = (currentTrackIdx + 1) % musicList.length;
  const track = musicList[currentTrackIdx];
  document.getElementById('audio-status-log').innerText = 'Carregando...';
  bgAudio.src = track.local;
  bgAudio.play()
    .then(()=>{ updateMusicUI(true, track.title); document.getElementById('audio-status-log').innerText='Tocando 📁'; })
    .catch(()=>{
      bgAudio.src = track.online;
      bgAudio.play()
        .then(()=>{ updateMusicUI(true, track.title+' ☁'); document.getElementById('audio-status-log').innerText='Tocando via cloud 🌐'; })
        .catch(()=>{ document.getElementById('audio-status-log').innerText='Erro ao carregar'; setTimeout(playNextTrack,2500); });
    });
}

function toggleMusicPanel(e){ e.stopPropagation(); document.getElementById('music-panel').classList.toggle('active'); }
function togglePlayPause(){
  if(!audioInit){ initAudioOnFirstInteraction(); return; }
  if(bgAudio.paused){ bgAudio.play(); updateMusicUI(true); }
  else{ bgAudio.pause(); updateMusicUI(false); }
}
function changeVolume(v){ bgAudio.volume=v; document.getElementById('volume-percentage').innerText=Math.round(v*100)+'%'; }
function updateMusicUI(playing,title){
  const tb=document.getElementById('music-toggle-btn'), ppb=document.getElementById('play-pause-btn');
  if(playing){ tb.classList.add('playing'); ppb.innerText='Pausar'; }
  else{ tb.classList.remove('playing'); ppb.innerText='Tocar'; }
  if(title) document.getElementById('track-title').innerText=`${title}  ★  ${title}  ★  `;
}
window.addEventListener('click',()=>{ document.getElementById('music-panel').classList.remove('active'); });

function dismissSplash() {
  initAudioOnFirstInteraction();
  const splash = document.getElementById('splash-screen');
  splash.style.transition = 'opacity 0.6s cubic-bezier(0.77,0,0.175,1)';
  splash.style.opacity = '0';
  setTimeout(()=>{ splash.classList.add('hidden'); document.getElementById('main-menu').classList.remove('hidden'); }, 600);
}

let isWalkingSoundPlaying = false;
function setWalkingSound(play) {
  if(!audioInit) return;
  if(play){ if(!isWalkingSoundPlaying){ sfxWalk.play().then(()=>{isWalkingSoundPlaying=true;}).catch(e=>{}); } }
  else{ if(isWalkingSoundPlaying){ try{sfxWalk.pause();sfxWalk.currentTime=0;}catch(e){} isWalkingSoundPlaying=false; } }
}
function playShootSound() {
  if(!audioInit) return;
  try{ sfxShoot.currentTime=0; sfxShoot.play().catch(e=>{}); }catch(e){}
}
