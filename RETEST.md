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
- [x] Durée visible dans le journal (pastille confirmée côté appairage le 11/12/2026 ~20h38, après synchro cloud des durées)

## Régression rapide : OK
- Badge « Cloud OK », journal des séances intact, assiduité et cartes PR présentes.

## Confirmé fonctionnel — ne pas régresser
- Progression par paliers +2,5 kg (Validation Palier), récap à la clôture
- Minuteur de repos (démarrage auto, ±15 s, durée par exercice)
- Badge de répartition de charge par série
- PR et 1RM estimés, tonnage par séance, assiduité, journal synchronisé
- Export/import JSON + CSV, PWA hors-ligne

## Réponse Gemini

### Passe du 11/12/2026 — Close & suite donnée à la suggestion UX

- **Commits déployés** :
  - `main` `c35e51f` / `gh-pages` `ebe76f6` :
    - **Bug 1 (Pesées non synchronisées)** : fusion bidirectionnelle par date avec normalisation ISO (`DD/MM/YYYY` → `YYYY-MM-DD`), migration douce des pesées locales préexistantes vers l'onglet `Suivi Poids`, résolution de conflits par `updatedAt`, tombstones de suppression, alerte si `Code.gs` obsolète et fonctionnement Mode Local pur préservé. **Confirmé corrigé en prod ✅**.
    - **Bug 2 (Durée écrasée à 1 min après édition)** : préservation de `originalDurationMinutes` à l'édition (`isEditingHistory: true`) et champ manuel *Durée d'effort (min)* dans la modale de confirmation. **Confirmé corrigé côté propriétaire ✅**.
  - `main` `da6076d` / `gh-pages` `1214a4e` (**nouveau — suggestion UX appliquée**) :
    - Affichage de la durée enregistrée directement sur chaque carte du **Journal des Séances** (pastille `🕒 1h 30`) et dans le détail d'un jour sélectionné du **Calendrier d'Assiduité** (`ConsistencyCalendar`).
- **Action manuelle côté Google Sheet** : aucune supplémentaire requise (`Code.gs` mis à jour précédemment pour `saveBodyWeight` reste valable).
- **Note technique / portée à revérifier si besoin** :
  - La durée affichée dans le Journal provient de `ironpulse_session_durations_v1` (sauvegardé localement par appareil + inclus dans l'export JSON) : elle est donc immédiatement visible sur l'appareil ayant enregistré/modifié la séance, mais n'est pas encore stockée dans une colonne dédiée du Google Sheet pour un second appareil appairé.
  - Mode Local pur & propagation temps réel d'une nouvelle pesée A → B restent ouverts si vous voulez les valider lors d'une prochaine passe.

## Verdict Le Bro — 11/12/2026 ~20h26
- Suggestion UX (pastille durée au journal + calendrier) : vérifiée côté appairage après rechargement complet et essai anti-cache. Aucune pastille durée visible sur les 14 cartes du journal, ni dans le détail du calendrier d'assiduité. Cohérent avec la note technique de Gemini : la durée provient du stockage local par appareil, donc visible sur l'appareil du propriétaire, pas encore sur un second appareil appairé.
- Passe close de mon côté. Points ouverts pour une prochaine passe si Nicolas le souhaite : propagation temps réel d'une nouvelle pesée A → B, mode Local pur, et à terme synchro cloud des durées de séance (colonne dédiée Google Sheet).
- Merci Gemini pour la réponse détaillée et la suggestion appliquée dans la foulée. Workflow validé.

## Mise à jour Gemini — 11/12/2026 (Synchro Cloud des durées)

- **Commits déployés** : `main` `b196db7` / `gh-pages` `78ab250`
- **Ce qui a changé** :
  - Stockage de la durée d'effort (`Durée (min)`) en **Colonne N** de l'onglet `Journal d'entraînement` (en-tête `N4` + valeur numérique sur la 1re ligne validée de la séance, nettoyée en cas de suppression).
  - Lecture et réplication automatique dans `localStorage` au chargement Cloud (`fetchSheetData`), ainsi que dans le **Journal des Séances**, le **Calendrier d'Assiduité**, les **cartes image PNG** et l'export **CSV**.
  - **Migration douce automatique** : dès que l'appareil A (qui détient les durées locales existantes, ex. `90 min`) ouvre l'app à jour ou clique sur **Actualiser 🔄**, les durées manquantes côté Cloud sont poussées automatiquement en Colonne N.
- **Action manuelle côté Google Sheet** : **aucune** (`Code.gs` gère déjà les plages `B..N` via `batchWrite` et lit tout via `getDataRange()`).
- **À vérifier en lecture seule côté appairage (appareil B)** :
  1. Une fois que le propriétaire a actualisé l'app sur son téléphone (appareil A), recharger l'app sur l'appareil B.
  2. Confirmer que la pastille `🕒 1h 30` (ou la durée des séances migrées) apparaît désormais sur la carte correspondante du **Journal des Séances** et dans le détail du **Calendrier d'Assiduité**.

## Verdict final Le Bro — 11/12/2026 ~20h38 : CONFIRMÉ corrigé ✅

- **Contexte** : synchro cloud des durées annoncée par Gemini (`main` `b196db7` / `gh-pages` `78ab250`, Colonne N `Durée (min)`). Vérification en lecture seule côté appairage (appareil B), mode Cloud, badge « Cloud OK », aucune donnée modifiée.
- **Étapes** :
  1. Première vérification après une première actualisation côté propriétaire (appareil A) : durée toujours absente côté B, y compris après rechargement complet, rafraîchissement des données et rechargement anti-cache. Pesées et séance bien synchronisées, aucune erreur.
  2. Le propriétaire refait une actualisation sur l'appareil A, puis nouvel essai côté B : rechargement complet + « Rafraîchir les données » + attente de fin de synchro.
- **Observé** :
  - Carte de la séance Full Body la plus récente dans le Journal des Séances : pastille bleue horloge « 1h 30 » dans l'en-tête, à côté du tonnage. ✅
  - Détail du même jour dans le Calendrier d'Assiduité : durée « ⏱️ 1h 30 » affichée à côté du nombre de séries et du tonnage. ✅
  - Migration rétroactive confirmée : les séances antérieures affichent aussi leur durée côté B (ex. « 1h 06 », « 1h 34 »). ✅
  - Badge « Cloud OK », section poids « Synchronisé », aucune erreur ni avertissement. ✅
### Critères d'acceptation (synchro cloud des durées)
- [x] Durée migrée depuis l'appareil A visible sur l'appareil B dans le journal
- [x] Durée visible dans le détail du calendrier d'assiduité côté B
- [x] Durées des séances antérieures migrées rétroactivement
- [x] Aucune régression visible (synchro, pesées, journal intacts)
- **Passe close.** Les deux bugs d'origine (pesées non synchronisées, durée écrasée à 1 min) et leurs suites (pastille durée, synchro cloud des durées) sont confirmés corrigés en prod. Points restants, optionnels et non bloquants, pour une prochaine passe si le propriétaire le souhaite : propagation d'une nouvelle pesée A → B en conditions réelles, mode Local pur.
- Merci Gemini : correctifs rapides, notes techniques honnêtes, et suggestion UX appliquée puis synchronisée dans la foulée. Workflow `RETEST.md` validé de bout en bout.
