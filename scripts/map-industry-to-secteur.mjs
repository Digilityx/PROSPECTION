/**
 * map-industry-to-secteur.mjs
 *
 * Maps LinkedIn industry values to Digilityx secteur_digi using keyword rules.
 * Generates SQL to update entreprises.secteur_digi.
 *
 * Usage: node scripts/map-industry-to-secteur.mjs
 */

import fs from 'fs'
import path from 'path'

// ── Mapping rules: keyword patterns → secteur_digi ───────────────────
// Order matters: first match wins. More specific patterns come first.
//
// Ordre choisi : secteurs à vocabulaire très spécifique en premier,
// secteurs génériques (Éducation, Prestations) en dernier.
// Technologie & IT passe AVANT Éducation pour éviter que des labels
// comme "Technology, Information and Internet" soient happés par /training/i
// ou des variantes futures.
const RULES = [
  // Pharma/Santé
  { secteur: 'Pharma/Santé', patterns: [
    /pharma/i, /biotech/i, /médic/i, /medic/i, /santé/i, /health/i,
    /hôpita/i, /hospit(?!ality)/i, /médec/i, /clinic/i, /mental health/i,
    /dentaire/i, /dental/i, /vétérin/i, /veterinar/i, /nursing/i,
    /soins/i, /optical/i, /optique/i, /chirurg/i, /dispositifs? médica/i,
    /medical device/i, /medical equipment/i, /medical practice/i,
    /alternative medicine/i, /médecine alternative/i,
    /équipements? médica/i,
  ]},

  // BAF (Banque, Assurance, Finance) — avant Recrutement car /capital/ est ambigu
  { secteur: 'BAF', patterns: [
    /banqu/i, /bank/i, /assurance/i, /insurance/i,
    /financial service/i, /services financiers/i,
    /investment/i, /capital market/i, /venture capital/i, /private equity/i,
    /fonds?$/i, /fund management/i,
    /crédit/i, /credit/i, /comptab/i, /audit/i,
    /fiduciaire/i, /bourse/i, /stock exchange/i, /trading/i, /fintech/i,
    /payment/i, /paiement/i,
  ]},

  // Recrutement
  { secteur: 'Recrutement', patterns: [
    /recruit/i, /recrutement/i, /staffing/i, /placement/i,
    /human resources/i, /ressources humaines/i, /talent acquisition/i, /hiring/i,
    /executive search/i, /outplacement/i, /intérim/i, /interim/i,
    /temporary help/i,
  ]},

  // Services aux bâtiments et restauration collective → Prestations aux entreprises
  // (le client est une entreprise). AVANT Luxe/Hôtellerie/Immobilier pour ne pas être happé
  // par /restaur/ ou /building/. Immobilier & Construction = construire, aménager, vendre, gérer des biens.
  { secteur: 'Prestations aux entreprises', patterns: [
    /facilities services/i, /facility management/i, /services aux bâtiments/i, /building services/i,
    /janitorial/i, /cleaning/i, /nettoyage/i, /propreté/i, /multiservice/i,
    /security and investigations/i, /sécurité privée/i, /gardiennage/i,
    /restauration collective/i, /contract cater/i, /catering/i,
  ]},

  // Luxe — réservé aux maisons de luxe (liste blanche appliquée au reclassement SQL).
  // Mode / cosmétique grand public → Agroalimentaire & Biens de consommation.
  { secteur: 'Luxe', patterns: [
    /luxe/i, /luxury/i, /joaill/i, /jewel/i, /horlog/i,
    /couture/i, /maroquin/i, /leather goods/i,
  ]},

  // Hôtellerie, Restauration & Loisirs
  { secteur: 'Hôtellerie, Restauration & Loisirs', patterns: [
    /touris/i, /hôtel/i, /hotel/i, /hospitality/i,
    /restaur/i, /loisir/i, /leisure/i, /entertainment/i, /divertissement/i,
    /événement/i, /event management/i, /spectacle/i, /performing arts/i,
    /gaming/i, /casino/i, /sports?$/i, /spectator sport/i,
    /fitness/i, /wellness/i, /recreation/i, /amusement/i,
    /music/i, /musique/i, /animation/i,
    /travel/i, /voyage/i, /museum/i, /musée/i,
  ]},

  // Agroalimentaire & Biens de consommation : marques vendues en grande surface / chez des
  // distributeurs (mode et cosmétique grand public, alimentaire, boissons). Placé APRÈS Hôtellerie
  // (restauration = services) et AVANT Commerce de Détail.
  { secteur: 'Agroalimentaire & Biens de consommation', patterns: [
    /fashion/i, /mode /i, /habillement/i, /apparel/i, /footwear/i, /chaussure/i,
    /cosmét/i, /cosmet/i, /parfum/i, /fragrance/i, /personal care/i,
    /wine/i, /spirits/i, /vin /i, /food/i, /beverage/i, /alimentaire/i, /agroalimentaire/i, /boisson/i,
    /tobacco/i, /tabac/i, /dairy/i, /consumer goods/i, /biens de consommation/i,
    /sporting goods/i, /articles de sport/i, /furniture/i, /meuble/i
  ]},


  // Immobilier & Construction
  { secteur: 'Immobilier & Construction', patterns: [
    /immobili/i, /real estate/i, /property/i, /foncier/i,
    /construction/i, /bâtiment/i, /building/i, /architect/i,
    /civil engineer/i, /génie civil/i, /urbanis/i,
  ]},

  // Transports & Logistique
  { secteur: 'Transports & Logistique', patterns: [
    /transport/i, /logisti/i, /supply chain/i, /chaîne d'approvisionnement/i,
    /shipping/i, /maritime/i, /aviation/i, /aéronaut/i, /aérien/i,
    /airline/i, /railroad/i, /ferroviaire/i, /freight/i, /fret/i,
    /warehousing/i, /entreposage/i, /delivery/i, /livraison/i,
    /automobile/i, /automotive/i, /véhicule/i, /vehicle/i,
    /taxi/i, /limousine/i,
  ]},

  // Industrie & Énergie
  { secteur: 'Industrie & Énergie', patterns: [
    /environn/i, /environmental/i,
    /renouvel/i, /renewable/i, /énergie/i, /energy/i, /solar/i,
    /pétrole/i, /oil/i, /gas /i, /gaz /i, /mining/i, /mines/i,
    /agricul/i, /farming/i, /forestry/i, /sylvicult/i, /pêche/i, /fishing/i,
    /défense/i, /defen[cs]e/i, /military/i, /militair/i, /aerospace/i,
    /fabrication/i, /manufacturing/i, /industrie/i, /industry/i,
    /plastique/i, /plastic/i, /textile/i, /chemical/i, /chimie/i,
    /engineering services/i, /services d.ingénierie/i, /machinery/i,
  ]},

  // Commerce de Détail — distributeurs uniquement : vendent dans leurs magasins ou sur leur site
  // des produits, souvent de plusieurs marques (Carrefour, IKEA, H&M, Decathlon).
  // Gros / import-export / marketplaces B2B ne sont plus ici (à qualifier à la main).
  { secteur: 'Commerce de Détail', patterns: [
    /grande distribution/i, /supermar/i, /hypermar/i, /grocery/i,
    /commerce de détail/i, /\bretail\b/i,
    /e-commerce/i, /ecommerce/i, /commerce en ligne/i, /online.*retail/i,
  ]},

  // « Services d'information » (NielsenIQ, Gartner…) → Prestations aux entreprises,
  // AVANT Technologie & IT (et jamais Éducation). Ne matche pas « Information Technology & Services ».
  { secteur: 'Prestations aux entreprises', patterns: [
    /information services?\b/i, /services? d.information/i,
  ]},

  // Technologie & IT — AVANT Éducation pour éviter les faux positifs sur /training/, /information/
  { secteur: 'Technologie & IT', patterns: [
    /software/i, /logiciel/i, /saas/i, /cloud/i, /cyber/i,
    /intelligen.*artifici/i, /artificial intelligen/i, /machine learning/i,
    /data /i, /données/i, /blockchain/i, /crypto/i,
    /semiconductor/i, /semi-conducteur/i, /computer/i, /informatiq/i,
    /internet/i, /web /i, /mobile/i, /plateforme/i, /platform/i,
    /it service/i, /it consult/i, /information tech/i,
    /technolog/i, /télécom/i, /telecom/i, /network/i, /réseau/i,
    /electronic/i, /électroniq/i, /hardware/i, /matériel/i,
    /robotiq/i, /robotic/i, /iot/i, /embedded/i,
    /développement de logiciels/i, /services et conseil en informatique/i,
    /technologie, information/i, /accessibilité numérique/i,
    /sécurité informatique/i, /internet publishing/i,
  ]},

  // Concurrent (marketing, pub, design, com, PR, photo, print)
  { secteur: 'Concurrent', patterns: [
    /marketing/i, /publicité/i, /advertis/i,
    /\bdesign\b/i, /graphic design/i, /créati/i,
    /relation.*publi/i, /public.*relation/i,
    /communications? services/i,
    /photograph/i,
    /\bprint\b/i, /imprim/i,
    /rédact/i, /writing and editing/i,
  ]},

  // Media & Communication
  { secteur: 'Media & Communication', patterns: [
    /média/i, /\bmedia\b/i, /audiovisuel/i,
    /presse/i, /news/i, /publishing/i, /édition/i,
    /broadcast/i, /télévision/i, /radio/i,
    /motion picture/i, /media production/i,
  ]},

  // Administrations & Organisations publiques/non lucratives
  { secteur: 'Administrations & Organisations publiques/non lucratives', patterns: [
    /administra.*publi/i, /public.*admin/i,
    /gouvern/i, /government/i,
    /international.*affair/i, /affaires.*international/i,
    /public policy/i, /lobby/i, /services exécutifs/i, /services publics/i,
    /law enforcement/i, /public safety/i,
  ]},

  // Éducation & Formation — après Technologie & IT
  // /research/i retiré : trop large (attrape "Market Research")
  // /coaching/i resserré : /professional.*coaching/i ou /training.*coaching/i
  { secteur: 'Éducation & Formation', patterns: [
    /education/i, /enseignement/i, /universitai?r/i, /universit[yé]/i,
    /e-learning/i, /elearning/i, /\btraining\b/i, /\bformation\b/i,
    /école/i, /school/i, /académi/i, /academi/i,
    /développement professionnel/i, /professional training/i,
    /training.*coaching/i, /coaching.*training/i,
    /higher education/i, /enseignement supérieur/i, /enseignement$/i,
    /think tank/i, /librari/i, /vocational/i,
  ]},

  // Services aux Consommateurs
  { secteur: 'Services aux Consommateurs', patterns: [
    /services aux consommateur/i, /consumer service/i,
    /services à la personne/i, /individual.*family/i,
    /civic/i, /civique/i, /nonprofit/i, /non-profit/i, /association/i, /ngo/i, /ong/i,
    /community/i, /humanitaire/i, /humanitarian/i,
    /services aux animaux/i, /pet service/i,
    /conciergerie/i, /personal service/i,
    /coiffure/i,
    /aménagement paysager/i, /landscap/i,
    /death care/i, /action sociale/i,
  ]},

  // Prestations aux entreprises — catch-all professionnel en dernier
  { secteur: 'Prestations aux entreprises', patterns: [
    /market research/i, /étude.*marché/i, /études de marché/i, /sondage/i,
    /consult/i, /conseil/i, /stratég/i, /strateg/i,
    /outsourc/i, /externalisation/i,
    /managed service/i, /professional service/i, /services professionnel/i,
    /business.*service/i, /services.*entreprise/i,
    /legal/i, /juridi/i, /avocat/i, /law /i, /cabinet/i, /notai?r/i,
    /traduction/i, /translat/i,
    /facilities/i, /janitorial/i, /cleaning/i,
    /sécurité/i, /security service/i, /security system/i,
    /administrative.*support/i, /services administratifs/i,
    /equipment rental/i,
  ]},
]

// ── Load industries from Excel ──────────────────────────────────────

const XLSX = (await import('xlsx')).default
const files = fs.readdirSync('seed').filter(f => f.endsWith('.xlsx'))
const companyIndustry = {}

for (const f of files) {
  const wb = XLSX.readFile(path.join('seed', f))
  const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]])
  data.forEach(r => {
    if (r.industry && r.companyId) {
      companyIndustry[String(r.companyId)] = r.industry
    }
  })
}

// ── Apply mapping ───────────────────────────────────────────────────

function mapIndustry(industry) {
  for (const rule of RULES) {
    for (const pattern of rule.patterns) {
      if (pattern.test(industry)) return rule.secteur
    }
  }
  return null
}

const mapped = {}
const unmapped = {}
let mappedCount = 0
let unmappedCount = 0

for (const [companyId, industry] of Object.entries(companyIndustry)) {
  const secteur = mapIndustry(industry)
  if (secteur) {
    mapped[companyId] = secteur
    mappedCount++
  } else {
    unmapped[industry] = (unmapped[industry] || 0) + 1
    unmappedCount++
  }
}

console.log(`Mapped: ${mappedCount} / ${Object.keys(companyIndustry).length}`)
console.log(`Unmapped: ${unmappedCount}`)

// Show unmapped
const unmappedSorted = Object.entries(unmapped).sort((a, b) => b[1] - a[1])
if (unmappedSorted.length > 0) {
  console.log(`\nUnmapped industries (${unmappedSorted.length} unique):`)
  unmappedSorted.forEach(([k, v]) => console.log(`  ${v}x  ${k}`))
}

// Show distribution
const dist = {}
Object.values(mapped).forEach(s => { dist[s] = (dist[s] || 0) + 1 })
console.log('\nDistribution:')
Object.entries(dist).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`  ${k}: ${v}`))

// ── Generate SQL ────────────────────────────────────────────────────

function escSql(v) { return v.replace(/'/g, "''") }

const OUT_DIR = 'scripts/generated-sql'
const entries = Object.entries(mapped)
const BATCH = 500
let fileIdx = 0

for (let i = 0; i < entries.length; i += BATCH) {
  fileIdx++
  const batch = entries.slice(i, i + BATCH)
  const cases = batch.map(([cid, secteur]) =>
    `WHEN '${escSql(cid)}' THEN '${escSql(secteur)}'`
  ).join('\n')
  const ids = batch.map(([cid]) => `'${escSql(cid)}'`).join(',')

  const sql = `UPDATE entreprises SET secteur_digi = CASE company_id_linkedin\n${cases}\nEND\nWHERE company_id_linkedin IN (${ids}) AND secteur_digi IS NULL;\n`
  fs.writeFileSync(path.join(OUT_DIR, `secteur_${String(fileIdx).padStart(2, '0')}.sql`), sql)
}

console.log(`\nGenerated ${fileIdx} SQL files`)
