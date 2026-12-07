import React, { useState, useEffect, useRef } from 'react';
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

interface LibraryViewProps {
  user: UserProfile | null;
  favoriteIds: Set<string>;
  onToggleFavorite: (publicationId: string) => Promise<void>;
  onSelectPublication: (pubId: string) => void;
  onOpenReader: (pubId: string, page?: number) => void;
  onAttachToChat: (pub: Publication) => void;
  onNavigate: (view: AppView) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  user,
  favoriteIds,
  onToggleFavorite,
  onSelectPublication,
  onOpenReader,
  onAttachToChat,
  onNavigate,
}) => {
  const [publications, setPublications] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [workType, setWorkType] = useState('ALL');
  const [faculty, setFaculty] = useState('ALL');
  const [year, setYear] = useState('ALL');
  const [domain, setDomain] = useState('ALL');
  const [sort, setSort] = useState('recent');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<FluxRecognizerStatus>('idle');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const recognizerRef = useRef<FluxSpeechRecognizer | null>(null);

  const loadCatalog = async (overrideQuery?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listPublications({
        q: overrideQuery !== undefined ? overrideQuery : searchQuery,
        workType,
        faculty,
        year,
        domain,
        sort,
      });
      setPublications(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement du catalogue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog();
  }, [workType, faculty, year, domain, sort]);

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
      onEndOfTurn: (finalTranscript) => {
        setSearchQuery(finalTranscript);
        loadCatalog(finalTranscript);
      },
      onError: (msg) => {
        setVoiceNotice(msg);
      },
    });
    recognizerRef.current = recognizer;
    await recognizer.start();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadCatalog();
  };

  const resetFilters = () => {
    setSearchQuery('');
    setWorkType('ALL');
    setFaculty('ALL');
    setYear('ALL');
    setDomain('ALL');
    setSort('recent');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 pb-24">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E0E5ED]">
        <div>
          <p className="text-xs uppercase tracking-widest text-[#1F5294] font-semibold">
            EXPLORER LES CONNAISSANCES
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2442] mt-1">
            Bibliothèque académique & scientifique
          </h1>
          <p className="text-sm text-[#667385] mt-1">
            Retrouvez les travaux académiques validés de la communauté GALILEO.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(user ? 'SUBMIT_WORK' : 'LOGIN')}
          className="px-4 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg inline-flex items-center gap-2 cursor-pointer self-start md:self-auto whitespace-nowrap"
        >
          <Upload className="w-4 h-4" />
          Soumettre un document PDF
        </button>
      </div>

      {/* SEARCH & INTERACTIVE TYPE FILTER TABS */}
      <div className="mt-6 space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#667385] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un titre, un auteur, un sujet…"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-[#E0E5ED] rounded-lg focus:outline-none focus:border-[#1F5294]"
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
            className={`px-3 py-2.5 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap min-h-[40px] border transition-colors ${
              voiceStatus === 'listening'
                ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                : voiceStatus === 'connecting' || voiceStatus === 'stopping'
                  ? 'bg-[#E8F2FA] text-[#1F5294] border-[#1F5294]/30'
                  : 'bg-white text-[#0F2442] border-[#E0E5ED] hover:bg-[#E8F2FA] hover:text-[#1F5294]'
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
            className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0F2442] hover:bg-[#19385E] rounded-lg cursor-pointer whitespace-nowrap min-h-[40px]"
          >
            Rechercher
          </button>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden px-3.5 py-2.5 text-xs font-semibold text-[#0F2442] bg-white border border-[#E0E5ED] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap min-h-[40px]"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filtres
          </button>
        </form>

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
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {WORK_TYPE_TABS.map((t) => (
            <button
              key={t.code}
              type="button"
              onClick={() => setWorkType(t.code)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                workType === t.code
                  ? 'bg-[#0F2442] text-white font-semibold'
                  : 'bg-white text-[#667385] border border-[#E0E5ED] hover:text-[#0F2442]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* MAIN GRID: DESKTOP FILTER SIDEBAR + PUBLICATIONS LIST */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Desktop Sidebar Filters */}
        <aside className="hidden lg:block lg:col-span-3 bg-white rounded-xl border border-[#E0E5ED] p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-[#E0E5ED] pb-3">
            <h2 className="text-sm font-bold text-[#0F2442]">Filtrer les documents</h2>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs text-[#1F5294] hover:underline cursor-pointer"
            >
              Réinitialiser
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1.5">
                Faculté
              </label>
              <select
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg"
              >
                <option value="ALL">Toutes les facultés</option>
                <option value="Faculté des Sciences">Faculté des Sciences</option>
                <option value="Faculté des Sciences Économiques et de Gestion">
                  Sciences Économiques & Gestion
                </option>
                <option value="Faculté de Médecine et Santé Publique">
                  Médecine & Santé Publique
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1.5">
                Domaine scientifique
              </label>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg"
              >
                <option value="ALL">Tous les domaines</option>
                <option value="Informatique">Informatique</option>
                <option value="Sciences">Sciences</option>
                <option value="Méthodologie">Méthodologie</option>
                <option value="Économie">Économie</option>
                <option value="Santé">Santé</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1.5">
                Année académique
              </label>
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg"
              >
                <option value="ALL">Toutes les années</option>
                <option value="2025-2026">2025-2026</option>
                <option value="2024-2025">2024-2025</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1.5">
                Trier par
              </label>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg"
              >
                <option value="recent">Plus récents</option>
                <option value="title">Ordre alphabétique (A–Z)</option>
              </select>
            </div>
          </div>
        </aside>

        {/* Publications List */}
        <div className="lg:col-span-9 space-y-4">
          {!user && (
            <div className="bg-[#E8F2FA] border border-[#1F5294]/25 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#0F2442]">
              <span>
                <strong>Mode Visiteur :</strong> vous avez uniquement accès aux métadonnées des documents (titre, résumé, catégorie). La consultation intégrale des documents est réservée aux membres connectés.
              </span>
              <button
                type="button"
                onClick={() => onNavigate('LOGIN')}
                className="px-3.5 py-1.5 font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer whitespace-nowrap"
              >
                Se connecter
              </button>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-[#667385]">
            <span>
              Documents disponibles :{' '}
              <strong className="font-tabular text-[#0F2442]">{publications.length}</strong> travaux publiés
            </span>
          </div>

          {loading ? (
            <div className="bg-white rounded-xl border border-[#E0E5ED] p-12 text-center text-sm text-[#667385]">
              Chargement du catalogue académique…
            </div>
          ) : error ? (
            <div className="bg-red-50 rounded-xl border border-red-200 p-6 text-sm text-[#B91C1C]">
              {error}
            </div>
          ) : publications.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E0E5ED] p-12 text-center space-y-3">
              <p className="text-base font-semibold text-[#0F2442]">
                Aucun travail publié ne correspond à ces critères.
              </p>
              <p className="text-xs text-[#667385]">
                Essayez de modifier vos filtres ou déposez un nouveau document dans la bibliothèque.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1F5294] rounded-lg cursor-pointer"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {publications.map((pub) => {
                const isFav = favoriteIds.has(pub.id);
                return (
                  <article
                    key={pub.id}
                    className="bg-white rounded-xl border border-[#E0E5ED] p-6 flex flex-col justify-between hover:border-[#1F5294] transition-colors"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#667385]">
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
                          className={`p-2 rounded-lg transition-colors cursor-pointer ${
                            isFav
                              ? 'text-[#B91C1C] bg-red-50'
                              : 'text-[#667385] hover:bg-[#F5F7FA]'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      <h3
                        onClick={() => onSelectPublication(pub.id)}
                        className="text-lg font-bold text-[#0F2442] mt-2 hover:text-[#1F5294] cursor-pointer leading-snug"
                      >
                        {pub.title}
                      </h3>

                      <div className="text-xs text-[#667385] mt-1.5 flex flex-wrap items-center gap-2">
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

                      <p className="text-xs text-[#667385] mt-3 line-clamp-3 leading-relaxed">
                        {pub.abstract || 'Résumé non renseigné dans le document original.'}
                      </p>
                    </div>

                    {/* Distinct actions — Visitors can only view metadata (title, abstract, category), not read the document */}
                    <div className="pt-4 mt-5 border-t border-[#E0E5ED] flex flex-wrap items-center justify-between gap-2">
                      {user ? (
                        <>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectPublication(pub.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Fiche détail
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenReader(pub.id, 1)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] rounded-lg transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              Lire
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onAttachToChat(pub)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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
                            className="px-3 py-1.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Voir les métadonnées
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate('LOGIN')}
                            className="px-3 py-1.5 text-xs font-semibold text-[#1F5294] hover:bg-[#E8F2FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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
        </div>
      </div>

      {/* MOBILE BOTTOM SHEET FOR FILTERS */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2442]/50 backdrop-blur-xs flex items-end justify-center lg:hidden">
          <div className="bg-white w-full rounded-t-3xl p-6 space-y-5 max-h-[85vh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-[#E0E5ED] rounded-full mx-auto" />
            <div className="flex items-center justify-between border-b border-[#E0E5ED] pb-3">
              <h2 className="text-base font-bold text-[#0F2442]">Filtrer les documents</h2>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="p-2 text-[#667385]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">Faculté</label>
                <select
                  value={faculty}
                  onChange={(e) => setFaculty(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg"
                >
                  <option value="ALL">Toutes les facultés</option>
                  <option value="Faculté des Sciences">Faculté des Sciences</option>
                  <option value="Faculté des Sciences Économiques et de Gestion">
                    Sciences Économiques & Gestion
                  </option>
                  <option value="Faculté de Médecine et Santé Publique">
                    Médecine & Santé Publique
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">Domaine</label>
                <select
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg"
                >
                  <option value="ALL">Tous les domaines</option>
                  <option value="Informatique">Informatique</option>
                  <option value="Sciences">Sciences</option>
                  <option value="Méthodologie">Méthodologie</option>
                  <option value="Économie">Économie</option>
                  <option value="Santé">Santé</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">Année</label>
                <select
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg"
                >
                  <option value="ALL">Toutes les années</option>
                  <option value="2025-2026">2025-2026</option>
                  <option value="2024-2025">2024-2025</option>
                </select>
              </div>
            </div>

            <div className="pt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={resetFilters}
                className="flex-1 py-3 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] rounded-xl"
              >
                Réinitialiser
              </button>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="flex-1 py-3 text-xs font-semibold text-white bg-[#1F5294] rounded-xl"
              >
                Appliquer
              </button>
            </div>
          </div>
        </div>
      )}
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
  onNavigateLogin: () => void;
}

export const PublicationDetailView: React.FC<PublicationDetailViewProps> = ({
  publicationId,
  user,
  isFavorite,
  onToggleFavorite,
  onBack,
  onOpenReader,
  onDiscussWork,
  onNavigateLogin,
}) => {
  const [publication, setPublication] = useState<Publication | null>(null);
  const [pages, setPages] = useState<PublicationPage[]>([]);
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
      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-12 text-center text-sm text-[#667385]">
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
          className="px-4 py-2 text-xs font-semibold bg-[#0F2442] text-white rounded-lg cursor-pointer"
        >
          Retour à la bibliothèque
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 pb-24 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-semibold text-[#667385] hover:text-[#0F2442] inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Retour à la bibliothèque
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Document Metadata & Abstract */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E0E5ED] p-6 sm:p-8 space-y-6">
          <div className="space-y-2 border-b border-[#E0E5ED] pb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#667385]">
              <span className="font-semibold text-[#1F5294] uppercase">{publication.work_type}</span>
              <span aria-hidden="true">·</span>
              <span>{publication.faculty || 'Faculté non renseignée'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-tabular">{publication.academic_year || 'Année non renseignée'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2442]">
              {publication.title}
            </h1>
            <p className="text-sm text-[#667385]">
              Auteur : <strong className="text-[#0F2442]">{publication.author_name || 'Non renseigné'}</strong>
              {' · '}
              Promoteur / Directeur :{' '}
              <strong className="text-[#0F2442]">{publication.promoter_name || 'Non renseigné'}</strong>
            </p>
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

          {/* Preview of Extracted Pages (Authenticated Members Only) OR Visitor Restriction Notice */}
          {user ? (
            <div className="space-y-3 pt-4 border-t border-[#E0E5ED]">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F2442]">
                Structure & Pages extraites ({pages.length} pages disponibles)
              </h2>
              <div className="space-y-2">
                {pages.map((pg) => (
                  <div
                    key={pg.page_number}
                    className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E0E5ED] flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#0F2442]">
                        Page <span className="font-tabular">{pg.page_number}</span> —{' '}
                        {pg.section_label || 'Section documentaire'}
                      </p>
                      <p className="text-xs text-[#667385] line-clamp-1 mt-0.5">
                        {pg.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenReader(publication.id, pg.page_number)}
                      className="px-3 py-1.5 text-xs font-semibold text-[#1F5294] hover:bg-[#E8F2FA] rounded-lg shrink-0 cursor-pointer"
                    >
                      Ouvrir p. {pg.page_number}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="pt-4 border-t border-[#E0E5ED]">
              <div className="rounded-xl bg-[#F5F7FA] border border-[#E0E5ED] p-5 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-[#1F5294]">
                  Accès Visiteur — Métadonnées uniquement
                </p>
                <p className="text-sm text-[#0F2442] leading-relaxed">
                  En tant que visiteur, vous avez uniquement accès aux métadonnées de ce document (le titre, le résumé et la catégorie). Vous n’êtes pas autorisé à consulter le contenu intégral du document sans compte membre.
                </p>
                <button
                  type="button"
                  onClick={onNavigateLogin}
                  className="px-4 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer"
                >
                  Se connecter pour consulter ce document
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Institutional Accession Metadata & Actions (Figma "Informations") */}
        <aside className="lg:col-span-4 bg-white rounded-2xl border border-[#E0E5ED] p-6 space-y-6">
          <h2 className="text-base font-bold text-[#0F2442] border-b border-[#E0E5ED] pb-3">
            Métadonnées du document
          </h2>

          <dl className="space-y-3 text-xs">
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#667385]">Catégorie / Type</dt>
              <dd className="font-semibold text-[#0F2442] text-right">{publication.work_type}</dd>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#667385]">Domaine</dt>
              <dd className="font-medium text-[#0F2442] text-right">
                {publication.domain || publication.department || 'Non renseigné'}
              </dd>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#667385]">Faculté / Filière</dt>
              <dd className="font-medium text-[#0F2442] text-right">
                {publication.faculty || 'Non renseignée'} / {publication.department || 'Non renseignée'}
              </dd>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#667385]">Année académique</dt>
              <dd className="font-tabular font-semibold text-[#0F2442]">
                {publication.academic_year || 'Non renseignée'}
              </dd>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[#F5F7FA]">
              <dt className="text-[#667385]">Auteur</dt>
              <dd className="font-semibold text-[#0F2442]">
                {publication.author_name || 'Non renseigné'}
              </dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="text-[#667385]">Promoteur</dt>
              <dd className="font-medium text-[#0F2442]">
                {publication.promoter_name || 'Non renseigné'}
              </dd>
            </div>
          </dl>

          {user ? (
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => onOpenReader(publication.id, 1)}
                className="w-full py-3 px-4 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                Lire dans le lecteur interactif
              </button>

              <button
                type="button"
                onClick={() => onDiscussWork(publication)}
                className="w-full py-3 px-4 text-xs font-semibold text-white bg-[#0F2442] hover:bg-[#19385E] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageSquarePlus className="w-4 h-4 text-[#A6DEE3]" />
                Discuter de ce travail avec l’IA
              </button>

              <a
                href={api.getPdfFileUrl(publication.id, true)}
                download
                className="w-full py-2.5 px-4 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-xl inline-flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                Télécharger le PDF
              </a>

              <button
                type="button"
                onClick={() => onToggleFavorite(publication.id)}
                className="w-full py-2.5 px-4 text-xs font-semibold text-[#0F2442] bg-white hover:bg-[#F5F7FA] border border-[#E0E5ED] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Heart className={`w-4 h-4 ${isFavorite ? 'text-[#B91C1C] fill-current' : ''}`} />
                {isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              </button>
            </div>
          ) : (
            <div className="space-y-3 pt-2 border-t border-[#E0E5ED]">
              <p className="text-xs text-[#667385] leading-relaxed">
                La consultation du document complet et son téléchargement PDF sont réservés aux membres connectés.
              </p>
              <button
                type="button"
                onClick={onNavigateLogin}
                className="w-full py-3 px-4 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                Se connecter pour lire le document
              </button>
            </div>
          )}
          {/* Share Link & Academic Citation Box (accessible to everyone viewing the public detail card) */}
          <div className="space-y-3 pt-2 border-t border-[#E0E5ED]">
            <button
              type="button"
              onClick={handleShare}
              className="w-full py-2.5 px-4 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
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
              <div className="flex items-center justify-between gap-2">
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
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                        citationFormat === fmt.id
                          ? 'bg-[#1F5294] text-white'
                          : 'text-[#667385] hover:text-[#0F2442]'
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
                className="w-full py-2 px-3 text-xs font-semibold text-[#0F2442] bg-white hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
  onPageChange?: (page: number) => void;
  onAskAssistantFromReader: (pub: Publication) => void;
  onNavigateLogin: () => void;
}

export const PdfReaderView: React.FC<PdfReaderViewProps> = ({
  publicationId,
  initialPage = 1,
  user,
  onBack,
  onPageChange,
  onAskAssistantFromReader,
  onNavigateLogin,
}) => {
  const [publication, setPublication] = useState<Publication | null>(null);
  const [pages, setPages] = useState<PublicationPage[]>([]);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState<'STRUCTURED' | 'NATIVE_PDF'>('STRUCTURED');
  const [loading, setLoading] = useState(true);
  const initialPageRef = useRef(initialPage);
  initialPageRef.current = initialPage;

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    api
      .getPublication(publicationId)
      .then((res) => {
        setPublication(res.publication);
        setPages(res.pages);
        const requested = initialPageRef.current;
        const startPage =
          requested >= 1 && requested <= (res.pages.length || 1) ? requested : 1;
        setCurrentPage(startPage);
        if (startPage !== requested) {
          onPageChange?.(startPage);
        }
        api.recordReadingProgress(publicationId, startPage).catch(() => {});
      })
      .finally(() => setLoading(false));
  }, [publicationId, user?.id]);

  useEffect(() => {
    if (pages.length === 0) return;
    const clamped =
      initialPage >= 1 && initialPage <= pages.length ? initialPage : 1;
    if (clamped !== currentPage) {
      setCurrentPage(clamped);
    }
  }, [initialPage, pages.length]);

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage > pages.length) return;
    setCurrentPage(nextPage);
    onPageChange?.(nextPage);
    if (user) {
      api.recordReadingProgress(publicationId, nextPage).catch(() => {});
    }
  };

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-12">
        <div className="bg-white rounded-2xl border border-[#E0E5ED] p-8 text-center space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#1F5294]">
            Accès refusé au rôle Visiteur
          </p>
          <h1 className="text-xl font-bold text-[#0F2442]">
            Consultation du document réservée aux membres connectés
          </h1>
          <p className="text-sm text-[#667385] max-w-xl mx-auto">
            Le rôle visiteur permet uniquement de voir les métadonnées des documents (titre, résumé et catégorie). Connectez-vous pour ouvrir et lire ce document.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg cursor-pointer"
            >
              Retour aux métadonnées
            </button>
            <button
              type="button"
              onClick={onNavigateLogin}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer"
            >
              Se connecter
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading || !publication) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12 text-center text-sm text-[#667385]">
        Ouverture du lecteur documentaire sécurisé…
      </div>
    );
  }

  const activePageObj =
    pages.find((p) => p.page_number === currentPage) || pages[0] || null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 pb-24 space-y-4">
      {/* Reader Top Bar */}
      <div className="bg-white rounded-xl border border-[#E0E5ED] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg bg-[#F5F7FA] hover:bg-[#E8F2FA] text-[#0F2442] cursor-pointer shrink-0"
            aria-label="Retour"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-[#0F2442] truncate">
              {publication.title}
            </h1>
            <p className="text-xs text-[#667385] truncate">
              {publication.author_name || 'Auteur non renseigné'} · {publication.work_type} ·{' '}
              <span className="font-tabular">
                Page {currentPage} sur {Math.max(1, pages.length)}
              </span>
            </p>
          </div>
        </div>

        {/* Reader Controls & Contextual AI Action (Parcours C) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-[#F5F7FA] rounded-lg p-1 border border-[#E0E5ED]">
            <button
              type="button"
              onClick={() => setViewMode('STRUCTURED')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'STRUCTURED'
                  ? 'bg-white text-[#0F2442] shadow-xs font-semibold'
                  : 'text-[#667385]'
              }`}
            >
              Lecture paginée
            </button>
            <button
              type="button"
              onClick={() => setViewMode('NATIVE_PDF')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'NATIVE_PDF'
                  ? 'bg-white text-[#0F2442] shadow-xs font-semibold'
                  : 'text-[#667385]'
              }`}
            >
              Flux PDF original
            </button>
          </div>

          {publication.abstract && (
            <VoiceAudioPlayer
              text={`${publication.title}. ${publication.abstract}`}
              label="Écouter le résumé"
              model="aura-2-agathe-fr"
              compact
            />
          )}

          <button
            type="button"
            onClick={() => onAskAssistantFromReader(publication)}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <MessageSquarePlus className="w-4 h-4" />
            Poser une question sur ce travail
          </button>
        </div>
      </div>

      {viewMode === 'STRUCTURED' ? (
        <div className="bg-white rounded-2xl border border-[#E0E5ED] overflow-hidden">
          {/* Pagination & Zoom Toolbar */}
          <div className="bg-[#0F2442] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => handlePageChange(currentPage - 1)}
                className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Précédente
              </button>
              <span className="font-tabular px-2">
                Page {currentPage} / {Math.max(1, pages.length)}
              </span>
              <button
                type="button"
                disabled={currentPage >= pages.length}
                onClick={() => handlePageChange(currentPage + 1)}
                className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
              >
                Suivante
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <VoiceAudioPlayer
                text={
                  activePageObj
                    ? `${activePageObj.section_label ? `${activePageObj.section_label}. ` : ''}${activePageObj.content}`
                    : publication.abstract || publication.title
                }
                label="Écouter cette page"
                model="aura-2-agathe-fr"
                darkToolbar
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(80, z - 10))}
                  className="p-1.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
                  aria-label="Réduire le zoom"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="font-tabular w-12 text-center">{zoom}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(140, z + 10))}
                  className="p-1.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
                  aria-label="Augmenter le zoom"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Paper Canvas */}
          <div className="p-6 sm:p-12 bg-[#F5F7FA] flex justify-center">
            <div
              style={{ fontSize: `${zoom}%` }}
              className="bg-white w-full max-w-3xl rounded-xl border border-[#E0E5ED] shadow-xs p-8 sm:p-12 space-y-6 min-h-[460px]"
            >
              <div className="flex items-center justify-between text-xs text-[#667385] border-b border-[#E0E5ED] pb-3">
                <span>{publication.title}</span>
                <span className="font-tabular font-semibold text-[#1F5294]">
                  Page {activePageObj?.page_number || 1}
                </span>
              </div>

              {activePageObj?.section_label && (
                <h2 className="text-lg font-bold text-[#0F2442]">
                  {activePageObj.section_label}
                </h2>
              )}

              <div className="space-y-3 text-sm sm:text-base text-[#0F2442] leading-relaxed whitespace-pre-line">
                {activePageObj?.content || 'Aucun texte extrait pour cette page.'}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E0E5ED] overflow-hidden h-[680px]">
          <iframe
            title={publication.title}
            src={api.getPdfFileUrl(publication.id, false)}
            className="w-full h-full border-0"
          />
        </div>
      )}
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
