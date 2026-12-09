<script setup>
import { Codemirror } from 'vue-codemirror'
import { json } from '@codemirror/lang-json'
import { EditorView } from '@codemirror/view'
import { showComposeModal, composeData, sendComposedRequest, isComposeEditMode } from '../store.js'
import { ref, watch, computed } from 'vue'
import CodeMirrorEditor from './CodeMirrorEditor.vue'
import DialogShell from './DialogShell.vue'
import { cmTheme } from '../composables/useTheme'
import { Send, SquarePen, SquarePlus, X } from '@lucide/vue'

const extensions = computed(() => [json(), ...cmTheme.value, EditorView.lineWrapping])

const activeTab = ref('Body')

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']
const METHOD_COLORS = {
  GET: 'var(--method-get)', POST: 'var(--method-post)', PUT: 'var(--method-put)',
  PATCH: 'var(--method-patch)', DELETE: 'var(--method-delete)',
}
const methodColor = (m) => METHOD_COLORS[m] || 'var(--method-other)'

const selectMethod = (method) => {
  composeData.value.method = method
}

const queryParams = ref([{ key: '', value: '' }])

// URL -> Grid (runs when typing in the URL bar, or when the modal opens)
const syncUrlToParams = () => {
  const url = composeData.value.url || '';
  const parts = url.split('?');
  const newParams = [];

  if (parts.length > 1 && parts[1]) {
    const pairs = parts[1].split('&');
    pairs.forEach(pair => {
      const [k, v] = pair.split('=');
      if (k) {
        newParams.push({
          key: decodeURIComponent(k),
          value: v !== undefined ? decodeURIComponent(v) : ''
        });
      }
    });
  }
  newParams.push({ key: '', value: '' }); // Always keep a blank row at the bottom
  queryParams.value = newParams;
}

// Grid -> URL (runs when typing in the Params grid)
const syncParamsToUrl = () => {
  let baseUrl = composeData.value.url.split('?')[0] || '';
  const params = [];

  queryParams.value.forEach(p => {
    if (p.key) {
      params.push(`${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`);
    }
  });

  if (params.length > 0) {
    composeData.value.url = `${baseUrl}?${params.join('&')}`;
  } else {
    composeData.value.url = baseUrl;
  }
}

const reqHeaders = ref([{ key: '', value: '' }])

const syncReqHeadersFromJson = () => {
  try {
    const parsed = JSON.parse(composeData.value.req_headers || '{}')
    const rows = Object.entries(parsed).map(([k, v]) => ({ key: k, value: String(v) }))
    rows.push({ key: '', value: '' })
    reqHeaders.value = rows
  } catch (e) {
    reqHeaders.value = [{ key: '', value: '' }]
  }
}

const syncReqHeadersToJson = () => {
  const obj = {}
  reqHeaders.value.forEach(h => { if (h.key) obj[h.key] = h.value })
  composeData.value.req_headers = JSON.stringify(obj, null, 2)
}

const checkHeaderRow = (index) => {
  if (index === reqHeaders.value.length - 1 && reqHeaders.value[index].key !== '') {
    reqHeaders.value.push({ key: '', value: '' })
  }
}

const removeHeaderRow = (index) => {
  reqHeaders.value.splice(index, 1)
  if (reqHeaders.value.length === 0) reqHeaders.value.push({ key: '', value: '' })
  syncReqHeadersToJson()
}

// Populate the params/headers grids whenever the modal opens, so Edit Mode prefills correctly
watch(() => showComposeModal.value, (isOpen) => {
  if (isOpen) {
    syncUrlToParams();
    syncReqHeadersFromJson();
  }
})

const checkParamRow = (index) => {
  if (index === queryParams.value.length - 1 && queryParams.value[index].key !== '') {
    queryParams.value.push({ key: '', value: '' })
  }
}

const removeParamRow = (index) => {
  queryParams.value.splice(index, 1)
  if (queryParams.value.length === 0) queryParams.value.push({ key: '', value: '' })
  syncParamsToUrl()
}

const paramCount = computed(() => queryParams.value.filter(p => p.key).length)
const headerCount = computed(() => reqHeaders.value.filter(h => h.key).length)
</script>

<template>
  <DialogShell :open="showComposeModal && !!composeData" @close="showComposeModal = false"
               :title="isComposeEditMode ? 'Edit & Repeat' : 'Compose Request'"
               :subtitle="isComposeEditMode ? 'Change the captured request and send it again' : 'Build a request and send it through OpenProxy'"
               :icon="isComposeEditMode ? SquarePen : SquarePlus" width="860px" height="640px" flush>
    <div class="cp" @keydown.meta.enter.prevent="sendComposedRequest" @keydown.ctrl.enter.prevent="sendComposedRequest">
      <!-- Request bar: method · URL · Send -->
      <div class="cp-bar">
        <select class="select cp-method" :value="composeData.method" :style="{ color: methodColor(composeData.method) }"
                @change="selectMethod($event.target.value)" aria-label="Method">
          <option v-for="m in METHODS" :key="m" :value="m">{{ m }}</option>
        </select>
        <input type="text" v-model="composeData.url" class="input mono cp-url" placeholder="https://api.example.com/v1/resource"
               spellcheck="false" @input="syncUrlToParams" @keydown.enter.exact.prevent="sendComposedRequest" />
        <button class="btn btn-primary cp-send" @click="sendComposedRequest" title="Send (⌘↩)">
          <Send :size="14" :stroke-width="2" />Send
        </button>
      </div>

      <div class="cp-tabs">
        <div class="seg">
          <button class="seg-item" :class="{ active: activeTab === 'Body' }" @click="activeTab = 'Body'">Body</button>
          <button class="seg-item" :class="{ active: activeTab === 'Params' }" @click="activeTab = 'Params'">
            Params<span v-if="paramCount" class="cp-count">{{ paramCount }}</span>
          </button>
          <button class="seg-item" :class="{ active: activeTab === 'Headers' }" @click="activeTab = 'Headers'">
            Headers<span v-if="headerCount" class="cp-count">{{ headerCount }}</span>
          </button>
        </div>
        <span class="cp-hint">
          {{ activeTab === 'Body' ? 'Raw request payload' : activeTab === 'Params' ? 'Query parameters — kept in sync with the URL' : 'Request headers' }}
        </span>
      </div>

      <!-- Body -->
      <div v-if="activeTab === 'Body'" class="editor-well cp-editor">
        <CodeMirrorEditor v-model="composeData.req_body" :extensions="extensions" class="cp-codemirror" />
      </div>

      <!-- Params -->
      <div v-if="activeTab === 'Params'" class="cp-scroll">
        <div class="form-group cp-kv">
          <div class="cp-kv-head"><span>Key</span><span>Value</span><span /></div>
          <div class="cp-kv-row" v-for="(param, index) in queryParams" :key="index">
            <input type="text" v-model="param.key" placeholder="page" class="cp-kv-input" spellcheck="false"
                   @input="syncParamsToUrl(); checkParamRow(index)" />
            <input type="text" v-model="param.value" placeholder="1" class="cp-kv-input" spellcheck="false"
                   @input="syncParamsToUrl()" />
            <button class="btn sm icon btn-plain danger cp-kv-del" @click="removeParamRow(index)" title="Remove row">
              <X :size="13" :stroke-width="2.25" />
            </button>
          </div>
        </div>
      </div>

      <!-- Headers -->
      <div v-if="activeTab === 'Headers'" class="cp-scroll">
        <div class="form-group cp-kv">
          <div class="cp-kv-head"><span>Header</span><span>Value</span><span /></div>
          <div class="cp-kv-row" v-for="(header, index) in reqHeaders" :key="index">
            <input type="text" v-model="header.key" placeholder="Content-Type" class="cp-kv-input" spellcheck="false"
                   @input="syncReqHeadersToJson(); checkHeaderRow(index)" />
            <input type="text" v-model="header.value" placeholder="application/json" class="cp-kv-input" spellcheck="false"
                   @input="syncReqHeadersToJson()" />
            <button class="btn sm icon btn-plain danger cp-kv-del" @click="removeHeaderRow(index)" title="Remove row">
              <X :size="13" :stroke-width="2.25" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <span class="dlg-footer-note">The request is sent through the proxy and appears in the traffic list.</span>
      <span class="spacer" />
      <span class="kbd">⌘</span><span class="kbd">↩</span><span class="dlg-footer-note cp-kbd-note">to send</span>
      <button class="btn" @click="showComposeModal = false">Cancel</button>
    </template>
  </DialogShell>
</template>

<style scoped>
.cp { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12px; padding: 2px 20px 4px; }

.cp-bar { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.cp-method { width: 104px; flex-shrink: 0; height: 32px; font-weight: 700; font-size: 12px; letter-spacing: 0.02em; }
.cp-method option { color: var(--fg-primary); font-weight: 500; }
.cp-url { flex: 1; height: 32px; }
.cp-send { height: 32px; border-radius: 16px; padding: 0 16px; }

.cp-tabs { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }
.cp-kbd-note { margin-right: 8px; }
.cp-hint { font-size: 11.5px; color: var(--fg-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cp-count {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 16px; height: 15px; padding: 0 4px; border-radius: 8px;
  font-size: 10px; font-weight: 600; font-variant-numeric: tabular-nums;
  background: var(--accent-muted); color: var(--accent);
}

.cp-editor { display: flex; flex-direction: column; min-height: 0; }
.cp-codemirror { flex: 1; min-height: 0; overflow: hidden; font-size: 12.5px; }
.cp-codemirror :deep(.cm-editor) { height: 100% !important; }

.cp-scroll { flex: 1; min-height: 0; overflow-y: auto; }

/* Key/value table */
.cp-kv-head, .cp-kv-row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) 32px; align-items: center; }
.cp-kv-head {
  padding: 7px 0 5px;
  font-size: 11px; font-weight: 600; color: var(--fg-muted);
  border-bottom: 1px solid var(--border-subtle);
  user-select: none;
}
.cp-kv-head span { padding: 0 12px; }
.cp-kv-row { min-height: 34px; }
.cp-kv-row + .cp-kv-row { border-top: 1px solid var(--border-subtle); }
.cp-kv-input {
  width: 100%; height: 34px; padding: 0 12px;
  border: none; outline: none; background: transparent;
  color: var(--fg-primary);
  font-family: var(--font-mono); font-size: 12px;
}
.cp-kv-input:first-child { border-right: 1px solid var(--border-subtle); }
.cp-kv-input::placeholder { color: var(--fg-placeholder); }
.cp-kv-input:focus { background: var(--accent-muted); }
.cp-kv-del { justify-self: center; opacity: 0; color: var(--fg-muted); }
.cp-kv-row:hover .cp-kv-del, .cp-kv-del:focus-visible { opacity: 1; }
</style>
