<script setup>
import { ref, computed } from 'vue'
import {
  PanelLeft, Play, Pause, Trash2, SquarePen,
  CircleDot, FileSymlink, ArrowLeftRight, Highlighter, SquareCode,
  Shield, ShieldCheck, Copy, Check,
} from '@lucide/vue'
import GlassMenu from './GlassMenu.vue'
import {
  isRecording,
  toggleRecording,
  proxyHost,
  requests,
  filteredRequests,
  showMapModal,
  showBreakpointModal,
  showMapRemoteModal,
  showHighlightModal,
  showDeviceSetupModal,
  deviceSetupType,
  openComposeNew,
  openVpnMode,
  wgEnabled,
  wgStatus,
  showScriptingModal,
  anyScriptEnabled,
  anyMapLocalActive,
  anyMapRemoteActive,
  agentMapLocalActive,
  agentMapRemoteActive,
  anyBreakpointActive,
  anyHighlightActive,
  showBreakpointsBtn,
  showMapLocalBtn,
  showMapRemoteBtn,
  showHighlightBtn,
  showScriptBtn,
  showVpnModeBtn,
  showCertificatesBtn,
  closeAllModals,
  clearTraffic,
} from '../store.js'
import { sidebarVisible, toggleSidebar, isMac } from '../composables/useLayout.js'

const open = (flag) => { closeAllModals(); flag.value = true }

const copied = ref(false)
const copyHost = () => {
  navigator.clipboard.writeText(proxyHost.value)
  copied.value = true
  setTimeout(() => copied.value = false, 1500)
}

const total = computed(() => requests.value.length)
const shown = computed(() => filteredRequests.value.length)

const certBtn = ref(null)
const showCertMenu = ref(false)
const openDeviceSetup = (type) => {
  deviceSetupType.value = type
  closeAllModals()
  showDeviceSetupModal.value = true
}

const vpnReady = computed(() => wgEnabled.value && wgStatus.value === 'ready')

// Leave room for the traffic lights when the sidebar (which normally hosts them) is hidden
const needsLightsSpacer = computed(() => isMac() && !sidebarVisible.value)
</script>

<template>
  <header class="toolbar" :class="{ 'is-mac': isMac() }">
    <div v-if="needsLightsSpacer" class="lights-spacer" />

    <div class="tb-left">
      <button class="cap-btn icon-only" @click="toggleSidebar" :title="sidebarVisible ? 'Hide Sidebar' : 'Show Sidebar'">
        <PanelLeft :size="17" :stroke-width="1.75" />
      </button>

      <div class="cap-group glass">
        <button
          class="cap-btn icon-only rec-btn"
          :class="isRecording ? 'is-rec' : 'is-paused'"
          @click="toggleRecording"
          :title="isRecording ? 'Pause Recording (⌘⇧R)' : 'Resume Recording (⌘⇧R)'"
        >
          <Pause v-if="isRecording" :size="15" :stroke-width="2" fill="currentColor" />
          <Play v-else :size="15" :stroke-width="2" fill="currentColor" />
        </button>
        <button class="cap-btn icon-only" @click="clearTraffic" title="Clear Traffic (⌘K)">
          <Trash2 :size="16" :stroke-width="1.75" />
        </button>
        <button class="cap-btn icon-only" @click="openComposeNew" title="Compose Request (⌘N)">
          <SquarePen :size="16" :stroke-width="1.75" />
        </button>
      </div>
    </div>

    <div class="tb-center">
      <button class="status-capsule glass" :class="{ copied }" @click="copyHost" title="Copy proxy address">
        <span class="rec-dot" :class="{ live: isRecording }" />
        <span class="sc-state">{{ isRecording ? 'Recording' : 'Paused' }}</span>
        <span class="sc-sep" />
        <span class="sc-host">{{ copied ? 'Copied' : proxyHost }}</span>
        <Check v-if="copied" :size="12" :stroke-width="2.5" class="sc-icon" />
        <Copy v-else :size="12" :stroke-width="1.75" class="sc-icon dim" />
        <span class="sc-sep sc-count-sep" />
        <span class="sc-count">
          <template v-if="shown !== total">{{ shown.toLocaleString() }} of </template>{{ total.toLocaleString() }}
          {{ total === 1 ? 'request' : 'requests' }}
        </span>
      </button>
    </div>

    <div class="tb-right">
      <div class="cap-group glass">
        <button v-if="showBreakpointsBtn" class="cap-btn icon-only" :class="{ on: anyBreakpointActive }"
                @click="open(showBreakpointModal)" title="Breakpoints (⌘⇧B)">
          <CircleDot :size="16" :stroke-width="1.75" />
          <span v-if="anyBreakpointActive" class="active-pip" />
        </button>
        <button v-if="showMapLocalBtn" class="cap-btn icon-only"
                :class="agentMapLocalActive ? 'warn' : { on: anyMapLocalActive }"
                @click="open(showMapModal)"
                :title="agentMapLocalActive ? 'Map Local — an agent is mocking traffic' : 'Map Local (⌘⇧M)'">
          <FileSymlink :size="16" :stroke-width="1.75" />
          <span v-if="anyMapLocalActive || agentMapLocalActive" class="active-pip" />
        </button>
        <button v-if="showMapRemoteBtn" class="cap-btn icon-only"
                :class="agentMapRemoteActive ? 'warn' : { on: anyMapRemoteActive }"
                @click="open(showMapRemoteModal)"
                :title="agentMapRemoteActive ? 'Map Remote — an agent is rewriting traffic' : 'Map Remote (⌘⇧E)'">
          <ArrowLeftRight :size="16" :stroke-width="1.75" />
          <span v-if="anyMapRemoteActive || agentMapRemoteActive" class="active-pip" />
        </button>
        <button v-if="showHighlightBtn" class="cap-btn icon-only" :class="{ on: anyHighlightActive }"
                @click="open(showHighlightModal)" title="Highlight Rules (⌘⇧H)">
          <Highlighter :size="16" :stroke-width="1.75" />
          <span v-if="anyHighlightActive" class="active-pip" />
        </button>
        <button v-if="showScriptBtn" class="cap-btn icon-only" :class="{ on: anyScriptEnabled }"
                @click="open(showScriptingModal)" title="Scripts (⌘⇧S)">
          <SquareCode :size="16" :stroke-width="1.75" />
          <span v-if="anyScriptEnabled" class="active-pip" />
        </button>
      </div>

      <div v-if="showVpnModeBtn || showCertificatesBtn" class="cap-group glass">
        <button v-if="showVpnModeBtn" class="cap-btn icon-only"
                :class="{ on: vpnReady, pulsing: wgStatus === 'starting' }"
                @click="openVpnMode()" title="VPN Mode — connect a device without proxy settings (⌘⇧V)">
          <Shield :size="16" :stroke-width="1.75" />
          <span v-if="vpnReady" class="active-pip" />
        </button>
        <button v-if="showCertificatesBtn" ref="certBtn" class="cap-btn icon-only"
                :class="{ pressed: showCertMenu }"
                @click="showCertMenu = !showCertMenu" title="Install Certificate">
          <ShieldCheck :size="16" :stroke-width="1.75" />
        </button>
      </div>

      <GlassMenu v-model:open="showCertMenu" :anchor="certBtn" align="right">
        <div class="gm-label">Install Certificate on…</div>
        <div class="gm-item" @click="openDeviceSetup('android_emulator')">Android Emulator</div>
        <div class="gm-item" @click="openDeviceSetup('android_device')">Android Device</div>
        <div class="gm-sep" />
        <div class="gm-item" @click="openDeviceSetup('ios_simulator')">iOS Simulator</div>
        <div class="gm-item" @click="openDeviceSetup('ios_device')">iOS Device</div>
        <div class="gm-sep" />
        <div class="gm-item" @click="openDeviceSetup('browser')">Browser / Desktop</div>
      </GlassMenu>
    </div>
  </header>
</template>

<style scoped>
.toolbar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 52px;
  padding: 0 12px;
  flex-shrink: 0;
  background: var(--bg-main);
  user-select: none;
}
.toolbar.is-mac { -webkit-app-region: drag; }
.lights-spacer { width: 68px; flex-shrink: 0; }

.tb-left, .tb-right { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
.tb-right { justify-content: flex-end; }
.tb-center { display: flex; justify-content: center; flex: 0 1 auto; min-width: 0; }

.cap-btn { position: relative; color: var(--fg-secondary); }
.cap-btn.pressed { background: var(--glass-pressed); }
.cap-btn.pulsing { animation: pulse 1s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: 0.5; } }

.rec-btn.is-rec    { color: var(--error); }
.rec-btn.is-paused { color: var(--success); }

/* Tiny indicator under an icon when that tool has active rules */
.active-pip {
  position: absolute; bottom: 3px; left: 50%;
  width: 4px; height: 4px; margin-left: -2px;
  border-radius: 50%; background: currentColor;
}

.status-capsule {
  display: flex; align-items: center; gap: 8px;
  height: 30px; max-width: 100%;
  padding: 0 14px;
  border-radius: 15px;
  font: inherit; font-size: 12px; color: var(--fg-secondary);
  cursor: default; overflow: hidden; white-space: nowrap;
  -webkit-app-region: no-drag;
  transition: transform 0.1s var(--ease);
}
.status-capsule:active { transform: scale(0.98); }
.status-capsule.copied .sc-host { color: var(--success); }
.rec-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--fg-placeholder); flex-shrink: 0; }
.rec-dot.live { background: var(--error); box-shadow: 0 0 0 3px var(--error-muted); animation: rec 1.6s ease-in-out infinite; }
@keyframes rec { 50% { box-shadow: 0 0 0 1px var(--error-muted); } }
.sc-state { font-weight: 600; color: var(--fg-primary); }
.sc-sep { width: 1px; height: 12px; background: var(--border); flex-shrink: 0; }
.sc-host { font-family: var(--font-mono); font-size: 11.5px; color: var(--fg-muted); overflow: hidden; text-overflow: ellipsis; }
.sc-icon { flex-shrink: 0; color: var(--success); }
.sc-icon.dim { color: var(--fg-placeholder); }
.status-capsule:hover .sc-icon.dim { color: var(--fg-muted); }
.sc-count { color: var(--fg-muted); font-variant-numeric: tabular-nums; }

@media (max-width: 1180px) {
  .sc-count, .sc-count-sep { display: none; }
}
</style>
