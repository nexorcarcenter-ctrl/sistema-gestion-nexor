// Datos fijos para los envíos a domicilio

export const DEPARTAMENTOS = [
  "Montevideo", "Canelones", "Maldonado", "Artigas", "Cerro Largo", "Colonia", "Durazno",
  "Flores", "Florida", "Lavalleja", "Paysandú", "Río Negro", "Rivera", "Rocha", "Salto",
  "San José", "Soriano", "Tacuarembó", "Treinta y Tres",
];

// Sugerencias: se puede escribir cualquier otra
export const AGENCIAS = ["DAC", "UES", "Mirtrans", "Correo Uruguayo", "Turil", "Cadetería"];

export const ENVIO_VACIO = {
  activo: false, nombre: "", documento: "", telefono: "", direccion: "",
  departamento: "", localidad: "", agencia: "", bultos: 1, nota: "",
  contraReembolso: false,
  flete: "destino", fleteMonto: "",
};

// De las columnas ship_* de una venta al formulario
export const envioDeVenta = (v) => ({
  activo: true, nombre: v.ship_name || "", documento: v.ship_doc || "", telefono: v.ship_phone || "",
  direccion: v.ship_address || "", departamento: v.ship_department || "", localidad: v.ship_locality || "",
  agencia: v.ship_agency || "", bultos: Number(v.ship_packages) || 1, nota: v.ship_notes || "",
  contraReembolso: !!v.ship_cod,
  flete: v.ship_freight === "pago" ? "pago" : "destino",
  fleteMonto: Number(v.ship_freight_amount) > 0 ? String(Number(v.ship_freight_amount)) : "",
});

export const envioCompleto = (e) => !!(e.nombre?.trim() && e.direccion?.trim() && e.departamento?.trim());

// Lo que falta cobrar de una venta (0 si está paga)
export const saldoVenta = (v) => {
  if (!v || v.payment_type !== "credito") return 0;
  return Math.max(Math.round((Number(v.total) - Number(v.paid_amount || 0)) * 100) / 100, 0);
};

// Qué tiene que hacer la agencia con la plata, según la venta:
// "reembolso" cobra el saldo al entregar · "noCobrar" el cliente le paga a
// Nexor directo (transferencia) · "pagado" no queda nada por cobrar
export const cobroEnvio = (v) => {
  if (saldoVenta(v) <= 0) return "pagado";
  return v.ship_cod ? "reembolso" : "noCobrar";
};
