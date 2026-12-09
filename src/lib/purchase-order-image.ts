export type PurchaseOrderImageCell = {
  x: number; y: number; width: number; height: number; text: string;
  fontSize: number; bold: boolean; align: "left" | "center" | "right";
  fill: string; border: boolean;
};
export type PurchaseOrderImage = {
  orderNumber: string; width: number; height: number; cells: PurchaseOrderImageCell[];
};
