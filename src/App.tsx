import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Brain,
  ChevronDown,
  ChevronUp,
  Coffee,
  Download,
  ExternalLink,
  FileCode2,
  Globe,
  HardDrive,
  Heart,
  Info,
  ListMusic,
  Scale,
  ShieldCheck,
  Smartphone,
  UploadCloud,
} from 'lucide-react';
import { AnnotationTool, ScoreMeta, Setlist, StudyCard } from './types';
import {
  deleteScore,
  deleteSetlist,
  deleteStudyCard,
  deleteStudyCardsForScore,
  exportFullBackup,
  getAllScoresMeta,
  getAllSetlists,
  getAllStudyCards,
  importFullBackup,
  loadCategories,
  saveCategories,
  saveScore,
  saveSetlist,
  saveStudyCard,
  saveStudyCardsBatch,
  updateScoreMeta,
} from './db';
import { extractPdfPreview, generateDemoMarchPdf } from './utils/pdfService';
import { createId } from './utils/id';
import { useViewport } from './utils/useViewport';
import {
  initNativeUi,
  isNativeApp,
  saveOrShareBackupFile,
  subscribeHardwareBack,
} from './utils/nativePlatform';
import { useI18n } from './i18n';
import { MetronomeWidget } from './components/MetronomePanel';
import { LibraryView } from './components/LibraryView';
import { SetlistsView } from './components/SetlistsView';
import { ScoreReader } from './components/ScoreReader';
import { TrainerView } from './components/TrainerView';
import { LICENSE_TEXTS, THIRD_PARTY_LIBS } from './data/thirdPartyLicenses';

type NavTab = 'library' | 'setlists' | 'trainer' | 'backup' | 'info';

function cleanFilenameToTitle(filename: string): string {
  return filename
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const App: React.FC = () => {
  const { lang, isEn, setLang, toggleLang } = useI18n();
  const { isPhone, isCompact } = useViewport();
  const [activeTab, setActiveTab] = useState<NavTab>('library');
  const [scores, setScores] = useState<ScoreMeta[]>([]);
  const [setlists, setSetlists] = useState<Setlist[]>([]);
  const [studyCards, setStudyCards] = useState<StudyCard[]>([]);
  const [categories, setCategories] = useState<string[]>(() => loadCategories());
  const [isImporting, setIsImporting] = useState(false);
  const [importStatusText, setImportStatusText] = useState('');

  // Reader state
  const [openScoreId, setOpenScoreId] = useState<string | null>(null);
  const [readerInitialTool, setReaderInitialTool] = useState<AnnotationTool>('none');
  const [activeReaderSetlistId, setActiveReaderSetlistId] = useState<string | null>(null);
  const [activeReaderSetlistIdx, setActiveReaderSetlistIdx] = useState(0);

  // Backup feedback
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [showOssLicenses, setShowOssLicenses] = useState(false);

  const reloadData = useCallback(async () => {
    const [loadedScores, loadedSetlists, loadedCards] = await Promise.all([
      getAllScoresMeta(),
      getAllSetlists(),
      getAllStudyCards(),
    ]);
    setScores(loadedScores);
    setSetlists(loadedSetlists);
    setStudyCards(loadedCards);
    setCategories(loadCategories());
  }, []);

  useEffect(() => {
    void initNativeUi();
    void reloadData();
  }, [reloadData]);

  useEffect(() => {
    return subscribeHardwareBack(() => {
      if (openScoreId) {
        setOpenScoreId(null);
        setActiveReaderSetlistId(null);
        return true;
      }
      if (activeTab !== 'library') {
        setActiveTab('library');
        return true;
      }
      return false;
    });
  }, [openScoreId, activeTab]);

  const scoresMap = useMemo(() => {
    const map = new Map<string, ScoreMeta>();
    for (const s of scores) {
      map.set(s.id, s);
    }
    return map;
  }, [scores]);

  const handleImportFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (files.length === 0) return;

    setIsImporting(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setImportStatusText(
          isEn
            ? `Importing ${i + 1}/${files.length}: ${file.name}`
            : `Importiere ${i + 1}/${files.length}: ${file.name}`
        );
        const buffer = await file.arrayBuffer();
        const { pageCount, thumbnailDataUrl } = await extractPdfPreview(buffer);
        const now = Date.now();
        const meta: ScoreMeta = {
          id: createId(),
          title:
            cleanFilenameToTitle(file.name) ||
            (isEn ? 'Untitled Sheet' : 'Unbenanntes Notenblatt'),
          composer: '',
          category: categories[0] ?? '',
          pageCount,
          thumbnailDataUrl,
          fileSize: file.size,
          addedAt: now,
          updatedAt: now,
        };
        await saveScore(meta, buffer);
      }
      await reloadData();
    } catch (err: unknown) {
      window.alert(
        isEn
          ? `PDF import error: ${err instanceof Error ? err.message : 'Unknown error'}`
          : `Fehler beim PDF-Import: ${err instanceof Error ? err.message : 'Unbekannter Fehler'}`
      );
    } finally {
      setIsImporting(false);
      setImportStatusText('');
    }
  };

  const handleCreateDemoScore = async () => {
    setIsImporting(true);
    setImportStatusText(isEn ? 'Generating demo march…' : 'Erzeuge Beispiel-Marsch…');
    try {
      const buffer = generateDemoMarchPdf();
      const { pageCount, thumbnailDataUrl } = await extractPdfPreview(buffer);
      const now = Date.now();
      const meta: ScoreMeta = {
        id: createId(),
        title: isEn ? 'Festival March of the Band' : 'Festmarsch der Musikfreunde',
        composer: isEn ? 'Trad. / Demo Sheet Music' : 'Trad. / Beispiel-Notenblatt',
        category: 'Marsch',
        pageCount,
        bpm: 116,
        timeSignature: '2/2',
        thumbnailDataUrl,
        fileSize: buffer.byteLength,
        addedAt: now,
        updatedAt: now,
      };
      await saveScore(meta, buffer);
      await reloadData();
    } finally {
      setIsImporting(false);
      setImportStatusText('');
    }
  };

  const handleUpdateScore = async (updated: ScoreMeta) => {
    await updateScoreMeta(updated);
    await reloadData();
  };

  const handleDeleteScore = async (score: ScoreMeta) => {
    await deleteScore(score.id);
    await reloadData();
  };

  const handleAddCategory = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) return;
    const next = [...categories, trimmed];
    saveCategories(next);
    setCategories(next);
  };

  const handleDeleteCategory = async (name: string) => {
    const next = categories.filter((c) => c !== name);
    saveCategories(next);
    setCategories(next);

    const affected = scores.filter((s) => s.category === name);
    for (const s of affected) {
      await updateScoreMeta({ ...s, category: '' });
    }
    if (affected.length > 0) {
      await reloadData();
    }
  };

  const handleAddScoreToSetlist = async (scoreId: string, setlistId: string) => {
    const target = setlists.find((s) => s.id === setlistId);
    if (!target) return;
    await saveSetlist({
      ...target,
      items: [
        ...target.items,
        {
          entryId: createId(),
          scoreId,
        },
      ],
    });
    await reloadData();
  };

  const handleSaveSetlist = async (sl: Setlist) => {
    await saveSetlist(sl);
    await reloadData();
  };

  const handleDeleteSetlist = async (id: string) => {
    await deleteSetlist(id);
    await reloadData();
  };

  const handleStartSetlist = (sl: Setlist, startIndex: number) => {
    const item = sl.items[startIndex];
    if (!item) return;
    setActiveReaderSetlistId(sl.id);
    setActiveReaderSetlistIdx(startIndex);
    setOpenScoreId(item.scoreId);
  };

  const handleExportBackup = async () => {
    try {
      setBackupMessage(isEn ? 'Creating backup…' : 'Backup wird erstellt…');
      const json = await exportFullBackup();
      const dateStr = new Date().toISOString().slice(0, 10);
      const msg = await saveOrShareBackupFile(
        `notesmith-backup-${dateStr}.notesmith.json`,
        json,
        lang
      );
      setBackupMessage(msg);
    } catch (err: unknown) {
      setBackupMessage(
        isEn
          ? `Export error: ${err instanceof Error ? err.message : 'Unknown'}`
          : `Fehler beim Export: ${err instanceof Error ? err.message : 'Unbekannt'}`
      );
    }
  };

  const handleImportBackupFile = async (file: File) => {
    try {
      setBackupMessage(isEn ? 'Reading backup…' : 'Backup wird eingelesen…');
      const text = await file.text();
      const res = await importFullBackup(text);
      await reloadData();
      setBackupMessage(
        isEn
          ? `Backup restored: loaded ${res.scores} sheet music files and ${res.setlists} setlists.`
          : `Backup wiederhergestellt: ${res.scores} Notenblätter und ${res.setlists} Setlists geladen.`
      );
    } catch (err: unknown) {
      setBackupMessage(
        isEn
          ? `Import error: ${err instanceof Error ? err.message : 'Invalid file'}`
          : `Fehler beim Import: ${err instanceof Error ? err.message : 'Ungültige Datei'}`
      );
    }
  };

  // Fullscreen Reader Mode when a piece is open
  const openScore = openScoreId ? scoresMap.get(openScoreId) : undefined;
  const activeReaderSetlist = activeReaderSetlistId
    ? setlists.find((s) => s.id === activeReaderSetlistId) ?? null
    : null;

  if (openScore) {
    return (
      <ScoreReader
        score={openScore}
        allScoresMap={scoresMap}
        activeSetlist={activeReaderSetlist}
        setlistIndex={activeReaderSetlistIdx}
        initialTool={readerInitialTool}
        studyCards={studyCards}
        onCreateStudyCard={async (card) => {
          await saveStudyCard(card);
          await reloadData();
        }}
        onCreateStudyCardsBatch={async (cards) => {
          await saveStudyCardsBatch(cards);
          await reloadData();
        }}
        onDeleteStudyCard={async (id) => {
          await deleteStudyCard(id);
          await reloadData();
        }}
        onSelectSetlistIndex={(nextIdx) => {
          if (!activeReaderSetlist) return;
          const nextItem = activeReaderSetlist.items[nextIdx];
          if (nextItem) {
            setActiveReaderSetlistIdx(nextIdx);
            setOpenScoreId(nextItem.scoreId);
          }
        }}
        onScoreUpdated={(updated) => {
          setScores((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        }}
        onBack={() => {
          setOpenScoreId(null);
          setActiveReaderSetlistId(null);
          setReaderInitialTool('none');
        }}
      />
    );
  }

  const dueStudyCount = studyCards.filter((c) => c.dueAt <= Date.now()).length;

  const totalStorageMb = (
    scores.reduce((acc, s) => acc + (s.fileSize || 0), 0) /
    (1024 * 1024)
  ).toFixed(1);

  return (
    <div className="app-shell">
      {/* Top App Navigation */}
      <header className="app-topbar">
        <div className="brand-block">
          <img src="/icon.svg" alt="Notesmith Logo" className="brand-logo" />
          <div>
            <span className="brand-name">Notesmith</span>
            <span className="brand-tag">
              {isEn ? 'Digital Band Folder' : 'Digitale Vereinsmappe'}
            </span>
          </div>
        </div>

        <nav className="main-nav" aria-label={isEn ? 'Main navigation' : 'Hauptnavigation'}>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'library' ? 'active' : ''}`}
            onClick={() => setActiveTab('library')}
          >
            <BookOpen size={17} />
            <span>
              {isEn
                ? 'Library'
                : isPhone
                  ? 'Archiv'
                  : 'Notenarchiv'}
            </span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'setlists' ? 'active' : ''}`}
            onClick={() => setActiveTab('setlists')}
          >
            <ListMusic size={17} />
            <span>Setlists</span>
            {setlists.length > 0 && <span className="nav-badge">{setlists.length}</span>}
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'trainer' ? 'active' : ''}`}
            onClick={() => setActiveTab('trainer')}
          >
            <Brain size={17} />
            <span>
              {isEn
                ? isPhone
                  ? 'Learn'
                  : 'Memorize'
                : isPhone
                  ? 'Lernen'
                  : 'Auswendig'}
            </span>
            {dueStudyCount > 0 && <span className="nav-badge">{dueStudyCount}</span>}
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'backup' ? 'active' : ''}`}
            onClick={() => setActiveTab('backup')}
          >
            <HardDrive size={17} />
            <span>
              {isEn ? 'Backup' : isPhone ? 'Backup' : 'Sicherung'}
            </span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'info' ? 'active' : ''}`}
            onClick={() => setActiveTab('info')}
          >
            <Info size={17} />
            <span>Info</span>
          </button>
        </nav>

        <div className="topbar-right-controls">
          <button
            type="button"
            className="lang-switch-btn"
            onClick={toggleLang}
            title={isEn ? 'Auf Deutsch umstellen' : 'Switch language to English'}
          >
            <Globe size={14} />
            <span className={lang === 'de' ? 'lang-active' : ''}>DE</span>
            <span style={{ opacity: 0.4 }}>·</span>
            <span className={lang === 'en' ? 'lang-active' : ''}>EN</span>
          </button>
          <MetronomeWidget compact={isCompact} />
        </div>
      </header>

      {/* Main Content */}
      <main className="app-main">
        {activeTab === 'library' && (
          <LibraryView
            scores={scores}
            setlists={setlists}
            categories={categories}
            isImporting={isImporting}
            importStatusText={importStatusText}
            onImportFiles={handleImportFiles}
            onCreateDemoScore={handleCreateDemoScore}
            onOpenScore={(score) => {
              setActiveReaderSetlistId(null);
              setOpenScoreId(score.id);
            }}
            onUpdateScore={handleUpdateScore}
            onDeleteScore={handleDeleteScore}
            onAddScoreToSetlist={handleAddScoreToSetlist}
            onAddCategory={handleAddCategory}
            onDeleteCategory={handleDeleteCategory}
          />
        )}

        {activeTab === 'setlists' && (
          <SetlistsView
            setlists={setlists}
            scores={scores}
            scoresMap={scoresMap}
            onSaveSetlist={handleSaveSetlist}
            onDeleteSetlist={handleDeleteSetlist}
            onStartSetlist={(sl, idx) => {
              setReaderInitialTool('none');
              handleStartSetlist(sl, idx);
            }}
          />
        )}

        {activeTab === 'trainer' && (
          <TrainerView
            scores={scores}
            scoresMap={scoresMap}
            setlists={setlists}
            studyCards={studyCards}
            onSaveCard={async (card) => {
              await saveStudyCard(card);
              await reloadData();
            }}
            onAddCardsBatch={async (cards) => {
              await saveStudyCardsBatch(cards);
              await reloadData();
            }}
            onDeleteCard={async (id) => {
              await deleteStudyCard(id);
              await reloadData();
            }}
            onDeleteCardsForScore={async (scoreId) => {
              await deleteStudyCardsForScore(scoreId);
              await reloadData();
            }}
            onOpenScoreInCropMode={(score) => {
              setActiveReaderSetlistId(null);
              setReaderInitialTool('crop');
              setOpenScoreId(score.id);
            }}
          />
        )}

        {activeTab === 'backup' && (
          <div className="view-container narrow">
            <div className="section-header">
              <div>
                <h1>{isEn ? 'Backup & Offline Storage' : 'Datensicherung & Offline-Nutzung'}</h1>
                <p className="section-subtitle">
                  {isEn
                    ? '100% local – no mandatory cloud, no ads, no subscriptions'
                    : '100 % lokal ohne Cloud-Zwang, Werbung oder Abokosten'}
                </p>
              </div>
            </div>

            <div className="info-cards-stack">
              <section className="settings-card">
                <div className="settings-card-icon">
                  <ShieldCheck size={24} />
                </div>
                <div className="settings-card-content">
                  <h2>
                    {isEn
                      ? 'Export & restore full backup'
                      : 'Komplettes Backup exportieren & wiederherstellen'}
                  </h2>
                  <p>
                    {isEn ? (
                      <>
                        Currently <strong>{scores.length} pieces</strong> occupy roughly{' '}
                        <strong>{totalStorageMb} MB</strong> in local device storage. Export a backup file regularly to transfer your sheet music, setlists, study snippets, and handwritten markings to a second tablet or PC.
                      </>
                    ) : (
                      <>
                        Aktuell belegen <strong>{scores.length} Stücke</strong> rund{' '}
                        <strong>{totalStorageMb} MB</strong> im lokalen Gerätespeicher. Exportiere regelmäßig eine Sicherungsdatei, um deine Noten, Setlists und handschriftlichen Eintragungen auf ein zweites Tablet oder den PC zu übertragen.
                      </>
                    )}
                  </p>

                  <input
                    ref={backupInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        void handleImportBackupFile(f);
                        e.target.value = '';
                      }
                    }}
                  />

                  <div className="backup-btn-row">
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={handleExportBackup}
                    >
                      <Download size={18} />{' '}
                      {isEn ? 'Download Backup' : 'Backup herunterladen'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => backupInputRef.current?.click()}
                    >
                      <UploadCloud size={18} />{' '}
                      {isEn ? 'Import Backup File' : 'Backup-Datei einspielen'}
                    </button>
                  </div>

                  {backupMessage && <p className="backup-status-msg">{backupMessage}</p>}
                </div>
              </section>

              <section className="settings-card">
                <div className="settings-card-icon">
                  <Smartphone size={24} />
                </div>
                <div className="settings-card-content">
                  <h2>
                    {isNativeApp()
                      ? isEn
                        ? 'Tips for your Android tablet on stage'
                        : 'Tipps für dein Android-Tablet im Musikverein'
                      : isEn
                        ? 'Install on your tablet as an app'
                        : 'Auf Tablet als App installieren'}
                  </h2>
                  {isNativeApp() ? (
                    <ul className="install-steps">
                      <li>
                        <strong>
                          {isEn ? 'Screen stays awake automatically:' : 'Display bleibt automatisch wach:'}
                        </strong>{' '}
                        {isEn
                          ? 'While Notesmith is open, your tablet display will not turn off during rehearsals or concerts.'
                          : 'Solange Notesmith geöffnet ist, schaltet sich dein Tablet-Bildschirm während der Probe oder beim Auftritt nicht ab.'}
                      </li>
                      <li>
                        <strong>
                          {isEn ? 'Dark Stage Inverter:' : 'Dunkle Bühne (Invertieren):'}
                        </strong>{' '}
                        {isEn
                          ? 'Tap the moon icon in the score reader so white sheet music turns dark and will not shine brightly on dark stages.'
                          : 'Tippe im Notenleser oben auf das Mond-Symbol, damit das Notenblatt abgedunkelt wird und auf dunklen Bühnen nicht weiß blendet.'}
                      </li>
                      <li>
                        <strong>
                          {isEn ? 'Bluetooth foot pedal:' : 'Bluetooth-Fußpedal:'}
                        </strong>{' '}
                        {isEn
                          ? 'Simply pair your pedal – arrow keys, PageUp/PageDown, and Spacebar turn pages automatically (and jump straight to the next setlist piece).'
                          : 'Koppeln genügt – Pfeiltasten, PageUp/PageDown und Leertaste blättern automatisch um (am Stückende direkt zum nächsten Setlist-Stück).'}
                      </li>
                    </ul>
                  ) : (
                    <ul className="install-steps">
                      <li>
                        <strong>{isEn ? 'Android tablet:' : 'Android-Tablet:'}</strong>{' '}
                        {isEn ? (
                          <>
                            Install the standalone <code>Notesmith.apk</code> for a native fullscreen app without browser bars.
                          </>
                        ) : (
                          <>
                            Installiere direkt die mitgelieferte <code>Notesmith.apk</code>-App für eine echte native Vollbild-App ohne Browser.
                          </>
                        )}
                      </li>
                      <li>
                        <strong>
                          {isEn ? 'Dark Stage Mode & 100% offline:' : 'Dunkle Bühne & 100 % offline:'}
                        </strong>{' '}
                        {isEn
                          ? 'All PDFs, setlists, and pen markings stay locally on your device, including a glare-free dark sheet inverter for evening concerts.'
                          : 'Alle Noten-PDFs, Setlists und Stift-Markierungen liegen 100 % lokal auf deinem Gerät – inklusive blendfreiem Dunkel-Modus für Abendkonzerte.'}
                      </li>
                    </ul>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {activeTab === 'info' && (
          <div className="view-container narrow">
            <div className="section-header">
              <div>
                <h1>{isEn ? 'About Notesmith & License' : 'Über Notesmith & Lizenz'}</h1>
                <p className="section-subtitle">
                  {isEn
                    ? 'Free, source-available software for bands & ensembles – no ads, no subscriptions'
                    : 'Kostenlose, quelloffene Software für Musikvereine – ohne Werbung, ohne Abo'}
                </p>
              </div>
            </div>

            <div className="info-cards-stack">
              {/* Language Switcher Card */}
              <section className="settings-card">
                <div className="settings-card-icon">
                  <Globe size={24} />
                </div>
                <div className="settings-card-content">
                  <h2>{isEn ? 'Language / Sprache' : 'Sprache / Language'}</h2>
                  <p>
                    {isEn
                      ? 'Choose your preferred interface language:'
                      : 'Wähle die Anzeigesprache der App:'}
                  </p>
                  <div className="backup-btn-row">
                    <button
                      type="button"
                      className={lang === 'de' ? 'btn-primary' : 'btn-secondary'}
                      onClick={() => setLang('de')}
                    >
                      Deutsch
                    </button>
                    <button
                      type="button"
                      className={lang === 'en' ? 'btn-primary' : 'btn-secondary'}
                      onClick={() => setLang('en')}
                    >
                      English
                    </button>
                  </div>
                </div>
              </section>

              {/* Author / Made by Card */}
              <section className="settings-card">
                <div className="settings-card-icon">
                  <Heart size={24} />
                </div>
                <div className="settings-card-content">
                  <h2>Made by Simon Liebl</h2>
                  <p>
                    {isEn
                      ? 'Built for concert, marching, and community band musicians to keep sheet music, setlists, metronome, and memorization practice on one device without annoying ads or subscription fees.'
                      : 'Entwickelt für Musikerinnen und Musiker im Musikverein, um Noten, Setlists, Metronom und Auswendiglernen ohne nervige Werbung oder Abo-Kosten auf einem Gerät dabeizuhaben.'}
                  </p>
                  <div className="backup-btn-row">
                    <a
                      href="https://github.com/siro098"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary link-btn"
                    >
                      <span>github.com/siro098</span>
                      <ExternalLink size={16} />
                    </a>
                  </div>
                </div>
              </section>

              {/* Voluntary Buy Me a Coffee Card */}
              <section className="settings-card coffee-card">
                <div className="settings-card-icon">
                  <Coffee size={24} />
                </div>
                <div className="settings-card-content">
                  <h2>{isEn ? 'Voluntary Support' : 'Freiwillige Unterstützung'}</h2>
                  <p>
                    {isEn ? (
                      <>
                        <strong>Important note:</strong> Notesmith is and will remain 100% free to use with zero hidden costs or locked features. Supporting the project is <strong>completely voluntary</strong> – if you enjoy using the app in rehearsals or concerts and feel like it, you are welcome to buy me a virtual coffee:
                      </>
                    ) : (
                      <>
                        <strong>Wichtiger Hinweis:</strong> Notesmith ist und bleibt zu 100 % kostenlos, ohne versteckte Kosten und ohne eingeschränkte Funktionen nutzbar. Eine Spende ist <strong>komplett freiwillig</strong> und absolut kein Muss – wenn dir die App in der Probe oder beim Auftritt Freude macht und du magst, kannst du mir gerne einen virtuellen Kaffee spendieren:
                      </>
                    )}
                  </p>
                  <div className="backup-btn-row">
                    <a
                      href="https://buymeacoffee.com/siro098"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary link-btn"
                    >
                      <Coffee size={18} />
                      <span>
                        {isEn ? 'Buy Me a Coffee (voluntary)' : 'Buy Me a Coffee (freiwillig)'}
                      </span>
                      <ExternalLink size={15} />
                    </a>
                  </div>
                </div>
              </section>

              {/* PolyForm Noncommercial 1.0.0 + Musicians Exception */}
              <section className="settings-card">
                <div className="settings-card-icon">
                  <Scale size={24} />
                </div>
                <div className="settings-card-content">
                  <h2>
                    {isEn
                      ? 'License Notice – PolyForm Noncommercial 1.0.0'
                      : 'Lizenzvermerk – PolyForm Noncommercial 1.0.0'}
                  </h2>
                  <p>
                    <code>Required Notice: Copyright (c) Simon Liebl (https://github.com/siro098)</code>
                  </p>
                  <p>
                    {isEn ? (
                      <>
                        Notesmith is licensed under the{' '}
                        <strong>PolyForm Noncommercial License 1.0.0</strong>. Personal use, hobby &amp; amateur music, non-profit bands/associations, and educational institutions are completely free; any commercial sale, resale, or paid distribution of the software by third parties is prohibited.
                      </>
                    ) : (
                      <>
                        Notesmith steht unter der{' '}
                        <strong>PolyForm Noncommercial License 1.0.0</strong>. Private Nutzung, Hobby- &amp; Amateurmusik sowie die Nutzung in gemeinnützigen Musikvereinen und Bildungseinrichtungen sind komplett frei; jeglicher kommerzielle Verkauf, Weiterverkauf oder kostenpflichtige Vertrieb der Software durch Dritte ist untersagt.
                      </>
                    )}
                  </p>
                  <p>
                    {isEn ? (
                      <>
                        <strong>Additional Permission for Musicians, Conductors &amp; Educators:</strong>{' '}
                        Using the <em>unmodified</em> app as a tool for practicing, rehearsing, conducting, teaching, and performing music is expressly <strong>permitted free of charge even in connection with paid gigs, honoraria, or paid music lessons</strong>. Provided without warranty of any kind.
                      </>
                    ) : (
                      <>
                        <strong>Zusatzgenehmigung für Musiker, Dirigenten &amp; Unterricht:</strong>{' '}
                        Das Nutzen der <em>unveränderten</em> App zum Üben, Proben, Dirigieren, Unterrichten und Auftreten ist ausdrücklich <strong>auch bei bezahlten Auftritten (Gagen), Honorartätigkeiten oder entgeltlichem Musikunterricht kostenlos erlaubt</strong>. Die Bereitstellung erfolgt ohne jegliche Gewährleistung.
                      </>
                    )}
                  </p>
                  <div className="backup-btn-row">
                    <a
                      href="https://polyformproject.org/licenses/noncommercial/1.0.0"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-outline link-btn"
                    >
                      <span>PolyForm Noncommercial 1.0.0</span>
                      <ExternalLink size={15} />
                    </a>
                    <a
                      href="https://github.com/Siro098/Notesmith/blob/main/LICENSE"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-outline link-btn"
                    >
                      <span>
                        {isEn ? 'Full LICENSE & Exception' : 'Vollständige LICENSE & Zusatz'}
                      </span>
                      <ExternalLink size={15} />
                    </a>
                  </div>
                </div>
              </section>

              {/* Collapsible Third-Party Open Source Notices */}
              <section className="settings-card">
                <div className="settings-card-icon">
                  <FileCode2 size={24} />
                </div>
                <div className="settings-card-content full-width-content">
                  <h2>
                    {isEn ? 'Open-Source Libraries Used' : 'Verwendete Open-Source-Bibliotheken'}
                  </h2>
                  <p>
                    {isEn
                      ? 'Notesmith builds upon proven open-source components (including React, PDF.js, Capacitor, Lucide, and idb). Below are all corresponding copyright notices and license texts:'
                      : 'Notesmith nutzt bewährte freie Open-Source-Komponenten (u. a. React, PDF.js, Capacitor, Lucide und idb). Hier findest du alle zugehörigen Copyright-Vermerke und Lizenztexte:'}
                  </p>

                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowOssLicenses((v) => !v)}
                  >
                    <span>
                      {showOssLicenses
                        ? isEn
                          ? 'Hide third-party licenses'
                          : 'Drittanbieter-Lizenzen ausblenden'
                        : isEn
                          ? 'Show copyright notices & license texts'
                          : 'Copyright-Vermerke & Lizenztexte anzeigen'}
                    </span>
                    {showOssLicenses ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {showOssLicenses && (
                    <div className="oss-licenses-panel">
                      <div className="oss-libs-list">
                        {THIRD_PARTY_LIBS.map((lib) => (
                          <div key={lib.name} className="oss-lib-item">
                            <div className="oss-lib-head">
                              <strong>{lib.name}</strong>
                              <span className="score-category-tag">{lib.license}</span>
                            </div>
                            <p className="oss-copyright">{lib.copyright}</p>
                          </div>
                        ))}
                      </div>

                      <div className="oss-full-texts">
                        <h3>MIT License</h3>
                        <pre>{LICENSE_TEXTS.MIT}</pre>

                        <h3>ISC License</h3>
                        <pre>{LICENSE_TEXTS.ISC}</pre>

                        <h3>Apache License, Version 2.0</h3>
                        <pre>{LICENSE_TEXTS['Apache-2.0']}</pre>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
