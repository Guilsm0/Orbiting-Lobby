import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import app from "./app";
import { logger } from "./lib/logger";
import { setupGameWebSocket } from "./game-ws";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Download routes for ZIPs
const zipFiles = ["CamaleomGame.zip", "CamaleomGame-modified.zip"];
for (const name of zipFiles) {
  app.get(`/download/${name}`, (_req, res) => {
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.setHeader("Content-Type", "application/zip");
    res.sendFile(path.join(PUBLIC_DIR, name));
  });
}

// Serve game static files at root (before API routes)
app.use(express.static(PUBLIC_DIR));

const server = http.createServer(app);

// Attach game WebSocket server
setupGameWebSocket(server);

server.listen(port, () => {
  logger.info({ port }, "Server listening (HTTP + WebSocket)");
});
