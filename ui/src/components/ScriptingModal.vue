<script setup>
import { ref, computed, watch } from 'vue'
import { Codemirror } from 'vue-codemirror'
import { python } from '@codemirror/lang-python'
import { EditorView } from '@codemirror/view'
import { cmTheme } from '../composables/useTheme'
import { useEdgeResize } from '../composables/useEdgeResize'
import { FileCode, Plus, Trash2, Save, AlignLeft, Check, CircleAlert, ExternalLink } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import {
  showScriptingModal,
  scripts,
  selectedScriptId,
  wsConnection,
} from '../store.js'

const draftContent = ref('')
const draftName    = ref('')
const draftEnabled = ref(false)
const saving       = ref(false)
const renaming     = ref(false)
const shellRef     = ref(null)
const modalRef     = computed(() => shellRef.value?.el)
const { modalStyle, startResize } = useEdgeResize(modalRef, { minW: 500, minH: 380 })

const selectedScript = computed(() => scripts.value.find(s => s.id === selectedScriptId.value) ?? null)

watch(selectedScript, (s) => {
  if (!s) return
  draftContent.value = s.content
  draftName.value    = s.name
  draftEnabled.value = s.enabled
}, { immediate: true })

// If backend auto-disables a script due to error, reflect that in the draft
watch(
  () => selectedScript.value?.enabled,
  (v) => { if (v === false && draftEnabled.value) draftEnabled.value = false }
)

const hasUnsavedChanges = computed(() =>
  selectedScript.value && draftContent.value !== selectedScript.value.content
)

const extensions = computed(() => [
  python(),
  ...cmTheme.value,
  EditorView.lineWrapping,
])

const send = (msg) => {
  if (wsConnection?.readyState === WebSocket.OPEN)
    wsConnection.send(JSON.stringify(msg))
}

const openApiDocs = () =>
  window.electronAPI?.openExternal('https://docs.mitmproxy.org/stable/api/mitmproxy/http.html')

const save = () => {
  if (!selectedScript.value) return
  saving.value = true
  send({
    type:    'SCRIPT_SAVE',
    id:      selectedScript.value.id,
    name:    draftName.value,
    content: draftContent.value,
    enabled: draftEnabled.value,
  })
  setTimeout(() => { saving.value = false }, 600)
}

const toggleEnabled = () => {
  if (!selectedScript.value) return
  draftEnabled.value = !draftEnabled.value
  // If content matches saved, we can toggle live without a full save
  if (!hasUnsavedChanges.value) {
    send({ type: 'SCRIPT_TOGGLE', id: selectedScript.value.id, enabled: draftEnabled.value })
  }
}

const addScript = () => {
  send({ type: 'SCRIPT_NEW', name: 'New Script' })
}

const deleteScript = (id) => {
  send({ type: 'SCRIPT_DELETE', id })
}

const toggleScriptEnabled = (id, enabled) => {
  if (id === selectedScriptId.value) draftEnabled.value = enabled
  send({ type: 'SCRIPT_TOGGLE', id, enabled })
}

const selectScript = (id) => {
  selectedScriptId.value = id
}

const submitRename = (id, newName) => {
  if (!newName.trim()) return
  send({ type: 'SCRIPT_RENAME', id, name: newName.trim() })
  renaming.value = false
}

// ── Python formatter (PEP 8 basics, no external deps) ─────────────────────────
const formatting = ref(false)

const formatCode = () => {
  if (!draftContent.value) return
  formatting.value = true

  let lines = draftContent.value.split('\n')

  lines = lines.map(l => l.replace(/\t/g, '    ').trimEnd())

  // Collapse runs of more than 2 consecutive blank lines
  const collapsed = []
  let blanks = 0
  for (const line of lines) {
    if (line.trim() === '') {
      blanks++
      if (blanks <= 2) collapsed.push(line)
    } else {
      blanks = 0
      collapsed.push(line)
    }
  }

  // Ensure 2 blank lines before top-level def / class / async def
  const result = []
  for (let i = 0; i < collapsed.length; i++) {
    const line = collapsed[i]
    const stripped = line.trimStart()
    const indent = line.length - stripped.length
    const isTopLevel = indent === 0 &&
      (stripped.startsWith('def ') || stripped.startsWith('class ') || stripped.startsWith('async def '))

    if (isTopLevel) {
      let trailingBlanks = 0
      let j = result.length - 1
      while (j >= 0 && result[j].trim() === '') { trailingBlanks++; j-- }
      // Only add blanks if there's actual content above
      if (j >= 0) {
        while (trailingBlanks < 2) { result.push(''); trailingBlanks++ }
      }
    }
    result.push(line)
  }

  // Strip leading blank lines and ensure exactly one trailing newline
  while (result.length > 0 && result[0].trim() === '') result.shift()
  while (result.length > 0 && result[result.length - 1].trim() === '') result.pop()

  draftContent.value = result.join('\n') + '\n'
  setTimeout(() => { formatting.value = false }, 500)
}
</script>

<template>
  <DialogShell ref="shellRef" :open="showScriptingModal" @close="showScriptingModal = false"
               title="Scripts" subtitle="Python hooks that run on every flow passing through the proxy"
               :icon="FileCode" width="920px" height="600px" :dialog-style="modalStyle" flush>
    <template #chrome>
      <span v-for="d in ['n','ne','e','se','s','sw','w','nw']" :key="d" :class="['resize-edge', `resize-${d}`]"
            @mousedown.prevent.stop="startResize(d, $event)" />
    </template>

    <template #header-actions>
      <span class="badge">{{ scripts.length }} script{{ scripts.length !== 1 ? 's' : '' }}</span>
    </template>

    <div class="dlg-split" @keydown.shift.alt.f.prevent="formatCode">
      <!-- Script list -->
      <aside class="dlg-list sc-list">
        <div class="dlg-list-head">
          <span class="grow">Scripts</span>
          <button class="btn sm icon btn-plain" @click="addScript" title="Add script"><Plus :size="15" :stroke-width="2" /></button>
        </div>

        <div class="dlg-list-scroll">
          <div v-for="s in scripts" :key="s.id" class="dlg-row"
               :class="{ active: s.id === selectedScriptId, disabled: !s.enabled, errored: !!s.error }"
               @click="selectScript(s.id)">
            <input type="checkbox" class="check" :checked="s.enabled" title="Enable / disable script"
                   @click.stop @change="toggleScriptEnabled(s.id, $event.target.checked)" />
            <div class="dlg-row-text">
              <span class="dlg-row-title">{{ s.name }}</span>
              <span v-if="s.error" class="dlg-row-sub sc-row-error">Error — auto-disabled</span>
            </div>
            <CircleAlert v-if="s.error" :size="14" :stroke-width="2" class="sc-err-icon" />
            <div class="dlg-row-actions">
              <button class="btn sm icon btn-plain danger" @click.stop="deleteScript(s.id)" title="Delete script"><Trash2 :size="13" /></button>
            </div>
          </div>

          <div v-if="scripts.length === 0" class="dlg-empty">
            <span class="dlg-empty-sub">No scripts yet. Add one to start rewriting traffic with Python.</span>
            <button class="btn sm btn-tinted" @click="addScript"><Plus :size="13" :stroke-width="2.25" />Add Script</button>
          </div>
        </div>
      </aside>

      <!-- Editor -->
      <section class="dlg-detail sc-detail">
        <template v-if="selectedScript">
          <div class="sc-toolbar">
            <input class="input sc-name" v-model="draftName" placeholder="Script name" spellcheck="false"
                   @blur="submitRename(selectedScript.id, draftName)"
                   @keydown.enter.prevent="$event.target.blur()" />
            <button type="button" class="sc-toggle" role="switch" :aria-checked="draftEnabled"
                    :title="draftEnabled ? 'Script is on' : 'Script is off'" @click="toggleEnabled">
              <span class="switch sm" :class="{ on: draftEnabled }" />
              <span>{{ draftEnabled ? 'On' : 'Off' }}</span>
            </button>
            <span v-if="hasUnsavedChanges" class="badge warning">Unsaved</span>
            <span class="sc-spacer" />
            <button class="btn sm" :class="{ 'sc-done': formatting }" @click="formatCode" title="Format code (PEP 8) — Shift+Alt+F">
              <Check v-if="formatting" :size="13" :stroke-width="2.5" />
              <AlignLeft v-else :size="13" :stroke-width="2" />
              {{ formatting ? 'Formatted' : 'Format' }}
            </button>
            <button class="btn sm btn-primary" :class="{ 'sc-saved': saving }" @click="save" title="Save script">
              <Check v-if="saving" :size="13" :stroke-width="2.5" />
              <Save v-else :size="13" :stroke-width="2" />
              {{ saving ? 'Saved' : 'Save' }}
            </button>
          </div>

          <div class="editor-well sc-editor">
            <Codemirror v-model="draftContent" :extensions="extensions" :autofocus="true"
                        style="height: 100%; font-size: 12.5px;" />
          </div>

          <div v-if="selectedScript.error" class="notice danger sc-error">
            <CircleAlert :size="15" :stroke-width="2" />
            <div class="sc-error-body">
              <strong>Script error — auto-disabled</strong>
              <pre class="sc-error-pre">{{ selectedScript.error }}</pre>
            </div>
          </div>
        </template>

        <div v-else class="dlg-empty">
          <FileCode :size="30" :stroke-width="1.5" />
          <span class="dlg-empty-title">No Script Selected</span>
          <span class="dlg-empty-sub">Select a script on the left, or add one to start rewriting traffic.</span>
        </div>
      </section>
    </div>

    <template #footer>
      <span class="dlg-footer-note sc-hooks">
        Hooks <code>request(flow)</code> <code>response(flow)</code> <code>websocket_message(flow)</code> <code>error(flow)</code>
      </span>
      <span class="spacer" />
      <button class="btn btn-plain" @click="openApiDocs"><ExternalLink :size="13" />Flow API</button>
      <button class="btn btn-primary" @click="showScriptingModal = false">Done</button>
    </template>
  </DialogShell>
</template>

<style scoped>
.sc-list { width: 230px; }
.dlg-row.errored:not(.active) .dlg-row-title { color: var(--error); }
.sc-row-error { font-family: inherit; color: var(--error); }
.dlg-row.active .sc-row-error { color: rgba(255, 255, 255, 0.85); }
.sc-err-icon { flex-shrink: 0; color: var(--error); }
.dlg-row.active .sc-err-icon { color: #fff; }
.dlg-row:hover .sc-err-icon { display: none; }

.sc-detail { gap: 10px; overflow: hidden; }

.sc-toolbar { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.sc-name { flex: 0 1 260px; min-width: 120px; font-weight: 600; }
.sc-toggle { border: none; background: none; padding: 0 4px; font: inherit; cursor: default; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--fg-secondary); min-width: 44px; user-select: none; }
.sc-spacer { flex: 1; }
.btn.sc-done { color: var(--success); }
.btn-primary.sc-saved { background: var(--success); }

.sc-editor { display: flex; flex-direction: column; min-height: 0; }
.sc-editor :deep(.cm-editor) { height: 100%; }
.sc-editor :deep(.cm-scroller) { overflow: auto; }

.sc-error { flex-shrink: 0; max-height: 140px; overflow: auto; }
.sc-error-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.sc-error-body strong { font-size: 12px; font-weight: 600; color: var(--error); }
.sc-error-pre {
  margin: 0;
  font-family: var(--font-mono); font-size: 11px; line-height: 1.5;
  color: var(--fg-primary);
  white-space: pre-wrap; word-break: break-all; user-select: text;
}

.sc-hooks { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; min-width: 0; }
.sc-hooks code {
  padding: 1px 5px; border-radius: 5px;
  background: var(--glass-hover); color: var(--fg-secondary);
  font-family: var(--font-mono); font-size: 10.5px;
}
</style>
