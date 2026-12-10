import { apiError, isUuid } from '@/lib/server/api-safety'
import { getSupabaseServerClient } from '@/lib/server/supabase'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  try {
    const profileId = new URL(request.url).searchParams.get('profileId')
    if (!isUuid(profileId)) return Response.json({ error: 'A valid profileId is required.' }, { status: 400 })

    const supabase = getSupabaseServerClient()
    const { data: memos, error } = await supabase
      .from('memos')
      .select('id, profile_id, matched_profile_id, transcript, summary, linkedin_note, created_at')
      .eq('profile_id', profileId)
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) throw error
    const ids = [...new Set((memos ?? []).map((memo) => memo.matched_profile_id).filter(Boolean))]
    const { data: people, error: peopleError } = ids.length
      ? await supabase.from('profiles').select('id, name, role, company').in('id', ids)
      : { data: [], error: null }

    if (peopleError) throw peopleError
    const peopleById = new Map((people ?? []).map((person) => [person.id, person]))
    return Response.json({ memos: (memos ?? []).map((memo) => ({ ...memo, person: peopleById.get(memo.matched_profile_id) ?? null })) })
  } catch (error) {
    return apiError(error, 'Could not load your saved memos. Check Supabase access and try again.')
  }
}
