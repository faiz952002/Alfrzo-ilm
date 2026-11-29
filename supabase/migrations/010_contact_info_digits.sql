-- =====================================================================
-- Alfrzo Ilm migration 010_contact_info_digits.sql      *** DRAFT FOR REVIEW - NOT RUN ON PRODUCTION ***
-- Contact-info detection also understands phone numbers / emails written with the digits of 12 scripts:
-- Devanagari, Arabic-Indic, Extended Arabic-Indic, Fullwidth, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu,
-- Kannada, Malayalam (120 digits). Before the check, those digits are turned into ASCII 0-9; the three regular
-- expressions of migration 001 stay EXACTLY the same. Migration 001 itself is not edited.
--   * new internal function normalize_digits(text): immutable, strict, parallel safe, search_path pinned
--   * contains_contact_info(text) is re-created with the same signature, language, volatility, strictness, security,
--     configuration and permissions as in 001; only its body first normalises the digits
--   * the 10 functions that call contains_contact_info are not changed; existing rows are not re-checked or modified
--   * letters are NOT normalised (e.g. fullwidth latin letters stay as they are)
-- Run AFTER 009. Safe-run guard: refuses before 009 or a second time and changes nothing when it refuses.
-- Rollback (never automatic): supabase/rollback/010_revert_contact_info_digits.sql
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.calls') is null or to_regprocedure('public.call_join(uuid)') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '009_calls.sql';
  end if;
  if to_regprocedure('public.normalize_digits(text)') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '010_contact_info_digits.sql';
  end if;
end $$;

-- the 120 digits of the 12 scripts (10 each, in the order of tests/fixtures/digit_scripts.json) -> ASCII 0-9
create function public.normalize_digits(t text) returns text
language sql immutable strict parallel safe set search_path = pg_catalog, pg_temp as $$
  select translate(t, '०१२३४५६७८९٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９০১২৩৪৫৬৭৮৯੦੧੨੩੪੫੬੭੮੯૦૧૨૩૪૫૬૭૮૯୦୧୨୩୪୫୬୭୮୯௦௧௨௩௪௫௬௭௮௯౦౧౨౩౪౫౬౭౮౯೦೧೨೩೪೫೬೭೮೯൦൧൨൩൪൫൬൭൮൯', '012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789');
$$;
revoke all on function public.normalize_digits(text) from public, anon, authenticated;

-- same three expressions as migration 001, applied to the normalised text (signature and properties unchanged)
create or replace function public.contains_contact_info(t text) returns boolean
language sql immutable as $$
  select n ~ '(\+?\d[\s\-\.]?){10,}'
      or n ~* '[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}'
      or n ~* '(https?://|www\.|wa\.me|t\.me)'
    from (select public.normalize_digits(t) as n) s;
$$;

-- self-check: every script maps 0 and 9 correctly, ASCII and other text stay untouched; otherwise nothing is kept
do $$
begin
  if char_length('०१२३४५६७८९٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９০১২৩৪৫৬৭৮৯੦੧੨੩੪੫੬੭੮੯૦૧૨૩૪૫૬૭૮૯୦୧୨୩୪୫୬୭୮୯௦௧௨௩௪௫௬௭௮௯౦౧౨౩౪౫౬౭౮౯೦೧೨೩೪೫೬೭೮೯൦൧൨൩൪൫൬൭൮൯') <> 120
     or public.normalize_digits('०९') <> '09'   -- devanagari
     or public.normalize_digits('٠٩') <> '09'   -- arabic_indic
     or public.normalize_digits('۰۹') <> '09'   -- extended_arabic_indic
     or public.normalize_digits('０９') <> '09'   -- fullwidth
     or public.normalize_digits('০৯') <> '09'   -- bengali
     or public.normalize_digits('੦੯') <> '09'   -- gurmukhi
     or public.normalize_digits('૦૯') <> '09'   -- gujarati
     or public.normalize_digits('୦୯') <> '09'   -- oriya
     or public.normalize_digits('௦௯') <> '09'   -- tamil
     or public.normalize_digits('౦౯') <> '09'   -- telugu
     or public.normalize_digits('೦೯') <> '09'   -- kannada
     or public.normalize_digits('൦൯') <> '09'   -- malayalam
     or public.normalize_digits('abc 0123456789 ٫ ,') <> 'abc 0123456789 ٫ ,'
     or not public.contains_contact_info('९८७६५४३२१०') or public.contains_contact_info('सन् २०२४') then
    raise exception 'SELF_CHECK_FAILED: digit mapping is wrong. Nothing was changed.';
  end if;
end $$;

commit;
