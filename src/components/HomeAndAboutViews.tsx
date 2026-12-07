import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  MessageSquareText,
  Users,
  Upload,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppView, Publication, UserProfile } from '../types/galileo';
import { api, setApiAuthToken } from '../services/api';

interface HomeViewProps {
  publications: Publication[];
  totalPublications: number;
  user: UserProfile | null;
  onNavigate: (view: AppView) => void;
  onSelectPublication: (pubId: string) => void;
  onOpenReader: (pubId: string) => void;
  onAskAboutPublication: (pub: Publication) => void;
  onSearchLibrary: (query: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  publications,
  totalPublications,
  user,
  onNavigate,
  onSelectPublication,
  onOpenReader,
  onAskAboutPublication,
  onSearchLibrary,
}) => {
  const recentWorks = publications.slice(0, 3);

  return (
    <div className="space-y-16 pb-16">
      {/* HERO SECTION — Aligned with Figma PDF */}
      <section className="bg-[#0F2442] text-white border-b border-[#19385E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 sm:py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="min-w-0 lg:col-span-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <p className="text-xs uppercase tracking-widest text-[#A6DEE3] font-medium">
                Bibliothèque universitaire · Bukavu
              </p>
              <h1 className="text-3xl sm:text-5xl font-bold leading-tight text-white max-w-2xl">
                La connaissance ne doit pas avoir de frontières.
              </h1>
              <p className="text-sm sm:text-lg text-[#D6E0ED] leading-relaxed max-w-xl">
                Explorez les TFC, mémoires, syllabus et articles scientifiques de la communauté Galileo.
              </p>
            </div>

            <div className="space-y-3">
              <form
                role="search"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const query = new FormData(form).get('q');
                  onSearchLibrary(typeof query === 'string' ? query : '');
                }}
                className="flex items-center gap-2 max-w-xl"
              >
                <label htmlFor="home-library-search" className="sr-only">Rechercher dans la bibliothèque</label>
                <input
                  id="home-library-search"
                  name="q"
                  type="search"
                  placeholder="Titre, auteur ou sujet"
                  className="min-h-12 min-w-0 flex-1 rounded-lg bg-white px-3 sm:px-4 text-base text-[#0F2442] placeholder:text-[#667385] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A6DEE3]"
                />
                <button
                  type="submit"
                  className="min-h-12 shrink-0 cursor-pointer rounded-lg bg-[#A6DEE3] px-3 sm:px-4 text-sm font-semibold text-[#0F2442] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Rechercher
                </button>
              </form>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <button
                type="button"
                onClick={() => onNavigate('LIBRARY')}
                className="min-h-11 text-sm font-semibold text-white hover:underline rounded-sm inline-flex items-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A6DEE3]"
              >
                Explorer la bibliothèque
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ASSISTANT')}
                className="min-h-11 text-sm font-medium text-[#D6E0ED] hover:text-white rounded-sm inline-flex items-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A6DEE3]"
              >
                <MessageSquareText className="w-4 h-4 text-[#A6DEE3]" />
                Ouvrir l’assistant IA
              </button>
              <button
                type="button"
                onClick={() => onNavigate(user ? 'SUBMIT_WORK' : 'LOGIN')}
                className="min-h-11 text-sm font-medium text-[#D6E0ED] hover:text-white rounded-sm inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A6DEE3]"
              >
                <Upload className="w-4 h-4" />
                Soumettre un PDF
              </button>
              </div>
            </div>

            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-6 text-xs text-[#D6E0ED]">
              <span>Étudiants</span>
              <span aria-hidden="true">·</span>
              <span>Chercheurs</span>
              <span aria-hidden="true">·</span>
              <span>Enseignants</span>
              <span aria-hidden="true">·</span>
              <span>Innovateurs</span>
              <span aria-hidden="true">·</span>
              <span>Ancrage Universitaire Bukavu</span>
            </div>
          </div>

          <div className="lg:col-span-5 flex">
            <div className="relative w-full rounded-2xl overflow-hidden border border-white/15 bg-[#192638] min-h-[260px]">
              <img
                src="/src/assets/images/galileo_hero_campus_1794249580666.webp"
                alt="Salle de lecture et de recherche universitaire GALILEO"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0F2442]/90 via-[#0F2442]/30 to-transparent flex flex-col justify-end p-6">
                <p className="text-xs text-[#A6DEE3] uppercase tracking-wider">
                  Archive Scientifique Vérifiée
                </p>
                <p className="text-sm font-medium text-white mt-1">
                  Chaque travail déposé fait l’objet d’une extraction réelle de ses métadonnées et d’une validation académique avant publication.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 01 / 02 / 03 — DÉCOUVRIR GALILEO */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8">
        <div className="max-w-2xl mb-8">
          <p className="text-xs uppercase tracking-widest text-[#1F5294] font-semibold">
            DÉCOUVRIR GALILEO
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2442] mt-1">
            Tout le savoir académique dans un seul espace.
          </h2>
          <p className="text-sm text-[#667385] mt-2">
            Toutes les ressources et les échanges académiques réunis dans un même environnement sobre, rigoureux et accessible sur ordinateur comme sur mobile.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-[#E0E5ED] p-6 flex flex-col justify-between">
            <div>
              <span className="font-tabular text-xs font-semibold text-[#1F5294]">
                01. BIBLIOTHÈQUE NUMÉRIQUE
              </span>
              <h3 className="text-lg font-bold text-[#0F2442] mt-2">
                Documents et publications vérifiés
              </h3>
              <p className="text-sm text-[#667385] mt-2 leading-relaxed">
                Consultez les TFC, mémoires, syllabus, projets tutorés et articles scientifiques avec des métadonnées authentiques extraites des manuscrits.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('LIBRARY')}
              className="mt-6 text-xs font-semibold text-[#1F5294] hover:text-[#19385E] inline-flex items-center gap-1.5 cursor-pointer self-start"
            >
              Parcourir le catalogue
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Tuile Forum masquée temporairement (réversible)
          <div className="bg-white rounded-xl border border-[#E0E5ED] p-6 flex flex-col justify-between">
            <div>
              <span className="font-tabular text-xs font-semibold text-[#1F5294]">
                02. FORUM COMMUNAUTAIRE
              </span>
              <h3 className="text-lg font-bold text-[#0F2442] mt-2">
                Les idées grandissent ensemble
              </h3>
              <p className="text-sm text-[#667385] mt-2 leading-relaxed">
                Posez vos questions méthodologiques, débattez entre étudiants et chercheurs et participez aux rencontres scientifiques de Bukavu.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('COMMUNITY')}
              className="mt-6 text-xs font-semibold text-[#1F5294] hover:text-[#19385E] inline-flex items-center gap-1.5 cursor-pointer self-start"
            >
              Rejoindre les discussions
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          */}

          <div className="bg-white rounded-xl border border-[#E0E5ED] p-6 flex flex-col justify-between">
            <div>
              <span className="font-tabular text-xs font-semibold text-[#1F9EA6]">
                02. INTELLIGENCE ARTIFICIELLE NATIVE
              </span>
              <h3 className="text-lg font-bold text-[#0F2442] mt-2">
                Assistant à deux niveaux de lecture
              </h3>
              <p className="text-sm text-[#667385] mt-2 leading-relaxed">
                Interrogez l’ensemble du catalogue publié (Mode Plateforme) ou attachez un mémoire précis (Mode Document) avec citations de pages vérifiables.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('ASSISTANT')}
              className="mt-6 text-xs font-semibold text-[#1F9EA6] hover:text-[#1F7378] inline-flex items-center gap-1.5 cursor-pointer self-start"
            >
              Interroger l’assistant
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* LES DERNIÈRES RESSOURCES — Zero-Pill Discipline */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs uppercase tracking-widest text-[#1F5294] font-semibold">
              À DÉCOUVRIR
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2442] mt-1">
              Les dernières ressources publiées
            </h2>
            <p className="text-sm text-[#667385] mt-1">
              Des travaux académiques et scientifiques validés pour enrichir vos recherches.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('LIBRARY')}
            className="text-sm font-semibold text-[#1F5294] hover:text-[#19385E] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            Voir toute la bibliothèque ({totalPublications})
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {recentWorks.map((pub) => (
            <article
              key={pub.id}
              className="bg-white rounded-xl border border-[#E0E5ED] p-6 flex flex-col justify-between hover:border-[#1F5294] transition-colors"
            >
              <div>
                {/* Unboxed metadata with typographic separators (Zero-Pill Discipline) */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#667385]">
                  <span className="font-semibold text-[#1F5294]">{pub.work_type}</span>
                  <span aria-hidden="true">·</span>
                  <span>{pub.department || pub.faculty || 'Sciences'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-tabular">{pub.academic_year || '2025'}</span>
                </div>

                <h3 className="text-lg font-bold text-[#0F2442] mt-2 leading-snug">
                  {pub.title}
                </h3>

                <p className="text-xs text-[#667385] mt-1">
                  Auteur : <span className="text-[#0F2442] font-medium">{pub.author_name || 'Non renseigné'}</span>
                </p>

                <p className="text-sm text-[#667385] mt-3 line-clamp-3 leading-relaxed">
                  {pub.abstract || 'Aucun résumé renseigné dans le document original.'}
                </p>
              </div>

              <div className="pt-5 mt-5 border-t border-[#E0E5ED] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectPublication(pub.id)}
                  className="min-h-11 px-3.5 py-2 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] rounded-lg transition-colors cursor-pointer"
                >
                  {user ? 'Consulter la fiche' : 'Voir les métadonnées'}
                </button>
                {user ? (
                  <button
                    type="button"
                    onClick={() => onAskAboutPublication(pub)}
                    className="min-h-11 px-3.5 py-2 text-xs font-semibold text-[#1F5294] hover:bg-[#E8F2FA] rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquareText className="w-3.5 h-3.5" />
                    Ajouter au chat
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenReader(pub.id)}
                    className="min-h-11 px-3.5 py-2 text-xs font-semibold text-[#1F5294] hover:bg-[#E8F2FA] rounded-lg transition-colors cursor-pointer"
                  >
                    Se connecter pour lire
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* INSTITUTIONAL CALLOUT — BUKAVU & PREMIUM / À PROPOS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8">
        <div className="bg-white rounded-2xl border border-[#E0E5ED] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-3">
            <p className="text-xs uppercase tracking-widest text-[#1F9EA6] font-semibold">
              INTÉGRITÉ SCIENTIFIQUE & ANCRAGE UNIVERSITAIRE
            </p>
            <h2 className="text-2xl font-bold text-[#0F2442]">
              Faire circuler les connaissances pour faire naître les découvertes.
            </h2>
            <p className="text-sm text-[#667385] leading-relaxed max-w-2xl">
              GALILEO prend forme autour de la communauté universitaire de Bukavu et développe des collaborations avec les établissements d’enseignement supérieur et de recherche. Chaque contribution est vérifiée avant publication.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-3">
            <button
              type="button"
              onClick={() => onNavigate('ABOUT')}
              className="px-4 py-2.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] hover:bg-[#E8F2FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              À propos & Charte
            </button>
            <button
              type="button"
              onClick={() => onNavigate('PREMIUM')}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0F2442] hover:bg-[#19385E] rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#C78C29]" />
              Découvrir GALILEO Premium
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

export const AboutView: React.FC<{ onNavigate: (view: AppView) => void }> = ({
  onNavigate,
}) => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-10 space-y-12 pb-20">
      <div className="space-y-4 border-b border-[#E0E5ED] pb-8">
        <p className="text-xs uppercase tracking-widest text-[#1F5294] font-semibold">
          À PROPOS DE NOUS
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#0F2442]">
          Le savoir se partage. La recherche nous rassemble.
        </h1>
        <p className="text-base text-[#667385] leading-relaxed max-w-2xl">
          GALILEO est une plateforme académique, scientifique et communautaire qui rapproche les étudiants, les enseignants et les chercheurs autour de productions vérifiées.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl border border-[#E0E5ED]">
          <h2 className="text-lg font-bold text-[#0F2442]">Notre vision</h2>
          <p className="text-sm text-[#667385] mt-2 leading-relaxed">
            Construire une communauté scientifique ouverte, dynamique et collaborative où les travaux de fin de cycle et mémoires servent de socle aux recherches futures.
          </p>
        </div>
        <div className="bg-white p-6 rounded-xl border border-[#E0E5ED]">
          <h2 className="text-lg font-bold text-[#0F2442]">Notre mission</h2>
          <p className="text-sm text-[#667385] mt-2 leading-relaxed">
            Rendre les connaissances accessibles, garantir la véracité des métadonnées documentaires et valoriser les productions académiques locales et internationales.
          </p>
        </div>
        <div className="bg-white p-6 rounded-xl border border-[#E0E5ED]">
          <h2 className="text-lg font-bold text-[#0F2442]">Nos valeurs</h2>
          <p className="text-sm text-[#667385] mt-2 leading-relaxed">
            Curiosité, rigueur méthodologique, partage équitable du savoir, intégrité scientifique (aucune citation inventée) et innovation pédagogique.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E0E5ED] p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-2 text-[#1F5294] font-semibold text-sm">
          <ShieldCheck className="w-5 h-5" />
          <span>Ancrage universitaire & Règles de confidentialité</span>
        </div>
        <p className="text-sm text-[#667385] leading-relaxed">
          GALILEO prend forme autour de la communauté universitaire de Bukavu et souhaite développer des collaborations avec les établissements d’enseignement supérieur et de recherche. Chaque document PDF déposé demeure protégé et n’est publié qu’après validation humaine des métadonnées extraites. Les conversations avec l’assistant IA sont privées et strictement isolées par compte.
        </p>
        <div className="pt-2 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('LIBRARY')}
            className="px-4 py-2 text-xs font-semibold bg-[#1F5294] text-white rounded-lg hover:bg-[#19385E] cursor-pointer"
          >
            Explorer la bibliothèque
          </button>
          {/* Lien Forum masqué temporairement (réversible)
          <button
            type="button"
            onClick={() => onNavigate('COMMUNITY')}
            className="px-4 py-2 text-xs font-semibold bg-[#F5F7FA] text-[#0F2442] border border-[#E0E5ED] rounded-lg hover:bg-[#E8F2FA] cursor-pointer"
          >
            Accéder au Forum GALILEO
          </button>
          */}
        </div>
      </div>
    </div>
  );
};

interface AuthViewProps {
  mode: 'LOGIN' | 'REGISTER';
  onNavigate: (view: AppView) => void;
  onSuccess: (user: UserProfile) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ mode, onNavigate, onSuccess }) => {
  const [accountType, setAccountType] = useState<'STUDENT' | 'TEACHER' | 'RESEARCHER' | 'OTHER'>('STUDENT');
  const [matricule, setMatricule] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [institution, setInstitution] = useState('Université Catholique de Bukavu');
  const [faculty, setFaculty] = useState('Faculté des Sciences');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedCharter, setAcceptedCharter] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'REGISTER') {
      if (password !== confirmPassword) {
        setError('Les mots de passe ne correspondent pas.');
        return;
      }
      if (!acceptedCharter) {
        setError('Veuillez accepter la charte d’utilisation de GALILEO.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'LOGIN') {
        const res = await api.login(email, password);
        setApiAuthToken(res.token);
        onSuccess(res.user);
      } else {
        const res = await api.register({
          firstName,
          lastName,
          email,
          password,
          institution,
          faculty,
          accountType,
          ...(accountType === 'STUDENT' ? { matricule } : {}),
        });
        setApiAuthToken(res.token);
        onSuccess(res.user);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur d’authentification.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-10 pb-20">
      <div className="bg-white rounded-2xl border border-[#E0E5ED] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5 bg-[#0F2442] text-white p-8 flex flex-col justify-between">
          <div className="space-y-4">
            <p className="text-xs uppercase tracking-widest text-[#A6DEE3] font-semibold">
              COMMUNAUTÉ ACADÉMIQUE GALILEO
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold leading-snug">
              Le savoir se partage. Connectez-vous à votre communauté.
            </h1>
            <p className="text-sm text-[#D6E0ED] leading-relaxed">
              Rejoignez une communauté académique qui partage, apprend et innove. Accédez à la bibliothèque complète, déposez vos travaux et interrogez l’assistant IA.
            </p>
          </div>
          <div className="pt-8 border-t border-white/10 text-xs text-[#D6E0ED] space-y-1">
            <p className="font-semibold text-white">Accès académique vérifié</p>
            <p>
              Les étudiants UCB s’inscrivent avec leur numéro matricule. Les comptes enseignants, chercheurs et externes sont activés après vérification par l’administration.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 p-6 sm:p-10">
          <h2 className="text-xl font-bold text-[#0F2442]">
            {mode === 'LOGIN'
              ? 'Connectez-vous pour accéder à votre espace'
              : 'Rejoignez GALILEO en quelques étapes'}
          </h2>
          <p className="text-xs text-[#667385] mt-1">
            {mode === 'LOGIN'
              ? 'Saisissez vos identifiants académiques.'
              : 'Créez votre compte pour consulter, contribuer et participer aux discussions.'}
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'REGISTER' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                    Type de compte
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) =>
                      setAccountType(
                        e.target.value as 'STUDENT' | 'TEACHER' | 'RESEARCHER' | 'OTHER'
                      )
                    }
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] bg-white focus:outline-none focus:border-[#1F5294]"
                  >
                    <option value="STUDENT">Étudiant UCB</option>
                    <option value="TEACHER">Enseignant</option>
                    <option value="RESEARCHER">Chercheur</option>
                    <option value="OTHER">Autre</option>
                  </select>
                </div>

                {accountType === 'STUDENT' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                      Numéro matricule UCB
                    </label>
                    <input
                      type="text"
                      required
                      value={matricule}
                      onChange={(e) => setMatricule(e.target.value)}
                      placeholder="Ex. 05/24.13730"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] focus:outline-none focus:border-[#1F5294]"
                    />
                    <p className="mt-1 text-[11px] text-[#667385]">
                      Il figure sur votre carte d'étudiant, par exemple 05/24.13730.
                    </p>
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-[#F5F7FA] border border-[#E0E5ED] text-xs text-[#667385]">
                    Les comptes enseignants, chercheurs et externes ne requièrent pas de numéro matricule. Votre compte sera créé en attente de validation : vous pourrez consulter le catalogue public immédiatement, puis l’assistant IA et les fonctions vocales dès activation par l’administration.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                      Prénom
                    </label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Ex. Aline"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] focus:outline-none focus:border-[#1F5294]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                      Nom
                    </label>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Ex. K."
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] focus:outline-none focus:border-[#1F5294]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                      Établissement
                    </label>
                    <input
                      type="text"
                      value={institution}
                      onChange={(e) => setInstitution(e.target.value)}
                      placeholder="Saisir établissement…"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] focus:outline-none focus:border-[#1F5294]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                      Faculté / Domaine
                    </label>
                    <input
                      type="text"
                      value={faculty}
                      onChange={(e) => setFaculty(e.target.value)}
                      placeholder="Saisir faculté / domaine…"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] focus:outline-none focus:border-[#1F5294]"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                Adresse e-mail
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Saisir adresse e-mail…"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] focus:outline-none focus:border-[#1F5294]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                Mot de passe
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Saisir mot de passe…"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] focus:outline-none focus:border-[#1F5294]"
              />
            </div>

            {mode === 'REGISTER' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                    Confirmer le mot de passe
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirmer le mot de passe…"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] focus:outline-none focus:border-[#1F5294]"
                  />
                </div>
                <label className="flex items-start gap-2.5 text-xs text-[#667385] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedCharter}
                    onChange={(e) => setAcceptedCharter(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    En créant votre compte, vous acceptez la charte d’utilisation et d’intégrité scientifique de GALILEO.
                  </span>
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {loading
                ? 'Traitement en cours…'
                : mode === 'LOGIN'
                  ? 'Se connecter'
                  : 'Créer mon compte'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#E0E5ED] text-center text-xs text-[#667385]">
            {mode === 'LOGIN' ? (
              <>
                Vous n’avez pas de compte ?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('REGISTER')}
                  className="font-semibold text-[#1F5294] hover:underline cursor-pointer"
                >
                  Créer un compte
                </button>
              </>
            ) : (
              <>
                Vous avez déjà un compte ?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('LOGIN')}
                  className="font-semibold text-[#1F5294] hover:underline cursor-pointer"
                >
                  Se connecter
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
