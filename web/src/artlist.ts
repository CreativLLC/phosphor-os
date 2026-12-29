// The pictures of the themes: real art by real artists, free to use. docs/ART.md says where each one is from and its license.
// Used by themeart.ts. A new one: the file in themes/art/ (pixel/*.png, back/*.webp or prints/*.webp), a line here, a line in docs/ART.md.

export type Art = { id: string; label: string; by: string; url: string; page: string; at?: string };

// [id = file name, title, year ('' = none), artist, page, middle of the picture]. A page without https: is a file name on Wikimedia Commons.
type Row = [id: string, title: string, year: string, by: string, page: string, at?: string];

const art = (url: (id: string) => string, rows: Row[]): Art[] =>
  rows.map(([id, title, year, by, page, at]) => ({
    id,
    label: year ? `${title}, ${year}` : title,
    by,
    url: url(id),
    page: page.startsWith('https:') ? page : `https://commons.wikimedia.org/wiki/File:${page}`,
    at,
  }));

const pixel = (id: string) => new URL(`./themes/art/pixel/${id}.png`, import.meta.url).href;
const back = (id: string) => new URL(`./themes/art/back/${id}.webp`, import.meta.url).href;
const print = (id: string) => new URL(`./themes/art/prints/${id}.webp`, import.meta.url).href;

// 16-BIT
const quest = art(pixel, [
  ['ruins', 'Ruins', '', 'CraftPix', 'https://opengameart.org/content/pixel-art-fantasy-game-battlegrounds'],
  ['sea', 'Moon and sea', '', 'CraftPix', 'https://opengameart.org/content/moon-and-sea-pixel-art-background'],
  ['town', 'Gothic town', '', 'ansimuz', 'https://opengameart.org/content/gothicvania-town'],
  ['river', 'Mountain river', '', 'CraftPix', 'https://opengameart.org/content/mountain-river-landscape-pixel-game-background'],
  ['hall', 'Hall', '', 'CraftPix', 'https://opengameart.org/content/pixel-art-fantasy-game-battlegrounds'],
  ['pass', 'Rocky pass', '', 'ansimuz', 'https://opengameart.org/content/gothicvania-rocky-pass-environment'],
  ['summits', 'Snowy summits', '', 'CraftPix', 'https://opengameart.org/content/snowy-summits-pixel-art-winter-background'],
  ['mountain', 'Mountain at dusk', '', 'ansimuz', 'https://opengameart.org/content/mountain-at-dusk-background'],
  ['old-tree', 'Old tree', '', 'CraftPix', 'https://opengameart.org/content/pixel-art-fantasy-game-battlegrounds'],
  ['cliffs', 'Magic cliffs', '', 'ansimuz', 'https://opengameart.org/content/magic-cliffs-environment'],
  ['winter', 'Winter mountain', '', 'CraftPix', 'https://opengameart.org/content/winter-pixel-art-background-with-mountain'],
  ['ship', 'Sunken ship', '', 'CraftPix', 'https://opengameart.org/content/sunken-ship-game-pixel-art-background'],
]);

// CYBER
const cyber = art(pixel, [
  ['city', 'City', '', 'ansimuz', 'https://opengameart.org/content/warped-city'],
  ['street', 'Cyberpunk street', '', 'ansimuz', 'https://opengameart.org/content/cyberpunk-street-environment'],
  ['night-city', 'Night city', '', 'CraftPix', 'https://opengameart.org/content/night-city-pixel-art-background'],
  ['skyline', 'Skyline', '', 'FabinhoSC', 'https://opengameart.org/content/skyline-background'],
  ['rooftops', 'Rooftops', '', 'ansimuz', 'https://opengameart.org/content/warped-city-2'],
  ['dusk-city', 'City at dusk', '', 'CraftPix', 'https://opengameart.org/content/city-parallax-background-with-buildings-pixel-art'],
  ['factory', 'Factory', '', 'ansimuz', 'https://opengameart.org/content/industrial-parallax-background'],
]);

// PARCHMENT: shown faint, in the color of the paper
const parchment = art(back, [
  ['islandia', 'Islandia', '1590', 'Abraham Ortelius', 'Abraham_Ortelius-Islandia-ca_1590.jpg'],
  ['flammarion', 'The Edge of the World', '1888', 'Unknown engraver', 'Flammarion.jpg'],
  ['carta-marina', 'Carta marina', '1539', 'Olaus Magnus', 'Carta_Marina.jpeg'],
  ['copernicus', 'The System of Copernicus', '1661', 'Andreas Cellarius', 'PLANISPH%C3%86RIVM_COPERNICANVM_(CBL_Rare_Books_AI788,_plate_22).jpg'],
  ['knights', 'Knights', '1877', 'Gustave Doré', 'https://commons.wikimedia.org/wiki/Category:Gustave_Doré'],
  ['new-world', 'The first map with the name America', '1507', 'Martin Waldseemüller', 'Waldseemuller_map_2.jpg'],
  ['uranometria', 'Star map', '1661', 'Johann Bayer', 'Ioannis_Bayeri_Rhainani_Vranometria_1661_(84129163)_(cropped).jpg'],
  ['world', 'Typus Orbis Terrarum', '1572', 'Abraham Ortelius', 'Theatrum_Orbis_Terrarum,_by_Abraham_Ortelius,_World,_1572.jpg'],
  ['hereford', 'Hereford world map', 'about 1300', 'Richard of Haldingham', 'Hereford-Karte.jpg'],
]);

// DUNGEON
const dungeon = art(back, [
  ['pandemonium', 'Pandemonium', '1841', 'John Martin', 'John_Martin_Le_Pandemonium_Louvre.JPG'],
  ['isle', 'Isle of the Dead', '1880', 'Arnold Böcklin', 'Arnold_B%C3%B6cklin_-_Die_Toteninsel_I_(Basel,_Kunstmuseum).jpg'],
  ['empire', 'The Fall of the Empire', '1836', 'Thomas Cole', 'Cole_Thomas_The_Course_of_Empire_Destruction_1836.jpg'],
  ['abbey', 'Abbey in the Oakwood', '1810', 'C. D. Friedrich', 'Caspar_David_Friedrich_-_Abtei_im_Eichwald_-_Google_Art_Project.jpg'],
  ['wrath', 'The Great Day of His Wrath', '1853', 'John Martin', 'John_Martin_-_The_Great_Day_of_His_Wrath_-_Google_Art_Project.jpg'],
  ['issus', 'The Battle of Alexander', '1529', 'Albrecht Altdorfer', 'Albrecht_Altdorfer_-_Schlacht_bei_Issus_(Alte_Pinakothek,_M%C3%BCnchen)_-_Google_Art_Project.jpg'],
  ['viking', 'The Funeral of a Viking', '1893', 'Frank Dicksee', 'El_funeral_de_un_vikingo,_por_Frank_Dicksee.jpg'],
  ['tyre', 'Destruction of Tyre', '1840', 'John Martin', 'John_Martin_-_Destruction_of_Tyre_-_Google_Art_Project.jpg'],
  ['griet', 'Dulle Griet', '1563', 'Pieter Bruegel', 'Pieter_Bruegel_d._%C3%84._023.jpg'],
  ['sadak', 'Sadak', '1812', 'John Martin', 'John_Martin_-_Sadak_in_Search_of_the_Waters_of_Oblivion_-_1566-1983_-_Saint_Louis_Art_Museum.jpg'],
  ['bard', 'The Bard', '1817', 'John Martin', 'John_Martin_-_The_Bard_-_Google_Art_Project.jpg'],
  ['belshazzar', 'Belshazzar\'s Feast', '1820', 'John Martin', 'John_Martin_-_Belshazzar%27s_Feast_-_Google_Art_Project.jpg'],
  ['babel', 'The Tower of Babel', '1563', 'Pieter Bruegel', 'Pieter_Bruegel_the_Elder_-_The_Tower_of_Babel_(Vienna)_-_Google_Art_Project_-_edited.jpg'],
  ['sodom', 'Sodom and Gomorrah', '1852', 'John Martin', 'John_Martin_-_Sodom_and_Gomorrah.jpg'],
]);

// AMBER and GREEN: what the first big telescopes saw, and old engravings of huge machines; shown in the color of the screen
const screen = art(back, [
  ['saturn', 'The Planet Saturn', '1874', 'E. L. Trouvelot', 'Trouvelot_-_The_Planet_Saturn.jpg'],
  ['gothic', 'The Gothic Arch', '1750', 'G. B. Piranesi', 'Giovanni_Battista_Piranesi_-_Le_Carceri_d%27Invenzione_-_First_Edition_-_1750_-_14_-_The_Gothic_Arch.jpg'],
  ['comet', 'The Great Comet', '1881', 'E. L. Trouvelot', 'Trouvelot_-_The_great_comet_of_1881_-_edit_1.jpg'],
  ['humorum', 'Mare Humorum', '1875', 'E. L. Trouvelot', 'Trouvelot_-_Mare_Humorum_-_1875.jpg'],
  ['smoking', 'The Smoking Fire', '1750', 'G. B. Piranesi', 'Giovanni_Battista_Piranesi_-_Le_Carceri_d%27Invenzione_-_First_Edition_-_1750_-_06_-_The_Smoking_Fire.jpg'],
  ['eclipse', 'Total Eclipse of the Sun', '1878', 'E. L. Trouvelot', 'Trouvelot_-_The_Total_Eclipse_of_the_Sun.jpg'],
  ['meteors', 'The November Meteors', '1868', 'E. L. Trouvelot', 'Trouvelot_-_The_November_Meteors.jpg'],
  ['jupiter', 'The Planet Jupiter', '1880', 'E. L. Trouvelot', 'Trouvelot_-_The_Planet_Jupiter.jpg'],
  ['round-tower', 'The Round Tower', '1750', 'G. B. Piranesi', 'The_Round_Tower,_from_%27Carceri_d%27invenzione%27_(Imaginary_Prisons)_MET_DP828191.jpg'],
  ['aurora', 'Aurora Borealis', '1872', 'E. L. Trouvelot', 'Trouvelot_-_Aurora_Borealis.jpg'],
  ['orion', 'The Great Nebula in Orion', '1875', 'E. L. Trouvelot', 'Trouvelot_-_The_Great_Nebula_of_Orion.jpg'],
  ['milky', 'Part of the Milky Way', '1876', 'E. L. Trouvelot', 'Trouvelot_-_Part_of_the_Milky_Way.jpg'],
]);

// LCARS: how NASA painters saw our life in space
const lcars = art(back, [
  ['torus-out', 'The Space Wheel', '1975', 'Don Davis, NASA', 'Stanford_torus_external_view_by_Don_Davis_AC76-0525.jpg'],
  ['asteroid', 'Pioneer 10 in the Asteroid Belt', '1973', 'Rick Guidice, NASA', 'Pioneer_10_Crosses_the_Asteroid_Belt.jpg'],
  ['bernal-out', 'A Bernal Sphere', '1976', 'Rick Guidice, NASA', 'External_view_of_a_Bernal_sphere.jpg'],
  ['build', 'Building a Space Colony', '1976', 'Rick Guidice, NASA', 'Artist-_Rick_Guidice_Building_a_Space_Colony_(ARC-1976-AC76-0296).jpg'],
  ['torus-in', 'Life in a Space Colony', '1975', 'Rick Guidice, NASA', 'Artist-_Rick_Guidice_interior_of_Torus_wheel_(L-5)_Space_Colonization_Module_(ARC-1975-AC75-1086).jpg'],
  ['cylinder', 'A Space Colony', '1975', 'Rick Guidice, NASA', 'Spacecolony1.jpg'],
  ['pioneer', 'Pioneer 10 at Jupiter', '1973', 'Rick Guidice, NASA', 'Pioneer_10_at_Jupiter.jpg'],
  ['lunar', 'Moon Base', '1978', 'Rick Guidice, NASA', 'Artist-_Rick_Guidice_Space_Colonization,_Habitat_on_Lunar_base_(Artwork)_(ARC-1978-AC78-0330-2).jpg'],
  ['torus-cut', 'Inside the Space Wheel', '1975', 'Rick Guidice, NASA', 'Stanford_Torus_cutaway.jpg'],
  ['venus', 'The Surface of Venus', '1977', 'Rick Guidice, NASA', 'Artist-_Rick_Guidice_Artist_conception_of_surface_of_Venus_(ARC-1977-AC77-0475-1).jpg'],
  ['bernal-in', 'Life in a Bernal Sphere', '1976', 'Rick Guidice, NASA', 'Bernal_sphere_interior.jpg'],
]);

// MODERN: quiet pictures, very soft
const modern = art(back, [
  ['solent', 'Nocturne, the Solent', '1866', 'J. M. Whistler', 'Whistler_-_Nocturne,_The_Solent,_1866,_01.1185.png'],
  ['norham', 'Norham Castle, Sunrise', '1845', 'J. M. W. Turner', 'Joseph_Mallord_William_Turner_-_Norham_Castle,_Sunrise_-_WGA23182.jpg'],
  ['monk', 'The Monk by the Sea', '1810', 'C. D. Friedrich', 'Caspar_David_Friedrich_-_Der_M%C3%B6nch_am_Meer_-_Google_Art_Project.jpg'],
  ['soria', 'Soria Moria Castle', '1900', 'Theodor Kittelsen', 'Theodor_Kittelsen_-_Soria_Moria_Palace_-_NG.M.00551_-_National_Museum_of_Art,_Architecture_and_Design.jpg'],
  ['chelsea', 'Nocturne, Chelsea', '1871', 'J. M. Whistler', 'James_Abbott_McNeill_Whistler_-_Nocturne-_Blue_and_Silver_-_Chelsea_-_Google_Art_Project.jpg'],
  ['fog', 'Wanderer above the Sea of Fog', '1818', 'C. D. Friedrich', 'Caspar_David_Friedrich_-_Wanderer_above_the_Sea_of_Fog.jpeg'],
  ['moonrise', 'Moonrise over the Sea', '1821', 'C. D. Friedrich', 'Caspar_David_Friedrich_-_Mondaufgang_%C3%BCber_dem_Meer.jpg'],
  ['wave', 'The Great Wave', '1831', 'Katsushika Hokusai', 'Tsunami_by_hokusai_19th_century.jpg'],
  ['riesen', 'New Moon over the Mountains', '1810', 'C. D. Friedrich', 'Caspar_David_Friedrich_-_Neumond_%C3%BCber_dem_Riesengebirge.jpg'],
  ['balke2', 'From North Cape', '1840', 'Peder Balke', 'Peder_Balke_-_From_North_Cape_-_NG.M.04152_-_National_Museum_of_Art,_Architecture_and_Design.jpg'],
  ['swan', 'The Swan, No. 17', '1915', 'Hilma af Klint', 'Hilma_af_Klint,_1915,_Svanen,_No._17.jpg'],
]);

// NAUTILUS: the sea animals of Ernst Haeckel, two sea paintings, and the first drawings of Verne's book (the plate number in
// the scan of the French national library).
const verne = (plate: number) =>
  `Illustrations_de_Vingt_mille_lieues_sous_les_mers_-_A._de_Neuville,_Riou,_dess._;_Hildibrand,_grav._;_Jules_Verne,_aut._du_texte_-_btv1b2200238g_(${String(plate).padStart(3, '0')}_of_113).jpg`;
const nautilus = art(back, [
  ['nemo-fishes', 'Fishes in the light of the Nautilus', '1871', 'A. de Neuville', verne(30)],
  ['anemones', 'Sea anemones', '1904', 'Ernst Haeckel', 'Haeckel_Actiniae.jpg'],
  ['ninth-wave', 'The Ninth Wave', '1850', 'Ivan Aivazovsky', 'Hovhannes_Aivazovsky_-_The_Ninth_Wave_-_Google_Art_Project.jpg'],
  ['medusae', 'Jellyfish', '1904', 'Ernst Haeckel', 'Haeckel_Discomedusae_88.jpg'],
  ['nemo-walk', 'A walk on the sea floor', '1871', 'A. de Neuville', verne(34)],
  ['sea-floor', 'Fishes', '1904', 'Ernst Haeckel', 'Haeckel_Teleostei.jpg'],
  ['neptune', 'Neptune\'s Horses', '1892', 'Walter Crane', 'Neptune%E2%80%99s_Horses_(1892)_by_Walter_Crane.jpg'],
  ['glass-jellies', 'Glass jellyfish', '1904', 'Ernst Haeckel', 'Haeckel_Leptomedusae.jpg'],
  ['nemo-divers', 'On the sand', '1871', 'A. de Neuville', verne(37)],
  ['shells', 'Sea snails', '1904', 'Ernst Haeckel', 'Haeckel_Prosobranchia.jpg'],
]);

// The pictures behind the windows, per set (setOf() in themeart.ts).
export const BACK: Record<string, Art[]> = { amber: screen, green: screen, lcars, cyber, quest, parchment, dungeon, nautilus, modern };

// The framed picture at the foot of the left panel in DUNGEON (a gold frame) and in NAUTILUS (the porthole).
const dungeonPrints = art(print, [
  ['knight-dragon', 'The Knight and the Dragon', '1894', 'Walter Crane', 'https://archive.org/details/spensersfaeriequ01spenuoft', '50% 34%'],
  ['crystal-ball', 'The Crystal Ball', '1902', 'J. W. Waterhouse', 'John_William_Waterhouse_-_The_Crystal_Ball.JPG', '60% 14%'],
  ['knight-death', 'Knight, Death and the Devil', '1513', 'Albrecht Dürer', 'Albrecht_D%C3%BCrer,_Knight,_Death_and_Devil,_1513,_NGA_6637.jpg', '50% 30%'],
  ['accolade', 'The Accolade', '1901', 'Edmund Blair Leighton', 'Accolade_by_Edmund_Blair_Leighton.jpg', '50% 20%'],
  ['baba-yaga', 'Baba Yaga', '1900', 'Ivan Bilibin', 'Bilibin._Baba_Yaga.jpg', '50% 16%'],
  ['george-uccello', 'Saint George and the Dragon', '1470', 'Paolo Uccello', 'Paolo_Uccello_-_Saint_George_and_the_Dragon_(National_Gallery).jpg', '48% 40%'],
  ['magic-circle', 'The Magic Circle', '1886', 'J. W. Waterhouse', 'The_Magic_Circle_-_John_William_Waterhouse.jpg', '50% 62%'],
  ['wyeth-38', 'The Boy\'s King Arthur', '1922', 'N. C. Wyeth', 'Boys_King_Arthur_-_N._C._Wyeth_-_p38.jpg', '55% 14%'],
  ['trolls', 'The Princess and the Trolls', '1913', 'John Bauer', 'The_Princess_and_the_Trolls_(John_Bauer)_-_Nationalmuseum_-_24305.tif', '50% 95%'],
  ['minotaur', 'The Minotaur', '1885', 'G. F. Watts', 'George_Frederic_Watts_-_The_Minotaur_-_Google_Art_Project.jpg', '40% 48%'],
  ['belle-dame', 'La Belle Dame sans Merci', '1893', 'J. W. Waterhouse', 'John_William_Waterhouse_-_La_Belle_Dame_sans_Merci_(1893).jpg', '50% 42%'],
  ['horsemen', 'The Four Horsemen', '1498', 'Albrecht Dürer', 'Durer_Revelation_Four_Riders.jpg', '50% 45%'],
  ['grey-wolf', 'Ivan on the Grey Wolf', '1889', 'Viktor Vasnetsov', 'Wiktor_Michajlowitsch_Wassnezow_004.jpg', '60% 52%'],
  ['george-raphael', 'Saint George and the Dragon', '1506', 'Raphael', 'Raphael_-_Saint_George_and_the_Dragon_-_Google_Art_Project.jpg', '50% 48%'],
  ['fafner2', 'Siegfried Kills Fafner', '1911', 'Arthur Rackham', 'Siegfried_and_the_Twilight_of_the_Gods_p_056.jpg', '50% 20%'],
  ['god-speed', 'God Speed', '1900', 'Edmund Blair Leighton', 'Leighton-God_Speed!.jpg', '60% 36%'],
  ['skeleton', 'Takiyasha and the Skeleton', '1844', 'Utagawa Kuniyoshi', 'Takiyasha_the_Witch_and_the_Skeleton_Spectre,_by_Utagawa_Kuniyoshi.jpg', '18% 30%'],
  ['shalott', 'The Lady of Shalott', '1888', 'J. W. Waterhouse', 'John_William_Waterhouse_-_The_Lady_of_Shalott_-_Google_Art_Project.jpg', '35% 50%'],
  ['ash-dragon', 'The Ash Lad and the Dragon', '1900', 'Theodor Kittelsen', 'Theodor_Kittelsen_-_The_Ash_Lad_and_the_Dragon_-_NG.M.00552_-_National_Museum_of_Art,_Architecture_and_Design.jpg', '40% 60%'],
  ['merlin', 'The Beguiling of Merlin', '1874', 'Edward Burne-Jones', 'Beguiling_of_Merlin.jpg', '50% 9%'],
  ['wyeth-16', 'King Arthur and Excalibur', '1922', 'N. C. Wyeth', 'Boys_King_Arthur_-_N._C._Wyeth_-_p16.jpg', '65% 55%'],
  ['michael', 'Saint Michael and the Dragon', '1498', 'Albrecht Dürer', 'Saint_Michael_Fighting_the_Dragon,_from_The_Apocalypse_MET_DP816923.jpg', '50% 25%'],
  ['crossroads', 'Knight at the Crossroads', '1882', 'Viktor Vasnetsov', 'Victor_Vasnetsov_-_Knight_at_the_Crossroads_-_Google_Art_Project.jpg', '55% 8%'],
  ['potion', 'The Love Potion', '1903', 'Evelyn De Morgan', 'Evelyn_De_Morgan_-_The_Love_Potion_(1903)_-_Google_Cultural_Institute.jpg', '60% 20%'],
  ['tuvstarr', 'Tuvstarr', '1913', 'John Bauer', '%C3%84nnu_sitter_Tuvstarr_kvar_och_ser_ner_i_vattnet.jpg', '50% 85%'],
  ['george-moreau', 'Saint George and the Dragon', '1890', 'Gustave Moreau', 'Stgeorge-dragon.jpg', '50% 34%'],
  ['vivien', 'Merlin and Vivien', '1867', 'Gustave Doré', 'Idylls_of_the_King_10.jpg', '45% 78%'],
  ['tristan', 'Tristan and Isolde', '1916', 'J. W. Waterhouse', 'John_william_waterhouse_tristan_and_isolde_with_the_potion.jpg', '55% 22%'],
  ['vasilisa', 'Vasilisa in the Forest', '1899', 'Ivan Bilibin', 'Russian_Wonder_Tales_081.jpg', '55% 34%'],
  ['heroes', 'The Three Heroes', '1898', 'Viktor Vasnetsov', 'Die_drei_Bogatyr.jpg', '50% 6%'],
  ['griffin', 'The Griffin', '1485', 'Martin Schongauer', 'Martin_Schongauer,_The_Griffin,_c._1480-1490,_NGA_39913.jpg', '70% 4%'],
  ['destiny', 'Destiny', '1900', 'J. W. Waterhouse', 'John_william_waterhouse_destiny.jpg', '70% 18%'],
  ['wyeth-214', 'The Boy\'s King Arthur', '1922', 'N. C. Wyeth', 'Boys_King_Arthur_-_N._C._Wyeth_-_p214.jpg', '45% 62%'],
  ['fafner', 'The Dwarfs and the Dragon Fafner', '1911', 'Arthur Rackham', 'Siegfried_and_the_Twilight_of_the_Gods_p_062.jpg', '50% 80%'],
  ['sidhe', 'The Riders of the Sidhe', '1911', 'John Duncan', 'Riders_of_th_Sidhe_(big).jpg', '45% 25%'],
  ['melencolia', 'Melencolia I', '1514', 'Albrecht Dürer', 'Albrecht_D%C3%BCrer_-_Melencolia_I_-_Google_Art_Project_(_AGDdr3EHmNGyA).jpg', '60% 45%'],
  ['belle-dicksee', 'La Belle Dame sans Merci', '1901', 'Frank Dicksee', 'Dicksee_Frank,_La_Belle_Dame_Sans_Merci.jpg', '60% 30%'],
  ['flying-carpet', 'The Flying Carpet', '1880', 'Viktor Vasnetsov', 'Vasnetsov_samolet.jpg', '38% 40%'],
  ['unicorn', 'The Unicorn in Captivity', '1500', 'Unknown weavers', 'The_Unicorn_in_Captivity_(from_the_Unicorn_Tapestries)_MET_DP118991.jpg', '50% 55%'],
  ['medea', 'Medea', '1889', 'Evelyn De Morgan', 'De_Morgan_Medea.jpg', '50% 30%'],
  ['forest-troll', 'Forest Troll', '1906', 'Theodor Kittelsen', 'Theodor_Kittelsen_-_Forest_Troll_-_NG.K%26H.B.03222_-_National_Museum_of_Art,_Architecture_and_Design.jpg', '50% 55%'],
  ['george-bj', 'Saint George Kills the Dragon', '1866', 'Edward Burne-Jones', 'Edward_Burne-Jones_-_The_fight-_St_George_kills_the_dragon_VI_-_Google_Art_Project.jpg', '45% 20%'],
  ['miranda', 'Miranda', '1916', 'J. W. Waterhouse', 'Waterhouse_miranda_the_tempest.jpg', '60% 20%'],
  ['anthony', 'Saint Anthony and the Demons', '1475', 'Martin Schongauer', 'Martin_Schongauer,_Der_Heilige_Antonius,_von_D%C3%A4monen_gepeinigt,_ca._1470.png', '50% 40%'],
  ['wyeth-82', 'The Boy\'s King Arthur', '1922', 'N. C. Wyeth', 'Boys_King_Arthur_-_N._C._Wyeth_-_p82.jpg', '55% 35%'],
  ['ivan-dragon', 'Ivan Fights the Dragon', '1918', 'Viktor Vasnetsov', '%D0%91%D0%BE%D0%B9_%D0%98%D0%B2%D0%B0%D0%BD%D0%B0_%D0%A6%D0%B0%D1%80%D0%B5%D0%B2%D0%B8%D1%87%D0%B0_%D1%81%D0%BE_%D0%97%D0%BC%D0%B5%D0%B5%D0%BC.jpg', '45% 40%'],
  ['ruebezahl', 'Rübezahl', '1851', 'Moritz von Schwind', 'Moritz_von_Schwind_-_R%C3%BCbezahl_-_279_-_%C3%96sterreichische_Galerie_Belvedere.jpg', '50% 26%'],
  ['george-martorell', 'Saint George Kills the Dragon', '1435', 'Bernat Martorell', 'Bernat_Martorell_-_Saint_George_Killing_the_Dragon_-_Google_Art_Project.jpg', '50% 42%'],
  ['jason', 'Jason and Medea', '1907', 'J. W. Waterhouse', 'Jason_and_Medea_-_John_William_Waterhouse.jpg', '30% 16%'],
  ['wyeth-306', 'The Boy\'s King Arthur', '1922', 'N. C. Wyeth', 'Boys_King_Arthur_-_N._C._Wyeth_-_p306.jpg', '55% 88%'],
]);

const nautilusPrints = art(print, [
  ['nemo-25', 'A window on the deep', '1871', 'A. de Neuville and É. Riou', verne(29)],
  ['nemo-66', 'Fishes at the window', '1871', 'A. de Neuville and É. Riou', verne(70)],
  ['nemo-98', 'The giant squid at the window', '1871', 'A. de Neuville and É. Riou', verne(102)],
  ['nemo-26', 'Fishes of the deep', '1871', 'A. de Neuville and É. Riou', verne(30)],
  ['nemo-97', 'The giant squid and the Alecton', '1871', 'A. de Neuville and É. Riou', verne(101)],
  ['nemo-20', 'The engine room', '1871', 'A. de Neuville and É. Riou', verne(24)],
  ['nemo-30', 'A walk on the sea floor', '1871', 'A. de Neuville and É. Riou', verne(34)],
  ['nemo-34', 'The light of the Nautilus', '1871', 'A. de Neuville and É. Riou', verne(38)],
  ['nemo-65', 'Captain Nemo\'s treasure', '1871', 'A. de Neuville and É. Riou', verne(69)],
  ['nemo-31', 'The giant sea spider', '1871', 'A. de Neuville and É. Riou', verne(35)],
  ['nemo-67', 'The sea floor', '1871', 'A. de Neuville and É. Riou', verne(71)],
  ['nemo-17', 'The library', '1871', 'A. de Neuville and É. Riou', verne(21)],
  ['nemo-75', 'Atlantis', '1871', 'A. de Neuville and É. Riou', verne(79)],
  ['nemo-84', 'A whale', '1871', 'A. de Neuville and É. Riou', verne(88)],
  ['nemo-18', 'The great salon', '1871', 'A. de Neuville and É. Riou', verne(22)],
  ['nemo-56', 'The giant clam', '1871', 'A. de Neuville and É. Riou', verne(60)],
  ['nemo-99', 'The arm on the stairs', '1871', 'A. de Neuville and É. Riou', verne(103)],
  ['nemo-69', 'Ruins under the sea', '1871', 'A. de Neuville and É. Riou', verne(73)],
  ['nemo-33', 'On the sand', '1871', 'A. de Neuville and É. Riou', verne(37)],
  ['nemo-100', 'The fight with the giant squids', '1871', 'A. de Neuville and É. Riou', verne(104)],
  ['nemo-16', 'The dining room', '1871', 'A. de Neuville and É. Riou', verne(20)],
]);

export const PRINTS: Record<string, Art[]> = { dungeon: dungeonPrints, nautilus: nautilusPrints };
