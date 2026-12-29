import folkJson from '../content/forest-folk.json';
import roadmapJson from '../content/roadmap.json';
import type { Folk, Roadmap, Situation } from './schema';

const files = import.meta.glob<Situation>('../content/situations/*.json', { eager: true, import: 'default' });

export const roadmap: Roadmap = roadmapJson;
export const folk = folkJson as Folk;

const situations = new Map(Object.values(files).map((s) => [s.id, s]));

export const findSituation = (id: string): Situation | null => situations.get(id) ?? null;
