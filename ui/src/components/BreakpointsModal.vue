<script setup>
import { computed, watch, ref } from 'vue'
import { useEdgeResize } from '../composables/useEdgeResize'
import { useRuleGroups } from '../composables/useRuleGroups'
import RuleGroupList from './RuleGroupList.vue'
import RuleGroupPicker from './RuleGroupPicker.vue'
import DialogShell from './DialogShell.vue'
import { OctagonPause, Plus, Trash2, Upload, Download } from '@lucide/vue'
import { 
  showBreakpointModal, 
  breakpointRules, 
  breakpointGroups,
  selectedBreakpointId, 
  syncBreakpointRules, 
  breakpointsEnabled,
  importRules,
  exportRules 
} from '../store.js'

const shellRef = ref(null)
const modalRef = computed(() => shellRef.value?.el)
const { modalStyle, startResize } = useEdgeResize(modalRef, { minW: 600, minH: 420 })
const activeRule = computed(() => breakpointRules.value.find(r => r.id === selectedBreakpointId.value))

watch(breakpointRules, (newRules) => {
  if (newRules.length > 0 && !selectedBreakpointId.value) {
    selectedBreakpointId.value = newRules[0].id
  }
}, { immediate: true, deep: true })


const addNewRule = () => {
  const newRule = { 
    id: Date.now(), 
    active: true, 
    pattern: 'api.example.com/*', 
    is_request: true, 
    is_response: false 
  }
  breakpointRules.value.unshift(newRule)
  selectedBreakpointId.value = newRule.id
}

const deleteRule = (id) => {
  breakpointRules.value = breakpointRules.value.filter(r => r.id !== id)
  if (selectedBreakpointId.value === id) {
    selectedBreakpointId.value = breakpointRules.value.length ? breakpointRules.value[0].id : null
  }
}

const saveAndApplyRules = () => {
  syncBreakpointRules()
  showBreakpointModal.value = false
}

// --- groups (see RuleGroupList) ---
const groupsCtl = useRuleGroups(breakpointRules, breakpointGroups)
const onGroupDeleted = (ids) => {
  if (ids.some(id => String(id) === String(selectedBreakpointId.value))) {
    selectedBreakpointId.value = breakpointRules.value.length ? breakpointRules.value[0].id : null
  }
}

const phaseLabel = (rule) => {
  const p = [rule.is_request && 'Request', rule.is_response && 'Response'].filter(Boolean)
  return p.length ? p.join(' · ') : 'Not pausing'
}
</script>

<template>
  <DialogShell ref="shellRef" :open="showBreakpointModal" @close="saveAndApplyRules"
               title="Breakpoints" subtitle="Pause matching traffic so you can edit it before it continues"
               :icon="OctagonPause" width="1000px" height="650px" :dialog-style="modalStyle" flush>
    <template #chrome>
      <span v-for="d in ['n','ne','e','se','s','sw','w','nw']" :key="d" :class="['resize-edge', `resize-${d}`]"
            @mousedown.prevent.stop="startResize(d, $event)" />
    </template>

    <template #header-actions>
      <label class="bp-enable" :title="breakpointsEnabled ? 'Breakpoints are on' : 'Breakpoints are off'">
        <span>Enabled</span>
        <span class="switch sm" :class="{ on: breakpointsEnabled }" @click="breakpointsEnabled = !breakpointsEnabled" />
      </label>
    </template>

    <div class="dlg-split">
      <!-- Rule list -->
      <aside class="dlg-list">
        <div class="dlg-list-head">
          <span class="grow">Rules</span>
          <button class="btn sm icon btn-plain" @click="addNewRule" title="Add rule"><Plus :size="15" :stroke-width="2" /></button>
        </div>

        <div class="dlg-list-scroll">
          <RuleGroupList :ctl="groupsCtl" :selected-id="selectedBreakpointId"
                         @deleted="onGroupDeleted" @delete-rule="deleteRule" @select="selectedBreakpointId = $event">
            <template #row="{ rule }">
              <div class="dlg-row"
                   :class="{ active: selectedBreakpointId === rule.id, disabled: !rule.active }"
                   @click="selectedBreakpointId = rule.id">
                <input type="checkbox" class="check" v-model="rule.active" @click.stop />
                <div class="dlg-row-text">
                  <span class="dlg-row-title bp-mono" :title="rule.pattern">{{ rule.pattern || 'New rule' }}</span>
                  <span class="bp-phases" :class="{ none: !rule.is_request && !rule.is_response }">{{ phaseLabel(rule) }}</span>
                </div>
                <div class="dlg-row-actions">
                  <button class="btn sm icon btn-plain danger" @click.stop="deleteRule(rule.id)" title="Delete rule"><Trash2 :size="13" /></button>
                </div>
              </div>
            </template>
          </RuleGroupList>

          <div v-if="breakpointRules.length === 0 && !breakpointGroups.length" class="dlg-empty">
            <span class="dlg-empty-sub">No rules yet. Add one to start pausing traffic.</span>
            <button class="btn sm btn-tinted" @click="addNewRule"><Plus :size="13" :stroke-width="2.25" />Add Rule</button>
          </div>
        </div>

        <div class="dlg-list-foot">
          <button class="btn sm btn-plain" @click="exportRules(breakpointRules, 'OpenProxy_Breakpoints', breakpointGroups)"><Upload :size="13" />Export</button>
          <label class="btn sm btn-plain">
            <Download :size="13" />Import
            <input type="file" accept=".json" hidden @change="(e) => importRules(e, breakpointRules, breakpointGroups)" />
          </label>
        </div>
      </aside>

      <!-- Rule editor -->
      <section class="dlg-detail">
        <template v-if="activeRule">
          <div class="form-section">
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
            <h3 class="form-section-title">Match</h3>
            <div class="form-group">
              <div class="form-row">
                <span class="form-label">URL or regex</span>
                <div class="form-control">
                  <input type="text" v-model="activeRule.pattern" class="input mono" placeholder="e.g. api\.example\.com/users/.*" />
                </div>
              </div>
            </div>
            <p class="form-hint">Traffic whose URL matches this pattern triggers the breakpoint.</p>
          </div>

          <div class="form-section">
            <h3 class="form-section-title">Pause on</h3>
            <div class="form-group">
              <label class="form-row">
                <span class="form-label">
                  Request
                  <span class="form-label-sub">Before it's sent to the server</span>
                </span>
                <div class="form-control">
                  <span class="switch" :class="{ on: activeRule.is_request }">
                    <input type="checkbox" v-model="activeRule.is_request" />
                  </span>
                </div>
              </label>
              <label class="form-row">
                <span class="form-label">
                  Response
                  <span class="form-label-sub">Before it's returned to the client</span>
                </span>
                <div class="form-control">
                  <span class="switch" :class="{ on: activeRule.is_response }">
                    <input type="checkbox" v-model="activeRule.is_response" />
                  </span>
                </div>
              </label>
            </div>
            <p v-if="!activeRule.is_request && !activeRule.is_response" class="form-hint bp-warn">
              Turn on at least one phase, or this rule won't pause anything.
            </p>
          </div>
        </template>

        <div v-else class="dlg-empty">
          <OctagonPause :size="30" :stroke-width="1.5" />
          <span class="dlg-empty-title">No Rule Selected</span>
          <span class="dlg-empty-sub">Select a rule on the left, or add one to start pausing traffic.</span>
        </div>
      </section>
    </div>

    <template #footer>
      <span class="dlg-footer-note">{{ breakpointRules.filter(r => r.active).length }} of {{ breakpointRules.length }} rules active</span>
      <span class="spacer" />
      <button class="btn btn-primary" @click="saveAndApplyRules">Save &amp; Apply</button>
    </template>
  </DialogShell>
</template>

<style scoped>
.bp-enable { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--fg-secondary); margin-right: 6px; }

.bp-mono { font-family: var(--font-mono); font-size: 12px; }
.bp-phases { font-size: 11px; color: var(--fg-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bp-phases.none { font-style: italic; }
.dlg-row.active .bp-phases { color: rgba(255, 255, 255, 0.78); }

.bp-warn { color: var(--warning); }
</style>
