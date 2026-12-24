-- AlterTable
-- 样品表补字段：寄回链路（needReturn/returnTime/returnTrackingNo）+ 收货快递单号（trackingNo）+ 软删除（deletedAt）
-- 注意：needReturn 为 required Boolean，Prisma 7 生成 DDL 时可能漏 NOT NULL（required 标量列表的已知坑），
-- 这里手写完整 NOT NULL DEFAULT true，防止 shadow DB 与 schema 漂移
ALTER TABLE "Sample" ADD COLUMN     "needReturn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "trackingNo" TEXT,
ADD COLUMN     "returnTime" TIMESTAMP(3),
ADD COLUMN     "returnTrackingNo" TEXT,
ADD COLUMN     "deletedAt" TIMESTAMP(3);
