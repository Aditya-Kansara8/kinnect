import { apiError } from '@/lib/server/api-safety'
import { getSupabaseServerClient } from '@/lib/server/supabase'

export const runtime = 'nodejs'

export async function GET() {
  try {
    const supabase = getSupabaseServerClient()
    const [profilesResult, profileCountResult, matchCountResult] = await Promise.all([
      supabase.from('profiles').select('id, name, role, company').limit(40),
      supabase.from('profiles').select('id', { count: 'exact', head: true }),
      supabase.from('matches').select('id', { count: 'exact', head: true }),
    ])

    if (profilesResult.error) throw profilesResult.error
    if (profileCountResult.error) throw profileCountResult.error
    if (matchCountResult.error) throw matchCountResult.error
    return Response.json({ profiles: profilesResult.data ?? [], profileCount: profileCountResult.count ?? 0, matchCount: matchCountResult.count ?? 0 })
  } catch (error) {
    return apiError(error, 'Could not load live room data. Check Supabase access and try again.')
  }
}
