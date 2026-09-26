-- CreateEnum
BEGIN;
CREATE TYPE "goal_status" AS ENUM ('ACTIVE', 'COMPLETED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "project_status" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "idempotency_records" ADD COLUMN     "goal_id" UUID,
ADD COLUMN     "project_id" UUID;

-- CreateTable
CREATE TABLE "goals" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "goal_status" NOT NULL DEFAULT 'ACTIVE',
    "target_date" DATE,
    "status_changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "goal_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "project_status" NOT NULL DEFAULT 'ACTIVE',
    "status_changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memory_goal_relations" (
    "user_id" UUID NOT NULL,
    "memory_id" UUID NOT NULL,
    "goal_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memory_goal_relations_pkey" PRIMARY KEY ("user_id","memory_id","goal_id")
);

-- CreateTable
CREATE TABLE "memory_project_relations" (
    "user_id" UUID NOT NULL,
    "memory_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memory_project_relations_pkey" PRIMARY KEY ("user_id","memory_id","project_id")
);

-- CreateIndex
CREATE INDEX "goals_status_order_idx" ON "goals"("user_id", "status", "target_date", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "goals_order_idx" ON "goals"("user_id", "target_date", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "goals_id_user_id_key" ON "goals"("id", "user_id");

-- CreateIndex
CREATE INDEX "projects_order_idx" ON "projects"("user_id", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "projects_status_order_idx" ON "projects"("user_id", "status", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "projects_goal_order_idx" ON "projects"("user_id", "goal_id", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "projects_goal_status_order_idx" ON "projects"("user_id", "goal_id", "status", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "projects_id_user_id_key" ON "projects"("id", "user_id");

-- CreateIndex
CREATE INDEX "memory_goal_relations_order_idx" ON "memory_goal_relations"("user_id", "goal_id", "created_at" DESC, "memory_id" DESC);

-- CreateIndex
CREATE INDEX "memory_project_relations_order_idx" ON "memory_project_relations"("user_id", "project_id", "created_at" DESC, "memory_id" DESC);

-- CreateIndex
CREATE INDEX "idempotency_records_user_id_goal_id_idx" ON "idempotency_records"("user_id", "goal_id");

-- CreateIndex
CREATE INDEX "idempotency_records_user_id_project_id_idx" ON "idempotency_records"("user_id", "project_id");

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_goal_id_user_id_fkey" FOREIGN KEY ("goal_id", "user_id") REFERENCES "goals"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_goal_relations" ADD CONSTRAINT "memory_goal_relations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_goal_relations" ADD CONSTRAINT "memory_goal_relations_memory_id_user_id_fkey" FOREIGN KEY ("memory_id", "user_id") REFERENCES "memories"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_goal_relations" ADD CONSTRAINT "memory_goal_relations_goal_id_user_id_fkey" FOREIGN KEY ("goal_id", "user_id") REFERENCES "goals"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_project_relations" ADD CONSTRAINT "memory_project_relations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_project_relations" ADD CONSTRAINT "memory_project_relations_memory_id_user_id_fkey" FOREIGN KEY ("memory_id", "user_id") REFERENCES "memories"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_project_relations" ADD CONSTRAINT "memory_project_relations_project_id_user_id_fkey" FOREIGN KEY ("project_id", "user_id") REFERENCES "projects"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_goal_id_user_id_fkey" FOREIGN KEY ("goal_id", "user_id") REFERENCES "goals"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_project_id_user_id_fkey" FOREIGN KEY ("project_id", "user_id") REFERENCES "projects"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Explicit application limits and privacy receipt integrity.
ALTER TABLE goals ADD CONSTRAINT goals_values CHECK (
  version > 0 AND char_length(title) BETWEEN 1 AND 200
  AND char_length(btrim(title, E' \t\n\r\f\v' || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) > 0
  AND char_length(description) <= 20000);
ALTER TABLE projects ADD CONSTRAINT projects_values CHECK (
  version > 0 AND char_length(title) BETWEEN 1 AND 200
  AND char_length(btrim(title, E' \t\n\r\f\v' || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) > 0
  AND char_length(description) <= 20000);
ALTER TABLE idempotency_records ADD CONSTRAINT goal_project_retired_receipt_scrubbed
  CHECK (state <> 'RETIRED' OR (goal_id IS NULL AND project_id IS NULL));
COMMIT;
