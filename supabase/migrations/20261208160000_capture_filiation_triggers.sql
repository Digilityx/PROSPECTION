-- Capture dans le repo de deux triggers de filiation qui existaient déjà en base (créés hors migrations).
-- Copie fidèle des définitions lues dans Supabase le 08/12/2026 : aucune modification de comportement.
-- Documenté dans CLAUDE.md (section « Filiales : secteur hérité de la mère »).

-- 1) Quand le secteur d'une entreprise change, il est recopié sur toutes ses filiales directes
--    (récursif de proche en proche, car la mise à jour de la filiale redéclenche ce trigger).
CREATE OR REPLACE FUNCTION public.cascade_secteur_to_filiales()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD.secteur_digi IS DISTINCT FROM NEW.secteur_digi THEN
    UPDATE entreprises
       SET secteur_digi = NEW.secteur_digi
     WHERE parent_company_id = NEW.id
       AND secteur_digi IS DISTINCT FROM NEW.secteur_digi;
  END IF;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_cascade_secteur_to_filiales ON public.entreprises;
CREATE TRIGGER trg_cascade_secteur_to_filiales
  AFTER UPDATE OF secteur_digi ON public.entreprises
  FOR EACH ROW EXECUTE FUNCTION cascade_secteur_to_filiales();

-- 2) Règles de filiation : à l'INSERT, ou quand la filiation / l'effectif change :
--    - pas d'auto-référence ;
--    - le parent doit avoir au moins autant d'employés que la filiale (si les deux sont connus) ;
--    - la filiale HÉRITE du secteur du parent (si le parent en a un).
--    Et quand l'effectif d'un parent change, aucune filiale ne doit le dépasser.
CREATE OR REPLACE FUNCTION public.enforce_filiation_rules()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  parent_rec RECORD;
  bigger_filiale RECORD;
BEGIN
  -- Cas 1 : la row a un parent → valider + hériter
  IF NEW.parent_company_id IS NOT NULL THEN
    -- Ne déclencher les checks que si la filiation ou l'effectif change (ou INSERT)
    IF TG_OP = 'INSERT'
       OR OLD.parent_company_id IS DISTINCT FROM NEW.parent_company_id
       OR OLD.company_employee_count IS DISTINCT FROM NEW.company_employee_count THEN

      SELECT id, company_name, secteur_digi, company_employee_count
        INTO parent_rec
        FROM entreprises
        WHERE id = NEW.parent_company_id;

      -- Empêcher l'auto-référence
      IF parent_rec.id = NEW.id THEN
        RAISE EXCEPTION 'Une entreprise ne peut pas être sa propre filiale';
      END IF;

      -- Règle de taille : parent doit avoir >= employés que filiale (si les deux connus)
      IF NEW.company_employee_count IS NOT NULL
         AND parent_rec.company_employee_count IS NOT NULL
         AND NEW.company_employee_count > parent_rec.company_employee_count THEN
        RAISE EXCEPTION 'Filiation incohérente: "%" (% employés) ne peut être filiale de "%" (% employés) car le parent doit avoir la plus grande taille.',
          NEW.company_name, NEW.company_employee_count,
          parent_rec.company_name, parent_rec.company_employee_count;
      END IF;

      -- Hériter le secteur du parent (si parent en a un)
      IF parent_rec.secteur_digi IS NOT NULL THEN
        NEW.secteur_digi := parent_rec.secteur_digi;
      END IF;
    END IF;
  END IF;

  -- Cas 2 : l'effectif de CE parent change → vérifier que ses filiales ne le dépassent pas
  IF TG_OP = 'UPDATE'
     AND OLD.company_employee_count IS DISTINCT FROM NEW.company_employee_count
     AND NEW.company_employee_count IS NOT NULL THEN
    SELECT id, company_name, company_employee_count
      INTO bigger_filiale
      FROM entreprises
      WHERE parent_company_id = NEW.id
        AND company_employee_count IS NOT NULL
        AND company_employee_count > NEW.company_employee_count
      LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'Impossible de fixer l''effectif de "%" à % : la filiale "%" a % employés (règle: parent >= filiale).',
        NEW.company_name, NEW.company_employee_count,
        bigger_filiale.company_name, bigger_filiale.company_employee_count;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_enforce_filiation_rules ON public.entreprises;
CREATE TRIGGER trg_enforce_filiation_rules
  BEFORE INSERT OR UPDATE ON public.entreprises
  FOR EACH ROW EXECUTE FUNCTION enforce_filiation_rules();
