<script setup>
import { ref, computed, nextTick } from 'vue'
import {
  Globe, Star, Laptop, Smartphone, Shield, ChevronRight, Plus, X, Pin,
  Focus, Search, Pencil, Highlighter,
} from '@lucide/vue'
import {
  isFocusMode, activeFilter, deviceTrafficTree, pinnedSources, requests, formatUrl,
  pinSource, unpinSource, isPinnedSource, deviceNicknames, addDeviceHighlightRule,
} from '../store.js'
import { isMac } from '../composables/useLayout.js'

// ── Counts (one pass over the traffic) ──────────────────────────────────────
const counts = computed(() => {
  const byIp = new Map()
  const byDomain = new Map()
  for (const req of requests.value) {
    const ip = req.client_ip || 'Unknown Device'
    const host = formatUrl(req.url).host
    byIp.set(ip, (byIp.get(ip) || 0) + 1)
    if (host) byDomain.set(`${ip}|${host}`, (byDomain.get(`${ip}|${host}`) || 0) + 1)
  }
  const byPin = new Map()
  for (const pin of pinnedSources.value) {
    const p = pin.toLowerCase()
    let n = 0
    for (const req of requests.value) if (req.url.toLowerCase().includes(p)) n++
    byPin.set(pin, n)
  }
  return { byIp, byDomain, byPin, total: requests.value.length }
})

const fmt = (n) => (n > 999 ? `${Math.floor(n / 100) / 10}k` : String(n || ''))

// ── Sidebar filter field ────────────────────────────────────────────────────
const query = ref('')
const q = computed(() => query.value.trim().toLowerCase())
const visiblePins = computed(() => pinnedSources.value.filter(p => !q.value || p.toLowerCase().includes(q.value)))
const visibleDevices = computed(() => deviceTrafficTree.value
  .map(node => ({
    ...node,
    domains: q.value ? node.domains.filter(d => d.toLowerCase().includes(q.value)) : node.domains,
  }))
  .filter(node => !q.value || node.domains.length || node.label.toLowerCase().includes(q.value)))

// ── Sections & folders ──────────────────────────────────────────────────────
const favoritesOpen = ref(true)
const devicesOpen = ref(true)
const expandedFolders = ref(new Set())
const isExpanded = (ip) => !!q.value || expandedFolders.value.has(ip)

const toggleFolder = (ip) => {
  const s = new Set(expandedFolders.value)
  s.has(ip) ? s.delete(ip) : s.add(ip)
  expandedFolders.value = s
}

const selectAll = () => { activeFilter.value = { type: 'all' } }
const selectPinned = (source) => { isFocusMode.value = false; activeFilter.value = { type: 'pinned', domain: source } }
const selectDevice = (ip) => { isFocusMode.value = false; activeFilter.value = { type: 'device', ip } }
const selectDomain = (ip, domain) => { isFocusMode.value = false; activeFilter.value = { type: 'device_domain', ip, domain } }

const toggleFocus = () => {
  isFocusMode.value = !isFocusMode.value
  if (isFocusMode.value) activeFilter.value = { type: 'all' }
}

// ── Adding favourites ───────────────────────────────────────────────────────
const adding = ref(false)
const newPin = ref('')
const addInput = ref(null)
const startAdding = () => {
  adding.value = true
  favoritesOpen.value = true
  nextTick(() => addInput.value?.focus())
}
const commitAdd = () => {
  const val = newPin.value.trim()
  if (val) pinSource(val)
  newPin.value = ''
  adding.value = false
}

const removePinnedSource = (source, e) => { e.stopPropagation(); unpinSource(source) }
const togglePinnedDomain = (domain, e) => {
  e.stopPropagation()
  isPinnedSource(domain) ? unpinSource(domain) : pinSource(domain)
}

// ── Device context menu & rename ────────────────────────────────────────────
const deviceMenu = ref({ show: false, x: 0, y: 0, ip: null, label: null })
const openDeviceMenu = (e, node) => {
  e.preventDefault(); e.stopPropagation()
  deviceMenu.value = { show: true, x: e.clientX, y: e.clientY, ip: node.ip, label: node.label }
}
const closeDeviceMenu = () => { deviceMenu.value.show = false }

const editingIp = ref(null)
const editingValue = ref('')
const renameInput = ref(null)

const renameDevice = () => {
  const ip = deviceMenu.value.ip
  closeDeviceMenu()
  editingIp.value = ip
  editingValue.value = deviceNicknames.value[ip] || ''
  nextTick(() => renameInput.value?.[0]?.focus())
}
const highlightDevice = () => {
  const { ip, label } = deviceMenu.value
  closeDeviceMenu()
  addDeviceHighlightRule(ip, label)
}
const commitRename = (ip) => {
  const val = editingValue.value.trim()
  if (val) {
    deviceNicknames.value = { ...deviceNicknames.value, [ip]: val }
  } else {
    const n = { ...deviceNicknames.value }
    delete n[ip]
    deviceNicknames.value = n
  }
  editingIp.value = null
}

// Badge letter from the registrable name: api.example.com → E
const domainInitial = (domain) => {
  const parts = domain.split('.').filter(Boolean)
  const name = parts.length >= 2 ? parts[parts.length - 2] : parts[0] || '?'
  return name.charAt(0).toUpperCase()
}

const deviceIcon = (type) => (type === 'local' ? Laptop : type === 'vpn' ? Shield : Smartphone)
</script>

<template>
  <div class="sidebar-shell">
    <aside class="sidebar">
      <!-- Traffic lights live here on macOS; the strip is also a window drag handle -->
      <div class="sb-top" :class="{ mac: isMac() }" />

      <div class="sb-scroll">
        <div class="row" :class="{ active: activeFilter.type === 'all' }" @click="selectAll">
          <Globe class="row-icon" :size="15" :stroke-width="1.75" />
          <span class="row-label">{{ isFocusMode ? 'All Favorites' : 'All Traffic' }}</span>
          <span class="row-count">{{ fmt(counts.total) }}</span>
        </div>

        <!-- Favorites -->
        <div class="section-head">
          <button class="section-toggle" @click="favoritesOpen = !favoritesOpen">
            <span>Favorites</span>
            <ChevronRight class="section-chev" :class="{ open: favoritesOpen }" :size="12" :stroke-width="2.25" />
          </button>
          <button class="head-btn" :class="{ on: isFocusMode }" @click="toggleFocus"
                  :title="isFocusMode ? 'Focus Mode on — only favorites are shown' : 'Focus Mode: show only favorites'">
            <Focus :size="13" :stroke-width="2" />
          </button>
          <button class="head-btn" @click="startAdding" title="Add a favorite domain">
            <Plus :size="14" :stroke-width="2" />
          </button>
        </div>

        <template v-if="favoritesOpen">
          <div v-if="adding" class="add-row">
            <input ref="addInput" v-model="newPin" class="add-input" placeholder="api.example.com"
                   @keydown.enter="commitAdd" @keydown.escape="adding = false; newPin = ''" @blur="commitAdd" />
          </div>
          <div v-for="source in visiblePins" :key="source" class="row"
               :class="{ active: activeFilter.type === 'pinned' && activeFilter.domain === source }"
               @click="selectPinned(source)">
            <Star class="row-icon star" :size="14" :stroke-width="1.75" fill="currentColor" />
            <span class="row-label" :title="source">{{ source }}</span>
            <span class="row-count">{{ fmt(counts.byPin.get(source)) }}</span>
            <button class="row-action" @click="removePinnedSource(source, $event)" title="Remove from favorites">
              <X :size="12" :stroke-width="2" />
            </button>
          </div>
          <div v-if="!pinnedSources.length && !adding" class="hint">
            Pin a domain to keep it here. <a @click="startAdding">Add one</a>
          </div>
        </template>

        <!-- Devices -->
        <div class="section-head">
          <button class="section-toggle" @click="devicesOpen = !devicesOpen">
            <span>Devices</span>
            <ChevronRight class="section-chev" :class="{ open: devicesOpen }" :size="12" :stroke-width="2.25" />
          </button>
        </div>

        <template v-if="devicesOpen">
          <div v-if="!deviceTrafficTree.length" class="hint">No devices connected yet</div>

          <div v-for="node in visibleDevices" :key="node.ip">
            <div class="row" :class="{ active: activeFilter.type === 'device' && activeFilter.ip === node.ip }"
                 @click="selectDevice(node.ip)" @contextmenu="openDeviceMenu($event, node)">
              <button class="disclosure" @click.stop="toggleFolder(node.ip)">
                <ChevronRight :class="{ open: isExpanded(node.ip) }" :size="12" :stroke-width="2.25" />
              </button>
              <component :is="deviceIcon(node.type)" class="row-icon" :size="15" :stroke-width="1.75" />
              <input v-if="editingIp === node.ip" ref="renameInput" v-model="editingValue" class="add-input inline"
                     @blur="commitRename(node.ip)" @keyup.enter="commitRename(node.ip)" @keyup.escape="editingIp = null" @click.stop />
              <span v-else class="row-label" :title="node.ip">{{ node.label }}</span>
              <span class="row-count">{{ fmt(counts.byIp.get(node.ip)) }}</span>
            </div>

            <div v-if="isExpanded(node.ip)" class="children">
              <div v-for="domain in node.domains" :key="domain" class="row child"
                   :class="{ active: activeFilter.type === 'device_domain' && activeFilter.ip === node.ip && activeFilter.domain === domain }"
                   @click="selectDomain(node.ip, domain)">
                <span class="favicon">{{ domainInitial(domain) }}</span>
                <span class="row-label" :title="domain">{{ domain }}</span>
                <span class="row-count">{{ fmt(counts.byDomain.get(`${node.ip}|${domain}`)) }}</span>
                <button class="row-action" :class="{ pinned: isPinnedSource(domain) }" @click="togglePinnedDomain(domain, $event)"
                        :title="isPinnedSource(domain) ? 'Remove from favorites' : 'Add to favorites'">
                  <Pin :size="12" :stroke-width="2" :fill="isPinnedSource(domain) ? 'currentColor' : 'none'" />
                </button>
              </div>
            </div>
          </div>
        </template>
      </div>

      <div class="sb-bottom">
        <div class="filter-field">
          <Search :size="13" :stroke-width="2" class="ff-icon" />
          <input v-model="query" placeholder="Filter" @keydown.escape="query = ''" />
          <button v-if="query" class="ff-clear" @click="query = ''"><X :size="11" :stroke-width="2.5" /></button>
        </div>
      </div>
    </aside>
  </div>

  <Teleport to="body">
    <div v-if="deviceMenu.show" class="device-ctx-overlay" @mousedown="closeDeviceMenu">
      <div class="glass-menu glass-strong" :style="{ top: deviceMenu.y + 'px', left: deviceMenu.x + 'px' }" @mousedown.stop>
        <div class="gm-item" @click="renameDevice"><Pencil :size="13" :stroke-width="1.75" /> Rename Device…</div>
        <div class="gm-item" @click="highlightDevice"><Highlighter :size="13" :stroke-width="1.75" /> Highlight Its Traffic</div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* The sidebar is a panel in the content colour, inset evenly on every side,
   so both halves of the window read as one surface. Only a hairline edge and
   a soft shadow set it apart. */
.sidebar-shell {
  height: 100%;
  padding: 8px;
  box-sizing: border-box;
  background: var(--bg-main);
}
.sidebar {
  display: flex; flex-direction: column;
  height: 100%;
  border-radius: 16px;
  background: var(--bg-main);
  border: 0.5px solid var(--glass-edge);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
  box-sizing: border-box;
  overflow: hidden;
  user-select: none;
  text-align: left;
  font-size: 13px;
}

.sb-top { height: 10px; flex-shrink: 0; }
.sb-top.mac { height: 42px; -webkit-app-region: drag; }

.sb-scroll { flex: 1; overflow-y: auto; padding: 0 8px 8px; }

.row {
  position: relative;
  display: flex; align-items: center; gap: 7px;
  height: 28px; padding: 0 8px;
  border-radius: 8px;
  color: var(--fg-primary);
  cursor: default;
}
.row:hover { background: var(--glass-hover); }
.row.active { background: var(--sidebar-selected-bg); }
.row.active .row-icon { color: var(--accent); }

.row-icon { flex-shrink: 0; color: var(--accent); }
.row-icon.star { color: var(--warning); }
.row-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-count {
  flex-shrink: 0; font-size: 11px; color: var(--fg-muted);
  font-variant-numeric: tabular-nums;
}

.row-action {
  display: none; align-items: center; justify-content: center;
  width: 20px; height: 20px; margin-right: -4px;
  border: none; border-radius: 5px; background: transparent;
  color: var(--fg-muted); cursor: default;
}
.row-action:hover { background: var(--glass-pressed); color: var(--fg-primary); }
.row:hover .row-action, .row-action.pinned { display: inline-flex; }
.row:hover .row-action + .row-count, .row:hover .row-count:has(+ .row-action) { display: none; }
.row-action.pinned { color: var(--accent); }

.disclosure {
  display: inline-flex; align-items: center; justify-content: center;
  width: 14px; margin-left: -4px; margin-right: -3px;
  border: none; background: none; padding: 0;
  color: var(--fg-muted); cursor: default;
}
.disclosure svg, .section-chev { transition: transform 0.18s var(--ease); }
.disclosure svg.open, .section-chev.open { transform: rotate(90deg); }

.children { padding-left: 18px; }
.row.child { height: 26px; font-size: 12.5px; color: var(--fg-secondary); }
.favicon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 16px; height: 16px; flex-shrink: 0;
  border-radius: 4px;
  background: var(--accent-muted); color: var(--accent);
  font-size: 9.5px; font-weight: 700;
}

.section-head {
  display: flex; align-items: center; gap: 2px;
  margin: 14px 0 2px; padding: 0 4px 0 8px;
  height: 22px;
}
.section-toggle {
  display: flex; align-items: center; gap: 4px; flex: 1;
  border: none; background: none; padding: 0;
  font: inherit; font-size: 11px; font-weight: 600;
  color: var(--fg-muted); cursor: default; text-align: left;
}
.section-chev { opacity: 0; }
.section-head:hover .section-chev { opacity: 1; }
.head-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px;
  border: none; border-radius: 6px; background: transparent;
  color: var(--fg-muted); cursor: default;
  opacity: 0; transition: opacity 0.12s;
}
.section-head:hover .head-btn, .head-btn.on { opacity: 1; }
.head-btn:hover { background: var(--glass-hover); color: var(--fg-primary); }
.head-btn.on { color: var(--accent); }

.add-row { padding: 2px 0 4px; }
.add-input {
  width: 100%; height: 26px; box-sizing: border-box;
  padding: 0 8px;
  border: 1px solid var(--accent); border-radius: 7px;
  background: var(--bg-input); color: var(--fg-primary);
  font: inherit; font-size: 12.5px; outline: none;
  box-shadow: var(--focus-ring);
}
.add-input.inline { height: 22px; flex: 1; min-width: 0; }

.hint { padding: 4px 8px; font-size: 12px; color: var(--fg-muted); line-height: 1.45; }
.hint a { color: var(--accent); cursor: pointer; }

.sb-bottom { padding: 8px; flex-shrink: 0; }
.filter-field {
  display: flex; align-items: center; gap: 6px;
  height: 28px; padding: 0 8px;
  border-radius: 14px;
  background: var(--glass-hover);
  transition: box-shadow 0.15s;
}
.filter-field:focus-within { box-shadow: var(--focus-ring); }
.filter-field input {
  flex: 1; min-width: 0;
  border: none; outline: none; background: none;
  color: var(--fg-primary); font: inherit; font-size: 12.5px;
}
.filter-field input::placeholder { color: var(--fg-placeholder); }
.ff-icon { color: var(--fg-muted); flex-shrink: 0; }
.ff-clear {
  display: inline-flex; align-items: center; justify-content: center;
  width: 16px; height: 16px; padding: 0;
  border: none; border-radius: 50%;
  background: var(--fg-placeholder); color: var(--bg-main); cursor: default;
}

.device-ctx-overlay { position: fixed; inset: 0; z-index: 9999; }
</style>
