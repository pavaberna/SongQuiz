CREATE TABLE "BlockedVideo" (
    "youtubeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlockedVideo_pkey" PRIMARY KEY ("youtubeId")
);

INSERT INTO "BlockedVideo" ("youtubeId")
SELECT "youtubeId" FROM "Track" WHERE "unplayableAt" IS NOT NULL;

DELETE FROM "Track" WHERE "unplayableAt" IS NOT NULL;

ALTER TABLE "Track" DROP COLUMN "unplayableAt";
