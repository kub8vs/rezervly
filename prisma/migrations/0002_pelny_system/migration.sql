-- DropIndex
DROP INDEX "Closure_businessId_date_key";

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "checkedInBy" TEXT,
ADD COLUMN     "groupId" TEXT,
ADD COLUMN     "invoiceBuyer" JSONB,
ADD COLUMN     "invoiceError" TEXT,
ADD COLUMN     "invoiceId" TEXT,
ADD COLUMN     "invoiceNumber" TEXT,
ADD COLUMN     "invoiceToken" TEXT,
ADD COLUMN     "priceAdjust" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "priceAdjustNote" TEXT,
ADD COLUMN     "remind2hAt" TIMESTAMP(3),
ADD COLUMN     "reviewAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "dailyEmails" TEXT,
ADD COLUMN     "demo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "groupRules" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "invoiceDomain" TEXT,
ADD COLUMN     "invoicePlace" TEXT,
ADD COLUMN     "invoiceToken" TEXT,
ADD COLUMN     "promos" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "reviewUrl" TEXT;

-- AlterTable
ALTER TABLE "Closure" ADD COLUMN     "close" TEXT,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "createdBy" TEXT,
ADD COLUMN     "dateTo" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'CLOSED',
ADD COLUMN     "message" TEXT,
ADD COLUMN     "open" TEXT,
ADD COLUMN     "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- AlterTable
ALTER TABLE "DiscountCode" ADD COLUMN     "stacks" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Resource" ADD COLUMN     "description" TEXT,
ADD COLUMN     "serviceBy" TEXT,
ADD COLUMN     "serviceNote" TEXT,
ADD COLUMN     "serviceUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Voucher" ADD COLUMN     "invoiceBuyer" JSONB,
ADD COLUMN     "invoiceError" TEXT,
ADD COLUMN     "invoiceNumber" TEXT,
ADD COLUMN     "invoiceToken" TEXT,
ADD COLUMN     "printedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ResourcePrice" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "price" INTEGER NOT NULL,

    CONSTRAINT "ResourcePrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sale" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "amount" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settlement" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "from" TIMESTAMP(3) NOT NULL,
    "to" TIMESTAMP(3) NOT NULL,
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "totals" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "bookingId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResourcePrice_businessId_idx" ON "ResourcePrice"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "ResourcePrice_resourceId_serviceId_key" ON "ResourcePrice"("resourceId", "serviceId");

-- CreateIndex
CREATE INDEX "Sale_businessId_createdAt_idx" ON "Sale"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "Settlement_businessId_to_idx" ON "Settlement"("businessId", "to");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_businessId_number_key" ON "Settlement"("businessId", "number");

-- CreateIndex
CREATE INDEX "NotificationLog_businessId_createdAt_idx" ON "NotificationLog"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "Booking_groupId_idx" ON "Booking"("groupId");

-- CreateIndex
CREATE INDEX "Closure_businessId_date_idx" ON "Closure"("businessId", "date");

-- AddForeignKey
ALTER TABLE "ResourcePrice" ADD CONSTRAINT "ResourcePrice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourcePrice" ADD CONSTRAINT "ResourcePrice_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourcePrice" ADD CONSTRAINT "ResourcePrice_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationLog" ADD CONSTRAINT "NotificationLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

