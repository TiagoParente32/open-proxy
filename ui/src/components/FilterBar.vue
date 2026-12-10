<script setup>
import { ref, computed } from 'vue'
import { Star, ChevronDown, Check, RotateCcw } from '@lucide/vue'
import GlassMenu from './GlassMenu.vue'
import { activeChips } from '../store.js'

const types = ['All', 'JSON', 'Form', 'XML', 'JS', 'CSS', 'GraphQL', 'Document', 'Media']
const protocols = [
  { key: 'All', label: 'Any Protocol' }, null,
  { key: 'HTTP', label: 'HTTP' }, { key: 'HTTPS', label: 'HTTPS' }, { key: 'WS', label: 'WebSocket' },
]
const statuses = [
  { key: 'All', label: 'Any Status' }, null,
  { key: '1xx', label: '1xx Informational' }, { key: '2xx', label: '2xx Success' },
  { key: '3xx', label: '3xx Redirect' }, { key: '4xx', label: '4xx Client Error' }, { key: '5xx', label: '5xx Server Error' },
]
const colors = ['red', 'orange', 'yellow', 'green', 'blue', 'purple']
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

const protoBtn = ref(null);  const protoOpen = ref(false)
const statusBtn = ref(null); const statusOpen = ref(false)
const colorBtn = ref(null);  const colorOpen = ref(false)

const set = (k, v) => { activeChips.value[k] = v }

const protoLabel = computed(() => activeChips.value.protocol === 'All' ? 'Protocol' : (protocols.find(p => p?.key === activeChips.value.protocol)?.label ?? activeChips.value.protocol))
const statusLabel = computed(() => activeChips.value.status === 'All' ? 'Status' : activeChips.value.status)

const anyActive = computed(() => {
  const c = activeChips.value
  return c.type !== 'All' || c.protocol !== 'All' || c.status !== 'All' || c.color !== 'All' || c.starred
})
const resetAll = () => {
  activeChips.value = { ...activeChips.value, type: 'All', protocol: 'All', status: 'All', color: 'All', starred: false }
}
</script>

<template>
  <div class="filters">
    <div class="type-tabs">
      <button v-for="t in types" :key="t" class="tab" :class="{ active: activeChips.type === t }" @click="set('type', t)">
        {{ t }}
      </button>
    </div>

    <div class="pickers">
      <button ref="protoBtn" class="picker" :class="{ set: activeChips.protocol !== 'All' }" @click="protoOpen = !protoOpen">
        {{ protoLabel }} <ChevronDown :size="11" :stroke-width="2.25" />
      </button>
      <GlassMenu v-model:open="protoOpen" :anchor="protoBtn" align="right">
        <template v-for="(p, i) in protocols" :key="i">
          <div v-if="!p" class="gm-sep" />
          <div v-else class="gm-item" @click="set('protocol', p.key)">
            <span class="gm-check"><Check v-if="activeChips.protocol === p.key" :size="13" :stroke-width="2.5" /></span>{{ p.label }}
          </div>
        </template>
      </GlassMenu>

      <button ref="statusBtn" class="picker" :class="{ set: activeChips.status !== 'All' }" @click="statusOpen = !statusOpen">
        {{ statusLabel }} <ChevronDown :size="11" :stroke-width="2.25" />
      </button>
      <GlassMenu v-model:open="statusOpen" :anchor="statusBtn" align="right">
        <template v-for="(s, i) in statuses" :key="i">
          <div v-if="!s" class="gm-sep" />
          <div v-else class="gm-item" @click="set('status', s.key)">
            <span class="gm-check"><Check v-if="activeChips.status === s.key" :size="13" :stroke-width="2.5" /></span>{{ s.label }}
          </div>
        </template>
      </GlassMenu>

      <button ref="colorBtn" class="picker" :class="{ set: activeChips.color !== 'All' }" @click="colorOpen = !colorOpen" title="Filter by colour tag">
        <span v-if="activeChips.color !== 'All'" class="swatch" :class="activeChips.color" />
        <span v-else class="swatch rainbow" />
        <ChevronDown :size="11" :stroke-width="2.25" />
      </button>
      <GlassMenu v-model:open="colorOpen" :anchor="colorBtn" align="right">
        <div class="gm-item" @click="set('color', 'All')">
          <span class="gm-check"><Check v-if="activeChips.color === 'All'" :size="13" :stroke-width="2.5" /></span>Any Colour
        </div>
        <div class="gm-sep" />
        <div v-for="c in colors" :key="c" class="gm-item" @click="set('color', c)">
          <span class="gm-check"><Check v-if="activeChips.color === c" :size="13" :stroke-width="2.5" /></span>
          <span class="swatch" :class="c" />{{ cap(c) }}
        </div>
      </GlassMenu>

      <button class="picker icon" :class="{ starred: activeChips.starred }" @click="activeChips.starred = !activeChips.starred"
              :title="activeChips.starred ? 'Showing starred only' : 'Show starred only'">
        <Star :size="13" :stroke-width="2" :fill="activeChips.starred ? 'currentColor' : 'none'" />
      </button>

      <button v-if="anyActive" class="picker icon" @click="resetAll" title="Clear all filters">
        <RotateCcw :size="13" :stroke-width="2" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.filters {
  display: flex; align-items: center; gap: 8px;
  flex: 1; min-width: 0;
  user-select: none;
}

.type-tabs {
  display: flex; align-items: center; gap: 2px;
  flex: 1; min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
  /* overflow-x also clips vertically: leave room for the active tab's shadow
     without changing the bar's height. */
  padding: 4px 3px; margin: -4px -3px;
}
.type-tabs::-webkit-scrollbar { display: none; }

.tab {
  height: 26px; padding: 0 10px;
  border: none; border-radius: 13px;
  background: transparent; color: var(--fg-muted);
  font: inherit; font-size: 12px; font-weight: 500;
  white-space: nowrap; cursor: default;
  transition: background 0.12s, color 0.12s;
}
.tab:hover { color: var(--fg-primary); background: var(--glass-hover); }
.tab.active { color: var(--fg-primary); background: var(--segment-selected); box-shadow: var(--shadow-sm); }

.pickers { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
.picker {
  display: inline-flex; align-items: center; gap: 4px;
  height: 26px; padding: 0 8px 0 10px;
  border: 0.5px solid var(--border); border-radius: 13px;
  background: var(--bg-input); color: var(--fg-secondary);
  font: inherit; font-size: 12px; font-weight: 500;
  white-space: nowrap; cursor: default;
  transition: background 0.12s, border-color 0.12s, color 0.12s;
}
.picker:hover { background: var(--glass-hover); }
.picker svg { opacity: 0.6; }
.picker.set { color: var(--accent); border-color: var(--accent-border); background: var(--accent-muted); }
.picker.set svg { opacity: 1; }
.picker.icon { width: 26px; padding: 0; justify-content: center; }
.picker.icon svg { opacity: 0.8; }
.picker.starred { color: var(--warning); border-color: var(--warning); background: var(--warning-muted); }

.swatch {
  display: inline-block; width: 10px; height: 10px; border-radius: 50%;
  box-shadow: inset 0 0 0 0.5px rgba(0,0,0,0.2);
}
.swatch.rainbow { background: conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #007aff, #af52de, #ff3b30); }
.swatch.red    { background: #ff3b30; }
.swatch.orange { background: #ff9500; }
.swatch.yellow { background: #ffcc00; }
.swatch.green  { background: #34c759; }
.swatch.blue   { background: #007aff; }
.swatch.purple { background: #af52de; }
</style>
