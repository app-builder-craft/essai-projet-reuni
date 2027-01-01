# Les applications mobiles encore en service

Un site web change le même jour que le service. Un téléphone peut garder une ancienne version pendant des mois. Ce dossier protège ces versions : une PR qui en casserait une est refusée.

Un service sans application publiée n'a rien à faire : le dossier `en-service/` peut ne pas exister.

## À chaque publication mobile

1. Ouvre une PR qui contient une seule chose : une copie exacte du `contrat.json` avec lequel cette version a été construite et essayée.
2. Range-la dans `attentes/en-service/`, avec la plateforme et le numéro de build : `android-104.json`. Un seul fichier suffit pour plusieurs builds au même contrat, si la PR les nomme.
3. Garde dans `essais/` au moins un essai HTTP pour chaque comportement dont cette version dépend.

Ce fichier ne se modifie plus jamais. La garde refuse de le réécrire.

## Ce qui est vu, et ce qui ne l'est pas

| Changement dans le service | Vu par |
|---|---|
| Champ retiré, renommé, devenu obligatoire ou devenu facultatif en réponse | la comparaison des contrats |
| Nouveau droit exigé, droit renommé, statut de refus changé, taille plus stricte | la comparaison des contrats |
| Champ ajouté en réponse, nouvelle valeur possible | un avertissement : le moteur mobile les accepte, vérifie l'écran qui en dépend |
| Liste coupée en pages, ordre changé, moins d'essais de connexion permis, motif de refus changé sans être décrit | **seulement tes essais HTTP** |

## Changer quand même, en trois temps

1. **Ajoute.** Le service accepte et rend l'ancien et le nouveau.
2. **Fais migrer.** Publie la nouvelle application, qui n'utilise plus l'ancien. Enregistre son contrat.
3. **Retire.** Une PR à part supprime le contrat de l'ancienne version. Le service change ensuite, dans une autre PR.

## Arrêter de servir une ancienne version

C'est une décision du propriétaire, jamais une façon de repasser au vert. La PR de retrait dit la version, l'usage encore observé, ce que l'on ignore, la date et la raison. Une date écrite dans le contrat ne suffit pas : la protection dure jusqu'au retrait du fichier.

## Dans un projet complet

Les contrôles GitHub vivent à la racine du dépôt. Pour un service dans `apps/backend`, indique ce chemin aux trois endroits prévus : `SERVICE` dans Garde, `uses` et `service` dans Verify.
