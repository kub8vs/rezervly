-- 0006: sesje demo per odwiedzający, asystent (uprawnienie), tryby premiery i Founding Partners, rozbudowane zgłoszenia,
-- zadania po starcie, pomiary bez danych osobowych. Zgodna wstecz: nowe kolumny z NULL/DEFAULT i nowe tabele.
ALTER TABLE "Business" ADD COLUMN "demoExpiresAt" TIMESTAMP(3), ADD COLUMN "demoLastCode" TEXT,
  ADD COLUMN "assistantOn" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "assistantFaq" JSONB;
CREATE INDEX "Business_demoExpiresAt_idx" ON "Business"("demoExpiresAt");
ALTER TABLE "Offer" ADD COLUMN "program" TEXT;

ALTER TABLE "Lead" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'FOUNDING', ADD COLUMN "company" TEXT, ADD COLUMN "phone" TEXT,
  ADD COLUMN "industry" TEXT, ADD COLUMN "intake" TEXT, ADD COLUMN "scale" TEXT, ADD COLUMN "problem" TEXT, ADD COLUMN "desiredDate" TEXT,
  ADD COLUMN "interviews" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "waitlistConsent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "source" TEXT, ADD COLUMN "status" TEXT NOT NULL DEFAULT 'NEW', ADD COLUMN "owner" TEXT, ADD COLUMN "notes" TEXT,
  ADD COLUMN "nextActionAt" TIMESTAMP(3), ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Lead_status_nextActionAt_idx" ON "Lead"("status", "nextActionAt");

CREATE TABLE "LeadEvent" ("id" TEXT NOT NULL, "leadId" TEXT NOT NULL, "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actor" TEXT NOT NULL, "action" TEXT NOT NULL, "details" TEXT, CONSTRAINT "LeadEvent_pkey" PRIMARY KEY ("id"));
CREATE INDEX "LeadEvent_leadId_at_idx" ON "LeadEvent"("leadId", "at");

CREATE TABLE "LaunchConfig" ("id" TEXT NOT NULL DEFAULT 'main', "mode" TEXT NOT NULL DEFAULT 'FOUNDING_PARTNERS',
  "seatsTotal" INTEGER NOT NULL DEFAULT 5, "holdHours" INTEGER NOT NULL DEFAULT 72, "terms" JSONB, "formOpen" BOOLEAN NOT NULL DEFAULT true,
  "updatedBy" TEXT, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "LaunchConfig_pkey" PRIMARY KEY ("id"));
-- warunki programu zapisane jako NIEzatwierdzone: strona ich nie pokaże, dopóki operator nie zatwierdzi
INSERT INTO "LaunchConfig" ("id", "terms") VALUES ('main', '{"approved": false, "items": ["10% rabatu na wdrożenie", "Gwarancja uzgodnionej ceny abonamentu przez 12 miesięcy", "90 dni priorytetowej obsługi", "Bezpośredni kontakt z twórcą", "Wpływ na kolejność prac nad funkcjami", "Dobrowolny wcześniejszy dostęp do nowych funkcji"]}');

CREATE TABLE "LaunchChange" ("id" TEXT NOT NULL, "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "actor" TEXT NOT NULL,
  "field" TEXT NOT NULL, "before" TEXT, "after" TEXT, CONSTRAINT "LaunchChange_pkey" PRIMARY KEY ("id"));

CREATE TABLE "PartnerSeat" ("id" TEXT NOT NULL, "orderId" TEXT NOT NULL, "status" TEXT NOT NULL, "heldUntil" TIMESTAMP(3),
  "takenAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "PartnerSeat_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PartnerSeat_orderId_key" ON "PartnerSeat"("orderId");
CREATE INDEX "PartnerSeat_status_idx" ON "PartnerSeat"("status");

CREATE TABLE "OnboardingTask" ("id" TEXT NOT NULL, "orderId" TEXT NOT NULL, "day" INTEGER NOT NULL, "title" TEXT NOT NULL,
  "dueAt" TIMESTAMP(3) NOT NULL, "doneAt" TIMESTAMP(3), "doneBy" TEXT, CONSTRAINT "OnboardingTask_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "OnboardingTask_orderId_day_key" ON "OnboardingTask"("orderId", "day");
CREATE INDEX "OnboardingTask_dueAt_doneAt_idx" ON "OnboardingTask"("dueAt", "doneAt");

CREATE TABLE "MetricDaily" ("day" TEXT NOT NULL, "event" TEXT NOT NULL, "count" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "MetricDaily_pkey" PRIMARY KEY ("day", "event"));
