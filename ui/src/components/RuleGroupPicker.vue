<script setup>
/**
 * "Which group is this rule in?" — the editor-side way to group a rule, for
 * people who'd rather pick from a list than drag. "New group…" creates one
 * with this rule already in it and opens the naming card; "New subgroup…"
 * does the same inside the rule's current group. Groups are listed as an
 * indented tree, subgroups under their parent.
 *
 * A custom pop-up button rather than a native <select>, so it can show each
 * group's colour. `size="field"` fills a form row like the dialogs' .select;
 * the default is a compact, content-sized button.
 */
import { ref, computed, nextTick, onBeforeUnmount } from 'vue'
import { groupHex } from '../composables/useRuleGroups'
import GroupEditorPopover from './GroupEditorPopover.vue'
import { ChevronsUpDown, Pencil, Check, Plus, FolderTree } from '@lucide/vue'

const props = defineProps({
  rule: { type: Object, required: true },
  ctl: { type: Object, required: true },
  size: { type: String, default: 'compact' },   // 'compact' | 'field'
})

const triggerEl = ref(null)
const menuEl = ref(null)
const open = ref(false)
const menuStyle = ref({})
const editor = ref(null)

const sid = (v) => (v == null ? '' : String(v))
const current = computed(() => props.ctl.findGroup(props.rule.group_id))
const isCurrent = (g) => !!current.value && sid(current.value.id) === sid(g.id)
const label = (g) => g.name || 'Untitled group'
// "Feature › Error case" — where the current group sits, for the trigger's tooltip.
const currentPath = computed(() =>
  current.value ? props.ctl.pathOf(current.value.id).map(label).join(' › ') : 'Group'
)

// The menu is position: fixed and hung off the trigger's box, so it isn't
// clipped by a scrolling editor area. Flipped above when it wouldn't fit.
const place = async () => {
  await nextTick()
  const a = triggerEl.value?.getBoundingClientRect()
  if (!a) return
  const h = menuEl.value?.offsetHeight || 0
  const below = a.bottom + 4
  const top = below + h > window.innerHeight - 8 ? Math.max(8, a.top - h - 4) : below
  menuStyle.value = { left: `${a.left}px`, top: `${top}px`, minWidth: `${Math.max(a.width, 160)}px` }
}

const toggle = async () => {
  open.value = !open.value
  if (open.value) await place()
}
const close = () => { open.value = false }

const choose = (groupId) => {
  props.ctl.assign(props.rule.id, groupId)
  close()
}

const newGroup = async (parentId = null) => {
  const anchor = triggerEl.value?.getBoundingClientRect() || null
  close()
  const group = props.ctl.createGroup({ ruleIds: [props.rule.id], parentId })
  await nextTick()
  editor.value = { group, anchor }
}

const editCurrent = () => {
  if (!current.value) return
  editor.value = { group: current.value, anchor: triggerEl.value?.getBoundingClientRect() || null }
}

const onKey = (e) => { if (e.key === 'Escape' && open.value) { e.stopPropagation(); close() } }
window.addEventListener('keydown', onKey)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="rgp" :class="`rgp--${size}`">
    <button ref="triggerEl" type="button" class="rgp-trigger" :class="{ open }" :title="currentPath"
            aria-haspopup="listbox" :aria-expanded="open" @click="toggle">
      <span class="rgp-dot" :class="{ 'rgp-dot--none': !current }"
            :style="current ? { background: groupHex(current.color) } : null"></span>
      <span class="rgp-value" :class="{ 'rgp-value--none': !current }">{{ current ? label(current) : 'No group' }}</span>
      <ChevronsUpDown class="rgp-chevron" :size="12" :stroke-width="2.25" aria-hidden="true" />
    </button>
    <button v-if="current" type="button" class="btn sm icon btn-plain rgp-edit" title="Rename or recolour this group" @click="editCurrent">
      <Pencil :size="13" :stroke-width="1.75" />
    </button>
  </div>

  <Teleport to="body">
    <div v-if="open" class="rgp-overlay" @click.stop="close"></div>
    <div v-if="open" ref="menuEl" class="glass-menu glass-strong rgp-menu" :style="menuStyle" role="listbox" aria-label="Group">
      <div class="gm-item rgp-option" :class="{ selected: !current }" role="option" :aria-selected="!current" @click="choose(null)">
        <span class="gm-check"><Check v-if="!current" :size="13" :stroke-width="2.5" /></span>
        <span class="rgp-dot rgp-dot--none"></span>No group
      </div>
      <div v-for="{ group: g, depth } in ctl.outline()" :key="g.id" class="gm-item rgp-option" :class="{ selected: isCurrent(g) }"
           role="option" :aria-selected="isCurrent(g)" @click="choose(g.id)">
        <span class="gm-check"><Check v-if="isCurrent(g)" :size="13" :stroke-width="2.5" /></span>
        <span v-if="depth" class="rgp-indent" :style="{ width: `${depth * 14}px` }"></span>
        <span class="rgp-dot" :style="{ background: groupHex(g.color) }"></span>
        <span class="rgp-label">{{ label(g) }}</span>
      </div>
      <div class="gm-sep"></div>
      <div class="gm-item rgp-option" role="option" @click="newGroup()">
        <span class="gm-check"></span>
        <Plus class="rgp-plus" :size="13" :stroke-width="2.25" aria-hidden="true" />New Group…
      </div>
      <div v-if="current" class="gm-item rgp-option" role="option" @click="newGroup(current.id)">
        <span class="gm-check"></span>
        <FolderTree class="rgp-plus" :size="13" :stroke-width="2" aria-hidden="true" />
        <span class="rgp-label">New Subgroup in “{{ label(current) }}”…</span>
      </div>
    </div>
  </Teleport>

  <GroupEditorPopover v-if="editor" :group="editor.group" :anchor="editor.anchor" :ctl="ctl"
                      @close="editor = null" />
</template>

<style scoped>
/* The menu is teleported to <body>; its z-indices sit above the dialog
   overlay (99999) — .glass-menu's own 9999 is for the main window. */
.rgp-overlay { position: fixed; inset: 0; z-index: 100000; cursor: default; }
.rgp-menu { z-index: 100001; min-width: 160px; max-height: 280px; overflow-y: auto; }
.rgp-option { font-size: 13px; }
.rgp-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.rgp-plus { flex-shrink: 0; margin: 0 -2px; }
.rgp-indent { flex-shrink: 0; margin-right: -8px; }   /* cancels the row gap */
.rgp-dot {
  width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0;
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.15);
}
.rgp-dot--none { background: transparent; box-shadow: inset 0 0 0 1.25px var(--fg-muted); }
.glass-menu .gm-item:hover .rgp-dot--none { box-shadow: inset 0 0 0 1.25px #fff; }

.rgp { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.rgp-trigger {
  display: inline-flex; align-items: center; gap: 7px; max-width: 220px; min-width: 0;
  height: 24px; padding: 0 8px; box-sizing: border-box;
  border: 0.5px solid var(--border); border-radius: 7px;
  background: var(--bg-input); color: var(--fg-primary);
  box-shadow: inset 0 0.5px 1px rgba(0, 0, 0, 0.06);
  font: inherit; font-size: 12px; text-align: left;
  cursor: default; outline: none;
  transition: border-color 0.12s, box-shadow 0.12s;
}
.rgp-trigger:focus-visible, .rgp-trigger.open { border-color: var(--accent); box-shadow: var(--focus-ring); }
.rgp-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rgp-value--none { color: var(--fg-muted); }
.rgp-chevron { flex-shrink: 0; color: var(--fg-muted); }

/* Fills a form row, the same box as the dialogs' .input / .select. */
.rgp--field { flex: 1; width: 100%; }
.rgp--field .rgp-trigger { flex: 1; max-width: none; height: 28px; padding: 0 9px 0 10px; border-radius: 8px; font-size: 12.5px; }
.rgp-edit { flex-shrink: 0; }
</style>
