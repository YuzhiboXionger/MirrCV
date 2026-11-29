import { createProvider } from './provider'

/** 豆包走火山方舟（Ark）的 OpenAI 兼容接口，模型名通常是 ep- 开头的推理接入点 */
export const DOUBAO_DEFAULT_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3'

export function createDoubaoProvider({ baseUrl = DOUBAO_DEFAULT_BASE_URL, apiKey, model }) {
  return createProvider({ id: 'doubao', label: '豆包（方舟）', baseUrl, apiKey, model })
}
