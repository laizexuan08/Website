import type { TeamTerm } from '../../types';

// Every term file in this folder (e.g. 2025-26.json) is loaded automatically.
// Files are sorted by name, newest first: the newest term is the Current Team,
// and every older term appears on the Past Team page.
const termFiles = import.meta.glob<TeamTerm>('./*.json', { eager: true, import: 'default' });

export const teamTerms: TeamTerm[] = Object.entries(termFiles)
  .sort(([a], [b]) => b.localeCompare(a))
  .map(([, term]) => term);

export const currentTerm: TeamTerm | undefined = teamTerms[0];
export const pastTerms: TeamTerm[] = teamTerms.slice(1);
