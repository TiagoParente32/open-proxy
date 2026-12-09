<script setup>
import { ref, computed } from 'vue'
import { Lock, FolderOpen, CircleCheck, TriangleAlert, ChevronRight } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import {
  showCertTrustDialog,
  certTrustLoading,
  certTrustError,
  certTrustStatus,
  trustCertOnThisMachine,
  dismissCertTrustDialog,
  platform,
} from '../store.js'

const showManualSteps = ref(false)

const deviceLabel = computed(() => ({
  darwin: 'Mac',
  win32:  'Windows PC',
  linux:  'Linux machine',
}[platform.value] || 'machine')
)

// Same paths main.py generates the cert to — see MACOS_CERT_PATH / WINDOWS_CERT_PATH / LINUX_CERT_PATH
const certPath = computed(() => {
  const home = window.electronAPI?.homeDir || ''
  if (platform.value === 'win32') return `${home}\\.mitmproxy\\mitmproxy-ca-cert.cer`
  return `${home}/.mitmproxy/mitmproxy-ca-cert.pem`
})

const revealLabel = computed(() => ({
  darwin: 'Show certificate in Finder',
  win32:  'Show certificate in Explorer',
  linux:  'Show certificate in file manager',
}[platform.value] || 'Show certificate file')
)

const revealCertFile = () => {
  if (typeof window.electronAPI?.showItemInFolder !== 'function') {
    console.warn('[CertTrustModal] electronAPI.showItemInFolder is unavailable — ' +
      'if you just edited electron/preload.js, fully restart the app (not just reload the page).')
    return
  }
  window.electronAPI.showItemInFolder(certPath.value)
}

const dismiss = () => dismissCertTrustDialog()
</script>

<template>
  <DialogShell :open="showCertTrustDialog" @close="dismiss" centered width="440px"
               title="Certificate Not Installed" :icon="Lock" icon-tone="warning" :closable="false">
    <div class="ct-body" role="alertdialog" aria-label="Certificate Not Installed">
      <p class="ct-text">
        OpenProxy generates a certificate to decrypt HTTPS traffic for inspection.
        It isn't trusted on this {{ deviceLabel }} yet, so
        <strong>browsers on this machine</strong> (not the devices you're proxying)
        may show security warnings or fail to load HTTPS sites while routed through OpenProxy.
      </p>

      <div v-if="certTrustStatus === true" class="notice success">
        <CircleCheck :size="15" />
        <span>Certificate trusted on this {{ deviceLabel }}.</span>
      </div>

      <div v-if="certTrustError" class="notice danger">
        <TriangleAlert :size="15" />
        <span>{{ certTrustError }}</span>
      </div>

      <button class="ct-toggle link" :aria-expanded="showManualSteps" @click="showManualSteps = !showManualSteps">
        <ChevronRight :size="13" :stroke-width="2.2" class="ct-chev" :class="{ open: showManualSteps }" />
        {{ showManualSteps ? 'Hide manual steps' : 'Prefer to do it manually?' }}
      </button>

      <div v-if="showManualSteps" class="ct-manual">
        <button class="btn sm" @click="revealCertFile">
          <FolderOpen :size="13" /> {{ revealLabel }}
        </button>
        <ol v-if="platform === 'darwin'">
          <li>Double-click the certificate file to open it in Keychain Access.</li>
          <li>Find <strong>mitmproxy</strong>, double-click it, expand <strong>Trust</strong>, and set to <strong>Always Trust</strong>.</li>
        </ol>
        <ol v-else-if="platform === 'win32'">
          <li>Double-click the <code>.cer</code> file, click <strong>Install Certificate</strong>.</li>
          <li>Choose <strong>Current User</strong>, then <strong>Place all certificates in the following store</strong> → <strong>Trusted Root Certification Authorities</strong>.</li>
        </ol>
        <ol v-else>
          <li>Copy it into your distro's trust anchors (e.g. <code>/usr/local/share/ca-certificates/</code> on Debian/Ubuntu, or <code>/etc/pki/ca-trust/source/anchors/</code> on Fedora/RHEL).</li>
          <li>Run <code>update-ca-certificates</code> (or <code>update-ca-trust extract</code>).</li>
          <li>Firefox keeps its own separate certificate store — import it there too via <strong>Settings → Privacy &amp; Security → Certificates → View Certificates → Import</strong>.</li>
        </ol>
      </div>
    </div>

    <template #footer>
      <button class="btn lg ct-btn" @click="dismiss">Not now</button>
      <button class="btn lg btn-primary ct-btn" :disabled="certTrustLoading || certTrustStatus === true" @click="trustCertOnThisMachine()">
        {{ certTrustLoading ? 'Installing…' : certTrustStatus === true ? 'Installed' : 'Install automatically' }}
      </button>
    </template>
  </DialogShell>
</template>

<style scoped>
.ct-body { display: flex; flex-direction: column; gap: 12px; padding-top: 2px; }
.ct-text { margin: 0; text-align: center; font-size: 12.5px; line-height: 1.55; color: var(--fg-secondary); }
.ct-text strong { color: var(--fg-primary); font-weight: 600; }
.ct-toggle {
  align-self: center; display: inline-flex; align-items: center; gap: 3px;
  border: none; background: none; padding: 0; font: inherit; font-size: 12px;
}
.ct-chev { transition: transform 0.15s var(--ease); }
.ct-chev.open { transform: rotate(90deg); }
.ct-manual {
  display: flex; flex-direction: column; align-items: flex-start; gap: 8px;
  padding: 12px; border-radius: 12px; background: var(--glass-hover);
  font-size: 12px; line-height: 1.55; color: var(--fg-secondary);
}
.ct-manual ol { margin: 0; padding-left: 18px; }
.ct-manual li + li { margin-top: 3px; }
.ct-manual strong { color: var(--fg-primary); font-weight: 600; }
.ct-manual code {
  font-family: var(--font-mono); font-size: 11px;
  padding: 1px 5px; border-radius: 4px; background: var(--glass-pressed); color: var(--fg-primary);
}
.ct-btn { flex: 1; }
</style>
