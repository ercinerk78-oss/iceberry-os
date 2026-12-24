export type ComparisonProduct = { id: string; name: string; sku: string; unit: string };
export type StockComparisonStatus = "MATCH" | "MORE" | "LESS" | "NOT_COUNTED";
export function compareStockCount(products: ComparisonProduct[], items: { productId: string; countedQuantity: number | null }[], stocks: { productId: string; quantity: number }[]) {
  const counted = new Map(items.map(item => [item.productId, item.countedQuantity]));
  const current = new Map(stocks.map(stock => [stock.productId, stock.quantity]));
  return products.map(product => {
    const stock = current.get(product.id) ?? 0;
    const quantity = counted.get(product.id) ?? null;
    const difference = quantity == null ? null : Number((stock - quantity).toFixed(9));
    const status: StockComparisonStatus = difference == null ? "NOT_COUNTED" : difference === 0 ? "MATCH" : difference > 0 ? "MORE" : "LESS";
    return { ...product, stock, counted: quantity, difference, status };
  });
}
