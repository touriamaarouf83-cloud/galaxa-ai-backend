export const GALAXA_STOCK_MIME =
  "application/x-galaxa-stock-media";

export function readGalaxaStockDrop(event) {
  try {
    const raw = event.dataTransfer?.getData(
      GALAXA_STOCK_MIME
    );

    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
