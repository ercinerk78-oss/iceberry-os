import { Prisma } from "@prisma/client";
import { z } from "zod";
import { healthResult, scoreNumber, type HealthCriterionCode } from "./health-v4";

const count = z.number().int().nonnegative();
const rating = z.number().min(1).max(5);
const percentage = z.number().min(0).max(100);
export const manualHealthSchema = z.object({
  google: z.object({ stars: rating, reviews: count, target: count.positive() }).optional(),
  delivery: z.array(z.object({ name: z.string().trim().min(1).max(100), stars: rating, reviews: count.positive() })).min(1).max(20).optional(),
  complaints: z.object({ light: count, medium: count, critical: count, overdue: count, confirmed: z.literal(true) }).optional(),
  social: z.object({ planned: count.positive(), actual: count, quality: percentage, engagement: z.number().nonnegative(), reference: z.number().positive(), brand: percentage }).optional(),
  instagram: z.object({ previous: count.optional(), current: count }).optional(),
}).strict();
export type ManualHealthInputs = z.infer<typeof manualHealthSchema>;

export function calculateManualHealth(value: unknown) {
  const input = manualHealthSchema.parse(value);
  const waiting = (code: HealthCriterionCode) => healthResult(code, "WAITING_DATA", "Manuel veri bekleniyor.");
  const calculated = (code: HealthCriterionCode, score: Prisma.Decimal, raw: Record<string, unknown>, method: string) =>
    healthResult(code, "CALCULATED", "Girilen verilerle hesaplandı.", scoreNumber(score), raw, [], method);
  const d = (n: number) => new Prisma.Decimal(n);
  const cappedRatio = (actual: number, target: number) => Prisma.Decimal.min(1, d(actual).div(target));
  const google = input.google;
  const social = input.social;
  const complaints = input.complaints;
  const instagram = input.instagram;
  let growth: Prisma.Decimal | null = null;
  let instagramScore = new Prisma.Decimal(0);
  if (instagram?.previous !== undefined) {
    growth = d(instagram.current).minus(instagram.previous).div(Math.max(instagram.previous, 100)).mul(100);
    instagramScore = growth.lte(-5) ? d(0) : growth.lte(0) ? growth.plus(5).mul(10) : growth.lte(2) ? growth.mul(12.5).plus(50) : growth.lt(5) ? growth.minus(2).mul(25).div(3).plus(75) : d(100);
  }
  const platforms = input.delivery;
  const totalReviews = platforms?.reduce((sum, row) => sum.plus(row.reviews), d(0));
  return [
    google ? calculated("GOOGLE", d(google.stars).div(5).mul(75).plus(cappedRatio(google.reviews, google.target).mul(25)), google, "4.0-google-75-25") : waiting("GOOGLE"),
    platforms && totalReviews ? calculated("DELIVERY", platforms.reduce((sum, row) => sum.plus(d(row.stars).mul(row.reviews)), d(0)).div(totalReviews).minus(1).div(4).mul(100), { platforms }, "4.0-delivery-weighted-reviews") : waiting("DELIVERY"),
    complaints ? calculated("COMPLAINTS", d(100).minus(d(complaints.light).mul(5)).minus(d(complaints.medium).mul(15)).minus(d(complaints.critical).mul(35)).minus(d(complaints.overdue).mul(10)), complaints, "4.0-complaints-verified") : waiting("COMPLAINTS"),
    social ? calculated("SOCIAL", cappedRatio(social.actual, social.planned).mul(40).plus(d(social.quality).mul(.25)).plus(cappedRatio(social.engagement, social.reference).mul(20)).plus(d(social.brand).mul(.15)), social, "4.0-social-40-25-20-15") : waiting("SOCIAL"),
    instagram && growth !== null ? calculated("INSTAGRAM", instagramScore, { ...instagram, growth: growth.toString() }, "4.0-instagram-linear-floor-100") : waiting("INSTAGRAM"),
  ];
}
