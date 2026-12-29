// Who plays in the OPERATOR scene and on the CREW cards: every theme has its own cast (casts/), in the same poses. The
// phosphor screens (AMBER, GREEN) keep the monitor-headed operator and the field crew. Owner: art team.

import type { Agent } from '../../../shared/protocol.ts';
import type { Activity } from '../sceneplan.ts';
import { loft, NETRUNNER, STREET } from './casts/cyber.ts';
import { hall, PARTY, WIZARD } from './casts/dungeon.ts';
import { bridge, OFFICER, WORLDS } from './casts/lcars.ts';
import { DIVER, hull, SHIPMATES } from './casts/nautilus.ts';
import { library, OWL, WOOD } from './casts/parchment.ts';
import { country, FRIENDS, HERO } from './casts/quest.ts';
import type { CrewKind } from './crew.ts';
import { crewKind, nameHash } from './crew.ts';
import type { Anim } from './engine.ts';
import { buildMascot, OPERATOR, type Kit } from './mascot.ts';
import { controlRoom, type Room } from './room.ts';
import { buildTroupe, FIELD_CREW, type Troupe, type TroupeAnim } from './troupe.ts';

export type Cast = { mascot: (a: Activity) => Anim; troupe: TroupeAnim; room: Room };

const CASTS: Record<string, readonly [Kit, Troupe, Room]> = {
  dungeon: [WIZARD, PARTY, hall],
  quest: [HERO, FRIENDS, country],
  cyber: [NETRUNNER, STREET, loft],
  lcars: [OFFICER, WORLDS, bridge],
  parchment: [OWL, WOOD, library],
  nautilus: [DIVER, SHIPMATES, hull],
};
export const CAST_THEMES: readonly string[] = Object.keys(CASTS);

const made = new Map<string, Cast>();

// The cast of a theme, or of the theme on screen. Drawn at the first use.
export function castOf(theme = document.documentElement.dataset.theme ?? ''): Cast {
  const id = theme in CASTS ? theme : '';
  let c = made.get(id);
  if (!c) {
    const [kit, troupe, room] = CASTS[id] ?? [OPERATOR, FIELD_CREW, controlRoom];
    let acts: Record<Activity, Anim> | undefined;
    c = { mascot: (a) => (acts ??= buildMascot(kit))[a], troupe: buildTroupe(troupe), room };
    made.set(id, c);
  }
  return c;
}

// Which figure plays a helper. Most helpers are "general-purpose": those take turns by their id, so three of them at
// work are not three times the same figure.
export function roleOf(a: Pick<Agent, 'id' | 'name'>): [CrewKind, number] {
  const kind = crewKind(a.name);
  if (kind !== 'engineer' && kind !== 'crew') return [kind, 0];
  const n = nameHash(kind === 'crew' ? a.name : a.id) % 4;
  return n === 3 ? ['engineer', 0] : ['crew', n];
}
