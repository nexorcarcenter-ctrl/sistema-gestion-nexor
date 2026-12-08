import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { PurchaseOrder } from "@/entities/PurchaseOrder";
import { PaymentMethod } from "@/entities/PaymentMethod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CotizacionDelDia, { useCotizacion } from "./CotizacionDelDia";
import MediosDePago, { errorMedios, lineasFinales, mediosParaEnviar } from "./MediosDePago";
import { fmtMoneda, fmtFecha } from "./purchaseFormat";
import moment from "moment";

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Reparte un monto entre las compras, de la que vence antes a la que vence después
function repartir(compras, monto) {
  let falta = redondear(monto);
  const r = {};
  for (const c of compras) {
    const parte = redondear(Math.min(Math.max(falta, 0), c.saldo));
    r[c.id] = parte;
    falta = redondear(falta - parte);
  }
  return r;
}

/**
 * Pagarle al proveedor un monto, en una moneda, que se descuenta de sus
 * compras a crédito. Por defecto cubre primero la que vence antes; también se
 * puede elegir cuánto va a cada compra.
 *
 * deudas: las compras a crédito con saldo de este proveedor (de /debts).
 */
export default function PagoProveedorDialog({ proveedor, deudas = [], onClose, onPagado }) {
  const { data: metodos = [] } = useQuery({ queryKey: ["payment-methods"], queryFn: () => PaymentMethod.list("name", 50) });
  const { data: cotizacion } = useCotizacion();
  const monedas = useMemo(() => [...new Set(deudas.map((d) => (d.currency === "USD" ? "USD" : "UYU")))], [deudas]);
  const [moneda, setMoneda] = useState("UYU");
  const [monto, setMonto] = useState("");
  const [manual, setManual] = useState(false);
  const [asignado, setAsignado] = useState({});
  const [fecha, setFecha] = useState(moment().format("YYYY-MM-DD"));
  const [tc, setTc] = useState("");
  const [notas, setNotas] = useState("");
  const [medios, setMedios] = useState([{ method_id: "", amount: "" }]);
  const [error, setError] = useState("");

  const compras = useMemo(
    () => deudas.filter((d) => (d.currency === "USD" ? "USD" : "UYU") === moneda),
    [deudas, moneda]
  );
  const deuda = redondear(compras.reduce((s, c) => s + c.saldo, 0));

  const reiniciar = (m) => {
    const lista = deudas.filter((d) => (d.currency === "USD" ? "USD" : "UYU") === m);
    const total = redondear(lista.reduce((s, c) => s + c.saldo, 0));
    setMoneda(m);
    // El monto arranca vacío: hay que escribir cuánto se paga
    setMonto("");
    setAsignado({});
    setMedios([{ method_id: "", amount: "" }]);
  };

  useEffect(() => {
    if (!proveedor) return;
    setError("");
    setManual(false);
    setFecha(moment().format("YYYY-MM-DD"));
    setNotas("");
    setTc(String(cotizacion?.venta || ""));
    reiniciar(monedas.includes("UYU") ? "UYU" : monedas[0] || "UYU");
  // Solo al abrir: después manda lo que se escriba
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proveedor?.id]);

  const pagar = useMutation({
    mutationFn: (datos) => PurchaseOrder.pagarProveedor(proveedor.id, datos),
    onSuccess: (r) => { onPagado?.(r); onClose(); },
    onError: (e) => setError(e.message),
  });

  if (!proveedor) return null;

  const repartoAuto = repartir(compras, parseFloat(monto) || 0);
  const reparto = manual ? asignado : repartoAuto;
  const total = manual
    ? redondear(compras.reduce((s, c) => s + (parseFloat(asignado[c.id]) || 0), 0))
    : redondear(parseFloat(monto) || 0);
  const tcNum = moneda === "USD" ? parseFloat(tc) || 0 : 1;

  const enviar = () => {
    setError("");
    if (!(total > 0)) return setError("Poné cuánto se paga");
    if (total > deuda + 0.009) return setError(`No puede superar lo que se le debe (${fmtMoneda(deuda, moneda)})`);
    if (manual) {
      const pasada = compras.find((c) => (parseFloat(asignado[c.id]) || 0) > c.saldo + 0.009);
      if (pasada) return setError(`A ${pasada.po_number} se le deben ${fmtMoneda(pasada.saldo, moneda)}`);
    }
    if (moneda === "USD" && !(tcNum > 0)) return setError("Poné el tipo de cambio del día del pago");
    const errMedios = errorMedios(medios, total, moneda);
    if (errMedios) return setError(errMedios);
    pagar.mutate({
      currency: moneda,
      payment_date: fecha,
      exchange_rate: tcNum,
      notes: notas,
      pagos: mediosParaEnviar(lineasFinales(medios, total)),
      asignaciones: compras
        .map((c) => ({ purchase_id: c.id, amount: redondear(reparto[c.id]) }))
        .filter((a) => a.amount > 0),
    });
  };

  return (
    <Dialog open={!!proveedor} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Pagar a {proveedor.name}</DialogTitle></DialogHeader>

        {monedas.length > 1 && (
          <div className="flex gap-1 bg-slate-100 rounded-lg p-1 w-fit">
            {monedas.map((m) => (
              <button key={m} onClick={() => reiniciar(m)} className={`px-3 py-1.5 text-sm rounded-md ${moneda === m ? "bg-white shadow-sm font-medium text-slate-900" : "text-slate-500"}`}>
                Deuda en {m === "USD" ? "dólares" : "pesos"}
              </button>
            ))}
          </div>
        )}

        <div className="flex justify-between items-center bg-slate-50 rounded-lg p-3 text-sm">
          <span className="text-slate-500">Se le debe</span>
          <span className="font-semibold text-red-600">{fmtMoneda(deuda, moneda)}</span>
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm">{error}</div>}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Monto a pagar ({moneda === "USD" ? "US$" : "$"})</Label>
            {manual
              ? <div className="h-10 flex items-center px-3 rounded-md bg-slate-50 text-sm font-medium">{fmtMoneda(total, moneda)}</div>
              : <Input type="number" min="0" step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="0" autoFocus />}
            {!manual && <button type="button" onClick={() => setMonto(String(deuda))} className="text-[11px] text-[#E8461E] hover:underline mt-1">Pagar todo ({fmtMoneda(deuda, moneda)})</button>}
          </div>
          <div>
            <Label>Fecha del pago</Label>
            <Input type="date" value={fecha} max={moment().format("YYYY-MM-DD")} onChange={(e) => setFecha(e.target.value)} />
          </div>
          {moneda === "USD" && (
            <div className="col-span-2">
              <Label>Tipo de cambio del día del pago</Label>
              <Input type="number" min="0" step="0.01" value={tc} onChange={(e) => setTc(e.target.value)} />
              <CotizacionDelDia valorActual={tc} onUsar={(v) => setTc(String(v))} />
              {tcNum > 0 && <p className="text-xs text-slate-600 mt-1">= {fmtMoneda(redondear(total * tcNum), "UYU")} de gasto en pesos</p>}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <Label>A qué compras va</Label>
            <button
              type="button"
              className="text-xs text-[#E8461E] hover:underline"
              onClick={() => {
                if (!manual) setAsignado(Object.fromEntries(compras.map((c) => [c.id, String(repartoAuto[c.id] || "")])));
                else setMonto(String(total));
                setManual(!manual);
              }}
            >
              {manual ? "Repartir solo" : "Elegir cuánto va a cada una"}
            </button>
          </div>
          {!manual && <p className="text-[11px] text-slate-400 mb-1">Se descuenta primero de la que vence antes</p>}
          <div className="divide-y border rounded-md">
            {compras.map((c) => {
              const vencida = c.dias_para_vencer != null && c.dias_para_vencer < 0;
              const parte = redondear(reparto[c.id]);
              return (
                <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-xs">{c.po_number}</p>
                    <p className={`text-[11px] ${vencida ? "text-red-600" : "text-slate-500"}`}>
                      {c.due_date ? `${vencida ? "Venció" : "Vence"} el ${fmtFecha(c.due_date)}` : fmtFecha(c.order_date)} · debe {fmtMoneda(c.saldo, moneda)}
                    </p>
                  </div>
                  {manual ? (
                    <Input type="number" min="0" step="0.01" value={asignado[c.id] ?? ""} onChange={(e) => setAsignado((a) => ({ ...a, [c.id]: e.target.value }))} className="w-32 shrink-0" />
                  ) : (
                    <div className="text-right shrink-0">
                      <p className={`font-medium ${parte > 0 ? "text-slate-900" : "text-slate-300"}`}>{fmtMoneda(parte, moneda)}</p>
                      {parte > 0 && <p className="text-[11px] text-slate-400">{parte >= c.saldo - 0.009 ? "queda saldada" : `queda debiendo ${fmtMoneda(redondear(c.saldo - parte), moneda)}`}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <Label>¿Cómo se pagó?</Label>
          <MediosDePago metodos={metodos} lineas={medios} onChange={setMedios} total={total} moneda={moneda} />
        </div>
        <div>
          <Label>Nota (opcional)</Label>
          <Input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="N° de transferencia, cheque…" />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button className="bg-[#E8461E] hover:bg-[#c73a15]" onClick={enviar} disabled={pagar.isPending || !(total > 0)}>
            {pagar.isPending ? "Registrando…" : total > 0 ? `Registrar pago de ${fmtMoneda(total, moneda)}` : "Registrar pago"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
