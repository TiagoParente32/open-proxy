<script setup>
/**
 * The user's rules as a draggable list with Chrome-style groups.
 *
 * Owns the structure — group headers, collapse state, drag and drop between
 * and into groups — and leaves each row's content to the parent through the
 * `row` slot, so Map Local, Map Remote and Breakpoints keep their own row
 * design and editor while sharing one grouping behaviour.
 *
 * Drag targets, in the vocabulary of useRuleGroups.applyDrop:
 *   - top / bottom half of a row        → before / after that rule (joins its group)
 *   - a group header                    → appended to that group; its top edge → above the group
 *   - the strip under the last row      → end of the list, ungrouped
 * A group header can be dragged too, which carries all of its rules along.
 *
 * Groups are made the way browser tab groups are: right-click a rule and
 * choose "Add to new group" — the rule goes in and the naming card opens.
 */
import { ref, computed, nextTick, watch, onBeforeUnmount } from 'vue'
import { buildBlocks, groupHex } from '../composables/useRuleGroups'
import GroupEditorPopover from './GroupEditorPopover.vue'
import { ChevronRight, Pencil, FolderPlus, FolderInput, FolderMinus, Trash2 } from '@lucide/vue'

const props = defineProps({
  ctl: { type: Object, required: true },              // useRuleGroups() controller
  selectedId: { default: null },
  filter: { type: Function, default: () => true },    // search predicate
  searching: { type: Boolean, default: false },
})
const emit = defineEmits(['select', 'deleted', 'delete-rule'])

const sid = (v) => (v == null ? null : String(v))

const blocks = computed(() =>
  buildBlocks(props.ctl.rules.value, props.ctl.groups.value, {
    filter: props.filter, searching: props.searching,
  })
)

const rowsOf = (b) => (props.searching ? b.visible : b.rules)
const isOpen = (b) => props.searching || !b.group.collapsed

// ---- drag & drop -----------------------------------------------------------

const listEl = ref(null)
const drag = ref(null)    // { type: 'rule' | 'group', id }
const hover = ref(null)   // an applyDrop target

const startDrag = (e, what) => {
  drag.value = what
  e.dataTransfer.effectAllowed = 'move'
  // Chromium needs some payload for the drag to start at all.
  try { e.dataTransfer.setData('text/plain', `${what.type}:${what.id}`) } catch {}
}

const endDrag = () => { drag.value = null; hover.value = null }

const hoverRow = (e, rule) => {
  if (!drag.value) return
  const d = drag.value
  if (d.type === 'rule' && sid(rule.id) === sid(d.id)) { hover.value = null; return }
  if (d.type === 'group' && sid(rule.group_id) === sid(d.id)) { hover.value = null; return }
  const rect = e.currentTarget.getBoundingClientRect()
  const before = e.clientY < rect.top + rect.height / 2
  hover.value = { kind: before ? 'before' : 'after', ruleId: rule.id }
  e.dataTransfer.dropEffect = 'move'
}

const hoverHeader = (e, b) => {
  if (!drag.value) return
  const d = drag.value
  const gid = b.group.id
  if (d.type === 'group' && sid(gid) === sid(d.id)) { hover.value = null; return }
  const rect = e.currentTarget.getBoundingClientRect()
  if (d.type === 'group') {
    const before = e.clientY < rect.top + rect.height / 2
    hover.value = { kind: before ? 'before-group' : 'after-group', groupId: gid }
  } else {
    const above = e.clientY < rect.top + rect.height * 0.25
    hover.value = above ? { kind: 'before-group', groupId: gid } : { kind: 'into', groupId: gid }
  }
  e.dataTransfer.dropEffect = 'move'
}

const hoverEnd = (e) => {
  if (!drag.value) return
  hover.value = { kind: 'end' }
  e.dataTransfer.dropEffect = 'move'
}

const finishDrop = () => {
  if (drag.value && hover.value) props.ctl.drop(drag.value, hover.value)
  endDrag()
}

const rowClass = (rule) => {
  const h = hover.value
  return {
    'rg-dragging': drag.value?.type === 'rule' && sid(drag.value.id) === sid(rule.id),
    'rg-drop-before': h?.kind === 'before' && sid(h.ruleId) === sid(rule.id),
    'rg-drop-after': h?.kind === 'after' && sid(h.ruleId) === sid(rule.id),
  }
}

const headerClass = (b) => {
  const h = hover.value
  const same = h && sid(h.groupId) === sid(b.group.id)
  return {
    'rg-collapsed': !isOpen(b),
    'rg-dragging': drag.value?.type === 'group' && sid(drag.value.id) === sid(b.group.id),
    'rg-drop-into': same && h.kind === 'into',
    'rg-drop-before': same && h.kind === 'before-group',
    'rg-drop-after': same && h.kind === 'after-group',
  }
}

// ---- group editor ----------------------------------------------------------

const editor = ref(null)   // { group, anchor }

const openEditor = (group, el) => {
  editor.value = { group, anchor: el?.getBoundingClientRect?.() || null }
}

const headerEl = (groupId) => listEl.value?.querySelector(`[data-group="${groupId}"]`)

const onDeleted = (ids) => emit('deleted', ids)

// ---- rule context menu -----------------------------------------------------

const MENU_W = 220
const menu = ref(null)   // { rule, x, y, sub }

const SUBMENU_W = 200

const openMenu = (e, rule) => {
  emit('select', rule.id)
  const x = Math.min(e.clientX, window.innerWidth - MENU_W - 8)
  const y = Math.min(e.clientY, window.innerHeight - 200)
  // The submenu hangs off the right edge unless that would run off-screen.
  const subLeft = x + MENU_W + SUBMENU_W + 8 > window.innerWidth
  menu.value = { rule, x, y, sub: false, subLeft }
}
const closeMenu = () => { menu.value = null }

const menuGroup = computed(() => (menu.value ? props.ctl.findGroup(menu.value.rule.group_id) : null))
const otherGroups = computed(() =>
  props.ctl.groups.value.filter(g => sid(g.id) !== sid(menuGroup.value?.id))
)

/** "Add to new group": the rule goes in and the card opens to name it. */
const newGroupWith = async (rule) => {
  closeMenu()
  const group = props.ctl.createGroup({ ruleIds: [rule.id] })
  await nextTick()
  openEditor(group, headerEl(group.id))
}

const addToGroup = (rule, group) => { closeMenu(); props.ctl.assign(rule.id, group.id) }
const removeFromGroup = (rule) => { closeMenu(); props.ctl.assign(rule.id, null) }
const deleteRule = (rule) => { closeMenu(); emit('delete-rule', rule.id) }

// Escape closes the menu without also closing the window behind it.
const onKey = (e) => {
  if (e.key === 'Escape' && menu.value) { e.stopPropagation(); closeMenu() }
}
watch(menu, (m) => {
  if (m) window.addEventListener('keydown', onKey, true)
  else window.removeEventListener('keydown', onKey, true)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <div ref="listEl" class="rg-list" :class="{ 'rg-is-dragging': !!drag }">
    <template v-for="b in blocks" :key="b.type === 'group' ? `g${b.group.id}` : `r${b.rule.id}`">

      <template v-if="b.type === 'group'">
        <div class="rg-header" :class="headerClass(b)" :style="{ '--g': groupHex(b.group.color) }"
             :data-group="b.group.id" draggable="true" :title="b.group.name || 'Untitled group'"
             @dragstart="startDrag($event, { type: 'group', id: b.group.id })" @dragend="endDrag"
             @dragover.prevent="hoverHeader($event, b)" @drop.prevent="finishDrop"
             @click="ctl.toggleCollapsed(b.group.id)"
             @contextmenu.prevent="openEditor(b.group, $event.currentTarget)">
          <ChevronRight class="rg-chevron" :class="{ open: isOpen(b) }" :size="12" :stroke-width="2.5" />

          <input type="checkbox" class="check rg-check"
                 :title="ctl.activeState(b.group.id) === 'all' ? 'Switch the whole group off' : 'Switch the whole group on'"
                 :checked="ctl.activeState(b.group.id) === 'all'"
                 :indeterminate="ctl.activeState(b.group.id) === 'some'"
                 :disabled="!b.rules.length" @click.stop @change="ctl.toggleActive(b.group.id)" />

          <span class="rg-name" :class="{ 'rg-name--untitled': !b.group.name }">
            {{ b.group.name || 'Untitled group' }}
          </span>
          <span class="rg-count" :title="`${b.rules.length} rule${b.rules.length === 1 ? '' : 's'}`">{{ b.rules.length }}</span>

          <button type="button" class="rg-edit" title="Rename, recolour or remove this group"
                  @click.stop="openEditor(b.group, $event.currentTarget.parentElement)">
            <Pencil :size="12" :stroke-width="2" />
          </button>
        </div>

        <template v-if="isOpen(b)">
          <div v-for="rule in rowsOf(b)" :key="rule.id"
               class="rg-item rg-item--grouped" :class="rowClass(rule)" :style="{ '--g': groupHex(b.group.color) }"
               draggable="true"
               @dragstart.stop="startDrag($event, { type: 'rule', id: rule.id })" @dragend="endDrag"
               @dragover.prevent="hoverRow($event, rule)" @drop.prevent.stop="finishDrop"
               @contextmenu.prevent="openMenu($event, rule)">
            <slot name="row" :rule="rule" :group="b.group" />
          </div>
        </template>
      </template>

      <div v-else-if="b.visible" class="rg-item" :class="rowClass(b.rule)" draggable="true"
           @dragstart.stop="startDrag($event, { type: 'rule', id: b.rule.id })" @dragend="endDrag"
           @dragover.prevent="hoverRow($event, b.rule)" @drop.prevent.stop="finishDrop"
           @contextmenu.prevent="openMenu($event, b.rule)">
        <slot name="row" :rule="b.rule" :group="null" />
      </div>
    </template>

    <!-- Landing strip for "take it out of its group and put it last". Only
         tall enough to hit while something is being dragged. -->
    <div class="rg-end" :class="{ 'rg-drop-end': hover?.kind === 'end' }"
         @dragover.prevent="hoverEnd" @drop.prevent="finishDrop">
      <span v-if="drag">Drop here to move to the end{{ ctl.groups.value.length ? ', outside any group' : '' }}</span>
    </div>
  </div>

  <GroupEditorPopover v-if="editor" :group="editor.group" :anchor="editor.anchor" :ctl="ctl"
                      @close="editor = null" @deleted="onDeleted" />

  <!-- Right-click menu on a rule, modelled on a browser's tab menu. -->
  <Teleport to="body">
    <template v-if="menu">
      <div class="rg-menu-backdrop" @mousedown="closeMenu" @contextmenu.prevent="closeMenu"></div>
      <div class="glass-menu glass-strong rg-menu" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" role="menu">
        <button type="button" class="gm-item rg-menu-item" role="menuitem" @click="newGroupWith(menu.rule)">
          <FolderPlus :size="14" :stroke-width="1.75" />
          Add to New Group
        </button>

        <div v-if="otherGroups.length" class="gm-item rg-menu-item rg-menu-item--sub" :class="{ open: menu.sub }"
             role="menuitem" aria-haspopup="true"
             @mouseenter="menu.sub = true" @mouseleave="menu.sub = false" @click="menu.sub = !menu.sub">
          <FolderInput :size="14" :stroke-width="1.75" />
          <span class="rg-menu-sub-label">{{ menuGroup ? 'Move to Group' : 'Add to Group' }}</span>
          <ChevronRight :size="12" :stroke-width="2.25" />
          <div v-show="menu.sub" class="glass-strong rg-submenu" :class="{ 'rg-submenu--left': menu.subLeft }" role="menu">
            <button v-for="g in otherGroups" :key="g.id" type="button" class="gm-item rg-menu-item" role="menuitem"
                    @click.stop="addToGroup(menu.rule, g)">
              <span class="rg-menu-dot" :style="{ background: groupHex(g.color) }"></span>
              <span class="rg-menu-text">{{ g.name || 'Untitled group' }}</span>
            </button>
          </div>
        </div>

        <button v-if="menuGroup" type="button" class="gm-item rg-menu-item" role="menuitem" @click="removeFromGroup(menu.rule)">
          <FolderMinus :size="14" :stroke-width="1.75" />
          <span class="rg-menu-text">Remove from “{{ menuGroup.name || 'Untitled group' }}”</span>
        </button>

        <div class="gm-sep"></div>
        <button type="button" class="gm-item rg-menu-item rg-menu-item--danger" role="menuitem" @click="deleteRule(menu.rule)">
          <Trash2 :size="14" :stroke-width="1.75" />
          Delete Rule
        </button>
      </div>
    </template>
  </Teleport>
</template>

<style scoped>
.rg-list { display: flex; flex-direction: column; }

/* ---- group header ------------------------------------------------------ */
.rg-header {
  position: relative;
  display: flex; align-items: center; gap: 7px; min-height: 30px; padding: 0 6px 0 6px;
  margin-top: 4px; border-radius: 9px;
  cursor: default; user-select: none;
  background: color-mix(in srgb, var(--g) 16%, transparent);
  transition: background 0.12s;
}
.rg-header:first-child { margin-top: 0; }
.rg-header:hover { background: color-mix(in srgb, var(--g) 24%, transparent); }
.rg-chevron { color: var(--fg-muted); flex-shrink: 0; transition: transform 0.15s var(--ease); }
.rg-chevron.open { transform: rotate(90deg); }
.rg-name {
  flex: 1; min-width: 0; font-size: 12px; font-weight: 600; color: var(--fg-primary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.rg-name--untitled { font-weight: 500; color: var(--fg-muted); font-style: italic; }
.rg-count {
  font-size: 10px; font-weight: 700; min-width: 18px; height: 16px; padding: 0 5px;
  border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;
  background: var(--g); color: #fff; flex-shrink: 0;
}
.rg-edit {
  display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px;
  border-radius: 6px; border: none; background: transparent; color: var(--fg-muted);
  cursor: default; opacity: 0; transition: opacity 0.12s, background 0.12s; flex-shrink: 0; padding: 0;
}
.rg-header:hover .rg-edit, .rg-edit:focus-visible { opacity: 1; }
.rg-edit:hover { background: var(--glass-pressed); color: var(--fg-primary); }

/* Group on/off switch: the shared .check, tinted with the group's colour. */
.rg-check:checked, .rg-check:indeterminate { background: var(--g); border-color: var(--g); }
.rg-check:indeterminate::after {
  content: ''; position: absolute; left: 3px; right: 3px; top: 50%; height: 2px;
  background: #fff; border-radius: 1px; transform: translateY(-50%);
}
.rg-check:disabled { opacity: 0.4; }

/* ---- rows --------------------------------------------------------------- */
.rg-item { position: relative; margin-top: 1px; }
/* Grouped rows hang off a coloured rail, like tabs in a browser tab group. */
.rg-item--grouped { padding-left: 10px; }
.rg-item--grouped + .rg-item:not(.rg-item--grouped) { margin-top: 6px; }
.rg-item--grouped::before {
  content: ''; position: absolute; left: 4px; top: 2px; bottom: 2px; width: 3px;
  border-radius: 2px; background: var(--g); opacity: 0.85;
}

/* ---- drag feedback ------------------------------------------------------ */
.rg-dragging { opacity: 0.35; }
.rg-is-dragging .rg-item > * { pointer-events: none; }   /* rows are targets, not their buttons */
.rg-drop-before::after, .rg-drop-after::after {
  content: ''; position: absolute; left: 4px; right: 4px; height: 2px; z-index: 2;
  border-radius: 1px; background: var(--accent); pointer-events: none;
}
.rg-drop-before::after { top: -1.5px; }
.rg-drop-after::after  { bottom: -1.5px; }
.rg-header.rg-drop-into {
  outline: 2px dashed var(--g); outline-offset: -2px;
  background: color-mix(in srgb, var(--g) 30%, transparent);
}

.rg-end {
  min-height: 6px; display: flex; align-items: center; justify-content: center;
  font-size: 11px; color: var(--fg-muted); transition: min-height 0.12s;
}
.rg-is-dragging .rg-end { min-height: 34px; border: 1px dashed var(--border); margin: 6px 2px; border-radius: 9px; }
.rg-end.rg-drop-end { border-color: var(--accent); color: var(--accent); background: var(--accent-muted); }

/* ---- context menu ------------------------------------------------------- */
.rg-menu-backdrop { position: fixed; inset: 0; z-index: 100000; }
/* .glass-menu sits at z-index 9999 for the main window; this one opens over a dialog. */
.rg-menu { z-index: 100001; width: 220px; min-width: 0; display: flex; flex-direction: column; }
.rg-menu-item {
  position: relative; width: 100%; text-align: left;
  background: transparent; border: none; font: inherit; font-size: 13px;
  overflow: hidden; text-overflow: ellipsis;
}
.rg-menu-item svg { flex-shrink: 0; color: var(--fg-secondary); }
.rg-menu-item--danger, .rg-menu-item--danger svg { color: var(--error); }
.glass-menu .rg-menu-item--danger:hover { background: var(--error); color: #fff; }
/* The flyout is positioned off this row, so the row must not clip it. */
.rg-menu-item--sub { user-select: none; overflow: visible; }
.rg-menu-item--sub.open:not(:hover) { background: var(--glass-hover); }
.rg-menu-sub-label { flex: 1; }
.rg-menu-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; box-shadow: inset 0 0 0 0.5px rgba(0,0,0,0.15); }
.rg-menu-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.rg-submenu {
  position: absolute; left: calc(100% + 2px); top: -6px; width: 200px; padding: 6px; z-index: 1;
  border-radius: 12px; display: flex; flex-direction: column; max-height: 260px; overflow-y: auto;
}
.rg-submenu--left { left: auto; right: calc(100% + 2px); }
</style>
