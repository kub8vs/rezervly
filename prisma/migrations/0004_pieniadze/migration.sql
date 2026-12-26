-- 0004: idempotencja rezerwacji, sprawy pieniężne, księga wpłat, kolejka zadań, zapytania ze strony.
-- Zgodna wstecz: tylko nowe tabele i jedna nowa kolumna z NULL. Cofnięcie: patrz docs/wydanie.md.
ALTER TABLE "Booking" ADD COLUMN "idemKey" TEXT;
CREATE UNIQUE INDEX "Booking_businessId_idemKey_key" ON "Booking"("businessId", "idemKey");

CREATE TABLE "MoneyCase" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "bookingId" TEXT, "voucherId" TEXT,
  "kind" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'OPEN', "amount" INTEGER NOT NULL, "reason" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedBy" TEXT, "resolvedAt" TIMESTAMP(3), "resolution" TEXT,
  CONSTRAINT "MoneyCase_pkey" PRIMARY KEY ("id"));
CREATE INDEX "MoneyCase_businessId_status_idx" ON "MoneyCase"("businessId", "status");
CREATE INDEX "MoneyCase_bookingId_idx" ON "MoneyCase"("bookingId");

CREATE TABLE "PaymentEvent" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "provider" TEXT NOT NULL, "ref" TEXT NOT NULL, "kind" TEXT NOT NULL,
  "amount" INTEGER NOT NULL, "currency" TEXT NOT NULL DEFAULT 'PLN', "bookingId" TEXT, "voucherId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PaymentEvent_provider_ref_kind_key" ON "PaymentEvent"("provider", "ref", "kind");
CREATE INDEX "PaymentEvent_businessId_createdAt_idx" ON "PaymentEvent"("businessId", "createdAt");

CREATE TABLE "Job" (
  "id" TEXT NOT NULL, "kind" TEXT NOT NULL, "payload" JSONB NOT NULL,
  "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "attempts" INTEGER NOT NULL DEFAULT 0, "lastError" TEXT,
  "doneAt" TIMESTAMP(3), "failedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Job_pkey" PRIMARY KEY ("id"));
CREATE INDEX "Job_doneAt_failedAt_runAt_idx" ON "Job"("doneAt", "failedAt", "runAt");

CREATE TABLE "Lead" (
  "id" TEXT NOT NULL, "idemKey" TEXT NOT NULL, "name" TEXT NOT NULL, "email" TEXT NOT NULL, "website" TEXT,
  "noWebsite" BOOLEAN NOT NULL DEFAULT false, "note" TEXT, "plan" TEXT, "billing" TEXT, "setup" TEXT, "utm" JSONB, "ip" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Lead_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "Lead_idemKey_key" ON "Lead"("idemKey");
CREATE INDEX "Lead_email_createdAt_idx" ON "Lead"("email", "createdAt");
