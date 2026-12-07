// NINA LIVE — aplicativo de computador (Electron).
//
// Abre o painel da Nina Live numa janela própria, como um programa
// instalado: sem navegador, com ícone na área de trabalho.
// Na primeira abertura, pede o endereço do painel uma única vez e guarda
// na pasta de dados do usuário; depois abre direto no painel.

const { app, BrowserWindow, Menu, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");

const CONFIG_FILE = () =>
  path.join(app.getPath("userData"), "nina-config.json");

function readConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_FILE(), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.panelUrl === "string") return parsed;
  } catch {
    /* sem configuração ainda */
  }
  return {};
}

function saveConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE()), { recursive: true });
    fs.writeFileSync(CONFIG_FILE(), JSON.stringify(cfg, null, 2), "utf8");
  } catch {
    /* se não der para salvar, a janela continua funcionando nesta sessão */
  }
}

let mainWindow = null;

function openPanel(url) {
  if (mainWindow) mainWindow.loadURL(url);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: "#0d0618",
    title: "NINA LIVE — Painel da Apresentadora",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const menu = Menu.buildFromTemplate([
    {
      label: "Painel",
      submenu: [
        {
          label: "Recarregar",
          accelerator: "CmdOrCtrl+R",
          click: () => mainWindow && mainWindow.reload(),
        },
        {
          label: "Trocar endereço do painel",
          click: () => {
            saveConfig({});
            if (mainWindow)
              mainWindow.loadFile(path.join(__dirname, "start.html"));
          },
        },
        { type: "separator" },
        {
          label: "Tela cheia",
          accelerator: "F11",
          click: () =>
            mainWindow && mainWindow.setFullScreen(!mainWindow.isFullScreen()),
        },
        { type: "separator" },
        { label: "Sair", accelerator: "CmdOrCtrl+Q", click: () => app.quit() },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);

  const { panelUrl } = readConfig();
  if (panelUrl) {
    mainWindow.loadURL(panelUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, "start.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.handle("nina:save-url", (_event, url) => {
  const clean = String(url || "").trim();
  if (!/^https?:\/\//i.test(clean)) return { ok: false };
  saveConfig({ panelUrl: clean });
  openPanel(clean);
  return { ok: true };
});

ipcMain.handle("nina:get-url", () => {
  const { panelUrl } = readConfig();
  return panelUrl || "";
});

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
