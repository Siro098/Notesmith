import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  CheckCircle2,
  Eye,
  Flame,
  Layers,
  MapPin,
  Play,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ScoreMeta, Setlist, SrsRating, StudyCard } from '../types';
import { getScorePdfData } from '../db';
import { loadPdfDocument } from '../utils/pdfService';
import {
  applyProgressiveSrsReview,
  buildAutoSectionCards,
  formatDueRelative,
  formatRatingSublabel,
} from '../utils/srs';
import {
  DetectedBarBox,
  detectBarsInSnippet,
  detectScoreStaffCards,
} from '../utils/staffDetector';
import { metronome } from '../audio/metronomeEngine';

interface SongPositionHeaderProps {
  card: StudyCard;
  score?: ScoreMeta;
  sameScoreCards: StudyCard[];
  docCache: Map<string, PDFDocumentProxy>;
  onOpenFullContext: () => void;
}

const SongPositionHeader: React.FC<SongPositionHeaderProps> = ({
  card,
  score,
  sameScoreCards,
  docCache,
  onOpenFullContext,
}) => {
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Render miniature page thumbnail for visual "Where on the sheet am I?" map
  useEffect(() => {
    let cancelled = false;
    const renderMini = async () => {
      try {
        let doc = docCache.get(card.scoreId);
        if (!doc) {
          const buffer = await getScorePdfData(card.scoreId);
          if (!buffer || cancelled) return;
          doc = await loadPdfDocument(buffer);
          docCache.set(card.scoreId, doc);
        }
        const page = await doc.getPage(Math.min(card.pageNumber, doc.numPages));
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1 });
        const miniW = 84;
        const scale = miniW / baseVp.width;
        const vp = page.getViewport({ scale });

        const canvas = miniCanvasRef.current;
        if (!canvas) return;
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
      } catch {
        // Ignore
      }
    };
    void renderMini();
    return () => {
      cancelled = true;
    };
  }, [card.scoreId, card.pageNumber, docCache]);

  const totalPages = Math.max(1, score?.pageCount ?? 1);
  // Overall position 0..100% through the entire piece
  const midY = card.rect.y + card.rect.h / 2;
  const songProgressPct = Math.min(
    100,
    Math.max(3, Math.round((((card.pageNumber - 1) + midY) / totalPages) * 100))
  );

  const sortedPageCards = useMemo(
    () =>
      sameScoreCards
        .filter((c) => c.pageNumber === card.pageNumber)
        .sort((a, b) => a.rect.y - b.rect.y),
    [sameScoreCards, card.pageNumber]
  );
  const indexOnPage = sortedPageCards.findIndex((c) => c.id === card.id);

  const verticalZoneLabel =
    midY < 0.34 ? 'Oben' : midY < 0.67 ? 'Mitte' : 'Unten';

  return (
    <div className="song-pos-bar">
      <button
        type="button"
        className="minimap-thumb-btn"
        onClick={onOpenFullContext}
        title="Ganze Seite mit Umfeld anzeigen"
      >
        <canvas ref={miniCanvasRef} className="minimap-canvas" />
        <div
          className="minimap-highlight"
          style={{
            left: `${card.rect.x * 100}%`,
            top: `${card.rect.y * 100}%`,
            width: `${card.rect.w * 100}%`,
            height: `${Math.max(8, card.rect.h * 100)}%`,
          }}
        />
      </button>

      <div className="song-pos-details">
        <div className="song-pos-top-row">
          <strong className="song-pos-title">{score?.title ?? 'Musikstück'}</strong>
          {score?.bpm && (
            <span className="srs-bpm-badge">
              ♩={score.bpm}
            </span>
          )}
        </div>

        <div className="song-pos-meta">
          <span>
            Seite {card.pageNumber}/{totalPages} · {verticalZoneLabel}
            {indexOnPage >= 0 && sortedPageCards.length > 1
              ? ` (${indexOnPage + 1}. von ${sortedPageCards.length} auf S.${card.pageNumber})`
              : ''}
          </span>
          <span className="song-pos-label-tag">{card.label}</span>
        </div>

        <div className="song-pos-track-row">
          <div className="song-overall-track" title={`${songProgressPct}% im gesamten Lied`}>
            <div
              className="song-overall-marker"
              style={{
                left: `${Math.max(0, ((card.pageNumber - 1 + card.rect.y) / totalPages) * 100)}%`,
                width: `${Math.max(5, (card.rect.h / totalPages) * 100)}%`,
              }}
            />
          </div>
          <button
            type="button"
            className="context-peek-btn"
            onClick={onOpenFullContext}
          >
            <MapPin size={12} /> Umfeld
          </button>
        </div>
      </div>
    </div>
  );
};

interface FullContextModalProps {
  card: StudyCard;
  hiddenBars: DetectedBarBox[];
  revealed: boolean;
  docCache: Map<string, PDFDocumentProxy>;
  onClose: () => void;
}

const FullContextModal: React.FC<FullContextModalProps> = ({
  card,
  hiddenBars,
  revealed,
  docCache,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 320, h: 452 });

  useEffect(() => {
    let cancelled = false;
    const renderFullPage = async () => {
      try {
        let doc = docCache.get(card.scoreId);
        if (!doc) {
          const buffer = await getScorePdfData(card.scoreId);
          if (!buffer || cancelled) return;
          doc = await loadPdfDocument(buffer);
          docCache.set(card.scoreId, doc);
        }
        const page = await doc.getPage(Math.min(card.pageNumber, doc.numPages));
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        const maxW = Math.min(680, window.innerWidth - 44);
        const maxH = window.innerHeight - 150;
        const fitScale = Math.min(maxW / baseVp.width, maxH / baseVp.height);
        const cssW = Math.round(baseVp.width * fitScale);
        const cssH = Math.round(baseVp.height * fitScale);
        setSize({ w: cssW, h: cssH });

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vp = page.getViewport({ scale: fitScale * dpr });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
      } catch {
        // Ignore
      }
    };
    void renderFullPage();
    return () => {
      cancelled = true;
    };
  }, [card, docCache]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card context-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header-row">
          <h2>Position auf Seite {card.pageNumber}</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <p className="context-modal-hint">
          Gelb markiert ist dein aktueller Lern-Ausschnitt (verdeckte Takte bleiben ausgeblendet):
        </p>

        <div className="context-page-stage">
          <div className="context-page-wrap" style={{ width: size.w, height: size.h }}>
            <canvas
              ref={canvasRef}
              style={{ width: size.w, height: size.h, display: 'block' }}
            />
            {/* Highlight box of the snippet */}
            <div
              className="context-snippet-outline"
              style={{
                left: `${card.rect.x * 100}%`,
                top: `${card.rect.y * 100}%`,
                width: `${card.rect.w * 100}%`,
                height: `${card.rect.h * 100}%`,
              }}
            >
              {!revealed &&
                hiddenBars.map((b) => (
                  <div
                    key={b.barIndex}
                    className="context-bar-mask"
                    style={{
                      left: `${b.x * 100}%`,
                      top: `${b.y * 100}%`,
                      width: `${b.w * 100}%`,
                      height: `${b.h * 100}%`,
                    }}
                  />
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SnippetCanvasProps {
  card: StudyCard;
  docCache: Map<string, PDFDocumentProxy>;
  barsCache: Map<string, DetectedBarBox[]>;
  revealed: boolean;
  onReveal: () => void;
  onBarsDetected: (bars: DetectedBarBox[]) => void;
  bars: DetectedBarBox[];
}

const SnippetCanvas: React.FC<SnippetCanvasProps> = ({
  card,
  docCache,
  barsCache,
  revealed,
  onReveal,
  onBarsDetected,
  bars,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoomed, setZoomed] = useState(false);
  const [cssSize, setCssSize] = useState<{ width: number; height: number }>({
    width: 300,
    height: 120,
  });
  // Fractional vertical bounds [top, height] of the active target card.rect inside the context window
  const [activeBandFrac, setActiveBandFrac] = useState<{ top: number; height: number }>({
    top: 0,
    height: 1,
  });

  const renderSnippet = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;

    try {
      setLoading(true);
      let doc = docCache.get(card.scoreId);
      if (!doc) {
        const buffer = await getScorePdfData(card.scoreId);
        if (!buffer) return;
        doc = await loadPdfDocument(buffer);
        docCache.set(card.scoreId, doc);
      }

      const page = await doc.getPage(Math.min(card.pageNumber, doc.numPages));
      const baseVp = page.getViewport({ scale: 1 });

      // Include ~1 previous line above (dimmed as lead-in context!) and ~half a line below
      const padAbove = Math.min(card.rect.y, Math.max(0.055, card.rect.h * 1.15));
      const padBelow = Math.min(
        1 - (card.rect.y + card.rect.h),
        Math.max(0.025, card.rect.h * 0.45)
      );
      const winX = card.rect.x;
      const winY = Math.max(0, card.rect.y - padAbove);
      const winW = card.rect.w;
      const winH = Math.min(1 - winY, card.rect.y - winY + card.rect.h + padBelow);

      const activeTopFrac = (card.rect.y - winY) / winH;
      const activeHeightFrac = card.rect.h / winH;
      setActiveBandFrac({ top: activeTopFrac, height: activeHeightFrac });

      const safeViewportMax = Math.max(220, window.innerWidth - 40);
      const fitWidth = Math.min(safeViewportMax, Math.max(220, container.clientWidth - 8));
      const targetRenderWidth = zoomed ? Math.round(fitWidth * 1.65) : fitWidth;

      const cropUnscaledW = Math.max(40, winW * baseVp.width);
      const cropUnscaledH = Math.max(20, winH * baseVp.height);

      const cssScale = Math.min(targetRenderWidth / cropUnscaledW, 3.2);

      // Strict aspect-ratio preservation: NEVER clamp height independently of width!
      const displayW = Math.round(cropUnscaledW * cssScale);
      const displayH = Math.round(cropUnscaledH * cssScale);
      setCssSize({ width: displayW, height: displayH });

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const fullRenderVp = page.getViewport({ scale: cssScale * dpr });

      const offscreen = document.createElement('canvas');
      offscreen.width = Math.round(fullRenderVp.width);
      offscreen.height = Math.round(fullRenderVp.height);
      const offCtx = offscreen.getContext('2d');
      if (!offCtx) return;

      offCtx.fillStyle = '#ffffff';
      offCtx.fillRect(0, 0, offscreen.width, offscreen.height);
      await page.render({ canvasContext: offCtx, viewport: fullRenderVp }).promise;

      const sx = Math.round(winX * offscreen.width);
      const sy = Math.round(winY * offscreen.height);
      const sw = Math.min(offscreen.width - sx, Math.round(winW * offscreen.width));
      const sh = Math.min(offscreen.height - sy, Math.round(winH * offscreen.height));

      const target = canvasRef.current;
      if (!target || sw < 10 || sh < 10) return;
      target.width = sw;
      target.height = sh;
      const ctx = target.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sw, sh);
      ctx.drawImage(offscreen, sx, sy, sw, sh, 0, 0, sw, sh);

      // Run barline detection at high resolution (>= 1250px page width) independent of phone screen size,
      // and cache per card.id so zoom/resize is instant and 100% consistent!
      const cached = barsCache.get(card.id);
      if (cached) {
        onBarsDetected(cached);
      } else {
        const hiScale = 1280 / baseVp.width;
        const hiVp = page.getViewport({ scale: hiScale });
        const hiCanvas = document.createElement('canvas');
        hiCanvas.width = Math.round(hiVp.width);
        hiCanvas.height = Math.round(hiVp.height);
        const hiCtx = hiCanvas.getContext('2d');
        if (hiCtx) {
          hiCtx.fillStyle = '#ffffff';
          hiCtx.fillRect(0, 0, hiCanvas.width, hiCanvas.height);
          await page.render({ canvasContext: hiCtx, viewport: hiVp }).promise;

          const hx = Math.max(0, Math.round(card.rect.x * hiCanvas.width));
          const hy = Math.max(0, Math.round(card.rect.y * hiCanvas.height));
          const hw = Math.max(20, Math.min(hiCanvas.width - hx, Math.round(card.rect.w * hiCanvas.width)));
          const hh = Math.max(16, Math.min(hiCanvas.height - hy, Math.round(card.rect.h * hiCanvas.height)));
          const bandImg = hiCtx.getImageData(hx, hy, hw, hh);
          const rgba = bandImg.data;
          const bandGray = new Uint8Array(hw * hh);
          for (let i = 0, p = 0; i < bandGray.length; i++, p += 4) {
            bandGray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
          }
          const detectedBars = detectBarsInSnippet(bandGray, hw, hh);
          barsCache.set(card.id, detectedBars);
          onBarsDetected(detectedBars);
        }
      }
      setLoading(false);
    } catch {
      setLoading(false);
    }
  }, [card, docCache, barsCache, onBarsDetected, zoomed]);

  useEffect(() => {
    void renderSnippet();
    const onResize = () => void renderSnippet();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [renderSnippet]);

  const stage = card.stage ?? 0;
  const hiddenCount = Math.min(bars.length, stage);
  const hiddenBars = hiddenCount > 0 ? bars.slice(bars.length - hiddenCount) : [];
  const needsReveal = hiddenCount > 0 && !revealed;
  const bottomVeilTop = Math.min(1, activeBandFrac.top + activeBandFrac.height);

  return (
    <div className="snippet-outer">
      <div className="snippet-stage-controls">
        <span className="context-inline-legend">
          Oben gedimmt: Übergang davor · Gelber Fokus: Deine Zeile
        </span>
        <button
          type="button"
          className={`snippet-zoom-btn ${zoomed ? 'active' : ''}`}
          onClick={() => setZoomed((z) => !z)}
        >
          {zoomed ? <ZoomOut size={13} /> : <ZoomIn size={13} />}
          <span>{zoomed ? 'Einpassen' : '1,6× Lupe'}</span>
        </button>
      </div>

      <div className={`snippet-stage ${zoomed ? 'is-zoomed' : ''}`} ref={containerRef}>
        <div
          className={`snippet-canvas-wrap ${needsReveal ? 'clickable' : ''}`}
          style={{
            width: cssSize.width,
            height: cssSize.height,
            maxWidth: zoomed ? 'none' : '100%',
          }}
          onClick={() => {
            if (needsReveal) onReveal();
          }}
        >
          <canvas
            ref={canvasRef}
            className="snippet-canvas"
            style={{ width: '100%', height: '100%' }}
          />

          {loading && <div className="snippet-loading">Noten werden geladen…</div>}

          {/* Dimmed Lead-in Context Veil Above Active Line */}
          {!loading && activeBandFrac.top > 0.01 && (
            <div
              className="snippet-context-veil top-veil"
              style={{
                top: 0,
                height: `${activeBandFrac.top * 100}%`,
              }}
            />
          )}

          {/* Dimmed Context Veil Below Active Line */}
          {!loading && bottomVeilTop < 0.99 && (
            <div
              className="snippet-context-veil bottom-veil"
              style={{
                top: `${bottomVeilTop * 100}%`,
                bottom: 0,
              }}
            />
          )}

          {/* Active Target Band Frame + Bar Masks */}
          {!loading && (
            <div
              className="snippet-active-band"
              style={{
                top: `${activeBandFrac.top * 100}%`,
                height: `${activeBandFrac.height * 100}%`,
              }}
            >
              {!revealed &&
                hiddenBars.map((bar) => (
                  <div
                    key={bar.barIndex}
                    className="bar-mask-box"
                    style={{
                      left: `${bar.x * 100}%`,
                      top: `${bar.y * 100}%`,
                      width: `${bar.w * 100}%`,
                      height: `${bar.h * 100}%`,
                    }}
                  >
                    <span className="bar-mask-label">T.{bar.barIndex}</span>
                  </div>
                ))}

              {revealed &&
                hiddenBars.map((bar) => (
                  <div
                    key={bar.barIndex}
                    className="bar-revealed-outline"
                    style={{
                      left: `${bar.x * 100}%`,
                      top: `${bar.y * 100}%`,
                      width: `${bar.w * 100}%`,
                      height: `${bar.h * 100}%`,
                    }}
                  />
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface TrainerViewProps {
  scores: ScoreMeta[];
  scoresMap: Map<string, ScoreMeta>;
  setlists: Setlist[];
  studyCards: StudyCard[];
  onSaveCard: (card: StudyCard) => Promise<void>;
  onAddCardsBatch: (cards: StudyCard[]) => Promise<void>;
  onDeleteCard: (id: string) => Promise<void>;
  onDeleteCardsForScore: (scoreId: string) => Promise<void>;
  onOpenScoreInCropMode: (score: ScoreMeta) => void;
}

export const TrainerView: React.FC<TrainerViewProps> = ({
  scores,
  scoresMap,
  setlists,
  studyCards,
  onSaveCard,
  onAddCardsBatch,
  onDeleteCard,
  onDeleteCardsForScore,
  onOpenScoreInCropMode,
}) => {
  const [filterScope, setFilterScope] = useState<string>('all');

  // Auto-slice / smart staff detection state
  const [genScoreId, setGenScoreId] = useState<string>('');
  const [genMode, setGenMode] = useState<string>('staff-1');
  const [genBusy, setGenBusy] = useState(false);
  const [genNotice, setGenNotice] = useState<string | null>(null);

  // Active review session state
  const [sessionQueue, setSessionQueue] = useState<StudyCard[]>([]);
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionCompletedCount, setSessionCompletedCount] = useState(0);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [currentBars, setCurrentBars] = useState<DetectedBarBox[]>([]);
  const [showFullContext, setShowFullContext] = useState(false);

  const docCacheRef = useRef<Map<string, PDFDocumentProxy>>(new Map());
  const barsCacheRef = useRef<Map<string, DetectedBarBox[]>>(new Map());

  useEffect(() => {
    const cache = docCacheRef.current;
    return () => {
      cache.forEach((doc) => void doc.destroy());
      cache.clear();
    };
  }, []);

  useEffect(() => {
    if (!genScoreId && scores.length > 0) {
      setGenScoreId(scores[0].id);
    }
  }, [scores, genScoreId]);

  const scopedCards = useMemo(() => {
    if (filterScope === 'all') return studyCards;
    if (filterScope.startsWith('score:')) {
      const id = filterScope.slice(6);
      return studyCards.filter((c) => c.scoreId === id);
    }
    if (filterScope.startsWith('setlist:')) {
      const slId = filterScope.slice(8);
      const sl = setlists.find((s) => s.id === slId);
      if (!sl) return [];
      const allowed = new Set(sl.items.map((i) => i.scoreId));
      return studyCards.filter((c) => allowed.has(c.scoreId));
    }
    return studyCards;
  }, [studyCards, filterScope, setlists]);

  const now = Date.now();
  const dueCards = useMemo(
    () =>
      scopedCards
        .filter((c) => c.dueAt <= now)
        .sort((a, b) => a.pageNumber - b.pageNumber || a.rect.y - b.rect.y),
    [scopedCards, now]
  );

  const masteredCount = useMemo(
    () => studyCards.filter((c) => c.intervalDays >= 3).length,
    [studyCards]
  );

  const cardsByScore = useMemo(() => {
    const map = new Map<string, StudyCard[]>();
    for (const c of studyCards) {
      const list = map.get(c.scoreId) ?? [];
      list.push(c);
      map.set(c.scoreId, list);
    }
    return map;
  }, [studyCards]);

  const startSession = (cardsToPractice: StudyCard[]) => {
    if (cardsToPractice.length === 0) return;
    // Sort naturally by piece & page position at start so musical context flows logically
    const ordered = [...cardsToPractice].sort(
      (a, b) =>
        a.scoreId.localeCompare(b.scoreId) ||
        a.pageNumber - b.pageNumber ||
        a.rect.y - b.rect.y
    );
    setSessionQueue(ordered);
    setSessionCompletedCount(0);
    setSessionFinished(false);
    setRevealed(false);
    setCurrentBars([]);
    setShowFullContext(false);
    setSessionActive(true);

    const firstScore = scoresMap.get(ordered[0].scoreId);
    if (firstScore) {
      metronome.applyScoreSettings(firstScore.bpm, firstScore.timeSignature);
    }
  };

  const currentCard = sessionQueue[0] ?? null;
  const currentCardScore = currentCard ? scoresMap.get(currentCard.scoreId) : undefined;
  const totalBars = Math.max(1, currentBars.length || 4);
  const currentStage = currentCard ? Math.min(totalBars, currentCard.stage ?? 0) : 0;
  const isStageZero = currentStage === 0;

  // Foot pedal / Spacebar reveals hidden bars
  useEffect(() => {
    if (!sessionActive || !currentCard) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'PageDown' || e.key === 'ArrowRight') {
        if (!revealed && !isStageZero) {
          e.preventDefault();
          setRevealed(true);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sessionActive, currentCard, revealed, isStageZero]);

  const handleRate = async (rating: SrsRating) => {
    if (!currentCard) return;
    const { updatedCard, requeueInSession } = applyProgressiveSrsReview(
      currentCard,
      rating,
      totalBars
    );
    await onSaveCard(updatedCard);

    const remaining = sessionQueue.slice(1);
    if (requeueInSession) {
      // Insert a couple cards later (or immediately if queue is short) so you build 0->1->2->3->all bars!
      const insertAt = Math.min(remaining.length, 2);
      remaining.splice(insertAt, 0, updatedCard);
    } else {
      setSessionCompletedCount((c) => c + 1);
    }

    setRevealed(false);
    setCurrentBars([]);
    setShowFullContext(false);
    if (remaining.length === 0) {
      setSessionQueue([]);
      setSessionFinished(true);
    } else {
      setSessionQueue(remaining);
      const nextScore = scoresMap.get(remaining[0].scoreId);
      if (nextScore) {
        metronome.applyScoreSettings(nextScore.bpm, nextScore.timeSignature);
      }
    }
  };

  const handleAutoGenerate = async () => {
    const score = scoresMap.get(genScoreId);
    if (!score) return;
    const existing = cardsByScore.get(score.id) ?? [];
    if (
      existing.length > 0 &&
      !window.confirm(
        `Für „${score.title}“ existieren bereits ${existing.length} Ausschnitte. Sollen die neuen Ausschnitte zusätzlich angelegt werden?`
      )
    ) {
      return;
    }
    setGenBusy(true);
    setGenNotice(null);
    try {
      if (genMode.startsWith('staff-')) {
        const linesPerCard = Number(genMode.slice(6)) || 1;
        const buffer = await getScorePdfData(score.id);
        if (!buffer) {
          throw new Error('PDF-Daten nicht gefunden.');
        }
        const res = await detectScoreStaffCards(score.id, buffer, linesPerCard);
        await onAddCardsBatch(res.cards);
        setGenNotice(
          res.usedFallback
            ? `Keine 5-Linien-Systeme gefunden – ${res.cards.length} Abschnitte erstellt.`
            : `${res.detectedStaffCount} Notenzeilen erkannt → ${res.cards.length} Lernkarten angelegt!`
        );
      } else {
        const slicesPerPage = Number(genMode.slice(5)) || 3;
        const created = buildAutoSectionCards(score.id, score.pageCount, slicesPerPage);
        await onAddCardsBatch(created);
        setGenNotice(`${created.length} Abschnitte erstellt!`);
      }
      window.setTimeout(() => setGenNotice(null), 4000);
    } finally {
      setGenBusy(false);
    }
  };

  // --- Active Session UI ---
  if (sessionActive) {
    if (sessionFinished || !currentCard) {
      return (
        <div className="view-container narrow">
          <div className="srs-finish-card">
            <div className="empty-icon-circle">
              <CheckCircle2 size={38} />
            </div>
            <h2>Stark! Lernsession geschafft</h2>
            <p>
              Du hast <strong>{sessionCompletedCount}</strong>{' '}
              {sessionCompletedCount === 1 ? 'Ausschnitt' : 'Ausschnitte'} komplett bis zum Auswendigspielen gemeistert. Der Spaced-Repetition-Planer holt sie genau im richtigen Abstand wieder hervor!
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setSessionActive(false);
                setSessionFinished(false);
              }}
            >
              Zurück zur Übersicht
            </button>
          </div>
        </div>
      );
    }

    const totalInRound = sessionCompletedCount + sessionQueue.length;
    const progressPct = Math.round((sessionCompletedCount / Math.max(1, totalInRound)) * 100);
    const hiddenBarsList =
      currentStage > 0 ? currentBars.slice(currentBars.length - currentStage) : [];

    const stageInstruction =
      currentStage === 0
        ? 'Stufe 0: Spiele den Abschnitt mit allen Noten durch & präge ihn dir ein'
        : currentStage >= totalBars
          ? `Meisterstufe: Alle ${totalBars} Takte auswendig spielen!`
          : `Stufe ${currentStage}/${totalBars}: ${currentStage} ${currentStage === 1 ? 'Takt' : 'Takte'} auswendig ergänzen`;

    return (
      <div className="view-container narrow srs-session-container">
        <div className="srs-session-topbar">
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => setSessionActive(false)}
          >
            ✕ Beenden
          </button>

          <div className="srs-progress-info">
            <span>
              {sessionCompletedCount} fertig · {sessionQueue.length} offen
            </span>
            <div className="srs-progress-track">
              <div className="srs-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        </div>

        <div className="srs-flashcard">
          {/* Song Position Reference (Mini-Map + Progress in Piece + Context Modal Trigger) */}
          <SongPositionHeader
            card={currentCard}
            score={currentCardScore}
            sameScoreCards={cardsByScore.get(currentCard.scoreId) ?? [currentCard]}
            docCache={docCacheRef.current}
            onOpenFullContext={() => setShowFullContext(true)}
          />

          {/* Difficulty Stage Banner */}
          <div className="srs-stage-banner">
            <span className="stage-dots" aria-hidden="true">
              {Array.from({ length: totalBars }).map((_, i) => (
                <span
                  key={i}
                  className={`stage-dot ${i < currentStage ? 'masked' : 'visible'}`}
                />
              ))}
            </span>
            <span className="stage-banner-text">{stageInstruction}</span>
          </div>

          <SnippetCanvas
            card={currentCard}
            docCache={docCacheRef.current}
            barsCache={barsCacheRef.current}
            revealed={revealed || isStageZero}
            onReveal={() => setRevealed(true)}
            onBarsDetected={setCurrentBars}
            bars={currentBars}
          />

          <div className="srs-card-footer">
            {!revealed && !isStageZero ? (
              <button
                type="button"
                className="btn-primary full-width srs-reveal-btn"
                onClick={() => setRevealed(true)}
              >
                <Eye size={19} />
                <span>
                  {currentStage === 1
                    ? 'Verdeckten Takt aufdecken'
                    : `Verdeckte ${currentStage} Takte aufdecken`}
                </span>
              </button>
            ) : (
              <div className="srs-rating-grid">
                <button
                  type="button"
                  className="srs-rate-btn rate-again"
                  onClick={() => void handleRate('again')}
                >
                  <strong>Nochmal</strong>
                  <span>{formatRatingSublabel(currentCard, 'again', totalBars)}</span>
                </button>
                <button
                  type="button"
                  className="srs-rate-btn rate-hard"
                  onClick={() => void handleRate('hard')}
                >
                  <strong>Schwer</strong>
                  <span>{formatRatingSublabel(currentCard, 'hard', totalBars)}</span>
                </button>
                <button
                  type="button"
                  className="srs-rate-btn rate-good"
                  onClick={() => void handleRate('good')}
                >
                  <strong>{isStageZero ? 'Sitzt → Weiter' : 'Gut'}</strong>
                  <span>{formatRatingSublabel(currentCard, 'good', totalBars)}</span>
                </button>
                <button
                  type="button"
                  className="srs-rate-btn rate-easy"
                  onClick={() => void handleRate('easy')}
                >
                  <strong>Leicht</strong>
                  <span>{formatRatingSublabel(currentCard, 'easy', totalBars)}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {showFullContext && (
          <FullContextModal
            card={currentCard}
            hiddenBars={hiddenBarsList}
            revealed={revealed || isStageZero}
            docCache={docCacheRef.current}
            onClose={() => setShowFullContext(false)}
          />
        )}
      </div>
    );
  }

  // --- Dashboard Overview UI ---
  return (
    <div className="view-container">
      <div className="section-header">
        <div>
          <h1>Auswendig-Trainer</h1>
          <p className="section-subtitle">
            Steigende Schwierigkeit: Erst mit Noten einprägen, dann Takt für Takt ausblenden
          </p>
        </div>
      </div>

      {/* Stats Strip */}
      <div className="srs-stats-grid">
        <div className="srs-stat-card accent">
          <Flame size={20} />
          <div>
            <strong>{dueCards.length}</strong>
            <span>Heute fällig</span>
          </div>
        </div>
        <div className="srs-stat-card success">
          <CheckCircle2 size={20} />
          <div>
            <strong>{masteredCount}</strong>
            <span>Auswendig (3+ T.)</span>
          </div>
        </div>
        <div className="srs-stat-card">
          <Layers size={20} />
          <div>
            <strong>{studyCards.length}</strong>
            <span>Ausschnitte</span>
          </div>
        </div>
      </div>

      <div className="srs-dashboard-columns">
        {/* Left: Start Practice Card */}
        <section className="srs-panel">
          <h2>Lernsession starten</h2>

          <div className="modal-form">
            <label>
              <span>Was möchtest du üben?</span>
              <select
                value={filterScope}
                onChange={(e) => setFilterScope(e.target.value)}
              >
                <option value="all">Alle Lieder ({studyCards.length} Karten)</option>
                {setlists.length > 0 && (
                  <optgroup label="Setlists">
                    {setlists.map((sl) => (
                      <option key={sl.id} value={`setlist:${sl.id}`}>
                        Setlist: {sl.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {scores.length > 0 && (
                  <optgroup label="Einzelne Lieder">
                    {scores.map((s) => {
                      const cnt = cardsByScore.get(s.id)?.length ?? 0;
                      return (
                        <option key={s.id} value={`score:${s.id}`}>
                          {s.title} ({cnt})
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </label>

            <p className="srs-how-it-works">
              Jeder Ausschnitt startet komplett sichtbar (<strong>Stufe 0</strong>) und blendet bei jedem Erfolg <strong>1 Takt mehr</strong> aus (1 → 2 → 3 → alle Takte), bis die Stelle komplett im Kopf sitzt.
            </p>

            <div className="srs-start-buttons">
              <button
                type="button"
                className="btn-primary full-width"
                disabled={dueCards.length === 0}
                onClick={() => startSession(dueCards)}
              >
                <Play size={18} fill="currentColor" />
                <span>Fällige Karten üben ({dueCards.length})</span>
              </button>

              <button
                type="button"
                className="btn-secondary full-width"
                disabled={scopedCards.length === 0}
                onClick={() => startSession(scopedCards)}
              >
                <RotateCcw size={17} />
                <span>Alle {scopedCards.length} Karten durchgehen</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right: Create Snippets */}
        <section className="srs-panel">
          <h2>Lied-Ausschnitte anlegen</h2>

          {scores.length === 0 ? (
            <p className="empty-hint">
              Importiere zuerst ein Noten-PDF im Reiter „Archiv“, um Lern-Ausschnitte zu erstellen.
            </p>
          ) : (
            <div className="modal-form">
              <label>
                <span>Musikstück</span>
                <select
                  value={genScoreId}
                  onChange={(e) => setGenScoreId(e.target.value)}
                >
                  {scores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.pageCount} S.)
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>Aufteilung</span>
                <select
                  value={genMode}
                  onChange={(e) => setGenMode(e.target.value)}
                >
                  <optgroup label="Notenzeilen-Erkennung (empfohlen)">
                    <option value="staff-1">1 Notenzeile pro Karte</option>
                    <option value="staff-2">Je 2 Notenzeilen pro Karte</option>
                    <option value="staff-3">Je 3 Notenzeilen pro Karte</option>
                  </optgroup>
                  <optgroup label="Festes Raster">
                    <option value="grid-2">2 Hälften pro Seite</option>
                    <option value="grid-3">3 Streifen pro Seite</option>
                    <option value="grid-4">4 Streifen pro Seite</option>
                  </optgroup>
                </select>
              </label>

              <div className="srs-start-buttons">
                <button
                  type="button"
                  className="btn-secondary full-width"
                  disabled={!genScoreId || genBusy}
                  onClick={() => void handleAutoGenerate()}
                >
                  <Wand2 size={17} />
                  <span>
                    {genBusy
                      ? 'Erkenne Notenlinien…'
                      : genMode.startsWith('staff-')
                        ? 'Notenzeilen automatisch erkennen'
                        : 'In Streifen teilen'}
                  </span>
                </button>

                {genNotice && <p className="backup-status-msg">{genNotice}</p>}

                <button
                  type="button"
                  className="btn-outline full-width"
                  disabled={!genScoreId}
                  onClick={() => {
                    const sc = scoresMap.get(genScoreId);
                    if (sc) onOpenScoreInCropMode(sc);
                  }}
                >
                  <Scissors size={17} />
                  <span>Im PDF per Rahmen ausschneiden</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Existing Cards Grouped by Score */}
      {studyCards.length > 0 && (
        <section className="srs-cards-overview">
          <h2>Deine Lern-Ausschnitte ({studyCards.length})</h2>
          <div className="srs-score-groups">
            {Array.from(cardsByScore.entries()).map(([scoreId, cards]) => {
              const score = scoresMap.get(scoreId);
              if (!score) return null;
              const scoreDue = cards.filter((c) => c.dueAt <= now).length;
              return (
                <div key={scoreId} className="srs-score-group-card">
                  <div className="srs-group-header">
                    <div className="srs-group-title-wrap">
                      <strong>{score.title}</strong>
                      <span>
                        {cards.length} Ausschnitte ·{' '}
                        {scoreDue > 0 ? `${scoreDue} fällig` : 'Aktuell'}
                      </span>
                    </div>
                    <div className="srs-group-actions">
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => startSession(cards)}
                      >
                        <Play size={14} fill="currentColor" /> Üben
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() => onOpenScoreInCropMode(score)}
                        title="Im PDF bearbeiten"
                      >
                        <Scissors size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-mini-btn danger"
                        title="Alle Lernkarten dieses Lieds löschen"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Alle ${cards.length} Lern-Ausschnitte für „${score.title}“ löschen?`
                            )
                          ) {
                            void onDeleteCardsForScore(score.id);
                          }
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="srs-mini-chips">
                    {cards.map((c) => {
                      const st = c.stage ?? 0;
                      return (
                        <div
                          key={c.id}
                          className={`srs-card-pill ${c.dueAt <= now ? 'is-due' : ''}`}
                        >
                          <span className="srs-pill-label">{c.label}</span>
                          <span className="srs-pill-stage">Stufe {st}</span>
                          <span className="srs-pill-due">{formatDueRelative(c.dueAt)}</span>
                          <button
                            type="button"
                            className="srs-pill-del"
                            onClick={() => void onDeleteCard(c.id)}
                            title="Ausschnitt löschen"
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {studyCards.length === 0 && scores.length > 0 && (
        <div className="srs-tip-banner">
          <Sparkles size={20} />
          <span>
            Wähle oben rechts ein Lied aus und tippe auf <strong>„Notenzeilen automatisch erkennen“</strong> – beim Üben verschwindet dann Schritt für Schritt immer ein weiterer Takt!
          </span>
        </div>
      )}
    </div>
  );
};
