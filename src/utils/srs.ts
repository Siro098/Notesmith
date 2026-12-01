import { CropRect, SrsRating, StudyCard } from '../types';
import { Language } from '../i18n';
import { createId } from './id';

const DAY_MS = 24 * 60 * 60 * 1000;

export function createNewStudyCard(
  scoreId: string,
  pageNumber: number,
  label: string,
  rect: CropRect
): StudyCard {
  const now = Date.now();
  return {
    id: createId(),
    scoreId,
    pageNumber,
    label: label.trim() || 'Ausschnitt',
    rect,
    stage: 0, // Start at stage 0: all bars visible to play & absorb first!
    dueAt: now,
    intervalDays: 0,
    easeFactor: 2.5,
    repetitions: 0,
    lapses: 0,
    createdAt: now,
  };
}

export function buildAutoSectionCards(
  scoreId: string,
  pageCount: number,
  sectionsPerPage: number
): StudyCard[] {
  const cards: StudyCard[] = [];
  const count = Math.max(2, Math.min(6, sectionsPerPage));
  let globalIdx = 1;

  for (let page = 1; page <= pageCount; page++) {
    const topStart = page === 1 ? 0.08 : 0.03;
    const bottomEnd = 0.97;
    const usableHeight = bottomEnd - topStart;
    const sliceH = usableHeight / count;
    const overlap = 0.022;

    for (let s = 0; s < count; s++) {
      const y = Math.max(0, topStart + s * sliceH - overlap);
      const yEnd = Math.min(1, topStart + (s + 1) * sliceH + overlap);
      const rect: CropRect = {
        x: 0.02,
        y: Number(y.toFixed(4)),
        w: 0.96,
        h: Number((yEnd - y).toFixed(4)),
      };
      const label =
        pageCount > 1
          ? `S.${page} · Teil ${s + 1}`
          : `Abschnitt ${globalIdx}`;
      cards.push(createNewStudyCard(scoreId, page, label, rect));
      globalIdx++;
    }
  }

  return cards;
}

export interface ReviewOutcome {
  updatedCard: StudyCard;
  requeueInSession: boolean;
}

/**
 * Progressive Bar-by-Bar Memorization + SM-2 Spaced Repetition:
 * - While `stage < totalBars`, advancing ('good') hides +1 bar and keeps the card
 *   in the active session so you progressively master 0 -> 1 -> 2 -> ... -> all bars!
 * - Once all bars of the excerpt are hidden (`stage >= totalBars`) and recalled cleanly,
 *   the card graduates into multi-day Spaced Repetition intervals (1d -> 3d -> 7d -> 18d...).
 */
export function applyProgressiveSrsReview(
  card: StudyCard,
  rating: SrsRating,
  totalBars: number
): ReviewOutcome {
  const now = Date.now();
  const maxStage = Math.max(1, totalBars);
  const currentStage = Math.min(maxStage, card.stage ?? 0);
  let { intervalDays, easeFactor, repetitions, lapses } = card;

  if (rating === 'again') {
    // Step back 1 bar so the musician can rebuild confidence
    const nextStage = Math.max(0, currentStage - 1);
    return {
      requeueInSession: true,
      updatedCard: {
        ...card,
        stage: nextStage,
        repetitions: 0,
        intervalDays: 0,
        easeFactor: Math.max(1.3, Number((easeFactor - 0.2).toFixed(2))),
        lapses: lapses + 1,
        dueAt: now + 60 * 1000,
        lastReviewedAt: now,
      },
    };
  }

  if (rating === 'hard') {
    // Keep same number of hidden bars and repeat once more in this session (or in 12h if already at max)
    if (currentStage < maxStage) {
      return {
        requeueInSession: true,
        updatedCard: {
          ...card,
          stage: currentStage,
          easeFactor: Math.max(1.3, Number((easeFactor - 0.1).toFixed(2))),
          dueAt: now + 2 * 60 * 1000,
          lastReviewedAt: now,
        },
      };
    }
    const nextInterval =
      repetitions === 0 ? 0.5 : Math.max(1, Number((intervalDays * 1.2).toFixed(1)));
    return {
      requeueInSession: false,
      updatedCard: {
        ...card,
        stage: maxStage,
        repetitions: repetitions === 0 ? 1 : repetitions,
        intervalDays: nextInterval,
        easeFactor: Math.max(1.3, Number((easeFactor - 0.15).toFixed(2))),
        dueAt: Math.round(now + nextInterval * DAY_MS),
        lastReviewedAt: now,
      },
    };
  }

  if (rating === 'good') {
    if (currentStage < maxStage) {
      // Advance +1 hidden bar right inside this practice session!
      return {
        requeueInSession: true,
        updatedCard: {
          ...card,
          stage: currentStage + 1,
          dueAt: now,
          lastReviewedAt: now,
        },
      };
    }

    // All bars were hidden and played from memory -> schedule next multi-day review!
    let nextInterval = 1;
    if (repetitions === 0) {
      nextInterval = 1;
    } else if (repetitions === 1) {
      nextInterval = 3;
    } else {
      nextInterval = Math.max(2, Number((intervalDays * easeFactor).toFixed(1)));
    }
    return {
      requeueInSession: false,
      updatedCard: {
        ...card,
        stage: maxStage,
        repetitions: repetitions + 1,
        intervalDays: nextInterval,
        dueAt: Math.round(now + nextInterval * DAY_MS),
        lastReviewedAt: now,
      },
    };
  }

  // 'easy': Jump +2 bars (or finish immediately if near max / already memorized)
  if (currentStage + 2 <= maxStage && currentStage < maxStage - 1) {
    return {
      requeueInSession: true,
      updatedCard: {
        ...card,
        stage: Math.min(maxStage, currentStage + 2),
        dueAt: now,
        lastReviewedAt: now,
      },
    };
  }

  const nextEasyInterval =
    repetitions === 0
      ? 3
      : Math.max(4, Number((intervalDays * easeFactor * 1.3).toFixed(1)));
  return {
    requeueInSession: false,
    updatedCard: {
      ...card,
      stage: maxStage,
      repetitions: repetitions + 1,
      intervalDays: nextEasyInterval,
      easeFactor: Number((easeFactor + 0.15).toFixed(2)),
      dueAt: Math.round(now + nextEasyInterval * DAY_MS),
      lastReviewedAt: now,
    },
  };
}

export function formatRatingSublabel(
  card: StudyCard,
  rating: SrsRating,
  totalBars: number,
  lang: Language = 'de'
): string {
  const isEn = lang === 'en';
  const maxStage = Math.max(1, totalBars);
  const currentStage = Math.min(maxStage, card.stage ?? 0);

  if (rating === 'again') {
    if (currentStage > 0) {
      return isEn ? `${currentStage - 1} hidden` : `${currentStage - 1} Takte weg`;
    }
    return isEn ? 'Read again' : 'Nochmal lesen';
  }

  if (rating === 'hard') {
    if (currentStage < maxStage) {
      return isEn ? `Keep (${currentStage} hidden)` : `Bleibt (${currentStage} weg)`;
    }
    if (card.repetitions === 0) return isEn ? '12 hrs' : '12 Std.';
    const d = Math.max(1, Math.round(card.intervalDays * 1.2));
    return isEn ? `${d} days` : `${d} Tage`;
  }

  if (rating === 'good') {
    if (currentStage < maxStage) {
      const next = currentStage + 1;
      if (next === maxStage) {
        return isEn ? 'All bars hidden' : 'Alle Takte weg';
      }
      return isEn
        ? `${next} ${next === 1 ? 'bar' : 'bars'} hidden`
        : `${next} ${next === 1 ? 'Takt' : 'Takte'} weg`;
    }
    if (card.repetitions === 0) return isEn ? '1 day' : '1 Tag';
    if (card.repetitions === 1) return isEn ? '3 days' : '3 Tage';
    const d = Math.max(2, Math.round(card.intervalDays * card.easeFactor));
    return isEn ? `${d} days` : `${d} Tage`;
  }

  // easy
  if (currentStage + 2 <= maxStage && currentStage < maxStage - 1) {
    return isEn ? `${currentStage + 2} bars hidden` : `${currentStage + 2} Takte weg`;
  }
  if (card.repetitions === 0) return isEn ? 'Done · 3 days' : 'Fertig · 3 Tage';
  const d = Math.max(4, Math.round(card.intervalDays * card.easeFactor * 1.3));
  return isEn ? `${d} days` : `${d} Tage`;
}

export function formatDueRelative(dueAt: number, lang: Language = 'de'): string {
  const isEn = lang === 'en';
  const diff = dueAt - Date.now();
  if (diff <= 0) return isEn ? 'Due now' : 'Jetzt fällig';
  const hours = diff / (60 * 60 * 1000);
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return isEn ? `in ${mins} min` : `in ${mins} Min.`;
  }
  if (hours < 24) {
    const hrs = Math.round(hours);
    return isEn ? `in ${hrs} hr` : `in ${hrs} Std.`;
  }
  const days = Math.round(hours / 24);
  if (days === 1) return isEn ? 'Tomorrow' : 'Morgen';
  return isEn ? `in ${days} days` : `in ${days} Tagen`;
}
