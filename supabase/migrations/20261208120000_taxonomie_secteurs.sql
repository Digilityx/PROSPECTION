-- Révision de la taxonomie secteur_digi (08/12/2026)
-- 1. Renommages : Public & Administrations -> Administrations & Organisations publiques/non lucratives
--                 Tourisme, Hôtellerie & Loisirs -> Hôtellerie, Restauration & Loisirs
-- 2. Nouveaux secteurs (contrainte CHECK à jour ci-dessous) : Organisations & Réseaux,
--    Agroalimentaire & Biens de consommation, et les 5 valeurs « [Secteur] - Prescripteur ».
-- 3. Trigger tier/icp : Hors-Tier suit le nouveau nom ; « BAF - Prescripteur » est Tier 1 comme BAF.

CREATE OR REPLACE FUNCTION compute_entreprise_tier_icp()
RETURNS TRIGGER AS $$
BEGIN
  -- Priorité au flag manuel
  IF NEW.hors_cible = TRUE THEN
    NEW.tier := 'Hors cible';
    NEW.icp  := FALSE;
    RETURN NEW;
  END IF;

  IF NEW.company_typology IS NULL
     OR NEW.company_typology IN ('TPE', 'Startup')
     OR NEW.secteur_digi IN ('Concurrent', 'Administrations & Organisations publiques/non lucratives') THEN
    NEW.tier := 'Hors-Tier';
    NEW.icp  := FALSE;
  ELSIF NEW.secteur_digi IS NULL THEN
    NEW.tier := 'Tier 3';
    NEW.icp  := FALSE;
  ELSIF NEW.secteur_digi IN ('Pharma/Santé', 'BAF', 'BAF - Prescripteur') THEN
    NEW.tier := 'Tier 1';
    NEW.icp  := TRUE;
  ELSE
    NEW.tier := 'Tier 2';
    NEW.icp  := TRUE;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Contrainte CHECK sur secteur_digi (créée hors migrations, nom : entreprises_secteur_digi_check)
-- Ordre : on la supprime, on renomme les données, puis on la recrée avec la nouvelle liste.
ALTER TABLE entreprises DROP CONSTRAINT IF EXISTS entreprises_secteur_digi_check;

-- Renommage des données existantes (le trigger recalcule tier/icp sur secteur_digi)
UPDATE entreprises
SET secteur_digi = 'Administrations & Organisations publiques/non lucratives'
WHERE secteur_digi = 'Public & Administrations';

UPDATE entreprises
SET secteur_digi = 'Hôtellerie, Restauration & Loisirs'
WHERE secteur_digi = 'Tourisme, Hôtellerie & Loisirs';

ALTER TABLE entreprises ADD CONSTRAINT entreprises_secteur_digi_check
  CHECK (secteur_digi IN (
    'Pharma/Santé', 'BAF', 'Éducation & Formation', 'Hôtellerie, Restauration & Loisirs',
    'Technologie & IT', 'Prestations aux entreprises', 'Media & Communication', 'Recrutement',
    'Commerce de Détail', 'Luxe', 'Services aux Consommateurs',
    'Organisations & Réseaux', 'Agroalimentaire & Biens de consommation',
    'Industrie & Énergie', 'Transports & Logistique', 'Immobilier & Construction',
    'Administrations & Organisations publiques/non lucratives', 'Concurrent',
    'BAF - Prescripteur', 'Organisations & Réseaux - Prescripteur', 'Recrutement - Prescripteur',
    'Administrations & Organisations publiques/non lucratives - Prescripteur', 'Technologie & IT - Prescripteur'
  ));

-- Auto-affectation AM : « BAF - Prescripteur » suit les mêmes règles que BAF
-- (reprend la version du 13/11/2026 avec l'exclusion des coquilles is_stub)
-- + seuls les membres actifs (actif = TRUE) sont éligibles : un membre parti n'est plus attribué
CREATE OR REPLACE FUNCTION auto_assign_account_manager()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ams uuid[];
BEGIN
  IF NEW.account_manager_id IS NOT NULL OR NEW.is_placeholder OR NEW.is_stub THEN
    RETURN NEW;
  END IF;

  IF NEW.secteur_digi = 'Pharma/Santé' THEN
    SELECT array_agg(id) INTO ams FROM membres_digilityx
     WHERE actif = TRUE AND full_name IN ('François Coulon', 'Clément Guichard', 'Alexandre Koch', 'Alexandra Martin');
  ELSIF NEW.secteur_digi IN ('BAF', 'BAF - Prescripteur') AND NEW.company_typology = 'Grand Groupe' THEN
    SELECT array_agg(id) INTO ams FROM membres_digilityx
     WHERE actif = TRUE AND full_name IN ('Julien Bechkri', 'Cindy Renard', 'Emmanuel Utard', 'Clément Maria');
  ELSIF NEW.secteur_digi IN ('BAF', 'BAF - Prescripteur')
    AND (NEW.company_typology IN ('ETI', 'PME', 'TPE') OR NEW.company_typology IS NULL) THEN
    SELECT array_agg(id) INTO ams FROM membres_digilityx
     WHERE actif = TRUE AND full_name IN ('Christophe Pelletier', 'Yanis Sif');
  END IF;

  IF ams IS NOT NULL AND array_length(ams, 1) > 0 THEN
    NEW.account_manager_id := ams[floor(random() * array_length(ams, 1)) + 1];
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
