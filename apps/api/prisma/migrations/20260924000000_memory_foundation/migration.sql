BEGIN;

-- CreateEnum
CREATE TYPE "memory_status" AS ENUM ('ACTIVE', 'ARCHIVED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "memory_type" AS ENUM ('FACT', 'PREFERENCE', 'LEARNING', 'DECISION', 'EXPERIENCE', 'INTENTION');

-- CreateEnum
CREATE TYPE "memory_author_kind" AS ENUM ('AI_EXTRACTION', 'USER_CORRECTION', 'USER_CREATED');

-- CreateEnum
CREATE TYPE "provenance_origin" AS ENUM ('USER_MESSAGE', 'USER_CREATED', 'USER_CORRECTION');

-- CreateEnum
CREATE TYPE "job_type" AS ENUM ('EXTRACT_MEMORIES');

-- CreateEnum
CREATE TYPE "job_status" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "memory_revision" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "idempotency_records" ADD COLUMN     "memory_id" UUID,
ADD COLUMN     "memory_version_id" UUID;

-- CreateTable
CREATE TABLE "memories" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "memory_status" NOT NULL DEFAULT 'ACTIVE',
    "active_version_id" UUID,
    "user_importance" INTEGER,
    "superseded_by_memory_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "memories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memory_versions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "memory_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "type" "memory_type" NOT NULL,
    "content" TEXT NOT NULL,
    "normalized_content" TEXT NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "ai_importance" INTEGER NOT NULL,
    "confidence" DECIMAL(4,3) NOT NULL,
    "valid_from" DATE,
    "valid_until" DATE,
    "author_kind" "memory_author_kind" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memory_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memory_provenance" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "memory_version_id" UUID NOT NULL,
    "origin_kind" "provenance_origin" NOT NULL,
    "message_id" UUID,
    "source_message_role" "message_role",
    "source_excerpt" TEXT,
    "source_start" INTEGER,
    "source_end" INTEGER,
    "original_temporal_expression" VARCHAR(500),
    "resolved_temporal_value" VARCHAR(21),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memory_provenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "job_type" NOT NULL DEFAULT 'EXTRACT_MEMORIES',
    "status" "job_status" NOT NULL DEFAULT 'PENDING',
    "source_message_id" UUID NOT NULL,
    "source_message_role" "message_role" NOT NULL DEFAULT 'USER',
    "prompt_version" VARCHAR(64) NOT NULL,
    "reconciliation_prompt_version" VARCHAR(64) NOT NULL,
    "model" VARCHAR(200) NOT NULL,
    "source_timezone" VARCHAR(100) NOT NULL,
    "source_locale" VARCHAR(100) NOT NULL,
    "candidate_count" INTEGER,
    "outcome_summary" JSONB,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMPTZ(3),
    "lock_expires_at" TIMESTAMPTZ(3),
    "lease_token" UUID,
    "last_error_code" VARCHAR(64),
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "last_retried_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "memories_user_id_status_updated_at_id_idx" ON "memories"("user_id", "status", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "memories_user_id_updated_at_id_idx" ON "memories"("user_id", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "memories_user_id_superseded_by_memory_id_idx" ON "memories"("user_id", "superseded_by_memory_id");

-- CreateIndex
CREATE UNIQUE INDEX "memories_id_user_id_key" ON "memories"("id", "user_id");

-- CreateIndex
CREATE INDEX "memory_versions_user_id_content_hash_idx" ON "memory_versions"("user_id", "content_hash");

-- CreateIndex
CREATE UNIQUE INDEX "memory_versions_memory_id_version_key" ON "memory_versions"("memory_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "memory_versions_id_user_id_key" ON "memory_versions"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "memory_versions_id_memory_id_user_id_key" ON "memory_versions"("id", "memory_id", "user_id");

-- CreateIndex
CREATE INDEX "memory_provenance_memory_version_id_idx" ON "memory_provenance"("memory_version_id");

-- CreateIndex
CREATE INDEX "memory_provenance_user_id_message_id_idx" ON "memory_provenance"("user_id", "message_id");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_user_id_type_source_message_id_prompt_version_key" ON "jobs"("user_id", "type", "source_message_id", "prompt_version");

-- CreateIndex
CREATE UNIQUE INDEX "messages_id_user_id_role_key" ON "messages"("id", "user_id", "role");

-- CreateIndex
CREATE INDEX "idempotency_records_user_id_memory_id_idx" ON "idempotency_records"("user_id", "memory_id");

-- CreateIndex
CREATE INDEX "idempotency_records_user_id_memory_version_id_idx" ON "idempotency_records"("user_id", "memory_version_id");

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_memory_id_user_id_fkey" FOREIGN KEY ("memory_id", "user_id") REFERENCES "memories"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_memory_version_id_user_id_fkey" FOREIGN KEY ("memory_version_id", "user_id") REFERENCES "memory_versions"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memories" ADD CONSTRAINT "memories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memories" ADD CONSTRAINT "memories_active_version_id_id_user_id_fkey" FOREIGN KEY ("active_version_id", "id", "user_id") REFERENCES "memory_versions"("id", "memory_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memories" ADD CONSTRAINT "memories_superseded_by_memory_id_user_id_fkey" FOREIGN KEY ("superseded_by_memory_id", "user_id") REFERENCES "memories"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_versions" ADD CONSTRAINT "memory_versions_memory_id_user_id_fkey" FOREIGN KEY ("memory_id", "user_id") REFERENCES "memories"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_provenance" ADD CONSTRAINT "memory_provenance_memory_version_id_user_id_fkey" FOREIGN KEY ("memory_version_id", "user_id") REFERENCES "memory_versions"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_provenance" ADD CONSTRAINT "memory_provenance_message_id_user_id_source_message_role_fkey" FOREIGN KEY ("message_id", "user_id", "source_message_role") REFERENCES "messages"("id", "user_id", "role") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_source_message_id_user_id_source_message_role_fkey" FOREIGN KEY ("source_message_id", "user_id", "source_message_role") REFERENCES "messages"("id", "user_id", "role") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE memories ADD CONSTRAINT memories_values CHECK (version > 0 AND (user_importance IS NULL OR user_importance BETWEEN 1 AND 5) AND (superseded_by_memory_id IS NULL OR (status = 'SUPERSEDED' AND superseded_by_memory_id <> id)));
ALTER TABLE memory_versions ADD CONSTRAINT memory_version_values CHECK (version > 0 AND ai_importance BETWEEN 1 AND 5 AND confidence BETWEEN 0 AND 1 AND length(btrim(content)) > 0 AND (valid_from IS NULL OR valid_until IS NULL OR valid_until >= valid_from));
ALTER TABLE memory_provenance ADD CONSTRAINT provenance_shape CHECK (
 (origin_kind = 'USER_MESSAGE' AND message_id IS NOT NULL AND source_message_role IS NOT NULL AND source_message_role = 'USER') OR
 (origin_kind IN ('USER_CREATED','USER_CORRECTION') AND message_id IS NULL AND source_message_role IS NULL AND source_excerpt IS NULL AND source_start IS NULL AND source_end IS NULL AND original_temporal_expression IS NULL AND resolved_temporal_value IS NULL));
ALTER TABLE memory_provenance ADD CONSTRAINT provenance_offsets CHECK ((source_start IS NULL AND source_end IS NULL) OR (source_start IS NOT NULL AND source_end IS NOT NULL AND source_start >= 0 AND source_end > source_start AND source_excerpt IS NOT NULL));
CREATE UNIQUE INDEX provenance_message_once ON memory_provenance(memory_version_id,message_id) WHERE origin_kind = 'USER_MESSAGE';
CREATE UNIQUE INDEX provenance_manual_once ON memory_provenance(memory_version_id,origin_kind) WHERE message_id IS NULL;
CREATE INDEX memory_versions_lexical ON memory_versions USING gin(to_tsvector('simple'::regconfig,content));
CREATE UNIQUE INDEX jobs_one_processing_user ON jobs(user_id,type) WHERE status = 'PROCESSING';
CREATE INDEX jobs_pending ON jobs(available_at,id) WHERE status = 'PENDING';
CREATE INDEX jobs_leases ON jobs(lock_expires_at,id) WHERE status = 'PROCESSING';
ALTER TABLE jobs ADD CONSTRAINT jobs_values CHECK (source_message_role = 'USER' AND version > 0 AND attempt_count >= 0 AND max_attempts > 0 AND attempt_count <= max_attempts AND (candidate_count IS NULL OR candidate_count >= 0));
ALTER TABLE jobs ADD CONSTRAINT jobs_lease_shape CHECK ((status = 'PROCESSING' AND locked_at IS NOT NULL AND lock_expires_at > locked_at AND lease_token IS NOT NULL) OR (status <> 'PROCESSING' AND locked_at IS NULL AND lock_expires_at IS NULL AND lease_token IS NULL));
ALTER TABLE idempotency_records ADD CONSTRAINT memory_retired_receipt_scrubbed CHECK (state <> 'RETIRED' OR (memory_id IS NULL AND memory_version_id IS NULL));

CREATE FUNCTION memory_version_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Memory versions are immutable' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER memory_version_immutable BEFORE UPDATE ON memory_versions FOR EACH ROW EXECUTE FUNCTION memory_version_immutable();

CREATE FUNCTION memory_final_integrity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid;
BEGIN
 IF TG_TABLE_NAME = 'memories' THEN target := COALESCE(NEW.id,OLD.id);
 ELSIF TG_TABLE_NAME = 'memory_versions' THEN target := COALESCE(NEW.memory_id,OLD.memory_id);
 ELSE SELECT memory_id INTO target FROM memory_versions WHERE id = COALESCE(NEW.memory_version_id,OLD.memory_version_id); END IF;
 IF EXISTS (SELECT 1 FROM memories m WHERE m.id = target AND (m.active_version_id IS NULL OR NOT EXISTS (
   SELECT 1 FROM memory_versions v WHERE v.id = m.active_version_id AND v.memory_id = m.id AND v.user_id = m.user_id AND v.version = (SELECT max(h.version) FROM memory_versions h WHERE h.memory_id = m.id)) )) THEN
   RAISE EXCEPTION 'Memory must select its latest owned version' USING ERRCODE = '23514';
 END IF;
 IF EXISTS (SELECT 1 FROM memory_versions v WHERE v.memory_id = target AND NOT EXISTS (SELECT 1 FROM memory_provenance p WHERE p.memory_version_id = v.id)) THEN
   RAISE EXCEPTION 'Every Memory version requires provenance' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER memory_final_integrity AFTER INSERT OR UPDATE OR DELETE ON memories DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION memory_final_integrity();
CREATE CONSTRAINT TRIGGER memory_version_final_integrity AFTER INSERT OR UPDATE OR DELETE ON memory_versions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION memory_final_integrity();
CREATE CONSTRAINT TRIGGER provenance_final_integrity AFTER INSERT OR UPDATE OR DELETE ON memory_provenance DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION memory_final_integrity();

CREATE FUNCTION memory_supersession_integrity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM users WHERE id = NEW.user_id FOR UPDATE;
 IF NEW.superseded_by_memory_id IS NOT NULL AND EXISTS (
   WITH RECURSIVE chain(id,next_id) AS (
     SELECT id,superseded_by_memory_id FROM memories WHERE id = NEW.superseded_by_memory_id
     UNION SELECT m.id,m.superseded_by_memory_id FROM memories m JOIN chain c ON m.id = c.next_id
   ) SELECT 1 FROM chain WHERE id = NEW.id
 ) THEN RAISE EXCEPTION 'Supersession cycle' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER memory_supersession_integrity BEFORE INSERT OR UPDATE ON memories FOR EACH ROW EXECUTE FUNCTION memory_supersession_integrity();

CREATE FUNCTION memory_provenance_source_integrity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_text text;
BEGIN
 IF NEW.origin_kind = 'USER_MESSAGE' THEN
   SELECT content INTO source_text FROM messages WHERE id = NEW.message_id AND user_id = NEW.user_id AND role = 'USER';
   IF source_text IS NULL OR (NEW.source_excerpt IS NOT NULL AND (length(NEW.source_excerpt) = 0 OR strpos(source_text,NEW.source_excerpt) = 0)) OR
     (NEW.source_start IS NOT NULL AND (NEW.source_end > char_length(source_text) OR substring(source_text FROM NEW.source_start+1 FOR NEW.source_end-NEW.source_start) IS DISTINCT FROM NEW.source_excerpt)) THEN
     RAISE EXCEPTION 'Invalid target Message evidence' USING ERRCODE = '23514';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER memory_provenance_source_integrity BEFORE INSERT OR UPDATE ON memory_provenance FOR EACH ROW EXECUTE FUNCTION memory_provenance_source_integrity();
COMMIT;
