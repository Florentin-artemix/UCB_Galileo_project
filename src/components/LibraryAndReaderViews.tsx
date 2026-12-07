import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  Search,
  SlidersHorizontal,
  Heart,
  MessageSquarePlus,
  FileText,
  Download,
  BookOpen,
  ArrowLeft,
  Upload,
  CheckCircle2,
  AlertCircle,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Mic,
  MicOff,
  Loader2,
  Share2,
  Quote,
  Check,
} from 'lucide-react';
import {
  AppView,
  Publication,
  PublicationPage,
  UserProfile,
} from '../types/galileo';
import { api } from '../services/api';
import { VoiceAudioPlayer } from './VoiceAudioPlayer';
import { clampReaderPage, physicalPageCount, readablePage, readerProgress } from '../utils/readerPages';
import { OfflineDocumentButton } from './OfflineDocumentsView';
import { FluxSpeechRecognizer, FluxRecognizerStatus } from '../services/voiceClient';
import {
  CitationFormat,
  generateCitation,
  copyTextToClipboard,
} from '../utils/citation';

const WORK_TYPE_TABS = [
  { code: 'ALL', label: 'Tous' },
  { code: 'TFC', label: 'TFC' },
  { code: 'MEMOIRE', label: 'Mémoires' },
  { code: 'SYLLABUS', label: 'Syllabus' },
  { code: 'PROJET_TUTORE', label: 'Projets tutorés' },
  { code: 'ARTICLE', label: 'Articles scientifiques' },
];

const FILTER_FIELDS = [
  {
    name: 'faculty',
    label: 'Faculté',
    options: [
      ['ALL', 'Toutes les facultés'],
      ['Faculté des Sciences', 'Faculté des Sciences'],
      ['Faculté des Sciences Économiques et de Gestion', 'Sciences Économiques & Gestion'],
      ['Faculté de Médecine et Santé Publique', 'Médecine & Santé Publique'],
    ],
  },
  {
    name: 'domain',
    label: 'Domaine scientifique',
    options: [
      ['ALL', 'Tous les domaines'],
      ['Informatique', 'Informatique'],
      ['Sciences', 'Sciences'],
      ['Méthodologie', 'Méthodologie'],
      ['Économie', 'Économie'],
      ['Santé', 'Santé'],
    ],
  },
  {
    name: 'year',
    label: 'Année académique',
    options: [
      ['ALL', 'Toutes les années'],
      ['2025-2026', '2025-2026'],
      ['2024-2025', '2024-2025'],
    ],
  },
  {
    name: 'sort',
    label: 'Trier par',
    options: [
      ['relevance', 'Pertinence (par date sans recherche)'],
      ['recent', 'Plus récents'],
      ['title', 'Ordre alphabétique (A–Z)'],
    ],
  },
] as const;

type FilterName = (typeof FILTER_FIELDS)[number]['name'];
type CatalogFilters = Record<FilterName, string>;
type CatalogCriteria = CatalogFilters & { q: string; workType: string; page: string };
const CATALOG_PAGE_SIZE = 24;

const DEFAULT_CRITERIA: CatalogCriteria = {
  q: '',
  workType: 'ALL',
  faculty: 'ALL',
  domain: 'ALL',
  year: 'ALL',
  sort: 'relevance',
  page: '1',
};

const CATALOG_PARAMETERS = [
  ['q', 'q'],
  ['workType', 'type'],
  ['faculty', 'faculty'],
  ['domain', 'domain'],
  ['year', 'year'],
  ['sort', 'sort'],
  ['page', 'page'],
] as const;

function readCatalogCriteria(search: string): CatalogCriteria {
  const params = new URLSearchParams(search);
  const criteria = { ...DEFAULT_CRITERIA };
  for (const [key, param] of CATALOG_PARAMETERS) {
    criteria[key] = params.get(param)?.trim() || DEFAULT_CRITERIA[key];
  }
  if (!/^\d+$/.test(criteria.page) || Number(criteria.page) < 1) criteria.page = '1';
  return criteria;
}

function catalogSearchFromCriteria(criteria: CatalogCriteria): string {
  const params = new URLSearchParams();
  for (const [key, param] of CATALOG_PARAMETERS) {
    if (criteria[key] !== DEFAULT_CRITERIA[key]) params.set(param, criteria[key]);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F5294]';

function CatalogFilterFields({
  filters,
  onChange,
}: {
  filters: CatalogFilters;
  onChange: (name: FilterName, value: string) => void;
}) {
  return (
    <div className="space-y-4">
      {FILTER_FIELDS.map(({ name, label, options }) => (
        <label key={name} className="block">
          <span className="mb-1.5 block text-xs font-semibold text-[#0F2442]">{label}</span>
          <select
            value={filters[name]}
            onChange={(event) => onChange(name, event.target.value)}
            className={`min-h-11 w-full rounded-lg border border-[#667385] bg-[#F5F7FA] px-3 text-sm ${focusRing}`}
          >
            {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            {!options.some(([value]) => value === filters[name]) && (
              <option value={filters[name]}>{filters[name]}</option>
            )}
          </select>
        </label>
      ))}
    </div>
  );
}

interface LibraryViewProps {
  user: UserProfile | null;
  favoriteIds: Set<string>;
  onToggleFavorite: (publicationId: string) => Promise<void>;
  onSelectPublication: (pubId: string) => void;
  onOpenReader: (pubId: string, page?: number) => void;
  onAttachToChat: (pub: Publication) => void;
  onNavigate: (view: AppView) => void;
  catalogSearch: string;
  onCatalogSearchChange: (search: string) => void;
  catalogScrollY?: number;
  onScrollRestored?: () => void;
}

type LoadedCatalog = { items: Publication[]; total: number; page: number; pages: number; error?: never } | { error: string; items?: never };

export const LibraryView: React.FC<LibraryViewProps> = ({
  user,
  favoriteIds,
  onToggleFavorite,
  onSelectPublication,
  onOpenReader,
  onAttachToChat,
  onNavigate,
  catalogSearch,
  onCatalogSearchChange,
  catalogScrollY,
  onScrollRestored,
}) => {
  const criteria = useMemo(() => readCatalogCriteria(catalogSearch), [catalogSearch]);
  const latestCriteria = useRef(criteria);
  const [searchQuery, setSearchQuery] = useState(criteria.q);
  const [draftFilters, setDraftFilters] = useState<CatalogFilters>(criteria);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ criteria: CatalogCriteria; attempt: number; result: LoadedCatalog } | null>(null);
  const filtersDialog = useRef<HTMLDialogElement>(null);
  const filtersButton = useRef<HTMLButtonElement>(null);
  const [voiceStatus, setVoiceStatus] = useState<FluxRecognizerStatus>('idle');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const recognizerRef = useRef<FluxSpeechRecognizer | null>(null);

  const result = loaded?.criteria === criteria && loaded.attempt === loadAttempt ? loaded.result : null;
  const publications = result?.items ?? [];
  const filterCount = FILTER_FIELDS.filter(({ name }) => criteria[name] !== DEFAULT_CRITERIA[name]).length;

  useLayoutEffect(() => {
    latestCriteria.current = criteria;
  }, [criteria]);

  useEffect(() => {
    setSearchQuery(criteria.q);
  }, [criteria.q]);

  useEffect(() => {
    let active = true;
    api.listPublications({ ...criteria, limit: CATALOG_PAGE_SIZE, page: Number(criteria.page) }).then(
      ({ items, total, page, pages }) => {
        if (active) setLoaded({ criteria, attempt: loadAttempt, result: { items, total, page: page ?? 1, pages: pages ?? 1 } });
      },
      (error: unknown) => {
        if (active) {
          const message = error instanceof Error ? error.message : 'Impossible de charger le catalogue.';
          setLoaded({ criteria, attempt: loadAttempt, result: { error: message } });
        }
      },
    );
    return () => { active = false; };
  }, [criteria, loadAttempt]);

  useLayoutEffect(() => {
    if (!result?.items || catalogScrollY === undefined) return;
    window.scrollTo(0, catalogScrollY);
    onScrollRestored?.();
  }, [result, catalogScrollY, onScrollRestored]);

  const applyCriteria = (next: CatalogCriteria) => {
    onCatalogSearchChange(catalogSearchFromCriteria({ ...next, page: '1' }));
  };
  const changePage = (page: number) => {
    onCatalogSearchChange(catalogSearchFromCriteria({ ...criteria, page: String(page) }));
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    if (result?.items && String(result.page) !== criteria.page) {
      onCatalogSearchChange(catalogSearchFromCriteria({ ...criteria, page: String(result.page) }));
    }
  }, [result, criteria, onCatalogSearchChange]);

  const submitQuery = (query: string) => {
    const q = query.trim();
    setSearchQuery(q);
    applyCriteria({ ...latestCriteria.current, q });
  };

  const resetFilters = () => {
    setSearchQuery('');
    applyCriteria(DEFAULT_CRITERIA);
    filtersDialog.current?.close();
  };

  const openFilters = () => {
    const { faculty, domain, year, sort } = criteria;
    setDraftFilters({ faculty, domain, year, sort });
    filtersDialog.current?.showModal();
  };

  useEffect(() => {
    return () => {
      recognizerRef.current?.stop(false);
      recognizerRef.current = null;
    };
  }, []);

  const handleToggleVoiceSearch = async () => {
    setVoiceNotice(null);
    if (recognizerRef.current?.isActive) {
      recognizerRef.current.stop(true);
      return;
    }

    const recognizer = new FluxSpeechRecognizer({
      onStatusChange: (status) => setVoiceStatus(status),
      onInterimTranscript: (interim) => {
        setSearchQuery(interim);
      },
      onEndOfTurn: submitQuery,
      onError: (msg) => {
        setVoiceNotice(msg);
      },
    });
    recognizerRef.current = recognizer;
    await recognizer.start();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-5 sm:pt-8 pb-24">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-2 md:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2442]">
            Bibliothèque académique & scientifique
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(user ? 'SUBMIT_WORK' : 'LOGIN')}
          className={`min-h-11 text-xs font-semibold text-[#1F5294] hover:underline rounded-sm inline-flex items-center gap-2 cursor-pointer self-start md:self-auto whitespace-nowrap ${focusRing}`}
        >
          <Upload className="w-4 h-4" />
          Soumettre un document PDF
        </button>
      </div>

      {/* SEARCH & INTERACTIVE TYPE FILTER TABS */}
      <div className="mt-3 md:mt-6 space-y-3">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            submitQuery(searchQuery);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden="true" className="pointer-events-none w-4 h-4 text-[#5F6D80] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <label className="sr-only" htmlFor="catalog-search">Rechercher dans le catalogue</label>
            <input
              id="catalog-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Titre, auteur ou sujet"
              className={`min-h-11 w-full pl-10 pr-3 text-base bg-white border border-[#667385] rounded-lg placeholder:text-[#5F6D80] ${focusRing}`}
            />
          </div>
          <button
            type="button"
            onClick={handleToggleVoiceSearch}
            aria-label={
              voiceStatus === 'listening'
                ? 'Arrêter la recherche vocale'
                : 'Rechercher à la voix en français'
            }
            title={
              voiceStatus === 'listening'
                ? 'Écoute en cours… cliquez pour lancer la recherche'
                : 'Dictée vocale (français)'
            }
            className={`px-3 py-2.5 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap min-h-11 min-w-11 shrink-0 border transition-colors ${focusRing} ${
              voiceStatus === 'listening'
                ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                : voiceStatus === 'connecting' || voiceStatus === 'stopping'
                  ? 'bg-[#E8F2FA] text-[#1F5294] border-[#1F5294]/30'
                : 'bg-white text-[#0F2442] border-[#667385] hover:bg-[#E8F2FA] hover:text-[#1F5294]'
            }`}
          >
            {voiceStatus === 'connecting' || voiceStatus === 'stopping' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : voiceStatus === 'listening' ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">
              {voiceStatus === 'listening'
                ? 'Écoute…'
                : voiceStatus === 'connecting'
                  ? 'Connexion…'
                  : 'Voix'}
            </span>
          </button>
          <button
            type="submit"
            className={`min-h-11 shrink-0 px-3 sm:px-4 text-xs font-semibold text-white bg-[#0F2442] hover:bg-[#19385E] rounded-lg cursor-pointer ${focusRing}`}
          >
            Rechercher
          </button>
        </form>

        <div className="lg:hidden">
          <button
            ref={filtersButton}
            type="button"
            aria-haspopup="dialog"
            aria-controls="catalog-filters"
            onClick={openFilters}
            className={`min-h-11 px-3.5 text-xs font-semibold text-[#0F2442] bg-white border border-[#667385] rounded-lg inline-flex items-center gap-2 cursor-pointer ${focusRing}`}
          >
            <SlidersHorizontal aria-hidden="true" className="w-4 h-4" />
            Filtres et tri{filterCount > 0 && ` (${filterCount})`}
          </button>
        </div>

        {voiceStatus === 'listening' && (
          <p className="text-xs text-[#1F5294] font-medium flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#B91C1C] animate-pulse inline-block" />
            Parlez en français… la recherche se lancera automatiquement à la fin de votre phrase.
          </p>
        )}

        {voiceNotice && (
          <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#92400E] flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#B45309]" />
              {voiceNotice}
            </span>
            <button
              type="button"
              onClick={() => setVoiceNotice(null)}
              aria-label="Fermer l’avertissement vocal"
              className="text-[#92400E] hover:text-[#0F2442] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Interactive segmented filter controls (Buttons allowed per Zero-Pill rules) */}
        <div role="group" aria-label="Types de documents" className="flex items-center gap-1.5 overflow-x-auto p-1 -mx-1">
          {WORK_TYPE_TABS.map((t) => (
            <button
              key={t.code}
              type="button"
              onClick={() => applyCriteria({ ...criteria, workType: t.code })}
              aria-pressed={criteria.workType === t.code}
              className={`min-h-11 px-3.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${focusRing} ${
                criteria.workType === t.code
                  ? 'bg-[#0F2442] text-white font-semibold'
                  : 'bg-white text-[#5F6D80] border border-[#E0E5ED] hover:text-[#0F2442]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* MAIN GRID: DESKTOP FILTER SIDEBAR + PUBLICATIONS LIST */}
      <div className="mt-4 md:mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Desktop Sidebar Filters */}
        <aside className="hidden lg:block lg:col-span-3 bg-white rounded-xl border border-[#E0E5ED] p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-[#E0E5ED] pb-3">
            <h2 className="text-sm font-bold text-[#0F2442]">Filtrer les documents</h2>
            <button
              type="button"
              onClick={resetFilters}
              className={`min-h-11 px-1 text-xs text-[#1F5294] hover:underline cursor-pointer rounded-sm ${focusRing}`}
            >
              Réinitialiser
            </button>
          </div>

          <CatalogFilterFields
            filters={criteria}
            onChange={(name, value) => applyCriteria({ ...criteria, [name]: value })}
          />
        </aside>

        {/* Publications List */}
        <div className="lg:col-span-9 space-y-4">
          {!user && (
            <div className="bg-[#E8F2FA] border border-[#1F5294]/25 rounded-xl px-4 py-1 flex items-center gap-3 text-xs text-[#0F2442]">
              <span className="min-w-0 flex-1">
                Connectez-vous pour lire les documents en entier.
              </span>
              <button
                type="button"
                onClick={() => onNavigate('LOGIN')}
                className={`min-h-11 font-semibold text-[#1F5294] hover:underline rounded-sm cursor-pointer whitespace-nowrap ${focusRing}`}
              >
                Se connecter
              </button>
            </div>
          )}

          <p role="status" className="text-xs text-[#5F6D80]">
            {result?.items && (
              <>
                <strong className="font-tabular text-[#0F2442]">{result.total}</strong>{' '}
                {result.total === 1 ? 'document' : 'documents'}
                {criteria.q && <> pour « <span className="break-all">{criteria.q}</span> »</>}
              </>
            )}
          </p>

          {!result ? (
            <div role="status" className="bg-white rounded-xl border border-[#E0E5ED] p-8 text-center text-sm text-[#5F6D80]">
              Chargement du catalogue académique…
            </div>
          ) : result.error !== undefined ? (
            <div className="bg-red-50 rounded-xl border border-red-200 p-6 space-y-3 text-sm text-[#B91C1C]">
              <p role="alert">{result.error}</p>
              <button
                type="button"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                className={`min-h-11 px-4 font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer ${focusRing}`}
              >
                Réessayer
              </button>
            </div>
          ) : publications.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E0E5ED] p-12 text-center space-y-3">
              <p className="text-base font-semibold text-[#0F2442]">
                Aucun travail publié ne correspond à ces critères.
              </p>
              <p className="text-xs text-[#5F6D80]">
                Essayez de modifier vos filtres ou déposez un nouveau document dans la bibliothèque.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className={`min-h-11 px-4 text-xs font-semibold text-white bg-[#1F5294] rounded-lg cursor-pointer ${focusRing}`}
              >
                Réinitialiser la recherche et les filtres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {publications.map((pub) => {
                const isFav = favoriteIds.has(pub.id);
                return (
                  <article
                    key={pub.id}
                    className="min-w-0 bg-white rounded-xl border border-[#E0E5ED] p-4 sm:p-6 flex flex-col justify-between hover:border-[#1F5294] transition-colors"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5F6D80]">
                          <span className="font-semibold text-[#1F5294]">{pub.work_type}</span>
                          <span aria-hidden="true">·</span>
                          <span>{pub.department || pub.faculty || 'Sciences'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">{pub.academic_year || 'Non renseignée'}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(pub.id)}
                          aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                          className={`min-h-11 min-w-11 shrink-0 grid place-items-center rounded-lg transition-colors cursor-pointer ${focusRing} ${
                            isFav
                              ? 'text-[#B91C1C] bg-red-50'
                              : 'text-[#5F6D80] hover:bg-[#F5F7FA]'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      <h3
                        className="text-lg font-bold text-[#0F2442] mt-2 leading-snug"
                      >
                        <a
                          href={`/doc/${encodeURIComponent(pub.id)}`}
                          onClick={(event) => {
                            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                            event.preventDefault();
                            onSelectPublication(pub.id);
                          }}
                          className={`block py-1 break-words hover:text-[#1F5294] hover:underline ${focusRing}`}
                        >
                          {pub.title}
                        </a>
                      </h3>

                      <div className="text-xs text-[#5F6D80] mt-1.5 flex flex-wrap items-center gap-2">
                        <span>
                          Auteur :{' '}
                          <strong className="text-[#0F2442] font-medium">
                            {pub.author_name || 'Non renseigné'}
                          </strong>
                        </span>
                        {pub.promoter_name && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Promoteur : {pub.promoter_name}</span>
                          </>
                        )}
                      </div>

                      <p className="text-xs text-[#5F6D80] mt-3 line-clamp-3 leading-relaxed">
                        {pub.abstract || 'Résumé non renseigné dans le document original.'}
                      </p>
                    </div>

                    {/* Distinct actions — Visitors can only view metadata (title, abstract, category), not read the document */}
                    <div className="pt-4 mt-5 border-t border-[#E0E5ED] flex flex-wrap items-center justify-between gap-2">
                      {user ? (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectPublication(pub.id)}
                              className={`min-h-11 px-3 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap ${focusRing}`}
                            >
                              Fiche détail
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenReader(pub.id, 1)}
                              className={`min-h-11 px-3 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] rounded-lg transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${focusRing}`}
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              Lire
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onAttachToChat(pub)}
                            className={`min-h-11 px-3 text-xs font-semibold text-[#1F5294] hover:bg-[#E8F2FA] rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${focusRing}`}
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            Ajouter au chat
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onSelectPublication(pub.id)}
                            className={`min-h-11 px-3 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap ${focusRing}`}
                          >
                            Voir les métadonnées
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenReader(pub.id, 1)}
                            className={`min-h-11 px-3 text-xs font-semibold text-[#1F5294] hover:bg-[#E8F2FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap ${focusRing}`}
                          >
                            Se connecter pour consulter
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {result?.items && result.pages > 1 && (
            <nav aria-label="Pagination du catalogue" className="flex items-center justify-center gap-3 text-sm">
              <button type="button" disabled={result.page <= 1} onClick={() => changePage(result.page - 1)}
                className={`min-h-11 px-3 rounded-lg border bg-white disabled:opacity-40 ${focusRing}`}>Précédent</button>
              <span>Page {result.page} sur {result.pages}</span>
              <button type="button" disabled={result.page >= result.pages} onClick={() => changePage(result.page + 1)}
                className={`min-h-11 px-3 rounded-lg border bg-white disabled:opacity-40 ${focusRing}`}>Suivant</button>
            </nav>
          )}
        </div>
      </div>

      <dialog
        id="catalog-filters"
        ref={filtersDialog}
        aria-labelledby="catalog-filters-title"
        onClose={() => filtersButton.current?.focus({ preventScroll: true })}
        className="fixed inset-x-0 top-auto bottom-0 m-0 max-w-none w-full max-h-[90dvh] overflow-y-auto rounded-t-2xl bg-white p-4 sm:p-6 text-[#0F2442] backdrop:bg-[#0F2442]/50"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            applyCriteria({ ...criteria, ...draftFilters });
            filtersDialog.current?.close();
          }}
          className="mx-auto max-w-lg space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E0E5ED] pb-2">
            <h2 id="catalog-filters-title" className="text-lg font-bold">Filtres et tri</h2>
            <button
              autoFocus
              type="button"
              onClick={() => filtersDialog.current?.close()}
              aria-label="Fermer les filtres"
              className={`min-h-11 min-w-11 grid place-items-center rounded-lg cursor-pointer hover:bg-[#E8F2FA] ${focusRing}`}
            >
              <X aria-hidden="true" className="w-5 h-5" />
            </button>
          </div>
          <CatalogFilterFields
            filters={draftFilters}
            onChange={(name, value) => setDraftFilters((draft) => ({ ...draft, [name]: value }))}
          />
          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={resetFilters}
              className={`min-h-11 flex-1 px-3 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#667385] rounded-lg cursor-pointer ${focusRing}`}
            >
              Réinitialiser
            </button>
            <button
              type="submit"
              className={`min-h-11 flex-1 px-3 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer ${focusRing}`}
            >
              Appliquer
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
};

interface PublicationDetailViewProps {
  publicationId: string;
  user: UserProfile | null;
  isFavorite: boolean;
  onToggleFavorite: (pubId: string) => Promise<void>;
  onBack: () => void;
  onOpenReader: (pubId: string, page?: number) => void;
  onDiscussWork: (pub: Publication) => void;
}

export const PublicationDetailView: React.FC<PublicationDetailViewProps> = ({
  publicationId,
  user,
  isFavorite,
  onToggleFavorite,
  onBack,
  onOpenReader,
  onDiscussWork,
}) => {
  const [publication, setPublication] = useState<Publication | null>(null);
  const [pages, setPages] = useState<PublicationPage[]>([]);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [citationFormat, setCitationFormat] = useState<CitationFormat>('APA');
  const [citationCopied, setCitationCopied] = useState(false);
  const [copyFeedbackError, setCopyFeedbackError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    api
      .getPublication(publicationId)
      .then((res) => {
        setPublication(res.publication);
        setPages(res.pages);
        setFileSize(res.file?.size_bytes ?? null);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Impossible de charger cette fiche.');
      })
      .finally(() => setLoading(false));
  }, [publicationId, user?.id]);

  const handleShare = async () => {
    if (!publication) return;
    setCopyFeedbackError(null);
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/doc/${encodeURIComponent(publication.id)}`
        : `/doc/${encodeURIComponent(publication.id)}`;
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2500);
    } else {
      setCopyFeedbackError('Impossible de copier le lien automatiquement.');
    }
  };

  const handleCopyCitation = async () => {
    if (!publication) return;
    setCopyFeedbackError(null);
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/doc/${encodeURIComponent(publication.id)}`
        : `/doc/${encodeURIComponent(publication.id)}`;
    const citationText = generateCitation(publication, citationFormat, url);
    const ok = await copyTextToClipboard(citationText);
    if (ok) {
      setCitationCopied(true);
      window.setTimeout(() => setCitationCopied(false), 2500);
    } else {
      setCopyFeedbackError('Impossible de copier la citation automatiquement.');
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-12 text-center text-sm text-[#5F6D80]">
        Chargement de la fiche documentaire…
      </div>
    );
  }

  if (error || !publication) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-12 space-y-4">
        <p className="text-sm text-[#B91C1C]">{error || 'Document introuvable.'}</p>
        <button
          type="button"
          onClick={onBack}
          className={`min-h-11 px-4 text-xs font-semibold bg-[#0F2442] text-white rounded-lg cursor-pointer ${focusRing}`}
        >
          Retour à la bibliothèque
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 pt-3 sm:pt-6 pb-24 space-y-3 sm:space-y-5">
      <button
        type="button"
        onClick={onBack}
        className={`min-h-11 rounded-sm text-xs font-semibold text-[#1F5294] hover:underline inline-flex items-center gap-1.5 cursor-pointer ${focusRing}`}
      >
        <ArrowLeft className="w-4 h-4" />
        Retour à la bibliothèque
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Document Metadata & Abstract */}
        <div className="min-w-0 lg:col-span-8 bg-white rounded-2xl border border-[#E0E5ED] p-4 sm:p-8 space-y-6">
          <div className="space-y-2 border-b border-[#E0E5ED] pb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F6D80]">
              <span className="font-semibold text-[#1F5294] uppercase">{publication.work_type}</span>
              <span aria-hidden="true">·</span>
              <span>{publication.faculty || 'Faculté non renseignée'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-tabular">{publication.academic_year || 'Année non renseignée'}</span>
            </div>
            <h1 className="break-words text-2xl sm:text-3xl font-bold text-[#0F2442]">
              {publication.title}
            </h1>
            <p className="text-sm text-[#5F6D80]">
              Auteur : <strong className="text-[#0F2442]">{publication.author_name || 'Non renseigné'}</strong>
              {' · '}
              Promoteur / Directeur :{' '}
              <strong className="text-[#0F2442]">{publication.promoter_name || 'Non renseigné'}</strong>
            </p>
            <div className="pt-3">
              <button
                type="button"
                onClick={() => onOpenReader(publication.id, 1)}
                className={`min-h-11 px-5 text-sm font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg inline-flex items-center gap-2 cursor-pointer ${focusRing}`}
              >
                <BookOpen aria-hidden="true" className="w-4 h-4" />
                {user ? 'Lire' : 'Se connecter pour lire'}
              </button>
              {!user && (
                <p className="mt-2 text-xs text-[#5F6D80]">Texte intégral et PDF accessibles avec un compte membre.</p>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F2442]">
                Résumé du document
              </h2>
              <VoiceAudioPlayer
                text={`${publication.title}. ${publication.abstract || 'Résumé non renseigné dans le document original.'}`}
                label="Écouter"
                model="aura-2-agathe-fr"
              />
            </div>
            <p className="text-sm text-[#0F2442] leading-relaxed">
              {publication.abstract || 'Non renseigné dans le document original.'}
            </p>
          </div>

          {user && pages.length > 0 && (
            <details className="group rounded-xl border border-[#E0E5ED]">
              <summary className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl bg-[#F5F7FA] px-3 py-2 text-sm font-semibold marker:content-none [&::-webkit-details-marker]:hidden ${focusRing}`}>
                Pages extraites ({pages.length})
                <ChevronDown aria-hidden="true" className="w-4 h-4 shrink-0 group-open:rotate-180" />
              </summary>
              <ol className="divide-y divide-[#E0E5ED]">
                {pages.map((pg) => (
                  <li key={pg.page_number} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="break-words text-xs font-semibold text-[#0F2442]">
                        Page <span className="font-tabular">{pg.page_number}</span> —{' '}
                        {pg.section_label || 'Section documentaire'}
                      </p>
                      <p className="text-xs text-[#5F6D80] line-clamp-1 mt-0.5">
                        {pg.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenReader(publication.id, pg.page_number)}
                      className={`min-h-11 px-2 text-xs font-semibold text-[#1F5294] hover:bg-[#E8F2FA] rounded-lg shrink-0 cursor-pointer ${focusRing}`}
                    >
                      Ouvrir p. {pg.page_number}
                    </button>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>

        {/* Right Sidebar: Institutional Accession Metadata & Actions (Figma "Informations") */}
        <aside className="min-w-0 lg:col-span-4 bg-white rounded-2xl border border-[#E0E5ED] p-4 sm:p-6 space-y-6">
          <h2 className="text-base font-bold text-[#0F2442] border-b border-[#E0E5ED] pb-3">
            Métadonnées du document
          </h2>

          <dl className="space-y-3 text-xs">
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#5F6D80]">Catégorie / Type</dt>
              <dd className="font-semibold text-[#0F2442] text-right">{publication.work_type}</dd>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#5F6D80]">Domaine</dt>
              <dd className="font-medium text-[#0F2442] text-right">
                {publication.domain || publication.department || 'Non renseigné'}
              </dd>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#5F6D80]">Faculté / Filière</dt>
              <dd className="font-medium text-[#0F2442] text-right">
                {publication.faculty || 'Non renseignée'} / {publication.department || 'Non renseignée'}
              </dd>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#5F6D80]">Année académique</dt>
              <dd className="font-tabular font-semibold text-[#0F2442]">
                {publication.academic_year || 'Non renseignée'}
              </dd>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#5F6D80]">Auteur</dt>
              <dd className="font-semibold text-[#0F2442]">
                {publication.author_name || 'Non renseigné'}
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#5F6D80]">Promoteur</dt>
              <dd className="font-medium text-[#0F2442]">
                {publication.promoter_name || 'Non renseigné'}
              </dd>
            </div>
          </dl>

          {user && (
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => onDiscussWork(publication)}
                className={`min-h-11 w-full px-4 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer ${focusRing}`}
              >
                <MessageSquarePlus className="w-4 h-4 text-[#1F5294]" />
                Discuter de ce travail avec l’IA
              </button>

              <a
                href={api.getPdfFileUrl(publication.id, true)}
                download
                className={`min-h-11 w-full px-4 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-xl inline-flex items-center justify-center gap-2 ${focusRing}`}
              >
                <Download className="w-4 h-4" />
                Télécharger le PDF
              </a>
              {publication.status === 'publié' && <OfflineDocumentButton publication={publication} expectedSize={fileSize} />}

              <button
                type="button"
                onClick={() => onToggleFavorite(publication.id)}
                className={`min-h-11 w-full px-4 text-xs font-semibold text-[#0F2442] bg-white hover:bg-[#F5F7FA] border border-[#E0E5ED] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer ${focusRing}`}
              >
                <Heart className={`w-4 h-4 ${isFavorite ? 'text-[#B91C1C] fill-current' : ''}`} />
                {isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              </button>
            </div>
          )}
          {/* Share Link & Academic Citation Box (accessible to everyone viewing the public detail card) */}
          <div className="space-y-3 pt-2 border-t border-[#E0E5ED]">
            <button
              type="button"
              onClick={handleShare}
              className={`min-h-11 w-full px-4 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer ${focusRing}`}
            >
              {shareCopied ? (
                <>
                  <Check className="w-4 h-4 text-[#15803D]" />
                  Lien copié dans le presse-papiers
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 text-[#1F5294]" />
                  Partager
                </>
              )}
            </button>

            <div className="rounded-xl bg-[#F5F7FA] border border-[#E0E5ED] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F2442] inline-flex items-center gap-1.5">
                  <Quote className="w-3.5 h-3.5 text-[#1F5294]" />
                  Citer ce document
                </span>
                <div className="inline-flex items-center bg-white rounded-lg p-0.5 border border-[#E0E5ED]">
                  {(
                    [
                      { id: 'APA', label: 'APA' },
                      { id: 'ISO690', label: 'ISO 690' },
                      { id: 'BIBTEX', label: 'BibTeX' },
                    ] as const
                  ).map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => {
                        setCitationFormat(fmt.id);
                        setCitationCopied(false);
                      }}
                      aria-pressed={citationFormat === fmt.id}
                      className={`min-h-11 min-w-11 px-2 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${focusRing} ${
                        citationFormat === fmt.id
                          ? 'bg-[#1F5294] text-white'
                          : 'text-[#5F6D80] hover:text-[#0F2442]'
                      }`}
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
              </div>

              <pre className="text-[11px] text-[#0F2442] bg-white border border-[#E0E5ED] rounded-lg p-2.5 whitespace-pre-wrap break-words font-sans leading-relaxed max-h-36 overflow-y-auto">
                {generateCitation(
                  publication,
                  citationFormat,
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/doc/${encodeURIComponent(publication.id)}`
                    : `/doc/${encodeURIComponent(publication.id)}`
                )}
              </pre>

              <button
                type="button"
                onClick={handleCopyCitation}
                className={`min-h-11 w-full px-3 text-xs font-semibold text-[#0F2442] bg-white hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${focusRing}`}
              >
                {citationCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Citation copiée ({citationFormat === 'ISO690' ? 'ISO 690' : citationFormat === 'BIBTEX' ? 'BibTeX' : 'APA'})
                  </>
                ) : (
                  <>
                    <Quote className="w-3.5 h-3.5 text-[#1F5294]" />
                    Copier la citation
                  </>
                )}
              </button>
            </div>

            {copyFeedbackError && (
              <p className="text-[11px] text-[#B91C1C]">{copyFeedbackError}</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

interface PdfReaderViewProps {
  publicationId: string;
  initialPage?: number;
  user: UserProfile | null;
  onBack: () => void;
  backLabel?: string;
  onPageChange?: (page: number) => void;
  onAskAssistantFromReader: (pub: Publication) => void;
  onNavigateLogin: () => void;
}

export const PdfReaderView: React.FC<PdfReaderViewProps> = ({
  publicationId,
  initialPage = 1,
  user,
  onBack,
  backLabel = 'Retour à la fiche',
  onPageChange,
  onAskAssistantFromReader,
  onNavigateLogin,
}) => {
  const [publication, setPublication] = useState<Publication | null>(null);
  const [pages, setPages] = useState<PublicationPage[]>([]);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [pageDraft, setPageDraft] = useState(String(initialPage));
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState<'STRUCTURED' | 'NATIVE_PDF'>('STRUCTURED');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const initialPageRef = useRef(initialPage);
  initialPageRef.current = initialPage;
  const callbackRef = useRef(onPageChange);
  callbackRef.current = onPageChange;
  const totalPages = physicalPageCount(pages, publication?.page_count);

  useEffect(() => {
    let active = true;
    setPublication(null);
    setPages([]);
    setError(null);
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    api.getPublication(publicationId)
      .then((res) => {
        if (!active) return;
        setPublication(res.publication);
        setPages(res.pages);
        const count = physicalPageCount(res.pages, res.publication.page_count);
        const requested = initialPageRef.current;
        const startPage = clampReaderPage(requested, count);
        setCurrentPage(startPage);
        setViewMode(count === 0 ? 'NATIVE_PDF' : 'STRUCTURED');
        if (startPage !== requested) callbackRef.current?.(startPage);
        api.recordReadingProgress(publicationId, startPage).catch(() => {});
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Impossible de charger le document.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [publicationId, user?.id, retry]);

  useEffect(() => {
    if (loading || publication?.id !== publicationId) return;
    setCurrentPage(clampReaderPage(initialPage, totalPages));
  }, [initialPage, totalPages, loading, publication?.id, publicationId]);

  useEffect(() => {
    setPageDraft(String(currentPage));
  }, [currentPage]);

  const handlePageChange = (nextPage: number) => {
    if (!Number.isSafeInteger(nextPage) || nextPage < 1 || (totalPages > 0 && nextPage > totalPages)) {
      setPageDraft(String(currentPage));
      return;
    }
    setCurrentPage(nextPage);
    setPageDraft(String(nextPage));
    onPageChange?.(nextPage);
    if (user) api.recordReadingProgress(publicationId, nextPage).catch(() => {});
  };

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-12">
        <div className="bg-white rounded-2xl border border-[#E0E5ED] p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-[#0F2442]">Consultation réservée aux membres</h1>
          <p className="text-sm text-[#667385] max-w-xl mx-auto">
            Le rôle visiteur permet uniquement de voir les métadonnées. Connectez-vous pour ouvrir et lire ce document.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button type="button" onClick={onBack} className={`min-h-11 px-4 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg cursor-pointer ${focusRing}`}>Retour aux métadonnées</button>
            <button type="button" onClick={onNavigateLogin} className={`min-h-11 px-4 text-xs font-semibold text-white bg-[#1F5294] rounded-lg cursor-pointer ${focusRing}`}>Se connecter</button>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-4">
        <h1 className="text-xl font-bold">Impossible d’ouvrir ce document</h1>
        <p role="alert" className="text-sm text-[#B91C1C]">{error}</p>
        <div className="flex flex-wrap gap-2 justify-center">
          <button type="button" onClick={() => setRetry((n) => n + 1)} className={`min-h-11 px-4 text-sm rounded-lg bg-[#1F5294] text-white ${focusRing}`}>Réessayer</button>
          <button type="button" onClick={onBack} className={`min-h-11 px-4 text-sm rounded-lg border border-[#E0E5ED] ${focusRing}`}>{backLabel}</button>
        </div>
      </div>
    );
  }

  if (loading || !publication) {
    return (
      <div role="status" className="max-w-6xl mx-auto px-4 sm:px-8 py-12 text-center text-sm text-[#667385]">
        Ouverture du lecteur documentaire sécurisé…
      </div>
    );
  }

  const activePageObj = readablePage(pages, currentPage);
  const progress = readerProgress(currentPage, totalPages);
  const toolbarButton = 'min-h-11 min-w-11 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 inline-flex items-center justify-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
  const pageLabel = totalPages > 0 ? `Page ${currentPage} sur ${totalPages}` : `Page ${currentPage} · nombre total inconnu`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-5 pb-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className={`min-h-11 inline-flex items-center gap-2 text-sm font-semibold text-[#1F5294] ${focusRing}`}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />{backLabel}
        </button>
        <button type="button" onClick={() => onAskAssistantFromReader(publication)} className={`min-h-11 px-3.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${focusRing}`}>
          <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />Poser une question sur ce travail
        </button>
      </div>

      <div className="bg-white rounded-xl border border-[#E0E5ED] p-4 space-y-3 min-w-0">
        <h1 className="text-lg sm:text-xl font-bold text-[#0F2442] break-words">{publication.title}</h1>
        <p className="text-xs text-[#5F6D80]">{publication.author_name || 'Auteur non renseigné'} · {publication.work_type}</p>
        <div className="flex items-center gap-3 text-xs text-[#5F6D80]">
          <span className="font-semibold font-tabular shrink-0" aria-live="polite">{pageLabel}</span>
          {totalPages > 0 && <div role="progressbar" aria-label="Progression de lecture" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="w-full h-2 overflow-hidden rounded-full bg-[#E0E5ED]"><div style={{ width: `${progress}%` }} className="h-full bg-[#1F5294]" /></div>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-[#F5F7FA] rounded-lg p-1 border border-[#E0E5ED]">
            {([['STRUCTURED', 'Lecture paginée'], ['NATIVE_PDF', 'Flux PDF original']] as const).map(([mode, label]) => (
              <button type="button" key={mode} onClick={() => setViewMode(mode)} aria-pressed={viewMode === mode}
                className={`min-h-11 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${focusRing} ${viewMode === mode ? 'bg-white text-[#0F2442] shadow-xs font-semibold' : 'text-[#5F6D80]'}`}>
                {label}
              </button>
            ))}
          </div>
          {publication.abstract && <VoiceAudioPlayer text={`${publication.title}. ${publication.abstract}`} label="Écouter le résumé" model="aura-2-agathe-fr" compact />}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E0E5ED] overflow-hidden">
        <div className="bg-[#0F2442] text-white px-3 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 text-xs">
          <form className="flex items-center gap-2" onSubmit={(event) => { event.preventDefault(); handlePageChange(Number(pageDraft)); }}>
            <button type="button" disabled={currentPage <= 1} onClick={() => handlePageChange(currentPage - 1)} className={toolbarButton} aria-label="Page précédente"><ChevronLeft className="w-4 h-4" aria-hidden="true" /><span className="hidden sm:inline">Précédente</span></button>
            <label htmlFor="reader-page" className="sr-only">Aller à la page</label>
            <input id="reader-page" type="number" min={1} max={totalPages || undefined} step={1} inputMode="numeric" value={pageDraft}
              onChange={(event) => setPageDraft(event.target.value)} className="min-h-11 w-16 rounded-lg bg-white text-[#0F2442] text-center font-tabular focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" />
            <button type="submit" className={toolbarButton}>Aller</button>
            <button type="button" disabled={totalPages > 0 && currentPage >= totalPages} onClick={() => handlePageChange(currentPage + 1)} className={toolbarButton} aria-label="Page suivante"><span className="hidden sm:inline">Suivante</span><ChevronRight className="w-4 h-4" aria-hidden="true" /></button>
          </form>
          <div className="flex items-center flex-wrap gap-2">
            {viewMode === 'STRUCTURED' && activePageObj && <VoiceAudioPlayer text={`${activePageObj.section_label ? `${activePageObj.section_label}. ` : ''}${activePageObj.content}`} label="Écouter cette page" model="aura-2-agathe-fr" darkToolbar />}
            <button type="button" disabled={zoom <= 80} onClick={() => setZoom((z) => Math.max(80, z - 10))} className={toolbarButton} aria-label="Réduire le zoom"><ZoomOut className="w-4 h-4" aria-hidden="true" /></button>
            <button type="button" onClick={() => setZoom(100)} className={toolbarButton} aria-label="Réinitialiser le zoom"><span className="font-tabular">{zoom}%</span></button>
            <button type="button" disabled={zoom >= 160} onClick={() => setZoom((z) => Math.min(160, z + 10))} className={toolbarButton} aria-label="Augmenter le zoom"><ZoomIn className="w-4 h-4" aria-hidden="true" /></button>
          </div>
        </div>
        {viewMode === 'STRUCTURED' ? (
          <div className="p-2.5 sm:p-12 bg-[#F5F7FA] flex justify-center">
            <article className="bg-white w-full min-w-0 max-w-3xl rounded-lg border border-[#E0E5ED] shadow-xs p-5 sm:p-12 space-y-6 min-h-[460px]">
              <div className="flex items-start justify-between gap-3 text-xs text-[#667385] border-b border-[#E0E5ED] pb-3">
                <span className="min-w-0 break-words">{publication.title}</span>
                <span className="font-tabular font-semibold text-[#1F5294] shrink-0">Page {currentPage}</span>
              </div>
              {activePageObj?.section_label && <h2 style={{ fontSize: `${20 * zoom / 100}px` }} className="font-bold text-[#0F2442] break-words">{activePageObj.section_label}</h2>}
              {activePageObj ? (
                <div style={{ fontSize: `${16 * zoom / 100}px` }} className="text-[#0F2442] leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]">{activePageObj.content}</div>
              ) : (
                <div className="py-6 space-y-3 text-sm text-[#5F6D80]">
                  <p>Aucun texte exploitable extrait pour cette page. Elle peut être vide ou numérisée.</p>
                  <button type="button" onClick={() => setViewMode('NATIVE_PDF')} className={`min-h-11 px-3 rounded-lg border border-[#E0E5ED] text-[#1F5294] font-semibold ${focusRing}`}>Voir la page dans le PDF original</button>
                </div>
              )}
            </article>
          </div>
        ) : (
          <div>
            <p className="bg-[#E8F2FA] px-3 py-2.5 text-xs text-[#0F2442]">Le lecteur PDF du navigateur peut utiliser ses propres commandes. Les sauts via la barre ci-dessus sont enregistrés dans votre progression.</p>
            <iframe title={publication.title} src={`${api.getPdfFileUrl(publication.id, false)}#page=${currentPage}&zoom=${zoom}`} className="w-full h-[65vh] min-h-80 border-0" />
          </div>
        )}
      </div>
    </div>
  );
};

interface SubmitWorkViewProps {
  user: UserProfile | null;
  onNavigate: (view: AppView) => void;
  onSubmitted: () => void;
}

export const SubmitWorkView: React.FC<SubmitWorkViewProps> = ({
  user,
  onNavigate,
  onSubmitted,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractionDone, setExtractionDone] = useState(false);
  const [extractionMethod, setExtractionMethod] = useState<string | null>(null);
  const [probablyScanned, setProbablyScanned] = useState(false);

  const [title, setTitle] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [promoterName, setPromoterName] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [faculty, setFaculty] = useState('');
  const [department, setDepartment] = useState('');
  const [workType, setWorkType] = useState('TFC');
  const [domain, setDomain] = useState('');
  const [abstract, setAbstract] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-4">
        <p className="text-base font-semibold text-[#0F2442]">
          Veuillez vous connecter pour soumettre un document académique.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('LOGIN')}
          className="px-4 py-2.5 text-xs font-semibold bg-[#1F5294] text-white rounded-lg cursor-pointer"
        >
          Se connecter
        </button>
      </div>
    );
  }

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setProbablyScanned(false);
    setError(null);
    setExtracting(true);
    try {
      const preview = await api.extractPdfPreview(file);
      const m = preview.extractedMetadata;
      setTitle(m.title || '');
      setAuthorName(m.authorName || '');
      setPromoterName(m.promoterName || '');
      setAcademicYear(m.academicYear || '');
      setFaculty(m.faculty || '');
      setDepartment(m.department || '');
      if (m.workType) setWorkType(m.workType);
      setDomain(m.domain || '');
      setAbstract(m.abstract || '');
      setExtractionMethod(
        `${preview.pageCount} page(s) analysée(s) · Titre du livre, auteur et résumé proposés automatiquement dès l'upload`
      );
      setProbablyScanned(preview.probablyScanned);
      setExtractionDone(true);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’extraire automatiquement les métadonnées de ce PDF.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Veuillez téléverser un fichier PDF.');
      return;
    }
    if (!rightsConfirmed) {
      setError(
        'Veuillez confirmer que vous disposez des droits ou autorisations nécessaires pour partager ce document.'
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', title);
      formData.append('authorName', authorName);
      formData.append('promoterName', promoterName);
      formData.append('academicYear', academicYear);
      formData.append('faculty', faculty);
      formData.append('department', department);
      formData.append('workType', workType);
      formData.append('domain', domain);
      formData.append('abstract', abstract);

      const res = await api.submitPublication(formData);
      setSuccessMessage(
        `Votre travail « ${res.publication.title} » (${res.pagesExtracted} pages extraites) a été enregistré avec le statut « En attente de validation ».`
      );
      onSubmitted();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors du dépôt du document.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 pb-24 space-y-8">
      <div>
        <p className="text-xs uppercase tracking-widest text-[#1F5294] font-semibold">
          CONTRIBUER À LA BIBLIOTHÈQUE
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2442] mt-1">
          Soumettre un document académique
        </h1>
        <p className="text-sm text-[#667385] mt-1">
          Dès l’upload de votre livre ou mémoire PDF, GALILEO extrait automatiquement le titre, l’auteur et vous propose un résumé structuré prêt à être validé.
        </p>
      </div>

      {successMessage ? (
        <div className="bg-white rounded-2xl border border-[#15803D] p-8 space-y-4">
          <div className="flex items-center gap-2 text-[#15803D] font-bold">
            <CheckCircle2 className="w-6 h-6" />
            <span>Dépôt transmis à la file de validation</span>
          </div>
          <p className="text-sm text-[#0F2442]">{successMessage}</p>
          <p className="text-xs text-[#667385]">
            Conformément aux règles d’intégrité de GALILEO, un travail en attente n’est pas visible dans le catalogue public tant qu’un modérateur ou administrateur n’a pas validé ses métadonnées.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('DASHBOARD')}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-[#1F5294] rounded-lg cursor-pointer"
            >
              Suivre mes soumissions dans Mon Espace
            </button>
            <button
              type="button"
              onClick={() => onNavigate('LIBRARY')}
              className="px-4 py-2.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg cursor-pointer"
            >
              Retour à la bibliothèque
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-8 bg-white rounded-2xl border border-[#E0E5ED] p-6 sm:p-8 space-y-5"
          >
            {/* Step 1: Upload PDF to trigger automatic extraction of Title, Author & Proposed Summary */}
            <div className="p-5 rounded-xl bg-[#F5F7FA] border border-dashed border-[#1F5294] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-sm font-bold text-[#0F2442] flex items-center gap-2 cursor-pointer">
                  <Upload className="w-4 h-4 text-[#1F5294]" />
                  1. Déposer votre livre PDF (Extraction auto : Titre, Auteur & Résumé proposé)
                </label>
                <a
                  href="/api/v1/publications/sample-pdf"
                  download
                  className="text-xs font-semibold text-[#1F5294] hover:underline inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Télécharger un PDF d’exemple pour tester
                </a>
              </div>
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
                className="block w-full text-xs text-[#667385] file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#1F5294] file:text-white hover:file:bg-[#19385E] cursor-pointer"
              />
              {extracting && (
                <p className="text-xs text-[#1F5294] font-medium">
                  Extraction automatique du titre, de l’auteur et génération du résumé proposé en cours…
                </p>
              )}
              {probablyScanned && <p role="status" className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded p-3">PDF probablement scanné : peu de texte détecté. Vérifiez les métadonnées et le PDF visuel ; aucune reconnaissance OCR n’est effectuée.</p>}
              {extractionDone && extractionMethod && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-[#15803D] font-medium flex flex-wrap items-center justify-between gap-2">
                  <span>✓ {extractionMethod}.</span>
                  {selectedFile && (
                    <button
                      type="button"
                      onClick={() => handleFileSelected(selectedFile)}
                      className="text-[#1F5294] font-semibold hover:underline cursor-pointer"
                    >
                      Relancer l’extraction & le résumé
                    </button>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-[#0F2442]">
                  Titre du livre / document *
                </label>
                {extractionDone && title && (
                  <span className="text-[11px] font-semibold text-[#15803D]">
                    Extrait automatiquement
                  </span>
                )}
              </div>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Extrait automatiquement dès l’upload du PDF…"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-[#0F2442]">
                    Auteur(s) du livre
                  </label>
                  {extractionDone && authorName && (
                    <span className="text-[11px] font-semibold text-[#15803D]">
                      Extrait automatiquement
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Extrait automatiquement dès l’upload…"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                  Promoteur / Directeur
                </label>
                <input
                  type="text"
                  value={promoterName}
                  onChange={(e) => setPromoterName(e.target.value)}
                  placeholder="Extrait si mentionné dans le PDF…"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                  Type de document
                </label>
                <select
                  value={workType}
                  onChange={(e) => setWorkType(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E0E5ED] bg-white"
                >
                  <option value="TFC">TFC</option>
                  <option value="MEMOIRE">Mémoire</option>
                  <option value="SYLLABUS">Syllabus</option>
                  <option value="PROJET_TUTORE">Projet tutoré</option>
                  <option value="ARTICLE">Article scientifique</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                  Année académique
                </label>
                <input
                  type="text"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="Ex. 2025-2026"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                  Domaine scientifique
                </label>
                <input
                  type="text"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="Ex. Informatique"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                  Faculté
                </label>
                <input
                  type="text"
                  value={faculty}
                  onChange={(e) => setFaculty(e.target.value)}
                  placeholder="Saisir faculté…"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                  Filière / Département
                </label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Saisir filière / département…"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-[#0F2442]">
                  Résumé proposé automatiquement (modifiable)
                </label>
                {extractionDone && abstract && (
                  <span className="text-[11px] font-semibold text-[#1F5294]">
                    Résumé proposé dès l’upload par GALILEO
                  </span>
                )}
              </div>
              <textarea
                rows={4}
                value={abstract}
                onChange={(e) => setAbstract(e.target.value)}
                placeholder="Dès l’upload du livre PDF, un résumé structuré vous est proposé automatiquement ici…"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#0F2442] cursor-pointer">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                onChange={(e) => setRightsConfirmed(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Je confirme disposer des droits ou autorisations nécessaires pour partager ce document sur GALILEO.
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Dépôt et extraction en cours…' : 'Envoyer pour validation'}
            </button>
          </form>

          {/* Right Guidelines Panel matching Figma "Avant de soumettre" */}
          <aside className="lg:col-span-4 bg-white rounded-2xl border border-[#E0E5ED] p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#0F2442] font-bold text-base">
              <FileText className="w-5 h-5 text-[#1F5294]" />
              <h2>Extraction automatique</h2>
            </div>
            <ul className="space-y-2.5 text-xs text-[#667385] leading-relaxed">
              <li>• Dès l’upload de votre fichier PDF, GALILEO extrait automatiquement le <strong>titre du livre</strong> et l’<strong>auteur</strong>.</li>
              <li>• L’assistant génère et <strong>propose automatiquement un résumé</strong> synthétisant le contenu de l’ouvrage.</li>
              <li>• Vous pouvez librement ajuster ou compléter ce résumé avant l’envoi.</li>
              <li>• Le fichier PDF est stocké de manière sécurisée (Cloudflare R2 + cache local).</li>
              <li>• Les publications déposées passent en statut « En attente de validation » jusqu’à leur approbation par un modérateur ou administrateur.</li>
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
};
