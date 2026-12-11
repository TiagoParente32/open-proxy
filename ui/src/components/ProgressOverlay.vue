<script setup>
import { LoaderCircle, CircleCheck, CircleX, Smartphone, TriangleAlert } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import { setupProgress } from '../store.js'

const closeOnFail = () => {
    setupProgress.value.show = false;
}
</script>

<template>
  <DialogShell :open="setupProgress.show" title="Android Setup in Progress"
               :subtitle="setupProgress.error ? 'Something went wrong' : 'This only takes a moment'"
               :icon="Smartphone" :icon-tone="setupProgress.error ? 'danger' : ''"
               width="380px" persistent :closable="false" :z-index="999999">
    <ul class="pg-steps">
      <li v-for="step in setupProgress.steps" :key="step.id" class="pg-step" :class="step.status">
        <span class="pg-icon">
          <LoaderCircle v-if="step.status === 'loading'" class="pg-spin" :size="16" :stroke-width="2.25" />
          <CircleCheck v-else-if="step.status === 'success'" :size="16" :stroke-width="2.25" />
          <CircleX v-else-if="step.status === 'error'" :size="16" :stroke-width="2.25" />
          <span v-else class="pg-dot" />
        </span>
        <span class="pg-label">{{ step.label }}</span>
      </li>
    </ul>

    <div v-if="setupProgress.error" class="notice danger pg-error">
      <TriangleAlert :size="15" :stroke-width="2.25" />
      <div class="pg-error-text">
        <strong>Setup Failed</strong>
        <code>{{ setupProgress.error }}</code>
      </div>
    </div>

    <template v-if="setupProgress.error" #footer>
      <button class="btn" @click="closeOnFail">Dismiss</button>
    </template>
  </DialogShell>
</template>

<style scoped>
.pg-steps { list-style: none; margin: 0; padding: 4px 0 4px; display: flex; flex-direction: column; gap: 12px; }
.pg-step {
  display: flex; align-items: center; gap: 10px;
  font-size: 12.5px; font-weight: 500; color: var(--fg-muted);
  transition: color 0.3s;
}
.pg-step.loading { color: var(--fg-primary); }
.pg-step.error { color: var(--error); }
.pg-icon { width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.pg-step.loading .pg-icon { color: var(--accent); }
.pg-step.success .pg-icon { color: var(--success); }
.pg-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--border); }
.pg-spin { animation: pg-rotate 0.9s linear infinite; }
@keyframes pg-rotate { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .pg-spin { animation-duration: 2.5s; } }

.pg-error { margin-top: 16px; }
.pg-error-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.pg-error-text strong { font-weight: 600; color: var(--error); }
.pg-error-text code { font-family: var(--font-mono); font-size: 11px; color: var(--fg-secondary); word-break: break-word; }
</style>
