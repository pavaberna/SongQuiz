export function buildAnswerAudioListenPrompt(): string {
  return `
The attached audio clip is a player's spoken answer in a music quiz: usually an artist name and a song title, in Hungarian or English, often with a Hungarian accent. The name may be inside an everyday Hungarian sentence, for example with the words "szerintem", "valami", "talán" or "szám".

Write down exactly what the player says.

RULES:
1. Write only words that are actually audible. Do not guess, complete or correct anything, and do not add an artist or a song you think the player meant.
2. Write foreign names and titles as they are normally spelled when you clearly recognise them (for example a Hungarian-accented "Kvín" is "Queen"), otherwise as they sound.
3. If the clip is silent, noise, music only or unintelligible, return an empty string.
4. Keep everything the player says, including "passz", "nem tudom", questions or remarks to other players.

Return ONLY a JSON object: { "heardText": string }
`;
}
