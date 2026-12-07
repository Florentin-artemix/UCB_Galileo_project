import React, { useState, useEffect, useRef } from 'react';
import {
  Heart,
  FileText,
  MessageSquare,
  History,
  Bell,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Cpu,
  Users,
  FolderTree,
  ClipboardList,
  Upload,
  Sparkles,
  Play,
  KeyRound,
  Search,
} from 'lucide-react';
import {
  AppView,
  UserProfile,
  Publication,
  PublicationDecision,
  NotificationItem,
  ReportItem,
  AuditLogItem,
  AISettingsView,
  StorageSettingsView,
} from '../types/galileo';
import { api } from '../services/api';

const publicationStatusLabel = (status: Publication['status']) => ({
  en_attente_validation: 'En attente de validation',
  corrections_demandees: 'Corrections demandées',
  publié: 'Publié',
  rejeté: 'Rejeté',
})[status];

const decisionLabels: Record<PublicationDecision['action'], string> = {
  SUBMITTED: 'Dépôt enregistré', CORRECTIONS_REQUESTED: 'Corrections demandées',
  RESUBMITTED: 'Correction transmise', APPROVED: 'Publication validée', REJECTED: 'Rejet',
};

function DecisionHistory({ publicationId }: { publicationId: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PublicationDecision[] | null>(null);
  const [error, setError] = useState('');
  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true); setItems(null); setError('');
    try { const data = await api.getPublicationDecisions(publicationId); setItems(data.items); }
    catch (err) { setError(err instanceof Error ? err.message : 'Impossible de charger l’historique.'); }
  };
  return <div className="space-y-2 text-xs">
    <button type="button" onClick={toggle} aria-expanded={open}
      className="min-h-11 font-semibold text-[#1F5294] hover:underline">Historique des décisions {open ? '−' : '+'}</button>
    {open && <div className="border-l-2 border-[#E0E5ED] pl-3 space-y-2">
      {error ? <p role="alert" className="text-[#B91C1C]">{error}</p> : items === null ? <p role="status">Chargement…</p>
        : items.length === 0 ? <p>Aucun historique enregistré pour ce dépôt antérieur.</p>
          : items.map(item => <div key={item.id}>
            <p className="font-semibold text-[#0F2442]">{decisionLabels[item.action]} · {new Date(item.created_at).toLocaleString('fr-FR')}</p>
            {item.reason && <p className="break-words text-[#667385]">{item.reason}</p>}
          </div>)}
    </div>}
  </div>;
}

function CorrectionUpload({ publicationId, onDone }: { publicationId: string; onDone: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rights, setRights] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !rights || busy) return;
    setBusy(true); setError('');
    try { await api.resubmitPublication(publicationId, file); await onDone(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Impossible de transmettre la correction.'); }
    finally { setBusy(false); }
  };
  return <form onSubmit={submit} className="rounded-lg bg-[#F5F7FA] p-3 space-y-2">
    <label className="block text-xs font-semibold text-[#0F2442]">PDF corrigé
      <input type="file" required disabled={busy} accept=".pdf,application/pdf"
        onChange={e => setFile(e.target.files?.[0] || null)}
        className="mt-2 block w-full text-xs file:min-h-11 file:rounded-lg file:border-0 file:bg-[#E8F2FA] file:text-[#1F5294]" />
    </label>
    <label className="flex items-start gap-2 text-xs text-[#0F2442]">
      <input type="checkbox" checked={rights} onChange={e => setRights(e.target.checked)} required disabled={busy} />
      Je confirme disposer des droits nécessaires pour transmettre ce fichier corrigé.
    </label>
    <button type="submit" disabled={!file || !rights || busy} className="min-h-11 px-3 text-xs rounded-lg bg-[#1F5294] text-white font-semibold disabled:opacity-50">
      {busy ? 'Transmission…' : 'Renvoyer pour validation'}
    </button>
    {error && <p role="alert" className="text-xs text-[#B91C1C]">{error}</p>}
  </form>;
}

interface PersonalDashboardProps {
  user: UserProfile | null;
  onNavigate: (view: AppView) => void;
  onSelectPublication: (id: string) => void;
  onOpenReader: (id: string, page?: number) => void;
  onUserUpdated: (user: UserProfile) => void;
}

export const PersonalDashboardView: React.FC<PersonalDashboardProps> = ({
  user,
  onNavigate,
  onSelectPublication,
  onOpenReader,
  onUserUpdated,
}) => {
  const [metrics, setMetrics] = useState({
    favoritesCount: 0,
    submissionsCount: 0,
    discussionsCount: 0,
    historyCount: 0,
    conversationsCount: 0,
  });
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [submissions, setSubmissions] = useState<Publication[]>([]);
  const [favorites, setFavorites] = useState<Publication[]>([]);
  const [history, setHistory] = useState<Publication[]>([]);
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'FAVORITES' | 'HISTORY' | 'SETTINGS'>('OVERVIEW');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const requestEpoch = useRef(0);

  const [firstName, setFirstName] = useState(user?.firstName || '');
  const [lastName, setLastName] = useState(user?.lastName || '');
  const [institution, setInstitution] = useState(user?.institution || '');
  const [faculty, setFaculty] = useState(user?.faculty || '');
  const [profileSaved, setProfileSaved] = useState(false);

  const loadData = async () => {
    if (!user) return;
    const epoch = ++requestEpoch.current;
    setLoading(true); setLoadError('');
    try {
      const [dashRes, favRes, histRes, subRes] = await Promise.all([
        api.getDashboard(), api.getFavorites(), api.getReadingHistory(), api.getMySubmissions(),
      ]);
      if (epoch !== requestEpoch.current) return;
      setMetrics(dashRes.metrics);
      setNotifications(dashRes.notifications);
      setSubmissions(subRes.items);
      setFavorites(favRes.items);
      setHistory(histRes.items);
    } catch (err) {
      if (epoch === requestEpoch.current) setLoadError(err instanceof Error ? err.message : 'Impossible de charger votre espace.');
    } finally { if (epoch === requestEpoch.current) setLoading(false); }
  };

  useEffect(() => {
    ++requestEpoch.current;
    setHistory([]); setFavorites([]); setSubmissions([]); setNotifications([]);
    if (user) {
      setFirstName(user.firstName);
      setLastName(user.lastName);
      setInstitution(user.institution || '');
      setFaculty(user.faculty || '');
      loadData();
    }
    return () => { ++requestEpoch.current; };
  }, [user]);

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-4">
        <p className="text-base font-bold text-[#0F2442]">
          Connectez-vous pour accéder à votre espace personnel GALILEO.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('LOGIN')}
          className="px-4 py-2 text-xs font-semibold bg-[#1F5294] text-white rounded-lg cursor-pointer"
        >
          Se connecter
        </button>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.updateProfile({ firstName, lastName, institution, faculty });
    onUserUpdated(res.user);
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2000);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 pb-24 space-y-8">
      {/* Header matching Figma "MON ESPACE — Bonjour, Aline" */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E0E5ED] pb-6">
        <div>
          <p className="text-xs uppercase tracking-widest text-[#1F5294] font-semibold">
            MON ESPACE PERSONNEL
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2442] mt-1">
            Bonjour, {user.firstName}
          </h1>
          <p className="text-sm text-[#667385] mt-1">
            Retrouvez vos ressources, suivez vos documents soumis et poursuivez vos activités académiques.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('SUBMIT_WORK')}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Soumettre un document
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ASSISTANT')}
            className="px-4 py-2.5 text-xs font-semibold text-[#0F2442] bg-white border border-[#E0E5ED] hover:bg-[#E8F2FA] rounded-lg cursor-pointer"
          >
            Ouvrir mes conversations ({metrics.conversationsCount})
          </button>
        </div>
      </div>

      {loadError && <div role="alert" className="p-4 border border-red-200 bg-red-50 rounded-lg text-sm text-[#B91C1C]">
        {loadError} <button type="button" onClick={loadData} className="ml-2 underline min-h-11">Réessayer</button>
      </div>}
      {loading && <p role="status" className="text-sm text-[#667385]">Chargement de votre espace…</p>}
      {!loading && !loadError && history[0] && <section aria-label="Reprendre votre dernière lecture" className="bg-[#0F2442] rounded-xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#BCD6F0] uppercase tracking-wider">Continuer à étudier</p>
          <h2 className="font-bold text-base break-words mt-1">{history[0].title}</h2>
          <p className="text-sm text-[#DCEAF7]">Dernière page lue : {history[0].last_page || 1}</p>
        </div>
        <button type="button" onClick={() => onOpenReader(history[0].id, history[0].last_page || 1)}
          className="min-h-11 px-4 rounded-lg bg-white text-[#0F2442] font-bold text-sm inline-flex items-center justify-center gap-2 shrink-0"><Play className="w-4 h-4" />Reprendre</button>
      </section>}
      {!loading && !loadError && submissions.some(p => p.status === 'corrections_demandees') && <button type="button"
        onClick={() => { setActiveTab('OVERVIEW'); requestAnimationFrame(() => document.getElementById('my-submissions')?.scrollIntoView({ block: 'start' })); }}
        className="w-full min-h-11 p-3 bg-amber-50 border border-amber-200 rounded-lg text-left text-sm text-amber-900 font-semibold">
        {submissions.filter(p => p.status === 'corrections_demandees').length} dépôt(s) nécessitent votre attention — transmettre les corrections
      </button>}

      {/* Tabular Metric Cards matching Figma */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('FAVORITES')}
          className="bg-white rounded-xl border border-[#E0E5ED] p-2.5 sm:p-5 text-left hover:border-[#1F5294] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#667385]">
            <span className="text-xs font-medium">Favoris</span>
            <Heart className="w-4 h-4 text-[#B91C1C]" />
          </div>
          <p className="font-tabular text-2xl sm:text-3xl font-bold text-[#0F2442] mt-2">
            {String(metrics.favoritesCount).padStart(2, '0')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('OVERVIEW')}
          className="bg-white rounded-xl border border-[#E0E5ED] p-2.5 sm:p-5 text-left hover:border-[#1F5294] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#667385]">
            <span className="text-xs font-medium">Documents soumis</span>
            <FileText className="w-4 h-4 text-[#1F5294]" />
          </div>
          <p className="font-tabular text-2xl sm:text-3xl font-bold text-[#0F2442] mt-2">
            {String(metrics.submissionsCount).padStart(2, '0')}
          </p>
        </button>

        {/* Tuile Discussions Forum masquée temporairement (réversible)
        <button
          type="button"
          onClick={() => onNavigate('COMMUNITY')}
          className="bg-white rounded-xl border border-[#E0E5ED] p-2.5 sm:p-5 text-left hover:border-[#1F5294] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#667385]">
            <span className="text-xs font-medium">Discussions</span>
            <MessageSquare className="w-4 h-4 text-[#1F9EA6]" />
          </div>
          <p className="font-tabular text-2xl sm:text-3xl font-bold text-[#0F2442] mt-2">
            {String(metrics.discussionsCount).padStart(2, '0')}
          </p>
        </button>
        */}

        <button
          type="button"
          onClick={() => setActiveTab('HISTORY')}
          className="bg-white rounded-xl border border-[#E0E5ED] p-5 text-left hover:border-[#1F5294] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#667385]">
            <span className="text-xs font-medium">Historique de lecture</span>
            <History className="w-4 h-4 text-[#0F2442]" />
          </div>
          <p className="font-tabular text-2xl sm:text-3xl font-bold text-[#0F2442] mt-2">
            {String(metrics.historyCount).padStart(2, '0')}
          </p>
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E0E5ED] pb-3 overflow-x-auto">
        {[
          { id: 'OVERVIEW', label: "Vue d'ensemble & Soumissions" },
          { id: 'FAVORITES', label: `Mes favoris (${favorites.length})` },
          { id: 'HISTORY', label: `Historique de lecture (${history.length})` },
          { id: 'SETTINGS', label: 'Profil & Paramètres' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#0F2442] text-white'
                : 'bg-white text-[#667385] border border-[#E0E5ED] hover:text-[#0F2442]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'OVERVIEW' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: My Submitted Documents & Validation Status */}
          <div id="my-submissions" className="lg:col-span-7 space-y-4 scroll-mt-20">
            <h2 className="text-base font-bold text-[#0F2442]">
              Suivi de mes travaux déposés
            </h2>
            {loading ? <p role="status" className="text-xs">Chargement…</p> : submissions.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E0E5ED] p-6 text-sm text-[#667385] space-y-2">
                <p>Vous n’avez pas encore déposé de travail académique.</p>
                <button type="button" onClick={() => onNavigate('SUBMIT_WORK')} className="min-h-11 text-[#1F5294] font-semibold">Déposer mon premier document</button>
              </div>
            ) : (
              submissions.map((sub) => (
                <div key={sub.id} className="bg-white rounded-xl border border-[#E0E5ED] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#1F5294]">{sub.work_type}</span>
                    <span className={sub.status === 'publié' ? 'text-[#15803D] font-semibold' : sub.status === 'en_attente_validation' ? 'text-amber-800 font-semibold' : 'text-[#B91C1C] font-semibold'}>{publicationStatusLabel(sub.status)}</span>
                    {Boolean(sub.probably_scanned) && <span className="bg-amber-50 text-amber-900 px-2 py-1 rounded">PDF probablement scanné</span>}
                  </div>
                  <h3 className="text-sm font-bold text-[#0F2442] break-words">{sub.title}</h3>
                  {sub.rejection_reason && <p className="text-xs text-[#B91C1C] break-words">Motif : {sub.rejection_reason}</p>}
                  {sub.status === 'corrections_demandees' && user.permissions.includes('publication.submit') && sub.submitted_by === user.id &&
                    <CorrectionUpload publicationId={sub.id} onDone={loadData} />}
                  <div className="flex flex-wrap gap-3 items-start">
                    <button type="button" onClick={() => onSelectPublication(sub.id)} className="min-h-11 px-3 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] rounded-lg">Voir la fiche</button>
                  </div>
                  <DecisionHistory key={sub.updated_at} publicationId={sub.id} />
                </div>
              ))
            )}
          </div>

          {/* Right: Notifications & Active Plan Card */}
          <aside className="lg:col-span-5 space-y-6">
            <div className="bg-white rounded-xl border border-[#E0E5ED] p-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#667385]">
                  Votre formule
                </span>
                <Sparkles className="w-4 h-4 text-[#C78C29]" />
              </div>
              <p className="text-xl font-bold text-[#0F2442]">{user.planCode}</p>
              <p className="text-xs text-[#667385]">
                Quota documentaire : jusqu’à <strong className="font-tabular">{user.maxAttachedDocs}</strong> travaux attachés par conversation IA.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('PREMIUM')}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0F2442] hover:bg-[#19385E] rounded-lg cursor-pointer"
              >
                Gérer mon abonnement
              </button>
            </div>

            <div className="bg-white rounded-xl border border-[#E0E5ED] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F2442] flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#1F5294]" />
                  Activité récente & Notifications
                </h3>
                <button
                  type="button"
                  onClick={async () => {
                    await api.markAllNotificationsRead();
                    loadData();
                  }}
                  className="text-[11px] text-[#1F5294] hover:underline cursor-pointer"
                >
                  Tout marquer lu
                </button>
              </div>
              <div className="space-y-3">
                {notifications.length === 0 && <p className="text-sm text-[#667385]">Vous êtes à jour.</p>}
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3 rounded-lg border text-xs space-y-1 ${
                      n.read_at
                        ? 'bg-white border-[#E0E5ED]'
                        : 'bg-[#E8F2FA]/60 border-[#1F5294]/30'
                    }`}
                  >
                    <p className="font-semibold text-[#0F2442]">{n.title}</p>
                    <p className="text-[#667385]">{n.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {activeTab === 'FAVORITES' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {favorites.length === 0 ? (
            <div className="md:col-span-2 bg-white rounded-xl border border-[#E0E5ED] p-8 text-center text-xs text-[#667385]">
              <p>Aucun travail dans vos favoris pour le moment.</p>
              <button type="button" onClick={() => onNavigate('LIBRARY')} className="min-h-11 font-semibold text-[#1F5294]">Explorer la bibliothèque</button>
            </div>
          ) : (
            favorites.map((pub) => (
              <div
                key={pub.id}
                className="bg-white rounded-xl border border-[#E0E5ED] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-xs text-[#1F5294] font-semibold">{pub.work_type}</p>
                  <h3 className="text-sm font-bold text-[#0F2442] mt-0.5">{pub.title}</h3>
                  <p className="text-xs text-[#667385]">{pub.author_name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectPublication(pub.id)}
                  className="min-h-11 px-3.5 py-2 text-xs font-semibold text-white bg-[#1F5294] rounded-lg shrink-0 cursor-pointer"
                >
                  Consulter
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'HISTORY' && (
        <div className="space-y-3">
          {history.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E0E5ED] p-8 text-center text-xs text-[#667385]">
              <p>Aucune lecture enregistrée.</p>
              <button type="button" onClick={() => onNavigate('LIBRARY')} className="min-h-11 font-semibold text-[#1F5294]">Trouver un document à lire</button>
            </div>
          ) : (
            history.map((pub) => (
              <div
                key={pub.id}
                className="bg-white rounded-xl border border-[#E0E5ED] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <h3 className="text-sm font-bold text-[#0F2442]">{pub.title}</h3>
                  <p className="text-xs text-[#667385] mt-0.5">
                    Dernière page consultée :{' '}
                    <strong className="font-tabular text-[#1F5294]">
                      Page {pub.last_page || 1}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenReader(pub.id, pub.last_page || 1)}
                  className="min-h-11 px-4 py-2 text-xs font-semibold text-white bg-[#1F5294] rounded-lg cursor-pointer"
                >
                  Reprendre la lecture
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'SETTINGS' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-2xl border border-[#E0E5ED] p-6 sm:p-8 max-w-2xl space-y-4"
        >
          <h2 className="text-lg font-bold text-[#0F2442]">Profil académique</h2>
          {profileSaved && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-[#15803D] font-semibold">
              Profil mis à jour avec succès.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1">Prénom</label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E0E5ED]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1">Nom</label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E0E5ED]"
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
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E0E5ED]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                Faculté / Filière
              </label>
              <input
                type="text"
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E0E5ED]"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1F5294] rounded-lg cursor-pointer"
          >
            Enregistrer les modifications
          </button>
        </form>
      )}
    </div>
  );
};

interface ModerationAndAdminViewProps {
  user: UserProfile | null;
  onNavigate: (view: AppView) => void;
  onOpenReader: (pubId: string, page?: number) => void;
  onCatalogChanged: () => void;
}

export const ModerationAndAdminView: React.FC<ModerationAndAdminViewProps> = ({
  user,
  onNavigate,
  onOpenReader,
  onCatalogChanged,
}) => {
  const isModeratorOrAdmin =
    user?.roles.includes('MODERATOR') || user?.roles.includes('ADMIN');
  const isAdmin = user?.roles.includes('ADMIN');

  const [activeTab, setActiveTab] = useState<
    'PUBLICATIONS' | 'REPORTS' | 'USERS' | 'CATEGORIES' | 'AI_SETTINGS' | 'AUDIT'
  >('PUBLICATIONS');

  const [metrics, setMetrics] = useState({
    pendingPublicationsCount: 0,
    publishedCount: 0,
    pendingReportsCount: 0,
    usersCount: 0,
  });
  const [publications, setPublications] = useState<Publication[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [usersList, setUsersList] = useState<
    Array<{
      id: string;
      email: string;
      first_name: string;
      last_name: string;
      institution: string | null;
      matricule: string | null;
      status: string;
      plan_code: 'STANDARD' | 'PREMIUM';
      roles: string[];
    }>
  >([]);
  const [categories, setCategories] = useState<
    Array<{ id: string; kind: string; name: string; parent_name: string | null }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  // Publication metadata editor modal
  const [editingPub, setEditingPub] = useState<Publication | null>(null);
  const [rejectingPubId, setRejectingPubId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [decisionAction, setDecisionAction] = useState<'CORRECTIONS' | 'REJECT'>('CORRECTIONS');
  const [decisionError, setDecisionError] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);

  // Report resolution state
  const [decisionNoteByReport, setDecisionNoteByReport] = useState<Record<string, string>>({});

  // New Category form
  const [newCatKind, setNewCatKind] = useState('FACULTY');
  const [newCatName, setNewCatName] = useState('');

  // AI Settings state (OpenAI default + Anthropic / Custom)
  const [aiSettings, setAiSettings] = useState<AISettingsView | null>(null);
  const [aiProvider, setAiProvider] = useState<'OPENAI' | 'ANTHROPIC' | 'CUSTOM'>('OPENAI');
  const [aiModel, setAiModel] = useState('gpt-6-luna');
  const [aiBaseUrl, setAiBaseUrl] = useState('');
  const [aiTimeout, setAiTimeout] = useState(60);
  const [aiStatusMessage, setAiStatusMessage] = useState<string | null>(null);
  const [testingAi, setTestingAi] = useState(false);

  // Cloudflare R2 Storage Settings state
  const [storageSettings, setStorageSettings] = useState<StorageSettingsView | null>(null);
  const [storageProvider, setStorageProvider] = useState<'CLOUDFLARE_R2' | 'LOCAL'>('CLOUDFLARE_R2');
  const [r2BucketName, setR2BucketName] = useState('galileo-academic-pdfs');
  const [r2PublicDomain, setR2PublicDomain] = useState('');
  const [storageStatusMessage, setStorageStatusMessage] = useState<string | null>(null);
  const [testingStorage, setTestingStorage] = useState(false);

  // Admin password reset state
  const [resetPasswordUser, setResetPasswordUser] = useState<{
    id: string;
    name: string;
    email: string;
  } | null>(null);
  const [tempPassword, setTempPassword] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  const [userResetMessage, setUserResetMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Admin Users search filter, inline matricule edit, and account activation state
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [matriculeDraftByUser, setMatriculeDraftByUser] = useState<Record<string, string>>({});
  const [savingMatriculeUserId, setSavingMatriculeUserId] = useState<string | null>(null);
  const [activatingUserId, setActivatingUserId] = useState<string | null>(null);

  const loadModerationData = async () => {
    if (!isModeratorOrAdmin) return;
    const [ov, pubs, reps, cats] = await Promise.all([
      api.getAdminOverview(),
      api.listAdminPublications(),
      api.listReports(),
      api.listCategories(),
    ]);
    setMetrics(ov.metrics);
    setPublications(pubs.items);
    setReports(reps.items);
    setCategories(cats.items);

    if (isAdmin) {
      const [uRes, aiRes, stRes, audRes] = await Promise.all([
        api.listUsers(),
        api.getAISettings(),
        api.getStorageSettings(),
        api.listAuditLogs(),
      ]);
      setUsersList(uRes.items);
      const nextDrafts: Record<string, string> = {};
      for (const item of uRes.items) {
        nextDrafts[item.id] = item.matricule || '';
      }
      setMatriculeDraftByUser(nextDrafts);
      setAiSettings(aiRes);
      setAiProvider(aiRes.provider);
      setAiModel(aiRes.model);
      setAiBaseUrl(aiRes.baseUrl || '');
      setAiTimeout(aiRes.timeoutSeconds);
      setStorageSettings(stRes);
      setStorageProvider(stRes.provider);
      setR2BucketName(stRes.bucketName || 'galileo-academic-pdfs');
      setR2PublicDomain(stRes.publicDomain || '');
      setAuditLogs(audRes.items);
    }
  };

  useEffect(() => {
    loadModerationData();
  }, [user]);

  // Explicit 403 Access Denied screen if a Visitor or Standard/Premium Member tries to open Admin (SEC-02 & SEC-03)
  if (!isModeratorOrAdmin) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 pb-24">
        <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-[#B91C1C] mx-auto" />
          <h1 className="text-2xl font-bold text-[#0F2442]">
            Accès refusé (403) — Espace réservé à la Modération et à l’Administration
          </h1>
          <p className="text-xs sm:text-sm text-[#667385] max-w-lg mx-auto leading-relaxed">
            Votre compte actuel ({user ? `${user.firstName} · Formule ${user.planCode}` : 'Visiteur'}) ne dispose pas des permissions de modération ou d’administration. Le niveau d’abonnement Premium ne confère jamais automatiquement ces droits.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('HOME')}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F2442] rounded-lg cursor-pointer"
          >
            Retourner à l’accueil
          </button>
        </div>
      </div>
    );
  }

  const handleApprovePublication = async (pubId: string) => {
    setDecisionError('');
    try { await api.approvePublication(pubId); await loadModerationData(); onCatalogChanged(); }
    catch (err) { setDecisionError(err instanceof Error ? err.message : 'Validation impossible.'); }
  };

  const handleRejectPublication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingPubId || !rejectReason.trim()) return;
    if (decisionBusy) return;
    setDecisionBusy(true); setDecisionError('');
    try {
      if (decisionAction === 'CORRECTIONS') await api.requestPublicationCorrections(rejectingPubId, rejectReason.trim());
      else await api.rejectPublication(rejectingPubId, rejectReason.trim());
      setRejectingPubId(null); setRejectReason('');
      await loadModerationData(); onCatalogChanged();
    } catch (err) { setDecisionError(err instanceof Error ? err.message : 'Décision impossible.'); }
    finally { setDecisionBusy(false); }
  };

  const handleSaveEditedMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPub) return;
    await api.updatePublicationMetadata(editingPub.id, {
      title: editingPub.title,
      workType: editingPub.work_type,
      authorName: editingPub.author_name,
      promoterName: editingPub.promoter_name,
      faculty: editingPub.faculty,
      department: editingPub.department,
      academicYear: editingPub.academic_year,
      domain: editingPub.domain,
      abstract: editingPub.abstract,
    });
    setEditingPub(null);
    await loadModerationData();
    onCatalogChanged();
  };

  const handleResolveReport = async (reportId: string, status: 'RESOLVED' | 'DISMISSED') => {
    const note = decisionNoteByReport[reportId] || 'Traité conformément à la charte GALILEO.';
    await api.resolveReport(reportId, status, note);
    await loadModerationData();
  };

  const handleSaveAISettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiStatusMessage(null);
    try {
    const updated = await api.updateAISettings({
      provider: aiProvider,
      model: aiModel,
      baseUrl: aiProvider === 'CUSTOM' ? aiBaseUrl : undefined,
      timeoutSeconds: aiTimeout,
    });
    setAiSettings(updated);
    setAiStatusMessage(
      `Configuration enregistrée à chaud (${updated.provider} · ${updated.model}) sans redéploiement.`
    );
    await loadModerationData();
    } catch (err) { setAiStatusMessage(err instanceof Error ? err.message : 'Enregistrement impossible.'); }
  };

  const handleTestAIConnection = async () => {
    setTestingAi(true);
    setAiStatusMessage(null);
    try {
      const res = await api.testAISettings();
      setAiStatusMessage(
        `${res.ok ? 'Succès' : 'Échec'} : ${res.message}`
      );
    } catch (err) {
      setAiStatusMessage(err instanceof Error ? err.message : 'Test impossible.');
    } finally {
      setTestingAi(false);
    }
  };

  const handleSaveStorageSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setStorageStatusMessage(null);
    const updated = await api.updateStorageSettings({
      provider: storageProvider,
      bucketName: r2BucketName,
      publicDomain: r2PublicDomain,
    });
    setStorageSettings(updated);
    setStorageStatusMessage(
      `Configuration de stockage enregistrée (${updated.provider} · Bucket : ${updated.bucketName}).`
    );
    await loadModerationData();
  };

  const handleTestStorageConnection = async () => {
    setTestingStorage(true);
    setStorageStatusMessage(null);
    try {
      const res = await api.testStorageSettings();
      setStorageStatusMessage(`${res.ok ? 'Vérifié' : 'Attention'} : ${res.message}`);
    } finally {
      setTestingStorage(false);
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordUser) return;
    if (tempPassword.trim().length < 6) {
      setUserResetMessage({
        type: 'error',
        text: 'Le mot de passe temporaire doit contenir au moins 6 caractères.',
      });
      return;
    }
    setResettingPassword(true);
    setUserResetMessage(null);
    try {
      await api.resetUserPassword(resetPasswordUser.id, tempPassword);
      setUserResetMessage({
        type: 'success',
        text: `Mot de passe réinitialisé pour ${resetPasswordUser.name} (${resetPasswordUser.email}). L’opération a été enregistrée dans le journal d’audit.`,
      });
      setResetPasswordUser(null);
      setTempPassword('');
      await loadModerationData();
    } catch (err) {
      setUserResetMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible de réinitialiser le mot de passe.',
      });
    } finally {
      setResettingPassword(false);
    }
  };

  const handleSaveUserMatricule = async (targetUser: {
    id: string;
    first_name: string;
    last_name: string;
  }) => {
    setSavingMatriculeUserId(targetUser.id);
    setUserResetMessage(null);
    const rawDraft = (matriculeDraftByUser[targetUser.id] ?? '').trim();
    try {
      const res = await api.updateUserMatricule(targetUser.id, rawDraft ? rawDraft : null);
      const fullName = `${targetUser.first_name} ${targetUser.last_name}`.trim();
      setUserResetMessage({
        type: 'success',
        text: res.user.matricule
          ? `Matricule mis à jour pour ${fullName} : ${res.user.matricule}.`
          : `Matricule libéré pour ${fullName}.`,
      });
      await loadModerationData();
    } catch (err) {
      setUserResetMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible de mettre à jour le matricule.',
      });
    } finally {
      setSavingMatriculeUserId(null);
    }
  };

  const handleActivateUser = async (targetUser: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
  }) => {
    setActivatingUserId(targetUser.id);
    setUserResetMessage(null);
    try {
      await api.activateUser(targetUser.id);
      const fullName = `${targetUser.first_name} ${targetUser.last_name}`.trim();
      setUserResetMessage({
        type: 'success',
        text: `Le compte de ${fullName} (${targetUser.email}) a été activé avec succès.`,
      });
      await loadModerationData();
    } catch (err) {
      setUserResetMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible d’activer ce compte.',
      });
    } finally {
      setActivatingUserId(null);
    }
  };

  const filteredUsersList = usersList.filter((u) => {
    const q = userSearchQuery.trim().toLowerCase();
    if (!q) return true;
    const normalizedQ = q.toUpperCase().replace(/[\s/.-]+/g, '');
    const fullName = `${u.first_name} ${u.last_name}`.toLowerCase();
    const email = (u.email || '').toLowerCase();
    const matricule = (u.matricule || '').toLowerCase();
    const matriculeUpper = (u.matricule || '').toUpperCase();
    return (
      fullName.includes(q) ||
      email.includes(q) ||
      matricule.includes(q) ||
      (normalizedQ.length > 0 && matriculeUpper.includes(normalizedQ))
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 pb-24 space-y-8">
      {/* Header matching Figma "GALILEO ADMIN — Centre de modération" */}
      <div className="border-b border-[#E0E5ED] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-[#1F5294] font-semibold">
            GOUVERNANCE & ADMINISTRATION GALILEO
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2442] mt-1">
            Centre de modération et d’administration
          </h1>
          <p className="text-sm text-[#667385] mt-1">
            Vérifiez les métadonnées extraites des dépôts PDF, traitez les signalements et configurez le fournisseur IA.
          </p>
        </div>
        <span className="text-xs font-semibold text-[#0F2442] bg-white px-3.5 py-2 rounded-lg border border-[#E0E5ED]">
          Connecté en tant que : {user?.firstName} {user?.lastName} (
          {isAdmin ? 'Administrateur' : 'Modérateur'})
        </span>
      </div>

      {/* 4 Summary Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-[#E0E5ED] p-5">
          <span className="text-xs text-[#667385]">Publications à valider</span>
          <p className="font-tabular text-2xl sm:text-3xl font-bold text-[#C78C29] mt-1">
            {String(metrics.pendingPublicationsCount).padStart(2, '0')}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#E0E5ED] p-5">
          <span className="text-xs text-[#667385]">Signalements en attente</span>
          <p className="font-tabular text-2xl sm:text-3xl font-bold text-[#B91C1C] mt-1">
            {String(metrics.pendingReportsCount).padStart(2, '0')}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#E0E5ED] p-5">
          <span className="text-xs text-[#667385]">Travaux publiés</span>
          <p className="font-tabular text-2xl sm:text-3xl font-bold text-[#15803D] mt-1">
            {String(metrics.publishedCount).padStart(2, '0')}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#E0E5ED] p-5">
          <span className="text-xs text-[#667385]">Comptes enregistrés</span>
          <p className="font-tabular text-2xl sm:text-3xl font-bold text-[#0F2442] mt-1">
            {String(metrics.usersCount).padStart(2, '0')}
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-[#E0E5ED]">
        <button
          type="button"
          onClick={() => setActiveTab('PUBLICATIONS')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
            activeTab === 'PUBLICATIONS'
              ? 'bg-[#0F2442] text-white'
              : 'bg-white text-[#667385] border border-[#E0E5ED]'
          }`}
        >
          Demandes de publication ({metrics.pendingPublicationsCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('REPORTS')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
            activeTab === 'REPORTS'
              ? 'bg-[#0F2442] text-white'
              : 'bg-white text-[#667385] border border-[#E0E5ED]'
          }`}
        >
          Signalements du forum ({metrics.pendingReportsCount})
        </button>
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('AI_SETTINGS')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'AI_SETTINGS'
                  ? 'bg-[#1F5294] text-white'
                  : 'bg-white text-[#1F5294] border border-[#1F5294]'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              IA ({aiSettings?.provider || 'OPENAI'}) & Stockage Cloudflare R2
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('USERS')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'USERS'
                  ? 'bg-[#0F2442] text-white'
                  : 'bg-white text-[#667385] border border-[#E0E5ED]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Utilisateurs & Rôles
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('CATEGORIES')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'CATEGORIES'
                  ? 'bg-[#0F2442] text-white'
                  : 'bg-white text-[#667385] border border-[#E0E5ED]'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
              Catégories
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('AUDIT')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'AUDIT'
                  ? 'bg-[#0F2442] text-white'
                  : 'bg-white text-[#667385] border border-[#E0E5ED]'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Journaux d’audit
            </button>
          </>
        )}
      </div>

      {/* TAB 1: PUBLICATIONS VALIDATION QUEUE */}
      {activeTab === 'PUBLICATIONS' && (
        <div className="space-y-4">
          {decisionError && !rejectingPubId && <p role="alert" className="text-sm text-[#B91C1C]">{decisionError}</p>}
          {publications.length === 0 && <p className="p-5 bg-white rounded-lg text-sm text-[#667385]">Aucun dépôt à examiner.</p>}
          {publications.map((pub) => (
            <div
              key={pub.id}
              className="bg-white rounded-xl border border-[#E0E5ED] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#1F5294]">{pub.work_type}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold ${
                      pub.status === 'en_attente_validation'
                        ? 'text-[#C78C29]'
                        : pub.status === 'publié'
                          ? 'text-[#15803D]'
                          : 'text-[#B91C1C]'
                    }`}
                  >
                    {publicationStatusLabel(pub.status)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#667385] font-tabular">
                    {pub.page_count ?? 0} page(s) indexée(s)
                  </span>
                </div>
                {Boolean(pub.probably_scanned) && <p className="text-xs text-amber-900 bg-amber-50 rounded px-2 py-1">PDF probablement scanné : vérifier le PDF original (pas de certitude OCR).</p>}
                <h3 className="text-base font-bold text-[#0F2442] break-words">{pub.title}</h3>
                {pub.rejection_reason && <p className="text-xs text-[#B91C1C] break-words">Motif : {pub.rejection_reason}</p>}
                <DecisionHistory key={pub.updated_at} publicationId={pub.id} />
                <p className="text-xs text-[#667385]">
                  Auteur : <strong className="text-[#0F2442]">{pub.author_name || 'Non renseigné'}</strong>
                  {' · '}
                  Promoteur : <strong className="text-[#0F2442]">{pub.promoter_name || 'Non renseigné'}</strong>
                  {' · '}
                  Faculté : {pub.faculty || 'Non renseignée'} ({pub.academic_year || 'Année non renseignée'})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenReader(pub.id, 1)}
                  className="px-3 py-2 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] rounded-lg cursor-pointer"
                >
                  Inspecter le PDF
                </button>
                <button
                  type="button"
                  onClick={() => setEditingPub(pub)}
                  className="px-3 py-2 text-xs font-semibold text-[#1F5294] bg-[#E8F2FA] hover:bg-[#D6E0ED] rounded-lg cursor-pointer"
                >
                  Corriger métadonnées
                </button>
                {pub.status === 'en_attente_validation' && (
                  <button
                    type="button"
                    onClick={() => handleApprovePublication(pub.id)}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approuver & Publier
                  </button>
                )}
                {pub.status === 'en_attente_validation' && (
                  <button type="button" onClick={() => { setDecisionAction('CORRECTIONS'); setRejectingPubId(pub.id); setRejectReason(''); setDecisionError(''); }}
                    className="min-h-11 px-3.5 text-xs font-semibold text-amber-900 bg-amber-50 rounded-lg">Demander des corrections</button>
                )}
                {(pub.status === 'en_attente_validation' || pub.status === 'publié') && (
                  <button
                    type="button"
                    onClick={() => { setDecisionAction('REJECT'); setRejectingPubId(pub.id); setRejectReason(''); setDecisionError(''); }}
                    className="px-3 py-2 text-xs font-semibold text-[#B91C1C] bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Rejeter
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: FORUM REPORTS QUEUE */}
      {activeTab === 'REPORTS' && (
        <div className="space-y-4">
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="bg-white rounded-xl border border-[#E0E5ED] p-5 space-y-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#0F2442]">{rep.target_title}</span>
                <span className="font-semibold text-[#667385]">Statut : {rep.status}</span>
              </div>
              <p className="text-xs text-[#B91C1C]">Motif signalé : {rep.reason}</p>

              {rep.status === 'PENDING' ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
                  <input
                    type="text"
                    placeholder="Motif obligatoire de la décision de modération…"
                    value={decisionNoteByReport[rep.id] || ''}
                    onChange={(e) =>
                      setDecisionNoteByReport((prev) => ({
                        ...prev,
                        [rep.id]: e.target.value,
                      }))
                    }
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
                  />
                  <button
                    type="button"
                    onClick={() => handleResolveReport(rep.id, 'RESOLVED')}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg cursor-pointer"
                  >
                    Valider le signalement
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveReport(rep.id, 'DISMISSED')}
                    className="px-3.5 py-2 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg cursor-pointer"
                  >
                    Classer sans suite
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[#667385]">
                  Décision enregistrée : {rep.decision_note}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: DYNAMIC AI PROVIDER SETTINGS (OPENAI DEFAULT + ANTHROPIC / CUSTOM) */}
      {activeTab === 'AI_SETTINGS' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleSaveAISettings}
            className="lg:col-span-7 bg-white rounded-2xl border border-[#E0E5ED] p-6 sm:p-8 space-y-5"
          >
            <div>
              <h2 className="text-lg font-bold text-[#0F2442]">
                Fournisseur IA & Modèle (Configurable sans redéploiement)
              </h2>
              <p className="text-xs text-[#667385] mt-1">
                Par défaut, <strong>GPT-6 Luna</strong> est le modèle par défaut. La clé OpenAI est configurée dans les secrets serveur.
              </p>
            </div>

            {aiStatusMessage && (
              <div className="p-3.5 rounded-xl bg-[#E8F2FA] border border-[#1F5294] text-xs font-semibold text-[#0F2442]">
                {aiStatusMessage}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1.5">
                Fournisseur IA actif
              </label>
              <select
                value={aiProvider}
                onChange={(e) => {
                  const next = e.target.value as typeof aiProvider;
                  setAiProvider(next);
                  setAiBaseUrl('');
                  if (next === 'OPENAI') setAiModel('gpt-6-luna');
                  else if (next === 'ANTHROPIC') setAiModel('claude-3-5-haiku-latest');
                  else setAiModel('');
                }}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] bg-white"
              >
                <option value="OPENAI">OPENAI — OpenAI API</option>
                <option value="ANTHROPIC">ANTHROPIC — Claude API</option>
                <option value="CUSTOM">CUSTOM — Endpoint approuvé côté serveur</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                  Modèle cible
                </label>
                <input
                  type="text"
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] font-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                  Délai d’expiration (secondes)
                </label>
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={aiTimeout}
                  onChange={(e) => setAiTimeout(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] font-tabular"
                />
              </div>
            </div>

            {aiProvider === 'CUSTOM' && (
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                  URL HTTPS de l’endpoint approuvé
                </label>
                <input
                  type="text"
                  value={aiBaseUrl}
                  onChange={(e) => setAiBaseUrl(e.target.value)}
                  placeholder="URL autorisée par AI_CUSTOM_BASE_URL"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl cursor-pointer"
              >
                Enregistrer la configuration
              </button>
              <button
                type="button"
                disabled={testingAi}
                onClick={handleTestAIConnection}
                className="px-4 py-2.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] hover:bg-[#E8F2FA] rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-[#15803D]" />
                {testingAi ? 'Test en cours…' : 'Tester la connexion'}
              </button>
            </div>
          </form>

          <aside className="lg:col-span-5 bg-white rounded-2xl border border-[#E0E5ED] p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold text-[#0F2442]">
              État de l’adaptateur `AIProvider`
            </h3>
            <p className="text-[#667385] leading-relaxed">
              Le domaine métier de GALILEO (conversations et extraction PDF) dépend uniquement de l’interface serveur <code className="font-tabular">AIProvider</code>.
            </p>
            <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E0E5ED] space-y-1.5">
              <p>
                Fournisseur actif :{' '}
                <strong className="text-[#1F5294]">{aiSettings?.provider}</strong>
              </p>
              <p>
                Modèle : <strong className="font-tabular">{aiSettings?.model}</strong>
              </p>
              <p>
                Authentification serveur : <strong>{aiSettings?.maskedKey}</strong>
              </p>
              <p>
                Dernière modification : {aiSettings?.updatedBy || 'Système'}
              </p>
              {aiSettings?.usage && <p>Consommation enregistrée : {aiSettings.usage.totalTokens.toLocaleString('fr-FR')} tokens · {aiSettings.usage.totalCalls} appels.</p>}
            </div>
          </aside>

          {/* CLOUDFLARE R2 OBJECT STORAGE CONFIGURATION CARD */}
          <form
            onSubmit={handleSaveStorageSettings}
            className="lg:col-span-7 bg-white rounded-2xl border border-[#E0E5ED] p-6 sm:p-8 space-y-5"
          >
            <div>
              <h2 className="text-lg font-bold text-[#0F2442]">
                Stockage des Documents PDF — Cloudflare R2 (Compatible S3)
              </h2>
              <p className="text-xs text-[#667385] mt-1">
                Les fichiers PDF soumis sont stockés sur <strong>Cloudflare R2</strong> (protocole S3 avec signature AWS V4) avec miroir local automatique (<code className="font-tabular">./data/uploads</code>) pour une disponibilité permanente.
              </p>
            </div>

            {storageStatusMessage && (
              <div className="p-3.5 rounded-xl bg-[#E8F2FA] border border-[#1F5294] text-xs font-semibold text-[#0F2442]">
                {storageStatusMessage}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1.5">
                  Moteur de stockage cible
                </label>
                <select
                  value={storageProvider}
                  onChange={(e) => setStorageProvider(e.target.value as 'CLOUDFLARE_R2' | 'LOCAL')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] bg-white"
                >
                  <option value="CLOUDFLARE_R2">
                    CLOUDFLARE_R2 — Stockage Objet Cloudflare R2 + Cache Local
                  </option>
                  <option value="LOCAL">
                    LOCAL — Disque persistant local uniquement (./data/uploads)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F2442] mb-1.5">
                  Nom du Bucket Cloudflare R2
                </label>
                <input
                  type="text"
                  value={r2BucketName}
                  onChange={(e) => setR2BucketName(e.target.value)}
                  placeholder="galileo-academic-pdfs"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] font-tabular"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1.5">
                Domaine R2 personnalisé / URL publique (Optionnel)
              </label>
              <input
                type="text"
                value={r2PublicDomain}
                onChange={(e) => setR2PublicDomain(e.target.value)}
                placeholder="Ex. https://cdn.galileo-edu.org"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl cursor-pointer"
              >
                Enregistrer le stockage R2
              </button>
              <button
                type="button"
                disabled={testingStorage}
                onClick={handleTestStorageConnection}
                className="px-4 py-2.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] hover:bg-[#E8F2FA] rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-[#15803D]" />
                {testingStorage ? 'Vérification R2…' : 'Tester le bucket Cloudflare R2'}
              </button>
            </div>
          </form>

          <aside className="lg:col-span-5 bg-white rounded-2xl border border-[#E0E5ED] p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold text-[#0F2442]">
              État du Stockage Cloudflare R2
            </h3>
            <p className="text-[#667385] leading-relaxed">
              En production sur Railway ou VPS, renseignez <code className="font-tabular">R2_ACCOUNT_ID</code>, <code className="font-tabular">R2_ACCESS_KEY_ID</code> et <code className="font-tabular">R2_SECRET_ACCESS_KEY</code> dans vos variables d’environnement serveur.
            </p>
            <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E0E5ED] space-y-1.5">
              <p>
                Mode configuré :{' '}
                <strong className="text-[#1F5294]">{storageSettings?.provider || 'CLOUDFLARE_R2'}</strong>
              </p>
              <p>
                Bucket R2 cible :{' '}
                <strong className="font-tabular">{storageSettings?.bucketName || 'galileo-academic-pdfs'}</strong>
              </p>
              <p>
                État d’exécution :{' '}
                <strong>
                  {storageSettings?.activeBackend === 'CLOUDFLARE_R2'
                    ? 'Cloudflare R2 Actif + Cache Local'
                    : 'Repli Local Actif (Prêt pour Cloudflare R2)'}
                </strong>
              </p>
              <p>
                Clé secrète R2 : <strong>{storageSettings?.maskedSecretKey}</strong>
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 4: USERS, ROLES & SUBSCRIPTIONS */}
      {activeTab === 'USERS' && isAdmin && (
        <div className="space-y-4">
          {userResetMessage && (
            <div
              className={`p-3.5 rounded-xl border text-xs ${
                userResetMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {userResetMessage.text}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#667385] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userSearchQuery}
                onChange={(e) => setUserSearchQuery(e.target.value)}
                placeholder="Filtrer par nom, e-mail ou matricule…"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E0E5ED] bg-white focus:outline-none focus:border-[#1F5294]"
              />
            </div>
            <p className="text-xs text-[#667385] font-tabular">
              {filteredUsersList.length} / {usersList.length} utilisateurs affichés
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E0E5ED] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F7FA] border-b border-[#E0E5ED] text-[#667385] uppercase">
                  <tr>
                    <th className="py-3.5 px-4">Utilisateur</th>
                    <th className="py-3.5 px-4">Matricule</th>
                    <th className="py-3.5 px-4">Établissement</th>
                    <th className="py-3.5 px-4">Rôle Applicatif</th>
                    <th className="py-3.5 px-4">Abonnement (Séparé du rôle)</th>
                    <th className="py-3.5 px-4">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0E5ED]">
                  {filteredUsersList.map((u) => {
                    const highestRole = u.roles.includes('ADMIN')
                      ? 'ADMIN'
                      : u.roles.includes('MODERATOR')
                        ? 'MODERATOR'
                        : 'MEMBER';
                    const isPending = u.status === 'PENDING';
                    return (
                      <tr key={u.id}>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-[#0F2442]">
                              {u.first_name} {u.last_name}
                            </p>
                            {isPending && (
                              <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                                En attente
                              </span>
                            )}
                          </div>
                          <p className="text-[#667385]">{u.email}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-tabular font-semibold text-[#0F2442] mb-1">
                            {u.matricule || '—'}
                          </p>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={matriculeDraftByUser[u.id] ?? ''}
                              onChange={(e) =>
                                setMatriculeDraftByUser((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value,
                                }))
                              }
                              placeholder="Vide = libérer"
                              className="w-28 px-2 py-1 text-xs rounded border border-[#E0E5ED] bg-[#F5F7FA] font-tabular focus:outline-none focus:border-[#1F5294]"
                            />
                            <button
                              type="button"
                              disabled={savingMatriculeUserId === u.id}
                              onClick={() => handleSaveUserMatricule(u)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded cursor-pointer disabled:opacity-50"
                            >
                              {savingMatriculeUserId === u.id ? '…' : 'Enregistrer'}
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[#667385]">
                          {u.institution || 'Non renseigné'}
                        </td>
                        <td className="py-3.5 px-4">
                          <select
                            value={highestRole}
                            onChange={async (e) => {
                              await api.updateUserRoleOrPlan(u.id, {
                                roleCode: e.target.value,
                              });
                              loadModerationData();
                            }}
                            className="px-2.5 py-1.5 rounded border border-[#E0E5ED] bg-[#F5F7FA] font-semibold text-[#0F2442]"
                          >
                            <option value="MEMBER">MEMBER</option>
                            <option value="MODERATOR">MODERATOR</option>
                            <option value="ADMIN">ADMIN</option>
                          </select>
                        </td>
                        <td className="py-3.5 px-4">
                          <select
                            value={u.plan_code}
                            onChange={async (e) => {
                              await api.updateUserRoleOrPlan(u.id, {
                                planCode: e.target.value,
                              });
                              loadModerationData();
                            }}
                            className="px-2.5 py-1.5 rounded border border-[#E0E5ED] bg-[#F5F7FA] font-semibold text-[#1F5294]"
                          >
                            <option value="STANDARD">STANDARD (2 docs/chat)</option>
                            <option value="PREMIUM">PREMIUM (10 docs/chat)</option>
                          </select>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isPending && (
                              <button
                                type="button"
                                disabled={activatingUserId === u.id}
                                onClick={() => handleActivateUser(u)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {activatingUserId === u.id ? 'Activation…' : 'Activer'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setUserResetMessage(null);
                                setTempPassword('');
                                setResetPasswordUser({
                                  id: u.id,
                                  name: `${u.first_name} ${u.last_name}`.trim(),
                                  email: u.email,
                                });
                              }}
                              className="px-3 py-1.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5 text-[#1F5294]" />
                              Mot de passe
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsersList.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 px-4 text-center text-[#667385]">
                        Aucun utilisateur ne correspond à votre filtre.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: CATEGORIES */}
      {activeTab === 'CATEGORIES' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newCatName.trim()) return;
              const res = await api.createCategory({
                kind: newCatKind,
                name: newCatName.trim(),
              });
              setCategories(res.items);
              setNewCatName('');
            }}
            className="lg:col-span-4 bg-white rounded-xl border border-[#E0E5ED] p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#0F2442]">Ajouter une catégorie</h3>
            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1">Type</label>
              <select
                value={newCatKind}
                onChange={(e) => setNewCatKind(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
              >
                <option value="FACULTY">Faculté</option>
                <option value="DEPARTMENT">Filière / Département</option>
                <option value="WORK_TYPE">Type de travail</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1">Intitulé</label>
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Ex. Faculté des Lettres"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#1F5294] rounded-lg cursor-pointer"
            >
              Ajouter
            </button>
          </form>

          <div className="lg:col-span-8 bg-white rounded-xl border border-[#E0E5ED] p-6 space-y-2">
            <h3 className="text-base font-bold text-[#0F2442] mb-3">
              Taxonomies enregistrées ({categories.length})
            </h3>
            {categories.map((c) => (
              <div
                key={c.id}
                className="py-2 px-3 rounded-lg bg-[#F5F7FA] flex items-center justify-between text-xs"
              >
                <span>
                  <strong className="text-[#1F5294]">{c.kind}</strong> · {c.name}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.deleteCategory(c.id);
                    setCategories(res.items);
                  }}
                  className="text-[#B91C1C] hover:underline cursor-pointer"
                >
                  Supprimer
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: AUDIT LOGS */}
      {activeTab === 'AUDIT' && isAdmin && (
        <div className="bg-white rounded-2xl border border-[#E0E5ED] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F7FA] border-b border-[#E0E5ED] text-[#667385] uppercase">
                <tr>
                  <th className="py-3 px-4">Horodatage UTC</th>
                  <th className="py-3 px-4">Acteur</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Ressource</th>
                  <th className="py-3 px-4">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E0E5ED]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 px-4 font-tabular text-[#667385]">
                      {log.created_at.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#0F2442]">
                      {log.actor_name || 'Système'}
                    </td>
                    <td className="py-3 px-4 font-tabular font-semibold text-[#1F5294]">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-tabular text-[#667385]">
                      {log.resource_type} ({log.resource_id})
                    </td>
                    <td className="py-3 px-4 font-tabular text-[#667385] max-w-xs truncate">
                      {log.metadata}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* EDIT METADATA MODAL */}
      {editingPub && (
        <div className="fixed inset-0 z-50 bg-[#0F2442]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditedMetadata}
            className="bg-white rounded-2xl border border-[#E0E5ED] max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-bold text-[#0F2442]">
              Vérifier et corriger les métadonnées extraites
            </h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Titre</label>
              <input
                type="text"
                required
                value={editingPub.title}
                onChange={(e) => setEditingPub({ ...editingPub, title: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Auteur</label>
                <input
                  type="text"
                  value={editingPub.author_name || ''}
                  onChange={(e) =>
                    setEditingPub({ ...editingPub, author_name: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Promoteur</label>
                <input
                  type="text"
                  value={editingPub.promoter_name || ''}
                  onChange={(e) =>
                    setEditingPub({ ...editingPub, promoter_name: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Faculté</label>
                <input
                  type="text"
                  value={editingPub.faculty || ''}
                  onChange={(e) =>
                    setEditingPub({ ...editingPub, faculty: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Année académique</label>
                <input
                  type="text"
                  value={editingPub.academic_year || ''}
                  onChange={(e) =>
                    setEditingPub({ ...editingPub, academic_year: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Résumé</label>
              <textarea
                rows={3}
                value={editingPub.abstract || ''}
                onChange={(e) =>
                  setEditingPub({ ...editingPub, abstract: e.target.value })
                }
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPub(null)}
                className="px-4 py-2 text-xs text-[#667385] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1F5294] rounded-lg cursor-pointer"
              >
                Enregistrer les métadonnées
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REJECT REASON MODAL */}
      {rejectingPubId && (
        <div className="fixed inset-0 z-50 bg-[#0F2442]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleRejectPublication}
            className="bg-white rounded-2xl border border-[#E0E5ED] max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#0F2442]">
              {decisionAction === 'CORRECTIONS' ? 'Motif obligatoire des corrections demandées' : 'Motif obligatoire de rejet'}
            </h3>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              maxLength={2000}
              placeholder={decisionAction === 'CORRECTIONS' ? 'Indiquez à l’auteur les corrections attendues…' : 'Précisez la raison du rejet…'}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
            />
            {decisionError && <p role="alert" className="text-xs text-[#B91C1C]">{decisionError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={decisionBusy}
                onClick={() => setRejectingPubId(null)}
                className="px-4 py-2 text-xs text-[#667385] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={decisionBusy}
                className="min-h-11 px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {decisionBusy ? 'Transmission…' : decisionAction === 'CORRECTIONS' ? 'Demander les corrections' : 'Confirmer le rejet'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADMIN PASSWORD RESET MODAL */}
      {resetPasswordUser && (
        <div className="fixed inset-0 z-50 bg-[#0F2442]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleResetUserPassword}
            className="bg-white rounded-2xl border border-[#E0E5ED] max-w-md w-full p-6 space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#0F2442]">
                Réinitialiser le mot de passe
              </h3>
              <p className="text-xs text-[#667385]">
                Compte ciblé : <strong className="text-[#0F2442]">{resetPasswordUser.name}</strong> ({resetPasswordUser.email})
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F2442] mb-1">
                Mot de passe temporaire (minimum 6 caractères)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder="Saisissez le mot de passe temporaire"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={resettingPassword}
                onClick={() => {
                  setResetPasswordUser(null);
                  setTempPassword('');
                }}
                className="px-4 py-2 text-xs text-[#667385] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={resettingPassword}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {resettingPassword ? 'Enregistrement…' : 'Enregistrer le mot de passe'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
