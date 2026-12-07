import React, { useState, useEffect, useRef } from 'react';
import {
  Plus,
  Send,
  BookOpen,
  Trash2,
  Copy,
  Check,
  RefreshCw,
  FileText,
  X,
  ArrowLeft,
  Sparkles,
  Search,
  AlertCircle,
  Edit3,
  Download,
  GraduationCap,
  Layers,
  ListTree,
  Compass,
  HelpCircle,
  Database,
  PlusCircle,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Loader2,
} from 'lucide-react';
import {
  AppView,
  AssistantModelChoice,
  PREMIUM_ASSISTANT_MODELS,
  assistantModelLabel,
  Conversation,
  MessageSource,
  Publication,
  SuggestedPublication,
  UserProfile,
} from '../types/galileo';
import { api } from '../services/api';
import { AcademicMarkdown } from './AcademicMarkdown';
import {
  FluxSpeechRecognizer,
  FluxRecognizerStatus,
  getOrFetchSpeechAudioUrl, formatAudioSize, startOfflineFrenchSpeech, stopOfflineFrenchSpeech,
} from '../services/voiceClient';

interface AssistantViewProps {
  user: UserProfile | null;
  activeConversationId: string | null;
  onSelectConversationId: (id: string | null) => void;
  allPublications: Publication[];
  onNavigate: (view: AppView) => void;
  onOpenReaderAtPage: (publicationId: string, pageNumber: number) => void;
  onOpenPublicationDetail: (publicationId: string) => void;
}

type SourceWithKind = MessageSource & { source_kind?: 'CITATION' | 'SUGGESTION' };
function isSuggestion(source: SourceWithKind): boolean {
  return source.source_kind === 'SUGGESTION' ||
    (source.source_kind === undefined && (source.section_label || '').startsWith('SUGGESTION ·'));
}

const SUGGESTED_PROMPTS_PLATFORM = [
  'Présente-moi tout ce que je peux faire sur la plateforme GALILEO et son fonctionnement.',
  'Suggère-moi un document de la base de données adapté à mon domaine d’études.',
  'Quels sont tous les documents actuellement disponibles dans la base de données GALILEO ?',
  'Quels mémoires ou TFC traitent des algorithmes de consensus ou de l’économie à Bukavu ?',
];

const SUGGESTED_PROMPTS_DOCUMENT = [
  'Explique la problématique, les formules mathématiques et les concepts clés de ce travail.',
  'Quels sont les résultats principaux et la méthodologie présentés dans ce document ?',
  'Si je cherche un sujet qui n’est pas dans ce document, quel autre livre de GALILEO me conseilles-tu ?',
  'Résume les chapitres de ce travail sous forme structurée avec les références de pages exactes.',
];

export const AssistantView: React.FC<AssistantViewProps> = ({
  user,
  activeConversationId,
  onSelectConversationId,
  allPublications,
  onNavigate,
  onOpenReaderAtPage,
  onOpenPublicationDetail,
}) => {
  const [defaultModel, setDefaultModel] = useState('');
  const [aiProvider, setAiProvider] = useState('');
  const [modelChoice, setModelChoice] = useState<AssistantModelChoice>('DEFAULT');
  const canChooseModel = user?.planCode === 'PREMIUM' && aiProvider === 'OPENAI';
  const selectedModel = canChooseModel ? modelChoice : 'DEFAULT';
  useEffect(() => {
    setModelChoice('DEFAULT');
    setAiProvider('');
    setDefaultModel('');
    let active = true;
    api.getPublicConfig().then(config => {
      if (active) { setDefaultModel(config.aiModel || ''); setAiProvider(config.aiProvider); }
    }).catch(() => {});
    return () => { active = false; };
  }, [user?.id, user?.planCode]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentConversation, setCurrentConversation] = useState<Conversation | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const [inputMessage, setInputMessage] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [convSearchQuery, setConvSearchQuery] = useState('');

  // Personalized Domain Recommendations
  const [domainRecommendations, setDomainRecommendations] = useState<SuggestedPublication[]>([]);
  const [userDomainLabel, setUserDomainLabel] = useState<string>('');

  // Mobile Sub-view ('LIST' vs 'CHAT')
  const [mobileScreen, setMobileScreen] = useState<'LIST' | 'CHAT'>('CHAT');

  // Multi-book Selector Drawer / Modal (Parcours D & E)
  const [bookSelectorOpen, setBookSelectorOpen] = useState(false);
  const [selectorQuery, setSelectorQuery] = useState('');
  const [selectedBookIds, setSelectedBookIds] = useState<Set<string>>(new Set());
  const [attachingBooks, setAttachingBooks] = useState(false);
  const [selectorError, setSelectorError] = useState<string | null>(null);

  // Rename conversation state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [usedTodayCount, setUsedTodayCount] = useState<number>(user?.aiMessagesUsedToday ?? 0);

  // Voice mode state (Deepgram Flux STT flux-general-multi + TTS flux-camille-fr)
  const [voiceInputStatus, setVoiceInputStatus] = useState<FluxRecognizerStatus>('idle');
  const [voiceInterimText, setVoiceInterimText] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingSpeechMsgId, setLoadingSpeechMsgId] = useState<string | null>(null);
  const [replyAudioSize, setReplyAudioSize] = useState<{ messageId: string; bytes: number } | null>(null);
  const [replyVoiceLocal, setReplyVoiceLocal] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recognizerRef = useRef<FluxSpeechRecognizer | null>(null);
  const replyAudioRef = useRef<HTMLAudioElement | null>(null);
  const replyOfflineUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const replySpeechVersionRef = useRef(0);
  const voiceMutedRef = useRef(false);

  useEffect(() => {
    voiceMutedRef.current = voiceMuted;
  }, [voiceMuted]);

  const stopAssistantVoice = () => {
    replySpeechVersionRef.current++;
    stopOfflineFrenchSpeech(replyOfflineUtteranceRef.current);
    replyOfflineUtteranceRef.current = null;
    setReplyVoiceLocal(false);
    if (replyAudioRef.current) {
      replyAudioRef.current.pause();
      replyAudioRef.current.currentTime = 0;
    }
    setSpeakingMsgId(null);
    setLoadingSpeechMsgId(null);
  };

  useEffect(() => {
    return () => {
      replySpeechVersionRef.current++;
      stopOfflineFrenchSpeech(replyOfflineUtteranceRef.current);
      replyOfflineUtteranceRef.current = null;
      recognizerRef.current?.stop(false);
      recognizerRef.current = null;
      if (replyAudioRef.current) {
        replyAudioRef.current.pause();
        replyAudioRef.current.src = '';
        replyAudioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setUsedTodayCount(user?.aiMessagesUsedToday ?? 0);
  }, [user?.id, user?.aiMessagesUsedToday, user?.planCode]);

  const loadDomainRecommendations = async () => {
    if (!user) return;
    try {
      const res = await api.getAssistantRecommendations();
      setDomainRecommendations(res.items || []);
      setUserDomainLabel(res.userDomain || user.faculty || 'Votre domaine académique');
    } catch {
      // Fallback silently
    }
  };

  const loadConversations = async () => {
    if (!user) return;
    setLoadingList(true);
    try {
      const res = await api.listConversations();
      setConversations(res.items);
      if (activeConversationId && res.items.some(item => item.id === activeConversationId)) {
        await loadSingleConversation(activeConversationId);
      } else if (res.items.length > 0) {
        onSelectConversationId(res.items[0].id);
        await loadSingleConversation(res.items[0].id);
      } else {
        setCurrentConversation(null);
        onSelectConversationId(null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des conversations.');
    } finally {
      setLoadingList(false);
    }
  };

  const loadSingleConversation = async (id: string) => {
    setLoadingConv(true);
    setError(null);
    try {
      const res = await api.getConversation(id);
      setCurrentConversation(res.conversation);
      setMobileScreen('CHAT');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger cette conversation.');
    } finally {
      setLoadingConv(false);
    }
  };

  useEffect(() => {
    if (user) {
      loadConversations();
      loadDomainRecommendations();
    } else {
      setConversations([]);
      setCurrentConversation(null);
      setDomainRecommendations([]);
    }
  }, [user]);

  useEffect(() => {
    if (user && activeConversationId) {
      loadSingleConversation(activeConversationId);
    }
  }, [activeConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentConversation?.messages?.length, sending]);

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-8 py-12 pb-24">
        <div className="bg-white rounded-2xl border border-[#E0E5ED] p-8 sm:p-10 text-center space-y-4">
          <p className="text-xs uppercase tracking-widest text-[#1F9EA6] font-semibold">
            ASSISTANT DE RECHERCHE GALILEO
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2442]">
            Votre compagnon d’apprentissage et d’exploration documentaire
          </h1>
          <p className="text-sm text-[#667385] max-w-xl mx-auto leading-relaxed">
            Connectez-vous ou choisissez un profil de démonstration en haut à droite (ex. Aline K. ou Jean-Baptiste M.) pour interroger la plateforme GALILEO, recevoir des suggestions adaptées à votre domaine ou discuter en profondeur d’un document PDF.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('LOGIN')}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer"
            >
              Se connecter
            </button>
            <button
              type="button"
              onClick={() => onNavigate('LIBRARY')}
              className="px-5 py-2.5 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] border border-[#E0E5ED] rounded-lg cursor-pointer"
            >
              Explorer la bibliothèque
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleCreateNewConversation = async () => {
    setError(null);
    try {
      const res = await api.createConversation({ title: 'Nouvelle conversation' });
      setConversations((prev) => [res.conversation, ...prev]);
      setCurrentConversation(res.conversation);
      onSelectConversationId(res.conversation.id);
      setMobileScreen('CHAT');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    }
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await api.deleteConversation(id);
      const next = conversations.filter((c) => c.id !== id);
      setConversations(next);
      if (currentConversation?.id === id) {
        if (next.length > 0) {
          onSelectConversationId(next[0].id);
          await loadSingleConversation(next[0].id);
        } else {
          setCurrentConversation(null);
          onSelectConversationId(null);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de supprimer la conversation.');
    }
  };

  const handleSaveRename = async (id: string) => {
    if (!renameTitle.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      const res = await api.renameConversation(id, renameTitle.trim());
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: res.conversation.title } : c))
      );
      if (currentConversation?.id === id) {
        setCurrentConversation(res.conversation);
      }
    } finally {
      setRenamingId(null);
    }
  };

  const speakAssistantReply = async (msgId: string, text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    stopAssistantVoice();
    setVoiceError(null);
    setLoadingSpeechMsgId(msgId);
    setReplyAudioSize(null);
    const version = replySpeechVersionRef.current;
    if (navigator.onLine === false) {
      const finish = () => {
        replyOfflineUtteranceRef.current = null;
        setSpeakingMsgId(null);
        setReplyVoiceLocal(false);
      };
      replyOfflineUtteranceRef.current = startOfflineFrenchSpeech(cleaned, finish, () => {
        finish();
        setVoiceError('La voix locale a échoué. La réponse texte reste disponible.');
      });
      setLoadingSpeechMsgId(null);
      if (!replyOfflineUtteranceRef.current) {
        setVoiceError('Hors ligne : aucune voix française locale disponible sur cet appareil.');
        return;
      }
      setSpeakingMsgId(msgId);
      setReplyVoiceLocal(true);
      return;
    }
    try {
      const { url: audioUrl, sizeBytes } = await getOrFetchSpeechAudioUrl(cleaned, 'flux-camille-fr');
      if (replySpeechVersionRef.current !== version || voiceMutedRef.current) {
        if (replySpeechVersionRef.current === version) setLoadingSpeechMsgId(null);
        return;
      }
      setReplyAudioSize({ messageId: msgId, bytes: sizeBytes });
      if (!replyAudioRef.current) {
        replyAudioRef.current = new Audio();
      }
      const audio = replyAudioRef.current;
      audio.onended = () => setSpeakingMsgId(null);
      audio.onpause = () => setSpeakingMsgId(null);
      audio.onerror = () => {
        setSpeakingMsgId(null);
        setVoiceError(
          'Impossible de lire la réponse audio. La réponse écrite reste disponible.'
        );
      };
      audio.src = audioUrl;
      audio.currentTime = 0;
      setLoadingSpeechMsgId(null);
      setSpeakingMsgId(msgId);
      await audio.play();
    } catch (err: unknown) {
      if (replySpeechVersionRef.current !== version) return;
      setLoadingSpeechMsgId(null);
      setSpeakingMsgId(null);
      setVoiceError(
        err instanceof Error
          ? `${err.message} La réponse texte reste disponible.`
          : 'La lecture vocale est temporairement indisponible. La réponse texte reste disponible.'
      );
    }
  };

  const handleToggleAssistantMic = async () => {
    if (sending) return;
    setVoiceError(null);

    if (recognizerRef.current?.isActive) {
      recognizerRef.current.stop(true);
      return;
    }

    // Stop any currently playing assistant audio before listening (clean turn-taking)
    stopAssistantVoice();
    setVoiceInterimText('');

    const recognizer = new FluxSpeechRecognizer({
      onStatusChange: (status) => {
        setVoiceInputStatus(status);
        if (status === 'idle') {
          setVoiceInterimText('');
        }
      },
      onInterimTranscript: (interim) => {
        setVoiceInterimText(interim);
      },
      onEndOfTurn: (finalTranscript) => {
        setVoiceInterimText('');
        handleSend(finalTranscript, undefined, { fromVoice: true });
      },
      onError: (msg) => {
        setVoiceInterimText('');
        setVoiceError(msg);
      },
    });
    recognizerRef.current = recognizer;
    await recognizer.start();
  };

  const handleMuteOrStopVoice = () => {
    if (speakingMsgId || loadingSpeechMsgId) {
      stopAssistantVoice();
      return;
    }
    setVoiceMuted((prev) => !prev);
  };

  const handleSend = async (
    promptText?: string,
    studyTool?: 'COMPARATIVE_SYNTHESIS' | 'LITERATURE_REVIEW' | 'DEFENSE_PREP',
    options?: { fromVoice?: boolean; attachPublication?: { id: string; title: string } }
  ) => {
    const textToSend = (promptText ?? inputMessage).trim();
    if (!textToSend || sending) return;

    setError(null);
    setLastFailedPrompt(null);
    if (!promptText) {
      setInputMessage('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
    setSending(true);

    try {
      let targetConvId = currentConversation?.id;
      if (!targetConvId) {
        const created = await api.createConversation({
          title: options?.attachPublication ? `Étude : ${options.attachPublication.title.slice(0, 42)}` : textToSend.slice(0, 48),
          ...(options?.attachPublication ? { publicationIds: [options.attachPublication.id] } : {}),
        });
        targetConvId = created.conversation.id;
        setCurrentConversation(created.conversation);
        onSelectConversationId(targetConvId);
      } else if (options?.attachPublication && !currentConversation?.attachedPublications.some(p => p.id === options.attachPublication!.id)) {
        // Attach before the provider request, using the same conversation ID.
        const updated = await api.attachPublications(targetConvId, [options.attachPublication.id]);
        setCurrentConversation(updated.conversation);
      }

      const res = await api.sendMessage(targetConvId, textToSend, studyTool, selectedModel);
      setCurrentConversation(res.conversation);
      if (typeof res.aiMessagesUsedToday === 'number') {
        setUsedTodayCount(res.aiMessagesUsedToday);
      } else {
        setUsedTodayCount((prev) => prev + 1);
      }
      const listRes = await api.listConversations();
      setConversations(listRes.items);

      if (options?.fromVoice && !voiceMutedRef.current) {
        const latestAssistantMsg = [...(res.conversation.messages || [])]
          .reverse()
          .find((m) => m.role === 'assistant');
        if (latestAssistantMsg?.content) {
          void speakAssistantReply(latestAssistantMsg.id, latestAssistantMsg.content);
        }
      }
    } catch (err: unknown) {
      setLastFailedPrompt(textToSend);
      setError(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la génération de la réponse.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleQuickAttachSuggestedBook = async (publicationId: string, publicationTitle: string) => {
    setError(null);
    try {
      if (!currentConversation) {
        const created = await api.createConversation({
          title: `Étude : ${publicationTitle.slice(0, 42)}`,
          publicationIds: [publicationId],
        });
        setCurrentConversation(created.conversation);
        onSelectConversationId(created.conversation.id);
        const listRes = await api.listConversations();
        setConversations(listRes.items);
      } else {
        const alreadyAttached = currentConversation.attachedPublications.some(
          (p) => p.id === publicationId
        );
        if (!alreadyAttached) {
          const res = await api.attachPublications(currentConversation.id, [publicationId]);
          setCurrentConversation(res.conversation);
          const listRes = await api.listConversations();
          setConversations(listRes.items);
        }
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’associer ce document à la conversation.'
      );
    }
  };

  const handleRunPremiumStudyTool = (
    tool: 'COMPARATIVE_SYNTHESIS' | 'LITERATURE_REVIEW' | 'DEFENSE_PREP'
  ) => {
    if (!user) return;
    if (user.planCode !== 'PREMIUM') {
      setError(
        'Cet outil d’étude avancé (Synthèse comparative multi-documents, Plan de revue de littérature, Simulateur de soutenance) fait partie des avantages GALILEO Premium. Activez la formule Premium en 1 clic pour l’utiliser.'
      );
      return;
    }

    const hasAttached = (currentConversation?.attachedPublications?.length || 0) > 0;
    if (tool === 'COMPARATIVE_SYNTHESIS') {
      handleSend(
        hasAttached
          ? 'Réalise une synthèse comparative complète sous forme de tableau croisant la problématique, la méthodologie, la modélisation mathématique et les résultats des travaux attachés.'
          : 'Réalise une synthèse comparative sous forme de tableau des principaux travaux publiés dans le catalogue GALILEO (problématique, méthodologie et résultats).',
        'COMPARATIVE_SYNTHESIS'
      );
    } else if (tool === 'LITERATURE_REVIEW') {
      handleSend(
        hasAttached
          ? 'Élabore un plan détaillé de revue de littérature académique (parties I, II, III et sous-sections) fondé sur les travaux attachés avec citations exactes des pages.'
          : 'Élabore un plan détaillé de revue de littérature académique à partir des mémoires et TFC publiés dans le catalogue GALILEO.',
        'LITERATURE_REVIEW'
      );
    } else if (tool === 'DEFENSE_PREP') {
      handleSend(
        hasAttached
          ? 'Prépare ma soutenance académique : formule 5 questions exigeantes du jury sur la méthodologie, les équations et les résultats de ce travail, suivies des réponses attendues avec les pages sources.'
          : 'Prépare une simulation de soutenance avec 5 questions méthodologiques et scientifiques types d’un jury universitaire à partir des travaux du catalogue GALILEO.',
        'DEFENSE_PREP'
      );
    }
  };

  const handleExportStudyNotes = () => {
    if (
      !currentConversation ||
      !currentConversation.messages ||
      !currentConversation.messages.length
    )
      return;
    const lines: string[] = [
      `# Fiche d'Étude Académique GALILEO — ${currentConversation.title}`,
      `Date d'export : ${new Date().toLocaleDateString('fr-FR')}`,
      `Mode : ${currentConversation.attachedPublications.length > 0 ? 'Mode Document' : 'Mode Plateforme'}`,
      '',
    ];
    if (currentConversation.attachedPublications.length > 0) {
      lines.push('## Travaux associés au contexte');
      for (const pub of currentConversation.attachedPublications) {
        lines.push(
          `- **${pub.title}** (${pub.work_type} · ${pub.author_name || 'Non renseigné'} · ${pub.academic_year || ''})`
        );
      }
      lines.push('');
    }
    lines.push('## Échanges & Synthèses');
    for (const msg of currentConversation.messages || []) {
      lines.push(
        `\n### ${msg.role === 'user' ? 'Question' : 'Assistant Académique GALILEO'}\n`
      );
      lines.push(msg.content);
      const citations = (msg.sources || []).filter(source => !isSuggestion(source) && source.page_number != null && source.page_number > 0);
      const suggestions = (msg.sources || []).filter(isSuggestion);
      if (citations.length > 0) {
        lines.push('\n**Références documentaires citées :**');
        for (const source of citations) {
          const url = `${window.location.origin}/doc/${encodeURIComponent(source.publication_id)}/lire?page=${source.page_number}`;
          lines.push(`- *${source.publication_title}*, [Page ${source.page_number}](${url}) (${source.section_label || 'Section'})`);
          if (source.excerpt) lines.push(`  > ${source.excerpt.replace(/\s+/g, ' ').trim()}`);
        }
      }
      if (suggestions.length > 0) {
        lines.push('\n**Documents suggérés (non cités comme preuve) :**');
        for (const source of suggestions) {
          lines.push(`- *${source.publication_title}* : ${(source.section_label || '').replace(/^SUGGESTION\s*·\s*/i, '')}`);
        }
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `galileo-fiche-etude-${currentConversation.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openBookSelector = () => {
    setSelectorError(null);
    const attachedIds = new Set(
      (currentConversation?.attachedPublications || []).map((p) => p.id)
    );
    setSelectedBookIds(attachedIds);
    setBookSelectorOpen(true);
  };

  const toggleBookInSelector = (pubId: string) => {
    setSelectorError(null);
    const next = new Set(selectedBookIds);
    if (next.has(pubId)) {
      next.delete(pubId);
    } else {
      if (next.size >= user.maxAttachedDocs) {
        setSelectorError(
          `Limite atteinte : votre formule ${user.planCode} autorise au maximum ${user.maxAttachedDocs} documents simultanés par conversation.`
        );
        return;
      }
      next.add(pubId);
    }
    setSelectedBookIds(next);
  };

  const handleConfirmBookSelection = async () => {
    setAttachingBooks(true);
    setSelectorError(null);
    try {
      const idsArray = Array.from(selectedBookIds);
      if (!currentConversation) {
        const res = await api.createConversation({
          publicationIds: idsArray,
        });
        setCurrentConversation(res.conversation);
        onSelectConversationId(res.conversation.id);
        const listRes = await api.listConversations();
        setConversations(listRes.items);
      } else {
        const existingIds = new Set(
          currentConversation.attachedPublications.map((p) => p.id)
        );
        for (const oldId of existingIds) {
          if (!selectedBookIds.has(oldId)) {
            await api.detachPublication(currentConversation.id, oldId);
          }
        }
        if (idsArray.length > 0) {
          await api.attachPublications(currentConversation.id, idsArray);
        }
        const refreshed = await api.getConversation(currentConversation.id);
        setCurrentConversation(refreshed.conversation);
        const listRes = await api.listConversations();
        setConversations(listRes.items);
      }
      setBookSelectorOpen(false);
    } catch (err: unknown) {
      setSelectorError(
        err instanceof Error ? err.message : 'Erreur lors de l’association des documents.'
      );
    } finally {
      setAttachingBooks(false);
    }
  };

  const handleDetachSingleBook = async (publicationId: string) => {
    if (!currentConversation) return;
    try {
      const res = await api.detachPublication(currentConversation.id, publicationId);
      setCurrentConversation(res.conversation);
      const listRes = await api.listConversations();
      setConversations(listRes.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de retirer ce document.');
    }
  };

  const handleCopyMessage = (msgId: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedMsgId(msgId);
    setTimeout(() => setCopiedMsgId(null), 1800);
  };

  const filteredSelectorBooks = allPublications.filter((p) => {
    if (!selectorQuery.trim()) return true;
    const q = selectorQuery.toLowerCase();
    return (
      p.title.toLowerCase().includes(q) ||
      (p.author_name || '').toLowerCase().includes(q) ||
      (p.department || '').toLowerCase().includes(q) ||
      (p.domain || '').toLowerCase().includes(q)
    );
  });

  const filteredConversations = conversations.filter((c) => {
    if (!convSearchQuery.trim()) return true;
    return c.title.toLowerCase().includes(convSearchQuery.toLowerCase());
  });

  const attachedDocs = currentConversation?.attachedPublications || [];
  const isDocMode = attachedDocs.length > 0;

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 lg:px-8 py-0 sm:py-6 pb-16 sm:pb-8">
      <div className="bg-white sm:rounded-2xl border-y sm:border border-[#E0E5ED] overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-8rem)] sm:min-h-[720px]">
        {/* LEFT SIDEBAR: CONVERSATIONS LIST (ChatGPT / Gemini Sidebar) */}
        <aside
          className={`lg:col-span-4 xl:col-span-3 border-r border-[#E0E5ED] bg-[#F5F7FA] flex flex-col justify-between ${
            mobileScreen === 'CHAT' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#0F2442] text-white flex items-center justify-center font-bold text-xs">
                  <Sparkles className="w-4 h-4 text-[#1F9EA6]" />
                </div>
                <div>
                  <h1 className="text-sm font-bold text-[#0F2442]">Galileo IA</h1>
                  <p className="text-[11px] text-[#667385]">
                    Assistant académique GALILEO
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCreateNewConversation}
                className="px-3 py-2 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Nouveau chat
              </button>
            </div>

            {/* Search in conversations */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#667385] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={convSearchQuery}
                onChange={(e) => setConvSearchQuery(e.target.value)}
                placeholder="Rechercher une discussion…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E0E5ED] rounded-lg focus:outline-none focus:border-[#1F5294]"
              />
            </div>

            {/* Quick Capability Actions */}
            <div className="grid grid-cols-1 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  handleSend(
                    `Suggère-moi les meilleurs documents de la base GALILEO pour mon domaine (${user.faculty || 'mon profil académique'}) et explique pourquoi ils me seront utiles.`
                  )
                }
                disabled={sending}
                className="w-full px-3 py-2 rounded-lg bg-white hover:bg-[#E8F2FA] border border-[#E0E5ED] text-left text-xs font-medium text-[#0F2442] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Compass className="w-3.5 h-3.5 text-[#1F9EA6] shrink-0" />
                <span className="truncate">Suggérer un livre pour mon domaine</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSend(
                    'Présente-moi tous les documents publiés dans la base de données GALILEO classés par domaine et faculté.'
                  )
                }
                disabled={sending}
                className="w-full px-3 py-2 rounded-lg bg-white hover:bg-[#E8F2FA] border border-[#E0E5ED] text-left text-xs font-medium text-[#0F2442] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Database className="w-3.5 h-3.5 text-[#1F5294] shrink-0" />
                <span className="truncate">Explorer toute la base de documents</span>
              </button>
            </div>

            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#667385] px-1">
                Historique des chats ({filteredConversations.length})
              </p>

              {loadingList ? (
                <p className="text-xs text-[#667385] p-3">Chargement…</p>
              ) : filteredConversations.length === 0 ? (
                <div className="p-4 rounded-xl bg-white border border-[#E0E5ED] text-xs text-[#667385] space-y-2">
                  <p>Aucune discussion trouvée.</p>
                  <button
                    type="button"
                    onClick={handleCreateNewConversation}
                    className="text-[#1F5294] font-semibold hover:underline cursor-pointer"
                  >
                    Démarrer un nouveau chat
                  </button>
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const isSelected = currentConversation?.id === conv.id;
                  return (
                    <div
                      key={conv.id}
                      className={`group rounded-xl border p-3 transition-colors ${
                        isSelected
                          ? 'bg-white border-[#1F5294] shadow-2xs'
                          : 'bg-white/60 border-[#E0E5ED] hover:bg-white'
                      }`}
                    >
                      {renamingId === conv.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={renameTitle}
                            onChange={(e) => setRenameTitle(e.target.value)}
                            className="flex-1 px-2 py-1 text-xs border border-[#1F5294] rounded"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(conv.id)}
                            className="px-2 py-1 text-xs font-semibold bg-[#1F5294] text-white rounded cursor-pointer"
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversationId(conv.id);
                              loadSingleConversation(conv.id);
                            }}
                            className="text-left flex-1 min-w-0 cursor-pointer"
                          >
                            <p className="text-xs font-semibold text-[#0F2442] truncate">
                              {conv.title}
                            </p>
                            <p className="text-[11px] text-[#667385] mt-0.5 truncate">
                              {conv.attachedPublications?.length > 0
                                ? `Mode document · ${conv.attachedPublications.length} livre(s)`
                                : 'Mode plateforme & base documentaire'}
                            </p>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(conv.id);
                                setRenameTitle(conv.title);
                              }}
                              aria-label="Renommer"
                              className="p-1 text-[#667385] hover:text-[#0F2442] rounded cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteConversation(conv.id)}
                              aria-label="Supprimer"
                              className="p-1 text-[#667385] hover:text-[#B91C1C] rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Bottom Quota & Plan Card */}
          <div className="p-4 border-t border-[#E0E5ED] bg-white">
            <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E0E5ED] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#0F2442] inline-flex items-center gap-1">
                  {user.planCode === 'PREMIUM' && (
                    <Sparkles className="w-3.5 h-3.5 text-[#C78C29]" />
                  )}
                  Formule {user.planCode}
                </span>
                <span className="font-tabular text-[11px] font-semibold text-[#1F5294]">
                  {user.planCode === 'PREMIUM' ? 'Recherche Augmentée' : 'Accès Standard'}
                </span>
              </div>

              <div className="space-y-1 text-[11px] text-[#667385] border-y border-[#E0E5ED] py-2">
                <div className="flex items-center justify-between">
                  <span>Documents simultanés :</span>
                  <strong className="font-tabular text-[#0F2442]">
                    {attachedDocs.length} / {user.maxAttachedDocs} PDF
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Messages IA aujourd’hui :</span>
                  <strong className="font-tabular text-[#0F2442]">
                    {usedTodayCount} / {user.dailyAiMessages}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Base documentaire connue :</span>
                  <strong className="font-tabular text-[#15803D]">
                    {allPublications.length} ouvrages dans le catalogue
                  </strong>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('PREMIUM')}
                className="w-full py-1.5 px-3 text-xs font-semibold text-[#0F2442] bg-white border border-[#E0E5ED] hover:bg-[#E8F2FA] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#C78C29]" />
                {user.planCode === 'PREMIUM'
                  ? 'Gérer mon abonnement'
                  : 'Activer les avantages Premium'}
              </button>
            </div>
          </div>
        </aside>

        {/* RIGHT / CENTER DISCUSSION AREA (Style ChatGPT / Gemini) */}
        <section
          className={`lg:col-span-8 xl:col-span-9 flex flex-col justify-between bg-white ${
            mobileScreen === 'LIST' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Conversation Top Header + Active Mode Indicator */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-[#E0E5ED] flex flex-wrap items-center justify-between gap-3 bg-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileScreen('LIST')}
                className="lg:hidden p-2 rounded-lg bg-[#F5F7FA] text-[#0F2442] cursor-pointer"
                aria-label="Liste des conversations"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-[#0F2442] truncate">
                    {currentConversation?.title || 'Assistant GALILEO'}
                  </h2>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8F2FA] text-[#1F5294] text-[11px] font-semibold">
                    {selectedModel === 'DEFAULT' ? assistantModelLabel(defaultModel) || 'Assistant académique' : PREMIUM_ASSISTANT_MODELS[selectedModel].label} · Base GALILEO
                  </span>
                </div>
                <p className="text-xs text-[#667385] truncate">
                  {isDocMode
                    ? `Mode Document actif (${attachedDocs.length}/${user.maxAttachedDocs}) · Bascule automatique sur le catalogue si la réponse est ailleurs`
                    : `Recherche dans le catalogue GALILEO (${allPublications.length} documents) · Domaine : ${user.faculty || 'Universitaire'}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleMuteOrStopVoice}
                className={`px-3 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap border transition-colors ${
                  speakingMsgId || loadingSpeechMsgId
                    ? 'text-white bg-[#B91C1C] hover:bg-[#991B1B] border-[#B91C1C]'
                    : voiceMuted
                      ? 'text-[#667385] bg-[#F5F7FA] hover:bg-[#E8F2FA] border-[#E0E5ED]'
                      : 'text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border-[#E0E5ED]'
                }`}
                title={
                  speakingMsgId || loadingSpeechMsgId
                    ? 'Arrêter la lecture vocale en cours'
                    : voiceMuted
                      ? 'Réactiver la lecture vocale automatique'
                      : 'Couper la voix de l’assistant'
                }
              >
                {speakingMsgId || loadingSpeechMsgId ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5" />
                    Couper la voix
                  </>
                ) : voiceMuted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-[#667385]" />
                    Voix coupée
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#1F9EA6]" />
                    Voix active
                  </>
                )}
              </button>
              {currentConversation?.messages &&
                currentConversation.messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportStudyNotes}
                    className="px-3 py-2 text-xs font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[#1F5294]" />
                    Exporter (.md)
                  </button>
                )}
              <button
                type="button"
                onClick={openBookSelector}
                className="px-3.5 py-2 text-xs font-semibold text-[#1F5294] bg-[#E8F2FA] hover:bg-[#D6E0ED] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Associer des livres ({attachedDocs.length}/{user.maxAttachedDocs})
              </button>
            </div>
          </div>

          {/* Interactive Study Tools Bar */}
          <div className="px-4 sm:px-6 py-2 bg-[#F5F7FA] border-b border-[#E0E5ED] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#667385] mr-1 inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-[#C78C29]" />
                Outils rapides :
              </span>
              <button
                type="button"
                disabled={sending}
                onClick={() =>
                  handleSend(
                    `Suggère-moi un document de la base de données GALILEO correspondant à mon domaine (${user.faculty || 'mon profil'}) et résume son intérêt.`
                  )
                }
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white hover:bg-[#E8F2FA] text-[#1F5294] border border-[#1F5294]/30 inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              >
                <Compass className="w-3.5 h-3.5 text-[#1F9EA6]" />
                Suggestion pour mon domaine
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => handleRunPremiumStudyTool('COMPARATIVE_SYNTHESIS')}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white hover:bg-[#E8F2FA] text-[#0F2442] border border-[#E0E5ED] inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              >
                <Layers className="w-3.5 h-3.5 text-[#1F5294]" />
                Synthèse comparative
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => handleRunPremiumStudyTool('LITERATURE_REVIEW')}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white hover:bg-[#E8F2FA] text-[#0F2442] border border-[#E0E5ED] inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              >
                <ListTree className="w-3.5 h-3.5 text-[#1F9EA6]" />
                Revue de littérature
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => handleRunPremiumStudyTool('DEFENSE_PREP')}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white hover:bg-[#E8F2FA] text-[#0F2442] border border-[#E0E5ED] inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              >
                <GraduationCap className="w-3.5 h-3.5 text-[#C78C29]" />
                Simulateur Jury
              </button>
            </div>
            <span className="text-[11px] font-tabular text-[#667385]">
              Quota : <strong className="text-[#0F2442]">{usedTodayCount}/{user.dailyAiMessages}</strong>
            </span>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-6 max-h-[calc(100vh-19rem)] sm:max-h-[500px]">
            {loadingConv ? (
              <div className="text-center py-12 text-xs text-[#667385]">
                Chargement de la conversation…
              </div>
            ) : !currentConversation ||
              !currentConversation.messages ||
              currentConversation.messages.length === 0 ? (
              /* ChatGPT / Gemini Welcome Screen + Domain Personalized Suggestions */
              <div className="max-w-3xl mx-auto py-4 space-y-6">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-[#0F2442] text-white flex items-center justify-center mx-auto shadow-xs">
                    <Sparkles className="w-6 h-6 text-[#1F9EA6]" />
                  </div>
                  <p className="text-xs uppercase tracking-widest text-[#1F9EA6] font-semibold">
                    {isDocMode
                      ? 'MODE ANALYSE DOCUMENTAIRE ACTIF'
                      : 'ASSISTANT ACADÉMIQUE GALILEO'}
                  </p>
                  <h3 className="text-xl sm:text-2xl font-bold text-[#0F2442]">
                    Bonjour {user.firstName}, comment puis-je vous aider aujourd’hui ?
                  </h3>
                  <p className="text-xs sm:text-sm text-[#667385] max-w-2xl mx-auto leading-relaxed">
                    Je recherche dans le catalogue GALILEO ({allPublications.length} ouvrages) et consulte une sélection d’extraits pertinents. Je peux répondre à vos questions sur un livre, vous suggérer des lectures pour votre domaine (<strong>{user.faculty || 'votre filière'}</strong>), ou vous proposer un document alternatif si celui que vous consultez n’a pas la réponse.
                  </p>
                </div>

                {/* Personalized Domain Suggestions Banner */}
                {domainRecommendations.length > 0 && (
                  <div className="p-4 rounded-2xl bg-[#F5F7FA] border border-[#E0E5ED] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#0F2442] flex items-center gap-1.5">
                        <Compass className="w-4 h-4 text-[#1F9EA6]" />
                        Suggestions personnalisées pour votre domaine ({userDomainLabel})
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          handleSend(
                            `Peux-tu me détailler les documents disponibles sur GALILEO pour mon domaine (${userDomainLabel}) et me conseiller par lequel commencer ?`
                          )
                        }
                        className="text-[11px] font-semibold text-[#1F5294] hover:underline cursor-pointer"
                      >
                        Demander conseil à l’IA →
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {domainRecommendations.slice(0, 3).map((rec) => (
                        <div
                          key={rec.id}
                          className="p-3 rounded-xl bg-white border border-[#E0E5ED] flex flex-col justify-between gap-2.5 hover:border-[#1F5294] transition-colors"
                        >
                          <div className="space-y-1">
                            <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#1F9EA6]">
                              {rec.workType} · {rec.domain || rec.faculty || 'Académique'}
                            </span>
                            <h4 className="text-xs font-bold text-[#0F2442] line-clamp-2">
                              {rec.title}
                            </h4>
                            <p className="text-[11px] text-[#667385] truncate">
                              {rec.authorName || 'Auteur académique'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 pt-1 border-t border-[#E0E5ED]">
                            <button
                              type="button"
                              onClick={() => {
                                void handleSend(
                                  `Explique-moi le contenu, la problématique et les points clés du document « ${rec.title} ».`,
                                  undefined, { attachPublication: { id: rec.id, title: rec.title } }
                                );
                              }}
                              className="flex-1 py-1.5 px-2 text-[11px] font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer text-center"
                            >
                              Interroger ce livre
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenReaderAtPage(rec.id, 1)}
                              className="py-1.5 px-2 text-[11px] font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-lg cursor-pointer"
                            >
                              Lire
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Prompt starter cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                  {(isDocMode
                    ? SUGGESTED_PROMPTS_DOCUMENT
                    : SUGGESTED_PROMPTS_PLATFORM
                  ).map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="p-3.5 rounded-xl bg-white hover:bg-[#E8F2FA] border border-[#E0E5ED] text-xs font-medium text-[#0F2442] transition-colors cursor-pointer text-left flex items-start gap-2.5 shadow-2xs"
                    >
                      <HelpCircle className="w-4 h-4 text-[#1F5294] shrink-0 mt-0.5" />
                      <span>{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              currentConversation.messages.map((msg) => {
                const isUser = msg.role === 'user';
                const directSources = (msg.sources || []).filter(
                  (s) => !isSuggestion(s) && s.page_number != null && s.page_number > 0
                );
                const suggestionSources = (msg.sources || []).filter(isSuggestion);

                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-3 ${
                      isUser ? 'flex-row-reverse' : 'flex-row'
                    }`}
                  >
                    {/* Avatar (ChatGPT / Gemini style) */}
                    <div
                      className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-xs font-bold mt-0.5 ${
                        isUser
                          ? 'bg-[#1F5294] text-white'
                          : 'bg-[#0F2442] text-white shadow-2xs'
                      }`}
                    >
                      {isUser ? (
                        `${user.firstName.charAt(0)}${user.lastName ? user.lastName.charAt(0) : ''}`
                      ) : (
                        <Sparkles className="w-4 h-4 text-[#1F9EA6]" />
                      )}
                    </div>

                    <div
                      className={`max-w-3xl min-w-0 rounded-2xl p-3 sm:p-5 space-y-3 break-words ${
                        isUser
                          ? 'bg-[#1F5294] text-white'
                          : 'bg-[#F5F7FA] border border-[#E0E5ED] text-[#0F2442] flex-1'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4 text-[11px] opacity-80">
                        <span className="font-semibold">
                          {isUser
                            ? `${user.firstName} ${user.lastName}`
                            : 'Assistant GALILEO'}
                          {!isUser && msg.model_used && (
                            <span className="block text-[10px] font-normal text-[#667385]">
                              {assistantModelLabel(msg.model_used)}
                            </span>
                          )}
                        </span>
                        {!isUser && (
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                speakingMsgId === msg.id || loadingSpeechMsgId === msg.id
                                  ? stopAssistantVoice()
                                  : speakAssistantReply(msg.id, msg.content)
                              }
                              className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                            >
                              {loadingSpeechMsgId === msg.id ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" /> Voix…
                                </>
                              ) : speakingMsgId === msg.id ? (
                                <>
                                  <VolumeX className="w-3 h-3 text-[#B91C1C]" /> {replyVoiceLocal ? 'Couper (voix locale)' : 'Couper'}
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3 h-3 text-[#1F5294]" /> Écouter
                                </>
                              )}
                            </button>
                            {replyAudioSize?.messageId === msg.id && (
                              <span>{formatAudioSize(replyAudioSize.bytes)}</span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                            >
                              {copiedMsgId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-[#15803D]" /> Copié
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" /> Copier
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      <AcademicMarkdown content={msg.content} isUser={isUser} />

                      {/* Verified Documentary Citations (Pages cited to answer the question) */}
                      {!isUser && directSources.length > 0 && (
                        <div className="pt-3 mt-3 border-t border-[#E0E5ED] space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#1F5294]">
                            Pages citées ({directSources.length}) :
                          </p>
                          <div className="grid grid-cols-1 gap-1.5">
                            {directSources.map((src) => (
                              <div
                                key={src.id}
                                className="p-2.5 rounded-xl bg-white border border-[#E0E5ED] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#0F2442] break-words">
                                    <FileText className="w-3.5 h-3.5 inline mr-1 text-[#1F5294]" />
                                    {src.publication_title}
                                    {src.page_number ? (
                                      <span className="font-tabular text-[#1F5294]">
                                        {' '}
                                        · Page {src.page_number}
                                      </span>
                                    ) : null}
                                  </p>
                                  {src.section_label && (
                                    <p className="text-xs text-[#5F6D80] break-words">
                                      {src.section_label}
                                    </p>
                                  )}
                                  {src.excerpt && (
                                    <details className="mt-1.5">
                                      <summary className="min-h-11 cursor-pointer flex items-center text-xs font-semibold text-[#1F5294] focus-visible:outline-2 focus-visible:outline-[#1F5294]">Voir l’extrait cité</summary>
                                      <blockquote className="border-l-2 border-[#1F5294] pl-2 py-1 text-xs text-[#5F6D80] whitespace-pre-line break-words [overflow-wrap:anywhere]">{src.excerpt}</blockquote>
                                    </details>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  {!attachedDocs.some(
                                    (d) => d.id === src.publication_id
                                  ) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleQuickAttachSuggestedBook(
                                          src.publication_id,
                                          src.publication_title
                                        )
                                      }
                                      className="min-h-11 px-2.5 py-1 text-[11px] font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-md cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                                    >
                                      <PlusCircle className="w-3 h-3 text-[#1F5294]" />
                                      Étudier ce livre
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenReaderAtPage(
                                        src.publication_id,
                                        src.page_number!
                                      )
                                    }
                                    className="min-h-11 px-2.5 py-1 text-[11px] font-semibold text-[#1F5294] bg-[#E8F2FA] hover:bg-[#D6E0ED] rounded-md cursor-pointer whitespace-nowrap"
                                  >
                                    Ouvrir p. {src.page_number}
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Recommended / Alternative Documents (When suggesting for user's domain or when answer is in another document!) */}
                      {!isUser && suggestionSources.length > 0 && (
                        <div className="pt-3 mt-3 border-t border-[#E0E5ED] space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#1F9EA6] flex items-center gap-1.5">
                            <Compass className="w-3.5 h-3.5" />
                            Documents suggérés, non cités comme preuve ({suggestionSources.length}) :
                          </p>
                          <div className="grid grid-cols-1 gap-2">
                            {suggestionSources.map((sug) => {
                              const cleanReason = (sug.section_label || '').replace(
                                /^SUGGESTION\s*·\s*/i,
                                ''
                              );
                              const isAlreadyAttached = attachedDocs.some(
                                (d) => d.id === sug.publication_id
                              );
                              return (
                                <div
                                  key={sug.id}
                                  className="p-3 rounded-xl bg-white border border-[#1F9EA6]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <p className="font-bold text-[#0F2442] truncate">
                                      <BookOpen className="w-3.5 h-3.5 inline mr-1.5 text-[#1F9EA6]" />
                                      {sug.publication_title}
                                    </p>
                                    {cleanReason && (
                                      <p className="text-[11px] text-[#1F5294] font-medium">
                                        {cleanReason}
                                      </p>
                                    )}
                                    {sug.excerpt && (
                                      <p className="text-[11px] text-[#667385] line-clamp-2">
                                        {sug.excerpt}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {!isAlreadyAttached && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleQuickAttachSuggestedBook(
                                            sug.publication_id,
                                            sug.publication_title
                                          )
                                        }
                                        className="min-h-11 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                                      >
                                        <PlusCircle className="w-3.5 h-3.5" />
                                        Associer au chat
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenPublicationDetail(sug.publication_id)
                                      }
                                      className="min-h-11 px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2442] bg-[#F5F7FA] hover:bg-[#E8F2FA] border border-[#E0E5ED] rounded-lg cursor-pointer whitespace-nowrap"
                                    >
                                      Voir la fiche
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex items-center gap-3 text-xs text-[#1F5294] font-medium p-3.5 bg-[#E8F2FA] rounded-2xl max-w-md">
                <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                <span>
                  Analyse de la base documentaire GALILEO et rédaction de la réponse…
                </span>
              </div>
            )}

            {error && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-[#B45309]" />
                  <span>{error}</span>
                </div>
                <div className="flex items-center gap-2">
                  {user.planCode === 'STANDARD' &&
                    error.toLowerCase().includes('premium') && (
                      <button
                        type="button"
                        onClick={() => onNavigate('PREMIUM')}
                        className="px-3 py-1.5 font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#C78C29]" />
                        Activer Premium
                      </button>
                    )}
                  {lastFailedPrompt && (
                    <button
                      type="button"
                      onClick={() => handleSend(lastFailedPrompt)}
                      className="px-3 py-1.5 font-semibold bg-white border border-amber-300 rounded-lg hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Réessayer
                    </button>
                  )}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* ChatGPT / Gemini Style Composer Bar */}
          <div className="p-3 sm:p-4 border-t border-[#E0E5ED] bg-white space-y-2">
            {/* Attached Publications Chips directly inside the Composer */}
            {attachedDocs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pb-1">
                <span className="text-[11px] font-semibold text-[#1F5294]">
                  Livres attachés :
                </span>
                {attachedDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E8F2FA] border border-[#1F5294]/30 text-xs"
                  >
                    <BookOpen className="w-3 h-3 text-[#1F5294] shrink-0" />
                    <button
                      type="button"
                      onClick={() => onOpenPublicationDetail(doc.id)}
                      className="font-medium text-[#0F2442] hover:underline truncate max-w-[200px] cursor-pointer"
                    >
                      {doc.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDetachSingleBook(doc.id)}
                      aria-label={`Retirer ${doc.title} de la conversation`}
                      className="text-[#667385] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {voiceInputStatus === 'listening' && (
              <div className="px-3 py-2 rounded-xl bg-[#E8F2FA] border border-[#1F5294]/30 text-xs text-[#0F2442] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#B91C1C] animate-pulse shrink-0" />
                  <span className="truncate">
                    {voiceInterimText
                      ? `« ${voiceInterimText} »`
                      : 'Écoute vocale active (français)… parlez, votre question sera envoyée automatiquement à la fin de votre phrase.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => recognizerRef.current?.stop(true)}
                  className="text-[11px] font-semibold text-[#1F5294] hover:underline shrink-0 cursor-pointer"
                >
                  Envoyer maintenant
                </button>
              </div>
            )}

            {voiceError && (
              <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-[#92400E] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#B45309]" />
                  {voiceError}
                </span>
                <button
                  type="button"
                  onClick={() => setVoiceError(null)}
                  aria-label="Fermer"
                  className="text-[#92400E] hover:text-[#0F2442] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {canChooseModel && (
              <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#0F2442]">
                Modèle IA
                <select
                  aria-label="Modèle IA"
                  value={selectedModel}
                  disabled={sending || voiceInputStatus !== 'idle'}
                  onChange={event => setModelChoice(event.target.value as AssistantModelChoice)}
                  className="max-w-full rounded-lg border border-[#E0E5ED] bg-[#F5F7FA] px-2 py-2 text-xs text-[#0F2442] disabled:opacity-60"
                  title="S’applique aux prochains messages ; chaque envoi utilise le quota habituel. Choix verrouillé pendant la dictée et l’envoi."
                >
                  <option value="DEFAULT">{assistantModelLabel(defaultModel) || 'Modèle par défaut'} (par défaut)</option>
                  <option value="SOL">{PREMIUM_ASSISTANT_MODELS.SOL.label}</option>
                  <option value="TERRA">{PREMIUM_ASSISTANT_MODELS.TERRA.label}</option>
                </select>
              </label>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-end gap-2 bg-[#F5F7FA] border border-[#E0E5ED] focus-within:border-[#1F5294] focus-within:bg-white rounded-2xl p-2 transition-colors"
            >
              <button
                type="button"
                onClick={openBookSelector}
                aria-label="Associer un ou plusieurs livres de la base GALILEO"
                title="Associer un ou plusieurs livres de la base GALILEO"
                className="p-2.5 rounded-xl bg-white hover:bg-[#E8F2FA] border border-[#E0E5ED] text-[#0F2442] shrink-0 cursor-pointer flex items-center justify-center"
              >
                <BookOpen className="w-4 h-4 text-[#1F5294]" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={inputMessage}
                onChange={(e) => {
                  setInputMessage(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 130)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={
                  isDocMode
                    ? 'Posez une question sur ce document (s’il n’a pas la réponse, GALILEO vous proposera le document adéquat)…'
                    : 'Posez une question sur GALILEO, un document ou demandez une suggestion pour votre domaine…'
                }
                className="flex-1 px-2 py-2 text-sm bg-transparent focus:outline-none resize-none max-h-32 leading-relaxed"
              />

              <button
                type="button"
                disabled={sending}
                onClick={handleToggleAssistantMic}
                aria-label={
                  voiceInputStatus === 'listening'
                    ? 'Arrêter le micro'
                    : 'Poser une question à la voix (français)'
                }
                title={
                  voiceInputStatus === 'listening'
                    ? 'Écoute en cours… cliquez pour terminer'
                    : 'Mode vocal (Deepgram Flux STT français)'
                }
                className={`p-2.5 rounded-xl border shrink-0 cursor-pointer flex items-center justify-center transition-colors disabled:opacity-50 ${
                  voiceInputStatus === 'listening'
                    ? 'bg-[#B91C1C] border-[#B91C1C] text-white'
                    : voiceInputStatus === 'connecting' || voiceInputStatus === 'stopping'
                      ? 'bg-[#E8F2FA] border-[#1F5294]/40 text-[#1F5294]'
                      : 'bg-white hover:bg-[#E8F2FA] border-[#E0E5ED] text-[#0F2442]'
                }`}
              >
                {voiceInputStatus === 'connecting' || voiceInputStatus === 'stopping' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : voiceInputStatus === 'listening' ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4 text-[#1F5294]" />
                )}
              </button>

              <button
                type="submit"
                disabled={sending || !inputMessage.trim()}
                className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
              >
                <span>Envoyer</span>
                <Send className="w-4 h-4" />
              </button>
            </form>
            <p className="text-[11px] text-[#667385] text-center">
              Entrée pour envoyer · Maj + Entrée pour une nouvelle ligne · Micro pour parler en français · L’assistant connaît toute la plateforme GALILEO et tous les documents publiés.
            </p>
          </div>
        </section>
      </div>

      {/* MULTI-BOOK SELECTOR MODAL / BOTTOM SHEET (Parcours D & E) */}
      {bookSelectorOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2442]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border border-[#E0E5ED] p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#E0E5ED] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#0F2442]">
                  Associer des travaux à la conversation
                </h3>
                <p className="text-xs text-[#667385]">
                  Sélectionnés :{' '}
                  <strong className="font-tabular text-[#1F5294]">
                    {selectedBookIds.size} / {user.maxAttachedDocs}
                  </strong>{' '}
                  (Formule {user.planCode})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookSelectorOpen(false)}
                className="p-2 text-[#667385] hover:text-[#0F2442] cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectorError && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#92400E] flex items-center justify-between gap-2">
                <span>{selectorError}</span>
                {user.planCode === 'STANDARD' && (
                  <button
                    type="button"
                    onClick={() => {
                      setBookSelectorOpen(false);
                      onNavigate('PREMIUM');
                    }}
                    className="px-2.5 py-1 bg-[#0F2442] text-white rounded font-semibold shrink-0 cursor-pointer"
                  >
                    Passer à Premium (10 docs)
                  </button>
                )}
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-[#667385] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={selectorQuery}
                onChange={(e) => setSelectorQuery(e.target.value)}
                placeholder="Rechercher par titre, auteur, domaine ou filière…"
                className="w-full pl-10 pr-4 py-2 text-xs bg-[#F5F7FA] border border-[#E0E5ED] rounded-xl focus:outline-none focus:bg-white focus:border-[#1F5294]"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {filteredSelectorBooks.map((book) => {
                const checked = selectedBookIds.has(book.id);
                return (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => toggleBookInSelector(book.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                      checked
                        ? 'bg-[#E8F2FA] border-[#1F5294]'
                        : 'bg-white border-[#E0E5ED] hover:bg-[#F5F7FA]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-[#1F5294]">
                        <span>{book.work_type}</span>
                        <span aria-hidden="true">·</span>
                        <span>{book.domain || book.faculty || 'Catalogue'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-tabular">{book.academic_year || 's.d.'}</span>
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-[#0F2442] line-clamp-1">
                        {book.title}
                      </p>
                      <p className="text-xs text-[#667385] truncate">
                        {book.author_name || 'Auteur non renseigné'} ·{' '}
                        {book.department || book.faculty || ''}
                      </p>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-1 ${
                        checked
                          ? 'bg-[#1F5294] border-[#1F5294] text-white'
                          : 'border-[#667385]'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[#E0E5ED] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBookSelectorOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-[#667385] hover:text-[#0F2442] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={attachingBooks}
                onClick={handleConfirmBookSelection}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl cursor-pointer disabled:opacity-50"
              >
                {attachingBooks
                  ? 'Mise à jour…'
                  : `Confirmer la sélection (${selectedBookIds.size})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface AttachFromLibraryModalProps {
  publication: Publication | null;
  user: UserProfile | null;
  onClose: () => void;
  onSuccessOpenChat: (conversationId: string) => void;
  onNavigateLogin: () => void;
}

export const AttachFromLibraryModal: React.FC<AttachFromLibraryModalProps> = ({
  publication,
  user,
  onClose,
  onSuccessOpenChat,
  onNavigateLogin,
}) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (publication && user) {
      setLoading(true);
      setError(null);
      api
        .listConversations()
        .then((res) => setConversations(res.items))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [publication, user]);

  if (!publication) return null;

  const handleCreateNewWithBook = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.createConversation({
        title: `Étude : ${publication.title.slice(0, 44)}`,
        publicationIds: [publication.id],
      });
      onSuccessOpenChat(res.conversation.id);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Erreur lors de la création de la conversation.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAttachToExisting = async (convId: string) => {
    setSubmitting(true);
    setError(null);
    try {
      await api.attachPublications(convId, [publication.id]);
      onSuccessOpenChat(convId);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’associer ce document à cette conversation.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F2442]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#E0E5ED] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[#E0E5ED] pb-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1F9EA6]">
              ASSISTANT DE RECHERCHE GALILEO
            </p>
            <h3 className="text-base font-bold text-[#0F2442] mt-0.5">
              Interroger ce travail avec l’Assistant IA
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#667385] hover:text-[#0F2442] cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E0E5ED] space-y-1">
          <p className="text-xs font-bold text-[#0F2442]">{publication.title}</p>
          <p className="text-[11px] text-[#667385]">
            {publication.work_type} · {publication.author_name || 'Auteur non renseigné'} ·{' '}
            {publication.academic_year || 's.d.'}
          </p>
        </div>

        {!user ? (
          <div className="space-y-3 pt-2">
            <p className="text-xs text-[#667385]">
              Connectez-vous pour ouvrir une conversation documentaire sur cet ouvrage.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-[#667385] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateLogin();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1F5294] rounded-lg cursor-pointer"
              >
                Se connecter
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#92400E]">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={handleCreateNewWithBook}
              className="w-full py-3 px-4 text-xs font-semibold text-white bg-[#1F5294] hover:bg-[#19385E] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Démarrer une nouvelle conversation avec ce document
            </button>

            {loading ? (
              <p className="text-xs text-[#667385] text-center">
                Chargement de vos conversations…
              </p>
            ) : (
              conversations.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#667385]">
                    Ou ajouter à une conversation existante :
                  </p>
                  <div className="max-h-44 overflow-y-auto space-y-1.5">
                    {conversations.slice(0, 5).map((conv) => (
                      <button
                        key={conv.id}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleAttachToExisting(conv.id)}
                        className="w-full p-2.5 rounded-lg border border-[#E0E5ED] hover:border-[#1F5294] hover:bg-[#F5F7FA] text-left flex items-center justify-between text-xs cursor-pointer"
                      >
                        <span className="font-semibold text-[#0F2442] truncate">
                          {conv.title}
                        </span>
                        <span className="text-[11px] text-[#1F5294] font-tabular shrink-0 ml-2">
                          {conv.attachedPublications?.length || 0}/{user.maxAttachedDocs} docs
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
};

