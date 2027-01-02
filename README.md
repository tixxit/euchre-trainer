# Euchre Trainer

Play euchre or Trump against characters with real habits, ask for advice on any
decision, and review every choice afterwards. It runs entirely in the browser: no server,
no account, and games are saved on the device.

## Run it

```bash
npm install
npm run dev
```

To try it on a phone on the same Wi-Fi, run this and open the "Network" address it prints:

```bash
npm run phone
```

`npm run build` writes a static site to `dist/` that any web host can serve from
any folder. Over HTTPS it can be added to a phone's home screen and works offline.

## Deploy

The site is served at https://euchre.tomswitzer.com. To publish the current code:

```bash
npm run deploy
```

This runs the tests, builds, uploads `dist/` and clears the CloudFront cache.
[infra](infra/README.md) describes the hosting.

## How the advice works

For each decision, the analysis deals the cards you can't see 3,000 ways that
fit what you know, plays every option out on each deal, and compares the results.
It never looks at the real hidden cards. Options are ranked by the chance of
winning the game, and their cost is shown in points.

It assumes everyone plays soundly from there on, so it doesn't adjust for the
habits of the characters at your table.

## Trump

The switch on the start page changes the game to Trump, as played by Guyanese
families: a partnership game with the full deck, in which the player on the
dealer's right names trump from their first five cards and seven tricks win the
hand. The rules were put together from a family's description and from two close
relatives, [Hokm](https://pagat.com/whist/hokm.html) and
[Court Piece](https://pagat.com/whist/rang.html). Where those leave room, such as
who leads, the choices are in `src/trump/hand.ts` and `src/trump/game.ts`.

It has its own engine and analysis in `src/trump`, and shares the characters,
the worker and most of the interface. The advice works the same way, with costs
given as shares of a hand. Practice and the Lab are for euchre only.

## Layout

| Folder | Contents |
|---|---|
| `src/engine` | Cards, rules and variants, the state of a hand, scoring |
| `src/ai` | Playing style, characters, sampling, analysis, grading, explanations |
| `src/trump` | The same for Trump: cards, rules, playing style, analysis, explanations |
| `src/worker` | Runs the analysis off the main thread |
| `src/app` | Saved games, reviews, practice hands, the lab |
| `src/ui` | React screens and styles |
| `scripts` | Offline simulations behind the numbers |
| `infra` | AWS hosting |

## Commands

| Command | Purpose |
|---|---|
| `npm test` | Run the tests |
| `npm run typecheck` | Check the types |
| `npm run deploy` | Publish to the live site |
| `npm run train` | Refit the bidding values in `src/ai/weights.json` |
| `npm run facts` | Recompute the figures quoted in the guide |
| `npm run arena` | Compare playing methods |
| `npm run trump-facts` | Refit the trump picking model and the figures behind the Trump guide |
| `npm run trump-arena` | Compare ways of playing Trump |
| `npm run leaks` | Find where the playing policy loses points |

## License

[MIT](LICENSE)
