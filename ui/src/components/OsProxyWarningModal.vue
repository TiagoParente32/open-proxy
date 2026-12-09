<script setup>
import { TriangleAlert, Lightbulb, ArrowRight } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import { showOsProxyWarning, showIgnoreHostsModal, closeAllModals } from '../store.js'

const dismiss = () => { showOsProxyWarning.value = false }

const goToHostFilters = () => {
  showOsProxyWarning.value = false
  closeAllModals()
  showIgnoreHostsModal.value = true
}
</script>

<template>
  <DialogShell :open="showOsProxyWarning" @close="dismiss" centered width="420px"
               title="All Traffic Is Being Intercepted" :icon="TriangleAlert" icon-tone="warning" :closable="false">
    <div class="ow-body" role="alertdialog" aria-label="All Traffic Is Being Intercepted">
      <p class="ow-text">
        The OS proxy is now active but no host filters are configured,
        so <strong>every HTTPS request passes through the proxy</strong>.
        Apps that pin their certificates or use strict TLS verification
        may fail to connect.
      </p>

      <div class="notice warning">
        <Lightbulb :size="15" />
        <span>
          Video calls, banking apps, and services with strict certificate
          checks are common examples of things that may stop working.
        </span>
      </div>

      <p class="ow-hint">
        Use <strong>Host Filters</strong> to exclude domains you don't want intercepted.
      </p>
    </div>

    <template #footer>
      <button class="btn lg ow-btn" @click="dismiss">Dismiss</button>
      <button class="btn lg btn-primary ow-btn" @click="goToHostFilters">
        Open Host Filters <ArrowRight :size="14" :stroke-width="2.2" />
      </button>
    </template>
  </DialogShell>
</template>

<style scoped>
.ow-body { display: flex; flex-direction: column; gap: 12px; padding-top: 2px; }
.ow-text { margin: 0; text-align: center; font-size: 12.5px; line-height: 1.55; color: var(--fg-secondary); }
.ow-text strong { color: var(--fg-primary); font-weight: 600; }
.ow-hint { margin: 0; text-align: center; font-size: 11.5px; line-height: 1.5; color: var(--fg-muted); }
.ow-hint strong { color: var(--fg-secondary); font-weight: 600; }
.ow-btn { flex: 1; }
</style>
