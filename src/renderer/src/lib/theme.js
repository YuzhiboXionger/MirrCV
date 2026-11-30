const STORAGE_KEY = 'mirrcv.theme'
const THEMES = ['system', 'light', 'dark']

const media = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null

let current = 'system'
let watching = false

function resolve(theme) {
  if (theme === 'light' || theme === 'dark') return theme
  return media?.matches ? 'dark' : 'light'
}

function watchSystem() {
  if (watching || !media) return
  media.addEventListener('change', () => {
    if (current === 'system') document.documentElement.dataset.theme = resolve('system')
  })
  watching = true
}

/** 立即应用主题；只有 'system' 才跟随系统深浅色变化 */
export function applyTheme(theme) {
  current = THEMES.includes(theme) ? theme : 'system'
  document.documentElement.dataset.theme = resolve(current)
  watchSystem()
  try {
    localStorage.setItem(STORAGE_KEY, current)
  } catch {
    // 本地缓存失败不影响主题生效
  }
  return current
}

/** 首屏渲染前先用上次缓存的主题，避免异步读取数据库造成的闪白 */
export function initTheme() {
  let cached = 'system'
  try {
    cached = localStorage.getItem(STORAGE_KEY) || 'system'
  } catch {
    // 忽略
  }
  applyTheme(cached)
}
