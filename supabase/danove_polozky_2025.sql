-- Jednorázový import výdajů a ostatních příjmů za rok 2025 z Excelu „Nájmy za rok 2025.xlsx“.
-- Spustit v Supabase SQL Editoru po schema.sql. Spouštět jen jednou (jinak se položky zdvojí).
-- Odpisy se do tabulky nevkládají, aplikace je dopočítává z bytů.
-- Příjmy z nájmu se také nevkládají, berou se z tabulky najemne.
insert into public.danove_polozky (rok, druh, byt_id, popis, castka) values
  -- výdaje z nájmu (§ 9)
  (2025, 'naklad_najem', null, 'Pojištění', 6912),
  (2025, 'naklad_najem', (select id from public.byty where nazev ilike 'Brand%' limit 1), 'Venkovní žaluzie', 79789),
  (2025, 'naklad_najem', (select id from public.byty where nazev ilike 'Brand%' limit 1), 'Kuchyně a šatny', 224561),
  (2025, 'naklad_najem', null, 'Daň z nemovitostí', 13596),
  -- výdaje OSVČ (§ 7)
  (2025, 'naklad_osvc', null, 'Alza – klávesnice a příslušenství', 927),
  (2025, 'naklad_osvc', null, 'Mironet – myš (1/2)', 3228.50),
  (2025, 'naklad_osvc', null, 'Dropbox', 2896.30),
  (2025, 'naklad_osvc', null, 'Apple – MacBook a iPhone', 76564.96),
  (2025, 'naklad_osvc', null, 'Internet – Podolanka', 7704),
  (2025, 'naklad_osvc', null, 'Mac Mini', 15508.80),
  (2025, 'naklad_osvc', null, 'Apple iPad Pro', 42470),
  (2025, 'naklad_osvc', null, 'HN – předplatné', 5528),
  -- ostatní příjmy (§ 8)
  (2025, 'prijem_8', null, 'Dodanění životního pojištění (2015–2024)', 147830),
  (2025, 'prijem_8', null, 'PORTU', 81740);
