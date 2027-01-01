import { useState } from "react";

import { Button } from "../../components/ui/Button";
import {
  clearGameLog,
  downloadGameLog,
  readGameLogUsers,
} from "../../services/gameLogStore";
import type { GameLanguage } from "../../types/language";
import { AdminSection } from "./AdminSection";
import { formatAdminDate } from "./formatAdminDate";
import { useAdminData } from "./useAdminData";

const textByLanguage = {
  hu: {
    cancel: "Mégse",
    clearLog: "Napló törlése",
    clearWarning:
      "Biztosan törlöd a naplóját? Ezzel a játékainak a száma is nullázódik.",
    confirmClear: "Igen, törlöm",
    downloadLog: "Napló letöltése",
    empty: "Még senki nem lépett be.",
    gamesFinished: "Végigjátszott",
    gamesStarted: "Elindított játék",
    lastPlayed: "Utoljára játszott",
    neverPlayed: "még nem játszott",
    note: "A számok a játéknaplóból jönnek. Játékosonként az utolsó 3000 bejegyzés marad meg, ezért a nagyon régi játékok kieshetnek.",
    title: "Játékosok",
  },
  en: {
    cancel: "Cancel",
    clearLog: "Delete log",
    clearWarning:
      "Delete this player's log? This also resets the number of their games.",
    confirmClear: "Yes, delete it",
    downloadLog: "Download log",
    empty: "Nobody has logged in yet.",
    gamesFinished: "Finished",
    gamesStarted: "Games started",
    lastPlayed: "Last played",
    neverPlayed: "has not played yet",
    note: "The numbers come from the game log. It keeps the last 3000 entries of each player, so very old games may be missing.",
    title: "Players",
  },
};

type PlayerListProps = {
  language: GameLanguage;
};

export function PlayerList({ language }: PlayerListProps) {
  const {
    data: players,
    errorMessage,
    isBusy,
    run,
  } = useAdminData(readGameLogUsers, language);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const text = textByLanguage[language];

  async function handleClear(userStorageKey: string): Promise<void> {
    await run(async () => {
      await clearGameLog(userStorageKey);
      return readGameLogUsers();
    });
    setConfirmKey(null);
  }

  return (
    <AdminSection
      errorMessage={errorMessage}
      isLoading={players === null}
      language={language}
      note={text.note}
      title={text.title}
    >
      {players?.length === 0 && (
        <p className="mt-4 text-sm text-neutral-300">{text.empty}</p>
      )}

      <ul className="mt-5 grid gap-4">
        {players?.map((player) => {
          const hasLog = player.entryCount > 0;

          return (
            <li
              className="min-w-0 rounded-panel border border-neutral-800 bg-neutral-950/80 p-4 sm:p-5"
              key={player.userStorageKey}
            >
              <p className="break-words font-bold">
                {player.name ?? player.email}
              </p>
              {player.name && (
                <p className="mt-1 break-all text-sm text-neutral-400">
                  {player.email}
                </p>
              )}

              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div className="col-span-2 sm:col-span-1">
                  <dt className="text-xs text-neutral-400">
                    {text.lastPlayed}
                  </dt>
                  <dd className="mt-1 font-semibold">
                    {player.lastPlayedAt
                      ? formatAdminDate(player.lastPlayedAt, language)
                      : text.neverPlayed}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-400">
                    {text.gamesStarted}
                  </dt>
                  <dd className="mt-1 font-semibold">{player.gamesStarted}</dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-400">
                    {text.gamesFinished}
                  </dt>
                  <dd className="mt-1 font-semibold">{player.gamesFinished}</dd>
                </div>
              </dl>

              {confirmKey === player.userStorageKey ? (
                <div className="mt-4 border-t border-neutral-800 pt-4">
                  <p className="text-sm text-neutral-200">
                    {text.clearWarning}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      className="border-rose-400/50 text-rose-200"
                      disabled={isBusy}
                      onClick={() => void handleClear(player.userStorageKey)}
                      size="sm"
                      variant="ghost"
                    >
                      {text.confirmClear}
                    </Button>
                    <Button
                      disabled={isBusy}
                      onClick={() => setConfirmKey(null)}
                      size="sm"
                      variant="ghost"
                    >
                      {text.cancel}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    disabled={isBusy || !hasLog}
                    onClick={() => void run(() => downloadGameLog(player))}
                    size="sm"
                    variant="secondary"
                  >
                    {text.downloadLog}
                  </Button>
                  <Button
                    disabled={isBusy || !hasLog}
                    onClick={() => setConfirmKey(player.userStorageKey)}
                    size="sm"
                    variant="ghost"
                  >
                    {text.clearLog}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </AdminSection>
  );
}
