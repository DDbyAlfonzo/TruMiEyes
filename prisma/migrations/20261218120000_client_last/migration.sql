-- A gallery can be set up before it has a client, with details about the shoot. Additive only: no existing data changes.
ALTER TABLE "ClientProject" ALTER COLUMN "clientId" DROP NOT NULL;
ALTER TABLE "ClientProject" ADD COLUMN "shootDate" TIMESTAMP(3);
ALTER TABLE "ClientProject" ADD COLUMN "shootType" TEXT;
ALTER TABLE "ClientProject" ADD COLUMN "location" TEXT;
