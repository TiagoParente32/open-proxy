<script setup>
import { onMounted, onUnmounted } from 'vue'
import { Keyboard } from '@lucide/vue'
import DialogShell from './DialogShell.vue'

const emit = defineEmits(['close'])
const isMac = window.electronAPI?.platform === 'darwin'

const mod  = isMac ? '⌘' : 'Ctrl'
const shft = isMac ? '⇧' : 'Shift'

// Each shortcut is a list of alternatives; each alternative is a list of keys,
// drawn as separate keycaps.
const SECTIONS = [
  {
    title: 'Proxy',
    items: [
      { keys: [[mod, shft, 'R']],  label: 'Toggle Recording' },
      { keys: [[mod, 'K']],        label: 'Clear Traffic' },
      { keys: [[mod, 'N']],        label: 'Compose Request' },
      { keys: [[mod, 'F']],        label: 'Focus Search' },
      ...(isMac ? [{ keys: [['⌃', '⌘', 'S']], label: 'Show / Hide Sidebar' }] : []),
    ],
  },
  {
    title: 'Tools',
    items: [
      { keys: [[mod, shft, 'M']],  label: 'Map Local' },
      { keys: [[mod, shft, 'E']],  label: 'Map Remote' },
      { keys: [[mod, shft, 'B']],  label: 'Breakpoints' },
      { keys: [[mod, shft, 'H']],  label: 'Highlight' },
      { keys: [[mod, shft, 'S']],  label: 'Scripts' },
      { keys: [[mod, shft, 'V']],  label: 'VPN Mode' },
    ],
  },
  {
    title: 'Navigation',
    items: [
      { keys: [['↑'], ['↓']],      label: 'Navigate requests' },
      { keys: [['Esc']],           label: 'Close modal / deselect' },
      { keys: [[mod, shft, '?']],  label: 'Show this reference' },
    ],
  },
]

const onKeyDown = (e) => {
  if (e.key === 'Escape') emit('close')
}

onMounted(()  => document.addEventListener('keydown', onKeyDown))
onUnmounted(() => document.removeEventListener('keydown', onKeyDown))
</script>

<template>
  <DialogShell title="Keyboard Shortcuts" subtitle="Work faster without leaving the keyboard"
               :icon="Keyboard" width="440px" @close="emit('close')">
    <section v-for="section in SECTIONS" :key="section.title" class="form-section">
      <h3 class="form-section-title">{{ section.title }}</h3>
      <div class="form-group">
        <div v-for="item in section.items" :key="item.label" class="form-row ks-row">
          <span class="ks-label">{{ item.label }}</span>
          <span class="ks-keys">
            <span v-for="(combo, i) in item.keys" :key="i" class="ks-combo">
              <kbd v-for="k in combo" :key="k" class="kbd">{{ k }}</kbd>
            </span>
          </span>
        </div>
      </div>
    </section>
  </DialogShell>
</template>

<style scoped>
.ks-row { min-height: 36px; }
.ks-label { flex: 1; min-width: 0; font-size: 12.5px; color: var(--fg-primary); }
.ks-keys { display: inline-flex; align-items: center; gap: 8px; }
.ks-combo { display: inline-flex; align-items: center; gap: 3px; }
</style>
