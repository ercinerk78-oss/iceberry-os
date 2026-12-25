import type { Prisma } from "@prisma/client";

export const appointmentCardInclude = {
  lead: { select: { id: true, fullName: true, city: true, phone: true, email: true, source: true, description: true, investmentBudget: true, requestedConcept: true, leadCategory: true } },
} satisfies Prisma.LeadAppointmentInclude;

export type AppointmentCardRecord = Prisma.LeadAppointmentGetPayload<{ include: typeof appointmentCardInclude }>;

export function appointmentPhoneHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
