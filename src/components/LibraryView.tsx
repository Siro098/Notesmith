import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Edit3,
  FilePlus2,
  FileText,
  FolderPlus,
  Music,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ScoreMeta, Setlist, TimeSignature } from '../types';
import { displayCategoryName, useI18n } from '../i18n';

interface LibraryViewProps {
  scores: ScoreMeta[];
  setlists: Setlist[];
  categories: string[];
  isImporting: boolean;
  importStatusText: string;
  onImportFiles: (files: FileList | File[]) => void;
  onCreateDemoScore: () => void;
  onOpenScore: (score: ScoreMeta) => void;
  onUpdateScore: (updated: ScoreMeta) => void;
  onDeleteScore: (score: ScoreMeta) => void;
  onAddScoreToSetlist: (scoreId: string, setlistId: string) => void;
  onAddCategory: (name: string) => void;
  onDeleteCategory: (name: string) => void;
}

const ALL_FILTER = '__ALL__';

export const LibraryView: React.FC<LibraryViewProps> = ({
  scores,
  setlists,
  categories,
  isImporting,
  importStatusText,
  onImportFiles,
  onCreateDemoScore,
  onOpenScore,
  onUpdateScore,
  onDeleteScore,
  onAddScoreToSetlist,
  onAddCategory,
  onDeleteCategory,
}) => {
  const { lang, isEn } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(ALL_FILTER);
  const [isDragging, setIsDragging] = useState(false);

  // Category creation & deletion UI state
  const [isAddingCat, setIsAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [isEditingCats, setIsEditingCats] = useState(false);

  const [editingScore, setEditingScore] = useState<ScoreMeta | null>(null);
  const [setlistPickerScore, setSetlistPickerScore] = useState<ScoreMeta | null>(null);
  const [addedToast, setAddedToast] = useState<string | null>(null);

  const filteredScores = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scores.filter((s) => {
      const matchesCat =
        selectedCategory === ALL_FILTER || s.category === selectedCategory;
      const localizedCat = displayCategoryName(s.category, lang).toLowerCase();
      const matchesQuery =
        !q ||
        s.title.toLowerCase().includes(q) ||
        s.composer.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        localizedCat.includes(q);
      return matchesCat && matchesQuery;
    });
  }, [scores, search, selectedCategory, lang]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFiles(e.dataTransfer.files);
    }
  };

  const handleQuickAddSetlist = (score: ScoreMeta, sl: Setlist) => {
    onAddScoreToSetlist(score.id, sl.id);
    setSetlistPickerScore(null);
    setAddedToast(
      isEn
        ? `Added “${score.title}” to “${sl.name}”`
        : `„${score.title}“ zu „${sl.name}“ hinzugefügt`
    );
    window.setTimeout(() => setAddedToast(null), 2400);
  };

  const commitNewCategory = () => {
    const trimmed = newCatName.trim();
    if (!trimmed || trimmed.toLowerCase() === 'alle' || trimmed.toLowerCase() === 'all') {
      setNewCatName('');
      setIsAddingCat(false);
      return;
    }
    onAddCategory(trimmed);
    setNewCatName('');
    setIsAddingCat(false);
  };

  const handleRemoveCategory = (cat: string) => {
    const usedCount = scores.filter((s) => s.category === cat).length;
    const shownCat = displayCategoryName(cat, lang);
    const msg =
      usedCount > 0
        ? isEn
          ? `Delete category “${shownCat}”? (${usedCount} ${usedCount === 1 ? 'piece will be' : 'pieces will be'} set to “Uncategorized”; the PDFs remain safe.)`
          : `Kategorie „${shownCat}“ löschen? (${usedCount} ${usedCount === 1 ? 'Stück wird' : 'Stücke werden'} auf „Ohne Kategorie“ gesetzt, die PDFs bleiben erhalten.)`
        : isEn
          ? `Really delete category “${shownCat}”?`
          : `Kategorie „${shownCat}“ wirklich löschen?`;
    if (window.confirm(msg)) {
      if (selectedCategory === cat) {
        setSelectedCategory(ALL_FILTER);
      }
      onDeleteCategory(cat);
    }
  };

  return (
    <div
      className={`view-container ${isDragging ? 'drag-active' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {addedToast && <div className="toast-banner">{addedToast}</div>}

      {/* Header Row */}
      <div className="section-header">
        <div>
          <h1>{isEn ? 'Sheet Music Library' : 'Notenarchiv'}</h1>
          <p className="section-subtitle">
            {isEn
              ? `${scores.length} ${scores.length === 1 ? 'piece' : 'pieces'} stored locally on this device`
              : `${scores.length} ${scores.length === 1 ? 'Musikstück' : 'Musikstücke'} lokal auf diesem Gerät gespeichert`}
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={isImporting}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={18} />
            <span>
              {isImporting
                ? importStatusText || (isEn ? 'Importing…' : 'Importiere…')
                : isEn
                  ? 'Import PDFs'
                  : 'PDFs importieren'}
            </span>
          </button>
        </div>
      </div>

      {/* Search & Custom Category Filter Bar */}
      <div className="filter-bar">
        {scores.length > 0 && (
          <div className="search-box">
            <Search size={17} />
            <input
              type="search"
              placeholder={
                isEn ? 'Search title or composer/arranger…' : 'Titel oder Komponist/Arrangeur suchen…'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        )}

        <div className="category-chips">
          <button
            type="button"
            className={`chip-btn ${selectedCategory === ALL_FILTER ? 'selected' : ''}`}
            onClick={() => setSelectedCategory(ALL_FILTER)}
          >
            {isEn ? 'All' : 'Alle'}
          </button>

          {categories.map((cat) => (
            <div
              key={cat}
              className={`chip-btn-group ${selectedCategory === cat ? 'selected' : ''} ${isEditingCats ? 'editing' : ''}`}
            >
              <button
                type="button"
                className="chip-main-tap"
                onClick={() => setSelectedCategory(cat)}
              >
                {displayCategoryName(cat, lang)}
              </button>
              {isEditingCats && (
                <button
                  type="button"
                  className="chip-delete-btn"
                  onClick={() => handleRemoveCategory(cat)}
                  title={
                    isEn
                      ? `Delete category “${displayCategoryName(cat, lang)}”`
                      : `Kategorie „${displayCategoryName(cat, lang)}“ löschen`
                  }
                >
                  <X size={13} />
                </button>
              )}
            </div>
          ))}

          {isAddingCat ? (
            <form
              className="inline-cat-form"
              onSubmit={(e) => {
                e.preventDefault();
                commitNewCategory();
              }}
            >
              <input
                type="text"
                autoFocus
                placeholder={isEn ? 'Category name…' : 'Kategoriename…'}
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIsAddingCat(false);
                    setNewCatName('');
                  }
                }}
              />
              <button type="submit" className="cat-form-ok" title={isEn ? 'Add' : 'Hinzufügen'}>
                <Check size={15} />
              </button>
              <button
                type="button"
                className="cat-form-cancel"
                onClick={() => {
                  setIsAddingCat(false);
                  setNewCatName('');
                }}
                title={isEn ? 'Cancel' : 'Abbrechen'}
              >
                <X size={15} />
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="chip-btn chip-action"
              onClick={() => setIsAddingCat(true)}
            >
              <Plus size={14} /> {isEn ? 'Category' : 'Kategorie'}
            </button>
          )}

          {categories.length > 0 && (
            <button
              type="button"
              className={`chip-btn chip-manage ${isEditingCats ? 'active-manage' : ''}`}
              onClick={() => setIsEditingCats((v) => !v)}
              title={isEn ? 'Manage categories' : 'Kategorien zum Löschen ein-/ausblenden'}
            >
              <Settings2 size={14} />
              {isEditingCats ? (isEn ? 'Done' : 'Fertig') : isEn ? 'Edit' : 'Bearbeiten'}
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {scores.length === 0 ? (
        <div className="empty-dropzone" onClick={() => fileInputRef.current?.click()}>
          <div className="empty-icon-circle">
            <FilePlus2 size={36} />
          </div>
          <h2>
            {isEn ? 'Your digital music folder is empty' : 'Deine digitale Notenmappe ist noch leer'}
          </h2>
          <p>
            {isEn
              ? 'Drag & drop your sheet music PDFs here or tap the button to import multiple PDFs at once. Everything stays 100% ad-free and offline on your device.'
              : 'Ziehe deine Noten-PDFs einfach hierher oder tippe auf den Button, um beliebig viele PDFs auf einmal zu importieren. Alles bleibt 100 % werbefrei und offline auf deinem Gerät.'}
          </p>
          <div className="empty-actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={18} /> {isEn ? 'Select PDF files' : 'PDF-Dateien auswählen'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={onCreateDemoScore}
            >
              <Sparkles size={18} />{' '}
              {isEn ? 'Generate demo march to try out' : 'Beispiel-Marsch zum Testen erzeugen'}
            </button>
          </div>
        </div>
      ) : filteredScores.length === 0 ? (
        <div className="empty-filtered">
          <Music size={28} />
          <p>
            {isEn
              ? 'No pieces found for this search or category.'
              : 'Keine Stücke für diese Suche oder Kategorie gefunden.'}
          </p>
        </div>
      ) : (
        <div className="scores-grid">
          {filteredScores.map((score) => (
            <article key={score.id} className="score-card">
              <div
                className="score-thumb"
                onClick={() => onOpenScore(score)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onOpenScore(score);
                }}
              >
                {score.thumbnailDataUrl ? (
                  <img src={score.thumbnailDataUrl} alt={score.title} loading="lazy" />
                ) : (
                  <div className="score-thumb-placeholder">
                    <FileText size={36} />
                  </div>
                )}
                <span className="page-count-pill">
                  {score.pageCount}{' '}
                  {isEn
                    ? score.pageCount === 1
                      ? 'page'
                      : 'pages'
                    : score.pageCount === 1
                      ? 'Seite'
                      : 'Seiten'}
                </span>
                {score.bpm && (
                  <span className="bpm-pill">
                    ♩ = {score.bpm} {score.timeSignature ? `(${score.timeSignature})` : ''}
                  </span>
                )}
              </div>

              <div className="score-card-body">
                <div className="score-card-meta" onClick={() => onOpenScore(score)}>
                  {score.category && (
                    <span className="score-category-tag">
                      {displayCategoryName(score.category, lang)}
                    </span>
                  )}
                  <h3 title={score.title}>{score.title}</h3>
                  {score.composer && <p className="score-composer">{score.composer}</p>}
                </div>

                <div className="score-card-actions">
                  <button
                    type="button"
                    className="icon-action-btn"
                    title={isEn ? 'Add to setlist' : 'Zu einer Setlist hinzufügen'}
                    onClick={() => setSetlistPickerScore(score)}
                  >
                    <FolderPlus size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-action-btn"
                    title={isEn ? 'Edit details & tempo' : 'Details & Tempo bearbeiten'}
                    onClick={() => setEditingScore({ ...score })}
                  >
                    <Edit3 size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-action-btn danger"
                    title={isEn ? 'Delete from library' : 'Aus Archiv löschen'}
                    onClick={() => {
                      const confirmMsg = isEn
                        ? `Delete “${score.title}” including all annotations?`
                        : `„${score.title}“ inklusive aller Markierungen wirklich löschen?`;
                      if (window.confirm(confirmMsg)) {
                        onDeleteScore(score);
                      }
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editingScore && (
        <div className="modal-backdrop" onClick={() => setEditingScore(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>{isEn ? 'Edit Piece Details' : 'Stück-Details bearbeiten'}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateScore(editingScore);
                setEditingScore(null);
              }}
              className="modal-form"
            >
              <label>
                <span>{isEn ? 'Title' : 'Titel'}</span>
                <input
                  type="text"
                  required
                  value={editingScore.title}
                  onChange={(e) =>
                    setEditingScore({ ...editingScore, title: e.target.value })
                  }
                />
              </label>

              <label>
                <span>{isEn ? 'Composer / Arranger' : 'Komponist / Arrangeur'}</span>
                <input
                  type="text"
                  placeholder={isEn ? 'e.g. John Philip Sousa' : 'z.B. Kurt Gäble / Ernst Mosch'}
                  value={editingScore.composer}
                  onChange={(e) =>
                    setEditingScore({ ...editingScore, composer: e.target.value })
                  }
                />
              </label>

              <div className="form-row-2">
                <label>
                  <span>{isEn ? 'Category' : 'Kategorie'}</span>
                  <select
                    value={editingScore.category}
                    onChange={(e) =>
                      setEditingScore({ ...editingScore, category: e.target.value })
                    }
                  >
                    <option value="">{isEn ? 'Uncategorized' : 'Ohne Kategorie'}</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {displayCategoryName(cat, lang)}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>{isEn ? 'Default Tempo (BPM)' : 'Standard-Tempo (BPM)'}</span>
                  <input
                    type="number"
                    min={30}
                    max={260}
                    placeholder={isEn ? 'e.g. 116' : 'z.B. 116'}
                    value={editingScore.bpm ?? ''}
                    onChange={(e) =>
                      setEditingScore({
                        ...editingScore,
                        bpm: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                  />
                </label>
              </div>

              <label>
                <span>{isEn ? 'Metronome Time Signature' : 'Taktart für Metronom'}</span>
                <select
                  value={editingScore.timeSignature ?? '4/4'}
                  onChange={(e) =>
                    setEditingScore({
                      ...editingScore,
                      timeSignature: e.target.value as TimeSignature,
                    })
                  }
                >
                  <option value="4/4">4/4</option>
                  <option value="3/4">3/4</option>
                  <option value="2/4">2/4</option>
                  <option value="2/2">
                    {isEn ? '2/2 (Cut time / March)' : '2/2 (Alla breve / Marsch)'}
                  </option>
                  <option value="6/8">6/8</option>
                  <option value="5/4">5/4</option>
                  <option value="1/4">{isEn ? 'No accent' : 'Ohne Akzent'}</option>
                </select>
              </label>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setEditingScore(null)}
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

      {/* Add to Setlist Modal */}
      {setlistPickerScore && (
        <div className="modal-backdrop" onClick={() => setSetlistPickerScore(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>{isEn ? 'Add to Setlist' : 'Zu Setlist hinzufügen'}</h2>
            <p className="modal-subtitle">
              {isEn ? (
                <>
                  Choose a setlist for <strong>“{setlistPickerScore.title}”</strong>:
                </>
              ) : (
                <>
                  Wähle eine Setlist für <strong>„{setlistPickerScore.title}“</strong>:
                </>
              )}
            </p>
            {setlists.length === 0 ? (
              <p className="empty-hint">
                {isEn
                  ? 'You have not created a setlist yet. Switch to the “Setlists” tab above to create one.'
                  : 'Du hast noch keine Setlist angelegt. Wechsle oben zum Reiter „Setlists“, um eine Auftrittsmappe zu erstellen.'}
              </p>
            ) : (
              <div className="setlist-pick-list">
                {setlists.map((sl) => (
                  <button
                    key={sl.id}
                    type="button"
                    className="setlist-pick-item"
                    onClick={() => handleQuickAddSetlist(setlistPickerScore, sl)}
                  >
                    <div>
                      <strong>{sl.name}</strong>
                      <span>
                        {sl.items.length}{' '}
                        {isEn
                          ? sl.items.length === 1
                            ? 'piece'
                            : 'pieces'
                          : sl.items.length === 1
                            ? 'Stück'
                            : 'Stücke'}
                      </span>
                    </div>
                    <span className="plus-badge">{isEn ? '+ Add' : '+ Hinzufügen'}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="modal-footer">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setSetlistPickerScore(null)}
              >
                {isEn ? 'Close' : 'Schließen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
