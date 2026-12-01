import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eraser,
  FileText,
  Highlighter,
  ListMusic,
  Maximize2,
  Minimize2,
  Moon,
  MousePointer,
  Pen,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AnnotationItem,
  AnnotationTool,
  CropRect,
  NormalizedPoint,
  ScoreMeta,
  Setlist,
  SheetTheme,
  StrokeAnnotation,
  StudyCard,
  TimeSignature,
} from '../types';
import {
  getPageAnnotations,
  getScorePdfData,
  savePageAnnotations,
  updateScoreMeta,
} from '../db';
import { loadPdfDocument } from '../utils/pdfService';
import { createId } from '../utils/id';
import { createNewStudyCard } from '../utils/srs';
import { detectScoreStaffCards } from '../utils/staffDetector';
import { useViewport } from '../utils/useViewport';
import { displayCardLabel, useI18n } from '../i18n';
import { MetronomeWidget } from './MetronomePanel';
import { metronome } from '../audio/metronomeEngine';

const SHEET_THEME_KEY = 'notesmith-sheet-theme';

export function loadSheetTheme(): SheetTheme {
  try {
    const raw = localStorage.getItem(SHEET_THEME_KEY);
    if (raw === 'light' || raw === 'warm' || raw === 'inverted') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

export function saveSheetTheme(theme: SheetTheme): void {
  try {
    localStorage.setItem(SHEET_THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

function adaptAnnotationColor(color: string, inverted: boolean): string {
  if (!inverted) return color;
  switch (color.toLowerCase()) {
    case '#111827':
      return '#f8fafc';
    case '#dc2626':
      return '#f87171';
    case '#2563eb':
      return '#60a5fa';
    case '#16a34a':
      return '#4ade80';
    default:
      return color;
  }
}

interface SinglePageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  scoreId: string;
  pageNumber: number;
  targetWidth: number;
  targetHeight: number;
  zoom: number;
  sheetTheme: SheetTheme;
  tool: AnnotationTool;
  penColor: string;
  highlightColor: string;
  strokeSizeMultiplier: number;
  pageStudyCards: StudyCard[];
  onCreateCropCard?: (rect: CropRect, label: string) => void;
  onDeleteCropCard?: (id: string) => void;
  onEdgeTap?: (direction: 'prev' | 'next') => void;
}

const SinglePageCanvas: React.FC<SinglePageCanvasProps> = ({
  pdfDoc,
  scoreId,
  pageNumber,
  targetWidth,
  targetHeight,
  zoom,
  sheetTheme,
  tool,
  penColor,
  highlightColor,
  strokeSizeMultiplier,
  pageStudyCards,
  onCreateCropCard,
  onDeleteCropCard,
  onEdgeTap,
}) => {
  const { lang, isEn } = useI18n();
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const annoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const [cssSize, setCssSize] = useState<{ width: number; height: number }>({
    width: 560,
    height: 792,
  });
  const [items, setItems] = useState<AnnotationItem[]>([]);
  const [history, setHistory] = useState<AnnotationItem[][]>([]);
  const activeStrokeRef = useRef<StrokeAnnotation | null>(null);
  const isPointerDownRef = useRef(false);

  const [pendingTextPos, setPendingTextPos] = useState<NormalizedPoint | null>(null);
  const [pendingTextValue, setPendingTextValue] = useState('');

  // Crop selection state for Spaced Repetition snippets
  const cropStartRef = useRef<NormalizedPoint | null>(null);
  const [draftCrop, setDraftCrop] = useState<CropRect | null>(null);
  const [pendingCrop, setPendingCrop] = useState<CropRect | null>(null);
  const [cropLabel, setCropLabel] = useState('');

  const isInverted = sheetTheme === 'inverted';
  const isWarm = sheetTheme === 'warm';

  const cropPresets = isEn
    ? ['Intro', 'Part 1', 'Part 2', 'Trio', 'Solo', 'Ending']
    : ['Intro', '1. Teil', '2. Teil', 'Trio', 'Solo', 'Schluss'];

  // Load saved annotations for this score+page
  useEffect(() => {
    let cancelled = false;
    setPendingTextPos(null);
    setHistory([]);
    void getPageAnnotations(scoreId, pageNumber).then((loaded) => {
      if (!cancelled) {
        setItems(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [scoreId, pageNumber]);

  // Render PDF page sharply at devicePixelRatio
  useEffect(() => {
    let cancelled = false;
    const renderPage = async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const unscaled = page.getViewport({ scale: 1 });
        const scaleW = Math.max(180, targetWidth) / unscaled.width;
        const scaleH = Math.max(220, targetHeight) / unscaled.height;
        const fitScale = Math.min(scaleW, scaleH) * zoom;
        const cssViewport = page.getViewport({ scale: fitScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const renderViewport = page.getViewport({ scale: fitScale * dpr });

        const canvas = pdfCanvasRef.current;
        if (!canvas) return;
        canvas.width = Math.round(renderViewport.width);
        canvas.height = Math.round(renderViewport.height);

        setCssSize({
          width: Math.round(cssViewport.width),
          height: Math.round(cssViewport.height),
        });

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const bg = isWarm ? '#fdf8ec' : '#ffffff';
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const task = page.render({
          canvasContext: ctx,
          viewport: renderViewport,
          background: bg,
        });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          err.name === 'RenderingCancelledException'
        ) {
          return;
        }
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, pageNumber, targetWidth, targetHeight, zoom, isWarm]);

  // Draw annotations onto overlay canvas (adapting ink contrast in Dark Stage mode)
  const redrawAnnotations = useCallback(
    (list: AnnotationItem[], currentStroke: StrokeAnnotation | null) => {
      const canvas = annoCanvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.round(cssSize.width * dpr);
      const targetH = Math.round(cssSize.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const drawSingleItem = (item: AnnotationItem) => {
        ctx.save();
        const renderColor = adaptAnnotationColor(item.color, isInverted);
        if (item.kind === 'pen' || item.kind === 'highlighter') {
          if (item.points.length === 0) {
            ctx.restore();
            return;
          }
          ctx.strokeStyle = renderColor;
          ctx.fillStyle = renderColor;
          ctx.lineWidth = Math.max(1.5, item.width * canvas.width);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          if (item.kind === 'highlighter') {
            ctx.globalAlpha = isInverted ? 0.3 : 0.36;
          }

          if (item.points.length === 1) {
            ctx.beginPath();
            ctx.arc(
              item.points[0].x * canvas.width,
              item.points[0].y * canvas.height,
              ctx.lineWidth / 2,
              0,
              Math.PI * 2
            );
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.moveTo(item.points[0].x * canvas.width, item.points[0].y * canvas.height);
            for (let i = 1; i < item.points.length; i++) {
              ctx.lineTo(item.points[i].x * canvas.width, item.points[i].y * canvas.height);
            }
            ctx.stroke();
          }
        } else if (item.kind === 'text') {
          const pxSize = Math.max(12, Math.round(item.fontSize * canvas.width));
          ctx.font = `700 ${pxSize}px system-ui, -apple-system, sans-serif`;
          ctx.fillStyle = renderColor;
          ctx.textBaseline = 'top';
          const lines = item.text.split('\n');
          lines.forEach((line, idx) => {
            ctx.fillText(
              line,
              item.x * canvas.width,
              item.y * canvas.height + idx * (pxSize * 1.2)
            );
          });
        }
        ctx.restore();
      };

      for (const item of list) {
        drawSingleItem(item);
      }
      if (currentStroke) {
        drawSingleItem(currentStroke);
      }
    },
    [cssSize, isInverted]
  );

  useEffect(() => {
    redrawAnnotations(items, activeStrokeRef.current);
  }, [items, cssSize, isInverted, redrawAnnotations]);

  const persistItems = useCallback(
    (nextItems: AnnotationItem[], pushHistory = true) => {
      if (pushHistory) {
        setHistory((prev) => [...prev.slice(-19), items]);
      }
      setItems(nextItems);
      void savePageAnnotations(scoreId, pageNumber, nextItems);
    },
    [items, pageNumber, scoreId]
  );

  const getNormalizedCoords = (e: React.PointerEvent<HTMLCanvasElement>): NormalizedPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const eraseAt = (pt: NormalizedPoint) => {
    const threshold = 0.028;
    const remaining = items.filter((item) => {
      if (item.kind === 'text') {
        const dx = Math.abs(item.x - pt.x);
        const dy = Math.abs(item.y - pt.y);
        return !(dx < 0.08 && dy < 0.04);
      }
      return !item.points.some(
        (p) => Math.hypot(p.x - pt.x, p.y - pt.y) < Math.max(threshold, item.width * 0.8)
      );
    });
    if (remaining.length !== items.length) {
      persistItems(remaining);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormalizedCoords(e);

    if (tool === 'none') {
      if (onEdgeTap) {
        if (pt.x <= 0.24) {
          onEdgeTap('prev');
        } else if (pt.x >= 0.76) {
          onEdgeTap('next');
        }
      }
      return;
    }

    if (tool === 'text') {
      e.preventDefault();
      setPendingTextPos(pt);
      setPendingTextValue('');
      return;
    }

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    isPointerDownRef.current = true;

    if (tool === 'crop') {
      cropStartRef.current = pt;
      setDraftCrop({ x: pt.x, y: pt.y, w: 0, h: 0 });
      return;
    }

    if (tool === 'eraser') {
      eraseAt(pt);
      return;
    }

    const isHighlighter = tool === 'highlighter';
    const baseWidth = isHighlighter ? 0.022 : 0.0032;
    const stroke: StrokeAnnotation = {
      id: createId(),
      kind: isHighlighter ? 'highlighter' : 'pen',
      color: isHighlighter ? highlightColor : penColor,
      width: baseWidth * strokeSizeMultiplier,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    redrawAnnotations(items, stroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current) return;
    const pt = getNormalizedCoords(e);

    if (tool === 'crop' && cropStartRef.current) {
      const start = cropStartRef.current;
      setDraftCrop({
        x: Number(Math.min(start.x, pt.x).toFixed(4)),
        y: Number(Math.min(start.y, pt.y).toFixed(4)),
        w: Number(Math.abs(pt.x - start.x).toFixed(4)),
        h: Number(Math.abs(pt.y - start.y).toFixed(4)),
      });
      return;
    }

    if (tool === 'eraser') {
      eraseAt(pt);
      return;
    }

    const current = activeStrokeRef.current;
    if (!current) return;
    current.points.push(pt);
    redrawAnnotations(items, current);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (tool === 'crop') {
      if (draftCrop && draftCrop.w >= 0.05 && draftCrop.h >= 0.025) {
        setPendingCrop(draftCrop);
        setCropLabel(
          isEn
            ? `P.${pageNumber} · Section ${pageStudyCards.length + 1}`
            : `S.${pageNumber} · Abschnitt ${pageStudyCards.length + 1}`
        );
      }
      setDraftCrop(null);
      cropStartRef.current = null;
      return;
    }

    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      persistItems([...items, finished]);
    }
  };

  const commitTextAnnotation = () => {
    if (pendingTextPos && pendingTextValue.trim()) {
      persistItems([
        ...items,
        {
          id: createId(),
          kind: 'text',
          color: penColor,
          fontSize: 0.022 * strokeSizeMultiplier,
          x: pendingTextPos.x,
          y: pendingTextPos.y,
          text: pendingTextValue.trim(),
        },
      ]);
    }
    setPendingTextPos(null);
    setPendingTextValue('');
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setItems(previous);
    void savePageAnnotations(scoreId, pageNumber, previous);
  };

  const handleClearPage = () => {
    if (items.length === 0) return;
    const msg = isEn
      ? `Delete all annotations on page ${pageNumber}?`
      : `Alle Notizen auf Seite ${pageNumber} wirklich löschen?`;
    if (window.confirm(msg)) {
      persistItems([]);
    }
  };

  return (
    <div
      className={`sheet-page-frame theme-${sheetTheme}`}
      style={{ width: cssSize.width, height: cssSize.height }}
    >
      <canvas
        ref={pdfCanvasRef}
        className={`pdf-render-canvas ${isInverted ? 'inverted' : ''}`}
        style={{ width: cssSize.width, height: cssSize.height }}
      />
      <canvas
        ref={annoCanvasRef}
        className={`pdf-annotation-canvas tool-${tool}`}
        style={{
          width: cssSize.width,
          height: cssSize.height,
          touchAction: tool === 'none' ? 'pan-x pan-y' : 'none',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      {pendingTextPos && (
        <div
          className="inline-text-editor"
          style={{
            left: `${Math.min(72, pendingTextPos.x * 100)}%`,
            top: `${Math.min(86, pendingTextPos.y * 100)}%`,
          }}
        >
          <input
            type="text"
            autoFocus
            placeholder={
              isEn ? 'Note (e.g. p subito, breath mark)...' : 'Notiz (z.B. p subito, Atemzeichen)...'
            }
            value={pendingTextValue}
            onChange={(e) => setPendingTextValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTextAnnotation();
              if (e.key === 'Escape') setPendingTextPos(null);
            }}
          />
          <button type="button" className="btn-primary btn-xs" onClick={commitTextAnnotation}>
            OK
          </button>
          <button
            type="button"
            className="btn-ghost btn-xs"
            onClick={() => setPendingTextPos(null)}
          >
            ✕
          </button>
        </div>
      )}

      {tool === 'crop' &&
        pageStudyCards.map((card) => (
          <div
            key={card.id}
            className="crop-saved-box"
            style={{
              left: `${card.rect.x * 100}%`,
              top: `${card.rect.y * 100}%`,
              width: `${card.rect.w * 100}%`,
              height: `${card.rect.h * 100}%`,
            }}
          >
            <span className="crop-saved-tag">
              {displayCardLabel(card.label, lang)}
              {onDeleteCropCard && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteCropCard(card.id);
                  }}
                  title={isEn ? 'Remove study snippet' : 'Lern-Ausschnitt entfernen'}
                >
                  ✕
                </button>
              )}
            </span>
          </div>
        ))}

      {draftCrop && (
        <div
          className="crop-draft-box"
          style={{
            left: `${draftCrop.x * 100}%`,
            top: `${draftCrop.y * 100}%`,
            width: `${draftCrop.w * 100}%`,
            height: `${draftCrop.h * 100}%`,
          }}
        />
      )}

      {pendingCrop && (
        <div className="modal-backdrop" onClick={() => setPendingCrop(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>{isEn ? 'Name Study Snippet' : 'Lern-Ausschnitt benennen'}</h2>
            <p className="modal-subtitle">
              {isEn
                ? 'This excerpt will be added straight to your memorization trainer:'
                : 'Dieser Bereich landet sofort in deinem Spaced-Repetition-Trainer:'}
            </p>
            <div className="crop-preset-chips">
              {cropPresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`chip-btn ${cropLabel === preset ? 'selected' : ''}`}
                  onClick={() => setCropLabel(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
            <form
              className="modal-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (onCreateCropCard) {
                  onCreateCropCard(
                    pendingCrop,
                    cropLabel.trim() || (isEn ? 'Snippet' : 'Ausschnitt')
                  );
                }
                setPendingCrop(null);
              }}
            >
              <label>
                <span>{isEn ? 'Label' : 'Bezeichnung'}</span>
                <input
                  type="text"
                  autoFocus
                  required
                  value={cropLabel}
                  onChange={(e) => setCropLabel(e.target.value)}
                />
              </label>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setPendingCrop(null)}
                >
                  {isEn ? 'Cancel' : 'Abbrechen'}
                </button>
                <button type="submit" className="btn-primary">
                  {isEn ? 'Save' : 'Speichern'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {tool !== 'none' && tool !== 'crop' && (history.length > 0 || items.length > 0) && (
        <div className="page-mini-actions">
          <span className="page-badge-mini">
            {isEn ? 'P.' : 'S.'} {pageNumber}
          </span>
          {history.length > 0 && (
            <button
              type="button"
              className="page-action-chip"
              onClick={handleUndo}
              title={
                isEn
                  ? 'Undo last change on this page'
                  : 'Letzte Änderung auf dieser Seite rückgängig machen'
              }
            >
              <RotateCcw size={13} /> {isEn ? 'Undo' : 'Rückgängig'}
            </button>
          )}
          {items.length > 0 && (
            <button
              type="button"
              className="page-action-chip danger"
              onClick={handleClearPage}
              title={
                isEn
                  ? 'Clear all annotations on this page'
                  : 'Alle Markierungen auf dieser Seite entfernen'
              }
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

interface ScoreReaderProps {
  score: ScoreMeta;
  allScoresMap: Map<string, ScoreMeta>;
  activeSetlist?: Setlist | null;
  setlistIndex?: number;
  initialTool?: AnnotationTool;
  studyCards?: StudyCard[];
  onCreateStudyCard?: (card: StudyCard) => Promise<void>;
  onCreateStudyCardsBatch?: (cards: StudyCard[]) => Promise<void>;
  onDeleteStudyCard?: (id: string) => Promise<void>;
  onSelectSetlistIndex?: (newIndex: number) => void;
  onScoreUpdated: (updated: ScoreMeta) => void;
  onBack: () => void;
}

export const ScoreReader: React.FC<ScoreReaderProps> = ({
  score,
  allScoresMap,
  activeSetlist,
  setlistIndex = 0,
  initialTool = 'none',
  studyCards = [],
  onCreateStudyCard,
  onCreateStudyCardsBatch,
  onDeleteStudyCard,
  onSelectSetlistIndex,
  onScoreUpdated,
  onBack,
}) => {
  const { lang, isEn } = useI18n();
  const { isPhone, isCompact } = useViewport();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const readerRootRef = useRef<HTMLDivElement | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [twoPageMode, setTwoPageMode] = useState(() => window.innerWidth >= 1100);
  const [zoom, setZoom] = useState(1);
  const [sheetTheme, setSheetTheme] = useState<SheetTheme>(loadSheetTheme);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [tool, setTool] = useState<AnnotationTool>(() => initialTool);
  const [penColor, setPenColor] = useState('#dc2626');
  const [highlightColor, setHighlightColor] = useState('#facc15');
  const [strokeSizeMultiplier, setStrokeSizeMultiplier] = useState(1);
  const [showSetlistDrawer, setShowSetlistDrawer] = useState(false);
  const [cropToast, setCropToast] = useState<string | null>(null);

  const updateTheme = (next: SheetTheme) => {
    setSheetTheme(next);
    saveSheetTheme(next);
  };

  const penColors = [
    { label: isEn ? 'Red' : 'Rot', value: '#dc2626' },
    { label: isEn ? 'Blue' : 'Blau', value: '#2563eb' },
    { label: isEn ? 'Green' : 'Grün', value: '#16a34a' },
    {
      label:
        sheetTheme === 'inverted'
          ? isEn
            ? 'White (Dark Stage)'
            : 'Weiß (Bühnenmodus)'
          : isEn
            ? 'Black'
            : 'Schwarz',
      value: '#111827',
    },
  ];

  const highlightColors = [
    { label: isEn ? 'Yellow' : 'Gelb', value: '#facc15' },
    { label: isEn ? 'Green' : 'Grün', value: '#4ade80' },
    { label: 'Pink', value: '#f472b6' },
    { label: 'Cyan', value: '#38bdf8' },
  ];

  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(() => ({
    width: Math.max(260, window.innerWidth - 20),
    height: Math.max(300, window.innerHeight - 150),
  }));

  useEffect(() => {
    const updateSize = () => {
      if (stageRef.current) {
        const pad = window.innerWidth < 640 ? 12 : 24;
        setStageSize({
          width: Math.max(220, stageRef.current.clientWidth - pad),
          height: Math.max(240, stageRef.current.clientHeight - pad),
        });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    if (stageRef.current) {
      ro.observe(stageRef.current);
    }
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;

    setLoading(true);
    setError(null);
    setCurrentPage(1);

    metronome.applyScoreSettings(score.bpm, score.timeSignature);

    const load = async () => {
      try {
        const buffer = await getScorePdfData(score.id);
        if (!buffer) {
          throw new Error(
            isEn ? 'PDF data could not be found locally.' : 'PDF-Daten wurden lokal nicht gefunden.'
          );
        }
        const doc = await loadPdfDocument(buffer);
        if (cancelled) {
          await doc.destroy();
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setLoading(false);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : isEn
                ? 'Failed to open PDF.'
                : 'Fehler beim Öffnen des PDFs.'
          );
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (loadedDoc) {
        void loadedDoc.destroy();
      }
    };
  }, [score.id, score.bpm, score.timeSignature, isEn]);

  const totalPages = pdfDoc?.numPages ?? score.pageCount ?? 1;
  const effectiveTwoPage = twoPageMode && !isPhone;
  const pageStep = effectiveTwoPage ? 2 : 1;
  const pageTargetWidth = effectiveTwoPage
    ? Math.floor((stageSize.width - 14) / 2)
    : stageSize.width;

  const canGoPrevPage = currentPage > 1;
  const canGoNextPage = currentPage + pageStep <= totalPages;

  const hasPrevPiece = Boolean(activeSetlist && setlistIndex > 0);
  const hasNextPiece = Boolean(
    activeSetlist && setlistIndex < activeSetlist.items.length - 1
  );

  const goPrev = useCallback(() => {
    if (currentPage > 1) {
      setCurrentPage((p) => Math.max(1, p - pageStep));
    } else if (hasPrevPiece && onSelectSetlistIndex) {
      onSelectSetlistIndex(setlistIndex - 1);
    }
  }, [currentPage, pageStep, hasPrevPiece, onSelectSetlistIndex, setlistIndex]);

  const goNext = useCallback(() => {
    if (currentPage + pageStep <= totalPages) {
      setCurrentPage((p) => Math.min(totalPages, p + pageStep));
    } else if (hasNextPiece && onSelectSetlistIndex) {
      onSelectSetlistIndex(setlistIndex + 1);
    }
  }, [currentPage, pageStep, totalPages, hasNextPiece, onSelectSetlistIndex, setlistIndex]);

  // Keyboard & Bluetooth Foot Pedal Navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'Escape' && tool !== 'none') {
        setTool('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, tool]);

  // Fullscreen state sync & Screen Wake Lock while reading sheet music
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);

    let wakeLock: WakeLockSentinel | null = null;
    const acquireWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Native Android MainActivity also sets FLAG_KEEP_SCREEN_ON
      }
    };
    void acquireWakeLock();
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('visibilitychange', onVisChange);
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
      }
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && readerRootRef.current) {
        await readerRootRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if unsupported
    }
  };

  const handleSaveTempoToScore = async (bpm: number, timeSignature: TimeSignature) => {
    const updated: ScoreMeta = {
      ...score,
      bpm,
      timeSignature,
      updatedAt: Date.now(),
    };
    await updateScoreMeta(updated);
    onScoreUpdated(updated);
  };

  const currentSetlistItem = activeSetlist?.items[setlistIndex];
  const nextSetlistScore =
    activeSetlist && hasNextPiece
      ? allScoresMap.get(activeSetlist.items[setlistIndex + 1].scoreId)
      : undefined;

  return (
    <div className="score-reader-root" ref={readerRootRef}>
      {/* Top Stage Header */}
      <header className="reader-topbar">
        <div className="reader-left">
          <button type="button" className="btn-ghost reader-back-btn" onClick={onBack}>
            <ArrowLeft size={18} />
            <span className="hide-mobile">{isEn ? 'Back' : 'Zurück'}</span>
          </button>

          <div className="reader-title-block">
            <div className="reader-piece-title">
              {activeSetlist && (
                <span className="setlist-pos-badge">
                  #{setlistIndex + 1}/{activeSetlist.items.length}
                </span>
              )}
              <h2>{score.title}</h2>
            </div>
            <div className="reader-piece-sub">
              {score.composer && <span>{score.composer}</span>}
              {currentSetlistItem?.note && (
                <span className="setlist-item-note">
                  · {isEn ? 'Note' : 'Hinweis'}: {currentSetlistItem.note}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: View Controls */}
        <div className="reader-right">
          {activeSetlist && (
            <button
              type="button"
              className={`tool-toggle-btn ${showSetlistDrawer ? 'active' : ''}`}
              onClick={() => setShowSetlistDrawer((v) => !v)}
              title={isEn ? 'Show setlist order' : 'Setlist-Ablauf einblenden'}
            >
              <ListMusic size={18} />
              <span className="hide-tablet">{activeSetlist.name}</span>
            </button>
          )}

          {!isPhone && (
            <button
              type="button"
              className={`tool-toggle-btn ${effectiveTwoPage ? 'active' : ''}`}
              onClick={() => setTwoPageMode((v) => !v)}
              title={
                effectiveTwoPage
                  ? isEn
                    ? 'Single-page view'
                    : 'Einzelseiten-Ansicht'
                  : isEn
                    ? 'Two-page spread'
                    : 'Doppelseiten-Ansicht'
              }
            >
              {effectiveTwoPage ? <Columns2 size={18} /> : <FileText size={18} />}
            </button>
          )}

          <button
            type="button"
            className={`tool-toggle-btn ${sheetTheme === 'warm' ? 'active' : ''}`}
            onClick={() => updateTheme(sheetTheme === 'warm' ? 'light' : 'warm')}
            title={
              isEn
                ? 'Warm sheet paper (reduces glare)'
                : 'Augenfreundliches warmes Notenpapier (gegen Bühnenlicht)'
            }
          >
            <Sparkles size={18} />
          </button>

          <button
            type="button"
            className={`tool-toggle-btn ${sheetTheme === 'inverted' ? 'active' : ''}`}
            onClick={() => updateTheme(sheetTheme === 'inverted' ? 'light' : 'inverted')}
            title={
              isEn
                ? 'Dark Stage Mode: Invert sheet music (no bright white glare)'
                : 'Dunkle Bühne: Notenblatt invertieren (kein grelles Weiß)'
            }
          >
            <Moon size={18} />
            <span className="hide-tablet">{isEn ? 'Invert' : 'Dunkel'}</span>
          </button>

          <div className="zoom-group hide-mobile">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
              title={isEn ? 'Zoom out' : 'Verkleinern'}
            >
              <ZoomOut size={17} />
            </button>
            <button
              type="button"
              className="zoom-reset-btn"
              onClick={() => setZoom(1)}
              title={isEn ? 'Fit to screen' : 'Auf Bildschirmhöhe einpassen'}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.15).toFixed(2)))}
              title={isEn ? 'Zoom in' : 'Vergrößern'}
            >
              <ZoomIn size={17} />
            </button>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleFullscreen}
            title={isEn ? 'Fullscreen mode' : 'Vollbildmodus'}
          >
            {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      </header>

      {/* Annotation Toolbar Bar */}
      <div className="annotation-toolbar">
        <div className="anno-tools-group">
          <button
            type="button"
            className={`anno-btn ${tool === 'none' ? 'selected' : ''}`}
            onClick={() => setTool('none')}
            title={
              isEn
                ? 'Read & turn pages (tap page edges or use foot pedal)'
                : 'Blättern & Lesen (Seitenränder antippen oder Fußpedal nutzen)'
            }
          >
            <MousePointer size={16} />
            <span>{isEn ? 'Read / Turn' : 'Lesen / Blättern'}</span>
          </button>
          <button
            type="button"
            className={`anno-btn ${tool === 'pen' ? 'selected' : ''}`}
            onClick={() => setTool(tool === 'pen' ? 'none' : 'pen')}
          >
            <Pen size={16} />
            <span>{isEn ? 'Pen' : 'Stift'}</span>
          </button>
          <button
            type="button"
            className={`anno-btn ${tool === 'highlighter' ? 'selected' : ''}`}
            onClick={() => setTool(tool === 'highlighter' ? 'none' : 'highlighter')}
          >
            <Highlighter size={16} />
            <span>{isEn ? 'Highlighter' : 'Marker'}</span>
          </button>
          <button
            type="button"
            className={`anno-btn ${tool === 'text' ? 'selected' : ''}`}
            onClick={() => setTool(tool === 'text' ? 'none' : 'text')}
          >
            <Type size={16} />
            <span>{isEn ? 'Text' : 'Text'}</span>
          </button>
          <button
            type="button"
            className={`anno-btn ${tool === 'eraser' ? 'selected' : ''}`}
            onClick={() => setTool(tool === 'eraser' ? 'none' : 'eraser')}
          >
            <Eraser size={16} />
            <span>{isEn ? 'Eraser' : 'Radierer'}</span>
          </button>
          <button
            type="button"
            className={`anno-btn ${tool === 'crop' ? 'selected' : ''}`}
            onClick={() => setTool(tool === 'crop' ? 'none' : 'crop')}
            title={
              isEn
                ? 'Draw study snippet for memorization trainer'
                : 'Lern-Ausschnitt für Spaced Repetition aufziehen'
            }
          >
            <Scissors size={16} />
            <span>{isEn ? 'Snippet' : 'Ausschnitt'}</span>
          </button>
        </div>

        {tool === 'crop' && (
          <div className="anno-options-group">
            <span className="crop-toolbar-hint hide-mobile">
              {isEn ? 'Drag box or:' : 'Rahmen ziehen oder:'}
            </span>
            {onCreateStudyCardsBatch && (
              <button
                type="button"
                className="chip-btn selected"
                onClick={() => {
                  setCropToast(isEn ? 'Detecting staves…' : 'Erkenne Notenzeilen…');
                  void (async () => {
                    const buffer = await getScorePdfData(score.id);
                    if (!buffer) return;
                    const res = await detectScoreStaffCards(score.id, buffer, 1);
                    await onCreateStudyCardsBatch(res.cards);
                    setCropToast(
                      res.usedFallback
                        ? isEn
                          ? `${res.cards.length} sections created!`
                          : `${res.cards.length} Abschnitte erstellt!`
                        : isEn
                          ? `${res.detectedStaffCount} staves detected automatically!`
                          : `${res.detectedStaffCount} Notenzeilen automatisch erkannt!`
                    );
                    window.setTimeout(() => setCropToast(null), 2800);
                  })();
                }}
              >
                <Wand2 size={14} /> {isEn ? 'Auto-detect staves' : 'Notenzeilen erkennen'}
              </button>
            )}
          </div>
        )}

        {(tool === 'pen' || tool === 'text') && (
          <div className="anno-options-group">
            {penColors.map((c) => (
              <button
                key={c.value}
                type="button"
                className={`color-swatch ${penColor === c.value ? 'active' : ''}`}
                style={{
                  backgroundColor: adaptAnnotationColor(c.value, sheetTheme === 'inverted'),
                  border:
                    sheetTheme === 'inverted' && c.value === '#111827'
                      ? '2px solid #64748b'
                      : undefined,
                }}
                onClick={() => setPenColor(c.value)}
                title={c.label}
              />
            ))}
            <div className="stroke-sizes">
              {[
                { label: 'S', mult: 0.75 },
                { label: 'M', mult: 1 },
                { label: 'L', mult: 1.6 },
              ].map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className={`size-chip ${strokeSizeMultiplier === s.mult ? 'active' : ''}`}
                  onClick={() => setStrokeSizeMultiplier(s.mult)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {tool === 'highlighter' && (
          <div className="anno-options-group">
            {highlightColors.map((c) => (
              <button
                key={c.value}
                type="button"
                className={`color-swatch ${highlightColor === c.value ? 'active' : ''}`}
                style={{ backgroundColor: c.value }}
                onClick={() => setHighlightColor(c.value)}
                title={c.label}
              />
            ))}
          </div>
        )}

        <div className="anno-metronome-slot">
          <MetronomeWidget
            activeScore={score}
            onSaveToScore={handleSaveTempoToScore}
            compact={isCompact}
          />
        </div>
      </div>

      {/* Main Sheet Music Stage */}
      <div className="reader-stage" ref={stageRef}>
        {cropToast && <div className="toast-banner">{cropToast}</div>}
        {loading && (
          <div className="reader-status">
            {isEn ? 'Loading sheet music…' : 'Notenblatt wird geladen…'}
          </div>
        )}
        {error && <div className="reader-status error">{error}</div>}

        {!loading && !error && pdfDoc && (
          <div className={`pages-spread ${effectiveTwoPage ? 'two-pages' : 'single-page'}`}>
            <SinglePageCanvas
              pdfDoc={pdfDoc}
              scoreId={score.id}
              pageNumber={currentPage}
              targetWidth={pageTargetWidth}
              targetHeight={stageSize.height}
              zoom={zoom}
              sheetTheme={sheetTheme}
              tool={tool}
              penColor={penColor}
              highlightColor={highlightColor}
              strokeSizeMultiplier={strokeSizeMultiplier}
              pageStudyCards={studyCards.filter(
                (c) => c.scoreId === score.id && c.pageNumber === currentPage
              )}
              onCreateCropCard={(rect, label) => {
                if (!onCreateStudyCard) return;
                const card = createNewStudyCard(score.id, currentPage, label, rect);
                void onCreateStudyCard(card).then(() => {
                  setCropToast(
                    isEn
                      ? `“${displayCardLabel(card.label, lang)}” added to trainer!`
                      : `„${card.label}“ zum Trainer hinzugefügt!`
                  );
                  window.setTimeout(() => setCropToast(null), 2200);
                });
              }}
              onDeleteCropCard={(id) => {
                if (onDeleteStudyCard) void onDeleteStudyCard(id);
              }}
              onEdgeTap={(dir) => (dir === 'prev' ? goPrev() : goNext())}
            />

            {effectiveTwoPage && currentPage + 1 <= totalPages && (
              <SinglePageCanvas
                pdfDoc={pdfDoc}
                scoreId={score.id}
                pageNumber={currentPage + 1}
                targetWidth={pageTargetWidth}
                targetHeight={stageSize.height}
                zoom={zoom}
                sheetTheme={sheetTheme}
                tool={tool}
                penColor={penColor}
                highlightColor={highlightColor}
                strokeSizeMultiplier={strokeSizeMultiplier}
                pageStudyCards={studyCards.filter(
                  (c) => c.scoreId === score.id && c.pageNumber === currentPage + 1
                )}
                onCreateCropCard={(rect, label) => {
                  if (!onCreateStudyCard) return;
                  const card = createNewStudyCard(score.id, currentPage + 1, label, rect);
                  void onCreateStudyCard(card).then(() => {
                    setCropToast(
                      isEn
                        ? `“${displayCardLabel(card.label, lang)}” added to trainer!`
                        : `„${card.label}“ zum Trainer hinzugefügt!`
                    );
                    window.setTimeout(() => setCropToast(null), 2200);
                  });
                }}
                onDeleteCropCard={(id) => {
                  if (onDeleteStudyCard) void onDeleteStudyCard(id);
                }}
                onEdgeTap={(dir) => (dir === 'prev' ? goPrev() : goNext())}
              />
            )}
          </div>
        )}

        {/* Quick Setlist Side Drawer */}
        {activeSetlist && showSetlistDrawer && onSelectSetlistIndex && (
          <aside className="reader-setlist-drawer">
            <div className="drawer-header">
              <strong>{activeSetlist.name}</strong>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowSetlistDrawer(false)}
              >
                ✕
              </button>
            </div>
            <ul className="drawer-piece-list">
              {activeSetlist.items.map((item, idx) => {
                const s = allScoresMap.get(item.scoreId);
                if (!s) return null;
                return (
                  <li key={item.entryId}>
                    <button
                      type="button"
                      className={`drawer-piece-btn ${idx === setlistIndex ? 'current' : ''}`}
                      onClick={() => {
                        onSelectSetlistIndex(idx);
                        setShowSetlistDrawer(false);
                      }}
                    >
                      <span className="drawer-num">{idx + 1}.</span>
                      <span className="drawer-title">
                        {s.title}
                        {item.note && <small>{item.note}</small>}
                      </span>
                      {s.bpm && <span className="drawer-bpm">{s.bpm}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}
      </div>

      {/* Bottom Navigation Footer (Pages + Setlist Piece Stepper) */}
      <footer className="reader-bottombar">
        <button
          type="button"
          className="nav-turn-btn"
          disabled={!canGoPrevPage && !hasPrevPiece}
          onClick={goPrev}
        >
          <ChevronLeft size={19} />
          <span>
            {canGoPrevPage
              ? isPhone
                ? isEn
                  ? 'Prev'
                  : 'Zurück'
                : isEn
                  ? 'Previous page'
                  : 'Vorherige Seite'
              : hasPrevPiece
                ? isPhone
                  ? isEn
                    ? 'Prev piece'
                    : 'Vorh. Stück'
                  : isEn
                    ? 'Previous piece'
                    : 'Vorheriges Stück'
                : isEn
                  ? 'Start'
                  : 'Anfang'}
          </span>
        </button>

        <div className="page-indicator">
          <span>
            {isPhone ? (isEn ? 'P. ' : 'S. ') : isEn ? 'Page ' : 'Seite '}
            <strong>
              {effectiveTwoPage && currentPage + 1 <= totalPages
                ? `${currentPage}–${currentPage + 1}`
                : currentPage}
            </strong>{' '}
            / {totalPages}
          </span>
          {nextSetlistScore && !canGoNextPage && (
            <span className="up-next-hint">
              {isEn ? 'Up next:' : 'Nächstes:'} <strong>{nextSetlistScore.title}</strong>
            </span>
          )}
        </div>

        <button
          type="button"
          className={`nav-turn-btn ${!canGoNextPage && hasNextPiece ? 'next-piece-highlight' : ''}`}
          disabled={!canGoNextPage && !hasNextPiece}
          onClick={goNext}
        >
          <span>
            {canGoNextPage
              ? isPhone
                ? isEn
                  ? 'Next'
                  : 'Weiter'
                : isEn
                  ? 'Next page'
                  : 'Nächste Seite'
              : hasNextPiece
                ? isPhone
                  ? isEn
                    ? 'Next →'
                    : 'Nächstes →'
                  : isEn
                    ? 'Next piece →'
                    : 'Nächstes Stück →'
                : isEn
                  ? 'End'
                  : 'Ende'}
          </span>
          <ChevronRight size={19} />
        </button>
      </footer>
    </div>
  );
};
