/*
  手改说明（生成草稿在 Sample 非空时会失败，已重排并补回填）：
  1. 先建 Order / ContentSample，再给 Sample 加可空 orderId
  2. 为存量样品回填「遗产商单」（id = legacy-<sampleId>），再 SET NOT NULL（开发库无数据则为空操作）
  3. 旧状态中文值映射到新枚举（尽力而为映射）
  4. 最后删品牌/对接人列（数据已随回填迁到 Order）
  5. platform 是 schema 必填列表字段，DDL 补 NOT NULL（Prisma 7 对 required 标量列表不生成 NOT NULL，
     不补会导致 shadow DB 与 schema 漂移，下次 migrate 报 drift）
*/

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "brandName" TEXT NOT NULL,
    "contactName" TEXT,
    "contactWechat" TEXT,
    "platform" TEXT[] NOT NULL,
    "brief" TEXT,
    "amount" DECIMAL(10,2),
    "orderType" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "deliveryDeadline" TIMESTAMP(3),
    "isExclusive" BOOLEAN NOT NULL DEFAULT false,
    "exclusiveStart" TIMESTAMP(3),
    "exclusiveEnd" TIMESTAMP(3),
    "attachments" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "remark" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentSample" (
    "contentId" TEXT NOT NULL,
    "sampleId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentSample_pkey" PRIMARY KEY ("contentId","sampleId")
);

-- 1) Sample 加可空 orderId（先可空，回填后再加 NOT NULL）
ALTER TABLE "Sample" ADD COLUMN "orderId" TEXT;

-- 2) 存量样品回填：每个样品造一条「遗产商单」（EXCHANGE 置换 / OTHER 平台 / VERIFIED 验收终态）
INSERT INTO "Order" ("id", "userId", "brandName", "contactName", "platform", "orderType", "status", "createdAt", "updatedAt")
SELECT 'legacy-' || "id", "userId", "brandName", "contactName", ARRAY['OTHER'], 'EXCHANGE', 'VERIFIED', "createdAt", "updatedAt"
FROM "Sample";

UPDATE "Sample" SET "orderId" = 'legacy-' || "id";

-- 3) 必填约束（回填完成后才能加）
ALTER TABLE "Sample" ALTER COLUMN "orderId" SET NOT NULL;

-- 4) 旧状态中文值映射到新枚举（开发库无数据则为空操作）
UPDATE "Sample" SET "status" = CASE "status"
  WHEN '待收货' THEN 'PENDING'
  WHEN '待返稿' THEN 'RECEIVED'
  WHEN '已完成' THEN 'KEPT'
  WHEN '取消'   THEN 'RETURNED'
  ELSE "status"
END;

-- 5) 品牌/对接人已挪到商单表，样品列删除
ALTER TABLE "Sample" DROP COLUMN "brandName",
DROP COLUMN "contactName";

-- Transaction 加 orderId（商单详情页收支台账 Tab 的归因；删除商单时置空，流水保留）
ALTER TABLE "Transaction" ADD COLUMN "orderId" TEXT;

-- CreateIndex
CREATE INDEX "Order_userId_idx" ON "Order"("userId");

-- CreateIndex
CREATE INDEX "Order_userId_status_idx" ON "Order"("userId", "status");

-- CreateIndex
CREATE INDEX "ContentSample_sampleId_idx" ON "ContentSample"("sampleId");

-- CreateIndex
CREATE INDEX "Sample_userId_orderId_idx" ON "Sample"("userId", "orderId");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sample" ADD CONSTRAINT "Sample_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentSample" ADD CONSTRAINT "ContentSample_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "Content"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentSample" ADD CONSTRAINT "ContentSample_sampleId_fkey" FOREIGN KEY ("sampleId") REFERENCES "Sample"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentSample" ADD CONSTRAINT "ContentSample_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
