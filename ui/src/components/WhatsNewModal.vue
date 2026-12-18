<script setup>
/**
 * "What's New": the changelog entries for the versions a user just moved
 * through, shown once on the first launch after an update (see App.vue), and
 * on demand from Help › What's New… with the latest few releases.
 */
import { computed } from 'vue'
import { Sparkles, ExternalLink } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import { renderInline } from '../changelog'

const props = defineProps({
  entries: { type: Array, required: true },   // parseChangelog() entries, newest first
  from: { type: String, default: '' },        // the version updated from, if known
  current: { type: String, required: true },
})
const emit = defineEmits(['close'])

const subtitle = computed(() =>
  props.from ? `Updated from ${props.from} to ${props.current}` : `You're on version ${props.current}`
)

// Links in the notes open in the browser, not in the app window.
const onClick = (e) => {
  const a = e.target.closest('a[data-href]')
  if (!a) return
  e.preventDefault()
  window.electronAPI?.openExternal(a.dataset.href)
}

const openReleases = () =>
  window.electronAPI?.openExternal('https://github.com/TiagoParente32/open-proxy/releases')
</script>

<template>
  <DialogShell title="What's New" :subtitle="subtitle" :icon="Sparkles" width="480px" @close="emit('close')">
    <div class="wn-list" @click="onClick">
      <section v-for="e in entries" :key="e.version" class="wn-entry">
        <header class="wn-entry-head">
          <span class="badge" :class="{ accent: e.version === current }">{{ e.version }}</span>
          <span v-if="e.date" class="wn-date">{{ e.date }}</span>
        </header>
        <ul v-if="e.items.length" class="wn-items">
          <li v-for="(item, i) in e.items" :key="i" v-html="renderInline(item)"></li>
        </ul>
        <p v-else class="wn-empty">Fixes and behind-the-scenes improvements.</p>
      </section>
    </div>
    <template #footer>
      <button class="btn btn-plain" @click="openReleases">All releases<ExternalLink :size="12" :stroke-width="2" /></button>
      <span class="spacer" />
      <button class="btn btn-primary" @click="emit('close')">Continue</button>
    </template>
  </DialogShell>
</template>

<style scoped>
.wn-list { display: flex; flex-direction: column; gap: 16px; max-height: 52vh; overflow-y: auto; }
.wn-entry-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.wn-date { font-size: 11.5px; color: var(--fg-muted); }
.wn-items { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 5px; }
.wn-items li { font-size: 13px; line-height: 1.45; color: var(--fg-primary); }
.wn-items li::marker { color: var(--fg-muted); }
.wn-items :deep(code) {
  font-family: var(--font-mono); font-size: 12px;
  padding: 0 4px; border-radius: 4px; background: var(--glass-hover);
}
.wn-items :deep(a) { color: var(--accent); text-decoration: none; cursor: pointer; }
.wn-items :deep(a:hover) { text-decoration: underline; }
.wn-empty { margin: 0; font-size: 13px; color: var(--fg-muted); }
</style>
