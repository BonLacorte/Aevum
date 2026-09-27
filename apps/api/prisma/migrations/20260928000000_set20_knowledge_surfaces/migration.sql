BEGIN;
-- Additive Set 20 extension. No source backfill or external work.
-- AlterTable
ALTER TABLE "generation_evidence" ADD COLUMN     "goal_id" UUID,
ADD COLUMN     "goal_version" INTEGER,
ADD COLUMN     "project_id" UUID,
ADD COLUMN     "project_version" INTEGER;

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "source_goal_id" UUID,
ADD COLUMN     "source_project_id" UUID;

-- AlterTable
ALTER TABLE "search_documents" ADD COLUMN     "goal_id" UUID,
ADD COLUMN     "project_id" UUID;

-- CreateIndex
CREATE INDEX "goals_created_timeline_idx" ON "goals"("user_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "goals_status_timeline_idx" ON "goals"("user_id", "status_changed_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "projects_created_timeline_idx" ON "projects"("user_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "projects_status_timeline_idx" ON "projects"("user_id", "status_changed_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "generation_evidence_user_id_goal_id_idx" ON "generation_evidence"("user_id", "goal_id");

-- CreateIndex
CREATE INDEX "generation_evidence_user_id_project_id_idx" ON "generation_evidence"("user_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "generation_evidence_generation_attempt_id_goal_id_key" ON "generation_evidence"("generation_attempt_id", "goal_id");

-- CreateIndex
CREATE UNIQUE INDEX "generation_evidence_generation_attempt_id_project_id_key" ON "generation_evidence"("generation_attempt_id", "project_id");

-- CreateIndex
CREATE INDEX "jobs_user_id_source_goal_id_idx" ON "jobs"("user_id", "source_goal_id");

-- CreateIndex
CREATE INDEX "jobs_user_id_source_project_id_idx" ON "jobs"("user_id", "source_project_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_user_id_goal_id_key" ON "search_documents"("user_id", "goal_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_user_id_project_id_key" ON "search_documents"("user_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_id_goal_id_user_id_key" ON "search_documents"("id", "goal_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_id_project_id_user_id_key" ON "search_documents"("id", "project_id", "user_id");

-- AddForeignKey
ALTER TABLE "generation_evidence" ADD CONSTRAINT "generation_evidence_goal_id_user_id_fkey" FOREIGN KEY ("goal_id", "user_id") REFERENCES "goals"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "generation_evidence" ADD CONSTRAINT "generation_evidence_project_id_user_id_fkey" FOREIGN KEY ("project_id", "user_id") REFERENCES "projects"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_source_goal_id_user_id_fkey" FOREIGN KEY ("source_goal_id", "user_id") REFERENCES "goals"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_source_project_id_user_id_fkey" FOREIGN KEY ("source_project_id", "user_id") REFERENCES "projects"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_search_document_id_source_goal_id_user_id_fkey" FOREIGN KEY ("search_document_id", "source_goal_id", "user_id") REFERENCES "search_documents"("id", "goal_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_search_document_id_source_project_id_user_id_fkey" FOREIGN KEY ("search_document_id", "source_project_id", "user_id") REFERENCES "search_documents"("id", "project_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "search_documents" ADD CONSTRAINT "search_documents_goal_id_user_id_fkey" FOREIGN KEY ("goal_id", "user_id") REFERENCES "goals"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "search_documents" ADD CONSTRAINT "search_documents_project_id_user_id_fkey" FOREIGN KEY ("project_id", "user_id") REFERENCES "projects"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE search_documents DROP CONSTRAINT search_document_embedding;
ALTER TABLE search_documents ADD CONSTRAINT search_document_embedding CHECK (
 (embedding IS NULL AND embedding_model IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL AND embedded_content_hash IS NULL AND embedded_at IS NULL) OR
 ((memory_id IS NOT NULL OR goal_id IS NOT NULL OR project_id IS NOT NULL) AND embedding IS NOT NULL AND embedding_model IS NOT NULL AND length(embedding_model)>0 AND embedding_dimensions IS NOT NULL AND embedding_dimensions=1536 AND embedding_version IS NOT NULL AND length(embedding_version)>0 AND embedded_content_hash IS NOT NULL AND embedded_content_hash=content_hash AND embedded_at IS NOT NULL AND vector_norm(embedding)>0));

ALTER TABLE jobs DROP CONSTRAINT jobs_typed_shape;
ALTER TABLE jobs ADD CONSTRAINT jobs_typed_shape CHECK (
 (type='EXTRACT_MEMORIES' AND source_goal_id IS NULL AND source_project_id IS NULL AND source_message_id IS NOT NULL AND source_message_role IS NOT NULL AND source_message_role='USER' AND prompt_version IS NOT NULL AND reconciliation_prompt_version IS NOT NULL AND model IS NOT NULL AND source_timezone IS NOT NULL AND source_locale IS NOT NULL AND source_memory_id IS NULL AND search_document_id IS NULL AND index_version IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL)
 OR
 (type='REINDEX_SEARCH_DOCUMENT' AND (num_nonnulls(source_memory_id,source_message_id,source_goal_id,source_project_id)=1 AND ((source_message_id IS NOT NULL AND source_message_role IS NOT NULL) OR (source_message_id IS NULL AND source_message_role IS NULL))) AND index_version IS NOT NULL AND search_document_id IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL AND prompt_version IS NULL AND reconciliation_prompt_version IS NULL AND model IS NULL AND source_timezone IS NULL AND source_locale IS NULL AND candidate_count IS NULL AND outcome_summary IS NULL)
 OR
 (type='GENERATE_EMBEDDING' AND num_nonnulls(source_memory_id,source_goal_id,source_project_id)=1 AND source_message_id IS NULL AND source_message_role IS NULL AND search_document_id IS NOT NULL AND index_version IS NOT NULL AND target_document_revision IS NOT NULL AND target_document_revision>0 AND target_content_hash IS NOT NULL AND target_content_hash ~ '^[0-9a-f]{64}$' AND model IS NOT NULL AND embedding_dimensions IS NOT NULL AND embedding_dimensions=1536 AND embedding_version IS NOT NULL AND prompt_version IS NULL AND reconciliation_prompt_version IS NULL AND source_timezone IS NULL AND source_locale IS NULL AND candidate_count IS NULL AND outcome_summary IS NULL));

ALTER TABLE generation_attempts DROP CONSTRAINT generation_context_shape;
ALTER TABLE generation_attempts ADD CONSTRAINT generation_context_shape CHECK (
  (context_assembly_version IS NULL AND context_prepared_at IS NULL AND prepared_evidence_count IS NULL
   AND retrieval_status IS NULL AND retrieval_mode IS NULL AND retrieval_reason IS NULL)
  OR (context_assembly_version IS NOT NULL AND context_assembly_version IN ('personal-context-v1','personal-context-v2') AND context_prepared_at IS NOT NULL
   AND prepared_evidence_count IS NOT NULL AND prepared_evidence_count BETWEEN 0 AND 50 AND retrieval_status IS NOT NULL AND retrieval_mode IS NOT NULL
   AND ((retrieval_status = 'UNAVAILABLE' AND retrieval_mode = 'NONE' AND prepared_evidence_count = 0)
     OR (retrieval_status = 'DEGRADED' AND retrieval_mode = 'LEXICAL_ONLY')
     OR (retrieval_status = 'COMPLETED' AND retrieval_mode IN ('HYBRID','LEXICAL_ONLY')))
   AND (retrieval_reason IS NULL OR retrieval_reason IN (
     'RETRIEVAL_UNAVAILABLE','RETRIEVAL_QUERY_TOO_LARGE','RETRIEVAL_PREPARATION_TIMEOUT',
     'EMBEDDINGS_DISABLED','NO_ELIGIBLE_MEMORIES','NO_ELIGIBLE_SEMANTIC_SOURCES','NO_COMPATIBLE_EMBEDDINGS',
     'EMBEDDING_CONFIGURATION_INVALID','EMBEDDING_KEY_MISSING','SEMANTIC_UNAVAILABLE')))
);
ALTER TABLE search_documents DROP CONSTRAINT search_document_source;
ALTER TABLE search_documents ADD CONSTRAINT search_document_source CHECK (
 num_nonnulls(memory_id,message_id,goal_id,project_id)=1 AND
 ((memory_id IS NOT NULL AND memory_version_id IS NOT NULL) OR (memory_id IS NULL AND memory_version_id IS NULL))
);
DROP INDEX search_documents_embedding_hnsw_idx;
CREATE INDEX search_documents_embedding_hnsw_idx ON search_documents USING hnsw(embedding vector_cosine_ops)
 WHERE embedding IS NOT NULL AND (memory_id IS NOT NULL OR goal_id IS NOT NULL OR project_id IS NOT NULL);
CREATE UNIQUE INDEX jobs_pending_goal_reindex ON jobs(user_id,source_goal_id) WHERE type='REINDEX_SEARCH_DOCUMENT' AND status='PENDING';
CREATE UNIQUE INDEX jobs_pending_project_reindex ON jobs(user_id,source_project_id) WHERE type='REINDEX_SEARCH_DOCUMENT' AND status='PENDING';
ALTER TABLE generation_evidence DROP CONSTRAINT generation_evidence_source_shape;
ALTER TABLE generation_evidence ADD CONSTRAINT generation_evidence_source_shape CHECK (
 num_nonnulls(memory_id,message_id,goal_id,project_id)=1 AND
 ((memory_id IS NOT NULL AND memory_version_id IS NOT NULL) OR (memory_id IS NULL AND memory_version_id IS NULL)) AND
 ((message_id IS NOT NULL AND source_message_role IS NOT NULL AND source_message_role='USER') OR (message_id IS NULL AND source_message_role IS NULL)) AND
 ((goal_id IS NOT NULL AND goal_version IS NOT NULL AND goal_version>0) OR (goal_id IS NULL AND goal_version IS NULL)) AND
 ((project_id IS NOT NULL AND project_version IS NOT NULL AND project_version>0) OR (project_id IS NULL AND project_version IS NULL))
);
COMMIT;
