import roadmapJson from '../content/roadmap.json';
import type { Roadmap, Situation } from './schema';

const files = import.meta.glob<Situation>('../content/situations/*.json', { eager: true, import: 'default' });

export const roadmap: Roadmap = roadmapJson;

const situations = new Map(Object.values(files).map((s) => [s.id, s]));

export const findSituation = (id: string): Situation | null => situations.get(id) ?? null;
