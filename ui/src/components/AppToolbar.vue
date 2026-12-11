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

// Templates auto-unwrap refs, so the template passes a name rather than the ref itself
const modalFlags = {
  breakpoints: showBreakpointModal,
  mapLocal: showMapModal,
  mapRemote: showMapRemoteModal,
  highlight: showHighlightModal,
  scripts: showScriptingModal,
}
const open = (name) => { closeAllModals(); modalFlags[name].value = true }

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
        <span class="sc-state sc-wide">{{ isRecording ? 'Recording' : 'Paused' }}</span>
        <span class="sc-sep sc-wide" />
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
        <button v-if="showBreakpointsBtn" class="cap-btn labeled" :class="{ on: anyBreakpointActive }"
                @click="open('breakpoints')" title="Breakpoints (⌘⇧B)">
          <CircleDot :size="16" :stroke-width="1.75" />
          <span class="cap-label">Breakpoints</span>
          <span v-if="anyBreakpointActive" class="active-pip" />
        </button>
        <button v-if="showMapLocalBtn" class="cap-btn labeled"
                :class="agentMapLocalActive ? 'warn' : { on: anyMapLocalActive }"
                @click="open('mapLocal')"
                :title="agentMapLocalActive ? 'Map Local — an agent is mocking traffic' : 'Map Local (⌘⇧M)'">
          <FileSymlink :size="16" :stroke-width="1.75" />
          <span class="cap-label">Map Local</span>
          <span v-if="anyMapLocalActive || agentMapLocalActive" class="active-pip" />
        </button>
        <button v-if="showMapRemoteBtn" class="cap-btn labeled"
                :class="agentMapRemoteActive ? 'warn' : { on: anyMapRemoteActive }"
                @click="open('mapRemote')"
                :title="agentMapRemoteActive ? 'Map Remote — an agent is rewriting traffic' : 'Map Remote (⌘⇧E)'">
          <ArrowLeftRight :size="16" :stroke-width="1.75" />
          <span class="cap-label">Map Remote</span>
          <span v-if="anyMapRemoteActive || agentMapRemoteActive" class="active-pip" />
        </button>
        <button v-if="showHighlightBtn" class="cap-btn labeled" :class="{ on: anyHighlightActive }"
                @click="open('highlight')" title="Highlight Rules (⌘⇧H)">
          <Highlighter :size="16" :stroke-width="1.75" />
          <span class="cap-label">Highlight</span>
          <span v-if="anyHighlightActive" class="active-pip" />
        </button>
        <button v-if="showScriptBtn" class="cap-btn labeled" :class="{ on: anyScriptEnabled }"
                @click="open('scripts')" title="Scripts (⌘⇧S)">
          <SquareCode :size="16" :stroke-width="1.75" />
          <span class="cap-label">Scripts</span>
          <span v-if="anyScriptEnabled" class="active-pip" />
        </button>
      </div>

      <div v-if="showVpnModeBtn || showCertificatesBtn" class="cap-group glass">
        <button v-if="showVpnModeBtn" class="cap-btn labeled"
                :class="{ on: vpnReady, pulsing: wgStatus === 'starting' }"
                @click="openVpnMode()" title="VPN Mode — connect a device without proxy settings (⌘⇧V)">
          <Shield :size="16" :stroke-width="1.75" />
          <span class="cap-label">VPN</span>
          <span v-if="vpnReady" class="active-pip" />
        </button>
        <button v-if="showCertificatesBtn" ref="certBtn" class="cap-btn labeled"
                :class="{ pressed: showCertMenu }"
                @click="showCertMenu = !showCertMenu" title="Install Certificate">
          <ShieldCheck :size="16" :stroke-width="1.75" />
          <span class="cap-label">Certificate</span>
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
  container-type: inline-size;
}
.toolbar.is-mac { -webkit-app-region: drag; }
/* Capsules sit on the same surface as the filter row below, so keep their lift
   tight: the full glass shadow bleeds a dark band onto it. */
.toolbar .glass { box-shadow: var(--glass-highlight), var(--shadow-sm); }
.lights-spacer { width: 68px; flex-shrink: 0; }

.tb-left, .tb-right { display: flex; align-items: center; gap: 8px; flex: 1 1 0; }
.tb-right { justify-content: flex-end; }
.tb-center { display: flex; justify-content: center; flex: 0 1 auto; min-width: 0; }

.cap-btn { position: relative; color: var(--fg-secondary); }
.cap-btn.pressed { background: var(--glass-pressed); }
.cap-btn.pulsing { animation: pulse 1s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: 0.5; } }


/* Tool buttons show their name next to the icon; it folds away when the toolbar is narrow */
.cap-btn.labeled { padding: 0 10px 0 8px; }
.cap-label { line-height: 1; }

/* Tiny indicator on the icon's corner when that tool has active rules */
.active-pip {
  position: absolute; top: 5px; left: 21px;
  width: 5px; height: 5px;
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
.rec-dot.live { background: var(--success); box-shadow: 0 0 0 3px var(--success-muted); animation: rec 1.6s ease-in-out infinite; }
@keyframes rec { 50% { box-shadow: 0 0 0 1px var(--success-muted); } }
.sc-state { font-weight: 600; color: var(--fg-primary); }
.sc-sep { width: 1px; height: 12px; background: var(--border); flex-shrink: 0; }
.sc-host { font-family: var(--font-mono); font-size: 11.5px; color: var(--fg-muted); overflow: hidden; text-overflow: ellipsis; }
.sc-icon { flex-shrink: 0; color: var(--success); }
.sc-icon.dim { color: var(--fg-placeholder); }
.status-capsule:hover .sc-icon.dim { color: var(--fg-muted); }
.sc-count { color: var(--fg-muted); font-variant-numeric: tabular-nums; }

@container (max-width: 1240px) {
  .sc-count, .sc-count-sep { display: none; }
}
/* Labels win over the status word: the dot and the pause button already show the state */
@container (max-width: 1120px) {
  .sc-wide { display: none; }
}
@container (max-width: 999px) {
  .cap-label { display: none; }
  .cap-btn.labeled { padding: 0; width: 30px; }
  .active-pip { top: auto; bottom: 3px; left: 50%; width: 4px; height: 4px; margin-left: -2px; }
}
</style>
