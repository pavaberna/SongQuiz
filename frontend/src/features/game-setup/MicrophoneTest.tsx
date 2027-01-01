import { useEffect, useRef, useState } from "react";

import {
  getMicrophoneProblem,
  getMicrophoneProblemMessage,
} from "../../audio/microphoneProblem";
import {
  openMicrophone,
  startMicrophoneMeter,
  unlockAudioRecording,
} from "../../audio/recordAudio";
import { createSpeechDetector } from "../../audio/speechDetector";
import { Button } from "../../components/ui/Button";
import {
  MICROPHONE_TEST_FULL_LEVEL,
  MICROPHONE_TEST_HINT_MS,
  MICROPHONE_TEST_SPEECH_CHECKS,
} from "../../config/audioRecording";
import type { GameLanguage } from "../../types/language";

type TestResult = "listening" | "heard" | "quiet" | "silent";

const textByLanguage = {
  hu: {
    close: "Bezárás",
    failed: "A mikrofonpróba nem sikerült. Próbáld újra.",
    level: "Hangerő",
    open: "Mikrofonpróba",
    opening: "Mikrofon megnyitása...",
    results: {
      heard: "Jól hallak, indulhat a játék!",
      listening: "Mondj valamit!",
      quiet:
        "Nem hallak elég jól. Beszélj hangosabban, vagy menj közelebb a mikrofonhoz.",
      silent:
        "Nem jön hang a mikrofonból. Ellenőrizd, hogy nincs-e lenémítva.",
    },
  },
  en: {
    close: "Close",
    failed: "The microphone test failed. Try again.",
    level: "Volume",
    open: "Microphone test",
    opening: "Opening the microphone...",
    results: {
      heard: "I can hear you well, the game can start!",
      listening: "Say something!",
      quiet: "I can't hear you well. Speak louder or move closer.",
      silent:
        "No sound comes from the microphone. Check that it is not muted.",
    },
  },
};

export function MicrophoneTest({ language }: { language: GameLanguage }) {
  const text = textByLanguage[language];
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="w-full max-w-[480px]">
      {isOpen ? (
        <MicrophoneTestPanel
          language={language}
          onClose={() => setIsOpen(false)}
        />
      ) : (
        <Button
          onClick={() => {
            unlockAudioRecording();
            setIsOpen(true);
          }}
          size="sm"
          variant="ghost"
        >
          {text.open}
        </Button>
      )}
    </div>
  );
}

type MicrophoneTestPanelProps = {
  language: GameLanguage;
  onClose: () => void;
};

function MicrophoneTestPanel({ language, onClose }: MicrophoneTestPanelProps) {
  const text = textByLanguage[language];
  const levelBarRef = useRef<HTMLDivElement>(null);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<TestResult>("listening");

  useEffect(() => {
    let isClosed = false;
    let stream: MediaStream | null = null;
    let stopMeter: (() => void) | null = null;

    function close(): void {
      isClosed = true;
      stopMeter?.();
      stream?.getTracks().forEach((track) => track.stop());
    }

    async function start(): Promise<void> {
      stream = await openMicrophone();

      if (isClosed) {
        close();
        return;
      }

      const detector = createSpeechDetector();
      let speechChecks = 0;
      let signalReceived = false;
      const startedAt = performance.now();

      stopMeter = await startMicrophoneMeter(stream, (level) => {
        if (levelBarRef.current !== null) {
          const ratio = Math.min(1, level / MICROPHONE_TEST_FULL_LEVEL);
          levelBarRef.current.style.transform = `scaleX(${Math.sqrt(ratio)})`;
        }

        signalReceived ||= level > 0;

        if (detector.isSpeech(level) && detector.hasSpeech()) {
          speechChecks++;
        }

        if (speechChecks >= MICROPHONE_TEST_SPEECH_CHECKS) {
          setResult("heard");
        } else if (performance.now() - startedAt >= MICROPHONE_TEST_HINT_MS) {
          setResult(signalReceived ? "quiet" : "silent");
        }
      });

      if (isClosed) {
        close();
        return;
      }

      setIsReady(true);
    }

    start().catch((startError: unknown) => {
      if (!isClosed) {
        console.error("The microphone test failed.", startError);
        setError(startError);
      }
    });

    return close;
  }, []);

  const problem = error === null ? null : getMicrophoneProblem(error);

  return (
    <div className="flex flex-col gap-4 rounded-panel border border-neutral-800/90 bg-neutral-950/70 p-5 text-left shadow-2xl backdrop-blur">
      {error === null && (
        <div
          aria-label={text.level}
          className="h-3 overflow-hidden rounded-full border border-neutral-800 bg-black"
          role="img"
        >
          <div
            className="h-full origin-left scale-x-0 bg-gradient-to-r from-fuchsia-500 to-cyan-400 transition-transform duration-75"
            ref={levelBarRef}
          />
        </div>
      )}

      <p
        aria-live="polite"
        className={`text-sm font-semibold ${
          error !== null
            ? "text-danger"
            : result === "heard"
              ? "text-cyan-200"
              : "text-neutral-200"
        }`}
      >
        {error !== null
          ? problem === null
            ? text.failed
            : getMicrophoneProblemMessage(problem, language)
          : isReady
            ? text.results[result]
            : text.opening}
      </p>

      <Button onClick={onClose} size="sm" variant="secondary">
        {text.close}
      </Button>
    </div>
  );
}
