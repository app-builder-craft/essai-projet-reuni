# Workspace applicatif

Profils natifs : angular-pwa.

Dépôt : app-builder-craft/essai-projet-reuni. Relecture : @soumailakouda.

Installer les dépendances avec bun install --frozen-lockfile --ignore-scripts
depuis cette racine ; le verrou candidat attend sa qualification native. Les
entrées approuvées vivent ici. Aucun lien vers les outils de création. Activez
le crochet dans chaque clone avec
`git config --local core.hooksPath web/.atelier/support/hooks`, puis lancez
`bun run verify`.

## Versions de l’atelier

Dans ce dépôt, lance les commandes depuis `web/`. Les deux workflows livrés ici
servent de modèles pour la configuration GitHub à la racine. La veille interroge
atelier-web.

Pour revoir une mise à jour depuis l’atelier, lance
`bun run update-app --repository-root "$P" --target-root "$P/web" --dry-run`,
avec `$P` le chemin absolu physique du dépôt. Garde ces deux chemins à
l’application du plan et à la reprise.

Chaque lundi, GitHub ouvre une issue si l’atelier a des versions plus récentes
et la ferme une fois le produit à jour. Lance `bun run check:versions-atelier` à
tout moment pour la même comparaison des versions communes aux deux verrous.
