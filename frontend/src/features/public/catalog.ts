// Reference catalog for public discovery. The production model list requires a customer API key.
export const models = [
  { id: 'deepseek-flash', name: 'DeepSeek Flash', provider: 'DeepSeek', context: '128K', input: 0.20, output: 0.80, description: 'Fast reasoning with a low cost per request.' },
  { id: 'claude-opus', name: 'Claude Opus', provider: 'Anthropic', context: '200K', input: 5, output: 25, description: 'Long-form analysis and complex coding tasks.' },
  { id: 'gpt-luna', name: 'GPT Luna', provider: 'OpenAI', context: '256K', input: 2.50, output: 10, description: 'A versatile model for text and tool calling.' },
  { id: 'mistral-small', name: 'Mistral Small', provider: 'Mistral', context: '128K', input: 0.10, output: 0.30, description: 'Efficient generation for everyday tasks.' },
  { id: 'gemini-pro', name: 'Gemini Pro', provider: 'Google', context: '1M', input: 1.25, output: 5, description: 'Long-context multimodal reasoning.' },
  { id: 'llama-70b', name: 'Llama 70B', provider: 'Meta', context: '128K', input: 0.38, output: 0.38, description: 'Open weights with flexible inference.' },
] as const

export type CatalogModel = typeof models[number]
export const usd = (value: number) => '$' + value.toFixed(2)
