const {
  app, BrowserWindow, ipcMain, Tray, Menu,
  nativeImage, dialog, shell, nativeTheme,
} = require('electron')
const path  = require('path')
const fs    = require('fs')
const { spawn } = require('child_process')

let win, tray, pythonProcess, isQuitting = false

// ── MCP passthrough ───────────────────────────────────────────────────────────
// `OpenProxy --mcp` runs the bundled MCP server instead of the app: stdio is
// handed straight to `OpenProxy-server --mcp` and we exit with its status. A
// convenience for running MCP from the app's own executable; the launcher in
// ~/.openproxy/bin doesn't use it, since on AppImage it would need a FUSE
// mount (see server/mcp_shim.py).
if (process.argv.includes('--mcp')) {
  const { spawnSync } = require('child_process')
  let exe, args
  if (app.isPackaged) {
    const bin = process.platform === 'win32' ? 'OpenProxy-server.exe' : 'OpenProxy-server'
    exe  = path.join(process.resourcesPath, 'backend', 'OpenProxy-server', bin)
    args = ['--mcp']
  } else {
    const pyBin   = process.platform === 'win32' ? 'python.exe' : 'python3'
    const venvDir = process.platform === 'win32' ? 'Scripts' : 'bin'
    exe  = path.join(__dirname, '..', 'venv', venvDir, pyBin)
    args = [path.join(__dirname, '..', 'main.py'), '--mcp']
  }
  const result = spawnSync(exe, args, { stdio: 'inherit', env: process.env })
  app.exit(result.status ?? 1)
}

// ── Quarantine helper ─────────────────────────────────────────────────────────
// Ad hoc signed / zip-distributed builds are quarantined by macOS Gatekeeper.
// Call this on the app bundle itself at startup and on any freshly-extracted
// update bundle before relaunching — otherwise Electron helpers and the Python
// backend will be blocked by Gatekeeper at runtime.
function clearQuarantine (targetPath) {
  if (process.platform !== 'darwin') return
  try {
    require('child_process').execSync(`xattr -cr "${targetPath}"`, { stdio: 'ignore' })
    console.log(`[xattr] Cleared quarantine: ${targetPath}`)
  } catch (e) {
    console.warn('[xattr] Failed to clear quarantine:', e.message)
  }
}

// Derive the .app bundle root from the running executable path.
// e.g. …/OpenProxy.app/Contents/MacOS/OpenProxy → …/OpenProxy.app
function getAppBundlePath () {
  const exe = app.getPath('exe')
  const idx = exe.indexOf('.app/')
  return idx !== -1 ? exe.slice(0, idx + 4) : null
}

let bustCacheEnabled = false
let macosProxyActive = false
let proxyHttp2       = true
let proxyUpstreamCert = true
let proxyHostFilterMode = 'ignore'
let currentTheme = 'system'
let toolbarVisibility = {
  vpnMode: true, breakpoints: true, mapLocal: true,
  mapRemote: true, highlights: true, scripts: false,
  certificates: true, throttle: true, bustCache: true,
  osProxy: true,
}

// Windows titleBarOverlay: native caption buttons drawn over TitleBar.vue's
// strip, so they must match its height and colours. The renderer sends the
// theme's real colours with every theme change (useTheme.js); this is only
// what the window starts with, matching its initial backgroundColor.
const TITLEBAR_HEIGHT = 30
const initialOverlay = () => nativeTheme.shouldUseDarkColors
  ? { color: '#1e1e1e', symbolColor: '#8c8c8c' }
  : { color: '#ffffff', symbolColor: '#808080' }

async function buildUI () {
  if (app.isPackaged) return

  return new Promise((resolve) => {
    console.log('[UI] Building...')
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

    const proc = spawn(npm, ['run', 'build'], {
      cwd: path.join(__dirname, '..', 'ui'),
      stdio: 'inherit',
      shell: true,
    })

    proc.on('close', code => {
      if (code !== 0) console.warn('[UI] Build exited with code', code)
      else console.log('[UI] Build complete')
      resolve()
    })

    proc.on('error', err => {
      console.error('[UI] Build failed:', err)
      resolve()
    })
  })
}

// ── Python backend ────────────────────────────────────────────────────────────
function startPython () {
  return new Promise((resolve) => {
    let exe, args, cwd

    if (app.isPackaged) {
      // --onedir layout: backend/OpenProxy-server/OpenProxy-server(.exe)
      const bin = process.platform === 'win32' ? 'OpenProxy-server.exe' : 'OpenProxy-server'
      exe  = path.join(process.resourcesPath, 'backend', 'OpenProxy-server', bin)
      args = []
      cwd  = process.resourcesPath
    } else {
      const pyBin   = process.platform === 'win32' ? 'python.exe' : 'python3'
      const venvDir = process.platform === 'win32' ? 'Scripts' : 'bin'
      exe  = path.join(__dirname, '..', 'venv', venvDir, pyBin)
      // -u: unbuffered stdio, so print() output shows up immediately in the
      // terminal instead of sitting in Python's pipe buffer.
      args = ['-u', path.join(__dirname, '..', 'main.py')]
      cwd  = path.join(__dirname, '..')
    }

    console.log(`[Python] ${exe} ${args.join(' ')}`)
    pythonProcess = spawn(exe, args, { cwd, env: { ...process.env, PYTHONUNBUFFERED: '1' } })

    // Resolve once Python prints its startup line — the WS server is ready
    const timeout = setTimeout(() => {
      console.warn('[Python] ready timeout — loading UI anyway')
      resolve()
    }, 15000)

    pythonProcess.stdout.on('data', d => {
      process.stdout.write(`[py] ${d}`)
      if (d.toString().includes('Starting OpenProxy')) {
        clearTimeout(timeout)
        resolve()
      }
    })
    pythonProcess.stderr.on('data', d => process.stderr.write(`[py] ${d}`))
    pythonProcess.on('exit', code => console.log(`[Python] exit ${code}`))
  })
}

// ── BrowserWindow ────────────────────────────────────────────────────────────
function createWindow () {
  win = new BrowserWindow({
    width:    1280,
    height:   800,
    minWidth: 1024,
    minHeight: 720,
    // macOS: traffic lights overlay the content (hiddenInset)
    // Windows: title bar hidden, native controls added via titleBarOverlay
    // Linux: title bar hidden, custom controls drawn in TitleBar.vue
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    // Windows-only native overlay controls (macOS uses hiddenInset, Linux uses custom HTML buttons)
    ...(process.platform === 'win32' && {
      titleBarOverlay: { ...initialOverlay(), height: TITLEBAR_HEIGHT },
    }),
    // macOS: native sidebar vibrancy. The window is transparent so the
    // renderer's translucent sidebar (macOS theme) shows the blur through;
    // every other theme paints an opaque body over it.
    ...(process.platform === 'darwin'
      // Traffic lights sit inside the floating glass sidebar (8px inset, 16px radius)
      ? { vibrancy: 'sidebar', visualEffectState: 'followWindow', backgroundColor: '#00000000', trafficLightPosition: { x: 22, y: 20 } }
      : { backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1e1e' : '#ffffff' }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // The app minimizes to tray (see win.on('close') below) instead of quitting,
      // so the window is often hidden for long periods while still capturing
      // traffic. Chromium's background timer throttling — and especially its
      // "intensive throttling" that clamps timers to ~once/minute after 5 minutes
      // hidden — would otherwise stall the renderer's WS reconnect backoff and
      // the batched traffic-ingestion timer in store.js, making capture appear
      // to stop. Keep the renderer running at full speed regardless of visibility.
      backgroundThrottling: false,
    },
  })

  win.on('close', e => {
    if (!isQuitting) {
      e.preventDefault()
      win.hide()
    }
  })

  const sendMaximized = () => win?.webContents.send('window:maximized', win.isMaximized())
  win.on('maximize',   sendMaximized)
  win.on('unmaximize', sendMaximized)
}

// ── IPC ──────────────────────────────────────────────────────────────────────
function setupIPC () {
  ipcMain.on('window:minimize',        () => win?.minimize())
  ipcMain.on('window:toggleFullscreen', () => win?.setFullScreen(!win.isFullScreen()))
  ipcMain.on('window:close',           () => win?.hide())
  ipcMain.on('window:quit',            () => quitApp())
  ipcMain.on('window:zoom', () => {
    if (!win) return
    // On macOS maximize() calls NSWindow performZoom which is a native toggle
    if (process.platform === 'darwin') {
      win.maximize()
    } else {
      win.isMaximized() ? win.unmaximize() : win.maximize()
    }
  })
  ipcMain.on('shell:openExternal', (_e, url) => shell.openExternal(url))
  ipcMain.on('shell:showItemInFolder', (_e, path) => {
    console.log('[shell:showItemInFolder] path =', JSON.stringify(path), 'exists =', require('fs').existsSync(path))
    shell.showItemInFolder(path)
  })
  ipcMain.on('menu:bustCacheSync', (_e, val) => {
    bustCacheEnabled = !!val
    setupMenu()
  })

  ipcMain.on('menu:macosProxySync', (_e, val) => {
    macosProxyActive = !!val
    setupMenu()
  })

  ipcMain.on('menu:proxyHttp2Sync', (_e, val) => {
    proxyHttp2 = !!val
    setupMenu()
  })
  ipcMain.on('menu:proxyUpstreamCertSync', (_e, val) => {
    proxyUpstreamCert = !!val
    setupMenu()
  })
  ipcMain.on('menu:proxyHostFilterModeSync', (_e, mode) => {
    proxyHostFilterMode = mode
    setupMenu()
  })

  // The renderer re-applies the System theme when the OS flips light/dark,
  // so this also keeps the Windows overlay in step with the OS.
  ipcMain.on('theme:changed', (_e, id, appearance, overlay) => {
    currentTheme = id
    // Native chrome (macOS sidebar vibrancy, menus, dialogs) follows the OS
    // appearance unless told otherwise. Pin it to the app theme so a Light
    // theme on a dark-mode Mac doesn't get a dark blur behind its sidebar.
    nativeTheme.themeSource = ['light', 'dark'].includes(appearance) ? appearance : 'system'
    if (process.platform === 'win32' && win && overlay?.color) {
      win.setTitleBarOverlay({ ...overlay, height: TITLEBAR_HEIGHT })
    }
    setupMenu()
  })

  ipcMain.on('toolbar:syncToMain', (_e, vis) => {
    toolbarVisibility = { ...toolbarVisibility, ...vis }
    setupMenu()
  })

  ipcMain.handle('dialog:saveFile', async (_e, { filename, content }) => {
    const { filePath, canceled } = await dialog.showSaveDialog(win, {
      defaultPath: path.join(app.getPath('desktop'), filename),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (!canceled && filePath) fs.writeFileSync(filePath, content, 'utf8')
  })

  ipcMain.handle('dialog:selectFile', async (_e, opts = {}) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title:      opts.title || 'Select File',
      properties: ['openFile'],
      filters:    opts.filters || [
        { name: 'All Files', extensions: ['*'] },
        { name: 'JSON',      extensions: ['json'] },
        { name: 'Images',    extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] },
        { name: 'Text',      extensions: ['txt', 'html', 'xml', 'csv'] },
      ],
    })
    return canceled ? null : filePaths[0]
  })

  // Updater calls this with the path of the freshly-extracted .app before
  // relaunching, so Gatekeeper doesn't block the new bundle on macOS.
  ipcMain.on('update:clearQuarantine', (_e, newAppPath) => {
    clearQuarantine(newAppPath)
  })

  ipcMain.on('app:getVersion', (e) => { e.returnValue = app.getVersion() })
}

// ── Tray ─────────────────────────────────────────────────────────────────────
function getTrayIconPath () {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'icons', 'tray-icon.png')
    : path.join(__dirname, '..', 'icons', 'tray-icon.png')
}

function loadTrayIcon () {
  let img = nativeImage.createFromPath(getTrayIconPath())

  if (img.isEmpty()) {
    img = nativeImage.createFromDataURL(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABmJLR0QA/wD/AP+gvaeTAAAAMElEQVQ4jWNgGAWDHfwnIJ6hAT8YGBj+E6MZBaMGjBowasCoAaMGjBowGAEAAAD//wMABdsC9QplbtIAAAAASUVORK5CYII='
    )
  }

  // macOS menu bar treats the raw pixel size as the point size (no implicit
  // Retina halving), so 16x16 rendered tiny. 40x40 shows ~2.5x larger while
  // still fitting the menu bar row without clipping.
  if (process.platform === 'darwin') img = img.resize({ width: 40, height: 40, quality: 'best' })
  return img
}

function setupTray () {
  try {
    tray = new Tray(loadTrayIcon())
    tray.setToolTip('OpenProxy')
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open OpenProxy', click: showWindow },
      { type: 'separator' },
      { label: 'Quit', click: () => quitApp() },
    ]))
    tray.on('click', showWindow)
  } catch (err) {
    console.error('[Tray] Failed to create tray icon:', err)
  }
}

// ── App menu ─────────────────────────────────────────────────────────────────
function setupMenu () {
  const js = code =>
    win?.webContents.executeJavaScript(`window.__op && window.__op.${code}`)

  const template = [
    ...(process.platform === 'darwin' ? [{
      label: app.name,
      submenu: [
        {
          label: 'About OpenProxy',
          click: () => win?.webContents.executeJavaScript('window.__op?.showAbout()'),
        },
        { type: 'separator' },
        {
          label: 'Check for Updates',
          click: () => win?.webContents.executeJavaScript('window.__op?.checkForUpdates()'),
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    }] : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Proxy',
      submenu: [
        { label: 'Record / Pause',  click: () => js('toggleRecording()'), accelerator: 'CmdOrCtrl+Shift+R' },
        { label: 'Compose Request', click: () => js('openComposeNew()'),   accelerator: 'CmdOrCtrl+N' },
        { label: 'Clear Traffic',   click: () => js('clearTraffic()'),     accelerator: 'CmdOrCtrl+K' },
        { type: 'separator' },
        {
          label:   'OS Proxy',
          type:    'checkbox',
          checked: macosProxyActive,
          click:   () => js('toggleMacProxy()'),
        },
        {
          label:   'No Cache',
          type:    'checkbox',
          checked: bustCacheEnabled,
          click:   () => {
            bustCacheEnabled = !bustCacheEnabled
            js('bustCache()')
            setupMenu()   // rebuild so the checkmark updates
          },
        },
        { type: 'separator' },
        {
          label:   'HTTP/2',
          type:    'checkbox',
          checked: proxyHttp2,
          click:   () => { proxyHttp2 = !proxyHttp2; js('toggleProxyHttp2()'); setupMenu() },
        },
        {
          label:   'Upstream Cert',
          type:    'checkbox',
          checked: proxyUpstreamCert,
          click:   () => { proxyUpstreamCert = !proxyUpstreamCert; js('toggleProxyUpstreamCert()'); setupMenu() },
        },
        { type: 'separator' },
        {
          label: proxyHostFilterMode === 'allow' ? 'Allow Hosts…' : 'Ignore Hosts…',
          click: () => js('openIgnoreHosts()'),
        },
        { type: 'separator' },
        {
          label: 'Export Host Filter…',
          click: () => js('exportHostFilter()'),
        },
        {
          label: 'Import Host Filter…',
          click: () => js('importHostFilter()'),
        },
      ],
    },
    {
      label: 'Tools',
      submenu: [
        { label: 'VPN Mode',     click: () => js('openVpnMode()'),     accelerator: 'CmdOrCtrl+Shift+V' },
        { label: 'Breakpoints',  click: () => js('openBreakpoints()'), accelerator: 'CmdOrCtrl+Shift+B' },
        { type: 'separator' },
        { label: 'Map Local',    click: () => js('openMapLocal()'),    accelerator: 'CmdOrCtrl+Shift+M' },
        { label: 'Map Remote',   click: () => js('openMapRemote()'),   accelerator: 'CmdOrCtrl+Shift+E' },
        { label: 'Highlight',    click: () => js('openHighlight()'),   accelerator: 'CmdOrCtrl+Shift+H' },
        { label: 'Scripts',      click: () => js('openScripting()'),   accelerator: 'CmdOrCtrl+Shift+S' },
        { type: 'separator' },
        {
          label: 'Certificate Setup',
          submenu: [
            { label: 'Android Emulator',  click: () => js("openCertSetup('android_emulator')") },
            { label: 'Android Device',    click: () => js("openCertSetup('android_device')") },
            { type: 'separator' },
            { label: 'iOS Simulator',     click: () => js("openCertSetup('ios_simulator')") },
            { label: 'iOS Device',        click: () => js("openCertSetup('ios_device')") },
            { type: 'separator' },
            { label: 'Browser / Desktop', click: () => js("openCertSetup('browser')") },
          ],
        },
        { label: 'Connect an AI Agent (MCP)…', click: () => js('openMcpSetup()') },
        { type: 'separator' },
        {
          label: 'Throttle',
          submenu: [
            { label: 'No Throttling', click: () => js("setThrottle('None')") },
            { label: 'Fast 3G',       click: () => js("setThrottle('Fast 3G')") },
            { label: 'Slow 3G',       click: () => js("setThrottle('Slow 3G')") },
          ],
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Theme',
          submenu: [
            { label: 'System',   type: 'radio', checked: currentTheme === 'system',   click: () => setTheme('system') },
            { label: 'Light',    type: 'radio', checked: currentTheme === 'light',    click: () => setTheme('light') },
            { label: 'Dark',     type: 'radio', checked: currentTheme === 'dark',     click: () => setTheme('dark') },
            { type: 'separator' },
            { label: 'Midnight', type: 'radio', checked: currentTheme === 'midnight', click: () => setTheme('midnight') },
            { label: 'Ocean',    type: 'radio', checked: currentTheme === 'ocean',    click: () => setTheme('ocean') },
            { label: 'Crimson',  type: 'radio', checked: currentTheme === 'crimson',  click: () => setTheme('crimson') },
            { label: 'Ember',    type: 'radio', checked: currentTheme === 'ember',    click: () => setTheme('ember') },
            { type: 'separator' },
            { label: 'Neon',      type: 'radio', checked: currentTheme === 'neon',      click: () => setTheme('neon') },
            { label: 'Aurora',    type: 'radio', checked: currentTheme === 'aurora',    click: () => setTheme('aurora') },
            { label: 'Sunset',    type: 'radio', checked: currentTheme === 'sunset',    click: () => setTheme('sunset') },
            { label: 'Bubblegum', type: 'radio', checked: currentTheme === 'bubblegum', click: () => setTheme('bubblegum') },
            { type: 'separator' },
            { label: 'Choose Theme…', click: () => win?.webContents.executeJavaScript('window.__op?.openThemes()') },
          ],
        },
        {
          label: 'Toolbar',
          submenu: Object.entries({
            vpnMode: 'VPN Mode', breakpoints: 'Breakpoints', mapLocal: 'Map Local',
            mapRemote: 'Map Remote', highlights: 'Highlights', scripts: 'Scripts',
          }).flatMap(([key, label], i) => [
            ...(i === 1 ? [{ type: 'separator' }] : []),  // separator before Breakpoints
            {
              label, type: 'checkbox', checked: toolbarVisibility[key],
              click: () => {
                toolbarVisibility[key] = !toolbarVisibility[key]
                win?.webContents.send('toolbar:set', { ...toolbarVisibility })
                setupMenu()
              },
            },
          ]).concat([
            { type: 'separator' },
            ...[
              'certificates',
              'throttle',
              'bustCache',
              'osProxy',
            ].map((key) => ({
              label: { certificates: 'Certificates', throttle: 'Throttle', bustCache: 'No Cache', osProxy: 'OS Proxy' }[key],
              type: 'checkbox', checked: toolbarVisibility[key],
              click: () => {
                toolbarVisibility[key] = !toolbarVisibility[key]
                win?.webContents.send('toolbar:set', { ...toolbarVisibility })
                setupMenu()
              },
            })),
          ]),
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        // On macOS, "Check for Updates" lives in the OpenProxy app menu instead.
        ...(process.platform !== 'darwin' ? [
          {
            label: 'Check for Updates',
            click: () => win?.webContents.executeJavaScript('window.__op?.checkForUpdates()'),
          },
          { type: 'separator' },
        ] : []),
        {
          label: 'Keyboard Shortcuts…',
          accelerator: 'CmdOrCtrl+Shift+/',
          click: () => win?.webContents.executeJavaScript('window.__op?.openShortcuts()'),
        },
        { type: 'separator' },
        {
          label: 'Show Onboarding…',
          click: () => win?.webContents.executeJavaScript('window.__op?.showOnboarding()'),
        },
        { type: 'separator' },
        {
          label: 'Export Settings…',
          click: () => win?.webContents.executeJavaScript('window.__op?.exportSettings()'),
        },
        {
          label: 'Import Settings…',
          click: () => win?.webContents.executeJavaScript('window.__op?.importSettings()'),
        },
        {
          label: 'Reset All Preferences…',
          click: async () => {
            const { response } = await dialog.showMessageBox(win, {
              type:    'warning',
              buttons: ['Reset', 'Cancel'],
              defaultId: 1,
              cancelId:  1,
              title:   'Reset All Preferences',
              message: 'Reset all preferences to defaults?',
              detail:  'This will clear all saved settings, rules, and traffic — like a fresh install. This cannot be undone.',
            })
            if (response === 0) win?.webContents.send('prefs:reset')
          },
        },
        { type: 'separator' },
        {
          label: 'About OpenProxy',
          click: () => win?.webContents.executeJavaScript('window.__op?.showAbout()'),
        },
      ],
    },
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function setTheme(id) {
  currentTheme = id
  // The renderer applies it and answers with theme:changed, overlay colours included.
  win?.webContents.send('theme:set', id)
  setupMenu()
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function showWindow () {
  if (!win) return
  win.show()
  win.focus()
}

function quitApp () {
  isQuitting = true
  if (pythonProcess) pythonProcess.kill()
  app.quit()
}

// ── Lifecycle ─────────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  // Clear quarantine from the entire .app bundle on first launch after zip
  // extraction. Must run before any Electron helper or Python process spawns.
  if (app.isPackaged) {
    const bundle = getAppBundlePath()
    if (bundle) clearQuarantine(bundle)
  }

  setupIPC()
  setupTray()
  setupMenu()
  createWindow()

  const index = app.isPackaged
    ? path.join(process.resourcesPath, 'ui', 'dist', 'index.html')
    : path.join(__dirname, '..', 'ui', 'dist', 'index.html')

  // In dev, build UI first; in production the dist is already bundled
  if (!app.isPackaged) await buildUI()

  // Load UI immediately — the frontend's WS reconnect logic handles backend not being ready yet
  win.loadFile(index)

  // Start Python in parallel — no need to block the renderer on it
  startPython()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
    else showWindow()
  })
})

app.on('before-quit', () => {
  isQuitting = true
  if (pythonProcess) pythonProcess.kill()
})

// Prevent default quit on all-windows-closed so tray keeps the app alive
app.on('window-all-closed', e => e.preventDefault())
