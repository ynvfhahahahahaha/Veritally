-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "bloggerName" TEXT,
ADD COLUMN     "contentForm" TEXT,
ADD COLUMN     "orderNo" TEXT,
ADD COLUMN     "priceType" TEXT,
ADD COLUMN     "settlementStatus" TEXT NOT NULL DEFAULT 'UNSETTLED',
ADD COLUMN     "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
