/**
 * CSP 统一在此定义，两处使用：
 * 1. 主进程通过 onHeadersReceived 注入响应头 —— Electron 的「Insecure Content-Security-Policy」
 *    告警只检查响应头，不检查 meta，因此开发期必须走响应头才不会告警；
 * 2. 渲染层 index.html 的 meta —— 生产环境走 file:// 加载，响应头不一定生效，meta 兜底。
 */
export const PROD_CSP =
  "default-src 'self'; script-src 'self' blob:; worker-src 'self' blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"

// 开发期放开 Vite HMR（WebSocket）与 react-refresh 的内联脚本，其余与生产一致
export const DEV_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline' blob:; worker-src 'self' blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://localhost:* ws://127.0.0.1:*; object-src 'none'; base-uri 'none'"
