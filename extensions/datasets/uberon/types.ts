/** UBERON class metadata entry parsed from `/data/uberon/keys.json`. */
export interface UberonKeyEntry {
  en: string;
  la?: string;
  synonyms?: string[];
  def?: string;
  isA?: string[];
  subsets?: string[];
  fma?: string[];
  mesh?: string[];
  neuronames?: string[];
  hba?: string[];
  dhba?: string[];
  wiki?: string[];
}

/** Root JSON envelope for `/data/uberon/keys.json`. */
export interface UberonKeysPayload {
  about: string;
  source: string;
  licence: string;
  version: string;
  keys: Record<string, UberonKeyEntry>;
}

/** One canonical 1-hop assertion from `/data/uberon/statements.tsv`. */
export interface UberonStatement {
  subject: string;
  predicate: string;
  object: string;
  sourcePredicate: string;
  knowledgeLevel: string;
  source: string;
}

/** Tree arrangements derived from UBERON statements. */
export type UberonArrangementId = 'parts' | 'development';

export interface UberonResolvedEntity {
  uberonId: string;
  side: 'left' | 'right' | null;
  viaBase: boolean;
}
