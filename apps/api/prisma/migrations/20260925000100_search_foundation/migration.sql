BEGIN;
-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "embedding_dimensions" INTEGER,
ADD COLUMN     "embedding_version" VARCHAR(64),
ADD COLUMN     "index_version" VARCHAR(64),
ADD COLUMN     "search_document_id" UUID,
ADD COLUMN     "source_memory_id" UUID,
ADD COLUMN     "target_content_hash" CHAR(64),
ADD COLUMN     "target_document_revision" BIGINT,
ALTER COLUMN "source_message_id" DROP NOT NULL,
ALTER COLUMN "source_message_role" DROP NOT NULL,
ALTER COLUMN "prompt_version" DROP NOT NULL,
ALTER COLUMN "reconciliation_prompt_version" DROP NOT NULL,
ALTER COLUMN "model" DROP NOT NULL,
ALTER COLUMN "source_timezone" DROP NOT NULL,
ALTER COLUMN "source_locale" DROP NOT NULL;

-- CreateTable
CREATE TABLE "search_documents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "memory_id" UUID,
    "memory_version_id" UUID,
    "message_id" UUID,
    "searchable_text" TEXT NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "index_version" VARCHAR(64) NOT NULL,
    "revision" BIGINT NOT NULL DEFAULT 1,
    "embedding" vector(1536),
    "embedding_model" VARCHAR(200),
    "embedding_dimensions" INTEGER,
    "embedding_version" VARCHAR(64),
    "embedded_content_hash" CHAR(64),
    "embedded_at" TIMESTAMPTZ(3),
    "source_created_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "search_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "search_documents_memory_version_id_idx" ON "search_documents"("memory_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_user_id_memory_id_key" ON "search_documents"("user_id", "memory_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_user_id_message_id_key" ON "search_documents"("user_id", "message_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_id_memory_id_user_id_key" ON "search_documents"("id", "memory_id", "user_id");

-- CreateIndex
CREATE INDEX "jobs_user_id_source_memory_id_idx" ON "jobs"("user_id", "source_memory_id");

-- CreateIndex
CREATE INDEX "jobs_user_id_source_message_id_idx" ON "jobs"("user_id", "source_message_id");

-- CreateIndex
CREATE INDEX "jobs_search_document_id_idx" ON "jobs"("search_document_id");

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_source_memory_id_user_id_fkey" FOREIGN KEY ("source_memory_id", "user_id") REFERENCES "memories"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_search_document_id_source_memory_id_user_id_fkey" FOREIGN KEY ("search_document_id", "source_memory_id", "user_id") REFERENCES "search_documents"("id", "memory_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "search_documents" ADD CONSTRAINT "search_documents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "search_documents" ADD CONSTRAINT "search_documents_memory_id_user_id_fkey" FOREIGN KEY ("memory_id", "user_id") REFERENCES "memories"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "search_documents" ADD CONSTRAINT "search_documents_memory_version_id_memory_id_user_id_fkey" FOREIGN KEY ("memory_version_id", "memory_id", "user_id") REFERENCES "memory_versions"("id", "memory_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "search_documents" ADD CONSTRAINT "search_documents_message_id_user_id_fkey" FOREIGN KEY ("message_id", "user_id") REFERENCES "messages"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE search_documents ADD CONSTRAINT search_document_source CHECK (
 (memory_id IS NOT NULL AND memory_version_id IS NOT NULL AND message_id IS NULL) OR
 (memory_id IS NULL AND memory_version_id IS NULL AND message_id IS NOT NULL));
ALTER TABLE search_documents ADD CONSTRAINT search_document_values CHECK (
 revision > 0 AND content_hash ~ '^[0-9a-f]{64}$' AND length(index_version)>0);
ALTER TABLE search_documents ADD CONSTRAINT search_document_embedding CHECK (
 (embedding IS NULL AND embedding_model IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL AND embedded_content_hash IS NULL AND embedded_at IS NULL) OR
 (memory_id IS NOT NULL AND embedding IS NOT NULL AND embedding_model IS NOT NULL AND length(embedding_model)>0 AND embedding_dimensions IS NOT NULL AND embedding_dimensions=1536 AND embedding_version IS NOT NULL AND length(embedding_version)>0 AND embedded_content_hash IS NOT NULL AND embedded_content_hash=content_hash AND embedded_at IS NOT NULL AND vector_norm(embedding)>0));
CREATE INDEX search_documents_fts_idx ON search_documents USING gin(to_tsvector('simple'::regconfig,searchable_text));
CREATE INDEX search_documents_embedding_hnsw_idx ON search_documents USING hnsw(embedding vector_cosine_ops) WHERE memory_id IS NOT NULL AND embedding IS NOT NULL;

ALTER TABLE jobs DROP CONSTRAINT jobs_values;
ALTER TABLE jobs ADD CONSTRAINT jobs_values CHECK (version>0 AND attempt_count>=0 AND max_attempts>0 AND attempt_count<=max_attempts AND (candidate_count IS NULL OR candidate_count>=0));
ALTER TABLE jobs ADD CONSTRAINT jobs_typed_shape CHECK (
 (type='EXTRACT_MEMORIES' AND source_message_id IS NOT NULL AND source_message_role IS NOT NULL AND source_message_role='USER' AND prompt_version IS NOT NULL AND reconciliation_prompt_version IS NOT NULL AND model IS NOT NULL AND source_timezone IS NOT NULL AND source_locale IS NOT NULL AND source_memory_id IS NULL AND search_document_id IS NULL AND index_version IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL)
 OR
 (type='REINDEX_SEARCH_DOCUMENT' AND ((source_memory_id IS NOT NULL AND source_message_id IS NULL AND source_message_role IS NULL) OR (source_memory_id IS NULL AND source_message_id IS NOT NULL AND source_message_role IS NOT NULL)) AND index_version IS NOT NULL AND search_document_id IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL AND prompt_version IS NULL AND reconciliation_prompt_version IS NULL AND model IS NULL AND source_timezone IS NULL AND source_locale IS NULL AND candidate_count IS NULL AND outcome_summary IS NULL)
 OR
 (type='GENERATE_EMBEDDING' AND source_memory_id IS NOT NULL AND source_message_id IS NULL AND source_message_role IS NULL AND search_document_id IS NOT NULL AND index_version IS NOT NULL AND target_document_revision IS NOT NULL AND target_document_revision>0 AND target_content_hash IS NOT NULL AND target_content_hash ~ '^[0-9a-f]{64}$' AND model IS NOT NULL AND embedding_dimensions IS NOT NULL AND embedding_dimensions=1536 AND embedding_version IS NOT NULL AND prompt_version IS NULL AND reconciliation_prompt_version IS NULL AND source_timezone IS NULL AND source_locale IS NULL AND candidate_count IS NULL AND outcome_summary IS NULL));
CREATE UNIQUE INDEX jobs_pending_memory_reindex ON jobs(user_id,source_memory_id) WHERE type='REINDEX_SEARCH_DOCUMENT' AND status='PENDING';
CREATE UNIQUE INDEX jobs_pending_message_reindex ON jobs(user_id,source_message_id) WHERE type='REINDEX_SEARCH_DOCUMENT' AND status='PENDING';
CREATE UNIQUE INDEX jobs_active_embedding ON jobs(user_id,search_document_id,target_document_revision,model,embedding_dimensions,embedding_version) WHERE type='GENERATE_EMBEDDING' AND status IN ('PENDING','PROCESSING');
COMMIT;
