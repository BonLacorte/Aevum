BEGIN;
-- AlterEnum


-- AlterTable
ALTER TABLE "idempotency_records" ADD COLUMN     "journal_entry_id" UUID;

-- AlterTable
ALTER TABLE "memory_provenance" ADD COLUMN     "journal_entry_id" UUID,
ADD COLUMN     "journal_entry_version_id" UUID;

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "source_journal_entry_id" UUID,
ADD COLUMN     "source_journal_entry_version_id" UUID,
ADD COLUMN     "source_journal_revision" INTEGER;

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "current_version_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "material_revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entry_versions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "journal_entry_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "material_revision" INTEGER NOT NULL,
    "entry_date" DATE NOT NULL,
    "title" VARCHAR(200),
    "body" TEXT NOT NULL,
    "tags" TEXT[],
    "tag_keys" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_entry_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "journal_entries_user_id_updated_at_id_idx" ON "journal_entries"("user_id", "updated_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_id_user_id_key" ON "journal_entries"("id", "user_id");

-- CreateIndex
CREATE INDEX "journal_entry_versions_user_id_entry_date_journal_entry_id_idx" ON "journal_entry_versions"("user_id", "entry_date" DESC, "journal_entry_id");

-- CreateIndex
CREATE INDEX "journal_entry_versions_user_id_journal_entry_id_ordinal_idx" ON "journal_entry_versions"("user_id", "journal_entry_id", "ordinal" DESC);

-- CreateIndex
CREATE INDEX "journal_entry_versions_tag_keys_idx" ON "journal_entry_versions" USING GIN ("tag_keys");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entry_versions_journal_entry_id_ordinal_key" ON "journal_entry_versions"("journal_entry_id", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entry_versions_id_journal_entry_id_user_id_key" ON "journal_entry_versions"("id", "journal_entry_id", "user_id");

-- CreateIndex
CREATE INDEX "idempotency_records_user_id_journal_entry_id_idx" ON "idempotency_records"("user_id", "journal_entry_id");

-- CreateIndex
CREATE INDEX "memory_provenance_user_id_journal_entry_id_idx" ON "memory_provenance"("user_id", "journal_entry_id");

-- CreateIndex
CREATE INDEX "memory_provenance_user_id_journal_entry_version_id_idx" ON "memory_provenance"("user_id", "journal_entry_version_id");

-- CreateIndex
CREATE INDEX "jobs_user_id_source_journal_entry_id_idx" ON "jobs"("user_id", "source_journal_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_journal_logical_key" ON "jobs"("user_id", "type", "source_journal_entry_version_id", "prompt_version");

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_current_version_id_id_user_id_fkey" FOREIGN KEY ("current_version_id", "id", "user_id") REFERENCES "journal_entry_versions"("id", "journal_entry_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "journal_entry_versions" ADD CONSTRAINT "journal_entry_versions_journal_entry_id_user_id_fkey" FOREIGN KEY ("journal_entry_id", "user_id") REFERENCES "journal_entries"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_journal_entry_id_user_id_fkey" FOREIGN KEY ("journal_entry_id", "user_id") REFERENCES "journal_entries"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_provenance" ADD CONSTRAINT "memory_provenance_journal_entry_id_user_id_fkey" FOREIGN KEY ("journal_entry_id", "user_id") REFERENCES "journal_entries"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memory_provenance" ADD CONSTRAINT "memory_provenance_journal_entry_version_id_journal_entry_i_fkey" FOREIGN KEY ("journal_entry_version_id", "journal_entry_id", "user_id") REFERENCES "journal_entry_versions"("id", "journal_entry_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_source_journal_entry_id_user_id_fkey" FOREIGN KEY ("source_journal_entry_id", "user_id") REFERENCES "journal_entries"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_source_journal_entry_version_id_source_journal_entry__fkey" FOREIGN KEY ("source_journal_entry_version_id", "source_journal_entry_id", "user_id") REFERENCES "journal_entry_versions"("id", "journal_entry_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION journal_tags_valid(labels text[], keys text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT labels IS NOT NULL AND keys IS NOT NULL AND cardinality(labels)=cardinality(keys) AND cardinality(labels)<=20
 AND (cardinality(labels)=0 OR (array_ndims(labels)=1 AND array_lower(labels,1)=1 AND array_ndims(keys)=1 AND array_lower(keys,1)=1))
 AND NOT EXISTS(SELECT 1 FROM unnest(labels) x WHERE x IS NULL OR char_length(x) NOT BETWEEN 1 AND 50 OR x ~ '^[[:space:]]|[[:space:]]$')
 AND NOT EXISTS(SELECT 1 FROM unnest(keys) x WHERE x IS NULL OR x='' OR x ~ '^[[:space:]]|[[:space:]]$')
 AND cardinality(keys)=(SELECT count(DISTINCT x) FROM unnest(keys) x)
$$;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entry_values CHECK(version>0 AND material_revision>0);
ALTER TABLE journal_entry_versions ADD CONSTRAINT journal_snapshot_values CHECK(ordinal>0 AND material_revision>0 AND material_revision<=ordinal
 AND entry_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
 AND (title IS NULL OR (char_length(title) BETWEEN 1 AND 200 AND title !~ '^[[:space:]]|[[:space:]]$'))
 AND char_length(body) BETWEEN 1 AND 20000 AND body ~ '[^[:space:]]' AND journal_tags_valid(tags,tag_keys));
CREATE TRIGGER journal_version_immutable BEFORE UPDATE ON journal_entry_versions FOR EACH ROW EXECUTE FUNCTION memory_version_immutable();
CREATE FUNCTION journal_final_integrity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid;
BEGIN
 IF TG_TABLE_NAME='journal_entries' THEN target:=COALESCE(NEW.id,OLD.id); ELSE target:=COALESCE(NEW.journal_entry_id,OLD.journal_entry_id); END IF;
 IF EXISTS(SELECT 1 FROM journal_entries e WHERE e.id=target AND (e.current_version_id IS NULL OR NOT EXISTS(
 SELECT 1 FROM journal_entry_versions v WHERE v.id=e.current_version_id AND v.journal_entry_id=e.id AND v.user_id=e.user_id AND v.material_revision=e.material_revision
 AND v.ordinal=(SELECT max(h.ordinal) FROM journal_entry_versions h WHERE h.journal_entry_id=e.id)
 AND v.ordinal=(SELECT count(*) FROM journal_entry_versions h WHERE h.journal_entry_id=e.id)))) THEN
 RAISE EXCEPTION 'Journal must select latest owned complete immutable history' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' AND TG_TABLE_NAME='journal_entry_versions' AND EXISTS(SELECT 1 FROM journal_entries WHERE id=target) THEN
 RAISE EXCEPTION 'Journal history may only be deleted with entry' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER journal_entry_integrity AFTER INSERT OR UPDATE OR DELETE ON journal_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION journal_final_integrity();
CREATE CONSTRAINT TRIGGER journal_version_integrity AFTER INSERT OR UPDATE OR DELETE ON journal_entry_versions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION journal_final_integrity();
ALTER TABLE idempotency_records ADD CONSTRAINT journal_retired_receipt_scrubbed CHECK(state<>'RETIRED' OR journal_entry_id IS NULL);
ALTER TABLE memory_provenance DROP CONSTRAINT provenance_shape;
ALTER TABLE memory_provenance ADD CONSTRAINT provenance_shape CHECK(
 (origin_kind='USER_MESSAGE' AND message_id IS NOT NULL AND source_message_role IS NOT NULL AND source_message_role='USER' AND journal_entry_id IS NULL AND journal_entry_version_id IS NULL)
 OR (origin_kind='USER_JOURNAL' AND message_id IS NULL AND source_message_role IS NULL AND journal_entry_id IS NOT NULL AND journal_entry_version_id IS NOT NULL)
 OR (origin_kind IN ('USER_CREATED','USER_CORRECTION') AND message_id IS NULL AND source_message_role IS NULL AND journal_entry_id IS NULL AND journal_entry_version_id IS NULL AND source_excerpt IS NULL AND source_start IS NULL AND source_end IS NULL AND original_temporal_expression IS NULL AND resolved_temporal_value IS NULL));
DROP INDEX provenance_manual_once;
CREATE UNIQUE INDEX provenance_manual_once ON memory_provenance(memory_version_id,origin_kind) WHERE origin_kind IN ('USER_CREATED','USER_CORRECTION');
CREATE UNIQUE INDEX provenance_journal_once ON memory_provenance(memory_version_id,journal_entry_version_id) WHERE origin_kind='USER_JOURNAL';
CREATE OR REPLACE FUNCTION memory_provenance_source_integrity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_text text;
BEGIN
 IF NEW.origin_kind IN ('USER_MESSAGE','USER_JOURNAL') THEN
 IF NEW.origin_kind='USER_MESSAGE' THEN SELECT content INTO source_text FROM messages WHERE id=NEW.message_id AND user_id=NEW.user_id AND role='USER';
 ELSE
 SELECT v.body INTO source_text FROM journal_entry_versions v JOIN journal_entries e ON e.id=v.journal_entry_id AND e.user_id=v.user_id WHERE v.id=NEW.journal_entry_version_id AND v.journal_entry_id=NEW.journal_entry_id AND v.user_id=NEW.user_id AND v.material_revision=e.material_revision;
 END IF;
 IF source_text IS NULL OR (NEW.source_excerpt IS NOT NULL AND (length(NEW.source_excerpt)=0 OR strpos(source_text,NEW.source_excerpt)=0)) OR
 (NEW.source_start IS NOT NULL AND (NEW.source_end>char_length(source_text) OR substring(source_text FROM NEW.source_start+1 FOR NEW.source_end-NEW.source_start) IS DISTINCT FROM NEW.source_excerpt)) THEN
 RAISE EXCEPTION 'Invalid source evidence' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE UNIQUE INDEX jobs_pending_journal_extract ON jobs(user_id,source_journal_entry_id) WHERE type='EXTRACT_MEMORIES' AND status='PENDING' AND source_journal_entry_id IS NOT NULL;

ALTER TABLE jobs DROP CONSTRAINT jobs_typed_shape;
ALTER TABLE jobs ADD CONSTRAINT jobs_typed_shape CHECK ((source_journal_entry_id IS NULL AND source_journal_entry_version_id IS NULL AND source_journal_revision IS NULL AND (
 (type='EXTRACT_MEMORIES' AND source_goal_id IS NULL AND source_project_id IS NULL AND source_message_id IS NOT NULL AND source_message_role IS NOT NULL AND source_message_role='USER' AND prompt_version IS NOT NULL AND reconciliation_prompt_version IS NOT NULL AND model IS NOT NULL AND source_timezone IS NOT NULL AND source_locale IS NOT NULL AND source_memory_id IS NULL AND search_document_id IS NULL AND index_version IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL)
 OR
 (type='REINDEX_SEARCH_DOCUMENT' AND (num_nonnulls(source_memory_id,source_message_id,source_goal_id,source_project_id)=1 AND ((source_message_id IS NOT NULL AND source_message_role IS NOT NULL) OR (source_message_id IS NULL AND source_message_role IS NULL))) AND index_version IS NOT NULL AND search_document_id IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL AND prompt_version IS NULL AND reconciliation_prompt_version IS NULL AND model IS NULL AND source_timezone IS NULL AND source_locale IS NULL AND candidate_count IS NULL AND outcome_summary IS NULL)
 OR
 (type='GENERATE_EMBEDDING' AND num_nonnulls(source_memory_id,source_goal_id,source_project_id)=1 AND source_message_id IS NULL AND source_message_role IS NULL AND search_document_id IS NOT NULL AND index_version IS NOT NULL AND target_document_revision IS NOT NULL AND target_document_revision>0 AND target_content_hash IS NOT NULL AND target_content_hash ~ '^[0-9a-f]{64}$' AND model IS NOT NULL AND embedding_dimensions IS NOT NULL AND embedding_dimensions=1536 AND embedding_version IS NOT NULL AND prompt_version IS NULL AND reconciliation_prompt_version IS NULL AND source_timezone IS NULL AND source_locale IS NULL AND candidate_count IS NULL AND outcome_summary IS NULL))) OR (type='EXTRACT_MEMORIES' AND source_message_id IS NULL AND source_message_role IS NULL AND source_journal_entry_id IS NOT NULL AND source_journal_entry_version_id IS NOT NULL AND source_journal_revision IS NOT NULL AND source_journal_revision>0 AND prompt_version IS NOT NULL AND reconciliation_prompt_version IS NOT NULL AND model IS NOT NULL AND source_timezone IS NOT NULL AND source_locale IS NOT NULL AND source_memory_id IS NULL AND source_goal_id IS NULL AND source_project_id IS NULL AND search_document_id IS NULL AND index_version IS NULL AND target_document_revision IS NULL AND target_content_hash IS NULL AND embedding_dimensions IS NULL AND embedding_version IS NULL));
COMMIT;
