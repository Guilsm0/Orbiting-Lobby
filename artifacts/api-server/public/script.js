// No seu script.js, onde você abre o WebSocket:
const serverUrl = window.location.hostname; // Pega o IP do celular que o HTTP Server está usando
const socket = new WebSocket(`ws://${serverUrl}:3001`); 

socket.onopen = () => {
    console.log("Conectado ao servidor de rede na porta 3001");
};

const wss = new WebSocketServer({ port: PORT });
const rooms = new Map();
const clients = new Map();
let nextId = 1;

// (Mantenha aqui toda a lógica de rooms, clients, broadcast e switch/case que já existia)
// A única diferença é que não precisamos mais da parte do 'http.createServer'

console.log(`Servidor Multiplayer rodando na porta ${PORT}`);
wss.on('connection', (ws) => {
    // Lógica de conexão...
});

da privacidade da sala
function togglePassword() {
    const privacy = document.getElementById('room-privacy').value;
    const passwordGroup = document.getElementById('password-group');
    
    if (privacy === 'private') {
        passwordGroup.classList.remove('hidden');
    } else {
        passwordGroup.classList.add('hidden');
    }
}

// Ação ao criar a sala
function startGameLobby() {
    const playerName = document.getElementById('player-name').value || "Jogador";
    const roomName = document.getElementById('room-name').value || "Sala Aleatória";
    const maxPlayers = document.getElementById('max-players').value;
    
    setupLobby(roomName, maxPlayers);
}

// Ação ao entrar em uma sala existente
function joinRoom(type) {
    const playerName = document.getElementById('player-name').value;
    if(!playerName) {
        alert("Por favor, escolha um nome no Menu Principal primeiro!");
        return;
    }

    if (type === 'private') {
        const pass = prompt("Esta sala é privada. Digite a senha:");
        if (pass === null || pass === "") return; // Cancela se não puser senha
    }

    setupLobby("Sala Selecionada", 8); // Simulação de dados
}

// Configura a tela de espera com o cálculo de probabilidade
function setupLobby(roomName, maxPlayers) {
    showScreen('waiting-lobby');
    document.getElementById('lobby-room-name-display').innerText = `Sala: ${roomName}`;
    
    // Calcula a probabilidade: 1 buscador contra X escondedores
    const seekerProb = (1 / maxPlayers) * 100;
    const hiderProb = 100 - seekerProb;

    document.getElementById('prob-seeker').innerText = `${seekerProb.toFixed(1)}%`;
    document.getElementById('prob-hider').innerText = `${hiderProb.toFixed(1)}%`;
}

// Simula o início do jogo e o carregamento real da engine (Unity, Unreal, etc)
function gameStartedAlert() {
    alert("O jogo iniciou! Leia o arquivo 'instrucoes.txt' para saber como a lógica continuaria a partir daqui.");
}
;
}
ir daqui.");
}
