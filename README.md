# Morsel: become what you eat

Demo video: https://youtu.be/3V5PYSmX8xU

Play it on Reddit: https://www.reddit.com/r/morsel_garden_dev/comments/1ydvz9v/morsel_6_sundays_garden_77/

A daily puzzle for Reddit, built on Devvit Web for Reddit's Game of the Day Hackathon 2026.

Every day the whole subreddit gets the same small garden of critters. You start as a snail at the gate.
Every move must land on a critter and **eat it**, and then **you move like whatever you just ate**:

| Critter | Moves |
| --- | --- |
| Snail | 1 step in any direction |
| Frog | Jumps exactly 2 (over anything) |
| Snake | Slides any distance in a straight line, stopping at the first critter |
| Bee | Slides any distance diagonally, stopping at the first critter |
| Cricket | Leaps in an L |

Clear the whole garden to win. Eat in the wrong order and you get stuck: undo is allowed, but each undo costs one of your three stars.
Boards grow from 5×5 on Monday to 7×7 on the weekend.

## Community features
- **Garden notes:** after solving, leave one hint for later players on any cell, chosen from a short preset list (no free text, so nothing to moderate). Later players can peek at hints for a one-star cost.
- **Flair:** your user flair shows the critter you finished as and your streak, e.g. `🐸 Frog · 🔥 5`.
- **Route rarity:** every board has 2–6 winning routes. The result card shows which route you found and what share of today's solvers took it.
- **Share to comments:** a separate button posts your result as a comment.
- **Daily post:** a scheduled job posts each day's garden just after midnight UTC.

## How the daily puzzle is made (and checked)
The generator in `src/shared/morsel.ts` walks a random legal route from a seed derived from the date, placing a critter at each step, so every board is solvable by construction.
A depth-first solver then counts every winning route, and only boards with 2–6 routes, all five critters, and a real first choice are accepted.
The same code runs on the server, which replays each submitted move list and rejects anything illegal before recording a score.

## Development
```bash
npm install
npm run dev        # playtest on your test subreddit
npm run build      # build client and server
npm run test:unit  # engine tests
npm run mock       # after a build: play locally at http://localhost:5174/game.html with a fake server
```
Do not run `npm run launch` during the hackathon.
