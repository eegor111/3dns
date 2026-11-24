/**
 * OpenStax extension bundle — CC-BY-NC-SA-4.0
 * Adapts openstax/osbooks-anatomy-physiology (public/data/text/openstax/).
 */

export interface OpenStaxTocSection {
  id: string;
  number: string;
  kind: 'preface' | 'intro' | 'section' | string;
  title: string;
  file: string;
  uuid?: string;
}

export interface OpenStaxTocChapter {
  number: number;
  title: string;
  sections: OpenStaxTocSection[];
}

export interface OpenStaxTocUnit {
  number: number;
  title: string;
  chapters: OpenStaxTocChapter[];
}

export interface OpenStaxToc {
  about?: string;
  title: string;
  repo: string;
  repoUrl: string;
  bookUrl: string;
  commit: string;
  commitDate?: string;
  collectionUuid?: string;
  retrieved?: string;
  licence: string;
  licenceName: string;
  licenceUrl: string;
  licenceFile?: string;
  attribution: string;
  preface: OpenStaxTocSection[];
  units: OpenStaxTocUnit[];
}

export interface OpenStaxHeadingBlock {
  type: 'heading';
  level: number;
  text: string;
  sectionClass?: string;
}

export interface OpenStaxParagraphBlock {
  type: 'paragraph';
  text: string;
  sectionClass?: string;
}

export interface OpenStaxFigureBlock {
  type: 'figure';
  id?: string;
  label?: string;
  title?: string;
  caption?: string;
  alt?: string;
}

export interface OpenStaxListBlock {
  type: 'list';
  listType: string;
  title?: string;
  items: string[];
  sectionClass?: string;
}

export interface OpenStaxTableBlock {
  type: 'table';
  id?: string;
  label?: string;
  rows: string[][];
  headerRowCount?: number;
  caption?: string;
  sectionClass?: string;
}

export interface OpenStaxEquationBlock {
  type: 'equation';
  text: string;
  sectionClass?: string;
}

export interface OpenStaxNoteBlock {
  type: 'note';
  title?: string;
  noteClass?: string;
  blocks: OpenStaxBlock[];
  sectionClass?: string;
}

export interface OpenStaxExerciseBlock {
  type: 'exercise';
  id?: string;
  problem: OpenStaxBlock[];
  solution?: OpenStaxBlock[];
  sectionClass?: string;
}

export type OpenStaxBlock =
  | OpenStaxHeadingBlock
  | OpenStaxParagraphBlock
  | OpenStaxFigureBlock
  | OpenStaxListBlock
  | OpenStaxTableBlock
  | OpenStaxEquationBlock
  | OpenStaxNoteBlock
  | OpenStaxExerciseBlock;

export interface OpenStaxGlossaryEntry {
  term: string;
  meaning: string;
}

export interface OpenStaxSection {
  id: string;
  number: string;
  kind: 'preface' | 'intro' | 'section' | string;
  title: string;
  unit: { number: number; title: string } | null;
  chapter: { number: number; title: string } | null;
  source: {
    repo: string;
    repoUrl: string;
    bookUrl: string;
    file: string;
    commit: string;
    commitDate?: string;
    uuid?: string;
    retrieved?: string;
  };
  licence: string;
  licenceName: string;
  licenceUrl: string;
  attribution: string;
  objectives: OpenStaxBlock[];
  blocks: OpenStaxBlock[];
  glossary: OpenStaxGlossaryEntry[];
}

export interface OpenStaxMentionPosition {
  path: string;
  start: number;
  end: number;
  blockIndex?: number;
}

export interface OpenStaxMention {
  term: string;
  surface: string;
  position: OpenStaxMentionPosition;
  key?: string;
  substance?: string;
  topic?: string;
  how: string;
}

export interface OpenStaxPassBProvenance {
  model: string;
  runDate: string;
  agreed?: number;
  passAOnly?: number;
  passBOnly?: number;
  flagsFile?: string;
}

export interface OpenStaxLinksFile {
  about?: string;
  title?: string;
  repo?: string;
  repoUrl?: string;
  bookUrl?: string;
  commit?: string;
  commitDate?: string;
  collectionUuid?: string;
  retrieved?: string;
  generated?: string;
  pass?: string;
  passB?: OpenStaxPassBProvenance;
  licence: string;
  licenceName: string;
  licenceUrl: string;
  licenceFile?: string;
  attribution: string;
  stats?: Record<string, number>;
  sections: Record<string, OpenStaxMention[]>;
}

export interface OpenStaxSectionMatch {
  sectionId: string;
  score: number;
  mentionCount: number;
  bestMention: OpenStaxMention;
  mentions: OpenStaxMention[];
}

export interface OpenStaxSnippet {
  text: string;
  highlightStart: number;
  highlightEnd: number;
  ref: string;
  contextLabel?: string;
  mention: OpenStaxMention;
}

export interface OpenStaxIndexMeaning {
  section: string;
  text: string;
}

export interface OpenStaxIndexEntry {
  term: string;
  sections: string[];
  meanings?: OpenStaxIndexMeaning[];
}

export interface OpenStaxIndexFile {
  about?: string;
  title?: string;
  repo?: string;
  repoUrl?: string;
  bookUrl?: string;
  commit?: string;
  commitDate?: string;
  collectionUuid?: string;
  retrieved?: string;
  licence: string;
  licenceName: string;
  licenceUrl: string;
  licenceFile?: string;
  attribution: string;
  terms: Record<string, OpenStaxIndexEntry>;
}

export interface OpenStaxTocSectionEntry {
  section: OpenStaxTocSection;
  unitNumber?: number;
  unitTitle?: string;
  chapterNumber?: number;
  chapterTitle?: string;
  orderIndex: number;
}

export interface OpenStaxSectionSearchHit {
  section: OpenStaxTocSection;
  breadcrumb?: string;
  score: number;
}

export interface OpenStaxTermSearchHit {
  entry: OpenStaxIndexEntry;
  sections: OpenStaxTocSection[];
  sectionIds: string[];
  preview?: string;
  score: number;
}

export interface OpenStaxIndexTargetHit {
  id: string;
  kind: 'key' | 'substance' | 'topic';
  matches: OpenStaxSectionMatch[];
  score: number;
}

export interface OpenStaxSearchResults {
  sections: OpenStaxSectionSearchHit[];
  terms: OpenStaxTermSearchHit[];
  targets: OpenStaxIndexTargetHit[];
}
