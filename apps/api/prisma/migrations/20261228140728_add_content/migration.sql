/*
  Warnings:

  - You are about to drop the column `contentType` on the `Content` table. All the data in the column will be lost.
  - You are about to drop the column `platform` on the `Content` table. All the data in the column will be lost.
  - You are about to drop the column `publishTime` on the `Content` table. All the data in the column will be lost.
  - You are about to drop the column `status` on the `Content` table. All the data in the column will be lost.
  - You are about to drop the column `title` on the `Content` table. All the data in the column will be lost.
  - You are about to drop the column `url` on the `Content` table. All the data in the column will be lost.
  - Added the required column `brandName` to the `Content` table without a default value. This is not possible if the table is not empty.
  - Added the required column `platforms` to the `Content` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Content" DROP COLUMN "contentType",
DROP COLUMN "platform",
DROP COLUMN "publishTime",
DROP COLUMN "status",
DROP COLUMN "title",
DROP COLUMN "url",
ADD COLUMN     "brandName" TEXT NOT NULL,
ADD COLUMN     "collectCount" INTEGER,
ADD COLUMN     "commentCount" INTEGER,
ADD COLUMN     "contentForm" TEXT,
ADD COLUMN     "contentUrl" TEXT,
ADD COLUMN     "followCount" INTEGER,
ADD COLUMN     "isReported" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "likeCount" INTEGER,
ADD COLUMN     "platforms" TEXT NOT NULL,
ADD COLUMN     "publishDate" TIMESTAMP(3),
ADD COLUMN     "publishStatus" TEXT,
ADD COLUMN     "shareCount" INTEGER,
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "viewCount" INTEGER;
