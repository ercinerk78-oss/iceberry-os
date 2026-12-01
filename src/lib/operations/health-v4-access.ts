export function healthPreviewScope(role: string, assignedBranchIds: string[]): string[] | null {
  if (["GENERAL_MANAGER", "OPERATIONS_MANAGER"].includes(role)) return null;
  if (role === "FRANCHISE_MANAGER") return [...new Set(assignedBranchIds)];
  throw new Error("Sağlık puanı test ekranı yalnızca yetkili merkez personeline açıktır.");
}
