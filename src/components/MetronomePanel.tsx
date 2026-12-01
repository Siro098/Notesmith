import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Play,
  Square,
  Volume2,
  VolumeX,
  Hand,
  Save,
  Minus,
  Plus,
  Music2,
  X,
} from 'lucide-react';
import { metronome, MetronomeSound, MetronomeState } from '../audio/metronomeEngine';
import { ScoreMeta, TimeSignature } from '../types';
import { useI18n } from '../i18n';

const TIME_SIGNATURES: TimeSignature[] = ['4/4', '3/4', '2/4', '2/2', '6/8', '5/4', '1/4'];

interface MetronomePanelProps {
  activeScore?: ScoreMeta | null;
  onSaveToScore?: (bpm: number, timeSignature: TimeSignature) => void;
  compact?: boolean;
}

export const MetronomeWidget: React.FC<MetronomePanelProps> = ({
  activeScore,
  onSaveToScore,
  compact = false,
}) => {
  const { isEn } = useI18n();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<MetronomeState>(() => metronome.getState());
  const [expanded, setExpanded] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  const tempoPresets = [
    { label: 'Largo', bpm: 52 },
    { label: 'Adagio', bpm: 72 },
    { label: 'Andante', bpm: 92 },
    { label: isEn ? 'March' : 'Marsch', bpm: 116 },
    { label: 'Polka', bpm: 126 },
    { label: 'Allegro', bpm: 144 },
    { label: 'Presto', bpm: 176 },
  ];

  useEffect(() => {
    return metronome.subscribe(setState);
  }, []);

  const updatePopoverPosition = useCallback(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const width = Math.min(350, vw - margin * 2);
    const el = wrapperRef.current;

    if (!el) {
      setPopoverStyle({
        position: 'fixed',
        top: 68,
        left: Math.max(margin, Math.round((vw - width) / 2)),
        width,
      });
      return;
    }

    const rect = el.getBoundingClientRect();
    const idealLeft = rect.right - width;
    const clampedLeft = Math.min(vw - width - margin, Math.max(margin, Math.round(idealLeft)));
    const top = Math.min(vh - 220, Math.max(margin, Math.round(rect.bottom + 10)));

    setPopoverStyle({
      position: 'fixed',
      top,
      left: clampedLeft,
      width,
      maxHeight: `${Math.max(240, vh - top - margin)}px`,
    });
  }, []);

  useEffect(() => {
    if (!expanded) return;
    updatePopoverPosition();
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
    };
  }, [expanded, updatePopoverPosition]);

  const handleSaveTempo = () => {
    if (!onSaveToScore) return;
    onSaveToScore(state.bpm, state.timeSignature);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="metronome-widget-wrapper" ref={wrapperRef}>
      <div className={`metronome-pill ${state.isPlaying ? 'is-playing' : ''}`}>
        <button
          type="button"
          className={`metro-play-btn ${state.isPlaying ? 'active' : ''}`}
          onClick={() => metronome.toggle()}
          title={
            state.isPlaying
              ? isEn
                ? 'Stop metronome'
                : 'Metronom stoppen'
              : isEn
                ? 'Start metronome'
                : 'Metronom starten'
          }
        >
          {state.isPlaying ? (
            <Square size={15} fill="currentColor" />
          ) : (
            <Play size={15} fill="currentColor" />
          )}
        </button>

        <button
          type="button"
          className="metro-pill-info"
          onClick={() => setExpanded((prev) => !prev)}
          title={isEn ? 'Open metronome settings' : 'Metronom-Einstellungen öffnen'}
        >
          <span className="metro-bpm-readout">{state.bpm}</span>
          <span className="metro-unit">BPM · {state.timeSignature}</span>
          <span className="metro-dots" aria-hidden="true">
            {Array.from({ length: state.beatsPerBar }).map((_, idx) => {
              const isActive = state.isPlaying && state.currentBeat === idx;
              const isAccent = idx === 0 && state.timeSignature !== '1/4';
              return (
                <span
                  key={idx}
                  className={`metro-dot ${isActive ? (isAccent ? 'flash-accent' : 'flash') : ''}`}
                />
              );
            })}
          </span>
        </button>

        {!compact && (
          <div className="metro-quick-step">
            <button
              type="button"
              className="icon-mini-btn"
              onClick={() => metronome.setBpm(state.bpm - 2)}
              title="-2 BPM"
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="icon-mini-btn"
              onClick={() => metronome.setBpm(state.bpm + 2)}
              title="+2 BPM"
            >
              <Plus size={14} />
            </button>
          </div>
        )}
      </div>

      {expanded &&
        createPortal(
          <>
            <div
              className="metro-click-away"
              onClick={() => setExpanded(false)}
              aria-hidden="true"
            />
            <div
              className="metronome-popover"
              style={popoverStyle}
              role="dialog"
              aria-label={isEn ? 'Metronome' : 'Metronom'}
            >
              <div className="metro-popover-header">
                <div className="metro-popover-title">
                  <Music2 size={18} />
                  <span>{isEn ? 'Metronome' : 'Metronom'}</span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setExpanded(false)}
                  aria-label={isEn ? 'Close' : 'Schließen'}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Visual Beat Bar */}
              <div className="metro-visual-bar">
                {Array.from({ length: state.beatsPerBar }).map((_, idx) => {
                  const isActive = state.isPlaying && state.currentBeat === idx;
                  const isAccent = idx === 0 && state.timeSignature !== '1/4';
                  return (
                    <div
                      key={idx}
                      className={`metro-beat-orb ${isActive ? (isAccent ? 'active-accent' : 'active') : ''}`}
                    >
                      {idx + 1}
                    </div>
                  );
                })}
              </div>

              {/* Big BPM Control */}
              <div className="metro-bpm-controls">
                <button
                  type="button"
                  className="btn-step"
                  onClick={() => metronome.setBpm(state.bpm - 5)}
                >
                  -5
                </button>
                <button
                  type="button"
                  className="btn-step"
                  onClick={() => metronome.setBpm(state.bpm - 1)}
                >
                  -1
                </button>
                <div className="metro-big-number">
                  <strong>{state.bpm}</strong>
                  <span>BPM</span>
                </div>
                <button
                  type="button"
                  className="btn-step"
                  onClick={() => metronome.setBpm(state.bpm + 1)}
                >
                  +1
                </button>
                <button
                  type="button"
                  className="btn-step"
                  onClick={() => metronome.setBpm(state.bpm + 5)}
                >
                  +5
                </button>
              </div>

              <input
                type="range"
                min={30}
                max={260}
                value={state.bpm}
                onChange={(e) => metronome.setBpm(Number(e.target.value))}
                className="metro-slider"
              />

              {/* Presets */}
              <div className="metro-presets">
                {tempoPresets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={`chip-btn ${Math.abs(state.bpm - p.bpm) <= 2 ? 'selected' : ''}`}
                    onClick={() => metronome.setBpm(p.bpm)}
                  >
                    {p.label} ({p.bpm})
                  </button>
                ))}
              </div>

              {/* Primary Actions: Play & Tap */}
              <div className="metro-main-actions">
                <button
                  type="button"
                  className={`btn-primary metro-start-large ${state.isPlaying ? 'is-running' : ''}`}
                  onClick={() => metronome.toggle()}
                >
                  {state.isPlaying ? (
                    <>
                      <Square size={18} fill="currentColor" /> {isEn ? 'Stop' : 'Stopp'}
                    </>
                  ) : (
                    <>
                      <Play size={18} fill="currentColor" /> Start
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="btn-secondary metro-tap-btn"
                  onClick={() => metronome.tap()}
                >
                  <Hand size={18} /> {isEn ? 'Tap Tempo' : 'Tap-Tempo'}
                </button>
              </div>

              {/* Time Signature */}
              <div className="metro-section">
                <label className="metro-label">{isEn ? 'Time Signature' : 'Taktart'}</label>
                <div className="metro-ts-grid">
                  {TIME_SIGNATURES.map((ts) => (
                    <button
                      key={ts}
                      type="button"
                      className={`chip-btn ${state.timeSignature === ts ? 'selected' : ''}`}
                      onClick={() => metronome.setTimeSignature(ts)}
                    >
                      {ts === '2/2'
                        ? '2/2 (Alla breve)'
                        : ts === '1/4'
                          ? isEn
                            ? 'No accent'
                            : 'Ohne Akzent'
                          : ts}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sound & Subdivision */}
              <div className="metro-section">
                <label className="metro-label">{isEn ? 'Sound & Mode' : 'Klang & Modus'}</label>
                <div className="metro-sound-row">
                  {(
                    [
                      {
                        id: 'wood',
                        label: isEn ? 'Woodblock' : 'Holzklick',
                        icon: <Volume2 size={15} />,
                      },
                      {
                        id: 'digital',
                        label: 'Digital',
                        icon: <Volume2 size={15} />,
                      },
                      {
                        id: 'mute',
                        label: isEn ? 'Visual only (Stage)' : 'Nur Licht (Auftritt)',
                        icon: <VolumeX size={15} />,
                      },
                    ] as Array<{ id: MetronomeSound; label: string; icon: React.ReactNode }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`chip-btn ${state.sound === opt.id ? 'selected' : ''}`}
                      onClick={() => metronome.setSound(opt.id)}
                    >
                      {opt.icon} {opt.label}
                    </button>
                  ))}
                </div>

                {state.timeSignature !== '6/8' && (
                  <label className="metro-checkbox-row">
                    <input
                      type="checkbox"
                      checked={state.subdivideEighths}
                      onChange={(e) => metronome.setSubdivideEighths(e.target.checked)}
                    />
                    <span>
                      {isEn ? 'Click eighth-note subdivisions' : 'Achtel-Unterteilung mitklicken'}
                    </span>
                  </label>
                )}
              </div>

              {activeScore && onSaveToScore && (
                <button
                  type="button"
                  className="btn-outline full-width"
                  onClick={handleSaveTempo}
                >
                  <Save size={16} />
                  {savedNotice
                    ? isEn
                      ? 'Tempo saved to piece!'
                      : 'Tempo im Stück gespeichert!'
                    : isEn
                      ? `Save ${state.bpm} BPM (${state.timeSignature}) for “${activeScore.title}”`
                      : `${state.bpm} BPM (${state.timeSignature}) für „${activeScore.title}“ merken`}
                </button>
              )}
            </div>
          </>,
          document.body
        )}
    </div>
  );
};
