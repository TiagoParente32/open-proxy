<script setup>
import { Splitpanes, Pane } from 'splitpanes'
import { Codemirror } from 'vue-codemirror'
import { json } from '@codemirror/lang-json'
import { python } from '@codemirror/lang-python'
import { javascript } from '@codemirror/lang-javascript'
import { go } from '@codemirror/lang-go'
import { rust } from '@codemirror/lang-rust'
import { cmTheme } from '../composables/useTheme'
import { EditorView, keymap } from '@codemirror/view'
import { EditorState } from '@codemirror/state'

import CodeMirrorEditor from './CodeMirrorEditor.vue'
import { selectedRequest, activeReqTab, activeResTab, contextMenu, repeatRequest, openComposeModal, formatBytes, formatTime } from '../store.js'
import { Link, Terminal, RotateCw, SquarePen, Check, Clock, ArrowUp, ArrowDown, Laptop, MousePointerClick } from '@lucide/vue'
import { computed, ref } from 'vue'
import WebSocketInspector from './WebSocketInspector.vue'

const isWebSocket = computed(() => {
      if (!selectedRequest.value) return false;
      return selectedRequest.value.has_ws ||
             selectedRequest.value.status === 101 || 
             selectedRequest.value.url.startsWith('ws://') || 
             selectedRequest.value.url.startsWith('wss://');
    })
const extensions = computed(() => [
  json(), 
  ...cmTheme.value, 
  EditorView.lineWrapping, 
  EditorState.readOnly.of(true)
])

const formatJson = (str) => {
  if (!str) return '// No body data'
  try { return JSON.stringify(JSON.parse(str), null, 2) } catch (e) { return str }
}

const getMethodColor = (method) => {
  const colors = { GET: 'var(--method-get)', POST: 'var(--method-post)', PUT: 'var(--method-put)', PATCH: 'var(--method-patch)', DELETE: 'var(--method-delete)', OPTIONS: 'var(--method-other)', HEAD: 'var(--method-other)' }
  return colors[method] || 'var(--fg-muted)'
}

const STATUS_TEXT = {
  100: 'Continue', 101: 'Switching Protocols', 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content',
  206: 'Partial Content', 301: 'Moved Permanently', 302: 'Found', 303: 'See Other', 304: 'Not Modified',
  307: 'Temporary Redirect', 308: 'Permanent Redirect', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden',
  404: 'Not Found', 405: 'Method Not Allowed', 408: 'Request Timeout', 409: 'Conflict', 410: 'Gone',
  413: 'Payload Too Large', 415: 'Unsupported Media Type', 422: 'Unprocessable Entity', 429: 'Too Many Requests',
  500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
}
const statusInfo = computed(() => {
  const st = selectedRequest.value?.status
  if (st === undefined || st === '...') return { tone: 'pending', text: 'Pending' }
  const n = Number(st)
  const tone = n >= 500 ? 's5' : n >= 400 ? 's4' : n >= 300 ? 's3' : n >= 200 ? 's2' : 's1'
  return { tone, text: `${n} ${STATUS_TEXT[n] || ''}`.trim() }
})

// Query parameters for the Query tab
const queryParams = computed(() => {
  try {
    const u = new URL(selectedRequest.value?.url)
    return [...u.searchParams.entries()]
  } catch { return [] }
})

// Inspector actions reuse the context-menu plumbing in the store
const repeatSelected = () => {
  if (!selectedRequest.value) return
  contextMenu.value.request = selectedRequest.value
  repeatRequest()
}
const editSelected = () => { if (selectedRequest.value) openComposeModal(selectedRequest.value) }

// --- CODE GENERATION ENGINE ---
const activeCodeLang = ref('cURL')
const codeLangs = ['cURL', 'Python', 'Node.js', 'Go', 'Rust']
const copyLabel = ref('Copy')
const copyUrlLabel = ref('Copy URL')
const copyCurlLabel = ref('Copy cURL')

const dynamicCodeExtensions = computed(() => {
  const base = [
    ...cmTheme.value, 
    EditorView.lineWrapping, 
    EditorState.readOnly.of(true)
  ]
  if (activeCodeLang.value === 'Python') return [...base, python()]
  if (activeCodeLang.value === 'Node.js') return [...base, javascript()]
  if (activeCodeLang.value === 'Go') return [...base, go()]
  if (activeCodeLang.value === 'Rust') return [...base, rust()]
  return base 
})

const generatedCode = computed(() => {
  const req = selectedRequest.value;
  if (!req) return '';

  const method = req.method.toUpperCase();
  const url = req.url;
  const headers = req.req_headers || {};
  
  let body = req.req_body || '';
  const hasValidBody = body && !req.req_is_image && !body.startsWith('// [');

  if (activeCodeLang.value === 'cURL') {
    let cmd = `curl -X ${method} "${url}"`;
    for (const [k, v] of Object.entries(headers)) {
      const safeVal = String(v).replace(/"/g, '\\"');
      cmd += ` \\\n  -H "${k}: ${safeVal}"`;
    }
    if (hasValidBody) {
      const safeBody = body.replace(/'/g, "'\\''");
      cmd += ` \\\n  -d '${safeBody}'`;
    }
    return cmd;
  }

  if (activeCodeLang.value === 'Python') {
    let code = `import requests\n\nurl = "${url}"\n\n`;
    if (hasValidBody) {
      code += `payload = """${body.replace(/"""/g, '\\"\\"\\"')}"""\n\n`;
    }
    code += `headers = ${JSON.stringify(headers, null, 2)}\n\n`;
    code += `response = requests.request("${method}", url, headers=headers${hasValidBody ? ', data=payload' : ''})\n\n`;
    code += `print(response.text)`;
    return code;
  }

  if (activeCodeLang.value === 'Node.js') {
    let code = `const options = {\n  method: '${method}',\n  headers: ${JSON.stringify(headers, null, 2)}`;
    if (hasValidBody) {
       code += `,\n  body: \`${body.replace(/`/g, '\\`')}\``;
    }
    code += `\n};\n\n`;
    code += `fetch("${url}", options)\n  .then(res => res.text())\n  .then(text => console.log(text))\n  .catch(err => console.error(err));`;
    return code;
  }

  if (activeCodeLang.value === 'Go') {
    let code = `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"\n\t"strings"\n)\n\nfunc main() {\n\turl := "${url}"\n\tmethod := "${method}"\n\n`;
    if (hasValidBody) {
      const safeBody = body.replace(/`/g, '` + "`" + `');
      code += `\tpayload := strings.NewReader(\`${safeBody}\`)\n\n`;
    } else {
      code += `\tvar payload io.Reader = nil\n\n`;
    }
    code += `\tclient := &http.Client {}\n\treq, err := http.NewRequest(method, url, payload)\n\n\tif err != nil {\n\t\tfmt.Println(err)\n\t\treturn\n\t}\n`;
    for (const [k, v] of Object.entries(headers)) {
      const safeVal = String(v).replace(/"/g, '\\"');
      code += `\treq.Header.Add("${k}", "${safeVal}")\n`;
    }
    code += `\n\tres, err := client.Do(req)\n\tif err != nil {\n\t\tfmt.Println(err)\n\t\treturn\n\t}\n\tdefer res.Body.Close()\n\n\tresBody, err := io.ReadAll(res.Body)\n\tfmt.Println(string(resBody))\n}\n`;
    return code;
  }

  if (activeCodeLang.value === 'Rust') {
    let code = `use reqwest::Client;\n\n#[tokio::main]\nasync fn main() -> Result<(), Box<dyn std::error::Error>> {\n    let client = Client::new();\n`;
    code += `    let res = client.request(reqwest::Method::${method}, "${url}")\n`;
    for (const [k, v] of Object.entries(headers)) {
      const safeVal = String(v).replace(/"/g, '\\"');
      code += `        .header("${k}", "${safeVal}")\n`;
    }
    if (hasValidBody) {
       let hashes = "#";
       while (body.includes(`"${hashes}`)) { hashes += "#"; }
       code += `        .body(r${hashes}"${body}"${hashes})\n`;
    }
    code += `        .send()\n        .await?;\n\n    let text = res.text().await?;\n    println!("{}", text);\n    Ok(())\n}\n`;
    return code;
  }

  return '';
})

const copyCode = async () => {
  if (!(await writeClipboard(generatedCode.value))) return
  copyLabel.value = 'Copied!'
  setTimeout(() => { copyLabel.value = 'Copy' }, 2000)
}

// Writes the whole string to the clipboard. Falls back to a hidden textarea when the
// async Clipboard API is unavailable or refuses (e.g. the window isn't focused).
const writeClipboard = async (text) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { ok = false }
    ta.remove()
    return ok
  }
}

const copyUrl = async () => {
  const req = selectedRequest.value;
  if (!req) return;
  if (!(await writeClipboard(req.url))) return
  copyUrlLabel.value = 'Copied!'
  setTimeout(() => { copyUrlLabel.value = 'Copy URL' }, 2000)
}

const copyCurl = async () => {
  const req = selectedRequest.value;
  if (!req) return;
  const method = req.method.toUpperCase();
  const url = req.url;
  const headers = req.req_headers || {};
  let body = req.req_body || '';
  const hasValidBody = body && !req.req_is_image && !body.startsWith('// [');
  let cmd = `curl -X ${method} "${url}"`;
  for (const [k, v] of Object.entries(headers)) {
    const safeVal = String(v).replace(/"/g, '\\"');
    cmd += ` \\\n  -H "${k}: ${safeVal}"`;
  }
  if (hasValidBody) {
    const safeBody = body.replace(/'/g, "'\\''");
    cmd += ` \\\n  -d '${safeBody}'`;
  }
  if (!(await writeClipboard(cmd))) return
  copyCurlLabel.value = 'Copied!'
  setTimeout(() => { copyCurlLabel.value = 'Copy cURL' }, 2000)
}

// --- STRUCTURED HEX GENERATOR ---
const getHexRows = (req, type) => {
  if (!req) return { rows: [], truncated: false, total: 0 };
  
  const body = type === 'req' ? req.req_body : req.res_body;
  const isImage = type === 'req' ? req.req_is_image : req.res_is_image;
  const isBinary = type === 'req' ? req.req_is_binary : req.res_is_binary;

  if (!body || body.startsWith('// [')) return { rows: [], truncated: false, total: 0 };

  let buffer;
  if (isImage) {
    const b64 = body.split(',')[1];
    if (!b64) return { rows: [], truncated: false, total: 0 };
    const binStr = atob(b64);
    buffer = Uint8Array.from(binStr, (m) => m.codePointAt(0));
  } else if (isBinary) {
    const binStr = atob(body);
    buffer = Uint8Array.from(binStr, (m) => m.codePointAt(0));
  } else {
    buffer = new TextEncoder().encode(body);
  }

  const MAX_BYTES = 10240; // 10KB UI limit
  const length = Math.min(buffer.length, MAX_BYTES);
  const rows = [];

  for (let i = 0; i < length; i += 16) {
    let offset = i.toString(16).padStart(8, '0').toUpperCase();
    let bytes = [];
    let ascii = '';

    for (let j = 0; j < 16; j++) {
      if (i + j < length) {
        let b = buffer[i + j];
        bytes.push(b.toString(16).padStart(2, '0').toUpperCase());
        ascii += (b >= 32 && b <= 126) ? String.fromCharCode(b) : '.';
      } else {
        bytes.push('');
        ascii += ' ';
      }
    }
    rows.push({ offset, bytes, ascii });
  }

  return { rows, truncated: buffer.length > MAX_BYTES, total: buffer.length };
}

</script>

<template>
  <div class="detail-container">
    
    <div v-if="selectedRequest" style="height: 100%; display: flex; flex-direction: column;">
      
      <div class="summary">
        <div class="sum-top">
          <span class="sum-method" :style="{ color: getMethodColor(selectedRequest.method) }">{{ selectedRequest.method }}</span>
          <span class="sum-url" :title="selectedRequest.url">{{ selectedRequest.url }}</span>
          <div class="cap-group glass sum-actions">
            <button class="cap-btn labeled" @click="copyUrl" :title="copyUrlLabel">
              <Check v-if="copyUrlLabel === 'Copied!'" :size="13" :stroke-width="2.25" class="ok" />
              <Link v-else :size="13" :stroke-width="1.75" />
              <span class="act-label">{{ copyUrlLabel }}</span>
            </button>
            <button class="cap-btn labeled" @click="copyCurl" :title="copyCurlLabel">
              <Check v-if="copyCurlLabel === 'Copied!'" :size="13" :stroke-width="2.25" class="ok" />
              <Terminal v-else :size="13" :stroke-width="1.75" />
              <span class="act-label">{{ copyCurlLabel }}</span>
            </button>
            <button class="cap-btn labeled" @click="repeatSelected" title="Repeat request">
              <RotateCw :size="13" :stroke-width="1.75" />
              <span class="act-label">Repeat</span>
            </button>
            <button class="cap-btn labeled" @click="editSelected" title="Edit and repeat">
              <SquarePen :size="13" :stroke-width="1.75" />
              <span class="act-label">Edit</span>
            </button>
          </div>
        </div>
        <div class="sum-meta">
          <span class="meta-status" :class="statusInfo.tone"><i />{{ statusInfo.text }}</span>
          <span class="meta"><Clock :size="12" :stroke-width="2" />{{ selectedRequest.duration ? selectedRequest.duration + ' ms' : '—' }}</span>
          <span class="meta" title="Request size"><ArrowUp :size="12" :stroke-width="2" />{{ formatBytes(selectedRequest.req_bytes) }}</span>
          <span class="meta" title="Response size"><ArrowDown :size="12" :stroke-width="2" />{{ formatBytes(selectedRequest.res_bytes) }}</span>
          <span class="meta" v-if="selectedRequest.client_ip"><Laptop :size="12" :stroke-width="2" />{{ selectedRequest.client_ip }}</span>
          <span class="meta dim">{{ formatTime(selectedRequest.time) }}</span>
        </div>
      </div>

      <div style="flex: 1; overflow: hidden; display: flex; flex-direction: column;">
        
        <WebSocketInspector v-if="isWebSocket" style="flex: 1;" />
        
        <splitpanes v-else class="custom-theme">
          <pane size="50">
            <div class="inspector-panel">
              <div class="inspector-toolbar">
                <span class="panel-title">Request</span>
                <div class="panel-tabs"><span v-for="tab in ['Header', 'Query', 'Body', 'Code', 'Hex']" :key="tab" @click="activeReqTab = tab" class="panel-tab" :class="{ active: activeReqTab === tab }">{{ tab }}</span></div>
              </div>
              <div class="inspector-content">
                <template v-if="activeReqTab === 'Query'">
                  <table v-if="queryParams.length" class="kv-table"><tr v-for="([k, v], i) in queryParams" :key="i"><td class="kv-key">{{ k }}</td><td class="kv-value">{{ v }}</td></tr></table>
                  <div v-else class="pane-empty">No query parameters</div>
                </template>
                <table v-if="activeReqTab === 'Header'" class="kv-table"><tr v-for="(value, key) in selectedRequest.req_headers" :key="key"><td class="kv-key">{{ key }}</td><td class="kv-value">{{ value }}</td></tr></table>
                
                <div v-if="activeReqTab === 'Body'" style="height: 100%; display: flex; justify-content: center; align-items: center; background: var(--bg-deepest);">
                  <img v-if="selectedRequest.req_is_image" :src="selectedRequest.req_body" style="max-width: 100%; max-height: 100%; object-fit: contain; padding: 16px; box-sizing: border-box;" />
                  <CodeMirrorEditor v-else :model-value="formatJson(selectedRequest.req_body)" :extensions="extensions" :readonly="true" style="height: 100%; width: 100%;" />
                </div>

                <div v-if="activeReqTab === 'Code'" class="code-tab-container">
                  <div class="code-toolbar">
                    <div class="lang-pills">
                      <button 
                        v-for="lang in codeLangs" :key="lang" 
                        class="lang-pill" :class="{active: activeCodeLang === lang}" 
                        @click="activeCodeLang = lang"
                      >
                        {{ lang }}
                      </button>
                    </div>
                    <button class="copy-btn" @click="copyCode">{{ copyLabel }}</button>
                  </div>
                  <div style="flex: 1; overflow: hidden; background: var(--bg-deepest);">
                     <CodeMirrorEditor :model-value="generatedCode" :extensions="dynamicCodeExtensions" :readonly="true" style="height: 100%; width: 100%;" />
                  </div>
                </div>
                
                <div v-if="activeReqTab === 'Hex'" class="hex-viewer">
                  <div class="hex-header">
                    <div class="hex-offset">Offset</div>
                    <div class="hex-bytes">
                      <span v-for="n in 16" :key="n">{{ (n-1).toString(16).padStart(2, '0').toUpperCase() }}</span>
                    </div>
                    <div class="hex-ascii">Decoded</div>
                  </div>
                  
                  <div class="hex-body">
                    <div v-if="getHexRows(selectedRequest, 'req').truncated" class="hex-warning">
                      Showing first 10KB (Total: {{ getHexRows(selectedRequest, 'req').total }} bytes)
                    </div>
                    
                    <div class="hex-row" v-for="row in getHexRows(selectedRequest, 'req').rows" :key="row.offset">
                      <div class="hex-offset">{{ row.offset }}</div>
                      <div class="hex-bytes">
                        <span v-for="(byte, i) in row.bytes" :key="i" :class="{'empty': !byte}">{{ byte || '--' }}</span>
                      </div>
                      <div class="hex-ascii">{{ row.ascii }}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </pane>
          
          <pane size="50">
            <div class="inspector-panel">
              <div class="inspector-toolbar">
                <span class="panel-title" :class="{'text-green': selectedRequest.status < 400, 'text-red': selectedRequest.status >= 400}">Response {{ selectedRequest.status !== '...' ? `(${selectedRequest.status})` : '' }}</span>
                <div class="panel-tabs"><span v-for="tab in ['Header', 'Body', 'Hex']" :key="tab" @click="activeResTab = tab" class="panel-tab" :class="{ active: activeResTab === tab }">{{ tab }}</span></div>
              </div>
              <div class="inspector-content">
                <table v-if="activeResTab === 'Header'" class="kv-table"><tr v-for="(value, key) in selectedRequest.res_headers" :key="key"><td class="kv-key">{{ key }}</td><td class="kv-value">{{ value }}</td></tr></table>
                
                <div v-if="activeResTab === 'Body'" style="height: 100%; display: flex; justify-content: center; align-items: center; background: var(--bg-deepest);">
                  <img v-if="selectedRequest.res_is_image" :src="selectedRequest.res_body" style="max-width: 100%; max-height: 100%; object-fit: contain; padding: 16px; box-sizing: border-box;" />
                  <CodeMirrorEditor v-else :model-value="formatJson(selectedRequest.res_body)" :extensions="extensions" :readonly="true" style="height: 100%; width: 100%;" />
                </div>

                <div v-if="activeResTab === 'Hex'" class="hex-viewer">
                  <div class="hex-header">
                    <div class="hex-offset">Offset</div>
                    <div class="hex-bytes">
                      <span v-for="n in 16" :key="n">{{ (n-1).toString(16).padStart(2, '0').toUpperCase() }}</span>
                    </div>
                    <div class="hex-ascii">Decoded</div>
                  </div>
                  
                  <div class="hex-body">
                    <div v-if="getHexRows(selectedRequest, 'res').truncated" class="hex-warning">
                      Showing first 10KB (Total: {{ getHexRows(selectedRequest, 'res').total }} bytes)
                    </div>
                    
                    <div class="hex-row" v-for="row in getHexRows(selectedRequest, 'res').rows" :key="row.offset">
                      <div class="hex-offset">{{ row.offset }}</div>
                      <div class="hex-bytes">
                        <span v-for="(byte, i) in row.bytes" :key="i" :class="{'empty': !byte}">{{ byte || '--' }}</span>
                      </div>
                      <div class="hex-ascii">{{ row.ascii }}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </pane>
        </splitpanes>

      </div>
    </div>
    
    <div v-else class="no-selection">
      <MousePointerClick :size="28" :stroke-width="1.5" class="ns-icon" />
      <span class="ns-title">No Request Selected</span>
      <span class="ns-sub">Select a request in the list to inspect its headers, body and timing.</span>
    </div>
    
  </div>
</template>

<style scoped>
.detail-container { display: flex; flex-direction: column; height: 100%; overflow: hidden; background: var(--bg-main); }

/* ── Summary header ── */
.summary { padding: 10px 12px 8px; border-bottom: 1px solid var(--border-subtle); flex-shrink: 0; container-type: inline-size; }
.sum-top { display: flex; align-items: flex-start; gap: 10px; }
/* Method and URL sit on the 28px action capsule's centre line; long URLs wrap below it */
.sum-method { font-weight: 700; font-size: 12px; line-height: 18px; letter-spacing: 0.02em; flex-shrink: 0; padding-top: 5px; }
.sum-url {
  flex: 1; min-width: 0;
  padding-top: 5px;
  font-family: var(--font-mono); font-size: 12px; line-height: 18px; color: var(--fg-primary);
  white-space: normal; overflow-wrap: anywhere; word-break: break-all;
  max-height: calc(18px * 6 + 5px); overflow-y: auto;
  user-select: text;
}
.sum-actions { flex-shrink: 0; }
.sum-actions .ok { color: var(--success); }
/* Action buttons name themselves; the names fold away when the inspector is too narrow to keep the URL readable */
.sum-actions { padding: 2px; gap: 0; border-radius: 14px; }
.sum-actions .cap-btn.labeled { height: 24px; min-width: 24px; padding: 0 8px 0 6px; gap: 4px; border-radius: 12px; font-size: 11px; }
.act-label { line-height: 1; }
@container (max-width: 460px) {
  .act-label { display: none; }
  .sum-actions .cap-btn.labeled { padding: 0; width: 26px; }
}
.sum-meta { display: flex; align-items: center; gap: 14px; margin-top: 6px; font-size: 11.5px; color: var(--fg-muted); flex-wrap: wrap; }
.meta { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.meta.dim { margin-left: auto; color: var(--fg-placeholder); }
.meta-status { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
.meta-status i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.meta-status.s1, .meta-status.pending { color: var(--fg-muted); }
.meta-status.s2 { color: var(--success); }
.meta-status.s3 { color: var(--accent); }
.meta-status.s4 { color: var(--warning); }
.meta-status.s5 { color: var(--error); }

.pane-empty { padding: 24px; text-align: center; font-size: 12px; color: var(--fg-muted); }

.no-selection {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px; color: var(--fg-muted); user-select: none; text-align: center; padding: 24px;
}
.ns-icon { opacity: 0.4; margin-bottom: 6px; }
.ns-title { font-size: 15px; font-weight: 600; color: var(--fg-secondary); }
.ns-sub { font-size: 12.5px; max-width: 300px; line-height: 1.5; }
.inspector-panel { display: flex; flex-direction: column; height: 100%; background: var(--bg-main); }
.inspector-toolbar { display: flex; align-items: center; gap: 12px; padding: 0 12px; background-color: var(--bg-main); border-bottom: 1px solid var(--border-subtle); height: 38px; flex-shrink: 0; }
.panel-title { font-size: 12px; font-weight: 600; color: var(--fg-secondary); }
/* Native-style segmented control */
.panel-tabs { display: flex; gap: 1px; padding: 2px; border-radius: 7px; background: var(--segment-bg); font-size: 11.5px; font-weight: 500; color: var(--fg-secondary); }
.panel-tab { cursor: default; display: flex; align-items: center; height: 20px; padding: 0 10px; border-radius: 5px; transition: background 0.12s, color 0.12s; }
.panel-tab:hover:not(.active) { background: var(--surface-hover); }
.panel-tab.active { background: var(--segment-selected); color: var(--fg-primary); box-shadow: var(--shadow-sm); }

.inspector-content { flex: 1; overflow-y: auto; display: flex; flex-direction: column; }
.kv-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 12px; }
.kv-table tr { border-bottom: 1px solid var(--border-subtle); }
.kv-table td { padding: 6px 12px !important; vertical-align: top; word-wrap: break-word; line-height: 1.45; }
.kv-table tr:hover { background: var(--surface-hover); }
.kv-key { width: 30%; color: var(--fg-muted); font-weight: 500; text-align: left; border-right: 1px solid var(--border-subtle); }
.kv-value { width: 70%; color: var(--fg-secondary); font-family: var(--font-mono); font-size: 11.5px; text-align: left; word-break: break-all; }

.method-badge { padding: 1px 6px; border-radius: var(--radius-sm); font-weight: 700; font-size: 10px; letter-spacing: 0.02em; flex-shrink: 0; }

.code-tab-container { height: 100%; display: flex; flex-direction: column; }
.code-toolbar { display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; background: var(--bg-main); border-bottom: 1px solid var(--border); flex-shrink: 0; }
.lang-pills { display: flex; gap: 6px; overflow-x: auto; }
.lang-pills::-webkit-scrollbar { display: none; }
.lang-pill { background: transparent; border: 1px solid transparent; color: var(--fg-muted); padding: 4px 10px; border-radius: 4px; font-size: 11px; font-weight: 500; cursor: pointer; transition: all 0.2s; white-space: nowrap;}
.lang-pill:hover { color: var(--fg-secondary); background: var(--surface-hover); }
.lang-pill.active { background: var(--bg-active); color: var(--fg-primary); border-color: var(--border); }
.copy-btn { background: var(--accent); color: #fff; border: none; height: 24px; padding: 0 12px; border-radius: var(--radius-md); font-size: 11px; font-weight: 600; cursor: pointer; transition: background 0.2s; min-width: 60px; text-align: center; flex-shrink: 0; }
.copy-btn:hover { background: var(--accent-hover); }



/* ==========================================================
   PREMIUM HEX VIEWER UI
   ========================================================== */
.hex-viewer {
  display: flex;
  flex-direction: column;
  height: 100%;
  background-color: var(--bg-deepest);
  font-family: var(--font-mono);
  font-size: 11px;
}

.hex-header {
  display: flex;
  padding: 6px 16px;
  background-color: var(--bg-card);
  border-bottom: 1px solid var(--border);
  color: var(--fg-muted);
  font-weight: bold;
  position: sticky;
  top: 0;
  z-index: 10;
}

.hex-body {
  flex: 1;
  overflow-y: auto;
  padding: 8px 0;
}

.hex-row {
  display: flex;
  padding: 2px 16px;
  cursor: crosshair;
}
.hex-row:hover {
  background-color: var(--surface-hover);
}

.hex-offset {
  width: 70px;
  color: var(--fg-muted);
  flex-shrink: 0;
}

.hex-bytes {
  display: flex;
  gap: 6px;
  flex: 1;
  color: var(--fg-secondary);
}
.hex-bytes span {
  width: 16px;
  text-align: center;
}
.hex-bytes span.empty {
  color: var(--border);
}
/* Creates the classic 8-byte visual gap in the middle */
.hex-bytes span:nth-child(8) {
  margin-right: 8px;
}

.hex-ascii {
  width: 130px;
  color: var(--fg-muted);
  white-space: pre;
  flex-shrink: 0;
  text-align: right;
  letter-spacing: 1px;
}

.hex-warning {
  background: var(--warning-muted);
  color: var(--method-put);
  padding: 6px 16px;
  border-bottom: 1px solid rgba(245,158,11,0.2);
  margin-bottom: 8px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 11px;
  font-weight: 500;
  text-align: center;
}

/* ==========================================================
   ULTRA-SLEEK CODEMIRROR SEARCH PANEL (MATCHES APP DESIGN)
   ========================================================== */

:deep(.cm-panel.cm-search) {
  background-color: var(--bg-sidebar) !important;
  border-bottom: 1px solid var(--border) !important;
  padding: 5px 12px !important;
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  font-family: inherit !important;
  flex-wrap: nowrap !important;
  color: var(--fg-secondary) !important;
}

:deep(.cm-panel.cm-search .cm-textfield) {
  background-color: var(--bg-deepest) !important;
  border: 1px solid var(--border) !important;
  color: var(--fg-primary) !important;
  border-radius: 4px !important;
  padding: 0 8px !important;
  height: 22px !important; /* Exact same height as your toolbar pills! */
  font-size: 11px !important;
  font-family: var(--font-mono) !important;
  outline: none !important;
  min-width: 160px !important;
  box-shadow: inset 0 1px 2px rgba(0,0,0,0.3) !important;
  transition: all 0.2s ease !important;
}
:deep(.cm-panel.cm-search .cm-textfield:focus) {
  border-color: var(--accent) !important;
  box-shadow: var(--focus-ring) !important;
}

/* Mimics .secondary-pill so the search UI matches the app's button style */
:deep(.cm-panel.cm-search .cm-button) {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  height: 22px !important;
  padding: 0 10px !important;
  background: var(--bg-card) !important;
  border: 1px solid var(--border) !important;
  color: var(--fg-muted) !important;
  border-radius: 4px !important;
  cursor: pointer !important;
  font-size: 10px !important;
  font-weight: 500 !important;
  transition: all 0.15s ease !important;
  text-transform: capitalize !important;
  background-image: none !important; /* Kills default CM6 gradient */
}
:deep(.cm-panel.cm-search .cm-button:hover) {
  background: var(--bg-active) !important;
  color: var(--fg-primary) !important;
  border-color: var(--border) !important;
}
:deep(.cm-panel.cm-search .cm-button:active) {
  background: var(--bg-card) !important;
}

:deep(.cm-panel.cm-search label) {
  display: inline-flex !important;
  align-items: center !important;
  gap: 4px !important;
  font-size: 10px !important;
  color: var(--fg-muted) !important;
  cursor: pointer !important;
  margin-left: 4px !important;
}
:deep(.cm-panel.cm-search label:hover) {
  color: var(--fg-secondary) !important;
}
:deep(.cm-panel.cm-search input[type="checkbox"]) {
  margin: 0 !important;
  accent-color: var(--accent) !important;
  cursor: pointer !important;
  width: 12px !important;
  height: 12px !important;
}

:deep(.cm-panel.cm-search button[name="close"]) {
  margin-left: auto !important;
  background: transparent !important;
  border: none !important;
  color: var(--fg-muted) !important;
  font-size: 16px !important;
  padding: 0 4px !important;
  cursor: pointer !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
}
:deep(.cm-panel.cm-search button[name="close"]:hover) {
  color: var(--error) !important;
  background: transparent !important;
  border-color: transparent !important;
}
</style>