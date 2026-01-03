import { WebSocketServer } from "ws";
import { createServer } from "http";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { exec } from "child_process";
import screenshot from "screenshot-desktop";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Configurações
const PORT = 3000;
const TOKEN = "secure-token-2024"; // Token de autenticação fixo para o servidor (TESTE BETA)

// Comandos permitidos (whitelist)
const ALLOWED_COMMANDS = {
  OPEN_YOUTUBE: () => {
    const command =
      process.platform === "win32"
        ? "start https://youtube.com"
        : process.platform === "darwin"
        ? "open https://youtube.com"
        : "xdg-open https://youtube.com";
    return command;
  },
  YOUTUBE_PAUSE: () => {
    // Simula espaço para pausar/play no YouTube
    return process.platform === "win32"
      ? "powershell -Command \"[System.Windows.Forms.SendKeys]::SendWait(' ')\""
      : process.platform === "darwin"
      ? 'osascript -e "tell application \\"System Events\\" to keystroke space"'
      : "xdotool key space";
  },
  YOUTUBE_SEARCH: (query) => {
    const encodedQuery = encodeURIComponent(query || "");
    const command =
      process.platform === "win32"
        ? `start https://youtube.com/results?search_query=${encodedQuery}`
        : process.platform === "darwin"
        ? `open https://youtube.com/results?search_query=${encodedQuery}`
        : `xdg-open https://youtube.com/results?search_query=${encodedQuery}`;
    return command;
  },
  OPEN_SPOTIFY: () => {
    const command =
      process.platform === "win32"
        ? "start https://open.spotify.com"
        : process.platform === "darwin"
        ? "open https://open.spotify.com"
        : "xdg-open https://open.spotify.com";
    return command;
  },
  SPOTIFY_PLAY_PAUSE: () => {
    // Simula espaço para play/pause no Spotify
    return process.platform === "win32"
      ? "powershell -Command \"[System.Windows.Forms.SendKeys]::SendWait(' ')\""
      : process.platform === "darwin"
      ? 'osascript -e "tell application \\"System Events\\" to keystroke space"'
      : "xdotool key space";
  },
  SPOTIFY_NEXT: () => {
    return process.platform === "win32"
      ? "powershell -Command \"[System.Windows.Forms.SendKeys]::SendWait('^{RIGHT}')\""
      : process.platform === "darwin"
      ? 'osascript -e "tell application \\"System Events\\" to key code 124"'
      : "xdotool key XF86AudioNext";
  },
  SPOTIFY_PREV: () => {
    return process.platform === "win32"
      ? "powershell -Command \"[System.Windows.Forms.SendKeys]::SendWait('^{LEFT}')\""
      : process.platform === "darwin"
      ? 'osascript -e "tell application \\"System Events\\" to key code 123"'
      : "xdotool key XF86AudioPrev";
  },
  OPEN_VSCODE: () => {
    return "code";
  },
  VSCODE_TERMINAL: () => {
    return process.platform === "win32"
      ? "powershell -Command \"[System.Windows.Forms.SendKeys]::SendWait('^`')\""
      : process.platform === "darwin"
      ? 'osascript -e "tell application \\"System Events\\" to keystroke \\"`\\" using {control down}"'
      : "xdotool key ctrl+grave";
  },
  VSCODE_COMMAND: () => {
    return process.platform === "win32"
      ? "powershell -Command \"[System.Windows.Forms.SendKeys]::SendWait('^+p')\""
      : process.platform === "darwin"
      ? 'osascript -e "tell application \\"System Events\\" to keystroke \\"p\\" using {command down, shift down}"'
      : "xdotool key ctrl+shift+p";
  },
  TAKE_SCREENSHOT: null, // Comando especial tratado separadamente
};

// Criar servidor HTTP para servir o arquivo HTML
const server = createServer((req, res) => {
  if (req.url === "/" || req.url === "/index.html") {
    try {
      const html = readFileSync(
        join(__dirname, "public", "index.html"),
        "utf8"
      );
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(html);
    } catch (error) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("404 - File not found");
    }
  } else {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404 - Not found");
  }
});

// Criar servidor WebSocket
const wss = new WebSocketServer({ server });

wss.on("connection", (ws) => {
  console.log("Cliente conectado");

  ws.on("message", (data) => {
    try {
      const message = JSON.parse(data.toString());
      const { token, command } = message;

      // Validar token
      if (token !== TOKEN) {
        ws.send(
          JSON.stringify({ status: "Unauthorized", message: "Token inválido" })
        );
        console.log("Tentativa de acesso com token inválido");
        return;
      }

      // Validar comando
      if (!command || typeof command !== "string") {
        ws.send(
          JSON.stringify({
            status: "Invalid command",
            message: "Comando não fornecido",
          })
        );
        return;
      }

      // Verificar se o comando está na whitelist
      if (!(command in ALLOWED_COMMANDS)) {
        ws.send(
          JSON.stringify({
            status: "Invalid command",
            message: `Comando "${command}" não permitido`,
          })
        );
        console.log(`Tentativa de executar comando não permitido: ${command}`);
        return;
      }

      // Comando especial: TAKE_SCREENSHOT
      if (command === "TAKE_SCREENSHOT") {
        screenshot({ format: "png" })
          .then((imgBuffer) => {
            const base64Image = imgBuffer.toString("base64");
            console.log(`Screenshot capturado e enviado: ${command}`);
            ws.send(
              JSON.stringify({
                status: "OK",
                message: "Screenshot capturado",
                image: `data:image/png;base64,${base64Image}`,
              })
            );
          })
          .catch((error) => {
            console.error(`Erro ao capturar screenshot: ${error.message}`);
            ws.send(
              JSON.stringify({
                status: "Error",
                message: `Erro ao capturar screenshot: ${error.message}`,
              })
            );
          });
        return;
      }

      // Executar outros comandos
      const commandFunc = ALLOWED_COMMANDS[command];
      let commandToExecute;

      // Comandos que recebem parâmetros
      if (command === "YOUTUBE_SEARCH" && message.query) {
        commandToExecute = commandFunc(message.query);
      } else if (typeof commandFunc === "function") {
        commandToExecute = commandFunc();
      } else {
        ws.send(
          JSON.stringify({
            status: "Invalid command",
            message: `Comando "${command}" não pode ser executado`,
          })
        );
        return;
      }

      exec(commandToExecute, (error, stdout, stderr) => {
        if (error) {
          console.error(`Erro ao executar comando: ${error.message}`);
          ws.send(
            JSON.stringify({
              status: "Error",
              message: `Erro ao executar: ${error.message}`,
            })
          );
          return;
        }

        console.log(`Comando executado com sucesso: ${command}`);
        ws.send(
          JSON.stringify({
            status: "OK",
            message: `Comando "${command}" executado com sucesso`,
          })
        );
      });
    } catch (error) {
      console.error("Erro ao processar mensagem:", error);
      ws.send(
        JSON.stringify({
          status: "Error",
          message: "Erro ao processar mensagem",
        })
      );
    }
  });

  ws.on("close", () => {
    console.log("Cliente desconectado");
  });

  ws.on("error", (error) => {
    console.error("Erro no WebSocket:", error);
  });
});

server.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
  console.log(`WebSocket disponível em ws://localhost:${PORT}`);
  console.log(`Token de autenticação: ${TOKEN}`);
});
