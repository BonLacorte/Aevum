BEGIN;

-- Additive Phase 2 migration: existing Messages and their sequences are preserved.
-- CreateEnum
CREATE TYPE "generation_status" AS ENUM ('GENERATING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "generation_attempts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "user_message_id" UUID,
    "assistant_message_id" UUID,
    "status" "generation_status" NOT NULL DEFAULT 'GENERATING',
    "provider" VARCHAR(100) NOT NULL,
    "model" VARCHAR(200) NOT NULL,
    "prompt_version" VARCHAR(100) NOT NULL,
    "provider_response_id" VARCHAR(255),
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "total_tokens" INTEGER,
    "reasoning_tokens" INTEGER,
    "cached_input_tokens" INTEGER,
    "failure_code" VARCHAR(100),
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadline_at" TIMESTAMPTZ(3) NOT NULL,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "generation_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "generation_attempts_assistant_message_id_key" ON "generation_attempts"("assistant_message_id");

-- CreateIndex
CREATE INDEX "generation_attempts_user_id_started_at_idx" ON "generation_attempts"("user_id", "started_at");

-- CreateIndex
CREATE INDEX "generation_attempts_user_id_status_deadline_at_idx" ON "generation_attempts"("user_id", "status", "deadline_at");

-- CreateIndex
CREATE INDEX "generation_attempts_conversation_id_started_at_id_idx" ON "generation_attempts"("conversation_id", "started_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "generation_attempts_user_message_id_idx" ON "generation_attempts"("user_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "generation_attempts_assistant_message_id_user_id_conversati_key" ON "generation_attempts"("assistant_message_id", "user_id", "conversation_id");

-- CreateIndex
CREATE UNIQUE INDEX "messages_id_user_id_conversation_id_key" ON "messages"("id", "user_id", "conversation_id");

-- AddForeignKey
ALTER TABLE "generation_attempts" ADD CONSTRAINT "generation_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "generation_attempts" ADD CONSTRAINT "generation_attempts_conversation_id_user_id_fkey" FOREIGN KEY ("conversation_id", "user_id") REFERENCES "conversations"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "generation_attempts" ADD CONSTRAINT "generation_attempts_user_message_id_user_id_conversation_i_fkey" FOREIGN KEY ("user_message_id", "user_id", "conversation_id") REFERENCES "messages"("id", "user_id", "conversation_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "generation_attempts" ADD CONSTRAINT "generation_attempts_assistant_message_id_user_id_conversat_fkey" FOREIGN KEY ("assistant_message_id", "user_id", "conversation_id") REFERENCES "messages"("id", "user_id", "conversation_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Conditional uniqueness is reviewed SQL, not an in-process mutex.
CREATE UNIQUE INDEX "generation_one_active_per_conversation"
ON "generation_attempts" ("conversation_id") WHERE "status" = 'GENERATING';
CREATE UNIQUE INDEX "generation_one_completed_per_source"
ON "generation_attempts" ("user_message_id")
WHERE "status" = 'COMPLETED' AND "user_message_id" IS NOT NULL;

ALTER TABLE "generation_attempts" ADD CONSTRAINT "generation_lifecycle" CHECK (
  "deadline_at" > "started_at"
  AND (("status" = 'GENERATING' AND "completed_at" IS NULL)
    OR ("status" <> 'GENERATING' AND "completed_at" IS NOT NULL))
  AND ("assistant_message_id" IS NULL OR "status" = 'COMPLETED')
);
ALTER TABLE "generation_attempts" ADD CONSTRAINT "generation_nonnegative_usage" CHECK (
  ("input_tokens" IS NULL OR "input_tokens" >= 0)
  AND ("output_tokens" IS NULL OR "output_tokens" >= 0)
  AND ("total_tokens" IS NULL OR "total_tokens" >= 0)
  AND ("reasoning_tokens" IS NULL OR "reasoning_tokens" >= 0)
  AND ("cached_input_tokens" IS NULL OR "cached_input_tokens" >= 0)
);

COMMIT;
