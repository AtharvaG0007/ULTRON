import { apiFetch } from '../api';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AssistantPhase } from '../types/ultron';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

interface UseVoiceEngineOptions {
  onFinalTranscript: (text: string) => void;
  phase: AssistantPhase;
  setPhase: (phase: AssistantPhase) => void;
  handsFreeLoop: boolean;
  voiceMuted: boolean;
}

export function useVoiceEngine({
  onFinalTranscript,
  phase,
  setPhase,
  handsFreeLoop,
  voiceMuted,
}: UseVoiceEngineOptions) {
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceEngineLabel, setVoiceEngineLabel] = useState<'ELEVENLABS' | 'BROWSER_TTS'>('ELEVENLABS');
  const [speechSupported] = useState(
    () => typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  );
  const [micError, setMicError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const finalCallbackRef = useRef(onFinalTranscript);
  const handsFreeRef = useRef(handsFreeLoop);
  const phaseRef = useRef(phase);

  finalCallbackRef.current = onFinalTranscript;
  handsFreeRef.current = handsFreeLoop;
  phaseRef.current = phase;

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startMicMeter = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((acc, v) => acc + v, 0) / data.length;
        setAudioLevel(Math.min(1, avg / 95));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Visualizer falls back gracefully if getUserMedia is unavailable
    }
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop error
      }
      recognitionRef.current = null;
    }
    stopMeter();
    setInterimTranscript('');
    if (phaseRef.current === 'listening') {
      setPhase('idle');
    }
  }, [setPhase, stopMeter]);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    stopMeter();
    if (phaseRef.current === 'speaking') {
      setPhase('idle');
    }
  }, [setPhase, stopMeter]);

  const startListening = useCallback(() => {
    setMicError(null);
    stopSpeaking();

    const RecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      setMicError('SpeechRecognition is not supported in this browser. Use Chrome or Edge, or type below.');
      return;
    }

    if (recognitionRef.current) {
      stopListening();
      return;
    }

    const recognition = new RecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    let finalizedText = '';

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript || '';
        if (res.isFinal) {
          finalizedText += text + ' ';
        } else {
          interim += text;
        }
      }
      setInterimTranscript((finalizedText + interim).trim());
    };

    recognition.onerror = (ev) => {
      if (ev.error && ev.error !== 'aborted' && ev.error !== 'no-speech') {
        setMicError(`Microphone error: ${ev.error}`);
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      stopMeter();
      const finalClean = finalizedText.trim();
      setInterimTranscript('');
      if (finalClean) {
        finalCallbackRef.current(finalClean);
      } else if (phaseRef.current === 'listening') {
        setPhase('idle');
      }
    };

    recognitionRef.current = recognition;
    setPhase('listening');
    startMicMeter();
    try {
      recognition.start();
    } catch (err) {
      setMicError(err instanceof Error ? err.message : 'Unable to start microphone');
      stopListening();
    }
  }, [setPhase, startMicMeter, stopListening, stopSpeaking]);

  const speakText = useCallback(
    async (text: string, overrideVoiceId?: string) => {
      const clean = text.trim();
      if (!clean || voiceMuted) {
        setPhase('idle');
        if (handsFreeRef.current && !voiceMuted) {
          setTimeout(() => startListening(), 350);
        }
        return;
      }

      stopSpeaking();
      setPhase('speaking');

      // Animated energy pulse while speaking
      let pulsePhase = 0;
      const animateSpeechPulse = () => {
        pulsePhase += 0.14;
        setAudioLevel(0.35 + Math.abs(Math.sin(pulsePhase)) * 0.55);
        rafRef.current = requestAnimationFrame(animateSpeechPulse);
      };

      const finishSpeech = () => {
        stopMeter();
        setPhase('idle');
        if (handsFreeRef.current) {
          setTimeout(() => startListening(), 380);
        }
      };

      try {
        const res = await apiFetch('/api/voice/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean, voice_id: overrideVoiceId }),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        setVoiceEngineLabel('ELEVENLABS');

        animateSpeechPulse();
        audio.onended = () => {
          URL.revokeObjectURL(url);
          audioUrlRef.current = null;
          audioRef.current = null;
          finishSpeech();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          audioUrlRef.current = null;
          audioRef.current = null;
          finishSpeech();
        };
        await audio.play();
      } catch {
        // Seamless fallback to Browser Web Speech API if ElevenLabs key is missing/unavailable
        setVoiceEngineLabel('BROWSER_TTS');
        if ('speechSynthesis' in window) {
          const utterance = new SpeechSynthesisUtterance(clean);
          utterance.rate = 1.02;
          utterance.pitch = 0.88;
          animateSpeechPulse();
          utterance.onend = finishSpeech;
          utterance.onerror = finishSpeech;
          window.speechSynthesis.speak(utterance);
        } else {
          finishSpeech();
        }
      }
    },
    [setPhase, startListening, stopMeter, stopSpeaking, voiceMuted]
  );

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    interimTranscript,
    audioLevel,
    voiceEngineLabel,
    speechSupported,
    micError,
    startListening,
    stopListening,
    speakText,
    stopSpeaking,
  };
}
