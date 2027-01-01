import { useState } from "react";

import { AppLayout } from "../../components/layout/AppLayout";
import { readSavedLanguage } from "../../utils/savedSettings";
import { useAuth } from "../auth/authContext";
import { ErrorList } from "./ErrorList";
import { LoginAccountList } from "./LoginAccountList";
import { PlayerList } from "./PlayerList";

const sections = {
  players: PlayerList,
  accounts: LoginAccountList,
  errors: ErrorList,
};

type SectionName = keyof typeof sections;

const sectionNames = Object.keys(sections) as SectionName[];

const textByLanguage = {
  hu: {
    back: "Vissza a játékhoz",
    notAdmin: "Ezt az oldalt csak az admin nyithatja meg.",
    sections: {
      players: "Játékosok",
      accounts: "Ki léphet be",
      errors: "Hibák",
    },
    title: "Admin",
  },
  en: {
    back: "Back to the game",
    notAdmin: "Only the admin can open this page.",
    sections: {
      players: "Players",
      accounts: "Who can log in",
      errors: "Errors",
    },
    title: "Admin",
  },
};

export function AdminPage() {
  const { user } = useAuth();
  const language = readSavedLanguage();
  const text = textByLanguage[language];
  const [sectionName, setSectionName] = useState<SectionName>("players");
  const Section = sections[sectionName];

  return (
    <AppLayout language={language}>
      <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-6 text-white sm:px-6 sm:py-10">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-black sm:text-3xl">{text.title}</h1>
          <a
            className="inline-flex min-h-11 items-center rounded-control border border-neutral-700 bg-neutral-950/80 px-4 text-sm font-bold text-neutral-200 transition-colors hover:border-fuchsia-400/60 hover:text-white"
            href="/"
          >
            {text.back}
          </a>
        </div>

        {user?.isAdmin ? (
          <>
            <nav className="mb-7 grid grid-cols-3 gap-1 rounded-control border border-neutral-800 bg-black p-1">
              {sectionNames.map((name) => (
                <button
                  aria-current={name === sectionName ? "page" : undefined}
                  className={`min-h-11 min-w-0 cursor-pointer rounded-control px-1 text-xs font-bold transition-colors sm:text-sm ${
                    name === sectionName
                      ? "bg-gradient-to-r from-fuchsia-600 to-purple-600 text-white"
                      : "text-neutral-400 hover:bg-neutral-900 hover:text-white"
                  }`}
                  key={name}
                  onClick={() => setSectionName(name)}
                  type="button"
                >
                  {text.sections[name]}
                </button>
              ))}
            </nav>
            <Section language={language} />
          </>
        ) : (
          <p className="text-sm text-neutral-300">{text.notAdmin}</p>
        )}
      </main>
    </AppLayout>
  );
}
