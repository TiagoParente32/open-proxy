<script setup>
import { computed, watch, ref } from 'vue'
import { useEdgeResize } from '../composables/useEdgeResize'
import { useRuleSidebar } from '../composables/useRuleSidebar'
import { useRuleGroups } from '../composables/useRuleGroups'
import RuleGroupList from './RuleGroupList.vue'
import RuleGroupPicker from './RuleGroupPicker.vue'
import DialogShell from './DialogShell.vue'
import { Route, Plus, Search, X, Trash2, Upload, Download, ArrowDown, Bot, Copy, RotateCcw, CircleStop } from '@lucide/vue'
import { 
  showMapRemoteModal, 
  mapRemoteRules, 
  mapRemoteGroups,
  selectedMapRemoteId, 
  syncMapRemoteRules,
  enableMapRemote,
  importRules,
  exportRules,
  agentRewrites,
  agentLabel,
  agentScenario,
  stopAgentScenario,
  showMcpSetupModal,
  agentRuleProxy,
  clearAgentRuleOverride,
  adoptAgentScenario
} from '../store.js'

const shellRef = ref(null)
const modalRef = computed(() => shellRef.value?.el)
const { modalStyle, startResize } = useEdgeResize(modalRef, { minW: 600, minH: 420 })

// --- sidebar search & width ---
const { ruleSearch, matchesSearch, sidebarWidth, startSidebarResize } = useRuleSidebar(modalRef, {
  storageKey: 'mapRemoteSidebarWidth',
  fields: r => [r.pattern, r.target],
})
const filteredRules = computed(() => mapRemoteRules.value.filter(matchesSearch))
const filteredAgentRewrites = computed(() => agentRewrites.value.filter(matchesSearch))

// --- agent-owned rewrites ---
// Same editor, same rules — an agent's rewrite just writes through to a
// per-field override instead of to the user's list. See `agentRuleProxy`.
// Declared above the watcher below, which reads it on its immediate run.
const selectedAgentKey = ref(null)
const selectedAgentRewrite = computed(() =>
  agentRewrites.value.find(r => r.key === selectedAgentKey.value) || null
)

watch(mapRemoteRules, (newRules) => {
  // Don't yank the editor away from an agent rule the user is reading just
  // because their own list changed.
  if (newRules.length > 0 && !selectedMapRemoteId.value && !selectedAgentKey.value) {
    selectedMapRemoteId.value = newRules[0].id
  }
}, { immediate: true, deep: true })

const activeRule = computed(() => {
  if (selectedAgentKey.value) {
    return selectedAgentRewrite.value ? agentRuleProxy(selectedAgentKey.value, 'remote') : null
  }
  return mapRemoteRules.value.find(r => r.id === selectedMapRemoteId.value)
})

const isAgentRule = computed(() => !!selectedAgentKey.value && !!selectedAgentRewrite.value)
const isOverridden = (field) => !!selectedAgentRewrite.value?.overridden?.includes(field)
const anyOverridden = computed(() => agentRewrites.value.some(r => r.overridden?.length))

const selectAgentRewrite = (key) => {
  selectedAgentKey.value = key
  selectedMapRemoteId.value = null
}

watch(selectedMapRemoteId, (id) => { if (id != null) selectedAgentKey.value = null })

watch(agentRewrites, (rules) => {
  if (selectedAgentKey.value && !rules.some(r => r.key === selectedAgentKey.value)) {
    selectedAgentKey.value = null
  }
})

/** Fork just this rule into the user's own list, agent copy left alone. */
const copyAgentRuleToMine = () => {
  const r = selectedAgentRewrite.value
  if (!r) return
  adoptAgentScenario(
    { name: agentScenario.value?.name, mocks: [], rewrites: [r] },
    { active: false }
  )
  selectedAgentKey.value = null
  const mine = mapRemoteRules.value[mapRemoteRules.value.length - 1]
  if (mine) selectedMapRemoteId.value = mine.id
}

const addNewRule = () => {
  const newRule = { 
    id: Date.now(), 
    active: true, 
    pattern: 'api.production.com', 
    target: 'localhost:3000' 
  }
  mapRemoteRules.value.unshift(newRule)
  selectedMapRemoteId.value = newRule.id
}

const deleteRule = (id) => {
  mapRemoteRules.value = mapRemoteRules.value.filter(r => r.id !== id)
  if (selectedMapRemoteId.value === id) {
    selectedMapRemoteId.value = mapRemoteRules.value.length ? mapRemoteRules.value[0].id : null
  }
}

const saveAndApplyRules = () => {
  syncMapRemoteRules()
  showMapRemoteModal.value = false
}

// --- groups (see RuleGroupList) ---
const groupsCtl = useRuleGroups(mapRemoteRules, mapRemoteGroups)
const onGroupDeleted = (ids) => {
  if (ids.some(id => String(id) === String(selectedMapRemoteId.value))) {
    selectedMapRemoteId.value = mapRemoteRules.value.length ? mapRemoteRules.value[0].id : null
  }
}
</script>

<template>
  <DialogShell ref="shellRef" :open="showMapRemoteModal" @close="saveAndApplyRules"
               title="Map Remote" subtitle="Send matching requests to a different server"
               :icon="Route" width="1000px" height="650px" :dialog-style="modalStyle" flush>
    <template #chrome>
      <span v-for="d in ['n','ne','e','se','s','sw','w','nw']" :key="d" :class="['resize-edge', `resize-${d}`]"
            @mousedown.prevent.stop="startResize(d, $event)" />
    </template>

    <template #header-actions>
      <label class="mr-enable" :title="enableMapRemote ? 'Map Remote is on' : 'Map Remote is off'">
        <span>Enabled</span>
        <span class="switch sm" :class="{ on: enableMapRemote }" @click="enableMapRemote = !enableMapRemote" />
      </label>
    </template>

    <div class="dlg-split">
      <!-- Rule list -->
      <aside class="dlg-list" :style="{ width: sidebarWidth + 'px' }">
        <div class="dlg-list-head">
          <span class="grow">Rules</span>
          <button class="btn sm icon btn-plain" @click="addNewRule" title="Add rule"><Plus :size="15" :stroke-width="2" /></button>
        </div>

        <div class="mr-search">
          <div class="search-field">
            <Search :size="13" :stroke-width="2" />
            <input v-model="ruleSearch" type="text" placeholder="Search"
                   @keydown.esc.stop="ruleSearch = ''" />
            <button v-if="ruleSearch" class="mr-search-clear" title="Clear search" @click="ruleSearch = ''">
              <X :size="11" :stroke-width="2.5" />
            </button>
          </div>
        </div>

        <div class="dlg-list-scroll">
          <!-- Agent-owned rewrites. Same row and same editor as the user's;
               see MapLocalModal for the reasoning. -->
          <template v-if="agentRewrites.length">
            <div class="mr-agent-head">
              <Bot :size="13" :stroke-width="2" class="mr-agent-icon" />
              <span class="mr-agent-owner" :title="`Installed by ${agentLabel}`">{{ agentLabel }}</span>
              <button v-if="anyOverridden" class="btn sm icon btn-plain"
                      title="Discard all your edits to these rules and use the agent's versions"
                      @click="clearAgentRuleOverride(null, 'remote')"><RotateCcw :size="13" /></button>
              <button class="btn sm icon btn-plain" title="Copy these rules into your own list, switched off"
                      @click="adoptAgentScenario(agentScenario, { active: false })"><Copy :size="13" /></button>
              <button class="btn sm btn-plain danger mr-agent-stop" title="Remove the agent's rules and restore your own"
                      @click="stopAgentScenario"><CircleStop :size="12" />Stop</button>
            </div>

            <div v-for="r in filteredAgentRewrites" :key="r.key"
                 class="dlg-row mr-agent-row"
                 :class="{ active: selectedAgentKey === r.key, disabled: r.active === false }"
                 @click="selectAgentRewrite(r.key)">
              <input type="checkbox" class="check" :checked="r.active !== false" @click.stop
                     :title="r.active !== false ? 'Switch this rewrite off' : 'Switch this rewrite back on'"
                     @change="e => agentRuleProxy(r.key, 'remote').active = e.target.checked" />
              <div class="dlg-row-text">
                <span class="dlg-row-title mono" :title="r.pattern">
                  {{ r.pattern }}
                  <span v-if="r.overridden?.length" class="badge accent mr-owned" title="You've taken over this rule">Edited</span>
                </span>
                <span class="dlg-row-sub" :title="r.target">→ {{ r.target }}</span>
              </div>
              <span class="mr-agent-dot" aria-hidden="true" :title="`Owned by ${agentLabel}`" />
            </div>

            <div class="mr-agent-divider" />
          </template>

          <RuleGroupList :ctl="groupsCtl" :selected-id="selectedMapRemoteId"
                         :filter="matchesSearch" :searching="!!ruleSearch.trim()"
                         @deleted="onGroupDeleted" @delete-rule="deleteRule" @select="selectedMapRemoteId = $event">
            <template #row="{ rule }">
              <div class="dlg-row"
                   :class="{ active: selectedMapRemoteId === rule.id, disabled: !rule.active }"
                   @click="selectedMapRemoteId = rule.id">
                <input type="checkbox" class="check" v-model="rule.active" @click.stop />
                <div class="dlg-row-text">
                  <span class="dlg-row-title mono" :title="rule.pattern">{{ rule.pattern || 'New rule' }}</span>
                  <span class="dlg-row-sub" :title="rule.target">→ {{ rule.target }}</span>
                </div>
                <div class="dlg-row-actions">
                  <button class="btn sm icon btn-plain danger" @click.stop="deleteRule(rule.id)" title="Delete rule"><Trash2 :size="13" /></button>
                </div>
              </div>
            </template>
          </RuleGroupList>

          <div v-if="ruleSearch && (mapRemoteRules.length || agentRewrites.length) && !filteredRules.length && !filteredAgentRewrites.length"
               class="dlg-empty">
            <span class="dlg-empty-sub">No rules match “{{ ruleSearch }}”.</span>
          </div>

          <div v-if="mapRemoteRules.length === 0 && !mapRemoteGroups.length" class="dlg-empty">
            <template v-if="agentRewrites.length">
              <span class="dlg-empty-sub">No rules of your own. The rules above belong to {{ agentLabel }}.</span>
            </template>
            <template v-else>
              <span class="dlg-empty-sub">
                No rules yet. Add one to start routing traffic,
                or <a class="link" @click="showMcpSetupModal = true">let an AI agent drive them</a>.
              </span>
              <button class="btn sm btn-tinted" @click="addNewRule"><Plus :size="13" :stroke-width="2.25" />Add Rule</button>
            </template>
          </div>
        </div>

        <div class="dlg-list-foot">
          <button class="btn sm btn-plain" @click="exportRules(mapRemoteRules, 'OpenProxy_MapRemote', mapRemoteGroups)"><Upload :size="13" />Export</button>
          <label class="btn sm btn-plain">
            <Download :size="13" />Import
            <input type="file" accept=".json" hidden @change="(e) => importRules(e, mapRemoteRules, mapRemoteGroups)" />
          </label>
        </div>
      </aside>

      <span class="mr-resizer" title="Drag to resize" @mousedown.prevent.stop="startSidebarResize" />

      <!-- Rule editor -->
      <section class="dlg-detail">
        <template v-if="activeRule">
          <!-- Ownership is a property of the rule, not a different editor. -->
          <div v-if="isAgentRule" class="notice warning mr-notice">
            <Bot :size="15" :stroke-width="2" />
            <span>
              Installed by <strong>{{ agentLabel }}</strong>. Your edits here are kept and re-applied
              each time the agent reinstalls this scenario, so its next run won't undo them.
            </span>
          </div>

          <div v-if="!isAgentRule" class="form-section">
            <div class="form-group">
              <div class="form-row">
                <span class="form-label">Group</span>
                <div class="form-control">
                  <RuleGroupPicker :rule="activeRule" :ctl="groupsCtl" />
                </div>
              </div>
            </div>
          </div>

          <div class="form-section">
            <h3 class="form-section-title">
              Map from
              <span v-if="isOverridden('pattern')" class="badge accent mr-owned">Yours</span>
            </h3>
            <div class="form-group">
              <div class="form-row">
                <span class="form-label">URL or regex</span>
                <div class="form-control">
                  <input type="text" v-model="activeRule.pattern" class="input mono" placeholder="e.g. api\.production\.com/v1" />
                </div>
              </div>
            </div>
            <p class="form-hint">Requests whose URL matches this pattern are rerouted.</p>
          </div>

          <div class="mr-arrow"><ArrowDown :size="16" :stroke-width="2" /></div>

          <div class="form-section mr-to">
            <h3 class="form-section-title">
              Map to
              <span v-if="isOverridden('target')" class="badge accent mr-owned">Yours</span>
            </h3>
            <div class="form-group">
              <div class="form-row">
                <span class="form-label">Destination</span>
                <div class="form-control">
                  <input type="text" v-model="activeRule.target" class="input mono" placeholder="e.g. localhost:8080/v2" />
                </div>
              </div>
            </div>
            <p class="form-hint">The request is sent here instead. The client still sees the original URL.</p>
          </div>
        </template>

        <div v-else class="dlg-empty">
          <Route :size="30" :stroke-width="1.5" />
          <span class="dlg-empty-title">No Rule Selected</span>
          <span class="dlg-empty-sub">Select a rule on the left, or add one to start routing traffic.</span>
        </div>
      </section>
    </div>

    <template #footer>
      <!--
        An agent's rule is already live, so there's nothing to save — the
        footer offers the two things that are actually useful instead.
      -->
      <template v-if="isAgentRule">
        <span class="dlg-footer-note">Changes to {{ agentLabel }}'s rules apply right away</span>
        <span class="spacer" />
        <button v-if="selectedAgentRewrite.overridden?.length" class="btn"
                title="Discard your edits and use the agent's version again"
                @click="clearAgentRuleOverride(selectedAgentRewrite.key, 'remote')">
          <RotateCcw :size="13" />Revert to Agent's Version
        </button>
        <button class="btn" @click="copyAgentRuleToMine"><Copy :size="13" />Copy to My Rules</button>
        <button class="btn btn-primary" @click="showMapRemoteModal = false">Done</button>
      </template>
      <template v-else>
        <span class="dlg-footer-note">{{ mapRemoteRules.filter(r => r.active).length }} of {{ mapRemoteRules.length }} rules active</span>
        <span class="spacer" />
        <button class="btn btn-primary" @click="saveAndApplyRules">Save &amp; Apply</button>
      </template>
    </template>
  </DialogShell>
</template>

<style scoped>
.mr-enable { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--fg-secondary); margin-right: 6px; }

.mr-search { padding: 0 8px 6px; }
.mr-search-clear {
  display: inline-flex; align-items: center; justify-content: center;
  width: 16px; height: 16px; padding: 0; flex-shrink: 0;
  border: none; border-radius: 50%;
  background: var(--fg-placeholder); color: var(--bg-input);
  cursor: default;
}
.mr-search-clear:hover { background: var(--fg-muted); }

.mono { font-family: var(--font-mono); }
.dlg-row-title.mono { font-size: 12px; }

/* Draggable divider between the list and the editor */
.mr-resizer { width: 8px; margin: 0 -4px; flex-shrink: 0; cursor: col-resize; position: relative; z-index: 2; }
.mr-resizer::after {
  content: ''; position: absolute; top: 12px; bottom: 24px; left: 3px; width: 2px; border-radius: 1px;
  background: transparent; transition: background 0.15s;
}
.mr-resizer:hover::after { background: var(--accent); }

/* Agent-owned rewrites: same row metrics, tinted so ownership is never ambiguous. */
.mr-agent-head {
  display: flex; align-items: center; gap: 4px;
  margin: 2px 0 4px; padding: 4px 4px 4px 8px;
  border-radius: 9px;
  background: var(--warning-muted);
}
.mr-agent-icon { color: var(--warning); flex-shrink: 0; }
.mr-agent-owner { flex: 1; min-width: 0; font-size: 11.5px; font-weight: 600; color: var(--fg-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-left: 2px; }
.mr-agent-stop { padding: 0 8px; }
.mr-agent-row { background: color-mix(in srgb, var(--warning) 7%, transparent); }
.mr-agent-row:hover { background: var(--warning-muted); }
.mr-agent-row.active { background: color-mix(in srgb, var(--warning) 26%, transparent); color: var(--fg-primary); }
.mr-agent-row.active .dlg-row-sub { color: var(--fg-secondary); }
.mr-agent-row.active .check { border-color: var(--border); }
.mr-agent-row.active .check:checked { background: var(--accent); }
.mr-agent-row.active .check:checked::after { border-color: #fff; }
.mr-agent-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--warning); flex-shrink: 0; margin: 0 6px; }
.mr-agent-divider { height: 1px; margin: 6px 4px; background: var(--border-subtle); }

/* "This field is yours now, not the agent's." */
.mr-owned { height: 15px; padding: 0 5px; font-size: 9.5px; margin-left: 4px; vertical-align: 1px; }
.dlg-row.active .mr-owned { background: rgba(255, 255, 255, 0.25); color: #fff; }
.mr-agent-row.active .mr-owned { background: var(--accent-muted); color: var(--accent); }
.form-section-title { display: flex; align-items: center; }

.mr-notice { margin-bottom: 14px; }
.mr-arrow { display: flex; justify-content: center; padding: 10px 0 0; color: var(--accent); }
.mr-to { margin-top: 4px; }
</style>
