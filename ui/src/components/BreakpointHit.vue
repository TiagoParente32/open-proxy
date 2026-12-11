<script setup>
import { computed, ref, watch } from 'vue'
import { json } from '@codemirror/lang-json'
import { EditorView } from '@codemirror/view'
import CodeMirrorEditor from './CodeMirrorEditor.vue'
import DialogShell from './DialogShell.vue'
import { OctagonPause, X, Play, Ban } from '@lucide/vue'
import { trappedFlows, resolveTrappedFlow } from '../store.js'
import { cmTheme } from '../composables/useTheme'

const extensions = computed(() => [json(), ...cmTheme.value, EditorView.lineWrapping])

const currentFlow = computed(() => trappedFlows.value[0])
const queueCount = computed(() => trappedFlows.value.length)

const activeTab = ref('Headers') 
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']
const queryParams = ref([{ key: '', value: '' }])

watch(currentFlow, (newFlow) => {
  if (newFlow) {
    if (newFlow.phase === 'request') {
      activeTab.value = 'Params'
      syncUrlToParams()
    } else {
      activeTab.value = 'Headers' 
    }
  }
}, { immediate: true })

const selectMethod = (method) => {
  if (currentFlow.value) currentFlow.value.method = method
}

const syncUrlToParams = () => {
  if (!currentFlow.value) return
  const url = currentFlow.value.url || '';
  const parts = url.split('?');
  const newParams = [];
  
  if (parts.length > 1 && parts[1]) {
    const pairs = parts[1].split('&');
    pairs.forEach(pair => {
      const [k, v] = pair.split('=');
      if (k) newParams.push({ key: decodeURIComponent(k), value: v !== undefined ? decodeURIComponent(v) : '' });
    });
  }
  newParams.push({ key: '', value: '' });
  queryParams.value = newParams;
}

const syncParamsToUrl = () => {
  if (!currentFlow.value) return
  let baseUrl = currentFlow.value.url.split('?')[0] || '';
  const params = [];
  
  queryParams.value.forEach(p => {
    if (p.key) params.push(`${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`);
  });
  
  currentFlow.value.url = params.length > 0 ? `${baseUrl}?${params.join('&')}` : baseUrl;
}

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

const execute = () => {
  if (!currentFlow.value) return

  let parsedHeaders = {}
  try {
    parsedHeaders = JSON.parse(currentFlow.value.headersStr)
  } catch(e) {
    alert("⚠️ Invalid JSON in Headers! Please remove trailing commas or fix quotes before executing.");
    return;
  }

  resolveTrappedFlow('execute', currentFlow.value.id, {
    ...currentFlow.value,
    // Coerce to Integer — the Python backend expects an int status code, not a string
    status: currentFlow.value.status ? parseInt(currentFlow.value.status) : undefined,
    headers: parsedHeaders
  })
}

const drop = () => {
  if (!currentFlow.value) return
  resolveTrappedFlow('drop', currentFlow.value.id)
}

const tabs = computed(() => currentFlow.value?.phase === 'request' ? ['Params', 'Headers', 'Body'] : ['Headers', 'Body'])
const phaseTitle = computed(() => currentFlow.value?.phase === 'response' ? 'Response Paused' : 'Request Paused')
</script>

<template>
  <DialogShell :open="!!currentFlow" persistent :closable="false"
               :title="currentFlow ? phaseTitle : ''"
               :subtitle="currentFlow?.phase === 'response'
                 ? 'Edit the response, then execute to return it to the client'
                 : 'Edit the request, then execute to send it to the server'"
               :icon="OctagonPause" icon-tone="warning" width="860px" height="650px" flush>
    <template #header-actions>
      <span v-if="queueCount > 1" class="badge warning bh-queue">1 of {{ queueCount }} waiting</span>
    </template>

    <div v-if="currentFlow" class="bh">
      <!-- Request line -->
      <div v-if="currentFlow.phase === 'request'" class="bh-line">
        <select class="select bh-method" :class="(currentFlow.method || 'GET').toLowerCase()"
                :value="currentFlow.method || 'GET'" @change="selectMethod($event.target.value)">
          <option v-for="m in METHODS" :key="m" :value="m">{{ m }}</option>
        </select>
        <input type="text" v-model="currentFlow.url" class="input mono bh-url" spellcheck="false" @input="syncUrlToParams" />
      </div>

      <div v-else class="bh-line">
        <span class="bh-method-static" :class="(currentFlow.method || 'GET').toLowerCase()">{{ currentFlow.method || 'GET' }}</span>
        <span class="bh-url-static" :title="currentFlow.url">{{ currentFlow.url }}</span>
        <label class="bh-status">
          <span>Status</span>
          <input type="number" v-model.number="currentFlow.status" class="input mono bh-status-input" />
        </label>
      </div>

      <!-- Tabs -->
      <div class="bh-tabs">
        <div class="seg">
          <button v-for="t in tabs" :key="t" class="seg-item" :class="{ active: activeTab === t }" @click="activeTab = t">{{ t }}</button>
        </div>
        <span class="bh-tab-hint">
          <template v-if="activeTab === 'Params'">Query parameters</template>
          <template v-else-if="activeTab === 'Headers'">JSON object, e.g. { "Content-Type": "application/json" }</template>
          <template v-else>Intercepted payload</template>
        </span>
      </div>

      <!-- Editors -->
      <div class="bh-editor">
        <div v-if="activeTab === 'Params' && currentFlow.phase === 'request'" class="bh-params">
          <div class="form-group">
            <div class="bh-param-head">
              <span>Key</span><span>Value</span><span class="bh-param-gap" />
            </div>
            <div v-for="(param, index) in queryParams" :key="index" class="bh-param-row">
              <input type="text" v-model="param.key" placeholder="Key" class="input mono" @input="syncParamsToUrl(); checkParamRow(index)" />
              <input type="text" v-model="param.value" placeholder="Value" class="input mono" @input="syncParamsToUrl()" />
              <button class="btn sm icon btn-plain danger" title="Remove parameter" @click="removeParamRow(index)"><X :size="13" /></button>
            </div>
          </div>
        </div>

        <div v-if="activeTab === 'Headers'" class="editor-well">
          <CodeMirrorEditor v-model="currentFlow.headersStr" :extensions="extensions" class="bh-cm" />
        </div>

        <div v-if="activeTab === 'Body'" class="editor-well">
          <CodeMirrorEditor v-model="currentFlow.body" :extensions="extensions" class="bh-cm" />
        </div>
      </div>
    </div>

    <template #footer>
      <span class="dlg-footer-note">The connection is held until you execute or drop it.</span>
      <span class="spacer" />
      <button class="btn bh-drop" @click="drop"><Ban :size="13" />Drop {{ currentFlow?.phase === 'response' ? 'Response' : 'Request' }}</button>
      <button class="btn btn-primary" @click="execute"><Play :size="13" :stroke-width="2.25" />Execute</button>
    </template>
  </DialogShell>
</template>

<style scoped>
.bh { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; padding: 0 20px 4px; }

.bh-queue { margin-right: 4px; }

/* Request / response line */
.bh-line { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.bh-method { width: 104px; flex-shrink: 0; font-weight: 700; font-family: var(--font-mono); font-size: 12px; }
.bh-method option { color: var(--fg-primary); }
.bh-url { flex: 1; }
.bh-method-static {
  display: inline-flex; align-items: center; height: 28px; padding: 0 10px; flex-shrink: 0;
  border-radius: 8px; background: var(--glass-hover);
  font-family: var(--font-mono); font-size: 12px; font-weight: 700;
}
.bh-url-static {
  flex: 1; min-width: 0; height: 28px; line-height: 28px; padding: 0 10px;
  border-radius: 8px; background: var(--glass-hover); color: var(--fg-secondary);
  font-family: var(--font-mono); font-size: 12px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; user-select: text;
}
.bh-status { display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; font-size: 12px; color: var(--fg-muted); }
.bh-status-input { width: 72px; text-align: center; font-weight: 600; }

.get { color: var(--method-get); }
.post { color: var(--method-post); }
.put { color: var(--method-put); }
.delete { color: var(--method-delete); }
.patch { color: var(--method-patch); }
.options, .head { color: var(--method-other); }

/* Tabs */
.bh-tabs { display: flex; align-items: center; gap: 12px; margin: 14px 0 10px; flex-shrink: 0; }
.bh-tab-hint { flex: 1; min-width: 0; font-size: 11.5px; color: var(--fg-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* Editors */
.bh-editor { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.bh-cm { height: 100%; overflow: hidden; font-size: 12.5px; }
.bh-cm :deep(.cm-editor) { height: 100% !important; }

.bh-params { flex: 1; overflow-y: auto; }
.bh-param-head, .bh-param-row { display: grid; grid-template-columns: 1fr 1fr 24px; gap: 8px; align-items: center; padding: 0 10px; }
.bh-param-head { padding-top: 8px; padding-bottom: 4px; font-size: 11px; font-weight: 600; color: var(--fg-muted); }
.bh-param-head span:not(.bh-param-gap) { padding-left: 2px; }
.bh-param-row { padding-bottom: 6px; }
.bh-param-row:last-child { padding-bottom: 10px; }

.bh-drop { color: var(--error); }
.bh-drop:hover { background: var(--error-muted); }
</style>
