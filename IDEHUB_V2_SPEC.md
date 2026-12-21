# IdéHub v2 – samlet spec

**Til:** Codex (implementering)  **Ejer:** Rasmus  **Dato:** 21-12-2026

IdéHub flytter fra FastAPI og SQLite til en ren PWA på GitHub Pages med data i Supabase. Appen skal give:

1. **Overblik** over alle mine hjemmesider, apps og arrangementer (projekter) med deres links.
2. **Et sted at skrive idéer ned** hurtigt (gerne med diktering) og vende tilbage til dem senere.
3. **Adgang fra både telefon og pc**, installeret som app.

Hele specen bygges i den rækkefølge, der står i afsnit 14. Hver milepæl skal virke og committes, før den næste påbegyndes.

---

## 1. Beslutninger

| Emne | Beslutning |
|---|---|
| Frontend | Vanilla JS (ES-moduler) uden build-trin. Hostes på GitHub Pages fra roden af `main`. |
| Backend | Ingen egen server. Al data går direkte til Supabase med supabase-js v2. |
| Supabase-projekt | Det eksisterende BeerSniffer-projekt. Alle tabeller har præfikset `hub_`. |
| Login | Supabase Auth med email og kode. Sessionen huskes, så jeg forbliver logget ind. |
| Adgang | RLS på alle tabeller. Kun brugere i `hub_members` kan oprette data. |
| Routing | Hash-router (`#/overblik`, `#/projekt/beersniffer` osv.), så GitHub Pages ikke giver 404. |
| Sprog | Al UI-tekst er på dansk. Kode, tabeller og værdier er på engelsk. |
| Tidszone | Gem som `timestamptz`, og vis med `Intl.DateTimeFormat('da-DK', { timeZone: 'Europe/Copenhagen' })`. |
| Forventet URL | `https://rasmus0705-star.github.io/idehub/`. Alle stier i manifest og SW skal derfor være relative (`./`). |

---

## 2. Arbejdsregler for Codex

- **Ingen hemmeligheder i repoet.** Repoet er offentligt, fordi GitHub Pages kræver det. `config.js` må kun indeholde Supabase-URL og anon/publishable key, som er offentlige og beskyttet af RLS. Service role key må aldrig stå i frontend eller i repoet. Den bruges kun i `.env` lokalt (gitignored) og i GitHub Secrets.
- **Brugerdata er aldrig markup.** Titler, noter, URL'er og tags sættes med `textContent`. Brug aldrig `innerHTML` med brugerdata. Et link må kun gøres klikbart, hvis URL'en starter med `http://` eller `https://`.
- Links åbnes med `target="_blank" rel="noopener noreferrer"`.
- Migreringsscripts skal have et `--dry-run`, som er standard. Der skrives kun ved `--apply`.
- Hvis det eksisterende IdéHub-repo genbruges, flyttes FastAPI-koden til `/legacy/` og slettes først, når migreringen er verificeret.
- Ingen npm-afhængigheder i frontend. Biblioteker hentes som fastlåste ESM-versioner fra jsDelivr.
- Hver milepæl afsluttes med en kort note i `CHANGELOG.md`.

---

## 3. Filstruktur

```
/index.html
/manifest.webmanifest
/sw.js
/config.js                  # SUPABASE_URL + SUPABASE_ANON_KEY (offentlige)
/config.example.js
/css/app.css
/js/app.js                  # opstart, router, auth-gate
/js/supabase.js             # klient
/js/store.js                # cache (IndexedDB) + outbox + synk
/js/views/login.js
/js/views/overview.js
/js/views/project.js
/js/views/ideas.js
/js/views/idea.js
/js/views/links.js
/js/views/settings.js
/js/components/quick-add.js
/js/components/link-form.js
/js/components/project-form.js
/js/components/date-chip.js
/js/lib/date-da.js          # dansk datoparser (ren funktion, ingen DOM)
/js/lib/ics.js
/js/lib/suggest.js          # forslag til projekt
/js/lib/bookmarks.js        # import af browser-bogmærker
/js/lib/labels.js           # danske labels for alle enum-værdier
/icons/                     # 192, 512, maskable 512, apple-touch 180
/supabase/schema.sql
/tools/migrate_sqlite.py
/tools/site_check.mjs
/.github/workflows/site-check.yml
/tests/date-da.test.mjs
/README.md
/CHANGELOG.md
/.gitignore                 # .env, *.db, __pycache__
```

---

## 4. Database – `supabase/schema.sql`

Køres i SQL Editor i BeerSniffer-projektet. Scriptet skal kunne køres igen uden fejl.

```sql
-- ============ Hjælpere ============
create table if not exists public.hub_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.hub_is_member()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.hub_members where user_id = auth.uid());
$$;

create or replace function public.hub_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============ Projekter ============
create table if not exists public.hub_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  kind text not null default 'website'
    check (kind in ('website','app','event','other')),
  status text not null default 'idea'
    check (status in ('live','active','idea','paused','archived')),
  emoji text,
  color text,
  description text,
  next_task text,
  keywords text[] not null default '{}',
  status_url text check (status_url is null or status_url ~ '^https://'),
  freshness_url text check (freshness_url is null or freshness_url ~ '^https://'),
  freshness_json_path text,
  freshness_max_hours int not null default 48,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

-- ============ Links ============
create table if not exists public.hub_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid references public.hub_projects(id) on delete set null,
  title text not null check (length(title) between 1 and 200),
  url text not null check (url ~ '^https?://'),
  type text not null default 'live'
    check (type in ('live','admin','repo','database','analytics','seo','docs','other')),
  is_favorite boolean not null default false,
  note text,
  sort_order int not null default 0,
  last_opened_at timestamptz,
  client_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ Idéer ============
create table if not exists public.hub_ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid references public.hub_projects(id) on delete set null, -- null = Indbakke
  title text not null default '',
  body text not null default '',
  status text not null default 'new'
    check (status in ('new','considering','active','done','dropped')),
  tags text[] not null default '{}',
  priority smallint not null default 2 check (priority between 1 and 3),
  pinned boolean not null default false,
  remind_at timestamptz,
  reminder_done boolean not null default false,
  last_viewed_at timestamptz not null default now(),
  client_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ Vedhæftninger ============
create table if not exists public.hub_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  idea_id uuid not null references public.hub_ideas(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes int not null,
  created_at timestamptz not null default now()
);

-- ============ Site-status (skrives af GitHub Action) ============
create table if not exists public.hub_site_checks (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.hub_projects(id) on delete cascade,
  checked_at timestamptz not null default now(),
  ok boolean not null,
  http_status int,
  response_ms int,
  freshness_at timestamptz,
  error text
);

-- ============ Indeks ============
create index if not exists hub_links_user_idx   on public.hub_links (user_id, project_id);
create index if not exists hub_ideas_user_idx   on public.hub_ideas (user_id, status);
create index if not exists hub_ideas_remind_idx on public.hub_ideas (user_id, remind_at) where remind_at is not null;
create index if not exists hub_att_idea_idx     on public.hub_attachments (idea_id);
create index if not exists hub_checks_proj_idx  on public.hub_site_checks (project_id, checked_at desc);

-- ============ updated_at-triggere ============
drop trigger if exists hub_projects_updated on public.hub_projects;
create trigger hub_projects_updated before update on public.hub_projects
  for each row execute function public.hub_set_updated_at();

drop trigger if exists hub_links_updated on public.hub_links;
create trigger hub_links_updated before update on public.hub_links
  for each row execute function public.hub_set_updated_at();

drop trigger if exists hub_ideas_updated on public.hub_ideas;
create trigger hub_ideas_updated before update on public.hub_ideas
  for each row execute function public.hub_set_updated_at();

-- ============ RLS ============
alter table public.hub_members     enable row level security;
alter table public.hub_projects    enable row level security;
alter table public.hub_links       enable row level security;
alter table public.hub_ideas       enable row level security;
alter table public.hub_attachments enable row level security;
alter table public.hub_site_checks enable row level security;

-- members: man kan kun se sin egen række. Rækker indsættes manuelt i SQL Editor.
drop policy if exists hub_members_select on public.hub_members;
create policy hub_members_select on public.hub_members
  for select to authenticated using (user_id = (select auth.uid()));

-- projects
drop policy if exists hub_projects_select on public.hub_projects;
create policy hub_projects_select on public.hub_projects
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists hub_projects_insert on public.hub_projects;
create policy hub_projects_insert on public.hub_projects
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.hub_is_member());
drop policy if exists hub_projects_update on public.hub_projects;
create policy hub_projects_update on public.hub_projects
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists hub_projects_delete on public.hub_projects;
create policy hub_projects_delete on public.hub_projects
  for delete to authenticated using (user_id = (select auth.uid()));

-- links (project_id skal tilhøre samme bruger)
drop policy if exists hub_links_select on public.hub_links;
create policy hub_links_select on public.hub_links
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists hub_links_insert on public.hub_links;
create policy hub_links_insert on public.hub_links
  for insert to authenticated
  with check (
    user_id = (select auth.uid()) and public.hub_is_member()
    and (project_id is null or exists (
      select 1 from public.hub_projects p
      where p.id = project_id and p.user_id = (select auth.uid())))
  );
drop policy if exists hub_links_update on public.hub_links;
create policy hub_links_update on public.hub_links
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (project_id is null or exists (
      select 1 from public.hub_projects p
      where p.id = project_id and p.user_id = (select auth.uid())))
  );
drop policy if exists hub_links_delete on public.hub_links;
create policy hub_links_delete on public.hub_links
  for delete to authenticated using (user_id = (select auth.uid()));

-- ideas (samme mønster som links)
drop policy if exists hub_ideas_select on public.hub_ideas;
create policy hub_ideas_select on public.hub_ideas
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists hub_ideas_insert on public.hub_ideas;
create policy hub_ideas_insert on public.hub_ideas
  for insert to authenticated
  with check (
    user_id = (select auth.uid()) and public.hub_is_member()
    and (project_id is null or exists (
      select 1 from public.hub_projects p
      where p.id = project_id and p.user_id = (select auth.uid())))
  );
drop policy if exists hub_ideas_update on public.hub_ideas;
create policy hub_ideas_update on public.hub_ideas
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (project_id is null or exists (
      select 1 from public.hub_projects p
      where p.id = project_id and p.user_id = (select auth.uid())))
  );
drop policy if exists hub_ideas_delete on public.hub_ideas;
create policy hub_ideas_delete on public.hub_ideas
  for delete to authenticated using (user_id = (select auth.uid()));

-- attachments (idéen skal tilhøre samme bruger)
drop policy if exists hub_att_select on public.hub_attachments;
create policy hub_att_select on public.hub_attachments
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists hub_att_insert on public.hub_attachments;
create policy hub_att_insert on public.hub_attachments
  for insert to authenticated
  with check (
    user_id = (select auth.uid()) and public.hub_is_member()
    and exists (select 1 from public.hub_ideas i
                where i.id = idea_id and i.user_id = (select auth.uid()))
  );
drop policy if exists hub_att_delete on public.hub_attachments;
create policy hub_att_delete on public.hub_attachments
  for delete to authenticated using (user_id = (select auth.uid()));

-- site checks: kun læsning via ejet projekt. Skrives med service role (omgår RLS).
drop policy if exists hub_checks_select on public.hub_site_checks;
create policy hub_checks_select on public.hub_site_checks
  for select to authenticated using (exists (
    select 1 from public.hub_projects p
    where p.id = project_id and p.user_id = (select auth.uid())));

-- ============ Storage ============
insert into storage.buckets (id, name, public)
values ('hub-attachments', 'hub-attachments', false)
on conflict (id) do nothing;

drop policy if exists hub_storage_select on storage.objects;
create policy hub_storage_select on storage.objects
  for select to authenticated
  using (bucket_id = 'hub-attachments'
         and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists hub_storage_insert on storage.objects;
create policy hub_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'hub-attachments'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.hub_is_member());
drop policy if exists hub_storage_delete on storage.objects;
create policy hub_storage_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'hub-attachments'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ============ Giv mig adgang (ret email) ============
-- insert into public.hub_members (user_id)
-- select id from auth.users where email = 'DIN@EMAIL.dk'
-- on conflict do nothing;
```

### Danske labels (`js/lib/labels.js`)

| Felt | Værdi → label |
|---|---|
| project.kind | website=Hjemmeside, app=App, event=Arrangement, other=Andet |
| project.status | live=Live, active=I gang, idea=Idé, paused=Pause, archived=Arkiveret |
| link.type | live=Live-side, admin=Admin, repo=Repo, database=Database, analytics=Statistik, seo=SEO, docs=Dokumentation, other=Andet |
| idea.status | new=Ny, considering=Overvejer, active=I gang, done=Færdig, dropped=Droppet |
| idea.priority | 1=Høj, 2=Normal, 3=Lav |

---

## 5. Navigation og layout

- **Telefon (< 900 px):** bundmenu med *Overblik · Idéer · Links · Mere* og en flydende **+**-knap.
- **Pc (≥ 900 px):** sidemenu med de samme punkter samt en liste over aktive projekter (ikke arkiverede), sorteret efter `sort_order`.
- **+-knappen:** et tryk åbner *Hurtigt notat*. Et langt tryk eller den lille pil åbner en menu med *Nyt notat · Nyt link · Nyt projekt*.
- Temaet følger systemet (lyst/mørkt) og kan overstyres i Indstillinger.
- Trykflader skal være mindst 44 px. Skrifttypen er systemfonten.

---

## 6. Skærme

### 6.1 Login (`#/login`)
- Email og kode, plus knappen *Glemt kode* (Supabase reset, redirect til appens URL).
- Er brugeren logget ind, men ikke i `hub_members`, vises: "Din bruger har ikke adgang til IdéHub endnu." Ingen data vises.

### 6.2 Overblik (`#/overblik`, forside)
Sektioner i denne rækkefølge. Tomme sektioner skjules.

1. **Påmindelser:** idéer med `remind_at <= now()` og `reminder_done = false`. Knapper: *Færdig* (sætter `reminder_done`) og *Udsæt* (1 dag / 1 uge / vælg dato).
2. **Favoritlinks:** links med `is_favorite`, vist som chips. Et tryk åbner linket.
3. **Projekter:** et kort for hvert projekt, der ikke er arkiveret. Kortet viser emoji, navn, status-badge, statusprik for site-check (afsnit 13), antal åbne idéer (`new`, `considering` og `active`) og *Næste opgave* (én linje). Knappen **↗** åbner projektets første link af typen `live`. Et tryk på kortet åbner projektsiden. Kortene kan filtreres med chips efter type: Hjemmesider · Apps · Arrangementer.
4. **Indbakke:** antal idéer uden projekt plus knappen *Sortér* (åbner Idéer filtreret på Indbakke).
5. **Gense:** op til 5 idéer med status `new` eller `considering`, hvor `last_viewed_at` er ældre end intervallet i Indstillinger (standard 30 dage). De ældste vises først. Knapper:
   - *Stadig relevant*: sætter `last_viewed_at = now()`.
   - *Skift status*
   - *Drop*: sætter status `dropped`.

   Det er denne sektion, der sørger for, at jeg vender tilbage til idéerne.

### 6.3 Projektside (`#/projekt/:slug`)
- Header med emoji, navn, status og type plus knapperne *Rediger* og *Arkivér*.
- Feltet **Næste opgave** kan redigeres direkte og gemmes ved blur.
- **Links** grupperet efter type i fast rækkefølge: Live-side, Admin, Repo, Database, Statistik, SEO, Dokumentation, Andet. Hver række har titel, domæne (lille), en favorit-stjerne og en kopiér-knap. Admin og Database får et 🔒-ikon. *+ Link* er udfyldt med projektet.
- **Idéer** for projektet: åbne idéer først, derefter en foldet sektion *Færdige/droppede*. *+ Idé* er udfyldt med projektet.
- **Site-status**, hvis `status_url` er sat: seneste tjek, svartid, dataalder og en mini-historik med prikker for de sidste 14 tjek.

### 6.4 Idéer (`#/ideer`)
- Et søgefelt, der søger i titel, tekst og tags. Søgningen sker lokalt på cachede data, så den virker offline.
- Filterchips:
  - status (standard: alle åbne)
  - projekt (inkl. *Indbakke*)
  - tag
  - *Fastgjorte*
- Sortering: *Senest ændret* (standard), *Oprettet*, *Prioritet*.
- Hver række viser titel (eller første linje af teksten), projekt-chip, status, tags og relativ tid ("for 3 dage siden").
- Swipe til venstre på telefon: *Drop*. Swipe til højre: *Færdig*. På pc er det knapper ved hover.

### 6.5 Idé-detalje (`#/ide/:id`)
- Når idéen åbnes, opdateres `last_viewed_at` (højst én gang pr. visning).
- Felter: titel, tekst (autosize textarea), projekt (dropdown + *Indbakke*), status, prioritet, tags (chip-input med autocomplete fra eksisterende tags) og fastgjort.
- Der gemmes automatisk 800 ms efter sidste tastetryk og ved blur, med indikatoren "Gemt" / "Gemmer…" / "Offline – gemmes senere".
- **Datochip** (afsnit 10) under teksten, hvis der er fundet en dato.
- **Påmind mig:** vælg dato og tid (hurtigvalg: i morgen 9:00, om en uge, vælg). Knappen *Ryd* fjerner påmindelsen.
- **Vedhæftninger** (afsnit 12).
- *Slet* kræver bekræftelse.

### 6.6 Links (`#/links`)
- Alle links grupperet efter projekt (*Uden projekt* til sidst), med søgning i titel, URL og note.
- Filter efter type samt *Kun favoritter*.
- Sortering: *Projekt* (standard), *Senest åbnet*, *A–Å*.
- Når et link åbnes, opdateres `last_opened_at`.
- Knappen **Importér** åbner afsnit 11.2.

### 6.7 Hurtigt notat (modal / bottom sheet)
- Et stort tekstfelt med autofokus, så tastaturet åbner med det samme og diktering via telefonens tastatur virker.
- Projekt-forslag (afsnit 9) vises som chip under feltet. Et tryk accepterer det. Der vælges aldrig projekt automatisk.
- Datochip vises live, mens der skrives.
- *Gem* (Ctrl/Cmd+Enter på pc) gemmer med `client_id = crypto.randomUUID()`. Uden valgt projekt havner notatet i Indbakken. Titlen bliver første linje (max 80 tegn), og resten bliver teksten.
- Hvis teksten kun er en URL, foreslås *Gem som link i stedet?*.

### 6.8 Link-formular
- URL (påkrævet, valideres), titel og projekt.
- Titlen foreslås ud fra domænet, hvis den er tom. Titlen på siden hentes ikke (CORS).
- Projektet foreslås ud fra domænet (afsnit 9).
- Type (standard `live`), favorit og note.

### 6.9 Projekt-formular
- Navn, slug (auto fra navn: æ→ae, ø→oe, å→aa, resten a–z0–9-), type, status, emoji og farve (8 faste farver).
- Beskrivelse, nøgleord (chip-input) og sortering.
- Sektionen **Site-status (valgfri)** med `status_url`, `freshness_url`, `freshness_json_path` og `freshness_max_hours`.

### 6.10 Mere / Indstillinger (`#/mere`)
- Liste over alle projekter inkl. arkiverede, med træk-for-at-sortere (sætter `sort_order`).
- Gense-interval: 14 / 30 / 60 dage (gemmes i localStorage).
- Tema: System / Lyst / Mørkt.
- **Eksportér alt (JSON)** som backup og **Importér JSON** (upsert på `id`, med forhåndsvisning af antal).
- Importér bogmærker (afsnit 11.2).
- Status for offline-kø: "3 ændringer venter" og knappen *Synk nu*.
- *Log ud*.
- Appversion (fra `sw.js`-konstanten).

---

## 7. Data, cache og offline (`js/store.js`)

- **Cache:** ved opstart vises data fra IndexedDB med det samme, og derefter hentes friske data fra Supabase. Alle tre tabeller hentes fuldt (forventet < 2.000 rækker i alt). IndexedDB bruges via en lille wrapper uden bibliotek.
- **Realtime er ikke nødvendigt.** Der genhentes ved `visibilitychange` (når appen kommer i forgrunden) og ved `online`.
- **Outbox:** alle create/update/delete går gennem `store.mutate(table, op, row)`:
  1. Ændringen anvendes optimistisk i den lokale cache og UI.
  2. Den lægges i outbox (IndexedDB) med tidsstempel.
  3. Outbox tømmes i rækkefølge, når der er net. Creates bruger `upsert` på `client_id`, så en gentagelse aldrig giver dubletter.
  4. Fejler en ændring permanent (4xx), vises en fejl-toast, og ændringen flyttes til en liste "Fejlede ændringer" i Mere med knapperne *Prøv igen* og *Kassér*.
- **Konflikter:** last-write-wins. Der er kun én bruger.
- **Service worker (`sw.js`):**
  - App-shell (HTML, CSS, JS, ikoner) caches cache-first med versioneret cache-navn (`idehub-v<VERSION>`). Gamle caches slettes ved `activate`.
  - Kald til Supabase går altid direkte til nettet. SW'en cacher dem ikke.
  - Når der er en ny version, vises banneret "Ny version – genindlæs" (`skipWaiting` ved klik).

---

## 8. PWA og "Del til IdéHub"

`manifest.webmanifest`:

```json
{
  "name": "IdéHub",
  "short_name": "IdéHub",
  "start_url": "./#/overblik",
  "scope": "./",
  "display": "standalone",
  "background_color": "#111318",
  "theme_color": "#111318",
  "lang": "da",
  "icons": [
    { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "shortcuts": [
    { "name": "Nyt notat", "url": "./#/ny/notat" },
    { "name": "Nyt link",  "url": "./#/ny/link" }
  ],
  "share_target": {
    "action": "./",
    "method": "GET",
    "params": { "title": "title", "text": "text", "url": "url" }
  }
}
```

- **Delt indhold** (Android/Chrome, når appen er installeret): `app.js` læser `title`, `text` og `url` fra query-strengen ved opstart og fjerner dem derefter med `history.replaceState`.
  - Mange apps lægger URL'en i `text` i stedet for i `url`. Træk derfor den første `https?://…` ud af `text`, hvis `url` er tom.
  - Er der en URL, åbnes Link-formularen udfyldt (titel = `title` eller domæne, projektforslag ud fra domæne).
  - Ellers åbnes Hurtigt notat med teksten.
- **Installation:** på Android vises knappen *Installér app* i Mere via `beforeinstallprompt`. På iOS vises en kort guide ("Del → Føj til hjemmeskærm"), hvis appen ikke kører standalone.
- `apple-touch-icon` og `<meta name="theme-color">` sættes i `index.html`.

---

## 9. Projekt-forslag (`js/lib/suggest.js`)

Forslagene er gratis og regelbaserede. Der er ingen AI i denne version.

- **Tekst:** match projektets `name`, `slug` og `keywords` mod teksten. Matchet er case-insensitivt, med ordgrænser og korrekt håndtering af æøå. Har præcis ét projekt det højeste antal træf, foreslås det. Ved lighed foreslås intet.
- **URL:** hostnavnet (uden `www.`) matches mod hostnavnene på alle eksisterende links. Det projekt, der har flest links på samme host, foreslås. Eksempel: en URL på `beersniffer.dk` giver BeerSniffer.
- Forslaget vises altid som chip, der skal accepteres med et tryk. Der flyttes aldrig noget automatisk.
- I Indbakke-visningen har hver idé uden projekt sin forslags-chip, så sortering kan klares med ét tryk pr. idé.

---

## 10. Dansk datogenkendelse (`js/lib/date-da.js`)

Det er en ren funktion: `parseDanishDate(text, now = new Date()) → { start: Date, allDay: boolean, match: string } | null`. Den finder det første datoudtryk i teksten. Alle beregninger sker i `Europe/Copenhagen`.

**Datoer:**
- `i dag`, `i morgen`, `i overmorgen`, `i aften` (= i dag, kl. 19 hvis ingen tid er angivet)
- Ugedage: `mandag`…`søndag`, også med `på`, `næste` eller `på næste` foran. Det giver den førstkommende forekomst efter i dag. Hvis i dag er den ugedag, og der er angivet et tidspunkt, der endnu ikke er passeret, bruges i dag.
- `i weekenden` giver førstkommende lørdag.
- `om N dage/dag`, `om en uge`, `om N uger`, `om en måned` (N kan være tal eller `en/et/to/tre/fire/fem`)
- Numerisk: `12/9`, `d. 12/9`, `den 12/9`, `12.9`, `12/9-2026`, `12/9 2026`, `12.09.2026`, `12-09-2026`, `2026-09-12`
- Med månedsnavn: `12. september`, `12 sep`, `den 12. sept. 2026`. Måneder: januar–december og forkortelserne jan, feb, mar/marts, apr, maj, jun, jul, aug, sep/sept, okt, nov, dec.
- Er dato uden årstal allerede passeret i år, bruges næste år.

**Tidspunkter** (kun sammen med en dato):
- `kl. 18`, `kl 18`, `klokken 18`, `kl. 18.30`, `kl. 18:30`, `18:30`, `18.30` (det sidste kun når det står lige efter en dato)
- Uden tidspunkt er `allDay` true.

**Ikke-match:** tal uden dato-kontekst (fx "3 flasker", "version 2.5", "18 kr."). Hellere intet match end et forkert.

**UI (datochip):** "📅 lør 27/12 kl. 18:00" med knapperne
- *Tilføj til kalender*: downloader en .ics-fil.
- *Påmind mig*: sætter `remind_at`. Ved heldagsdatoer bruges kl. 9:00.
- *✕*: skjuler chippen for denne idé. Det gemmes lokalt pr. idé-id.

**Tests:** `tests/date-da.test.mjs` køres med `node tests/date-da.test.mjs` og bruger en fast `now` (fx tirsdag 22-12-2026 10:00). Mindst 40 cases, herunder alle formater ovenfor, årsskifte (`5/1` i december giver næste år), "på lørdag kl. 18" på en lørdag før og efter kl. 18, og ikke-match-eksemplerne.

---

## 11. Import, eksport og migrering

### 11.1 Migrering fra gammel IdéHub (`tools/migrate_sqlite.py`)
- Første gang skal Codex selv inspicere skemaet i den gamle SQLite-fil og mappe felterne:
  - noter → `hub_ideas`
  - projekt/kategori-navne → `hub_projects` (oprettes, hvis de ikke findes, matchet på slug)
  - datoer → `created_at`
- Kørsel: `python tools/migrate_sqlite.py --db sti/til/idehub.db --user-email DIN@EMAIL.dk [--apply]`
- Scriptet læser `SUPABASE_URL` og `SUPABASE_SERVICE_ROLE_KEY` fra `.env` og slår `user_id` op ud fra emailen.
- Standard er dry-run: scriptet skriver kun, hvad der ville blive oprettet (antal og de første 10). Der skrives kun ved `--apply`.
- Scriptet er idempotent: hver gammel note får et deterministisk `client_id` (uuid5 af den gamle id), så en ny kørsel ikke giver dubletter.

### 11.2 Importér links
- **Bogmærker:** filen eksporteres fra Chrome/Edge ("Eksportér bogmærker", Netscape-HTML-format) og parses med `DOMParser` i `js/lib/bookmarks.js`.
  - Mappestrukturen vises som træ med afkrydsning, så jeg kan vælge, hvilke mapper og links der skal med.
  - Hver valgt mappe kan mappes til et eksisterende eller nyt projekt. Standard er projektforslag ud fra domæne.
  - Dubletter (samme URL findes allerede) springes over og tælles.
- **Indsæt liste:** en textarea med én pr. linje, enten `URL` eller `Titel | URL` eller `Titel | URL | type`. Linjerne vises som forhåndsvisning før import.

### 11.3 JSON-backup
- Eksporten er én fil, `idehub-backup-ÅÅÅÅ-MM-DD.json`, med alle projekter, links og idéer (ikke vedhæftede filer, kun deres metadata).

---

## 12. Vedhæftninger

- Billeder og PDF'er kan vedhæftes en idé. Kameraet åbnes direkte på telefonen med `<input type="file" accept="image/*,application/pdf" capture>` som en valgmulighed.
- Billeder skaleres ned i browseren før upload: max 1600 px på den længste side, JPEG kvalitet 0,8. PDF'er må max være 10 MB.
- Sti i storage: `{user_id}/{idea_id}/{uuid}-{filnavn}`. Bucket `hub-attachments` er privat.
- Visning: thumbnails via `createSignedUrl` (gyldig i 1 time). Et tryk åbner filen i fuld størrelse.
- Sletning fjerner både storage-objektet og rækken. Når en idé slettes, slettes dens storage-objekter først og derefter idéen (rækkerne forsvinder via cascade).
- Vedhæftninger kræver net. Offline er knappen deaktiveret med teksten "Kræver internet".

---

## 13. Site-status (GitHub Action)

Formålet er at kunne se på overblikket, om mine sider er oppe, og om data er friske (fx BeerSniffers daglige opdatering).

- **`.github/workflows/site-check.yml`:** `schedule: cron '17 3 * * *'` (03:17 UTC) plus `workflow_dispatch`. Bruger Node 20.
- **`tools/site_check.mjs`** (ingen afhængigheder, indbygget `fetch`):
  1. Henter alle projekter med `status_url` via Supabase REST med service role key.
  2. For hvert projekt:
     - `GET status_url` med 10 s timeout. `ok = status 200–399`. `http_status` og `response_ms` gemmes.
     - Er `freshness_url` sat, hentes den. Med `freshness_json_path` (fx `version` eller `meta.updated`) læses feltet som dato eller unix-tid. Uden sti bruges `Last-Modified`-headeren. Resultatet gemmes som `freshness_at`, og en eventuel fejl gemmes i `error`.
  3. Rækkerne indsættes i `hub_site_checks`.
  4. Rækker ældre end 90 dage slettes.
- **Secrets i repoet:** `SUPABASE_URL` og `SUPABASE_SERVICE_ROLE_KEY`.
- **Visning:**
  - Grøn prik: seneste tjek ok, og data er friske.
  - Gul prik: data er ældre end `freshness_max_hours`.
  - Rød prik: seneste tjek fejlede.
  - Grå prik: aldrig tjekket.

  Tooltip/undertekst: "Tjekket 03:17 · 240 ms · data fra i går".
- **Bemærk:** GitHub slår planlagte workflows fra i offentlige repoer efter 60 dage uden aktivitet i repoet, og man får en mail. README skal forklare, hvordan det slås til igen (Actions → workflowet → *Enable*). Alternativt kan workflowet ligge i BeerSniffer-repoet, som får commits dagligt.

---

## 14. Byggerækkefølge og acceptkriterier

**M1 – Database**
- `supabase/schema.sql` kører uden fejl, også anden gang.
- En bruger, der ikke er i `hub_members`, kan logge ind, men kan hverken læse eller oprette noget.
- Bruger A kan ikke se bruger B's data (testet med to testbrugere).

**M2 – App-skelet**
- Login/logud virker, og sessionen overlever genstart af appen.
- Hash-routeren virker for alle ruter. Ukendt rute går til `#/overblik`.
- Appen kan installeres på Android og pc (Chrome/Edge). Lighthouse PWA-tjek uden fejl.
- Siden virker fra `https://rasmus0705-star.github.io/idehub/` (relative stier).

**M3 – Projekter og links**
- Projekter og links kan oprettes, redigeres, slettes, arkiveres og sorteres.
- Overblikket viser projektkort, favoritlinks og ↗-knap.
- Projektsiden viser links grupperet efter type. Kopiér-knappen virker.
- Links-skærmen har søgning, filter og sortering, og `last_opened_at` opdateres.

**M4 – Idéer**
- Hurtigt notat åbner med tastaturet klar, og gem tager under 1 sek. for brugeren (optimistisk).
- Indbakke, filtre, søgning, tags, prioritet, fastgjort og swipe-handlinger virker.
- Gense-sektionen viser de rigtige idéer, og *Stadig relevant* fjerner dem igen.
- Projekt-forslag (tekst og URL) virker og kræver altid accept.

**M5 – Migrering, import og backup**
- Dry-run af `migrate_sqlite.py` viser korrekte antal. `--apply` to gange giver ingen dubletter.
- Import af bogmærker med mappevalg og projekt-mapping virker. Dubletter springes over.
- JSON-eksport og -import i ring (eksportér → slet testdata → importér) giver samme data.

**M6 – Offline og deling**
- Med flytilstand slået til kan appen åbnes med data, notater og links kan oprettes og redigeres, og de synkes uden dubletter, når nettet kommer igen.
- "Del til IdéHub" fra Chrome på Android åbner Link-formularen udfyldt. Deling af tekst fra en anden app åbner Hurtigt notat.
- Banneret om ny version vises efter deploy.

**M7 – Datoer, kalender og påmindelser**
- Alle tests i `tests/date-da.test.mjs` består.
- Datochip vises live i Hurtigt notat og Idé-detalje.
- .ics åbner korrekt i Google Kalender og Outlook (heldag og med tidspunkt, `VALARM` 30 min før ved tidspunkt).
- Påmindelser vises øverst på Overblik, når de forfalder, med *Færdig* og *Udsæt*. App-badge (`navigator.setAppBadge`) viser antal forfaldne, hvor browseren understøtter det.

**M8 – Vedhæftninger**
- Billeder (også direkte fra kamera) og PDF'er kan vedhæftes, vises og slettes.
- En anden bruger kan ikke hente filerne (testet med signed URL fra bruger A, hentet som bruger B via API).

**M9 – Site-status**
- Manuel kørsel af workflowet skriver rækker i `hub_site_checks`.
- Prikker og undertekst vises på kort og projektside. En nede-side (test med en ugyldig URL) giver rød prik.

---

## 15. Manuelle trin for Rasmus

1. Opret repoet `idehub` (offentligt) og slå GitHub Pages til (Settings → Pages → `main` / root).
2. Kør `supabase/schema.sql` i SQL Editor i BeerSniffer-projektet.
3. Opret din bruger (eller brug en eksisterende) og kør insert-linjen nederst i schema.sql med din email.
4. Supabase → Authentication → URL Configuration: tilføj `https://rasmus0705-star.github.io/idehub/` under **Redirect URLs**. Ret **ikke** Site URL, da andre projekter bruger den.
5. Kopiér `config.example.js` til `config.js` og udfyld URL og anon/publishable key.
6. Tilføj secrets til site-check i repoet: `SUPABASE_URL` og `SUPABASE_SERVICE_ROLE_KEY`.
7. Kør migreringen lokalt, først uden og derefter med `--apply`.
8. Eksportér bogmærker fra browseren og importér dem i appen.

---

## 16. Ikke i denne version

- AI-sortering af idéer. Kan senere tilføjes som en Supabase Edge Function, der kalder en sprogmodel. Det koster API-penge, så det skal være et bevidst valg.
- Web Push-notifikationer. Påmindelser kører i appen og via kalenderen (.ics med alarm), så der er ingen push-server.
- Deling af projekter og idéer med andre brugere. Datamodellen med `user_id` gør det muligt senere.
- Udgiver-funktioner i app-butikker. Det forbliver en PWA.
