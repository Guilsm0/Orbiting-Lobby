# Mudanças recentes

## 3ª pessoa em qualquer modo
- Botão 🎥 (`#third-person-btn`) agora aparece também no **Solo vs Bots** (antes só no MP).
- Câmera de 3ª pessoa reposicionada: mais alta (`up=1.8`) e mais atrás (`back=4.2`), com leve compensação do `pitch` — fica atrás e acima do boneco.

## Editor de boneco GLOBAL via Termux
O `server.js` agora sobe **HTTP + WebSocket na mesma porta 3001**:
- `GET  /boneco.json` — devolve a configuração atual do boneco global.
- `POST /boneco.json` — valida, grava em `boneco.json` e faz broadcast WS `bonecoUpdated` para TODOS os clientes (qualquer sala). Todos os bonecos do jogo (incluindo já em partida) são reconstruídos ao vivo.
- Também serve os arquivos estáticos do projeto (jogo + editor).

Novo arquivo `boneco.json` na raiz é a fonte única das medidas + escala global (`scale`).

Em `engine.js` e `char-preview.js` o boneco usa `window._bonecoCfg`. Novos helpers:
- `window._rebuildAllBonecos()` — reconstrói local + remotos no game.
- `window._rebuildPreviewBoneco()` — reconstrói boneco do lobby preview.

`lobby.js` trata as mensagens `bonecoSnapshot` (no `connected`) e `bonecoUpdated`.

## Editor (editor.html)
Adaptado do `BonecoEDT.html` original, com:
- Barra de conexão (URL do servidor Termux + status + auto-conectar quando aberto via HTTP).
- Botão **💾 Salvar e Aplicar a TODOS** (POST `/boneco.json`).
- Seção **📏 Tamanho Global (scale)** — escala 0.3 – 3.0.
- Recebe atualizações de outros editores em tempo real via WS.

## Como rodar no Termux

```bash
pkg install nodejs
npm install
node server.js
# Acesse no celular ou outro aparelho da mesma rede:
#   Jogo:    http://SEU_IP:3001/
#   Editor:  http://SEU_IP:3001/editor.html
```
