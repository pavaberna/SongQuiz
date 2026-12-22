-- CreateTable
CREATE TABLE "ArtistCatalogSong" (
    "id" SERIAL NOT NULL,
    "artistKey" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "genres" TEXT[],
    "popularityTier" TEXT NOT NULL,
    "originCountry" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArtistCatalogSong_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ArtistCatalogSong_artistKey_title_key" ON "ArtistCatalogSong"("artistKey", "title");

-- CreateIndex
CREATE INDEX "ArtistCatalogSong_artistKey_idx" ON "ArtistCatalogSong"("artistKey");
