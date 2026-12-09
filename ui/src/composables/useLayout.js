import { ref, watch } from 'vue'

// Window-chrome layout state shared by the toolbar, sidebar and App shell.
const read = (key, fallback) => {
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : JSON.parse(v)
  } catch { return fallback }
}

export const sidebarVisible = ref(read('openproxy_sidebarVisible', true))
watch(sidebarVisible, (v) => {
  try { localStorage.setItem('openproxy_sidebarVisible', JSON.stringify(v)) } catch { /* ignore */ }
})

export const toggleSidebar = () => { sidebarVisible.value = !sidebarVisible.value }

export const isMac = () => window.electronAPI?.platform === 'darwin'
