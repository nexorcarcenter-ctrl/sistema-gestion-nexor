import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DEPARTAMENTOS, AGENCIAS } from "../lib/envio";

/**
 * Datos del envío a domicilio: destinatario, dirección, agencia y bultos.
 * Lo usan la venta nueva y el detalle de la venta (para corregirlo).
 */
// conCobro: muestra la casilla de contra reembolso (al corregir el envío de
// una venta que todavía debe)
export default function EnvioForm({ envio, onChange, conCobro = false }) {
  const set = (k, v) => onChange({ ...envio, [k]: v });
  const campo = (k, etiqueta, props = {}) => (
    <div>
      <Label className="text-xs">{etiqueta}</Label>
      <Input value={envio[k] ?? ""} onChange={(e) => set(k, e.target.value)} className="mt-1 h-9" {...props} />
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2">{campo("nombre", "Destinatario *", { placeholder: "Nombre y apellido" })}</div>
      {campo("documento", "Cédula o RUT", { placeholder: "Ej: 4.567.890-1" })}
      {campo("telefono", "Celular", { placeholder: "Ej: 099 123 456" })}
      <div className="col-span-2">
        <Label className="text-xs">Dirección *</Label>
        <Textarea value={envio.direccion} onChange={(e) => set("direccion", e.target.value)} rows={2} className="mt-1 text-sm" placeholder={"Calle y número, apto.\nEntre calles o referencia"} />
      </div>
      <div>
        <Label className="text-xs">Departamento *</Label>
        <select value={envio.departamento} onChange={(e) => set("departamento", e.target.value)} className="mt-1 w-full h-9 rounded-md border border-slate-200 bg-white px-2 text-sm">
          <option value="">Elegir…</option>
          {DEPARTAMENTOS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>
      {campo("localidad", "Localidad o barrio", { placeholder: "Ej: Pocitos" })}
      <div>
        <Label className="text-xs">Agencia</Label>
        <Input value={envio.agencia} onChange={(e) => set("agencia", e.target.value)} list="agencias-envio" className="mt-1 h-9" placeholder="DAC, UES…" />
        <datalist id="agencias-envio">{AGENCIAS.map((a) => <option key={a} value={a} />)}</datalist>
      </div>
      <div>
        <Label className="text-xs">Flete</Label>
        <div className="mt-1 flex gap-1 bg-slate-100 rounded-lg p-1">
          {[["destino", "Destino"], ["pago", "Pago"]].map(([v, e]) => (
            <button key={v} type="button" onClick={() => onChange({ ...envio, flete: v, fleteMonto: v === "pago" ? "" : envio.fleteMonto })}
              className={`flex-1 py-1 text-sm rounded-md ${(envio.flete || "destino") === v ? "bg-white shadow-sm font-medium text-slate-900" : "text-slate-500"}`}>{e}</button>
          ))}
        </div>
        <p className="text-[11px] text-slate-400 mt-1">{(envio.flete || "destino") === "pago" ? "El envío lo paga Nexor (reenvíos, excepciones)." : "El envío lo paga quien recibe."}</p>
      </div>
      {(envio.flete || "destino") === "destino" ? (
        <div>
          <Label className="text-xs">Monto del flete a cobrar (opcional)</Label>
          <Input type="number" min={0} step={10} value={envio.fleteMonto ?? ""} onChange={(e) => set("fleteMonto", e.target.value)} className="mt-1 h-9" placeholder="Ej: 150" />
          <p className="text-[11px] text-slate-400 mt-1">Para la cadetería. Vacío: lo cobra la agencia según su tarifa.</p>
        </div>
      ) : <div />}
      {campo("bultos", "Bultos", { type: "number", min: 1, max: 20, onChange: (e) => set("bultos", Math.min(Math.max(parseInt(e.target.value, 10) || 1, 1), 20)) })}
      <div className="col-span-2">{campo("nota", "Nota para el envío", { placeholder: "Ej: Frágil. Llamar antes de entregar.", maxLength: 110 })}</div>
      {conCobro && (
        <label className="col-span-2 flex items-start gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={!!envio.contraReembolso} onChange={(e) => set("contraReembolso", e.target.checked)} className="h-4 w-4 mt-0.5 accent-[#E8461E]" />
          <span><b>Contra reembolso</b> <span className="text-slate-500 text-xs">· la agencia cobra el saldo al entregar. Sin marcar, la etiqueta dice «NO COBRAR».</span></span>
        </label>
      )}
      <p className="col-span-2 text-[11px] text-slate-400">La etiqueta no dice qué productos van en la caja.</p>
    </div>
  );
}
