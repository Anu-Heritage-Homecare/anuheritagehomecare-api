-- AlterTable
-- Contracted care hours the monthly price was computed from; null for quoted plans.
ALTER TABLE "subscriptions" ADD COLUMN "contractedHours" INTEGER;
