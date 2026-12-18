<script setup>
import { onMounted, onUnmounted, watch, computed, ref, nextTick } from 'vue'
import { version as appVersion } from '../../package.json'
import { initTheme } from './composables/useTheme'
initTheme()
import { Splitpanes, Pane } from 'splitpanes'
import 'splitpanes/dist/splitpanes.css'

import TitleBar from './components/TitleBar.vue'
import AppToolbar from './components/AppToolbar.vue'
import AppSidebar from './components/AppSidebar.vue'
import TrafficTable from './components/TrafficTable.vue'
import InspectorPane from './components/InspectorPane.vue'
import MapLocalModal from './components/MapLocalModal.vue'
import BreakpointHit from './components/BreakpointHit.vue'
import BreakpointsModal from './components/BreakpointsModal.vue'
import ComposeModal from './components/ComposeModal.vue'
import MapRemoteModal from './components/MapRemoteModal.vue'
import StatusBar from './components/StatusBar.vue'
import { sidebarVisible, toggleSidebar } from './composables/useLayout.js'
import {
  RotateCw, SquarePen, Link, Terminal, Star, Pin, FileSymlink, ArrowLeftRight, CircleDot,
} from '@lucide/vue'
import HighlightModal from './components/HighlightModal.vue'
import DeviceSetupModal from './components/DeviceSetupModal.vue'
import ScriptingModal from './components/ScriptingModal.vue'
import ProgressOverlay from './components/ProgressOverlay.vue'
import IgnoreHostsModal from './components/IgnoreHostsModal.vue'
import OnboardingModal from './components/OnboardingModal.vue'
import KeyboardShortcutsModal from './components/KeyboardShortcutsModal.vue'
import ThemesModal from './components/ThemesModal.vue'
import WhatsNewModal from './components/WhatsNewModal.vue'
import { changelog, compareVersions, entriesBetween } from './changelog'
import OsProxyWarningModal from './components/OsProxyWarningModal.vue'
import CertTrustModal from './components/CertTrustModal.vue'
import AgentActivityBanner from './components/AgentActivityBanner.vue'
import McpSetupModal from './components/McpSetupModal.vue'
import DialogShell from './components/DialogShell.vue'
import { CircleArrowUp, CircleArrowDown, CircleCheck, TriangleAlert, ArrowRight, ExternalLink } from '@lucide/vue'
// Import just the logic needed for the top-level app overlay (WebSockets & Context Menu)
import {
  initWebSocket,
  closeContextMenu, 
  contextMenu, 
  formatUrl, 
  showMapModal, 
  mapLocalRules, 
  selectedRuleId,
  showBreakpointModal,
  breakpointRules,
  selectedBreakpointId,
  repeatRequest,
  openComposeModal,
  showMapRemoteModal,
  mapRemoteRules,
  selectedMapRemoteId,
  toggleRecording,
  requests,
  wsMessages,
  selectedRequest,
  openComposeNew,
  openVpnMode,
  showHighlightModal,
  showScriptingModal,
  deviceSetupType,
  showDeviceSetupModal,
  showMcpSetupModal,
  throttleProfile,
  disableCache,
  updateInfo,
  updateProgress,
  updateError,
  upToDate,
  checkForUpdates,
  applyUpdate,
  toolbarVisibility,
  macosProxyActive,
  toggleMacProxy,
  proxyHttp2,
  proxyUpstreamCert,
  proxyHostFilterMode,
  toggleProxyHttp2,
  toggleProxyUpstreamCert,
  showIgnoreHostsModal,
  resetPreferences,
  exportSettings,
  importSettings,
  exportHostFilter,
  importHostFilter,
  showComposeModal,
  pinSource,
  closeAllModals,
} from './store.js'

onMounted(() => {
  initWebSocket()
  document.addEventListener('click', closeContextMenu)

  // Sync bust cache state with the native macOS menu (keeps checkmark accurate)
  window.electronAPI?.bustCacheSync(disableCache.value)
  watch(disableCache, val => window.electronAPI?.bustCacheSync(val))

  // Same dance for the macOS system proxy toggle so the Tools menu checkmark tracks state
  window.electronAPI?.macosProxySync?.(macosProxyActive.value)
  watch(macosProxyActive, val => window.electronAPI?.macosProxySync?.(val))

  // Sync proxy compat options with native menu checkmarks
  window.electronAPI?.proxyHttp2Sync?.(proxyHttp2.value)
  window.electronAPI?.proxyUpstreamCertSync?.(proxyUpstreamCert.value)
  window.electronAPI?.proxyHostFilterModeSync?.(proxyHostFilterMode.value)
  watch(proxyHttp2,         val  => window.electronAPI?.proxyHttp2Sync?.(val))
  watch(proxyUpstreamCert,  val  => window.electronAPI?.proxyUpstreamCertSync?.(val))
  watch(proxyHostFilterMode, mode => window.electronAPI?.proxyHostFilterModeSync?.(mode))

  // Sync toolbar visibility with native menu on startup (main process always starts fresh)
  window.electronAPI?.toolbarSyncToMain?.({ ...toolbarVisibility.value })
  // When native menu toggles a toolbar item, main pushes the new state here
  window.electronAPI?.onToolbarSet?.((vis) => {
    Object.assign(toolbarVisibility.value, vis)
  })

  // Native app menu bridge — Python calls window.__op.xxx() via evaluate_js
  window.__op = {
    toggleRecording:  () => toggleRecording(),
    clearTraffic:     () => { requests.value.length = 0; wsMessages.value = {}; selectedRequest.value = null },
    openComposeNew:   () => openComposeNew(),
    openVpnMode:      () => openVpnMode(),
    openBreakpoints:  () => { closeAllModals(); showBreakpointModal.value = true },
    openMapLocal:     () => { closeAllModals(); showMapModal.value = true },
    openMapRemote:    () => { closeAllModals(); showMapRemoteModal.value = true },
    openHighlight:    () => { closeAllModals(); showHighlightModal.value = true },
    openScripting:    () => { closeAllModals(); showScriptingModal.value = true },
    openCertSetup:    (type) => { deviceSetupType.value = type; closeAllModals(); showDeviceSetupModal.value = true },
    openMcpSetup:     () => { closeAllModals(); showMcpSetupModal.value = true },
    setThrottle:      (profile) => { throttleProfile.value = profile },
    bustCache:        () => { disableCache.value = !disableCache.value },
    toggleMacProxy:   () => toggleMacProxy(),
    toggleProxyHttp2:       () => toggleProxyHttp2(),
    toggleProxyUpstreamCert: () => toggleProxyUpstreamCert(),
    openIgnoreHosts:  () => { closeAllModals(); showIgnoreHostsModal.value = true },
    checkForUpdates:  () => checkForUpdates(),
    toggleToolbarVisibility: (tool) => { toolbarVisibility.value[tool] = !toolbarVisibility.value[tool] },
    showAbout:        () => { showAboutModal.value = true },
    resetPreferences: () => resetPreferences(),
    exportSettings:   () => exportSettings(),
    importSettings:   () => importSettings(),
    exportHostFilter: () => exportHostFilter(),
    importHostFilter: () => importHostFilter(),
    focusSearch:      () => document.dispatchEvent(new CustomEvent('openproxy:focus-search')),
    openShortcuts:    () => { showShortcutsModal.value = true },
    openThemes:       () => { closeAllModals(); showThemesModal.value = true },
    showOnboarding:   () => { closeAllModals(); showOnboardingModal.value = true },
    showWhatsNew:     () => { whatsNew.value = { entries: changelog.slice(0, WHATS_NEW_RECENT), from: '' } },
  }

  const handleGlobalKey = (e) => {
    const tag = document.activeElement?.tagName
    const isEditing = tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable
    const cmd   = e.metaKey || e.ctrlKey
    const shift = e.shiftKey
    if (e.ctrlKey && e.metaKey && !shift && e.code === 'KeyS') { e.preventDefault(); toggleSidebar() }
    else if (cmd && shift && e.code === 'KeyR') { e.preventDefault(); toggleRecording() }
    else if (cmd && !shift && e.code === 'KeyK') { e.preventDefault(); requests.value.length = 0; wsMessages.value = {}; selectedRequest.value = null }
    else if (cmd && !shift && e.code === 'KeyN' && !isEditing) { e.preventDefault(); openComposeNew() }
    else if (cmd && !shift && e.code === 'KeyF') { e.preventDefault(); document.dispatchEvent(new CustomEvent('openproxy:focus-search')) }
    else if (cmd && shift && e.code === 'KeyM') { e.preventDefault(); closeAllModals(); showMapModal.value = true }
    else if (cmd && shift && e.code === 'KeyE') { e.preventDefault(); closeAllModals(); showMapRemoteModal.value = true }
    else if (cmd && shift && e.code === 'KeyB') { e.preventDefault(); closeAllModals(); showBreakpointModal.value = true }
    else if (cmd && shift && e.code === 'KeyH') { e.preventDefault(); closeAllModals(); showHighlightModal.value = true }
    else if (cmd && shift && e.code === 'KeyS') { e.preventDefault(); closeAllModals(); showScriptingModal.value = true }
    else if (cmd && shift && e.code === 'KeyV') { e.preventDefault(); openVpnMode() }
    else if (cmd && shift && e.code === 'Slash') { e.preventDefault(); showShortcutsModal.value = true }
    else if (e.key === 'Escape') {
      // Close the topmost open modal first
      if      (whatsNew.value)              whatsNew.value              = null
      else if (showShortcutsModal.value)    showShortcutsModal.value    = false
      else if (showThemesModal.value)       showThemesModal.value       = false
      else if (showOnboardingModal.value)   onboardingModalRef.value ? onboardingModalRef.value.finish() : (showOnboardingModal.value = false)
      else if (showIgnoreHostsModal.value)  showIgnoreHostsModal.value  = false
      else if (showScriptingModal.value)    showScriptingModal.value    = false
      else if (showDeviceSetupModal.value)  showDeviceSetupModal.value  = false
      else if (showComposeModal.value)      showComposeModal.value      = false
      else if (showBreakpointModal.value)   showBreakpointModal.value   = false
      else if (showHighlightModal.value)    showHighlightModal.value    = false
      else if (showMapRemoteModal.value)    showMapRemoteModal.value    = false
      else if (showMapModal.value)          showMapModal.value          = false
    }
  }
  window.addEventListener('keydown', handleGlobalKey)
  onUnmounted(() => window.removeEventListener('keydown', handleGlobalKey))

  window.electronAPI?.onResetPreferences?.(() => resetPreferences())
})

onUnmounted(() => {
  document.removeEventListener('click', closeContextMenu)
})

const isLinux = window.electronAPI?.platform === 'linux'

const showUpdateModal = computed(() =>
  !!(updateInfo.value || updateProgress.value !== null || updateError.value || upToDate.value)
)

const showAboutModal  = ref(false)
const showShortcutsModal = ref(false)
const showThemesModal = ref(false)

// The onboarding flow was introduced in this app version. It should appear:
//  1. On a brand-new install (no local data at all), or
//  2. When updating from an older version that predates onboarding
//     (app data/settings exist, but the onboarding flag was never set).
// Once a user completes onboarding, `openproxyOnboardingDone` persists across
// updates and it must never be shown again automatically.
const ONBOARDING_INTRODUCED_VERSION = '1.0.5'

const hasOnboarded = !!localStorage.getItem('openproxyOnboardingDone')
const onboardedVersion = localStorage.getItem('openproxyOnboardingVersion')
// Any pre-existing openproxy_* setting means this isn't a fresh install.
const hasPriorInstallData = Object.keys(localStorage).some(k => k.startsWith('openproxy_') || k === 'openproxy-theme')

const needsOnboarding = !hasOnboarded && (
  !hasPriorInstallData || // fresh install
  !onboardedVersion || compareVersions(onboardedVersion, ONBOARDING_INTRODUCED_VERSION) < 0 // updated from a version without onboarding
)

const showOnboardingModal = ref(needsOnboarding)

// "What's New" after an update: the changelog entries between the version
// this install last ran and this one, shown once. A fresh install, or one
// getting the onboarding flow, has nothing to catch up on. An install from
// before this was tracked only knows it updated, not from where, so it gets
// this version's notes alone rather than the whole history.
const LAST_SEEN_KEY = 'openproxyLastSeenVersion'
const WHATS_NEW_RECENT = 5   // releases shown from Help › What's New…
const lastSeenVersion = localStorage.getItem(LAST_SEEN_KEY)
const whatsNew = ref(null)   // { entries, from } while the dialog is open

if (hasPriorInstallData && !needsOnboarding && lastSeenVersion !== appVersion) {
  const entries = lastSeenVersion
    ? (compareVersions(lastSeenVersion, appVersion) < 0 ? entriesBetween(lastSeenVersion, appVersion) : [])
    : changelog.filter(e => compareVersions(e.version, appVersion) === 0)
  if (entries.length) whatsNew.value = { entries, from: lastSeenVersion || '' }
}
localStorage.setItem(LAST_SEEN_KEY, appVersion)
const onboardingModalRef = ref(null)
// Whether there is pre-existing user data to prefill the onboarding steps with
// (vs. a truly blank/fresh install where defaults make more sense).
const onboardingPrefill = hasPriorInstallData

const contextMenuEl = ref(null)
watch(() => [contextMenu.value.x, contextMenu.value.y, contextMenu.value.show], ([,, visible]) => {
  if (!visible) return
  nextTick(() => {
    const el = contextMenuEl.value
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.bottom > window.innerHeight) {
      contextMenu.value.y = Math.max(0, contextMenu.value.y - rect.height)
    }
    if (rect.right > window.innerWidth) {
      contextMenu.value.x = Math.max(0, contextMenu.value.x - rect.width)
    }
  })
})

const openReleaseNotes = () => {
  if (updateInfo.value?.release_url) window.electronAPI?.openExternal(updateInfo.value.release_url)
}

const openGitHub = () => {
  window.electronAPI?.openExternal('https://github.com/TiagoParente32/open-proxy')
}

const openReleasesManually = () => {
  window.electronAPI?.openExternal('https://github.com/TiagoParente32/open-proxy/releases/latest')
}

const startUpdate = () => {
  if (updateInfo.value?.download_url) applyUpdate(updateInfo.value.download_url)
}

const dismissUpdate = () => {
  updateInfo.value    = null
  updateError.value   = null
  updateProgress.value = null
  upToDate.value      = false
}

const handleEditAndRepeatFromContext = () => {
  if (contextMenu.value.request) {
    openComposeModal(contextMenu.value.request);
  }
  closeContextMenu();
}

const handleRepeatFromContext = () => {
  repeatRequest();
  closeContextMenu();
}


const toggleStar = () => {
  if (contextMenu.value.request) {
    contextMenu.value.request.starred = !contextMenu.value.request.starred;
  }
  closeContextMenu();
}

const setRowColor = (colorClass) => {
  if (contextMenu.value.request) {
    contextMenu.value.request.color = colorClass;
    contextMenu.value.request.manualColor = colorClass !== null;
  }
  closeContextMenu()
}

const copyUrl = () => {
  if (contextMenu.value.request?.url) {
    navigator.clipboard.writeText(contextMenu.value.request.url)
  }
  closeContextMenu()
}

const copyCurl = () => {
  const req = contextMenu.value.request;
  if (req) {
    const method = req.method.toUpperCase();
    const url = req.url;
    const headers = req.req_headers || {};
    let body = req.req_body || '';
    const hasValidBody = body && !req.req_is_image && !body.startsWith('// [');
    let cmd = `curl -X ${method} "${url}"`;
    for (const [k, v] of Object.entries(headers)) {
      const safeVal = String(v).replace(/"/g, '\\"');
      cmd += ` \\\n  -H "${k}: ${safeVal}"`;
    }
    if (hasValidBody) {
      const safeBody = body.replace(/'/g, "'\\''");
      cmd += ` \\\n  -d '${safeBody}'`;
    }
    navigator.clipboard.writeText(cmd)
  }
  closeContextMenu()
}

const pinFromContextMenu = () => {
  if (contextMenu.value.request) {
    const host = formatUrl(contextMenu.value.request.url).host
    if (host) pinSource(host)
  }
  closeContextMenu()
}

const openMapRemoteModalFromContext = () => {
  closeContextMenu();
  if (contextMenu.value.request) {
    const req = contextMenu.value.request;
    
    // Strip query params and escape dots for a safe regex pattern
    let defaultPattern = req.url.split('?')[0].replace(/\./g, '\\.');

    const newRule = { 
      id: Date.now(), 
      active: true, 
      pattern: defaultPattern, 
      target: 'http://localhost:8080' // Default target for dev servers
    };
    
    mapRemoteRules.value.unshift(newRule);
    selectedMapRemoteId.value = newRule.id;
  } else if (mapRemoteRules.value.length > 0 && !selectedMapRemoteId.value) {
    selectedMapRemoteId.value = mapRemoteRules.value[0].id;
  }
  
  closeAllModals()
  showMapRemoteModal.value = true;
}

const openMapLocalModalFromContext = () => {
  closeContextMenu();
  if (contextMenu.value.request) {
    const req = contextMenu.value.request;
    const realStatus = req.status !== '...' ? Number(req.status) : 200;
    
    const realHeaders = req.res_headers && Object.keys(req.res_headers).length > 0 
      ? JSON.stringify(req.res_headers, null, 2) 
      : '{\n  "Content-Type": "application/json"\n}';
      
    let realBody = req.res_body || '';
    try { 
      if (realBody) realBody = JSON.stringify(JSON.parse(realBody), null, 2); 
    } catch (e) {}

    const newRule = { 
      id: Date.now(), 
      active: true, 
      // Keep the FULL URL so the Map Local grid can parse the parameters
      pattern: req.url, 
      method: req.method || 'ANY',
      status: realStatus, 
      headers: realHeaders, 
      body: realBody,
      req_headers_mod: req.req_headers || {}
    };
    
    mapLocalRules.value.unshift(newRule);
    selectedRuleId.value = newRule.id;
  } else if (mapLocalRules.value.length > 0 && !selectedRuleId.value) {
    selectedRuleId.value = mapLocalRules.value[0].id;
  }
  closeAllModals()
  showMapModal.value = true;
}

const openBreakpointModalFromContext = () => {
  closeContextMenu();
  if (contextMenu.value.request) {
    const req = contextMenu.value.request;
    
    let defaultPattern = decodeURIComponent(req.url.split('?')[0]);

    const newRule = { 
      id: Date.now(), 
      active: true, 
      pattern: defaultPattern, 
      is_request: true, 
      is_response: false 
    };
    
    breakpointRules.value.unshift(newRule);
    selectedBreakpointId.value = newRule.id;
  } else if (breakpointRules.value.length > 0 && !selectedBreakpointId.value) {
    selectedBreakpointId.value = breakpointRules.value[0].id;
  }
  
  closeAllModals()
  showBreakpointModal.value = true;
}
</script>

<template>
  <div class="app-wrapper">
    <TitleBar />

    <!-- Update Modal -->
    <!-- Backdrop clicks / close button dismiss, except while downloading. -->
    <DialogShell :open="showUpdateModal" title="Software Update" width="360px" centered
                 :persistent="updateProgress !== null" :closable="updateProgress === null"
                 @close="updateProgress === null && dismissUpdate()">
      <template #header>
        <!-- ── Available ── -->
        <template v-if="updateInfo && updateProgress === null && !updateError">
          <span class="dlg-icon lg"><CircleArrowUp :size="26" :stroke-width="2" /></span>
          <div class="dlg-titles">
            <h2 class="dlg-title">Update Available</h2>
            <p class="dlg-subtitle">A new version of OpenProxy is ready to install.</p>
          </div>
        </template>
        <!-- ── Downloading ── -->
        <template v-else-if="updateProgress !== null">
          <span class="dlg-icon lg"><CircleArrowDown :size="26" :stroke-width="2" /></span>
          <div class="dlg-titles">
            <h2 class="dlg-title">Downloading Update</h2>
            <p class="dlg-subtitle">Installing {{ updateInfo?.version }}…</p>
          </div>
        </template>
        <!-- ── Error ── -->
        <template v-else-if="updateError">
          <span class="dlg-icon lg danger"><TriangleAlert :size="26" :stroke-width="2" /></span>
          <div class="dlg-titles">
            <h2 class="dlg-title">Update Failed</h2>
          </div>
        </template>
        <!-- ── Up to date ── -->
        <template v-else-if="upToDate">
          <span class="dlg-icon lg success"><CircleCheck :size="26" :stroke-width="2" /></span>
          <div class="dlg-titles">
            <h2 class="dlg-title">You're up to date</h2>
            <p class="dlg-subtitle">v{{ appVersion }} is the latest version.</p>
          </div>
        </template>
      </template>

      <div v-if="updateInfo || updateProgress !== null || updateError" class="update-body">
        <template v-if="updateInfo && updateProgress === null && !updateError">
          <div class="update-version-row">
            <span class="badge update-version">{{ updateInfo.current }}</span>
            <ArrowRight :size="14" :stroke-width="2" class="update-arrow" />
            <span class="badge accent update-version">{{ updateInfo.version }}</span>
          </div>
          <button v-if="updateInfo.release_url" class="btn sm btn-plain update-link" @click="openReleaseNotes">
            View release notes<ExternalLink :size="12" :stroke-width="2" />
          </button>
        </template>

        <template v-else-if="updateProgress !== null">
          <div class="update-progress-track" role="progressbar" :aria-valuenow="updateProgress" aria-valuemin="0" aria-valuemax="100">
            <div class="update-progress-fill" :style="{ width: updateProgress + '%' }"></div>
          </div>
          <span class="update-progress-pct">{{ updateProgress }}%</span>
          <p class="update-hint">
            {{ isLinux
              ? 'The app will close — please relaunch it manually when done.'
              : 'The app will restart automatically when done.' }}
          </p>
        </template>

        <template v-else-if="updateError">
          <p class="update-error-msg">{{ updateError }}</p>
          <p class="update-hint">
            If this keeps happening, you can download and install the latest
            version manually from GitHub.
          </p>
        </template>
      </div>

      <template v-if="updateProgress === null" #footer>
        <div v-if="updateInfo && !updateError" class="update-actions">
          <button class="btn lg" @click="dismissUpdate">Skip</button>
          <button class="btn btn-primary lg" :disabled="!updateInfo.download_url" @click="startUpdate">
            {{ updateInfo.download_url ? 'Update Now' : 'Not available for this platform' }}
          </button>
        </div>
        <div v-else-if="updateError" class="update-actions">
          <button class="btn lg" @click="openReleasesManually">Download Manually</button>
          <button class="btn btn-primary lg" @click="dismissUpdate">Dismiss</button>
        </div>
        <div v-else-if="upToDate" class="update-actions">
          <button class="btn btn-primary lg" @click="dismissUpdate">OK</button>
        </div>
      </template>
    </DialogShell>

    <!-- About Modal -->
    <DialogShell :open="showAboutModal" title="About OpenProxy" width="320px" centered
                 @close="showAboutModal = false">
      <template #header>
        <img src="../../icon.png" class="update-app-icon" alt="" draggable="false" />
        <div class="dlg-titles update-about-titles">
          <h2 class="dlg-title">OpenProxy</h2>
          <span class="badge accent">Version {{ appVersion }}</span>
        </div>
      </template>
      <p class="update-about-desc">A powerful HTTP/HTTPS proxy tool for developers.</p>
      <template #footer>
        <div class="update-actions">
          <button class="btn" @click="openGitHub">View on GitHub<ExternalLink :size="12" :stroke-width="2" /></button>
        </div>
      </template>
    </DialogShell>

    <splitpanes class="default-theme custom-theme shell" style="flex: 1; overflow: hidden;">

      <pane v-if="sidebarVisible" min-size="14" max-size="35" size="20" class="sidebar-pane">
        <AppSidebar />
      </pane>

      <pane class="content-pane">
        <div class="content">
          <AppToolbar />
          <AgentActivityBanner />
          <splitpanes horizontal class="custom-theme" style="flex: 1; min-height: 0;">
            <pane min-size="20" size="48">
              <TrafficTable />
            </pane>
            <pane size="52">
              <InspectorPane />
            </pane>
          </splitpanes>
          <StatusBar />
        </div>
      </pane>

    </splitpanes>

 <div v-if="contextMenu.show" ref="contextMenuEl" class="context-menu glass-strong" :style="{ top: contextMenu.y + 'px', left: contextMenu.x + 'px' }">
      
      <div class="ctx-group-label">Request</div>
      <div class="context-menu-item" @click="handleRepeatFromContext"><RotateCw :size="14" :stroke-width="1.75" />Repeat</div>
      <div class="context-menu-item" @click="handleEditAndRepeatFromContext"><SquarePen :size="14" :stroke-width="1.75" />Edit &amp; Repeat</div>
      <div class="context-menu-item" @click="copyUrl"><Link :size="14" :stroke-width="1.75" />Copy URL</div>
      <div class="context-menu-item" @click="copyCurl"><Terminal :size="14" :stroke-width="1.75" />Copy cURL</div>

      <div class="context-menu-divider"></div>

      <div class="ctx-group-label">Mark</div>
      <div class="context-menu-item ctx-star-item" @click="toggleStar">
        <Star :size="14" :stroke-width="1.75" :fill="contextMenu.request?.starred ? 'currentColor' : 'none'" :class="{ 'ctx-starred': contextMenu.request?.starred }" />
        {{ contextMenu.request?.starred ? 'Unstar' : 'Star' }}
      </div>
      <div class="context-menu-colors">
        <div class="color-dot red"    @click="setRowColor('red')"    title="Red"></div>
        <div class="color-dot orange" @click="setRowColor('orange')" title="Orange"></div>
        <div class="color-dot yellow" @click="setRowColor('yellow')" title="Yellow"></div>
        <div class="color-dot green"  @click="setRowColor('green')"  title="Green"></div>
        <div class="color-dot blue"   @click="setRowColor('blue')"   title="Blue"></div>
        <div class="color-dot purple" @click="setRowColor('purple')" title="Purple"></div>
        <div class="color-dot clear"  @click="setRowColor(null)"     title="Clear"></div>
      </div>

      <div class="context-menu-divider"></div>

      <div class="ctx-group-label">Tools</div>
      <div class="context-menu-item" @click="pinFromContextMenu"><Pin :size="14" :stroke-width="1.75" />Add Domain to Favorites</div>
      <div class="context-menu-item" @click="openMapLocalModalFromContext"><FileSymlink :size="14" :stroke-width="1.75" />Map Local…</div>
      <div class="context-menu-item" @click="openMapRemoteModalFromContext"><ArrowLeftRight :size="14" :stroke-width="1.75" />Map Remote…</div>
      <div class="context-menu-item" @click="openBreakpointModalFromContext"><CircleDot :size="14" :stroke-width="1.75" />Add Breakpoint…</div>
    </div>

    <MapLocalModal />
    <MapRemoteModal />
    <McpSetupModal />
    <BreakpointHit />
    <BreakpointsModal />
    <ComposeModal />
    <HighlightModal />
    <OsProxyWarningModal />
    <CertTrustModal />
    <DeviceSetupModal />
    <ScriptingModal />
    <IgnoreHostsModal :show="showIgnoreHostsModal" @close="showIgnoreHostsModal = false" />
    <OnboardingModal v-if="showOnboardingModal" ref="onboardingModalRef" :app-version="appVersion" :prefill="onboardingPrefill" @done="showOnboardingModal = false" />
    <KeyboardShortcutsModal v-if="showShortcutsModal" @close="showShortcutsModal = false" />
    <ThemesModal v-if="showThemesModal" @close="showThemesModal = false" />
    <WhatsNewModal v-if="whatsNew" :entries="whatsNew.entries" :from="whatsNew.from" :current="appVersion"
                   @close="whatsNew = null" />
  </div>
</template>

<style>
:root { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
body { margin: 0; padding: 0; }
.app-wrapper { display: flex; flex-direction: column; height: 100vh; overflow: hidden; background: var(--bg-window); }

/* --- SPLITPANES THEME OVERRIDES --- */
.splitpanes.custom-theme .splitpanes__pane { background-color: var(--bg-main); }
/* Let the window background (native vibrancy on macOS) show around the floating sidebar */
.splitpanes.custom-theme .splitpanes__pane.sidebar-pane { background-color: transparent; }
.splitpanes.shell > .splitpanes__splitter { background-color: var(--bg-main) !important; }
.content-pane { min-width: 0; }
.content { display: flex; flex-direction: column; height: 100%; min-width: 0; background: var(--bg-main); }
.splitpanes.custom-theme .splitpanes__splitter { background-color: var(--border); transition: background-color 0.2s; }
.splitpanes.custom-theme .splitpanes__splitter:hover { background-color: var(--accent); }
/* Hairline dividers like native split views, with a wider invisible grab area */
.splitpanes.custom-theme .splitpanes__splitter { position: relative; }
.splitpanes.custom-theme.splitpanes--vertical > .splitpanes__splitter { width: 1px; border: none; }
.splitpanes.custom-theme.splitpanes--horizontal > .splitpanes__splitter { height: 1px; border: none; }
.splitpanes.custom-theme .splitpanes__splitter::before,
.splitpanes.custom-theme .splitpanes__splitter::after {
  content: ''; position: absolute; width: auto; height: auto; margin: 0;
  transform: none; background: transparent !important; z-index: 2;
}
.splitpanes.custom-theme .splitpanes__splitter::after { display: none; }
.splitpanes.custom-theme.splitpanes--vertical > .splitpanes__splitter::before { top: 0; bottom: 0; left: -3px; right: -3px; }
.splitpanes.custom-theme.splitpanes--horizontal > .splitpanes__splitter::before { left: 0; right: 0; top: -3px; bottom: -3px; }

/* --- SHARED UTILITIES --- */
.action-btn { background: transparent; border: 1px solid var(--border); color: var(--fg-muted); padding: 4px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; transition: all 0.2s; outline: none !important; }
.action-btn:focus { outline: none !important; box-shadow: none !important; }
.action-btn:hover { background: var(--surface-hover-strong); color: var(--fg-primary); }
.truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.text-muted { color: var(--fg-muted); }
.font-semibold { font-weight: 600; color: var(--fg-secondary); }
.text-green { color: var(--success) !important; }
.text-red { color: var(--error) !important; }
.global-empty { display: flex; justify-content: center; align-items: center; height: 100%; color: var(--fg-muted); font-size: 12px; }
.text-icon { font-size: 12px; color: var(--fg-muted); }

/* --- GLOBAL CONTEXT MENU --- */
.context-menu {
  position: fixed;
  border-radius: 12px;
  padding: 6px;
  z-index: 9999;
  min-width: 220px;
  max-height: calc(100vh - 16px);
  overflow-y: auto;
}
.ctx-group-label {
  padding: 4px 10px 2px;
  font-size: 11px;
  font-weight: 600;
  color: var(--fg-muted);
  user-select: none;
}
.context-menu-item {
  display: flex; align-items: center; gap: 9px;
  padding: 4px 10px;
  min-height: 24px;
  font-size: 13px;
  color: var(--fg-primary);
  cursor: default;
  border-radius: 6px;
  text-align: left;
}
.context-menu-item svg { color: var(--fg-muted); flex-shrink: 0; }
.context-menu-item:hover { background: var(--accent); color: #fff; }
.context-menu-item:hover svg { color: #fff; }
.ctx-starred { color: var(--warning) !important; }
.context-menu-divider { height: 1px; background: var(--border); margin: 5px 10px; }

.context-menu-colors {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  padding: 5px 10px 6px;
  gap: 7px;
}
.color-dot {
  width: 15px; height: 15px; border-radius: 50%; cursor: pointer;
  transition: transform 0.12s, box-shadow 0.12s;
  flex-shrink: 0;
}
.color-dot:hover { transform: scale(1.25); box-shadow: 0 0 0 2px rgba(255,255,255,0.25); }
.color-dot.red    { background: #ff3b30; }
.color-dot.orange { background: #ff9500; }
.color-dot.yellow { background: #ffcc00; }
.color-dot.green  { background: #34c759; }
.color-dot.blue   { background: #007aff; }
.color-dot.purple { background: #af52de; }
.color-dot.clear  { background: transparent; border: 1.5px dashed var(--fg-muted); position: relative; }
.color-dot.clear::after { content: ''; position: absolute; top: 50%; left: 50%; width: 130%; height: 1.5px; background: var(--fg-muted); transform: translate(-50%,-50%) rotate(45deg); }

/* --- CODEMIRROR GLOBAL FIXES --- */
.cm-editor { height: 100% !important; outline: none !important; text-align: left !important; }
.cm-scroller { align-items: flex-start !important; justify-content: flex-start !important; }
.cm-content { padding: 12px 0 !important; }

/* --- TEXT SELECTION FIXES --- */
.traffic-table, .inspector-content, .modal-editor, .cm-editor, .cm-content { -webkit-user-select: text !important; user-select: text !important; cursor: text; }
.toolbar, .sidebar, .action-btn, .panel-tabs, .sidebar-header, .splitpanes__splitter { -webkit-user-select: none !important; user-select: none !important; }

/* --- UPDATE & ABOUT SHEETS (DialogShell, centred) --- */
.update-body { display: flex; flex-direction: column; align-items: center; text-align: center; padding-top: 6px; }
.update-version-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.update-version { height: 22px; padding: 0 10px; border-radius: 11px; font-size: 12px; font-variant-numeric: tabular-nums; }
.update-arrow { color: var(--fg-muted); }
.update-link { color: var(--accent); }
.update-link:hover { color: var(--accent); background: var(--accent-muted); }
.update-progress-track {
  width: 100%; height: 6px; margin-top: 4px;
  border-radius: 3px; overflow: hidden;
  background: var(--glass-pressed);
  box-shadow: inset 0 0 0 0.5px var(--border-subtle);
}
.update-progress-fill {
  height: 100%; border-radius: 3px;
  background: var(--accent);
  transition: width 0.3s var(--ease);
}
.update-progress-pct { margin: 8px 0 6px; font-size: 11.5px; font-weight: 600; color: var(--fg-secondary); font-variant-numeric: tabular-nums; }
.update-hint { margin: 0; font-size: 11.5px; line-height: 1.5; color: var(--fg-muted); }
.update-error-msg {
  width: 100%; box-sizing: border-box; margin: 0 0 10px; padding: 8px 10px;
  border-radius: 10px; background: var(--error-muted);
  font-size: 12px; line-height: 1.5; color: var(--fg-primary); word-break: break-word;
}
.update-actions { display: flex; gap: 8px; width: 100%; }
.update-actions .btn { flex: 1; }
.update-app-icon { width: 88px; height: 88px; margin: -8px 0 -6px; user-select: none; -webkit-user-drag: none; }
.update-about-titles { align-items: center; gap: 6px; }
.update-about-desc { margin: 0; text-align: center; font-size: 12.5px; line-height: 1.55; color: var(--fg-muted); }


</style>