import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import {
  AppView,
  Publication,
  UserProfile,
} from './types/galileo';
import { api, getApiAuthToken, setApiAuthToken } from './services/api';
import { AUTH_TOKEN_STORAGE_KEY, rememberOfflineSession, offlineSessionAvailable } from './services/offlineDocuments';
import { OfflineDocumentsView } from './components/OfflineDocumentsView';
import { NavbarAndMobileNav } from './components/NavbarAndMobileNav';
import { HomeView, AboutView, AuthView } from './components/HomeAndAboutViews';
// Keep first paint (home/navigation) light; route groups load on demand.
const LibraryView = lazy(() => import('./components/LibraryAndReaderViews').then(m => ({ default: m.LibraryView })));
const PublicationDetailView = lazy(() => import('./components/LibraryAndReaderViews').then(m => ({ default: m.PublicationDetailView })));
const PdfReaderView = lazy(() => import('./components/LibraryAndReaderViews').then(m => ({ default: m.PdfReaderView })));
const SubmitWorkView = lazy(() => import('./components/LibraryAndReaderViews').then(m => ({ default: m.SubmitWorkView })));
const AssistantView = lazy(() => import('./components/AssistantView').then(m => ({ default: m.AssistantView })));
const AttachFromLibraryModal = lazy(() => import('./components/AssistantView').then(m => ({ default: m.AttachFromLibraryModal })));
const CommunityForumView = lazy(() => import('./components/CommunityAndEventsViews').then(m => ({ default: m.CommunityForumView })));
const TopicDetailView = lazy(() => import('./components/CommunityAndEventsViews').then(m => ({ default: m.TopicDetailView })));
const NewTopicView = lazy(() => import('./components/CommunityAndEventsViews').then(m => ({ default: m.NewTopicView })));
const BlogAndEventsView = lazy(() => import('./components/CommunityAndEventsViews').then(m => ({ default: m.BlogAndEventsView })));
const EventDetailView = lazy(() => import('./components/CommunityAndEventsViews').then(m => ({ default: m.EventDetailView })));
const PremiumOfferView = lazy(() => import('./components/CommunityAndEventsViews').then(m => ({ default: m.PremiumOfferView })));
const PersonalDashboardView = lazy(() => import('./components/DashboardAndAdminViews').then(m => ({ default: m.PersonalDashboardView })));
const ModerationAndAdminView = lazy(() => import('./components/DashboardAndAdminViews').then(m => ({ default: m.ModerationAndAdminView })));

interface HistoryNavState {
  view: AppView;
  publicationId?: string;
  page?: number;
  readerBackTo?: AppView;
  catalogEntryId?: string;
  catalogSearch?: string;
  catalogScrollY?: number;
  catalogBackSteps?: number;
  loginTarget?: { view: 'PUBLICATION_DETAIL' | 'PDF_READER'; publicationId: string; page?: number };
}

function parsePositivePage(search: string): number {
  try {
    const raw = new URLSearchParams(search).get('page');
    const parsed = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    return 1;
  }
}

function parseLocationToNavState(pathname: string, search: string): HistoryNavState {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';

  if (cleanPath === '/hors-ligne') return { view: 'OFFLINE_LIBRARY' };
  if (cleanPath === '/bibliotheque') {
    return { view: 'LIBRARY', catalogSearch: search || '' };
  }

  const readerMatch = cleanPath.match(/^\/doc\/([^/]+)\/lire$/);
  if (readerMatch) {
    let pubId = readerMatch[1];
    try {
      pubId = decodeURIComponent(readerMatch[1]);
    } catch {
      // keep raw segment if malformed
    }
    return {
      view: 'PDF_READER',
      publicationId: pubId,
      page: parsePositivePage(search),
    };
  }

  const detailMatch = cleanPath.match(/^\/doc\/([^/]+)$/);
  if (detailMatch) {
    let pubId = detailMatch[1];
    try {
      pubId = decodeURIComponent(detailMatch[1]);
    } catch {
      // keep raw segment if malformed
    }
    return {
      view: 'PUBLICATION_DETAIL',
      publicationId: pubId,
    };
  }

  return { view: 'HOME' };
}

function buildUrlForNavState(state: HistoryNavState): string {
  if (state.view === 'OFFLINE_LIBRARY') return '/hors-ligne';
  if (state.view === 'LIBRARY') {
    return `/bibliotheque${state.catalogSearch || ''}`;
  }
  if (state.view === 'PUBLICATION_DETAIL' && state.publicationId) {
    return `/doc/${encodeURIComponent(state.publicationId)}`;
  }
  if (state.view === 'PDF_READER' && state.publicationId) {
    const page = Math.max(1, state.page || 1);
    return `/doc/${encodeURIComponent(state.publicationId)}/lire?page=${page}`;
  }
  return '/';
}

function createCatalogEntryId(): string {
  return window.crypto.getRandomValues(new Uint32Array(2)).join('-');
}

export default function App() {
  const [initialNav] = useState<HistoryNavState>(() => {
    if (typeof window === 'undefined') return { view: 'HOME' };

    const { pathname, search } = window.location;
    const route = parseLocationToNavState(pathname, search);
    const previous = window.history.state as HistoryNavState | null;
    if (pathname === '/' && previous?.loginTarget &&
        (previous.view === 'LOGIN' || previous.view === 'REGISTER')) {
      return previous;
    }

    const initial = previous?.view === route.view ? { ...previous, ...route } : route;
    if (initial.view === 'LIBRARY') initial.catalogEntryId ??= createCatalogEntryId();
    return initial;
  });

  const [currentView, setCurrentView] = useState<AppView>(initialNav.view);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [networkUnavailable, setNetworkUnavailable] = useState(() => !navigator.onLine);
  const [restoringSession, setRestoringSession] = useState<boolean>(() =>
    Boolean(getApiAuthToken())
  );
  const [publications, setPublications] = useState<Publication[] | null>(null);
  const [homeCatalog, setHomeCatalog] = useState<{items: Publication[]; total: number} | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const onOffline = () => setNetworkUnavailable(true);
    const onOnline = () => window.location.reload(); // revalidate server rights before resuming online
    const onStorage = (event: StorageEvent) => {
      if (event.key === AUTH_TOKEN_STORAGE_KEY && event.newValue !== getApiAuthToken()) window.location.reload();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const [selectedPublicationId, setSelectedPublicationId] = useState<string>(
    initialNav.publicationId || 'pub-dist-sys'
  );
  const [readerInitialPage, setReaderInitialPage] = useState<number>(initialNav.page || 1);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string>('topic-memoire');
  const [selectedEventId, setSelectedEventId] = useState<string>('evt-bukavu-1');
  const [catalogSearch, setCatalogSearch] = useState(initialNav.catalogSearch || '');
  const [catalogScrollY, setCatalogScrollY] = useState(initialNav.catalogScrollY);
  const activeCatalogEntry = useRef<{ id: string; scrollToRestore?: number } | null>(null);
  const catalogScrollPositions = useRef(new Map<string, number>());

  // Modal state for Parcours A ("Ajouter au chat" from Library / Home cards)
  const [attachingPublication, setAttachingPublication] = useState<Publication | null>(null);

  const saveCatalogScroll = useCallback(() => {
    const entry = activeCatalogEntry.current;
    const position = entry?.scrollToRestore ?? window.scrollY;
    if (entry) catalogScrollPositions.current.set(entry.id, position);
    return position;
  }, []);

  const navigateTo = useCallback(
    (
      nextView: AppView,
      opts?: Omit<HistoryNavState, 'view' | 'catalogEntryId' | 'catalogScrollY' | 'catalogBackSteps'> & { replace?: boolean }
    ) => {
      const previous = window.history.state as HistoryNavState | null;
      const usesDocumentRoute = nextView === 'PUBLICATION_DETAIL' || nextView === 'PDF_READER';
      const isAuthRoute = nextView === 'LOGIN' || nextView === 'REGISTER';
      let loginTarget = isAuthRoute ? opts?.loginTarget ?? previous?.loginTarget : undefined;
      if (isAuthRoute && !loginTarget && previous?.publicationId &&
          (previous.view === 'PDF_READER' || previous.view === 'PUBLICATION_DETAIL')) {
        loginTarget = { view: previous.view, publicationId: previous.publicationId, page: previous.page };
      }

      if (previous?.view === 'LIBRARY' && nextView === 'LIBRARY' && opts?.catalogSearch === undefined) return;
      if (previous?.view === 'LIBRARY') {
        window.history.replaceState({ ...previous, catalogScrollY: saveCatalogScroll() }, '');
      }

      const nextPubId = opts?.publicationId ?? selectedPublicationId;
      const nextPage = Math.max(1, opts?.page ?? readerInitialPage);
      const nextState: HistoryNavState = { view: nextView };
      if (usesDocumentRoute) nextState.publicationId = nextPubId;
      if (nextView === 'PDF_READER') {
        nextState.page = nextPage;
        if (previous?.view && !opts?.replace &&
            !['PDF_READER', 'LOGIN', 'REGISTER'].includes(previous.view)) {
          nextState.readerBackTo = previous.view;
        } else if (previous?.view === 'PDF_READER' && previous.publicationId === nextPubId) {
          nextState.readerBackTo = previous.readerBackTo;
        }
      }
      if (nextView === 'LIBRARY') {
        nextState.catalogEntryId = createCatalogEntryId();
        nextState.catalogSearch = opts?.catalogSearch ?? '';
      }
      if (loginTarget) nextState.loginTarget = loginTarget;

      // Carry the distance to the exact catalogue entry through detail, reader and login.
      if (usesDocumentRoute || loginTarget) {
        const catalogSteps = previous?.view === 'LIBRARY' ? 0 : previous?.catalogBackSteps;
        if (catalogSteps !== undefined) nextState.catalogBackSteps = catalogSteps + (opts?.replace ? 0 : 1);
      }

      const targetUrl = buildUrlForNavState(nextState);
      if (opts?.replace) window.history.replaceState(nextState, '', targetUrl);
      else window.history.pushState(nextState, '', targetUrl);

      if (usesDocumentRoute) setSelectedPublicationId(nextPubId);
      if (nextView === 'PDF_READER') setReaderInitialPage(nextPage);
      activeCatalogEntry.current = nextState.catalogEntryId ? { id: nextState.catalogEntryId } : null;
      if (nextView === 'LIBRARY') {
        setCatalogSearch(nextState.catalogSearch || '');
        setCatalogScrollY(undefined);
      }
      setCurrentView(nextView);
      window.scrollTo(0, 0);
    },
    [selectedPublicationId, readerInitialPage, saveCatalogScroll]
  );

  const returnToCatalog = () => {
    const catalogSteps = (window.history.state as HistoryNavState | null)?.catalogBackSteps;
    if (catalogSteps) window.history.go(-catalogSteps);
    else navigateTo('LIBRARY');
  };

  const updateCatalogSearch = (search: string) => {
    if (window.location.pathname !== '/bibliotheque' || search === window.location.search) return;
    const catalogEntryId = activeCatalogEntry.current?.id ?? createCatalogEntryId();
    catalogScrollPositions.current.delete(catalogEntryId);
    activeCatalogEntry.current = { id: catalogEntryId };
    const entry: HistoryNavState = { view: 'LIBRARY', catalogEntryId, catalogSearch: search };
    window.history.replaceState(entry, '', buildUrlForNavState(entry));
    setCatalogSearch(search);
    setCatalogScrollY(undefined);
  };

  const handleReaderPageChange = useCallback(
    (nextPage: number) => {
      const safePage = Math.max(1, nextPage);
      setReaderInitialPage(safePage);
      if (typeof window !== 'undefined') {
        const nextState: HistoryNavState = {
          ...window.history.state,
          view: 'PDF_READER',
          publicationId: selectedPublicationId,
          page: safePage,
        };
        window.history.replaceState(nextState, '', buildUrlForNavState(nextState));
      }
    },
    [selectedPublicationId]
  );

  // Seed initial history.state and listen to browser/Android back-forward navigation (popstate)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const originalRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    window.history.replaceState(initialNav, '', buildUrlForNavState(initialNav));
    if (initialNav.catalogEntryId) {
      activeCatalogEntry.current = { id: initialNav.catalogEntryId, scrollToRestore: initialNav.catalogScrollY };
    }

    const handlePopState = (event: PopStateEvent) => {
      // The browser has selected the destination entry, but the old view is still rendered.
      saveCatalogScroll();
      activeCatalogEntry.current = null;
      const rawState = event.state as HistoryNavState | null;
      const target =
        rawState && rawState.view
          ? rawState
          : parseLocationToNavState(window.location.pathname, window.location.search);

      if (target.publicationId) {
        setSelectedPublicationId(target.publicationId);
      }
      if (typeof target.page === 'number' && target.page >= 1) {
        setReaderInitialPage(target.page);
      } else if (target.view === 'PDF_READER') {
        setReaderInitialPage(parsePositivePage(window.location.search));
      }
      if (target.view === 'LIBRARY') {
        const id = target.catalogEntryId ?? createCatalogEntryId();
        const scrollToRestore = catalogScrollPositions.current.get(id) ?? target.catalogScrollY;
        if (!target.catalogEntryId || scrollToRestore !== target.catalogScrollY) {
          window.history.replaceState({ ...target, catalogEntryId: id, catalogScrollY: scrollToRestore }, '');
        }
        activeCatalogEntry.current = { id, scrollToRestore };
        setCatalogSearch(window.location.search);
        setCatalogScrollY(scrollToRestore);
      }
      setCurrentView(target.view);
      window.scrollTo(0, 0);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.history.scrollRestoration = originalRestoration;
    };
  }, [initialNav, saveCatalogScroll]);

  const refreshCatalog = useCallback(() => {
    setPublications(null);
    setHomeCatalog(null);
  }, []);

  useEffect(() => {
    if (currentView !== 'HOME' || homeCatalog !== null) return;
    let active = true;
    api.listPublications({limit: 3, page: 1}).then(res => {
      if (active) setHomeCatalog({items: res.items, total: res.total});
    }).catch(() => {});
    return () => { active = false; };
  }, [currentView, homeCatalog]);

  useEffect(() => {
    if (currentView !== 'ASSISTANT' || publications !== null) return;
    let active = true;
    api.listPublications().then(res => { if (active) setPublications(res.items); }).catch(() => {});
    return () => { active = false; };
  }, [currentView, publications]);

  const refreshFavorites = async (activeUser: UserProfile | null) => {
    if (!activeUser) {
      setFavoriteIds(new Set());
      return;
    }
    try {
      const favs = await api.getFavorites();
      setFavoriteIds(new Set(favs.items.map((p) => p.id)));
    } catch {
      // ignore
    }
  };

  // Restore active session token if present (so pasted /doc/:id/lire?page=N links stay logged in),
  // otherwise attempt demo switch only when DEMO_MODE is explicitly enabled on the server.
  useEffect(() => {
    const demoEnabled = api.getPublicConfig().then(({ demoMode: enabled }) => {
      setDemoMode(enabled === true);
      return enabled === true;
    }).catch(() => false);

    const boot = async () => {
      const storedToken = getApiAuthToken();
      if (storedToken) {
        try {
          const me = await api.getMe();
          if (me.user) {
            setUser(me.user);
            await rememberOfflineSession(me.user.id, storedToken);
            await refreshFavorites(me.user);
            setRestoringSession(false);
            return;
          }
          setApiAuthToken(null);
        } catch (err) {
          // Preserve only a previously server-validated session during a network failure.
          // A server authorization error must still revoke the local session.
          if ((err instanceof TypeError || !navigator.onLine) && await offlineSessionAvailable()) {
            setNetworkUnavailable(true);
            setRestoringSession(false);
            return;
          }
          setApiAuthToken(null);
        }
      }
      setRestoringSession(false);
      if (!(await demoEnabled) || getApiAuthToken()) return;
      try {
        const res = await api.demoSwitch('user-aline');
        setApiAuthToken(res.token);
        if (res.user) await rememberOfflineSession(res.user.id, res.token);
        setUser(res.user);
        await refreshFavorites(res.user);
      } catch {
        // Keep visitor mode if the demo session cannot be started.
      }
    };
    boot();
  }, []);

  const handleDemoSwitch = async (demoUserId: string) => {
    const res = await api.demoSwitch(demoUserId);
    setApiAuthToken(res.token);
    if (res.user) await rememberOfflineSession(res.user.id, res.token);
    setUser(res.user);
    setActiveConversationId(null);
    await refreshFavorites(res.user);
    if (res.user?.roles.includes('ADMIN') || res.user?.roles.includes('MODERATOR')) {
      navigateTo('MODERATION_ADMIN');
    } else if (!res.user && currentView === 'PDF_READER') {
      navigateTo('PUBLICATION_DETAIL', { publicationId: selectedPublicationId });
    } else if (!res.user && ['DASHBOARD', 'MODERATION_ADMIN', 'SUBMIT_WORK'].includes(currentView)) {
      navigateTo('HOME');
    }
  };

  const handleLogout = () => {
    setApiAuthToken(null);
    setUser(null);
    setActiveConversationId(null);
    setFavoriteIds(new Set());
    if (currentView === 'PDF_READER') {
      navigateTo('PUBLICATION_DETAIL', { publicationId: selectedPublicationId });
    } else {
      navigateTo('HOME');
    }
  };

  const handleToggleFavorite = async (pubId: string) => {
    if (!user) {
      navigateTo('LOGIN');
      return;
    }
    const next = new Set(favoriteIds);
    if (next.has(pubId)) {
      await api.removeFavorite(pubId);
      next.delete(pubId);
    } else {
      await api.addFavorite(pubId);
      next.add(pubId);
    }
    setFavoriteIds(next);
  };

  const readerBackTo = (window.history.state as HistoryNavState | null)?.readerBackTo;
  const returnFromReader = () => {
    if (readerBackTo) {
      window.history.back();
    } else {
      navigateTo('PUBLICATION_DETAIL', { publicationId: selectedPublicationId });
    }
  };
  const readerBackLabel =
    readerBackTo === 'ASSISTANT' ? 'Retour à l’assistant' :
    readerBackTo === 'LIBRARY' ? 'Retour à la bibliothèque' :
    readerBackTo === 'DASHBOARD' ? 'Retour à mon espace' :
    readerBackTo === 'HOME' ? 'Retour à l’accueil' : 'Retour à la fiche';

  const openReader = (publicationId: string, page = 1) => {
    if (user) navigateTo('PDF_READER', { publicationId, page });
    else navigateTo('LOGIN', { loginTarget: { view: 'PDF_READER', publicationId, page } });
  };

  if (networkUnavailable) return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#0F2442]">
      <OfflineDocumentsView offline onHome={() => navigateTo('LIBRARY')} onLogout={handleLogout} />
      <div className="max-w-4xl mx-auto px-4 pb-4">
        <button type="button" className="min-h-11 px-4 rounded-lg font-semibold bg-white border border-[#E0E5ED] text-[#1F5294]" onClick={() => window.location.reload()}>Réessayer la connexion</button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#0F2442]">
      <NavbarAndMobileNav
        currentView={currentView}
        onNavigate={(view) => navigateTo(view)}
        user={user}
        demoMode={demoMode}
        onDemoSwitch={handleDemoSwitch}
        onLogout={handleLogout}
      />

      <main className="flex-1">
      <Suspense fallback={<p role="status" className="p-8 text-sm text-center text-[#667385]">Chargement de cet espace…</p>}>
        {user && currentView !== 'OFFLINE_LIBRARY' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-8 flex justify-end">
            <button type="button" className="min-h-11 text-xs font-semibold text-[#1F5294] hover:underline focus-visible:outline-2 focus-visible:outline-[#1F5294]" onClick={() => navigateTo('OFFLINE_LIBRARY')}>Mes documents hors ligne</button>
          </div>
        )}
        {currentView === 'OFFLINE_LIBRARY' && <OfflineDocumentsView offline={false} onHome={() => navigateTo('LIBRARY')} onLogout={handleLogout} />}

        {currentView === 'HOME' && (
          <HomeView
            publications={homeCatalog?.items ?? []}
            totalPublications={homeCatalog?.total ?? 0}
            user={user}
            onOpenReader={openReader}
            onNavigate={(view) => navigateTo(view)}
            onSelectPublication={(id) => {
              navigateTo('PUBLICATION_DETAIL', { publicationId: id });
            }}
            onAskAboutPublication={(pub) => {
              if (!user) {
                navigateTo('LOGIN');
                return;
              }
              setAttachingPublication(pub);
            }}
            onSearchLibrary={(query) => {
              const params = new URLSearchParams();
              if (query.trim()) params.set('q', query.trim());
              navigateTo('LIBRARY', { catalogSearch: params.size ? `?${params}` : '' });
            }}
          />
        )}

        {currentView === 'LIBRARY' && (
          <LibraryView
            user={user}
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
            onSelectPublication={(id) => {
              navigateTo('PUBLICATION_DETAIL', { publicationId: id });
            }}
            onOpenReader={openReader}
            onAttachToChat={(pub) => {
              if (!user) {
                navigateTo('LOGIN');
                return;
              }
              setAttachingPublication(pub);
            }}
            onNavigate={(view) => navigateTo(view)}
            catalogSearch={catalogSearch}
            onCatalogSearchChange={updateCatalogSearch}
            catalogScrollY={catalogScrollY}
            onScrollRestored={() => {
              if (activeCatalogEntry.current) activeCatalogEntry.current.scrollToRestore = undefined;
              setCatalogScrollY(undefined);
            }}
          />
        )}

        {currentView === 'PUBLICATION_DETAIL' && (
          <PublicationDetailView
            publicationId={selectedPublicationId}
            user={user}
            isFavorite={favoriteIds.has(selectedPublicationId)}
            onToggleFavorite={handleToggleFavorite}
            onBack={returnToCatalog}
            onOpenReader={openReader}
            onDiscussWork={(pub) => {
              if (!user) {
                navigateTo('LOGIN', { loginTarget: { view: 'PUBLICATION_DETAIL', publicationId: pub.id } });
                return;
              }
              setAttachingPublication(pub);
            }}
          />
        )}

        {currentView === 'PDF_READER' &&
          (restoringSession ? (
            <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12 text-center text-sm text-[#667385]">
              Ouverture du lecteur documentaire sécurisé…
            </div>
          ) : (
            <PdfReaderView
              publicationId={selectedPublicationId}
              initialPage={readerInitialPage}
              user={user}
              onBack={returnFromReader}
              backLabel={readerBackLabel}
              onPageChange={handleReaderPageChange}
              onAskAssistantFromReader={(pub) => setAttachingPublication(pub)}
              onNavigateLogin={() => {
                navigateTo('LOGIN', {
                  loginTarget: { view: 'PDF_READER', publicationId: selectedPublicationId, page: readerInitialPage },
                });
              }}
            />
          ))}

        {currentView === 'SUBMIT_WORK' && (
          <SubmitWorkView
            user={user}
            onNavigate={(view) => navigateTo(view)}
            onSubmitted={refreshCatalog}
          />
        )}

        {currentView === 'ASSISTANT' && (
          <AssistantView
            user={user}
            activeConversationId={activeConversationId}
            onSelectConversationId={setActiveConversationId}
            allPublications={publications ?? []}
            onNavigate={(view) => navigateTo(view)}
            onOpenReaderAtPage={(pubId, page) => {
              navigateTo('PDF_READER', { publicationId: pubId, page });
            }}
            onOpenPublicationDetail={(pubId) => {
              navigateTo('PUBLICATION_DETAIL', { publicationId: pubId });
            }}
          />
        )}

        {currentView === 'COMMUNITY' && (
          <CommunityForumView
            user={user}
            selectedTopicId={selectedTopicId}
            onSelectTopic={(id) => {
              setSelectedTopicId(id);
              navigateTo('TOPIC_DETAIL');
            }}
            onNavigate={(view) => navigateTo(view)}
          />
        )}

        {currentView === 'TOPIC_DETAIL' && (
          <TopicDetailView
            topicId={selectedTopicId}
            user={user}
            onBack={() => navigateTo('COMMUNITY')}
            onNavigateLogin={() => navigateTo('LOGIN')}
          />
        )}

        {currentView === 'NEW_TOPIC' && (
          <NewTopicView
            onBack={() => navigateTo('COMMUNITY')}
            onCreated={(topicId) => {
              setSelectedTopicId(topicId);
              navigateTo('TOPIC_DETAIL');
            }}
          />
        )}

        {currentView === 'BLOG_EVENTS' && (
          <BlogAndEventsView
            onSelectEvent={(evtId) => {
              setSelectedEventId(evtId);
              navigateTo('EVENT_DETAIL');
            }}
          />
        )}

        {currentView === 'EVENT_DETAIL' && (
          <EventDetailView
            eventId={selectedEventId}
            user={user}
            onBack={() => navigateTo('BLOG_EVENTS')}
            onNavigateLogin={() => navigateTo('LOGIN')}
          />
        )}

        {currentView === 'PREMIUM' && (
          <PremiumOfferView
            user={user}
            onUserUpdated={setUser}
            onNavigate={(view) => navigateTo(view)}
          />
        )}

        {currentView === 'DASHBOARD' && (
          <PersonalDashboardView
            user={user}
            onNavigate={(view) => navigateTo(view)}
            onSelectPublication={(id) => {
              navigateTo('PUBLICATION_DETAIL', { publicationId: id });
            }}
            onOpenReader={(id, page = 1) => {
              navigateTo('PDF_READER', { publicationId: id, page });
            }}
            onUserUpdated={setUser}
          />
        )}

        {currentView === 'MODERATION_ADMIN' && (
          <ModerationAndAdminView
            user={user}
            onNavigate={(view) => navigateTo(view)}
            onOpenReader={(id, page = 1) => {
              navigateTo('PDF_READER', { publicationId: id, page });
            }}
            onCatalogChanged={refreshCatalog}
          />
        )}

        {currentView === 'ABOUT' && <AboutView onNavigate={(view) => navigateTo(view)} />}

        {(currentView === 'LOGIN' || currentView === 'REGISTER') && (
          <AuthView
            mode={currentView}
            onNavigate={(view) => navigateTo(view)}
            onSuccess={async (loggedInUser) => {
              const target = (window.history.state as HistoryNavState | null)?.loginTarget;
              await rememberOfflineSession(loggedInUser.id, getApiAuthToken());
              setUser(loggedInUser);
              setActiveConversationId(null);
              await refreshFavorites(loggedInUser);
              if (target) {
                navigateTo(target.view, {
                  publicationId: target.publicationId,
                  page: target.page,
                  replace: true,
                });
              } else {
                navigateTo('DASHBOARD');
              }
            }}
          />
        )}
      </Suspense>
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="hidden md:block bg-white border-t border-[#E0E5ED] py-8 px-8 text-xs text-[#667385]">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-editorial font-bold text-[#0F2442] mr-2">GALILEO</span>
            <span>Plateforme académique, bibliothèque scientifique & assistant de recherche · Bukavu</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => navigateTo('ABOUT')}
              className="hover:text-[#0F2442] cursor-pointer"
            >
              À propos & Charte
            </button>
            <button
              type="button"
              onClick={() => navigateTo('LIBRARY')}
              className="hover:text-[#0F2442] cursor-pointer"
            >
              Bibliothèque
            </button>
            {/* Lien Communauté masqué temporairement (réversible)
            <button
              type="button"
              onClick={() => navigateTo('COMMUNITY')}
              className="hover:text-[#0F2442] cursor-pointer"
            >
              Communauté
            </button>
            */}
            <button
              type="button"
              onClick={() => navigateTo('PREMIUM')}
              className="hover:text-[#0F2442] cursor-pointer"
            >
              Offre Premium
            </button>
          </div>
        </div>
      </footer>

      {/* Modal for attaching a book from Library / Detail / Reader (Parcours A, B, C) */}
      {attachingPublication && <Suspense fallback={<p role="status" className="fixed bottom-16 inset-x-0 text-center p-3 bg-white text-[#0F2442]">Ouverture de la fenêtre…</p>}>
      <AttachFromLibraryModal
        publication={attachingPublication}
        user={user}
        onClose={() => setAttachingPublication(null)}
        onSuccessOpenChat={(convId) => {
          setAttachingPublication(null);
          setActiveConversationId(convId);
          navigateTo('ASSISTANT');
        }}
        onNavigateLogin={() => navigateTo('LOGIN')}
      />
      </Suspense>}
    </div>
  );
}
