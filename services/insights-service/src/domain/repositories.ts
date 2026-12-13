import {
  DailyTrendItem,
  DocumentType,
  SummaryInsightsDto,
  TopVendorItem
} from "./insights";

export interface InsightsRepository {
  getSummary(): Promise<SummaryInsightsDto>;
  getTypeCounts(): Promise<Map<DocumentType, number>>;
  getDailyCountsSince(sinceIso: string): Promise<Map<string, Omit<DailyTrendItem, "date">>>;
  getTopVendors(limit: number): Promise<TopVendorItem[]>;
}
