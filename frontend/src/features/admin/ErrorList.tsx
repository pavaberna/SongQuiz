import { fetchRecentErrors } from "../../api/adminApi";
import type { GameLanguage } from "../../types/language";
import { AdminSection } from "./AdminSection";
import { describeError, getDeviceName } from "./describeError";
import { formatAdminDate } from "./formatAdminDate";
import { useAdminData } from "./useAdminData";

const textByLanguage = {
  hu: {
    details: "Részletek",
    empty: "Nincs hiba a naplókban.",
    note: "Az utolsó 50 hiba az összes játékos naplójából, a legfrissebb van legfelül.",
    round: "kör",
    title: "Hibák",
    version: "verzió",
  },
  en: {
    details: "Details",
    empty: "There are no errors in the logs.",
    note: "The last 50 errors from the logs of all players, the newest first.",
    round: "round",
    title: "Errors",
    version: "version",
  },
};

export function ErrorList({ language }: { language: GameLanguage }) {
  const { data, errorMessage } = useAdminData(fetchRecentErrors, language);
  const text = textByLanguage[language];

  return (
    <AdminSection
      errorMessage={errorMessage}
      isLoading={data === null}
      language={language}
      note={text.note}
      title={text.title}
    >
      {data?.length === 0 && (
        <p className="mt-4 text-sm text-neutral-300">{text.empty}</p>
      )}

      <ul className="mt-5 grid gap-3">
        {data?.map((error, index) => {
          const facts = [
            getDeviceName(error.userAgent),
            error.phase,
            error.path,
            error.statusCode,
            error.appVersion && `${text.version}: ${error.appVersion}`,
          ].filter(Boolean);

          return (
            <li
              className="min-w-0 rounded-panel border border-neutral-800 bg-neutral-950/80 p-4"
              key={`${error.createdAt}-${index}`}
            >
              <p className="text-sm font-bold">
                {describeError(error, language)}
              </p>
              <p className="mt-1 break-words text-xs text-neutral-400">
                {formatAdminDate(error.createdAt, language)}, {error.player}
              </p>
              {error.round && (
                <p className="mt-2 break-words text-sm text-neutral-200">
                  {error.round.artist} - {error.round.title} (
                  {error.round.roundNumber}. {text.round})
                </p>
              )}
              <details className="mt-3 text-xs text-neutral-400">
                <summary className="cursor-pointer py-1 font-semibold text-cyan-200">
                  {text.details}
                </summary>
                <p className="mt-2 break-words [overflow-wrap:anywhere]">
                  {error.message}
                </p>
                {facts.length > 0 && (
                  <p className="mt-2 [overflow-wrap:anywhere]">
                    {facts.join(", ")}
                  </p>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </AdminSection>
  );
}
