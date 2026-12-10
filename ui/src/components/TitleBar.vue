<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { disableCache, toolbarVisibility, macosProxyActive, proxyHttp2, proxyUpstreamCert, proxyHostFilterMode } from '../store.js'
import { currentThemeId, applyTheme } from '../composables/useTheme.js'

const isMac   = () => window.electronAPI?.platform === 'darwin'
const isLinux = () => window.electronAPI?.platform === 'linux'

const eAPI = window.electronAPI
const isMaximized = ref(false)
onMounted(() => eAPI?.onMaximizeChange?.(v => isMaximized.value = v))

const op = () => window.__op

const MENUS = [
  {
    label: 'Proxy',
    items: [
      { label: 'Record / Pause',  action: () => op()?.toggleRecording(), hint: 'Ctrl+⇧R' },
      { label: 'Compose Request', action: () => op()?.openComposeNew(),  hint: 'Ctrl+N' },
      { label: 'Clear Traffic',   action: () => op()?.clearTraffic(),    hint: 'Ctrl+K' },
      { type: 'separator' },
      { label: 'OS Proxy', action: () => op()?.toggleMacProxy(), checked: () => macosProxyActive.value },
      { label: 'No Cache', action: () => op()?.bustCache(), checked: () => disableCache.value },
      { type: 'separator' },
      { label: 'HTTP/2',        action: () => op()?.toggleProxyHttp2(),        checked: () => proxyHttp2.value },
      { label: 'Upstream Cert', action: () => op()?.toggleProxyUpstreamCert(), checked: () => proxyUpstreamCert.value },
      { type: 'separator' },
      { label: () => proxyHostFilterMode.value === 'allow' ? 'Allow Hosts…' : 'Ignore Hosts…', action: () => op()?.openIgnoreHosts() },
      { type: 'separator' },
      { label: 'Export Host Filter…', action: () => op()?.exportHostFilter() },
      { label: 'Import Host Filter…', action: () => op()?.importHostFilter() },
    ],
  },
  {
    label: 'Tools',
    items: [
      { label: 'VPN Mode',    action: () => op()?.openVpnMode(),      hint: 'Ctrl+⇧V' },
      { label: 'Breakpoints', action: () => op()?.openBreakpoints(),  hint: 'Ctrl+⇧B' },
      { type: 'separator' },
      { label: 'Map Local',   action: () => op()?.openMapLocal(),     hint: 'Ctrl+⇧M' },
      { label: 'Map Remote',  action: () => op()?.openMapRemote(),    hint: 'Ctrl+⇧E' },
      { label: 'Highlight',   action: () => op()?.openHighlight(),    hint: 'Ctrl+⇧H' },
      { label: 'Scripts',     action: () => op()?.openScripting(),    hint: 'Ctrl+⇧S' },
      { type: 'separator' },
      {
        label: 'Certificate Setup',
        submenu: [
          { label: 'Android Emulator',  action: () => op()?.openCertSetup('android_emulator') },
          { label: 'Android Device',    action: () => op()?.openCertSetup('android_device') },
          { type: 'separator' },
          { label: 'iOS Simulator',     action: () => op()?.openCertSetup('ios_simulator') },
          { label: 'iOS Device',        action: () => op()?.openCertSetup('ios_device') },
          { type: 'separator' },
          { label: 'Browser / Desktop', action: () => op()?.openCertSetup('browser') },
        ],
      },
      { label: 'Connect an AI Agent (MCP)…', action: () => op()?.openMcpSetup() },
      { type: 'separator' },
      {
        label: 'Throttle',
        submenu: [
          { label: 'No Throttling', action: () => op()?.setThrottle('None') },
          { label: 'Fast 3G',       action: () => op()?.setThrottle('Fast 3G') },
          { label: 'Slow 3G',       action: () => op()?.setThrottle('Slow 3G') },
        ],
      },
    ],
  },
  {
    label: 'View',
    items: [
      {
        label: 'Theme',
        submenu: [
          { label: 'System',   action: () => applyTheme('system'),   checked: () => currentThemeId.value === 'system' },
          { label: 'Light',    action: () => applyTheme('light'),    checked: () => currentThemeId.value === 'light' },
          { label: 'Dark',     action: () => applyTheme('dark'),     checked: () => currentThemeId.value === 'dark' },
          { type: 'separator' },
          { label: 'Midnight', action: () => applyTheme('midnight'), checked: () => currentThemeId.value === 'midnight' },
          { label: 'Ocean',    action: () => applyTheme('ocean'),    checked: () => currentThemeId.value === 'ocean' },
          { label: 'Crimson',  action: () => applyTheme('crimson'),  checked: () => currentThemeId.value === 'crimson' },
          { label: 'Ember',    action: () => applyTheme('ember'),    checked: () => currentThemeId.value === 'ember' },
          { type: 'separator' },
          { label: 'Neon',      action: () => applyTheme('neon'),      checked: () => currentThemeId.value === 'neon' },
          { label: 'Aurora',    action: () => applyTheme('aurora'),    checked: () => currentThemeId.value === 'aurora' },
          { label: 'Sunset',    action: () => applyTheme('sunset'),    checked: () => currentThemeId.value === 'sunset' },
          { label: 'Bubblegum', action: () => applyTheme('bubblegum'), checked: () => currentThemeId.value === 'bubblegum' },
          { type: 'separator' },
          { label: 'Choose Theme…', action: () => op()?.openThemes() },
        ],
      },
      {
        label: 'Toolbar',
        submenu: [
          { label: 'VPN Mode',      action: () => op()?.toggleToolbarVisibility('vpnMode'),       checked: () => toolbarVisibility.value.vpnMode },
          { type: 'separator' },
          { label: 'Breakpoints',   action: () => op()?.toggleToolbarVisibility('breakpoints'),   checked: () => toolbarVisibility.value.breakpoints },
          { label: 'Map Local',     action: () => op()?.toggleToolbarVisibility('mapLocal'),      checked: () => toolbarVisibility.value.mapLocal },
          { label: 'Map Remote',    action: () => op()?.toggleToolbarVisibility('mapRemote'),     checked: () => toolbarVisibility.value.mapRemote },
          { label: 'Highlights',    action: () => op()?.toggleToolbarVisibility('highlights'),    checked: () => toolbarVisibility.value.highlights },
          { label: 'Scripts',       action: () => op()?.toggleToolbarVisibility('scripts'),       checked: () => toolbarVisibility.value.scripts },
          { type: 'separator' },
          { label: 'Certificates',  action: () => op()?.toggleToolbarVisibility('certificates'),  checked: () => toolbarVisibility.value.certificates },
          { label: 'Throttle',      action: () => op()?.toggleToolbarVisibility('throttle'),      checked: () => toolbarVisibility.value.throttle },
          { label: 'No Cache',      action: () => op()?.toggleToolbarVisibility('bustCache'),     checked: () => toolbarVisibility.value.bustCache },
          ...(window.electronAPI?.platform === 'darwin' ? [
            { label: 'OS Proxy',    action: () => op()?.toggleToolbarVisibility('osProxy'),       checked: () => toolbarVisibility.value.osProxy },
          ] : []),
        ],
      },
    ],
  },
  {
    label: 'Help',
    items: [
      { label: 'Check for Updates', action: () => op()?.checkForUpdates() },
      { type: 'separator' },
      { label: 'Keyboard Shortcuts…', action: () => op()?.openShortcuts(), hint: 'Ctrl+⇧/' },
      { type: 'separator' },
      { label: 'Export Settings…',  action: () => op()?.exportSettings() },
      { label: 'Import Settings…',  action: () => op()?.importSettings() },
      { label: 'Reset All Preferences…', action: () => op()?.resetPreferences() },
      { type: 'separator' },
      { label: 'About OpenProxy', action: () => op()?.showAbout() },
    ],
  },
]

const openMenu    = ref(null)
const openSubmenu = ref(null)

const toggleMenu = (i) => {
  openMenu.value    = openMenu.value === i ? null : i
  openSubmenu.value = null
}

const hoverMenu = (i) => {
  if (openMenu.value !== null) {
    openMenu.value    = i
    openSubmenu.value = null
  }
}

const closeAll = () => {
  openMenu.value    = null
  openSubmenu.value = null
}

const clickItem = (item) => {
  if (item.submenu) return 
  if (item.action) item.action()
  closeAll()
}

const handleOutsideClick = (e) => {
  if (!e.target.closest('.win-menubar') && !e.target.closest('.win-app-header')) closeAll()
}

onMounted(()  => document.addEventListener('mousedown', handleOutsideClick))
onUnmounted(() => document.removeEventListener('mousedown', handleOutsideClick))
</script>

<template>
  <div v-if="!isMac()" class="titlebar-win">
    
    <div class="win-left-side">
      <div class="win-app-header" @dblclick.stop>
        <img src="../../../icon.png" class="win-app-icon" alt="" />
      </div>

      <nav class="win-menubar" @dblclick.stop>
        <div
          v-for="(menu, mi) in MENUS"
          :key="menu.label"
          class="win-menu-root"
          :class="{ 'is-open': openMenu === mi }"
          @click="toggleMenu(mi)"
          @mouseenter="hoverMenu(mi)"
        >
          {{ menu.label }}

          <ul v-if="openMenu === mi" class="win-dropdown">
            <template v-for="(item, ii) in menu.items" :key="ii">
              <li v-if="item.type === 'separator'" class="win-sep" />
              <li
                v-else-if="item.submenu"
                class="win-item win-item--sub"
                :class="{ 'is-open': openSubmenu === item.label }"
                @mouseenter="openSubmenu = item.label"
                @mouseleave="openSubmenu = null"
              >
                <span class="win-item-check" />
                {{ item.label }}
                <svg class="win-arrow" width="5" height="8" viewBox="0 0 5 8" fill="none">
                  <path d="M1 1l3 3-3 3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
                </svg>
                <ul v-if="openSubmenu === item.label" class="win-dropdown win-subdropdown">
                  <template v-for="(sub, si) in item.submenu" :key="si">
                    <li v-if="sub.type === 'separator'" class="win-sep" />
                    <li v-else class="win-item" @click.stop="clickItem(sub)">
                      <span class="win-item-check">{{ sub.checked?.() ? '✓' : '' }}</span>
                      {{ sub.label }}
                    </li>
                  </template>
                </ul>
              </li>
              <li v-else class="win-item" @click.stop="clickItem(item)">
                <span class="win-item-check">{{ item.checked?.() ? '✓' : '' }}</span>
                <span class="win-item-label">{{ typeof item.label === 'function' ? item.label() : item.label }}</span>
                <span v-if="item.hint" class="win-item-hint">{{ item.hint }}</span>
              </li>
            </template>
          </ul>
        </div>
      </nav>
    </div>

    <div class="win-drag" />

    <div v-if="isLinux()" class="linux-controls">
      <button class="lx-btn" @click="eAPI?.minimize()" title="Minimize">
        <svg viewBox="0 0 10 10" fill="none" width="12" height="12">
          <line x1="1" y1="5" x2="9" y2="5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </button>
      <button class="lx-btn" @click="eAPI?.zoom()" :title="isMaximized ? 'Restore' : 'Maximize'">
        <svg v-if="isMaximized" viewBox="0 0 10 10" fill="none" width="12" height="12">
          <rect x="3" y="1" width="6" height="6" rx="0.8" stroke="currentColor" stroke-width="1.4"/>
          <path d="M1 3.5V8.2A0.8 0.8 0 0 0 1.8 9H6.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
        </svg>
        <svg v-else viewBox="0 0 10 10" fill="none" width="12" height="12">
          <rect x="1.5" y="1.5" width="7" height="7" rx="0.8" stroke="currentColor" stroke-width="1.4"/>
        </svg>
      </button>
      <button class="lx-btn lx-close" @click="eAPI?.close()" title="Close">
        <svg viewBox="0 0 10 10" fill="none" width="12" height="12">
          <line x1="1.5" y1="1.5" x2="8.5" y2="8.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="8.5" y1="1.5" x2="1.5" y2="8.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.titlebar-win {
  display: flex;
  align-items: center;
  /* Same height as main.js's TITLEBAR_HEIGHT (the Windows caption overlay). */
  height: 30px;
  /* The toolbar's colour, so strip and toolbar read as one bar. */
  background: var(--bg-main);
  padding: 0;
  flex-shrink: 0;
  user-select: none;
  -webkit-app-region: drag;
}

.win-left-side {
  display: flex;
  align-items: center;
  gap: 8px;
  -webkit-app-region: no-drag;
}

.win-app-header {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2px 0 0 12px;
  height: 100%;
  flex-shrink: 0;
}

.win-app-icon {
  width: 20px;
  height: 20px;
  object-fit: contain;
  flex-shrink: 0;
}

.win-menubar {
  display: flex;
  align-items: center;
  height: 100%;
}

.win-menu-root {
  position: relative;
  display: flex;
  align-items: center;
  padding: 0 8px;
  height: 24px;
  font-size: 11px;
  color: var(--fg-muted);
  cursor: default;
  border-radius: 4px;
  transition: background 0.1s, color 0.1s;
}

.win-menu-root:hover,
.win-menu-root.is-open {
  background: var(--surface-hover-strong);
  color: var(--fg-secondary);
}

.win-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  min-width: 180px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  box-shadow: var(--shadow-lg);
  list-style: none;
  margin: 4px 0 0;
  padding: 4px 0;
  z-index: 9999;
}

.win-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 14px 5px 6px;
  font-size: 12px;
  color: var(--fg-secondary);
  cursor: default;
  white-space: nowrap;
  border-radius: 2px;
}

.win-item:hover,
.win-item--sub.is-open {
  background: var(--surface-hover-strong);
}

.win-item--sub { position: relative; }
.win-subdropdown { top: -4px; left: 100%; margin: 0; }

.win-sep {
  height: 1px;
  background: var(--border-subtle);
  margin: 4px 0;
}

.win-arrow { margin-left: auto; opacity: 0.6; }

.win-item-check {
  width: 12px;
  font-size: 11px;
  color: var(--fg-secondary);
  text-align: center;
}

.win-item-label { flex: 1; }

.win-item-hint {
  margin-left: 20px;
  font-size: 10.5px;
  color: var(--fg-muted);
  opacity: 0.7;
  font-family: monospace;
}

.win-drag {
  flex: 1;
  height: 100%;
  -webkit-app-region: drag;
}

.linux-controls {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  -webkit-app-region: no-drag;
}

.lx-btn {
  display: flex; align-items: center; justify-content: center;
  width: 24px; height: 24px;
  background: transparent;
  border: none;
  border-radius: 50%;
  color: var(--fg-muted);
  cursor: pointer;
}
.lx-btn:hover { background: var(--surface-hover-strong); color: var(--fg-primary); }
.lx-btn.lx-close:hover { background: #e81123; color: white; }
</style>