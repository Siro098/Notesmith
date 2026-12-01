export type AnnotationTool = 'none' | 'pen' | 'highlighter' | 'text' | 'eraser' | 'crop';

export type SheetTheme = 'light' | 'warm' | 'inverted';

export interface NormalizedPoint {
  x: number; // 0..1 relative to page width
  y: number; // 0..1 relative to page height
}

export interface CropRect {
  x: number; // 0..1 relative to page width
  y: number; // 0..1 relative to page height
  w: number; // 0..1 normalized width
  h: number; // 0..1 normalized height
}

export type SrsRating = 'again' | 'hard' | 'good' | 'easy';

export interface StudyCard {
  id: string;
  scoreId: string;
  pageNumber: number; // 1-based
  label: string; // e.g. "S.1 · Zeile 2", "Trio"
  rect: CropRect;
  stage?: number; // 0 = full notes visible, 1 = 1 bar hidden, 2 = 2 bars hidden, ...
  dueAt: number; // timestamp ms
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  lastReviewedAt?: number;
  createdAt: number;
}

export interface StrokeAnnotation {
  id: string;
  kind: 'pen' | 'highlighter';
  color: string;
  width: number; // normalized to page width (e.g. 0.003 for pen, 0.022 for highlighter)
  points: NormalizedPoint[];
}

export interface TextAnnotation {
  id: string;
  kind: 'text';
  color: string;
  fontSize: number; // normalized to page width (e.g. 0.024)
  x: number;
  y: number;
  text: string;
}

export type AnnotationItem = StrokeAnnotation | TextAnnotation;

export interface PageAnnotationsRecord {
  key: string; // `${scoreId}:${pageNumber}`
  scoreId: string;
  pageNumber: number; // 1-based
  items: AnnotationItem[];
  updatedAt: number;
}

export type TimeSignature = '4/4' | '3/4' | '2/4' | '2/2' | '6/8' | '5/4' | '1/4';

export interface ScoreMeta {
  id: string;
  title: string;
  composer: string;
  category: string;
  pageCount: number;
  bpm?: number;
  timeSignature?: TimeSignature;
  thumbnailDataUrl?: string;
  fileSize: number;
  addedAt: number;
  updatedAt: number;
}

export interface ScoreBlobRecord {
  id: string;
  data: ArrayBuffer;
}

export interface SetlistItem {
  entryId: string;
  scoreId: string;
  note?: string;
}

export interface Setlist {
  id: string;
  name: string;
  description: string;
  eventDate?: string;
  items: SetlistItem[];
  createdAt: number;
  updatedAt: number;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  categories?: string[];
  scores: Array<{
    meta: ScoreMeta;
    pdfBase64: string;
  }>;
  annotations: PageAnnotationsRecord[];
  setlists: Setlist[];
  studyCards?: StudyCard[];
}
