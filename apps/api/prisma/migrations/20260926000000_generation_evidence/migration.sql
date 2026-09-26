-- CreateEnum
BEGIN;
CREATE TYPE "retrieval_status" AS ENUM ('COMPLETED', 'DEGRADED', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "retrieval_mode" AS ENUM ('HYBRID', 'LEXICAL_ONLY', 'NONE');

-- CreateEnum
CREATE TYPE "evidence_channel" AS ENUM ('LEXICAL', 'SEMANTIC');

-- AlterTable
ALTER TABLE "generation_attempts" ADD COLUMN     "context_assembly_version" VARCHAR(64),
ADD COLUMN     "context_prepared_at" TIMESTAMPTZ(3),
ADD COLUMN     "prepared_evidence_count" INTEGER,
ADD COLUMN     "retrieval_mode" "retrieval_mode",
ADD COLUMN     "retrieval_reason" VARCHAR(64),
ADD COLUMN     "retrieval_status" "retrieval_status";

-- CreateTable
CREATE TABLE "generation_evidence" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "generation_attempt_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "evidence_label" VARCHAR(3) NOT NULL,
    "memory_id" UUID,
    "memory_version_id" UUID,
    "message_id" UUID,
    "source_message_role" "message_role",
    "evidence_text" TEXT NOT NULL,
    "evidence_hash" CHAR(64) NOT NULL,
    "retrieval_channels" "evidence_channel"[],
    "lexical_score" DOUBLE PRECISION,
    "semantic_score" DOUBLE PRECISION,
    "fused_score" DOUBLE PRECISION,
    "fused_rank" INTEGER,
    "source_created_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "generation_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "generation_evidence_user_id_memory_id_idx" ON "generation_evidence"("user_id", "memory_id");

-- CreateIndex
CREATE INDEX "generation_evidence_user_id_memory_version_id_idx" ON "generation_evidence"("user_id", "memory_version_id");

-- CreateIndex
CREATE INDEX "generation_evidence_user_id_message_id_idx" ON "generation_evidence"("user_id", "message_id");

-- CreateIndex
CREATE UNIQUE INDEX "generation_evidence_generation_attempt_id_ordinal_key" ON "generation_evidence"("generation_attempt_id", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "generation_evidence_generation_attempt_id_evidence_label_key" ON "generation_evidence"("generation_attempt_id", "evidence_label");

-- CreateIndex
CREATE UNIQUE INDEX "generation_evidence_generation_attempt_id_memory_id_key" ON "generation_evidence"("generation_attempt_id", "memory_id");

-- CreateIndex
CREATE UNIQUE INDEX "generation_evidence_generation_attempt_id_message_id_key" ON "generation_evidence"("generation_attempt_id", "message_id");

-- CreateIndex
CREATE UNIQUE INDEX "generation_attempts_id_user_id_key" ON "generation_attempts"("id", "user_id");

-- AddForeignKey
ALTER TABLE "generation_evidence" ADD CONSTRAINT "generation_evidence_generation_attempt_id_user_id_fkey" FOREIGN KEY ("generation_attempt_id", "user_id") REFERENCES "generation_attempts"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "generation_evidence" ADD CONSTRAINT "generation_evidence_memory_id_user_id_fkey" FOREIGN KEY ("memory_id", "user_id") REFERENCES "memories"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "generation_evidence" ADD CONSTRAINT "generation_evidence_memory_version_id_memory_id_user_id_fkey" FOREIGN KEY ("memory_version_id", "memory_id", "user_id") REFERENCES "memory_versions"("id", "memory_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "generation_evidence" ADD CONSTRAINT "generation_evidence_message_id_user_id_source_message_role_fkey" FOREIGN KEY ("message_id", "user_id", "source_message_role") REFERENCES "messages"("id", "user_id", "role") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE generation_attempts ADD CONSTRAINT generation_context_shape CHECK (
  (context_assembly_version IS NULL AND context_prepared_at IS NULL AND prepared_evidence_count IS NULL
   AND retrieval_status IS NULL AND retrieval_mode IS NULL AND retrieval_reason IS NULL)
  OR (context_assembly_version IS NOT NULL AND context_assembly_version = 'personal-context-v1' AND context_prepared_at IS NOT NULL
   AND prepared_evidence_count IS NOT NULL AND prepared_evidence_count BETWEEN 0 AND 50 AND retrieval_status IS NOT NULL AND retrieval_mode IS NOT NULL
   AND ((retrieval_status = 'UNAVAILABLE' AND retrieval_mode = 'NONE' AND prepared_evidence_count = 0)
     OR (retrieval_status = 'DEGRADED' AND retrieval_mode = 'LEXICAL_ONLY')
     OR (retrieval_status = 'COMPLETED' AND retrieval_mode IN ('HYBRID','LEXICAL_ONLY')))
   AND (retrieval_reason IS NULL OR retrieval_reason IN (
     'RETRIEVAL_UNAVAILABLE','RETRIEVAL_QUERY_TOO_LARGE','RETRIEVAL_PREPARATION_TIMEOUT',
     'EMBEDDINGS_DISABLED','NO_ELIGIBLE_MEMORIES','NO_COMPATIBLE_EMBEDDINGS',
     'EMBEDDING_CONFIGURATION_INVALID','EMBEDDING_KEY_MISSING','SEMANTIC_UNAVAILABLE')))
);
ALTER TABLE generation_evidence ADD CONSTRAINT generation_evidence_source_shape CHECK (
  (memory_id IS NOT NULL AND memory_version_id IS NOT NULL AND message_id IS NULL AND source_message_role IS NULL)
  OR (memory_id IS NULL AND memory_version_id IS NULL AND message_id IS NOT NULL AND source_message_role IS NOT NULL AND source_message_role = 'USER')
), ADD CONSTRAINT generation_evidence_bounds CHECK (
  ordinal BETWEEN 1 AND 50 AND evidence_label = 'E' || ordinal::text
  AND octet_length(evidence_text) BETWEEN 1 AND 65536
  AND evidence_hash ~ '^[0-9a-f]{64}$'
  AND evidence_hash = encode(sha256(convert_to(evidence_text,'UTF8')),'hex')
  AND retrieval_channels IS NOT NULL AND cardinality(retrieval_channels) BETWEEN 1 AND 2
  AND array_position(retrieval_channels,NULL) IS NULL
  AND (cardinality(retrieval_channels)=1 OR retrieval_channels[1] <> retrieval_channels[2])
  AND (lexical_score IS NULL OR lexical_score BETWEEN 0 AND 1)
  AND (semantic_score IS NULL OR semantic_score BETWEEN -1 AND 1)
  AND (fused_score IS NULL OR fused_score BETWEEN 0 AND 2)
  AND (fused_rank IS NULL OR fused_rank BETWEEN 1 AND 50)
);

CREATE FUNCTION guard_generation_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total_bytes bigint; parent_status generation_status;
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'Generation evidence is immutable' USING ERRCODE='23514'; END IF;
  SELECT status INTO parent_status FROM generation_attempts WHERE id=NEW.generation_attempt_id AND user_id=NEW.user_id FOR UPDATE;
  IF parent_status IS DISTINCT FROM 'GENERATING' THEN RAISE EXCEPTION 'Evidence requires active attempt' USING ERRCODE='23514'; END IF;
  SELECT COALESCE(sum(octet_length(evidence_text)),0) INTO total_bytes FROM generation_evidence WHERE generation_attempt_id=NEW.generation_attempt_id;
  IF total_bytes + octet_length(NEW.evidence_text) > 1048576 THEN RAISE EXCEPTION 'Evidence storage ceiling' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER generation_evidence_guard BEFORE INSERT OR UPDATE ON generation_evidence FOR EACH ROW EXECUTE FUNCTION guard_generation_evidence();
COMMIT;
