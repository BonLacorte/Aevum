import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { SEARCH_ENV, readSearchEnvironment } from './config';
import { EMBEDDING_PROVIDER, OpenAIEmbeddingProvider } from './provider';
import { SearchIndexer } from './indexer';
import { SearchWorker } from './worker';
import { RetrievalService } from './retrieval';
import { PublicSearchService } from './public-search';
import { SearchController } from './controller';
import { CursorService } from '../core/cursor.service';
import { EnvironmentModule } from '../config/environment.module';
@Module({
  imports: [DatabaseModule, EnvironmentModule],
  controllers: [SearchController],
  providers: [
    PublicSearchService,
    CursorService,
    {
      provide: SEARCH_ENV,
      useFactory: () => readSearchEnvironment(process.env),
    },
    OpenAIEmbeddingProvider,
    { provide: EMBEDDING_PROVIDER, useExisting: OpenAIEmbeddingProvider },
    SearchIndexer,
    SearchWorker,
    RetrievalService,
  ],
  exports: [
    SearchIndexer,
    SearchWorker,
    RetrievalService,
    SEARCH_ENV,
    EMBEDDING_PROVIDER,
  ],
})
export class SearchModule {}
