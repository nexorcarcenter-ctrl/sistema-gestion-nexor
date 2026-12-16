import moment from "moment";

// Plazos que se pueden elegir en la ficha del producto (en meses; 0 = sin garantía)
export const OPCIONES_GARANTIA = [
  [0, "Sin garantía"],
  [3, "3 meses"],
  [6, "6 meses"],
  [12, "1 año"],
];

export const textoGarantia = (meses) => {
  const m = Number(meses) || 0;
  if (!m) return "Sin garantía";
  if (m % 12 === 0) return m === 12 ? "1 año" : `${m / 12} años`;
  return m === 1 ? "1 mes" : `${m} meses`;
};

// Vence el mismo día, N meses después de la compra
export const venceGarantia = (fechaVenta, meses) => moment(fechaVenta).add(Number(meses) || 0, "months");

// Las líneas de una venta que tienen garantía
export const itemsConGarantia = (items) => (items || []).filter((i) => Number(i.warranty_months) > 0);
