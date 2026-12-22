export const answerJudgeResponseSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    artistCorrect: {
      type: "boolean",
    },
    titleCorrect: {
      type: "boolean",
    },
    fullArtistMatch: {
      type: "boolean",
    },
    fullTitleMatch: {
      type: "boolean",
    },
    reason: {
      type: "string",
    },
  },
  required: [
    "artistCorrect",
    "titleCorrect",
    "fullArtistMatch",
    "fullTitleMatch",
    "reason",
  ],
};

/** Audio listening: only what the player said, judged afterwards as text. */
export const answerAudioListenResponseSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    heardText: {
      type: "string",
    },
  },
  required: ["heardText"],
};
