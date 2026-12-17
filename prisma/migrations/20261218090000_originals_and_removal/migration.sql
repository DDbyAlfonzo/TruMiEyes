-- Full-size originals, and removing a gallery's photos once the client has them. Additive only: no existing data changes.
ALTER TYPE "NotificationType" ADD VALUE 'REMOVING';
ALTER TYPE "NotificationType" ADD VALUE 'SAVED_ALL';
ALTER TYPE "NotificationType" ADD VALUE 'PHOTOS_REMOVED';
ALTER TYPE "ReminderKind" ADD VALUE 'REMOVAL';
ALTER TYPE "ActivityType" ADD VALUE 'SAVED_ALL';
ALTER TYPE "ActivityType" ADD VALUE 'PHOTOS_REMOVED';

ALTER TABLE "ProjectImage" ADD COLUMN "originalKey" TEXT;
ALTER TABLE "ProjectImage" ADD COLUMN "originalBytes" INTEGER;
ALTER TABLE "ProjectImage" ADD COLUMN "savedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "ProjectImage_originalKey_key" ON "ProjectImage"("originalKey");

ALTER TABLE "ClientProject" ADD COLUMN "removeAt" TIMESTAMP(3);
ALTER TABLE "ClientProject" ADD COLUMN "keepPhotos" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ClientProject" ADD COLUMN "photosRemovedAt" TIMESTAMP(3);
