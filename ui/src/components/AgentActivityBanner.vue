<script setup>
import { computed, ref, watch } from 'vue'
import { Bot, History, ListChecks, ArrowUpRight, CircleHelp, Square } from '@lucide/vue'
import {
  agentConnected, agentClients, agentScenario, latestAgentActivity, agentActivity,
  stopAgentScenario, showMcpSetupModal, closeAllModals,
  showMapModal, showMapRemoteModal,
} from '../store.js'

const hasScenario = computed(() => !!agentScenario.value)

const clientLabel = computed(() => {
  const names = agentClients.value
  if (!names.length) return 'An agent'
  if (names.length === 1) return names[0]
  return `${names.length} agents`
})
const clientVerb = computed(() => (agentClients.value.length > 1 ? 'are' : 'is'))

const mocks = computed(() => agentScenario.value?.mocks || [])
const rewrites = computed(() => agentScenario.value?.rewrites || [])
const throttle = computed(() => {
  const t = agentScenario.value?.throttle
  return t && t !== 'None' ? t : null
})

// The banner names the window to look in rather than reprinting every rule.
// The rules already live in Map Local / Map Remote, and duplicating them here
// meant the one place with the full story was the one place nobody looked.
const target = computed(() => {
  if (mocks.value.length) return { label: 'Map Local', open: openMapLocal }
  if (rewrites.value.length) return { label: 'Map Remote', open: openMapRemote }
  return null
})

const openMapLocal = () => { closeAllModals(); showMapModal.value = true }
const openMapRemote = () => { closeAllModals(); showMapRemoteModal.value = true }

// What the agent is doing, in one clause. Counts, not contents.
const summary = computed(() => {
  const parts = []
  if (mocks.value.length) {
    parts.push(`mocking ${mocks.value.length} endpoint${mocks.value.length === 1 ? '' : 's'}`)
  }
  if (rewrites.value.length) {
    parts.push(`redirecting ${rewrites.value.length} endpoint${rewrites.value.length === 1 ? '' : 's'}`)
  }
  if (throttle.value) parts.push(`throttled to ${throttle.value}`)
  return parts.join(' · ')
})

// Last thing it did, so idle-but-connected still tells you something.
const activityLine = computed(() => latestAgentActivity.value?.message || null)

const openActivitySurface = () => {
  const s = latestAgentActivity.value?.surface
  if (s === 'map_local') openMapLocal()
  else if (s === 'map_remote') openMapRemote()
}

// "What did it do while I was away" — the strip shows one line, the popover
// shows the last twenty, newest first.
const showHistory = ref(false)
const history = computed(() => [...agentActivity.value].reverse())
watch(agentConnected, (on) => { if (!on) showHistory.value = false })

const relTime = (at) => {
  if (!at) return ''
  const s = Math.max(0, Math.round(Date.now() / 1000 - at))
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  return `${Math.round(s / 3600)}h ago`
}
</script>

<template>
  <!--
    Two weights on purpose. An agent merely being attached is informational, so
    it gets a quiet neutral capsule. An agent actively altering traffic is the
    state that makes people debug problems that aren't theirs, so it gets a
    loud warning-tinted one that can't be dismissed while it's true.
  -->
  <Transition name="agent-slide">
    <div
      v-if="agentConnected"
      class="agent-bar"
      :class="hasScenario ? 'agent-bar--active' : 'agent-bar--idle'"
      role="status"
      aria-live="polite"
    >
      <div class="agent-row">
        <span class="agent-icon" :class="{ 'agent-icon--pulse': hasScenario }" aria-hidden="true">
          <Bot :size="14" :stroke-width="2" />
        </span>

        <span class="agent-text">
          <template v-if="hasScenario">
            <strong>{{ clientLabel }}</strong> {{ clientVerb }} {{ summary }} —
            <span class="agent-summary">check <strong>{{ target?.label }}</strong></span>
          </template>
          <template v-else>
            <strong>{{ clientLabel }}</strong> connected via MCP · not changing traffic
            <span v-if="activityLine" class="agent-summary">· {{ activityLine }}</span>
          </template>
        </span>

        <div class="agent-actions">
          <button
            v-if="agentActivity.length"
            class="btn sm btn-plain"
            :class="{ 'is-on': showHistory }"
            title="Recent agent actions"
            @click="showHistory = !showHistory"
          >
            <History :size="13" />History
          </button>
          <button
            v-if="target"
            class="btn sm btn-plain"
            :title="`Open ${target.label} to see and edit these rules`"
            @click="target.open()"
          >
            <ListChecks :size="13" />Show rules
          </button>
          <button
            v-else-if="latestAgentActivity?.surface"
            class="btn sm btn-plain"
            @click="openActivitySurface"
          >
            <ArrowUpRight :size="13" />Show
          </button>
          <button
            class="btn sm btn-plain"
            title="How the MCP integration works"
            @click="showMcpSetupModal = true"
          >
            <CircleHelp :size="13" />What's this?
          </button>
          <button
            v-if="hasScenario"
            class="btn sm agent-stop"
            title="Remove the agent's rules and restore your own"
            @click="stopAgentScenario"
          >
            <Square :size="10" :stroke-width="0" fill="currentColor" />Stop
          </button>
        </div>
      </div>

      <div v-if="showHistory" class="agent-history">
        <div v-for="(a, i) in history" :key="i" class="agent-history-row">
          <span class="agent-history-time">{{ relTime(a.at) }}</span>
          <span class="agent-history-msg">{{ a.message }}</span>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.agent-bar {
  flex-shrink: 0;
  margin: 2px 8px 6px;
  border-radius: 12px;
  font-size: 12px;
  user-select: none;
  overflow: hidden;
}

.agent-bar--idle {
  background: var(--glass-hover);
  color: var(--fg-muted);
  box-shadow: inset 0 0 0 0.5px var(--border-subtle);
}

.agent-bar--active {
  background: var(--warning-muted);
  color: var(--fg-primary);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--warning) 45%, transparent);
}

.agent-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 3px 4px 3px 5px;
}

.agent-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px; flex-shrink: 0;
  border-radius: 8px;
  background: var(--glass-pressed);
  color: var(--fg-secondary);
}

.agent-bar--active .agent-icon {
  background: var(--warning);
  color: #fff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3);
}

/* Pulsing halo on the icon tile while the agent is altering traffic */
.agent-icon--pulse { animation: agent-pulse 2s ease-in-out infinite; }

@keyframes agent-pulse {
  0%, 100% { box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), 0 0 0 0 color-mix(in srgb, var(--warning) 0%, transparent); }
  50%      { box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), 0 0 0 4px color-mix(in srgb, var(--warning) 35%, transparent); }
}

/* Respect users who've asked the OS for less motion. */
@media (prefers-reduced-motion: reduce) {
  .agent-icon--pulse { animation: none; }
}

.agent-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-text strong { font-weight: 600; }
.agent-bar--idle .agent-text strong { color: var(--fg-secondary); }

.agent-summary {
  color: var(--fg-secondary);
  margin-left: 2px;
}

.agent-bar--idle .agent-summary {
  color: var(--fg-muted);
}

.agent-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.agent-actions .btn-plain.is-on {
  background: var(--glass-pressed);
  color: var(--fg-primary);
}

.agent-stop {
  margin-left: 4px;
  background: var(--warning);
  color: #fff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25);
}

.agent-stop:hover {
  background: var(--warning);
  filter: brightness(1.08);
}

.agent-bar .btn:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

.agent-history {
  max-height: 140px;
  overflow-y: auto;
  border-top: 1px solid var(--border-subtle);
  padding: 6px 12px 8px 37px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.agent-history-row {
  display: flex;
  gap: 10px;
  align-items: baseline;
  font-size: 11.5px;
  color: var(--fg-secondary);
}

.agent-history-time {
  flex-shrink: 0;
  width: 56px;
  color: var(--fg-muted);
  font-variant-numeric: tabular-nums;
}

.agent-history-msg {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-slide-enter-active,
.agent-slide-leave-active {
  transition: opacity 0.18s ease;
}

.agent-slide-enter-from,
.agent-slide-leave-to {
  opacity: 0;
}
</style>
