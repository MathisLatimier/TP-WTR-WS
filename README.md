# TP noté 2 : sondages en direct

Dépôt Git : https://github.com/MathisLatimier/TP-WTR-WS

## Lancement

```bash
docker compose up --build -d
```

- Participants : http://localhost:3000
- Animateur : http://localhost:3000/animateur
- Token animateur : `animateur-secret`

## Événements socket.io

`{ poll, results, remainingMs }` : le sondage, le nombre de votes par choix, et le temps restant en millisecondes (`null` sans durée).

| Événement | Sens | Données |
|-----------|------|---------|
| connexion `/` | client → serveur | `auth: { pseudo, session }` (`session` : identifiant aléatoire gardé dans `sessionStorage`, permet de reprendre son pseudo après une coupure), refus par `connect_error` : `Pseudo absent`, `Pseudo vide` ou `Le pseudo "…" est déjà pris` |
| `room:list` | serveur → client | `string[]` : les salles, envoyées à la connexion |
| `room:join` | client → serveur | `room: string`, ack `{ ok: true, data: room }` ou `{ ok: false, error }` |
| `room:leave` | client → serveur | aucune, ack `{ ok: true, data: null }` ou `{ ok: false, error }` |
| `poll:vote` | client → serveur | `{ pollId, choice }`, ack `{ ok: true, data: Vote }` ou `{ ok: false, error }` : sondage inconnu, sondage clos, hors de la salle, choix inconnu, déjà voté |
| `room:restored` | serveur → client | `string` : la salle où le participant est remis automatiquement après une reconnexion |
| `room:members` | serveur → client | `string[]` : pseudos présents dans la salle, envoyé à la salle à chaque arrivée, départ ou déconnexion |
| `poll:voted` | serveur → client | `Vote` : le vote du participant pour le sondage de la salle, renvoyé quand il rejoint la salle ou se reconnecte |
| `poll:opened` | serveur → salle | `{ poll, results }` : sondage ouvert avec les résultats actuels, envoyé à la salle à l'ouverture, et à un arrivant si un sondage est ouvert |
| `poll:results` | serveur → salle et animateur | `{ poll, results }` : résultats à jour, envoyés après chaque vote accepté à la salle du sondage et au namespace `/admin` |
| `poll:closed` | serveur → salle | `{ poll, results }` : résultats finaux, envoyés à la salle à la clôture, et à un arrivant si le dernier sondage de la salle est clos |
| connexion `/admin` | client → serveur | `auth: { token }`, comparé à la variable d'environnement `ADMIN_TOKEN`, refus par `connect_error` : `Token absent` ou `Token invalide` |
| `room:list` (`/admin`) | serveur → animateur | `string[]` : les salles, envoyées à la connexion |
| `poll:open` (`/admin`) | animateur → serveur | `{ room, question, choices, duration? }` (2 à 4 choix, durée facultative en secondes entre 5 et 3600 : le serveur clôt le sondage seul à la fin), ack `{ ok: true, data: Poll }` ou `{ ok: false, error }` : salle inconnue, question vide, nombre de choix, choix vide ou en double, durée invalide, sondage déjà ouvert dans la salle |
| `poll:close` (`/admin`) | animateur → serveur | `room: string`, ack `{ ok: true, data: { poll, results } }` ou `{ ok: false, error }` : salle inconnue, aucun sondage ouvert |
| `poll:list` (`/admin`) | serveur → animateur | `{ poll, results }[]` : tous les sondages, envoyés à la connexion et après chaque ouverture ou clôture |
| `room:stats` (`/admin`) | serveur → animateur | `{ room, present, members, voted }[]` : pour chaque salle, le nombre et les pseudos des présents connectés et le nombre de votes au sondage ouvert (`null` sans sondage ouvert), envoyé à chaque arrivée, départ, vote, ouverture ou clôture |
| `message:private` (`/admin`) | animateur → serveur | `{ pseudo, text }`, ack `{ ok: true, data: null }` ou `{ ok: false, error }` : message vide, participant absent de toute salle |
| `message:private` | serveur → un participant | `{ text }` : envoyé avec `io.to(socketId)` au seul participant choisi |

## Avancement

- [x] F1 Pseudo contrôlé à la connexion
- [x] F2 3 salles, une seule à la fois
- [x] F3 Liste des présents
- [x] F4 Espace animateur protégé par token
- [x] F5 Ouverture d'un sondage
- [x] F6 Clôture d'un sondage
- [x] F7 Sondage reçu par la salle et les arrivants
- [x] F8 Vote validé avec réponse directe
- [x] F9 Résultats en direct
- [x] F10 Un vote par pseudo et par sondage
- [x] B1 Reprise après coupure réseau
- [x] B2 Durée du sondage
- [x] B3 Présents et votants par salle
- [x] B4 Message privé à un participant
