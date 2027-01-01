import { GoogleLogin } from "@react-oauth/google";
import { LoaderCircle, Radio } from "lucide-react";
import { useState } from "react";

import { AppFooter } from "../../components/layout/AppFooter";
import { InAppBrowserNotice } from "../../components/ui/InAppBrowserNotice";
import { usePageLanguage } from "../../hooks/usePageLanguage";
import { getErrorMessage } from "../../utils/errorMessages";
import { readSavedLanguage } from "../../utils/savedSettings";
import { useAuth } from "./authContext";

const textByLanguage = {
  hu: {
    cancelled: "A Google bejelentkezés megszakadt.",
    failed: "Nem sikerült bejelentkezni.",
    instructions:
      "A játék használatához jelentkezz be egy engedélyezett Google-fiókkal.",
    missingCredential:
      "A Google bejelentkezés nem adott vissza azonosítót.",
  },
  en: {
    cancelled: "The Google login was interrupted.",
    failed: "The login failed.",
    instructions: "Log in with an allowed Google account to play.",
    missingCredential: "The Google login did not return an identifier.",
  },
};

export function LoginPage() {
  const { login } = useAuth();
  const [language] = useState(readSavedLanguage);
  const text = textByLanguage[language];

  usePageLanguage(language);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleCredential(credential?: string): Promise<void> {
    if (!credential) {
      setErrorMessage(text.missingCredential);
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      await login(credential);
    } catch (error) {
      setErrorMessage(getErrorMessage(error, language) ?? text.failed);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="song-app-background song-app-shell flex w-full min-w-0 flex-col text-white">
      <main className="relative z-10 flex flex-1 items-center justify-center px-5 py-12">
        <section className="song-fade-in flex w-full max-w-md flex-col items-center gap-7 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-fuchsia-400/40 bg-black shadow-[0_0_30px_rgba(217,70,239,0.4)]">
            <Radio className="h-8 w-8 text-cyan-300" />
          </div>

          <div className="space-y-3">
            <h1 className="bg-gradient-to-r from-fuchsia-300 via-purple-200 to-cyan-300 bg-clip-text text-4xl font-black text-transparent sm:text-5xl">
              SONG QUIZ
            </h1>
            <p className="text-sm text-neutral-300">
              {text.instructions}
            </p>
          </div>

          <InAppBrowserNotice language={language} />

          {isSubmitting ? (
            <LoaderCircle className="h-7 w-7 animate-spin text-fuchsia-300" />
          ) : (
            <GoogleLogin
              containerProps={{ style: { colorScheme: "normal" } }}
              onError={() => setErrorMessage(text.cancelled)}
              onSuccess={(response) => void handleCredential(response.credential)}
              shape="pill"
              size="large"
              text="signin_with"
              theme="filled_black"
            />
          )}

          {errorMessage !== null && (
            <p className="rounded-control border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
              {errorMessage}
            </p>
          )}
        </section>
      </main>

      <AppFooter language={language} />
    </div>
  );
}
