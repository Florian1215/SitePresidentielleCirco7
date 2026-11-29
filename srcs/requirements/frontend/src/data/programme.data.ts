/**
 * Programme : L'Avenir en commun, le livre-programme de Jean-Luc Mélenchon pour 2027
 * (https://melenchon2027.fr/programme/livre/), en six parties.
 *
 * Ce fichier ne contient que la structure (couleurs, pictos, ancres), le titre et l'introduction de chaque partie,
 * et les trois urgences de l'accueil. Les chapitres et toutes les mesures sont dans data/livre.json, chargé seulement
 * par la page Programme (texte du site national, en français), généré par scripts/build_livre.py.
 */

import { CategoryIcon } from './category-icons';

/** Couleurs des parties, reprises du livre-programme sur melenchon2027.fr. */
export type CategoryColor = 'vert' | 'jaune' | 'rouge' | 'orange' | 'violet' | 'bleu';

export interface Category {
  /** Ancre de la partie sur la page Programme (#ecologie…). */
  slug: string;
  color: CategoryColor;
  icon: CategoryIcon;
  title: string;
  intro: string;
  /** Nombre de mesures de la partie (mesures clés comprises). */
  count: number;
}

/** Section d'un chapitre du livre : un texte, une mesure clé, puis les autres mesures. */
export interface LivreSection {
  title: string;
  intro: string;
  key: string;
  mesures: string[];
}

export interface LivreChapter {
  title: string;
  sections: LivreSection[];
}

export interface LivrePart {
  slug: string;
  chapters: LivreChapter[];
}

/** Les trois urgences de l'accueil, chacune reliée à une partie, avec trois mesures du livre (parfois résumées). */
export const URGENCES = [
  {
    slug: 'securite-sociale',
    title: "L'urgence sociale",
    text: 'Réparer ce qui a été cassé et créer de nouveaux droits.',
    mesures: [
      'Abroger la retraite à 64 ans et revenir à la retraite à 60 ans à taux plein',
      'Instaurer le « 100 % Sécu » : les soins prescrits remboursés à 100 %',
      'Créer une garantie d’autonomie : aucun revenu sous le seuil de pauvreté (1 337 €)',
    ],
  },
  {
    slug: '6e-republique',
    title: "L'urgence démocratique",
    text: 'En finir avec la monarchie présidentielle et rendre le pouvoir au peuple.',
    mesures: [
      'Convoquer une Constituante pour passer à la 6e République',
      'Instaurer le référendum d’initiative citoyenne (RIC)',
      'Démanteler les empires médiatiques des milliardaires',
    ],
  },
  {
    slug: 'ecologie',
    title: "L'urgence environnementale",
    text: 'Planifier la bifurcation écologique et sociale.',
    mesures: [
      'Inscrire la « règle verte » dans la Constitution',
      'Passer à 100 % d’énergies renouvelables',
      'Refaire l’isolation d’au moins 700 000 logements par an',
    ],
  },
];

export const CATEGORIES: Category[] = [
  {
    slug: 'ecologie',
    color: 'vert',
    icon: 'leaf',
    title: 'Pour une bifurcation écologique et sociale',
    count: 149,
    intro:
      'La première tâche de la Nouvelle France est de se confronter à la plus grande crise existentielle à laquelle l’humanité ait jamais fait face : la catastrophe écologique, et avec elle son cortège de canicules, tempêtes, sécheresses, inondations et pollutions. Rien de tout cela ne tombe du ciel. Le capitalisme nous précipite droit dans le mur en détruisant les écosystèmes, en déréglant les cycles écologiques qui régissent les conditions nécessaires à la vie sur terre, en instaurant le règne du chacun pour soi et en organisant notre impréparation au changement climatique. Mais l’avenir peut aussi être autre chose qu’une suite de catastrophes angoissantes. L’horizon peut s’ouvrir sur une société d’harmonie entre les êtres humains et avec la nature, dans laquelle les cycles naturels et les cycles de la vie humaine seraient enfin en phase. À une condition : celle de rompre avec ce système en planifiant la bifurcation écologique et sociale.',
  },
  {
    slug: 'economie',
    color: 'jaune',
    icon: 'credit-card',
    title: 'Une économie au service des besoins',
    count: 95,
    intro:
      'Dans la société du tout-marché, une caste d’actionnaires se gave, pendant que le peuple se serre la ceinture. Les dividendes explosent, les factures des Français aussi. Il est temps de briser cette logique en mettant au pas la finance et en organisant la production pour qu’elle réponde aux besoins essentiels du plus grand nombre : se nourrir, se chauffer, se loger, se vêtir et se divertir. Le quotidien ne doit plus être marqué par le renoncement à des repas, à des sorties au cinéma ou à des vacances. L’heure est venue d’un nouveau collectivisme, d’une révolution fiscale et d’un pacte productif ambitieux.',
  },
  {
    slug: 'securite-sociale',
    color: 'rouge',
    icon: 'heart',
    title: 'Mettre en sécurité sociale',
    count: 191,
    intro:
      'Dans notre pays, un parent sur trois se prive de manger pour nourrir ses enfants, sept personnes sur dix ont déjà renoncé à se soigner, et plus de 2 000 enfants dorment dans la rue chaque nuit. Les plus exposés à cette violence sociale sont les femmes, les enfants, les jeunes, les familles monoparentales, les personnes âgées, en situation de handicap ou LGBTI. Ce bilan, c’est celui du logiciel libéral : à force de coupes budgétaires, il détruit les infrastructures de notre système social et in fine nos droits. Il y a donc urgence à mettre en sécurité sociale la Nouvelle France. Ce qui veut dire réparer ce qui a été cassé, mais aussi étendre et créer de nouveaux droits sociaux et économiques. La Sécurité sociale, bâtie en 1945, n’est pas un acquis à démanteler, mais un principe d’organisation de la société à élargir pour généraliser une vie meilleure.',
  },
  {
    slug: 'futur',
    color: 'orange',
    icon: 'globe',
    title: 'Le goût du futur : aux nouvelles frontières de l’humanité',
    count: 266,
    intro:
      'Le futur vers lequel nous avançons est incertain. Les événements climatiques qui s’annoncent sont en partie imprévisibles, tant parfois ils dépassent les prévisions des scientifiques. Nous refusons d’y voir un motif de fatalisme ou de résignation à un avenir sombre, où le progrès serait synonyme d’une illusion du siècle dernier. Au contraire, ces événements sont l’occasion de protéger nos biens communs, tout en nous portant aux nouvelles frontières de l’humanité : la mer, le numérique, l’espace et la santé. Dans ces quatre domaines, la France ne manque pas d’atouts. Nous pouvons proposer à l’humanité tout entière plus de connaissances, plus de science, plus de prouesses de l’esprit humain, débarrassé de l’obsession mortifère pour le profit. Nous y arriverons en élevant le niveau d’instruction de toutes et tous et en humanisant par la culture et le sport. Voilà le progrès auquel nous aspirons.',
  },
  {
    slug: '6e-republique',
    color: 'violet',
    icon: 'landmark',
    title: 'Fonder la 6e République',
    count: 154,
    intro:
      'La Nouvelle France est déjà là. Avec elle doit s’ouvrir une nouvelle saison institutionnelle. Moins de 1 % des Français qui ont voté en 1958 pour adopter notre Constitution sont encore vivants. La Ve République portait les défis d’une époque qui n’est plus : décolonisation, exode rural, industrialisation. Tant de choses ont changé depuis. Il y a soixante-dix ans, une femme ne pouvait ni ouvrir un compte bancaire, ni travailler sans l’autorisation de son mari. Le passage dans la jeunesse n’a plus rien à voir avec ce qu’il était alors. L’immigration est un héritage partagé par un tiers des Français. La classe travailleuse s’est profondément métamorphosée. Ce peuple est plus éduqué, plus informé et plus connecté que jamais. Il faut répondre à ses nouveaux besoins et ses nouvelles aspirations. Cela doit passer par la refonte de nos institutions et l’adoption d’une nouvelle Constitution. Celle de la Ve République a dégénéré en monarchie présidentielle ; celle de la 6e devra mettre en son cœur la souveraineté populaire permanente. Celle de la Ve a produit un millefeuille territorial technocratique ; celle de la 6e réorganisera les collectivités pour qu’elles puissent œuvrer à la planification écologique. Celle de la Ve a fait ruisseler l’autoritarisme à tous les niveaux ; celle de la 6e rétablira la liberté.',
  },
  {
    slug: 'monde',
    color: 'bleu',
    icon: 'shield',
    title: 'Un monde ordonné',
    count: 88,
    intro:
      'Nous n’avons jamais été aussi proches d’une guerre généralisée. Avec elle, le droit international et les institutions au service de la paix sont remis en question par des criminels de guerre qui ne répondent qu’à la loi du plus fort. Ce nouvel ordre mondial, que certains aimeraient voir triompher, menace le peuple humain tout entier. Nous le refusons catégoriquement. La France doit être à l’initiative d’un « Front du refus » pour l’empêcher et revenir à un monde ordonné. Il y a urgence à rendre à la France son indépendance afin qu’elle puisse se mettre au service de la paix et refuser la nouvelle compétition suprémaciste qui se profile. Redonner à notre pays une position non alignée, c’est refuser de fermer les yeux quand l’horreur s’abat sur les peuples bombardés. C’est refuser de se soumettre aux logiques bellicistes de puissances qui voient dans la guerre un moyen de s’approprier des ressources qui ne leur appartiennent pas. C’est défendre la paix et de nouvelles coopérations internationales au service de l’intérêt général humain.',
  },
];
