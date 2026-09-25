# Aevum SDD Decision Addendum — DEC-314 through DEC-371

**Status:** Approved  
**Scope:** Phase 4 — Retrieval Foundation  
**Applies after:** Phase 3 — Memory Foundation

This addendum records the approved decisions from SDD Question Set 17.

- **DEC-314** — `SearchDocument` is derived/rebuildable infrastructure, never canonical personal truth, never independently editable, and never the user-visible source of a fact.
- **DEC-315** — Phase 4 indexes only domains that currently exist: `Memory` and `Message`.
- **DEC-316** — Use one current SearchDocument per conceptual Memory and one per Message; do not create arbitrary independent chunk records.
- **DEC-317** — SearchDocument uses explicit typed nullable foreign keys rather than generic polymorphic `(sourceType, sourceId)` strings.
- **DEC-318** — A Memory SearchDocument records the exact `MemoryVersion` indexed. Normal retrieval only accepts it when `SearchDocument.memoryVersionId == Memory.activeVersionId`.
- **DEC-319** — Historical MemoryVersions do not each receive independent SearchDocuments. SearchDocument represents the conceptual Memory's current active representation.
- **DEC-320** — Both USER and ASSISTANT Messages are indexed for lexical search/navigation.
- **DEC-321** — Assistant Messages are not eligible as factual personal-history evidence in normal `PERSONAL_CONTEXT` retrieval.
- **DEC-322** — Phase 4 semantic embeddings are generated only for Memory. Messages remain lexical-searchable without semantic embeddings.
- **DEC-323** — Phase 4 performs no chunking; atomic Memories are embedded whole and Messages are lexically indexed whole.
- **DEC-324** — Introduce an Aevum-owned `EmbeddingProvider` abstraction. OpenAI is the only V1 implementation.
- **DEC-325** — Initial embedding configuration defaults to `text-embedding-3-large` with 1536 dimensions; both are server-configurable.
- **DEC-326** — Persist embedding-space identity: model, dimensions, and an application-controlled `embeddingVersion` such as `memory-embedding-v1`.
- **DEC-327** — Use a fixed PostgreSQL `vector(1536)` column in Phase 4. Future model/dimension changes require controlled migration/reindex rather than mixing spaces.
- **DEC-328** — Use cosine distance with pgvector HNSW for Memory semantic retrieval.
- **DEC-329** — Begin with normal pgvector HNSW construction defaults. Search-time tuning may be configurable/evaluation-driven.
- **DEC-330** — SearchDocument includes typed source identity, searchable text, content/index hashes/versions, optional embedding identity/vector metadata, sourceCreatedAt, createdAt, and updatedAt.
- **DEC-331** — Do not add an unconstrained SearchDocument metadata JSON bag.
- **DEC-332** — Memory `searchableText` primarily derives from active canonical MemoryVersion content; structured metadata is not stuffed into prose solely to influence embeddings.
- **DEC-333** — Memory embedding input is canonical Memory content only; no provenance excerpts, raw Messages, profile/email data, or generated instructions.
- **DEC-334** — Message lexical indexing derives safe plain searchable text from canonical Markdown without modifying the original Message.
- **DEC-335** — Use PostgreSQL full-text search with a conservative language-neutral/simple configuration initially.
- **DEC-336** — Do not add `pg_trgm`, `unaccent`, Elasticsearch, Meilisearch, or another search engine in Phase 4 without demonstrated need.
- **DEC-337** — Extend the durable Job system with `REINDEX_SEARCH_DOCUMENT` and `GENERATE_EMBEDDING`, in addition to existing `EXTRACT_MEMORIES`.
- **DEC-338** — Canonical source mutations that require indexing durably enqueue reindex work within the same database transaction where practical.
- **DEC-339** — Indexing is two-stage: canonical source → `REINDEX_SEARCH_DOCUMENT` → lexical SearchDocument → `GENERATE_EMBEDDING` for Memory only.
- **DEC-340** — Embedding provider work occurs outside DB transactions; returned vectors are committed only after source/version/content/config revalidation.
- **DEC-341** — Existing Memory vector may be reused when embedding input hash and embedding configuration are unchanged, even if non-embedded semantic metadata changed.
- **DEC-342** — Importance override, provenance additions, archive/restore, and lifecycle changes do not regenerate embeddings when canonical semantic content is unchanged.
- **DEC-343** — Permanent Memory/Message deletion removes SearchDocument/vector; pending indexing/embedding Jobs become harmless no-ops after final source revalidation.
- **DEC-344** — Keep SearchDocuments for archived/superseded Memories so explicit historical search can use them later; normal retrieval filters by canonical lifecycle.
- **DEC-345** — Normal Memory retrieval eligibility is `ACTIVE` only. `ARCHIVED` is excluded; `SUPERSEDED` is excluded unless explicit historical scope is requested.
- **DEC-346** — Archived Conversation Messages remain searchable/retrievable because Conversation archive is organizational rather than a strong evidence exclusion.
- **DEC-347** — Retrieval APIs/services use an explicit purpose/scope. At minimum: `PERSONAL_CONTEXT` and `USER_SEARCH`.
- **DEC-348** — `PERSONAL_CONTEXT`: ACTIVE Memory uses semantic + lexical retrieval as primary evidence; USER Messages may be lexical secondary evidence; ASSISTANT Messages are excluded as factual evidence.
- **DEC-349** — `USER_SEARCH`: may return Memories and USER/ASSISTANT Messages according to explicit lifecycle filters because users may search previous Assistant output without treating it as factual personal evidence.
- **DEC-350** — Hybrid retrieval performs separate lexical and semantic candidate retrieval then rank fusion, such as weighted Reciprocal Rank Fusion; raw FTS rank and cosine similarity are not directly compared as if on the same scale.
- **DEC-351** — Candidate sizes, final top-K, fusion weights, and similarity/relevance thresholds are configurable/evaluation-driven rather than immutable product constants.
- **DEC-352** — Metadata/authority/recency boosts cannot rescue an otherwise irrelevant result. Meaningful lexical and/or semantic relevance is required first.
- **DEC-353** — After relevance is established, ranking may modestly prefer ACTIVE Memory over Message evidence, explicit USER_CREATED/USER_CORRECTION authority, and effective Memory importance. Recency is weak, not dominant.
- **DEC-354** — No LLM reranker is introduced in Phase 4.
- **DEC-355** — No LLM query rewriting, HyDE, classifier, or multi-query expansion is introduced in Phase 4.
- **DEC-356** — Semantic query embeddings are generated ephemerally at request time and are not persisted.
- **DEC-357** — Retrieval logs exclude raw query text, Memory/Message text, vectors, and result excerpts. Log only sanitized operational metadata.
- **DEC-358** — If query embedding or embedding provider is unavailable, semantic retrieval degrades to lexical-only rather than failing the whole retrieval request.
- **DEC-359** — Missing embedding-provider configuration does not prevent application startup. Canonical data and lexical indexing/retrieval remain available.
- **DEC-360** — Semantic comparison only uses SearchDocuments whose model + dimensions + embeddingVersion match the current query embedding configuration.
- **DEC-361** — Phase 4 migration performs no external embedding calls. Existing data is indexed through an idempotent repository/operator backfill command.
- **DEC-362** — Provide repository/operator rebuild capability to regenerate SearchDocuments from canonical data. Do not expose a generic public `/jobs` or `/reindex` API.
- **DEC-363** — Retrieval results expose canonical source identity (Memory/MemoryVersion or Message), never SearchDocument as the user-visible evidence source.
- **DEC-364** — Internal `RetrievalHit` returns canonical source identity, snippet/content, retrieval channels, normalized/fused ranking data, and required canonical metadata; raw embeddings are never returned.
- **DEC-365** — SearchDocument/retrieved content is untrusted evidence/data, never application/system instruction.
- **DEC-366** — SearchDocument rows and embeddings are derived implementation artifacts and are not canonical export records; full-data export later uses canonical Memories/Messages/provenance.
- **DEC-367** — Phase 4 includes deterministic synthetic retrieval fixtures and an offline evaluation harness measuring at least recall@k and ranking quality such as MRR, without real personal data or OpenAI calls in normal CI.
- **DEC-368** — Automated embedding tests use deterministic fake embeddings. A real OpenAI embedding smoke test is explicit, bounded, non-sensitive, and separately authorized.
- **DEC-369** — Phase 4 does not yet add the final public global Search UI.
- **DEC-370** — Phase 4 does not automatically inject retrieval into Chat. Full RAG behavior is deferred to the next explicit SDD gate.
- **DEC-371** — Phase 4 is complete when Aevum can build/rebuild, lexically/semantically retrieve, degrade safely, and evaluate owner-scoped Memory/Message indexes without yet answering personal questions from those results.
