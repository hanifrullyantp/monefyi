export * from './profileCore.ts';
import { semanticSearch, type SemanticSearchResult } from './semanticSearch.ts';

/**
 * Enrich Context Pack dengan hasil semantic search untuk retrieval konteks
 * yang lebih akurat. Dipanggil sebelum buildContextPack untuk menambahkan
 * relevant knowledge dari agent_embeddings.
 */
export async function enrichContextPackWithSemantic(
  opts: {
    orgId: string;
    query: string;
    accessToken: string;
    contentType?: string;
    limit?: number;
    threshold?: number;
  },
): Promise<{ semanticContext: SemanticSearchResult[]; error?: string }> {
  try {
    const results = await semanticSearch({
      orgId: opts.orgId,
      query: opts.query,
      contentType: opts.contentType,
      limit: opts.limit ?? 5,
      threshold: opts.threshold ?? 0.7,
      accessToken: opts.accessToken,
    });
    return { semanticContext: results };
  } catch (error) {
    return {
      semanticContext: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
