-- Photos clients send to the studio to print, edit, etc. Additive only: no existing data changes.
CREATE TYPE "ClientUploadKind" AS ENUM ('PRINT', 'EDIT', 'OTHER');
CREATE TYPE "ClientUploadStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'DONE');

CREATE TABLE "ClientUpload" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "imagePath" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "kind" "ClientUploadKind" NOT NULL DEFAULT 'PRINT',
    "note" TEXT,
    "status" "ClientUploadStatus" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientUpload_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ClientUpload_projectId_createdAt_idx" ON "ClientUpload"("projectId", "createdAt");
CREATE INDEX "ClientUpload_status_idx" ON "ClientUpload"("status");

ALTER TABLE "ClientUpload" ADD CONSTRAINT "ClientUpload_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ClientProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClientUpload" ADD CONSTRAINT "ClientUpload_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- New photos can be downloaded by the client unless the studio turns it off.
-- Existing photos keep the setting they already have.
ALTER TABLE "ProjectImage" ALTER COLUMN "downloadable" SET DEFAULT true;
