export const answerJudgeResponseSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    artistQuote: {
      type: "string",
    },
    titleQuote: {
      type: "string",
    },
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
    "artistQuote",
    "titleQuote",
    "artistCorrect",
    "titleCorrect",
    "fullArtistMatch",
    "fullTitleMatch",
    "reason",
  ],
};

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
