import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { createPageUrl, getDefaultExchangeRate, setDefaultExchangeRate } from "@/utils";
import { Sale } from "@/entities/Sale";
import { Product } from "@/entities/Product";
import { PaymentMethod } from "@/entities/PaymentMethod";
import { CashRegister } from "@/entities/CashRegister";
import { Customer, Credito } from "@/entities/Customer";
import { puede, rolDelToken } from "@/permissions";
import ClienteForm from "../components/ClienteForm";
import EnvioForm from "../components/EnvioForm";
import { ENVIO_VACIO, envioCompleto } from "../lib/envio";
import { PLAZOS_CREDITO } from "../components/purchaseFormat";
import { fmtPesos } from "../components/creditFormat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowLeft, Search, Plus, Trash2, ShoppingCart,
  User, Car, Banknote, CreditCard, ArrowLeftRight,
  FileCheck, MoreHorizontal, AlertCircle, Check, CalendarClock, X, Truck
} from "lucide-react";

const TYPE_ICONS = {
  cash: Banknote, card: CreditCard, transfer: ArrowLeftRight,
  check: FileCheck, other: MoreHorizontal,
};

const fmtUYU = (n) => `$${Number(n || 0).toLocaleString("es-UY", { minimumFractionDigits: 0 })}`;
const fmtUSD = (n) => `US$${Number(n || 0).toLocaleString("es-UY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function NewSale() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [cashRegister, setCashRegister] = useState(null);

  const [productSearch, setProductSearch] = useState("");
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [cartItems, setCartItems] = useState([]);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [notes, setNotes] = useState("");

  // Payments: array of { method_id, method_name, type, currency, amount, exchange_rate }
  const [payments, setPayments] = useState([]);
  const [exchangeRate, setExchangeRate] = useState(() => String(getDefaultExchangeRate()));

  // Venta a crédito: cliente con ficha, plazo, y lo que se cobra ahora es una entrega
  const puedeCredito = puede(rolDelToken(), "venderACredito");
  const [condicion, setCondicion] = useState("contado");
  // Con envío hay una tercera: "reembolso" (a crédito, pero cobra la agencia)
  const esCredito = condicion === "credito" || condicion === "reembolso";
  const [clientes, setClientes] = useState([]);
  const [cliente, setCliente] = useState(null);
  const [buscarCliente, setBuscarCliente] = useState("");
  const [plazo, setPlazo] = useState(30);
  const [nuevoCliente, setNuevoCliente] = useState(null);

  // Envío a domicilio: si el cliente paga después, la venta va a crédito
  // (Cuentas a cobrar) aunque el usuario no pueda vender a crédito
  const [envio, setEnvio] = useState(ENVIO_VACIO);
  const completarEnvio = (e, c) => ({
    ...e,
    nombre: e.nombre || c?.name || customerName,
    telefono: e.telefono || c?.phone || customerPhone,
    documento: e.documento || c?.tax_id || "",
    direccion: e.direccion || c?.address || "",
    departamento: e.departamento || c?.department || "",
    localidad: e.localidad || c?.locality || "",
  });
  const activarEnvio = (activo) => {
    setEnvio((e) => (activo ? completarEnvio({ ...e, activo }, cliente) : { ...e, activo }));
    if (!activo && !puedeCredito) setCondicion("contado");
    else if (!activo && condicion === "reembolso") setCondicion("credito");
  };
  const elegirCondicion = (v) => {
    setCondicion(v);
    // Un envío que se paga después se cobra en días, no en un mes
    if (v !== "contado" && envio.activo) setPlazo(7);
  };

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const _n = new Date();
    const today = `${_n.getFullYear()}-${String(_n.getMonth() + 1).padStart(2, "0")}-${String(_n.getDate()).padStart(2, "0")}`;
    Promise.all([
      Product.filter({ is_active: true }, "name", 200),
      PaymentMethod.filter({ is_active: true }, "sort_order", 50),
      CashRegister.filter({ status: "open" }, "-opened_at", 20),
    ]).then(([prods, methods, registers]) => {
      setProducts(prods);
      setPaymentMethods(methods.length > 0 ? methods : [
        { id: "cash_uyu", name: "Efectivo UYU", currency: "UYU", type: "cash" },
        { id: "card_uyu", name: "Tarjeta", currency: "UYU", type: "card" },
        { id: "transfer_uyu", name: "Transferencia UYU", currency: "UYU", type: "transfer" },
        { id: "cash_usd", name: "Efectivo USD", currency: "USD", type: "cash" },
      ]);
      const todayReg = registers.find(r => (r.date || "").split("T")[0] === today);
      if (todayReg) setCashRegister(todayReg);
    }).catch(() => setError("Error al cargar datos"));
    if (puedeCredito) Customer.conSaldo().then(setClientes).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const elegirCliente = (c) => {
    setCliente(c);
    setCustomerName(c.name);
    setCustomerPhone(c.phone || "");
    setPlazo(envio.activo ? 7 : Number(c.credit_days) || 30);
    setBuscarCliente("");
    if (envio.activo) setEnvio((e) => completarEnvio(e, c));
  };
  const qCliente = buscarCliente.toLowerCase().trim();
  const clientesFiltrados = qCliente
    ? clientes.filter((c) => c.name?.toLowerCase().includes(qCliente) || (c.phone || "").replace(/\D/g, "").includes(qCliente.replace(/\D/g, "") || "~") || (c.tax_id || "").includes(qCliente)).slice(0, 8)
    : [];

  const filteredProducts = products.filter(p =>
    !productSearch ||
    p.name?.toLowerCase().includes(productSearch.toLowerCase()) ||
    p.sku?.toLowerCase().includes(productSearch.toLowerCase())
  ).slice(0, 10);

  const addProduct = (product) => {
    setCartItems(prev => {
      const existing = prev.find(i => i.product_id === product.id);
      if (existing) {
        return prev.map(i => i.product_id === product.id
          ? { ...i, quantity: i.quantity + 1, total: (i.quantity + 1) * i.unit_price }
          : i
        );
      }
      return [...prev, {
        product_id: product.id,
        product_name: product.name,
        sku: product.sku,
        quantity: 1,
        unit_price: product.unit_price || 0,
        total: product.unit_price || 0,
      }];
    });
    setProductSearch("");
    setShowProductSearch(false);
  };

  const updateQty = (idx, qty) => {
    if (qty <= 0) {
      setCartItems(prev => prev.filter((_, i) => i !== idx));
      return;
    }
    setCartItems(prev => prev.map((item, i) =>
      i === idx ? { ...item, quantity: qty, total: qty * item.unit_price } : item
    ));
  };

  const updatePrice = (idx, price) => {
    setCartItems(prev => prev.map((item, i) =>
      i === idx ? { ...item, unit_price: price, total: item.quantity * price } : item
    ));
  };

  const addFreeItem = () => {
    setCartItems(prev => [...prev, {
      product_id: "",
      product_name: "",
      sku: "",
      quantity: 1,
      unit_price: 0,
      total: 0,
    }]);
  };

  const subtotal = cartItems.reduce((s, i) => s + (i.total || 0), 0);

  // Payment helpers
  const getPaymentAmount = (methodId) => {
    const p = payments.find(p => p.method_id === methodId);
    return p ? p.amount : "";
  };

  const setPaymentAmount = (method, value) => {
    const amt = parseFloat(value) || 0;
    setPayments(prev => {
      const existing = prev.find(p => p.method_id === method.id);
      if (amt <= 0) return prev.filter(p => p.method_id !== method.id);
      if (existing) return prev.map(p => p.method_id === method.id ? { ...p, amount: amt } : p);
      return [...prev, {
        method_id: method.id,
        method_name: method.name,
        type: method.type,
        currency: method.currency,
        amount: amt,
        exchange_rate: method.currency === "USD" ? parseFloat(exchangeRate) || 40 : 1,
      }];
    });
  };

  const totalPaidUYU = payments.reduce((s, p) => {
    const rate = p.currency === "USD" ? (parseFloat(exchangeRate) || 40) : 1;
    return s + p.amount * rate;
  }, 0);

  const totalUSD = payments.filter(p => p.currency === "USD").reduce((s, p) => s + p.amount, 0);
  const change = totalPaidUYU - subtotal;

  const itemsOk = cartItems.length > 0 && cartItems.every(i => i.product_name && i.unit_price >= 0);
  // A crédito: lo cobrado ahora no puede superar el total, y solo el efectivo necesita caja
  const hayEfectivo = payments.some(p => p.type === "cash");
  const envioOk = !envio.activo || envioCompleto(envio);
  const canSave = envioOk && (esCredito
    ? itemsOk && !!cliente && totalPaidUYU <= subtotal + 0.009 && (!hayEfectivo || !!cashRegister)
    : itemsOk && totalPaidUYU >= subtotal && !!cashRegister);

  const guardarACredito = async () => {
    setSaving(true);
    setError(null);
    try {
      const venta = await Credito.vender({
        customer_id: cliente.id,
        credit_days: plazo,
        vehicle,
        notes,
        items: cartItems.map(i => ({ product_id: i.product_id, product_name: i.product_name, sku: i.sku, quantity: i.quantity, unit_price: i.unit_price })),
        pagos: payments.map(p => ({ method_id: p.method_id, amount: p.amount, exchange_rate: p.currency === "USD" ? parseFloat(exchangeRate) || 0 : 1 })),
        cash_register_id: cashRegister?.id || null,
        envio: envio.activo ? { ...envio, contraReembolso: condicion === "reembolso" } : undefined,
      });
      setSaved(true);
      setTimeout(() => navigate(createPageUrl("SaleDetail") + "?id=" + venta.id + "&nueva=1"), 900);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!canSave) return;
    if (esCredito) return guardarACredito();
    setSaving(true);
    setError(null);
    try {
      const venta = await Sale.registrarContado({
        customer_name: customerName,
        customer_phone: customerPhone,
        vehicle,
        notes,
        items: cartItems.map(i => ({ product_id: i.product_id, product_name: i.product_name, sku: i.sku, quantity: i.quantity, unit_price: i.unit_price })),
        pagos: payments.map(p => ({ method_id: p.method_id, amount: p.amount, exchange_rate: p.currency === "USD" ? parseFloat(exchangeRate) || 0 : 1 })),
        cash_register_id: cashRegister?.id,
        envio: envio.activo ? { ...envio, contraReembolso: condicion === "reembolso" } : undefined,
      });
      setSaved(true);
      setTimeout(() => navigate(createPageUrl("SaleDetail") + "?id=" + venta.id + "&nueva=1"), 900);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const uyuMethods = paymentMethods.filter(m => m.currency === "UYU");
  const usdMethods = paymentMethods.filter(m => m.currency === "USD");

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(createPageUrl("Sales"))}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Nueva Venta Directa</h1>
          <p className="text-sm text-slate-500">Venta sin orden de servicio</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: Products + Customer */}
        <div className="lg:col-span-2 space-y-4">

          {/* Customer */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <h3 className="font-semibold text-slate-700 mb-3 flex items-center gap-2">
              <User className="h-4 w-4 text-[#E8461E]" />Cliente y Vehículo <span className="text-xs text-slate-400 font-normal">{esCredito ? "(el cliente es obligatorio a crédito)" : "(opcional)"}</span>
            </h3>
            {esCredito && (
              <div className="mb-3">
                {cliente ? (
                  <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">{cliente.name}</p>
                      <p className="text-xs text-slate-500">
                        {[cliente.phone, cliente.tax_id].filter(Boolean).join(" · ") || "Sin datos de contacto"}
                        {cliente.debe > 0 && <span className={cliente.vencido > 0 ? "text-red-600 font-medium" : "text-amber-700"}> · ya debe {fmtPesos(cliente.debe)}{cliente.vencido > 0 ? " (con vencido)" : ""}</span>}
                      </p>
                    </div>
                    <button onClick={() => { setCliente(null); setCustomerName(""); setCustomerPhone(""); }} className="text-slate-400 hover:text-slate-600 p-1"><X className="h-4 w-4" /></button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input value={buscarCliente} onChange={e => setBuscarCliente(e.target.value)} placeholder="Buscar cliente por nombre, teléfono o RUT…" className="pl-9 h-9" />
                    {qCliente && (
                      <div className="absolute z-10 top-full left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-lg mt-1 max-h-56 overflow-y-auto">
                        {clientesFiltrados.map(c => (
                          <button key={c.id} onClick={() => elegirCliente(c)} className="w-full text-left px-3 py-2 hover:bg-[#E8461E]/5 flex items-center justify-between text-sm border-b border-slate-50">
                            <span><span className="font-medium text-slate-800">{c.name}</span> <span className="text-xs text-slate-400">{c.phone}</span></span>
                            {c.debe > 0 && <span className="text-xs text-amber-700">debe {fmtPesos(c.debe)}</span>}
                          </button>
                        ))}
                        <button onClick={() => setNuevoCliente(buscarCliente.trim())} className="w-full text-left px-3 py-2 text-sm text-[#E8461E] font-medium hover:bg-orange-50 flex items-center gap-2">
                          <Plus className="h-4 w-4" />Crear cliente «{buscarCliente.trim()}»
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Nombre del cliente</Label>
                <Input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Ej: Juan García" className="mt-1 h-9" disabled={esCredito} />
              </div>
              <div>
                <Label className="text-xs">Teléfono</Label>
                <Input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="Ej: 099 123 456" className="mt-1 h-9" disabled={esCredito} />
              </div>
              <div className="col-span-2">
                <Label className="text-xs flex items-center gap-1"><Car className="h-3 w-3" />Vehículo</Label>
                <Input value={vehicle} onChange={e => setVehicle(e.target.value)} placeholder="Ej: ABC 1234 · Toyota Hilux" className="mt-1 h-9" />
              </div>
            </div>
          </div>

          {/* Envío */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={envio.activo} onChange={(e) => activarEnvio(e.target.checked)} className="h-4 w-4 accent-[#E8461E]" />
              <Truck className="h-4 w-4 text-[#E8461E]" />
              <span className="font-semibold text-slate-700">Envío a domicilio</span>
              <span className="text-xs text-slate-400 font-normal">(genera la etiqueta de 10×15)</span>
            </label>
            {envio.activo && <div className="mt-3"><EnvioForm envio={envio} onChange={setEnvio} /></div>}
          </div>

          {/* Products */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-slate-700 flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-[#E8461E]" />Productos
              </h3>
              <Button size="sm" variant="outline" onClick={addFreeItem}>
                <Plus className="h-3.5 w-3.5 mr-1" />Ítem libre
              </Button>
            </div>

            {/* Product search */}
            <div className="relative mb-3">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar producto del catálogo..."
                value={productSearch}
                onChange={e => { setProductSearch(e.target.value); setShowProductSearch(true); }}
                onFocus={() => setShowProductSearch(true)}
                className="pl-9 h-9"
              />
              {showProductSearch && productSearch && (
                <div className="absolute z-10 top-full left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-lg mt-1 max-h-48 overflow-y-auto">
                  {filteredProducts.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-3">Sin resultados</p>
                  ) : filteredProducts.map(p => (
                    <button
                      key={p.id}
                      onClick={() => addProduct(p)}
                      className="w-full text-left px-3 py-2 hover:bg-[#E8461E]/5 flex items-center justify-between text-sm border-b border-slate-50 last:border-0"
                    >
                      <div>
                        <p className="font-medium text-slate-800">{p.name}</p>
                        <p className="text-xs text-slate-400">{p.sku} · Stock: {p.stock_quantity}</p>
                      </div>
                      <span className="font-bold text-[#c73a15]">{fmtUYU(p.unit_price)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Cart */}
            {cartItems.length === 0 ? (
              <div className="text-center py-8 text-slate-400">
                <ShoppingCart className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Agregá productos para comenzar</p>
              </div>
            ) : (
              <div className="space-y-2">
                {cartItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-50 rounded-lg p-2">
                    <div className="flex-1 min-w-0">
                      {item.product_id ? (
                        <p className="text-sm font-medium text-slate-800 truncate">{item.product_name}</p>
                      ) : (
                        <Input
                          value={item.product_name}
                          onChange={e => setCartItems(prev => prev.map((it, i) => i === idx ? { ...it, product_name: e.target.value } : it))}
                          placeholder="Descripción del ítem"
                          className="h-7 text-sm"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="number"
                        value={item.quantity}
                        onChange={e => updateQty(idx, parseInt(e.target.value) || 0)}
                        className="w-14 h-7 text-sm text-center"
                        min={1}
                      />
                      <span className="text-slate-400 text-xs">×</span>
                      <Input
                        type="number"
                        value={item.unit_price}
                        onChange={e => updatePrice(idx, parseFloat(e.target.value) || 0)}
                        className="w-24 h-7 text-sm text-right"
                      />
                      <span className="text-sm font-bold text-slate-700 w-20 text-right">{fmtUYU(item.total)}</span>
                      <button onClick={() => setCartItems(prev => prev.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-500 p-1">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="flex justify-end pt-2 border-t border-slate-200">
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Subtotal</p>
                    <p className="text-xl font-bold text-slate-800">{fmtUYU(subtotal)}</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <Label className="text-xs">Notas (opcional)</Label>
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Observaciones de la venta..." rows={2} className="mt-1 text-sm" />
          </div>
        </div>

        {/* Right: Payment */}
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            {(puedeCredito || envio.activo) && (
              <div className="flex gap-1 bg-slate-100 rounded-lg p-1 mb-3">
                {(envio.activo ? [["contado", "Pagó ahora"], ["reembolso", "Contra reembolso"], ["credito", "Paga después"]] : [["contado", "Contado"], ["credito", "A crédito"]]).map(([v, e]) => (
                  <button key={v} onClick={() => elegirCondicion(v)} className={`flex-1 py-1.5 px-1 text-sm leading-tight rounded-md ${condicion === v ? "bg-white shadow-sm font-medium text-slate-900" : "text-slate-500"}`}>{e}</button>
                ))}
              </div>
            )}
            {esCredito && (
              <div className="mb-3">
                <Label className="text-xs flex items-center gap-1"><CalendarClock className="h-3 w-3" />Plazo</Label>
                <select value={plazo} onChange={e => setPlazo(Number(e.target.value))} className="mt-1 w-full h-9 rounded-md border border-slate-200 bg-white px-2 text-sm">
                  {[...new Set([...PLAZOS_CREDITO, plazo])].sort((a, b) => a - b).map(d => <option key={d} value={d}>{d} días</option>)}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">Vence el {new Date(Date.now() + plazo * 86400000).toLocaleDateString("es-UY")}. Cuenta como ingreso a medida que se cobra.</p>
                {envio.activo && condicion === "reembolso" && <p className="text-[11px] text-amber-700 mt-1">La agencia le cobra al cliente al entregar. La etiqueta dice «CONTRA REEMBOLSO» con lo que falta. Queda en Cuentas a cobrar hasta que la agencia te gire la plata: ahí registrás el cobro.</p>}
                {envio.activo && condicion === "credito" && <p className="text-[11px] text-amber-700 mt-1">El cliente te paga directo (por ejemplo, por transferencia): la etiqueta dice «NO COBRAR». Queda en Cuentas a cobrar hasta que registres el pago.</p>}
              </div>
            )}
            <h3 className="font-semibold text-slate-700 mb-3 flex items-center gap-2">
              <Banknote className="h-4 w-4 text-[#E8461E]" />{esCredito ? "Entrega inicial (opcional)" : "Cobro"}
            </h3>

            {/* UYU */}
            {uyuMethods.length > 0 && (
              <div className="mb-3">
                <p className="text-xs text-slate-500 mb-2">🇺🇾 Pesos Uruguayos</p>
                <div className="space-y-2">
                  {uyuMethods.map(m => {
                    const Icon = TYPE_ICONS[m.type] || Banknote;
                    return (
                      <div key={m.id} className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 w-28 shrink-0">
                          <Icon className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="text-xs text-slate-600 truncate">{m.name.replace(" UYU", "")}</span>
                        </div>
                        <div className="relative flex-1">
                          <span className="absolute left-2 top-1.5 text-slate-400 text-xs">$</span>
                          <Input
                            type="number"
                            value={getPaymentAmount(m.id)}
                            onChange={e => setPaymentAmount(m, e.target.value)}
                            className="pl-5 h-7 text-sm"
                            placeholder="0"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* USD */}
            {usdMethods.length > 0 && (
              <div className="mb-3">
                <p className="text-xs text-slate-500 mb-1">🇺🇸 Dólares</p>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs text-slate-500 w-28 shrink-0">Tipo de cambio</span>
                  <div className="relative flex-1">
                    <Input
                      type="number"
                      value={exchangeRate}
                      onChange={e => { setExchangeRate(e.target.value); setDefaultExchangeRate(e.target.value); }}
                      className="h-7 text-sm"
                      placeholder="40"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  {usdMethods.map(m => {
                    const Icon = TYPE_ICONS[m.type] || Banknote;
                    return (
                      <div key={m.id} className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 w-28 shrink-0">
                          <Icon className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="text-xs text-slate-600 truncate">{m.name.replace(" USD", "")}</span>
                        </div>
                        <div className="relative flex-1">
                          <span className="absolute left-2 top-1.5 text-slate-400 text-xs">US$</span>
                          <Input
                            type="number"
                            value={getPaymentAmount(m.id)}
                            onChange={e => setPaymentAmount(m, e.target.value)}
                            className="pl-8 h-7 text-sm"
                            placeholder="0"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Summary */}
            <div className="border-t border-slate-200 pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Total venta</span>
                <span className="font-bold text-slate-800">{fmtUYU(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total cobrado</span>
                <span className="font-bold text-[#c73a15]">{fmtUYU(totalPaidUYU)}</span>
              </div>
              {esCredito && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Queda debiendo</span>
                  <span className="font-bold text-amber-700">{fmtPesos(Math.max(subtotal - totalPaidUYU, 0))}</span>
                </div>
              )}
              {esCredito && totalPaidUYU > subtotal + 0.009 && (
                <div className="flex items-center gap-1.5 text-xs text-red-600 bg-red-50 rounded-lg px-2 py-1.5">
                  <AlertCircle className="h-3.5 w-3.5" />A crédito no hay vuelto: la entrega no puede superar el total
                </div>
              )}
              {!esCredito && change > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Vuelto</span>
                  <span className="font-bold text-amber-600">{fmtUYU(change)}</span>
                </div>
              )}
              {envio.activo && !envioOk && (
                <div className="flex items-center gap-1.5 text-xs text-amber-600 bg-amber-50 rounded-lg px-2 py-1.5">
                  <AlertCircle className="h-3.5 w-3.5" />Completá destinatario, dirección y departamento del envío
                </div>
              )}
              {!esCredito && totalPaidUYU < subtotal && totalPaidUYU > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-amber-600 bg-amber-50 rounded-lg px-2 py-1.5">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Falta cobrar {fmtUYU(subtotal - totalPaidUYU)}
                </div>
              )}
            </div>

            {!cashRegister && (!esCredito || hayEfectivo) && (
              <div className="mt-3 flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">No hay caja abierta hoy</p>
                  <p className="mt-0.5">Abrí la caja antes de registrar una venta.</p>
                  <a href="/cash-register" className="underline font-medium mt-1 inline-block hover:text-red-900">Ir a Caja →</a>
                </div>
              </div>
            )}

            <Button
              className={`w-full mt-4 ${saved ? "bg-green-600 hover:bg-green-700" : "bg-[#E8461E] hover:bg-[#c73a15]"}`}
              onClick={handleSave}
              disabled={saving || !canSave || saved}
            >
              {saved ? (
                <><Check className="h-4 w-4 mr-2" />¡Venta registrada!</>
              ) : saving ? (
                "Guardando..."
              ) : (
                <><ShoppingCart className="h-4 w-4 mr-2" />{esCredito && !envio.activo ? "Confirmar venta a crédito" : "Confirmar Venta"}</>
              )}
            </Button>
          </div>
        </div>
      </div>
      <ClienteForm
        abierto={nuevoCliente !== null}
        nombreInicial={nuevoCliente || ""}
        onClose={() => setNuevoCliente(null)}
        onGuardado={(c) => { const conSaldo = { ...c, debe: 0, vencido: 0 }; setClientes(l => [...l, conSaldo]); elegirCliente(conSaldo); }}
      />
    </div>
  );
}