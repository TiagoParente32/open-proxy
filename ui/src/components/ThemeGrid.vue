<script setup>
import { CircleCheck } from '@lucide/vue'
import { themes, applyTheme, currentThemeId } from '../composables/useTheme.js'

// Preview tiles for every theme; picking one applies it straight away.
// Shared by onboarding's first step and the Themes window.
const previewOf = (id) => themes.find(th => th.id === id)?.preview
const pvStyle = (p) => p ? { '--pv-bg': p.bg, '--pv-side': p.sidebar, '--pv-accent': p.accent, ...(p.accent2 && { '--pv-accent2': p.accent2 }) } : null
</script>

<template>
  <div class="tg-grid">
    <button
      v-for="theme in themes"
      :key="theme.id"
      type="button"
      class="card selectable tg-theme"
      :class="{ active: currentThemeId === theme.id }"
      @click="applyTheme(theme.id)"
    >
      <div class="tg-pv-frame">
        <!-- System: half Light, half Dark -->
        <template v-if="theme.auto">
          <div class="tg-pv" :style="pvStyle(previewOf('light'))"><span class="tg-pv-side" /><span class="tg-pv-main"><i /><i class="acc" /><i /></span></div>
          <div class="tg-pv tg-pv-right" :style="pvStyle(previewOf('dark'))"><span class="tg-pv-side" /><span class="tg-pv-main"><i /><i class="acc" /><i /></span></div>
        </template>
        <div v-else class="tg-pv" :style="pvStyle(theme.preview)"><span class="tg-pv-side" /><span class="tg-pv-main"><i /><i class="acc" /><i /></span></div>
      </div>
      <span class="tg-theme-name">
        {{ theme.name }}
        <CircleCheck v-if="currentThemeId === theme.id" :size="13" :stroke-width="2.25" class="tg-check" />
      </span>
    </button>
  </div>
</template>

<style scoped>
.tg-grid { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
.tg-theme {
  width: calc((100% - 30px) / 4);
  display: flex; flex-direction: column; align-items: stretch; gap: 8px;
  padding: 8px 8px 9px; border: none; font: inherit; color: inherit; text-align: center;
}
.tg-pv-frame {
  position: relative; height: 70px; border-radius: 8px; overflow: hidden;
  box-shadow: 0 0 0 0.5px var(--border), 0 1px 3px rgba(0, 0, 0, 0.12);
}
.tg-pv { position: absolute; inset: 0; display: flex; background: var(--pv-bg); }
.tg-pv-right { clip-path: inset(0 0 0 50%); }
.tg-pv-side { width: 30%; background: var(--pv-side); position: relative; }
/* traffic lights */
.tg-pv-side::before {
  content: ''; position: absolute; top: 6px; left: 6px;
  width: 4px; height: 4px; border-radius: 50%;
  background: #ff5f57; box-shadow: 6px 0 0 #febc2e, 12px 0 0 #28c840;
}
.tg-pv-main { flex: 1; display: flex; flex-direction: column; gap: 5px; padding: 18px 8px 0; }
.tg-pv-main i {
  display: block; height: 5px; border-radius: 3px;
  background: color-mix(in srgb, var(--pv-bg) 80%, #8e8e93);
}
.tg-pv-main i:nth-child(3) { width: 70%; background: var(--pv-accent2, color-mix(in srgb, var(--pv-bg) 80%, #8e8e93)); }
.tg-pv-main i.acc { width: 55%; background: var(--pv-accent); }
.tg-theme-name {
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  font-size: 12px; font-weight: 600; color: var(--fg-primary);
}
.tg-check { color: var(--accent); }
</style>
