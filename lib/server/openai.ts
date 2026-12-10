type OpenAIResponse<T> = T & { error?: { message?: string } }

export async function openAIRequest<T>(path: string, init: RequestInit = {}) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error('OpenAI is not configured for this environment.')

  const response = await fetch(`https://api.openai.com/v1/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...init.headers,
    },
  })

  if (!response.ok) {
    throw new Error(`OpenAI request failed (${response.status}).`)
  }

  return (await response.json()) as OpenAIResponse<T>
}

export async function generateJson<T>(system: string, user: string) {
  const result = await openAIRequest<{
    choices?: Array<{ message?: { content?: string | null } }>
  }>('chat/completions', {
    method: 'POST',
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  })

  const content = result.choices?.[0]?.message?.content
  if (!content) throw new Error('OpenAI returned an empty response.')
  return JSON.parse(content) as T
}
