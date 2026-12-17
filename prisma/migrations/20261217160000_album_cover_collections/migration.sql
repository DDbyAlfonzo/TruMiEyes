-- Closing dates, covers, client collections, album proofing. Additive only: no existing data changes.
ALTER TYPE "NotificationType" ADD VALUE 'CLOSING';
ALTER TYPE "NotificationType" ADD VALUE 'ALBUM_SENT';
ALTER TYPE "NotificationType" ADD VALUE 'ALBUM_CHANGES';
ALTER TYPE "NotificationType" ADD VALUE 'ALBUM_APPROVED';
ALTER TYPE "ReminderKind" ADD VALUE 'CLOSING';
ALTER TYPE "ActivityType" ADD VALUE 'SHARED_COLLECTION';
ALTER TYPE "ActivityType" ADD VALUE 'ALBUM_CHANGES';
ALTER TYPE "ActivityType" ADD VALUE 'ALBUM_APPROVED';
CREATE TYPE "CoverStyle" AS ENUM ('FULL', 'CENTRED', 'SPLIT');
CREATE TYPE "AlbumStatus" AS ENUM ('DRAFT', 'SENT', 'CHANGES', 'APPROVED');

ALTER TABLE "ClientProject" ADD COLUMN "closesAt" TIMESTAMP(3);
ALTER TABLE "ClientProject" ADD COLUMN "coverImageId" TEXT;
ALTER TABLE "ClientProject" ADD COLUMN "coverFocusX" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "ClientProject" ADD COLUMN "coverFocusY" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "ClientProject" ADD COLUMN "coverStyle" "CoverStyle" NOT NULL DEFAULT 'FULL';

CREATE TABLE "PhotoCollection" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "shareSlug" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhotoCollection_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PhotoCollection_shareSlug_key" ON "PhotoCollection"("shareSlug");
CREATE INDEX "PhotoCollection_projectId_createdAt_idx" ON "PhotoCollection"("projectId", "createdAt");

CREATE TABLE "CollectionPhoto" (
    "collectionId" TEXT NOT NULL,
    "photoId" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionPhoto_pkey" PRIMARY KEY ("collectionId", "photoId")
);

CREATE TABLE "Album" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" "AlbumStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Album_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Album_projectId_key" ON "Album"("projectId");

CREATE TABLE "AlbumPage" (
    "id" TEXT NOT NULL,
    "albumId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "imagePath" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlbumPage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AlbumPage_albumId_position_idx" ON "AlbumPage"("albumId", "position");

CREATE TABLE "AlbumComment" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlbumComment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AlbumComment_pageId_idx" ON "AlbumComment"("pageId");

ALTER TABLE "ClientProject" ADD CONSTRAINT "ClientProject_coverImageId_fkey" FOREIGN KEY ("coverImageId") REFERENCES "ProjectImage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PhotoCollection" ADD CONSTRAINT "PhotoCollection_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ClientProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PhotoCollection" ADD CONSTRAINT "PhotoCollection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CollectionPhoto" ADD CONSTRAINT "CollectionPhoto_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "PhotoCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CollectionPhoto" ADD CONSTRAINT "CollectionPhoto_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "ProjectImage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Album" ADD CONSTRAINT "Album_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ClientProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlbumPage" ADD CONSTRAINT "AlbumPage_albumId_fkey" FOREIGN KEY ("albumId") REFERENCES "Album"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlbumComment" ADD CONSTRAINT "AlbumComment_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "AlbumPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlbumComment" ADD CONSTRAINT "AlbumComment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
