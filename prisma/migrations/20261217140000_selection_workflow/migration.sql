-- Selection dates and reminders, gallery sections, client activity. Additive only: no existing data changes.
ALTER TABLE "ClientProject" ADD COLUMN "photoMinimum" INTEGER;
ALTER TABLE "ClientProject" ADD COLUMN "dueAt" TIMESTAMP(3);
ALTER TABLE "ClientProject" ADD COLUMN "remindClient" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ProjectImage" ADD COLUMN "sectionId" TEXT;

ALTER TYPE "NotificationType" ADD VALUE 'REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'OVERDUE';
CREATE TYPE "ReminderKind" AS ENUM ('SOON', 'LAST_DAY', 'OVERDUE');
CREATE TYPE "ActivityType" AS ENUM ('OPENED', 'DOWNLOADED', 'DOWNLOADED_ALL', 'SHARED', 'REMINDED');

CREATE TABLE "GallerySection" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GallerySection_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "GallerySection_projectId_position_idx" ON "GallerySection"("projectId", "position");

CREATE TABLE "GalleryReminder" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GalleryReminder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GalleryReminder_projectId_kind_dueAt_key" ON "GalleryReminder"("projectId", "kind", "dueAt");

CREATE TABLE "GalleryActivity" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "type" "ActivityType" NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GalleryActivity_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "GalleryActivity_projectId_createdAt_idx" ON "GalleryActivity"("projectId", "createdAt");

ALTER TABLE "GallerySection" ADD CONSTRAINT "GallerySection_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ClientProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GalleryReminder" ADD CONSTRAINT "GalleryReminder_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ClientProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GalleryActivity" ADD CONSTRAINT "GalleryActivity_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ClientProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectImage" ADD CONSTRAINT "ProjectImage_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "GallerySection"("id") ON DELETE SET NULL ON UPDATE CASCADE;
