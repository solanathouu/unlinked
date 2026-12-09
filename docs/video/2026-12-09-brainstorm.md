# Vidéo Unlinked : brainstorm du 9 décembre 2026

Ton brief : « je veux vraiment avoir une vidéo avec un montage dynamique, vraiment plus que du motion design, vraiment quelque chose qui, quand les juges le voient, ça accroche directement leur regard. »

Ce document propose trois concepts différents, la musique possible dans les règles, un plan de production en une journée et ma recommandation. Rien n'a été téléchargé, installé ni généré pour l'écrire. Je n'ai pas vu la vidéo actuelle tourner : mon diagnostic vient des notes (`README.md` de ce dossier), de la planche `contact-sheet.jpg`, de deux mesures lancées sur `unlinked.mp4`, et de tes retours passés sur les vidéos (vault, `video-ia-retours-nathan-canonique.md`).

## 0. Ce que disent les règles (lues sur https://relate.devpost.com/rules le 9/12)

- « A demo: a video of up to 2 minutes or a link to a working demo » : 2:00 maximum.
- « If you submit a video, it must be your own work, including filming, editing, and graphic design. Music, images, and other third-party material in the video must be used with permission. » Donc : le montage et les images sont à toi ; une musique ou un plan d'archive tiers sont permis s'ils ont une licence ; une image ou un plan générés par IA sont une zone grise (ton outil, ton prompt, mais pas « ta » prise de vue) : à garder court, et à déclarer comme les images kie.ai le sont déjà dans le README.
- « The video must be accessible to judges without a login or payment. » YouTube (public ou non répertorié) ou le MP4 sur GitHub Pages passent.
- **Point qui change le contenu** : « Features that need a key should be shown working in your demo video or demo link. » La question libre avec une clé Anthropic doit être montrée en marche. La version actuelle ne montre que des relectures de runs enregistrés.
- Section 8 : le logo et la mascotte Relate peuvent apparaître pour désigner le produit, sans être modifiés, et sans suggérer que Neo4j soutient le projet.
- Barème (section 5) : Relate et contexte connecté, y compris la facilité à lancer, 30 ; ça marche, 25 ; utilité, 20 ; documentation, 15 ; créativité, 10. Les juges sont des ingénieurs Neo4j : la vidéo doit leur prouver en 2 minutes que le produit tourne vraiment sur Relate.

## 1. Ce qui n'allait pas dans la version actuelle (1:56)

Constats sur le fichier, puis ce que j'en déduis.

**Mesures sur `unlinked.mp4`** (lancées ce soir, commande du rituel de la skill motion) :
- Mouvement moyen : **1,89**. Étalons de la skill : showreel aimé 4,0 ; Naskell « Parfait » 3,6 ; Jouable V1 « sympa sans plus » 2,0 ; cible 3,0 au moins. La vidéo est au niveau de celle que tu avais jugée « sympa sans plus ».
- Par tranche de 10 s : 1,02 (0-10 s), 1,31 (10-20 s), 2,10, 2,20, 3,22, 2,34, 3,43, 2,21, puis 0,87 (80-90 s), 0,95 (90-100 s), 1,92, 0,67 (fin). **L'accroche est la partie la plus immobile du film**, et la preuve (1:20-1:40) est quasi figée.
- Changements de plan détectés (`select=gt(scene,0.1)`) : **8 en 116 s**. Tout se passe sur le même papier crème : les éléments entrent et sortent dans un cadre qui ne change presque jamais. À l'œil, c'est un long plan unique, une présentation qui s'anime.

**Ce que montre la planche** :
- Une mise en page qui se répète : titre en capitales en haut à gauche, une capture du site dans un cadre rose et bleu, une pastille de légende. Une vingtaine de fois.
- Le site est montré **en vignette dans une boîte**, jamais plein cadre : à la taille où le juge regarde (lecteur Devpost, souvent pas en plein écran), l'interface est illisible.
- 17 séquences en 116 s, soit environ 7 s chacune, et chacune transmet une information : c'est le README lu à voix haute. Pas de sommet : le moment le plus fort du produit (le pont violet qui s'allume dans le graphe 3D) n'a pas plus de place que le schéma Relate.
- Les cinq agents durent 3,75 s chacun : rythme de métronome, aucun contraste.
- 1:15 à 1:48 : six cartes de chiffres d'affilée (preuve, benchmark, « où ça perd », terminal, MCP), sur fond bleu puis sombre. 33 s de lecture.
- Vitesse de lecture 1x partout sauf un plan à 1,85x ; mouvements de caméra = lents zooms avant ; 5 balayages de couleur en tout.

**Musique** : composée en code (Web Audio, percussions d'imprimante). Tes verdicts passés sur ce type de son : « la musique est toujours pareille, en trouver un peu plus entraînante » (15/11), « ça fait un peu cheap », « un côté enfantin » (20/10). Ce que tu as aimé : l'essai UK garage 132 BPM d'ElevenLabs Music (« c'est très bien », 15/11), et les bruitages (« plutôt cool »).

**Ce que j'en déduis** : la vidéo explique au lieu de montrer. Elle est juste, sourcée et honnête, mais sa grammaire est celle d'une présentation : un cadre fixe, du texte à lire, un rythme égal. Ta barre de qualité (vidéo Fastlane, skill motion) demande l'inverse : plans qui s'engendrent, contraste de rythme, vrai matériel, récit = parcours du produit. Ce qu'il faut garder : l'exactitude des chiffres (`motion/data.js`), la DA riso, les prises du site par CDP, le calage de la fin (dernier coup sur le nom, traîne avant la dernière image).

## 2. Ce que fait accrocher un regard (recherche)

Ce qui revient dans les sources, et ce que j'en retiens pour Unlinked :

1. **Le produit ou le résultat dès la première image**, pas un logo ni un contexte. Plusieurs guides de vidéo de lancement disent de commencer par le résultat le plus impressionnant et de mettre le contexte après ; les guides de hackathon disent que les juges notent le produit qui marche, pas les slides. Pour nous : le graphe 3D avec le pont qui s'allume, en image 0.
2. **Tester les 3 premières secondes sans le son** : beaucoup de lecteurs démarrent en muet. L'accroche doit tenir à l'image seule.
3. **Le silence avant le coup** (bande-annonce) : couper presque tout le son une demi-seconde avant l'impact fait paraître l'impact beaucoup plus fort, à niveau égal. Le « riser » monte, s'arrête, puis le « braam » ou le coup grave tombe sur la coupe.
4. **Typographie au rythme de la lecture** (analyse du film Apple « Don't Blink ») : un mot à la fois, 5 à 7 images par mot (environ 0,2 s), des mots d'une ou deux syllabes ; le texte qui fait ce qu'il dit ; un ralenti brutal au milieu d'une accumulation ; un arrêt net à la fin.
5. **Zooms d'écran qui suivent l'action** (grammaire Screen Studio) : la caméra zoome sur le clic juste avant qu'il arrive, flou de mouvement sur les zooms et les panoramiques, mouvement amorti « physique » plutôt que linéaire. C'est ce qui donne l'air « produit » à une capture d'écran.
6. **Rampes de vitesse** : enregistrer à vitesse normale et accélérer au montage les passages répétitifs (2x et plus), puis revenir à 1x sur le moment qui compte.
7. **Raccords cachés** (analyse des keynotes Apple par Adam Grasso, reprise par 9to5Mac) : les transitions passent par un mouvement de caméra ou un objet qui devient le plan suivant, au point qu'on ne les voit plus.
8. **Coupes J et L** : le son du plan suivant arrive avant son image (J), ou le son du plan précédent déborde sur le suivant (L). Ça lie des coupes franches sans les adoucir.
9. **Une promesse, répétée sous plusieurs formes** (analyse du film de lancement d'Arc) : le problème avant la solution, de l'humour sur soi, des usages concrets plutôt que des spécifications.

Je n'ai pas trouvé d'analyse plan par plan des films de Linear, Raycast ou Vercel (les articles trouvés restent généraux) : je ne leur attribue donc rien de précis.

## 3. Trois concepts

Les trois tiennent entre 1:45 et 1:58, et respectent les règles déjà écrites : aucun chiffre qui ne vienne d'un fichier commité, pas de tiret cadratin à l'écran, dernier coup musical sur le nom avec sa traîne finie avant la dernière image, jamais de retour à la première image, la fin naît de l'objet (pas un logo centré sur fond uni).

Les temps sont calés sur la grille du tempo choisi ; « mesure » = 4 temps.

---

### Concept A : « Cold case 1985 » (grammaire de bande-annonce)

**En une ligne** : un thriller de 2 minutes. En 1985 la réponse était déjà publiée en deux moitiés que personne n'avait lues ensemble ; Unlinked mène l'enquête en direct, et on vérifie qu'il l'aurait résolue.

**Les 3 premières secondes** : image 0, un vrai titre d'article de 1985 plein cadre, encre rose ; puis un titre bleu ; puis rose, bleu, de plus en plus vite (de 0,25 s à 3 images par titre), au son d'un riser. À 3,0 s tout se coupe : silence. À 3,4 s, un « 0 » violet tombe plein cadre avec un coup grave : « papers mentioned both. Until 1986. » Les titres viennent du snapshot (`data/snapshots/raynaud-fish-oil/`), aucun n'est inventé.

**Musique** : 140 BPM joués en demi-temps (sensation hip-hop lent, 1 mesure = 1,71 s), avec deux montées de bande-annonce ; drop à 0:13,7 ; cassure à 1:01,7 ; dernier coup à 1:46,3.

| Temps | Plan | Montage et son |
|---|---|---|
| 0:00-0:03,4 | Titres réels qui défilent en accélérant, rose (Raynaud) et bleu (huile de poisson) | Riser, coupe à 0:03,0, silence 0,4 s |
| 0:03,4 | « 0 » violet plein cadre, « papers mentioned both. Until 1986. » | Coup grave sur le premier temps |
| 0:03,4-0:08,6 | Les deux nuages de points (1 682 et 167 articles) ; panoramique filé de l'un à l'autre | Chaque chiffre tombe sur un coup ; flou de mouvement sur le panoramique |
| 0:08,6-0:13,7 | « 1986. Don Swanson read both. By hand. » un mot à la fois (0,2 s) ; le fil violet trace Blood Viscosity puis Platelet Aggregation ; « 1989: a double-blind trial. » tamponné | Caisse claire sur chaque pont ; dernière demi-mesure muette |
| 0:13,7-0:15,4 | DROP : UNLINKED claque, les deux encres décalées puis recalées (défaut de repérage riso qui se corrige) | Le beat entre |
| 0:15,4-0:20,6 | Vrai champ de recherche plein cadre ; la question tapée (x3) ; Entrée sur le premier temps (0:18,9) | Raccord : le soulignement du titre devient le curseur |
| 0:20,6-0:27,4 | Planner puis Researcher : rampe 1x, 8x, 1x sur le graphe qui pousse ; compteur « 1,178 works, 18 OpenAlex calls » qui défile ; orbite de caméra | Charleston qui accélère avec la rampe ; chaque imprimeur entre en autocollant sur un coup |
| 0:27,4-0:34,3 | Analyst : chaque requête Cypher claque en grand (police mono, toute la largeur) pendant un temps, quatre requêtes ; puis les chemins s'allument en violet dans la 3D | Une requête par temps |
| 0:34,3-0:41,1 | Critic : une phrase du vrai test de charge, le tampon STRUCK tombe ; arrêt sur image de 2 images et secousse | Coup de tampon (bruitage) sur la caisse claire |
| 0:41,1-0:48,0 | La réponse : clic sur la piste 3, la caméra vole le long du chemin (réel), « Show the Cypher » s'ouvre | Coupe L : le vol de caméra continue sous le texte suivant |
| 0:48,0-1:01,7 | « Your question. Your key. Live. » Une autre question en direct, accélérée x6 avec le vrai chronomètre en coin ; une coupe par mesure : JSON du Planner, graphe, journal des requêtes, verdict | Le morceau monte d'un cran |
| 1:01,7-1:03,4 | Cassure : « A good answer is not a proof. » | Tout tombe, une nappe seule |
| 1:03,4-1:15,4 | Le calendrier défile de 2026 à 1985 (chiffres à rouleaux) ; les 32 candidats tombent en cascade ; #2 Blood Viscosity, #10 Platelet Aggregation s'allument ; « 2 of 3 » | Un clic par année ; coup sur chaque pont ; braam sur « 2 of 3 » |
| 1:15,4-1:22,3 | Benchmark : 0.946 contre 0.886, barres qui poussent sur les temps ; « Where it loses, we say so » 0.737 contre 0.794 (1 mesure) | |
| 1:22,3-1:36,0 | Triptyque Relate : navigateur (WASM), terminal (`npx`, sortie réelle tapée x4), Claude Code par MCP (30 lignes, 8,8 ms) ; un panneau entre toutes les 2 mesures ; « Same Cypher. Three runtimes. » | |
| 1:36,0-1:46,3 | Récapitulatif en coupes d'un temps (les meilleurs plans) qui accélère | Montée finale |
| 1:46,3-1:51,5 | Dernier coup : les cinq imprimeurs, UNLINKED, l'URL | Traîne finie avant la dernière image |

**Style de montage** : coupes franches sur les temps, typographie cinétique (un mot à la fois, 0,2 s), silence avant chaque impact, raccords par objet (soulignement devenu curseur, fil devenu chemin). Écran toujours plein cadre, jamais en vignette.

**Images nécessaires** : prises CDP du site (fish oil, une question en direct, la section preuve) ; titres réels lus dans le snapshot ; scènes de typo et de chiffres en code (skill motion) ; terminal et MCP depuis les captures existantes (`src/cards/term.json`, `motion/mcp-capture.json`).

**Risque** : c'est le concept le plus proche de ce que tu as refusé. Beaucoup de texte à l'écran dans la première minute (même animé mot à mot), donc retour possible vers « présentation qui bouge ». La partie bande-annonce dépend fortement du son : sans une musique qui frappe vraiment, elle tombe à plat.

---

### Concept B : « Une seule prise » (le produit en action, grammaire de lancement produit)

**En une ligne** : on ne voit que le vrai site, plein cadre, filmé comme un film de lancement : la caméra suit chaque geste des agents, accélère, freine, zoome sur chaque requête Cypher, et le montage ne quitte jamais le produit.

**Les 3 premières secondes** : image 0, le graphe 3D plein cadre au moment du résultat, la caméra file le long du chemin violet Fish Oils, Blood Viscosity, Raynaud Disease, les étiquettes s'allument. À 1,8 s, tout se rembobine en accéléré (le graphe se défait, les requêtes s'effacent, bruit de bande qui s'arrête) jusqu'au champ de recherche, question déjà écrite, sous-titre « 40 seconds earlier » (la vraie durée de la relecture, à mesurer, pas ce chiffre). À 3,6 s, Entrée, et le morceau tombe. Muet, ça tient : on voit le résultat avant tout le reste.

**Musique** : UK garage / two-step à 132 BPM (le style que tu as validé), 1 mesure = 1,82 s. Drop à 0:03,6 ; cassure à 1:05,5 ; dernier coup à 1:45,5.

| Temps | Plan | Montage et son |
|---|---|---|
| 0:00-0:01,8 | Flash-forward : vol de caméra sur le pont violet, plein cadre | Morceau filtré, sourd |
| 0:01,8-0:03,6 | Rembobinage x16 jusqu'au champ de recherche, question écrite | Arrêt de bande, puis 0,3 s de silence |
| 0:03,6 | Entrée sur le premier temps | DROP |
| 0:03,6-0:10,9 | Planner : zoom rapide (flou de mouvement) sur le panneau, « 2 literatures: Fish oil, Raynaud's syndrome » ; retour au plan large | Zoom amorti, whoosh calé sur le temps |
| 0:10,9-0:21,8 | Researcher : rampe 1x, 10x, 1x sur le graphe qui pousse ; orbite ; compteur d'articles | Charleston en roulement qui suit la rampe |
| 0:21,8-0:32,7 | Analyst : à chaque requête du journal, coup de zoom à 200 % sur la ligne Cypher pendant un temps, puis retour ; quatre requêtes ; les ponts s'allument en 3D sur la cymbale de la 4e mesure | Coupes sur la caisse claire |
| 0:32,7-0:36,4 | Writer : les phrases s'écrivent (x4), chaque référence de chemin surlignée sur un temps | |
| 0:36,4-0:43,6 | Critic : les coches tombent une par temps (« 6 of 6 hold ») ; coupe franche sur le vrai test de charge où une phrase est barrée, arrêt sur image, tampon STRUCK, la raison du critique zoomée ; mention « stress-test run » | Coup de tampon |
| 0:43,6-0:50,9 | Réponse : clic sur la piste 3, la caméra vole vers le chemin, « Show the Cypher » s'ouvre, zoom sur la requête | Coupe J : le whoosh du vol arrive avant le clic |
| 0:50,9-1:05,5 | En direct avec ta clé : autre question, tapée en vrai, run accéléré x6 avec la vraie durée en coin ; coupes d'une mesure sur chaque agent ; la réponse arrive. « Any question. Your Anthropic key, kept in your browser. » | Deuxième couplet, plus dense |
| 1:05,5-1:07,3 | Défilement rapide vers la section preuve (flou de mouvement vertical) | Cassure : nappe seule |
| 1:07,3-1:20,0 | Preuve, dans le site lui-même : « As of 31 Dec 1985 », le classement, #2 et #10 surlignés sur deux coups, « 2 of 3 » ; zoom sur 0.946 contre 0.886 ; une mesure pour « où ça perd » | Retour du beat à 1:09,1 |
| 1:20,0-1:34,5 | Trois colonnes qui entrent toutes les 2 mesures : navigateur (Relate WASM), terminal (`npx`, sortie réelle, 13,0 s à froid), Claude Code par MCP (30 lignes, 8,8 ms) ; sur les 2 dernières mesures, la même requête surlignée en même temps dans les trois | Une colonne par entrée de phrase musicale |
| 1:34,5-1:45,5 | « Not just medicine » : l'exemple data center heat en x8, ses ponts s'allument | Montée finale |
| 1:45,5-1:50 | Dernier coup : le graphe se resserre et ses points forment UNLINKED, puis l'URL et « No install. No key for the examples. » | Traîne finie avant la dernière image |

**Style de montage** : grammaire Screen Studio poussée à fond (zoom sur l'action juste avant qu'elle arrive, flou de mouvement sur zooms et panoramiques, amorti physique), rampes de vitesse, coupes franches sur les temps, coupes J et L pour lier. Texte superposé rare, gros, une phrase par séquence. Le site est toujours plein cadre.

Une astuce propre à notre cas : **les exemples enregistrés rejouent le même run à chaque fois**. On peut donc filmer le même run plusieurs fois sous plusieurs angles (plan large, panneau des agents, journal Cypher, 3D seule) et couper entre ces angles comme sur un tournage à plusieurs caméras, avec une continuité parfaite. À vérifier d'abord : que la relecture repasse les événements au même rythme (sinon on cale chaque angle sur les événements du journal).

**Images nécessaires** : prises CDP du site uniquement, mais plus nombreuses : 4 angles du run fish oil (à 1,5x ou 2x de densité de pixels pour pouvoir zoomer net), le run en direct, la section preuve, l'exemple data center. Pour les vols de caméra « cinéma » dans la 3D, il faut un crochet de capture qui pilote la caméra three.js image par image, comme `window.__setP` le fait déjà pour la page d'accueil (`web/src/landing.ts`). C'est une petite modification de `web/src/graph3d/scene3d.ts` : je la propose, je ne l'ai pas faite (consigne : ne toucher à aucun autre fichier).

**Risque** : ça reste une capture d'écran. Si les mouvements de caméra et la musique ne sont pas au niveau, on obtient une démo propre de plus, pas un film. Le run en direct peut aussi rater ou sortir une réponse moyenne : prévoir 3 questions candidates et en garder une. La clé : c'est toi qui la colles, hors champ.

---

### Concept C : « L'atelier » (de vraies mains, du vrai papier, raccordés à l'écran)

**En une ligne** : chaque agent est un geste d'atelier filmé en vrai avec l'outil de son imprimeur (ciseaux, filet, tableau à fil, crayon, casse de caractères), et chaque geste se raccorde sur l'interface qui fait la même chose.

**Les 3 premières secondes** : image 0, gros plan, une paire de ciseaux coupe une feuille en deux (bruit réel du coup de ciseaux, sur le temps 1). Sur la moitié gauche, encre rose : « Raynaud's disease, 1,682 papers » ; à droite, bleu : « Fish oil, 167 papers ». À 1 s, deux mains écartent les moitiés ; dans l'espace vide : « 0 papers mention both ». À 2 s, une main tend un fil violet d'une moitié à l'autre et le punaise (temps 3). À 3 s, raccord : le fil devient le pont violet du graphe 3D, cadré pareil. Le plan est filmé par toi : il respecte la règle « own work, including filming » à la lettre.

**Musique** : 120 BPM, électro mécanique dont les percussions sont des bruits d'atelier enregistrés (ciseaux, punaise, tampon, papier) posés sur un beat (1 mesure = 2 s). Drop à 0:04 ; cassure à 1:04 ; dernier coup à 1:46.

| Temps | Plan | Montage et son |
|---|---|---|
| 0:00-0:03 | Ciseaux, deux moitiés, « 0 », fil violet punaisé | Bruits réels sur les temps 1, 2, 3 |
| 0:03-0:04 | Raccord : le fil devient le pont dans la 3D | Coupe J : le beat entre sous le dernier geste |
| 0:04-0:10 | « 1986: Don Swanson did this by hand. 1989: a trial agreed. » sur le graphe ; les deux ponts tracés | DROP à 0:04 |
| 0:10-0:12 | Mains : une question écrite au crayon sur un bout de papier ; raccord sur la même question dans le vrai champ | Bruit de crayon |
| 0:12-0:20 | Planner : vrais ciseaux coupent la question en deux bandes (1 s) ; raccord sur le panneau Planner qui sépare deux littératures | Coup de ciseaux sur le temps |
| 0:20-0:32 | Researcher : une main ramasse une pile de papiers (1 s) ; raccord sur le graphe qui pousse, rampe 1x, 8x, 1x | |
| 0:32-0:44 | Analyst : punaises et fil sur un carton (1 s) ; raccord sur le journal Cypher, zoom sur chaque requête, les ponts s'allument | Coup de punaise sur chaque requête |
| 0:44-0:50 | Writer : crayon qui écrit (1 s) ; raccord sur les phrases et leurs chemins | |
| 0:50-0:58 | Critic : un feutre barre une ligne imprimée, ou un tampon s'abat (1 s) ; raccord sur le vrai STRUCK | Coup de tampon réel |
| 0:58-1:04 | Réponse : clic, vol de caméra vers la piste 3 | |
| 1:04-1:06 | Cassure : les mains reposent les outils. « A good answer is not a proof. » | Silence d'atelier |
| 1:06-1:18 | Preuve : une main tourne les pages d'un calendrier ou d'une pile datée jusqu'à 1985 (1 s) ; raccord sur la section preuve, #2 et #10, « 2 of 3 », AUC | |
| 1:18-1:32 | En direct avec ta clé : une autre question, accélérée, chronomètre réel | |
| 1:32-1:44 | Trois colonnes Relate : navigateur, `npx`, MCP | |
| 1:44-1:50 | Fin : la feuille recollée, rose et bleu superposés en violet ; dessus, UNLINKED et l'URL | Dernier coup à 1:46 |

**Style de montage** : raccords de mouvement entre le geste réel et le geste à l'écran (même direction, même cadrage), inserts réels très courts (1 s) en ouverture de chaque séquence, son réel comme percussion. Le contraste matière / écran fait le rythme.

**Images nécessaires** :
- Option 1, filmée par toi à l'iPhone (0 $, conforme à la règle) : 8 à 10 plans d'une seconde, sur une table claire, lumière du jour de côté, en 4K 60 i/s pour pouvoir recadrer et ralentir. Accessoires : papier, ciseaux, feutres rose et bleu (ou une impression), fil ou laine violette, punaises et un carton, un crayon. Environ 45 minutes de tournage.
- Option 2, générée sur kie.ai (vidéo à partir des portraits d'imprimeurs) : à environ 0,3 $ la seconde et des clips de 5 s minimum, 2 plans coûtent environ 3 $ sur les 4 $ qui restent, pour un rendu incertain et une conformité douteuse à « own work, including filming ». Je ne le recommande pas.

**Risque** : le plus long à produire (tournage, puis raccords image par image) et le plus dépendant de la qualité des plans filmés : un plan d'iPhone mal éclairé fait amateur à côté de l'écran. Si les raccords ne tombent pas pile, l'idée se lit mal.

## 4. Musique dans les règles

| Option | Pour | Contre |
|---|---|---|
| **Composée en code** (`motion/music.js`, Web Audio) | Aucun risque de licence ; calage exact à l'image ; déjà en place | C'est le son de la version refusée ; tes verdicts sur la musique synthétisée (« toujours pareille », « cheap », « enfantin ») ; la rendre « entraînante » en code en une journée est incertain |
| **ElevenLabs Music** (générée) | Style déjà validé par toi (UK garage 132, « très bien ») ; tempo écrit dans le prompt puis vérifié (`tempo.py` de la skill motion) ; coût mesuré 137 crédits (0,05 $) pour 20 s, donc de l'ordre de 0,35 $ pour un morceau de 2:10 (extrapolation, à vérifier) ; hors du plafond kie.ai | Licence : le tableau des droits musique d'ElevenLabs (https://elevenlabs.io/music-terms) permet l'usage commercial en ligne sur tous les plans sauf film, TV, radio, jeux de studio ; le plan gratuit exige la mention « Eleven Music » ; le paiement à l'usage, ton statut, n'apparaît pas dans le tableau. Parade sans changer de plan : créditer « Music generated with Eleven Music (ElevenLabs) » à l'écran de fin et dans la description, et garder la trace (date, prompt, identifiant de génération, capture des conditions) dans le `README.md` de ce dossier |
| **Bibliothèque CC0** (FreePD de Kevin MacLeod, licence CC0 1.0, sans attribution, usage commercial permis) | Licence la plus propre | Morceaux génériques, « musique de stock » ; tempo et structure imposés, donc le montage s'adapte à la musique et pas l'inverse ; il faut télécharger un fichier : proposition seulement (morceau nommé, taille, rangé dans `docs/video/music/`, retiré par une commande donnée au moment voulu) |
| Écartées | | Suno : plan gratuit = usage non commercial, Suno garde la propriété ; il faut un abonnement Pro. Pixabay Music : licence propre à Pixabay, pas CC0, et réclamations Content ID fréquentes sur YouTube. Incompetech (Kevin MacLeod) : CC BY, attribution obligatoire, différent de FreePD |

**Ce que je propose** : musique ElevenLabs (3 essais au même tempo, écoutés à l'aveugle à niveau égal, tu choisis) + bruitages faits en code par-dessus (coups, whooshes, tampon, clics de rouleau), que tu avais aimés. Le dernier temps fort tombe sur le nom, sa traîne finit avant la dernière image : on demande un morceau plus long que la vidéo et on retire des mesures entières pour amener le coup au bon endroit (règle de la skill motion, retour du 16/11).

## 5. Plan de production du concept recommandé (B), en une journée

Jeudi 10 décembre, pour un dépôt visé vendredi 11 à 22 h (heure de Paris). Coût kie.ai : 0 $. Coût Anthropic : les runs en direct de la question libre (Haiku, quelques runs ; coût lu après chaque run, pas estimé ici).

| # | Étape | Qui | Durée | Sortie |
|---|---|---|---|---|
| 0 | Tu choisis le concept et l'option musique (ce document) | Toi | 10 min | Un « go B » ou autre |
| 1 | Crochet de capture caméra 3D dans `scene3d.ts` (piloter la caméra image par image en local, comme `__setP`) ; test sur 3 s | Moi, session dépôt | 45 min | Un vol de caméra rendu image par image |
| 2 | Musique : 3 morceaux ElevenLabs 132 BPM, 2:10, instrumentaux ; page locale d'écoute à l'aveugle | Moi | 30 min | 3 lecteurs côte à côte |
| **P1** | **Tu écoutes les 3 et tu en choisis un** | Toi | 5 min | Le morceau, sa grille de temps |
| 3 | Prises : 4 angles du run fish oil, section preuve, exemple data center (script `motion/record.mjs` étendu) | Moi | 1 h 30 | Images brutes, hors git |
| 4 | Run en direct : tu colles ta clé Anthropic dans le Chrome de capture, hors champ ; je lance 3 questions candidates et je filme | Toi (clé), moi (le reste) | 30 min | Une prise en direct gardée |
| 5 | Montage des 15 premières secondes en code (flash-forward, rembobinage, drop, Planner), avec la musique | Moi | 1 h 30 | MP4 de 15 s |
| **P2** | **Tu regardes les 15 premières secondes avec le son** : on continue, on corrige, ou on change de concept | Toi | 10 min | Ton verdict au timecode |
| 6 | Montage complet (rampes, zooms, coups de tampon, triptyque, fin) | Moi | 3 h | MP4 complet |
| 7 | Mesures : mouvement moyen 3,0 ou plus (actuel 1,89), aucune fenêtre immobile de 0,6 s, -14 LUFS et crête à -1 dB au plus, fin qui retombe, pas plus de 3 flashs par seconde ; vérification des chiffres contre `motion/data.js` ; relecture des images par un agent frais sans mes notes | Moi | 45 min | Rapport court |
| **P3** | **Tu regardes la vidéo entière** et tu donnes tes retours au timecode | Toi | 15 min | Liste de retours |
| 8 | Corrections, rendu final (master CRF 20 et version légère pour GitHub), sous-titres | Moi | 1 h 30 | `unlinked.mp4` |
| **P4** | **Ton OK final** ; tu mets la vidéo sur YouTube (publique ou non répertoriée) et tu mets le lien sur Devpost | Toi | 20 min | Lien sans connexion |

Total : environ 10 h de mon côté, une heure du tien réparti en 4 points de contrôle. Si le point P2 est mauvais, on bascule tôt, pas à minuit.

Ce qui reste interdit sans ton accord : toute génération payante, tout téléchargement (musique CC0 comprise), toute modification poussée en ligne.

## 6. Ma recommandation : B, avec deux emprunts

**B, « Une seule prise »**, pour quatre raisons :
1. **Les juges sont des ingénieurs Neo4j et notent d'abord « Relate » (30) et « ça marche » (25).** B passe presque 100 % du temps sur le vrai produit, plein cadre, et montre chaque requête Cypher sur Relate. A et C dépensent du temps en mise en scène.
2. **La règle exige de montrer la fonction qui demande une clé.** B la place au cœur, avec le vrai chronomètre.
3. **C'est l'inverse exact de la version refusée** : plein cadre au lieu de vignettes, mouvement au lieu de texte, contraste de vitesse au lieu d'un métronome, résultat en image 0 au lieu d'un contexte.
4. **C'est le seul qui tient sûrement en une journée sans dépense ni tournage**, et chaque image est ton propre travail.

Les deux emprunts :
- À **A** : le silence avant le drop, et le calendrier qui roule de 2026 à 1985 pour entrer dans la preuve.
- À **C** : si tu as 30 minutes et des ciseaux, un seul plan réel en ouverture de la preuve ou de la fin (feuille coupée, fil violet). Ça ajoute de la matière sans changer le plan. Optionnel.

Ce que je ne sais pas : si « plus que du motion design » voulait dire « des images filmées du monde réel ». Si c'est le cas, C est la réponse directe, et le plan de la section 5 prend une demi-journée de plus.

Ce que j'attends de toi : choisir A, B ou C (ou B avec le plan réel de C), et dire si on part sur la musique ElevenLabs.

## Sources

- Règles du hackathon : https://relate.devpost.com/rules (lues dans Chrome le 9/12/2026)
- Annonce Neo4j (vidéo de 1 à 2 min, « a screen share is fine ») : https://neo4j.com/blog/graph-database/announcing-the-relate-by-neo4j-hackathon-2026-build-ai-agents-on-an-embedded-graph-database/
- Accroche, produit montré d'abord, test en muet, rampe de vitesse sur les passages répétitifs : https://www.capcut.com/create/short-form-video-hooks , https://descript.com/blog/article/product-launch-videos , https://vizard.ai/blog/how-to-make-a-launch-video-people-actually-want-to-watch , https://playplay.com/blog/video-hooks/
- Ce que les juges de hackathon regardent : https://www.revenuecat.com/blog/engineering/how-to-win-shipaton-part-4-pitching-your-app , https://dev.to/jacklyn/how-to-make-your-devpost-submissions-not-suck-37i0 , https://medium.com/developer-circles-lusaka/tips-on-how-to-win-an-online-hackathon-on-devpost-c548027e0eae
- Typographie au rythme de la lecture (« Don't Blink », Apple) : https://motionographer.com/2016/09/14/4-ways-dont-blink-is-a-masterclass-of-type-and-rhythm/
- Raccords cachés des keynotes Apple : https://9to5mac.com/2023/06/21/apple-keynote-videos-transitions-and-editing/ , https://www.macstories.net/stories/apples-keynote-videos-more-frequent-and-more-cinematic/
- Silence avant l'impact, riser et braam : https://violetrecording.com/sound-design-for-trailers/ , https://www.krotosaudio.com/trailer-sound-design-tips-tricks/ , https://www.ableton.com/en/blog/learn-how-to-make-high-impact-sounds-for-movies-and-trailers/
- Coupes J et L : https://www.epidemicsound.com/blog/j-cuts-and-l-cuts/ , https://nofilmschool.com/2017/10/editing-101-what-are-j-and-l-cuts-and-why-should-you-be-using-them
- Zoom qui suit l'action, flou de mouvement, amorti : https://screen.studio/guide/animations-motion , https://dev.to/pickuma/screen-studio-review-the-macos-screen-recorder-that-makes-every-recording-look-produced-3a02
- Film de lancement d'Arc : https://offmenu.substack.com/p/three-reasons-arcs-launch-video-went
- Licences musique : https://elevenlabs.io/music-terms , https://help.suno.com/en/articles/2416769-do-i-own-the-songs-i-create-with-suno , https://digitaltrends.com/home-theater/best-public-domain-music-sites (FreePD, CC0)
- Images tierces (si un jour besoin) : https://help.pexels.com/hc/en-us/articles/360042332714-What-are-the-rules-for-using-Pexels-photos-or-videos , https://en.wikipedia.org/wiki/Prelinger_Archives
