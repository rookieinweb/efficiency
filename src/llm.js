import { config } from './config.js';

/** 调用 OpenAI 兼容的 chat/completions 接口 */
export async function chat(messages, { temperature = 0.2, json = false } = {}) {
  if (!config.apiKey || !config.baseUrl) {
    throw new Error('未配置 LLM_API_KEY / LLM_BASE_URL,请编辑 D:\\efficiency\\.env');
  }
  const body = { model: config.model, messages, temperature };
  if (json) body.response_format = { type: 'json_object' };
  for (let i = 0; i < 3; i++) {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const data = await res.json();
      return data.choices[0].message.content;
    }
    if (res.status >= 500 || res.status === 429) {
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      continue;
    }
    throw new Error(`LLM 调用失败 ${res.status}: ${await res.text()}`);
  }
  throw new Error('LLM 调用多次失败');
}
