import { useEffect, useState } from "react";

import type { GameLanguage } from "../../types/language";
import { getErrorMessage } from "../../utils/errorMessages";

const failedText = {
  hu: "Nem sikerült. Próbáld újra.",
  en: "It did not work. Try again.",
};

export function useAdminData<T>(
  load: () => Promise<T>,
  language: GameLanguage,
) {
  const [data, setData] = useState<T | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    let isMounted = true;

    load()
      .then((loadedData) => {
        if (isMounted) {
          setData(loadedData);
        }
      })
      .catch((error: unknown) => {
        console.error("Loading the admin data failed.", error);

        if (isMounted) {
          setErrorMessage(
            getErrorMessage(error, language) ?? failedText[language],
          );
        }
      });

    return () => {
      isMounted = false;
    };
  }, [language, load]);

  async function run(operation: () => Promise<T | void>): Promise<boolean> {
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const newData = await operation();

      if (newData !== undefined) {
        setData(newData);
      }

      return true;
    } catch (error) {
      console.error("The admin operation failed.", error);
      setErrorMessage(getErrorMessage(error, language) ?? failedText[language]);
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  return { data, errorMessage, isBusy, run };
}
