<script setup>
import {
    showDeviceSetupModal,
    deviceSetupType,
    proxyIP,
    proxyPort,
    adbDevices,
    adbDevicesLoading,
    adbDevicesError,
    avds,
    avdsLoading,
    avdsError,
    avdBootStatus,
    listAvds,
    bootAvd,
    setupProgress,
    revertProgress,
    listAdbDevices,
    setupAndroidDevice,
    revertAndroidDevice,
    certPushStatus,
    pushCertToDownloads,
    iosSimulators,
    iosSimulatorsLoading,
    iosSimulatorsError,
    iosSetupProgress,
    iosRevertProgress,
    iosBootStatus,
    listIosSimulators,
    bootIosSimulator,
    setupIosSimulator,
    revertIosSimulator,
    wgEnabled,
    wgPort,
    wgStatus,
    wgClientConf,
    wgError,
    toggleWgMode,
    requestWgConf,
    macosProxyActive,
    macosProxyLoading,
    toggleMacProxy,
    certServerPort,
    deviceWatch,
    setDeviceWatch,
    proxyHostFilterMode,
    proxyAllowHosts,
} from '../store.js'
import { ref, watch, computed, nextTick } from 'vue'
import QRCode from 'qrcode'
import DialogShell from './DialogShell.vue'
import {
    ShieldCheck, Smartphone, TabletSmartphone, MonitorSmartphone, Globe,
    RefreshCw, Download, RotateCcw, Power, CircleAlert, TriangleAlert, Info,
    CircleCheck, CircleX, LoaderCircle, ChevronsRight, Copy, Check, ChevronLeft,
    ListOrdered, CodeXml, Lock, Wifi, Terminal, Compass, ChevronDown,
} from '@lucide/vue'

const selectedSerial = ref(null)
const selectedUdid   = ref(null)
// Device chosen for the "push cert to Downloads" manual-tab action (defaults to the first detected emulator)
const pushTargetSerial = ref(null)
const activeTab  = ref('devices')
const activePane = ref('pick')
const copiedKey  = ref(null)

// ── VPN / WireGuard local state ───────────────────────────────────────────────
const qrCanvas   = ref(null)
const localPort  = ref(51820)
const wgCopied   = ref(false)

// The QR codes point at the backend's own certificate listener (server/cert_server.py).
// It's a real server on the LAN, so it loads before the phone's proxy is set and in VPN
// Mode, where the tunnel doesn't carry traffic for this machine's own IP. Plain http on a
// private IP is also exempt from Chrome/Safari's HTTPS-First upgrade, unlike http://mitm.it.
// Until the listener reports its port, fall back to the onboarding page behind the proxy.
const certUrl = computed(() => certServerPort.value
  ? `http://${proxyIP.value}:${certServerPort.value}/openproxy-ca.crt`
  : `http://${proxyIP.value}/`)
const certQrCanvas = ref(null)

const wgStatusLabel = computed(() => ({
  disabled: { text: 'Off',       cls: 'pill-off'      },
  starting: { text: 'Starting…', cls: 'pill-starting' },
  ready:    { text: 'Active',    cls: 'pill-ready'    },
  error:    { text: 'Error',     cls: 'pill-error'    },
}[wgStatus.value] || { text: wgStatus.value, cls: '' }))

const isVpnVisible = computed(() =>
  showDeviceSetupModal.value && (
    deviceSetupType.value === 'vpn_mode' ||
    ((deviceSetupType.value === 'android_device' || deviceSetupType.value === 'ios_device') && activeTab.value === 'vpn')
  )
)

const onWgToggle = () => toggleWgMode(!wgEnabled.value, localPort.value)

const copyWgConf = async () => {
  if (!wgClientConf.value) return
  try {
    await navigator.clipboard.writeText(wgClientConf.value)
    wgCopied.value = true
    setTimeout(() => { wgCopied.value = false }, 2000)
  } catch {}
}

watch(isVpnVisible, (visible) => {
  if (visible && wgEnabled.value) requestWgConf()
})

watch([isVpnVisible, wgPort], ([visible]) => {
  if (visible) localPort.value = wgPort.value
})
// ─────────────────────────────────────────────────────────────────────────────

// ── Guided setup (physical devices + VPN Mode) ──────────────────────────────
// Each step holds its own instructions and ticks itself off from what the phone
// actually does: the backend reports devices that fetch the cert, reach the proxy,
// and complete or refuse HTTPS. In VPN Mode one phone shows up under two IPs (LAN
// for the download, tunnel for traffic), so progress combines devices.
const isPhysicalDevice = computed(() =>
  deviceSetupType.value === 'android_device' || deviceSetupType.value === 'ios_device'
)
const showGuide = computed(() =>
  deviceSetupType.value === 'vpn_mode' ||
  (isPhysicalDevice.value && (activeTab.value === 'vpn' || activeTab.value === 'manual'))
)
watch(() => showDeviceSetupModal.value && (isPhysicalDevice.value || deviceSetupType.value === 'vpn_mode'),
      (on) => setDeviceWatch(on))

// Which install instructions to show; the toolbar's VPN Mode entry doesn't know the phone.
const platform = computed(() =>
  deviceSetupType.value === 'android_device' ? 'android' : deviceSetupType.value === 'ios_device' ? 'ios' : 'any'
)
// The OS of this computer, for the firewall note under the certificate QR code.
const hostOS = window.electronAPI?.platform === 'win32' ? 'windows' : window.electronAPI?.platform === 'darwin' ? 'mac' : 'other'
// With an allow list, mitmproxy passes every other host through untouched, so
// only those hosts can show HTTPS working.
const allowOnly = computed(() => proxyHostFilterMode.value === 'allow' && proxyAllowHosts.value.length > 0)

const guideSteps = computed(() => {
  const ds = deviceWatch.value
  const cert = ds.find(d => d.cert_downloaded)
  const conn = ds.filter(d => d.connected).sort((a, b) => b.last_seen - a.last_seen)[0]
  const ok = ds.some(d => d.tls_ok)
  const bad = ds.find(d => d.tls_untrusted)
  const name = d => d.hostname || d.ip

  const connected = (title, pendingSub) => ({
    key: 'connect', title,
    state: conn ? 'done' : 'pending',
    sub: conn ? `Connected via ${conn.via === 'vpn' ? 'VPN Mode' : 'the Wi-Fi proxy'} from ${name(conn)}` : pendingSub,
  })
  const certStep = {
    // Decrypted HTTPS means the cert is already on the phone, whenever it got there.
    key: 'cert', title: 'Download the certificate',
    state: cert || ok ? 'done' : 'pending',
    sub: cert ? `Downloaded by ${name(cert)}` : ok ? 'Already installed on the phone' : 'Scan a QR code with the phone',
  }
  const trustStep = {
    key: 'trust', title: 'Install & trust the certificate',
    state: bad ? 'warn' : ok ? 'done' : 'pending',
    sub: bad ? `${bad.untrusted_host || 'The phone'} rejected the certificate`
      : ok ? 'HTTPS from the phone is being decrypted'
      : 'Confirmed once HTTPS from the phone is decrypted',
    // A rejection while other HTTPS works points at the app, not the phone.
    appProblem: !!bad && ok,
    host: bad?.untrusted_host,
  }
  return activeTab.value === 'manual'
    ? [certStep, connected('Set the Wi-Fi proxy', 'Point the phone at this proxy'), trustStep]
    : [connected('Connect with WireGuard', 'Scan the tunnel QR code in the WireGuard app'), certStep, trustStep]
})
const currentStep = computed(() => guideSteps.value.find(s => s.state !== 'done')?.key ?? null)
const allDone = computed(() => currentStep.value === null)
const doneDevice = computed(() => {
  const d = deviceWatch.value.find(d => d.tls_ok)
  return d ? (d.hostname || d.ip) : 'the phone'
})

// The current step is open unless the user opened another (or closed it).
// Progress resets that choice, so the guide moves on by itself.
const pickedStep = ref(null)
const expandedStep = computed(() => pickedStep.value === null ? currentStep.value : pickedStep.value)
watch([currentStep, activeTab], () => { pickedStep.value = null })
const toggleStep = (key) => { pickedStep.value = expandedStep.value === key ? '' : key }

// The QR canvases sit inside the guide's v-for, where Vue collects a template ref
// into an array; at most one of each is rendered (only the open step has a body).
const firstEl = (r) => Array.isArray(r.value) ? r.value[0] : r.value

// Only one cert QR is on screen at a time: the guide's cert step.
watch([showGuide, expandedStep, certUrl], async () => {
  await nextTick()
  const canvas = firstEl(certQrCanvas)
  if (!canvas) return
  try {
    await QRCode.toCanvas(canvas, certUrl.value, {
      width: 140,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
  } catch (e) { console.error('[cert QR] failed:', e) }
})

// Rendered inside the guide's Connect step, so it also redraws when that step opens.
watch([isVpnVisible, wgClientConf, () => wgStatus.value, () => expandedStep.value], async () => {
  if (!isVpnVisible.value || wgStatus.value !== 'ready' || !wgClientConf.value) return
  await nextTick()
  const canvas = firstEl(qrCanvas)
  if (canvas) {
    try {
      await QRCode.toCanvas(canvas, wgClientConf.value, {
        width: 200,
        color: { dark: '#000000', light: '#ffffff' },
        errorCorrectionLevel: 'M',
      })
    } catch (e) { console.error('[WG] QR failed:', e) }
  }
})


// ── Raw code strings ──────────────────────────────────────────────────────────
const networkSecurityConfig = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <debug-overrides>
        <trust-anchors>
            <!-- Trust user-added CAs (like mitmproxy) in debug builds -->
            <certificates src="user" />
            <certificates src="system" />
        </trust-anchors>
    </debug-overrides>

    <base-config cleartextTrafficPermitted="true">
        <trust-anchors>
            <certificates src="system" />
            <certificates src="user" />
        </trust-anchors>
    </base-config>
</network-security-config>`

const androidManifest = `<manifest ...>
    <application
        android:networkSecurityConfig="@xml/network_security_config"
        android:usesCleartextTraffic="true"
        ... >

        <!-- Rest of your application config -->

    </application>
</manifest>`

// ── XML syntax highlighter (no deps) ─────────────────────────────────────────
// Single-pass tokenizer: chained regex replaces would re-match the
// class="…" attributes of spans inserted by earlier passes.
function highlightXml(code) {
    const esc  = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const span = (cls, t) => `<span class="xt-${cls}">${esc(t)}</span>`
    const re = /<!--[\s\S]*?-->|<\?xml|<\/?[A-Za-z_][\w:.-]*|[A-Za-z_:][\w:.-]*(?==)|"[^"]*"|\/?>|\?>/g
    let out = '', last = 0, m
    while ((m = re.exec(code))) {
        out += esc(code.slice(last, m.index))
        const t = m[0]
        if (t.startsWith('<!--'))      out += span('comment', t)
        else if (t === '<?xml')        out += span('decl', t)
        else if (t[0] === '<') {
            const pre = t[1] === '/' ? '</' : '<'
            out += span('punct', pre) + span('tag', t.slice(pre.length))
        }
        else if (t[0] === '"')         out += span('attrval', t)
        else if (/^[/?]?>$/.test(t))   out += span('punct', t)
        else                           out += span('attr', t)
        last = re.lastIndex
    }
    return out + esc(code.slice(last))
}

const nscHighlighted      = computed(() => highlightXml(networkSecurityConfig))
const manifestHighlighted = computed(() => highlightXml(androidManifest))

// ── Clipboard ─────────────────────────────────────────────────────────────────
const copyToClipboard = (text, key) => {
    navigator.clipboard.writeText(text).then(() => {
        copiedKey.value = key
        setTimeout(() => { copiedKey.value = null }, 2000)
    })
}

const copiedInfo = ref(null)
const copyInfo = (value, key) => {
    navigator.clipboard.writeText(String(value)).then(() => {
        copiedInfo.value = key
        setTimeout(() => { copiedInfo.value = null }, 1500)
    })
}

// ── Modal lifecycle ───────────────────────────────────────────────────────────
// Re-initialise modal state whenever it opens or the device type changes while open
const initModal = ([open]) => {
    if (!open) return
    selectedSerial.value = null
    selectedUdid.value   = null
    activePane.value = 'pick'
    localPort.value  = wgPort.value
    if (deviceSetupType.value === 'vpn_mode') {
        activeTab.value = 'vpn'
    } else if (deviceSetupType.value === 'android_device' || deviceSetupType.value === 'ios_device') {
        activeTab.value = 'vpn'
    } else if (deviceSetupType.value === 'browser') {
        activeTab.value = 'chrome'
    } else {
        activeTab.value = 'devices'
        if (deviceSetupType.value === 'android_emulator') { listAdbDevices(); listAvds() }
        if (deviceSetupType.value === 'ios_simulator')    listIosSimulators()
    }
}
watch([showDeviceSetupModal, deviceSetupType], initModal)

// ── Android device actions ────────────────────────────────────────────────────
const selectAndSetup = (device) => {
    selectedSerial.value = device.serial
    activePane.value = 'progress'
    setupProgress.value.show  = true
    setupProgress.value.error = null
    setupProgress.value.steps.forEach(s => s.status = 'pending')
    setupAndroidDevice(device.serial, device.type)
}

const selectAndRevert = (device) => {
    selectedSerial.value = device.serial
    activePane.value = 'revert'
    revertProgress.value.show  = true
    revertProgress.value.error = null
    revertProgress.value.steps.forEach(s => s.status = 'pending')
    revertAndroidDevice(device.serial)
}

const selectedDeviceModel = () => {
    const d = adbDevices.value.find(d => d.serial === selectedSerial.value)
    return d ? d.model : selectedSerial.value
}

// ── iOS Simulator actions ─────────────────────────────────────────────────────
const selectAndSetupIos = (sim) => {
    selectedUdid.value = sim.udid
    activePane.value = 'progress'
    iosSetupProgress.value.show  = true
    iosSetupProgress.value.error = null
    iosSetupProgress.value.steps.forEach(s => s.status = 'pending')
    setupIosSimulator(sim.udid)
}

const selectAndRevertIos = (sim) => {
    selectedUdid.value = sim.udid
    activePane.value = 'revert'
    iosRevertProgress.value.show  = true
    iosRevertProgress.value.error = null
    iosRevertProgress.value.steps.forEach(s => s.status = 'pending')
    revertIosSimulator(sim.udid)
}

const selectedSimulatorName = () => {
    const s = iosSimulators.value.find(s => s.udid === selectedUdid.value)
    return s ? s.name : selectedUdid.value
}

// ── Filtered device lists ─────────────────────────────────────────────────────
// Only show emulators in the android_emulator picker
const filteredAdbDevices = computed(() =>
    deviceSetupType.value === 'android_emulator'
        ? adbDevices.value.filter(d => d.type === 'emulator')
        : adbDevices.value
)

// AVDs that aren't currently running — offered with a "Boot" action, like Android Studio's Device Manager
const offlineAvds = computed(() => avds.value.filter(a => !a.running_serial))

// Keep the manual-tab "push to Downloads" target pointed at a valid, connected device
watch(filteredAdbDevices, (devices) => {
    if (!devices.some(d => d.serial === pushTargetSerial.value)) {
        pushTargetSerial.value = devices[0]?.serial || null
    }
}, { immediate: true })

// Only booted simulators can have the cert installed
const bootedSimulators = computed(() => iosSimulators.value.filter(s => s.state === 'Booted'))

// ── Install All — Android emulators ──────────────────────────────────────────
const installAllQueue    = ref([])
const installAllIdx      = ref(0)
const installAllActive   = computed(() => installAllQueue.value.length > 0)

const _kickAndroidNext = () => {
    const device = installAllQueue.value[installAllIdx.value]
    if (!device) return
    selectedSerial.value = device.serial
    activePane.value     = 'progress'
    setupAndroidDevice(device.serial, device.type)
}

const startInstallAll = () => {
    const devices = filteredAdbDevices.value
    if (devices.length === 0) return
    installAllQueue.value = [...devices]
    installAllIdx.value   = 0
    _kickAndroidNext()
}

watch(() => setupProgress.value.steps.map(s => s.status).join(), () => {
    if (!installAllActive.value) return
    const steps = setupProgress.value.steps
    const done  = steps.every(s => s.status === 'success' || s.status === 'skip')
    const err   = steps.some(s => s.status === 'error')
    if (done || err) {
        const next = installAllIdx.value + 1
        if (next < installAllQueue.value.length) {
            setTimeout(() => { installAllIdx.value = next; _kickAndroidNext() }, 1200)
        } else {
            setTimeout(() => { installAllQueue.value = [] }, 2000)
        }
    }
})

// ── Install All — iOS Simulators ──────────────────────────────────────────────
const iosInstallAllQueue  = ref([])
const iosInstallAllIdx    = ref(0)
const iosInstallAllActive = computed(() => iosInstallAllQueue.value.length > 0)

const _kickIosNext = () => {
    const sim = iosInstallAllQueue.value[iosInstallAllIdx.value]
    if (!sim) return
    selectedUdid.value = sim.udid
    activePane.value   = 'progress'
    setupIosSimulator(sim.udid)
}

const startIosInstallAll = () => {
    const sims = bootedSimulators.value
    if (sims.length === 0) return
    iosInstallAllQueue.value = [...sims]
    iosInstallAllIdx.value   = 0
    _kickIosNext()
}

watch(() => iosSetupProgress.value.steps.map(s => s.status).join(), () => {
    if (!iosInstallAllActive.value) return
    const steps = iosSetupProgress.value.steps
    const done  = steps.every(s => s.status === 'success' || s.status === 'skip')
    const err   = steps.some(s => s.status === 'error')
    if (done || err) {
        const next = iosInstallAllIdx.value + 1
        if (next < iosInstallAllQueue.value.length) {
            setTimeout(() => { iosInstallAllIdx.value = next; _kickIosNext() }, 1200)
        } else {
            setTimeout(() => { iosInstallAllQueue.value = [] }, 2000)
        }
    }
})

watch(activePane, (pane) => {
    if (pane === 'pick') {
        installAllQueue.value    = []
        iosInstallAllQueue.value = []
    }
})

// ── Shared helpers ────────────────────────────────────────────────────────────
const currentSetupProgress = computed(() =>
    deviceSetupType.value === 'ios_simulator' ? iosSetupProgress.value : setupProgress.value
)
const currentRevertProgress = computed(() =>
    deviceSetupType.value === 'ios_simulator' ? iosRevertProgress.value : revertProgress.value
)
const currentProgressLabel = computed(() => {
    if (deviceSetupType.value === 'ios_simulator') {
        const name  = selectedSimulatorName()
        const short = selectedUdid.value ? selectedUdid.value.slice(0, 8) + '…' : ''
        const queue = iosInstallAllActive.value
            ? ` · ${iosInstallAllIdx.value + 1} / ${iosInstallAllQueue.value.length}`
            : ''
        return `${name} · ${short}${queue}`
    }
    const queue = installAllActive.value
        ? ` · ${installAllIdx.value + 1} / ${installAllQueue.value.length}`
        : ''
    return `${selectedDeviceModel()} · ${selectedSerial.value}${queue}`
})

const allStepsDone = (steps) => steps.every(s => s.status === 'success' || s.status === 'skip')
const hasError     = (steps) => steps.some(s => s.status === 'error')

const modalTitle = () => {
    if (deviceSetupType.value === 'android_emulator') return 'Android Setup'
    if (deviceSetupType.value === 'android_device')   return 'Android Device Setup'
    if (deviceSetupType.value === 'ios_simulator')    return 'iOS Simulator Setup'
    if (deviceSetupType.value === 'ios_device')       return 'iOS Physical Device Setup'
    if (deviceSetupType.value === 'vpn_mode')         return 'VPN Mode'
    if (deviceSetupType.value === 'browser')          return 'Browser Setup'
    return 'Device Setup'
}

// ── Presentation helpers (header icon / subtitle, status tones) ──────────────
const headerIcon = computed(() => ({
    android_emulator: MonitorSmartphone,
    android_device:   Smartphone,
    ios_simulator:    TabletSmartphone,
    ios_device:       Smartphone,
    vpn_mode:         ShieldCheck,
    browser:          Globe,
}[deviceSetupType.value] || ShieldCheck))

const headerIconTone = computed(() => deviceSetupType.value === 'vpn_mode' ? 'success' : '')

const headerSubtitle = computed(() => ({
    android_emulator: 'Install the CA certificate and configure the proxy on an emulator',
    android_device:   'Route a physical Android phone through OpenProxy',
    ios_simulator:    'Trust the CA certificate in a booted iOS Simulator',
    ios_device:       'Route an iPhone or iPad through OpenProxy',
    vpn_mode:         'Capture all device traffic over a WireGuard tunnel',
    browser:          'Point a desktop browser or CLI tool at OpenProxy',
}[deviceSetupType.value] || 'Install the CA certificate on a device'))

const wgBadgeTone = computed(() => ({
    ready: 'success', starting: 'accent', error: 'danger',
}[wgStatus.value] || ''))

const stepBadge = (status) => ({
    loading: { text: 'Running', tone: 'accent'  },
    success: { text: 'Done',    tone: 'success' },
    error:   { text: 'Failed',  tone: 'danger'  },
    skip:    { text: 'Skipped', tone: ''        },
}[status] || { text: 'Pending', tone: '' })

const showBack = computed(() =>
    (activePane.value === 'progress' || activePane.value === 'revert') &&
    (deviceSetupType.value === 'android_emulator' || deviceSetupType.value === 'ios_simulator') &&
    activeTab.value === 'devices'
)

// Primary "Install All" action lives in the footer while picking devices
const footerInstallAll = computed(() => {
    if (activeTab.value !== 'devices' || activePane.value !== 'pick') return null
    if (deviceSetupType.value === 'android_emulator' && filteredAdbDevices.value.length > 1)
        return { count: filteredAdbDevices.value.length, run: startInstallAll }
    if (deviceSetupType.value === 'ios_simulator' && bootedSimulators.value.length > 1)
        return { count: bootedSimulators.value.length, run: startIosInstallAll }
    return null
})
</script>

<template>
  <DialogShell :open="showDeviceSetupModal" @close="showDeviceSetupModal = false"
               :title="modalTitle()" :subtitle="headerSubtitle"
               :icon="headerIcon" :icon-tone="headerIconTone"
               width="660px" height="680px" flush>

    <template v-if="deviceSetupType === 'vpn_mode'" #header-actions>
      <span class="badge" :class="wgBadgeTone">
        <LoaderCircle v-if="wgStatus === 'starting'" :size="10" :stroke-width="2.5" class="spinning" />
        {{ wgStatusLabel.text }}
      </span>
    </template>

    <div class="ds-layout">

      <!-- ── Segmented tabs ──────────────────────────────────────────── -->
      <div v-if="deviceSetupType === 'android_emulator' || deviceSetupType === 'ios_simulator'" class="ds-tabs">
        <div class="seg">
          <button class="seg-item" :class="{ active: activeTab === 'devices' }" @click="activeTab = 'devices'">
            <Smartphone :size="13" /> Devices
          </button>
          <button class="seg-item" :class="{ active: activeTab === 'manual' }"
                  @click="activeTab = 'manual'; if (deviceSetupType === 'android_emulator') listAdbDevices()">
            <ListOrdered :size="13" /> Manual
          </button>
          <button v-if="deviceSetupType === 'android_emulator'" class="seg-item" :class="{ active: activeTab === 'config' }"
                  @click="activeTab = 'config'">
            <CodeXml :size="13" /> App Config
          </button>
        </div>
      </div>

      <div v-if="deviceSetupType === 'android_device' || deviceSetupType === 'ios_device'" class="ds-tabs">
        <div class="seg">
          <button class="seg-item" :class="{ active: activeTab === 'vpn' }" @click="activeTab = 'vpn'">
            <Lock :size="13" /> VPN Mode
            <span v-if="wgEnabled && wgStatus === 'ready'" class="ds-live-dot" />
          </button>
          <button class="seg-item" :class="{ active: activeTab === 'manual' }" @click="activeTab = 'manual'">
            <Wifi :size="13" /> Manual Proxy
          </button>
        </div>
      </div>

      <div v-if="deviceSetupType === 'browser'" class="ds-tabs">
        <div class="seg">
          <button class="seg-item" :class="{ active: activeTab === 'chrome' }" @click="activeTab = 'chrome'"><Globe :size="13" /> Chrome</button>
          <button class="seg-item" :class="{ active: activeTab === 'firefox' }" @click="activeTab = 'firefox'"><Globe :size="13" /> Firefox</button>
          <button class="seg-item" :class="{ active: activeTab === 'safari' }" @click="activeTab = 'safari'"><Compass :size="13" /> Safari</button>
          <button class="seg-item" :class="{ active: activeTab === 'curl' }" @click="activeTab = 'curl'"><Terminal :size="13" /> curl / CLI</button>
        </div>
      </div>

      <div class="ds-scroll">

        <!-- ══════════════════════════════════════════════
             DEVICES TAB  (emulator / simulator)
        ══════════════════════════════════════════════ -->
        <template v-if="(deviceSetupType === 'android_emulator' || deviceSetupType === 'ios_simulator') && activeTab === 'devices'">

          <!-- Android emulator picker -->
          <template v-if="activePane === 'pick' && deviceSetupType === 'android_emulator'">
            <section class="form-section">
              <div class="ds-section-head">
                <h3 class="form-section-title">Emulators</h3>
                <button class="btn sm btn-plain" :disabled="adbDevicesLoading || avdsLoading"
                        @click="listAdbDevices(); listAvds()" title="Refresh devices">
                  <RefreshCw :size="12" :stroke-width="2.2" :class="{ spinning: adbDevicesLoading || avdsLoading }" />
                  {{ adbDevicesLoading || avdsLoading ? 'Scanning…' : 'Refresh' }}
                </button>
              </div>

              <div v-if="adbDevicesError" class="notice danger ds-gap">
                <CircleAlert :size="14" />
                <span>{{ adbDevicesError }}</span>
              </div>

              <div v-if="adbDevicesLoading && adbDevices.length === 0" class="form-group">
                <div class="form-row ds-device" v-for="n in 2" :key="n">
                  <div class="sk" style="width:32px;height:32px;border-radius:8px" />
                  <div class="ds-device-text" style="gap:6px">
                    <div class="sk" style="width:140px;height:11px" />
                    <div class="sk" style="width:90px;height:9px" />
                  </div>
                </div>
              </div>

              <div v-else-if="!adbDevicesLoading && filteredAdbDevices.length === 0 && offlineAvds.length === 0 && !adbDevicesError"
                   class="form-group">
                <div class="dlg-empty">
                  <MonitorSmartphone :size="30" :stroke-width="1.5" />
                  <span class="dlg-empty-title">No emulators detected</span>
                  <span class="dlg-empty-sub">Start your emulator, then click Refresh. Requires <code class="ic">adb</code> and <code class="ic">openssl</code> in PATH.</span>
                </div>
              </div>

              <div v-else class="form-group">
                <div v-for="device in filteredAdbDevices" :key="device.serial" class="form-row ds-device">
                  <span class="ds-thumb">
                    <MonitorSmartphone v-if="device.type === 'emulator'" :size="17" />
                    <Smartphone v-else :size="17" />
                  </span>
                  <div class="ds-device-text">
                    <span class="ds-device-name">{{ device.model }}</span>
                    <span class="ds-device-sub">{{ device.serial }}</span>
                  </div>
                  <span class="badge" :class="device.type === 'emulator' ? 'accent' : 'success'">
                    {{ device.type === 'emulator' ? 'Emulator' : 'Device' }}
                  </span>
                  <div class="ds-actions">
                    <button class="btn sm btn-tinted" @click="selectAndSetup(device)">
                      <Download :size="12" :stroke-width="2.2" /> Install
                    </button>
                    <button class="btn sm btn-plain danger" @click="selectAndRevert(device)" title="Remove certificate and proxy">
                      <RotateCcw :size="12" :stroke-width="2.2" /> Revert
                    </button>
                  </div>
                </div>

                <!-- Offline AVDs (configured but not running) — boot them like Android Studio's Device Manager -->
                <div v-for="avd in offlineAvds" :key="avd.name" class="form-row ds-device">
                  <span class="ds-thumb dim"><MonitorSmartphone :size="17" /></span>
                  <div class="ds-device-text">
                    <span class="ds-device-name">{{ avd.name.replace(/_/g, ' ') }}</span>
                    <span v-if="avdBootStatus[avd.name]?.state === 'error'" class="ds-device-sub err">{{ avdBootStatus[avd.name]?.error || 'Boot failed' }}</span>
                  </div>
                  <span class="badge" :class="{ accent: avdBootStatus[avd.name]?.state === 'booting' || avdBootStatus[avd.name]?.state === 'launching' }">
                    {{ avdBootStatus[avd.name]?.state === 'booting' ? 'Booting' : avdBootStatus[avd.name]?.state === 'launching' ? 'Launching' : 'Offline' }}
                  </span>
                  <div class="ds-actions">
                    <button class="btn sm" :class="{ 'btn-plain danger': avdBootStatus[avd.name]?.state === 'error' }"
                            :disabled="avdBootStatus[avd.name]?.state === 'launching' || avdBootStatus[avd.name]?.state === 'booting'"
                            :title="avdBootStatus[avd.name]?.error || ''"
                            @click="bootAvd(avd.name)">
                      <LoaderCircle v-if="avdBootStatus[avd.name]?.state === 'launching' || avdBootStatus[avd.name]?.state === 'booting'" :size="12" class="spinning" />
                      <Power v-else :size="12" :stroke-width="2.2" />
                      {{ avdBootStatus[avd.name]?.state === 'launching' ? 'Launching…' : avdBootStatus[avd.name]?.state === 'booting' ? 'Booting…' : 'Boot' }}
                    </button>
                  </div>
                </div>
              </div>
              <p class="form-hint">Select a connected emulator to install the certificate and configure the proxy.</p>
            </section>

            <div class="notice warning ds-gap-top">
              <TriangleAlert :size="14" />
              <span>Emulators must be <strong>Google APIs</strong> builds — Google Play builds block root access.</span>
            </div>
          </template>

          <!-- iOS Simulator picker -->
          <template v-if="activePane === 'pick' && deviceSetupType === 'ios_simulator'">
            <div class="notice ds-gap" :class="macosProxyActive ? 'success' : 'warning'">
              <CircleCheck v-if="macosProxyActive" :size="14" />
              <TriangleAlert v-else :size="14" />
              <span class="ds-notice-text">
                <template v-if="macosProxyActive">macOS system proxy is on — simulator traffic is routed through OpenProxy.</template>
                <template v-else>macOS system proxy is off. iOS Simulators share the Mac's network, so traffic won't be intercepted until you enable it.</template>
              </span>
              <button v-if="!macosProxyActive" class="btn sm" :disabled="macosProxyLoading" @click="toggleMacProxy()">
                {{ macosProxyLoading ? 'Enabling…' : 'Enable' }}
              </button>
            </div>

            <section class="form-section">
              <div class="ds-section-head">
                <h3 class="form-section-title">Simulators</h3>
                <button class="btn sm btn-plain" :disabled="iosSimulatorsLoading" @click="listIosSimulators()" title="Refresh simulators">
                  <RefreshCw :size="12" :stroke-width="2.2" :class="{ spinning: iosSimulatorsLoading }" />
                  {{ iosSimulatorsLoading ? 'Scanning…' : 'Refresh' }}
                </button>
              </div>

              <div v-if="iosSimulatorsError" class="notice danger ds-gap">
                <CircleAlert :size="14" />
                <span>{{ iosSimulatorsError }}</span>
              </div>

              <div v-if="iosSimulatorsLoading && iosSimulators.length === 0" class="form-group">
                <div class="form-row ds-device" v-for="n in 2" :key="n">
                  <div class="sk" style="width:32px;height:32px;border-radius:8px" />
                  <div class="ds-device-text" style="gap:6px">
                    <div class="sk" style="width:140px;height:11px" />
                    <div class="sk" style="width:90px;height:9px" />
                  </div>
                </div>
              </div>

              <div v-else-if="!iosSimulatorsLoading && iosSimulators.length === 0 && !iosSimulatorsError" class="form-group">
                <div class="dlg-empty">
                  <TabletSmartphone :size="30" :stroke-width="1.5" />
                  <span class="dlg-empty-title">No iOS Simulators found</span>
                  <span class="dlg-empty-sub">Open Xcode → Window → Devices and Simulators to create one.</span>
                </div>
              </div>

              <div v-else class="form-group">
                <div v-for="sim in iosSimulators" :key="sim.udid" class="form-row ds-device">
                  <span class="ds-thumb" :class="{ dim: sim.state !== 'Booted' }"><Smartphone :size="17" /></span>
                  <div class="ds-device-text">
                    <span class="ds-device-name">{{ sim.name }}</span>
                    <span class="ds-device-sub">{{ sim.runtime }}</span>
                  </div>
                  <span class="badge" :class="{ success: sim.state === 'Booted' }">{{ sim.state }}</span>
                  <div class="ds-actions">
                    <button v-if="sim.state !== 'Booted'" class="btn sm"
                            :class="{ 'btn-plain danger': iosBootStatus[sim.udid]?.state === 'error' }"
                            :disabled="iosBootStatus[sim.udid]?.state === 'booting'"
                            :title="iosBootStatus[sim.udid]?.error || ''"
                            @click="bootIosSimulator(sim.udid)">
                      <LoaderCircle v-if="iosBootStatus[sim.udid]?.state === 'booting'" :size="12" class="spinning" />
                      <Power v-else :size="12" :stroke-width="2.2" />
                      {{ iosBootStatus[sim.udid]?.state === 'booting' ? 'Booting…' : 'Boot' }}
                    </button>
                    <button class="btn sm btn-tinted" :disabled="sim.state !== 'Booted'"
                            :title="sim.state !== 'Booted' ? 'Boot the simulator first' : ''"
                            @click="selectAndSetupIos(sim)">
                      <Download :size="12" :stroke-width="2.2" /> Install
                    </button>
                    <button class="btn sm btn-plain danger" @click="selectAndRevertIos(sim)" title="Remove certificate">
                      <RotateCcw :size="12" :stroke-width="2.2" /> Revert
                    </button>
                  </div>
                </div>
              </div>
              <p class="form-hint">Select a simulator to install the certificate. The simulator must be <strong>Booted</strong> to install.</p>
            </section>
          </template>

          <!-- Install / revert progress -->
          <template v-for="pane in ['progress', 'revert']" :key="pane">
            <template v-if="activePane === pane">
              <div class="ds-progress-head">
                <span class="ds-progress-icon" :class="pane === 'revert' ? 'revert' : ''">
                  <component :is="pane === 'revert' ? RotateCcw : Download" :size="18" :stroke-width="2" />
                </span>
                <div class="ds-device-text">
                  <span class="ds-progress-title">
                    <template v-if="pane === 'progress'">
                      {{ allStepsDone(currentSetupProgress.steps) ? 'Setup Complete' : hasError(currentSetupProgress.steps) ? 'Setup Failed' : 'Installing…' }}
                    </template>
                    <template v-else>
                      {{ allStepsDone(currentRevertProgress.steps) ? 'Revert Complete' : hasError(currentRevertProgress.steps) ? 'Revert Failed' : 'Reverting…' }}
                    </template>
                  </span>
                  <span class="ds-device-sub">{{ currentProgressLabel }}</span>
                </div>
              </div>

              <div class="form-group">
                <div v-for="(step, i) in (pane === 'progress' ? currentSetupProgress : currentRevertProgress).steps" :key="step.id"
                     class="form-row ds-step" :class="step.status">
                  <span class="ds-step-icon">
                    <LoaderCircle v-if="step.status === 'loading'" :size="16" :stroke-width="2.2" class="spinning" />
                    <CircleCheck v-else-if="step.status === 'success'" :size="16" :stroke-width="2.2" />
                    <CircleX v-else-if="step.status === 'error'" :size="16" :stroke-width="2.2" />
                    <ChevronsRight v-else-if="step.status === 'skip'" :size="16" :stroke-width="2" />
                    <span v-else class="ds-step-num">{{ i + 1 }}</span>
                  </span>
                  <span class="ds-step-label">{{ step.label }}</span>
                  <span class="badge" :class="stepBadge(step.status).tone">{{ stepBadge(step.status).text }}</span>
                </div>
              </div>

              <template v-if="pane === 'progress'">
                <div v-if="currentSetupProgress.error" class="notice danger ds-gap-top">
                  <CircleAlert :size="14" />
                  <span>{{ currentSetupProgress.error }}</span>
                </div>
                <div v-if="allStepsDone(currentSetupProgress.steps)" class="notice success ds-gap-top">
                  <CircleCheck :size="14" />
                  <span v-if="deviceSetupType === 'ios_simulator'">
                    Certificate installed. Make sure macOS System Settings → Network → Proxies is set to
                    <strong>{{ proxyIP }}:{{ proxyPort }}</strong> to route traffic.
                  </span>
                  <span v-else>Certificate installed and proxy configured. Traffic from this device will now be intercepted.</span>
                </div>
              </template>
              <template v-else>
                <div v-if="currentRevertProgress.error" class="notice danger ds-gap-top">
                  <CircleAlert :size="14" />
                  <span>{{ currentRevertProgress.error }}</span>
                </div>
                <div v-if="allStepsDone(currentRevertProgress.steps)" class="notice success ds-gap-top">
                  <CircleCheck :size="14" />
                  <span v-if="deviceSetupType === 'ios_simulator'">Certificate removed from simulator trust store.</span>
                  <span v-else>Proxy settings and certificate removed from device.</span>
                </div>
              </template>
            </template>
          </template>
        </template>

        <!-- ══════════════════════════════════════════════
             GUIDED SETUP  (android_device / ios_device: VPN + Manual tabs; toolbar VPN Mode)
             One step open at a time; each ticks itself off from what the phone does.
        ══════════════════════════════════════════════ -->
        <template v-if="showGuide">
          <div v-if="allDone" class="notice success ds-guide-done">
            <CircleCheck :size="15" :stroke-width="2" />
            <span><strong>All set.</strong> HTTPS from {{ doneDevice }} is being decrypted — its traffic shows up in the main window.</span>
          </div>

          <ol class="ds-guide">
            <li v-for="(st, i) in guideSteps" :key="st.key" class="ds-gstep"
                :class="[`is-${st.state}`, { open: expandedStep === st.key, current: currentStep === st.key }]">
              <button class="ds-gstep-head" :aria-expanded="expandedStep === st.key" @click="toggleStep(st.key)">
                <span class="ds-gstep-mark">
                  <Check v-if="st.state === 'done'" :size="12" :stroke-width="3" />
                  <TriangleAlert v-else-if="st.state === 'warn'" :size="12" :stroke-width="2.5" />
                  <template v-else>{{ i + 1 }}</template>
                </span>
                <span class="ds-gstep-titles">
                  <span class="ds-gstep-title">{{ st.title }}</span>
                  <span class="ds-gstep-sub">{{ st.sub }}</span>
                </span>
                <ChevronDown :size="14" :stroke-width="2.25" class="ds-gstep-chev" />
              </button>

              <div v-if="expandedStep === st.key" class="ds-gstep-body">

                <!-- Connect: WireGuard -->
                <template v-if="st.key === 'connect' && activeTab !== 'manual'">
                  <div class="form-group">
                    <div class="form-row">
                      <span class="form-label">
                        VPN Mode
                        <span class="form-label-sub">Routes all of the phone's traffic here — no per-app proxy settings</span>
                      </span>
                      <div class="form-control">
                        <LoaderCircle v-if="wgStatus === 'starting'" :size="14" class="spinning ds-accent" />
                        <button class="switch ds-switch-btn" :class="{ on: wgEnabled }" :disabled="wgStatus === 'starting'"
                                :aria-pressed="wgEnabled" :title="wgEnabled ? 'Turn VPN Mode off' : 'Turn VPN Mode on'"
                                @click="onWgToggle" />
                      </div>
                    </div>
                    <div v-if="!wgEnabled" class="form-row">
                      <span class="form-label">WireGuard Port</span>
                      <div class="form-control">
                        <input class="input mono ds-port" type="number" v-model.number="localPort"
                               min="1024" max="65535" placeholder="51820"
                               @change="wgPort.value = localPort" />
                      </div>
                    </div>
                  </div>

                  <div v-if="wgError" class="notice danger ds-gap-top">
                    <CircleAlert :size="14" />
                    <span>{{ wgError }}</span>
                  </div>
                  <div v-if="wgStatus === 'starting'" class="ds-starting">
                    <LoaderCircle :size="16" :stroke-width="2.2" class="spinning" />
                    <span>Starting WireGuard…</span>
                  </div>

                  <div v-if="wgEnabled && wgStatus === 'ready' && wgClientConf" class="ds-qr-inline ds-wg-qr">
                    <div class="ds-qr-card"><canvas ref="qrCanvas" class="wg-qr-canvas" /></div>
                    <ol class="howto ds-guide-howto">
                      <li>Install the <strong>WireGuard</strong> app on the phone.</li>
                      <li>Tap <strong>+</strong> › <strong>Scan from QR code</strong> and scan this code.</li>
                      <li>Turn the tunnel <strong>on</strong>.</li>
                    </ol>
                  </div>
                  <p v-else-if="!wgEnabled" class="form-hint">Turn VPN Mode on to get the tunnel QR code.</p>

                  <details v-if="wgEnabled && wgStatus === 'ready' && wgClientConf" class="ds-details">
                    <summary>Config file instead of the QR code</summary>
                    <div class="ds-section-head ds-gap-top">
                      <h3 class="form-section-title mono">wireguard.conf</h3>
                      <button class="btn sm" :class="{ 'ds-copied': wgCopied }" @click="copyWgConf">
                        <Check v-if="wgCopied" :size="12" :stroke-width="2.5" />
                        <Copy v-else :size="12" />
                        {{ wgCopied ? 'Copied!' : 'Copy' }}
                      </button>
                    </div>
                    <pre class="code-block ds-conf">{{ wgClientConf }}</pre>
                  </details>
                </template>

                <!-- Connect: Wi-Fi proxy -->
                <template v-else-if="st.key === 'connect'">
                  <p class="ds-guide-p">
                    <template v-if="platform === 'ios'">On the iPhone, go to <strong>Settings › Wi-Fi › (i) › Configure Proxy › Manual</strong> and enter:</template>
                    <template v-else>On the phone, go to <strong>Settings › Wi-Fi</strong>, tap the gear next to the network, set <strong>Proxy</strong> to <strong>Manual</strong> and enter:</template>
                  </p>
                  <div class="form-group ds-kv">
                    <div v-for="r in [{ l: platform === 'ios' ? 'Server' : 'Hostname', v: proxyIP, k: 'dev_ip' }, { l: 'Port', v: proxyPort, k: 'dev_port' }]" :key="r.k" class="form-row">
                      <span class="form-label">{{ r.l }}</span>
                      <button class="ds-copy-val" :class="{ copied: copiedInfo === r.k }" @click="copyInfo(r.v, r.k)" title="Click to copy">
                        <span>{{ r.v }}</span>
                        <Check v-if="copiedInfo === r.k" :size="12" :stroke-width="2.5" />
                        <Copy v-else :size="12" />
                      </button>
                    </div>
                  </div>
                  <p class="form-hint">The phone must be on the same Wi-Fi network as this Mac.</p>
                </template>

                <!-- Download the certificate -->
                <template v-else-if="st.key === 'cert'">
                  <div class="ds-qr-inline">
                    <div class="ds-qr-card"><canvas ref="certQrCanvas" /></div>
                    <div class="ds-guide-p">
                      Scan with the phone's camera<template v-if="platform === 'ios'"> and allow the profile download</template>.
                      <span class="ds-fine">Or open <code class="ic">{{ certUrl }}</code> in its browser. It works with or without the proxy set.</span>
                    </div>
                  </div>
                  <details v-if="hostOS !== 'other'" class="ds-details">
                    <summary>Page won't load on the phone?</summary>
                    <template v-if="hostOS === 'mac'">
                      <p class="form-hint">
                        The macOS firewall is probably blocking OpenProxy. Open
                        <strong>System Settings › Network › Firewall › Options</strong>, set <strong>OpenProxy-server</strong>
                        to <strong>Allow incoming connections</strong>, make sure <strong>Block all incoming connections</strong>
                        is off, then restart OpenProxy. The same block also stops VPN Mode and the Wi-Fi proxy.
                      </p>
                      <p class="form-hint">After an update, macOS may ask again. Click <strong>Allow</strong>.</p>
                    </template>
                    <p v-else class="form-hint">
                      Windows Firewall is probably blocking OpenProxy. Open
                      <strong>Windows Security › Firewall &amp; network protection › Allow an app through firewall</strong>
                      and tick <strong>OpenProxy-server</strong> for <strong>Private</strong> networks, then restart OpenProxy.
                      The same block also stops VPN Mode and the Wi-Fi proxy.
                    </p>
                    <p class="form-hint">Also check that the phone is on the same Wi-Fi as this computer.</p>
                  </details>
                </template>

                <!-- Install & trust -->
                <template v-else-if="st.key === 'trust'">
                  <div v-if="st.state === 'warn'" class="notice warning ds-guide-warn">
                    <TriangleAlert :size="14" />
                    <span v-if="st.appProblem">
                      Other HTTPS from the phone works, so the certificate is installed. The app talking to
                      <strong>{{ st.host || 'that host' }}</strong> doesn't trust it: its debug build must trust
                      user certificates (below), or it pins its certificate.
                    </span>
                    <span v-else>The phone doesn't trust the certificate yet. Finish the steps below.</span>
                  </div>

                  <ol class="howto ds-guide-howto">
                    <template v-if="platform !== 'ios'">
                      <li>
                        <strong v-if="platform === 'any'">Android: </strong>
                        Tapping the downloaded file doesn't install it on Android 11 and later. Open <strong>Settings</strong>,
                        search for <strong>CA certificate</strong>, tap <strong>Install anyway</strong>, then pick
                        <code class="ic">openproxy-ca.crt</code> from Downloads. The phone needs a screen lock (PIN, pattern or password).
                        <details class="ds-details">
                          <summary>Where the menu is on each Android version</summary>
                          <ul class="ds-android-paths">
                            <li><strong>Android 13 to 16 (Pixel and most phones):</strong> Settings › Security &amp; privacy › More security &amp; privacy › Encryption &amp; credentials › Install a certificate › CA certificate</li>
                            <li><strong>Android 11 and 12:</strong> Settings › Security › Advanced (or More security settings) › Encryption &amp; credentials › Install a certificate › CA certificate</li>
                            <li><strong>Android 10 and older:</strong> Settings › Security (› Advanced) › Encryption &amp; credentials › Install from storage, or tap the downloaded file. Give it any name and choose <strong>VPN and apps</strong>.</li>
                            <li><strong>Samsung (One UI):</strong> Settings › Security and privacy (older: Biometrics and security) › More security settings (older: Other security settings) › Install from device storage › CA certificate</li>
                          </ul>
                          <p class="form-hint">To check it worked, open <strong>Encryption &amp; credentials › Trusted credentials › User</strong>. The certificate is listed as mitmproxy.</p>
                        </details>
                      </li>
                    </template>
                    <template v-if="platform !== 'android'">
                      <li><strong v-if="platform === 'any'">iOS: </strong><strong>Settings › General › VPN &amp; Device Management</strong> › install the downloaded profile.</li>
                      <li><strong v-if="platform === 'any'">iOS: </strong><strong>Settings › General › About › Certificate Trust Settings</strong> › turn the certificate <strong>on</strong>. Without this, HTTPS still fails.</li>
                    </template>
                    <li>Open your app on the phone. This step completes when its HTTPS is decrypted.</li>
                  </ol>

                  <p v-if="allowOnly && st.state === 'pending'" class="form-hint">
                    Only hosts in your capture filter are decrypted, so other apps and websites won't complete this step.
                  </p>

                  <details v-if="platform !== 'ios'" class="ds-details" :open="st.appProblem">
                    <summary>Android apps: trust user certificates in debug builds</summary>
                    <p class="form-hint">Since Android 7, apps ignore user-installed certificates unless they opt in. Add <code class="ic">res/xml/network_security_config.xml</code> and reference it from the manifest with <code class="ic">android:networkSecurityConfig="@xml/network_security_config"</code>.</p>
                    <div class="ds-section-head ds-gap-top">
                      <h3 class="form-section-title mono">network_security_config.xml</h3>
                      <button class="btn sm" :class="{ 'ds-copied': copiedKey === 'nsc' }" @click="copyToClipboard(networkSecurityConfig, 'nsc')">
                        <Check v-if="copiedKey === 'nsc'" :size="12" :stroke-width="2.5" />
                        <Copy v-else :size="12" />
                        {{ copiedKey === 'nsc' ? 'Copied!' : 'Copy' }}
                      </button>
                    </div>
                    <pre class="code-block ds-code"><code v-html="nscHighlighted" /></pre>
                  </details>
                </template>
              </div>
            </li>
          </ol>
        </template>

        <!-- ══════════════════════════════════════════════
             APP CONFIG TAB
        ══════════════════════════════════════════════ -->
        <template v-if="deviceSetupType === 'android_emulator' && activeTab === 'config'">
          <p class="ds-intro">
            By default Android apps only trust <strong>system</strong> CA certificates and will reject
            your proxy's certificate with an SSL error. Add these two files to your project to allow
            interception in debug builds — release builds are unaffected.
          </p>

          <section v-for="blk in [
                     { n: 1, key: 'nsc', verb: 'Create', file: 'res/xml/network_security_config.xml', sub: 'Instructs the app to trust user-installed CAs in debug builds.', raw: networkSecurityConfig, html: nscHighlighted },
                     { n: 2, key: 'manifest', verb: 'Update', file: 'AndroidManifest.xml', sub: 'Reference the config file and allow cleartext HTTP traffic.', raw: androidManifest, html: manifestHighlighted },
                   ]" :key="blk.key" class="form-section">
            <div class="ds-code-head">
              <span class="ds-step-num accent">{{ blk.n }}</span>
              <div class="ds-device-text">
                <span class="ds-code-title">{{ blk.verb }} <code class="ic">{{ blk.file }}</code></span>
                <span class="ds-code-sub">{{ blk.sub }}</span>
              </div>
              <button class="btn sm" :class="{ 'ds-copied': copiedKey === blk.key }" @click="copyToClipboard(blk.raw, blk.key)">
                <Check v-if="copiedKey === blk.key" :size="12" :stroke-width="2.5" />
                <Copy v-else :size="12" />
                {{ copiedKey === blk.key ? 'Copied!' : 'Copy' }}
              </button>
            </div>
            <pre class="code-block ds-code"><code v-html="blk.html" /></pre>
          </section>

          <section class="form-section">
            <h3 class="form-section-title">Notes</h3>
            <div class="form-group">
              <div class="form-row stack">
                <span class="ds-note-title">React Native / Flutter / Expo</span>
                <span class="ds-note">Place <code class="ic">network_security_config.xml</code> in <code class="ic">android/app/src/main/res/xml/</code> and edit <code class="ic">android/app/src/main/AndroidManifest.xml</code>.</span>
              </div>
              <div class="form-row stack">
                <span class="ds-note-title">API 24+</span>
                <span class="ds-note"><code class="ic">android:usesCleartextTraffic</code> only affects plain HTTP. The <code class="ic">&lt;network-security-config&gt;</code> handles HTTPS certificate trust. Both attributes are needed for full interception.</span>
              </div>
            </div>
          </section>
        </template>

        <!-- ══════════════════════════════════════════════
             MANUAL TAB  (android_emulator + ios_simulator)
        ══════════════════════════════════════════════ -->
        <template v-if="(deviceSetupType === 'android_emulator' || deviceSetupType === 'ios_simulator') && activeTab === 'manual'">

          <!-- iOS Simulator manual instructions -->
          <template v-if="deviceSetupType === 'ios_simulator'">
            <p class="ds-intro">iOS Simulators share the Mac's network connection. Follow these steps to set up manually.</p>
            <ol class="howto">
              <li>
                Go to <strong>System Settings → Network → (your interface) → Details → Proxies</strong> and enable <strong>Web Proxy (HTTP)</strong> and <strong>Secure Web Proxy (HTTPS)</strong>:
                <div class="form-group ds-kv">
                  <div v-for="r in [{ l: 'Server', v: proxyIP, k: 'sim_ip' }, { l: 'Port', v: proxyPort, k: 'sim_port' }]" :key="r.k" class="form-row">
                    <span class="form-label">{{ r.l }}</span>
                    <button class="ds-copy-val" :class="{ copied: copiedInfo === r.k }" @click="copyInfo(r.v, r.k)" title="Click to copy">
                      <span>{{ r.v }}</span>
                      <Check v-if="copiedInfo === r.k" :size="12" :stroke-width="2.5" />
                      <Copy v-else :size="12" />
                    </button>
                  </div>
                </div>
              </li>
              <li>Open Safari and go to <code class="ic">{{ certUrl }}</code>, then allow the profile download.</li>
              <li>Go to <strong>Settings → General → VPN &amp; Device Management</strong> and install the downloaded profile.</li>
              <li><strong>Crucial:</strong> Go to <strong>Settings → General → About → Certificate Trust Settings</strong> and toggle the mitmproxy certificate <strong>ON</strong>.</li>
            </ol>
            <div class="notice warning ds-gap-top">
              <TriangleAlert :size="14" />
              <span>Skipping Step 5 causes SSL errors on all HTTPS traffic — the cert must be explicitly trusted.</span>
            </div>
          </template>

          <!-- Android Emulator manual instructions -->
          <template v-if="deviceSetupType === 'android_emulator'">
            <p class="ds-intro">Use these steps if the automated setup doesn't work, or if you prefer to configure things manually.</p>
            <ol class="howto">
              <li>
                In the emulator, go to <strong>Settings → Network &amp; Internet → Internet</strong>, long-press your Wi-Fi network and choose <strong>Modify network → Advanced options</strong>. Set <strong>Proxy</strong> to <strong>Manual</strong>:
                <div class="form-group ds-kv">
                  <div v-for="r in [{ l: 'Hostname', v: '10.0.2.2', k: 'emu_ip' }, { l: 'Port', v: proxyPort, k: 'emu_port' }]" :key="r.k" class="form-row">
                    <span class="form-label">{{ r.l }}</span>
                    <button class="ds-copy-val" :class="{ copied: copiedInfo === r.k }" @click="copyInfo(r.v, r.k)" title="Click to copy">
                      <span>{{ r.v }}</span>
                      <Check v-if="copiedInfo === r.k" :size="12" :stroke-width="2.5" />
                      <Copy v-else :size="12" />
                    </button>
                  </div>
                </div>
                <span class="ds-fine">The special address <code class="ic">10.0.2.2</code> routes from the emulator to your Mac's localhost.</span>
              </li>
              <li>
                Open the emulator browser and go to <code class="ic">{{ certUrl }}</code> to download the certificate.
                <div class="ds-or"><strong>Or</strong> skip the browser entirely — push the certificate straight to the device's Downloads folder:</div>
                <div class="form-group ds-kv">
                  <div class="form-row">
                    <span class="form-label">Emulator</span>
                    <div class="form-control">
                      <select v-if="filteredAdbDevices.length > 1" v-model="pushTargetSerial" class="select ds-push-select">
                        <option v-for="d in filteredAdbDevices" :key="d.serial" :value="d.serial">{{ d.model }} ({{ d.serial }})</option>
                      </select>
                      <span v-else-if="filteredAdbDevices.length === 1" class="ds-push-name">{{ filteredAdbDevices[0].model }}</span>
                      <span v-else class="ds-push-name muted">No emulator detected</span>
                      <button class="btn sm btn-tinted" :disabled="!pushTargetSerial || certPushStatus[pushTargetSerial]?.state === 'pushing'"
                              @click="pushCertToDownloads(pushTargetSerial)">
                        <LoaderCircle v-if="pushTargetSerial && certPushStatus[pushTargetSerial]?.state === 'pushing'" :size="12" class="spinning" />
                        <Download v-else :size="12" :stroke-width="2.2" />
                        {{ pushTargetSerial && certPushStatus[pushTargetSerial]?.state === 'pushing' ? 'Pushing…' : 'Push to Downloads' }}
                      </button>
                    </div>
                  </div>
                </div>
                <div v-if="pushTargetSerial && certPushStatus[pushTargetSerial]?.state === 'success'" class="notice success ds-gap-top-sm">
                  <CircleCheck :size="14" />
                  <span>Pushed to <code class="ic">{{ certPushStatus[pushTargetSerial].path }}</code> — open Files/Downloads on the device and tap it to install.</span>
                </div>
                <div v-else-if="pushTargetSerial && certPushStatus[pushTargetSerial]?.state === 'error'" class="notice danger ds-gap-top-sm">
                  <CircleAlert :size="14" />
                  <span>{{ certPushStatus[pushTargetSerial].error }}</span>
                </div>
                <pre v-if="pushTargetSerial && certPushStatus[pushTargetSerial]?.logs?.length && (certPushStatus[pushTargetSerial].state === 'pushing' || certPushStatus[pushTargetSerial].state === 'error')"
                     class="code-block ds-log">{{ certPushStatus[pushTargetSerial].logs.join('\n') }}</pre>
              </li>
              <li>Install the downloaded file: on Android 11 and later go to <strong>Settings → Security &amp; privacy → More security &amp; privacy → Encryption &amp; credentials → Install a certificate → CA certificate</strong> (Android 11–12: <strong>Settings → Security → Advanced → Encryption &amp; credentials</strong>). On Android 10 and older use <strong>Install from storage</strong> in the same menu. Searching Settings for <strong>CA certificate</strong> works on every version.</li>
              <li>For app-level interception (HTTPS in your own apps), also check the <strong>App Config</strong> tab.</li>
            </ol>
          </template>
        </template>

        <!-- ══════════════════════════════════════════════
             BROWSER
        ══════════════════════════════════════════════ -->
        <template v-if="deviceSetupType === 'browser'">

          <!-- Chrome -->
          <template v-if="activeTab === 'chrome'">
            <p class="ds-intro">Chrome uses the system proxy settings. Configure your OS proxy to point to OpenProxy, then Chrome will use it automatically.</p>
            <ol class="howto">
              <li>
                Set your <strong>system proxy</strong> (macOS: System Settings → Network → Details → Proxies; Windows: Settings → Network → Proxy) to:
                <div class="form-group ds-kv">
                  <div v-for="r in [{ l: 'Server', v: proxyIP, k: 'br_ip' }, { l: 'Port', v: proxyPort, k: 'br_port' }]" :key="r.k" class="form-row">
                    <span class="form-label">{{ r.l }}</span>
                    <button class="ds-copy-val" :class="{ copied: copiedInfo === r.k }" @click="copyInfo(r.v, r.k)" title="Click to copy">
                      <span>{{ r.v }}</span>
                      <Check v-if="copiedInfo === r.k" :size="12" :stroke-width="2.5" />
                      <Copy v-else :size="12" />
                    </button>
                  </div>
                </div>
              </li>
              <li>Open Chrome and navigate to <code class="ic">http://mitm.it</code>.</li>
              <li>Download and install the certificate for your OS.</li>
              <li>On <strong>macOS</strong>: open Keychain Access, find <strong>mitmproxy</strong>, double-click it and set trust to <strong>Always Trust</strong>.</li>
              <li>On <strong>Windows</strong>: double-click the downloaded <code class="ic">.p12</code> file and add it to <strong>Trusted Root Certification Authorities</strong>.</li>
            </ol>
            <div class="notice ds-gap-top">
              <Info :size="14" />
              <span>To bypass the proxy for specific addresses, add them to the <strong>Bypass Proxy</strong> list in your OS network settings.</span>
            </div>
          </template>

          <!-- Firefox -->
          <template v-if="activeTab === 'firefox'">
            <p class="ds-intro">Firefox has its own independent proxy settings and certificate store — OS settings don't apply.</p>
            <ol class="howto">
              <li>Open <strong>Settings → General → Network Settings → Settings…</strong> (or type <code class="ic">about:preferences#general</code> in the address bar).</li>
              <li>Select <strong>Manual proxy configuration</strong> and enter:
                <div class="form-group ds-kv">
                  <div v-for="r in [{ l: 'HTTP Proxy', v: proxyIP, k: 'ff_ip' }, { l: 'Port', v: proxyPort, k: 'ff_port' }]" :key="r.k" class="form-row">
                    <span class="form-label">{{ r.l }}</span>
                    <button class="ds-copy-val" :class="{ copied: copiedInfo === r.k }" @click="copyInfo(r.v, r.k)" title="Click to copy">
                      <span>{{ r.v }}</span>
                      <Check v-if="copiedInfo === r.k" :size="12" :stroke-width="2.5" />
                      <Copy v-else :size="12" />
                    </button>
                  </div>
                </div>
                Check <strong>Also use this proxy for HTTPS</strong>.
              </li>
              <li>Navigate to <code class="ic">http://mitm.it</code> and download the Firefox/generic certificate.</li>
              <li>Go to <strong>Settings → Privacy &amp; Security → Certificates → View Certificates → Authorities → Import</strong> and import the downloaded <code class="ic">.pem</code> file.</li>
              <li>Check <strong>Trust this CA to identify websites</strong> and confirm.</li>
            </ol>
            <div class="notice warning ds-gap-top">
              <TriangleAlert :size="14" />
              <span>Firefox requires its own separate certificate import — installing it in the OS keychain is not enough.</span>
            </div>
          </template>

          <!-- Safari -->
          <template v-if="activeTab === 'safari'">
            <p class="ds-intro">Safari uses macOS system proxy and certificate settings.</p>
            <ol class="howto">
              <li>Open <strong>System Settings → Network → (your interface) → Details → Proxies</strong>. Enable <strong>Web Proxy (HTTP)</strong> and <strong>Secure Web Proxy (HTTPS)</strong>:
                <div class="form-group ds-kv">
                  <div v-for="r in [{ l: 'Server', v: proxyIP, k: 'saf_ip' }, { l: 'Port', v: proxyPort, k: 'saf_port' }]" :key="r.k" class="form-row">
                    <span class="form-label">{{ r.l }}</span>
                    <button class="ds-copy-val" :class="{ copied: copiedInfo === r.k }" @click="copyInfo(r.v, r.k)" title="Click to copy">
                      <span>{{ r.v }}</span>
                      <Check v-if="copiedInfo === r.k" :size="12" :stroke-width="2.5" />
                      <Copy v-else :size="12" />
                    </button>
                  </div>
                </div>
              </li>
              <li>Open Safari and navigate to <code class="ic">http://mitm.it</code>.</li>
              <li>Download the macOS certificate and open it — Keychain Access will open automatically.</li>
              <li>Find <strong>mitmproxy</strong> in Keychain Access, double-click it, expand <strong>Trust</strong>, and set <strong>Always Trust</strong>.</li>
            </ol>
          </template>

          <!-- curl / CLI -->
          <template v-if="activeTab === 'curl'">
            <p class="ds-intro">Use environment variables or flags to route CLI tools through OpenProxy.</p>

            <section class="form-section">
              <div class="ds-code-head">
                <div class="ds-device-text">
                  <span class="ds-code-title">Environment variables (shell / CI)</span>
                  <span class="ds-code-sub">Works for curl, wget, pip, npm, and most HTTP clients.</span>
                </div>
                <button class="btn sm" :class="{ 'ds-copied': copiedKey === 'env' }"
                        @click="copyToClipboard(`export http_proxy=http://${proxyIP}:${proxyPort}\nexport https_proxy=http://${proxyIP}:${proxyPort}`, 'env')">
                  <Check v-if="copiedKey === 'env'" :size="12" :stroke-width="2.5" />
                  <Copy v-else :size="12" />
                  {{ copiedKey === 'env' ? 'Copied!' : 'Copy' }}
                </button>
              </div>
              <pre class="code-block ds-code">export http_proxy=http://{{ proxyIP }}:{{ proxyPort }}
export https_proxy=http://{{ proxyIP }}:{{ proxyPort }}</pre>
            </section>

            <section class="form-section">
              <div class="ds-code-head">
                <div class="ds-device-text">
                  <span class="ds-code-title">curl — single request</span>
                </div>
                <button class="btn sm" :class="{ 'ds-copied': copiedKey === 'curl' }"
                        @click="copyToClipboard(`curl -x http://${proxyIP}:${proxyPort} --cacert ~/.mitmproxy/mitmproxy-ca-cert.pem https://example.com`, 'curl')">
                  <Check v-if="copiedKey === 'curl'" :size="12" :stroke-width="2.5" />
                  <Copy v-else :size="12" />
                  {{ copiedKey === 'curl' ? 'Copied!' : 'Copy' }}
                </button>
              </div>
              <pre class="code-block ds-code">curl -x http://{{ proxyIP }}:{{ proxyPort }} \
     --cacert ~/.mitmproxy/mitmproxy-ca-cert.pem \
     https://example.com</pre>
            </section>

            <div class="notice ds-gap-top">
              <Info :size="14" />
              <span>The mitmproxy CA certificate is located at <code class="ic">~/.mitmproxy/mitmproxy-ca-cert.pem</code> (macOS/Linux) or <code class="ic">%USERPROFILE%\.mitmproxy\mitmproxy-ca-cert.pem</code> (Windows).</span>
            </div>
          </template>
        </template>

      </div>
    </div>

    <template #footer>
      <button v-if="showBack" class="btn" @click="activePane = 'pick'">
        <ChevronLeft :size="13" :stroke-width="2.4" /> Back
      </button>
      <span class="spacer" />
      <button v-if="footerInstallAll" class="btn btn-primary" @click="footerInstallAll.run()">
        <Download :size="13" :stroke-width="2.2" /> Install All ({{ footerInstallAll.count }})
      </button>
      <button class="btn" :class="{ 'btn-primary': !footerInstallAll }" @click="showDeviceSetupModal = false">Done</button>
    </template>
  </DialogShell>
</template>

<style scoped>
/* Layout: fixed segmented-control strip + scrolling content */
.ds-layout { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.ds-tabs { display: flex; justify-content: center; padding: 2px 20px 12px; flex-shrink: 0; }
.ds-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 2px 20px 16px; }

.ds-live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--success); }

.ds-gap { margin-bottom: 12px; }
.ds-gap-top { margin-top: 14px; }
.ds-gap-top-sm { margin-top: 8px; }
.ds-accent { color: var(--accent); }

.ds-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.ds-section-head .form-section-title { margin: 0 0 0 4px; }
.form-section-title.mono { font-family: var(--font-mono); font-weight: 500; }

/* Device rows */
.ds-device { min-height: 52px; padding: 8px 12px; }
.ds-thumb {
  display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; flex-shrink: 0; border-radius: 8px;
  background: var(--accent-muted); color: var(--accent);
}
.ds-thumb.dim { background: var(--glass-pressed); color: var(--fg-muted); }
.ds-device-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.ds-device-name { font-size: 13px; font-weight: 550; color: var(--fg-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ds-device-sub { font-size: 11px; color: var(--fg-muted); font-family: var(--font-mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ds-device-sub.err { color: var(--error); font-family: inherit; }
.ds-actions { display: flex; gap: 4px; flex-shrink: 0; }

.ds-notice-text { flex: 1; }
.notice .btn { flex-shrink: 0; align-self: center; }

/* Skeleton */
.sk {
  border-radius: 4px; flex-shrink: 0;
  background: linear-gradient(90deg, var(--glass-hover) 25%, var(--glass-pressed) 50%, var(--glass-hover) 75%);
  background-size: 200% 100%;
  animation: ds-shimmer 1.4s ease infinite;
}
@keyframes ds-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }

/* Progress */
.ds-progress-head { display: flex; align-items: center; gap: 12px; margin: 4px 0 14px; }
.ds-progress-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 38px; height: 38px; flex-shrink: 0; border-radius: 11px;
  background: var(--accent-muted); color: var(--accent);
}
.ds-progress-icon.revert { background: var(--error-muted); color: var(--error); }
.ds-progress-title { font-size: 14px; font-weight: 650; color: var(--fg-primary); }

.ds-step { min-height: 42px; }
.ds-step-icon { display: inline-flex; align-items: center; justify-content: center; width: 20px; flex-shrink: 0; color: var(--fg-muted); }
.ds-step.loading .ds-step-icon { color: var(--accent); }
.ds-step.success .ds-step-icon { color: var(--success); }
.ds-step.error .ds-step-icon { color: var(--error); }
.ds-step.skip { opacity: 0.55; }
.ds-step-label { flex: 1; min-width: 0; font-size: 12.5px; color: var(--fg-primary); }
.ds-step.pending .ds-step-label, .ds-step:not(.loading):not(.success):not(.error):not(.skip) .ds-step-label { color: var(--fg-secondary); }
.ds-step-num {
  display: inline-flex; align-items: center; justify-content: center;
  width: 18px; height: 18px; border-radius: 50%;
  font-size: 10.5px; font-weight: 650;
  background: var(--glass-pressed); color: var(--fg-muted);
}
.ds-step-num.accent { width: 22px; height: 22px; font-size: 11.5px; background: var(--accent); color: #fff; flex-shrink: 0; }

/* Numbered how-to lists */
.howto {
  list-style: none; counter-reset: howto;
  margin: 0; padding: 0;
  display: flex; flex-direction: column; gap: 14px;
  font-size: 12.5px; line-height: 1.6; color: var(--fg-secondary);
}
.howto > li { counter-increment: howto; position: relative; padding-left: 32px; }
.howto > li::before {
  content: counter(howto);
  position: absolute; left: 0; top: 0;
  display: inline-flex; align-items: center; justify-content: center;
  width: 21px; height: 21px; border-radius: 50%;
  font-size: 11px; font-weight: 650;
  background: var(--accent-muted); color: var(--accent);
}
.howto strong { color: var(--fg-primary); font-weight: 600; }

.ds-intro { margin: 0 0 16px; font-size: 12.5px; line-height: 1.6; color: var(--fg-muted); }
.ds-intro strong { color: var(--fg-primary); }
.ds-fine { display: block; margin-top: 6px; font-size: 11.5px; color: var(--fg-muted); }
.ds-or { margin-top: 10px; }

.ic {
  font-family: var(--font-mono); font-size: 11.5px;
  padding: 1px 5px; border-radius: 5px;
  background: var(--glass-pressed); color: var(--fg-primary);
  overflow-wrap: anywhere;
}

/* Copyable key/value rows */
.ds-kv { margin-top: 8px; }
.ds-kv .form-row { min-height: 36px; }
.ds-kv .form-label { min-width: 80px; color: var(--fg-muted); }
.ds-copy-val {
  margin-left: auto;
  display: inline-flex; align-items: center; gap: 8px;
  height: 24px; padding: 0 8px; border: none; border-radius: 7px;
  background: transparent; color: var(--fg-primary);
  font-family: var(--font-mono); font-size: 12px;
  cursor: default; user-select: all;
  transition: background 0.12s, color 0.12s;
}
.ds-copy-val svg { color: var(--fg-muted); opacity: 0; transition: opacity 0.12s; }
.ds-copy-val:hover { background: var(--glass-pressed); }
.ds-copy-val:hover svg { opacity: 1; }
.ds-copy-val.copied { background: var(--success-muted); color: var(--success); }
.ds-copy-val.copied svg { color: var(--success); opacity: 1; }
.btn.ds-copied { color: var(--success); }

.ds-push-select { width: auto; max-width: 260px; }
.ds-push-name { font-size: 12.5px; color: var(--fg-primary); }
.ds-push-name.muted { color: var(--fg-muted); }
.ds-log { margin-top: 8px; max-height: 140px; overflow-y: auto; font-size: 10.5px; }

/* QR codes always sit on white so they scan in either theme */
.ds-qr-card {
  display: inline-flex; padding: 6px; border-radius: 14px;
  background: #fff;
  box-shadow: 0 0 0 0.5px var(--border), var(--shadow-sm);
}
.ds-qr-card.lg { padding: 10px; border-radius: 18px; }
.ds-qr-card canvas { display: block; }
.ds-qr-inline { display: flex; align-items: center; gap: 14px; margin-top: 10px; }
.wg-qr-canvas { width: 180px; height: 180px; image-rendering: pixelated; }

/* VPN */

/* Guided setup: one open step at a time */
.ds-guide-done { margin-bottom: 12px; }
.ds-guide { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.ds-gstep { border-radius: 12px; background: var(--glass-hover); overflow: hidden; }
.ds-gstep.open { box-shadow: inset 0 0 0 1px var(--border-subtle); }
.ds-gstep-head {
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 10px 12px; border: none; background: none; cursor: default;
  font: inherit; color: var(--fg-primary); text-align: left;
}
.ds-gstep-mark {
  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
  width: 20px; height: 20px; border-radius: 50%;
  font-size: 11px; font-weight: 700;
  background: var(--glass-pressed); color: var(--fg-muted);
}
.ds-gstep.current .ds-gstep-mark { background: var(--accent); color: #fff; }
.ds-gstep.is-done .ds-gstep-mark { background: var(--success); color: #fff; }
.ds-gstep.is-warn .ds-gstep-mark { background: var(--warning); color: #fff; }
.ds-gstep-titles { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.ds-gstep-title { font-size: 13px; font-weight: 600; }
.ds-gstep.is-pending:not(.current) .ds-gstep-title { color: var(--fg-secondary); }
.ds-gstep-sub { font-size: 11.5px; color: var(--fg-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ds-gstep.is-warn .ds-gstep-sub { color: var(--warning); }
.ds-gstep-chev { flex-shrink: 0; color: var(--fg-muted); transition: transform 0.15s; }
.ds-gstep.open .ds-gstep-chev { transform: rotate(180deg); }
.ds-gstep-body { padding: 2px 12px 14px 42px; font-size: 12.5px; line-height: 1.5; color: var(--fg-secondary); }
.ds-gstep-body .form-group { background: var(--bg-input); }
.ds-guide-p { margin: 0 0 8px; }
.ds-guide-p .ds-fine { display: block; margin-top: 6px; }
.ds-guide-howto { margin: 0; }
.ds-android-paths { margin: 8px 0 0; padding-left: 18px; font-size: 12px; line-height: 1.6; color: var(--fg-muted); }
.ds-android-paths > li + li { margin-top: 4px; }
.ds-guide-warn { margin-bottom: 10px; }
.ds-gstep-body .ds-qr-inline { margin-top: 0; align-items: flex-start; }
/* Below the VPN toggle group, so it needs its own space. */
.ds-gstep-body .ds-wg-qr { margin-top: 14px; }
.ds-details { margin-top: 10px; }
.ds-details > summary { cursor: default; font-size: 12px; color: var(--accent); }
.ds-details > summary:hover { text-decoration: underline; }
.ds-switch-btn { border: none; padding: 0; }
.ds-switch-btn:disabled { opacity: 0.5; }
.ds-port { width: 96px; text-align: center; }
.ds-starting { display: flex; align-items: center; gap: 8px; margin-top: 14px; font-size: 12.5px; color: var(--accent); }
.ds-conf { max-height: 160px; overflow-y: auto; margin: 0; }

/* Code cards (App Config / CLI) */
.ds-code-head { display: flex; align-items: center; gap: 10px; margin: 0 0 8px 2px; }
.ds-code-title { font-size: 12.5px; font-weight: 600; color: var(--fg-primary); }
.ds-code-sub { font-size: 11.5px; color: var(--fg-muted); }
.ds-code { margin: 0; white-space: pre; word-break: normal; overflow-x: auto; tab-size: 4; }

.ds-note-title { font-size: 12px; font-weight: 600; color: var(--fg-primary); }
.ds-note { font-size: 12px; line-height: 1.6; color: var(--fg-muted); }

/* XML highlighting (v-html) */
:deep(.xt-comment) { color: var(--syntax-green); font-style: italic; }
:deep(.xt-tag)     { color: var(--syntax-cyan); }
:deep(.xt-attr)    { color: var(--accent); }
:deep(.xt-attrval) { color: var(--syntax-green); }
:deep(.xt-punct)   { color: var(--fg-muted); }
:deep(.xt-decl)    { color: var(--syntax-purple); }

@keyframes spin { to { transform: rotate(360deg); } }
.spinning { animation: spin 0.8s linear infinite; }
</style>
