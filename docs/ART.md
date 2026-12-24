# Own art

The CYBER, 16-BIT, PARCHMENT and DUNGEON themes show a picture behind the windows. The repo ships free pictures; you can add your own. Yours stay on the PC and never go to git.

- Folder: `data/art/<theme id>/` in the app folder, for example `data/art/cyber/`, `data/art/quest/` (16-BIT), `data/art/parchment/` or `data/art/dungeon/`. Create it if it is missing.
- Files: `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, up to 20 MB each, at most 200 per theme. Hidden files and links that lead out of the folder are skipped.
- Sizes: wide pictures (2:1 or 16:9) fit best. Small pixel art (1000 px wide or less) stays sharp.
- Choose in SETTINGS > PICTURE: a new one every 5 minutes (your own when you have any), or one picture. NEXT steps through the list. The choice is kept per device.

## Built-in pictures

| Theme | Pictures | Artist | License |
|---|---|---|---|
| 16-BIT | Ruins, Hall, Old tree | CraftPix.net, [Pixel Art Fantasy Game Battlegrounds](https://opengameart.org/content/pixel-art-fantasy-game-battlegrounds) (made 4 times smaller, its real pixels) | OGA-BY 3.0 |
| CYBER | City, Rooftops | Luis Zuno (ansimuz), [Warped City](https://opengameart.org/content/warped-city) and [Warped City 2](https://opengameart.org/content/warped-city-2) (City is put together from its layers) | CC0 |
| PARCHMENT | Islandia | Abraham Ortelius, 1590 | Public domain |
| PARCHMENT | Carta Marina | Olaus Magnus, 1539 | Public domain |
| PARCHMENT | Knights | Gustave Doré | Public domain |
| DUNGEON | Pandemonium, Wrath, Sadak | John Martin, 1841, 1853 and 1812 | Public domain |

## Drawn parts of PARCHMENT and DUNGEON

The columns, borders, frames and animals in these two themes are parts of old prints (page scans by the [Internet Archive](https://archive.org), public domain). The artist's lines are kept; the color and the metal under them are added by code. No AI art.

| Part | From |
|---|---|
| PARCHMENT: vine borders, thin vine, acanthus | William Morris, Kelmscott Chaucer, 1896 (`worksofgeoffreyc00chau_0`) |
| PARCHMENT: sleeping lion, riding knight, dead dragon, scroll | Walter Crane, Spenser's Faerie Queene, 1894 (`spensersfaeriequ01spenuoft`) |
| DUNGEON: knight and dragon | Walter Crane, Spenser's Faerie Queene, 1894 |
| DUNGEON: columns, moulding, clasp, dagger, spear, stud, door knocker, griffin | Franz Sales Meyer, Handbook of Ornament, 1892 (`handbookoforname00meyerich`) |
| Corner plates of the small frames | Drawn for this app |

They live in `web/src/themes/art/` and are listed at the top of `web/src/themeart.ts`. Only add a picture to the repo itself when a real artist made it and gave it a free license, and name them here and there. Pictures from games and films belong in your own `data/art/`, never in the repo.
