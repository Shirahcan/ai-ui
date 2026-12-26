import type { DocumentLocale } from '../words';

const en = {
  label: 'Search inside these documents',
  placeholder: 'A name, an address, a number',
  search: 'Search',
  clear: 'Clear',
  searching: 'Searching',
  reading: (left: number, of: number) => `Reading ${left} of ${of} ${of === 1 ? 'document' : 'documents'} for the first time. What is found is added here as they are read, and next time it is instant.`,
  found: (n: number) => (n === 1 ? 'Found in 1 document' : `Found in ${n} documents`),
  partly: 'No page has all of those words. These have some of them.',
  none: (files: number) => (files === 1 ? 'Nothing found in the 1 document here.' : `Nothing found in the ${files} documents here.`),
  noneYet: 'Nothing found yet.',
  noFiles: 'There are no documents to search yet.',
  nothingAsked: 'Type a word, a name or a number to look for.',
  page: (n: number) => `Page ${n}`,
  openAt: (name: string, page: number) => `Open ${name} at page ${page}`,
  open: (name: string) => `Open ${name}`,
  inName: 'In the name of the file',
  picture: 'Read from a scan, so check it on the page',
  more: (n: number) => (n === 1 ? 'And 1 more page' : `And ${n} more pages`),
  notAll: 'Not everything could be searched',
  unreadFile: (name: string) => `${name}: the file is damaged, locked, or not a document.`,
  unreadAll: (name: string) => `${name}: it could not be read. Searching again later tries once more.`,
  unreadPages: (name: string, n: number) => `${name}: ${n === 1 ? '1 page' : `${n} pages`} could not be read.`,
  failed: 'The search did not finish.',
  tryAgain: 'Try again',
};

export type DocumentSearchWords = typeof en;

const fr: DocumentSearchWords = {
  label: 'Chercher dans ces documents',
  placeholder: 'Un nom, une adresse, un numéro',
  search: 'Chercher',
  clear: 'Effacer',
  searching: 'Recherche en cours',
  reading: (left, of) => `Lecture de ${left} document${left === 1 ? '' : 's'} sur ${of} pour la première fois. Les résultats s’ajoutent ici au fil de la lecture; la prochaine fois, ce sera immédiat.`,
  found: (n) => (n === 1 ? 'Trouvé dans 1 document' : `Trouvé dans ${n} documents`),
  partly: 'Aucune page ne contient tous ces mots. Celles-ci en contiennent une partie.',
  none: (files) => (files === 1 ? 'Rien trouvé dans le seul document ici.' : `Rien trouvé dans les ${files} documents ici.`),
  noneYet: 'Rien trouvé pour le moment.',
  noFiles: 'Il n’y a pas encore de documents à parcourir.',
  nothingAsked: 'Tapez un mot, un nom ou un numéro à chercher.',
  page: (n) => `Page ${n}`,
  openAt: (name, page) => `Ouvrir ${name} à la page ${page}`,
  open: (name) => `Ouvrir ${name}`,
  inName: 'Dans le nom du fichier',
  picture: 'Lu sur une page numérisée : vérifiez sur la page',
  more: (n) => (n === 1 ? 'Et 1 autre page' : `Et ${n} autres pages`),
  notAll: 'Tout n’a pas pu être parcouru',
  unreadFile: (name) => `${name} : le fichier est endommagé, verrouillé ou n’est pas un document.`,
  unreadAll: (name) => `${name} : lecture impossible. Une nouvelle recherche plus tard réessaiera.`,
  unreadPages: (name, n) => `${name} : ${n === 1 ? '1 page n’a pas pu être lue' : `${n} pages n’ont pas pu être lues`}.`,
  failed: 'La recherche ne s’est pas terminée.',
  tryAgain: 'Réessayer',
};

export const DOCUMENT_SEARCH_WORDS: Record<DocumentLocale, DocumentSearchWords> = { en, fr };
