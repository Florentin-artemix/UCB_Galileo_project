import { useState, useEffect } from 'react';
import {
  AppView,
  Publication,
  UserProfile,
} from './types/galileo';
import { api, setApiAuthToken } from './services/api';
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

export default function App() {
  const [currentView, setCurrentView] = useState<AppView>('HOME');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  const [selectedPublicationId, setSelectedPublicationId] = useState<string>('pub-dist-sys');
  const [readerInitialPage, setReaderInitialPage] = useState<number>(1);
  const [activeConversationId, setActiveConversationId] = useState<string | null>('conv-demo-1');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('topic-memoire');
  const [selectedEventId, setSelectedEventId] = useState<string>('evt-bukavu-1');

  // Modal state for Parcours A ("Ajouter au chat" from Library / Home cards)
  const [attachingPublication, setAttachingPublication] = useState<Publication | null>(null);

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

  // Initialize with Aline K. (Membre Standard) so the user can immediately experience Member & Chat features, or switch to Visitor / Premium / Moderator / Admin in 1 click
  useEffect(() => {
    const boot = async () => {
      await refreshCatalog();
      try {
        const res = await api.demoSwitch('user-aline');
        setApiAuthToken(res.token);
        setUser(res.user);
        await refreshFavorites(res.user);
      } catch {
        // ignore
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
      setCurrentView('MODERATION_ADMIN');
    } else if (!res.user && currentView === 'PDF_READER') {
      setCurrentView('PUBLICATION_DETAIL');
    } else if (!res.user && ['DASHBOARD', 'MODERATION_ADMIN', 'SUBMIT_WORK'].includes(currentView)) {
      setCurrentView('HOME');
    }
  };

  const handleLogout = () => {
    setApiAuthToken(null);
    setUser(null);
    setFavoriteIds(new Set());
    if (currentView === 'PDF_READER') {
      setCurrentView('PUBLICATION_DETAIL');
    } else {
      setCurrentView('HOME');
    }
  };

  const handleToggleFavorite = async (pubId: string) => {
    if (!user) {
      setCurrentView('LOGIN');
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
        onNavigate={setCurrentView}
        user={user}
        onDemoSwitch={handleDemoSwitch}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {currentView === 'HOME' && (
          <HomeView
            publications={publications}
            user={user}
            onNavigate={setCurrentView}
            onSelectPublication={(id) => {
              setSelectedPublicationId(id);
              setCurrentView('PUBLICATION_DETAIL');
            }}
            onAskAboutPublication={(pub) => {
              if (!user) {
                setCurrentView('LOGIN');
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
              setSelectedPublicationId(id);
              setCurrentView('PUBLICATION_DETAIL');
            }}
            onOpenReader={(id, page = 1) => {
              if (!user) {
                setCurrentView('LOGIN');
                return;
              }
              setSelectedPublicationId(id);
              setReaderInitialPage(page);
              setCurrentView('PDF_READER');
            }}
            onAttachToChat={(pub) => {
              if (!user) {
                setCurrentView('LOGIN');
                return;
              }
              setAttachingPublication(pub);
            }}
            onNavigate={setCurrentView}
          />
        )}

        {currentView === 'PUBLICATION_DETAIL' && (
          <PublicationDetailView
            publicationId={selectedPublicationId}
            user={user}
            isFavorite={favoriteIds.has(selectedPublicationId)}
            onToggleFavorite={handleToggleFavorite}
            onBack={() => setCurrentView('LIBRARY')}
            onOpenReader={(id, page = 1) => {
              if (!user) {
                setCurrentView('LOGIN');
                return;
              }
              setSelectedPublicationId(id);
              setReaderInitialPage(page);
              setCurrentView('PDF_READER');
            }}
            onDiscussWork={(pub) => {
              if (!user) {
                setCurrentView('LOGIN');
                return;
              }
              setAttachingPublication(pub);
            }}
            onNavigateLogin={() => setCurrentView('LOGIN')}
          />
        )}

        {currentView === 'PDF_READER' && (
          <PdfReaderView
            publicationId={selectedPublicationId}
            initialPage={readerInitialPage}
            user={user}
            onBack={() => setCurrentView('PUBLICATION_DETAIL')}
            onAskAssistantFromReader={(pub) => setAttachingPublication(pub)}
            onNavigateLogin={() => setCurrentView('LOGIN')}
          />
        )}

        {currentView === 'SUBMIT_WORK' && (
          <SubmitWorkView
            user={user}
            onNavigate={setCurrentView}
            onSubmitted={refreshCatalog}
          />
        )}

        {currentView === 'ASSISTANT' && (
          <AssistantView
            user={user}
            activeConversationId={activeConversationId}
            onSelectConversationId={setActiveConversationId}
            allPublications={publications}
            onNavigate={setCurrentView}
            onOpenReaderAtPage={(pubId, page) => {
              setSelectedPublicationId(pubId);
              setReaderInitialPage(page);
              setCurrentView('PDF_READER');
            }}
            onOpenPublicationDetail={(pubId) => {
              setSelectedPublicationId(pubId);
              setCurrentView('PUBLICATION_DETAIL');
            }}
          />
        )}

        {currentView === 'COMMUNITY' && (
          <CommunityForumView
            user={user}
            selectedTopicId={selectedTopicId}
            onSelectTopic={(id) => {
              setSelectedTopicId(id);
              setCurrentView('TOPIC_DETAIL');
            }}
            onNavigate={setCurrentView}
          />
        )}

        {currentView === 'TOPIC_DETAIL' && (
          <TopicDetailView
            topicId={selectedTopicId}
            user={user}
            onBack={() => setCurrentView('COMMUNITY')}
            onNavigateLogin={() => setCurrentView('LOGIN')}
          />
        )}

        {currentView === 'NEW_TOPIC' && (
          <NewTopicView
            onBack={() => setCurrentView('COMMUNITY')}
            onCreated={(topicId) => {
              setSelectedTopicId(topicId);
              setCurrentView('TOPIC_DETAIL');
            }}
          />
        )}

        {currentView === 'BLOG_EVENTS' && (
          <BlogAndEventsView
            onSelectEvent={(evtId) => {
              setSelectedEventId(evtId);
              setCurrentView('EVENT_DETAIL');
            }}
          />
        )}

        {currentView === 'EVENT_DETAIL' && (
          <EventDetailView
            eventId={selectedEventId}
            user={user}
            onBack={() => setCurrentView('BLOG_EVENTS')}
            onNavigateLogin={() => setCurrentView('LOGIN')}
          />
        )}

        {currentView === 'PREMIUM' && (
          <PremiumOfferView
            user={user}
            onUserUpdated={setUser}
            onNavigate={setCurrentView}
          />
        )}

        {currentView === 'DASHBOARD' && (
          <PersonalDashboardView
            user={user}
            onNavigate={setCurrentView}
            onSelectPublication={(id) => {
              setSelectedPublicationId(id);
              setCurrentView('PUBLICATION_DETAIL');
            }}
            onOpenReader={(id, page = 1) => {
              setSelectedPublicationId(id);
              setReaderInitialPage(page);
              setCurrentView('PDF_READER');
            }}
            onUserUpdated={setUser}
          />
        )}

        {currentView === 'MODERATION_ADMIN' && (
          <ModerationAndAdminView
            user={user}
            onNavigate={setCurrentView}
            onOpenReader={(id, page = 1) => {
              setSelectedPublicationId(id);
              setReaderInitialPage(page);
              setCurrentView('PDF_READER');
            }}
            onCatalogChanged={refreshCatalog}
          />
        )}

        {currentView === 'ABOUT' && <AboutView onNavigate={setCurrentView} />}

        {(currentView === 'LOGIN' || currentView === 'REGISTER') && (
          <AuthView
            mode={currentView}
            onNavigate={setCurrentView}
            onSuccess={async (loggedInUser) => {
              setUser(loggedInUser);
              await refreshFavorites(loggedInUser);
              setCurrentView('DASHBOARD');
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
              onClick={() => setCurrentView('ABOUT')}
              className="hover:text-[#0F2442] cursor-pointer"
            >
              À propos & Charte
            </button>
            <button
              type="button"
              onClick={() => setCurrentView('LIBRARY')}
              className="hover:text-[#0F2442] cursor-pointer"
            >
              Bibliothèque
            </button>
            <button
              type="button"
              onClick={() => setCurrentView('COMMUNITY')}
              className="hover:text-[#0F2442] cursor-pointer"
            >
              Communauté
            </button>
            <button
              type="button"
              onClick={() => setCurrentView('PREMIUM')}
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
          setCurrentView('ASSISTANT');
        }}
        onNavigateLogin={() => setCurrentView('LOGIN')}
      />
    </div>
  );
}
