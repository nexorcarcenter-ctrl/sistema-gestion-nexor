import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import { Sale } from "@/entities/Sale";
import { PaymentMethod } from "@/entities/PaymentMethod";
import { useCashRegister } from "../context/CashRegisterContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import CotizacionDelDia, { useCotizacion } from "./CotizacionDelDia";
import { fmtPesos } from "./creditFormat";

const selectClase = "w-full h-10 rounded-md border border-slate-200 bg-white px-2 text-sm";
const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Sacar productos de una venta ya hecha (va dentro del diálogo Editar
 * productos). El stock vuelve y el total baja. Si ya se había cobrado más que
 * el nuevo total, se elige cómo se devuelve la diferencia.
 */
export default function QuitarProductos({ venta, onClose, onListo }) {
  const { openRegister } = useCashRegister();
  const { data: metodos = [] } = useQuery({ queryKey: ["payment-methods", "activos"], queryFn: () => PaymentMethod.filter({ is_active: true }, "sort_order", 50) });
  const { data: cotizacion } = useCotizacion();
  const items = (() => { try { return JSON.parse(venta.items_json || "[]"); } catch { return []; } })();
  const [sacar, setSacar] = useState({});
  const [dev, setDev] = useState({ method_id: "", exchange_rate: "" });
  const [error, setError] = useState("");
  useEffect(() => { setDev((d) => ({ ...d, exchange_rate: d.exchange_rate || String(cotizacion?.venta || "") })); }, [cotizacion?.venta]);

  const cambiar = (i, n) => setSacar((s) => ({ ...s, [i]: Math.max(0, Math.min(Number(items[i].quantity), n)) }));
  const menos = redondear(items.reduce((s, l, i) => s + (sacar[i] ? Number(l.total) * sacar[i] / Number(l.quantity) : 0), 0));
  const nuevoTotal = redondear(Number(venta.total) - menos);
  const devolver = redondear(Number(venta.paid_amount || 0) - nuevoTotal);
  const quedaAlgo = items.some((l, i) => Number(l.quantity) - (sacar[i] || 0) > 0);
  const metodo = metodos.find((m) => String(m.id) === dev.method_id);
  const enDolares = metodo?.currency === "USD";
  const tc = enDolares ? parseFloat(dev.exchange_rate) || 0 : 1;
  const necesitaCaja = metodo && (metodo.type === "cash" || venta.payment_type !== "credito");

  const quitar = useMutation({
    mutationFn: (datos) => Sale.quitarProductos(venta.id, datos),
    onSuccess: (v) => { onListo?.(v); onClose(); },
    onError: (e) => setError(e.message),
  });

  const enviar = () => {
    setError("");
    const lista = Object.entries(sacar).filter(([, q]) => q > 0).map(([index, quantity]) => ({ index: Number(index), quantity }));
    if (!lista.length) return setError("Elegí qué sacar");
    if (!quedaAlgo) return setError("Para sacar todo, anulá la venta");
    if (devolver > 0.009) {
      if (!metodo) return setError("Elegí cómo se devuelve la plata");
      if (enDolares && !(tc > 0)) return setError("Poné el tipo de cambio");
      if (necesitaCaja && !openRegister) return setError("Abrí la caja para registrar la devolución");
    }
    quitar.mutate({ quitar: lista, devolucion: devolver > 0.009 ? { method_id: dev.method_id, exchange_rate: tc } : null, cash_register_id: openRegister?.id || null });
  };

  return (
    <>
      {error && <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm">{error}</div>}
      <p className="text-xs text-slate-500">Elegí cuánto sacar de cada producto. El stock vuelve al inventario.</p>
      <div className="space-y-2">
        {items.map((l, i) => (
          <div key={i} className={`flex items-center gap-2 border rounded-lg px-3 py-2 ${sacar[i] ? "border-red-200 bg-red-50/40" : "border-slate-200"}`}>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{l.product_name}</p>
              <p className="text-[11px] text-slate-500">Tiene {l.quantity} · {fmtPesos(l.unit_price)} c/u</p>
            </div>
            <span className="text-[11px] text-slate-500">Sacar</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => cambiar(i, (sacar[i] || 0) - 1)} className="p-1 rounded hover:bg-slate-100"><Minus className="h-3.5 w-3.5" /></button>
              <span className={`w-6 text-center text-sm ${sacar[i] ? "text-red-600 font-semibold" : ""}`}>{sacar[i] || 0}</span>
              <button type="button" onClick={() => cambiar(i, (sacar[i] || 0) + 1)} className="p-1 rounded hover:bg-slate-100"><Plus className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        ))}
      </div>
      {menos > 0 && (
        <div className="text-sm space-y-1 px-1">
          <div className="flex justify-between"><span className="text-slate-500">Total nuevo</span><b>{fmtPesos(nuevoTotal)}</b></div>
          {!quedaAlgo && <p className="text-xs text-red-600">No puede quedar vacía: para sacar todo, anulá la venta.</p>}
        </div>
      )}
      {menos > 0 && devolver > 0.009 && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2">Ya se cobró {fmtPesos(venta.paid_amount)}: hay que devolverle <b>{fmtPesos(devolver)}</b>.</p>
          <div className="grid grid-cols-2 gap-3">
            <div className={enDolares ? "" : "col-span-2"}>
              <Label>Cómo se devuelve</Label>
              <select value={dev.method_id} onChange={(e) => setDev((d) => ({ ...d, method_id: e.target.value }))} className={selectClase}>
                <option value="">Elegir…</option>
                {metodos.map((m) => <option key={m.id} value={String(m.id)}>{m.name}</option>)}
              </select>
              {necesitaCaja && <p className={`text-[11px] mt-1 ${openRegister ? "text-slate-400" : "text-red-600"}`}>{openRegister ? "Sale de la caja abierta de hoy" : "Hace falta abrir la caja"}</p>}
            </div>
            {enDolares && (
              <div>
                <Label>Tipo de cambio</Label>
                <Input type="number" min="0" step="0.01" value={dev.exchange_rate} onChange={(e) => setDev((d) => ({ ...d, exchange_rate: e.target.value }))} />
                <CotizacionDelDia valorActual={dev.exchange_rate} onUsar={(v) => setDev((d) => ({ ...d, exchange_rate: String(v) }))} />
              </div>
            )}
          </div>
        </div>
      )}
      {menos > 0 && devolver <= 0.009 && venta.payment_type === "credito" && (
        <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
          Pasa a deber {fmtPesos(Math.max(0, nuevoTotal - Number(venta.paid_amount || 0)))}.{venta.ship_cod ? " Reimprimí la etiqueta: cambia el monto del contra reembolso." : ""}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button className="bg-red-600 hover:bg-red-700" onClick={enviar} disabled={quitar.isPending || !menos || !quedaAlgo}>
          {quitar.isPending ? "Guardando…" : `Sacar ${fmtPesos(menos)}`}
        </Button>
      </div>
    </>
  );
}
