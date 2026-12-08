/**
 * secteur-overrides.mjs — règles par NOM d'entreprise, communes aux scripts d'import.
 * Source : fichier corrections_secteurs_2026-12-08.xlsx (décisions validées le 08/12/2026).
 *
 *  - FAKE_ENTITIES : fausses entités (pas des entreprises) -> hors_cible à l'import.
 *  - PRESCRIPTEURS : fonds / réseaux / cabinets prescripteurs (Oui et Non) -> secteur
 *    « [Secteur] - Prescripteur » imposé, quel que soit le libellé d'industrie LinkedIn.
 *    Prescripteur = Non sur une fiche « - Prescripteur » -> hors_cible (hors ICP), décision du 08/12/2026.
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

// [nom, secteur imposé, Prescripteur ? (Oui/Non)] — noms du fichier + noms réels en base (alias).
// Sociétés de gestion (Amundi, Ofi Invest, Groupama AM, Swiss Life AM, Pictet AM, CBRE IM) : non listées, restent en BAF.
const PRESCRIPTEURS_LIST = [
  ['Bpifrance', 'BAF - Prescripteur', 'Oui'],
  ['Eurazeo', 'BAF - Prescripteur', 'Oui'],
  ['Siparex', 'BAF - Prescripteur', 'Oui'],
  ['IK Partners', 'BAF - Prescripteur', 'Oui'],
  ['Keensight Capital', 'BAF - Prescripteur', 'Oui'],
  ['Andera Partners', 'BAF - Prescripteur', 'Oui'],
  ['Arkéa Capital', 'BAF - Prescripteur', 'Oui'],
  ['KKR', 'BAF - Prescripteur', 'Oui'],
  ['Astorg', 'BAF - Prescripteur', 'Oui'],
  ['Oakley Capital', 'BAF - Prescripteur', 'Oui'],
  ['Abenex', 'BAF - Prescripteur', 'Oui'],
  ['Tikehau Capital (private equity)', 'BAF - Prescripteur', 'Oui'],
  ['IDIA Capital Investissement', 'BAF - Prescripteur', 'Non'],
  ['Omnes Capital', 'BAF - Prescripteur', 'Oui'],
  ['Permira', 'BAF - Prescripteur', 'Oui'],
  ['Partech', 'BAF - Prescripteur', 'Non'],
  ['Serena', 'BAF - Prescripteur', 'Non'],
  ['Elaia', 'BAF - Prescripteur', 'Non'],
  ['ISAI', 'BAF - Prescripteur', 'Non'],
  ['H.I.G. Europe', 'BAF - Prescripteur', 'Oui'],
  ['NCI (Normandie Capital Investissement)', 'BAF - Prescripteur', 'Oui'],
  ['Summit Partners', 'BAF - Prescripteur', 'Oui'],
  ['Seventure Partners', 'BAF - Prescripteur', 'Non'],
  ['Ring Capital', 'BAF', 'Non'],
  ['Kima Ventures', 'BAF', 'Non'],
  ['Antler', 'BAF', 'Non'],
  ['Paris Business Angels', 'Organisations & Réseaux', 'Non'],
  ['Go Capital', 'BAF', 'Non'],
  ['Orange Ventures', 'BAF', 'Non'],
  ['ALIAD (Air Liquide Venture Capital)', 'Industrie & Énergie', 'Non'],
  ['Extendam', 'BAF', 'Non'],
  ['APM Association Progrès du Management', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Stratexio', 'Organisations & Réseaux - Prescripteur', 'Oui'],
  ['CRA (Cédants et Repreneurs d\'Affaires)', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['CEC (Convention des Entreprises pour le Climat)', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['SNITEM', 'Organisations & Réseaux - Prescripteur', 'Oui'],
  ['France Assureurs', 'Organisations & Réseaux - Prescripteur', 'Oui'],
  ['France Biotech', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Fédération du Commerce Coopératif et Associé (FCA)', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Business France', 'Administrations & Organisations publiques/non lucratives - Prescripteur', 'Non'],
  ['CCI Paris Île-de-France', 'Administrations & Organisations publiques/non lucratives - Prescripteur', 'Non'],
  ['CCI France', 'Administrations & Organisations publiques/non lucratives - Prescripteur', 'Non'],
  ['HTI Executive Search (Healthcare & Technology International)', 'Recrutement - Prescripteur', 'Oui'],
  ['Grant Alexander Executive Search', 'Recrutement - Prescripteur', 'Non'],
  ['Elzéar Executive Search', 'Recrutement - Prescripteur', 'Non'],
  ['Quotacom', 'Recrutement - Prescripteur', 'Non'],
  ['VALTUS', 'Recrutement - Prescripteur', 'Non'],
  ['Reactive Executive', 'Recrutement - Prescripteur', 'Non'],
  ['ADEQUANCY', 'Recrutement - Prescripteur', 'Non'],
  ['Les Entrepreneurs et Dirigeants Chrétiens (Les EDC)', 'Organisations & Réseaux - Prescripteur', 'Oui'],
  ['Frenchfounders', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Réseau Entreprendre', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Réseau Entreprendre Paris', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Club Bootstrap', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Bpifrance Le Hub', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['numeum', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Alliance Digitale', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['FLUPA', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['ESSEC Alumni', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Paris&Co', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['makesense', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Legalcluster', 'Technologie & IT - Prescripteur', 'Non'],
  ['France Invest', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['AFG (Association Française de la Gestion financière)', 'Organisations & Réseaux - Prescripteur', 'Oui'],
  ['Unicancer', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Fédération Hospitalière de France (FHF)', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['ADEQUANCY | Management de transition', 'Recrutement - Prescripteur', 'Non'],
  ['AFG', 'Organisations & Réseaux - Prescripteur', 'Oui'],
  ['CCI Paris', 'Administrations & Organisations publiques/non lucratives - Prescripteur', 'Non'],
  ['Convention des Entreprises pour le Climat', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['Fédération Hospitalière de France', 'Organisations & Réseaux - Prescripteur', 'Non'],
  ['ISAI Gestion', 'BAF - Prescripteur', 'Non'],
  ['Reactive Executive - Leader en Interim Management', 'Recrutement - Prescripteur', 'Non'],
  ['Tikehau Capital', 'BAF - Prescripteur', 'Oui'],
  ['VALTUS - Leader Européen du Management de Transition', 'Recrutement - Prescripteur', 'Non'],
]

const PRESCRIPTEURS = new Map(PRESCRIPTEURS_LIST.map(([n, s, p]) => [normalizeName(n), { secteur: s, prescripteur: p }]))

export function prescripteurSecteur(name) {
  return PRESCRIPTEURS.get(normalizeName(name))?.secteur ?? null
}

/** Fiche « - Prescripteur » avec Prescripteur = Non -> hors_cible (hors ICP). */
export function prescripteurHorsCible(name) {
  const p = PRESCRIPTEURS.get(normalizeName(name))
  return !!p && p.secteur.endsWith('- Prescripteur') && p.prescripteur === 'Non'
}

// ── Détection des CANDIDATS prescripteurs (à décider par Cyrielle, jamais appliqués seuls) ──
// Une entreprise dont le nom évoque un fonds, un réseau, une fédération, un club, un cabinet de
// chasse… et qui n'est pas déjà dans la liste ci-dessus. Le script les range dans un CSV « à décider » ;
// Prescripteur Oui / Non / pas un prescripteur se tranche avec Cyrielle, puis on complète PRESCRIPTEURS_LIST.
const CANDIDAT_PATTERNS = [
  { motif: 'fonds / capital-investissement', re: /\b(capital|partners|ventures?|private equity|investissement|investment|fonds|asset management|gestion d.actifs|business angels?)\b/i },
  { motif: 'fédération / association / syndicat', re: /\b(f[ée]d[ée]ration|federation|association|syndicat|union des|confederation|conf[ée]d[ée]ration)\b/i },
  { motif: 'réseau / club / alumni', re: /\b(r[ée]seau|club|alumni|cercle|communaut[ée]|incubateur|think tank)\b/i },
  { motif: 'chambre / institution', re: /\b(chambre de commerce|cci|medef|cpme|business france|bpifrance)\b/i },
  { motif: 'cabinet de chasse / management de transition', re: /\b(executive search|chasseur de t[êe]tes|management de transition|interim management)\b/i },
]

/** Retourne le motif si le nom ressemble à un prescripteur INCONNU, sinon null. */
export function candidatPrescripteur(name) {
  if (!name || prescripteurSecteur(name)) return null
  const hit = CANDIDAT_PATTERNS.find(p => p.re.test(String(name)))
  return hit ? hit.motif : null
}
