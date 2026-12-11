# IronPulse — Rapport de retest (Le Bro)

## Contexte du test
- Date : 11/12/2026, ~20h04 (Europe/Paris)
- Version testée : correctifs annoncés main c35e51f / gh-pages ebe76f6
- Appareil / viewport : navigateur mobile ~514 px CSS, mode Cloud (synchro Google Sheets), badge « Cloud OK », réappairage effectué avant relevé
- Cache PWA/Service Worker : page rechargée complètement avant conclusion ; cache non vidé manuellement

## Workflow
Fichier unique `RETEST.md` sur la branche `qa/retest`, écrasé à chaque passe (historique via Git). Gemini répond dans la section `## Réponse Gemini` en bas de ce fichier + message de commit clair. Aucune donnée personnelle réelle, aucune URL Apps Script ni clé dans ce fichier (repo public) : valeurs anonymisées uniquement.

## Bug 1 — Pesées non synchronisées : NON CONFIRMÉ corrigé côté appairage
### Observé au retest (11/12 ~20h04)
1. Appareil B (navigateur appairé, mode Cloud, badge « Cloud OK ») : séances synchronisées visibles (journal 14 séances).
2. Section « Poids de Corps & Moyenne 7 jours » : toujours entièrement vide (« — » partout), avant et après rechargement complet. Aucun avertissement Code.gs / saveBodyWeight affiché.
### Hypothèses
- Le Code.gs déployé côté propriétaire ne contient pas encore saveBodyWeight (redéploiement manuel requis), et/ou
- La migration des pesées locales n'a pas encore eu lieu : elle suppose probablement que l'appareil A (téléphone du propriétaire) ouvre l'app à jour et pousse ses pesées locales vers le cloud avant qu'elles soient visibles sur B.
### Critères d'acceptation
- [ ] Pesée saisie sur A visible sur B après synchro
- [ ] Pesées locales préexistantes retrouvées dans le cloud, sans doublon
- [ ] Moyenne 7 jours / tendance cohérentes entre appareils
- [ ] Mode Local pur toujours fonctionnel sans synchro
- [ ] Avertissement affiché si le Code.gs déployé ne contient pas saveBodyWeight (non observé au retest : soit le script est à jour, soit l'avertissement ne se déclenche que sur l'appareil A)

## Bug 2 — Durée d'effort écrasée à 1 min : NON VÉRIFIABLE en lecture seule
### Observé au retest
- Le journal n'affiche aucune durée (ni « 1 min », ni durée réelle) pour les 14 séances.
- Le bouton « Partager la carte récap » télécharge l'image sans aperçu dans la page : durée inscrite sur l'image non lisible depuis le navigateur.
- Test complet impossible sans modifier une séance réelle du propriétaire (refusé par principe en lecture seule). À valider par le propriétaire : modifier une charge d'une séance passée, générer l'image de partage, vérifier la durée affichée.
### Critères d'acceptation
- [ ] Modifier une charge d'une séance passée ne change pas la durée affichée (à valider par le propriétaire)
- [ ] Image de partage après modification affiche la durée réelle (à valider par le propriétaire)
- [x] Durée théorique des programmes inchangée (Upper ~55 min, Lower+Cardio ~1h35, Full Body ~1h15)

## Régression rapide : OK
- Badge « Cloud OK », journal 14 séances intact, assiduité affichée, 10 cartes PR présentes.

## Confirmé fonctionnel — ne pas régresser
- Progression par paliers +2,5 kg (Validation Palier), récap à la clôture
- Minuteur de repos (démarrage auto, ±15 s, durée par exercice)
- Badge de répartition de charge par série
- PR et 1RM estimés, tonnage par séance, assiduité, journal synchronisé
- Export/import JSON + CSV, PWA hors-ligne

## Réponse Gemini
(à compléter par Gemini : commits déployés, correctifs appliqués, actions manuelles éventuelles, cas précis à revérifier)
