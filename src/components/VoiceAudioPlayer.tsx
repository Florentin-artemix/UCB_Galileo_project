import React, { useState, useRef, useEffect } from 'react';
import { Volume2, Play, Pause, Square, Loader2, AlertCircle } from 'lucide-react';
import { VoiceTtsModel } from '../services/api';
import { getOrFetchSpeechAudioUrl, formatAudioSize, startOfflineFrenchSpeech, stopOfflineFrenchSpeech } from '../services/voiceClient';

interface VoiceAudioPlayerProps {
  text: string;
  label?: string;
  model?: VoiceTtsModel;
  compact?: boolean;
  darkToolbar?: boolean;
  className?: string;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const VoiceAudioPlayer: React.FC<VoiceAudioPlayerProps> = ({
  text,
  label = 'Écouter',
  model = 'aura-2-agathe-fr',
  compact = false,
  darkToolbar = false,
  className = '',
}) => {
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sizeBytes, setSizeBytes] = useState<number | null>(null);
  const [localPlaying, setLocalPlaying] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedTextKeyRef = useRef<string>('');
  const offlineUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const requestVersionRef = useRef(0);

  const stopAudio = () => {
    requestVersionRef.current++;
    stopOfflineFrenchSpeech(offlineUtteranceRef.current);
    offlineUtteranceRef.current = null;
    setLocalPlaying(false);
    setLoading(false);
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentTime(0);
  };

  // Reset cleanly whenever the underlying text changes (e.g., switching reader page)
  useEffect(() => {
    const nextKey = `${model}::${text.trim()}`;
    if (loadedTextKeyRef.current && loadedTextKeyRef.current !== nextKey) {
      stopAudio();
      setIsOpen(false);
      setDuration(0);
      setSizeBytes(null);
      setError(null);
      loadedTextKeyRef.current = '';
    }
  }, [text, model]);

  useEffect(() => {
    return () => {
      requestVersionRef.current++;
      stopOfflineFrenchSpeech(offlineUtteranceRef.current);
      offlineUtteranceRef.current = null;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
    };
  }, []);

  const ensureAudioElement = () => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.addEventListener('timeupdate', () => {
        setCurrentTime(audio.currentTime || 0);
      });
      audio.addEventListener('loadedmetadata', () => {
        setDuration(audio.duration || 0);
      });
      audio.addEventListener('ended', () => {
        setIsPlaying(false);
        setCurrentTime(0);
      });
      audio.addEventListener('pause', () => {
        setIsPlaying(false);
      });
      audio.addEventListener('play', () => {
        setIsPlaying(true);
      });
      audio.addEventListener('error', () => {
        setIsPlaying(false);
        setError('La lecture audio a échoué. Le texte reste lisible normalement.');
      });
      audioRef.current = audio;
    }
    return audioRef.current;
  };

  const handleListenOrToggle = async () => {
    const cleaned = text.trim();
    if (!cleaned) return;

    setError(null);
    const key = `${model}::${cleaned}`;
    if (localPlaying) {
      stopAudio();
      setIsOpen(false);
      return;
    }
    const audio = ensureAudioElement();

    if (loadedTextKeyRef.current === key && audio.src && sizeBytes !== null) {
      setIsOpen(true);
      if (audio.paused) {
        try {
          await audio.play();
        } catch {
          setError('Impossible de démarrer la lecture audio dans le navigateur.');
        }
      } else {
        audio.pause();
      }
      return;
    }

    loadedTextKeyRef.current = key;
    if (navigator.onLine === false) {
      audio.pause();
      setSizeBytes(null);
      const finishLocal = () => {
        offlineUtteranceRef.current = null;
        setLocalPlaying(false);
        setIsOpen(false);
        setIsPlaying(false);
      };
      offlineUtteranceRef.current = startOfflineFrenchSpeech(cleaned, finishLocal, () => {
        finishLocal();
        setError('La voix locale a échoué. Le texte reste disponible.');
      });
      if (!offlineUtteranceRef.current) {
        setError('Hors ligne : aucune voix française locale disponible sur cet appareil.');
        return;
      }
      setIsOpen(true);
      setLocalPlaying(true);
      return;
    }
    const version = ++requestVersionRef.current;
    setSizeBytes(null);
    setLoading(true);
    try {
      const { url, sizeBytes: bytes } = await getOrFetchSpeechAudioUrl(cleaned, model);
      if (requestVersionRef.current !== version) return;
      audio.pause();
      audio.src = url;
      audio.currentTime = 0;
      setSizeBytes(bytes);
      setIsOpen(true);
      await audio.play();
    } catch (err: unknown) {
      if (requestVersionRef.current !== version) return;
      setError(err instanceof Error ? err.message : 'Impossible de charger la voix pour le moment.');
    } finally {
      if (requestVersionRef.current === version) setLoading(false);
    }
  };

  const handleClosePlayer = () => {
    stopAudio();
    setIsOpen(false);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className={`inline-flex flex-col gap-1.5 ${className}`}>
      <div className="inline-flex flex-wrap items-center gap-2">
        {!isOpen ? (
          <button
            type="button"
            disabled={loading || !text.trim()}
            onClick={handleListenOrToggle}
            className={
              darkToolbar
                ? 'px-2.5 py-1.5 rounded bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap'
                : compact
                  ? 'px-3 py-1.5 text-xs font-semibold text-[#1F5294] bg-[#E8F2FA] hover:bg-[#D6E0ED] rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap'
                  : 'px-3.5 py-2 text-xs font-semibold text-[#1F5294] bg-[#E8F2FA] hover:bg-[#D6E0ED] border border-[#1F5294]/20 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap'
            }
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            <span>{loading ? 'Génération audio…' : label}</span>
          </button>
        ) : (
          <div
            className={
              darkToolbar
                ? 'inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-lg bg-white/15 text-white text-xs'
                : 'inline-flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#F5F7FA] border border-[#1F5294]/30 text-xs text-[#0F2442]'
            }
          >
            <button
              type="button"
              onClick={handleListenOrToggle}
              aria-label={localPlaying ? 'Arrêter la voix locale' : isPlaying ? 'Mettre en pause' : 'Lire'}
              className={
                darkToolbar
                  ? 'p-1 rounded bg-white/20 hover:bg-white/30 text-white cursor-pointer'
                  : 'p-1.5 rounded-lg bg-[#1F5294] hover:bg-[#19385E] text-white cursor-pointer'
              }
            >
              {localPlaying ? <Square className="w-3.5 h-3.5" /> : isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>

            {localPlaying ? <span>Voix locale (hors ligne)</span> : <div className="flex flex-wrap items-center gap-2 min-w-[110px]">
              <div
                className={
                  darkToolbar
                    ? 'w-20 h-1.5 rounded-full bg-white/25 overflow-hidden'
                    : 'w-24 h-1.5 rounded-full bg-[#E0E5ED] overflow-hidden'
                }
              >
                <div
                  className={
                    darkToolbar
                      ? 'h-full bg-[#A6DEE3] transition-all duration-150'
                      : 'h-full bg-[#1F5294] transition-all duration-150'
                  }
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="font-tabular text-[11px] opacity-85 whitespace-nowrap">
                {formatSeconds(currentTime)}
                {duration > 0 ? ` / ${formatSeconds(duration)}` : ''}
              </span>
              {sizeBytes !== null && <span className="text-[11px] opacity-85">{formatAudioSize(sizeBytes)}</span>}
            </div>}

            <button
              type="button"
              onClick={handleClosePlayer}
              aria-label="Arrêter la lecture"
              className={
                darkToolbar
                  ? 'p-1 rounded hover:bg-white/20 text-white/80 hover:text-white cursor-pointer'
                  : 'p-1 rounded hover:bg-[#E8F2FA] text-[#667385] hover:text-[#0F2442] cursor-pointer'
              }
            >
              <Square className="w-3 h-3 fill-current" />
            </button>
          </div>
        )}
      </div>

      {error && (
        <p className="text-[11px] text-[#92400E] bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5 max-w-md">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#B45309]" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
};
