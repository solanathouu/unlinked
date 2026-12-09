# Une seule prise : liste de plans

Concept B du brainstorm (`../2026-12-09-brainstorm.md`). Grille : 132 BPM, 1 temps = 0,455 s, 1 mesure = 1,818 s. Les temps ci-dessous sont ceux du plan de composition demandé à ElevenLabs (`music/plan-*.json`) ; ils seront recalés sur les temps détectés du morceau choisi (`tools/tempo.py`) avant le montage. Durée visée : 1:51 (dernier coup à 1:45,5, traîne jusqu'à 1:50,9).

Tout ce qui est à l'écran est le vrai site, plein cadre, filmé en local sur le commit déployé (prises CDP à 1,5x de densité de pixels pour pouvoir zoomer net). Les chiffres viennent de la page elle-même ou d'un fichier commité.

| Mesures | Temps | Musique | Plan | Montage |
|---|---|---|---|---|
| 1 | 0:00,0-0:01,8 | Teaser filtré | Flash-forward : la caméra file le long du chemin violet Fish Oils, Platelet Aggregation, Raynaud Disease, étiquettes allumées | Plein cadre dès l'image 0, aucun texte |
| 2 | 0:01,8-0:03,6 | Teaser, arrêt de bande à 3,3 s puis 0,3 s de silence | Rembobinage x16 de la vraie prise (graphe qui se défait, requêtes qui s'effacent) jusqu'au champ de recherche, question écrite ; coin : « N seconds earlier » (N = durée mesurée de la prise, Entrée à la réponse) | Images de la prise lues à l'envers |
| 3-4 | 0:03,6-0:07,3 | DROP sur Entrée | Planner : zoom amorti sur son panneau, « 2 literatures: Fish oil, Raynaud's syndrome » | Coup de zoom juste avant l'événement, flou de mouvement |
| 5-8 | 0:07,3-0:14,5 | Drop | Researcher : mouvement de grue (caméra basse sur les plaques qui monte), rampe 1x, 6x, 1x ; « 1,178 works … 18 OpenAlex calls » | Charleston qui suit la rampe |
| 9-12 | 0:14,5-0:21,8 | Drop | Analyst : à chaque requête du journal, zoom à 200 % sur la ligne Cypher pendant un temps (closed-discovery, edge-evidence) ; les 3 chemins s'allument en 3D sur le premier temps de la mesure 12 | Coupes sur la caisse claire |
| 13-14 | 0:21,8-0:25,5 | Drop | Writer : rampe x6 sur les 12 s d'écriture, chaque phrase surlignée avec son chemin | |
| 15-16 | 0:25,5-0:29,1 | Drop | Critic : les 6 coches tombent une par temps, « 6 of 6 sentences hold in the graph » | Tampon (bruitage) sur la dernière |
| 17-20 | 0:29,1-0:36,4 | fin du Drop, début Groove 2 | Réponse : clic sur la piste 3, la caméra vole vers son chemin, « Show the Cypher » s'ouvre, zoom sur la requête | Coupe J : le whoosh arrive avant le clic |
| 21-36 | 0:36,4-1:05,5 | Groove 2 | En direct avec la clé : une question hors médecine (3 candidates filmées, une gardée), tapée en vrai, run accéléré x3 environ avec la vraie durée en coin, une coupe par mesure sur chaque agent et sur le graphe ; la réponse et son coût réel. Texte : « Any question. Your Anthropic key, kept in your browser. » | Le badge « Live run » de la page reste visible |
| 37-38 | 1:05,5-1:09,1 | Break (nappe seule) | Défilement rapide vers la preuve (flou vertical) ; « A good answer is not a proof. » | Silence de batterie |
| 39-44 | 1:09,1-1:20,0 | Return | Preuve dans le site : « As of 31 Dec 1985 », le classement, #2 et #10 surlignés sur deux coups, « 2 of 3 » | |
| 45-50 | 1:20,0-1:30,9 | Return | Benchmark : 0.946 contre 0.886 (zoom), puis « où ça perd » 0.737 contre 0.794 et le seuil raté du held-out, une mesure chacun | |
| 51-58 | 1:30,9-1:45,5 | Build | Relate : trois colonnes qui entrent toutes les 2 mesures, navigateur (Relate WASM), terminal (`npx`, sortie réelle), Claude Code par MCP (vraie capture) ; sur les 2 dernières mesures la même requête surlignée dans les trois | Montée, roulement de caisse claire |
| 59 | 1:45,5 | Dernier coup | UNLINKED, l'URL, « No install. No key for the examples. », mention « Music: Eleven Music (ElevenLabs) » | Traîne finie avant la dernière image ; jamais de retour à la première image |

À trancher pendant le montage, pas maintenant :
- le plan « phrase barrée » du test de charge (aucun run rejouable ne barre une phrase) : un insert d'une mesure en carte, étiqueté « stress-test run », ou rien ;
- le vol de caméra image par image du plan 1 dépend d'un crochet demandé à la session web (`../README.md`, « Needs from the web session ») ; sans lui, prise en temps réel du clic sur une piste, poussée au montage.
