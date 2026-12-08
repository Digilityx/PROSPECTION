# CLAUDE.md — DigiLeads (état au 21/10/2026)

## Vue d'ensemble

Application web interne Digilityx pour détecter, qualifier et prioriser des leads B2B après scraping LinkedIn (Phantombuster). Elle enrichit, score et priorise les contacts et entreprises pour les équipes commerciales.

**Stack technique :**
- **Frontend :** React 19 + Vite + Tailwind CSS v4 + shadcn/ui + Recharts
- **Backend / BDD :** Supabase exclusivement (PostgreSQL + Auth + Realtime + Edge Functions)
- **IA / LLM :** Claude API — appelé uniquement via Supabase Edge Functions
- **Déploiement :** GitHub Pages (GitHub Actions → branche `gh-pages`) + `vercel.json` présent pour routing SPA si Vercel utilisé

---

## Contrainte absolue — Site 100% statique

L'application est déployée sur **GitHub Pages** (fichiers statiques uniquement).

### Interdit côté frontend
- Logique serveur (pas de Next.js API Routes, SSR, Server Components)
- Appel direct à l'API Anthropic (exposition de clés)
- Appel direct à l'API Slack
- `@supabase/ssr` ou tout package lié au rendu serveur
- `ANTHROPIC_API_KEY`, `SLACK_BOT_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY` dans les variables frontend

### Autorisé côté frontend
- Appels Supabase via `supabase-js` (clé `anon` uniquement)
- Appels aux **Supabase Edge Functions** (qui détiennent les secrets)
- Authentification Supabase Auth
- Temps réel via Supabase Realtime

### Variables d'environnement

**Frontend (`.env`) — uniquement les clés publiques :**
```env
VITE_SUPABASE_URL=https://pcxcdhhxnqbxfrqxnikj.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
```

**Supabase Edge Functions (secrets Dashboard — jamais dans le frontend) :**
```
ANTHROPIC_API_KEY
SLACK_BOT_TOKEN
SLACK_CHANNEL_ID
SUPABASE_SERVICE_ROLE_KEY
```

---

## Rôles utilisateurs

Les rôles sont portés par le champ `role` sur `membres_digilityx` (pas une table séparée).

| Rôle | Accès |
|------|-------|
| `admin` | Toutes les pages : Dashboard, Entreprises, Contacts, Membres, Notifications, Import |
| `account_manager` | Contacts + Entreprises uniquement (même accès que membre) |
| `membre` | Contacts + Entreprises uniquement |

**Règle d'accès :** un membre doit avoir `partager_contacts = true` pour pouvoir se connecter. Si `partager_contacts = false`, la connexion est refusée même avec des identifiants valides.

**Connexion liée à `membres_digilityx` :** le champ `auth_user_id` lie un compte Supabase Auth à un membre. Le rôle est lu au moment de la connexion et stocké dans le contexte React (`AuthProvider`).

---

## Schéma de la base de données

### Table : `membres_digilityx`

| Colonne | Type | Description |
|---------|------|-------------|
| `id` | UUID PK | |
| `first_name` / `last_name` | TEXT | |
| `full_name` | TEXT (généré) | `first_name || ' ' || last_name` |
| `role` | TEXT | `'membre'` \| `'account_manager'` \| `'admin'` |
| `email` | TEXT | |
| `slack_user_id` | TEXT | |
| `auth_user_id` | UUID | Lien vers Supabase Auth |
| `actif` | BOOLEAN | `true` par défaut — membre encore présent chez Digi |
| `partager_contacts` | BOOLEAN | `true` par défaut — ses contacts exclusifs sont visibles des autres |
| `consent` | BOOLEAN | |
| `created_at` | TIMESTAMPTZ | |

**Règle :** quand `actif` passe à `false`, `partager_contacts` est forcé à `false` automatiquement (trigger `sync_partager_contacts_on_depart`). Si ce membre existait aussi comme contact dans la base, passer son contact en `is_digi_employee = true` pour l'exclure de la prospection.

---

### Table : `entreprises`

Colonnes principales :

| Colonne | Type | Description |
|---------|------|-------------|
| `id` | UUID PK | |
| `company_name` | TEXT NOT NULL | |
| `company_website` / `company_domain` | TEXT | |
| `company_id_linkedin` | TEXT UNIQUE | |
| `company_employee_count` | INTEGER | Effectif exact |
| `company_employee_range` | TEXT | Range textuel Phantombuster |
| `company_location` | TEXT | |
| `company_typology` | TEXT | `Grand Groupe` \| `ETI` \| `PME` \| `TPE` \| `Startup` |
| `secteur_digi` | TEXT | Voir liste des 23 secteurs ci-dessous |
| `linkedin_industry` | TEXT | Secteur brut LinkedIn |
| `icp` | BOOLEAN | Calculé automatiquement par trigger |
| `hors_cible` | BOOLEAN | `false` par défaut — si `true`, le tier est forcé à `'Hors cible'` et le calcul automatique est ignoré |
| `tier` | TEXT | `Tier 1` \| `Tier 2` \| `Tier 3` \| `Hors-Tier` — calculé par trigger ; `Hors cible` — positionné manuellement via `hors_cible = true` |
| `statut_entreprise` | TEXT | `Devenu client Digileads` — positionné automatiquement par trigger quand un contact de l'entreprise passe à `statut_contact = 'Client Digileads'` ; irréversible |
| `statut_digi` | TEXT | Colonne conservée en base (données historiques) — **plus utilisée dans le frontend** |
| `is_digi_client` | BOOLEAN | Colonne conservée en base — **plus utilisée dans le frontend** (remplacée par `statut_entreprise`) |
| `owner` | UUID → `membres_digilityx.id` | Propriétaire de l'entreprise |
| `account_manager_id` | UUID → `membres_digilityx.id` | AM affecté (peut être auto-assigné) |
| `is_placeholder` | BOOLEAN | Entreprise temporaire sans données réelles |
| `is_stub` | BOOLEAN | **Coquille** : maison mère absente du référentiel, créée uniquement pour rattacher ses filiales (`DEFAULT FALSE`). Exclue des stats, listes d'activation, auto-affectation AM et de la liste Entreprises par défaut. Distinct de `is_placeholder` (faux employeurs type « Freelance »). |
| `is_subsidiary` / `is_parent_entity` | BOOLEAN | Hiérarchie groupe/filiale |
| `parent_company_id` | UUID → `entreprises.id` | |
| `company_website_from_linkedin` | TEXT | |
| `company_description` / `company_specialties` | TEXT | |
| `source_acquisition` | TEXT | |
| `google_doc_url` | TEXT | **Signal d'affaire** — 1 lien Google Doc (https://docs.google.com/ ou https://drive.google.com/, contrainte CHECK). Visible sur tous les contacts rattachés. Édition admin uniquement (trigger `restrict_google_doc_url_to_admin`). |
| `justification` | TEXT | |
| `scoring_icp` | INTEGER | |
| `created_at` / `updated_at` | TIMESTAMPTZ | |

**23 secteurs `secteur_digi` (dont 5 « - Prescripteur ») :**
Pharma/Santé, BAF, Éducation & Formation, Hôtellerie, Restauration & Loisirs, Technologie & IT, Prestations aux entreprises, Media & Communication, Recrutement, Commerce de Détail, Luxe, Services aux Consommateurs, Industrie & Énergie, Transports & Logistique, Immobilier & Construction, Administrations & Organisations publiques/non lucratives, Concurrent
Nouveaux (08/12/2026) : Organisations & Réseaux, Agroalimentaire & Biens de consommation, et les valeurs « BAF / Organisations & Réseaux / Recrutement / Administrations & Organisations publiques/non lucratives / Technologie & IT - Prescripteur ».

---

### Table : `contacts`

Colonnes principales :

| Colonne | Type | Description |
|---------|------|-------------|
| `id` | UUID PK | |
| `linkedin_url` | TEXT UNIQUE | |
| `id_url_linkedin` | TEXT | |
| `first_name` / `last_name` / `full_name` (généré) | TEXT | |
| `position` | TEXT | Poste actuel |
| `email` / `location` | TEXT | |
| `company_name` | TEXT | Nom brut LinkedIn |
| `company_id_linkedin` | TEXT | |
| `entreprise_id` | UUID → `entreprises.id` | Rattachement entreprise |
| `years_in_position` / `months_in_position` | NUMERIC | |
| `years_in_company` / `months_in_company` | NUMERIC | |
| `summary` / `title_description` | TEXT | Profil LinkedIn |
| `connection_degree` | TEXT | |
| `is_premium` / `is_open_link` | BOOLEAN | |
| `shared_connections_count` | INTEGER | |
| `profile_image_url` / `default_profile_url` | TEXT | |
| `last_scraped_at` | TIMESTAMPTZ | |
| `persona` | TEXT | `Dirigeant` \| `Marketing` \| `Produit` \| `Design` \| `Commercial` \| `Acheteur` \| `Hors expertise Digi` |
| `hierarchie` | TEXT | `COMEX` \| `Directeur` \| `Manager` \| `Opérationnel` \| `Stagiaire/Alternant` |
| `contact_digi` | BOOLEAN | **Contact réservé** — piloté automatiquement par `historique_relationnel` : `true` si `historique_relationnel = 'Réservé'`, `false` sinon. Plus de case à cocher manuelle. |
| `statut_contact` | TEXT | `Sélectionné` \| `À contacter` \| `Contacté` \| `Rdv pris` \| `Intéressé` \| `Pas intéressé` \| `Client à date` \| `Client Digileads` — chaque changement est loggué automatiquement dans `qualification_logs` |
| `historique_relationnel` | TEXT | `Jamais contacté` \| `Réservé` \| `Deal en cours` \| `Mission en cours` \| `A recontacter N+1` \| `En attente de retour` \| `Ancien client Digi` \| `Contact non pertinent` \| `A quitté l'entreprise` \| `A changé de poste` — qualifié manuellement dans le drawer. Sélectionner "Réservé" met automatiquement `contact_digi = true`. |
| `google_doc_url` | TEXT | **Signal d'affaire** du contact — 1 lien Google Doc (même contrainte et même restriction admin que sur `entreprises`). Le contact affiche aussi le lien de son entreprise (lecture seule, non copié). |
| `last_message_sent_at` | TIMESTAMPTZ | Date du dernier "Message à envoyer" marqué comme envoyé pour ce contact (depuis la vue Contacts par Owner). |
| `niveau_de_relation` | TEXT | Valeur cache — maintenue par trigger depuis `contacts_membres_relations`. Le filtre « Relation » de la vue globale n'utilise PAS cette colonne mais `best_niveau_relation` (voir ci-dessous). |
| `scoring` | INTEGER | Calculé automatiquement par trigger (max 100) |
| `nb_personnes_digi_relation` | INTEGER | Cache — maintenu par trigger |
| `owner_membre_id` | UUID → `membres_digilityx.id` | |
| `masque` | BOOLEAN | `true` si tous les membres liés ont `partager_contacts = false` |
| `query` | TEXT | |
| `created_at` / `updated_at` | TIMESTAMPTZ | |

---

### Contacts réservés (`contact_digi = true`)

Le champ `contact_digi` marque un contact comme **réservé** — contacts ciblés avant la création de l'app DigiLeads, exclus de la prospection active mais toujours visibles dans l'app.

**Comportement UI :**
- "Réservé" est une valeur de la liste déroulante `historique_relationnel` dans le drawer — plus de badge séparé ni de logique de visibilité par rôle pour ce champ.
- Sélectionner "Réservé" dans Historique relationnel passe `contact_digi = true` automatiquement ; tout autre choix le repasse à `false`.
- Le badge s'affiche dans la colonne Historique de la liste contacts (badge ambre "Réservé") — visible par tous les rôles de la même façon.
- Un filtre "Historique relationnel" est disponible dans la liste contacts (onglet Tout) pour filtrer par valeur.
- En vue membre (scoped), les contacts réservés du réseau du membre sont chargés séparément (requête complémentaire, hors RPC) et ajoutés en fin de liste.
- Le drawer reste accessible uniquement aux admins (`isAdmin` prop) — pas de restriction supplémentaire liée à `contact_digi`.

**Règle d'import :** ne jamais écraser `contact_digi` sur un contact existant lors d'un import.

**Nom de colonne :** `contact_digi` (interne) — le label UI est "Réservé". Les RPCs et triggers utilisent `contact_digi`.

---

### Contacts devenus collaborateurs Digilityx (`is_digi_employee = true`)

Le champ `is_digi_employee` marque un contact qui a rejoint Digilityx — il ne doit plus apparaître dans les listes de prospection.

**Différence avec `contact_digi` :**
- `contact_digi = true` → réservé (ciblé avant DigiLeads, visible avec badge)
- `is_digi_employee = true` → chez Digi (invisible partout, aucun badge)

**Comportement :** entièrement exclu de toutes les vues et RPCs. Pas de badge, pas de toggle. Le contact disparaît simplement des listes.

**RPCs mises à jour** (`AND NOT c.is_digi_employee`) : `get_contacts_for_membre`, `count_contacts_for_membre`, `get_owner_a_contacter_contacts`, `get_membre_tier1_unqualified_count`.

**Vue admin :** filtre `.eq('is_digi_employee', false)` appliqué systématiquement — même les admins ne les voient pas dans `/contacts`.

**Pour marquer un contact :** ouvrir le drawer (admin) → cocher "Ce contact est maintenant chez Digilityx", ou via SQL :
```sql
UPDATE contacts SET is_digi_employee = true WHERE id = '<uuid>';
```

**Règle d'import :** ne jamais écraser `is_digi_employee` sur un contact existant lors d'un import.

---

### Table : `qualification_logs`

Historique des changements de champs sur les contacts (et potentiellement entreprises à terme).

| Colonne | Type | Description |
|---------|------|-------------|
| `id` | UUID PK | |
| `entity_type` | TEXT | `'contact'` \| `'entreprise'` |
| `entity_id` | UUID | ID du contact ou de l'entreprise |
| `field_changed` | TEXT | Nom du champ modifié (ex : `'statut_contact'`) |
| `old_value` | TEXT | Valeur avant le changement (`NULL` pour les entrées initiales) |
| `new_value` | TEXT | Valeur après le changement |
| `source` | TEXT | `'manual'` \| `'llm'` \| `'phantombuster'` \| `'import'` \| `'trigger'` |
| `metadata` | JSONB | Données complémentaires |
| `created_by` | UUID | |
| `created_at` | TIMESTAMPTZ | Date exacte du changement |

**Alimentée automatiquement** par le trigger `trg_log_statut_contact_change` à chaque modification de `statut_contact`. Les entrées initiales (import du 23/09/2026) ont `old_value = NULL` et `source = 'import'`.

**Requête utile :**
```sql
SELECT old_value, new_value, created_at
FROM qualification_logs
WHERE entity_type = 'contact' AND entity_id = '<uuid>' AND field_changed = 'statut_contact'
ORDER BY created_at DESC;
```

---

### Table : `contacts_membres_relations`

Relation many-to-many entre contacts et membres.

| Colonne | Type |
|---------|------|
| `contact_id` | UUID → `contacts.id` |
| `membre_id` | UUID → `membres_digilityx.id` |
| `niveau_de_relation` | TEXT (par membre) |
| `connection_degree` | `'1st'` \| `'2nd'` \| `'3rd'` |
| `notes` | TEXT |
| `scoring` | INTEGER (dénormalisé) |
| `company_name` | TEXT (dénormalisé) |
| `entreprise_id` | UUID (dénormalisé) |

---

## Règles de scoring et de qualification

### Tier / ICP (calculé automatiquement par trigger)

| Condition | Tier | ICP |
|-----------|------|-----|
| `hors_cible = true` (positionné manuellement) | **Hors cible** | Non |
| `company_typology` NULL, TPE ou Startup | Hors-Tier | Non |
| `secteur_digi = 'Concurrent'`, `'Administrations & Organisations publiques/non lucratives'` ou `'Administrations & Organisations publiques/non lucratives - Prescripteur'` | Hors-Tier | Non |
| Typologie éligible × secteur NULL | Tier 3 | Non spécifié |
| Secteur = Pharma/Santé, BAF ou BAF - Prescripteur | **Tier 1** | Oui |
| Autres secteurs ICP | **Tier 2** | Oui |

**Règle "Hors cible" :** le flag `hors_cible` prend la priorité absolue sur le calcul automatique. Il est positionné manuellement depuis le drawer entreprise (checkbox). Un changement de secteur ou de typology ne l'efface pas — seul un décoché manuel le remet à `false`. Le trigger surveille désormais `company_typology`, `secteur_digi` **et** `hors_cible`.

**Filiales : secteur hérité de la mère (triggers `trg_cascade_secteur_to_filiales` et `trg_enforce_filiation_rules`, versionnés dans `20261208160000_capture_filiation_triggers.sql`).** (1) Quand le secteur d'une entreprise change, il est recopié sur toutes ses filiales directes, de proche en proche. (2) À l'INSERT, ou quand `parent_company_id` ou `company_employee_count` change, la filiale hérite du secteur du parent et le parent doit avoir au moins autant d'employés que la filiale (sinon erreur). Conséquences : un secteur imposé à une filiale (prescripteur, correction) est écrasé si on modifie ensuite son effectif ou son parent, ou si on change le secteur de la mère ; une filiale rattachée à tort (P1) hérite d'un mauvais secteur. Pour fixer un secteur de façon durable, détacher d'abord la filiale (`parent_company_id = NULL`, le secteur reste) puis corriger. `hors_cible` n'est pas hérité.

**Prescripteurs (08/12/2026) :** un prescripteur (fonds d'investissement, fédération, réseau de dirigeants, cabinet de recrutement) est une entreprise qui ne sera pas forcément cliente mais dont les membres ou participations tombent dans la cible. Il porte un secteur « [Secteur] - Prescripteur » (BAF, Organisations & Réseaux, Recrutement, Administrations & Organisations publiques/non lucratives, Technologie & IT). Tier : `BAF - Prescripteur` = Tier 1 (comme BAF), `Administrations … - Prescripteur` = Hors-Tier, les autres = Tier 2 (à valider). La distinction Oui/Non n'est pas stockée en base : un prescripteur « Non » (réseau trop petit, fonds d'amorçage…) est passé en `hors_cible` fiche par fiche, un « Oui » reste dans l'ICP par défaut (une fiche « Oui » peut cependant être en `hors_cible` à la main, c'est le cas de Bpifrance : les deux ne sont pas incompatibles). Les sociétés de gestion (Amundi, Ofi Invest, Groupama AM, Swiss Life AM, Pictet AM, CBRE IM) restent des comptes BAF classiques. Liste maintenue dans `scripts/lib/secteur-overrides.mjs` (noms du fichier + alias des noms réels en base). **Nouvelles organisations à l'import :** le script n'en classe aucune en prescripteur seul. Il repère les candidats d'après le nom (fonds, fédération, club, réseau, cabinet de chasse…) et les écrit dans `scripts/generated-sql/candidats_prescripteurs.csv` ; Cyrielle décide Oui / Non / pas un prescripteur, puis on complète la liste. Les filtres par défaut du Dashboard restent `BAF` et `Pharma/Santé` : les prescripteurs BAF se cochent à la main.

**Règles de classement (08/12/2026) :** Commerce de Détail = distributeurs (Carrefour, IKEA, H&M, Decathlon) ; Agroalimentaire & Biens de consommation = marques vendues par des distributeurs (Nestlé, Unilever, Nike, VF Corp…) ; Luxe = maisons de luxe uniquement (liste blanche à compléter) ; services aux bâtiments et restauration collective (Onet, ATALIAN, ISS, Sodexo, Elior, Compass) = Prestations aux entreprises ; « Information Services » = Prestations aux entreprises ; Organisations & Réseaux = fédère, anime, vit de cotisations/subventions (sinon Prestations si l'activité principale est de facturer une prestation à des entreprises).

**Dérivation de la typologie depuis l'effectif :**
- ≥ 5000 → Grand Groupe
- ≥ 250 → ETI
- ≥ 10 → PME
- ≥ 1 → TPE

---

### Scoring contact (max 100 pts, calculé automatiquement par trigger)

| Dimension | Valeur | Points |
|-----------|--------|--------|
| **Hiérarchie** | COMEX | 30 |
| | Directeur | 20 |
| | Manager | 15 |
| | Opérationnel | 5 |
| **Persona** | Tout sauf "Hors expertise Digi" | 20 |
| **Niveau de relation** | Ami | 30 |
| | Ancien collègue / Alumni / Partenaire business / Cercle familial | 20 |
| | Connaissance | 5 |
| **Nb personnes Digi en relation** | ≥ 3 | 20 |
| | 2 | 10 |
| | 1 | 5 |

---

### Affectation automatique des Account Managers

Trigger `auto_assign_account_manager` — s'exécute sur INSERT/UPDATE de `secteur_digi`, `company_typology`, `is_placeholder` sur `entreprises`.

**Règles :**
- Ne jamais écraser un `account_manager_id` déjà renseigné
- Ne pas affecter les lignes `is_placeholder = true` ni `is_stub = true`
- Tirage aléatoire parmi le pool du secteur

| Secteur | Typologie | Pool AM |
|---------|-----------|---------|
| **Pharma/Santé** | toutes | François Coulon, Clément Guichard, Alexandre Koch, Alexandra Martin |
| **BAF** et **BAF - Prescripteur** | Grand Groupe | Julien Bechkri, Cindy Renard, Emmanuel Utard, Clément Maria |
| **BAF** et **BAF - Prescripteur** | ETI / PME / TPE / null | Christophe Pelletier, Yanis Sif |
| Autres | — | Aucune affectation automatique |

Seuls les membres **actifs** (`membres_digilityx.actif = true`) sont éligibles à l'attribution automatique ; un membre parti (décoché) n'est plus attribué.

---

## Fonctions SQL (triggers et RPCs)

### Triggers (s'exécutent automatiquement)

| Fonction | Déclencheur | Rôle |
|----------|-------------|------|
| `compute_entreprise_tier_icp` | BEFORE INSERT/UPDATE `company_typology`, `secteur_digi`, `hors_cible` sur `entreprises` | Calcule `tier` et `icp` — court-circuite si `hors_cible = true` |
| `auto_assign_account_manager` | BEFORE INSERT/UPDATE `secteur_digi`, `company_typology`, `is_placeholder` sur `entreprises` | Affecte un AM selon les règles sectorielles |
| `sync_is_digi_client` | BEFORE INSERT/UPDATE `statut_digi` sur `entreprises` | Synchronise `is_digi_client` (trigger conservé en base, concept retiré du frontend) |
| `sync_entreprise_client_digileads` (`trg_contact_client_digileads`) | AFTER UPDATE `statut_contact` sur `contacts` | Si `statut_contact → 'Client Digileads'` et `entreprise_id` renseigné → met `statut_entreprise = 'Devenu client Digileads'` sur l'entreprise + log dans `qualification_logs` (irréversible) |
| `compute_contact_scoring` | BEFORE INSERT/UPDATE `hierarchie`, `persona`, `niveau_de_relation`, `nb_personnes_digi_relation` sur `contacts` | Calcule le scoring |
| `sync_partager_contacts_on_depart` | BEFORE UPDATE `actif` sur `membres_digilityx` | Force `partager_contacts = false` si `actif → false` |
| `recompute_contact_masque` | AFTER INSERT/UPDATE/DELETE sur `contacts_membres_relations` | Recalcule `masque` sur le contact |
| `trg_membre_partager_recompute_masque` | AFTER UPDATE `partager_contacts` sur `membres_digilityx` | Recalcule `masque` sur tous les contacts du membre |
| `restrict_google_doc_url_to_admin` (`trg_restrict_google_doc_url`) | BEFORE INSERT/UPDATE `google_doc_url` sur `entreprises` et `contacts` | Refuse la modification si l'utilisateur connecté n'est pas admin (service role / SQL editor autorisés) |
| `log_statut_contact_change` (`trg_log_statut_contact_change`) | AFTER UPDATE `statut_contact` sur `contacts` | Insère une ligne dans `qualification_logs` à chaque changement de statut |

### RPCs (appelées depuis le frontend)

| Fonction | Rôle |
|----------|------|
| `get_contacts_for_membre(p_membre_id, filtres…, p_offset, p_limit)` | Liste paginée/filtrée des contacts d'un membre (exclut `masque` et `contact_digi`) |
| `count_contacts_for_membre(p_membre_id, filtres…)` | Comptage avec les mêmes filtres (fast path si aucun filtre) |
| `get_entreprises_for_membre(p_membre_id, filtres…, p_offset, p_limit)` | Liste paginée/filtrée des entreprises liées aux contacts d'un membre |
| `count_entreprises_for_membre(p_membre_id, filtres…)` | Comptage avec les mêmes filtres |
| `get_entreprise_ids_for_membre(p_membre_id)` | UUIDs des entreprises scoped à un membre |
| `get_membre_relations_by_tier()` | Répartition réseau par tier et par membre (membres actifs, contacts non masqués) |
| `get_membre_contact_count()` | Nb de contacts par membre (actifs, partageant, non masqués) |
| `get_membre_tier1_unqualified_count()` | Nb de contacts Tier 1 sans niveau de relation renseigné par membre |
| `get_membre_tier1_stats()` | Par membre : `total_tier1` (contacts T1 visibles) + `unqualified_tier1` (sans relation) — même scope (exclut masque, contact_digi, is_digi_employee). Utilisé par la Vue Tier pour détecter les membres à 0 qualifiés T1. |
| `contact_counts_for_entreprises(ids)` | Nb de contacts agrégé par `entreprise_id` |
| `get_dashboard_stats()` | 12 compteurs pour le dashboard en un seul appel : total_entreprises, total_contacts, total_notifications, contacts_a_contacter, contacts_contactes, contacts_interesses, contacts_clients_digi, tier1/tier2/tier3, hors_cible (entreprises `hors_cible = true`), clients_digileads (`statut_entreprise = 'Devenu client Digileads'`) |
| `get_secteur_stats()` | Nb d'entreprises par secteur |
| `get_owner_a_contacter_contacts(p_owner_id)` | Contacts d'un owner triés par statut (SECURITY DEFINER — contourne RLS). Retourne : id, first_name, last_name, position, company_name, scoring, tier, entreprise_id, niveau_de_relation, account_manager_name, account_manager_slack_user_id, statut_contact, statut_contact_changed_at (dernière date de changement de statut depuis qualification_logs), last_message_sent_at. Ordre : À contacter en premier, puis par scoring DESC. Exclut masque=true et contact_digi=true. |
| `get_dashboard_pipeline_activity(p_from, p_to)` | Activité pipeline sur une période (via qualification_logs si dates fournies, snapshot sinon). Retourne : a_contacter, contactes, rdv_pris, interesses, pas_interesses, clients_digi. |
| `get_pipeline_monthly_evolution(p_months)` | Évolution mensuelle sur N mois glissants via qualification_logs. Retourne : month (YYYY-MM), a_contacter, contactes, rdv_pris, interesses, pas_interesses, clients_digi. |
| `best_niveau_relation(contacts)` | Colonne calculée (lecture seule, PostgREST) : plus haut niveau de relation d'un contact parmi tous ses membres (Ami > Cercle familial > Partenaire business > Ancien collègue > Alumni > Connaissance > Inconnu > Non renseigné). Sert au filtre « Relation » de la vue globale Contacts ; ne modifie ni `niveau_de_relation` ni le scoring. |
| `get_contact_distribution(p_dimension, p_tier, p_secteurs)` | Répartition contacts par niveau_de_relation ou persona, filtrable par tier et/ou secteurs. Retourne : label, cnt. |
| `get_activation_entreprise_stats(p_secteurs)` | Nb d'entreprises par tier sans contact activé (statut IN À contacter/Contacté/Rdv pris/Intéressé), filtrable par secteur. |
| `get_activation_entreprise_list(p_secteurs)` | Liste des entreprises sans contact activé avec nb_contacts existants, triées par tier puis nom. Filtrable par secteur. |
| `get_activation_owner_stats(p_secteurs)` | Tous les owners actifs avec contacts : nb_contacts total + nb_contacts_actives. Triés par nb_contacts_actives ASC. Filtrable par secteur. |

---

## Edge Functions Supabase

Une seule Edge Function déployée : **`send-slack-notification`**

Prend `{ slack_user_id, message }` dans le body et envoie un DM Slack à l'utilisateur.

**Deux systèmes de relance distincts depuis `/membres` (admin) :**

| Système | Déclencheur | Champ de traçabilité | Envoi |
|---------|-------------|----------------------|-------|
| Relance "qualifier" | Vue Tier ou Vue Membre Digi | `last_slack_nudge_at` (24h, bloque le bouton) | Automatique via Edge Function |
| Relance "Message à envoyer" | Contacts par Owner → colonne "Sélectionné" | `contacts.last_message_sent_at` (par contact, persistant) + `membres_digilityx.last_relance_contact_at` (par membre, date de la dernière action) | **Manuel** — l'admin copie le message et l'envoie lui-même sur Slack |

Les deux systèmes sont **indépendants** : marquer un message comme envoyé ne bloque pas la relance de qualification, et inversement. La date affichée sous "Message envoyé" est lue depuis `contacts.last_message_sent_at` — elle persiste après rechargement.

Les autres fonctions prévues initialement (qualify-with-llm, process-phantombuster, sync-google-sheets) **ne sont pas encore implémentées**.

---

## Vues frontend (routes)

| Route | Rôle requis | Description |
|-------|-------------|-------------|
| `/` | admin | Dashboard — KPIs globaux |
| `/entreprises` | tous | Liste filtrée par tier, statut, secteur, AM |
| `/contacts` | tous | Liste avec scoring, statut, qualification |
| `/membres` | admin | Stats par membre, gestion du réseau — 3 onglets : Contacts par Owner, Vue Tier, Vue Membre Digi |
| `/notifications` | admin | Centre de notifications Slack |
| `/import` | admin | Upload xlsx/csv Phantombuster, enrichissement |

Les rôles `membre` et `account_manager` sont redirigés vers `/contacts` à la connexion.

---

## Conventions de code

- TypeScript strict partout
- `snake_case` pour les colonnes Supabase, `camelCase` pour le TypeScript
- Alias `@/` → `src/` (configuré dans `vite.config.ts`)
- Client Supabase : `supabase-js` v2 avec clé `anon` uniquement — **jamais `@supabase/ssr`**
- Variables frontend préfixées `VITE_` — aucun secret
- Tout appel à une API tierce passe **obligatoirement** par une Edge Function
- Pas de fichier `api/` ni de route serveur dans le frontend

---

## Déploiement

### GitHub Pages (déploiement principal)

```bash
# Push sur main → GitHub Actions build + deploy automatiquement
git push origin main
```

GitHub Actions (`deploy.yml`) : build Vite → publie `./dist` sur la branche `gh-pages`.
Secrets GitHub requis : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

### Commandes utiles

```bash
# Dev local
npm run dev

# Build + preview local
npm run build && npm run preview

# Générer les types Supabase
npx supabase gen types typescript --project-id pcxcdhhxnqbxfrqxnikj > src/lib/database.types.ts

# Déployer les Edge Functions
npx supabase functions deploy send-slack-notification

# Définir les secrets Edge Functions
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
npx supabase secrets set SLACK_BOT_TOKEN=xoxb-...
```

---

---

## 👥 Membres Digilityx — règles réelles

### Schéma complet de `membres_digilityx` (après migrations)

```sql
id                       UUID PRIMARY KEY (généré automatiquement — ne jamais modifier)
first_name               TEXT NOT NULL
last_name                TEXT NOT NULL
full_name                TEXT GENERATED (first_name || ' ' || last_name)
email                    TEXT
auth_user_id             UUID  -- lié à auth.users.id de Supabase Auth
role                     TEXT  -- 'admin' | 'account_manager' | 'membre'
actif                    BOOLEAN DEFAULT true
partager_contacts        BOOLEAN DEFAULT true
pole                     TEXT  -- 'Associés' | 'Design' | 'Produit' | 'Marketing' | 'Transverse' (1 seul pôle par membre, NULL = sans pôle). Renseigné directement en base (SQL), pas modifiable dans l'appli. Non affiché en colonne ; utilisé par le filtre de Membres Digi → Contacts par Owner : « Tous les pôles » y restreint aussi la liste des owners.
slack_user_id            TEXT   -- identifiant Slack format U... (ex: U017Z701THU)
last_slack_nudge_at      TIMESTAMPTZ  -- dernière relance Slack "qualifier tes contacts" (Vue Tier / Vue Membre Digi)
last_relance_contact_at  TIMESTAMPTZ  -- colonne conservée en base mais plus utilisée côté frontend (remplacée par contacts.last_message_sent_at)
created_at               TIMESTAMPTZ
```

### Règles importantes
- `auth_user_id` = UUID du compte Supabase Auth (Authentication → Users). C'est le lien entre le login et le membre. **Différent du `id` interne de la table.**
- Si `actif = false` → `partager_contacts` est automatiquement passé à `false` (trigger SQL)
- Si `partager_contacts = false` → le membre ne peut **pas se connecter** à l'app (accès refusé dans `auth.tsx`)
- Pour ajouter un membre : créer le compte dans Supabase Auth d'abord (Authentication → Users → Create user), récupérer son UUID, puis INSERT dans `membres_digilityx` avec `auth_user_id` = cet UUID

### Ajouter un membre (SQL)
```sql
INSERT INTO membres_digilityx (first_name, last_name, email, actif, partager_contacts, slack_user_id, auth_user_id, role)
VALUES ('Prénom', 'Nom', 'email@digilityx.com', true, true, 'UXXXXXXXX', '<UUID-Auth>', 'membre');
```

---

## 📥 Import des contacts — règles complètes

### Table clé : `contacts_membres_relations`
Chaque contact peut appartenir au réseau de **plusieurs membres** Digi. La relation est stockée dans `contacts_membres_relations` :
```sql
contact_id          UUID REFERENCES contacts(id)
membre_id           UUID REFERENCES membres_digilityx(id)
niveau_de_relation  TEXT  -- 'Ami', 'Cercle familial', 'Ancien collègue', 'Alumni',
                          --  'Partenaire business', 'Connaissance', 'Non renseigné'
-- Contrainte UNIQUE : (contact_id, membre_id)
```
Le `niveau_de_relation` est **par membre** — un même contact peut avoir une relation différente selon chaque membre Digi.

### Champ `masque` sur `contacts`
Un contact est masqué (`masque = true`) dans deux cas :

**1. Automatiquement (via trigger) :** toutes ses relations membres ont `partager_contacts = false`. Il redevient visible dès qu'un membre actif partageant le pointe. Triggers responsables : `recompute_contact_masque` (sur `contacts_membres_relations`) et `trg_membre_partager_recompute_masque` (sur `membres_digilityx`).

**2. Manuellement lors d'une fusion de doublons :** le contact doublon éliminé est passé à `masque = true` directement par le script (`merge-from-xlsx.mjs`), après transfert de toutes ses relations vers le contact keeper et suppression de ses propres relations. Ce contact reste en base mais n'est plus jamais affiché.

### Règles de déduplication contacts

| Priorité | Critère | Fiabilité |
|----------|---------|-----------|
| 1 | `id_url_linkedin` (ACw...) | ✅ Permanent, ne change jamais |
| 2 | `linkedin_url` | ⚠️ Peut changer si la personne renomme son profil |
| 3 | Ni l'un ni l'autre | → INSERT (nouveau contact) |

**Ne jamais écraser** sur un contact existant : `scoring`, `statut_contact`, `persona`, `hierarchie`, `priorite`, `contact_digi`, `niveau_de_relation`.

**Mettre à jour uniquement si changé** : `position`, `company_name`, `company_id_linkedin`, `location`.

### Règles de déduplication entreprises

| Priorité | Critère |
|----------|---------|
| 1 | `company_id_linkedin` (ID numérique LinkedIn) |
| 2 | Nom normalisé (minuscules, sans accents, sans ponctuation) |
| Si déjà en base | → skip, pas d'écrasement |

### Règles de création de relation
- `niveau_de_relation = 'Non renseigné'` par défaut à l'import
- `ignoreDuplicates: true` → n'écrase jamais une relation existante
- Après chaque import → recalculer `nb_personnes_digi_relation` sur les contacts concernés

### Scripts d'import selon le format

| Format source | Script | Commande |
|---------------|--------|----------|
| Export Pronto / Sales Navigator | `import-pronto.mjs` | `node scripts/import-pronto.mjs --file=fichier.xlsx --membre=<uuid>` |
| Export LinkedIn natif (connexions) | `import-linkedin-connections.mjs` | `node scripts/import-linkedin-connections.mjs --file=fichier.xlsx --membre=<uuid>` |
| Phantombuster CSV (scraping mensuel) | `monthly-import.mjs` | `node scripts/monthly-import.mjs --file=fichier.csv` |
| Entreprises Phantombuster | `import-phantombuster-companies.mjs` | `node scripts/import-phantombuster-companies.mjs --file=fichier.csv` |

> ⚠️ Toujours lancer avec `--dry-run` d'abord pour vérifier le résumé avant d'appliquer.

### Routine obligatoire après chaque import

Les scripts d'import affichent automatiquement le rappel en fin d'exécution. Voici le détail par type :

#### Après import Pronto / Sales Navigator
```bash
# 1. Classifier persona + hiérarchie
node scripts/classify-persona-hierarchie.mjs
# 2. Fusionner les doublons certains
node scripts/detect-merge-duplicates.mjs --linkedin-id-only --dry-run
node scripts/detect-merge-duplicates.mjs --linkedin-id-only --merge
# 3. Vérifier la dérive entreprise_id (SQL ci-dessous)
```

#### Après scraping mensuel Phantombuster
```bash
# 1. Classifier persona + hiérarchie
node scripts/classify-persona-hierarchie.mjs
# 2. Fusionner les doublons certains
node scripts/detect-merge-duplicates.mjs --linkedin-id-only --dry-run
node scripts/detect-merge-duplicates.mjs --linkedin-id-only --merge
# 3. Mapper les nouvelles industries → secteur_digi
node scripts/map-industry-to-secteur.mjs
# 4. Vérifier la dérive entreprise_id (SQL ci-dessous)
```

#### Après import LinkedIn natif (connexions)
```bash
# 1. Classifier persona + hiérarchie
node scripts/classify-persona-hierarchie.mjs
# 2. Fusionner les doublons certains
node scripts/detect-merge-duplicates.mjs --linkedin-id-only --dry-run
node scripts/detect-merge-duplicates.mjs --linkedin-id-only --merge
# Pas de vérif entreprise_id — ce format n'a pas de company_id_linkedin
```

**Pourquoi c'est important :**
- Un même contact peut arriver via deux sources différentes (Pronto + scraping) → doublon avec deux IDs distincts
- `--linkedin-id-only` ne fusionne que les doublons à 100% certains (même `id_url_linkedin`) — sans risque de fausse fusion
- La dérive `entreprise_id` survient quand Phantombuster détecte un changement de boîte : `company_id_linkedin` est mis à jour mais `entreprise_id` peut pointer sur l'ancienne entreprise

**Vérifier qu'il ne reste plus de doublons visibles après fusion :**
```sql
SELECT COUNT(*) FROM contacts
WHERE id_url_linkedin IS NOT NULL AND masque = false
GROUP BY id_url_linkedin
HAVING COUNT(*) > 1;
-- Doit retourner 0 ligne
```

### Limites par format

**Export LinkedIn natif** : pas de `company_id_linkedin`, pas de `company_name`, pas de `location`, pas d'`id_url_linkedin`. Les contacts arrivent sans rattachement entreprise. Attendre un export Pronto enrichi ou enrichir via Phantombuster.

**Export Pronto** : 3 variantes de colonnes gérées automatiquement par `normalizeRow()` dans le script.

---

## 🔧 Scripts utilitaires

| Script | Usage |
|--------|-------|
| `classify-persona-hierarchie.mjs` | Classifie automatiquement `persona` et `hierarchie` depuis le poste (Tier 1 en priorité). Lancer après chaque import. |
| `import-niveau-relation.mjs` | Met à jour `niveau_de_relation` depuis un fichier Excel fourni par un membre. |
| `detect-merge-duplicates.mjs` | Détecte les doublons contacts et propose une fusion. Option `--linkedin-id-only` pour ne traiter que les doublons certains (même `id_url_linkedin`). Gère les conflits `entreprise_id` explicitement. |
| `merge-from-xlsx.mjs` | Fusionne les doublons validés manuellement dans un xlsx. |
| `enrich-apollo.mjs` | Enrichit les entreprises sans taille via API Apollo.io. |
| `enrich-entreprises-enrichies.mjs` | Applique les données du fichier `ENTREPRISES_ENRICHIES.xlsx` en base. |
| `find-tier1-sans-relation-dans-xlsx.mjs` | Trouve les contacts Tier 1 sans relation membre dans les xlsx existants. |
| `map-industry-to-secteur.mjs` | Mappe les industries LinkedIn vers `secteur_digi`. BAF et Technologie & IT passent avant Éducation pour éviter les faux positifs. |
| `lib/secteur-overrides.mjs` | Règles par NOM d'entreprise (08/12/2026) : fausses entités → `hors_cible`, fonds / réseaux / cabinets prescripteurs → secteur « - Prescripteur ». Utilisé par `enrich-entreprises-enrichies.mjs`. Les règles par industrie : « Information Services » → Prestations aux entreprises, services aux bâtiments et restauration collective → Prestations, Luxe resserré, Agroalimentaire & Biens de consommation. |
| `verify-classification.mjs` | Vérifie la cohérence des classifications en base vs les règles du script. |

### Diagnostic dérive `entreprise_id` (à relancer après import massif)

Les scrapes Phantombuster mettent à jour `company_id_linkedin` sur le contact (nouveau poste) mais peuvent laisser `entreprise_id` pointer sur l'ancienne boîte. Requête de détection :

```sql
-- Contacts avec entreprise_id stale (vrais changements de boîte uniquement)
SELECT COUNT(*) AS nb_a_corriger
FROM contacts c
JOIN entreprises e_correct ON e_correct.company_id_linkedin = c.company_id_linkedin
JOIN entreprises e_current ON e_current.id = c.entreprise_id
WHERE c.company_id_linkedin IS NOT NULL
  AND c.entreprise_id != e_correct.id
  AND LOWER(REGEXP_REPLACE(e_correct.company_name, '[^a-zA-Z0-9]', '', 'g')) !=
      LOWER(REGEXP_REPLACE(e_current.company_name, '[^a-zA-Z0-9]', '', 'g'));
```

Si > 0, appliquer le bulk fix (contacts puis CMR) :

```sql
-- Fix contacts
UPDATE contacts c
SET entreprise_id = e_correct.id
FROM entreprises e_correct
JOIN entreprises e_current ON e_current.id = c.entreprise_id
WHERE e_correct.company_id_linkedin = c.company_id_linkedin
  AND c.entreprise_id != e_correct.id
  AND c.company_id_linkedin IS NOT NULL
  AND LOWER(REGEXP_REPLACE(e_correct.company_name, '[^a-zA-Z0-9]', '', 'g')) !=
      LOWER(REGEXP_REPLACE(e_current.company_name, '[^a-zA-Z0-9]', '', 'g'));

-- Fix CMR
UPDATE contacts_membres_relations cmr
SET entreprise_id = e_correct.id, company_name = e_correct.company_name
FROM contacts c
JOIN entreprises e_correct ON e_correct.company_id_linkedin = c.company_id_linkedin
JOIN entreprises e_current ON e_current.id = c.entreprise_id
WHERE cmr.contact_id = c.id
  AND c.entreprise_id != e_correct.id
  AND c.company_id_linkedin IS NOT NULL
  AND LOWER(REGEXP_REPLACE(e_correct.company_name, '[^a-zA-Z0-9]', '', 'g')) !=
      LOWER(REGEXP_REPLACE(e_current.company_name, '[^a-zA-Z0-9]', '', 'g'));
```

---

## 📊 Page `/membres` — détail des onglets (admin)

### Onglet "Contacts par Owner"
Tableau des membres Digi triés par nombre de contacts dont ils sont owner. Colonnes : Membre, Sélectionné, **Total Contacts activés** (colonne distincte visuellement — somme de À contacter + Contacté + Rdv pris + Intéressé), puis les autres statuts (À contacter, Contacté, Rdv pris, Intéressé, Pas intéressé, Client à date, Client Digileads).

**Filtres** : dropdown Statut (filtre par statut_contact) et dropdown Owner (filtre par membre). Pas de filtre par mois. Les badges statut sont colorés selon la palette : Sélectionné=rouge foncé, À contacter=bleu, Contacté=ambre, Rdv pris=teal, Intéressé=vert, Pas intéressé=gris, Client à date=violet, Client Digileads=navy.

**Dates** : sous chaque badge statut s'affiche la date du dernier changement de statut (depuis `qualification_logs`), sauf pour "Sélectionné" qui a sa propre logique.

**Dépliage par membre** : cliquer sur un membre charge via RPC `get_owner_a_contacter_contacts` et affiche les contacts en sous-lignes. Dans la colonne "Sélectionné", un bouton **Message à envoyer** ouvre la modale de prévisualisation.

**Modale prévisualisation** :
- Barre de variables visuelles (Owner, Contact, Poste, Entreprise, Relation, AM) pour voir en un coup d'œil ce qui a été injecté dans le message
- Textarea éditable avec le message personnalisé pré-rempli
- Bouton **Copier** (presse-papiers) pour copier le texte et l'envoyer manuellement sur Slack
- Bouton **Marquer comme envoyé** : enregistre la date dans `last_message_sent_at` sur le contact ET dans `last_relance_contact_at` sur le membre, ferme la modale, et affiche "✓ Message envoyé · il y a Xh" sur la ligne du contact (persistant — lu depuis `contacts.last_message_sent_at`)
- **Pas d'envoi automatique** : l'admin envoie le message lui-même sur Slack en mettant owner et AM en copie

### Onglet "Vue Tier"
Tableau par membre avec répartition Tier 1 / Tier 2 / Tier 3 / Hors-Tier / Hors cible / Sans tier + colonne "À qualifier T1" (contacts Tier 1 sans niveau de relation). Bouton **Relancer** par ligne (si slack_user_id présent, non bloqué 24h via `last_slack_nudge_at`) → envoi direct sans modale. Bouton global "Relancer les N" en haut → envoie à tous les membres éligibles en une fois.

**Toggle "À qualifier T1 uniquement"** : filtre les membres n'ayant aucun contact Tier 1 à qualifier.

### Onglet "Vue Membre Digi"
Sélecteur de membre + filtres (tier, secteur). Affiche les contacts du membre sélectionné avec leurs détails. Bouton Slack individuel → relance "qualifier" (même règle `last_slack_nudge_at` 24h).

---

## 📋 Page `/contacts` — détail

**Colonnes du tableau :** Contact, Entreprise, Statut, Historique, **Signal**, Relation (scoped uniquement), Digi, Score.

**Colonne Signal (signal d'affaire) :** pastille bleue cliquable (nouvel onglet) si le contact et/ou son entreprise a un Google Doc (« Ent. » / « Contact » si les deux). Visible par tous les rôles ; liens chargés par requête complémentaire sur les ids de la page (les RPC ne sont pas modifiées). Le drawer contact (admin) permet d'éditer le lien du contact et affiche celui de l'entreprise en lecture seule. Pas de filtre « avec signal ».

**Badges colorés :**
- `statut_contact` : Sélectionné=rouge foncé, À contacter=bleu, Contacté=ambre, Rdv pris=teal, Intéressé=vert, Pas intéressé=gris, Client à date=violet, Client Digileads=navy
- `historique_relationnel` : Réservé=ambre, Deal/Mission en cours=ambre, A recontacter N+1=orange, En attente de retour=bleu, Ancien client Digi=violet, Jamais contacté=gris, Contact non pertinent=gris, A quitté l'entreprise=gris, A changé de poste=bleu ciel

**Filtres disponibles :** Tier, Statut contact, Historique relationnel, Owner, Account Manager. Bouton "Effacer" si filtre actif.

**Qualification en lot (vue scoped uniquement — membre ou admin avec « Mes contacts ») :** colonne de cases à cocher (+ « tout sélectionner » sur la page). Dès qu'au moins un contact est coché, une barre d'action sticky propose de choisir un niveau de relation et de l'appliquer en une fois (`UPDATE contacts_membres_relations … WHERE membre_id = moi AND contact_id IN (…)`). Ne modifie que la relation du membre connecté ; la sélection ne porte que sur la page affichée.

**Colonne Digi cliquable :** le badge ouvre un popover listant les membres Digi en relation avec le contact et leur niveau. Chiffre et liste viennent de la même requête (RPC batch `get_membres_en_relation_for_contacts(p_contact_ids uuid[])`, SECURITY DEFINER) et ne comptent que les membres `actif = true` ET `partager_contacts = true` — donc le chiffre peut différer de `nb_personnes_digi_relation` (cache qui compte tous les membres, utilisé pour le scoring). En vue « mes contacts » le membre connecté est exclu ; si personne d'autre → tiret. Le tiroir contact (admin) applique le même masquage dans la section « Relations Digi » (affichage seul : le score enregistré reste calculé sur toutes les relations). Migration `20261118140000_membres_en_relation_partageurs_batch.sql` à appliquer en base **avant** le déploiement (elle remplace `get_contact_membres_en_relation`).

---

## 🏢 Page `/entreprises` — détail

**Filtres disponibles :** Tier (inclut "Hors cible"), bouton toggle **Client Digileads**, Secteur (multi-select), Account Manager. Bouton "Effacer" si filtre actif.

**Colonne Signal :** pastille « Doc » cliquable si `google_doc_url` renseigné, visible par tous les rôles. Le lien s'édite dans le drawer entreprise (admin), section « Signal d'affaire ».

**Logo ⚡ (Zap ambre)** affiché sur les lignes dont `statut_entreprise = 'Devenu client Digileads'`. Remplace l'ancien DigiIcon (qui était basé sur `is_digi_client` / `statut_digi`).

**Hiérarchie groupe/filiale (drawer, section Structure) :** une filiale se crée en choisissant une « Entité mère » (la recherche ne propose que les entreprises `is_parent_entity = true`) ; `is_subsidiary` est posé automatiquement. Une entreprise peut être à la fois entité mère et filiale (hiérarchie à plusieurs niveaux, ex. Groupe Crédit Agricole → Crédit Agricole Consumer Finance → ses filiales) : aucun blocage dans l'app, il faut juste veiller au sens du lien.

**Coquilles (`is_stub`) :** quand la maison mère d'un groupe n'existe pas en base, on crée une ligne minimale (`company_name`, `is_stub = TRUE`, `is_parent_entity = TRUE`, `source_acquisition = 'reference_groupe'`) pour pouvoir y rattacher les filiales. Elles sont masquées de la liste Entreprises (filtre admin **« À enrichir »** pour les retrouver, badge « Maison mère à enrichir ») et exclues de `get_dashboard_stats`, `get_secteur_stats`, `get_activation_entreprise_stats` / `_list` et de l'export. Le sélecteur « Entité mère » du drawer les propose normalement. Règles : ne créer une coquille qu'avec ≥ 2 filiales à rattacher ; quand la vraie entreprise est importée/enrichie, **compléter la coquille** (pas de doublon) puis repasser `is_stub = FALSE`. Détection des mères manquantes : `scripts/detect-missing-parents.sql` (contient aussi les requêtes de contrôle : coquilles sans filiale, coquilles à promouvoir). La migration `20261113120000_add_is_stub_flag.sql` doit être appliquée en base **avant** le déploiement du frontend (la liste filtre sur `is_stub`).

**Fiche entreprise (drawer) :** `statut_entreprise` n'est pas modifiable — positionné automatiquement par trigger. Le tier est calculé automatiquement (Typology + Secteur), mais une **checkbox "Marquer comme hors cible"** permet de forcer le tier à `Hors cible` (passe `hors_cible = true` en base).

---

## Règles pour Claude Code

- Avant toute implémentation complexe (nouveau schéma, Edge Function, nouvelle logique de scoring), passer en mode Plan et attendre validation
- Toute modification des règles AM → nouvelle migration SQL dans `supabase/migrations/` avec timestamp `YYYYMMDDHHMMSS_description.sql`
- Le trigger `compute_entreprise_tier_icp` et la fonction `computeTier` dans `src/lib/scoring/compute-tier.ts` doivent rester synchronisés — **exception : le cas `hors_cible = true` est géré uniquement par le trigger (pas dans computeTier) car c'est un override manuel côté DB**
- Le trigger `compute_contact_scoring` et la fonction `scoreContact` dans `src/lib/scoring/score-contact.ts` doivent rester synchronisés
