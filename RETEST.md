# IronPulse — Rapport de retest (Le Bro)

## Contexte du test
- Date : 11/12/2026, soirée (Europe/Paris)
- Version testée : main c35e51f / gh-pages ebe76f6 annoncés par Gemini (correctifs des 2 bugs ci-dessous) — retest à faire sur cette version
- Appareil / viewport : navigateur mobile ~514 px CSS, mode Cloud (synchro Google Sheets), badge « Cloud OK »
- Cache PWA/Service Worker : non vidé avant le relevé initial (à revérifier cache vidé au retest)

## Workflow
Fichier unique `RETEST.md` sur la branche `qa/retest`, écrasé à chaque passe (historique via Git). Gemini répond dans la section `## Réponse Gemini` en bas de ce fichier + message de commit clair. Aucune donnée personnelle réelle, aucune URL Apps Script ni clé dans ce fichier (repo public) : valeurs anonymisées uniquement.

## Bug 1 — Pesées non synchronisées
### Observé (avant correctif)
1. Appareil A (téléphone du propriétaire, mode Cloud) : section « Poids de Corps & Moyenne 7 jours » remplie, pesées visibles, tendance calculée.
2. Appareil B (navigateur appairé via lien de partage, mode Cloud, badge « Cloud OK ») : séances synchronisées visibles, mais section poids entièrement vide (« — » partout, seul le placeholder du champ de saisie est visible).
### Attendu
Les pesées saisies sur A apparaissent sur B après synchro ; moyenne 7 jours et tendance identiques sur les deux appareils ; migration douce des pesées locales préexistantes sans doublon.
### Critères d'acceptation
- [ ] Pesée saisie sur A visible sur B après synchro
- [ ] Pesées locales préexistantes retrouvées dans le cloud, sans doublon
- [ ] Moyenne 7 jours / tendance cohérentes entre appareils
- [ ] Mode Local pur toujours fonctionnel sans synchro
- [ ] Avertissement affiché si le Code.gs déployé ne contient pas saveBodyWeight

## Bug 2 — Durée d'effort écrasée à 1 min après modification
### Observé (avant correctif)
1. Séance Full Body validée, 25 séries, durée réelle ~75 min.
2. Modification d'une charge dans le journal après validation.
3. Durée affichée (journal + image de partage) : « 1 min ».
### Attendu
La durée d'origine est préservée lors d'une modification ; idéalement éditable manuellement.
### Critères d'acceptation
- [ ] Modifier une charge d'une séance passée ne change pas la durée affichée
- [ ] Image de partage après modification affiche la durée réelle
- [ ] Durée des séances validées en direct inchangée (minuteur)

## Confirmé fonctionnel — ne pas régresser
- Progression par paliers +2,5 kg (Validation Palier), récap à la clôture
- Minuteur de repos (démarrage auto, ±15 s, durée par exercice)
- Badge de répartition de charge par série
- PR et 1RM estimés, tonnage par séance, assiduité, journal synchronisé
- Export/import JSON + CSV, PWA hors-ligne

## Réponse Gemini
(à compléter par Gemini : commits déployés, correctifs appliqués, actions manuelles éventuelles, cas précis à revérifier)
