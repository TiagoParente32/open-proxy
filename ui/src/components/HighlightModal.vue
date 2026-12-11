<script setup>
import { computed, ref, watch } from 'vue'
import { useEdgeResize } from '../composables/useEdgeResize'
import { Highlighter, Plus, Copy, Trash2, Upload, Download } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import { 
  showHighlightModal, 
  highlightRules, 
  highlightsEnabled,
  pendingHighlightRuleId,
  importRules, 
  exportRules,
} from '../store.js'

const selectedRuleId = ref(null)
const shellRef = ref(null)
const modalRef = computed(() => shellRef.value?.el)
const { modalStyle, startResize } = useEdgeResize(modalRef, { minW: 600, minH: 420 })

const activeRule = computed(() => highlightRules.value.find(r => r.id === selectedRuleId.value))

watch(highlightRules, (newRules) => {
  if (newRules.length > 0 && !newRules.find(r => r.id === selectedRuleId.value)) {
    selectedRuleId.value = newRules[0].id
  }
}, { immediate: true, deep: true })

watch(pendingHighlightRuleId, (id) => {
  if (id) {
    selectedRuleId.value = id
    pendingHighlightRuleId.value = null
  }
})

const typeGroups = [
  {
    label: 'URL',
    options: [
      { value: 'url',       label: 'URL Contains' },
      { value: 'url_regex', label: 'URL Regex' },
    ]
  },
  {
    label: 'Status & Method',
    options: [
      { value: 'status',       label: 'Status Code' },
      { value: 'status_range', label: 'Status Range (e.g. 4xx)' },
      { value: 'method',       label: 'HTTP Method' },
    ]
  },
  {
    label: 'Headers',
    options: [
      { value: 'req_header', label: 'Request Header' },
      { value: 'res_header', label: 'Response Header' },
    ]
  },
  {
    label: 'Device',
    options: [
      { value: 'client_ip', label: 'Client IP' },
    ]
  },
  {
    label: 'Body',
    options: [
      { value: 'req_body', label: 'Request Body' },
      { value: 'res_body', label: 'Response Body' },
    ]
  },
]

const allTypeOptions = typeGroups.flatMap(g => g.options)

const getTypeLabel = (val) => allTypeOptions.find(o => o.value === val)?.label ?? 'Select Condition'

const placeholderFor = (type) => ({
  status_range: 'e.g. 4xx, 5xx',
  url_regex: 'e.g. /api/.*',
  method: 'e.g. POST',
  status: 'e.g. 404',
  client_ip: 'e.g. 192.168.1.42',
}[type] || 'e.g. /api/graphql')


const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple']

const addNewRule = () => {
  const newRule = { id: Date.now(), active: true, name: '', type: 'url', pattern: '', color: 'blue' }
  highlightRules.value.unshift(newRule)
  selectedRuleId.value = newRule.id
}

const duplicateRule = (rule) => {
  const copy = { ...rule, id: Date.now(), name: rule.name ? `${rule.name} (copy)` : '' }
  const idx = highlightRules.value.findIndex(r => r.id === rule.id)
  highlightRules.value.splice(idx + 1, 0, copy)
  selectedRuleId.value = copy.id
}

const deleteRule = (id) => {
  highlightRules.value = highlightRules.value.filter(r => r.id !== id)
  if (selectedRuleId.value === id) {
    selectedRuleId.value = highlightRules.value.length ? highlightRules.value[0].id : null
  }
}
</script>

<template>
  <DialogShell ref="shellRef" :open="showHighlightModal" @close="showHighlightModal = false"
               title="Highlight Rules" subtitle="Colour rows in the traffic list that match a condition"
               :icon="Highlighter" width="920px" height="600px" :dialog-style="modalStyle" flush>
    <template #chrome>
      <span v-for="d in ['n','ne','e','se','s','sw','w','nw']" :key="d" :class="['resize-edge', `resize-${d}`]"
            @mousedown.prevent.stop="startResize(d, $event)" />
    </template>

    <template #header-actions>
      <label class="hl-enable" :title="highlightsEnabled ? 'Highlights are on' : 'Highlights are off'">
        <span>Enabled</span>
        <span class="switch sm" :class="{ on: highlightsEnabled }" @click="highlightsEnabled = !highlightsEnabled" />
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
          <div v-for="rule in highlightRules" :key="rule.id" class="dlg-row"
               :class="{ active: selectedRuleId === rule.id, disabled: !rule.active }"
               @click="selectedRuleId = rule.id">
            <input type="checkbox" class="check" v-model="rule.active" @click.stop />
            <span class="hl-swatch" :class="rule.color" />
            <div class="dlg-row-text">
              <span class="dlg-row-title">{{ rule.name || rule.pattern || 'Untitled Rule' }}</span>
              <span class="dlg-row-sub">{{ getTypeLabel(rule.type) }}<template v-if="rule.pattern"> · {{ rule.pattern }}</template></span>
            </div>
            <div class="dlg-row-actions">
              <button class="btn sm icon btn-plain" @click.stop="duplicateRule(rule)" title="Duplicate"><Copy :size="13" /></button>
              <button class="btn sm icon btn-plain danger" @click.stop="deleteRule(rule.id)" title="Delete"><Trash2 :size="13" /></button>
            </div>
          </div>

          <div v-if="highlightRules.length === 0" class="dlg-empty">
            <span class="dlg-empty-sub">No rules yet. Add one to start colouring traffic.</span>
            <button class="btn sm btn-tinted" @click="addNewRule"><Plus :size="13" :stroke-width="2.25" />Add Rule</button>
          </div>
        </div>

        <div class="dlg-list-foot">
          <button class="btn sm btn-plain" @click="exportRules(highlightRules, 'OpenProxy_Highlights')"><Upload :size="13" />Export</button>
          <label class="btn sm btn-plain">
            <Download :size="13" />Import
            <input type="file" accept=".json" hidden @change="(e) => importRules(e, highlightRules)" />
          </label>
        </div>
      </aside>

      <!-- Rule editor -->
      <section class="dlg-detail">
        <template v-if="activeRule">
          <div class="form-section">
            <div class="form-group">
              <div class="form-row">
                <span class="form-label">Name</span>
                <div class="form-control">
                  <input type="text" v-model="activeRule.name" class="input" placeholder="Optional — e.g. Flag errors" />
                </div>
              </div>
            </div>
          </div>

          <div class="form-section">
            <h3 class="form-section-title">When a request matches</h3>
            <div class="form-group">
              <div class="form-row">
                <span class="form-label">Condition</span>
                <div class="form-control">
                  <select v-model="activeRule.type" class="select">
                    <optgroup v-for="group in typeGroups" :key="group.label" :label="group.label">
                      <option v-for="opt in group.options" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                    </optgroup>
                  </select>
                </div>
              </div>
              <div class="form-row">
                <span class="form-label">Value</span>
                <div class="form-control">
                  <input type="text" v-model="activeRule.pattern" class="input mono" :placeholder="placeholderFor(activeRule.type)" />
                </div>
              </div>
            </div>
          </div>

          <div class="form-section">
            <h3 class="form-section-title">Colour the row</h3>
            <div class="form-group">
              <div class="form-row">
                <span class="form-label">Colour</span>
                <div class="form-control hl-colors">
                  <button v-for="c in COLORS" :key="c" class="hl-color" :class="[c, { active: activeRule.color === c }]"
                          @click="activeRule.color = c" :title="c.charAt(0).toUpperCase() + c.slice(1)" />
                </div>
              </div>
            </div>
            <p class="form-hint">Rows you colour by hand from the right-click menu keep their colour.</p>
          </div>
        </template>

        <div v-else class="dlg-empty">
          <Highlighter :size="30" :stroke-width="1.5" />
          <span class="dlg-empty-title">No Rule Selected</span>
          <span class="dlg-empty-sub">Select a rule on the left, or add one to start colouring traffic.</span>
        </div>
      </section>
    </div>

    <template #footer>
      <span class="dlg-footer-note">{{ highlightRules.filter(r => r.active).length }} of {{ highlightRules.length }} rules active</span>
      <span class="spacer" />
      <button class="btn btn-primary" @click="showHighlightModal = false">Done</button>
    </template>
  </DialogShell>
</template>

<style scoped>
.hl-enable { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--fg-secondary); margin-right: 6px; }

.hl-swatch { width: 4px; align-self: stretch; border-radius: 2px; flex-shrink: 0; }
.hl-colors { justify-content: flex-start; gap: 10px; }
.hl-color {
  width: 22px; height: 22px; padding: 0;
  border: none; border-radius: 50%;
  box-shadow: inset 0 0 0 0.5px rgba(0,0,0,0.15);
  cursor: default;
  transition: transform 0.12s var(--ease), box-shadow 0.12s;
}
.hl-color:hover { transform: scale(1.1); }
.hl-color.active { box-shadow: 0 0 0 2px var(--bg-card), 0 0 0 4px var(--accent); }

.red    { background: #ff3b30; }
.orange { background: #ff9500; }
.yellow { background: #ffcc00; }
.green  { background: #34c759; }
.blue   { background: #007aff; }
.purple { background: #af52de; }
</style>
