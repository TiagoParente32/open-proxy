<script setup>
import { ref, computed } from 'vue'
import { ListFilter, Gauge, DatabaseZap, Globe, Check, ChevronDown } from '@lucide/vue'
import GlassMenu from './GlassMenu.vue'
import {
  disableCache,
  throttleProfile,
  showThrottleBtn,
  showBustCacheBtn,
  showOsProxyBtn,
  macosProxyActive,
  macosProxyLoading,
  macosProxyFirstTimeSetup,
  toggleMacProxy,
  proxyHostFilterMode,
  proxyIgnoreHosts,
  proxyAllowHosts,
  showIgnoreHostsModal,
} from '../store.js'

const hostFilter = computed(() => {
  if (proxyHostFilterMode.value === 'allow') {
    const n = proxyAllowHosts.value.length
    return { tone: n ? 'allow' : 'off', label: n ? `Intercepting ${n} host${n !== 1 ? 's' : ''}` : 'No hosts intercepted' }
  }
  const n = proxyIgnoreHosts.value.length
  return { tone: n ? 'ignore' : 'all', label: n ? `Ignoring ${n} host${n !== 1 ? 's' : ''}` : 'Intercepting all hosts' }
})

const throttleBtn = ref(null)
const showThrottleMenu = ref(false)
const throttleOptions = [
  { label: 'None',    speed: 'No throttling' },
  { label: 'Fast 3G', speed: '↓ 1.5 Mbps · ↑ 750 kbps' },
  { label: 'Slow 3G', speed: '↓ 400 kbps · ↑ 400 kbps' },
]

const osProxyTitle = computed(() => macosProxyFirstTimeSetup.value
  ? 'One-time setup — enter your admin password once to enable passwordless toggling'
  : macosProxyActive.value ? 'System proxy is on — click to turn off' : 'Route this Mac’s traffic through OpenProxy')
</script>

<template>
  <footer class="statusbar">
    <button class="sb-item" @click="showIgnoreHostsModal = true" title="Edit host filter">
      <ListFilter :size="13" :stroke-width="1.75" />
      <span class="sb-dot" :class="hostFilter.tone" />
      <span>{{ hostFilter.label }}</span>
    </button>

    <div class="sb-spacer" />

    <template v-if="showThrottleBtn">
      <button ref="throttleBtn" class="sb-item" :class="{ warn: throttleProfile !== 'None' }"
              @click="showThrottleMenu = !showThrottleMenu" title="Network throttling">
        <Gauge :size="13" :stroke-width="1.75" />
        <span>{{ throttleProfile === 'None' ? 'No Throttling' : throttleProfile }}</span>
        <ChevronDown :size="11" :stroke-width="2" class="dim" />
      </button>
      <GlassMenu v-model:open="showThrottleMenu" :anchor="throttleBtn" align="right" placement="top">
        <div class="gm-label">Network Throttling</div>
        <div v-for="o in throttleOptions" :key="o.label" class="gm-item" @click="throttleProfile = o.label">
          <span class="gm-check"><Check v-if="throttleProfile === o.label" :size="13" :stroke-width="2.5" /></span>
          <span>{{ o.label === 'None' ? 'No Throttling' : o.label }}</span>
          <span class="gm-hint">{{ o.speed }}</span>
        </div>
      </GlassMenu>
    </template>

    <button v-if="showBustCacheBtn" class="sb-item" :class="{ on: disableCache }"
            @click="disableCache = !disableCache" title="Strip caching headers from every request">
      <DatabaseZap :size="13" :stroke-width="1.75" />
      <span>No Cache</span>
      <span class="mini-switch" :class="{ on: disableCache }" />
    </button>

    <button v-if="showOsProxyBtn" class="sb-item" :class="{ on: macosProxyActive, loading: macosProxyLoading }"
            @click="toggleMacProxy()" :title="osProxyTitle">
      <Globe :size="13" :stroke-width="1.75" />
      <span>System Proxy</span>
      <span class="mini-switch" :class="{ on: macosProxyActive }" />
    </button>
  </footer>
</template>

<style scoped>
.statusbar {
  display: flex; align-items: center; gap: 2px;
  height: 28px; padding: 0 8px;
  flex-shrink: 0;
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-main);
  font-size: 11.5px; color: var(--fg-muted);
  user-select: none;
}
.sb-spacer { flex: 1; }

.sb-item {
  display: inline-flex; align-items: center; gap: 6px;
  height: 22px; padding: 0 8px;
  border: none; border-radius: 11px;
  background: transparent; color: inherit;
  font: inherit; cursor: default; white-space: nowrap;
  transition: background 0.12s, color 0.12s;
}
.sb-item:hover { background: var(--glass-hover); color: var(--fg-secondary); }
.sb-item.on { color: var(--accent); }
.sb-item.warn { color: var(--warning); }
.sb-item.loading { pointer-events: none; opacity: 0.6; }
.dim { opacity: 0.6; }

.sb-dot { width: 6px; height: 6px; border-radius: 50%; }
.sb-dot.all    { background: var(--success); }
.sb-dot.ignore { background: var(--warning); }
.sb-dot.allow  { background: var(--accent); }
.sb-dot.off    { background: var(--error); }

.mini-switch {
  position: relative; width: 22px; height: 13px;
  border-radius: 7px; background: var(--border);
  transition: background 0.2s var(--ease);
}
.mini-switch::after {
  content: ''; position: absolute; top: 1.5px; left: 1.5px;
  width: 10px; height: 10px; border-radius: 50%;
  background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,0.25);
  transition: transform 0.2s var(--ease);
}
.mini-switch.on { background: var(--accent); }
.mini-switch.on::after { transform: translateX(9px); }
</style>
