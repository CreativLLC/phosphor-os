# Own art

The CYBER and 16-BIT themes show a picture behind the windows. The repo ships free pictures; you can add your own. Yours stay on the PC and never go to git.

- Folder: `data/art/<theme id>/` in the app folder, for example `data/art/cyber/` or `data/art/quest/` (16-BIT). Create it if it is missing.
- Files: `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, up to 20 MB each, at most 200 per theme. Hidden files and links that lead out of the folder are skipped.
- Sizes: wide pictures (2:1 or 16:9) fit best. Small pixel art (1000 px wide or less) stays sharp.
- Choose in SETTINGS > PICTURE: a new one every 5 minutes (your own when you have any), or one picture. NEXT steps through the list. The choice is kept per device.

## Built-in pictures

| Theme | Pictures | Artist | License |
|---|---|---|---|
| 16-BIT | Ruins, Hall, Old tree | CraftPix.net, [Pixel Art Fantasy Game Battlegrounds](https://opengameart.org/content/pixel-art-fantasy-game-battlegrounds) (made 4 times smaller, its real pixels) | OGA-BY 3.0 |
| CYBER | City, Rooftops | Luis Zuno (ansimuz), [Warped City](https://opengameart.org/content/warped-city) and [Warped City 2](https://opengameart.org/content/warped-city-2) (City is put together from its layers) | CC0 |

They live in `web/src/themes/art/` and are listed at the top of `web/src/themeart.ts`. Only add a picture to the repo itself when a real artist made it and gave it a free license, and name them here and there. Pictures from games and films belong in your own `data/art/`, never in the repo.
