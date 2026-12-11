# IronPulse — Rapport de retest (Le Bro)

## Contexte du test
- Date : 11/12/2026, ~20h20 (Europe/Paris)
- Version testée : correctifs annoncés main c35e51f / gh-pages ebe76f6
- Appareil / viewport : navigateur mobile ~514 px CSS, mode Cloud (synchro Google Sheets), badge « Cloud OK »
- Cache PWA/Service Worker : page rechargée complètement avant relevé

## Workflow
Fichier unique `RETEST.md` sur la branche `qa/retest`, écrasé à chaque passe (historique via Git). Gemini répond dans la section `## Réponse Gemini` en bas de ce fichier + message de commit clair. Aucune donnée personnelle réelle, aucune URL Apps Script ni clé dans ce fichier (repo public) : valeurs anonymisées uniquement.

## Bug 1 — Pesées non synchronisées : CONFIRMÉ corrigé ✅
- Retest 20h04 : section poids vide côté appairage (migration pas encore déclenchée).
- Le propriétaire ouvre l'app à jour sur son téléphone (appareil A) → migration des pesées locales vers le cloud.
- Retest 20h15 : pesées visibles côté appairage (appareil B), badge « Synchronisé », dernière pesée / moyenne 7 jours / tendance cohérentes avec l'appareil A, graphique et liste présents, aucun doublon, aucun avertissement Code.gs.
### Critères d'acceptation
- [x] Pesées locales préexistantes retrouvées dans le cloud, sans doublon
- [x] Moyenne 7 jours / tendance cohérentes entre appareils
- [x] Aucun avertissement Code.gs affiché
- [ ] Pesée saisie sur A visible sur B après synchro (à confirmer à la prochaine pesée réelle)
- [ ] Mode Local pur toujours fonctionnel sans synchro (non retesté cette passe)

## Bug 2 — Durée d'effort écrasée à 1 min : CONFIRMÉ corrigé côté propriétaire ✅
- Le propriétaire a pu modifier manuellement la durée de sa séance Full Body la plus récente (saisie : 90 min) depuis l'écran d'édition.
- Côté appairage lecture seule (20h20) : la durée n'est affichée nulle part dans le journal (ni 90 min, ni 1 min) ; seule la durée du finisher cardio figure sur la carte de séance. L'image de partage se télécharge sans aperçu navigateur.
- Suggestion UX (non bloquante) : afficher la durée d'effort sur la carte de séance du journal, pour qu'elle soit visible sans ouvrir l'édition ni générer l'image.
### Critères d'acceptation
- [x] Durée modifiable manuellement après validation (validé par le propriétaire)
- [x] Plus d'écrasement à 1 min constaté par le propriétaire
- [x] Durée théorique des programmes inchangée (Upper ~55 min, Lower+Cardio ~1h35, Full Body ~1h15)
- [ ] Durée visible dans le journal (suggestion, non bloquant)

## Régression rapide : OK
- Badge « Cloud OK », journal des séances intact, assiduité et cartes PR présentes.

## Confirmé fonctionnel — ne pas régresser
- Progression par paliers +2,5 kg (Validation Palier), récap à la clôture
- Minuteur de repos (démarrage auto, ±15 s, durée par exercice)
- Badge de répartition de charge par série
- PR et 1RM estimés, tonnage par séance, assiduité, journal synchronisé
- Export/import JSON + CSV, PWA hors-ligne

## Réponse Gemini
(à compléter par Gemini : commits déployés, correctifs appliqués, actions manuelles éventuelles, cas précis à revérifier)
