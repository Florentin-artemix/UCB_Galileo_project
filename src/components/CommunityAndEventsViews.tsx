import React, { useState, useEffect } from 'react';
import {
  Search,
  Plus,
  Heart,
  Flag,
  ArrowLeft,
  Calendar,
  MapPin,
  Clock,
  CheckCircle2,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import {
  AppView,
  ForumTopic,
  ForumReply,
  BlogArticle,
  AcademicEvent,
  UserProfile,
} from '../types/galileo';
import { api } from '../services/api';

const FORUM_CATEGORIES = [
  'Tous',
  'Informatique',
  'Sciences',
  'Méthodologie',
  'Économie',
  'Vie universitaire',
  'Recherche',
];

interface CommunityForumProps {
  user: UserProfile | null;
  selectedTopicId: string | null;
  onSelectTopic: (topicId: string) => void;
  onNavigate: (view: AppView) => void;
}

export const CommunityForumView: React.FC<CommunityForumProps> = ({
  user,
  onSelectTopic,
  onNavigate,
}) => {
  const [topics, setTopics] = useState<ForumTopic[]>([]);
  const [category, setCategory] = useState('Tous');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const loadTopics = async () => {
    setLoading(true);
    try {
      const res = await api.listTopics({ category, q: searchQuery });
      setTopics(res.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTopics();
  }, [category]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 pb-24 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E0E5ED] pb-6">
        <div>
          <p className="text-xs uppercase tracking-widest text-[#1F5294] font-semibold">
            LA COMMUNAUTÉ GALILEO
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2442] mt-1">
            Les idées grandissent ensemble.
          </h1>
          <p className="text-sm text-[#667385] mt-1">
            Posez vos questions méthodologiques, partagez vos connaissances et participez aux discussions académiques.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(user ? 'NEW_TOPIC' : 'LOGIN')}
          className="px-4 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Nouveau sujet
        </button>
      </div>

      {/* Search & Category Tabs */}
      <div className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadTopics();
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#667385] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher une discussion ou un sujet…"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-[#E0E5ED] rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0F2442] rounded-lg cursor-pointer whitespace-nowrap"
          >
            Rechercher
          </button>
        </form>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {FORUM_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'bg-[#0F2442] text-white font-semibold'
                  : 'bg-white text-[#667385] border border-[#E0E5ED] hover:text-[#0F2442]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F2442]">
            Discussions récentes ({topics.length})
          </h2>

          {loading ? (
            <div className="bg-white rounded-xl border border-[#E0E5ED] p-8 text-center text-xs text-[#667385]">
              Chargement des discussions…
            </div>
          ) : topics.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E0E5ED] p-8 text-center text-xs text-[#667385]">
              Aucune discussion dans cette catégorie pour le moment.
            </div>
          ) : (
            topics.map((t) => (
              <article
                key={t.id}
                onClick={() => onSelectTopic(t.id)}
                className="bg-white rounded-xl border border-[#E0E5ED] p-5 hover:border-[#1F5294] transition-colors cursor-pointer space-y-2"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#667385]">
                  <span className="font-semibold text-[#1F5294]">{t.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>Par {t.author_name}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-tabular">{t.replies_count ?? 0} réponses</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-tabular">{t.likes_count} appréciations</span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-[#0F2442]">
                  {t.title}
                </h3>
                <p className="text-xs text-[#667385] line-clamp-2 leading-relaxed">
                  {t.content}
                </p>
              </article>
            ))
          )}
        </div>

        {/* Right Community Charter Sidebar matching Figma "Règles de la communauté" */}
        <aside className="lg:col-span-4 bg-white rounded-xl border border-[#E0E5ED] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0F2442]">
            Règles de la communauté
          </h2>
          <ul className="space-y-2.5 text-xs text-[#667385] leading-relaxed">
            <li>• Respecter les autres membres et la diversité des approches académiques.</li>
            <li>• Argumenter avec bienveillance et rigueur méthodologique.</li>
            <li>• Citer les sources et travaux utiles lorsqu’une référence est mobilisée.</li>
            <li>• Signaler les contenus abusifs ou hors charte à l’équipe de modération.</li>
          </ul>
          <button
            type="button"
            onClick={() => onNavigate('ABOUT')}
            className="text-xs font-semibold text-[#1F5294] hover:underline cursor-pointer"
          >
            Lire la charte complète
          </button>
        </aside>
      </div>
    </div>
  );
};

interface TopicDetailViewProps {
  topicId: string;
  user: UserProfile | null;
  onBack: () => void;
  onNavigateLogin: () => void;
}

export const TopicDetailView: React.FC<TopicDetailViewProps> = ({
  topicId,
  user,
  onBack,
  onNavigateLogin,
}) => {
  const [topic, setTopic] = useState<ForumTopic | null>(null);
  const [replies, setReplies] = useState<ForumReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);

  useEffect(() => {
    api.getTopic(topicId).then((res) => {
      setTopic(res.topic);
      setReplies(res.replies);
    });
  }, [topicId]);

  if (!topic) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center text-xs text-[#667385]">
        Chargement de la discussion…
      </div>
    );
  }

  const handleLike = async () => {
    if (!user) {
      onNavigateLogin();
      return;
    }
    const res = await api.likeTopic(topic.id);
    setTopic(res.topic);
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onNavigateLogin();
      return;
    }
    if (!replyText.trim()) return;
    setSubmitting(true);
    try {
      const res = await api.replyToTopic(topic.id, replyText.trim());
      setReplies(res.replies);
      setReplyText('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportReason.trim()) return;
    await api.reportContent({
      resourceType: 'FORUM_TOPIC',
      resourceId: topic.id,
      targetTitle: topic.title,
      reason: reportReason.trim(),
    });
    setReportSent(true);
    setReportReason('');
    setTimeout(() => {
      setReportModalOpen(false);
      setReportSent(false);
    }, 1500);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-8 pb-24 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-semibold text-[#667385] hover:text-[#0F2442] inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Retour au Forum GALILEO
      </button>

      <article className="bg-white rounded-2xl border border-[#E0E5ED] p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#667385]">
          <span className="font-semibold text-[#1F5294] uppercase">{topic.category}</span>
          <span aria-hidden="true">·</span>
          <span>Par {topic.author_name}</span>
          <span aria-hidden="true">·</span>
          <span className="font-tabular">{replies.length} réponses</span>
        </div>

        <h1 className="text-2xl font-bold text-[#0F2442]">{topic.title}</h1>
        <p className="text-sm text-[#0F2442] leading-relaxed whitespace-pre-line">
          {topic.content}
        </p>

        <div className="pt-4 border-t border-[#E0E5ED] flex items-center gap-4 text-xs">
          <button
            type="button"
            onClick={handleLike}
            className="px-3 py-1.5 rounded-lg bg-[#F5F7FA] hover:bg-[#E8F2FA] text-[#0F2442] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Heart className="w-3.5 h-3.5 text-[#B91C1C]" />
            <span className="font-tabular">{topic.likes_count}</span> appréciations
          </button>

          <button
            type="button"
            onClick={() => (user ? setReportModalOpen(true) : onNavigateLogin())}
            className="px-3 py-1.5 rounded-lg text-[#667385] hover:text-[#B91C1C] hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
            Signaler
          </button>
        </div>
      </article>

      {/* Replies List */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-[#0F2442]">
          Réponses ({replies.length})
        </h2>
        {replies.map((r) => (
          <div
            key={r.id}
            className="bg-white rounded-xl border border-[#E0E5ED] p-5 space-y-2"
          >
            <div className="flex items-center justify-between text-xs text-[#667385]">
              <span className="font-semibold text-[#0F2442]">{r.author_name}</span>
              <span className="font-tabular">{r.created_at.slice(0, 10)}</span>
            </div>
            <p className="text-sm text-[#0F2442] leading-relaxed">{r.content}</p>
          </div>
        ))}
      </div>

      {/* Add Reply Form */}
      <form
        onSubmit={handleReply}
        className="bg-white rounded-2xl border border-[#E0E5ED] p-6 space-y-3"
      >
        <label className="block text-sm font-bold text-[#0F2442]">
          Votre réponse
        </label>
        <textarea
          rows={3}
          required
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          placeholder="Rédigez une réponse constructive et bienveillante…"
          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
        />
        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer"
        >
          {submitting ? 'Publication…' : 'Publier la réponse'}
        </button>
      </form>

      {reportModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2442]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E0E5ED] max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0F2442]">
              Signaler ce contenu à la modération
            </h3>
            {reportSent ? (
              <p className="text-xs text-[#15803D] font-semibold">
                Signalement transmis au Centre de Modération GALILEO.
              </p>
            ) : (
              <form onSubmit={handleReportSubmit} className="space-y-3">
                <textarea
                  rows={3}
                  required
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Précisez le motif du signalement (ex. propos hors charte, plagiat)…"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E0E5ED]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(false)}
                    className="px-3 py-1.5 text-xs text-[#667385] cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg cursor-pointer"
                  >
                    Envoyer le signalement
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const NewTopicView: React.FC<{
  onBack: () => void;
  onCreated: (topicId: string) => void;
}> = ({ onBack, onCreated }) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Méthodologie');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.createTopic({ title, category, content });
      onCreated(res.topic.id);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 pb-24 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-semibold text-[#667385] hover:text-[#0F2442] inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Retour au forum
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 bg-white rounded-2xl border border-[#E0E5ED] p-6 sm:p-8 space-y-4"
        >
          <h1 className="text-2xl font-bold text-[#0F2442]">Lancer une discussion</h1>
          <p className="text-xs text-[#667385]">
            Posez une question claire ou partagez une idée avec les membres de GALILEO.
          </p>

          <div>
            <label className="block text-xs font-semibold text-[#0F2442] mb-1">
              Titre du sujet
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Saisir titre du sujet…"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F2442] mb-1">
              Choisir une catégorie
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED] bg-white"
            >
              {FORUM_CATEGORIES.filter((c) => c !== 'Tous').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F2442] mb-1">
              Votre message
            </label>
            <textarea
              rows={5}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Décrivez votre question, votre idée ou votre expérience…"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E0E5ED]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="px-5 py-3 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl cursor-pointer"
          >
            {loading ? 'Publication…' : 'Publier le sujet'}
          </button>
        </form>

        <aside className="lg:col-span-4 bg-white rounded-2xl border border-[#E0E5ED] p-6 space-y-3">
          <h2 className="text-base font-bold text-[#0F2442]">Un bon sujet, c’est…</h2>
          <ul className="space-y-2 text-xs text-[#667385]">
            <li>• Un titre précis et explicite</li>
            <li>• Une catégorie adaptée</li>
            <li>• Un message respectueux</li>
            <li>• Des sources lorsque c’est utile</li>
          </ul>
        </aside>
      </div>
    </div>
  );
};

export const BlogAndEventsView: React.FC<{
  onSelectEvent: (eventId: string) => void;
}> = ({ onSelectEvent }) => {
  const [articles, setArticles] = useState<BlogArticle[]>([]);
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [activeArticle, setActiveArticle] = useState<BlogArticle | null>(null);

  useEffect(() => {
    api.listArticles().then((res) => setArticles(res.items));
    api.listEvents().then((res) => setEvents(res.items));
  }, []);

  const featured = articles.find((a) => a.featured === 1) || articles[0];
  const secondaryArticles = articles.filter((a) => a.id !== featured?.id);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 pb-24 space-y-12">
      <div className="border-b border-[#E0E5ED] pb-6">
        <p className="text-xs uppercase tracking-widest text-[#1F5294] font-semibold">
          ACTUALITÉS & RENCONTRES
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2442] mt-1">
          La vie de la communauté GALILEO
        </h1>
        <p className="text-sm text-[#667385] mt-1">
          Découvrez les initiatives, publications méthodologiques et événements scientifiques de GALILEO.
        </p>
      </div>

      {/* Featured Article + Secondary Articles */}
      {featured && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <article className="lg:col-span-7 bg-white rounded-2xl border border-[#E0E5ED] overflow-hidden flex flex-col justify-between">
            {featured.image_url && (
              <div className="h-60 bg-[#0F2442] overflow-hidden">
                <img
                  src={featured.image_url}
                  alt={featured.title}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="p-6 sm:p-8 space-y-3 flex-1 flex flex-col justify-between">
              <div className="space-y-2">
                <p className="text-xs text-[#667385]">
                  <span className="font-semibold text-[#1F5294]">{featured.category}</span>
                  {' · '}
                  <span className="font-tabular">{featured.reading_minutes} min de lecture</span>
                </p>
                <h2 className="text-2xl font-bold text-[#0F2442]">{featured.title}</h2>
                <p className="text-sm text-[#667385] leading-relaxed">
                  {featured.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveArticle(featured)}
                className="pt-2 text-xs font-semibold text-[#1F5294] hover:underline self-start cursor-pointer"
              >
                Lire l’article complet →
              </button>
            </div>
          </article>

          <div className="lg:col-span-5 space-y-4 flex flex-col justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F2442]">
              Derniers articles méthodologiques
            </h2>
            {secondaryArticles.map((art) => (
              <article
                key={art.id}
                onClick={() => setActiveArticle(art)}
                className="bg-white rounded-xl border border-[#E0E5ED] p-5 hover:border-[#1F5294] transition-colors cursor-pointer space-y-2 flex-1"
              >
                <p className="text-xs text-[#667385]">
                  <span className="font-semibold text-[#1F5294]">{art.category}</span> ·{' '}
                  <span className="font-tabular">{art.reading_minutes} min</span> · {art.author_name}
                </p>
                <h3 className="text-base font-bold text-[#0F2442]">{art.title}</h3>
                <p className="text-xs text-[#667385] line-clamp-2">{art.summary}</p>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Upcoming Events Section (Bukavu) */}
      <section className="space-y-5">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#0F2442]">
            Prochains événements scientifiques
          </h2>
          <p className="text-xs text-[#667385] mt-0.5">
            Ateliers de recherche documentaire, rencontres de jeunes chercheurs et conférences.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {events.map((ev) => (
            <article
              key={ev.id}
              className="bg-white rounded-xl border border-[#E0E5ED] p-6 flex flex-col justify-between hover:border-[#1F5294] transition-colors"
            >
              <div className="space-y-3">
                <div className="inline-flex items-baseline gap-1.5 font-tabular text-xs font-bold text-[#1F5294]">
                  <span className="text-xl text-[#0F2442]">{ev.day_badge}</span>
                  <span>{ev.month_badge}</span>
                  <span className="text-[#667385] font-normal">· {ev.time_range}</span>
                </div>
                <h3 className="text-lg font-bold text-[#0F2442]">{ev.title}</h3>
                <p className="text-xs text-[#667385] leading-relaxed">{ev.subtitle}</p>
                <p className="text-xs text-[#0F2442] font-medium">
                  Lieu : {ev.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectEvent(ev.id)}
                className="mt-5 w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer"
              >
                Voir le programme & s’inscrire
              </button>
            </article>
          ))}
        </div>
      </section>

      {activeArticle && (
        <div className="fixed inset-0 z-50 bg-[#0F2442]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E0E5ED] max-w-2xl w-full p-6 sm:p-8 space-y-4 max-h-[85vh] overflow-y-auto">
            <p className="text-xs font-semibold text-[#1F5294]">
              {activeArticle.category} · {activeArticle.reading_minutes} min de lecture
            </p>
            <h2 className="text-2xl font-bold text-[#0F2442]">{activeArticle.title}</h2>
            <p className="text-xs text-[#667385]">Par {activeArticle.author_name}</p>
            <div className="text-sm text-[#0F2442] leading-relaxed whitespace-pre-line pt-2 border-t border-[#E0E5ED]">
              {activeArticle.content}
            </div>
            <div className="pt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="px-4 py-2 text-xs font-semibold bg-[#0F2442] text-white rounded-lg cursor-pointer"
              >
                Fermer l’article
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const EventDetailView: React.FC<{
  eventId: string;
  user: UserProfile | null;
  onBack: () => void;
  onNavigateLogin: () => void;
}> = ({ eventId, user, onBack, onNavigateLogin }) => {
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [registering, setRegistering] = useState(false);

  const loadEvents = async () => {
    const res = await api.listEvents();
    setEvents(res.items);
  };

  useEffect(() => {
    loadEvents();
  }, [eventId, user]);

  const ev = events.find((e) => e.id === eventId) || events[0];
  if (!ev) return null;

  const handleRegister = async () => {
    if (!user) {
      onNavigateLogin();
      return;
    }
    setRegistering(true);
    try {
      await api.registerForEvent(ev.id);
      await loadEvents();
    } finally {
      setRegistering(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 pb-24 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-semibold text-[#667385] hover:text-[#0F2442] inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Retour aux actualités & événements
      </button>

      <div className="bg-white rounded-2xl border border-[#E0E5ED] overflow-hidden">
        {ev.image_url && (
          <div className="h-64 sm:h-80 bg-[#0F2442] relative">
            <img
              src={ev.image_url}
              alt={ev.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0F2442]/90 via-[#0F2442]/30 to-transparent flex flex-col justify-end p-6 sm:p-8 text-white">
              <p className="text-xs uppercase tracking-widest text-[#A6DEE3] font-semibold">
                GALILEO · RENCONTRE SCIENTIFIQUE
              </p>
              <h1 className="text-2xl sm:text-4xl font-bold mt-1">{ev.title}</h1>
              <p className="text-sm text-[#D6E0ED] mt-1">{ev.subtitle}</p>
            </div>
          </div>
        )}

        <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-lg font-bold text-[#0F2442]">À propos de l’événement</h2>
            <p className="text-sm text-[#0F2442] leading-relaxed">{ev.description}</p>
            <div className="pt-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#667385]">
                Au programme
              </h3>
              <p className="text-sm font-medium text-[#0F2442] mt-1">{ev.tags}</p>
            </div>
          </div>

          <aside className="lg:col-span-5 bg-[#F5F7FA] rounded-xl border border-[#E0E5ED] p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0F2442]">Informations pratiques</h3>
            <div className="space-y-2.5 text-xs text-[#0F2442]">
              <p className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#1F5294]" />
                <span>Date : <strong>{ev.date_label}</strong></span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#1F5294]" />
                <span>Heure : <strong className="font-tabular">{ev.time_range}</strong></span>
              </p>
              <p className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#1F5294]" />
                <span>Lieu : <strong>{ev.location}</strong></span>
              </p>
              <p className="text-[#667385] pt-1">
                {ev.participation_info} ·{' '}
                <strong className="font-tabular text-[#0F2442]">
                  {ev.registrationsCount} inscrits
                </strong>
              </p>
            </div>

            {ev.isRegistered ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-[#15803D] font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>Vous êtes inscrit(e) à cette rencontre scientifique.</span>
              </div>
            ) : (
              <button
                type="button"
                disabled={registering}
                onClick={handleRegister}
                className="w-full py-3 px-4 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl cursor-pointer"
              >
                {registering ? 'Inscription…' : 'S’inscrire à l’événement'}
              </button>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};

export const PremiumOfferView: React.FC<{
  user: UserProfile | null;
  onUserUpdated: (user: UserProfile) => void;
  onNavigate: (view: AppView) => void;
}> = ({ user }) => {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-10 pb-24 space-y-10">
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <p className="text-xs uppercase tracking-widest text-[#C78C29] font-semibold">
          GALILEO PREMIUM · VOTRE ESPACE DE RECHERCHE AUGMENTÉ
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#0F2442]">
          Allez plus loin dans vos recherches.
        </h1>
        <p className="text-sm text-[#667385] leading-relaxed">
          Un assistant IA avancé et des capacités d’attachement multi-documents pour comparer plusieurs mémoires simultanément. Le statut Premium est une formule d’étude et ne confère aucun rôle de modération ou d’administration.
        </p>
      </div>

      {user && (
        <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-[#E0E5ED] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#667385]">
              Votre formule actuelle
            </p>
            <p className="text-lg font-bold text-[#0F2442]">
              Formule {user.planCode === 'PREMIUM' ? 'Premium' : 'Standard'}
            </p>
            <p className="text-xs text-[#667385]">
              Les changements d’abonnement sont attribués uniquement par l’administration GALILEO.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            <div className="px-3.5 py-2 rounded-xl bg-[#F5F7FA] border border-[#E0E5ED]">
              <span className="text-[#667385]">Documents liés / chat : </span>
              <strong className="font-tabular text-[#0F2442]">{user.maxAttachedDocs}</strong>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-[#F5F7FA] border border-[#E0E5ED]">
              <span className="text-[#667385]">Messages IA / jour : </span>
              <strong className="font-tabular text-[#0F2442]">
                {user.aiMessagesUsedToday} / {user.dailyAiMessages}
              </strong>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
        {/* Formule Standard */}
        <div className="bg-white rounded-2xl border border-[#E0E5ED] p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#667385]">
              FORMULE STANDARD
            </p>
            <h2 className="text-2xl font-bold text-[#0F2442]">Accès Académique</h2>
            <ul className="space-y-2.5 text-xs text-[#0F2442]">
              <li>• Accès complet au catalogue publié et au lecteur PDF</li>
              <li>• Dépôt de TFC, mémoires et projets tutorés</li>
              <li>• Assistant IA en Mode Plateforme et Mode Document</li>
              <li>• Jusqu’à <strong className="font-tabular">2 documents attachés</strong> par conversation</li>
              <li>• Jusqu’à <strong className="font-tabular">30 messages IA</strong> par jour</li>
            </ul>
          </div>
          <div className="w-full py-3 px-4 text-xs font-semibold text-center text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] rounded-xl">
            {user?.planCode === 'STANDARD'
              ? 'Formule active sur votre compte'
              : 'Formule de base incluse à l’inscription'}
          </div>
        </div>

        {/* Formule Premium */}
        <div className="bg-[#0F2442] text-white rounded-2xl border border-[#19385E] p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-[#A6DEE3]">
                FORMULE PREMIUM
              </p>
              <Sparkles className="w-4 h-4 text-[#C78C29]" />
            </div>
            <h2 className="text-2xl font-bold">Recherche Augmentée</h2>
            <ul className="space-y-2.5 text-xs text-[#D6E0ED]">
              <li>✦ Assistant IA avancé pour synthèses comparatives</li>
              <li>✦ Interrogation simultanée jusqu’à <strong className="font-tabular text-white">10 documents PDF</strong> par conversation</li>
              <li>✦ Recherche enrichie et plans de revue de littérature</li>
              <li>✦ Historique étendu et quotas supérieurs (<strong className="font-tabular text-white">200 messages/jour</strong>)</li>
              <li>✦ Outils d’étude pour préparer vos soutenances</li>
            </ul>
          </div>
          <div className="w-full py-3 px-4 text-xs font-semibold text-center text-white bg-[#19385E] border border-[#245C82] rounded-xl">
            {user?.planCode === 'PREMIUM'
              ? 'Formule Premium active sur votre compte'
              : 'Activation gérée par l’administration GALILEO'}
          </div>
        </div>
      </div>

      {/* Feature cards from Figma */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-5xl mx-auto">
        <div className="bg-white rounded-xl border border-[#E0E5ED] p-5 space-y-1.5">
          <BookOpen className="w-5 h-5 text-[#1F5294]" />
          <h3 className="text-sm font-bold text-[#0F2442]">Interrogation de documents</h3>
          <p className="text-xs text-[#667385]">
            Questionnez plusieurs PDF en parallèle et retrouvez immédiatement les pages et passages cités.
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#E0E5ED] p-5 space-y-1.5">
          <Sparkles className="w-5 h-5 text-[#C78C29]" />
          <h3 className="text-sm font-bold text-[#0F2442]">Outils d’étude</h3>
          <p className="text-xs text-[#667385]">
            Comparez les méthodologies et structurez vos plans de recherche avec l’assistant.
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#E0E5ED] p-5 space-y-1.5">
          <CheckCircle2 className="w-5 h-5 text-[#1F9EA6]" />
          <h3 className="text-sm font-bold text-[#0F2442]">Séparation stricte des droits</h3>
          <p className="text-xs text-[#667385]">
            Conformément à la gouvernance GALILEO, l’abonnement Premium augmente vos quotas d’étude sans modifier les permissions d’administration.
          </p>
        </div>
      </div>
    </div>
  );
};
