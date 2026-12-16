<script setup>
/**
 * The small card that names and colours a group — the same one Chrome shows
 * when you create a tab group. Anchored under whatever opened it (a group
 * header, or the editor's group picker) and closed by a click anywhere else.
 * A subgroup's card can also move it out to the level above.
 */
import { ref, computed, onMounted, nextTick } from 'vue'
import { GROUP_COLORS, groupHex } from '../composables/useRuleGroups'
import { ChevronsDownUp, ChevronsUpDown, Ungroup, FolderOutput, Trash2 } from '@lucide/vue'

const props = defineProps({
  group: { type: Object, required: true },
  anchor: { type: Object, default: null },   // DOMRect of the element to hang under
  ctl: { type: Object, required: true },     // useRuleGroups() controller
})
const emit = defineEmits(['close', 'deleted'])

const W = 236
const nameInput = ref(null)

const style = computed(() => {
  const a = props.anchor
  if (!a) return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
  const left = Math.max(8, Math.min(a.left, window.innerWidth - W - 8))
  const below = a.bottom + 6
  // Flip above the anchor if the card wouldn't fit underneath it.
  const top = below + 190 > window.innerHeight ? Math.max(8, a.top - 196) : below
  return { left: `${left}px`, top: `${top}px` }
})

// Rules and subgroups are counted all the way down: deleting takes them all.
const count = computed(() => props.ctl.membersOf(props.group.id).length)
const subgroups = computed(() =>
  props.ctl.groups.value.filter(g => g !== props.group && props.ctl.isWithin(g.id, props.group.id)).length
)
const parent = computed(() => props.ctl.parentGroup(props.group.id))

onMounted(async () => {
  await nextTick()
  nameInput.value?.focus()
  nameInput.value?.select()
})

const ungroup = () => {
  props.ctl.ungroup(props.group.id)
  emit('close')
}

const moveOut = () => {
  props.ctl.setParent(props.group.id, props.ctl.parentGroup(parent.value.id)?.id ?? null)
  emit('close')
}

const deleteGroup = () => {
  const n = count.value
  const subs = subgroups.value
  const what = `the ${n} rule${n === 1 ? '' : 's'}` + (subs ? ` and ${subs} subgroup${subs === 1 ? '' : 's'}` : '')
  if (n && !window.confirm(`Delete this group and ${what} in it?`)) return
  const gone = props.ctl.deleteGroup(props.group.id)
  emit('deleted', gone)
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div class="rg-backdrop" @mousedown="emit('close')" @contextmenu.prevent="emit('close')"></div>
    <div class="glass-strong rg-popover" :style="style" role="dialog" aria-label="Edit group"
         @keydown.esc.stop="emit('close')">
      <input ref="nameInput" v-model="group.name" class="input" type="text"
             placeholder="Name this group" maxlength="60"
             @keydown.enter.prevent="emit('close')" />

      <div class="rg-swatches" role="radiogroup" aria-label="Group colour">
        <button v-for="c in GROUP_COLORS" :key="c.id" type="button"
                class="rg-swatch" :class="{ active: (group.color || 'grey') === c.id }"
                :style="{ '--g': c.hex }" :title="c.id.charAt(0).toUpperCase() + c.id.slice(1)" role="radio"
                :aria-checked="(group.color || 'grey') === c.id"
                @click="group.color = c.id"></button>
      </div>

      <div class="rg-actions">
        <button type="button" class="gm-item rg-action" @click="ctl.toggleCollapsed(group.id); emit('close')">
          <component :is="group.collapsed ? ChevronsUpDown : ChevronsDownUp" :size="14" :stroke-width="1.75" />
          {{ group.collapsed ? 'Expand Group' : 'Collapse Group' }}
        </button>
        <button type="button" class="gm-item rg-action" @click="ungroup">
          <Ungroup :size="14" :stroke-width="1.75" />
          Ungroup
        </button>
        <button v-if="parent" type="button" class="gm-item rg-action" @click="moveOut">
          <FolderOutput :size="14" :stroke-width="1.75" />
          <span class="rg-action-text">Move Out of “{{ parent.name || 'Untitled group' }}”</span>
        </button>
        <div class="gm-sep"></div>
        <button type="button" class="gm-item rg-action rg-action--danger" @click="deleteGroup">
          <Trash2 :size="14" :stroke-width="1.75" />
          Delete Group{{ count ? ` and ${count} Rule${count === 1 ? '' : 's'}` : '' }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.rg-backdrop { position: fixed; inset: 0; z-index: 100000; }
.rg-popover {
  position: fixed; z-index: 100001; width: 236px; box-sizing: border-box;
  border-radius: 14px; padding: 10px 8px 6px;
  display: flex; flex-direction: column; gap: 10px;
  color: var(--fg-primary); font-size: 13px;
}
.rg-popover > .input { margin: 0 2px; width: calc(100% - 4px); }

.rg-swatches { display: flex; gap: 4px; justify-content: space-between; padding: 0 4px; }
.rg-swatch {
  width: 18px; height: 18px; border-radius: 50%; border: none;
  background: var(--g); cursor: default; padding: 0; box-sizing: border-box;
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.15);
  transition: transform 0.12s var(--ease), box-shadow 0.12s;
}
.rg-swatch:hover { transform: scale(1.12); }
.rg-swatch.active { box-shadow: 0 0 0 2px var(--bg-card), 0 0 0 3.5px var(--g); }
.rg-swatch:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--bg-card), 0 0 0 3.5px var(--accent); }

/* Menu-style actions, the same rows as .glass-menu items. */
.rg-actions { display: flex; flex-direction: column; border-top: 1px solid var(--border-subtle); padding-top: 5px; }
.rg-action {
  display: flex; align-items: center; gap: 8px;
  padding: 4px 10px; min-height: 24px; border-radius: 6px;
  width: 100%; text-align: left; background: transparent; border: none;
  font: inherit; font-size: 13px; color: var(--fg-primary); cursor: default; white-space: nowrap;
}
.rg-action svg { flex-shrink: 0; color: var(--fg-secondary); }
.rg-action-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.rg-action:hover { background: var(--accent); color: #fff; }
.rg-action:hover svg { color: #fff; }
.rg-action--danger, .rg-action--danger svg { color: var(--error); }
.rg-action--danger:hover { background: var(--error); color: #fff; }
.rg-actions .gm-sep { height: 1px; background: var(--border); margin: 4px 8px; }
</style>
