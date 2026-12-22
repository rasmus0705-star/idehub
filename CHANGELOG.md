# Changelog

## 2026-12-22

- Rettet den manuelle netværksmåling i Supabase og skjult de fejlagtige målinger.
- Tilføjet **Tjek status nu** på overblikket, så aktive projekters sidestatus opdateres med det samme.

## 2026-12-21

- M1: IdéHub-skema og adgangsstyring. Skemaet kørt to gange lokalt og adgangsregler verificeret i Supabase. Ejerens eksisterende konto er tilføjet som medlem.
- M2: App-skal, login, resetformular, navigation og installation. Browserflow og caches testet lokalt med testkonto.
- M3: Projekter, links, favoritter, sortering, filtre og projektsider. Oprettelse og navigation verificeret i Chromium.
- M4: Hurtige notater, idéfiltre, redigering, statusskift og projektforslag. Gennemført browserflow fra oprettelse til færdig.
- M5: Bogmærker, linkliste, JSON-backup og SQLite-migrering. Linkimport med dubletkontrol testet i browser. Dry-run testet med SQLite-fixture; original databasefil er ikke tilgængelig.
- M6: IndexedDB-cache pr. konto, optimistiske ændringer, fejlkø og deling. Testet efter genindlæsning offline og efter genforbindelse. Supabase-biblioteket er fastlåst og gemt lokalt til offline-opstart.
- M7: Danske datoer, kalenderfiler og påmindelser. 52 dato- og kalendertests består, og datochippen vises i Chromium.
- M8: Billeder og PDF'er på idéer. Browserupload testet med PDF-fixture; live Storage-politikker tillader ejer, afviser andet medlem og holder bucket privat. Filvisning kræver en aktiv session.
- M9: Natligt sidetjek, dataalder og statushistorik. Kontrol af HTTP-fejl og dataalder testet; GitHub Actions læser sine krypterede secrets.
- Efterkontrol: Links kan arkiveres og gendannes. Mere viser appversion og iOS-vejledning. Loginets produktionsredirect er verificeret i Supabase.
- PWA v11: Installation fra login eller Mere, deling gennem login, mere robust offlinekø og opdatering uden at miste det åbne notat. Tagchips, bogmærkeimport og backupgendannelse er browser-testet.
- PWA v12: Installationspopup ved første besøg, genvej til installation og Safari-vejledning på iPhone og iPad.
- PWA v13: Favoritlinks vises samlet med projektnavn og mulighed for at folde flere links ud.
- PWA v14: Links vises under sammenfoldede projektgrupper med antal links. Søgning og sortering virker i grupperne.

## 2026-12-22

- PWA v15: Samlet sidestatus, tjek hver time og tydelig forskel på udfald, gamle data og forsinkede tjek.
