import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { fmtMoneda } from "./purchaseFormat";

const selectClase = "w-full h-10 rounded-md border border-slate-200 bg-white px-2 text-sm";
const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const sumaMedios = (lineas) => redondear(lineas.reduce((s, l) => s + (parseFloat(l.amount) || 0), 0));

// Lo que se manda al servidor: [{ method_id, amount }]
export const mediosParaEnviar = (lineas) =>
  lineas.map((l) => ({ method_id: l.method_id || null, amount: redondear(l.amount) }));

/**
 * Con qué se pagó: uno o varios medios, cada uno con su monto. Se usa al
 * pagar compras (contado, deuda de una compra o pago al proveedor).
 *
 * total: lo que tienen que sumar los medios. Con un solo medio, su monto es
 * siempre el total y no se escribe; al agregar otro, el nuevo propone lo que
 * falta.
 */
export default function MediosDePago({ metodos, lineas, onChange, total, moneda = "UYU" }) {
  const activos = (id) => metodos.filter((m) => m.is_active !== false || String(m.id) === id);
  const varios = lineas.length > 1;
  const suma = varios ? sumaMedios(lineas) : redondear(total);
  const diferencia = redondear(redondear(total) - suma);

  const cambiar = (i, k, v) => onChange(lineas.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const agregar = () => {
    // Al pasar de uno a dos, el primero queda con el total y el nuevo en cero:
    // se escribe cuánto va por el segundo y se descuenta del primero
    const base = varios ? lineas : [{ ...lineas[0], amount: String(redondear(total)) }];
    const falta = redondear(total - sumaMedios(base));
    onChange([...base, { method_id: "", amount: falta > 0 ? String(falta) : "" }]);
  };
  const quitar = (i) => {
    const quedan = lineas.filter((_, j) => j !== i);
    onChange(quedan.length === 1 ? [{ ...quedan[0], amount: String(redondear(total)) }] : quedan);
  };
  // Escribir el monto de un medio, con dos medios, ajusta el otro solo
  const escribirMonto = (i, v) => {
    if (lineas.length === 2) {
      const otro = redondear(total - (parseFloat(v) || 0));
      onChange(lineas.map((l, j) => (j === i ? { ...l, amount: v } : { ...l, amount: String(Math.max(0, otro)) })));
    } else cambiar(i, "amount", v);
  };

  return (
    <div className="space-y-2">
      {lineas.map((l, i) => (
        <div key={i} className="flex gap-2 items-center">
          <select value={l.method_id} onChange={(e) => cambiar(i, "method_id", e.target.value)} className={selectClase}>
            <option value="">Sin especificar</option>
            {activos(l.method_id).map((m) => <option key={m.id} value={String(m.id)}>{m.name}</option>)}
          </select>
          {varios && (
            <>
              <Input type="number" min="0" step="0.01" value={l.amount} onChange={(e) => escribirMonto(i, e.target.value)} className="w-32 shrink-0" />
              <button type="button" onClick={() => quitar(i)} title="Quitar este medio" className="p-1 text-slate-300 hover:text-red-600 shrink-0"><X className="h-4 w-4" /></button>
            </>
          )}
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={agregar} className="text-xs text-[#E8461E] hover:underline flex items-center gap-1">
          <Plus className="h-3.5 w-3.5" />Pagar con otro medio también
        </button>
        {varios && (
          Math.abs(diferencia) < 0.01
            ? <span className="text-xs text-emerald-700">Suma {fmtMoneda(suma, moneda)} ✓</span>
            : <span className="text-xs text-red-600">{diferencia > 0 ? `Falta ${fmtMoneda(diferencia, moneda)}` : `Sobra ${fmtMoneda(-diferencia, moneda)}`}</span>
        )}
      </div>
    </div>
  );
}

// Para validar antes de enviar. Devuelve el error o null.
export function errorMedios(lineas, total, moneda = "UYU") {
  if (lineas.length <= 1) return null;
  if (lineas.some((l) => !((parseFloat(l.amount) || 0) > 0))) return "Cada medio de pago tiene que tener un monto";
  const dif = redondear(total - sumaMedios(lineas));
  if (Math.abs(dif) >= 0.01) return dif > 0 ? `A los medios de pago les falta ${fmtMoneda(dif, moneda)}` : `Los medios de pago se pasan por ${fmtMoneda(-dif, moneda)}`;
  return null;
}

// Con un solo medio el monto no se escribe: es el total
export const lineasFinales = (lineas, total) =>
  lineas.length <= 1 ? [{ method_id: lineas[0]?.method_id || "", amount: String(redondear(total)) }] : lineas;
