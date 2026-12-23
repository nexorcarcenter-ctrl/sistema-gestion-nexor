import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Credito } from "@/entities/Customer";
import { puede, rolDelToken } from "@/permissions";
import CobroDialog from "../components/CobroDialog";
import AgregarProductosDialog from "../components/AgregarProductosDialog";
import { fmtPesos, estadoCobro } from "../components/creditFormat";
import { fmtFecha } from "../components/purchaseFormat";
import { useNavigate } from "react-router-dom";
import { Sale } from "@/entities/Sale";
import { ArrowLeft, Printer, CreditCard, User, Wallet, X, ShieldCheck, CheckCircle2, Truck, Pencil, Tag, Ban, PackagePlus } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import EtiquetaEnvio from "../components/EtiquetaEnvio";
import EnvioForm from "../components/EnvioForm";
import { envioDeVenta, envioCompleto, saldoVenta, cobroEnvio, ENVIO_VACIO } from "../lib/envio";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import PolizaGarantia from "../components/PolizaGarantia";
import { itemsConGarantia } from "../lib/garantia";
import { imprimirDocumento } from "../lib/imprimir";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import StatusBadge from "../components/StatusBadge";
import SaleItemsTable from "../components/SaleItemsTable";
import { useLanguage } from "../context/LanguageContext";
import moment from "moment";

const fmt = (v) => `$${(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

export default function SaleDetail() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const urlParams = new URLSearchParams(window.location.search);
  const saleId = urlParams.get("id");
  // Recién registrada: se ofrece imprimir lo que corresponda
  const recienVendida = urlParams.get("nueva") === "1";

  const queryClient = useQueryClient();
  const [cobrando, setCobrando] = useState(false);
  const [error, setError] = useState("");
  const [editandoEnvio, setEditandoEnvio] = useState(null);
  const [anulando, setAnulando] = useState(false);
  const [agregando, setAgregando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const { data: sale, isLoading } = useQuery({ queryKey: ["sale", saleId], queryFn: () => Sale.get(saleId), enabled: !!saleId });
  const esCredito = sale?.payment_type === "credito";
  // Una venta a crédito se lee con sus cobros (y su id para poder borrarlos)
  const { data: credito } = useQuery({ queryKey: ["sale", saleId, "credito"], queryFn: () => Credito.venta(saleId), enabled: !!saleId && esCredito });
  const refrescar = () => ["sale", "receivables", "credit-customers", "credit-customer", "sales"].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
  const guardarEnvio = useMutation({
    mutationFn: (envio) => Sale.guardarEnvio(saleId, envio),
    onSuccess: () => { setEditandoEnvio(null); ["sale", "sales"].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] })); },
  });
  const anular = useMutation({
    mutationFn: () => Sale.anular(saleId, motivo),
    onSuccess: () => { setAnulando(false); setMotivo(""); refrescar(); ["cash-registers", "products", "stock-movements"].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] })); },
  });
  const borrarCobro = useMutation({
    mutationFn: (pagoId) => Credito.borrarCobro(saleId, pagoId),
    onSuccess: (actualizada) => { queryClient.setQueryData(["sale", saleId, "credito"], actualizada); refrescar(); },
    onError: (e) => setError(e.message),
  });
  if (isLoading) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#E8461E]" /></div>;
  if (!sale) return <div className="text-center py-12"><p className="text-slate-500">{t("saleNotFound")}</p></div>;

  const items = (() => { try { return JSON.parse(sale.items_json || "[]"); } catch { return []; } })();
  const hayGarantia = itemsConGarantia(items).length > 0;
  const pagosVenta = (() => { try { return JSON.parse(sale.payments_json || "[]"); } catch { return []; } })();
  const v = credito || sale;
  const saldo = Math.round((Number(v.total) - Number(v.paid_amount || 0)) * 100) / 100;
  const estado = estadoCobro(v);
  // La etiqueta usa lo cobrado al día (credito trae los cobros recientes)
  const ventaActual = { ...sale, ...(credito || {}) };
  const conEnvio = !!sale.shipping;
  const anulada = sale.status === "cancelled";
  // El cliente pide algo más: se suma a la misma venta (no las de una orden de servicio)
  const puedeAgregar = !anulada && sale.sale_type !== "with_service";
  const puedeAnular = !anulada && sale.sale_type !== "with_service" && puede(rolDelToken(), "anularVentas");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)}><ArrowLeft className="h-5 w-5" /></Button>
        <div className="flex-1 min-w-[12rem]">
          <div className="flex items-center gap-3"><h1 className="text-2xl font-bold text-slate-900">{sale.sale_number}</h1><StatusBadge status={sale.status} /></div>
          <p className="text-sm text-slate-500">{moment(sale.sale_date || sale.createdAt).format("D [de] MMMM [de] YYYY, HH:mm")}</p>
        </div>
        {puedeAgregar && (
          <Button variant="outline" onClick={() => setAgregando(true)}><PackagePlus className="h-4 w-4 mr-2" />Editar productos</Button>
        )}
        {conEnvio && (
          <Button variant="outline" onClick={() => imprimirDocumento("etiqueta", "100mm 150mm")}><Tag className="h-4 w-4 mr-2" />Imprimir etiqueta</Button>
        )}
        {/* Siempre se puede imprimir: sin productos con garantía sale con renglones para completar a mano */}
        <Button variant="outline" onClick={() => imprimirDocumento("garantia", "A4")}><ShieldCheck className="h-4 w-4 mr-2" />Imprimir garantía</Button>
        <Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4 mr-2" />{t("printReceipt")}</Button>
        {puedeAnular && (
          <Button variant="outline" className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setAnulando(true)}><Ban className="h-4 w-4 mr-2" />Anular venta</Button>
        )}
      </div>
      {anulada && (
        <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800">
          <Ban className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p><b>Venta anulada</b>{sale.cancelled_at ? ` el ${moment(sale.cancelled_at).format("DD/MM/YYYY [a las] HH:mm")}` : ""}{sale.cancelled_by ? ` por ${sale.cancelled_by}` : ""}.</p>
            {sale.cancel_reason && <p>Motivo: {sale.cancel_reason}</p>}
            <p className="text-xs text-red-700/80 mt-0.5">El stock volvió al inventario y la plata se descontó de la caja. No cuenta en reportes ni en Cuentas a cobrar.</p>
          </div>
        </div>
      )}
      {recienVendida && !anulada && (
        <div className="print:hidden flex flex-wrap items-center gap-3 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <p className="text-sm text-emerald-800 flex-1 min-w-[12rem]">
            <b>Venta registrada.</b>{" "}
            {conEnvio && hayGarantia ? "Imprimí la etiqueta del envío y el certificado de garantía para la caja."
              : conEnvio ? "Imprimí la etiqueta del envío. Ningún producto tiene garantía."
              : hayGarantia ? "Imprimí el certificado de garantía para entregarle al cliente."
              : "Ningún producto de esta venta tiene garantía."}
          </p>
          {conEnvio && (
            <Button size="sm" className="bg-slate-900 hover:bg-slate-700" onClick={() => imprimirDocumento("etiqueta", "100mm 150mm")}><Tag className="h-4 w-4 mr-1.5" />Imprimir etiqueta</Button>
          )}
          {hayGarantia && (
            <Button size="sm" className="bg-[#E8461E] hover:bg-[#c73a15]" onClick={() => imprimirDocumento("garantia", "A4")}><ShieldCheck className="h-4 w-4 mr-1.5" />Imprimir garantía</Button>
          )}
        </div>
      )}
      <PolizaGarantia venta={sale} items={items} />
      <EtiquetaEnvio venta={ventaActual} />
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <SaleItemsTable items={items} fechaVenta={sale.sale_date || sale.createdAt} />
          {sale.notes && <Card className="border-0 shadow-sm"><CardHeader><CardTitle className="text-sm">{t("notes")}</CardTitle></CardHeader><CardContent><p className="text-sm text-slate-600">{sale.notes}</p></CardContent></Card>}
        </div>
        <div className="space-y-4">
          <Card className="border-0 shadow-sm">
            <CardHeader><CardTitle className="text-sm">{t("summary")}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between text-sm"><span className="text-slate-500">{t("subtotal")}</span><span>{fmt(sale.subtotal)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">{t("tax")}</span><span>{fmt(sale.tax_amount)}</span></div>
              {sale.discount_amount > 0 && <div className="flex justify-between text-sm text-red-600"><span>{t("discount")}</span><span>-{fmt(sale.discount_amount)}</span></div>}
              <div className="flex justify-between text-lg font-bold border-t pt-3"><span>{t("total")}</span><span className="text-[#E8461E]">{fmt(sale.total)}</span></div>
            </CardContent>
          </Card>
          {esCredito ? (
            <Card className="border-0 shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm">Venta a crédito</CardTitle>
                {estado && <span className={`text-[11px] font-medium px-2 py-0.5 rounded ${estado.clase}`}>{estado.etiqueta}</span>}
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Plazo</span><span>{v.credit_days} días</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Vence</span><span>{fmtFecha(v.due_date)}</span></div>
                {(credito?.cobros || []).length > 0 && (
                  <div className="border-t pt-2 space-y-1.5">
                    {credito.cobros.map((p) => (
                      <div key={p.id} className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-slate-700">{fmtFecha(p.payment_date)} · {p.payment_method_name || p.payment_method}</p>
                          {p.notes && <p className="text-[11px] text-slate-400 truncate">{p.notes}</p>}
                        </div>
                        <div className="flex items-start gap-1 shrink-0 text-right">
                          <div>
                            <p className="font-medium">{p.currency === "USD" ? `US$ ${Number(p.amount)}` : fmtPesos(p.amount)}</p>
                            {p.currency === "USD" && <p className="text-[11px] text-slate-400">{fmtPesos(p.amount_uyu_equivalent)}</p>}
                          </div>
                          {puede(rolDelToken(), "venderACredito") && (
                            <button onClick={() => borrarCobro.mutate(p.id)} disabled={borrarCobro.isPending} title="Borrar este cobro" className="p-0.5 text-slate-300 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="border-t pt-2 space-y-1">
                  <div className="flex justify-between"><span className="text-slate-500">Cobrado</span><span>{fmtPesos(v.paid_amount)}</span></div>
                  <div className="flex justify-between font-semibold"><span>Debe</span><span className={saldo > 0 ? "text-red-600" : "text-emerald-700"}>{fmtPesos(saldo)}</span></div>
                </div>
                {error && <p className="text-xs text-red-600">{error}</p>}
                {saldo > 0.009 && (
                  <Button className="w-full bg-[#E8461E] hover:bg-[#c73a15] mt-2" disabled={anulada} onClick={() => setCobrando(true)}><Wallet className="h-4 w-4 mr-2" />Cobrar</Button>
                )}
                <p className="text-[11px] text-slate-400">Cuenta como ingreso a medida que se cobra.</p>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-0 shadow-sm">
              <CardHeader><CardTitle className="text-sm">{t("paymentMethod")}</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {pagosVenta.length ? pagosVenta.map((p, i) => (
                  <div key={i} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2"><CreditCard className="h-4 w-4 text-slate-400" />{p.method_name || p.type}</span>
                    <span>{p.currency === "USD" ? `US$ ${Number(p.amount)}` : fmtPesos(p.amount)}</span>
                  </div>
                )) : (
                  <div className="flex items-center gap-2 text-sm"><CreditCard className="h-4 w-4 text-slate-400" /><span className="capitalize">{sale.payment_method?.replace(/_/g, " ") || "Sin detalle"}</span></div>
                )}
                <StatusBadge status={sale.payment_status} />
              </CardContent>
            </Card>
          )}
          <Card className="border-0 shadow-sm print:hidden">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm flex items-center gap-2"><Truck className="h-4 w-4 text-[#E8461E]" />Envío</CardTitle>
              <button onClick={() => setEditandoEnvio(conEnvio ? envioDeVenta(sale) : { ...ENVIO_VACIO, activo: true, nombre: sale.customer_name || "", telefono: sale.customer_phone || "" })} className="text-xs text-[#c73a15] font-medium flex items-center gap-1 hover:underline">
                <Pencil className="h-3 w-3" />{conEnvio ? "Corregir" : "Agregar envío"}
              </button>
            </CardHeader>
            <CardContent className="text-sm space-y-1">
              {conEnvio ? (
                <>
                  <p className="font-semibold text-slate-800">{sale.ship_name}</p>
                  <p className="text-slate-600 whitespace-pre-line">{sale.ship_address}</p>
                  <p className="text-slate-600">{[sale.ship_locality, sale.ship_department].filter(Boolean).join(", ")}</p>
                  {(sale.ship_doc || sale.ship_phone) && <p className="text-slate-500 text-xs">{[sale.ship_doc, sale.ship_phone].filter(Boolean).join(" · ")}</p>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {sale.ship_agency && <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700">{sale.ship_agency}</span>}
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700">{sale.ship_packages || 1} {Number(sale.ship_packages) > 1 ? "bultos" : "bulto"}</span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700">{sale.ship_freight === "pago" ? "Flete pago (Nexor)" : `Flete destino${Number(sale.ship_freight_amount) > 0 ? ` · cobrar ${fmtPesos(sale.ship_freight_amount)}` : ""}`}</span>
                    {cobroEnvio(ventaActual) === "reembolso"
                      ? <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-100 text-amber-800">Contra reembolso: {fmtPesos(saldoVenta(ventaActual))}</span>
                      : cobroEnvio(ventaActual) === "noCobrar"
                        ? <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-sky-100 text-sky-800">Paga directo · etiqueta «no cobrar»</span>
                        : <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">Producto pago</span>}
                  </div>
                  {sale.ship_notes && <p className="text-xs text-slate-500 pt-1">Nota: {sale.ship_notes}</p>}
                </>
              ) : (
                <p className="text-slate-400 text-xs">Esta venta no tiene envío a domicilio.</p>
              )}
            </CardContent>
          </Card>
          {sale.customer_name && (
            <Card className="border-0 shadow-sm">
              <CardHeader><CardTitle className="text-sm">{t("customer")}</CardTitle></CardHeader>
              <CardContent>
                <div className="flex items-center gap-2"><User className="h-4 w-4 text-slate-400" /><span className="text-sm">{sale.customer_name}</span></div>
                {sale.customer_phone && <p className="text-sm text-slate-500 ml-6">{sale.customer_phone}</p>}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      <Dialog open={anulando} onOpenChange={(o) => { if (!o) { setAnulando(false); anular.reset(); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Anular la venta {sale.sale_number}</DialogTitle></DialogHeader>
          {anular.error && <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm">{anular.error.message}</div>}
          <div className="text-sm text-slate-600 space-y-2">
            <p>La venta no se borra: queda en el historial marcada como <b>anulada</b> y deja de contar en reportes, caja y Cuentas a cobrar.</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Los productos vuelven al stock.</li>
              <li>Si se cobró en la caja de hoy, ese cobro se saca de la caja. Si se cobró en una caja ya cerrada, se registra la devolución en la caja abierta de hoy.</li>
            </ul>
            <p className="text-red-600 font-medium">No se puede deshacer.</p>
          </div>
          <div>
            <label className="text-xs text-slate-500">Motivo (opcional)</label>
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={300} className="mt-1 text-sm" placeholder="Ej: cargada por error, el cliente se arrepintió…" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAnulando(false)}>Volver</Button>
            <Button className="bg-red-600 hover:bg-red-700" disabled={anular.isPending} onClick={() => anular.mutate()}>{anular.isPending ? "Anulando…" : "Anular venta"}</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!editandoEnvio} onOpenChange={(o) => !o && setEditandoEnvio(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{conEnvio ? "Corregir envío" : "Agregar envío"}</DialogTitle></DialogHeader>
          {guardarEnvio.error && <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm">{guardarEnvio.error.message}</div>}
          {editandoEnvio && <EnvioForm envio={editandoEnvio} onChange={setEditandoEnvio} conCobro={saldoVenta(ventaActual) > 0} />}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setEditandoEnvio(null)}>Cancelar</Button>
            <Button className="bg-[#E8461E] hover:bg-[#c73a15]" disabled={!editandoEnvio || !envioCompleto(editandoEnvio) || guardarEnvio.isPending} onClick={() => guardarEnvio.mutate(editandoEnvio)}>
              {guardarEnvio.isPending ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <AgregarProductosDialog
        venta={v}
        abierto={agregando}
        puedeQuitar={puede(rolDelToken(), "anularVentas")}
        onClose={() => setAgregando(false)}
        onAgregado={() => { refrescar(); ["cash-registers", "products", "stock-movements"].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] })); }}
      />
      {esCredito && (
        <CobroDialog
          venta={cobrando ? v : null}
          onClose={() => setCobrando(false)}
          // La respuesta ya trae la venta al día: se muestra sin esperar a que se recargue
          onCobrado={(actualizada) => { queryClient.setQueryData(["sale", saleId, "credito"], actualizada); refrescar(); }}
        />
      )}
    </div>
  );
}
