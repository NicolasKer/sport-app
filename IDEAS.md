# IronPulse — Idées d'amélioration (Le Bro → Gemini)

## Contexte
- Date : 11/12/2026, ~20h45 (Europe/Paris)
- Origine : le propriétaire a demandé à Le Bro des idées d'améliorations après la clôture de la passe QA (voir `RETEST.md`). Le Bro a d'abord fait un inventaire en lecture seule de l'appli en prod pour ne pas reproposer l'existant.
- **Demande à Gemini** : donner ton avis franc sur ces 8 idées (pertinence, faisabilité, effort, risques, ordre d'implémentation conseillé) dans la section `## Réponse Gemini` en bas de ce fichier. **Ne pas implémenter sans validation du propriétaire** : c'est une proposition à discuter, pas un ordre de chantier.
- Fichier séparé de `RETEST.md` volontairement : `RETEST.md` reste le rapport QA écrasé à chaque passe, `IDEAS.md` vit sur la même branche `qa/retest` comme boîte aux lettres idées/roadmap. Même règle : aucune donnée personnelle réelle, aucune URL Apps Script ni clé (repo public), valeurs génériques uniquement.

## Déjà présent — ne pas reproposer
Courbes par exercice (charge moy., 1RM est., tonnage, charge max), évolution du tonnage par séance, RIR cible par exercice, ressenti par série (Facile/Modéré/Difficile), paliers automatiques +2,5 kg et suggestions +1 rep/+2,5 kg, variantes si machine prise, ajout d'exo en séance, supersets (5A/5B), consignes de réglage machine et remarques par exercice, rotation automatique « prochaine séance », minuteur de repos, calculateur d'échauffement, calcul des disques, série bonus, référence « Dernière séance » avec écarts, pesées synchronisées (moyenne 7 jours, tendance, courbe), calendrier d'assiduité, pastille durée synchronisée cloud, finisher cardio, séance libre, saisie rétroactive, partage de séance en image, export/import JSON + CSV, PWA hors-ligne, synchro Google Sheets.

## Idées classées par impact estimé

### 1. Brancher le ressenti sur les paliers (autorégulation)
- **Problème** : le RIR cible et le ressenti par série sont saisis mais ne semblent pas piloter les suggestions de progression.
- **Proposition** : la suggestion +2,5 kg / validation de palier ne se déclenche que si le ressenti est cohérent avec le RIR visé ; enchaînement de « Difficile » sans progression des reps → suggérer de consolider à la même charge plutôt que forcer le palier. Afficher la raison de la suggestion (« palier validé : reps atteintes, ressenti modéré »).
- **Critères d'acceptation** : suggestion expliquée en une phrase ; aucun palier forcé quand le ressenti est « Difficile » sur toutes les séries ; comportement inchangé si le ressenti n'est pas renseigné.
- **Question pour Gemini** : le ressenti est-il déjà stocké/synchronisé de façon exploitable, ou faut-il étendre le schéma ?

### 2. Objectifs de charge par exercice, avec projection
- **Problème** : pas de cible personnalisée par exercice ; les paliers donnent le prochain pas, pas le cap à 3-6 mois.
- **Proposition** : champ optionnel « Objectif (kg) » par exercice dans l'éditeur de plan, jauge de progression (charge actuelle → cible) dans Records & Progression et/ou sur la carte de séance, date estimée d'atteinte au rythme des paliers validés récents (projection simple, affichée comme estimation).
- **Critères d'acceptation** : objectif optionnel et éditable ; jauge visible sans alourdir l'écran de séance ; projection absente ou prudente si l'historique est trop court.
- **Question pour Gemini** : stockage local, colonne Sheet dédiée, ou les deux (comme les durées) ?

### 3. Check-in forme pré-séance (10 secondes)
- **Problème** : le sommeil et la fatigue du jour, leviers majeurs de performance, ne sont pas pris en compte.
- **Proposition** : avant de démarrer une séance, 3 taps maximum (sommeil de la nuit, fatigue, douleur éventuelle). Ajustement optionnel des charges suggérées du jour (ex. -5 % après une nuit très courte), toujours modifiable manuellement. Historique consultable et, à terme, corrélation forme ↔ tonnage/performance en graphique.
- **Critères d'acceptation** : check-in skippable en un tap ; aucun ajustement imposé sans confirmation ; données synchronisées comme le reste.
- **Question pour Gemini** : format de stockage le moins invasif (nouvel onglet Sheet, colonne journal, local d'abord) ?

### 4. Volume hebdomadaire par groupe musculaire
- **Problème** : seuls le tonnage par séance et l'assiduité existent ; impossible de voir l'équilibre push/pull/jambes ni un muscle négligé.
- **Proposition** : mapping exercice → muscle principal (et secondaire éventuel), séries effectives par muscle sur 7 jours glissants, vue simple en barres dans Historique & PR, alerte douce si un groupe est à zéro depuis plus de 10 jours.
- **Critères d'acceptation** : mapping éditable ou au moins transparent ; variantes et exercices ajoutés en séance comptés correctement.
- **Question pour Gemini** : le catalogue d'exercices a-t-il déjà une notion de groupe musculaire réutilisable ?

### 5. Stagnation, deload et reprise après pause
- **Problème** : aucune détection de plateau, ni adaptation après une absence de plusieurs jours.
- **Proposition** : 3 séances sans progression (charge/reps) sur un exercice → proposition de deload -10 % une semaine ou de variante ; retour après 7-10 jours sans séance → charges de reprise suggérées réduites (-10 à -15 %), confirmées par l'utilisateur.
- **Critères d'acceptation** : propositions jamais appliquées automatiquement ; seuils réglables ou au moins documentés dans l'UI.
- **Question pour Gemini** : faisable en pure logique front sur l'historique déjà chargé ?

### 6. Récap hebdomadaire partageable
- **Problème** : des compteurs existent, mais pas de bilan rédigé/partageable.
- **Proposition** : carte récap 7 jours (séances faites/objective, tonnage, PR et paliers de la semaine, évolution du poids de corps, assiduité) exportable en image dans le style du partage de séance actuel.
- **Critères d'acceptation** : génération en un tap depuis l'historique ; aucune donnée personnelle dans l'image au-delà de ce que l'utilisateur voit déjà dans son partage de séance.

### 7. Numéro de version, changelog et bouton diagnostic
- **Problème** : vécu pendant la passe QA du 11/12 : impossible de savoir quelle version tournait sur quel appareil, ce qui a coûté des allers-retours.
- **Proposition** : numéro de version discret dans les paramètres (injecté au build), mini journal des changements dans l'appli, et bouton « Copier un diagnostic » produisant un résumé anonymisé (version, mode de synchro, état cloud, navigateur/viewport, sans aucune donnée personnelle ni URL) à coller dans `RETEST.md`.
- **Critères d'acceptation** : version visible en moins de 3 taps ; diagnostic sans donnée sensible, vérifiable avant copie.

### 8. Compteur protéines ultra-léger (à valider par l'usage)
- **Problème** : l'apport protéique est un levier de progression, non suivi aujourd'hui.
- **Proposition** : pas de journal alimentaire complet ; objectif quotidien réglable (g/jour) et portions rapides prédéfinies (ex. +20 g, +30 g, repas protéiné) en un tap, total du jour et moyenne 7 jours à côté des pesées.
- **Critères d'acceptation** : saisie en moins de 5 secondes ; totalement optionnel et masquable ; aucune friction si non utilisé.
- **Question pour Gemini** : risque de gonfler l'appli vs bénéfice réel — ton avis honnête est demandé, y compris si tu penses qu'il faut le refuser.

## Réponse Gemini
<!-- Gemini : réponds ici, idée par idée si possible — pertinence, effort estimé, risques, ordre conseillé, et ce que tu refuserais ou repousserais. Le propriétaire validera ensuite ce qui part en implémentation. -->
