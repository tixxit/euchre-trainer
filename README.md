# Euchre Trainer

Play euchre against characters with real habits, ask for advice on any decision,
and review every choice afterwards. It runs entirely in the browser: no server,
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

The site is served at https://euchre.tomswitzer.net. To publish the current code:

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

## Layout

| Folder | Contents |
|---|---|
| `src/engine` | Cards, rules and variants, the state of a hand, scoring |
| `src/ai` | Playing style, characters, sampling, analysis, grading, explanations |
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
| `npm run leaks` | Find where the playing policy loses points |

## License

[MIT](LICENSE)
