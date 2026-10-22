import "dotenv/config";

import { createInterface } from "node:readline/promises";

import { prisma } from "../lib/prisma";
import { generateSongList } from "../services/geminiMusicCurator";
import {
  findCachedTrackBySong,
  saveTrackToCache,
} from "../services/trackRepository";
import {
  findYoutubeVideoUsingScraperOnly,
  isYoutubeVideoEmbeddable,
} from "../services/youtubeService";
import type { GenerateSongListParams, StoredSong } from "../types/song";

const SCRAPER_REQUEST_DELAY_MS = 2000;
const ALLOWED_HUNGARIAN_MODES = [
  "hungarian_only",
  "mixed",
  "foreign_only",
] as const;

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function promptForParams(): Promise<GenerateSongListParams> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  try {
    const songCountText = await rl.question(
      "Hány dalt generáljunk? (pl. 20): ",
    );
    const decade = await rl.question(
      "Melyik évtized? (pl. 1980s, 1990s, mixed): ",
    );
    const genre = await rl.question("Milyen műfaj? (pl. pop, rock, mixed): ");
    const hungarianModeText = await rl.question(
      "Magyar dalok aránya? (hungarian_only / mixed / foreign_only) [mixed]: ",
    );

    const songCount = Number(songCountText.trim());

    if (!Number.isInteger(songCount) || songCount < 1 || songCount > 50) {
      throw new Error(
        "A dalszámnak 1 és 50 közötti egész számnak kell lennie.",
      );
    }

    const hungarianSongMode = ALLOWED_HUNGARIAN_MODES.includes(
      hungarianModeText.trim() as (typeof ALLOWED_HUNGARIAN_MODES)[number],
    )
      ? (hungarianModeText.trim() as (typeof ALLOWED_HUNGARIAN_MODES)[number])
      : "mixed";

    return {
      players: 1,
      songsPerPlayer: songCount,
      decade: decade.trim() || "mixed",
      genre: genre.trim() || "mixed",
      hungarianSongMode,
    };
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const params = await promptForParams();

  console.log("");
  console.log(
    `Dalok generálása: ${params.songsPerPlayer} db, évtized=${params.decade}, műfaj=${params.genre}, magyar mód=${params.hungarianSongMode}`,
  );
  console.log("");

  const songs = await generateSongList(params, []);

  console.log(
    `Gemini ${songs.length} dalt adott vissza, keresés indul a scraperrel...`,
  );
  console.log("");

  let saved = 0;
  let alreadyCached = 0;
  let notFound = 0;
  let failed = 0;

  for (let index = 0; index < songs.length; index++) {
    const song = songs[index];
    const progress = `[${index + 1}/${songs.length}]`;

    const existingTrack = await findCachedTrackBySong(song.artist, song.title);

    if (existingTrack) {
      console.log(
        `${progress} ⏭️  Már a DB-ben van: ${song.artist} - ${song.title}`,
      );
      alreadyCached++;
      continue;
    }

    try {
      const youtubeData = await findYoutubeVideoUsingScraperOnly({
        artist: song.artist,
        title: song.title,
      });

      const embeddable = await isYoutubeVideoEmbeddable(youtubeData.youtubeId);

      if (!embeddable) {
        console.log(
          `${progress} ⚠️  Nem beágyazható videó, kihagyva: ${song.artist} - ${song.title}`,
        );
        notFound++;
        continue;
      }

      const storedSong: StoredSong = {
        artist: youtubeData.artist,
        title: youtubeData.title,
        year: song.year,
        genres: song.genres,
        popularityTier: song.popularityTier,
        youtubeId: youtubeData.youtubeId,
        duration: youtubeData.duration,
        viewCount: youtubeData.viewCount,
      };

      await saveTrackToCache(storedSong);

      console.log(
        `${progress} ✅ Mentve: ${storedSong.artist} - ${storedSong.title} (${storedSong.year}) [${storedSong.youtubeId}]`,
      );
      saved++;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Ismeretlen hiba";

      console.log(
        `${progress} ❌ Nem sikerült: ${song.artist} - ${song.title} -> ${message}`,
      );

      failed++;
    }

    if (index < songs.length - 1) {
      await wait(SCRAPER_REQUEST_DELAY_MS);
    }
  }

  console.log("");
  console.log("Kész.");
  console.log(`Mentve:            ${saved}`);
  console.log(`Már a DB-ben volt: ${alreadyCached}`);
  console.log(`Nem beágyazható:   ${notFound}`);
  console.log(`Hiba:              ${failed}`);
}

main()
  .catch((error) => {
    console.error("Az adatbázis-dúsítás megszakadt:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
