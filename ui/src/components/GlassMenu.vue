<script setup>
// Glass pop-up menu anchored to an element. Usage:
//   <GlassMenu v-model:open="open" :anchor="btnRef" align="right"> …gm-item rows… </GlassMenu>
// Closes on outside click, Escape, or when a .gm-item is clicked (unless keep-open).
import { ref, watch, nextTick, onUnmounted } from 'vue'

const props = defineProps({
  open: Boolean,
  anchor: Object,                       // element (or component with $el)
  align: { type: String, default: 'left' }, // 'left' | 'right' | 'center'
  placement: { type: String, default: 'bottom' }, // 'bottom' | 'top'
  keepOpen: Boolean,
})
const emit = defineEmits(['update:open'])

const menuEl = ref(null)
const style = ref({})

const anchorEl = () => props.anchor?.$el ?? props.anchor

const position = () => {
  const a = anchorEl()
  const m = menuEl.value
  if (!a || !m) return
  const r = a.getBoundingClientRect()
  const mw = m.offsetWidth
  const mh = m.offsetHeight
  let left = props.align === 'right' ? r.right - mw
    : props.align === 'center' ? r.left + r.width / 2 - mw / 2
    : r.left
  left = Math.max(8, Math.min(left, window.innerWidth - mw - 8))
  let top = props.placement === 'top' ? r.top - mh - 6 : r.bottom + 6
  if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6)
  if (top < 8) top = 8
  style.value = { left: `${left}px`, top: `${top}px` }
}

const close = () => emit('update:open', false)

const onDocDown = (e) => {
  if (menuEl.value?.contains(e.target)) return
  if (anchorEl()?.contains(e.target)) return
  close()
}
const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }

const detach = () => {
  document.removeEventListener('mousedown', onDocDown, true)
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('resize', position)
}

watch(() => props.open, async (v) => {
  if (v) {
    style.value = { left: '-9999px', top: '-9999px' }
    await nextTick()
    position()
    document.addEventListener('mousedown', onDocDown, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', position)
  } else {
    detach()
  }
})
onUnmounted(detach)

const onClick = (e) => {
  if (!props.keepOpen && e.target.closest('.gm-item')) close()
}
</script>

<template>
  <Teleport to="body">
    <Transition name="gm">
      <div v-if="open" ref="menuEl" class="glass-menu glass-strong" :style="style" @click="onClick">
        <slot />
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.gm-enter-active { transition: opacity 0.14s var(--ease), transform 0.14s var(--ease); }
.gm-leave-active { transition: opacity 0.1s ease; }
.gm-enter-from { opacity: 0; transform: scale(0.97) translateY(-3px); }
.gm-leave-to { opacity: 0; }
</style>
