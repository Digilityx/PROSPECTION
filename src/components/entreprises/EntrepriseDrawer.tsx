import { useState, useEffect, useRef } from 'react'
import { ExternalLink, Save, Loader2, X, Search } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { Drawer, FieldGroup, SelectField } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { useSupabaseQuery } from '@/lib/hooks/use-supabase'
import { computeTier } from '@/lib/scoring/compute-tier'
import { isValidGoogleDocUrl } from '@/components/SignalAffaire'
import type {
  Entreprise, SecteurDigi, CompanyTypology,
} from '@/lib/types'

const TYPOLOGIES: CompanyTypology[] = ['Grand Groupe', 'ETI', 'PME', 'TPE', 'Startup']
const SECTEURS: SecteurDigi[] = [
  'Pharma/Santé', 'BAF', 'Éducation & Formation', 'Hôtellerie, Restauration & Loisirs',
  'Technologie & IT', 'Prestations aux entreprises', 'Media & Communication', 'Recrutement',
  'Commerce de Détail', 'Luxe', 'Services aux Consommateurs', 'Organisations & Réseaux', 'Agroalimentaire & Biens de consommation', 'Industrie & Énergie',
  'Transports & Logistique', 'Immobilier & Construction', 'Administrations & Organisations publiques/non lucratives', 'Concurrent',
  'BAF - Prescripteur', 'Organisations & Réseaux - Prescripteur', 'Recrutement - Prescripteur', 'Administrations & Organisations publiques/non lucratives - Prescripteur', 'Technologie & IT - Prescripteur',
]

interface MembreOption { id: string; full_name: string }
interface EntrepriseOption { id: string; company_name: string }

interface Props {
  entreprise: Entreprise | null
  onClose: () => void
  onSaved: () => void
}

export function EntrepriseDrawer({ entreprise, onClose, onSaved }: Props) {
  const [typology, setTypology] = useState<string | null>(null)
  const [secteur, setSecteur] = useState<string | null>(null)
  const [accountManager, setAccountManager] = useState<string | null>(null)
  const [parentCompanyId, setParentCompanyId] = useState<string | null>(null)
  const [parentCompanyName, setParentCompanyName] = useState<string | null>(null)
  const [isParentEntity, setIsParentEntity] = useState(false)
  const [sourceAcquisition, setSourceAcquisition] = useState<string | null>(null)
  const [horsCible, setHorsCible] = useState(false)
  const [googleDocUrl, setGoogleDocUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // Search parent company
  const [parentSearch, setParentSearch] = useState('')
  const [parentResults, setParentResults] = useState<EntrepriseOption[]>([])
  const [showParentResults, setShowParentResults] = useState(false)
  const parentSearchRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (parentSearch.trim().length < 2) { setParentResults([]); return }
    const timeout = setTimeout(async () => {
      const { data } = await supabase
        .from('entreprises')
        .select('id, company_name')
        .ilike('company_name', `%${parentSearch.trim()}%`)
        .eq('is_parent_entity', true)
        .neq('id', entreprise?.id ?? '')
        .order('company_name')
        .limit(10)
      setParentResults(data ?? [])
      setShowParentResults(true)
    }, 300)
    return () => clearTimeout(timeout)
  }, [parentSearch, entreprise?.id])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (parentSearchRef.current && !parentSearchRef.current.contains(e.target as Node)) {
        setShowParentResults(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const { data: membres } = useSupabaseQuery<MembreOption[]>(
    () => supabase.from('membres_digilityx').select('id, full_name').eq('actif', true).in('role', ['account_manager', 'admin']).order('full_name')
  )

  // Auto-compute tier from typology + secteur
  const computed = computeTier(
    typology as CompanyTypology | null,
    secteur as SecteurDigi | null,
  )

  useEffect(() => {
    if (entreprise) {
      setTypology(entreprise.company_typology)
      setSecteur(entreprise.secteur_digi)
      setAccountManager(entreprise.account_manager_id)
      setParentCompanyId(entreprise.parent_company_id)
      setIsParentEntity(entreprise.is_parent_entity)
      setSourceAcquisition(entreprise.source_acquisition)
      setHorsCible(entreprise.hors_cible ?? false)
      setGoogleDocUrl(entreprise.google_doc_url ?? '')
      setParentSearch('')
      setParentCompanyName(null)
      // Fetch parent name if exists
      if (entreprise.parent_company_id) {
        supabase
          .from('entreprises')
          .select('company_name')
          .eq('id', entreprise.parent_company_id)
          .single()
          .then(({ data }) => { if (data) setParentCompanyName(data.company_name) })
      }
    }
  }, [entreprise])

  if (!entreprise) return null

  const hasChanges =
    typology !== entreprise.company_typology ||
    secteur !== entreprise.secteur_digi ||
    accountManager !== entreprise.account_manager_id ||
    parentCompanyId !== entreprise.parent_company_id ||
    isParentEntity !== entreprise.is_parent_entity ||
    sourceAcquisition !== entreprise.source_acquisition ||
    horsCible !== (entreprise.hors_cible ?? false) ||
    (googleDocUrl.trim() || null) !== (entreprise.google_doc_url ?? null)

  const docUrlInvalid = googleDocUrl.trim() !== '' && !isValidGoogleDocUrl(googleDocUrl)

  async function handleSave() {
    if (!entreprise) return
    if (docUrlInvalid) { setSaveError('Le lien doit commencer par https://docs.google.com/ ou https://drive.google.com/'); return }
    setSaving(true)
    setSaveError(null)
    const { error } = await supabase
      .from('entreprises')
      .update({
        company_typology: typology || null,
        hors_cible: horsCible,
        secteur_digi: secteur || null,
        account_manager_id: accountManager || null,
        parent_company_id: parentCompanyId || null,
        is_subsidiary: !!parentCompanyId,
        is_parent_entity: isParentEntity,
        source_acquisition: sourceAcquisition || null,
        google_doc_url: googleDocUrl.trim() || null,
      })
      .eq('id', entreprise.id)
    setSaving(false)
    if (error) { setSaveError(error.message); return }
    onSaved()
  }

  const membreOptions = (membres ?? []).map(m => ({ value: m.id, label: m.full_name }))

  return (
    <Drawer
      open={!!entreprise}
      onClose={onClose}
      title={entreprise.company_name}
      footer={
        <div className="space-y-2">
          {saveError && (
            <p className="text-xs text-red-600 dark:text-red-400 text-center">{saveError}</p>
          )}
          <Button
            onClick={handleSave}
            disabled={!hasChanges || saving || docUrlInvalid}
            className="w-full"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
            Enregistrer
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Info header */}
        <div className="rounded-lg bg-muted/50 p-4 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            {entreprise.company_employee_count && (
              <span className="text-sm text-muted-foreground">
                {entreprise.company_employee_count.toLocaleString('fr-FR')} employés
              </span>
            )}
          </div>
          {entreprise.company_location && (
            <p className="text-sm text-muted-foreground">{entreprise.company_location}</p>
          )}
          {entreprise.linkedin_industry && (
            <p className="text-sm text-muted-foreground">
              LinkedIn : {entreprise.linkedin_industry}
            </p>
          )}
          {entreprise.company_id_linkedin && (
            <a
              href={`https://www.linkedin.com/company/${entreprise.company_id_linkedin}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
            >
              Voir sur LinkedIn <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {entreprise.justification && (
            <p className="text-sm text-muted-foreground italic">{entreprise.justification}</p>
          )}
        </div>

        {/* Signal d'affaire */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">Signal d'affaire</h3>
          <FieldGroup label="Google Doc">
            <input
              type="url"
              value={googleDocUrl}
              onChange={e => setGoogleDocUrl(e.target.value)}
              placeholder="https://docs.google.com/document/d/…"
              className="h-8 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </FieldGroup>
          {docUrlInvalid && (
            <p className="text-xs text-red-600 dark:text-red-400">Lien Google Docs / Drive attendu (https://docs.google.com/… ou https://drive.google.com/…)</p>
          )}
          {entreprise.google_doc_url && (
            <a href={entreprise.google_doc_url} target="_blank" rel="noopener noreferrer"
               className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              Ouvrir le doc <ExternalLink className="h-3 w-3" />
            </a>
          )}
          <p className="text-xs text-muted-foreground">Visible sur la fiche et la liste de tous les contacts rattachés à cette entreprise.</p>
        </div>

        {/* Editable fields */}
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">Qualification</h3>

          <FieldGroup label="Typology">
            <SelectField
              value={typology}
              onChange={setTypology}
              options={TYPOLOGIES.map(t => ({ value: t, label: t }))}
              placeholder="— Non renseigné —"
            />
          </FieldGroup>

          <FieldGroup label="Secteur Digi">
            <SelectField
              value={secteur}
              onChange={setSecteur}
              options={SECTEURS.map(s => ({ value: s, label: s }))}
            />
          </FieldGroup>

          {/* ICP + Tier */}
          <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
            {!horsCible && (
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">ICP</span>
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                  computed.icp === 'Oui'
                    ? 'bg-green-500/15 text-green-700 dark:text-green-300'
                    : 'bg-muted text-muted-foreground'
                }`}>
                  {computed.icp}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Tier</span>
              <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                horsCible ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300' :
                computed.tier === 'Tier 1' ? 'bg-[#050d2b] text-white' :
                computed.tier === 'Tier 2' ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300' :
                computed.tier === 'Tier 3' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' :
                'bg-muted text-muted-foreground'
              }`}>
                {horsCible ? 'Hors cible' : computed.tier}
              </span>
            </div>
            {!horsCible && (
              <p className="text-xs text-muted-foreground italic">Calculé automatiquement depuis Typology + Secteur</p>
            )}
          </div>

          <FieldGroup label="Hors cible">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={horsCible}
                onChange={e => setHorsCible(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-[#050d2b]"
              />
              <span className="text-sm">Marquer cette entreprise comme hors cible</span>
            </label>
            {horsCible && (
              <p className="mt-1 text-xs text-muted-foreground italic">Le tier automatique est ignoré tant que cette case est cochée.</p>
            )}
          </FieldGroup>

        </div>

        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">Responsable</h3>

          <FieldGroup label="Account Manager">
            <SelectField
              value={accountManager}
              onChange={setAccountManager}
              options={membreOptions}
              placeholder="— Aucun AM —"
            />
          </FieldGroup>
        </div>

        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">Structure</h3>

          <FieldGroup label="Entité mère">
            {parentCompanyId ? (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
                <span className="text-sm flex-1 truncate">{parentCompanyName ?? parentCompanyId}</span>
                <button
                  type="button"
                  onClick={() => { setParentCompanyId(null); setParentCompanyName(null) }}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div ref={parentSearchRef} className="relative">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    type="text"
                    value={parentSearch}
                    onChange={e => setParentSearch(e.target.value)}
                    onFocus={() => parentResults.length > 0 && setShowParentResults(true)}
                    placeholder="Rechercher une entreprise mère..."
                    className="h-8 w-full rounded-lg border border-input bg-transparent pl-8 pr-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
                {showParentResults && parentResults.length > 0 && (
                  <div className="absolute z-50 mt-1 w-full rounded-lg border border-border bg-popover shadow-md max-h-48 overflow-y-auto">
                    {parentResults.map(e => (
                      <button
                        key={e.id}
                        type="button"
                        className="w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors"
                        onClick={() => {
                          setParentCompanyId(e.id)
                          setParentCompanyName(e.company_name)
                          setParentSearch('')
                          setShowParentResults(false)
                        }}
                      >
                        {e.company_name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </FieldGroup>

          <FieldGroup label="Entité mère (groupe)">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isParentEntity}
                onChange={e => setIsParentEntity(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-[#050d2b]"
              />
              <span className="text-sm">Cette entreprise est une entité mère</span>
            </label>
          </FieldGroup>
        </div>

        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">Acquisition</h3>
          <FieldGroup label="Source d'acquisition">
            <SelectField
              value={sourceAcquisition}
              onChange={setSourceAcquisition}
              options={[
                { value: 'Prospection', label: 'Prospection' },
                { value: 'Inbound', label: 'Inbound' },
                { value: 'Réseau', label: 'Réseau' },
                { value: 'Autre', label: 'Autre' },
              ]}
              placeholder="— Non renseigné —"
            />
          </FieldGroup>
        </div>

      </div>
    </Drawer>
  )
}
