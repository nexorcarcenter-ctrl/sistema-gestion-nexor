import { BaseEntity, apiFetch } from "./base.js";

export class Sale extends BaseEntity {
  static get _entity() { return "sales"; }

  // Venta directa de contado: venta, stock y pagos de la caja en una sola transacción
  static async registrarContado(datos) {
    return apiFetch("/api/sales/direct", { method: "POST", body: JSON.stringify(datos) });
  }

  // Corregir (o agregar) el envío a domicilio de una venta
  static async guardarEnvio(id, envio) {
    return apiFetch(`/api/sales/${id}/envio`, { method: "PUT", body: JSON.stringify(envio) });
  }

  // Agregar productos a una venta ya hecha: { items, pagos, cash_register_id }
  static async agregarProductos(id, datos) {
    return apiFetch(`/api/sales/${id}/items`, { method: "POST", body: JSON.stringify(datos) });
  }

  // Sacar productos: { quitar: [{ index, quantity }], devolucion, cash_register_id }
  static async quitarProductos(id, datos) {
    return apiFetch(`/api/sales/${id}/items/remove`, { method: "POST", body: JSON.stringify(datos) });
  }

  // Anular: devuelve el stock y deshace los cobros; la venta queda como anulada
  static async anular(id, motivo) {
    return apiFetch(`/api/sales/${id}/cancel`, { method: "POST", body: JSON.stringify({ motivo }) });
  }
}
