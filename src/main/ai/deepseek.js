import { createProvider } from './provider'

export const DEEPSEEK_DEFAULT_BASE_URL = 'https://api.deepseek.com/v1'

export function createDeepSeekProvider({ baseUrl = DEEPSEEK_DEFAULT_BASE_URL, apiKey, model }) {
  return createProvider({ id: 'deepseek', label: 'DeepSeek', baseUrl, apiKey, model })
}
