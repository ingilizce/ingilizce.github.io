import folkJson from '../content/forest-folk.json';
import keywordsJson from '../content/keywords.json';
import roadmapJson from '../content/roadmap.json';
import type { Folk, Keyword, Roadmap, Situation } from './schema';

const files = import.meta.glob<Situation>('../content/situations/*.json', { eager: true, import: 'default' });

export const roadmap: Roadmap = roadmapJson;
export const folk = folkJson as Folk;
export const keywords = keywordsJson as unknown as Keyword[];

const keywordsById = new Map(keywords.map((one) => [one.id, one]));
export const findKeyword = (id: string): Keyword => keywordsById.get(id)!;

const situations = new Map(Object.values(files).map((s) => [s.id, s]));

export const findSituation = (id: string): Situation | null => situations.get(id) ?? null;
