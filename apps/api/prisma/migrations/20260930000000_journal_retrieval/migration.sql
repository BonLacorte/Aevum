BEGIN;
-- Set 22: additive schema only; no source backfill.
-- AlterTable
ALTER TABLE "generation_evidence" ADD COLUMN     "journal_body_end" INTEGER,
ADD COLUMN     "journal_body_start" INTEGER,
ADD COLUMN     "journal_entry_id" UUID,
ADD COLUMN     "journal_entry_version_id" UUID,
ADD COLUMN     "journal_material_revision" INTEGER,
ADD COLUMN     "journal_partial" BOOLEAN;

-- AlterTable
ALTER TABLE "search_documents" ADD COLUMN     "embedding_skip_config_hash" CHAR(64),
ADD COLUMN     "embedding_skip_content_hash" CHAR(64),
ADD COLUMN     "embedding_skip_reason" VARCHAR(64),
ADD COLUMN     "journal_entry_id" UUID,
ADD COLUMN     "journal_entry_version_id" UUID,
ADD COLUMN     "journal_material_revision" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "journal_versions_material_key" ON "journal_entry_versions"("id", "journal_entry_id", "user_id", "material_revision");

-- CreateIndex
CREATE INDEX "generation_evidence_user_id_journal_entry_id_idx" ON "generation_evidence"("user_id", "journal_entry_id");

-- CreateIndex
CREATE INDEX "generation_evidence_user_id_journal_entry_version_id_idx" ON "generation_evidence"("user_id", "journal_entry_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "generation_evidence_generation_attempt_id_journal_entry_id_key" ON "generation_evidence"("generation_attempt_id", "journal_entry_id");

-- CreateIndex
CREATE INDEX "search_documents_journal_entry_version_id_idx" ON "search_documents"("journal_entry_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_user_id_journal_entry_id_key" ON "search_documents"("user_id", "journal_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "search_documents_id_journal_entry_id_user_id_key" ON "search_documents"("id", "journal_entry_id", "user_id");

-- AddForeignKey
ALTER TABLE "generation_evidence" ADD CONSTRAINT "generation_evidence_journal_entry_id_user_id_fkey" FOREIGN KEY ("journal_entry_id", "user_id") REFERENCES "journal_entries"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "generation_evidence" ADD CONSTRAINT "evidence_journal_version_fk" FOREIGN KEY ("journal_entry_version_id", "journal_entry_id", "user_id", "journal_material_revision") REFERENCES "journal_entry_versions"("id", "journal_entry_id", "user_id", "material_revision") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_search_document_id_source_journal_entry_id_user_id_fkey" FOREIGN KEY ("search_document_id", "source_journal_entry_id", "user_id") REFERENCES "search_documents"("id", "journal_entry_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "search_documents" ADD CONSTRAINT "search_documents_journal_entry_id_user_id_fkey" FOREIGN KEY ("journal_entry_id", "user_id") REFERENCES "journal_entries"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "search_documents" ADD CONSTRAINT "search_documents_journal_version_fk" FOREIGN KEY ("journal_entry_version_id", "journal_entry_id", "user_id", "journal_material_revision") REFERENCES "journal_entry_versions"("id", "journal_entry_id", "user_id", "material_revision") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE search_documents DROP CONSTRAINT search_document_source;
ALTER TABLE search_documents ADD CONSTRAINT search_document_source CHECK (
 num_nonnulls(memory_id,message_id,goal_id,project_id,journal_entry_id)=1 AND
 ((memory_id IS NOT NULL AND memory_version_id IS NOT NULL) OR (memory_id IS NULL AND memory_version_id IS NULL))
 AND ((journal_entry_id IS NULL AND journal_entry_version_id IS NULL AND journal_material_revision IS NULL) OR (journal_entry_id IS NOT NULL AND journal_entry_version_id IS NOT NULL AND journal_material_revision IS NOT NULL AND journal_material_revision>0)));

ALTER TABLE generation_evidence DROP CONSTRAINT generation_evidence_source_shape;
ALTER TABLE generation_evidence ADD CONSTRAINT generation_evidence_source_shape CHECK (
 num_nonnulls(memory_id,message_id,goal_id,project_id,journal_entry_id)=1 AND
 ((memory_id IS NOT NULL AND memory_version_id IS NOT NULL) OR (memory_id IS NULL AND memory_version_id IS NULL)) AND
 ((message_id IS NOT NULL AND source_message_role IS NOT NULL AND source_message_role='USER') OR (message_id IS NULL AND source_message_role IS NULL)) AND
 ((goal_id IS NOT NULL AND goal_version IS NOT NULL AND goal_version>0) OR (goal_id IS NULL AND goal_version IS NULL)) AND
 ((project_id IS NOT NULL AND project_version IS NOT NULL AND project_version>0) OR (project_id IS NULL AND project_version IS NULL))
 AND ((journal_entry_id IS NULL AND journal_entry_version_id IS NULL AND journal_material_revision IS NULL AND journal_partial IS NULL AND journal_body_start IS NULL AND journal_body_end IS NULL) OR (journal_entry_id IS NOT NULL AND journal_entry_version_id IS NOT NULL AND journal_material_revision IS NOT NULL AND journal_material_revision>0 AND journal_partial IS NOT NULL AND octet_length(evidence_text)<=49152 AND ((journal_partial=false AND journal_body_start IS NULL AND journal_body_end IS NULL) OR (journal_partial=true AND journal_body_start IS NOT NULL AND journal_body_end IS NOT NULL AND journal_body_start>=0 AND journal_body_end>journal_body_start)))));
ALTER TABLE search_documents DROP CONSTRAINT search_document_embedding;
ALTER TABLE search_documents ADD CONSTRAINT search_document_embedding CHECK (
 (embedding IS NULL AND embedding_model IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL AND embedded_content_hash IS NULL AND embedded_at IS NULL) OR
 ((memory_id IS NOT NULL OR goal_id IS NOT NULL OR project_id IS NOT NULL OR journal_entry_id IS NOT NULL) AND embedding IS NOT NULL AND embedding_model IS NOT NULL AND length(embedding_model)>0 AND embedding_dimensions IS NOT NULL AND embedding_dimensions=1536 AND embedding_version IS NOT NULL AND length(embedding_version)>0 AND embedded_content_hash IS NOT NULL AND embedded_content_hash=content_hash AND embedded_at IS NOT NULL AND vector_norm(embedding)>0));
ALTER TABLE generation_attempts DROP CONSTRAINT generation_context_shape;
ALTER TABLE generation_attempts ADD CONSTRAINT generation_context_shape CHECK (
  (context_assembly_version IS NULL AND context_prepared_at IS NULL AND prepared_evidence_count IS NULL
   AND retrieval_status IS NULL AND retrieval_mode IS NULL AND retrieval_reason IS NULL)
  OR (context_assembly_version IS NOT NULL AND context_assembly_version IN ('personal-context-v1','personal-context-v2','personal-context-v3') AND context_prepared_at IS NOT NULL
   AND prepared_evidence_count IS NOT NULL AND prepared_evidence_count BETWEEN 0 AND 50 AND retrieval_status IS NOT NULL AND retrieval_mode IS NOT NULL
   AND ((retrieval_status = 'UNAVAILABLE' AND retrieval_mode = 'NONE' AND prepared_evidence_count = 0)
     OR (retrieval_status = 'DEGRADED' AND retrieval_mode = 'LEXICAL_ONLY')
     OR (retrieval_status = 'COMPLETED' AND retrieval_mode IN ('HYBRID','LEXICAL_ONLY')))
   AND (retrieval_reason IS NULL OR retrieval_reason IN (
     'RETRIEVAL_UNAVAILABLE','RETRIEVAL_QUERY_TOO_LARGE','RETRIEVAL_PREPARATION_TIMEOUT',
     'EMBEDDINGS_DISABLED','NO_ELIGIBLE_MEMORIES','NO_ELIGIBLE_SEMANTIC_SOURCES','NO_COMPATIBLE_EMBEDDINGS',
     'EMBEDDING_CONFIGURATION_INVALID','EMBEDDING_KEY_MISSING','SEMANTIC_UNAVAILABLE')))
);
ALTER TABLE jobs DROP CONSTRAINT jobs_typed_shape;
ALTER TABLE jobs ADD CONSTRAINT jobs_typed_shape CHECK (((source_journal_entry_id IS NULL AND source_journal_entry_version_id IS NULL AND source_journal_revision IS NULL AND (
 (type='EXTRACT_MEMORIES' AND source_goal_id IS NULL AND source_project_id IS NULL AND source_message_id IS NOT NULL AND source_message_role IS NOT NULL AND source_message_role='USER' AND prompt_version IS NOT NULL AND reconciliation_prompt_version IS NOT NULL AND model IS NOT NULL AND source_timezone IS NOT NULL AND source_locale IS NOT NULL AND source_memory_id IS NULL AND search_document_id IS NULL AND index_version IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL)
 OR
 (type='REINDEX_SEARCH_DOCUMENT' AND (num_nonnulls(source_memory_id,source_message_id,source_goal_id,source_project_id)=1 AND ((source_message_id IS NOT NULL AND source_message_role IS NOT NULL) OR (source_message_id IS NULL AND source_message_role IS NULL))) AND index_version IS NOT NULL AND search_document_id IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL AND prompt_version IS NULL AND reconciliation_prompt_version IS NULL AND model IS NULL AND source_timezone IS NULL AND source_locale IS NULL AND candidate_count IS NULL AND outcome_summary IS NULL)
 OR
 (type='GENERATE_EMBEDDING' AND num_nonnulls(source_memory_id,source_goal_id,source_project_id)=1 AND source_message_id IS NULL AND source_message_role IS NULL AND search_document_id IS NOT NULL AND index_version IS NOT NULL AND target_document_revision IS NOT NULL AND target_document_revision>0 AND target_content_hash IS NOT NULL AND target_content_hash ~ '^[0-9a-f]{64}$' AND model IS NOT NULL AND embedding_dimensions IS NOT NULL AND embedding_dimensions=1536 AND embedding_version IS NOT NULL AND prompt_version IS NULL AND reconciliation_prompt_version IS NULL AND source_timezone IS NULL AND source_locale IS NULL AND candidate_count IS NULL AND outcome_summary IS NULL))) OR (type='EXTRACT_MEMORIES' AND source_message_id IS NULL AND source_message_role IS NULL AND source_journal_entry_id IS NOT NULL AND source_journal_entry_version_id IS NOT NULL AND source_journal_revision IS NOT NULL AND source_journal_revision>0 AND prompt_version IS NOT NULL AND reconciliation_prompt_version IS NOT NULL AND model IS NOT NULL AND source_timezone IS NOT NULL AND source_locale IS NOT NULL AND source_memory_id IS NULL AND source_goal_id IS NULL AND source_project_id IS NULL AND search_document_id IS NULL AND index_version IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL)) OR (
 source_journal_entry_id IS NOT NULL AND source_message_id IS NULL AND source_message_role IS NULL AND source_memory_id IS NULL AND source_goal_id IS NULL AND source_project_id IS NULL AND index_version IS NOT NULL AND prompt_version IS NULL AND reconciliation_prompt_version IS NULL AND source_timezone IS NULL AND source_locale IS NULL AND candidate_count IS NULL AND outcome_summary IS NULL AND (
 (type='REINDEX_SEARCH_DOCUMENT' AND source_journal_entry_version_id IS NULL AND source_journal_revision IS NULL AND search_document_id IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND model IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL) OR
 (type='GENERATE_EMBEDDING' AND source_journal_entry_version_id IS NOT NULL AND source_journal_revision IS NOT NULL AND source_journal_revision>0 AND search_document_id IS NOT NULL AND target_document_revision IS NOT NULL AND target_document_revision>0 AND target_content_hash IS NOT NULL AND target_content_hash ~ '^[0-9a-f]{64}$' AND model IS NOT NULL AND embedding_dimensions IS NOT NULL AND embedding_dimensions=1536 AND embedding_version IS NOT NULL))));
CREATE UNIQUE INDEX jobs_pending_journal_reindex ON jobs(user_id,source_journal_entry_id) WHERE type='REINDEX_SEARCH_DOCUMENT' AND status='PENDING';
ALTER TABLE search_documents ADD CONSTRAINT journal_embedding_skip_shape CHECK (
 (embedding_skip_reason IS NULL AND embedding_skip_content_hash IS NULL AND embedding_skip_config_hash IS NULL) OR
 (journal_entry_id IS NOT NULL AND embedding_skip_reason IS NOT NULL AND embedding_skip_reason='INPUT_TOO_LARGE' AND embedding_skip_content_hash IS NOT NULL AND embedding_skip_content_hash=content_hash AND embedding_skip_content_hash ~ '^[0-9a-f]{64}$' AND embedding_skip_config_hash IS NOT NULL AND embedding_skip_config_hash ~ '^[0-9a-f]{64}$'));
DROP INDEX search_documents_embedding_hnsw_idx;
CREATE INDEX search_documents_embedding_hnsw_idx ON search_documents USING hnsw(embedding vector_cosine_ops) WHERE embedding IS NOT NULL AND (memory_id IS NOT NULL OR goal_id IS NOT NULL OR project_id IS NOT NULL OR journal_entry_id IS NOT NULL);
CREATE FUNCTION guard_journal_generation_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v journal_entry_versions; current_revision integer; payload jsonb; expected_body text;
BEGIN
 IF NEW.journal_entry_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO v FROM journal_entry_versions WHERE id=NEW.journal_entry_version_id AND journal_entry_id=NEW.journal_entry_id AND user_id=NEW.user_id;
 SELECT material_revision INTO current_revision FROM journal_entries WHERE id=NEW.journal_entry_id AND user_id=NEW.user_id;
 IF v.id IS NULL OR v.material_revision IS DISTINCT FROM NEW.journal_material_revision OR current_revision IS DISTINCT FROM NEW.journal_material_revision THEN RAISE EXCEPTION 'Stale Journal evidence' USING ERRCODE='23514'; END IF;
 payload:=NEW.evidence_text::jsonb;
 expected_body:=CASE WHEN NEW.journal_partial THEN substring(v.body FROM NEW.journal_body_start+1 FOR NEW.journal_body_end-NEW.journal_body_start) ELSE v.body END;
 IF (NEW.journal_partial AND (NEW.journal_body_end>char_length(v.body) OR NEW.journal_body_start<0)) OR
 payload IS DISTINCT FROM jsonb_build_object('kind','JOURNAL','entryDate',to_char(v.entry_date,'YYYY-MM-DD'),'title',v.title,'body',expected_body,'partial',NEW.journal_partial) THEN RAISE EXCEPTION 'Journal evidence must be exact source text' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER journal_evidence_guard BEFORE INSERT ON generation_evidence FOR EACH ROW EXECUTE FUNCTION guard_journal_generation_evidence();
COMMIT;
