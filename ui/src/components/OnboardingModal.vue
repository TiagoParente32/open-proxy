<script setup>
import { ref, computed, watch } from 'vue'
import { syncProxyIgnoreHosts, sortOrder, disableCache, proxyHostFilterMode, proxyIgnoreHosts, proxyAllowHosts } from '../store.js'
import { themes, applyTheme, currentThemeId } from '../composables/useTheme.js'
import {
  Check, CircleCheck, TriangleAlert, Crosshair, Globe, Network, ListFilter,
  SlidersHorizontal, ArrowUp, ArrowDown, Plus, ArrowRight,
} from '@lucide/vue'
import DialogShell from './DialogShell.vue'

const props = defineProps({ appVersion: String, prefill: Boolean })
const emit = defineEmits(['done'])

const TOTAL_STEPS = 4
const step = ref(1)

const selectedTheme = ref(currentThemeId.value)
const pickTheme = (id) => { selectedTheme.value = id; applyTheme(id) }

const selected = ref(props.prefill ? proxyHostFilterMode.value : null)

// Add hosts (Selective Interception only — "Intercept Everything" skips this step,
// but the underlying ignore-list draft still tracks any existing exclusions so finishing
// onboarding without touching this step doesn't silently wipe them out).
const draft = ref(props.prefill
  ? (proxyHostFilterMode.value === 'allow' ? proxyAllowHosts.value : proxyIgnoreHosts.value).join('\n')
  : '')
// Keep the draft in sync with whichever host list belongs to the newly chosen
// mode, so switching between modes on step 2 never mixes up or silently
// discards previously-saved hosts.
watch(selected, (mode) => {
  if (!props.prefill) { draft.value = ''; return }
  draft.value = (mode === 'allow' ? proxyAllowHosts.value : proxyIgnoreHosts.value).join('\n')
})
const normalizeEntry = (input) => {
  const s = input.trim()
  if (!s) return null
  if (/[\\()|+?[\]^${}]/.test(s)) return s
  if (s.startsWith('*.')) {
    const host = s.slice(2).replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].trim()
    return '(.+\\.)?' + host.replace(/\./g, '\\.')
  }
  let host = s.replace(/^https?:\/\//i, '').replace(/^\/\//, '')
  host = host.split('/')[0].split('?')[0].split('#')[0].split(':')[0].trim()
  if (!host) return null
  return host.replace(/\./g, '\\.')
}
const PRESETS = [
  { label: 'Google APIs',       value: '*.googleapis.com' },
  { label: 'Google Play Store', value: '*.play.google.com' },
  { label: 'Firebase',          value: '*.firebaseio.com' },
  { label: 'Apple Push (APNS)', value: '*.push.apple.com' },
  { label: 'Crashlytics',       value: '*.crashlytics.com' },
]
const addPreset = (value) => {
  const lines = draft.value.split('\n').map(l => l.trim()).filter(Boolean)
  if (!lines.includes(value)) lines.push(value)
  draft.value = lines.join('\n')
}
const draftHosts = computed(() => draft.value.split('\n').map(l => l.trim()).filter(Boolean))
// Selective Interception only intercepts listed hosts, so it needs at least
// one — otherwise nothing would ever be intercepted, which isn't a state a
// user would knowingly want to finish onboarding in.
const needsHost = computed(() => selected.value === 'allow' && draftHosts.value.length === 0)

const selectedSortOrder = ref(props.prefill ? sortOrder.value : 'desc')
const enableNoCache = ref(props.prefill ? disableCache.value : false)

const canProceed = computed(() => {
  if (step.value === 2) return selected.value !== null
  if (step.value === 3) return !needsHost.value
  return true
})
// "Intercept Everything" has nothing to configure on step 3 (no hosts
// required), so jump straight from step 2 to step 4 for that mode.
const goNext = () => {
  if (!canProceed.value) return
  if (step.value === 2 && selected.value === 'ignore') { step.value = 4; return }
  if (step.value < TOTAL_STEPS) step.value++
}
const goBack = () => {
  if (step.value === 4 && selected.value === 'ignore') { step.value = 2; return }
  if (step.value > 1) step.value--
}

const finish = () => {
  sortOrder.value = selectedSortOrder.value
  disableCache.value = enableNoCache.value
  const raw   = draft.value.split('\n').map(l => l.trim()).filter(Boolean)
  const hosts = raw.map(normalizeEntry).filter(Boolean)
  syncProxyIgnoreHosts(hosts, selected.value || 'ignore')
  localStorage.setItem('openproxyOnboardingVersion', props.appVersion)
  localStorage.setItem('openproxyOnboardingDone', '1')
  emit('done')
}

// Exposed so the app-level Escape handler can treat dismissing early the same
// as clicking through: whatever was picked (or the defaults for steps never
// reached) is saved, and onboarding is marked done so it won't reappear.
defineExpose({ finish })

// ── Presentation helpers ──
// Dots for the visible steps only: "Intercept Everything" skips step 3.
const visibleSteps = computed(() => (selected.value === 'ignore' ? [1, 2, 4] : [1, 2, 3, 4]))

// Mini-window previews. "System" is drawn half Light / half Dark.
const previewOf = (id) => themes.find(th => th.id === id)?.preview
const pvStyle = (p) => p ? { '--pv-bg': p.bg, '--pv-side': p.sidebar, '--pv-accent': p.accent } : null

const STEP_HEADERS = {
  2: { icon: Network,           title: 'Choose an interception mode', subtitle: 'How would you like to intercept traffic?' },
  3: { icon: ListFilter,        title: 'Add hosts to intercept',      subtitle: 'Only these hosts will be intercepted. Add the apps you want to debug.' },
  4: { icon: SlidersHorizontal, title: 'Quick settings',              subtitle: 'Set your defaults — all of these can be changed later from the toolbar.' },
}
const header = computed(() => STEP_HEADERS[step.value])

</script>

<template>
  <!-- Escape is handled in App.vue (it calls finish()), so the sheet has no close button. -->
  <DialogShell title="Welcome to OpenProxy" width="640px" centered persistent :closable="false"
               dialog-class="ob-sheet">
    <template #header>
      <template v-if="step === 1">
        <img src="/icon.png" alt="" class="ob-app-icon" draggable="false" />
        <div class="dlg-titles">
          <h1 class="ob-title">Welcome to OpenProxy</h1>
          <p class="ob-subtitle">Start by picking a theme. You can always change it later.</p>
        </div>
      </template>
      <template v-else>
        <span class="dlg-icon lg"><component :is="header.icon" :size="26" :stroke-width="2" /></span>
        <div class="dlg-titles">
          <h2 class="ob-title sm">{{ header.title }}</h2>
          <p class="ob-subtitle">{{ header.subtitle }}</p>
        </div>
      </template>
    </template>

    <div class="ob-body">
      <!-- ── STEP 1: Choose theme ── -->
      <div v-if="step === 1" class="ob-theme-grid">
        <button
          v-for="theme in themes"
          :key="theme.id"
          type="button"
          class="card selectable ob-theme"
          :class="{ active: selectedTheme === theme.id }"
          @click="pickTheme(theme.id)"
        >
          <div class="ob-pv-frame">
            <template v-if="theme.auto">
              <div class="ob-pv" :style="pvStyle(previewOf('light'))"><span class="ob-pv-side" /><span class="ob-pv-main"><i /><i class="acc" /><i /></span></div>
              <div class="ob-pv ob-pv-right" :style="pvStyle(previewOf('dark'))"><span class="ob-pv-side" /><span class="ob-pv-main"><i /><i class="acc" /><i /></span></div>
            </template>
            <div v-else class="ob-pv" :style="pvStyle(theme.preview)"><span class="ob-pv-side" /><span class="ob-pv-main"><i /><i class="acc" /><i /></span></div>
          </div>
          <span class="ob-theme-name">
            {{ theme.name }}
            <CircleCheck v-if="selectedTheme === theme.id" :size="13" :stroke-width="2.25" class="ob-check-inline" />
          </span>
        </button>
      </div>

      <!-- ── STEP 2: Intercept mode ── -->
      <template v-else-if="step === 2">
        <div class="ob-cards">
          <button type="button" class="card selectable ob-card" :class="{ active: selected === 'allow' }" @click="selected = 'allow'">
            <CircleCheck v-if="selected === 'allow'" class="ob-card-check" :size="18" :stroke-width="2.25" />
            <span class="ob-card-icon"><Crosshair :size="18" :stroke-width="2" /></span>
            <span class="ob-card-title">Allow Mode</span>
            <span class="ob-card-desc">Only hosts you add are intercepted. Everything else passes through untouched.</span>
            <ul class="ob-pros">
              <li><Check :size="12" :stroke-width="2.5" />Other apps keep working normally</li>
              <li><Check :size="12" :stroke-width="2.5" />Best for debugging specific apps</li>
              <li><Check :size="12" :stroke-width="2.5" />No global cert trust needed</li>
            </ul>
          </button>

          <button type="button" class="card selectable ob-card" :class="{ active: selected === 'ignore' }" @click="selected = 'ignore'">
            <CircleCheck v-if="selected === 'ignore'" class="ob-card-check" :size="18" :stroke-width="2.25" />
            <span class="ob-card-icon"><Globe :size="18" :stroke-width="2" /></span>
            <span class="ob-card-title">Ignore Mode</span>
            <span class="ob-card-desc">All traffic goes through the proxy, except any hosts you add. Apps that don't trust the certificate may fail to connect.</span>
            <ul class="ob-pros">
              <li><Check :size="12" :stroke-width="2.5" />See all requests from all apps</li>
              <li><Check :size="12" :stroke-width="2.5" />Best for full traffic inspection</li>
              <li class="con"><TriangleAlert :size="12" :stroke-width="2.25" />Some apps may break</li>
            </ul>
          </button>
        </div>

        <p class="form-hint ob-center">You can change this any time from the <strong>Proxy</strong> menu, or the Host Filter panel in the sidebar.</p>
      </template>

      <!-- ── STEP 3: Add hosts (Selective Interception only) ── -->
      <template v-else-if="step === 3">
        <div class="form-section">
          <h3 class="form-section-title">Quick add</h3>
          <div class="ob-presets">
            <button v-for="p in PRESETS" :key="p.value" type="button" class="btn sm" @click="addPreset(p.value)">
              <Plus :size="12" :stroke-width="2.5" />{{ p.label }}
            </button>
          </div>
        </div>

        <div class="form-section">
          <h3 class="form-section-title">Hosts</h3>
          <textarea
            v-model="draft"
            class="textarea mono ob-textarea"
            placeholder="api.example.com&#10;https://app.myservice.com&#10;*.mycompany.com"
            spellcheck="false"
          />
          <p class="form-hint">
            Enter hostnames, URLs, or use <code class="ob-code">*.example.com</code> to match all subdomains.
          </p>
        </div>

        <div v-if="needsHost" class="notice warning ob-notice">
          <TriangleAlert :size="14" :stroke-width="2.25" />
          <span>Add at least one host — Allow Mode only intercepts hosts you list here.</span>
        </div>
      </template>

      <!-- ── STEP 4: Quick settings ── -->
      <template v-else>
        <div class="form-section">
          <h3 class="form-section-title">Request order</h3>
          <div class="ob-cards">
            <button type="button" class="card selectable ob-card sm" :class="{ active: selectedSortOrder === 'desc' }" @click="selectedSortOrder = 'desc'">
              <CircleCheck v-if="selectedSortOrder === 'desc'" class="ob-card-check" :size="16" :stroke-width="2.25" />
              <span class="ob-card-icon"><ArrowUp :size="16" :stroke-width="2.25" /></span>
              <span class="ob-card-title">Newest First</span>
              <span class="ob-card-desc">Latest requests appear at the top.</span>
            </button>
            <button type="button" class="card selectable ob-card sm" :class="{ active: selectedSortOrder === 'asc' }" @click="selectedSortOrder = 'asc'">
              <CircleCheck v-if="selectedSortOrder === 'asc'" class="ob-card-check" :size="16" :stroke-width="2.25" />
              <span class="ob-card-icon"><ArrowDown :size="16" :stroke-width="2.25" /></span>
              <span class="ob-card-title">Oldest First</span>
              <span class="ob-card-desc">Requests build up from the top down.</span>
            </button>
          </div>
        </div>

        <div class="form-section">
          <h3 class="form-section-title">No Cache</h3>
          <div class="form-group">
            <div class="form-row ob-toggle-row" @click="enableNoCache = !enableNoCache">
              <span class="form-label">
                Disable caching
                <span class="form-label-sub">Forces every request to bypass the browser and server cache. Useful for always seeing the latest responses during testing.</span>
              </span>
              <span class="switch" :class="{ on: enableNoCache }" role="switch" :aria-checked="enableNoCache" />
            </div>
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <div class="steps" aria-hidden="true">
        <span v-for="s in visibleSteps" :key="s" class="step-dot" :class="{ active: s === step, done: s < step }" />
      </div>
      <div class="spacer" />
      <button v-if="step > 1" class="btn lg" @click="goBack">Back</button>
      <button v-if="step < 4" class="btn btn-primary lg" :disabled="!canProceed" @click="goNext">
        Continue
      </button>
      <button v-else class="btn btn-primary lg" @click="finish">
        Get Started<ArrowRight :size="15" :stroke-width="2.25" />
      </button>
    </template>
  </DialogShell>
</template>

<style scoped>
/* Header */
.ob-app-icon { width: 88px; height: 88px; margin: -6px 0 -4px; user-select: none; -webkit-user-drag: none; }
.ob-title { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.02em; color: var(--fg-primary); }
.ob-title.sm { font-size: 18px; font-weight: 650; }
.ob-subtitle { margin: 4px 0 0; font-size: 13px; line-height: 1.5; color: var(--fg-muted); }

.ob-body { padding: 14px 12px 6px; }
.ob-center { text-align: center; margin-top: 14px; }
.ob-center strong { color: var(--fg-secondary); font-weight: 600; }

/* Step 1 — theme tiles */
.ob-theme-grid { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
.ob-theme {
  width: calc((100% - 30px) / 4);
  display: flex; flex-direction: column; align-items: stretch; gap: 8px;
  padding: 8px 8px 9px; border: none; font: inherit; color: inherit; text-align: center;
}
.ob-pv-frame {
  position: relative; height: 70px; border-radius: 8px; overflow: hidden;
  box-shadow: 0 0 0 0.5px var(--border), 0 1px 3px rgba(0, 0, 0, 0.12);
}
.ob-pv { position: absolute; inset: 0; display: flex; background: var(--pv-bg); }
.ob-pv-right { clip-path: inset(0 0 0 50%); }
.ob-pv-side { width: 30%; background: var(--pv-side); position: relative; }
/* traffic lights */
.ob-pv-side::before {
  content: ''; position: absolute; top: 6px; left: 6px;
  width: 4px; height: 4px; border-radius: 50%;
  background: #ff5f57; box-shadow: 6px 0 0 #febc2e, 12px 0 0 #28c840;
}
.ob-pv-main { flex: 1; display: flex; flex-direction: column; gap: 5px; padding: 18px 8px 0; }
.ob-pv-main i {
  display: block; height: 5px; border-radius: 3px;
  background: color-mix(in srgb, var(--pv-bg) 80%, #8e8e93);
}
.ob-pv-main i:nth-child(3) { width: 70%; }
.ob-pv-main i.acc { width: 55%; background: var(--pv-accent); }
.ob-theme-name {
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  font-size: 12px; font-weight: 600; color: var(--fg-primary);
}
.ob-check-inline { color: var(--accent); }

/* Selectable option cards */
.ob-cards { display: flex; gap: 12px; }
.ob-card {
  position: relative; flex: 1; min-width: 0;
  display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
  padding: 16px; border: none; font: inherit; color: inherit; text-align: left;
}
.ob-card.sm { padding: 12px 14px; gap: 4px; }
.ob-card-check { position: absolute; top: 12px; right: 12px; color: var(--accent); }
.ob-card-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; margin-bottom: 4px; border-radius: 9px;
  background: var(--accent-muted); color: var(--accent);
}
.ob-card.sm .ob-card-icon { width: 28px; height: 28px; border-radius: 8px; }
.ob-card-title { font-size: 13.5px; font-weight: 650; color: var(--fg-primary); }
.ob-card-desc { font-size: 12px; line-height: 1.5; color: var(--fg-muted); }
.ob-card.sm .ob-card-desc { font-size: 11.5px; }
.ob-pros { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.ob-pros li { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--fg-secondary); }
.ob-pros li svg { flex-shrink: 0; color: var(--success); }
.ob-pros li.con, .ob-pros li.con svg { color: var(--warning); }

/* Step 3 */
.ob-presets { display: flex; flex-wrap: wrap; gap: 6px; }
.ob-textarea { min-height: 110px; }
.ob-code {
  padding: 1px 5px; border-radius: 4px;
  font-family: var(--font-mono); font-size: 10.5px;
  background: var(--glass-pressed); color: var(--fg-secondary);
}
.ob-notice { margin-top: 12px; }

/* Step 4 */
.ob-toggle-row { padding: 10px 14px; cursor: default; }
.ob-toggle-row .form-label { flex: 1; font-weight: 500; }
.ob-toggle-row .form-label-sub { margin-top: 3px; line-height: 1.45; font-weight: 400; }
</style>
