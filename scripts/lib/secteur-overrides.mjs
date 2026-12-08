/**
 * secteur-overrides.mjs — règles par NOM d'entreprise, communes aux scripts d'import.
 * Source : fichier corrections_secteurs_2026-12-08.xlsx (décisions validées le 08/12/2026).
 *
 *  - FAKE_ENTITIES : fausses entités (pas des entreprises) -> hors_cible à l'import.
 *  - PRESCRIPTEURS : fonds / réseaux / cabinets prescripteurs (Prescripteur = Oui) -> secteur
 *    « [Secteur] - Prescripteur » imposé, quel que soit le libellé d'industrie LinkedIn.
 *    Les fiches « Prescripteur = Non » du fichier ne sont pas automatisées (relecture manuelle).
 */

export function normalizeName(name) {
  return String(name ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

const FAKE_ENTITIES = new Set([
  'No-company. (Self-employed.)', 'Independent', 'Freelance Insider', 'SEO',
  'Various Companies', 'Private company',
].map(normalizeName))

export function isFakeEntity(name) {
  return FAKE_ENTITIES.has(normalizeName(name))
}

const PRESCRIPTEURS_LIST = [
  ['Bpifrance', 'BAF - Prescripteur'],
  ['Eurazeo', 'BAF - Prescripteur'],
  ['Siparex', 'BAF - Prescripteur'],
  ['IK Partners', 'BAF - Prescripteur'],
  ['Keensight Capital', 'BAF - Prescripteur'],
  ['Andera Partners', 'BAF - Prescripteur'],
  ['Arkéa Capital', 'BAF - Prescripteur'],
  ['KKR', 'BAF - Prescripteur'],
  ['Astorg', 'BAF - Prescripteur'],
  ['Oakley Capital', 'BAF - Prescripteur'],
  ['Abenex', 'BAF - Prescripteur'],
  ['Tikehau Capital (private equity)', 'BAF - Prescripteur'],
  ['Omnes Capital', 'BAF - Prescripteur'],
  ['Permira', 'BAF - Prescripteur'],
  ['H.I.G. Europe', 'BAF - Prescripteur'],
  ['NCI (Normandie Capital Investissement)', 'BAF - Prescripteur'],
  ['Summit Partners', 'BAF - Prescripteur'],
  ['Stratexio', 'Organisations & Réseaux - Prescripteur'],
  ['SNITEM', 'Organisations & Réseaux - Prescripteur'],
  ['France Assureurs', 'Organisations & Réseaux - Prescripteur'],
  ['HTI Executive Search (Healthcare & Technology International)', 'Recrutement - Prescripteur'],
  ['Les Entrepreneurs et Dirigeants Chrétiens (Les EDC)', 'Organisations & Réseaux - Prescripteur'],
  ['Leem (Les Entreprises du Médicament)', 'Organisations & Réseaux - Prescripteur'],
  ['FBF (Fédération Bancaire Française)', 'Organisations & Réseaux - Prescripteur'],
  ['METI (Mouvement des ETI)', 'Organisations & Réseaux - Prescripteur'],
  ['CIGREF', 'Organisations & Réseaux - Prescripteur'],
  ['Medicen Paris Region', 'Organisations & Réseaux - Prescripteur'],
  ['Finance Innovation', 'Organisations & Réseaux - Prescripteur'],
  ['AFG (Association Française de la Gestion financière)', 'Organisations & Réseaux - Prescripteur'],
  ['ROAM (Réunion des Organismes d\'Assurance Mutuelle)', 'Organisations & Réseaux - Prescripteur'],
  ['Mutualité Française (FNMF)', 'Organisations & Réseaux - Prescripteur'],
  ['CTIP (Centre Technique des Institutions de Prévoyance)', 'Organisations & Réseaux - Prescripteur'],
  ['ASF (Association française des Sociétés Financières)', 'Organisations & Réseaux - Prescripteur'],
  ['Planète CSCA', 'Organisations & Réseaux - Prescripteur'],
  ['Paris Europlace', 'Organisations & Réseaux - Prescripteur'],
  ['AMRAE', 'Organisations & Réseaux - Prescripteur'],
  ['FHP (Fédération de l\'Hospitalisation Privée)', 'Organisations & Réseaux - Prescripteur'],
  ['Croissance Plus', 'Organisations & Réseaux - Prescripteur'],
]

const PRESCRIPTEURS = new Map(PRESCRIPTEURS_LIST.map(([n, s]) => [normalizeName(n), s]))

export function prescripteurSecteur(name) {
  return PRESCRIPTEURS.get(normalizeName(name)) ?? null
}
