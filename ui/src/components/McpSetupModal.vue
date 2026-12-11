<script setup>
import { ref, computed } from 'vue'
import { Bot, Copy, Check, X, TriangleAlert } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import { showMcpSetupModal, agentConnected, agentClients, mcpCommand, platform } from '../store.js'

// Which editor's config to show. Claude Code first: it's a one-liner, so it's
// the path most people should take.
const client = ref('claude-code')

const CLIENTS = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'desktop',     label: 'Claude Desktop' },
  { id: 'cursor',      label: 'Cursor' },
  { id: 'zed',         label: 'Zed' },
]

// The MCP server ships inside the app. On every start the backend writes a
// small launcher to ~/.openproxy/bin that runs the currently installed build,
// and reports its absolute path in SYSTEM_INFO. That path is what people
// register: it survives updates, moved installs, and AppImage remounts, so a
// config written once keeps working. Absolute on purpose — desktop agents
// start with the system PATH, not the shell's.
const isWin = computed(() => (platform.value || navigator.platform).toLowerCase().startsWith('win'))
const fallbackBin = computed(() => isWin.value
  ? '%USERPROFILE%\\.openproxy\\bin\\openproxy-mcp.cmd'
  : '~/.openproxy/bin/openproxy-mcp')
const BIN = computed(() => mcpCommand.value || fallbackBin.value)
const haveRealPath = computed(() => !!mcpCommand.value)

const snippets = computed(() => ({
  'claude-code': `claude mcp add openproxy --scope user -- "${BIN.value}"`,
  'desktop': JSON.stringify({
    mcpServers: { openproxy: { command: BIN.value } }
  }, null, 2),
  'cursor': JSON.stringify({
    mcpServers: { openproxy: { command: BIN.value } }
  }, null, 2),
  'zed': JSON.stringify({
    context_servers: { openproxy: { command: { path: BIN.value, args: [] } } }
  }, null, 2),
}))

const CONFIG_HINT = {
  'claude-code': '`--scope user` makes it available in every project. Use `--scope project` to write a .mcp.json the whole team picks up.',
  'desktop': 'Add to claude_desktop_config.json, then fully quit and reopen Claude Desktop.',
  'cursor': 'Add to ~/.cursor/mcp.json (global) or .cursor/mcp.json in the project.',
  'zed': 'Add to Zed settings.json under context_servers.',
}

const copiedKey = ref(null)
const copyFailedKey = ref(null)
const copy = async (text, key) => {
  try {
    await navigator.clipboard.writeText(text)
    copiedKey.value = key
    setTimeout(() => { if (copiedKey.value === key) copiedKey.value = null }, 1600)
  } catch {
    // Clipboard access can be denied; say so instead of pretending it worked.
    copyFailedKey.value = key
    setTimeout(() => { if (copyFailedKey.value === key) copyFailedKey.value = null }, 2000)
  }
}
const copyLabel = (key) => copiedKey.value === key ? 'Copied'
  : copyFailedKey.value === key ? 'Copy failed' : 'Copy'

const clientLabel = computed(() => {
  const names = agentClients.value
  if (!names.length) return null
  return names.length === 1 ? names[0] : `${names.length} agents`
})

// Keep in step with mcp-server/README.md.
const TOOLS = [
  ['get_proxy_status',       'Is OpenProxy running, on which port, with which scenario active'],
  ['list_requests',          'Captured requests as compact summaries (filter by URL / method / status / watermark)'],
  ['get_request',            'One flow in full — headers and bodies'],
  ['get_requests',           'Up to 20 flows in full, in one call'],
  ['search_requests',        'Find flows containing a string anywhere: URL, headers, bodies, WebSocket frames'],
  ['summarize_traffic',      'Counts by host / status / method, top endpoints, latency for a window of traffic'],
  ['get_websocket_messages', 'Frames exchanged over a captured WebSocket connection'],
  ['run_mock_scenario',      'Install a named set of mocks (with optional latency and response sequences); returns a watermark'],
  ['clear_mocks',            'Remove the active scenario'],
  ['wait_for_requests',      'Block until N matching requests complete — the assertion primitive'],
  ['replay_request',         'Re-send a captured request, optionally modified; returns the resulting flow'],
  ['send_request',           'Send a request composed from scratch through the proxy; returns the resulting flow'],
  ['clear_history',          'Drop captured history between scenarios'],
]
</script>

<template>
  <DialogShell :open="showMcpSetupModal" @close="showMcpSetupModal = false"
               title="Connect an AI Agent" subtitle="Give Claude Code, Cursor and friends access to captured traffic over MCP"
               :icon="Bot" width="680px" height="680px">

    <!-- Live state first: the most common question when following these
         steps is "did it actually work", and the answer is right here. -->
    <div class="mcp-status" :class="{ on: agentConnected }">
      <span class="mcp-dot" aria-hidden="true"></span>
      <span v-if="agentConnected">
        <strong>{{ clientLabel }}</strong> is connected right now.
      </span>
      <span v-else>
        No agent connected yet. This panel updates the moment one attaches.
      </span>
    </div>

    <p class="mcp-text mcp-intro">
      An agent can already <code>curl</code> an endpoint it controls. What it can't do is see
      what a <strong>mobile or native app</strong> actually sent. The MCP server bridges that:
      it gives the agent read access to captured traffic, plus the ability to mock an endpoint
      and watch how the client reacts.
    </p>

    <!-- Step 1 -->
    <section class="form-section mcp-step">
      <h3 class="mcp-step-head"><span class="mcp-num">1</span> Nothing to install</h3>
      <p class="mcp-text">
        The MCP server is part of OpenProxy. Each time the app starts it refreshes a small
        launcher that runs the installed build, so the path below keeps working after
        updates and if you move the app:
      </p>
      <div class="code-block mcp-code">
        <pre>{{ BIN }}</pre>
        <button class="btn sm icon btn-plain mcp-copy" :class="{ ok: copiedKey === 'path', fail: copyFailedKey === 'path' }"
                :title="copyLabel('path')" :aria-label="copyLabel('path')" @click="copy(BIN, 'path')">
          <component :is="copiedKey === 'path' ? Check : copyFailedKey === 'path' ? X : Copy" :size="13" :stroke-width="2.2" />
        </button>
      </div>
      <p v-if="!haveRealPath" class="form-hint">
        Waiting for the backend to report the launcher's location — the path above is where it
        normally lives. If it never appears, the app couldn't write to that folder; check the
        backend log for a line starting with <code>[MCP]</code>.
      </p>
    </section>

    <!-- Step 2 -->
    <section class="form-section mcp-step">
      <h3 class="mcp-step-head"><span class="mcp-num">2</span> Register it with your agent</h3>

      <div class="seg mcp-seg" role="tablist">
        <button v-for="c in CLIENTS" :key="c.id" role="tab" :aria-selected="client === c.id"
                class="seg-item" :class="{ active: client === c.id }"
                @click="client = c.id">{{ c.label }}</button>
      </div>

      <div class="code-block mcp-code">
        <pre>{{ snippets[client] }}</pre>
        <button class="btn sm icon btn-plain mcp-copy" :class="{ ok: copiedKey === 'cfg', fail: copyFailedKey === 'cfg' }"
                :title="copyLabel('cfg')" :aria-label="copyLabel('cfg')" @click="copy(snippets[client], 'cfg')">
          <component :is="copiedKey === 'cfg' ? Check : copyFailedKey === 'cfg' ? X : Copy" :size="13" :stroke-width="2.2" />
        </button>
      </div>

      <p class="form-hint">{{ CONFIG_HINT[client] }}</p>

      <div class="notice warning mcp-notice">
        <TriangleAlert :size="15" />
        <span>
          <strong>Register once, keep updating.</strong> The launcher path never changes, and the
          server it starts is always the one inside the currently installed OpenProxy. If an
          agent's MCP process was running while OpenProxy updated, restart that agent so it picks
          up the new build; the tools tell you when the two are out of step.
        </span>
      </div>
    </section>

    <!-- Step 3 -->
    <section class="form-section mcp-step">
      <h3 class="mcp-step-head"><span class="mcp-num">3</span> Check it</h3>
      <p class="mcp-text">
        Keep OpenProxy running — the agent reaches it over a local WebSocket, and the tools
        fail while the app is closed. Then ask your agent to call
        <code>get_proxy_status</code>, or run:
      </p>
      <div class="code-block mcp-code">
        <pre>claude mcp list</pre>
        <button class="btn sm icon btn-plain mcp-copy" :class="{ ok: copiedKey === 'verify', fail: copyFailedKey === 'verify' }"
                :title="copyLabel('verify')" :aria-label="copyLabel('verify')" @click="copy('claude mcp list', 'verify')">
          <component :is="copiedKey === 'verify' ? Check : copyFailedKey === 'verify' ? X : Copy" :size="13" :stroke-width="2.2" />
        </button>
      </div>
      <p class="form-hint">
        &ldquo;Connected&rdquo; there only means the MCP server started. The connection to
        OpenProxy is opened lazily on the first tool call, so
        <code>get_proxy_status</code> is the real check. Developers running from a checkout
        get the same launcher, pointed at the repo venv.
      </p>
    </section>

    <!-- Reference -->
    <section class="form-section">
      <h3 class="form-section-title">What the agent can do</h3>
      <div class="form-group">
        <div v-for="[name, desc] in TOOLS" :key="name" class="form-row mcp-tool">
          <code class="mcp-tool-name">{{ name }}</code>
          <span class="mcp-tool-desc">{{ desc }}</span>
        </div>
      </div>
    </section>

    <section class="form-section">
      <h3 class="form-section-title">Worth knowing</h3>
      <div class="form-group">
        <div class="form-row mcp-fact">
          <span><strong>Agent rules never touch yours.</strong> Mocks an agent installs are kept in a
            separate list, matched ahead of your own, and shown tagged <span class="badge warning mcp-tag">MCP</span>
            in the Map Local and Map Remote windows. Clearing them restores your setup exactly.</span>
        </div>
        <div class="form-row mcp-fact">
          <span><strong>Scenarios replace each other wholesale</strong>, so rules never leak from one
            test into the next.</span>
        </div>
        <div class="form-row mcp-fact">
          <span><strong>Mocks clear automatically if the agent disconnects</strong>, so a crash can't
            strand you with silently mocked traffic. Its rules are copied into your own lists,
            switched off, so the work isn't lost.</span>
        </div>
        <div class="form-row mcp-fact">
          <span><strong>Your edits to an agent's rule stick.</strong> Change a mock in Map Local and
            your values are re-applied every time the agent reinstalls that scenario. Use
            &ldquo;Revert&rdquo; to hand it back.</span>
        </div>
        <div class="form-row mcp-fact">
          <span><strong>Requests an agent sends itself</strong> (via <code>send_request</code> or
            <code>replay_request</code>) show a paper-plane icon in the traffic table, and
            responses it mocked show a robot icon.</span>
        </div>
        <div class="form-row mcp-fact">
          <span><strong>There's no authentication</strong> on the local WebSocket — localhost-only
            binding is the whole security model. Any local process could already drive it.</span>
        </div>
      </div>
    </section>

    <template #footer>
      <button class="btn btn-primary" @click="showMcpSetupModal = false">Done</button>
    </template>
  </DialogShell>
</template>

<style scoped>
.mcp-status {
  display: flex; align-items: center; gap: 8px;
  padding: 9px 12px; border-radius: 12px;
  font-size: 12px; color: var(--fg-muted);
  background: var(--glass-hover);
}
.mcp-status.on { background: var(--success-muted); color: var(--fg-primary); }
.mcp-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--fg-placeholder); flex-shrink: 0; }
.mcp-status.on .mcp-dot { background: var(--success); box-shadow: 0 0 0 3px var(--success-muted); }

.mcp-text { margin: 0; font-size: 12px; line-height: 1.6; color: var(--fg-secondary); }
.mcp-intro { margin-top: 12px; }
.mcp-text strong, .mcp-fact strong, .mcp-notice strong { color: var(--fg-primary); font-weight: 600; }

.mcp-step { margin-top: 18px; display: flex; flex-direction: column; gap: 8px; }
.mcp-step-head {
  display: flex; align-items: center; gap: 8px; margin: 0;
  font-size: 13px; font-weight: 600; color: var(--fg-primary);
}
.mcp-num {
  display: inline-flex; align-items: center; justify-content: center;
  width: 20px; height: 20px; border-radius: 50%; flex-shrink: 0;
  background: var(--accent); color: #fff;
  font-size: 11px; font-weight: 700;
}
.mcp-step .form-hint { margin-top: 0; }

.mcp-seg { align-self: flex-start; }

.mcp-code { display: flex; align-items: flex-start; gap: 6px; padding: 4px 4px 4px 12px; }
.mcp-code pre {
  flex: 1; min-width: 0; margin: 0; padding: 6px 0;
  font: inherit; white-space: pre; overflow-x: auto; word-break: normal;
}
.mcp-copy { flex-shrink: 0; }
.mcp-copy.ok { color: var(--success); }
.mcp-copy.fail { color: var(--error); }

.mcp-notice { font-size: 11.5px; color: var(--fg-secondary); }

.mcp-tool { align-items: baseline; gap: 12px; min-height: 0; padding: 7px 12px; }
.mcp-tool-name {
  flex: 0 0 160px; font-family: var(--font-mono); font-size: 11px; color: var(--accent);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mcp-tool-desc { flex: 1; min-width: 0; font-size: 11.5px; line-height: 1.5; color: var(--fg-secondary); }

.mcp-fact { min-height: 0; padding: 8px 12px; font-size: 11.5px; line-height: 1.55; color: var(--fg-secondary); }
.mcp-tag { height: 15px; padding: 0 5px; font-size: 9px; vertical-align: 1px; }

.mcp-text code, .mcp-fact code, .mcp-step .form-hint code {
  font-family: var(--font-mono); font-size: 11px;
  padding: 1px 5px; border-radius: 4px; background: var(--glass-pressed); color: var(--fg-primary);
}
</style>
