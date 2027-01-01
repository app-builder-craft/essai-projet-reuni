# Schéma officiel DivKit

`schema.json` rassemble les références de `schema/div-data.json`, sans les
modifier. Le fichier indique la version du SDK et le commit du dépôt DivKit.
La version 33.15.0 provient du [commit cfe8a760](https://github.com/divkit/divkit/tree/cfe8a7605d6dc8a20121485c35251436402214f0/schema).
La licence d’origine est jointe. Ajv applique les adaptations d’expressions à
la lecture du kit.

Depuis l’atelier, mets à jour le schéma et sa licence en une commande, avec
la version retenue côté Android et le commit amont correspondant.

```sh
node exemples/studio/essais/rassembler-divkit.mjs <version> <commit-complet>
```
