'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import useSWR from 'swr'
import { ArrowDownLeft, ArrowRight, AudioLines, Check, CheckCheck, ChevronRight, CircleHelp, Copy, Mic, Moon, Network, Plus, Search, Sparkles, Sun, Users, X } from 'lucide-react'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

type RawProfile = {
  id: string
  name?: string | null
  role?: string | null
  company?: string | null
  building?: string | null
  tech?: unknown
  interests?: unknown
  hobbies?: unknown
  match_score?: number | string | null
  similarity?: number | string | null
  score?: number | string | null
}

type Person = {
  id: string
  name: string
  role: string
  company: string
  score: number
  reason: string
  icebreaker: string
  tags: string[]
  hobbies: string[]
  color: string
}

type SavedMemo = {
  id: string
  transcript: string
  summary: string
  linkedin_note: string
  created_at?: string
  matched_profile_id: string
  person: { id: string; name: string | null; role: string | null; company: string | null } | null
}

type MemoResult = {
  transcript: string
  summary: string
  linkedin_note: string
  person: { id: string; name: string | null; role: string | null; company: string | null }
}

const PROFILE_STORAGE_KEY = 'kinnect_profile_id'
const colors = ['from-emerald-400 to-teal-500', 'from-sky-400 to-cyan-500', 'from-violet-400 to-indigo-500', 'from-amber-400 to-orange-500', 'from-pink-400 to-rose-500']
const interestOptions = ['AI', 'Developer tools', 'Startups', 'Open source', 'Design']
const hobbyOptions = ['Climbing', 'Cooking', 'Trail running', 'Ceramics', 'Music']

function asList(value: unknown) {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string')
  if (typeof value === 'string') return value.split(/[,\n]/).map((item) => item.trim()).filter(Boolean)
  return []
}

function scoreFrom(profile: RawProfile) {
  const value = Number(profile.match_score ?? profile.similarity ?? profile.score ?? 0)
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value > 0 && value <= 1 ? value * 100 : value)))
}

function personFrom(profile: RawProfile, index: number, reason = '', icebreaker = ''): Person {
  return {
    id: profile.id,
    name: profile.name || 'Kinnect member',
    role: profile.role || 'Builder',
    company: profile.company || 'Independent',
    score: scoreFrom(profile),
    reason,
    icebreaker,
    tags: asList(profile.tech).slice(0, 5),
    hobbies: asList(profile.hobbies),
    color: colors[index % colors.length],
  }
}

function Brand({ small = false }: { small?: boolean }) {
  return <Link href="/" className={`brand-gradient font-bold tracking-tight ${small ? 'text-xl' : 'text-2xl'}`}>kinnect<span className="text-emerald-400">.</span></Link>
}

function Avatar({ person, size = 'md' }: { person: Pick<Person, 'name' | 'color'>; size?: 'sm' | 'md' | 'lg' }) {
  return <div className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${person.color} font-semibold text-white shadow-lg ${size === 'sm' ? 'size-10 text-xs' : size === 'lg' ? 'size-16 text-lg' : 'size-12 text-sm'}`} aria-hidden="true">{person.name.split(' ').map((part) => part[0]).join('').slice(0, 2)}</div>
}

function Tag({ label }: { label: string }) {
  return <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-300">{label}</span>
}

function Score({ value }: { value: number }) {
  return <div className="score-ring" style={{ '--score': `${value * 3.6}deg` } as React.CSSProperties}><span>{value}<small>%</small></span></div>
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Request failed.')
  return result as T
}

async function loadMatches([, profileId]: [string, string]): Promise<Person[]> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase.rpc('match_profiles', { me: profileId, n: 3 })
  if (error) throw new Error(error.message)

  const candidates = (Array.isArray(data) ? data : []) as RawProfile[]
  return Promise.all(candidates.slice(0, 3).map(async (candidate, index) => {
    const response = await fetch('/api/reason', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId, matchedProfileId: candidate.id }),
    })
    const explanation = await response.json()
    if (!response.ok) throw new Error(explanation.error || 'Could not prepare a match.')
    return personFrom(candidate, index, explanation.reason || '', explanation.icebreaker || '')
  }))
}

export default function KinnectApp() {
  const pathname = usePathname()
  const router = useRouter()
  const [dark, setDark] = useState(true)
  const [profileId, setProfileId] = useState('')
  const [joinError, setJoinError] = useState('')
  const [pageError, setPageError] = useState('')
  const [loadingJoin, setLoadingJoin] = useState(false)
  const [stack, setStack] = useState(['Python', 'Next.js'])
  const [interests, setInterests] = useState(['AI', 'Developer tools'])
  const [hobbies, setHobbies] = useState<string[]>([])
  const [newTag, setNewTag] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [company, setCompany] = useState('')
  const [linkedinUrl, setLinkedinUrl] = useState('')
  const [building, setBuilding] = useState('')
  const [query, setQuery] = useState('')
  const [met, setMet] = useState<string[]>([])
  const [memoPerson, setMemoPerson] = useState<Person | null>(null)
  const [memoState, setMemoState] = useState<'record' | 'loading' | 'results'>('record')
  const [memoText, setMemoText] = useState('')
  const [recording, setRecording] = useState(false)
  const [audioReady, setAudioReady] = useState(false)
  const [typedMemo, setTypedMemo] = useState(false)
  const [memoError, setMemoError] = useState('')
  const [memoResult, setMemoResult] = useState<MemoResult | null>(null)
  const [copied, setCopied] = useState(false)
  const mediaRecorder = useRef<MediaRecorder | null>(null)
  const recordingStream = useRef<MediaStream | null>(null)
  const audioChunks = useRef<Blob[]>([])
  const audioBlob = useRef<Blob | null>(null)
  const typedNoteRef = useRef<HTMLTextAreaElement>(null)
  const recordingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingProfileId = useRef('')

  useEffect(() => {
    const storedId = window.localStorage.getItem(PROFILE_STORAGE_KEY)
    if (storedId) setProfileId(storedId)
  }, [])

  useEffect(() => () => {
    if (recordingTimer.current) clearTimeout(recordingTimer.current)
    if (mediaRecorder.current?.state === 'recording') mediaRecorder.current.stop()
    recordingStream.current?.getTracks().forEach((track) => track.stop())
  }, [])

  const matchesKey = pathname === '/me' && profileId ? ['kinnect-matches', profileId] as [string, string] : null
  const { data: matches = [], error: matchesError, isLoading: matchesLoading } = useSWR<Person[]>(matchesKey, loadMatches, {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
  })

  const memosKey = pathname === '/people' && profileId ? `/api/memos?profileId=${encodeURIComponent(profileId)}` : null
  const { data: memoResponse, error: memosError, isLoading: memosLoading } = useSWR<{ memos: SavedMemo[] }>(memosKey, fetchJson, {
    revalidateOnFocus: false,
  })

  const { data: roomData, mutate: refreshRoom } = useSWR<{ profiles: RawProfile[]; profileCount: number; matchCount: number }>(pathname === '/room' ? '/api/room' : null, fetchJson, {
    revalidateOnFocus: false,
  })

  useEffect(() => {
    if (pathname !== '/room') return
    let channel: ReturnType<ReturnType<typeof getSupabaseBrowserClient>['channel']> | undefined
    try {
      const supabase = getSupabaseBrowserClient()
      channel = supabase.channel('kinnect-room-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => { void refreshRoom() })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, () => { void refreshRoom() })
        .subscribe()
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'Supabase is not configured.')
    }
    return () => { if (channel) void getSupabaseBrowserClient().removeChannel(channel) }
  }, [pathname, refreshRoom])

  const people = matches
  const memos = useMemo(() => (memoResponse?.memos ?? []).filter((memo) => (memo.person?.name || '').toLowerCase().includes(query.toLowerCase())), [memoResponse, query])
  const isRoom = pathname === '/room'

  const copyNote = async (note: string) => {
    try { await navigator.clipboard.writeText(note) } catch { setPageError('Clipboard access is unavailable in this browser.') }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  const addTag = () => {
    const tag = newTag.trim()
    if (!tag || stack.some((item) => item.toLowerCase() === tag.toLowerCase())) return
    setStack((current) => [...current, tag].slice(0, 20))
    setNewTag('')
  }

  const handleTagKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) return
    if (event.key === 'Enter') {
      event.preventDefault()
      addTag()
    }
  }

  const submitJoin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setJoinError('')
    setLoadingJoin(true)
    try {
      let newProfileId = pendingProfileId.current
      if (!newProfileId) {
        const supabase = getSupabaseBrowserClient()
        const { data, error } = await supabase.from('profiles').insert({
          name: name.trim(),
          role: role.trim() || null,
          company: company.trim() || null,
          linkedin_url: linkedinUrl.trim() || null,
          building: building.trim(),
          tech: stack,
          interests,
          hobbies,
        }).select('id').single()

        if (error) throw new Error(error.message)
        newProfileId = data.id
        pendingProfileId.current = newProfileId
      }

      const response = await fetch('/api/embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId: newProfileId }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not create your profile embedding.')

      window.localStorage.setItem(PROFILE_STORAGE_KEY, newProfileId)
      setProfileId(newProfileId)
      router.push('/me')
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : 'Could not save your profile. Please try again.')
    } finally {
      setLoadingJoin(false)
    }
  }

  const toggleMet = (id: string) => setMet((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])

  const openMemo = (person: Person) => {
    setMemoPerson(person)
    setMemoState('record')
    setMemoText('')
    setMemoError('')
    setMemoResult(null)
    setAudioReady(false)
    setTypedMemo(false)
    audioBlob.current = null
  }

  const startRecording = async () => {
    setMemoError('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMemoError('Audio recording is not supported by this browser. You can type a note instead.')
      return
    }
    if (recording || mediaRecorder.current) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      recordingStream.current = stream
      audioChunks.current = []
      const recorder = new MediaRecorder(stream)
      mediaRecorder.current = recorder
      recorder.ondataavailable = (event) => { if (event.data.size) audioChunks.current.push(event.data) }
      recorder.onstop = () => {
        if (recordingTimer.current) clearTimeout(recordingTimer.current)
        recordingTimer.current = null
        const blob = new Blob(audioChunks.current, { type: recorder.mimeType || 'audio/webm' })
        audioBlob.current = blob
        setAudioReady(blob.size > 0)
        setRecording(false)
        stream.getTracks().forEach((track) => track.stop())
        mediaRecorder.current = null
        recordingStream.current = null
      }
      recorder.start()
      setRecording(true)
      recordingTimer.current = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop()
      }, 120_000)
    } catch {
      setMemoError('Microphone access was not granted. You can type a note instead.')
    }
  }

  const stopRecording = () => {
    if (recordingTimer.current) clearTimeout(recordingTimer.current)
    recordingTimer.current = null
    if (mediaRecorder.current?.state === 'recording') mediaRecorder.current.stop()
  }

  const saveMemo = async (text?: string) => {
    if (!memoPerson || !profileId) {
      setMemoError('Join the event before saving a conversation memo.')
      return
    }
    if (recording) {
      setMemoError('Stop the recording before saving it.')
      return
    }
    const audio = audioBlob.current
    const noteText = text?.trim() || ''
    if (!audio && !noteText) {
      setMemoError('Record or type a short conversation memo first.')
      return
    }

    setMemoState('loading')
    setMemoError('')
    try {
      const form = new FormData()
      form.set('profileId', profileId)
      form.set('matchedProfileId', memoPerson.id)
      if (audio) {
        const extension = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm'
        form.set('audio', audio, `kinnect-memo.${extension}`)
      }
      else form.set('text', noteText)
      const response = await fetch('/api/memo', { method: 'POST', body: form })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not save your memo.')
      setMemoResult(result.memo)
      setMemoState('results')
    } catch (error) {
      setMemoError(error instanceof Error ? error.message : 'Could not save your memo.')
      setMemoState('record')
    }
  }

  const navItems = [
    { href: '/me', label: 'Matches', icon: Sparkles },
    { href: '/people', label: 'People', icon: Users },
    { href: '/join', label: 'Profile', icon: Network },
  ]

  if (isRoom) {
    const roomProfiles = roomData?.profiles ?? []
    return <main className="room-view">
      <header className="room-top"><Brand /><div className="room-counter"><strong>{roomData?.profileCount ?? 0}</strong> people joined <span>·</span> <strong>{roomData?.matchCount ?? 0}</strong> matches</div></header>
      <div className="room-network">
        {roomProfiles.slice(0, 12).map((person, index) => <div key={person.id} className={`network-person node-${index + 1}`}><div className={`network-dot bg-gradient-to-br ${colors[index % colors.length]}`} /><span>{(person.name || 'Builder').split(' ')[0]}</span></div>)}
        <svg className="network-lines" viewBox="0 0 1000 680" aria-hidden="true"><defs><linearGradient id="line" x1="0" x2="1"><stop stopColor="#10b981" stopOpacity=".35"/><stop offset="1" stopColor="#8b5cf6" stopOpacity=".25"/></linearGradient></defs><path d="M160 170L330 110L485 230L670 120L840 250M160 170L260 390L485 230L550 470L840 250M330 110L260 390L420 570L550 470L760 550L840 250M485 230L700 360L760 550" stroke="url(#line)" strokeWidth="1.5" fill="none" /></svg>
        {!roomProfiles.length && <p className="room-empty">Waiting for profiles to join the room…</p>}
      </div>
      <div className="room-qr"><div className="qr-grid" aria-label="Decorative QR code"/><span>Scan to join the room</span></div><span className="room-live"><i/> Live at the meetup</span>
      {pageError && <p className="room-error" role="status">{pageError}</p>}
    </main>
  }

  return <div className={`app-shell ${dark ? 'theme-dark' : 'theme-light'}`}>
    <header className="topbar"><div className="topbar-inner"><Brand small /><nav className="desktop-nav">{navItems.map(({ href, label }) => <Link key={href} href={href} className={pathname === href ? 'nav-active' : ''}>{label}</Link>)}<Link href="/room">Room view <ArrowDownLeft size={14}/></Link></nav><button className="theme-toggle" onClick={() => setDark(!dark)} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>{dark ? <Sun size={17}/> : <Moon size={17}/>}</button></div></header>
    <main className={`main-content ${pathname === '/' ? 'landing-main' : ''}`}>
      {pathname === '/' && <section className="hero"><div className="hero-copy"><div className="eyebrow"><span className="pulse-dot"/> A better kind of networking</div><h1>Meet the right people.<br/><span className="brand-gradient">Remember every conversation.</span></h1><p className="hero-description">Turn a room full of strangers into your next collaborators, co-founders, and friends.</p><div className="hero-actions"><Link href="/join" className="primary-button">Join the event <ArrowRight size={17}/></Link><p><Users size={15}/> Made for people who build things</p></div><div className="hero-proof"><div className="mini-avatars">{['MK', 'TW', 'PK', 'JR'].map((initials, index) => <div key={initials} className={`flex size-10 items-center justify-center rounded-full border-2 border-background bg-gradient-to-br ${colors[index]} text-xs font-semibold text-white`}>{initials}</div>)}</div><span><b>Thoughtful connections</b> start with a good introduction</span></div></div><div className="hero-visual"><div className="visual-orbit orbit-a"/><div className="visual-orbit orbit-b"/><svg className="hero-lines" viewBox="0 0 440 440" aria-hidden="true"><path d="M90 110L210 70L320 145L115 245L300 315L210 70M320 145L355 250L115 245L210 365L300 315M90 110L210 365"/></svg>{[{ x: '17%', y: '24%', c: colors[0], n: 'MK' }, { x: '46%', y: '14%', c: colors[2], n: 'TW' }, { x: '72%', y: '33%', c: colors[1], n: 'PK' }, { x: '22%', y: '55%', c: colors[4], n: 'JR' }, { x: '68%', y: '72%', c: colors[3], n: 'AL' }, { x: '47%', y: '83%', c: colors[0], n: 'SO' }].map((node) => <div key={node.n} className={`hero-node bg-gradient-to-br ${node.c}`} style={{ left: node.x, top: node.y }}>{node.n}</div>)}<div className="qr-card"><div className="qr-grid"/><div><b>Scan to join</b><span>Meet your people tonight</span></div><ChevronRight size={17}/></div></div><div className="hero-bottom"><span>LESS AWKWARD SMALL TALK</span><span className="bottom-line"/><span>MORE MEANINGFUL CONNECTIONS</span></div></section>}

      {pathname === '/join' && <section className="page-section join-section"><Link className="back-link" href="/"><ArrowDownLeft size={15}/> Back to home</Link><div className="page-heading"><div className="eyebrow">YOUR INTRODUCTION, ON YOUR TERMS</div><h1>Let’s get you in the room.</h1><p>A few details help us find the people you’ll actually want to meet.</p></div><div className="luma-note"><Sparkles size={18}/><div><b>Signed up on Luma?</b><span>Your details are already filled in.</span></div><button type="button" aria-label="Dismiss banner" onClick={(event) => event.currentTarget.parentElement?.remove()}><X size={16}/></button></div><form className="profile-form" onSubmit={submitJoin}><div className="form-grid"><label>Your name<input required maxLength={100} placeholder="e.g. Jamie Rivera" value={name} onChange={(event) => setName(event.target.value)}/></label><label>Your role<input maxLength={100} placeholder="e.g. Product designer" value={role} onChange={(event) => setRole(event.target.value)}/></label><label>Company<input maxLength={120} placeholder="e.g. Independent" value={company} onChange={(event) => setCompany(event.target.value)}/></label><label>LinkedIn URL<input type="url" maxLength={300} placeholder="https://linkedin.com/in/you" value={linkedinUrl} onChange={(event) => setLinkedinUrl(event.target.value)}/></label></div><label>What are you building?<textarea rows={3} maxLength={1000} placeholder="A sentence or two about what’s on your mind..." value={building} onChange={(event) => setBuilding(event.target.value)}/></label><div className="chip-field"><label>Tech stack <span>What do you work with?</span></label><div className="chip-list">{stack.map((tag) => <button type="button" key={tag} className="input-chip" onClick={() => setStack((current) => current.filter((item) => item !== tag))}>{tag}<X size={12}/></button>)}<input value={newTag} onChange={(event) => setNewTag(event.target.value)} onKeyDown={handleTagKeyDown} placeholder="Add a tool..."/><button type="button" className="chip-add" onClick={addTag} aria-label="Add tech"><Plus size={15}/></button></div></div><div className="chip-field"><label>Interests <span>Things you’d love to talk about</span></label><div className="suggested-tags">{interestOptions.map((item) => <button type="button" key={item} className={`suggestion-chip ${interests.includes(item) ? 'selected' : ''}`} onClick={() => setInterests((current) => current.includes(item) ? current.filter((tag) => tag !== item) : [...current, item])}>{interests.includes(item) && <Check size={13}/>} {item}</button>)}</div></div><div className="chip-field"><label>Outside of work <span>Hobbies make the best icebreakers</span></label><div className="suggested-tags">{hobbyOptions.map((item) => <button type="button" key={item} className={`suggestion-chip hobby ${hobbies.includes(item) ? 'selected' : ''}`} onClick={() => setHobbies((current) => current.includes(item) ? current.filter((hobby) => hobby !== item) : [...current, item])}>{hobbies.includes(item) && <Check size={13}/>} {item}</button>)}</div></div>{joinError && <p className="form-error" role="alert">{joinError}</p>}<button className="primary-button form-submit" type="submit" disabled={loadingJoin}>{loadingJoin ? <><span className="loader-dots"><i/><i/><i/></span> Saving your profile...</> : <>Find my people <ArrowRight size={17}/></>}</button><p className="privacy-note"><CircleHelp size={14}/> Your details help create thoughtful event matches.</p></form></section>}

      {pathname === '/me' && <section className="page-section matches-section"><div className="page-heading heading-row"><div><div className="eyebrow">YOUR PEOPLE ARE OUT THERE</div><h1>Your top matches tonight<span className="heading-period">.</span></h1><p>Thoughtful connections, not just more business cards.</p></div><div className="match-count"><Sparkles size={15}/><b>{matches.length}</b><span>good fits nearby</span></div></div>{!profileId ? <div className="empty-state"><Users size={24}/><b>Start with your introduction</b><span>Your profile ID is stored on this device after you join.</span><Link href="/join">Create your profile <ArrowRight size={14}/></Link></div> : matchesLoading ? <div className="empty-state" aria-live="polite"><span className="loader-dots"><i/><i/><i/></span><b>Finding thoughtful matches</b></div> : matchesError ? <div className="empty-state" role="alert"><b>Matches couldn’t load</b><span>{matchesError.message}</span></div> : matches.length ? <div className="match-list">{matches.slice(0, 3).map((person, index) => <article className="match-card" key={person.id} style={{ animationDelay: `${index * 90}ms` }}><div className="match-card-top"><div className="person-summary"><Avatar person={person}/><div><h2>{person.name}</h2><p>{person.role} <span>at</span> {person.company}</p></div></div><Score value={person.score}/></div><div className="why-meet"><span className="why-icon"><Network size={15}/></span><div><small>WHY YOU SHOULD MEET</small><p>{person.reason}</p></div></div><div className="match-tags">{person.tags.map((tag) => <Tag key={tag} label={tag}/>)}</div><div className="icebreaker"><Sparkles size={15}/><span>{person.icebreaker || (person.hobbies.length ? `Ask about ${person.hobbies[0].toLowerCase()}` : 'Start with what you are both building')}</span></div><div className="match-actions"><button type="button" className={`met-button ${met.includes(person.id) ? 'is-met' : ''}`} onClick={() => toggleMet(person.id)}>{met.includes(person.id) ? <><Check size={16}/> You met</> : 'I met them'}</button><button type="button" className="record-button" onClick={() => openMemo(person)}><Mic size={16}/> Record memo</button></div></article>)}</div> : <div className="empty-state"><Users size={24}/><b>No matches yet</b><span>Once more profiles have embeddings, your best matches will appear here.</span></div>}</section>}

      {pathname === '/people' && <section className="page-section people-section"><div className="page-heading"><div className="eyebrow">THE START OF SOMETHING</div><h1>People I met<span className="heading-period">.</span></h1><p>A little memory goes a long way.</p></div><div className="search-box"><Search size={18}/><input aria-label="Search people by name" placeholder="Search people by name..." value={query} onChange={(event) => setQuery(event.target.value)}/>{query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={15}/></button>}</div>{!profileId ? <div className="empty-state"><Users size={24}/><b>Join before saving conversations</b><Link href="/join">Create your profile <ArrowRight size={14}/></Link></div> : memosLoading ? <div className="empty-state" aria-live="polite"><b>Loading remembered conversations…</b></div> : memosError ? <div className="empty-state" role="alert"><b>Your people couldn’t load</b><span>{memosError.message}</span></div> : <div className="people-list">{memos.length ? memos.map((memo, index) => <article className="people-row" key={memo.id}><Avatar person={{ name: memo.person?.name || 'Kinnect member', color: colors[index % colors.length] }}/><div className="people-info"><h2>{memo.person?.name || 'Unknown attendee'}</h2><p>{memo.person?.role || 'Builder'} at {memo.person?.company || 'Independent'}</p><span>{memo.summary}</span></div><button type="button" className="copy-linkedin" onClick={() => copyNote(memo.linkedin_note)}><Copy size={15}/><span>Copy LinkedIn note</span></button></article>) : <div className="empty-state"><Users size={24}/><b>No conversations saved yet</b><span>Record a quick memo after meeting one of your matches.</span><Link href="/me">Browse your matches <ArrowRight size={14}/></Link></div>}</div>}<div className="met-progress"><div><span>Connections remembered</span><b>{memos.length} saved</b></div><div className="progress-track"><span style={{ width: `${Math.min(memos.length / 12 * 100, 100)}%` }}/></div></div></section>}

      {pathname !== '/' && pathname !== '/join' && pathname !== '/me' && pathname !== '/people' && <section className="page-section"><div className="page-heading"><h1>Welcome to Kinnect.</h1><p>Choose a page below to continue.</p></div><Link href="/me" className="primary-button">See your matches <ArrowRight size={16}/></Link></section>}
    </main>
    <nav className="bottom-nav" aria-label="Main navigation">{navItems.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={pathname === href || (href === '/me' && pathname === '/') ? 'bottom-active' : ''}><Icon size={19}/><span>{label}</span></Link>)}</nav>
    {memoPerson && <div className="modal-backdrop" onClick={() => { stopRecording(); setMemoPerson(null) }}><section className="memo-dialog" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="memo-title"><button type="button" className="modal-close" onClick={() => { stopRecording(); setMemoPerson(null) }} aria-label="Close memo"><X size={18}/></button>{memoState === 'results' && memoResult ? <><div className="memo-success"><span><CheckCheck size={20}/></span><div><small>CONVERSATION SAVED</small><h2 id="memo-title">Nice one. You’ll remember this.</h2></div></div><div className="result-card"><small>TRANSCRIPT</small><p>“{memoResult.transcript}”</p></div><div className="result-card"><small>THE SHORT VERSION</small><p>{memoResult.summary}</p></div><div className="result-card linkedin-card"><div className="result-title"><small>READY WHEN YOU ARE</small><span>{memoResult.linkedin_note.length}/300</span></div><p>{memoResult.linkedin_note}</p><button type="button" className="copy-note" onClick={() => copyNote(memoResult.linkedin_note)}>{copied ? <><Check size={15}/> Copied</> : <><Copy size={15}/> Copy note</>}</button></div></> : memoState === 'loading' ? <div className="memo-loading"><div className="loading-orbit"><i/><i/><i/></div><h2 id="memo-title">Putting your thoughts together</h2><p>Transcribing your recording and finding the moments worth remembering…</p><div className="skeleton-line wide"/><div className="skeleton-line"/><div className="skeleton-line medium"/></div> : <><div className="memo-person"><Avatar person={memoPerson} size="md"/><div><small>YOUR CONVERSATION WITH</small><h2 id="memo-title">{memoPerson.name}</h2><span>{memoPerson.role} at {memoPerson.company}</span></div></div><div className="record-stage"><button type="button" className={`record-circle ${recording ? 'recording' : ''}`} onPointerDown={(event) => { event.preventDefault(); void startRecording() }} onPointerUp={stopRecording} onPointerLeave={stopRecording} onPointerCancel={stopRecording} onContextMenu={(event) => event.preventDefault()} aria-label={recording ? 'Stop recording' : 'Press and hold to record a voice memo'}><Mic size={30}/></button><b>{recording ? 'Listening… release to stop' : audioReady ? 'Recording ready to save' : 'Press and hold to record'}</b><span>{audioReady ? 'Audio captured securely for transcription' : 'Up to 2 minutes'}</span><AudioLines className={recording ? 'audio-active' : 'audio-idle'} size={30}/></div><div className="record-hint"><span/> Your memo is saved to your profile</div>{memoError && <p className="form-error" role="alert">{memoError}</p>}{audioReady && <button type="button" className="done-recording" onClick={() => void saveMemo()}>Save voice memo</button>}{!typedMemo ? <button type="button" className="type-instead" onClick={() => { setTypedMemo(true); window.setTimeout(() => typedNoteRef.current?.focus(), 0) }}>Type a note instead <ArrowRight size={14}/></button> : <div className="typed-note"><textarea ref={typedNoteRef} rows={3} maxLength={8000} aria-label="Conversation notes" placeholder="What do you want to remember?" value={memoText} onChange={(event) => setMemoText(event.target.value)}/><button type="button" className="primary-button" onClick={() => void saveMemo(memoText)} disabled={!memoText.trim()}>Save note <ArrowRight size={15}/></button></div>}</>}</section></div>}
    {copied && <div className="toast-message" role="status"><Check size={15}/> Copied to clipboard</div>}
  </div>
}
