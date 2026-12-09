<script setup>
// Shared Liquid Glass dialog sheet.
//
//   <DialogShell :open="show" title="Map Local" subtitle="…" :icon="FileSymlink"
//                width="960px" height="640px" @close="show = false">
//     <template #header-actions> …buttons… </template>
//     …body…                        (use `flush` for edge-to-edge layouts)
//     <template #footer> …buttons… </template>
//   </DialogShell>
//
// Closes on backdrop click (unless `persistent`) via the `close` event.
// Escape is handled centrally in App.vue, so it is not bound here.
import { ref } from 'vue'
import { X } from '@lucide/vue'

defineProps({
  open: { type: Boolean, default: true },
  title: String,
  subtitle: String,
  icon: [Object, Function],            // a Lucide component
  iconTone: { type: String, default: '' }, // '' | 'warning' | 'danger' | 'success'
  width: { type: String, default: '560px' },
  height: String,
  centered: Boolean,                    // centred alert-style header
  flush: Boolean,                       // body without padding
  persistent: Boolean,                  // ignore backdrop clicks
  closable: { type: Boolean, default: true },
  zIndex: [Number, String],
  dialogStyle: Object,                  // extra inline style (e.g. resizable dialogs)
  dialogClass: [String, Array, Object],
})
const emit = defineEmits(['close'])

// Exposed so resizable dialogs can hand the sheet to useEdgeResize()
const dlgEl = ref(null)
defineExpose({ el: dlgEl })
</script>

<template>
  <Teleport to="body">
    <Transition name="dlg" appear>
      <div v-if="open" class="dlg-overlay" :style="zIndex ? { zIndex } : null"
           @mousedown.self="!persistent && emit('close')">
        <div ref="dlgEl" class="dlg" :class="dialogClass"
             :style="[{ width, height: height || undefined }, dialogStyle]"
             role="dialog" aria-modal="true" :aria-label="title">
          <slot name="chrome" />

          <header v-if="title || $slots.header" class="dlg-header" :class="{ center: centered }">
            <slot name="header">
              <span v-if="icon" class="dlg-icon" :class="[iconTone, { lg: centered }]">
                <component :is="icon" :size="centered ? 26 : 18" :stroke-width="2" />
              </span>
              <div class="dlg-titles">
                <h2 class="dlg-title">{{ title }}</h2>
                <p v-if="subtitle || $slots.subtitle" class="dlg-subtitle"><slot name="subtitle">{{ subtitle }}</slot></p>
              </div>
            </slot>
            <div v-if="$slots['header-actions']" class="dlg-header-actions"><slot name="header-actions" /></div>
            <button v-if="closable" class="dlg-close" @click="emit('close')" title="Close (Esc)">
              <X :size="13" :stroke-width="2.5" />
            </button>
          </header>

          <div class="dlg-body" :class="{ flush }">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="dlg-footer">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
