import { useState, useEffect, useCallback } from 'react';
import {
  AppView,
  Publication,
  UserProfile,
} from './types/galileo';
import { api, getApiAuthToken, setApiAuthToken } from './services/api';
import { NavbarAndMobileNav } from './components/NavbarAndMobileNav';
import { HomeView, AboutView, AuthView } from './components/HomeAndAboutViews';
import {
  LibraryView,
  PublicationDetailView,
  PdfReaderView,
  SubmitWorkView,
} from './components/LibraryAndReaderViews';
import {
  AssistantView,
  AttachFromLibraryModal,
} from './components/AssistantView';
import {
  CommunityForumView,
  TopicDetailView,
  NewTopicView,
  BlogAndEventsView,
  EventDetailView,
  PremiumOfferView,
} from './components/CommunityAndEventsViews';
import {
  PersonalDashboardView,
  ModerationAndAdminView,
} from './components/DashboardAndAdminViews';

interface HistoryNavState {
  view: AppView;
  publicationId?: string;
  page?: number;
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

  if (cleanPath === '/bibliotheque') {
    return { view: 'LIBRARY' };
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
  if (state.view === 'LIBRARY') {
    return '/bibliotheque';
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

export default function App() {
  const [initialNav] = useState<HistoryNavState>(() =>
    typeof window !== 'undefined'
      ? parseLocationToNavState(window.location.pathname, window.location.search)
      : { view: 'HOME' }
  );

  const [currentView, setCurrentView] = useState<AppView>(initialNav.view);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [restoringSession, setRestoringSession] = useState<boolean>(() =>
    Boolean(getApiAuthToken())
  );
  const [publications, setPublications] = useState<Publication[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  const [selectedPublicationId, setSelectedPublicationId] = useState<string>(
    initialNav.publicationId || 'pub-dist-sys'
  );
  const [readerInitialPage, setReaderInitialPage] = useState<number>(initialNav.page || 1);
  const [activeConversationId, setActiveConversationId] = useState<string | null>('conv-demo-1');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('topic-memoire');
  const [selectedEventId, setSelectedEventId] = useState<string>('evt-bukavu-1');
  const [postLoginTarget, setPostLoginTarget] = useState<HistoryNavState | null>(null);

  // Modal state for Parcours A ("Ajouter au chat" from Library / Home cards)
  const [attachingPublication, setAttachingPublication] = useState<Publication | null>(null);

  const navigateTo = useCallback(
    (
      nextView: AppView,
      opts?: { publicationId?: string; page?: number; replace?: boolean }
    ) => {
      const nextPubId = opts?.publicationId ?? selectedPublicationId;
      const nextPage =
        opts?.page ?? (nextView === 'PDF_READER' ? readerInitialPage : 1);

      if (opts?.publicationId) {
        setSelectedPublicationId(opts.publicationId);
      }
      if (nextView === 'PDF_READER') {
        setReaderInitialPage(Math.max(1, nextPage));
      }
      setCurrentView(nextView);

      if (typeof window !== 'undefined') {
        const nextState: HistoryNavState = {
          view: nextView,
          ...(nextView === 'PUBLICATION_DETAIL' || nextView === 'PDF_READER'
            ? { publicationId: nextPubId }
            : {}),
          ...(nextView === 'PDF_READER' ? { page: Math.max(1, nextPage) } : {}),
        };
        const targetUrl = buildUrlForNavState(nextState);
        if (opts?.replace) {
          window.history.replaceState(nextState, '', targetUrl);
        } else {
          window.history.pushState(nextState, '', targetUrl);
        }
      }
    },
    [selectedPublicationId, readerInitialPage]
  );

  const handleReaderPageChange = useCallback(
    (nextPage: number) => {
      const safePage = Math.max(1, nextPage);
      setReaderInitialPage(safePage);
      if (typeof window !== 'undefined') {
        const nextState: HistoryNavState = {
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

    const currentParsed = parseLocationToNavState(
      window.location.pathname,
      window.location.search
    );
    window.history.replaceState(
      currentParsed,
      '',
      buildUrlForNavState(currentParsed)
    );

    const handlePopState = (event: PopStateEvent) => {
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
      setCurrentView(target.view);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const refreshCatalog = async () => {
    try {
      const res = await api.listPublications();
      setPublications(res.items);
    } catch {
      // ignore
    }
  };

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
    const boot = async () => {
      await refreshCatalog();
      const storedToken = getApiAuthToken();
      if (storedToken) {
        try {
          const me = await api.getMe();
          if (me.user) {
            setUser(me.user);
            await refreshFavorites(me.user);
            setRestoringSession(false);
            return;
          }
          setApiAuthToken(null);
        } catch {
          setApiAuthToken(null);
        }
      }
      setRestoringSession(false);
      try {
        const res = await api.demoSwitch('user-aline');
        setApiAuthToken(res.token);
        setUser(res.user);
        await refreshFavorites(res.user);
      } catch {
        // DEMO_MODE is disabled by default; remain in public Visitor mode
      }
    };
    boot();
  }, []);

  const handleDemoSwitch = async (demoUserId: string) => {
    const res = await api.demoSwitch(demoUserId);
    setApiAuthToken(res.token);
    setUser(res.user);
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

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#0F2442]">
      <NavbarAndMobileNav
        currentView={currentView}
        onNavigate={(view) => navigateTo(view)}
        user={user}
        onDemoSwitch={handleDemoSwitch}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {currentView === 'HOME' && (
          <HomeView
            publications={publications}
            user={user}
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
            onOpenReader={(id, page = 1) => {
              if (!user) {
                setPostLoginTarget({ view: 'PDF_READER', publicationId: id, page });
                navigateTo('LOGIN');
                return;
              }
              navigateTo('PDF_READER', { publicationId: id, page });
            }}
            onAttachToChat={(pub) => {
              if (!user) {
                navigateTo('LOGIN');
                return;
              }
              setAttachingPublication(pub);
            }}
            onNavigate={(view) => navigateTo(view)}
          />
        )}

        {currentView === 'PUBLICATION_DETAIL' && (
          <PublicationDetailView
            publicationId={selectedPublicationId}
            user={user}
            isFavorite={favoriteIds.has(selectedPublicationId)}
            onToggleFavorite={handleToggleFavorite}
            onBack={() => navigateTo('LIBRARY')}
            onOpenReader={(id, page = 1) => {
              if (!user) {
                setPostLoginTarget({ view: 'PDF_READER', publicationId: id, page });
                navigateTo('LOGIN');
                return;
              }
              navigateTo('PDF_READER', { publicationId: id, page });
            }}
            onDiscussWork={(pub) => {
              if (!user) {
                setPostLoginTarget({ view: 'PUBLICATION_DETAIL', publicationId: pub.id });
                navigateTo('LOGIN');
                return;
              }
              setAttachingPublication(pub);
            }}
            onNavigateLogin={() => {
              setPostLoginTarget({
                view: 'PUBLICATION_DETAIL',
                publicationId: selectedPublicationId,
              });
              navigateTo('LOGIN');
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
              onBack={() =>
                navigateTo('PUBLICATION_DETAIL', { publicationId: selectedPublicationId })
              }
              onPageChange={handleReaderPageChange}
              onAskAssistantFromReader={(pub) => setAttachingPublication(pub)}
              onNavigateLogin={() => {
                setPostLoginTarget({
                  view: 'PDF_READER',
                  publicationId: selectedPublicationId,
                  page: readerInitialPage,
                });
                navigateTo('LOGIN');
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
            allPublications={publications}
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
              setUser(loggedInUser);
              await refreshFavorites(loggedInUser);
              if (postLoginTarget) {
                const target = postLoginTarget;
                setPostLoginTarget(null);
                navigateTo(target.view, {
                  publicationId: target.publicationId,
                  page: target.page,
                });
              } else {
                navigateTo('DASHBOARD');
              }
            }}
          />
        )}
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
    </div>
  );
}
