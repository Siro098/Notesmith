import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  ListMusic,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ScoreMeta, Setlist, SetlistItem } from '../types';
import { createId } from '../utils/id';

interface SetlistsViewProps {
  setlists: Setlist[];
  scores: ScoreMeta[];
  scoresMap: Map<string, ScoreMeta>;
  onSaveSetlist: (setlist: Setlist) => void;
  onDeleteSetlist: (id: string) => void;
  onStartSetlist: (setlist: Setlist, startIndex: number) => void;
}

export const SetlistsView: React.FC<SetlistsViewProps> = ({
  setlists,
  scores,
  scoresMap,
  onSaveSetlist,
  onDeleteSetlist,
  onStartSetlist,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => setlists[0]?.id ?? null
  );
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [showAddPieceModal, setShowAddPieceModal] = useState(false);
  const [pieceSearch, setPieceSearch] = useState('');

  const activeSetlist = useMemo(
    () => setlists.find((s) => s.id === selectedId) ?? setlists[0] ?? null,
    [setlists, selectedId]
  );

  const filteredLibraryScores = useMemo(() => {
    const q = pieceSearch.trim().toLowerCase();
    if (!q) return scores;
    return scores.filter(
      (s) =>
        s.title.toLowerCase().includes(q) || s.composer.toLowerCase().includes(q)
    );
  }, [scores, pieceSearch]);

  const handleCreateSetlist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created: Setlist = {
      id: createId(),
      name: newName.trim(),
      description: newDesc.trim(),
      eventDate: newDate || undefined,
      items: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onSaveSetlist(created);
    setSelectedId(created.id);
    setNewName('');
    setNewDate('');
    setNewDesc('');
    setShowCreateModal(false);
  };

  const addScoreToActive = (scoreId: string) => {
    if (!activeSetlist) return;
    const nextItem: SetlistItem = {
      entryId: createId(),
      scoreId,
    };
    onSaveSetlist({
      ...activeSetlist,
      items: [...activeSetlist.items, nextItem],
    });
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    if (!activeSetlist) return;
    const target = index + delta;
    if (target < 0 || target >= activeSetlist.items.length) return;
    const copy = [...activeSetlist.items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onSaveSetlist({ ...activeSetlist, items: copy });
  };

  const removeItem = (entryId: string) => {
    if (!activeSetlist) return;
    onSaveSetlist({
      ...activeSetlist,
      items: activeSetlist.items.filter((i) => i.entryId !== entryId),
    });
  };

  const updateItemNote = (entryId: string, note: string) => {
    if (!activeSetlist) return;
    onSaveSetlist({
      ...activeSetlist,
      items: activeSetlist.items.map((item) =>
        item.entryId === entryId ? { ...item, note } : item
      ),
    });
  };

  return (
    <div className="view-container">
      <div className="section-header">
        <div>
          <h1>Setlists & Auftrittsmappen</h1>
          <p className="section-subtitle">
            Stelle Programme für Konzerte, Festzüge oder Proben zusammen und blättere nahtlos durch alle Stücke
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          onClick={() => setShowCreateModal(true)}
        >
          <Plus size={18} />
          <span>Neue Setlist</span>
        </button>
      </div>

      {setlists.length === 0 ? (
        <div className="empty-dropzone" onClick={() => setShowCreateModal(true)}>
          <div className="empty-icon-circle">
            <ListMusic size={36} />
          </div>
          <h2>Noch keine Setlist erstellt</h2>
          <p>
            Lege z. B. eine Mappe für das „Frühjahrskonzert“, „Schützenfest“ oder die nächste „Musikprobe“ an, um deine PDFs in der richtigen Reihenfolge griffbereit zu haben.
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={(e) => {
              e.stopPropagation();
              setShowCreateModal(true);
            }}
          >
            <Plus size={18} /> Erste Setlist anlegen
          </button>
        </div>
      ) : (
        <div className="setlists-workspace">
          {/* Left Column: Setlist List */}
          <aside className="setlists-sidebar">
            {setlists.map((sl) => {
              const isSelected = activeSetlist?.id === sl.id;
              return (
                <button
                  key={sl.id}
                  type="button"
                  className={`setlist-nav-card ${isSelected ? 'active' : ''}`}
                  onClick={() => setSelectedId(sl.id)}
                >
                  <div className="setlist-nav-top">
                    <strong>{sl.name}</strong>
                    <span className="count-pill">{sl.items.length}</span>
                  </div>
                  {sl.eventDate && (
                    <span className="setlist-date">
                      <Calendar size={13} />{' '}
                      {new Date(sl.eventDate).toLocaleDateString('de-DE')}
                    </span>
                  )}
                  {sl.description && (
                    <p className="setlist-desc-preview">{sl.description}</p>
                  )}
                </button>
              );
            })}
          </aside>

          {/* Right Column: Active Setlist Detail */}
          {activeSetlist && (
            <section className="setlist-detail-card">
              <div className="setlist-detail-header">
                <div>
                  <h2>{activeSetlist.name}</h2>
                  <div className="setlist-detail-meta">
                    {activeSetlist.eventDate && (
                      <span>
                        Termin:{' '}
                        {new Date(activeSetlist.eventDate).toLocaleDateString('de-DE')}
                      </span>
                    )}
                    {activeSetlist.description && (
                      <span>{activeSetlist.description}</span>
                    )}
                  </div>
                </div>

                <div className="setlist-detail-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowAddPieceModal(true)}
                  >
                    <Plus size={17} /> Stücke hinzufügen
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={activeSetlist.items.length === 0}
                    onClick={() => onStartSetlist(activeSetlist, 0)}
                  >
                    <Play size={17} fill="currentColor" /> Auftritt starten
                  </button>
                  <button
                    type="button"
                    className="icon-action-btn danger"
                    title="Setlist löschen"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Setlist „${activeSetlist.name}“ löschen? (Die Noten-PDFs bleiben im Archiv erhalten.)`
                        )
                      ) {
                        onDeleteSetlist(activeSetlist.id);
                      }
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>

              {activeSetlist.items.length === 0 ? (
                <div className="setlist-empty-items">
                  <p>Diese Setlist enthält noch keine Musikstücke.</p>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowAddPieceModal(true)}
                  >
                    <Plus size={16} /> Jetzt Stücke aus dem Archiv wählen
                  </button>
                </div>
              ) : (
                <ol className="setlist-items-list">
                  {activeSetlist.items.map((item, idx) => {
                    const score = scoresMap.get(item.scoreId);
                    if (!score) return null;
                    return (
                      <li key={item.entryId} className="setlist-row">
                        <span className="setlist-order-num">{idx + 1}</span>

                        <div
                          className="setlist-row-main"
                          onClick={() => onStartSetlist(activeSetlist, idx)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') onStartSetlist(activeSetlist, idx);
                          }}
                        >
                          <div className="setlist-row-title">
                            <strong>{score.title}</strong>
                            {score.category && (
                              <span className="score-category-tag">{score.category}</span>
                            )}
                            {score.bpm && (
                              <span className="row-bpm-tag">♩ = {score.bpm}</span>
                            )}
                          </div>
                          <span className="setlist-row-sub">
                            {score.composer ? `${score.composer} · ` : ''}
                            {score.pageCount} {score.pageCount === 1 ? 'Seite' : 'Seiten'}
                          </span>
                        </div>

                        <input
                          type="text"
                          className="setlist-note-input"
                          placeholder="Notiz (z.B. Zugabe, ohne Wdh.)"
                          value={item.note ?? ''}
                          onChange={(e) => updateItemNote(item.entryId, e.target.value)}
                        />

                        <div className="setlist-row-controls">
                          <button
                            type="button"
                            className="icon-mini-btn"
                            disabled={idx === 0}
                            onClick={() => moveItem(idx, -1)}
                            title="Nach oben"
                          >
                            <ChevronUp size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-mini-btn"
                            disabled={idx === activeSetlist.items.length - 1}
                            onClick={() => moveItem(idx, 1)}
                            title="Nach unten"
                          >
                            <ChevronDown size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-mini-btn danger"
                            onClick={() => removeItem(item.entryId)}
                            title="Aus Setlist entfernen"
                          >
                            <X size={16} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          )}
        </div>
      )}

      {/* Create Setlist Modal */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Neue Setlist erstellen</h2>
            <form onSubmit={handleCreateSetlist} className="modal-form">
              <label>
                <span>Name der Setlist</span>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="z.B. Frühjahrskonzert 2027 oder Schützenfest"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </label>

              <label>
                <span>Datum (optional)</span>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                />
              </label>

              <label>
                <span>Beschreibung / Infos (optional)</span>
                <input
                  type="text"
                  placeholder="z.B. Treffpunkt 18:30 Uhr in Uniform"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              </label>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setShowCreateModal(false)}
                >
                  Abbrechen
                </button>
                <button type="submit" className="btn-primary">
                  Erstellen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Pieces Picker Modal */}
      {showAddPieceModal && activeSetlist && (
        <div className="modal-backdrop" onClick={() => setShowAddPieceModal(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-row">
              <h2>Stücke zu „{activeSetlist.name}“ hinzufügen</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowAddPieceModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            {scores.length === 0 ? (
              <p className="empty-hint">
                Importiere zuerst PDF-Noten im Reiter „Notenarchiv“.
              </p>
            ) : (
              <>
                <div className="search-box modal-search">
                  <Search size={16} />
                  <input
                    type="search"
                    placeholder="Im Archiv suchen…"
                    value={pieceSearch}
                    onChange={(e) => setPieceSearch(e.target.value)}
                  />
                </div>

                <div className="picker-list">
                  {filteredLibraryScores.map((s) => {
                    const countInList = activeSetlist.items.filter(
                      (i) => i.scoreId === s.id
                    ).length;
                    return (
                      <div key={s.id} className="picker-item">
                        <div>
                          <strong>{s.title}</strong>
                          <span>
                            {s.category || 'Ohne Kategorie'}
                            {s.composer ? ` · ${s.composer}` : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => addScoreToActive(s.id)}
                        >
                          <Plus size={15} />
                          {countInList > 0
                            ? `Nochmal (${countInList}× drin)`
                            : 'Hinzufügen'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <div className="modal-footer">
              <button
                type="button"
                className="btn-primary"
                onClick={() => setShowAddPieceModal(false)}
              >
                Fertig
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
