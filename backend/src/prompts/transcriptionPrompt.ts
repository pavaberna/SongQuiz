import type { GameLanguage } from "../types/language";
import type { TranscriptionContext } from "../types/speech";

const transcriptionPrompts: Record<
  GameLanguage,
  Record<TranscriptionContext, string>
> = {
  en: {
    decade:
      "Song Quiz setup. The speaker names a music decade or year, such as ten, twenty, 2000, 2010, 2020, eighties, nineties, or two thousands. They may also request an unrestricted period with words such as all, any, anything, all time, mixed, or random. Preserve the requested number or unrestricted-period phrase exactly as spoken.",
    genre:
      "Song Quiz setup. The speaker names one or more music genres, such as pop, rock, hip-hop, rap, electronic, jazz, metal, or classical. They may also request any genre with words such as all, any, anything, mixed, or random. Preserve every spoken genre or unrestricted-genre phrase and separate multiple genres with commas.",
    player_count:
      "Song Quiz player count. Possible answers include: alone, one, two, three, four, five, six, seven, eight, nine, ten, up to twenty.",
    song_answer:
      "Song Quiz answer. The speaker may say a music artist and song title in Hungarian or English. Preserve foreign names and English song titles in their original language. Do not rewrite them as similar-sounding words from another language.",
    artist:
      "Song Quiz artist. The speaker names one music artist, band, rapper or DJ, Hungarian or international. Write foreign names in their original spelling.",
    confirmation:
      "Song Quiz confirmation. The speaker answers yes or no, usually with a single short word such as yes, sure, okay, go, no or another one.",
    replay_decision:
      "Song Quiz replay decision. The speaker answers whether they want another game. The answer is usually a single short word. Expected words include yes, yeah, sure, okay, no, nope, and enough.",
  },
  hu: {
    decade:
      "Song Quiz zenei időszak. Lehetséges válaszok: nyolcvanas, kilencvenes, kétezres, kétezer, kétezer tíz, kétezer húsz, kétezer huszonöt, tízes vagy húszas. A beszélő korlátozás nélküli időszakot is kérhet olyan kifejezésekkel, mint minden, bármi, mindegy, összes, minden idők, vegyes vagy akármi. A kétezer és a kétezer húsz két különböző válasz; a húsz szót ne hagyd el.",
    genre:
      "Song Quiz beállítás. A beszélő egy vagy több zenei műfajt mond, például pop, rock, hiphop, rap, elektronikus zene, jazz, metal vagy klasszikus zene. Azt is mondhatja, hogy minden, bármi, mindegy, összes, vegyes vagy akármi. Minden elhangzó műfajt vagy korlátozás nélküli választ őrizz meg, és több műfajt vesszővel válassz el.",
    player_count:
      "Song Quiz játékosszám. Lehetséges válaszok: egyedül, egy, ketten, kettő, hárman, három, négyen, négy, öten, öt, és így tovább húszig.",
    song_answer:
      "Song Quiz megfejtés. A beszélő magyarul beszél, de a magyar mondatban gyakran külföldi előadó vagy angol dalcím hangzik el, magyaros kiejtéssel. A köznapi szavakat magyarul írd le, például: szerintem, valami, talán, szám, fogalmam sincs, nem tudom, passz. Az előadók nevét és a dalcímeket az eredeti nyelvükön, a szokásos írásmódjukkal írd le, ne hasonló hangzású magyar szavakkal.",
    artist:
      "Song Quiz előadó. A beszélő egy zenei előadó, zenekar, rapper vagy DJ nevét mondja, magyart vagy külföldit. Az idegen neveket az eredeti írásmódjukkal írd le.",
    confirmation:
      "Song Quiz megerősítés. A beszélő igennel vagy nemmel válaszol, általában egy rövid szóval, például igen, persze, jó, mehet, indulhat, nem vagy másikat.",
    replay_decision:
      "Song Quiz újrajátszási döntés. A beszélő arra válaszol, hogy szeretne-e új játékot. A válasz általában egyetlen rövid szó. Várható szavak: igen, persze, naná, aha, jó, mehet, nem, ne és elég.",
  },
};

export function getTranscriptionPrompt(
  language: GameLanguage,
  context: TranscriptionContext,
): string {
  return transcriptionPrompts[language][context];
}
