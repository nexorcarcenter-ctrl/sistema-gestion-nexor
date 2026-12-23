import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Search, Minus, Plus, X } from "lucide-react";
import { Sale } from "@/entities/Sale";
import { Product } from "@/entities/Product";
import { PaymentMethod } from "@/entities/PaymentMethod";
import { useCashRegister } from "../context/CashRegisterContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CotizacionDelDia, { useCotizacion } from "./CotizacionDelDia";
import QuitarProductos from "./QuitarProductos";
import { fmtPesos } from "./creditFormat";

const selectClase = "w-full h-10 rounded-md border border-slate-200 bg-white px-2 text-sm";
const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Agregar productos a una venta ya hecha (el cliente pide algo más antes de
 * que salga el pedido). Van a la misma venta: la etiqueta, el recibo y la
 * garantía salen con todo junto.
 *
 * - Venta de contado: lo agregado se cobra ahora (entra en la caja abierta).
 * - Venta a crédito / contra reembolso: lo agregado queda debiendo (sube lo
 *   que cobra la agencia o lo que figura en Cuentas a cobrar) o se cobra ahora.
 */
export default function AgregarProductosDialog({ venta, abierto, onClose, onAgregado, puedeQuitar = false }) {
  const [modo, setModo] = useState("agregar");
  const { openRegister } = useCashRegister();
  const { data: productos = [] } = useQuery({ queryKey: ["products", "activos"], queryFn: () => Product.filter({ is_active: true }, "name", 500), enabled: abierto });
  const { data: metodos = [] } = useQuery({ queryKey: ["payment-methods", "activos"], queryFn: () => PaymentMethod.filter({ is_active: true }, "sort_order", 50), enabled: abierto });
  const { data: cotizacion } = useCotizacion();
  const esCredito = venta?.payment_type === "credito";

  const [lineas, setLineas] = useState([]);
  const [buscar, setBuscar] = useState("");
  const [pagaAhora, setPagaAhora] = useState(!esCredito);
  const [pago, setPago] = useState({ method_id: "", amount: "", exchange_rate: "" });
  const [error, setError] = useState("");

  useEffect(() => {
    if (!abierto) return;
    setLineas([]); setBuscar(""); setError(""); setModo("agregar");
    setPagaAhora(!esCredito);
    setPago({ method_id: "", amount: "", exchange_rate: String(cotizacion?.venta || "") });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  const total = redondear(lineas.reduce((s, l) => s + l.quantity * (parseFloat(l.unit_price) || 0), 0));
  const metodo = metodos.find((m) => String(m.id) === pago.method_id);
  const enDolares = metodo?.currency === "USD";
  const tc = enDolares ? (parseFloat(pago.exchange_rate) || 0) : 1;
  // Con un monto escrito se usa ese (puede ser más, y vuelve vuelto); si no, el total
  const monto = pago.amount === "" ? (enDolares ? (tc > 0 ? redondear(total / tc) : 0) : total) : (parseFloat(pago.amount) || 0);
  const enPesos = redondear(monto * tc);
  const esEfectivo = metodo?.type === "cash";

  const agregar = useMutation({
    mutationFn: (datos) => Sale.agregarProductos(venta.id, datos),
    onSuccess: (v) => { onAgregado?.(v); onClose(); },
    onError: (e) => setError(e.message),
  });

  if (!venta) return null;

  const q = buscar.toLowerCase().trim();
  const encontrados = q ? productos.filter((p) => p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q)).slice(0, 8) : [];
  const sumar = (p) => {
    setLineas((ls) => {
      const ya = ls.find((l) => l.product_id === String(p.id));
      if (ya) return ls.map((l) => (l === ya ? { ...l, quantity: l.quantity + 1 } : l));
      return [...ls, { product_id: String(p.id), product_name: p.name, sku: p.sku || "", quantity: 1, unit_price: String(p.unit_price || 0), stock: Number(p.stock_quantity) || 0 }];
    });
    setBuscar("");
  };
  const cambiar = (i, k, v) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const cantidad = (i, n) => (n <= 0 ? setLineas((ls) => ls.filter((_, j) => j !== i)) : cambiar(i, "quantity", n));

  const enviar = () => {
    setError("");
    if (!lineas.length) return setError("Agregá al menos un producto");
    const datos = {
      items: lineas.map((l) => ({ product_id: l.product_id, product_name: l.product_name, sku: l.sku, quantity: l.quantity, unit_price: redondear(l.unit_price) })),
      pagos: [],
      cash_register_id: openRegister?.id || null,
    };
    if (pagaAhora && total > 0) {
      if (!metodo) return setError("Elegí la forma de pago");
      if (enDolares && !(tc > 0)) return setError("Poné el tipo de cambio");
      if (!esCredito && enPesos < total - 0.009) return setError(`Falta cobrar ${fmtPesos(total - enPesos)}`);
      if (esCredito && enPesos > total + 0.009) return setError(`No puede superar lo agregado (${fmtPesos(total)})`);
      if ((esEfectivo || !esCredito) && !openRegister) return setError("Para cobrar tiene que haber una caja abierta hoy");
      datos.pagos = [{ method_id: String(metodo.id), amount: monto, exchange_rate: tc }];
    }
    agregar.mutate(datos);
  };

  const saldoActual = redondear(Number(venta.total) - Number(venta.paid_amount || 0));

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Editar productos de {venta.sale_number}</DialogTitle></DialogHeader>
        {puedeQuitar && (
          <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1">
            {[["agregar", "Agregar"], ["quitar", "Sacar"]].map(([k, t]) => (
              <button key={k} type="button" onClick={() => setModo(k)} className={`py-1.5 text-sm rounded-md ${modo === k ? "bg-white shadow-sm font-semibold text-slate-900" : "text-slate-500"}`}>{t}</button>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-500">
          Queda todo en esta misma venta, con el mismo número. Después reimprimí la etiqueta{venta.shipping ? "" : " o el recibo"}: sale con el pedido como quedó.
        </p>
        {modo === "quitar" ? <QuitarProductos venta={venta} onClose={onClose} onListo={onAgregado} /> : <>
        {error && <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm">{error}</div>}

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input autoFocus className="pl-9" placeholder="Buscar producto por nombre o código…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          {encontrados.length > 0 && (
            <div className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
              {encontrados.map((p) => (
                <button key={p.id} type="button" onClick={() => sumar(p)} className="w-full text-left px-3 py-2 hover:bg-slate-50 flex justify-between gap-3 text-sm">
                  <span className="truncate">{p.name}{p.sku ? <span className="text-slate-400"> · {p.sku}</span> : null}</span>
                  <span className="shrink-0 text-slate-500">{fmtPesos(p.unit_price)} · stock {Number(p.stock_quantity) || 0}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {lineas.length > 0 && (
          <div className="space-y-2">
            {lineas.map((l, i) => (
              <div key={l.product_id} className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{l.product_name}</p>
                  {l.quantity > l.stock && <p className="text-[11px] text-amber-600">Stock: {l.stock}</p>}
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => cantidad(i, l.quantity - 1)} className="p-1 rounded hover:bg-slate-100"><Minus className="h-3.5 w-3.5" /></button>
                  <span className="w-6 text-center text-sm">{l.quantity}</span>
                  <button type="button" onClick={() => cantidad(i, l.quantity + 1)} className="p-1 rounded hover:bg-slate-100"><Plus className="h-3.5 w-3.5" /></button>
                </div>
                <Input type="number" min="0" step="0.01" value={l.unit_price} onChange={(e) => cambiar(i, "unit_price", e.target.value)} className="w-24 h-8 text-sm" />
                <button type="button" onClick={() => cantidad(i, 0)} title="Quitar" className="p-1 text-slate-300 hover:text-red-600"><X className="h-4 w-4" /></button>
              </div>
            ))}
            <div className="flex justify-between text-sm font-semibold px-1">
              <span>Agregado</span><span>{fmtPesos(total)}</span>
            </div>
          </div>
        )}

        {lineas.length > 0 && total > 0 && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            {esCredito ? (
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setPagaAhora(false)} className={`rounded-lg border px-3 py-2 text-sm ${!pagaAhora ? "border-[#E8461E] bg-[#E8461E]/5 font-semibold" : "border-slate-200"}`}>Queda debiendo</button>
                <button type="button" onClick={() => setPagaAhora(true)} className={`rounded-lg border px-3 py-2 text-sm ${pagaAhora ? "border-[#E8461E] bg-[#E8461E]/5 font-semibold" : "border-slate-200"}`}>Paga ahora</button>
              </div>
            ) : null}
            {esCredito && !pagaAhora && (
              <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                Pasa a deber {fmtPesos(saldoActual + total)}.{" "}
                {venta.ship_cod ? "La etiqueta va a decir CONTRA REEMBOLSO por ese monto: reimprimila." : "Queda en Cuentas a cobrar."}
              </p>
            )}
            {pagaAhora && (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <Label>Forma de pago</Label>
                  <select value={pago.method_id} onChange={(e) => setPago((p) => ({ ...p, method_id: e.target.value, amount: "" }))} className={selectClase}>
                    <option value="">Elegir…</option>
                    {metodos.map((m) => <option key={m.id} value={String(m.id)}>{m.name}</option>)}
                  </select>
                  {!esCredito && <p className="text-[11px] mt-1 text-slate-400">La venta es de contado: lo agregado se cobra ahora y entra en la caja de hoy.</p>}
                </div>
                <div>
                  <Label>Monto ({enDolares ? "US$" : "$"})</Label>
                  <Input type="number" min="0" step="0.01" value={pago.amount} placeholder={String(monto || "")} onChange={(e) => setPago((p) => ({ ...p, amount: e.target.value }))} />
                  {!esCredito && enPesos > total + 0.009 && <p className="text-[11px] mt-1 text-slate-500">Vuelto: {fmtPesos(enPesos - total)}</p>}
                </div>
                {enDolares && (
                  <div>
                    <Label>Tipo de cambio</Label>
                    <Input type="number" min="0" step="0.01" value={pago.exchange_rate} onChange={(e) => setPago((p) => ({ ...p, exchange_rate: e.target.value }))} />
                    <CotizacionDelDia valorActual={pago.exchange_rate} onUsar={(v) => setPago((p) => ({ ...p, exchange_rate: String(v) }))} />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button className="bg-[#E8461E] hover:bg-[#c73a15]" onClick={enviar} disabled={agregar.isPending || !lineas.length}>
            {agregar.isPending ? "Guardando…" : `Agregar ${fmtPesos(total)}`}
          </Button>
        </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
