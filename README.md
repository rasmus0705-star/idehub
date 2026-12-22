# IdéHub

IdéHub samler projekter, links, noter og påmindelser. Åbn appen på [GitHub Pages](https://rasmus0705-star.github.io/idehub/), og log ind med din Supabase-konto.

IdéHub viser installationspopupen ved første besøg. Hvis du vælger **Ikke nu**, kan du installere senere fra login-siden eller **Mere → Installér IdéHub**. I Chrome og Edge kan installationen også ligge i browserens menu. På iPhone og iPad vælger du **Del → Føj til hjemmeskærm** i Safari. Efter første online-login kan du åbne dine cachede data og gemme notater og links offline. Se ventende ændringer under **Mere**.

## Supabase og GitHub

- Projektet bruger det Supabase-projekt, som BeerSniffer er koblet til. Skemaet ligger i `supabase/schema.sql`, og adgang gives via `hub_members`.
- Adressen til nulstilling af kode skal stå under **Authentication → URL Configuration → Redirect URLs**. Behold de eksisterende adresser og den eksisterende Site URL.
- GitHub Pages udgiver fra `main` og roden. Appen bruger relative stier.
- Sidestatus tjekker offentlige adresser en gang i timen ved minut 17. IdéHub viser afvigelser, tidspunktet for sidste tjek og en advarsel, hvis et tjek er mere end tre timer gammelt. Med **Tjek status nu** på overblikket kan du opdatere status for dine aktive projekter på de kendte adresser med det samme. Andre adresser tjekkes via GitHub som normalt. Under **Actions → Sidestatus → Run workflow** kan du starte et manuelt tjek. GitHub kan deaktivere tidsplanen efter 60 dage uden aktivitet i et offentligt repo. Brug **Enable workflow** på samme side for at genaktivere den.
- Workflowet læser Supabase-adressen og servernøglen fra Actions-secrets. Frontend indeholder kun en offentlig publishable key.

## Import

Vælg **Mere → Importér bogmærker** for at vælge de mapper, du har eksporteret fra Chrome eller Edge. Du kan også indsætte en liste med links.

Der er ingen tidligere Idébank at migrere for dette projekt. En JSON-backup indeholder metadata om vedhæftninger. Selve filerne downloades fra den enkelte idé.

Kør kalender- og datotest med `node --test tests/*.test.mjs`.
