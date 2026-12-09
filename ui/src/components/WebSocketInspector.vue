<script setup>
import { computed, ref, watch, nextTick } from 'vue'
import { selectedRequest, wsMessages } from '../store.js'
import { ArrowUp, ArrowDown, Copy, Check, Search, X, Cable, SearchX } from '@lucide/vue'

const searchQuery = ref('')
const scrollContainer = ref(null)
const isAutoScrollPaused = ref(false)

const baseMessages = computed(() => {
  if (!selectedRequest.value) return []
  const reqId = String(selectedRequest.value.id)
  return wsMessages.value[reqId] || []
})

// Supports a leading "!" to invert the search and exclude matching terms
const filteredMessages = computed(() => {
  let msgs = baseMessages.value
  if (!searchQuery.value.trim()) return msgs
  
  const query = searchQuery.value.trim().toLowerCase()
  const invert = query.startsWith('!')
  const term = invert ? query.slice(1).trim() : query

  if (!term) return msgs

  return msgs.filter(msg => {
    const hasTerm = msg.content.toLowerCase().includes(term)
    return invert ? !hasTerm : hasTerm
  })
})

const formatTime = (unixTime) => {
  const d = new Date(unixTime * 1000)
  return d.toISOString().split('T')[1].substring(0, 12) // HH:MM:SS.mmm
}

const formatBytes = (bytes) => {
  if (bytes < 1024) return bytes + ' B'
  return (bytes / 1024).toFixed(1) + ' KB'
}

const handleScroll = () => {
  if (!scrollContainer.value) return
  const { scrollTop, scrollHeight, clientHeight } = scrollContainer.value
  const distanceToBottom = scrollHeight - scrollTop - clientHeight
  isAutoScrollPaused.value = distanceToBottom > 20
}

const scrollToBottom = () => {
  if (!scrollContainer.value) return
  scrollContainer.value.scrollTop = scrollContainer.value.scrollHeight
  isAutoScrollPaused.value = false
}

// Watch filteredMessages so it auto-scrolls when a *relevant* message arrives
watch(() => filteredMessages.value.length, async () => {
  if (isAutoScrollPaused.value) return
  await nextTick()
  scrollToBottom()
})

const copiedIndex = ref(null)

const formatPayload = (content) => {
  if (!content || typeof content !== 'string') return content
  const trimmed = content.trim()

  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try { return JSON.stringify(JSON.parse(trimmed), null, 2) } catch (e) {}
  }

  // Socket.IO format, e.g. '42["message", {"key":"value"}]' — numeric prefix + JSON payload
  const match = trimmed.match(/^(\d+)(.*)/)
  if (match && match[2]) {
    const prefix = match[1]
    const possibleJson = match[2].trim()

    if ((possibleJson.startsWith('{') && possibleJson.endsWith('}')) || (possibleJson.startsWith('[') && possibleJson.endsWith(']'))) {
      try {
        const parsed = JSON.parse(possibleJson)
        return prefix + "\n" + JSON.stringify(parsed, null, 2)
      } catch (e) {}
    }
  }

  return content
}

const copyPayload = async (content, idx) => {
  try {
    const formatted = formatPayload(content)
    await navigator.clipboard.writeText(formatted)
    copiedIndex.value = idx
    setTimeout(() => { copiedIndex.value = null }, 2000)
  } catch (err) {
    console.error('Failed to copy text: ', err)
  }
}

// Lightweight JSON syntax highlighter (OneDark theme)
const syntaxHighlight = (jsonStr) => {
  // Escape HTML first to prevent injection via WS frame content rendered with v-html
  let safeJson = jsonStr.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return safeJson.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, (match) => {
    let cls = 'cm-number';
    if (/^"/.test(match)) {
      if (/:$/.test(match)) {
        cls = 'cm-key';
      } else {
        cls = 'cm-string';
      }
    } else if (/true|false/.test(match)) {
      cls = 'cm-boolean';
    } else if (/null/.test(match)) {
      cls = 'cm-null';
    }
    return `<span class="${cls}">${match}</span>`;
  });
}

const getHighlightedPayload = (content) => {
  const formattedText = formatPayload(content);

  if (formattedText.includes('\n') || formattedText.startsWith('{') || formattedText.startsWith('[')) {
    // Socket.IO frames: split the numeric prefix from the JSON so only the JSON gets highlighted
    const match = formattedText.match(/^(\d+)\n([\s\S]*)/);
    if (match) {
      return `<span class="cm-prefix">${match[1]}</span>\n${syntaxHighlight(match[2])}`;
    }
    return syntaxHighlight(formattedText);
  }

  return formattedText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
</script>

<template>
  <div class="ws-inspector">
    <div class="ws-toolbar">
      <span class="ws-title">Messages</span>
      <span class="ws-count">{{ filteredMessages.length === baseMessages.length ? baseMessages.length : `${filteredMessages.length} of ${baseMessages.length}` }}</span>
      <label class="ws-search">
        <Search :size="13" :stroke-width="2" />
        <input type="text" v-model="searchQuery" placeholder="Filter  (!term to exclude)" spellcheck="false" />
        <button v-if="searchQuery" class="ws-search-clear" @click="searchQuery = ''" title="Clear filter">
          <X :size="11" :stroke-width="2.5" />
        </button>
      </label>
    </div>

    <div class="ws-messages" ref="scrollContainer" @scroll="handleScroll">
      <div v-if="filteredMessages.length === 0" class="ws-empty">
        <template v-if="baseMessages.length > 0">
          <SearchX :size="28" :stroke-width="1.5" class="ws-empty-icon" />
          <span class="ws-empty-title">No Matching Messages</span>
          <span class="ws-empty-sub">{{ baseMessages.length === 1 ? "The only message is" : `All ${baseMessages.length} messages are` }} hidden by the filter.</span>
        </template>
        <template v-else>
          <Cable :size="28" :stroke-width="1.5" class="ws-empty-icon" />
          <span class="ws-empty-title">Waiting for Messages</span>
          <span class="ws-empty-sub">Frames sent and received on this WebSocket will appear here.</span>
        </template>
      </div>

      <div v-for="(msg, idx) in filteredMessages" :key="idx" class="ws-frame"
           :class="msg.is_client ? 'client' : 'server'">
        <div class="ws-frame-meta">
          <span class="ws-dir" :title="msg.is_client ? 'Sent by the client' : 'Received from the server'">
            <ArrowUp v-if="msg.is_client" :size="12" :stroke-width="2.5" />
            <ArrowDown v-else :size="12" :stroke-width="2.5" />
          </span>
          <span class="ws-dir-label">{{ msg.is_client ? 'Client' : 'Server' }}</span>
          <span class="ws-meta">{{ formatTime(msg.time) }}</span>
          <span class="ws-meta">{{ formatBytes(msg.size) }}</span>
          <button class="ws-copy" :class="{ copied: copiedIndex === idx }" @click="copyPayload(msg.content, idx)"
                  :title="copiedIndex === idx ? 'Copied!' : 'Copy payload'">
            <Check v-if="copiedIndex === idx" :size="13" :stroke-width="2.5" />
            <Copy v-else :size="13" :stroke-width="1.9" />
          </button>
        </div>
        <div class="ws-payload" v-html="getHighlightedPayload(msg.content)"></div>
      </div>
    </div>

    <button v-if="isAutoScrollPaused" class="ws-jump glass" @click="scrollToBottom">
      <ArrowDown :size="13" :stroke-width="2.25" />Newer messages
    </button>
  </div>
</template>

<style scoped>
.ws-inspector {
  position: relative; /* anchors the jump button */
  display: flex; flex-direction: column;
  height: 100%; overflow: hidden;
  background: var(--bg-main);
  font-size: 12px;
}

/* Toolbar — matches the inspector's panel toolbars */
.ws-toolbar {
  display: flex; align-items: center; gap: 8px;
  height: 38px; padding: 0 12px; flex-shrink: 0;
  border-bottom: 1px solid var(--border-subtle);
}
.ws-title { font-size: 12px; font-weight: 600; color: var(--fg-secondary); }
.ws-count {
  display: inline-flex; align-items: center;
  height: 18px; padding: 0 7px; border-radius: 9px;
  font-size: 10.5px; font-weight: 600; font-variant-numeric: tabular-nums;
  background: var(--glass-hover); color: var(--fg-muted);
  white-space: nowrap;
}
.ws-search {
  display: flex; align-items: center; gap: 6px;
  margin-left: auto; width: 260px; min-width: 120px; flex-shrink: 1;
  height: 26px; padding: 0 8px 0 10px;
  border-radius: 13px;
  background: var(--glass-hover); color: var(--fg-muted);
}
.ws-search:focus-within { box-shadow: var(--focus-ring); }
.ws-search input {
  flex: 1; min-width: 0;
  border: none; outline: none; background: none;
  color: var(--fg-primary); font: inherit; font-size: 12px;
}
.ws-search input::placeholder { color: var(--fg-placeholder); }
.ws-search input:focus-visible { outline: none; }
.ws-search-clear {
  display: inline-flex; align-items: center; justify-content: center;
  width: 16px; height: 16px; padding: 0;
  border: none; border-radius: 50%;
  background: var(--fg-placeholder); color: var(--bg-main);
  cursor: default;
}

/* Message list */
.ws-messages {
  flex: 1; min-height: 0; overflow-y: auto;
  display: flex; flex-direction: column; gap: 6px;
  padding: 10px 12px 48px; /* bottom room for the jump button */
}

.ws-empty {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 4px; padding: 24px; text-align: center; color: var(--fg-muted); user-select: none;
}
.ws-empty-icon { opacity: 0.45; margin-bottom: 6px; }
.ws-empty-title { font-size: 13.5px; font-weight: 600; color: var(--fg-secondary); }
.ws-empty-sub { font-size: 12px; max-width: 300px; line-height: 1.5; }

.ws-frame {
  flex-shrink: 0;
  border-radius: 10px;
  background: var(--surface-hover);
  box-shadow: inset 0 0 0 0.5px var(--border-subtle);
  overflow: hidden;
}
.ws-frame-meta {
  display: flex; align-items: center; gap: 8px;
  height: 30px; padding: 0 6px 0 8px;
  font-size: 11.5px; color: var(--fg-muted);
  user-select: none;
}
.ws-dir {
  display: inline-flex; align-items: center; justify-content: center;
  width: 18px; height: 18px; border-radius: 50%; flex-shrink: 0;
}
.client .ws-dir { background: var(--accent-muted); color: var(--accent); }
.server .ws-dir { background: var(--success-muted); color: var(--success); }
.ws-dir-label { font-weight: 600; color: var(--fg-secondary); }
.ws-meta { font-family: var(--font-mono); font-size: 11px; font-variant-numeric: tabular-nums; }
.ws-meta + .ws-meta::before { content: '·'; margin-right: 8px; color: var(--fg-placeholder); font-family: inherit; }

.ws-copy {
  display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px; margin-left: auto; padding: 0;
  border: none; border-radius: 12px;
  background: transparent; color: var(--fg-muted);
  cursor: default; opacity: 0;
  transition: opacity 0.12s, background 0.12s, color 0.12s;
}
.ws-frame:hover .ws-copy, .ws-copy.copied, .ws-copy:focus-visible { opacity: 1; }
.ws-copy:hover { background: var(--glass-hover); color: var(--fg-primary); }
.ws-copy.copied { color: var(--success); }

.ws-payload {
  margin: 0 6px 6px;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--bg-deep);
  box-shadow: inset 0 0 0 0.5px var(--border-subtle);
  color: var(--fg-secondary);
  font-family: var(--font-mono); font-size: 11.5px; line-height: 1.5;
  white-space: pre-wrap; word-break: break-all;
  text-align: left;
  user-select: text; -webkit-user-select: text;
}

/* Jump-to-latest capsule */
.ws-jump {
  position: absolute; bottom: 14px; left: 50%; z-index: 10;
  transform: translateX(-50%);
  display: inline-flex; align-items: center; gap: 6px;
  height: 28px; padding: 0 14px;
  border-radius: 14px;
  color: var(--accent);
  font: inherit; font-size: 12px; font-weight: 600;
  cursor: default;
  transition: transform 0.15s var(--ease);
}
.ws-jump:hover { transform: translateX(-50%) translateY(-1px); }
.ws-jump:active { transform: translateX(-50%) scale(0.97); }

/* JSON syntax colours */
:deep(.cm-key) { color: var(--syntax-red); }
:deep(.cm-string) { color: var(--syntax-green); }
:deep(.cm-number) { color: var(--syntax-orange); }
:deep(.cm-boolean) { color: var(--syntax-cyan); }
:deep(.cm-null) { color: var(--syntax-purple); }
:deep(.cm-prefix) { color: var(--syntax-blue); font-weight: 700; } /* Socket.IO routing prefix */
</style>
