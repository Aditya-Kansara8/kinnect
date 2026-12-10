import { apiError, allowRequest, rateLimitResponse, stringList, stringValue } from '@/lib/server/api-safety'
import { openAIRequest } from '@/lib/server/openai'
import { getSupabaseServerClient } from '@/lib/server/supabase'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  if (!allowRequest(request, 'embed-all', 1, 60_000)) return rateLimitResponse()

  try {
    const supabase = getSupabaseServerClient()
    let processed = 0
    const batchSize = 32
    const maxPerRequest = 512

    while (processed < maxPerRequest) {
      const { data: profiles, error } = await supabase
        .from('profiles')
        .select('id, building, role, tech, interests, hobbies')
        .is('embedding', null)
        .limit(batchSize)

      if (error) throw error
      if (!profiles?.length) return Response.json({ processed, remaining: false })

      const texts = profiles.map((profile) => [
        `Building: ${stringValue(profile.building)}`,
        `Role: ${stringValue(profile.role)}`,
        `Tech: ${stringList(profile.tech).join(', ')}`,
        `Interests: ${stringList(profile.interests).join(', ')}`,
        `Hobbies: ${stringList(profile.hobbies).join(', ')}`,
      ].filter((line) => !line.endsWith(': ')).join('\n'))

      const result = await openAIRequest<{ data?: Array<{ index: number; embedding?: number[] }> }>('embeddings', {
        method: 'POST',
        body: JSON.stringify({ model: 'text-embedding-3-small', input: texts }),
      })
      const embeddings = result.data ?? []
      if (embeddings.length !== profiles.length || embeddings.some((item) => item.embedding?.length !== 1536)) {
        throw new Error('OpenAI returned invalid profile embeddings.')
      }

      for (const item of embeddings) {
        const profile = profiles[item.index]
        if (!profile || !item.embedding) continue
        const { error: updateError } = await supabase
          .from('profiles')
          .update({ embedding: JSON.stringify(item.embedding) })
          .eq('id', profile.id)
        if (updateError) throw updateError
      }
      processed += profiles.length
    }

    const { count, error: remainingError } = await supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .is('embedding', null)
    if (remainingError) throw remainingError
    return Response.json({ processed, remaining: (count ?? 0) > 0 })
  } catch (error) {
    return apiError(error, 'Could not embed seeded profiles. Check Supabase access and try again.')
  }
}
