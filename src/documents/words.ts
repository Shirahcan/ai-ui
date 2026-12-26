import { createContext, useContext } from 'react';

/** The languages the viewer itself speaks. What it SHOWS may be in any language. */
export type DocumentLocale = 'en' | 'fr';

const en = {
  // Looking at a file
  zoom: 'Zoom',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fitWidth: 'Fit the width',
  pages: (n: number) => (n === 1 ? '1 page' : `${n} pages`),
  pageOf: (name: string, page: number, of: number) => `${name}, page ${page} of ${of}`,
  download: 'Download',
  openingDocument: 'Opening the document',
  adobe: 'This is a fillable government form. Only Adobe Reader shows what is filled in, so download it and open it there.',
  password: 'This file is locked with a password. Download it and open it with the password.',
  damaged: 'This file could not be opened here; it may be damaged. You can still download it.',
  cannotShow: 'This kind of file cannot be shown here. Download it to open it.',
  // Its language
  couldNotOpen: 'This document could not be opened. Close this and try again.',
  notChecked: 'Nobody has looked at which language this document is in yet. It takes a few seconds.',
  check: 'Check the language',
  checking: 'Checking which language this document is in...',
  isIn: 'This document is in ',
  corrected: ' (corrected)',
  notTold: 'The language of this document could not be told. Which one is it in?',
  notRight: 'Not right?',
  itsLanguage: 'The language this document is in',
  chooseLanguage: 'Choose its language',
  saveLanguage: 'Save language',
  cancel: 'Cancel',
  // The translation
  view: 'View in',
  viewIn: (language: string) => `View in ${language}`,
  anotherLanguage: 'Another language',
  updating: 'Updating the pages with your change.',
  writing: (language: string) => `Writing it in ${language}. This usually takes under a minute, and carries on if you close this.`,
  didNotFinish: (why: string | null) => `The translation did not finish: ${why ?? 'it stopped before the end.'}`,
  tryAgain: 'Try again',
  working: (from: string) => `Working translation${from ? ` from ${from}` : ''}.`,
  notCertified: 'It is not a certified translation.',
  hardToRead: 'Parts of this document were hard to read. Check names, dates and numbers against the original.',
  unplaced: (n: number) => `${n === 1 ? '1 earlier correction no longer matches' : `${n} earlier corrections no longer match`} this document and could not be used.`,
  whichVersion: 'Which version to show',
  version: (language: string) => language,
  original: (language: string) => `Original${language ? ` (${language})` : ''}`,
  loadingPages: 'Loading the pages',
  nameIn: (name: string, language: string) => `${name} in ${language}`,
  // Setting it right
  mistakes: 'Mistakes in the translation',
  somethingWrong: (language: string) => `Something wrong in the ${language}?`,
  correctPassage: 'Correct a passage',
  reportProblem: 'Report a problem',
  passagesFailed: 'The passages could not be opened. Close this and try again.',
  openingPassages: 'Opening the passages...',
  changedForAll: 'What you change here is changed for everyone who opens this translation.',
  findPassage: 'Find a passage',
  noPassage: 'No passage has those words.',
  passages: 'Passages',
  isCorrected: 'Corrected',
  correct: 'Correct',
  correctThis: (words: string) => `Correct: ${words}`,
  undo: 'Undo',
  undoThis: (words: string) => `Undo the correction: ${words}`,
  shouldSay: 'It should say',
  saveCorrection: 'Save correction',
  reportSent: 'Your report was sent to the team.',
  whatIsWrong: 'What is wrong?',
  sendReport: 'Send report',
  // What was read out of it
  openingFacts: 'Opening what was read from this document',
  factsFailed: 'What was read from this document could not be opened.',
  nothingRead: 'Nothing has been read from this document.',
  notFound: 'Not found in the document',
  hasNone: 'The document has none',
  hasNoneButton: 'The document has none',
  onPage: (page: number) => `Page ${page}`,
  checkThis: 'Check this',
  isChecked: 'Checked',
  setByPerson: 'Set by a person',
  wasReadAs: (value: string) => `It was read as: ${value}`,
  couldAlsoBe: (value: string) => `As it is written, it could also be ${value}.`,
  pageSays: (value: string) => `The printed part of the page seems to say ${value}.`,
  isRight: 'It is right',
  isRightOf: (label: string) => `It is right: ${label}`,
  useInstead: (value: string) => `It is ${value}`,
  change: 'Change',
  addIt: 'Add it',
  changeOf: (label: string, add: boolean) => `${add ? 'Add' : 'Change'}: ${label}`,
  saveFact: 'Save',
  yes: 'Yes',
  no: 'No',
  factNames: {
    document_kind: 'Kind of document', surname: 'Surname', given_names: 'Given names', date_of_birth: 'Date of birth',
    nationality: 'Nationality', document_number: 'Document number', issue_date: 'Issued', expiry_date: 'Expires',
    issuing_authority: 'Issued by', language: 'Language',
  } as Record<string, string>,
};

export type DocumentWords = typeof en;

const fr: DocumentWords = {
  zoom: 'Zoom',
  zoomIn: 'Agrandir',
  zoomOut: 'Réduire',
  fitWidth: 'Ajuster à la largeur',
  pages: (n) => (n === 1 ? '1 page' : `${n} pages`),
  pageOf: (name, page, of) => `${name}, page ${page} sur ${of}`,
  download: 'Télécharger',
  openingDocument: 'Ouverture du document',
  adobe: 'Ceci est un formulaire gouvernemental à remplir. Seul Adobe Reader affiche ce qui y est inscrit : téléchargez-le pour l’ouvrir avec ce logiciel.',
  password: 'Ce fichier est protégé par un mot de passe. Téléchargez-le et ouvrez-le avec le mot de passe.',
  damaged: 'Ce fichier n’a pas pu s’ouvrir ici; il est peut-être endommagé. Vous pouvez tout de même le télécharger.',
  cannotShow: 'Ce type de fichier ne peut pas s’afficher ici. Téléchargez-le pour l’ouvrir.',
  couldNotOpen: 'Ce document n’a pas pu s’ouvrir. Fermez cette fenêtre et réessayez.',
  notChecked: 'Personne n’a encore vérifié dans quelle langue est ce document. Cela prend quelques secondes.',
  check: 'Vérifier la langue',
  checking: 'Vérification de la langue de ce document...',
  isIn: 'Langue de ce document : ',
  corrected: ' (corrigée)',
  notTold: 'La langue de ce document n’a pas pu être déterminée. Quelle est-elle?',
  notRight: 'Ce n’est pas la bonne?',
  itsLanguage: 'La langue de ce document',
  chooseLanguage: 'Choisir sa langue',
  saveLanguage: 'Enregistrer la langue',
  cancel: 'Annuler',
  view: 'Afficher en',
  viewIn: (language) => `Afficher en ${language}`,
  anotherLanguage: 'Une autre langue',
  updating: 'Mise à jour des pages avec votre correction.',
  writing: (language) => `Traduction en ${language} en cours. Cela prend généralement moins d’une minute et se poursuit si vous fermez cette fenêtre.`,
  didNotFinish: (why) => `La traduction ne s’est pas terminée : ${why ?? 'elle s’est arrêtée avant la fin.'}`,
  tryAgain: 'Réessayer',
  working: (from) => `Traduction de travail${from ? ` (langue d’origine : ${from})` : ''}.`,
  notCertified: 'Ce n’est pas une traduction certifiée.',
  hardToRead: 'Certaines parties de ce document étaient difficiles à lire. Vérifiez les noms, les dates et les chiffres sur l’original.',
  unplaced: (n) => (n === 1
    ? 'Une correction précédente ne correspond plus à ce document et n’a pas pu servir.'
    : `${n} corrections précédentes ne correspondent plus à ce document et n’ont pas pu servir.`),
  whichVersion: 'Quelle version afficher',
  version: (language) => capital(language),
  original: (language) => `Original${language ? ` (${language})` : ''}`,
  loadingPages: 'Chargement des pages',
  nameIn: (name, language) => `${name} en ${language}`,
  mistakes: 'Erreurs dans la traduction',
  somethingWrong: (language) => `Une erreur dans la version en ${language}?`,
  correctPassage: 'Corriger un passage',
  reportProblem: 'Signaler un problème',
  passagesFailed: 'Les passages n’ont pas pu s’ouvrir. Fermez cette section et réessayez.',
  openingPassages: 'Ouverture des passages...',
  changedForAll: 'Ce que vous changez ici est changé pour toutes les personnes qui ouvrent cette traduction.',
  findPassage: 'Trouver un passage',
  noPassage: 'Aucun passage ne contient ces mots.',
  passages: 'Passages',
  isCorrected: 'Corrigé',
  correct: 'Corriger',
  correctThis: (words) => `Corriger : ${words}`,
  undo: 'Annuler la correction',
  undoThis: (words) => `Annuler la correction : ${words}`,
  shouldSay: 'Le bon texte',
  saveCorrection: 'Enregistrer la correction',
  reportSent: 'Votre signalement a été envoyé à l’équipe.',
  whatIsWrong: 'Quel est le problème?',
  sendReport: 'Envoyer le signalement',
  openingFacts: 'Ouverture de ce qui a été lu dans ce document',
  factsFailed: 'Ce qui a été lu dans ce document n’a pas pu s’ouvrir.',
  nothingRead: 'Rien n’a été lu dans ce document.',
  notFound: 'Introuvable dans le document',
  hasNone: 'Le document n’en contient pas',
  hasNoneButton: 'Le document n’en contient pas',
  onPage: (page) => `Page ${page}`,
  checkThis: 'À vérifier',
  isChecked: 'Vérifié',
  setByPerson: 'Indiqué par une personne',
  wasReadAs: (value) => `Lu dans le document : ${value}`,
  couldAlsoBe: (value) => `Tel que c’est écrit, ce pourrait aussi être ${value}.`,
  pageSays: (value) => `La partie imprimée de la page semble indiquer ${value}.`,
  isRight: 'C’est exact',
  isRightOf: (label) => `C’est exact : ${label}`,
  useInstead: (value) => `C’est ${value}`,
  change: 'Modifier',
  addIt: 'Ajouter',
  changeOf: (label, add) => `${add ? 'Ajouter' : 'Modifier'} : ${label}`,
  saveFact: 'Enregistrer',
  yes: 'Oui',
  no: 'Non',
  factNames: {
    document_kind: 'Type de document', surname: 'Nom de famille', given_names: 'Prénoms', date_of_birth: 'Date de naissance',
    nationality: 'Nationalité', document_number: 'Numéro du document', issue_date: 'Délivré le', expiry_date: 'Expire le',
    issuing_authority: 'Délivré par', language: 'Langue',
  },
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const WORDS: Record<DocumentLocale, DocumentWords> = { en, fr };

export const DocumentLocaleContext = createContext<DocumentLocale>('en');

/** The viewer's words, and a language's name, in the reader's own language. */
export function useDocumentWords(): { words: DocumentWords; languageName: (code: string, english: string) => string } {
  const locale = useContext(DocumentLocaleContext);
  return { words: WORDS[locale], languageName: (code, english) => (locale === 'en' ? english : nameIn(locale, code, english)) };
}

function nameIn(locale: DocumentLocale, code: string, english: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(code);
    return name && name !== code ? name : english;
  } catch {
    return english;
  }
}
