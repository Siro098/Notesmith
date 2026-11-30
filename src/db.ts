import { openDB, DBSchema, IDBPDatabase } from 'idb';
import {
  BackupPayload,
  PageAnnotationsRecord,
  ScoreBlobRecord,
  ScoreMeta,
  Setlist,
  AnnotationItem,
  StudyCard,
} from './types';

interface NotesmithDB extends DBSchema {
  scores_meta: {
    key: string;
    value: ScoreMeta;
    indexes: { 'by-title': string; 'by-added': number };
  };
  scores_blobs: {
    key: string;
    value: ScoreBlobRecord;
  };
  annotations: {
    key: string;
    value: PageAnnotationsRecord;
    indexes: { 'by-score': string };
  };
  setlists: {
    key: string;
    value: Setlist;
    indexes: { 'by-updated': number };
  };
  study_cards: {
    key: string;
    value: StudyCard;
    indexes: { 'by-score': string; 'by-due': number };
  };
}

let dbPromise: Promise<IDBPDatabase<NotesmithDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<NotesmithDB>> {
  if (!dbPromise) {
    dbPromise = openDB<NotesmithDB>('notesmith-db', 2, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const metaStore = db.createObjectStore('scores_meta', { keyPath: 'id' });
          metaStore.createIndex('by-title', 'title');
          metaStore.createIndex('by-added', 'addedAt');

          db.createObjectStore('scores_blobs', { keyPath: 'id' });

          const annoStore = db.createObjectStore('annotations', { keyPath: 'key' });
          annoStore.createIndex('by-score', 'scoreId');

          const setlistStore = db.createObjectStore('setlists', { keyPath: 'id' });
          setlistStore.createIndex('by-updated', 'updatedAt');
        }
        if (oldVersion < 2) {
          const cardStore = db.createObjectStore('study_cards', { keyPath: 'id' });
          cardStore.createIndex('by-score', 'scoreId');
          cardStore.createIndex('by-due', 'dueAt');
        }
      },
    });
  }
  return dbPromise;
}

// --- Scores ---

export async function getAllScoresMeta(): Promise<ScoreMeta[]> {
  const db = await getDB();
  const list = await db.getAll('scores_meta');
  return list.sort((a, b) => a.title.localeCompare(b.title, 'de'));
}

export async function getScoreMeta(id: string): Promise<ScoreMeta | undefined> {
  const db = await getDB();
  return db.get('scores_meta', id);
}

export async function getScorePdfData(id: string): Promise<ArrayBuffer | undefined> {
  const db = await getDB();
  const rec = await db.get('scores_blobs', id);
  return rec?.data;
}

export async function saveScore(meta: ScoreMeta, pdfData: ArrayBuffer): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['scores_meta', 'scores_blobs'], 'readwrite');
  await Promise.all([
    tx.objectStore('scores_meta').put(meta),
    tx.objectStore('scores_blobs').put({ id: meta.id, data: pdfData }),
    tx.done,
  ]);
}

export async function updateScoreMeta(meta: ScoreMeta): Promise<void> {
  const db = await getDB();
  await db.put('scores_meta', { ...meta, updatedAt: Date.now() });
}

export async function deleteScore(id: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(
    ['scores_meta', 'scores_blobs', 'annotations', 'setlists', 'study_cards'],
    'readwrite'
  );

  await tx.objectStore('scores_meta').delete(id);
  await tx.objectStore('scores_blobs').delete(id);

  // Remove annotations for this score
  const annoIndex = tx.objectStore('annotations').index('by-score');
  let cursor = await annoIndex.openCursor(IDBKeyRange.only(id));
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }

  // Remove study cards for this score
  const cardIndex = tx.objectStore('study_cards').index('by-score');
  let cardCursor = await cardIndex.openCursor(IDBKeyRange.only(id));
  while (cardCursor) {
    await cardCursor.delete();
    cardCursor = await cardCursor.continue();
  }

  // Remove references from setlists
  const setlistStore = tx.objectStore('setlists');
  const allSetlists = await setlistStore.getAll();
  for (const sl of allSetlists) {
    const filtered = sl.items.filter((item) => item.scoreId !== id);
    if (filtered.length !== sl.items.length) {
      await setlistStore.put({ ...sl, items: filtered, updatedAt: Date.now() });
    }
  }

  await tx.done;
}

// --- Annotations ---

export function makeAnnotationKey(scoreId: string, pageNumber: number): string {
  return `${scoreId}:${pageNumber}`;
}

export async function getPageAnnotations(scoreId: string, pageNumber: number): Promise<AnnotationItem[]> {
  const db = await getDB();
  const rec = await db.get('annotations', makeAnnotationKey(scoreId, pageNumber));
  return rec?.items ?? [];
}

export async function savePageAnnotations(
  scoreId: string,
  pageNumber: number,
  items: AnnotationItem[]
): Promise<void> {
  const db = await getDB();
  const key = makeAnnotationKey(scoreId, pageNumber);
  if (items.length === 0) {
    await db.delete('annotations', key);
  } else {
    await db.put('annotations', {
      key,
      scoreId,
      pageNumber,
      items,
      updatedAt: Date.now(),
    });
  }
}

// --- Setlists ---

export async function getAllSetlists(): Promise<Setlist[]> {
  const db = await getDB();
  const list = await db.getAll('setlists');
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveSetlist(setlist: Setlist): Promise<void> {
  const db = await getDB();
  await db.put('setlists', { ...setlist, updatedAt: Date.now() });
}

export async function deleteSetlist(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('setlists', id);
}

// --- Study Cards (Spaced Repetition) ---

export async function getAllStudyCards(): Promise<StudyCard[]> {
  const db = await getDB();
  const cards = await db.getAll('study_cards');
  return cards.sort((a, b) => a.createdAt - b.createdAt);
}

export async function getScoreStudyCards(scoreId: string): Promise<StudyCard[]> {
  const db = await getDB();
  return db.getAllFromIndex('study_cards', 'by-score', scoreId);
}

export async function saveStudyCard(card: StudyCard): Promise<void> {
  const db = await getDB();
  await db.put('study_cards', card);
}

export async function saveStudyCardsBatch(cards: StudyCard[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('study_cards', 'readwrite');
  for (const c of cards) {
    await tx.store.put(c);
  }
  await tx.done;
}

export async function deleteStudyCard(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('study_cards', id);
}

export async function deleteStudyCardsForScore(scoreId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('study_cards', 'readwrite');
  const idx = tx.store.index('by-score');
  let cursor = await idx.openCursor(IDBKeyRange.only(scoreId));
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.done;
}

// --- Categories ---

const CATEGORIES_STORAGE_KEY = 'notesmith-categories';

export const DEFAULT_CATEGORIES = [
  'Marsch',
  'Polka & Walzer',
  'Konzertwerk',
  'Modern & Pop',
  'Choral / Kirche',
  'Sonstiges',
];

export function loadCategories(): string[] {
  try {
    const raw = localStorage.getItem(CATEGORIES_STORAGE_KEY);
    if (!raw) return [...DEFAULT_CATEGORIES];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((c) => typeof c === 'string')) {
      return parsed;
    }
  } catch {
    // Fallback to defaults
  }
  return [...DEFAULT_CATEGORIES];
}

export function saveCategories(categories: string[]): void {
  localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(categories));
}

// --- Backup Export & Import ---

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function exportFullBackup(): Promise<string> {
  const db = await getDB();
  const metas = await db.getAll('scores_meta');
  const annotations = await db.getAll('annotations');
  const setlists = await db.getAll('setlists');
  const studyCards = await db.getAll('study_cards');

  const scores: BackupPayload['scores'] = [];
  for (const meta of metas) {
    const blob = await db.get('scores_blobs', meta.id);
    if (blob) {
      scores.push({
        meta,
        pdfBase64: arrayBufferToBase64(blob.data),
      });
    }
  }

  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    categories: loadCategories(),
    scores,
    annotations,
    setlists,
    studyCards,
  };

  return JSON.stringify(payload);
}

export async function importFullBackup(jsonString: string): Promise<{ scores: number; setlists: number }> {
  const payload = JSON.parse(jsonString) as BackupPayload;
  if (!payload || payload.version !== 1 || !Array.isArray(payload.scores)) {
    throw new Error('Ungültiges Backup-Format.');
  }

  const db = await getDB();
  const tx = db.transaction(
    ['scores_meta', 'scores_blobs', 'annotations', 'setlists', 'study_cards'],
    'readwrite'
  );

  for (const entry of payload.scores) {
    const buffer = base64ToArrayBuffer(entry.pdfBase64);
    await tx.objectStore('scores_meta').put(entry.meta);
    await tx.objectStore('scores_blobs').put({ id: entry.meta.id, data: buffer });
  }

  if (Array.isArray(payload.annotations)) {
    for (const anno of payload.annotations) {
      await tx.objectStore('annotations').put(anno);
    }
  }

  if (Array.isArray(payload.setlists)) {
    for (const sl of payload.setlists) {
      await tx.objectStore('setlists').put(sl);
    }
  }

  if (Array.isArray(payload.studyCards)) {
    for (const card of payload.studyCards) {
      await tx.objectStore('study_cards').put(card);
    }
  }

  if (Array.isArray(payload.categories)) {
    const merged = Array.from(new Set([...loadCategories(), ...payload.categories]));
    saveCategories(merged);
  }

  await tx.done;
  return {
    scores: payload.scores.length,
    setlists: payload.setlists?.length ?? 0,
  };
}
