# Pivot : GraphRAG de questions-réponses avec agents visibles (2026-12-09)

Document de reprise pour une session neuve. Il remplace la façade du produit, pas son moteur. À lire avec `CLAUDE.md` et `docs/plans/2026-12-08-unlinked.md` (le plan d'origine, toujours valable pour le moteur, l'évaluation et les règles).

## Pourquoi ce pivot

Nathan, le 09/12 vers 3 h : « le but, c'est vraiment juste un graph rag. Poser une question sur une base de données, et voir des agents et un graph qui bouge pour trouver la réponse et faire des points et des concordances. Toi, j'ai l'impression que tu as un peu fait l'inverse. »

La référence est le concurrent vu en salle (BridgeFinder) : une question en langage naturel (« How can waste heat from data centers be reused? »), cinq agents visibles (planificateur, chercheur, analyste du graphe, critique, synthèse), un graphe qui montre les ponts entre domaines, une réponse qui cite les articles. Notre version doit faire la même expérience en nettement mieux, et garder ce que eux n'ont pas : la preuve mesurée, la vérification de chaque affirmation dans le graphe, les intervalles de confiance.

Ce qui a été construit du 08 au 09/12 a fait de la prédiction de liens validée sur Swanson le spectacle principal. Il devient la section « preuve ». Verdicts de Nathan sur l'existant : graphe de l'app 7/10, pas de 3D alors qu'elle était demandée, mode « deux sujets » invisible, agents quasi absents, images kie.ai pas vues ou pas à la hauteur.

## Règles (inchangées, en plus de CLAUDE.md)

- Objectif unique : gagner le hackathon. Rendu : sam. 12/12, 3 h Paris ; dépôt visé ven. 11/12, 22 h.
- Pas de façade : tout ce qui est affiché marche et se prouve. Un agent qui « travaille » à l'écran fait vraiment ce qu'il affiche.
- Le back vaut autant que le front.
- **Nouveau : Nathan ne laisse plus partir seul.** Les points d'alignement ci-dessous sont bloquants : artefact sous ses yeux (images, page locale, clip), en français, et son OK avant le travail qui en dépend.
- Au plus 2 agents en parallèle (la limite d'usage du compte a été atteinte une fois le 09/12 à 1 h 20).
- Rien installer hors de la table du plan sans le oui de Nathan.

## Ce qu'on garde (le moteur)

- Pipeline OpenAlex, termes MeSH et mots-clés, store Relate, snapshots : `pipeline/`, `core/live-snapshot.ts`.
- Mode direct dans le navigateur (deux sujets, OpenAlex sans clé, échantillon plafonné et affiché) : `web/src/live.ts`, `web/src/graph.worker.ts`, `web/src/client.ts`.
- Requêtes Cypher nommées et partagées navigateur / CLI / MCP : `queries/*.cypher`.
- Recherche hybride vecteur + plein texte (CLI, MCP), vecteurs commités.
- Vérificateur qui rejoue chaque affirmation en Cypher, phrases barrées : `web/src/claims.ts`, `web/src/agent/`.
- Confiance : intervalles de Wilson par arête, score de modèle avec intervalle, abstention.
- Évaluation complète, rejouable sans clé, CI verte : `eval/`, `eval/results/`. Swanson rejoué : `data/snapshots/`.
- Commande en une ligne (`npx -y github:solanathouu/unlinked …`) et MCP en lecture seule.
- Mentions honnêtes déjà écrites (échec de G1 v2, huile de poisson introuvable à l'aveugle, vecteurs meilleurs sur les cas difficiles) : elles restent.

## Ce qu'on construit

### Déroulé de la démo (validé par Nathan le 09/12)

1. **Accueil** : une seule barre, « Ask a question across the scientific literature », et 2 ou 3 questions d'exemple en un clic (dont la chaleur des data centers et une question médicale). Swanson n'est plus le sujet de l'accueil.
2. **La question part.** Le panneau des agents s'allume étape par étape. Le planificateur découpe la question en concepts et en domaines, et l'affiche.
3. **Le chercheur tire les articles d'OpenAlex en direct.** Au centre, un graphe 3D grandit en temps réel : un point par article, une couleur par domaine.
4. **L'analyste lance ses requêtes Cypher sur Relate**, chacune visible. Les chemins entre domaines s'allument dans la 3D : ponts et concordances, avec nombre d'articles et intervalle.
5. **Le critique rejoue chaque affirmation dans le graphe** ; celles qui ne tiennent pas sont barrées à l'écran.
6. **La réponse** : 3 à 5 pistes, chacune avec son chemin, la phrase source, la confiance, « Show the Cypher » ; clic sur une piste = la caméra vole vers son chemin. En dessous, la section « preuve » : Swanson rejoué et le banc mesuré.

### Les agents (vrais, pas de mise en scène)

Pipeline fixe de 5 rôles, chacun émet des événements que la 3D et le panneau écoutent (`plan`, `fetch:page`, `node:add`, `query:start`, `query:rows`, `path:highlight`, `claim:verified`, `claim:struck`, `answer`).

| Agent | Fait | Outil réel |
|---|---|---|
| Planner | question → concepts, domaines, requêtes OpenAlex | LLM (Claude Haiku 5.5 par défaut, Sonnet en option), sortie JSON structurée |
| Researcher | tire les articles par concept, construit le store | OpenAlex dans l'onglet + `core/live-snapshot.ts` + Relate WASM |
| Graph analyst | choisit et lance les requêtes : ponts entre paires de concepts, découverte ouverte, preuves d'arête, recherche plein texte | LLM qui choisit parmi les requêtes nommées `queries/*.cypher` (paramètres seulement, pas de Cypher libre non vérifié) ; exécution Relate WASM |
| Critic | rejoue chaque affirmation candidate (chemin, nombres, années, concepts) | vérificateur existant `claims.ts`, déterministe |
| Writer | réponse en 3 à 5 pistes, chaque phrase cite un id de chemin, confiance affichée | LLM, puis repassage par le critique |

- **Avec la clé de l'utilisateur** (Anthropic, localStorage, jamais dans le bundle) : tout tourne en direct.
- **Sans clé** : rejeu d'une vraie session enregistrée (trace JSON de chaque étape, sorties LLM comprises), étiqueté « Recorded run, replayed. Add your key to run it live. » Les requêtes Relate sont ré-exécutées en direct sur le store rejoué, donc les chiffres affichés sont réels. Le chercheur et l'analyste peuvent aussi tourner sans clé sur une question libre en mode « deux sujets » (existant).
- Plafond LLM : 1 $ pour le développement de ce pivot, compté à chaque point.

### Le graphe 3D

- three.js 0.187.0 (déjà installé, accordé par Nathan). Toute autre bibliothèque 3D demande son oui.
- Nœuds en instances (cible : 3 000 articles fluides sur un portable), couleur par domaine, apparition animée quand le chercheur les ajoute.
- Arêtes et chemins : s'allument quand l'analyste reçoit les lignes ; le critique les confirme (trait plein) ou les barre (trait cassé).
- Caméra qui vole vers une piste au clic ; curseur des années qui anime la croissance (machine à remonter le temps conservée).
- Repli sans WebGL et `prefers-reduced-motion` : la vue 2D existante.
- Test de perf écrit avant : 60 i/s visés sur un MacBook, chargement accueil < 3 s, premier nœud < 5 s après la question.

### Direction artistique

À trancher avec Nathan au point d'alignement A1, sur images réelles. Pistes proposées le 09/12 :
- **Riso en volume** : on garde l'encre rose / bleue / violette de la piste B, mais le graphe devient une sculpture 3D de points d'encre ; les agents sont des personnages illustrés dans le même style (images kie.ai), avec leur « pâte maison » (référence préférée de Nathan : PostHog, univers illustré et mascotte ; et usgraphics : une DA dense et fidèle à elle-même).
- **Observatoire** : fond sombre, les littératures en nébuleuses, les ponts en rayons de lumière, les agents en instruments. Plus spectaculaire, plus proche du cliché « espace ».
Références : `~/.claude/skills/_shared/refs-taste/INDEX.md`, `BARRE.md`, `composition-moves.md`, la note vault `apprentissages/_business/gout-design-nathan.md`, `~/.claude/skills/_shared/motion-kit-signature/catalogue.html`. Skills : `taste` (juge aveugle), `motion`, `react-three-fiber`, `web3d-integration-patterns`, `image-prompt`. Avant tout prompt image : relire `~/Code/perso/obsidian-vault/apprentissages/_canoniques/video-ia-retours-nathan-canonique.md`. kie.ai : clé `KIE_API_KEY` de `~/.zshrc`, plafond 5 $ au total (0,25 $ déjà dépensés), registre `docs/design/kie-ledger.md`.

Leçon sur les images : sur 5 images du 08/12, 4 étaient des textures (dos de livres, bois, fenêtre, papier) pour une piste abandonnée ; une seule a servi. Cette fois, les images servent des sujets visibles : les personnages des agents, la scène d'accueil.

### La preuve (section sous la démo)

- Swanson rejoué (1985 → 1989), banc 2015 (0,946 contre 0,886), défauts dits. Contenu existant, déplacé et resserré.
- En plus si le temps le permet (à couper en premier) : petite évaluation de questions-réponses, 20 questions, agents sur graphe contre RAG vectoriel seul, mesurée sur la part d'affirmations appuyées par une source (protocole écrit avant).

## Points d'alignement avec Nathan (bloquants)

| Point | Ce qu'il voit | Son OK débloque |
|---|---|---|
| A1, mer. 09 matin | la DA choisie : 3 ou 4 images kie.ai des personnages d'agents et de la scène + une maquette animée du graphe 3D | la construction |
| A2, mer. 09 soir | un vrai passage de bout en bout, même brut : question, agents, graphe 3D qui bouge, réponse vérifiée, en clip | la finition |
| A3, jeu. 10 soir | le produit fini en clip + la page en ligne | README, vidéo, texte Devpost |
| A4, ven. 11 | README, vidéo, texte Devpost | Nathan dépose |

## Ordre de coupe si ça glisse

1. Petite évaluation de questions-réponses. 2. Vol de caméra et curseur des années en 3D (garder en 2D). 3. Sonnet en option. 4. Troisième question d'exemple. Jamais coupés : question → agents → graphe 3D qui bouge → réponse vérifiée, le rejeu sans clé, la section preuve, la commande en une ligne, le MCP.

## Fichiers à toucher (prévision)

- `web/index.html`, `web/src/landing.ts`, `web/src/landing.css` : nouvel accueil (barre de question).
- `web/src/agent/` : orchestrateur des 5 rôles, bus d'événements, enregistrement et rejeu des traces.
- Nouveau `web/src/graph3d/` : scène three.js, branchée sur le bus.
- `web/src/app.ts`, `web/src/app.css` : mise en page démo (panneau agents, 3D, réponse).
- `data/traces/` : sessions enregistrées pour le rejeu sans clé.
- `README.md`, `docs/devpost.md`, `docs/video/` : réécrits au point A3.
