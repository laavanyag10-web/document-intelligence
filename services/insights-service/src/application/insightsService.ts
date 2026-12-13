import {
  DOCUMENT_TYPES,
  DailyTrendItem,
  SummaryInsightsDto,
  TopVendorItem,
  TypeBreakdownItem
} from "../domain/insights";
import { InsightsRepository } from "../domain/repositories";

export class InsightsService {
  constructor(private readonly repo: InsightsRepository) {}

  async getSummary(): Promise<SummaryInsightsDto> {
    return this.repo.getSummary();
  }

  async getByType(): Promise<TypeBreakdownItem[]> {
    const counts = await this.repo.getTypeCounts();
    return DOCUMENT_TYPES.map((documentType) => ({
      documentType,
      count: counts.get(documentType) ?? 0
    }));
  }

  async getDaily(days: number = 30, now: Date = new Date()): Promise<DailyTrendItem[]> {
    const clampedDays = Math.max(1, Math.min(90, days));
    const endUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startUtc = new Date(endUtc.getTime() - (clampedDays - 1) * 86_400_000);
    const countsByDay = await this.repo.getDailyCountsSince(startUtc.toISOString());

    const series: DailyTrendItem[] = [];
    for (let i = 0; i < clampedDays; i += 1) {
      const dateStr = new Date(startUtc.getTime() + i * 86_400_000).toISOString().slice(0, 10);
      const entry = countsByDay.get(dateStr);
      series.push({
        date: dateStr,
        total: entry?.total ?? 0,
        completed: entry?.completed ?? 0,
        failed: entry?.failed ?? 0
      });
    }
    return series;
  }

  async getTopVendors(limit: number = 10): Promise<TopVendorItem[]> {
    const clampedLimit = Math.max(1, Math.min(50, limit));
    return this.repo.getTopVendors(clampedLimit);
  }
}
