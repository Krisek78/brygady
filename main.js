const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const STATE_FILE = path.join(app.getPath('userData'), 'stan_roboczy.json');
const EXPORT_DIR = path.join(app.getPath('documents'), 'Plan Brygad', 'exports');

function ensureExportDir() {
  if (!fs.existsSync(EXPORT_DIR)) fs.mkdirSync(EXPORT_DIR, { recursive: true });
}

function formatTimestamp(d = new Date()){
  const pad = (n) => String(n).padStart(2,'0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth()+1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
    const ss = pad(d.getSeconds());
  return `${yyyy}-${mm}-${dd}_${hh}-${mi}-${ss}`;
}


function defaultState() {
  return {
    buildings: [{ id: "B1", name: "WARZELNIA", active: true }],
    workers: [
      { id: "P1", name: "Bogusia", active: true },
      { id: "P2", name: "Haribo", active: true },
      { id: "P3", name: "Mirek", active: true },
    ],
    tasksPool: [
      { id: "T1", text: "Skuwanie tynków – klatka A" },
      { id: "T2", text: "Wywóz gruzu" },
    ],
    teamsByBuilding: {
      "B1": [
        { id: "Z1", name: "A", order: 1, members: [], tasks: [] },
        { id: "Z2", name: "B", order: 2, members: [], tasks: [] },
      ]
    }
  };
}

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (e) {}
  const st = defaultState(); saveState(st); return st;
}

function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1700,
    height: 1200,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    }
  });
  mainWindow.loadFile('index.html');
}

app.whenReady().then(() => {
  ensureExportDir();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.handle('state:load', async () => loadState());
ipcMain.handle('state:save', async (_evt, state) => { saveState(state); return { ok: true }; });
ipcMain.handle('state:reset', async () => { const st = defaultState(); saveState(st); return st; });

function timestampForFile(){
  const d = new Date();
  const pad = (n)=>String(n).padStart(2,'0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
}

async function exportOnePDF(buildingId, buildingName) {
  try {
  const printWin = new BrowserWindow({
    show: false,
    width: 1900,
    height: 1200,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    }
  });
  await printWin.loadFile('print.html');
  const state = loadState();
  await printWin.webContents.executeJavaScript(
    `window.__PRINT_CTX__ = ${JSON.stringify({ buildingId, buildingName })}; window.__STATE__ = ${JSON.stringify(state)};`
  );
  await new Promise(r => setTimeout(r, 250));
  ensureExportDir();
  const safeName = (buildingName || buildingId || 'BUDOWA')
    .toString().toUpperCase().replace(/[^A-Z0-9_\-]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  const stamp = formatTimestamp(new Date());
  const outPath = path.join(EXPORT_DIR, `${stamp}__${safeName}.pdf`);
  await new Promise(r=>setTimeout(r, 250));
  const pdf = await printWin.webContents.printToPDF({
    pageSize: 'A4',
    landscape: true,
    printBackground: true,
    preferCSSPageSize: true,
    marginsType: 1,
    scaleFactor: 100
  });
  fs.writeFileSync(outPath, pdf);
  printWin.close();
  shell.showItemInFolder(outPath);
  return { ok: true, path: outPath, exportDir: EXPORT_DIR };
  } catch (err) {
    try { dialog.showErrorBox('Błąd eksportu PDF', String(err)); } catch(e) {}
    return { ok: false, error: String(err), exportDir: EXPORT_DIR };
  }
}


async function exportOverviewPDF() {
  try {
  const printWin = new BrowserWindow({
    show: false,
    width: 1900,
    height: 1200,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    }
  });

  await printWin.loadFile('overview.html');
  const state = loadState();
  await printWin.webContents.executeJavaScript(
    `window.__STATE__ = ${JSON.stringify(state)};`
  );
  await new Promise(r => setTimeout(r, 250));

  ensureExportDir();
  const stamp = formatTimestamp(new Date());
  const outPath = path.join(EXPORT_DIR, `${stamp}__RAPORT_CALOSC.pdf`);
  await new Promise(r=>setTimeout(r, 250));
  const pdf = await printWin.webContents.printToPDF({
    pageSize: 'A3',
    landscape: true,
    printBackground: true,
    preferCSSPageSize: true,
    marginsType: 1,
    scaleFactor: 100
  });
  fs.writeFileSync(outPath, pdf);
  printWin.close();
  shell.showItemInFolder(outPath);
  return { ok: true, path: outPath, exportDir: EXPORT_DIR };
  } catch (err) {
    try { dialog.showErrorBox('Błąd eksportu PDF', String(err)); } catch(e) {}
    return { ok: false, error: String(err), exportDir: EXPORT_DIR };
  }
}

ipcMain.handle('export:pdf', async (_evt, { buildingId, buildingName }) => exportOnePDF(buildingId, buildingName));
ipcMain.handle('export:overview', async () => exportOverviewPDF());

ipcMain.handle('export:pdfAll', async () => {
  const state = loadState();
  const active = (state.buildings || []).filter(b => b.active !== false);
  const results = [];
  for (const b of active) results.push(await exportOnePDF(b.id, b.name));
  return { ok: true, results, exportDir: EXPORT_DIR };
});
