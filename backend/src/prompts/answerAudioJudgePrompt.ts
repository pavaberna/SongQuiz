// Blind listening: the model is given neither the correct answer nor the
// transcript. With the correct answer in the prompt it "heard" it in unrelated
// speech (2026-12-22: "Ismered-e valaki?" judged as "Republic, Szállj el
// kismadár"); with the transcript it repeated the transcript's mistakes.
// What it writes down is judged by the text judge like a transcript.

export function buildAnswerAudioListenPrompt(): string {
  return `
The attached audio clip is a player's spoken answer in a music quiz: usually an artist name and a song title, in Hungarian or English, often with a Hungarian accent.

Write down exactly what the player says.

RULES:
1. Write only words that are actually audible. Do not guess, complete or correct anything, and do not add an artist or a song you think the player meant.
2. Write foreign names and titles as they are normally spelled when you clearly recognise them (for example a Hungarian-accented "Kvín" is "Queen"), otherwise as they sound.
3. If the clip is silent, noise, music only or unintelligible, return an empty string.
4. Keep everything the player says, including "passz", "nem tudom", questions or remarks to other players.

Return ONLY a JSON object: { "heardText": string }
`;
}
