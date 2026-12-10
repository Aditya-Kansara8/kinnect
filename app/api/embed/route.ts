import { apiError, allowRequest, isUuid, rateLimitResponse, stringList, stringValue } from '@/lib/server/api-safety'
import { openAIRequest } from '@/lib/server/openai'
import { getSupabaseServerClient } from '@/lib/server/supabase'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  if (!allowRequest(request, 'embed', 15)) return rateLimitResponse()

  try {
    const body = await request.json()
    const profileId = body?.profileId
    if (!isUuid(profileId)) return Response.json({ error: 'A valid profileId is required.' }, { status: 400 })

    const supabase = getSupabaseServerClient()
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, building, role, tech, interests, hobbies')
      .eq('id', profileId)
      .maybeSingle()

    if (profileError) throw profileError
    if (!profile) return Response.json({ error: 'Profile not found.' }, { status: 404 })

    const text = [
      `Building: ${stringValue(profile.building)}`,
      `Role: ${stringValue(profile.role)}`,
      `Tech: ${stringList(profile.tech).join(', ')}`,
      `Interests: ${stringList(profile.interests).join(', ')}`,
      `Hobbies: ${stringList(profile.hobbies).join(', ')}`,
    ].filter((line) => !line.endsWith(': ')).join('\n')

    if (!text.trim()) return Response.json({ error: 'Add some profile details before generating a match embedding.' }, { status: 400 })

    const result = await openAIRequest<{ data?: Array<{ embedding?: number[] }> }>('embeddings', {
      method: 'POST',
      body: JSON.stringify({ model: 'text-embedding-3-small', input: text }),
    })
    const embedding = result.data?.[0]?.embedding
    if (!embedding || embedding.length !== 1536) throw new Error('OpenAI returned an invalid profile embedding.')

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ embedding: JSON.stringify(embedding) })
      .eq('id', profileId)

    if (updateError) throw updateError
    return Response.json({ success: true, profileId })
  } catch (error) {
    return apiError(error, 'Could not generate the profile embedding. Check Supabase access and try again.')
  }
}
