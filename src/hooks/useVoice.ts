import {useCallback, useEffect, useRef, useState} from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export type VoiceLang = 'en-IN' | 'en-US' | 'hi-IN';

export const VOICE_LANG_OPTIONS: Array<{code: VoiceLang; label: string}> = [
  {code: 'en-IN', label: 'EN / Hinglish'},
  {code: 'en-US', label: 'EN (US)'},
  {code: 'hi-IN', label: 'Hindi'},
];

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSpeechChunks(text: string, maxLen = 220): string[] {
  const sentences = text.match(/[^.!?।]+[.!?।]*\s*/g) || [text];
  const chunks: string[] = [];
  let current = '';

  for (const raw of sentences) {
    const piece = raw.trim();
    if (!piece) continue;
    if ((current + ' ' + piece).trim().length <= maxLen) {
      current = (current + ' ' + piece).trim();
    } else {
      if (current) chunks.push(current);
      if (piece.length > maxLen) {
        const words = piece.split(' ');
        let sub = '';
        for (const w of words) {
          if ((sub + ' ' + w).trim().length <= maxLen) {
            sub = (sub + ' ' + w).trim();
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        current = sub;
      } else {
        current = piece;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function mapRecognitionError(code?: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission denied. Allow mic access in your browser, or open SkyChat AI in its own tab.';
    case 'audio-capture':
      return 'No microphone detected. Check that a mic is connected and enabled.';
    case 'no-speech':
      return 'No speech heard. Tap the mic and speak clearly.';
    case 'network':
      return 'Voice recognition needs an internet connection (or try another browser like Chrome).';
    case 'language-not-supported':
      return 'That voice language is not supported here. Try switching to EN (US).';
    case 'aborted':
      return '';
    default:
      return code ? `Voice input stopped (${code}). Try again.` : 'Voice input stopped. Try again.';
  }
}

export function useVoiceInput(
  onFinalText: (text: string) => void,
  onError?: (message: string) => void,
) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lang, setLangState] = useState<VoiceLang>('en-IN');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinalText);
  const onErrorRef = useRef(onError);
  const lastResultKeyRef = useRef<string>('');

  useEffect(() => {
    onFinalRef.current = onFinalText;
  }, [onFinalText]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    setSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Already stopped.
      }
    };
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors.
    }
    setListening(false);
    setInterim('');
  }, []);

  const reportError = useCallback((message: string) => {
    setError(message);
    onErrorRef.current?.(message);
  }, []);

  const startRecognition = useCallback(
    (selectedLang: VoiceLang) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        reportError(
          'Voice input is not supported in this browser. Open SkyChat AI in Chrome, Edge, or Safari.',
        );
        return;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore.
        }
        recognitionRef.current = null;
      }

      setError(null);
      setInterim('');
      lastResultKeyRef.current = '';

      const recognition = new Ctor();
      const isMobile =
        typeof navigator !== 'undefined' && /android|iphone|ipad|ipod/i.test(navigator.userAgent);
      recognition.continuous = !isMobile;
      recognition.interimResults = true;
      recognition.lang = selectedLang;

      recognition.onstart = () => {
        setListening(true);
        setError(null);
      };

      recognition.onresult = (event) => {
        let currentInterim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = result[0]?.transcript || '';
          if (result.isFinal) {
            const key = `${i}:${transcript}`;
            if (key !== lastResultKeyRef.current) {
              lastResultKeyRef.current = key;
              finalChunk += `${transcript} `;
            }
          } else {
            currentInterim += transcript;
          }
        }
        setInterim(currentInterim);
        if (finalChunk.trim()) {
          onFinalRef.current(finalChunk.trim());
        }
      };

      recognition.onerror = (event) => {
        const msg = mapRecognitionError(event?.error);
        if (msg) {
          reportError(msg);
        }
        setListening(false);
        setInterim('');
      };

      recognition.onend = () => {
        setListening(false);
        setInterim('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      try {
        // Call synchronously inside the click handler to preserve user-gesture activation
        // across Chrome, Android, Edge, and iOS Safari.
        recognition.start();
        setListening(true);
      } catch (err) {
        setListening(false);
        recognitionRef.current = null;
        const msg = err instanceof Error && err.message ? err.message : '';
        reportError(
          /not-allowed|permission/i.test(msg)
            ? 'Microphone permission denied. Allow mic access in your browser, or open SkyChat AI in its own tab.'
            : 'Could not start microphone dictation. Try again or open the app in Chrome/Safari.',
        );
      }
    },
    [reportError],
  );

  const setLang = useCallback(
    (nextLang: VoiceLang) => {
      setLangState(nextLang);
      if (listening) {
        startRecognition(nextLang);
      }
    },
    [listening, startRecognition],
  );

  const toggle = useCallback(() => {
    if (listening) {
      stop();
      return;
    }
    startRecognition(lang);
  }, [lang, listening, startRecognition, stop]);

  return {listening, supported, interim, error, clearError, lang, setLang, toggle, stop};
}

export function useReadAloud(onError?: (message: string) => void) {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [supported, setSupported] = useState(false);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const cancelledRef = useRef(false);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    setSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
    return () => {
      cancelledRef.current = true;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stop = useCallback(() => {
    cancelledRef.current = true;
    activeUtteranceRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }, []);

  const toggleSpeak = useCallback(
    (id: string, text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onErrorRef.current?.('Read aloud is not supported in this browser.');
        return;
      }

      if (speakingId === id) {
        stop();
        return;
      }

      const synth = window.speechSynthesis;
      cancelledRef.current = true;
      synth.cancel();

      const cleaned = stripMarkdownForSpeech(text);
      if (!cleaned) {
        onErrorRef.current?.('Nothing readable found in this reply.');
        return;
      }

      const chunks = splitSpeechChunks(cleaned, 220);
      if (chunks.length === 0) return;

      const voices = synth.getVoices();
      const preferredVoice =
        voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en-')) ||
        voices[0];

      cancelledRef.current = false;
      setSpeakingId(id);

      let index = 0;
      const speakNext = () => {
        if (cancelledRef.current || index >= chunks.length) {
          if (!cancelledRef.current) {
            setSpeakingId(null);
            activeUtteranceRef.current = null;
          }
          return;
        }

        const utterance = new SpeechSynthesisUtterance(chunks[index]);
        index += 1;
        if (preferredVoice) utterance.voice = preferredVoice;
        utterance.rate = 1.02;
        utterance.pitch = 1.0;

        utterance.onend = () => {
          if (cancelledRef.current) return;
          speakNext();
        };
        utterance.onerror = (event) => {
          if (cancelledRef.current || event.error === 'canceled' || event.error === 'interrupted') {
            return;
          }
          setSpeakingId(null);
          activeUtteranceRef.current = null;
          onErrorRef.current?.('Audio playback failed in this browser.');
        };

        activeUtteranceRef.current = utterance;
        synth.speak(utterance);
        if (synth.paused) synth.resume();
      };

      setTimeout(speakNext, 60);
    },
    [speakingId, stop],
  );

  return {speakingId, supported, toggleSpeak, stop};
}
