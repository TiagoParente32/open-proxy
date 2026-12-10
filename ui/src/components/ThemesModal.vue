<script setup>
import { Palette } from '@lucide/vue'
import DialogShell from './DialogShell.vue'
import ThemeGrid from './ThemeGrid.vue'

const emit = defineEmits(['close'])
</script>

<template>
  <DialogShell title="Themes" subtitle="Pick one to see it applied to the whole app"
               :icon="Palette" width="560px" @close="emit('close')">
    <ThemeGrid />
    <template #footer>
      <span class="spacer" />
      <button class="btn btn-primary" @click="emit('close')">Done</button>
    </template>
  </DialogShell>
</template>
