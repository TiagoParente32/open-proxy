<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { Star, Bot, Send, FileSymlink, Search, X, ChevronDown, Check, Activity } from '@lucide/vue'
import FilterBar from './FilterBar.vue'
import { 
  filteredRequests, requests, selectedRequest, isFocusMode, pinnedSources, 
  formatUrl, contextMenu, searchQuery, searchScope, searchMatchType,
  sortKey, sortOrder, toggleSort, formatTime, formatBytes,
  showMapModal, mapLocalRules, selectedRuleId, closeAllModals,
  openMapLocalForAgentMock, proxyHost
} from '../store.js'

const columns = [
  { key: 'id',        label: 'ID',       width: 82  },
  { key: 'method',    label: 'Method',   width: 84  },
  { key: 'status',    label: 'Status',   width: 65  },
  { key: 'url',       label: 'URL',      width: 450 },
  { key: 'time',      label: 'Time',     width: 100 },
  { key: 'duration',  label: 'Duration', width: 85  },
  { key: 'req_bytes', label: 'Req Size', width: 85  },
  { key: 'res_bytes', label: 'Res Size', width: 85  },
]
const colWidths = ref(columns.map(c => c.width))

const startColResize = (e, idx) => {
  e.preventDefault()
  e.stopPropagation()
  const startX = e.clientX
  const startW = colWidths.value[idx]
  const onMove = (e) => {
    colWidths.value[idx] = Math.max(40, startW + (e.clientX - startX))
  }
  const onUp = () => {
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', onUp)
  }
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', onUp)
}

const ROW_HEIGHT = 26   // px — must match the fixed row height in the styles below
const BUFFER     = 12

const containerRef   = ref(null)
const scrollTop      = ref(0)
const containerHeight = ref(600)
const isAutoScrollPaused = ref(false)

const onScroll = () => {
  scrollTop.value = containerRef.value?.scrollTop ?? 0
  if (sortOrder.value === 'asc' && containerRef.value) {
    const el = containerRef.value
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    isAutoScrollPaused.value = distFromBottom > ROW_HEIGHT * 3
  }
}

const scrollToBottom = () => {
  if (!containerRef.value) return
  containerRef.value.scrollTop = containerRef.value.scrollHeight
  scrollTop.value = containerRef.value.scrollTop
  isAutoScrollPaused.value = false
}

const totalRows   = computed(() => filteredRequests.value.length)
const startIdx    = computed(() => Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - BUFFER))
const endIdx      = computed(() => Math.min(totalRows.value, startIdx.value + Math.ceil(containerHeight.value / ROW_HEIGHT) + BUFFER * 2))
const visibleRows = computed(() => filteredRequests.value.slice(startIdx.value, endIdx.value))
const topPad      = computed(() => startIdx.value * ROW_HEIGHT)
const bottomPad   = computed(() => Math.max(0, (totalRows.value - endIdx.value) * ROW_HEIGHT))

// Show the "more requests below" jump button only in "oldest first" mode, once
// auto-scroll has paused because the user scrolled away from the bottom.
const showJumpToBottom = computed(() => sortOrder.value === 'asc' && isAutoScrollPaused.value && totalRows.value > 0)

// In "newest first" (desc): items are prepended — compensate scroll so visible rows don't jump.
// In "oldest first" (asc): items are appended — auto-scroll to bottom when already near it.
// Both branches read the pre-update scroll state synchronously, then wait for Vue to patch
// the DOM (nextTick) before touching el.scrollTop — otherwise the browser clamps the new
// scrollTop against the *old* (smaller) scrollHeight, producing a visible jump/flicker that
// only gets corrected once the native `scroll` event lands and re-syncs scrollTop.value.
watch(totalRows, async (newLen, oldLen) => {
  const added = newLen - oldLen
  if (added <= 0 || !containerRef.value) return
  const el = containerRef.value
  if (sortOrder.value === 'asc') {
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    const wasNearBottom = distFromBottom <= ROW_HEIGHT * 3
    if (!wasNearBottom) return
    await nextTick()
    el.scrollTop = el.scrollHeight
    scrollTop.value = el.scrollTop
  } else {
    if (el.scrollTop <= 0) return
    await nextTick()
    el.scrollTop += added * ROW_HEIGHT
    scrollTop.value = el.scrollTop
  }
})

// Grouped: null = separator
const SCOPES = [
  { label: 'All',             key: 'All'             },
  null,
  { label: 'URL',             key: 'URL'             },
  { label: 'Query String',    key: 'Query String'    },
  null,
  { label: 'Request Header',  key: 'Request Header'  },
  { label: 'Response Header', key: 'Response Header' },
  null,
  { label: 'Request Body',    key: 'Request Body'    },
  { label: 'Response Body',   key: 'Response Body'   },
  null,
  { label: 'Method',          key: 'Method'          },
  { label: 'Status Code',     key: 'Status Code'     },
]

const MATCH_TYPES = [
  { label: 'Contains',        key: 'Contains'        },
  { label: 'Not Contains',    key: 'Not Contains'    },
  null,
  { label: 'Starts With',     key: 'Starts With'     },
  { label: 'Ends With',       key: 'Ends With'       },
  null,
  { label: 'Equals',          key: 'Equals'          },
  { label: 'Not Equals',      key: 'Not Equals'      },
  null,
  { label: 'Match Regex',     key: 'Match Regex'     },
  { label: 'Not Match Regex', key: 'Not Match Regex' },
]

const showScopeMenu = ref(false)
const showMatchMenu = ref(false)
const searchInput = ref(null)
const scopeTriggerRef = ref(null)
const matchTriggerRef = ref(null)
const scopeDropdownStyle = ref({})
const matchDropdownStyle = ref({})

const calcPos = (triggerRef) => {
  const rect = triggerRef.value?.getBoundingClientRect()
  return rect ? { position: 'fixed', top: `${rect.bottom + 5}px`, left: `${rect.left}px` } : {}
}

const openScopeMenu = () => {
  showMatchMenu.value = false
  scopeDropdownStyle.value = calcPos(scopeTriggerRef)
  showScopeMenu.value = !showScopeMenu.value
}

const openMatchMenu = () => {
  showScopeMenu.value = false
  matchDropdownStyle.value = calcPos(matchTriggerRef)
  showMatchMenu.value = !showMatchMenu.value
}

const selectScope = (key) => {
  searchScope.value = key
  showScopeMenu.value = false
  searchInput.value?.focus()
}

const selectMatch = (key) => {
  searchMatchType.value = key
  showMatchMenu.value = false
  searchInput.value?.focus()
}

const clearSearch = () => {
  searchQuery.value = ''
  searchInput.value?.focus()
}

const closeAllMenus = (e) => {
  if (!e.target.closest('.search-scope-wrapper') && !e.target.closest('.scope-dropdown-portal')) {
    showScopeMenu.value = false
    showMatchMenu.value = false
  }
}

const getMethodColor = (method) => {
  const colors = { GET: 'var(--method-get)', POST: 'var(--method-post)', PUT: 'var(--method-put)', PATCH: 'var(--method-patch)', DELETE: 'var(--method-delete)', OPTIONS: 'var(--method-other)', HEAD: 'var(--method-other)' }
  return colors[method] || 'var(--fg-muted)'
}

const openContextMenu = (e, req) => {
  selectedRequest.value = req
  contextMenu.value = { show: true, x: e.clientX, y: e.clientY, request: req }
}

const openAgentMock = (e, req) => {
  e.stopPropagation()
  openMapLocalForAgentMock(req)
}

const openMapLocalForRequest = (e, req) => {
  e.stopPropagation()
  const match = mapLocalRules.value.find(r => r.pattern === req.url || req.url.startsWith(r.pattern.split('?')[0]))
  if (match) {
    selectedRuleId.value = match.id
  } else if (mapLocalRules.value.length > 0) {
    selectedRuleId.value = mapLocalRules.value[0].id
  }
  closeAllModals()
  showMapModal.value = true
}

// Split a URL so the host can be emphasised and the path de-emphasised
const splitUrl = (url) => {
  const m = /^([a-z]+:\/\/)([^/?#]*)(.*)$/i.exec(url || '')
  return m ? { scheme: m[1], host: m[2], rest: m[3] } : { scheme: '', host: url || '', rest: '' }
}

// Status badge tone: 2xx ok, 3xx redirect, 4xx client error, 5xx server error
const statusClass = (status) => {
  const n = Number(status)
  if (n >= 500) return 's-5xx'
  if (n >= 400) return 's-4xx'
  if (n >= 300) return 's-3xx'
  if (n >= 200) return 's-2xx'
  return 's-1xx'
}

const sortIcon = (key) => {
  if (sortKey.value !== key) return ''
  return sortOrder.value === 'asc' ? ' ↑' : ' ↓'
}

const handleKeyDown = async (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return
  if (document.activeElement.closest('.cm-editor')) return
  if ((showScopeMenu.value || showMatchMenu.value) && e.key === 'Escape') {
    showScopeMenu.value = false; showMatchMenu.value = false; return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (filteredRequests.value.length === 0) return
    if (!selectedRequest.value) { selectedRequest.value = filteredRequests.value[0]; return }
    const idx = filteredRequests.value.findIndex(r => r.id === selectedRequest.value.id)
    if (idx === -1) return
    if (e.key === 'ArrowDown' && idx < filteredRequests.value.length - 1)
      selectedRequest.value = filteredRequests.value[idx + 1]
    else if (e.key === 'ArrowUp' && idx > 0)
      selectedRequest.value = filteredRequests.value[idx - 1]
    await nextTick()
    // Let the browser handle scroll-into-view; scroll-margin-top: 30px on
    // tbody tr already accounts for the sticky thead height.
    const selId = selectedRequest.value?.id
    if (selId && containerRef.value) {
      containerRef.value
        .querySelector(`[data-row-id="${selId}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'auto' })
    }
  }
}

let _resizeObserver = null
const handleFocusSearch = () => { searchInput.value?.focus(); searchInput.value?.select() }

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown)
  document.addEventListener('click', closeAllMenus)
  document.addEventListener('openproxy:focus-search', handleFocusSearch)
  if (containerRef.value) {
    containerHeight.value = containerRef.value.clientHeight
    _resizeObserver = new ResizeObserver(([e]) => { containerHeight.value = e.contentRect.height })
    _resizeObserver.observe(containerRef.value)
  }
})
onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown)
  document.removeEventListener('click', closeAllMenus)
  document.removeEventListener('openproxy:focus-search', handleFocusSearch)
  _resizeObserver?.disconnect()
})
</script>

<template>
  <div class="traffic-layout">
    <div class="table-toolbar">
      <FilterBar />
      <div class="search-scope-wrapper">

        <button ref="scopeTriggerRef" class="scope-trigger" @click.stop="openScopeMenu">
          <Search :size="13" :stroke-width="2" class="search-icon" />
          <span class="scope-label">{{ searchScope }}</span>
          <ChevronDown :size="10" :stroke-width="2.5" class="chevron" :class="{ open: showScopeMenu }" />
        </button>

        <div class="scope-divider" />

        <button ref="matchTriggerRef" class="match-trigger" @click.stop="openMatchMenu">
          <span class="scope-label">{{ searchMatchType }}</span>
          <ChevronDown :size="10" :stroke-width="2.5" class="chevron" :class="{ open: showMatchMenu }" />
        </button>

        <div class="scope-divider" />

        <input
          ref="searchInput"
          type="text"
          v-model="searchQuery"
          placeholder="Search"
          class="search-input"
          @keydown.escape="clearSearch"
        />

        <button v-if="searchQuery" class="clear-btn" @click="clearSearch" title="Clear (Esc)">
          <X :size="10" :stroke-width="2.75" />
        </button>

        <Teleport to="body">
          <div v-if="showScopeMenu" class="scope-dropdown-portal glass-strong" :style="scopeDropdownStyle">
            <template v-for="(s, i) in SCOPES" :key="i">
              <div v-if="s === null" class="dropdown-separator" />
              <div
                v-else
                class="scope-option" :class="{ active: searchScope === s.key }"
                @click="selectScope(s.key)"
              >
                <Check v-if="searchScope === s.key" :size="12" :stroke-width="2.5" class="opt-check" />
                <span v-else class="scope-option-gap" />
                <span class="scope-option-label">{{ s.label }}</span>
              </div>
            </template>
          </div>
        </Teleport>

        <Teleport to="body">
          <div v-if="showMatchMenu" class="scope-dropdown-portal glass-strong" :style="matchDropdownStyle">
            <template v-for="(m, i) in MATCH_TYPES" :key="i">
              <div v-if="m === null" class="dropdown-separator" />
              <div
                v-else
                class="scope-option" :class="{ active: searchMatchType === m.key }"
                @click="selectMatch(m.key)"
              >
                <Check v-if="searchMatchType === m.key" :size="12" :stroke-width="2.5" class="opt-check" />
                <span v-else class="scope-option-gap" />
                <span class="scope-option-label">{{ m.label }}</span>
              </div>
            </template>
          </div>
        </Teleport>
      </div>
    </div>

    <div class="table-container" ref="containerRef" @scroll.passive="onScroll">
      <table class="traffic-table">
        <thead>
          <tr>
            <th v-for="(col, i) in columns" :key="col.key"
                :style="{ width: colWidths[i] + 'px', minWidth: colWidths[i] + 'px' }">
              <div class="th-inner" @click="toggleSort(col.key)">{{ col.label }}{{ sortIcon(col.key) }}</div>
              <span class="col-resizer" @mousedown="startColResize($event, i)"></span>
            </th>
            <th style="width: 100%;"></th>
          </tr>
        </thead>
        <tbody>
          <!-- top spacer keeps scroll position correct for virtual window -->
          <tr v-if="topPad > 0" :style="{ height: topPad + 'px' }" aria-hidden="true"><td colspan="9" style="padding:0;border:none;"></td></tr>
          <tr 
            v-for="(req, i) in visibleRows" 
            :key="req.id"
            :data-row-id="req.id"
            @click="selectedRequest = req" 
            @contextmenu.prevent="openContextMenu($event, req)" 
            :class="[
              { selected: selectedRequest?.id === req.id, alt: (startIdx + i) % 2 === 1 },
              req.color ? `row-${req.color}` : ''
            ]"
          >
            <td class="text-muted text-id">
              <Star v-if="req.starred" :size="10" :stroke-width="2" fill="currentColor" class="star-mark" />
              {{ req.id.substring(0, 5) }}
            </td>
            <td><span class="method" :style="{ color: getMethodColor(req.method) }">{{ req.method }}</span></td>
            <td>
              <span v-if="req.status === '...'" class="text-muted">...</span>
              <span v-else class="status" :class="statusClass(req.status)"><i class="status-dot" />{{ req.status }}</span>
            </td>
            <td class="url-cell truncate" :title="req.url">
              <!-- Agent-mocked rows: the rule lives in the agent's scenario, which Map
                   Local shows alongside the user's own, so open it there. -->
              <Bot v-if="req.agent_mock" class="url-mark warn clickable" :size="14" :stroke-width="2"
                   @click="openAgentMock($event, req)" :title="`Mocked by agent scenario “${req.agent_mock}” — click to see the rule`" />
              <!-- Rows an agent injected via send/replay, as opposed to traffic the app produced. -->
              <Send v-if="req.agent_sent" class="url-mark warn" :size="13" :stroke-width="2" title="Sent by an agent (not by the app)" />
              <FileSymlink v-else-if="req.map_local" class="url-mark accent clickable" :size="14" :stroke-width="2"
                           @click="openMapLocalForRequest($event, req)" title="Served by Map Local — click to edit the rule" />
              <span class="url-scheme">{{ splitUrl(req.url).scheme }}</span><span class="url-host">{{ splitUrl(req.url).host }}</span><span class="url-path">{{ splitUrl(req.url).rest }}</span>
            </td>
            <td class="text-muted num">{{ formatTime(req.time) }}</td>
            <td class="text-muted num" :class="{ slow: req.duration >= 1000 }">{{ req.duration ? req.duration + ' ms' : '…' }}</td>
            <td class="text-muted num">{{ formatBytes(req.req_bytes) }}</td>
            <td class="text-muted num">{{ formatBytes(req.res_bytes) }}</td>
            <td></td>
          </tr>
          <tr v-if="bottomPad > 0" :style="{ height: bottomPad + 'px' }" aria-hidden="true"><td colspan="9" style="padding:0;border:none;"></td></tr>
        </tbody>
      </table>
      <div v-if="filteredRequests.length === 0" class="empty-state">
        <Activity :size="30" :stroke-width="1.5" class="empty-icon" />
        <template v-if="searchQuery.trim()">
          <span class="empty-title">No matches</span>
          <span class="empty-sub">Nothing matches “{{ searchQuery.trim() }}”. Press Esc to clear the search.</span>
        </template>
        <template v-else-if="isFocusMode && pinnedSources.length === 0">
          <span class="empty-title">Focus Mode is on</span>
          <span class="empty-sub">Pin a domain in the sidebar to see its traffic here.</span>
        </template>
        <template v-else>
          <span class="empty-title">Waiting for traffic</span>
          <span class="empty-sub">Point a device or browser at {{ proxyHost.includes(':') ? proxyHost : 'the proxy' }} and requests will appear here.</span>
        </template>
      </div>
    </div>

    <button
      v-if="showJumpToBottom"
      class="jump-bottom-btn glass-strong"
      @click="scrollToBottom"
    >
      ↓ More requests below
    </button>
  </div>
</template>

<style scoped>
.traffic-layout { display: flex; flex-direction: column; height: 100%; background: var(--bg-main); position: relative; }

.jump-bottom-btn {
  position: absolute; bottom: 16px; left: 50%;
  transform: translateX(-50%);
  height: 30px; padding: 0 16px;
  border-radius: 15px;
  color: var(--accent); font: inherit; font-size: 12px; font-weight: 600;
  cursor: default; z-index: 10;
  transition: transform 0.15s var(--ease);
}
.jump-bottom-btn:hover { transform: translateX(-50%) translateY(-1px); }

/* ── Filters row, full-width search below ── */
.table-toolbar {
  display: flex; flex-direction: column; align-items: stretch; gap: 6px;
  /* The pane clips overflow; leave room above for the focus rings. */
  padding: 3px 12px 6px;
  background: var(--bg-main);
  flex-shrink: 0;
}

.search-scope-wrapper {
  position: relative;
  display: flex; align-items: center;
  flex-shrink: 0;
  height: 28px;
  border-radius: 14px;
  background: var(--glass-hover);
  transition: box-shadow 0.15s, background 0.15s;
}
.search-scope-wrapper:focus-within { box-shadow: var(--focus-ring); background: var(--bg-input); }

.scope-trigger, .match-trigger {
  display: flex; align-items: center; gap: 4px;
  height: 100%; padding: 0 8px;
  background: none; border: none; cursor: default;
  color: var(--fg-muted); font: inherit; font-size: 12px; font-weight: 500;
  white-space: nowrap; flex-shrink: 0;
  transition: color 0.15s;
}
.scope-trigger { padding-left: 10px; border-radius: 14px 0 0 14px; }
.scope-trigger:hover, .match-trigger:hover { color: var(--fg-primary); }
.search-icon { opacity: 0.7; }

.scope-label { max-width: 90px; overflow: hidden; text-overflow: ellipsis; }
.chevron { transition: transform 0.15s; opacity: 0.7; }
.chevron.open { transform: rotate(180deg); }

.scope-divider { width: 1px; height: 14px; background: var(--border); flex-shrink: 0; }

.search-input {
  flex: 1; min-width: 0;
  background: none; border: none; outline: none;
  color: var(--fg-primary); font: inherit; font-size: 12.5px;
  padding: 0 8px;
}
.search-input::placeholder { color: var(--fg-placeholder); }

.clear-btn {
  display: flex; align-items: center; justify-content: center;
  width: 16px; height: 16px; margin-right: 7px; padding: 0;
  background: var(--fg-placeholder); border: none; border-radius: 50%;
  color: var(--bg-main); cursor: default; flex-shrink: 0;
}
.clear-btn:hover { background: var(--fg-muted); }

/* ── Table ── */
.table-container { flex: 1; overflow: auto; display: flex; flex-direction: column; }

.traffic-table {
  width: max-content;
  min-width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 12px;
}
.traffic-table th {
  padding: 0;
  background-color: var(--bg-main);
  border-top: 1px solid var(--border-subtle);
  border-bottom: 1px solid var(--border-subtle);
  position: sticky; top: 0; z-index: 1;
  text-align: left;
  user-select: none;
}

.th-inner {
  display: flex; align-items: center;
  height: 26px; padding: 0 10px;
  color: var(--fg-muted); font-weight: 500; font-size: 11.5px;
  cursor: default;
  box-sizing: border-box;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.th-inner:hover { color: var(--fg-primary); }

.col-resizer {
  position: absolute;
  right: 0; top: 30%; bottom: 30%;
  width: 1px;
  cursor: col-resize;
  background: var(--border);
  transition: background 0.15s, top 0.15s, bottom 0.15s;
}
.col-resizer::before { content: ''; position: absolute; inset: 0 -4px; }
.col-resizer:hover { background: var(--accent); top: 0; bottom: 0; }

.traffic-table td {
  height: 26px;
  padding: 0 10px;
  white-space: nowrap;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 0;
  line-height: 26px;
}

.traffic-table tbody tr { height: 26px; scroll-margin-top: 30px; }
.traffic-table tbody tr.alt { background-color: var(--row-alt); }
.traffic-table tbody tr:hover { background-color: var(--surface-hover-strong); cursor: default; }
/* Native selection: solid accent row with white text */
.traffic-table tbody tr.selected { background-color: var(--accent) !important; }
.traffic-table tbody tr.selected td,
.traffic-table tbody tr.selected .url-host,
.traffic-table tbody tr.selected .url-path,
.traffic-table tbody tr.selected .url-scheme,
.traffic-table tbody tr.selected .method,
.traffic-table tbody tr.selected .status,
.traffic-table tbody tr.selected .url-mark { color: #fff !important; }
.traffic-table tbody tr.selected .status-dot { background: #fff; box-shadow: none; }
.traffic-table tbody tr.row-red    { background-color: rgba(255, 59,  48,  0.16); }
.traffic-table tbody tr.row-orange { background-color: rgba(255, 149, 0,   0.16); }
.traffic-table tbody tr.row-yellow { background-color: rgba(255, 204, 0,   0.18); }
.traffic-table tbody tr.row-green  { background-color: rgba(52,  199, 89,  0.16); }
.traffic-table tbody tr.row-blue   { background-color: rgba(0,   122, 255, 0.14); }
.traffic-table tbody tr.row-purple { background-color: rgba(175, 82,  222, 0.15); }

.text-id { font-family: var(--font-mono); font-size: 11px; color: var(--fg-muted); }
.star-mark { color: var(--warning); display: inline; vertical-align: -1px; margin-right: 4px; }

.url-cell { font-family: var(--font-mono); font-size: 11.5px; }
.url-scheme { color: var(--fg-placeholder); }
.url-host { color: var(--fg-primary); font-weight: 600; }
.url-path { color: var(--fg-muted); }
.url-mark { display: inline; vertical-align: -2px; margin-right: 6px; }
.url-mark.warn { color: var(--warning); }
.url-mark.accent { color: var(--accent); }
.url-mark.clickable { cursor: pointer; }

.num { font-variant-numeric: tabular-nums; color: var(--fg-muted); }
.num.slow { color: var(--warning); }

.method { font-weight: 600; font-size: 11px; letter-spacing: 0.02em; }

.status {
  display: inline-flex; align-items: center; gap: 6px;
  font-weight: 600; font-size: 11.5px; font-variant-numeric: tabular-nums;
}
.status-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
.status.s-1xx { color: var(--fg-muted); }
.status.s-2xx { color: var(--success); }
.status.s-3xx { color: var(--accent); }
.status.s-4xx { color: var(--warning); }
.status.s-5xx { color: var(--error); }

.empty-state {
  flex: 1;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px; padding: 24px;
  color: var(--fg-muted); text-align: center;
  user-select: none;
}
.empty-icon { opacity: 0.4; margin-bottom: 6px; }
.empty-title { font-size: 15px; font-weight: 600; color: var(--fg-secondary); }
.empty-sub { font-size: 12.5px; max-width: 360px; line-height: 1.5; }
</style>

<!-- Non-scoped: styles for teleported dropdown (rendered at body level) -->
<style>
.scope-dropdown-portal {
  min-width: 210px;
  border-radius: 12px;
  padding: 6px;
  z-index: 99999;
}
.scope-dropdown-portal .scope-option {
  display: flex; align-items: center; gap: 8px;
  padding: 4px 10px; min-height: 24px;
  border-radius: 6px;
  cursor: default;
  font-size: 13px;
  color: var(--fg-primary);
}
.scope-dropdown-portal .scope-option:hover { background: var(--accent); color: #fff; }
.scope-dropdown-portal .scope-option:hover .opt-check { color: #fff; }
.scope-dropdown-portal .opt-check { color: var(--accent); flex-shrink: 0; }
.scope-dropdown-portal .scope-option-gap { display: inline-block; width: 12px; flex-shrink: 0; }
.scope-dropdown-portal .scope-option-label { flex: 1; }
.dropdown-separator { height: 1px; background: var(--border); margin: 5px 8px; }
</style>