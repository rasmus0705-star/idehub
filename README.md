# IdéHub

IdéHub samler projekter, links, noter og påmindelser. Åbn appen på [GitHub Pages](https://rasmus0705-star.github.io/idehub/), og log ind med din Supabase-konto.

Installer appen fra **Mere** eller browserens menu. På iPhone vælger du **Del → Føj til hjemmeskærm** i Safari. Forbindelsen bruges til at synkronisere ændringer. Du kan se ventende og fejlede ændringer under **Mere**.

## Supabase og GitHub

- Projektet bruger det Supabase-projekt, som BeerSniffer er koblet til. Skemaet ligger i `supabase/schema.sql`, og adgang gives via `hub_members`.
- Adressen til nulstilling af kode skal stå under **Authentication → URL Configuration → Redirect URLs**. Behold de eksisterende adresser og den eksisterende Site URL.
- GitHub Pages udgiver fra `main` og roden. Appen bruger relative stier.
- Site-status kører om natten ved 03.17 UTC. Under **Actions → Sidestatus → Run workflow** kan du starte et manuelt tjek. GitHub kan deaktivere tidsplanen efter 60 dage uden aktivitet i et offentligt repo. Brug **Enable workflow** på samme side for at genaktivere den.
- Workflowet læser Supabase-adressen og servernøglen fra Actions-secrets. Frontend indeholder kun en offentlig publishable key.

## Import

Vælg **Mere → Importér bogmærker** for at vælge de mapper, du har eksporteret fra Chrome eller Edge. Du kan også indsætte en liste med links.

For noter fra den gamle IdéHub bruges `python tools/migrate_sqlite.py --db STI --user-email EMAIL` til dry-run. Med `--apply` skrives data til Supabase. Læg kun servernøglen i den ignorerede lokale `.env` eller i miljøet. En JSON-backup indeholder metadata om vedhæftninger. Selve filerne downloades fra den enkelte idé.

Kør kalender- og datotest med `node --test tests/date-da.test.mjs`.
