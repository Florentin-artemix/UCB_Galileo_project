import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  MessageSquareText,
  Users,
  Compass,
  UserCheck,
  ShieldAlert,
  X,
  Check,
  LogOut,
  LogIn,
} from 'lucide-react';
import { AppView, UserProfile } from '../types/galileo';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  user: UserProfile | null;
  demoMode?: boolean;
  onDemoSwitch: (demoUserId: string) => Promise<void>;
  onLogout: () => void;
}

const DEMO_PERSONAS = [
  {
    id: 'VISITOR',
    name: 'Visiteur Public',
    roleLabel: 'Non connecté · Catalogue public',
    desc: 'Découverte de l’accueil, bibliothèque publique, forum et événements.',
  },
  {
    id: 'user-aline',
    name: 'Aline K.',
    roleLabel: 'Membre · Formule STANDARD',
    desc: 'Peut déposer des PDF, lire, discuter avec l’IA (max 2 travaux liés/chat).',
  },
  {
    id: 'user-jb',
    name: 'Jean-Baptiste M.',
    roleLabel: 'Membre · Formule PREMIUM',
    desc: 'Jusqu’à 10 travaux liés par conversation IA. Aucun droit admin automatique.',
  },
  {
    id: 'user-david',
    name: 'David M.',
    roleLabel: 'Modérateur Académique',
    desc: 'Valide ou rejette les dépôts PDF et traite les signalements du forum.',
  },
  {
    id: 'user-admin',
    name: 'Sarah N.',
    roleLabel: 'Administratrice GALILEO',
    desc: 'Gère utilisateurs, rôles, catégories, fournisseur IA et audits.',
  },
];

export const NavbarAndMobileNav: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  user,
  demoMode = false,
  onDemoSwitch,
  onLogout,
}) => {
  const [personaModalOpen, setPersonaModalOpen] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const accountTriggerRef = useRef<HTMLButtonElement | null>(null);
  const modalCloseRef = useRef<HTMLButtonElement | null>(null);
  const modalWasOpen = useRef(false);

  const isStaff =
    user?.roles.includes('MODERATOR') || user?.roles.includes('ADMIN');

  const handleSelectPersona = async (id: string) => {
    if (!demoMode) return;
    setSwitchingId(id);
    try {
      await onDemoSwitch(id);
      setPersonaModalOpen(false);
    } catch {
      setPersonaModalOpen(false);
      onNavigate('LOGIN');
    } finally {
      setSwitchingId(null);
    }
  };

  useEffect(() => {
    if (!personaModalOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPersonaModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const frame = window.requestAnimationFrame(() => modalCloseRef.current?.focus());
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.cancelAnimationFrame(frame);
    };
  }, [personaModalOpen]);

  useEffect(() => {
    if (!personaModalOpen && modalWasOpen.current) {
      accountTriggerRef.current?.focus({ preventScroll: true });
    }
    modalWasOpen.current = personaModalOpen;
  }, [personaModalOpen]);

  return (
    <>
      {/* STRICT 3-ZONE TOP BAR CONTRACT */}
      <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#E0E5ED] px-4 sm:px-8 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('HOME')}
          className="font-editorial text-xl font-bold tracking-tight text-[#0F2442] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1F5294]"
        >
          GALILEO
        </button>

        {/* Zone 2: 5 concise single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#667385]">
          <button
            type="button"
            onClick={() => onNavigate('HOME')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              currentView === 'HOME'
                ? 'text-[#0F2442] border-[#1F5294] font-semibold'
                : 'border-transparent hover:text-[#0F2442]'
            }`}
          >
            Accueil
          </button>
          <button
            type="button"
            onClick={() => onNavigate('LIBRARY')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              ['LIBRARY', 'PUBLICATION_DETAIL', 'PDF_READER', 'SUBMIT_WORK'].includes(currentView)
                ? 'text-[#0F2442] border-[#1F5294] font-semibold'
                : 'border-transparent hover:text-[#0F2442]'
            }`}
          >
            Bibliothèque
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ASSISTANT')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              currentView === 'ASSISTANT'
                ? 'text-[#0F2442] border-[#1F5294] font-semibold'
                : 'border-transparent hover:text-[#0F2442]'
            }`}
          >
            Assistant IA
          </button>
          {/* Sections Forum & Événements masquées temporairement (réversible)
          <button
            type="button"
            onClick={() => onNavigate('COMMUNITY')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              ['COMMUNITY', 'TOPIC_DETAIL', 'NEW_TOPIC'].includes(currentView)
                ? 'text-[#0F2442] border-[#1F5294] font-semibold'
                : 'border-transparent hover:text-[#0F2442]'
            }`}
          >
            Communauté
          </button>
          <button
            type="button"
            onClick={() => onNavigate('BLOG_EVENTS')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              ['BLOG_EVENTS', 'EVENT_DETAIL'].includes(currentView)
                ? 'text-[#0F2442] border-[#1F5294] font-semibold'
                : 'border-transparent hover:text-[#0F2442]'
            }`}
          >
            Actualités
          </button>
          */}
        </nav>

        {/* Zone 3: 1 primary action (Account / Persona Switcher) */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            ref={accountTriggerRef}
            onClick={() => {
              if (!user && !demoMode) {
                onNavigate('LOGIN');
                return;
              }
              setPersonaModalOpen(true);
            }}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F5294]"
          >
            {user ? `${user.firstName} ${user.lastName} · ${user.roles.includes('ADMIN') ? 'Admin' : user.roles.includes('MODERATOR') ? 'Modérateur' : user.planCode}` : 'Se connecter'}
          </button>
        </div>
      </header>

      {/* MOBILE FIXED BOTTOM TAB BAR (Thumb Zone Ergonomics, <= 15% viewport height) */}
      <nav
        aria-label="Navigation principale mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-[#E0E5ED] grid grid-cols-4 items-center px-1"
      >
        <button
          type="button"
          onClick={() => onNavigate('HOME')}
          className={`min-h-[44px] flex flex-col items-center justify-center cursor-pointer ${
            currentView === 'HOME' ? 'text-[#1F5294] font-semibold' : 'text-[#667385]'
          }`}
        >
          <Compass className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 whitespace-nowrap">Accueil</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('LIBRARY')}
          className={`min-h-[44px] flex flex-col items-center justify-center cursor-pointer ${
            ['LIBRARY', 'PUBLICATION_DETAIL', 'PDF_READER', 'SUBMIT_WORK'].includes(currentView)
              ? 'text-[#1F5294] font-semibold'
              : 'text-[#667385]'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 whitespace-nowrap">Bibliothèque</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ASSISTANT')}
          className={`min-h-[44px] flex flex-col items-center justify-center cursor-pointer ${
            currentView === 'ASSISTANT'
              ? 'text-[#1F5294] font-semibold'
              : 'text-[#0F2442]'
          }`}
        >
          <MessageSquareText className="w-5 h-5 text-[#1F9EA6]" />
          <span className="text-[10px] mt-0.5 font-semibold whitespace-nowrap">Assistant</span>
        </button>

        {/* Onglet Forum masqué temporairement (réversible)
        <button
          type="button"
          onClick={() => onNavigate('COMMUNITY')}
          className={`min-h-[44px] flex flex-col items-center justify-center cursor-pointer ${
            ['COMMUNITY', 'TOPIC_DETAIL', 'NEW_TOPIC'].includes(currentView)
              ? 'text-[#1F5294] font-semibold'
              : 'text-[#667385]'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 whitespace-nowrap">Forum</span>
        </button>
        */}

        <button
          type="button"
          onClick={() => onNavigate(isStaff ? 'MODERATION_ADMIN' : user ? 'DASHBOARD' : 'LOGIN')}
          className={`min-h-[44px] flex flex-col items-center justify-center cursor-pointer ${
            ['DASHBOARD', 'MODERATION_ADMIN', 'LOGIN', 'REGISTER'].includes(currentView)
              ? 'text-[#1F5294] font-semibold'
              : 'text-[#667385]'
          }`}
        >
          {isStaff ? <ShieldAlert className="w-5 h-5" /> : <UserCheck className="w-5 h-5" />}
          <span className="text-[10px] mt-0.5 whitespace-nowrap">
            {isStaff ? 'Admin' : user ? 'Mon Espace' : 'Compte'}
          </span>
        </button>
      </nav>

      {/* ACCOUNT & ROLE SWITCHER MODAL */}
      {personaModalOpen && (user || demoMode) && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2442]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPersonaModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-dialog-title"
            className="bg-white rounded-2xl border border-[#E0E5ED] shadow-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#E0E5ED]">
              <div>
                <h2 id="account-dialog-title" className="text-lg font-bold text-[#0F2442]">
                  {demoMode ? 'Espace compte et profils de démonstration' : 'Espace compte'}
                </h2>
                <p className="text-xs text-[#667385] mt-0.5">
                  {demoMode
                    ? 'Naviguez vers votre espace ou basculez entre les profils de démonstration.'
                    : 'Gérez votre compte et ouvrez votre espace personnel.'}
                </p>
              </div>
              <button
                type="button"
                ref={modalCloseRef}
                onClick={() => setPersonaModalOpen(false)}
                className="min-h-11 min-w-11 p-2 text-[#667385] hover:text-[#0F2442] rounded-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1F5294]"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Workspace Destinations for Current User */}
            <div className="py-4 border-b border-[#E0E5ED] flex flex-wrap gap-2">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setPersonaModalOpen(false);
                      onNavigate('DASHBOARD');
                    }}
                    className="px-3.5 py-2 text-xs font-medium bg-[#E8F2FA] text-[#1F5294] rounded-lg hover:bg-[#D6E0ED] transition-colors cursor-pointer"
                  >
                    Ouvrir Mon Espace ({user.firstName})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPersonaModalOpen(false);
                      onNavigate('SUBMIT_WORK');
                    }}
                    className="px-3.5 py-2 text-xs font-medium bg-[#F5F7FA] text-[#0F2442] border border-[#E0E5ED] rounded-lg hover:bg-[#E8F2FA] transition-colors cursor-pointer"
                  >
                    Soumettre un PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPersonaModalOpen(false);
                      onNavigate('PREMIUM');
                    }}
                    className="px-3.5 py-2 text-xs font-medium bg-[#F5F7FA] text-[#C78C29] border border-[#E0E5ED] rounded-lg hover:bg-[#E8F2FA] transition-colors cursor-pointer"
                  >
                    Offre Premium ({user.planCode})
                  </button>
                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => {
                        setPersonaModalOpen(false);
                        onNavigate('MODERATION_ADMIN');
                      }}
                      className="px-3.5 py-2 text-xs font-semibold bg-[#0F2442] text-white rounded-lg hover:bg-[#19385E] transition-colors cursor-pointer"
                    >
                      Centre de Modération & Admin
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onLogout();
                      setPersonaModalOpen(false);
                    }}
                    className="px-3 py-2 text-xs font-medium text-[#B91C1C] hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer ml-auto"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Déconnexion
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-2 w-full">
                  <button
                    type="button"
                    onClick={() => {
                      setPersonaModalOpen(false);
                      onNavigate('LOGIN');
                    }}
                    className="flex-1 py-2.5 px-4 text-xs font-semibold text-white bg-[#1F5294] rounded-lg hover:bg-[#19385E] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    Se connecter avec un compte
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPersonaModalOpen(false);
                      onNavigate('REGISTER');
                    }}
                    className="flex-1 py-2.5 px-4 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg hover:bg-[#E8F2FA] cursor-pointer"
                  >
                    Créer un compte
                  </button>
                </div>
              )}
            </div>

            {demoMode && (
              <div className="pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#667385] mb-3">
                  Basculement rapide — Profils de test
                </p>
                <div className="space-y-2">
                  {DEMO_PERSONAS.map((p) => {
                    const isActive =
                      (p.id === 'VISITOR' && !user) || (user && user.id === p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={switchingId === p.id}
                        onClick={() => handleSelectPersona(p.id)}
                        className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start justify-between gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1F5294] ${
                          isActive
                            ? 'bg-[#E8F2FA] border-[#1F5294]'
                            : 'bg-white border-[#E0E5ED] hover:bg-[#F5F7FA]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[#0F2442]">
                              {p.name}
                            </span>
                            <span className="text-xs text-[#667385]">
                              · {p.roleLabel}
                            </span>
                          </div>
                          <p className="text-xs text-[#667385] mt-1">{p.desc}</p>
                        </div>
                        {isActive && (
                          <Check className="w-4 h-4 text-[#1F5294] shrink-0 mt-1" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
