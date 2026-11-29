import type { ProgrammeText } from '../lib/programme';

/**
 * The programme in English — same order as data/programme.data.ts (urgences, then parts).
 * Only the part titles and the three emergencies are translated: the chapters and measures of
 * L'Avenir en commun are published in French only. The French version prevails.
 */
export const PROGRAMME_EN: ProgrammeText = {
  urgences: [
    {
      title: 'The social emergency',
      text: 'Repair what has been broken and create new rights.',
      mesures: [
        'Repeal retirement at 64 and restore retirement at 60 on a full pension',
        'Introduce “100% Social Security”: prescribed care reimbursed in full',
        'Create an autonomy guarantee: no income below the poverty line (€1,337)',
      ],
    },
    {
      title: 'The democratic emergency',
      text: 'End the presidential monarchy and give power back to the people.',
      mesures: [
        'Convene a Constituent Assembly to move to the Sixth Republic',
        'Introduce the citizens’ initiative referendum (RIC)',
        'Break up the billionaires’ media empires',
      ],
    },
    {
      title: 'The environmental emergency',
      text: 'Plan the ecological and social transition.',
      mesures: [
        'Enshrine the “green rule” in the Constitution',
        'Switch to 100% renewable energy',
        'Insulate at least 700,000 homes a year',
      ],
    },
  ],
  categories: [
    { title: 'For an ecological and social transition' },
    { title: 'An economy that meets people’s needs' },
    { title: 'Social security for all' },
    { title: 'A taste for the future: at the new frontiers of humanity' },
    { title: 'Founding the Sixth Republic' },
    { title: 'An ordered world' },
  ],
};
