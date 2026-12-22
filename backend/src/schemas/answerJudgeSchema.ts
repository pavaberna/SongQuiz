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

/**
 * Audio judge: the model first writes down the artist and title it heard,
 * then decides. Deciding first let it accept a different artist it knew
 * was linked to the song ("Boney M." for Eruption's "One Way Ticket").
 */
export const answerAudioJudgeResponseSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    heardArtist: {
      type: "string",
    },
    heardTitle: {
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
  propertyOrdering: [
    "heardArtist",
    "heardTitle",
    "artistCorrect",
    "titleCorrect",
    "fullArtistMatch",
    "fullTitleMatch",
    "reason",
  ],
  required: [
    "heardArtist",
    "heardTitle",
    "artistCorrect",
    "titleCorrect",
    "fullArtistMatch",
    "fullTitleMatch",
    "reason",
  ],
};
