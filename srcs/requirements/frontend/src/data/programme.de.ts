import type { ProgrammeText } from '../lib/programme';

/**
 * Das Programm auf Deutsch — gleiche Reihenfolge wie data/programme.data.ts (Dringlichkeiten, dann Teile).
 * Übersetzt sind nur die Titel der Teile und die drei Dringlichkeiten: Kapitel und Maßnahmen von
 * L'Avenir en commun gibt es nur auf Französisch. Maßgeblich ist die französische Fassung.
 */
export const PROGRAMME_DE: ProgrammeText = {
  urgences: [
    {
      title: 'Die soziale Dringlichkeit',
      text: 'Reparieren, was zerstört wurde, und neue Rechte schaffen.',
      mesures: [
        'Die Rente mit 64 aufheben und zur vollen Rente mit 60 zurückkehren',
        '„100 % Sécu“ einführen: verschriebene Behandlungen zu 100 % erstattet',
        'Eine Autonomiegarantie schaffen: kein Einkommen unter der Armutsgrenze (1 337 €)',
      ],
    },
    {
      title: 'Die demokratische Dringlichkeit',
      text: 'Schluss mit der Präsidialmonarchie – die Macht zurück an das Volk.',
      mesures: [
        'Eine verfassunggebende Versammlung einberufen, um zur 6. Republik überzugehen',
        'Das Bürgerinitiativ-Referendum (RIC) einführen',
        'Die Medienimperien der Milliardäre zerschlagen',
      ],
    },
    {
      title: 'Die ökologische Dringlichkeit',
      text: 'Die ökologische und soziale Wende planen.',
      mesures: [
        'Die „grüne Regel“ in der Verfassung verankern',
        'Auf 100 % erneuerbare Energien umsteigen',
        'Mindestens 700 000 Wohnungen pro Jahr dämmen',
      ],
    },
  ],
  categories: [
    { title: 'Für eine ökologische und soziale Wende' },
    { title: 'Eine Wirtschaft im Dienst der Bedürfnisse' },
    { title: 'Soziale Sicherheit für alle' },
    { title: 'Lust auf Zukunft: an den neuen Grenzen der Menschheit' },
    { title: 'Die 6. Republik gründen' },
    { title: 'Eine geordnete Welt' },
  ],
};
