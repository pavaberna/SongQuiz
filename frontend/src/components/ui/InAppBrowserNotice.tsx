import type { GameLanguage } from "../../types/language";
import { isInAppBrowser } from "../../utils/inAppBrowser";

const textByLanguage = {
  hu: {
    instructions:
      "Nyisd meg az oldalt Safariban vagy Chrome-ban: koppints a menüre, és válaszd a megnyitást böngészőben.",
    title: "Itt a belépés és a mikrofon lehet, hogy nem működik.",
  },
  en: {
    instructions:
      "Open the page in Safari or Chrome: tap the menu and choose to open it in the browser.",
    title: "The login and the microphone may not work here.",
  },
};

export function InAppBrowserNotice({ language }: { language: GameLanguage }) {
  if (!isInAppBrowser()) {
    return null;
  }

  const text = textByLanguage[language];

  return (
    <div
      className="w-full max-w-[480px] rounded-control border border-amber-400/50 bg-amber-500/15 px-4 py-3 text-center text-sm text-amber-100"
      role="alert"
    >
      <p className="font-bold">{text.title}</p>
      <p className="mt-1">{text.instructions}</p>
    </div>
  );
}
