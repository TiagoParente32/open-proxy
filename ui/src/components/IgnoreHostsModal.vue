<script setup>
import { ref, computed, watch } from 'vue'
import { CircleCheck, Ban, ListFilter, Plus, Minus, Upload, Download, Trash2, Globe } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import { proxyIgnoreHosts, proxyAllowHosts, proxyHostFilterMode, syncProxyIgnoreHosts, setProxyHostFilterMode, exportHostFilter, importHostFilter } from '../store.js'

const props = defineProps({ show: Boolean })
const emit  = defineEmits(['close'])

const draftMode   = ref('allow')
const draftIgnore = ref('')
const draftAllow  = ref('')

const draft = computed({
  get: () => draftMode.value === 'ignore' ? draftIgnore.value : draftAllow.value,
  set: (val) => draftMode.value === 'ignore' ? (draftIgnore.value = val) : (draftAllow.value = val),
})

// Normalize: plain URLs/hostnames/wildcards → regex for mitmproxy
const normalizeEntry = (input) => {
  const s = input.trim()
  if (!s) return null
  if (/[\\()|+?[\]^${}]/.test(s)) return s   // already a regex — leave as-is
  // *.example.com → (.+\.)?example\.com
  if (s.startsWith('*.')) {
    const host = s.slice(2).replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].trim()
    return '(.+\\.)?' + host.replace(/\./g, '\\.')
  }
  let host = s.replace(/^https?:\/\//i, '').replace(/^\/\//, '')
  host = host.split('/')[0].split('?')[0].split('#')[0].split(':')[0].trim()
  if (!host) return null
  return host.replace(/\./g, '\\.')
}

// Prettify: convert stored regex back to user-friendly display
const prettifyPattern = (pattern) => {
  // (.+\.)?example\.com → *.example.com
  if (pattern.startsWith('(.+\\.)?')) {
    const rest      = pattern.slice('(.+\\.)?'.length)
    const unescaped = rest.replace(/\\\./g, '.')
    if (!/[\\()|+?[\]^${}*]/.test(unescaped)) return '*.' + unescaped
  }
  // api\.example\.com → api.example.com
  const unescaped = pattern.replace(/\\\./g, '.')
  if (!/[\\()|+?[\]^${}*]/.test(unescaped)) return unescaped
  return pattern
}

const PRESETS = [
  { label: 'Google APIs',        value: '*.googleapis.com' },
  { label: 'Google Play Store',  value: '*.play.google.com' },
  { label: 'Apple Push (APNS)',  value: '*.push.apple.com' },
  { label: 'Firebase',           value: '*.firebaseio.com' },
  { label: 'Crashlytics',        value: '*.crashlytics.com' },
  { label: 'Apple CDN',          value: '*.apple.com' },
]

watch(() => props.show, (open) => {
  if (open) {
    draftIgnore.value = proxyIgnoreHosts.value.map(prettifyPattern).join('\n')
    draftAllow.value  = proxyAllowHosts.value.map(prettifyPattern).join('\n')
    draftMode.value   = proxyHostFilterMode.value
  }
})

// Auto-save each list independently (debounced)
let _timerIgnore = null, _timerAllow = null
watch(draftIgnore, () => {
  clearTimeout(_timerIgnore)
  _timerIgnore = setTimeout(() => {
    syncProxyIgnoreHosts(draftIgnore.value.split('\n').map(normalizeEntry).filter(Boolean), 'ignore')
  }, 500)
})
watch(draftAllow, () => {
  clearTimeout(_timerAllow)
  _timerAllow = setTimeout(() => {
    syncProxyIgnoreHosts(draftAllow.value.split('\n').map(normalizeEntry).filter(Boolean), 'allow')
  }, 500)
})

// Mode tab switch: update active mode immediately (no list data change)
watch(draftMode, (mode) => setProxyHostFilterMode(mode))

const addPreset = (value) => {
  const lines = draft.value.split('\n').map(l => l.trim()).filter(Boolean)
  if (!lines.includes(value)) lines.push(value)
  draft.value = lines.join('\n')
}

const clear = () => { draft.value = '' }

// Row view of the draft (one pattern per non-empty line). Edits rewrite the
// same newline-separated draft, so auto-save and normalisation are unchanged.
const lines = computed(() => draft.value.split('\n').map(l => l.trim()).filter(Boolean))
const setLines = (arr) => { draft.value = arr.join('\n') }
const updateLine = (i, val) => {
  const arr = [...lines.value]
  const parts = val.split(/[\s,]+/).map(l => l.trim()).filter(Boolean)
  arr.splice(i, 1, ...parts)
  setLines(arr)
}
const removeLine = (i) => setLines(lines.value.filter((_, j) => j !== i))

const newEntry = ref('')
const addEntry = () => {
  const parts = newEntry.value.split(/[\s,]+/).map(l => l.trim()).filter(Boolean)
  if (!parts.length) return
  const arr = [...lines.value]
  for (const p of parts) if (!arr.includes(p)) arr.push(p)
  setLines(arr)
  newEntry.value = ''
}
const onPaste = (e) => {
  // Pasting a multi-line list adds every line at once
  const text = e.clipboardData?.getData('text') || ''
  if (!/[\n,]/.test(text.trim())) return
  e.preventDefault()
  newEntry.value = text
  addEntry()
}

const importFilter = async () => {
  await importHostFilter()
  draftIgnore.value = proxyIgnoreHosts.value.map(prettifyPattern).join('\n')
  draftAllow.value  = proxyAllowHosts.value.map(prettifyPattern).join('\n')
  draftMode.value   = proxyHostFilterMode.value
}
</script>

<template>
  <DialogShell :open="show" @close="emit('close')" title="Host Filter"
               subtitle="Choose which hosts OpenProxy intercepts" :icon="ListFilter" width="560px">

    <section class="form-section">
      <h3 class="form-section-title">Filter mode</h3>
      <div class="ih-modes" role="radiogroup">
        <button class="card selectable ih-mode" :class="{ active: draftMode === 'allow' }"
                role="radio" :aria-checked="draftMode === 'allow'" @click="draftMode = 'allow'">
          <span class="ih-mode-icon allow"><CircleCheck :size="18" :stroke-width="2" /></span>
          <span class="ih-mode-text">
            <span class="ih-mode-title">Allow</span>
            <span class="ih-mode-sub"><strong>Only</strong> the listed hosts are intercepted</span>
          </span>
        </button>
        <button class="card selectable ih-mode" :class="{ active: draftMode === 'ignore' }"
                role="radio" :aria-checked="draftMode === 'ignore'" @click="draftMode = 'ignore'">
          <span class="ih-mode-icon ignore"><Ban :size="18" :stroke-width="2" /></span>
          <span class="ih-mode-text">
            <span class="ih-mode-title">Ignore</span>
            <span class="ih-mode-sub">Intercept everything <strong>except</strong> the listed hosts</span>
          </span>
        </button>
      </div>
      <p class="form-hint" v-if="draftMode === 'ignore'">
        Use this to let specific apps through untouched (certificate pinning, proprietary protocols, etc.).
      </p>
      <p class="form-hint" v-else>
        All other traffic passes through silently. Great for focusing on one app while everything else works normally.
      </p>
    </section>

    <section class="form-section">
      <h3 class="form-section-title">{{ draftMode === 'ignore' ? 'Ignored hosts' : 'Allowed hosts' }}</h3>
      <div class="form-group">
        <div v-for="(line, i) in lines" :key="draftMode + i + line" class="form-row ih-row">
          <Globe :size="14" class="ih-row-icon" />
          <input class="ih-row-input" :value="line" spellcheck="false"
                 @change="updateLine(i, $event.target.value)" @keydown.enter="$event.target.blur()" />
          <button class="btn sm icon btn-plain danger" title="Remove" @click="removeLine(i)">
            <Minus :size="14" :stroke-width="2.2" />
          </button>
        </div>
        <div v-if="!lines.length" class="form-row ih-empty">
          No hosts yet — {{ draftMode === 'ignore' ? 'everything is intercepted.' : 'add one below.' }}
        </div>
        <div class="form-row ih-add">
          <input v-model="newEntry" class="input mono" spellcheck="false"
                 placeholder="api.example.com, *.example.com or a regex"
                 @keydown.enter.prevent="addEntry" @paste="onPaste" />
          <button class="btn sm btn-tinted" :disabled="!newEntry.trim()" @click="addEntry">
            <Plus :size="13" :stroke-width="2.2" /> Add
          </button>
        </div>
      </div>
      <p class="form-hint">Enter hostnames or URLs, or use <code class="ih-code">*.example.com</code> to match all subdomains.</p>
    </section>

    <section class="form-section">
      <h3 class="form-section-title">Quick add</h3>
      <div class="ih-presets">
        <button v-for="p in PRESETS" :key="p.value" class="btn sm" :title="p.value" @click="addPreset(p.value)">
          <Plus :size="12" :stroke-width="2.2" /> {{ p.label }}
        </button>
      </div>
    </section>

    <template #footer>
      <button class="btn btn-plain danger" :disabled="!lines.length" @click="clear">
        <Trash2 :size="13" /> Clear all
      </button>
      <div class="spacer" />
      <button class="btn" @click="exportHostFilter"><Upload :size="13" /> Export</button>
      <button class="btn" @click="importFilter"><Download :size="13" /> Import</button>
      <button class="btn btn-primary" @click="emit('close')">Done</button>
    </template>
  </DialogShell>
</template>

<style scoped>
.ih-modes { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.ih-mode {
  display: flex; align-items: flex-start; gap: 10px;
  border: none; font: inherit; text-align: left; color: var(--fg-primary);
  padding: 12px;
}
.ih-mode-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; flex-shrink: 0; border-radius: 9px;
  background: var(--glass-pressed); color: var(--fg-muted);
  transition: background 0.12s, color 0.12s;
}
.ih-mode.active .ih-mode-icon.allow  { background: var(--success-muted); color: var(--success); }
.ih-mode.active .ih-mode-icon.ignore { background: var(--error-muted);   color: var(--error); }
.ih-mode-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ih-mode-title { font-size: 13px; font-weight: 600; }
.ih-mode-sub { font-size: 11.5px; color: var(--fg-muted); line-height: 1.4; }
.ih-mode-sub strong { color: var(--fg-secondary); font-weight: 600; }

.ih-row { gap: 8px; min-height: 36px; padding: 4px 6px 4px 12px; }
.ih-row-icon { flex-shrink: 0; color: var(--fg-muted); }
.ih-row-input {
  flex: 1; min-width: 0; height: 26px; padding: 0 6px; margin-left: -6px;
  border: none; border-radius: 6px; outline: none; background: transparent;
  color: var(--fg-primary); font-family: var(--font-mono); font-size: 12px;
}
.ih-row-input:focus { background: var(--bg-input); box-shadow: var(--focus-ring); }
.ih-empty { font-size: 12px; color: var(--fg-muted); }
.ih-add { gap: 8px; padding: 8px 8px 8px 12px; }

.ih-presets { display: flex; flex-wrap: wrap; gap: 6px; }
.ih-code {
  font-family: var(--font-mono); font-size: 11px;
  padding: 1px 5px; border-radius: 4px; background: var(--glass-pressed); color: var(--fg-secondary);
}
</style>
