import { request } from './api';

export type SentimentLabel = 'positive' | 'negative' | 'neutral';

export interface SentimentResult {
  label: SentimentLabel;
  confidence: number;
  score: number;
  scope: string;
  model: string;
  processed_at: string;
}

export interface EntityMention {
  symbol: string;
  company_name: string;
  exchange: string;
  role: 'primary' | 'mentioned';
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  provider: string;
  url: string;
  published_at: string;
  retrieved_at: string;
  category: string;
  market: string;
  entities: EntityMention[];
  sentiment: SentimentResult;
}

export interface ProviderInfo {
  id: string;
  name: string;
  status: 'active' | 'configured' | 'not_configured';
  delivery: string;
  coverage: string[];
  note: string;
}

export interface ProvidersStatusResponse {
  evaluated_at: string;
  delivery_mode: string;
  cache_ttl_seconds: number;
  sentiment_model: {
    id: string;
    methodology: string;
  };
  providers: ProviderInfo[];
}

export interface TrendingNewsResponse {
  retrieved_at: string;
  delivery_mode: string;
  cached: boolean;
  deduped_removed: number;
  count: number;
  articles: NewsArticle[];
}

export interface StockInNewsRow {
  symbol: string;
  company_name: string;
  exchange: string;
  market: string;
  mentions: number;
  distinct_articles: number;
  latest_published_at: string;
  positive_count: number;
  negative_count: number;
  neutral_count: number;
  net_sentiment_score: number;
  price: number | null;
  change_pct: number | null;
  volume: number | null;
  currency: string;
  headlines: string[];
}

export interface StocksInNewsResponse {
  retrieved_at: string;
  cached: boolean;
  disclaimer: string;
  count: number;
  stocks: StockInNewsRow[];
}

export interface CorporateEventItem {
  id: string;
  symbol: string;
  company_name: string;
  exchange: string;
  event_type: string;
  title: string;
  filing_date: string;
  source: string;
  url: string;
}

export interface NewsImpactWindow {
  article_id: string;
  title: string;
  published_at: string;
  sentiment: SentimentLabel;
  close_before: number | null;
  close_after: number | null;
  window_return_pct: number | null;
  volume_ratio: number | null;
}

export interface CompanyIntelligenceResponse {
  symbol: string;
  company_name: string;
  exchange: string;
  market: string;
  retrieved_at: string;
  cached: boolean;
  snapshot: {
    symbol: string;
    price: number | null;
    change_pct: number | null;
    volume: number | null;
    currency: string;
  } | null;
  sentiment_summary: {
    positive: number;
    negative: number;
    neutral: number;
    total: number;
  };
  related_companies: { symbol: string; mentions: number }[];
  articles: NewsArticle[];
  corporate_events: CorporateEventItem[];
  impact_windows: NewsImpactWindow[];
  correlation_disclaimer: string;
}

export interface CorporateEventsResponse {
  symbol: string;
  retrieved_at: string;
  count: number;
  events: CorporateEventItem[];
}

export async function fetchIntelligenceProviders(): Promise<ProvidersStatusResponse> {
  return request<ProvidersStatusResponse>('/api/v1/intelligence/providers');
}

export async function fetchTrendingNews(params: {
  market?: string;
  category?: string;
  q?: string;
}): Promise<TrendingNewsResponse> {
  const sp = new URLSearchParams();
  if (params.market) sp.set('market', params.market);
  if (params.category) sp.set('category', params.category);
  if (params.q) sp.set('q', params.q);
  return request<TrendingNewsResponse>(`/api/v1/intelligence/trending?${sp.toString()}`);
}

export async function fetchStocksInNews(params: {
  market?: string;
  sort?: string;
}): Promise<StocksInNewsResponse> {
  const sp = new URLSearchParams();
  if (params.market) sp.set('market', params.market);
  if (params.sort) sp.set('sort', params.sort);
  return request<StocksInNewsResponse>(`/api/v1/intelligence/stocks-in-news?${sp.toString()}`);
}

export async function fetchCompanyIntelligence(symbol: string): Promise<CompanyIntelligenceResponse> {
  return request<CompanyIntelligenceResponse>(
    `/api/v1/intelligence/company?symbol=${encodeURIComponent(symbol)}`,
  );
}

export async function fetchCorporateEvents(symbol: string): Promise<CorporateEventsResponse> {
  return request<CorporateEventsResponse>(
    `/api/v1/intelligence/events?symbol=${encodeURIComponent(symbol)}`,
  );
}
