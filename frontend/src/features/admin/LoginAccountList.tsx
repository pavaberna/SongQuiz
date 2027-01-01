import { useState, type FormEvent } from "react";

import { fetchLoginAccounts, setLoginAllowed } from "../../api/adminApi";
import { Button } from "../../components/ui/Button";
import type { GameLanguage } from "../../types/language";
import { AdminSection } from "./AdminSection";
import { useAdminData } from "./useAdminData";

const textByLanguage = {
  hu: {
    add: "Felvétel",
    admin: "admin, nem tiltható le",
    cancel: "Mégse",
    confirmRemove: "Igen, letiltom",
    emailLabel: "Google-fiók e-mail-címe",
    note: "Csak az itt szereplő Google-fiókokkal lehet belépni. A letiltás azonnal érvényes, futó játék közben is. A játékos naplója megmarad.",
    remove: "Letiltás",
    removeWarning: "Biztosan letiltod? Nem tud majd belépni.",
    title: "Ki léphet be",
  },
  en: {
    add: "Add",
    admin: "admin, cannot be blocked",
    cancel: "Cancel",
    confirmRemove: "Yes, block it",
    emailLabel: "Email of the Google account",
    note: "Only these Google accounts can log in. Blocking takes effect at once, even during a game. The player's log is kept.",
    remove: "Block",
    removeWarning: "Block this account? It will not be able to log in.",
    title: "Who can log in",
  },
};

export function LoginAccountList({ language }: { language: GameLanguage }) {
  const { data, errorMessage, isBusy, run } = useAdminData(
    fetchLoginAccounts,
    language,
  );
  const [newEmail, setNewEmail] = useState("");
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);
  const text = textByLanguage[language];

  async function handleAdd(event: FormEvent): Promise<void> {
    event.preventDefault();

    if (await run(() => setLoginAllowed(newEmail, true))) {
      setNewEmail("");
    }
  }

  async function handleRemove(email: string): Promise<void> {
    await run(() => setLoginAllowed(email, false));
    setConfirmEmail(null);
  }

  return (
    <AdminSection
      errorMessage={errorMessage}
      isLoading={data === null}
      language={language}
      note={text.note}
      title={text.title}
    >
      <form
        className="mt-5 flex flex-wrap items-end gap-2"
        onSubmit={(event) => void handleAdd(event)}
      >
        <label className="min-w-0 flex-1 basis-60 text-xs font-bold text-neutral-300">
          <span className="mb-2 block">{text.emailLabel}</span>
          <input
            autoCapitalize="none"
            autoComplete="off"
            className="h-11 w-full min-w-0 rounded-control border border-neutral-700 bg-black px-3 text-base text-white outline-none transition-colors focus:border-fuchsia-400"
            maxLength={254}
            onChange={(event) => setNewEmail(event.target.value)}
            required
            type="email"
            value={newEmail}
          />
        </label>
        <Button disabled={isBusy || data === null} type="submit" variant="secondary">
          {text.add}
        </Button>
      </form>

      <ul className="mt-5 grid gap-3">
        {data?.map(({ email, isAdmin }) => (
          <li
            className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-panel border border-neutral-800 bg-neutral-950/80 p-4"
            key={email}
          >
            <p className="min-w-0 break-all text-sm font-bold">{email}</p>

            {isAdmin ? (
              <p className="text-xs text-neutral-400">{text.admin}</p>
            ) : confirmEmail === email ? (
              <div className="w-full border-t border-neutral-800 pt-3">
                <p className="text-sm text-neutral-200">{text.removeWarning}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    className="border-rose-400/50 text-rose-200"
                    disabled={isBusy}
                    onClick={() => void handleRemove(email)}
                    size="sm"
                    variant="ghost"
                  >
                    {text.confirmRemove}
                  </Button>
                  <Button
                    disabled={isBusy}
                    onClick={() => setConfirmEmail(null)}
                    size="sm"
                    variant="ghost"
                  >
                    {text.cancel}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                disabled={isBusy}
                onClick={() => setConfirmEmail(email)}
                size="sm"
                variant="ghost"
              >
                {text.remove}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </AdminSection>
  );
}
