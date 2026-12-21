-- 商单字段精简（用户拍板）：
-- 1. 对接人两字段合并：contactName + contactWechat → contact（名字+微信拼接）
-- 2. 删除接单博主 bloggerName（个人台账冗余字段）
-- 3. 删除附件 attachments（MVP 无上传功能，字段建早了从未使用）
-- 注意：本迁移与 schema 完全一致（加 contact 删三列），
-- 回填 UPDATE 手动插入在中间，保证先拼好数据再删旧列。
ALTER TABLE "Order" ADD COLUMN "contact" TEXT;

-- 回填：有微信就拼「名字（微信：xxx）」，否则只留名字
UPDATE "Order"
SET "contact" = CASE
  WHEN "contactWechat" IS NOT NULL AND "contactWechat" <> '' THEN
    CONCAT("contactName", '（微信：', "contactWechat", '）')
  ELSE "contactName"
END
WHERE "contactName" IS NOT NULL AND "contactName" <> '';

ALTER TABLE "Order" DROP COLUMN "bloggerName";
ALTER TABLE "Order" DROP COLUMN "contactName";
ALTER TABLE "Order" DROP COLUMN "contactWechat";
ALTER TABLE "Order" DROP COLUMN "attachments";
