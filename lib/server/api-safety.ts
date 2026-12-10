const windows = new Map<string, { count: number; resetAt: number }>()

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function stringValue(value: unknown, maxLength = 500) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

export function stringList(value: unknown, maxItems = 30) {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 80)).filter(Boolean).slice(0, maxItems)
  }
  if (typeof value === 'string') {
    return value.split(/[,\n]/).map((item) => item.trim().slice(0, 80)).filter(Boolean).slice(0, maxItems)
  }
  return []
}

export function allowRequest(request: Request, bucket: string, limit: number, windowMs = 60_000) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const address = forwarded || request.headers.get('x-real-ip') || 'unknown'
  const key = `${bucket}:${address}`
  const now = Date.now()
  const current = windows.get(key)
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (current.count >= limit) return false
  current.count += 1
  return true
}

export function rateLimitResponse() {
  return Response.json({ error: 'Too many requests. Please try again shortly.' }, { status: 429 })
}

export function apiError(error: unknown, fallback = 'The request could not be completed.') {
  if (error instanceof Error && error.message.includes('not configured')) {
    return Response.json({ error: error.message }, { status: 503 })
  }
  return Response.json({ error: fallback }, { status: 500 })
}
