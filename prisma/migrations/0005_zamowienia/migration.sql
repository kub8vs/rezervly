-- 0005: moduł zamówień i wdrożeń B2B (tryb testowy). Tylko nowe tabele, zgodne wstecz.
CREATE TABLE "Offer" (
  "id" TEXT NOT NULL, "token" TEXT NOT NULL, "company" TEXT NOT NULL, "contact" TEXT NOT NULL, "email" TEXT NOT NULL,
  "phone" TEXT, "website" TEXT, "industry" TEXT NOT NULL DEFAULT 'inne', "versions" JSONB NOT NULL, "note" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL, "status" TEXT NOT NULL DEFAULT 'SENT', "acceptedKey" TEXT, "acceptedBy" TEXT,
  "acceptedAt" TIMESTAMP(3), "leadId" TEXT, "createdBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Offer_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "Offer_token_key" ON "Offer"("token");

CREATE TABLE "Order" (
  "id" TEXT NOT NULL, "offerId" TEXT NOT NULL, "version" TEXT NOT NULL, "setup" INTEGER NOT NULL, "monthly" INTEGER NOT NULL,
  "payStatus" TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT', "payRef" TEXT, "paidAt" TIMESTAMP(3), "businessId" TEXT,
  "stage" TEXT NOT NULL DEFAULT 'NEW', "checklist" JSONB NOT NULL DEFAULT '{}', "owner" TEXT, "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Order_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Order_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE);
CREATE UNIQUE INDEX "Order_offerId_key" ON "Order"("offerId");
CREATE UNIQUE INDEX "Order_payRef_key" ON "Order"("payRef");
CREATE UNIQUE INDEX "Order_businessId_key" ON "Order"("businessId");
CREATE INDEX "Order_payStatus_stage_idx" ON "Order"("payStatus", "stage");
