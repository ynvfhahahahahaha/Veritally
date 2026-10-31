import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Prisma 7 CLI 配置：Migrate 使用的数据库连接
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
