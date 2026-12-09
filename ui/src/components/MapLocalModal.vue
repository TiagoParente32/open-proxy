<script setup>
import { computed, ref, watch } from 'vue'
import { Codemirror } from 'vue-codemirror'
import { json } from '@codemirror/lang-json'
import { cmTheme } from '../composables/useTheme'
import { EditorView } from '@codemirror/view'
import CodeMirrorEditor from './CodeMirrorEditor.vue'
import { useEdgeResize } from '../composables/useEdgeResize'
import { useRuleSidebar } from '../composables/useRuleSidebar'
import { useRuleGroups } from '../composables/useRuleGroups'
import RuleGroupList from './RuleGroupList.vue'
import RuleGroupPicker from './RuleGroupPicker.vue'
import DialogShell from './DialogShell.vue'
import {
  FileSymlink, Plus, Search, X, Trash2, Upload, Download, Bot, Info,
  FolderOpen, Undo2, Copy, CircleStop,
} from '@lucide/vue'

import {
  showMapModal,
  mapLocalRules,
  mapLocalGroups,
  selectedRuleId,
  syncMapLocalRules,
  enableMapLocal,
  importRules,
  exportRules,
  agentMocks,
  agentLabel,
  agentScenario,
  stopAgentScenario,
  showMcpSetupModal,
  agentRuleProxy,
  clearAgentRuleOverride,
  adoptAgentScenario,
  selectedAgentMockKey,
  describeMockExtras
} from '../store.js'

// --- 1. CORE REFS & COMPUTEDS ---
// The sheet element comes from DialogShell, for edge resizing and the
// sidebar's maximum width.
const shellRef = ref(null)
const modalRef = computed(() => shellRef.value?.el)
const { modalStyle, startResize } = useEdgeResize(modalRef, { minW: 600, minH: 420 })
const extensions = computed(() => [json(), ...cmTheme.value, EditorView.lineWrapping])

// --- sidebar search & width ---
const { ruleSearch, matchesSearch, sidebarWidth, startSidebarResize } = useRuleSidebar(modalRef, {
  storageKey: 'mapLocalSidebarWidth',
  fields: r => [r.label, r.pattern, r.method || 'ANY', r.status],
})
const filteredRules = computed(() => mapLocalRules.value.filter(matchesSearch))
const filteredAgentMocks = computed(() => agentMocks.value.filter(matchesSearch))

// --- agent-owned mocks ---
// Selection is mutually exclusive with the user's own rules: one editor, one
// subject. The key lives in the store so the traffic table can preselect the
// rule that mocked a row.
const selectedAgentKey = selectedAgentMockKey
const selectedAgentMock = computed(() =>
  agentMocks.value.find(m => m.key === selectedAgentKey.value) || null
)

// The editor below doesn't care which list a rule came from. An agent's mock
// arrives wrapped so that writing to it records an override instead of mutating
// a list the agent owns — see `agentRuleProxy`. Everything downstream (the
// omnibar, the status autocomplete, the header grids) is untouched.
const activeRule = computed(() => {
  if (selectedAgentKey.value) {
    return selectedAgentMock.value ? agentRuleProxy(selectedAgentKey.value, 'local') : null
  }
  return mapLocalRules.value.find(r => r.id === selectedRuleId.value)
})

const isAgentRule = computed(() => !!selectedAgentKey.value && !!selectedAgentMock.value)
const isOverridden = (field) => !!selectedAgentMock.value?.overridden?.includes(field)
const anyOverridden = computed(() => agentMocks.value.some(m => m.overridden?.length))

// A response sequence has no control in this editor (it's an agent-only
// field), so it's described in a sentence instead of hidden. The delay has
// its own field below, so it's left out of the notice.
const ruleExtras = computed(() => describeMockExtras(activeRule.value, { delay: false }))

// Per-rule latency. Kept as a number with 0 meaning none, which is what the
// backend's `rule.get("delay_ms") or 0` and the "+N ms" badges expect. The
// backend caps a delay at 60 s, so the field does too rather than letting a
// larger value silently serve as 60 s.
const MAX_DELAY_MS = 60000
const delayMs = computed({
  // '' rather than 0 so a rule without a delay shows the placeholder.
  get: () => activeRule.value?.delay_ms || '',
  set: (v) => {
    if (!activeRule.value) return
    const n = Math.round(Number(v))
    activeRule.value.delay_ms = Number.isFinite(n) ? Math.min(Math.max(n, 0), MAX_DELAY_MS) : 0
  },
})
// The setter clamps, but a clamp to the value already stored doesn't change
// anything reactive, so the box could keep showing what was typed.
const onDelayBlur = (e) => { e.target.value = delayMs.value || '' }

const selectAgentMock = (key) => {
  selectedAgentKey.value = key
  selectedRuleId.value = null
}

// Keep the two selections exclusive when the user picks one of their own rules.
watch(selectedRuleId, (id) => { if (id != null) selectedAgentKey.value = null })

// Drop the selection if the agent's next scenario doesn't include this rule, so
// the editor can't end up showing something that isn't live.
watch(agentMocks, (mocks) => {
  if (selectedAgentKey.value && !mocks.some(m => m.key === selectedAgentKey.value)) {
    selectedAgentKey.value = null
  }
})

/** Fork just this rule into the user's own list, agent copy left alone. */
const copyAgentRuleToMine = () => {
  const m = selectedAgentMock.value
  if (!m) return
  adoptAgentScenario(
    { name: agentScenario.value?.name, mocks: [m], rewrites: [] },
    { active: false }
  )
  selectedAgentKey.value = null
  const mine = mapLocalRules.value[mapLocalRules.value.length - 1]
  if (mine) selectedRuleId.value = mine.id
}
const activeTab = ref('Body')
const queryParams = ref([{ key: '', value: '' }])
const responseHeaders = ref([{ key: '', value: '' }])
const reqHeadersMod = ref([{ key: '', value: '' }])
const showMethodMenu = ref(false)

const selectMethod = (m) => {
  if (activeRule.value) activeRule.value.method = m
  showMethodMenu.value = false
  syncMapLocalRules()
}

// --- 2. PARAMETER SYNC LOGIC (Defined first to avoid init errors) ---

const syncPatternToParams = () => {
  if (!activeRule.value) return

  const url = activeRule.value.pattern || ''
  const parts = url.split('?')
  const newParams = []

  if (parts.length > 1 && parts[1]) {
    const pairs = parts[1].split('&')

    pairs.forEach(pair => {
      // Hardened split: only splits on the first '=' to protect base64 values
      const eqIndex = pair.indexOf('=')
      
      if (eqIndex !== -1) {
        const k = pair.slice(0, eqIndex)
        const v = pair.slice(eqIndex + 1)
        newParams.push({
          key: decodeURIComponent(k),
          value: decodeURIComponent(v)
        })
      } else if (pair) {
        newParams.push({
          key: decodeURIComponent(pair),
          value: ''
        })
      }
    })
  }

  // Always keep one empty row at the bottom for easy typing
  newParams.push({ key: '', value: '' })
  queryParams.value = newParams
}

const syncParamsToPattern = () => {
  if (!activeRule.value) return

  let base = activeRule.value.pattern.split('?')[0] || ''
  const params = []

  queryParams.value.forEach(p => {
    if (p.key) {
      params.push(`${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`)
    }
  })

  if (params.length > 0) {
    activeRule.value.pattern = `${base}?${params.join('&')}`
  } else {
    activeRule.value.pattern = base
  }
}

const checkParamRow = (index) => {
  if (index === queryParams.value.length - 1 && queryParams.value[index].key !== '') {
    queryParams.value.push({ key: '', value: '' })
  }
}

const removeParamRow = (index) => {
  queryParams.value.splice(index, 1)

  if (queryParams.value.length === 0) {
    queryParams.value.push({ key: '', value: '' })
  }

  syncParamsToPattern()
}

const syncRuleToHeaders = () => {
  if (!activeRule.value) return

  const newHeaders = []
  try {
    const parsed = JSON.parse(activeRule.value.headers || '{}')
    for (const [k, v] of Object.entries(parsed)) {
      newHeaders.push({ key: k, value: String(v) })
    }
  } catch (e) {
    // If JSON is invalid, keep current grid as-is
  }

  newHeaders.push({ key: '', value: '' })
  responseHeaders.value = newHeaders
}

const syncHeadersToRule = () => {
  if (!activeRule.value) return

  const obj = {}
  responseHeaders.value.forEach(h => {
    if (h.key.trim()) obj[h.key.trim()] = h.value
  })
  activeRule.value.headers = JSON.stringify(obj, null, 2)
}

const checkHeaderRow = (index) => {
  if (index === responseHeaders.value.length - 1 && responseHeaders.value[index].key !== '') {
    responseHeaders.value.push({ key: '', value: '' })
  }
}

const removeHeaderRow = (index) => {
  responseHeaders.value.splice(index, 1)

  if (responseHeaders.value.length === 0) {
    responseHeaders.value.push({ key: '', value: '' })
  }

  syncHeadersToRule()
}

const syncRuleToReqHeaders = () => {
  if (!activeRule.value) return

  const newHeaders = []
  const mod = activeRule.value.req_headers_mod
  if (mod && typeof mod === 'object') {
    for (const [k, v] of Object.entries(mod)) {
      newHeaders.push({ key: k, value: String(v) })
    }
  }

  newHeaders.push({ key: '', value: '' })
  reqHeadersMod.value = newHeaders
}

const syncReqHeadersToRule = () => {
  if (!activeRule.value) return

  const obj = {}
  reqHeadersMod.value.forEach(h => {
    if (h.key.trim()) obj[h.key.trim()] = h.value
  })
  activeRule.value.req_headers_mod = obj
}

const checkReqHeaderRow = (index) => {
  if (index === reqHeadersMod.value.length - 1 && reqHeadersMod.value[index].key !== '') {
    reqHeadersMod.value.push({ key: '', value: '' })
  }
}

const removeReqHeaderRow = (index) => {
  reqHeadersMod.value.splice(index, 1)

  if (reqHeadersMod.value.length === 0) {
    reqHeadersMod.value.push({ key: '', value: '' })
  }

  syncReqHeadersToRule()
}

// --- 3. WATCHERS ---

watch(mapLocalRules, (newRules) => {
  // Don't yank the editor away from an agent rule the user is reading just
  // because their own list changed.
  if (newRules.length > 0 && !selectedRuleId.value && !selectedAgentKey.value) {
    selectedRuleId.value = newRules[0].id
  }
}, { immediate: true, deep: true })

watch(activeRule, (rule) => {
  if (rule) {
    syncPatternToParams()
    syncRuleToHeaders()
    syncRuleToReqHeaders()
  }
}, { immediate: true })

watch(showMapModal, (isOpen) => {
  if (isOpen && activeRule.value) {
    syncPatternToParams()
    syncRuleToHeaders()
    syncRuleToReqHeaders()
  }
})

// --- 4. STATUS AUTOCOMPLETE ---

const HTTP_STATUS_CODES = [
  { code: 100, label: 'Continue' },
  { code: 101, label: 'Switching Protocols' },
  { code: 200, label: 'OK' },
  { code: 201, label: 'Created' },
  { code: 202, label: 'Accepted' },
  { code: 204, label: 'No Content' },
  { code: 206, label: 'Partial Content' },
  { code: 301, label: 'Moved Permanently' },
  { code: 302, label: 'Found' },
  { code: 304, label: 'Not Modified' },
  { code: 307, label: 'Temporary Redirect' },
  { code: 308, label: 'Permanent Redirect' },
  { code: 400, label: 'Bad Request' },
  { code: 401, label: 'Unauthorized' },
  { code: 403, label: 'Forbidden' },
  { code: 404, label: 'Not Found' },
  { code: 405, label: 'Method Not Allowed' },
  { code: 408, label: 'Request Timeout' },
  { code: 409, label: 'Conflict' },
  { code: 410, label: 'Gone' },
  { code: 422, label: 'Unprocessable Entity' },
  { code: 429, label: 'Too Many Requests' },
  { code: 500, label: 'Internal Server Error' },
  { code: 501, label: 'Not Implemented' },
  { code: 502, label: 'Bad Gateway' },
  { code: 503, label: 'Service Unavailable' },
  { code: 504, label: 'Gateway Timeout' },
]

const statusInputValue = ref('')
const statusDropdownOpen = ref(false)
const statusHighlightIndex = ref(-1)

// The suggestions are teleported to <body> (the sheet's backdrop-filter would
// otherwise clip a fixed menu), so they're placed under the input by hand.
const statusInputEl = ref(null)
const statusMenuStyle = ref({})
const placeStatusMenu = () => {
  const r = statusInputEl.value?.getBoundingClientRect()
  if (!r) return
  const h = 240
  const below = r.bottom + 4
  const top = below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 4) : below
  statusMenuStyle.value = { left: `${r.left}px`, top: `${top}px` }
}
watch(statusDropdownOpen, (open) => { if (open) placeStatusMenu() })

const statusSuggestions = computed(() => {
  const q = statusInputValue.value.trim()
  if (!q) return HTTP_STATUS_CODES
  return HTTP_STATUS_CODES.filter(s =>
    String(s.code).startsWith(q) || s.label.toLowerCase().includes(q.toLowerCase())
  )
})

const onStatusInput = (e) => {
  statusInputValue.value = e.target.value
  statusDropdownOpen.value = true
  statusHighlightIndex.value = -1
  const num = parseInt(e.target.value)
  if (!isNaN(num) && activeRule.value) activeRule.value.status = num
}

const onStatusFocus = () => {
  statusInputValue.value = String(activeRule.value?.status ?? 200)
  statusDropdownOpen.value = true
  statusHighlightIndex.value = -1
}

const onStatusBlur = () => {
  setTimeout(() => { statusDropdownOpen.value = false }, 150)
}

const selectStatus = (code) => {
  if (activeRule.value) activeRule.value.status = code
  statusInputValue.value = String(code)
  statusDropdownOpen.value = false
}

const getStatusClass = (code) => {
  if (code >= 100 && code < 200) return 'status-1xx'
  if (code >= 200 && code < 300) return 'status-2xx'
  if (code >= 300 && code < 400) return 'status-3xx'
  if (code >= 400 && code < 500) return 'status-4xx'
  if (code >= 500 && code < 600) return 'status-5xx'
  return ''
}

const statusInputClass = computed(() => getStatusClass(activeRule.value?.status ?? 200))

const onStatusKeydown = (e) => {
  if (!statusDropdownOpen.value) return
  const list = statusSuggestions.value
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    statusHighlightIndex.value = Math.min(statusHighlightIndex.value + 1, list.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    statusHighlightIndex.value = Math.max(statusHighlightIndex.value - 1, 0)
  } else if (e.key === 'Enter' && statusHighlightIndex.value >= 0) {
    e.preventDefault()
    selectStatus(list[statusHighlightIndex.value].code)
  } else if (e.key === 'Escape') {
    statusDropdownOpen.value = false
  }
}

watch(activeRule, (rule) => {
  if (rule) statusInputValue.value = String(rule.status ?? 200)
}, { immediate: true })

// --- 5. RULE MANAGEMENT ---

const addNewRule = () => {
  const newRule = {
    id: Date.now(),
    active: true,
    label: '',
    method: 'ANY',
    pattern: 'api.example.com/*',
    status: 200,
    headers: '{\n  "Content-Type": "application/json"\n}',
    body: '',
    body_source: 'inline',
    file_path: '',
    delay_ms: 0,
  }
  mapLocalRules.value.unshift(newRule)
  selectedRuleId.value = newRule.id
}

const deleteRule = (id) => {
  mapLocalRules.value = mapLocalRules.value.filter(r => r.id !== id)
  if (selectedRuleId.value === id) {
    selectedRuleId.value = mapLocalRules.value.length ? mapLocalRules.value[0].id : null
  }
}

// --- groups ---
// Chrome-style groups over the list; the list component owns drag & drop and
// the group headers, this just creates groups and keeps the selection sane.
const groupsCtl = useRuleGroups(mapLocalRules, mapLocalGroups)
const onGroupDeleted = (ids) => {
  if (ids.some(id => String(id) === String(selectedRuleId.value))) {
    selectedRuleId.value = mapLocalRules.value.length ? mapLocalRules.value[0].id : null
  }
}

const saveAndApplyRules = () => {
  syncMapLocalRules()
  showMapModal.value = false
}

const browseFile = async () => {
  if (!activeRule.value) return
  const filePath = await window.electronAPI?.selectFile()
  if (filePath) {
    activeRule.value.file_path = filePath
    activeRule.value.body_source = 'file'
  }
}
</script>

<template>
  <DialogShell ref="shellRef" :open="showMapModal" @close="saveAndApplyRules"
               title="Map Local" subtitle="Answer matching requests with a local response instead of the server's"
               :icon="FileSymlink" width="1040px" height="680px" :dialog-style="modalStyle" flush>
    <template #chrome>
      <span v-for="d in ['n','ne','e','se','s','sw','w','nw']" :key="d" :class="['resize-edge', `resize-${d}`]"
            @mousedown.prevent.stop="startResize(d, $event)" />
    </template>

    <template #header-actions>
      <label class="ml-enable" :title="enableMapLocal ? 'Map Local is on' : 'Map Local is off'">
        <span>Enabled</span>
        <span class="switch sm" :class="{ on: enableMapLocal }" @click="enableMapLocal = !enableMapLocal" />
      </label>
    </template>

    <div class="dlg-split">
      <!-- Rule list -->
      <aside class="dlg-list ml-list" :style="{ width: sidebarWidth + 'px' }">
        <span class="ml-list-resizer" title="Drag to resize" @mousedown.prevent.stop="startSidebarResize"></span>

        <div class="dlg-list-head">
          <span class="grow">Rules</span>
          <button class="btn sm icon btn-plain" @click="addNewRule" title="Add rule"><Plus :size="15" :stroke-width="2" /></button>
        </div>

        <div class="ml-search">
          <div class="search-field">
            <Search :size="13" :stroke-width="2" />
            <input v-model="ruleSearch" type="text" placeholder="Search" @keydown.esc.stop="ruleSearch = ''" />
            <button v-if="ruleSearch" class="ml-search-clear" title="Clear search" @click="ruleSearch = ''">
              <X :size="10" :stroke-width="3" />
            </button>
          </div>
        </div>

        <div class="dlg-list-scroll">
          <!--
            Agent-owned mocks, shown above the user's own so it's obvious at a
            glance that something else is intercepting. Same row, same editor
            as the user's own rules — only the tint and the MCP tag differ, so
            ownership is visible without the rule becoming a second-class one.
          -->
          <div v-if="agentMocks.length" class="ml-agent">
            <div class="ml-agent-head">
              <span class="badge warning ml-mcp">MCP</span>
              <span class="ml-agent-owner" :title="`Installed by ${agentLabel}`">{{ agentLabel }}</span>
            </div>
            <div class="ml-agent-actions">
              <button v-if="anyOverridden" class="btn sm btn-plain"
                      title="Discard all your edits to these rules and use the agent's versions"
                      @click="clearAgentRuleOverride(null, 'local')">Revert All</button>
              <button class="btn sm btn-plain" title="Copy these rules into your own list, switched off"
                      @click="adoptAgentScenario(agentScenario, { active: false })">Copy All</button>
              <span class="grow" />
              <button class="btn sm ml-stop" title="Remove the agent's rules and restore your own"
                      @click="stopAgentScenario"><CircleStop :size="13" :stroke-width="2" />Stop</button>
            </div>

            <div v-for="m in filteredAgentMocks" :key="m.key"
                 class="dlg-row ml-row ml-row--agent"
                 :class="{ active: selectedAgentKey === m.key, disabled: m.active === false }"
                 @click="selectAgentMock(m.key)">
              <input type="checkbox" class="check" :checked="m.active !== false"
                     :title="m.active !== false ? 'Switch this mock off' : 'Switch this mock back on'"
                     @click.stop
                     @change="e => agentRuleProxy(m.key, 'local').active = e.target.checked" />
              <div class="dlg-row-text">
                <span class="dlg-row-title" :title="m.label || m.pattern">{{ m.label || m.pattern }}</span>
                <span class="ml-row-sub">
                  <span class="ml-method" :class="`m-${(m.method||'ANY').toLowerCase()}`">{{ m.method || 'ANY' }}</span>
                  <span class="ml-status" :class="getStatusClass(m.status)">{{ m.status }}</span>
                  <span v-if="m.responses?.length" class="ml-tag" :title="describeMockExtras(m)">sequence</span>
                  <span v-if="m.delay_ms" class="ml-tag" :title="describeMockExtras(m)">+{{ m.delay_ms }} ms</span>
                  <span v-if="m.overridden?.length" class="ml-tag ml-tag--owned" title="You've taken over this rule">edited</span>
                </span>
              </div>
              <span class="ml-agent-dot" aria-hidden="true" :title="`Owned by ${agentLabel}`"></span>
            </div>
          </div>

          <RuleGroupList :ctl="groupsCtl" :selected-id="selectedRuleId"
                         :filter="matchesSearch" :searching="!!ruleSearch.trim()"
                         @deleted="onGroupDeleted" @delete-rule="deleteRule" @select="selectedRuleId = $event">
            <template #row="{ rule }">
              <div class="dlg-row ml-row" :class="{ active: selectedRuleId === rule.id, disabled: !rule.active }"
                   @click="selectedRuleId = rule.id">
                <input type="checkbox" class="check" v-model="rule.active" @click.stop />
                <div class="dlg-row-text">
                  <span class="dlg-row-title" :title="rule.label || rule.pattern">
                    {{ rule.label || rule.pattern || 'New Rule' }}
                  </span>
                  <span class="ml-row-sub">
                    <span class="ml-method" :class="`m-${(rule.method||'ANY').toLowerCase()}`">{{ rule.method || 'ANY' }}</span>
                    <span class="ml-status" :class="getStatusClass(rule.status)">{{ rule.status }}</span>
                    <span v-if="rule.delay_ms" class="ml-tag" :title="`Served after a ${rule.delay_ms} ms delay`">+{{ rule.delay_ms }} ms</span>
                    <span v-if="rule.label" class="ml-row-pattern">{{ rule.pattern }}</span>
                  </span>
                </div>
                <div class="dlg-row-actions">
                  <button class="btn sm icon btn-plain danger" @click.stop="deleteRule(rule.id)" title="Delete rule">
                    <Trash2 :size="13" />
                  </button>
                </div>
              </div>
            </template>
          </RuleGroupList>

          <div v-if="ruleSearch && (mapLocalRules.length || agentMocks.length) && !filteredRules.length && !filteredAgentMocks.length"
               class="dlg-empty ml-list-empty">
            <span class="dlg-empty-sub">No rules match “{{ ruleSearch }}”.</span>
          </div>

          <div v-if="mapLocalRules.length === 0 && !mapLocalGroups.length" class="dlg-empty ml-list-empty">
            <template v-if="agentMocks.length">
              <span class="dlg-empty-sub">No rules of your own — the rules above belong to {{ agentLabel }}.</span>
            </template>
            <template v-else>
              <span class="dlg-empty-sub">
                No rules yet. Add one to serve a local response,
                or <a class="link" @click="showMcpSetupModal = true">let an AI agent drive them</a>.
              </span>
              <button class="btn sm btn-tinted" @click="addNewRule"><Plus :size="13" :stroke-width="2.25" />Add Rule</button>
            </template>
          </div>
        </div>

        <div class="dlg-list-foot">
          <button class="btn sm btn-plain" @click="exportRules(mapLocalRules, 'OpenProxy_MapLocal', mapLocalGroups)"><Upload :size="13" />Export</button>
          <label class="btn sm btn-plain">
            <Download :size="13" />Import
            <input type="file" accept=".json" hidden @change="(e) => importRules(e, mapLocalRules, mapLocalGroups)" />
          </label>
        </div>
      </aside>

      <!-- Rule editor -->
      <section class="dlg-detail ml-detail">
        <template v-if="activeRule">
          <!-- Ownership is a property of the rule, not a different editor. -->
          <div v-if="isAgentRule" class="notice warning ml-notice">
            <Bot :size="15" :stroke-width="2" />
            <span>
              Installed by <strong>{{ agentLabel }}</strong>. Anything you change here is yours
              from now on — it's re-applied on top of the agent's rule every time it reinstalls
              this scenario, so its next run won't quietly undo your edit.
            </span>
          </div>
          <!-- Behaviour this editor can't express: say it rather than hide it,
               or the traffic table shows statuses the status box doesn't. -->
          <div v-if="ruleExtras" class="notice ml-notice">
            <Info :size="15" :stroke-width="2" />
            <span>
              <strong>{{ ruleExtras }}.</strong>
              The status and body below are the base response; the sequence was set by an agent
              and can't be edited here.
            </span>
          </div>

          <div class="form-section">
            <div class="form-group">
              <div class="form-row">
                <span class="form-label">Name<span v-if="isOverridden('label')" class="badge accent ml-owned">Yours</span></span>
                <div class="form-control">
                  <input type="text" v-model="activeRule.label" class="input" placeholder="Optional — e.g. Get user profile" />
                </div>
              </div>
              <!-- Agent rules live outside the user's list, so they can't be grouped. -->
              <div v-if="!isAgentRule" class="form-row">
                <span class="form-label">Group</span>
                <div class="form-control">
                  <RuleGroupPicker :rule="activeRule" :ctl="groupsCtl" size="field" />
                </div>
              </div>
              <div class="form-row">
                <span class="form-label">Request<span v-if="isOverridden('pattern')" class="badge accent ml-owned">Yours</span></span>
                <div class="form-control">
                  <select class="select ml-method-select" :class="`m-${(activeRule.method||'ANY').toLowerCase()}`"
                          :value="activeRule.method || 'ANY'" title="Method"
                          @change="selectMethod($event.target.value)">
                    <option v-for="m in ['ANY', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']" :key="m" :value="m">{{ m }}</option>
                  </select>
                  <input type="text" v-model="activeRule.pattern" class="input mono"
                         :class="{ 'ml-owned-input': isOverridden('pattern') }"
                         placeholder="e.g. api.example.com/*" @input="syncPatternToParams" />
                </div>
              </div>
              <div class="form-row">
                <span class="form-label">Response</span>
                <div class="form-control ml-response">
                  <span class="ml-inline-label">Status<span v-if="isOverridden('status')" class="badge accent ml-owned">Yours</span></span>
                  <input
                    ref="statusInputEl"
                    type="text"
                    class="input mono ml-status-input"
                    :class="[statusInputClass, { 'ml-owned-input': isOverridden('status') }]"
                    :value="statusInputValue"
                    @input="onStatusInput"
                    @focus="onStatusFocus"
                    @blur="onStatusBlur"
                    @keydown="onStatusKeydown"
                    autocomplete="off"
                  />
                  <span class="ml-status-text">{{ HTTP_STATUS_CODES.find(s => s.code === activeRule.status)?.label }}</span>
                  <span class="grow" />
                  <span class="ml-inline-label">Delay<span v-if="isOverridden('delay_ms')" class="badge accent ml-owned">Yours</span></span>
                  <div class="ml-delay">
                    <input type="number" min="0" :max="MAX_DELAY_MS" step="50" placeholder="0"
                           v-model.number="delayMs" class="input mono ml-delay-input"
                           :class="{ 'ml-owned-input': isOverridden('delay_ms') }"
                           title="Hold the mocked response this long before serving it, on top of any throttle"
                           @blur="onDelayBlur" />
                    <span class="ml-unit">ms</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="ml-tabbar">
            <div class="seg">
              <button class="seg-item" :class="{ active: activeTab === 'Body' }" @click="activeTab = 'Body'">
                Body<span v-if="isOverridden('body') || isOverridden('file_path')" class="ml-owned-dot" title="You've edited this"></span>
              </button>
              <button class="seg-item" :class="{ active: activeTab === 'Params' }" @click="activeTab = 'Params'">Query</button>
              <button class="seg-item" :class="{ active: activeTab === 'Req Headers' }" @click="activeTab = 'Req Headers'">
                Request Headers<span v-if="isOverridden('req_headers_mod')" class="ml-owned-dot" title="You've edited this"></span>
              </button>
              <button class="seg-item" :class="{ active: activeTab === 'Res Headers' }" @click="activeTab = 'Res Headers'">
                Response Headers<span v-if="isOverridden('headers')" class="ml-owned-dot" title="You've edited this"></span>
              </button>
            </div>
            <span class="grow" />
            <div v-if="activeTab === 'Body'" class="seg ml-source">
              <button class="seg-item" :class="{ active: (activeRule.body_source || 'inline') === 'inline' }"
                      @click="activeRule.body_source = 'inline'; activeRule.file_path = ''">Inline</button>
              <button class="seg-item" :class="{ active: activeRule.body_source === 'file' }"
                      @click="activeRule.body_source = 'file'">File</button>
            </div>
          </div>

          <!-- Body -->
          <template v-if="activeTab === 'Body'">
            <div v-if="(activeRule.body_source || 'inline') === 'inline'" class="editor-well ml-editor">
              <CodeMirrorEditor v-model="activeRule.body" :extensions="extensions" class="ml-codemirror" />
            </div>

            <div v-else class="form-section ml-file">
              <div class="form-group">
                <div class="form-row">
                  <span class="form-label">File</span>
                  <div class="form-control">
                    <input type="text" class="input mono ml-file-input" v-model="activeRule.file_path"
                           placeholder="No file selected" readonly :title="activeRule.file_path" />
                    <button class="btn sm" @click="browseFile"><FolderOpen :size="13" :stroke-width="2" />Choose…</button>
                  </div>
                </div>
              </div>
              <p class="form-hint">
                Any file on disk works (.json, .png, .jpg, .html, …). The Content-Type is detected from
                the file extension unless you set one under Response Headers.
              </p>
              <code v-if="activeRule.file_path" class="code-block ml-file-path">{{ activeRule.file_path }}</code>
            </div>
          </template>

          <!-- Query parameters -->
          <div v-if="activeTab === 'Params'" class="ml-kv-wrap">
            <p class="form-hint ml-kv-hint">Query parameters, kept in sync with the URL pattern.</p>
            <div class="ml-kv">
              <div class="ml-kv-head"><span>Key</span><span>Value</span><span></span></div>
              <div class="ml-kv-row" v-for="(param, index) in queryParams" :key="index">
                <input type="text" v-model="param.key" placeholder="e.g. page" class="ml-kv-input"
                       @input="syncParamsToPattern(); checkParamRow(index)" />
                <input type="text" v-model="param.value" placeholder="e.g. 1" class="ml-kv-input"
                       @input="syncParamsToPattern()" />
                <button class="ml-kv-del" @click="removeParamRow(index)" title="Remove"><X :size="12" :stroke-width="2.25" /></button>
              </div>
            </div>
          </div>

          <!-- Response headers -->
          <div v-if="activeTab === 'Res Headers'" class="ml-kv-wrap">
            <p class="form-hint ml-kv-hint">Sent back with the mocked response.</p>
            <div class="ml-kv">
              <div class="ml-kv-head"><span>Header</span><span>Value</span><span></span></div>
              <div class="ml-kv-row" v-for="(header, index) in responseHeaders" :key="index">
                <input type="text" v-model="header.key" placeholder="e.g. Content-Type" class="ml-kv-input"
                       @input="syncHeadersToRule(); checkHeaderRow(index)" />
                <input type="text" v-model="header.value" placeholder="e.g. application/json" class="ml-kv-input"
                       @input="syncHeadersToRule()" />
                <button class="ml-kv-del" @click="removeHeaderRow(index)" title="Remove"><X :size="12" :stroke-width="2.25" /></button>
              </div>
            </div>
          </div>

          <!-- Request headers -->
          <div v-if="activeTab === 'Req Headers'" class="ml-kv-wrap">
            <p class="form-hint ml-kv-hint">Override headers on the intercepted request.</p>
            <div class="ml-kv">
              <div class="ml-kv-head"><span>Header</span><span>Value</span><span></span></div>
              <div class="ml-kv-row" v-for="(header, index) in reqHeadersMod" :key="index">
                <input type="text" v-model="header.key" placeholder="e.g. os" class="ml-kv-input"
                       @input="syncReqHeadersToRule(); checkReqHeaderRow(index)" />
                <input type="text" v-model="header.value" placeholder="e.g. android" class="ml-kv-input"
                       @input="syncReqHeadersToRule()" />
                <button class="ml-kv-del" @click="removeReqHeaderRow(index)" title="Remove"><X :size="12" :stroke-width="2.25" /></button>
              </div>
            </div>
          </div>
        </template>

        <div v-else class="dlg-empty">
          <FileSymlink :size="30" :stroke-width="1.5" />
          <span class="dlg-empty-title">No Rule Selected</span>
          <span class="dlg-empty-sub">Select a rule on the left, or add one to serve a local response.</span>
        </div>
      </section>
    </div>

    <template #footer>
      <!--
        An agent's rule is already live, so there's nothing to save — the
        footer offers the two things that are actually useful instead.
      -->
      <template v-if="isAgentRule">
        <span class="dlg-footer-note">Live — installed by {{ agentLabel }}</span>
        <span class="spacer" />
        <button v-if="selectedAgentMock.overridden?.length" class="btn"
                title="Discard your edits and use the agent's version again"
                @click="clearAgentRuleOverride(selectedAgentMock.key, 'local')">
          <Undo2 :size="13" :stroke-width="2" />Revert to Agent's Version
        </button>
        <button class="btn" @click="copyAgentRuleToMine"><Copy :size="13" :stroke-width="2" />Copy to My Rules</button>
        <button class="btn btn-primary" @click="showMapModal = false">Done</button>
      </template>
      <template v-else>
        <span class="dlg-footer-note">{{ mapLocalRules.filter(r => r.active).length }} of {{ mapLocalRules.length }} rules active</span>
        <span class="spacer" />
        <button class="btn btn-primary" @click="saveAndApplyRules">Save & Apply</button>
      </template>
    </template>
  </DialogShell>

  <!-- Status suggestions, outside the sheet so nothing clips them. -->
  <Teleport to="body">
    <div v-if="showMapModal && activeRule && statusDropdownOpen && statusSuggestions.length"
         class="glass-menu glass-strong ml-status-menu" :style="statusMenuStyle">
      <div
        v-for="(s, i) in statusSuggestions"
        :key="s.code"
        class="gm-item ml-status-option"
        :class="{ highlighted: i === statusHighlightIndex }"
        @mousedown.prevent="selectStatus(s.code)"
      >
        <span class="ml-status-code" :class="getStatusClass(s.code)">{{ s.code }}</span>
        <span class="ml-status-desc">{{ s.label }}</span>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.ml-enable { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--fg-secondary); margin-right: 6px; }
.grow { flex: 1; }

/* ---- list ------------------------------------------------------------- */
.ml-list { position: relative; min-width: 200px; }
.ml-list-resizer {
  position: absolute; top: 12px; bottom: 12px; right: -7px; width: 8px; z-index: 5;
  cursor: col-resize; border-radius: 4px; transition: background 0.15s;
}
.ml-list-resizer:hover { background: var(--accent-muted); }

.ml-search { padding: 0 8px 8px; }
.ml-search .search-field { background: var(--bg-input); box-shadow: inset 0 0 0 0.5px var(--border); }
.ml-search-clear {
  display: inline-flex; align-items: center; justify-content: center;
  width: 14px; height: 14px; padding: 0; border: none; border-radius: 50%;
  background: var(--fg-muted); color: var(--bg-input); cursor: default; flex-shrink: 0;
}
.ml-search-clear:hover { background: var(--fg-secondary); }

.ml-list-empty { padding: 24px 12px; }

.ml-row { min-height: 40px; }
.ml-row-sub {
  display: flex; align-items: center; gap: 5px; min-width: 0;
  font-size: 11px; color: var(--fg-muted); white-space: nowrap; overflow: hidden;
}
.ml-row-pattern { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-family: var(--font-mono); }

.ml-method {
  flex-shrink: 0; font-family: var(--font-mono); font-size: 9.5px; font-weight: 700; letter-spacing: 0.02em;
  padding: 0 4px; border-radius: 4px; line-height: 15px;
  color: var(--fg-muted); background: var(--glass-pressed);
}
.ml-status { flex-shrink: 0; font-family: var(--font-mono); font-size: 10.5px; font-weight: 600; }
.ml-tag {
  flex-shrink: 0; font-size: 9.5px; font-weight: 600; line-height: 14px;
  padding: 0 5px; border-radius: 4px;
  background: var(--warning-muted); color: var(--warning);
}
.ml-tag--owned { background: var(--accent-muted); color: var(--accent); }

/* Method colours from the theme; used by the badge and the select text. */
.m-get    { color: var(--method-get); }
.m-post   { color: var(--method-post); }
.m-put    { color: var(--method-put); }
.m-patch  { color: var(--method-patch); }
.m-delete { color: var(--method-delete); }
.m-head, .m-options { color: var(--method-other); }
.ml-method.m-get    { background: color-mix(in srgb, var(--method-get) 14%, transparent); }
.ml-method.m-post   { background: color-mix(in srgb, var(--method-post) 14%, transparent); }
.ml-method.m-put    { background: color-mix(in srgb, var(--method-put) 14%, transparent); }
.ml-method.m-patch  { background: color-mix(in srgb, var(--method-patch) 14%, transparent); }
.ml-method.m-delete { background: color-mix(in srgb, var(--method-delete) 14%, transparent); }
.ml-method.m-head, .ml-method.m-options { background: color-mix(in srgb, var(--method-other) 14%, transparent); }

.status-1xx { color: var(--fg-muted); }
.status-2xx { color: var(--success); }
.status-3xx { color: var(--accent); }
.status-4xx { color: var(--warning); }
.status-5xx { color: var(--error); }

/* On the selected (accent) row everything reads white. */
.dlg-row.active .ml-row-sub, .dlg-row.active .ml-status { color: rgba(255, 255, 255, 0.85); }
.dlg-row.active .ml-method, .dlg-row.active .ml-tag { color: #fff; background: rgba(255, 255, 255, 0.2); }

/* Agent-owned mocks: tinted block with the agent's name and controls. */
.ml-agent {
  margin-bottom: 6px; padding: 4px 4px 4px;
  border-radius: 11px; background: var(--warning-muted);
}
.ml-agent-head { display: flex; align-items: center; gap: 6px; padding: 4px 6px 2px; }
.ml-mcp { height: 16px; padding: 0 5px; font-size: 9.5px; letter-spacing: 0.03em; }
.ml-agent-owner {
  flex: 1; min-width: 0; font-size: 12px; font-weight: 600; color: var(--fg-primary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ml-agent-actions { display: flex; align-items: center; gap: 2px; padding: 2px 2px 4px; }
.ml-agent-actions .btn { padding: 0 8px; }
.ml-stop { background: var(--warning); color: #fff; box-shadow: none; }
.ml-stop:hover { background: var(--warning); filter: brightness(1.08); }
.ml-row--agent:not(.active):hover { background: color-mix(in srgb, var(--warning) 14%, transparent); }
/* Sits where the user's rows show their delete button. */
.ml-agent-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--warning); flex-shrink: 0; margin: 0 6px; }
.dlg-row.active .ml-agent-dot { background: #fff; }

/* ---- editor ------------------------------------------------------------ */
.ml-detail { gap: 12px; }
.ml-detail > .form-section { margin-top: 0; }
.ml-notice { flex-shrink: 0; }

.form-label { display: inline-flex; align-items: center; }
.ml-owned { height: 15px; padding: 0 5px; margin-left: 6px; font-size: 9.5px; }
.ml-owned-input { box-shadow: inset 3px 0 0 var(--accent); }
.ml-owned-dot { display: inline-block; width: 5px; height: 5px; border-radius: 50%; background: var(--accent); margin-left: 5px; }

.ml-method-select { width: 104px; flex-shrink: 0; font-family: var(--font-mono); font-size: 12px; font-weight: 700; }
.ml-method-select option { color: var(--fg-primary); }
.ml-method-select.m-any { color: var(--fg-secondary); }

.ml-response { justify-content: flex-start; }
.ml-inline-label { display: inline-flex; align-items: center; font-size: 12px; color: var(--fg-muted); flex-shrink: 0; }
.ml-status-input { width: 64px; flex-shrink: 0; text-align: center; font-weight: 700; }
.ml-status-text { font-size: 12px; color: var(--fg-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.ml-delay { position: relative; flex-shrink: 0; }
.ml-delay-input { width: 104px; padding-right: 28px; }
.ml-unit { position: absolute; right: 9px; top: 50%; transform: translateY(-50%); font-size: 11.5px; color: var(--fg-muted); pointer-events: none; }

.ml-tabbar { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.ml-source .seg-item { padding: 0 10px; }

.ml-editor { display: flex; flex-direction: column; min-height: 160px; }
.ml-codemirror { flex: 1; min-height: 0; overflow: hidden; font-size: 12.5px; }
.ml-codemirror :deep(.cm-editor) { height: 100% !important; background: transparent; }
.ml-codemirror :deep(.cm-gutters) { background: transparent; }

.ml-file { margin-top: 0; }
.ml-file-input { cursor: default; text-overflow: ellipsis; }
.ml-file-path { margin-top: 10px; }

/* Key / value grids */
.ml-kv-wrap { display: flex; flex-direction: column; min-height: 0; }
.ml-kv-hint { margin: 0 4px 8px; }
.ml-kv { border-radius: 12px; background: var(--glass-hover); overflow: hidden; }
.ml-kv-head, .ml-kv-row { display: grid; grid-template-columns: 1fr 1fr 32px; }
.ml-kv-head {
  font-size: 11px; font-weight: 600; color: var(--fg-muted);
  border-bottom: 1px solid var(--border-subtle);
}
.ml-kv-head > span { padding: 7px 12px 6px; }
.ml-kv-head > span + span:not(:last-child) { border-left: 1px solid var(--border-subtle); }
.ml-kv-row + .ml-kv-row { border-top: 1px solid var(--border-subtle); }
.ml-kv-input {
  min-width: 0; height: 32px; padding: 0 12px; box-sizing: border-box;
  border: none; background: transparent; outline: none;
  color: var(--fg-primary); font-family: var(--font-mono); font-size: 12px;
}
.ml-kv-input + .ml-kv-input { border-left: 1px solid var(--border-subtle); }
.ml-kv-input::placeholder { color: var(--fg-placeholder); }
.ml-kv-input:focus { background: var(--accent-muted); }
.ml-kv-del {
  display: flex; align-items: center; justify-content: center;
  padding: 0; border: none; background: transparent; color: var(--fg-muted);
  cursor: default; opacity: 0; transition: opacity 0.12s, color 0.12s;
}
.ml-kv-row:hover .ml-kv-del, .ml-kv-del:focus-visible { opacity: 1; }
.ml-kv-del:hover { color: var(--error); }

/* Status suggestions (teleported; above the dialog overlay). */
.ml-status-menu { z-index: 100001; min-width: 220px; max-height: 240px; overflow-y: auto; }
.ml-status-option { gap: 10px; }
.ml-status-option.highlighted { background: var(--accent); color: #fff; }
.ml-status-option:hover .ml-status-code, .ml-status-option.highlighted .ml-status-code,
.ml-status-option.highlighted .ml-status-desc { color: #fff; }
.ml-status-code { font-family: var(--font-mono); font-weight: 700; min-width: 30px; }
.ml-status-desc { color: var(--fg-muted); }
.ml-status-option:hover .ml-status-desc { color: rgba(255, 255, 255, 0.85); }
</style>
