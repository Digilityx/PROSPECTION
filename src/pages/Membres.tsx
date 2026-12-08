import React, { useState, useEffect, useRef } from 'react'
import { Loader2, Users, UserCircle, ChevronDown, Check, Download, Layers, Copy, AlertTriangle } from 'lucide-react'
import { Link } from 'react-router-dom'
import * as XLSX from 'xlsx'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import {
  Table, TableHeader, TableBody, TableHead, TableRow, TableCell,
} from '@/components/ui/table'
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { NIVEAU_RELATION_DESCRIPTIONS, type NiveauRelation } from '@/lib/types'

interface MembreStats {
  id: string
  full_name: string
  pole?: string | null
  total: number
  totalReseau: number
  byStatut: Record<string, number>
  unqualifiedTier1: number
  totalTier1: number
}

type MemberItem = {
  id: string
  full_name: string
  slack_user_id: string | null
  last_slack_nudge_at: string | null
  pole: string | null
}

const POLES = ['Associés', 'Design', 'Produit', 'Marketing', 'Transverse'] as const

const APP_URL = 'https://prospection-blond-theta.vercel.app'

const STATUTS_CONTACT = [
  'Sélectionné', 'À contacter', 'Contacté', 'Rdv pris', 'Intéressé', 'Pas intéressé', 'Client à date', 'Client Digileads',
]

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

const TIERS = ['Tier 1', 'Tier 2', 'Tier 3', 'Hors-Tier', 'Hors cible', 'Sans tier']

interface MembreContact {
  id: string
  first_name: string | null
  last_name: string | null
  position: string | null
  company_name: string | null
  statut_contact: string | null
  scoring: number
  niveau_de_relation: string | null
  tier: string | null
  secteur_digi: string | null
  masque?: boolean
}

const SECTEURS = [
  'Pharma/Santé', 'BAF', 'Éducation & Formation', 'Hôtellerie, Restauration & Loisirs',
  'Technologie & IT', 'Prestations aux entreprises', 'Media & Communication', 'Recrutement',
  'Commerce de Détail', 'Luxe', 'Services aux Consommateurs', 'Organisations & Réseaux', 'Agroalimentaire & Biens de consommation', 'Industrie & Énergie',
  'Transports & Logistique', 'Immobilier & Construction', 'Administrations & Organisations publiques/non lucratives', 'Concurrent',
  'BAF - Prescripteur', 'Organisations & Réseaux - Prescripteur', 'Recrutement - Prescripteur', 'Administrations & Organisations publiques/non lucratives - Prescripteur', 'Technologie & IT - Prescripteur',
]

function SecteurMultiSelect({ values, onChange, activeClass }: {
  values: string[]
  onChange: (v: string[]) => void
  activeClass: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  function toggle(s: string) {
    onChange(values.includes(s) ? values.filter(v => v !== s) : [...values, s])
  }

  const displayLabel = (v: string) => v === '__null__' ? 'Sans secteur' : v
  const label = values.length === 0
    ? 'Tous les secteurs'
    : values.length === 1
      ? displayLabel(values[0])
      : `${values.length} secteurs`

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={`inline-flex items-center gap-1.5 h-8 rounded-lg border border-input bg-transparent px-3 text-sm outline-none hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 ${values.length > 0 ? activeClass : ''}`}
      >
        {label}
        <ChevronDown className="h-3.5 w-3.5 opacity-50" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-64 rounded-lg border bg-popover p-1 shadow-md max-h-80 overflow-y-auto">
          {values.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="w-full text-left px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent rounded-md"
            >
              Effacer la sélection
            </button>
          )}
          {[...SECTEURS, '__null__'].map(s => (
            <button
              key={s}
              type="button"
              onClick={() => toggle(s)}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-sm text-left hover:bg-accent rounded-md"
            >
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${values.includes(s) ? 'bg-primary border-primary text-primary-foreground' : 'border-input'}`}>
                {values.includes(s) && <Check className="h-3 w-3" />}
              </span>
              <span className={s === '__null__' ? 'italic text-muted-foreground' : ''}>{displayLabel(s)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function relativeTime(dateStr: string | null): string {
  if (!dateStr) return 'Jamais relancé'
  const diffMs = Date.now() - new Date(dateStr).getTime()
  const hours = Math.floor(diffMs / 3_600_000)
  const days = Math.floor(diffMs / 86_400_000)
  if (hours < 1) return "À l'instant"
  if (hours < 24) return `Il y a ${hours}h`
  if (days === 1) return 'Il y a 1 jour'
  return `Il y a ${days} jours`
}

function isWithin24h(dateStr: string | null): boolean {
  if (!dateStr) return false
  return (Date.now() - new Date(dateStr).getTime()) < 86_400_000
}

interface OwnerContact {
  id: string
  first_name: string | null
  last_name: string | null
  position: string | null
  company_name: string | null
  scoring: number
  tier: string | null
  entreprise_id: string | null
  niveau_de_relation: string | null
  account_manager_name: string | null
  account_manager_slack_user_id: string | null
  statut_contact: string | null
  statut_contact_changed_at: string | null
  last_message_sent_at: string | null
}

function buildContactSlackMessage(
  ownerFullName: string,
  c: OwnerContact,
): string {
  const ownerFirst = ownerFullName.split(' ')[0]
  const contactFull = [c.first_name, c.last_name].filter(Boolean).join(' ')
  const contactFirst = c.first_name ?? contactFull
  const relation = c.niveau_de_relation && c.niveau_de_relation !== 'Non renseigné' ? c.niveau_de_relation : 'contact'
  const poste = c.position ?? 'professionnel·le'
  const entreprise = c.company_name ?? 'son entreprise'
  const am = c.account_manager_name ?? 'l\'Account Manager'

  return `Bonjour ${ownerFirst}

Dans le cadre de l'activation de la base de contacts sur DigiLeads, tu as identifié ${contactFull} comme ${relation}, ${poste} de ${entreprise}.

Je mets ${am} dans la boucle pour t'aider à obtenir un échange et t'accompagner sur la détection d'une opportunité pour Digi.

Afin de t'aider à rédiger un 1e message sur LinkedIn ou ailleurs, j'ai développé une skill Claude : /linkedin-nurturing

Tu auras juste à remplir un formulaire et un message d'approche te sera proposé.

Mes conseils pour décrocher une visio, un verre en afterwork, un déj etc.
- En amont, analyse le profil LinkedIn et l'entreprise pour voir si Digi pourrait leur être utile
- Fais valider tes envois de message à ${am} ou moi
- En cas de rdv, n'hésite pas à te faire coacher ou à inviter ${am}

Je vous laisse me dire quand ${contactFirst} aura été contacté et quelle aura été l'issue de vos échanges : intéressé / pas intéressé

Merci à tous les 2 pour votre aide 🙏`
}

type Tab = 'owner' | 'tier' | 'membre_digi'


export default function Membres() {
  const queryClient = useQueryClient()
  const [ownerPoleFilter, setOwnerPoleFilter] = useState<string>('all')
  const [tab, setTab] = useState<Tab>('owner')
  const [tierOnlyUnqualified, setTierOnlyUnqualified] = useState(false)
  const [ownerStatutFilter, setOwnerStatutFilter] = useState<string>('all')
  const [ownerMemberFilter, setOwnerMemberFilter] = useState<string>('all')
  const [tierSlackState, setTierSlackState] = useState<Record<string, 'sending' | 'sent'>>({})
  const [bulkSending, setBulkSending] = useState(false)
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null)
  const [expandedOwners, setExpandedOwners] = useState<Set<string>>(new Set())
  const [ownerContactsCache, setOwnerContactsCache] = useState<Record<string, OwnerContact[]>>({})
  const [loadingOwnerContacts, setLoadingOwnerContacts] = useState(false)
  const [contactSlackPreview, setContactSlackPreview] = useState<{ contact: OwnerContact; ownerId: string; message: string } | null>(null)
  const [contactRelanceDates] = useState<Record<string, string>>({})
  const [markingRelance, setMarkingRelance] = useState(false)

  // Vue Membre Digi
  const [selectedMembre, setSelectedMembre] = useState<string>('all')
  const [membreTierFilter, setMembreTierFilter] = useState<string>('all')
  const [membreSecteurFilter, setMembreSecteurFilter] = useState<string[]>([])
  const [sendingSlack, setSendingSlack] = useState(false)
  const [slackSent, setSlackSent] = useState(false)

  // Membres list — always needed (header count + dropdowns + Slack buttons)
  const { data: allMembres = [] } = useQuery<MemberItem[]>({
    queryKey: ['membres-list'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('membres_digilityx')
        .select('id, full_name, slack_user_id, last_slack_nudge_at, pole')
        .eq('actif', true)
        .eq('partager_contacts', true)
        .order('full_name')
      if (error) throw error
      return (data ?? []) as MemberItem[]
    },
  })
  const membresCount = allMembres.length

  // Owner stats
  const { data: ownerStats = [], isLoading: loadingOwner } = useQuery<MembreStats[]>({
    queryKey: ['membres-owner-stats', membresCount],
    queryFn: async () => {
      const { data: ownerRpc } = await supabase.rpc('get_owner_contact_stats', {})

      const ownerLookup = new Map<string, Record<string, number>>()
      for (const row of (ownerRpc ?? []) as { owner_membre_id: string; statut_contact: string | null; cnt: number }[]) {
        if (!ownerLookup.has(row.owner_membre_id)) ownerLookup.set(row.owner_membre_id, {})
        ownerLookup.get(row.owner_membre_id)![row.statut_contact ?? '(vide)'] = Number(row.cnt)
      }

      const results: MembreStats[] = allMembres.map(m => {
        const counts = ownerLookup.get(m.id) ?? {}
        const byStatut: Record<string, number> = {}
        let total = 0
        for (const s of STATUTS_CONTACT) {
          byStatut[s] = counts[s] ?? 0
          total += byStatut[s]
        }
        for (const [k, v] of Object.entries(counts)) {
          if (!STATUTS_CONTACT.includes(k)) total += v
        }
        return { ...m, total, totalReseau: 0, byStatut, unqualifiedTier1: 0, totalTier1: 0 }
      })

      return results.sort((a, b) => a.full_name.localeCompare(b.full_name, 'fr', { sensitivity: 'base' }))
    },
    enabled: allMembres.length > 0,
  })

  // Tier stats
  const { data: tierStats = [], isLoading: loadingTier } = useQuery<MembreStats[]>({
    queryKey: ['membres-tier-stats'],
    queryFn: async () => {
      await supabase.auth.refreshSession()
      const [{ data: rpcData }, { data: tier1StatsData }] = await Promise.all([
        supabase.rpc('get_membre_relations_by_tier'),
        supabase.rpc('get_membre_tier1_stats'),
      ])

      if (!rpcData) return []

      const lookup = new Map<string, Record<string, number>>()
      for (const row of (rpcData ?? []) as { membre_id: string; tier: string; cnt: number }[]) {
        if (!lookup.has(row.membre_id)) lookup.set(row.membre_id, {})
        lookup.get(row.membre_id)![row.tier] = Number(row.cnt)
      }

      const tier1Lookup = new Map<string, { total: number; unqualified: number }>()
      for (const row of (tier1StatsData ?? []) as { membre_id: string; total_tier1: number; unqualified_tier1: number }[]) {
        tier1Lookup.set(row.membre_id, { total: Number(row.total_tier1), unqualified: Number(row.unqualified_tier1) })
      }

      const stats: MembreStats[] = allMembres.map(m => {
        const counts = lookup.get(m.id) ?? {}
        const byStatut: Record<string, number> = {}
        let total = 0
        for (const t of TIERS) {
          byStatut[t] = counts[t] ?? 0
          total += byStatut[t]
        }
        const t1 = tier1Lookup.get(m.id)
        return { ...m, total, totalReseau: 0, byStatut, unqualifiedTier1: t1?.unqualified ?? 0, totalTier1: t1?.total ?? 0 }
      })

      // Sort by Tier 1 desc
      return stats.sort((a, b) => a.full_name.localeCompare(b.full_name, 'fr', { sensitivity: 'base' }))
    },
    enabled: allMembres.length > 0,
  })

  // Membre digi contacts — per-selected membre, cached individually
  const { data: membreContactsData, isLoading: loadingMembreContacts } = useQuery({
    queryKey: ['membre-digi-contacts', selectedMembre],
    queryFn: async () => {
      const [{ data }, { data: count }] = await Promise.all([
        supabase.rpc('get_membre_contacts', { p_membre_id: selectedMembre }),
        supabase.rpc('count_contacts_for_membre', { p_membre_id: selectedMembre }),
      ])
      return {
        contacts: ((data ?? []) as MembreContact[]).filter(c => !c.masque),
        total: typeof count === 'number' ? count : null,
      }
    },
    enabled: selectedMembre !== 'all',
  })
  const membreContacts = membreContactsData?.contacts ?? []
  const totalMembreContacts = membreContactsData?.total ?? null

  const isLoading = tab === 'owner' ? loadingOwner
    : tab === 'tier' ? loadingTier
    : false
  const stats = tab === 'owner' ? ownerStats
    : tierStats
  const statuts = tab === 'owner' ? STATUTS_CONTACT
    : TIERS
  const label = 'contacts'

  return (
    <>
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Membres Digi</h1>
        <p className="text-muted-foreground">
          {membresCount} membres
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border">
        <button
          onClick={() => setTab('owner')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === 'owner'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Users className="h-4 w-4" />
          Contacts par Owner
        </button>
        <button
          onClick={() => setTab('tier')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === 'tier'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Layers className="h-4 w-4" />
          Vue Tier
        </button>
        <button
          onClick={() => setTab('membre_digi')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            tab === 'membre_digi'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <UserCircle className="h-4 w-4" />
          Vue Membre Digi
        </button>
      </div>

      {/* Content */}
      {tab === 'membre_digi' ? (
        <div className="space-y-4">
          <Select value={selectedMembre} onValueChange={(v) => { if (v) { setSelectedMembre(v); setMembreTierFilter('all'); setMembreSecteurFilter([]); setSlackSent(false) } }}>
            <SelectTrigger className="w-full max-w-[280px]">
              <SelectValue>{selectedMembre === 'all' ? 'Sélectionner un membre' : allMembres.find(m => m.id === selectedMembre)?.full_name}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les membres</SelectItem>
              {allMembres.map(m => (
                <SelectItem key={m.id} value={m.id}>{m.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {selectedMembre === 'all' ? (
            <div className="rounded-lg border border-border bg-card p-12 text-center">
              <UserCircle className="h-12 w-12 mx-auto text-muted-foreground/50" />
              <p className="mt-4 text-sm text-muted-foreground">Sélectionnez un membre pour voir ses contacts liés.</p>
            </div>
          ) : loadingMembreContacts ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : membreContacts.length === 0 ? (
            <div className="rounded-lg border border-border bg-card p-12 text-center">
              <Users className="h-12 w-12 mx-auto text-muted-foreground/50" />
              <p className="mt-4 text-sm text-muted-foreground">Aucun contact lié à ce membre.</p>
            </div>
          ) : (() => {
            let filtered = membreTierFilter === 'all' ? membreContacts : membreContacts.filter(c => c.tier === membreTierFilter)
            if (membreSecteurFilter.length > 0) {
              const wantsNull = membreSecteurFilter.includes('__null__')
              const realSecteurs = membreSecteurFilter.filter(s => s !== '__null__')
              filtered = filtered.filter(c =>
                (wantsNull && !c.secteur_digi) ||
                (c.secteur_digi !== null && realSecteurs.includes(c.secteur_digi))
              )
            }
            const aTraiter = filtered.filter(c => !c.niveau_de_relation || c.niveau_de_relation === 'Non renseigné').length
            const tierCounts = { 'Tier 1': 0, 'Tier 2': 0, 'Tier 3': 0, 'Hors-Tier': 0, 'Sans tier': 0 }
            for (const c of membreContacts) {
              if (c.tier && c.tier in tierCounts) tierCounts[c.tier as keyof typeof tierCounts]++
              else tierCounts['Sans tier']++
            }
            return (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={membreTierFilter} onValueChange={(v) => { if (v) setMembreTierFilter(v) }}>
                  <SelectTrigger className="w-[200px]">
                    <SelectValue>{membreTierFilter === 'all' ? 'Tous les tiers' : membreTierFilter}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tous les tiers ({totalMembreContacts ?? membreContacts.length})</SelectItem>
                    {Object.entries(tierCounts).filter(([, n]) => n > 0).map(([t, n]) => (
                      <SelectItem key={t} value={t}>{t} ({n})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <SecteurMultiSelect
                  values={membreSecteurFilter}
                  onChange={(v) => setMembreSecteurFilter(v)}
                  activeClass="border-primary bg-primary/10 text-primary"
                />

                <p className="text-sm text-muted-foreground">
                  {filtered.length} contact{filtered.length > 1 ? 's' : ''}
                  {totalMembreContacts !== null && totalMembreContacts > membreContacts.length && membreTierFilter === 'all' && membreSecteurFilter.length === 0 && (
                    <span className="ml-1 text-muted-foreground/60">(sur {totalMembreContacts} au total)</span>
                  )}
                </p>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={filtered.length === 0}
                  onClick={() => {
                    const membreName = allMembres.find(m => m.id === selectedMembre)?.full_name ?? 'membre'
                    const ws = XLSX.utils.json_to_sheet(filtered.map(c => ({
                      'Prénom': c.first_name,
                      'Nom': c.last_name,
                      'Poste': c.position,
                      'Entreprise': c.company_name,
                      'Secteur': c.secteur_digi,
                      'Tier': c.tier,
                      'Relation': c.niveau_de_relation,
                      'Statut': c.statut_contact,
                      'Score': c.scoring,
                    })))
                    const wb = XLSX.utils.book_new()
                    XLSX.utils.book_append_sheet(wb, ws, 'Contacts')
                    const suffix = membreSecteurFilter.length > 0 ? `_${membreSecteurFilter.join('-')}` : ''
                    XLSX.writeFile(wb, `contacts_${membreName.replace(/\s+/g, '_')}${suffix}.xlsx`)
                  }}
                >
                  <Download className="h-3.5 w-3.5 mr-1.5" />
                  Export Excel
                </Button>

                {aTraiter > 0 && (
                  <div className="flex items-center gap-2 ml-auto flex-wrap justify-end">
                    <Badge variant="destructive">
                      {aTraiter} à qualifier
                    </Badge>
                    {(() => {
                      const membre = allMembres.find(m => m.id === selectedMembre)
                      if (!membre?.slack_user_id) return null
                      const nudgeBlocked = isWithin24h(membre.last_slack_nudge_at)
                      return (
                        <>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={nudgeBlocked || sendingSlack || slackSent}
                          title={nudgeBlocked ? 'Relance possible dans 24h' : undefined}
                          onClick={async () => {
                            setSendingSlack(true)
                            try {
                              const appUrl = APP_URL + '/membres'
                              await supabase.functions.invoke('send-slack-notification', {
                                body: {
                                  slack_user_id: membre.slack_user_id,
                                  message: `Salut ${membre.full_name.split(' ')[0]}, tu as ${aTraiter} contact${aTraiter > 1 ? 's' : ''} dont la relation est à qualifier. Merci de mettre à jour tes relations sur ${appUrl}`,
                                },
                              })
                              const nudgeAt = new Date().toISOString()
                              await supabase.from('membres_digilityx').update({ last_slack_nudge_at: nudgeAt }).eq('id', selectedMembre)
                              queryClient.setQueryData<MemberItem[]>(['membres-list'], old => old?.map(a => a.id === selectedMembre ? { ...a, last_slack_nudge_at: nudgeAt } : a) ?? [])
                              setSlackSent(true)
                              setTimeout(() => setSlackSent(false), 5000)
                            } finally {
                              setSendingSlack(false)
                            }
                          }}
                        >
                          {sendingSlack ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                          ) : (
                            <img src="/slack-logo.jpg" alt="Slack" className="h-4 w-4 mr-1.5 rounded-sm" />
                          )}
                          {slackSent ? 'Envoyé !' : 'Relancer sur Slack'}
                        </Button>
                        <span className="text-xs text-muted-foreground">
                          {relativeTime(membre.last_slack_nudge_at)}
                        </span>
                        </>
                      )
                    })()}
                  </div>
                )}
              </div>
              <div className="rounded-lg border border-border bg-card shadow-sm overflow-x-auto">
                <Table className="table-fixed w-full">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[30%]">Contact</TableHead>
                      <TableHead className="w-[25%]">Entreprise</TableHead>
                      <TableHead className="w-[20%]">Relation</TableHead>
                      <TableHead className="w-[15%]">Statut</TableHead>
                      <TableHead className="w-[10%] text-center">Score</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map(c => (
                      <TableRow key={c.id} className={!c.niveau_de_relation || c.niveau_de_relation === 'Non renseigné' ? 'bg-amber-50/50 dark:bg-amber-950/10' : ''}>
                        <TableCell>
                          <Link to={`/contacts?contact=${c.id}`} className="hover:underline">
                            <p className="font-medium text-sm truncate">{c.first_name} {c.last_name}</p>
                            <p className="text-xs text-muted-foreground truncate">{c.position ?? '—'}</p>
                          </Link>
                        </TableCell>
                        <TableCell className="text-sm truncate max-w-0">{c.company_name ?? '—'}</TableCell>
                        <TableCell>
                          {c.niveau_de_relation && c.niveau_de_relation !== 'Non renseigné' ? (
                            <Badge
                              variant="outline"
                              title={NIVEAU_RELATION_DESCRIPTIONS[c.niveau_de_relation as NiveauRelation] ?? ''}
                            >
                              {c.niveau_de_relation}
                            </Badge>
                          ) : <Badge variant="destructive" className="text-xs">À qualifier</Badge>}
                        </TableCell>
                        <TableCell>
                          {c.statut_contact ? (
                            <Badge variant="secondary">{c.statut_contact}</Badge>
                          ) : <span className="text-xs text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="text-center">
                          <span className={`text-sm font-medium ${c.scoring >= 70 ? 'text-emerald-600' : c.scoring >= 40 ? 'text-amber-600' : 'text-muted-foreground'}`}>
                            {c.scoring}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
            )
          })()}
        </div>
      ) : isLoading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          {tab === 'owner' && (
            <div className="flex items-center gap-2">
              <select
                value={ownerStatutFilter}
                onChange={e => setOwnerStatutFilter(e.target.value)}
                className="h-8 rounded-md border border-input bg-transparent px-2 text-sm text-foreground outline-none focus-visible:border-ring"
              >
                <option value="all">Tous les statuts</option>
                {STATUTS_CONTACT.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select
                value={ownerPoleFilter}
                onChange={e => { setOwnerPoleFilter(e.target.value); setOwnerMemberFilter('all') }}
                className="h-8 rounded-md border border-input bg-transparent px-2 text-sm text-foreground outline-none focus-visible:border-ring"
              >
                <option value="all">Tous les pôles</option>
                {POLES.map(po => (
                  <option key={po} value={po}>{po}</option>
                ))}
                <option value="none">Sans pôle</option>
              </select>
              <select
                value={ownerMemberFilter}
                onChange={e => setOwnerMemberFilter(e.target.value)}
                className="h-8 rounded-md border border-input bg-transparent px-2 text-sm text-foreground outline-none focus-visible:border-ring"
              >
                <option value="all">Tous les owners</option>
                {allMembres.filter(m => ownerPoleFilter === 'all' || (ownerPoleFilter === 'none' ? !m.pole : m.pole === ownerPoleFilter)).map(m => (
                  <option key={m.id} value={m.id}>{m.full_name}</option>
                ))}
              </select>
            </div>
          )}
          {tab === 'tier' && (() => {
            const eligible = tierStats.filter(m => {
              if (m.unqualifiedTier1 === 0) return false
              const info = allMembres.find(a => a.id === m.id)
              return info?.slack_user_id && !isWithin24h(info.last_slack_nudge_at)
            })
            return (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTierOnlyUnqualified(v => !v)}
                  className={`inline-flex items-center gap-1.5 h-8 rounded-lg border px-3 text-sm transition-colors ${
                    tierOnlyUnqualified
                      ? 'border-destructive bg-destructive/10 text-destructive'
                      : 'border-input bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  À qualifier T1 uniquement
                </button>
                {eligible.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkSending}
                    onClick={async () => {
                      if (!window.confirm(`Envoyer une relance Slack à ${eligible.length} membre${eligible.length > 1 ? 's' : ''} ?`)) return
                      setBulkSending(true)
                      setBulkProgress({ done: 0, total: eligible.length })
                      const appUrl = APP_URL + '/membres'
                      for (let i = 0; i < eligible.length; i++) {
                        const m = eligible[i]
                        const info = allMembres.find(a => a.id === m.id)!
                        try {
                          await supabase.functions.invoke('send-slack-notification', {
                            body: {
                              slack_user_id: info.slack_user_id,
                              message: `Salut ${m.full_name.split(' ')[0]}, tu as ${m.unqualifiedTier1} contact${m.unqualifiedTier1 > 1 ? 's' : ''} Tier 1 dont la relation est à qualifier. Merci de mettre à jour tes relations sur ${appUrl}`,
                            },
                          })
                          const nudgeAt = new Date().toISOString()
                          await supabase.from('membres_digilityx').update({ last_slack_nudge_at: nudgeAt }).eq('id', m.id)
                          queryClient.setQueryData<MemberItem[]>(['membres-list'], old => old?.map(a => a.id === m.id ? { ...a, last_slack_nudge_at: nudgeAt } : a) ?? [])
                        } catch { /* continue on error */ }
                        setBulkProgress({ done: i + 1, total: eligible.length })
                      }
                      setBulkSending(false)
                      setTimeout(() => setBulkProgress(null), 4000)
                    }}
                    className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-input bg-transparent px-3 text-sm hover:bg-accent disabled:opacity-50 transition-colors"
                  >
                    {bulkSending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {bulkProgress?.done}/{bulkProgress?.total}
                      </>
                    ) : bulkProgress && !bulkSending ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        {bulkProgress.total} envoyés
                      </>
                    ) : (
                      <>
                        <img src="/slack-logo.jpg" alt="Slack" className="h-3.5 w-3.5 rounded-sm" />
                        Relancer les {eligible.length}
                      </>
                    )}
                  </button>
                )}
              </div>
            )
          })()}
          <div className="rounded-lg border border-border bg-card shadow-sm">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Membre</TableHead>
                    {tab !== 'owner' && <TableHead className="text-center w-[90px] whitespace-nowrap">{`Total ${label}`}</TableHead>}
                    {tab === 'owner' ? (
                      <>
                        <TableHead className="text-center text-xs">Sélectionné</TableHead>
                        <TableHead className="text-center text-xs font-semibold whitespace-nowrap border-l-2 border-border bg-muted/50">Total Contacts activés</TableHead>
                        {STATUTS_CONTACT.filter(s => s !== 'Sélectionné').map(s => (
                          <TableHead key={s} className="text-center text-xs">{s}</TableHead>
                        ))}
                      </>
                    ) : (
                      statuts.map(s => (
                        <TableHead key={s} className="text-center text-xs">{s}</TableHead>
                      ))
                    )}
                    {tab === 'tier' && <TableHead className="text-center text-xs">À qualifier T1</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.filter(m => m.total > 0 && (!tierOnlyUnqualified || m.unqualifiedTier1 > 0) && (tab !== 'owner' || (ownerMemberFilter === 'all' || m.id === ownerMemberFilter)) && (tab !== 'owner' || ownerPoleFilter === 'all' || (ownerPoleFilter === 'none' ? !m.pole : m.pole === ownerPoleFilter)) && (tab !== 'owner' || ownerStatutFilter === 'all' || (m.byStatut[ownerStatutFilter] ?? 0) > 0)).map(m => (
                    <React.Fragment key={m.id}>
                    <TableRow>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          {tab === 'owner' && (ownerStatutFilter === 'all' ? Object.values(m.byStatut).some(v => v > 0) : (m.byStatut[ownerStatutFilter] ?? 0) > 0) ? (
                            <button
                              type="button"
                              onClick={async () => {
                                setExpandedOwners(prev => {
                                  const next = new Set(prev)
                                  if (next.has(m.id)) { next.delete(m.id); return next }
                                  next.add(m.id)
                                  return next
                                })
                                if (ownerContactsCache[m.id]) return
                                setLoadingOwnerContacts(true)
                                const { data } = await supabase
                                  .rpc('get_owner_a_contacter_contacts', { p_owner_id: m.id })
                                setOwnerContactsCache(prev => ({ ...prev, [m.id]: data ?? [] }))
                                setLoadingOwnerContacts(false)
                              }}
                              className="flex items-center gap-1.5 hover:text-primary transition-colors group"
                            >
                              <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${expandedOwners.has(m.id) ? 'rotate-180' : ''}`} />
                              <span>{m.full_name}</span>
                            </button>
                          ) : (
                            <span>{m.full_name}</span>
                          )}
                        </div>
                      </TableCell>
                      {tab !== 'owner' && (
                        <TableCell className="text-center w-[80px]">
                          <span className="font-bold">{m.total}</span>
                        </TableCell>
                      )}
                      {tab === 'owner' ? (
                        <>
                          <TableCell className="text-center">
                            {m.byStatut['Sélectionné'] > 0 ? <span className="text-sm font-medium">{m.byStatut['Sélectionné']}</span> : <span className="text-xs text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell className="text-center border-l-2 border-border bg-muted/30">
                            {(() => {
                              const ACTIVES = ['À contacter', 'Contacté', 'Rdv pris', 'Intéressé']
                              const t = ACTIVES.reduce((acc, s) => acc + (m.byStatut[s] ?? 0), 0)
                              return t > 0 ? <span className="text-sm font-semibold">{t}</span> : <span className="text-xs text-muted-foreground">—</span>
                            })()}
                          </TableCell>
                          {STATUTS_CONTACT.filter(s => s !== 'Sélectionné').map(s => (
                            <TableCell key={s} className="text-center">
                              {m.byStatut[s] > 0 ? <span className="text-sm font-medium">{m.byStatut[s]}</span> : <span className="text-xs text-muted-foreground">—</span>}
                            </TableCell>
                          ))}
                        </>
                      ) : (
                        statuts.map(s => (
                          <TableCell key={s} className="text-center">
                            {m.byStatut[s] > 0 ? (
                              <span className="text-sm font-medium">{m.byStatut[s]}</span>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        ))
                      )}
                      {tab === 'tier' && (
                        <TableCell className="text-center">
                          {m.unqualifiedTier1 > 0 ? (
                            <div className="flex flex-col items-center gap-1">
                              <div className="flex items-center gap-2">
                              <Badge variant="destructive" className="text-xs tabular-nums">
                                {m.unqualifiedTier1}
                              </Badge>
                              {m.totalTier1 > 0 && m.unqualifiedTier1 === m.totalTier1 && (
                                <AlertTriangle className="h-3.5 w-3.5 text-orange-500 shrink-0" aria-label="Aucun contact T1 qualifié" />
                              )}
                              {(() => {
                                const membreInfo = allMembres.find(a => a.id === m.id)
                                if (!membreInfo?.slack_user_id) return null
                                const state = tierSlackState[m.id]
                                const blocked = isWithin24h(membreInfo.last_slack_nudge_at)
                                return (
                                  <button
                                    type="button"
                                    disabled={blocked || state === 'sending' || state === 'sent'}
                                    title={blocked ? 'Relance possible dans 24h' : state === 'sent' ? 'Message envoyé !' : 'Relancer sur Slack'}
                                    className="inline-flex items-center gap-1 rounded-md border border-input px-2 py-0.5 text-xs hover:bg-accent disabled:opacity-50 transition-colors"
                                    onClick={async () => {
                                      setTierSlackState(prev => ({ ...prev, [m.id]: 'sending' }))
                                      try {
                                        const appUrl = APP_URL + '/membres'
                                        await supabase.functions.invoke('send-slack-notification', {
                                          body: {
                                            slack_user_id: membreInfo.slack_user_id,
                                            message: `Salut ${m.full_name.split(' ')[0]}, tu as ${m.unqualifiedTier1} contact${m.unqualifiedTier1 > 1 ? 's' : ''} Tier 1 dont la relation est à qualifier. Merci de mettre à jour tes relations sur ${appUrl}`,
                                          },
                                        })
                                        const nudgeAt = new Date().toISOString()
                                        await supabase.from('membres_digilityx').update({ last_slack_nudge_at: nudgeAt }).eq('id', m.id)
                                        queryClient.setQueryData<MemberItem[]>(['membres-list'], old => old?.map(a => a.id === m.id ? { ...a, last_slack_nudge_at: nudgeAt } : a) ?? [])
                                        setTierSlackState(prev => ({ ...prev, [m.id]: 'sent' }))
                                        setTimeout(() => setTierSlackState(prev => {
                                          const next = { ...prev }
                                          delete next[m.id]
                                          return next
                                        }), 5000)
                                      } catch {
                                        setTierSlackState(prev => {
                                          const next = { ...prev }
                                          delete next[m.id]
                                          return next
                                        })
                                      }
                                    }}
                                  >
                                    {state === 'sending' ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : state === 'sent' ? (
                                      <Check className="h-3 w-3 text-emerald-600" />
                                    ) : (
                                      <img src="/slack-logo.jpg" alt="Slack" className="h-3.5 w-3.5 rounded-sm" />
                                    )}
                                    {state === 'sent' ? 'Envoyé' : 'Relancer'}
                                  </button>
                                )
                              })()}
                              </div>
                              <span className="text-xs text-muted-foreground">
                                {relativeTime(allMembres.find(a => a.id === m.id)?.last_slack_nudge_at ?? null)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-emerald-600">✓</span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                    {tab === 'owner' && expandedOwners.has(m.id) && (
                      loadingOwnerContacts && !ownerContactsCache[m.id] ? (
                        <TableRow className="bg-muted/30">
                          <TableCell colSpan={statuts.length + 3} className="text-center py-4">
                            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground inline" />
                          </TableCell>
                        </TableRow>
                      ) : (ownerContactsCache[m.id] ?? []).filter(c => ownerStatutFilter !== 'all' ? c.statut_contact === ownerStatutFilter : c.statut_contact !== null).length === 0 ? (
                        <TableRow className="bg-muted/30">
                          <TableCell colSpan={statuts.length + 3} className="text-center text-xs text-muted-foreground py-4">Aucun contact trouvé.</TableCell>
                        </TableRow>
                      ) : (
                        (ownerContactsCache[m.id] ?? [])
                          .filter(c => ownerStatutFilter !== 'all' ? c.statut_contact === ownerStatutFilter : c.statut_contact !== null)
                          .map(c => {
                            const owner = allMembres.find(a => a.id === m.id)
                            const relanceDate = c.last_message_sent_at ?? contactRelanceDates[c.id] ?? null
                            return (
                              <TableRow key={c.id} className="bg-muted/20 hover:bg-muted/30">
                                <TableCell>
                                  <Link to={`/contacts?contact=${c.id}`} className="font-medium text-sm hover:underline">
                                    {c.first_name} {c.last_name}
                                  </Link>
                                  <div className="flex flex-col gap-0.5 mt-0.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-xs text-muted-foreground">{c.position ?? '—'} · {c.company_name ?? '—'}</span>
                                      {c.niveau_de_relation && c.niveau_de_relation !== 'Non renseigné' && (
                                        <Badge variant="outline" className="text-xs">{c.niveau_de_relation}</Badge>
                                      )}
                                      {c.tier && (
                                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${ c.tier === 'Tier 1' ? 'bg-[#050d2b] text-white' : c.tier === 'Tier 2' ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300' : c.tier === 'Tier 3' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-muted text-muted-foreground'}`}>{c.tier}</span>
                                      )}
                                      <span className={`text-xs font-medium ${c.scoring >= 70 ? 'text-emerald-600' : c.scoring >= 40 ? 'text-amber-600' : 'text-muted-foreground'}`}>
                                        {c.scoring} pts
                                      </span>
                                    </div>
                                    {c.account_manager_name && (
                                      <span className="text-xs text-muted-foreground">AM : <span className="font-medium text-foreground">{c.account_manager_name}</span></span>
                                    )}
                                  </div>
                                </TableCell>
                                {/* Sélectionné */}
                                <TableCell className="text-center">
                                  {c.statut_contact === 'Sélectionné' ? (
                                    <div className="flex flex-col items-center gap-1">
                                      <Badge className={`text-xs ${STATUT_CONTACT_CLASS['Sélectionné'] ?? 'bg-muted text-muted-foreground'}`}>Sélectionné</Badge>
                                      {(() => {
                                        if (relanceDate) {
                                          return (
                                            <div className="flex flex-col items-center gap-0.5">
                                              <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                                                <Check className="h-3 w-3" /> Message envoyé
                                              </span>
                                              <span className="text-xs text-muted-foreground">{relativeTime(relanceDate)}</span>
                                            </div>
                                          )
                                        }
                                        return (
                                          <button
                                            type="button"
                                            onClick={() => setContactSlackPreview({ contact: c, ownerId: m.id, message: buildContactSlackMessage(owner?.full_name ?? '', c) })}
                                            className="inline-flex items-center gap-1 rounded-md border border-input px-2 py-0.5 text-xs hover:bg-accent transition-colors"
                                          >
                                            Message à envoyer
                                          </button>
                                        )
                                      })()}
                                    </div>
                                  ) : null}
                                </TableCell>
                                {/* Total Contacts activés */}
                                <TableCell className="border-l-2 border-border bg-muted/30" />
                                {/* Remaining statuts */}
                                {STATUTS_CONTACT.filter(s => s !== 'Sélectionné').map(s => (
                                  <TableCell key={s} className="text-center">
                                    {c.statut_contact === s ? (
                                      <div className="flex flex-col items-center gap-1">
                                        <Badge className={`text-xs ${STATUT_CONTACT_CLASS[s] ?? 'bg-muted text-muted-foreground'}`}>{s}</Badge>
                                        {c.statut_contact_changed_at && (
                                          <span className="text-xs text-muted-foreground">{relativeTime(c.statut_contact_changed_at)}</span>
                                        )}
                                      </div>
                                    ) : null}
                                  </TableCell>
                                ))}
                              </TableRow>
                            )
                          })
                      )
                    )}
                    </React.Fragment>
                  ))}
                  {stats.filter(m => m.total === 0).length > 0 && (
                    <TableRow>
                      <TableCell colSpan={statuts.length + 2 + (tab === 'tier' ? 1 : 0) + (tab === 'owner' ? 1 : 0)} className="text-center text-sm text-muted-foreground py-3">
                        {stats.filter(m => m.total === 0).length} membres sans {label}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
          </div>

        </>
      )}
    </div>

      {/* Modal prévisualisation message Slack contact */}
      {contactSlackPreview && (() => {
        const owner = allMembres.find(a => a.id === contactSlackPreview.ownerId)
        return (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setContactSlackPreview(null)}>
            <div className="bg-background rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
              <div className="px-6 pt-5 pb-4 border-b">
                <h2 className="text-base font-semibold">Aperçu du message Slack</h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Sera envoyé à <span className="font-medium text-foreground">{owner?.full_name}</span>
                </p>
              </div>
              <div className="flex-1 overflow-y-auto p-6">
                {(() => {
                  const c = contactSlackPreview.contact
                  const ownerFirst = owner?.full_name?.split(' ')[0] ?? ''
                  const contactFull = [c.first_name, c.last_name].filter(Boolean).join(' ')
                  const contactFirst = c.first_name ?? contactFull
                  const relation = c.niveau_de_relation && c.niveau_de_relation !== 'Non renseigné' ? c.niveau_de_relation : 'contact'
                  const poste = c.position ?? 'professionnel·le'
                  const entreprise = c.company_name ?? 'son entreprise'
                  const am = c.account_manager_name ?? "l'Account Manager"
                  const bold = (v: string) => <strong className="font-semibold text-foreground">{v}</strong>
                  const vars = [ownerFirst, contactFull, relation, poste, entreprise, am, contactFirst]
                  const parts: React.ReactNode[] = []
                  let remaining = contactSlackPreview.message
                  let key = 0
                  const processedVars = new Set<string>()
                  while (remaining.length > 0) {
                    let earliest = -1
                    let earliestVar = ''
                    for (const v of vars) {
                      if (!v || processedVars.has(v)) continue
                      const idx = remaining.indexOf(v)
                      if (idx !== -1 && (earliest === -1 || idx < earliest)) {
                        earliest = idx
                        earliestVar = v
                      }
                    }
                    if (earliest === -1) { parts.push(<React.Fragment key={key++}>{remaining}</React.Fragment>); break }
                    if (earliest > 0) parts.push(<React.Fragment key={key++}>{remaining.slice(0, earliest)}</React.Fragment>)
                    parts.push(<React.Fragment key={key++}>{bold(earliestVar)}</React.Fragment>)
                    remaining = remaining.slice(earliest + earliestVar.length)
                  }
                  return (
                    <div className="text-sm border rounded-lg p-4 bg-muted/30 leading-relaxed whitespace-pre-wrap font-mono min-h-[340px]">
                      {parts}
                    </div>
                  )
                })()}
              </div>
              <div className="px-6 py-4 border-t flex items-center justify-between gap-3">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-accent transition-colors"
                  onClick={() => navigator.clipboard.writeText(contactSlackPreview.message)}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copier
                </button>
                <div className="flex items-center gap-3">
                  <Button variant="outline" onClick={() => setContactSlackPreview(null)}>Annuler</Button>
                  <Button
                    disabled={markingRelance}
                    onClick={async () => {
                      setMarkingRelance(true)
                      try {
                        const nudgeAt = new Date().toISOString()
                        await supabase.from('contacts').update({ last_message_sent_at: nudgeAt }).eq('id', contactSlackPreview.contact.id)
                        setOwnerContactsCache(prev => ({
                          ...prev,
                          [contactSlackPreview.ownerId]: (prev[contactSlackPreview.ownerId] ?? []).map(c =>
                            c.id === contactSlackPreview.contact.id ? { ...c, last_message_sent_at: nudgeAt } : c
                          ),
                        }))
                        setContactSlackPreview(null)
                      } finally {
                        setMarkingRelance(false)
                      }
                    }}
                  >
                    {markingRelance
                      ? <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      : <Check className="h-4 w-4 mr-2" />
                    }
                    Marquer comme envoyé
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}
    </>
  )
}
