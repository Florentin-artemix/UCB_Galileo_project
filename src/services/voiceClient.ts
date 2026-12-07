import { api, VoiceTtsModel } from './api';

// Client-side in-memory cache of generated Blob URLs so replaying the same text is instant
const clientAudioUrlCache = new Map<string, string>();

export async function getOrFetchSpeechAudioUrl(
  text: string,
  model: VoiceTtsModel = 'aura-2-agathe-fr'
): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Aucun texte disponible pour la lecture vocale.');
  }

  const cacheKey = `${model}::${trimmed}`;
  const existing = clientAudioUrlCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const blob = await api.voiceSpeak(trimmed, model);
  const url = URL.createObjectURL(blob);

  // Keep memory cache bounded
  if (clientAudioUrlCache.size >= 40) {
    const oldest = clientAudioUrlCache.entries().next().value as [string, string] | undefined;
    if (oldest) {
      URL.revokeObjectURL(oldest[1]);
      clientAudioUrlCache.delete(oldest[0]);
    }
  }

  clientAudioUrlCache.set(cacheKey, url);
  return url;
}

export type FluxRecognizerStatus = 'idle' | 'connecting' | 'listening' | 'stopping';

export interface FluxSpeechRecognizerCallbacks {
  onStatusChange?: (status: FluxRecognizerStatus) => void;
  onInterimTranscript?: (transcript: string) => void;
  onEndOfTurn: (finalTranscript: string) => void;
  onError?: (message: string) => void;
}

/**
 * Downsamples Float32 PCM audio from browser AudioContext sampleRate to 16 kHz Int16 linear16 PCM.
 */
function downsampleFloat32ToInt16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): ArrayBuffer {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out.buffer;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < out.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i++) {
      accum += input[i];
      count++;
    }
    const sample = count > 0 ? Math.max(-1, Math.min(1, accum / count)) : 0;
    out[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }

  return out.buffer;
}

/**
 * Browser client for Deepgram Flux STT (model=flux-general-multi, French language_hint=fr)
 * using a short-lived temporary token from POST /api/v1/voice/token.
 * Emits onEndOfTurn when Deepgram sends the EndOfTurn event.
 */
export class FluxSpeechRecognizer {
  private ws: WebSocket | null = null;
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;
  private status: FluxRecognizerStatus = 'idle';
  private latestTranscript = '';
  private turnFinalized = false;
  private callbacks: FluxSpeechRecognizerCallbacks;

  constructor(callbacks: FluxSpeechRecognizerCallbacks) {
    this.callbacks = callbacks;
  }

  get isActive(): boolean {
    return this.status === 'connecting' || this.status === 'listening';
  }

  private setStatus(next: FluxRecognizerStatus) {
    this.status = next;
    this.callbacks.onStatusChange?.(next);
  }

  async start(): Promise<void> {
    if (this.isActive) return;

    this.latestTranscript = '';
    this.turnFinalized = false;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.callbacks.onError?.(
        'Votre navigateur ne prend pas en charge l’accès au microphone. Les fonctions texte restent disponibles.'
      );
      return;
    }

    this.setStatus('connecting');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      this.setStatus('idle');
      this.callbacks.onError?.(
        'Accès au microphone refusé ou indisponible. Vous pouvez continuer à saisir votre texte normalement.'
      );
      return;
    }

    let tokenData: { accessToken: string; wsUrl: string };
    try {
      tokenData = await api.voiceToken();
    } catch (err: unknown) {
      stream.getTracks().forEach((t) => t.stop());
      this.setStatus('idle');
      this.callbacks.onError?.(
        err instanceof Error
          ? `${err.message} Vous pouvez continuer au clavier.`
          : 'Impossible d’initialiser la dictée vocale. Vous pouvez continuer au clavier.'
      );
      return;
    }

    this.stream = stream;

    try {
      await this.openFluxWebSocket(tokenData.wsUrl, tokenData.accessToken, 'bearer');
    } catch {
      // Retry once with 'token' subprotocol in case the Deepgram edge expects it
      try {
        await this.openFluxWebSocket(tokenData.wsUrl, tokenData.accessToken, 'token');
      } catch {
        this.cleanup();
        this.setStatus('idle');
        this.callbacks.onError?.(
          'Connexion WebSocket vocale interrompue. Vérifiez votre réseau ou utilisez la saisie texte.'
        );
      }
    }
  }

  private openFluxWebSocket(
    wsUrl: string,
    accessToken: string,
    subprotocol: 'bearer' | 'token'
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let opened = false;
      const ws = new WebSocket(wsUrl, [subprotocol, accessToken]);
      this.ws = ws;

      const connectTimeout = window.setTimeout(() => {
        if (!opened) {
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error('Délai de connexion WebSocket dépassé.'));
        }
      }, 10_000);

      ws.onopen = () => {
        opened = true;
        window.clearTimeout(connectTimeout);
        this.startAudioCapture();
        this.setStatus('listening');
        resolve();
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            event?: string;
            transcript?: string;
            channel?: { alternatives?: Array<{ transcript?: string }> };
            is_final?: boolean;
          };

          // Deepgram Flux v2 TurnInfo events
          if (msg.type === 'TurnInfo' || typeof msg.event === 'string') {
            const transcript = (msg.transcript || '').trim();
            if (transcript) {
              this.latestTranscript = transcript;
              this.callbacks.onInterimTranscript?.(transcript);
            }

            if (msg.event === 'EndOfTurn' && !this.turnFinalized) {
              const finalText = (transcript || this.latestTranscript).trim();
              this.turnFinalized = true;
              this.cleanup();
              this.setStatus('idle');
              if (finalText) {
                this.callbacks.onEndOfTurn(finalText);
              }
            }
            return;
          }

          // Defensive fallback for v1-style Results messages
          const altTranscript = msg.channel?.alternatives?.[0]?.transcript?.trim();
          if (altTranscript) {
            this.latestTranscript = altTranscript;
            this.callbacks.onInterimTranscript?.(altTranscript);
            if (msg.is_final && !this.turnFinalized) {
              this.turnFinalized = true;
              this.cleanup();
              this.setStatus('idle');
              this.callbacks.onEndOfTurn(altTranscript);
            }
          }
        } catch {
          // Ignore non-JSON control messages
        }
      };

      ws.onerror = () => {
        window.clearTimeout(connectTimeout);
        if (!opened) {
          reject(new Error('Échec de connexion au flux Deepgram.'));
        } else if (!this.turnFinalized) {
          this.cleanup();
          this.setStatus('idle');
          this.callbacks.onError?.(
            'Connexion vocale interrompue. Vos fonctions texte restent pleinement opérationnelles.'
          );
        }
      };

      ws.onclose = () => {
        window.clearTimeout(connectTimeout);
        if (!opened) {
          reject(new Error('Connexion WebSocket fermée avant ouverture.'));
          return;
        }
        if (!this.turnFinalized && this.status !== 'idle') {
          const fallbackText = this.latestTranscript.trim();
          this.turnFinalized = true;
          this.cleanup();
          this.setStatus('idle');
          if (fallbackText) {
            this.callbacks.onEndOfTurn(fallbackText);
          }
        }
      };
    });
  }

  private startAudioCapture(): void {
    if (!this.stream || !this.ws) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API indisponible.');
    }

    const audioContext = new AudioCtx({ sampleRate: 16000 });
    this.audioContext = audioContext;
    if (audioContext.state === 'suspended') {
      audioContext.resume().catch(() => {});
    }

    const source = audioContext.createMediaStreamSource(this.stream);
    const processor = audioContext.createScriptProcessor(2048, 1, 1);
    const silentGain = audioContext.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = (audioEvent) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const channelData = audioEvent.inputBuffer.getChannelData(0);
      const pcm16 = downsampleFloat32ToInt16(channelData, audioContext.sampleRate, 16000);
      try {
        this.ws.send(pcm16);
      } catch {
        // Ignore send errors on closing socket
      }
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(audioContext.destination);

    this.sourceNode = source;
    this.processorNode = processor;
    this.silentGainNode = silentGain;
  }

  /**
   * Stops listening. If a user stops manually after speaking, sends ForceEndTurn
   * or immediately delivers the captured transcript so nothing is lost.
   */
  stop(deliverCaptured = true): void {
    if (!this.isActive && this.status !== 'stopping') return;

    const captured = this.latestTranscript.trim();

    if (deliverCaptured && this.ws && this.ws.readyState === WebSocket.OPEN && !this.turnFinalized) {
      this.setStatus('stopping');
      try {
        this.ws.send(JSON.stringify({ type: 'ForceEndTurn' }));
      } catch {
        // ignore
      }
      // Give Flux up to 600ms to emit EndOfTurn, otherwise finalize with captured interim text
      window.setTimeout(() => {
        if (!this.turnFinalized) {
          this.turnFinalized = true;
          const finalFallback = (this.latestTranscript || captured).trim();
          this.cleanup();
          this.setStatus('idle');
          if (finalFallback) {
            this.callbacks.onEndOfTurn(finalFallback);
          }
        }
      }, 600);
      return;
    }

    this.turnFinalized = true;
    this.cleanup();
    this.setStatus('idle');
    if (deliverCaptured && captured) {
      this.callbacks.onEndOfTurn(captured);
    }
  }

  private cleanup(): void {
    if (this.processorNode) {
      try {
        this.processorNode.disconnect();
      } catch {
        // ignore
      }
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // ignore
      }
      this.silentGainNode = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'CloseStream' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
