# Déployer KCD Fashion sur Cloudflare Workers (gratuit, sans carte)

Structure : `public/` (site), `src/worker.js` (API), `wrangler.jsonc` (config), `schema.sql` (base).

1. Base de données : Storage & Databases → D1 → Create database `kcd-db`.
   Onglet Console : collez `schema.sql`, Execute.
   Copiez le "Database ID" (sur la page de la base).
2. Dans GitHub, ouvrez `wrangler.jsonc`, remplacez COLLEZ-ICI-LID-DE-VOTRE-BASE par cet ID, enregistrez (Commit).
3. Le Worker "fashion" se redéploie tout seul (commande : `npx wrangler deploy`, build vide).
4. Worker fashion → Settings → Variables and Secrets → Add : `ADMIN_PASSWORD`, type Secret, votre mot de passe. Deploy.
5. Ouvrez `votre-site.workers.dev/#admin`.
