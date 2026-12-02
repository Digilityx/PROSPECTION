import { useState, useEffect } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { Users, Search, Check, ChevronLeft, ChevronRight, X, Building2, FilterX, ArrowUp, ArrowDown, ExternalLink, Info, AlertCircle } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useDebouncedValue } from '@/lib/hooks/use-debounced-value'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table, TableHeader, TableBody, TableHead, TableRow, TableCell,
} from '@/components/ui/table'
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select'
import { SignalBadge } from '@/components/SignalAffaire'
import { ContactDrawer } from '@/components/contacts/ContactDrawer'
import { EntrepriseDrawer } from '@/components/entreprises/EntrepriseDrawer'
import type { Entreprise } from '@/lib/types'
import { scoreContact } from '@/lib/scoring/score-contact'
import { useAuth, isAdmin } from '@/lib/auth'
import { NIVEAU_RELATION_DESCRIPTIONS, type Hierarchie, type Persona, type NiveauRelation } from '@/lib/types'

const NIVEAUX_RELATION_ORDER: NiveauRelation[] = ['Non renseigné','Ami','Cercle familial','Ancien collègue','Alumni','Partenaire business','Connaissance','Inconnu']

const STATUT_CONTACT_CLASS: Record<string, string> = {
  'Sélectionné':      'bg-red-800 text-white',
  'À contacter':      'bg-blue-100 text-blue-800',
  'Contacté':         'bg-amber-100 text-amber-800',
  'Rdv pris':         'bg-teal-100 text-teal-800',
  'Intéressé':        'bg-emerald-100 text-emerald-800',
  'Pas intéressé':    'bg-gray-100 text-gray-500',
  'Client à date':    'bg-violet-100 text-violet-800',
  'Client Digileads': 'bg-[#050d2b] text-white',
}

const HISTORIQUE_RELATIONNEL_CLASS: Record<string, string> = {
  'Jamais contacté':    'bg-gray-100 text-gray-600',
  'Réservé':            'bg-amber-100 text-amber-800',
  'Deal en cours':      'bg-amber-100 text-amber-800',
  'Mission en cours':   'bg-amber-100 text-amber-800',
  'A recontacter N+1':  'bg-orange-100 text-orange-800',
  'En attente de retour': 'bg-blue-100 text-blue-800',
  'Ancien client Digi': 'bg-violet-100 text-violet-800',
  'Contact non pertinent': 'bg-gray-100 text-gray-500',
  'A quitté l\'entreprise': 'bg-gray-100 text-gray-500',
  'A changé de poste': 'bg-sky-100 text-sky-700',
}

const RELATION_GLOSSARY = (Object.entries(NIVEAU_RELATION_DESCRIPTIONS) as [NiveauRelation, string][])
  .filter(([k]) => k !== 'Non renseigné')
  .map(([k, v]) => `• ${k} : ${v}`)
  .join('\n')

function RelationHeader() {
  return (
    <span className="inline-flex items-center gap-1">
      Relation
      <span
        title={RELATION_GLOSSARY}
        aria-label="Définitions des niveaux de relation"
        className="inline-flex cursor-help"
      >
        <Info className="h-3.5 w-3.5 text-muted-foreground" />
      </span>
    </span>
  )
}

interface ContactRow {
  id: string
  first_name: string | null
  last_name: string | null
  position: string | null
  company_name: string | null
  location: string | null
  linkedin_url: string | null
  id_url_linkedin: string | null
  email: string | null
  persona: string | null
  hierarchie: string | null
  statut_contact: string | null
  niveau_de_relation: string | null
  scoring: number
  nb_personnes_digi_relation: number
  contact_digi: boolean
  is_digi_employee: boolean
  historique_relationnel: string | null
  entreprise_id: string | null
  owner_membre_id: string | null
  entreprises: { tier: string | null; statut_entreprise: string | null; company_name: string | null } | { tier: string | null; statut_entreprise: string | null; company_name: string | null }[] | null
}

const PAGE_SIZE = 50

function ScoreBar({ score }: { score: number }) {
  if (score === 0) return <span className="text-xs text-muted-foreground">—</span>

  const color = score >= 70 ? 'bg-emerald-500' : score >= 40 ? 'bg-amber-500' : 'bg-slate-400'
  return (
    <div className="flex items-center justify-center gap-2">
      <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${score}%` }} />
      </div>
      <span className="text-xs font-medium">{score}</span>
    </div>
  )
}

function liveScore(c: ContactRow): number {
  return scoreContact({
    hierarchie: (c.hierarchie as Hierarchie) ?? null,
    persona: (c.persona as Persona) ?? null,
    niveauRelation: (c.niveau_de_relation as NiveauRelation) ?? null,
    nbPersonnesDigiRelation: c.nb_personnes_digi_relation,
  }).total
}

interface MembreEnRelation { contact_id: string; membre_id: string; full_name: string; niveau_de_relation: string }

function RelationCount({ membres, loading }: { membres: MembreEnRelation[]; loading: boolean }) {
  const [open, setOpen] = useState(false)

  if (loading) return <span className="text-xs text-muted-foreground">…</span>
  if (membres.length === 0) return <span className="text-xs text-muted-foreground">—</span>
  return (
    <div className="relative inline-block" onClick={e => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        title="Voir les membres Digi en relation avec ce contact"
        aria-expanded={open}
        className="cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Badge className="bg-[#050d2b] text-white border-transparent hover:opacity-80">{membres.length}</Badge>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-1/2 translate-x-1/2 top-full z-40 mt-1 w-64 rounded-lg border border-border bg-card p-2 text-left shadow-lg">
            <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              En relation avec
            </p>
            <ul className="space-y-0.5">
              {membres.map(m => (
                <li key={m.membre_id} className="flex items-center justify-between gap-2 px-1 py-0.5 text-sm">
                  <span className="truncate">{m.full_name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{m.niveau_de_relation}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}

export default function Contacts() {
  const { membre } = useAuth()
  const userIsAdmin = isAdmin(membre?.role)

  const [searchParams, setSearchParams] = useSearchParams()
  const entrepriseFilter = searchParams.get('entreprise')
  const entrepriseNameParam = searchParams.get('nom')
  const statutParam = searchParams.get('statut')
  const contactParam = searchParams.get('contact')

  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [statutFilter, setStatutFilter] = useState<string>(statutParam ?? 'all')
  const [tierFilter, setTierFilter] = useState<string>(searchParams.get('tier') ?? 'Tier 1')
  const [relationFilter, setRelationFilter] = useState<string>(searchParams.get('niveau_de_relation') ?? 'all')
  const [personaFilter, setPersonaFilter] = useState<string>(searchParams.get('persona') ?? 'all')
  const [ownerFilter, setOwnerFilter] = useState<string>(searchParams.get('owner') ?? 'all')
  const [amFilter, setAmFilter] = useState<string>('all')
  const [membresList, setMembresList] = useState<{ id: string; full_name: string }[]>([])
  const [amList, setAmList] = useState<{ id: string; full_name: string }[]>([])
  const [scoreAsc, setScoreAsc] = useState(false)
  const [unqualifiedFirst, setUnqualifiedFirst] = useState(!userIsAdmin)
  const [selected, setSelected] = useState<ContactRow | null>(null)
  const [selectedEntreprise, setSelectedEntreprise] = useState<Entreprise | null>(null)
  const [relationOverrides, setRelationOverrides] = useState<Record<string, string>>({})
  const [onlyMine, setOnlyMine] = useState(false)
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set())
  const [bulkLevel, setBulkLevel] = useState<NiveauRelation | ''>('')
  const [bulkSaving, setBulkSaving] = useState(false)
  const [bulkError, setBulkError] = useState<string | null>(null)
  const [historiqueFilter, setHistoriqueFilter] = useState<string>('all')
  const debouncedSearch = useDebouncedValue(search, 300)

  const hasActiveFilters = statutFilter !== 'all' || tierFilter !== 'all' || relationFilter !== 'all' || ownerFilter !== 'all' || amFilter !== 'all' || historiqueFilter !== 'all' || personaFilter !== 'all' || search.trim() !== ''

  function clearAllFilters() {
    setStatutFilter('all')
    setTierFilter('all')
    setRelationFilter('all')
    setPersonaFilter('all')
    setOwnerFilter('all')
    setAmFilter('all')
    setHistoriqueFilter('all')
    setSearch('')
    setPage(0)
  }

  useEffect(() => {
    if (!userIsAdmin) return
    Promise.all([
      supabase.from('membres_digilityx').select('id, full_name').eq('actif', true).eq('partager_contacts', true).order('full_name'),
      supabase.from('membres_digilityx').select('id, full_name').eq('actif', true).in('role', ['account_manager', 'admin']).order('full_name'),
    ]).then(([allRes, amRes]) => {
      setMembresList((allRes.data ?? []) as { id: string; full_name: string }[])
      setAmList((amRes.data ?? []) as { id: string; full_name: string }[])
    })
  }, [userIsAdmin])

  const activeClass = 'border-[#050d2b] bg-[#050d2b]/10 text-[#050d2b] font-semibold'

  // Auto-open contact drawer from query param
  useEffect(() => {
    if (!contactParam) return
    supabase
      .from('contacts')
      .select('id, first_name, last_name, position, company_name, location, linkedin_url, id_url_linkedin, email, persona, hierarchie, statut_contact, historique_relationnel, niveau_de_relation, scoring, nb_personnes_digi_relation, contact_digi, is_digi_employee, entreprise_id, owner_membre_id, entreprises(tier, statut_entreprise, company_name)')
      .eq('id', contactParam)
      .single()
      .then(({ data }) => {
        if (data) setSelected(data as ContactRow)
      })
  }, [contactParam])

  const restrictToMembreId = !userIsAdmin || onlyMine ? membre?.id ?? null : null
  const scoped = restrictToMembreId !== null
  const queryClient = useQueryClient()

  const contactsKey = [
    'contacts',
    {
      scoped,
      membreId: restrictToMembreId,
      page,
      tier: tierFilter,
      statut: statutFilter,
      relation: relationFilter,
      persona: personaFilter,
      owner: ownerFilter,
      am: amFilter,
      search: debouncedSearch,
      entreprise: entrepriseFilter,
      scoreAsc,
      unqualifiedFirst,
      historique: historiqueFilter,
    },
  ] as const

  const { data: contacts, isLoading: loading } = useQuery({
    queryKey: contactsKey,
    queryFn: async () => {
      if (restrictToMembreId) {
        const { data, error } = await supabase.rpc('get_contacts_for_membre', {
          p_membre_id: restrictToMembreId,
          p_tier: tierFilter === 'all' ? null : tierFilter,
          p_statut: statutFilter === 'all' ? null : statutFilter,
          p_hierarchie: null,
          p_persona: null,
          p_entreprise_link: null,
          p_entreprise_id: entrepriseFilter ?? null,
          p_niveau_relation: relationFilter === 'all' ? null : relationFilter,
          p_search: debouncedSearch.trim() || null,
          p_order_asc: scoreAsc,
          p_offset: page * PAGE_SIZE,
          p_limit: PAGE_SIZE,
          p_unqualified_first: unqualifiedFirst,
        })
        if (error) throw error
        return (data ?? []) as ContactRow[]
      }

      const needsEntrepriseJoin = tierFilter !== 'all' || amFilter !== 'all'
      const joinType = needsEntrepriseJoin ? 'entreprises!inner(tier, account_manager_id, statut_entreprise, company_name)' : 'entreprises(tier, statut_entreprise, company_name)'
      let query = supabase
        .from('contacts')
        .select(`id, first_name, last_name, position, company_name, location, linkedin_url, id_url_linkedin, email, persona, hierarchie, statut_contact, historique_relationnel, niveau_de_relation, scoring, nb_personnes_digi_relation, contact_digi, is_digi_employee, entreprise_id, owner_membre_id, ${joinType}`)
        .eq('masque', false)
        .eq('is_digi_employee', false)
        .order('scoring', { ascending: scoreAsc })

      if (historiqueFilter !== 'all') query = query.eq('historique_relationnel', historiqueFilter)
      if (entrepriseFilter) query = query.eq('entreprise_id', entrepriseFilter)
      if (statutFilter !== 'all') query = query.eq('statut_contact', statutFilter)
      if (ownerFilter !== 'all') query = query.eq('owner_membre_id', ownerFilter)
      if (personaFilter !== 'all') query = query.eq('persona', personaFilter)
      if (relationFilter !== 'all') query = query.eq('best_niveau_relation', relationFilter)
      if (amFilter !== 'all') query = query.eq('entreprises.account_manager_id', amFilter)
      if (tierFilter !== 'all') query = query.eq('entreprises.tier', tierFilter)
      if (debouncedSearch.trim()) {
        const s = debouncedSearch.trim()
        query = query.or(`first_name.ilike.%${s}%,last_name.ilike.%${s}%,company_name.ilike.%${s}%`)
      }

      const { data, error } = await query.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)
      if (error) throw error
      return (data ?? []) as ContactRow[]
    },
  })

  const { data: unqualifiedCountResult } = useQuery({
    queryKey: ['contacts-unqualified-count', restrictToMembreId],
    queryFn: async () => {
      if (!restrictToMembreId) return 0
      const { data, error } = await supabase.rpc('count_contacts_for_membre', {
        p_membre_id: restrictToMembreId,
        p_tier: 'Tier 1',
        p_niveau_relation: 'Non renseigné',
      })
      if (error) throw error
      return Number(data ?? 0)
    },
  })
  const unqualifiedCount = unqualifiedCountResult ?? 0

  const countKey = [
    'contacts-count',
    {
      scoped,
      membreId: restrictToMembreId,
      tier: tierFilter,
      statut: statutFilter,
      relation: relationFilter,
      persona: personaFilter,
      owner: ownerFilter,
      am: amFilter,
      search: debouncedSearch,
      entreprise: entrepriseFilter,
      historique: historiqueFilter,
    },
  ] as const

  const { data: countResult } = useQuery({
    queryKey: countKey,
    queryFn: async () => {
      if (restrictToMembreId) {
        const { data, error } = await supabase.rpc('count_contacts_for_membre', {
          p_membre_id: restrictToMembreId,
          p_tier: tierFilter === 'all' ? null : tierFilter,
          p_statut: statutFilter === 'all' ? null : statutFilter,
          p_hierarchie: null,
          p_persona: null,
          p_entreprise_link: null,
          p_entreprise_id: entrepriseFilter ?? null,
          p_niveau_relation: relationFilter === 'all' ? null : relationFilter,
          p_search: debouncedSearch.trim() || null,
        })
        if (error) throw error
        return Number(data ?? 0)
      }

      const needsEntrepriseJoin = tierFilter !== 'all' || amFilter !== 'all'
      const selectClause = needsEntrepriseJoin ? 'id, entreprises!inner(tier, account_manager_id)' : 'id'
      // head:true doesn't work correctly with inner joins — use limit(0) instead
      let query = supabase
        .from('contacts')
        .select(selectClause, { count: 'exact', head: !needsEntrepriseJoin })
        .eq('masque', false)
        .eq('is_digi_employee', false)

      if (historiqueFilter !== 'all') query = query.eq('historique_relationnel', historiqueFilter)
      if (entrepriseFilter) query = query.eq('entreprise_id', entrepriseFilter)
      if (statutFilter !== 'all') query = query.eq('statut_contact', statutFilter)
      if (ownerFilter !== 'all') query = query.eq('owner_membre_id', ownerFilter)
      if (personaFilter !== 'all') query = query.eq('persona', personaFilter)
      if (relationFilter !== 'all') query = query.eq('best_niveau_relation', relationFilter)
      if (tierFilter !== 'all') query = query.eq('entreprises.tier', tierFilter)
      if (amFilter !== 'all') query = query.eq('entreprises.account_manager_id', amFilter)
      if (needsEntrepriseJoin) query = query.limit(0)
      if (debouncedSearch.trim()) {
        const s = debouncedSearch.trim()
        query = query.or(`first_name.ilike.%${s}%,last_name.ilike.%${s}%,company_name.ilike.%${s}%`)
      }

      const res = await query
      if (res.error) throw res.error
      return res.count ?? 0
    },
  })

  // Contacts réservés dans le réseau du membre (le RPC les exclut — on les charge séparément)
  const { data: reservedForMembre } = useQuery({
    queryKey: ['contacts-reserved', restrictToMembreId],
    queryFn: async () => {
      if (!restrictToMembreId) return [] as ContactRow[]
      const { data, error } = await supabase
        .from('contacts')
        .select('id, first_name, last_name, position, company_name, location, linkedin_url, id_url_linkedin, email, persona, hierarchie, statut_contact, historique_relationnel, niveau_de_relation, scoring, nb_personnes_digi_relation, contact_digi, is_digi_employee, entreprise_id, owner_membre_id, entreprises(tier, statut_entreprise, company_name), contacts_membres_relations!inner(membre_id)')
        .eq('contact_digi', true)
        .eq('is_digi_employee', false)
        .eq('masque', false)
        .eq('contacts_membres_relations.membre_id', restrictToMembreId)
      if (error) throw error
      return (data ?? []) as unknown as ContactRow[]
    },
  })

  const [entrepriseContactCounts, setEntrepriseContactCounts] = useState<Map<string, number>>(new Map())
  useEffect(() => {
    if (!contacts || contacts.length === 0) return
    const entIds = [...new Set(contacts.map(c => c.entreprise_id).filter(Boolean))] as string[]
    if (entIds.length === 0) return

    let cancelled = false
    const idle = (cb: () => void) =>
      'requestIdleCallback' in window
        ? (window as unknown as { requestIdleCallback: (cb: () => void) => number }).requestIdleCallback(cb)
        : setTimeout(cb, 200)

    idle(() => {
      if (cancelled) return
      supabase
        .rpc('contact_counts_for_entreprises', { ids: entIds })
        .then(({ data }) => {
          if (cancelled || !data) return
          const map = new Map<string, number>()
          for (const row of data as { entreprise_id: string; cnt: number }[]) {
            map.set(row.entreprise_id, Number(row.cnt))
          }
          setEntrepriseContactCounts(map)
        })
    })

    return () => { cancelled = true }
  }, [contacts])

  const totalCount = countResult ?? 0
  const totalPages = Math.ceil(totalCount / PAGE_SIZE)
  const allContacts = scoped
    ? [...(contacts ?? []), ...(reservedForMembre ?? [])]
    : (contacts ?? [])

  // Signal d'affaire : liens Google Doc du contact et de son entreprise (requête complémentaire, hors RPC)
  const docIdsKey = allContacts.map(c => c.id).join(',')
  const { data: docLinks } = useQuery({
    queryKey: ['contacts-doc-links', docIdsKey],
    enabled: allContacts.length > 0,
    queryFn: async () => {
      const contactIds = allContacts.map(c => c.id)
      const entIds = [...new Set(allContacts.map(c => c.entreprise_id).filter(Boolean))] as string[]
      const [cRes, eRes] = await Promise.all([
        supabase.from('contacts').select('id, google_doc_url').in('id', contactIds).not('google_doc_url', 'is', null),
        entIds.length
          ? supabase.from('entreprises').select('id, google_doc_url').in('id', entIds).not('google_doc_url', 'is', null)
          : Promise.resolve({ data: [] as { id: string; google_doc_url: string | null }[] }),
      ])
      return {
        contact: new Map((cRes.data ?? []).map(r => [r.id, r.google_doc_url as string])),
        entreprise: new Map((eRes.data ?? []).map(r => [r.id, r.google_doc_url as string])),
      }
    },
  })

  // Membres Digi en relation (actifs + partageant leurs contacts) — une requête pour toute la page.
  // Vue « mes contacts » : le membre connecté est exclu (il est toujours dans la liste).
  const { data: membresRelation, isLoading: membresRelationLoading } = useQuery({
    queryKey: ['contacts-membres-relation', docIdsKey],
    enabled: allContacts.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_membres_en_relation_for_contacts', { p_contact_ids: allContacts.map(c => c.id) })
      if (error) throw error
      const map = new Map<string, MembreEnRelation[]>()
      for (const r of (data ?? []) as MembreEnRelation[]) {
        if (restrictToMembreId && r.membre_id === restrictToMembreId) continue
        const list = map.get(r.contact_id) ?? []
        list.push(r)
        map.set(r.contact_id, list)
      }
      return map
    },
  })

  const visibleIds = allContacts.map(c => c.id)
  const checkedVisible = visibleIds.filter(id => checkedIds.has(id))
  const allChecked = visibleIds.length > 0 && checkedVisible.length === visibleIds.length

  function toggleChecked(id: string) {
    setCheckedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  function toggleAllChecked() {
    setCheckedIds(allChecked ? new Set() : new Set(visibleIds))
  }

  async function applyBulkRelation() {
    if (!bulkLevel || !restrictToMembreId || checkedVisible.length === 0) return
    const ids = checkedVisible
    const level = bulkLevel
    setBulkSaving(true)
    setBulkError(null)
    const { error } = await supabase
      .from('contacts_membres_relations')
      .update({ niveau_de_relation: level })
      .eq('membre_id', restrictToMembreId)
      .in('contact_id', ids)
    setBulkSaving(false)
    if (error) {
      console.error('bulk niveau_de_relation update failed', error)
      setBulkError('La mise à jour a échoué, réessayez.')
      return
    }
    setRelationOverrides(prev => {
      const next = { ...prev }
      for (const id of ids) next[id] = level
      return next
    })
    setCheckedIds(new Set())
    setBulkLevel('')
    queryClient.invalidateQueries({ queryKey: ['contacts'] })
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Contacts</h1>
        <p className="text-muted-foreground">
          {countResult !== undefined ? (
            <>{totalCount.toLocaleString('fr-FR')} {restrictToMembreId ? 'contacts liés à vous' : 'contacts avec scoring'}</>

          ) : (
            <span className="italic text-sm">Chargement en cours…</span>
          )}
        </p>
      </div>

      {entrepriseFilter && (
        <div className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
          <span className="text-sm">
            Filtre entreprise : <strong>{entrepriseNameParam ?? entrepriseFilter}</strong>
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0"
            onClick={() => setSearchParams({})}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Rechercher nom, entreprise..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(0) }}
            className="h-8 w-full rounded-lg border border-input bg-transparent pl-8 pr-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        <Select value={tierFilter} onValueChange={(v) => { setTierFilter(v as string); setPage(0) }}>
          <SelectTrigger className={tierFilter !== 'all' ? activeClass : ''}>
            <SelectValue>{tierFilter === 'all' ? 'Tier' : tierFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tout tier</SelectItem>
            <SelectItem value="Tier 1">Tier 1</SelectItem>
            <SelectItem value="Tier 2">Tier 2</SelectItem>
            <SelectItem value="Tier 3">Tier 3</SelectItem>
            <SelectItem value="Hors-Tier">Hors-Tier</SelectItem>
          </SelectContent>
        </Select>

        <>
          <Select value={relationFilter} onValueChange={(v) => { setRelationFilter(v as string); setPage(0) }}>
            <SelectTrigger className={relationFilter !== 'all' ? activeClass : ''}>
              <SelectValue>{relationFilter === 'all' ? 'Relation' : relationFilter}</SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} collisionAvoidance={{ side: 'none' }} className="min-w-[320px]">
              <SelectItem value="all">Toute relation</SelectItem>
              {(['Ami','Cercle familial','Partenaire business','Ancien collègue','Alumni','Connaissance','Inconnu','Non renseigné'] as NiveauRelation[]).map(level => (
                <SelectItem
                  key={level}
                  value={level}
                  className="group items-start py-1.5"
                >
                  <div className="flex flex-col items-start gap-0.5">
                    <span className="text-sm leading-tight">{level}</span>
                    <span className="hidden group-data-[highlighted]:block text-[11px] italic text-muted-foreground leading-snug whitespace-normal max-w-[300px]">
                      {NIVEAU_RELATION_DESCRIPTIONS[level]}
                    </span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>

        {scoped && unqualifiedCount > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (unqualifiedFirst && tierFilter === 'Tier 1') {
                setUnqualifiedFirst(false)
              } else {
                setTierFilter('Tier 1')
                setUnqualifiedFirst(true)
              }
              setPage(0)
            }}
            className={unqualifiedFirst && tierFilter === 'Tier 1' ? activeClass : ''}
            title="Afficher les contacts Tier 1 sans niveau de relation"
          >
            <AlertCircle className="h-3.5 w-3.5 mr-1" />
            À renseigner ({unqualifiedCount})
          </Button>
        )}

        {userIsAdmin && !scoped && membresList.length > 0 && (
          <Select value={ownerFilter} onValueChange={(v) => { setOwnerFilter(v as string); setPage(0) }}>
            <SelectTrigger className={ownerFilter !== 'all' ? activeClass : ''}>
              <SelectValue>{ownerFilter === 'all' ? 'Owner' : (membresList.find(m => m.id === ownerFilter)?.full_name ?? 'Owner')}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les owners</SelectItem>
              {membresList.map(m => (
                <SelectItem key={m.id} value={m.id}>{m.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {userIsAdmin && !scoped && amList.length > 0 && (
          <Select value={amFilter} onValueChange={(v) => { setAmFilter(v as string); setPage(0) }}>
            <SelectTrigger className={amFilter !== 'all' ? activeClass : ''}>
              <SelectValue>{amFilter === 'all' ? 'Account Manager' : (amList.find(m => m.id === amFilter)?.full_name ?? 'Account Manager')}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les AM</SelectItem>
              {amList.map(m => (
                <SelectItem key={m.id} value={m.id}>{m.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Select value={statutFilter} onValueChange={(v) => { setStatutFilter(v as string); setPage(0) }}>
          <SelectTrigger className={statutFilter !== 'all' ? activeClass : ''}>
            <SelectValue>{statutFilter === 'all' ? 'Statut' : statutFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tout statut</SelectItem>
            <SelectItem value="Sélectionné">Sélectionné</SelectItem>
            <SelectItem value="À contacter">À contacter</SelectItem>
            <SelectItem value="Contacté">Contacté</SelectItem>
            <SelectItem value="Rdv pris">Rdv pris</SelectItem>
            <SelectItem value="Intéressé">Intéressé</SelectItem>
            <SelectItem value="Pas intéressé">Pas intéressé</SelectItem>
            <SelectItem value="Client à date">Client à date</SelectItem>
            <SelectItem value="Client Digileads">Client Digileads</SelectItem>
          </SelectContent>
        </Select>

        {!scoped && (
          <Select value={historiqueFilter} onValueChange={(v) => { setHistoriqueFilter(v ?? 'all'); setPage(0) }}>
            <SelectTrigger className={historiqueFilter !== 'all' ? activeClass : ''}>
              <SelectValue>{historiqueFilter === 'all' ? 'Historique relationnel' : historiqueFilter}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous</SelectItem>
              {['Jamais contacté', 'Réservé', 'Deal en cours', 'Mission en cours', 'A recontacter N+1', 'En attente de retour', 'Ancien client Digi', 'Contact non pertinent', 'A quitté l\'entreprise', 'A changé de poste'].map(h => (
                <SelectItem key={h} value={h}>{h}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {userIsAdmin && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => { setOnlyMine(v => !v); setPage(0) }}
            className={onlyMine ? activeClass : ''}
            title={onlyMine ? 'Voir tous les contacts' : 'Voir uniquement mes contacts'}
          >
            <Users className="h-4 w-4" />
            Mes contacts
          </Button>
        )}

        <Button
          variant="ghost"
          size="sm"
          onClick={clearAllFilters}
          disabled={!hasActiveFilters}
          className="text-muted-foreground hover:text-foreground"
        >
          <FilterX className="h-4 w-4 mr-1.5" />
          Effacer
        </Button>
      </div>

      {loading ? (
        <div className="rounded-lg border border-border bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow>
                {scoped && <TableHead className="w-8" />}
                <TableHead>Contact</TableHead>
                <TableHead>Entreprise</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead>Historique</TableHead>
                {scoped && <TableHead><RelationHeader /></TableHead>}
                <TableHead className="text-center">Digi</TableHead>
                <TableHead className="text-center">Score</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 10 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: scoped ? 9 : 7 }).map((_, j) => (
                    <TableCell key={j}>
                      <div className="h-4 bg-muted rounded animate-pulse" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : !contacts || contacts.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-12 text-center shadow-sm">
          <Users className="h-12 w-12 mx-auto text-muted-foreground/50" />
          <h3 className="mt-4 text-lg font-medium">Aucun contact trouvé</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Essayez de modifier vos filtres.
          </p>
        </div>
      ) : (
        <>
          {scoped && checkedVisible.length > 0 && (
            <div className="sticky top-2 z-20 flex flex-wrap items-center gap-3 rounded-lg border border-[#050d2b]/30 bg-card px-3 py-2 shadow-md">
              <span className="text-sm font-medium">
                {checkedVisible.length} contact{checkedVisible.length > 1 ? 's' : ''} sélectionné{checkedVisible.length > 1 ? 's' : ''}
              </span>
              <Select value={bulkLevel} onValueChange={(v) => setBulkLevel(v as NiveauRelation)}>
                <SelectTrigger size="sm" className="min-w-[200px] text-xs">
                  <SelectValue>{bulkLevel || 'Choisir une relation…'}</SelectValue>
                </SelectTrigger>
                <SelectContent
                  alignItemWithTrigger={false}
                  collisionAvoidance={{ side: 'none' }}
                  className="min-w-[320px]"
                >
                  {NIVEAUX_RELATION_ORDER.map(level => (
                    <SelectItem key={level} value={level} className="group items-start py-1.5">
                      <div className="flex flex-col items-start gap-0.5">
                        <span className="text-sm leading-tight">{level}</span>
                        <span className="hidden group-data-[highlighted]:block text-[11px] italic text-muted-foreground leading-snug whitespace-normal max-w-[300px]">
                          {NIVEAU_RELATION_DESCRIPTIONS[level]}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="sm" disabled={!bulkLevel || bulkSaving} onClick={applyBulkRelation}>
                <Check className="h-3.5 w-3.5 mr-1" />
                {bulkSaving ? 'Application…' : 'Appliquer'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setCheckedIds(new Set())} disabled={bulkSaving}>
                Désélectionner
              </Button>
              {bulkError && <span className="text-xs text-destructive">{bulkError}</span>}
            </div>
          )}
          <div className="rounded-lg border border-border bg-card shadow-sm">
            <Table>
              <TableHeader>
                <TableRow>
                  {scoped && (
                    <TableHead className="w-8">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={toggleAllChecked}
                        aria-label="Tout sélectionner sur la page"
                        className="h-4 w-4 cursor-pointer accent-[#050d2b]"
                      />
                    </TableHead>
                  )}
                  <TableHead>Contact</TableHead>
                  <TableHead>Entreprise</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Historique</TableHead>
                  <TableHead className="text-center">Signal</TableHead>
                  {scoped && <TableHead><RelationHeader /></TableHead>}
                  <TableHead className="text-center">Digi</TableHead>
                  <TableHead className="text-center">
                    <button
                      type="button"
                      onClick={() => { setScoreAsc(v => !v); setPage(0) }}
                      className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                    >
                      Score
                      {scoreAsc ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                    </button>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {allContacts.map(c => {
                  const companyCount = c.entreprise_id ? (entrepriseContactCounts.get(c.entreprise_id) ?? 0) : 0;
                  const linkedEnt = Array.isArray(c.entreprises) ? c.entreprises[0] : c.entreprises;
                  const displayCompany = linkedEnt?.company_name ?? c.company_name;
                  const canOpen = userIsAdmin
                  return (
                    <TableRow key={c.id} className={canOpen ? 'cursor-pointer' : ''} onClick={() => canOpen && setSelected(c)} data-state={checkedIds.has(c.id) ? 'selected' : undefined}>
                      {scoped && (
                        <TableCell onClick={e => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={checkedIds.has(c.id)}
                            onChange={() => toggleChecked(c.id)}
                            aria-label={`Sélectionner ${c.first_name} ${c.last_name}`}
                            className="h-4 w-4 cursor-pointer accent-[#050d2b]"
                          />
                        </TableCell>
                      )}
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <p className="font-medium text-sm">
                            {c.first_name} {c.last_name}
                          </p>
                          {(c.id_url_linkedin || c.linkedin_url) && (
                            <a
                              href={c.id_url_linkedin ? `https://www.linkedin.com/in/${c.id_url_linkedin}/` : c.linkedin_url!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={(ev) => ev.stopPropagation()}
                              title="Voir le profil LinkedIn"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                          {c.position ?? '—'}
                        </p>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm truncate max-w-[140px]">{displayCompany ?? '—'}</p>
                          {c.entreprise_id && companyCount > 0 && (
                            <Link
                              to={`/contacts?entreprise=${c.entreprise_id}&nom=${encodeURIComponent(displayCompany ?? '')}`}
                              onClick={e => e.stopPropagation()}
                              title={`${companyCount} contact${companyCount > 1 ? 's' : ''} dans cette entreprise — cliquer pour voir`}
                            >
                              <Badge className="text-[10px] px-1.5 py-0 gap-0.5 bg-[#050d2b] text-white border-transparent">
                                <Building2 className="h-2.5 w-2.5" />
                                {companyCount}
                              </Badge>
                            </Link>
                          )}
                        </div>
                        {(() => {
                          const ent = c.entreprises
                          const statut = ent ? (Array.isArray(ent) ? ent[0]?.statut_entreprise : ent.statut_entreprise) : null
                          if (statut !== 'Hors cible') return null
                          return <Badge className="text-[10px] px-1.5 py-0 mt-0.5 bg-red-100 text-red-700">Hors cible</Badge>
                        })()}
                      </TableCell>
                      <TableCell>
                        {c.statut_contact ? (
                          <Badge className={STATUT_CONTACT_CLASS[c.statut_contact] ?? 'bg-muted text-muted-foreground'}>{c.statut_contact}</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {c.historique_relationnel ? (
                          <Badge className={HISTORIQUE_RELATIONNEL_CLASS[c.historique_relationnel] ?? 'bg-muted text-muted-foreground'}>{c.historique_relationnel}</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        <SignalBadge
                          contact={docLinks?.contact.get(c.id)}
                          entreprise={c.entreprise_id ? docLinks?.entreprise.get(c.entreprise_id) : null}
                        />
                      </TableCell>
                      {scoped && (() => {
                      const currentRelation = relationOverrides[c.id] ?? c.niveau_de_relation ?? 'Non renseigné'
                      const isMissing = !currentRelation || currentRelation === 'Non renseigné'
                      return (
                      <TableCell>
                        <Select
                          value={currentRelation}
                          onValueChange={(v) => {
                            const newVal = v as string
                            setRelationOverrides(prev => ({ ...prev, [c.id]: newVal }))
                            supabase
                              .from('contacts_membres_relations')
                              .update({ niveau_de_relation: newVal })
                              .eq('membre_id', restrictToMembreId!)
                              .eq('contact_id', c.id)
                              .then(({ error }) => {
                                if (error) {
                                  setRelationOverrides(prev => {
                                    const next = { ...prev }
                                    delete next[c.id]
                                    return next
                                  })
                                  console.error('niveau_de_relation update failed', error)
                                }
                              })
                          }}
                        >
                          <SelectTrigger
                            size="sm"
                            onClick={e => e.stopPropagation()}
                            className={`text-xs ${isMissing ? 'text-destructive border-destructive/50' : ''}`}
                          >
                            <SelectValue>{currentRelation}</SelectValue>
                          </SelectTrigger>
                          <SelectContent
                            onClick={e => e.stopPropagation()}
                            alignItemWithTrigger={false}
                            collisionAvoidance={{ side: 'none' }}
                            className="min-w-[320px]"
                          >
                            {NIVEAUX_RELATION_ORDER.map(level => (
                              <SelectItem
                                key={level}
                                value={level}
                                className="group items-start py-1.5"
                              >
                                <div className="flex flex-col items-start gap-0.5">
                                  <span className="text-sm leading-tight">{level}</span>
                                  <span className="hidden group-data-[highlighted]:block text-[11px] italic text-muted-foreground leading-snug whitespace-normal max-w-[300px]">
                                    {NIVEAU_RELATION_DESCRIPTIONS[level]}
                                  </span>
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      )
                      })()}
                      <TableCell className="text-center">
                        <RelationCount membres={membresRelation?.get(c.id) ?? []} loading={membresRelationLoading} />
                      </TableCell>
                      <TableCell className="text-center">
                        <ScoreBar score={liveScore(c)} />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {countResult !== undefined
                ? <>Page {page + 1} / {totalPages || 1} · {totalCount.toLocaleString('fr-FR')} résultats</>
                : <span className="italic">Calcul du nombre de résultats…</span>
              }
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage(p => p - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
                Précédent
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={countResult !== undefined ? page >= totalPages - 1 : (contacts?.length ?? 0) < PAGE_SIZE}
                onClick={() => setPage(p => p + 1)}
              >
                Suivant
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}

      <ContactDrawer
        contact={selected}
        onClose={() => setSelected(null)}
        onSaved={() => {
          setSelected(null)
          queryClient.invalidateQueries({ queryKey: ['contacts'] })
        }}
        isAdmin={userIsAdmin}
        onOpenEntreprise={async (entrepriseId) => {
          const { data } = await supabase
            .from('entreprises')
            .select('*')
            .eq('id', entrepriseId)
            .single()
          if (data) setSelectedEntreprise(data as Entreprise)
        }}
      />
      <EntrepriseDrawer
        entreprise={selectedEntreprise}
        onClose={() => setSelectedEntreprise(null)}
        onSaved={() => setSelectedEntreprise(null)}
      />
    </div>
  )
}
