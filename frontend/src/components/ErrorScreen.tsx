import { Component, type ReactNode } from "react";

import { stopVoicePlayback } from "../api/voiceApi";
import { stopSoundEffects } from "../services/soundEffectPlayer";
import { readSavedLanguage } from "../utils/savedSettings";
import { Button } from "./ui/Button";

const textByLanguage = {
  hu: {
    instructions:
      "Töltsd újra az oldalt. Ha játék közben történt, utána a Folytatás gombbal onnan mehet tovább.",
    reload: "Újratöltés",
    title: "Váratlan hiba történt",
  },
  en: {
    instructions:
      "Reload the page. If it happened during a game, press Resume afterwards to continue from there.",
    reload: "Reload",
    title: "An unexpected error happened",
  },
};

type ErrorScreenProps = { children: ReactNode };

export class ErrorScreen extends Component<
  ErrorScreenProps,
  { hasFailed: boolean }
> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  componentDidCatch(): void {
    stopVoicePlayback();
    stopSoundEffects();
  }

  render(): ReactNode {
    if (!this.state.hasFailed) {
      return this.props.children;
    }

    const text = textByLanguage[readSavedLanguage()];

    return (
      <main className="song-app-background song-app-shell flex w-full flex-col items-center justify-center gap-6 px-5 text-center text-white">
        <h1 className="relative z-10 text-2xl font-black">{text.title}</h1>
        <p className="relative z-10 max-w-md text-sm text-neutral-300">
          {text.instructions}
        </p>
        <div className="relative z-10">
          <Button onClick={() => window.location.reload()}>{text.reload}</Button>
        </div>
      </main>
    );
  }
}
