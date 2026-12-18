import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import moment from "moment";
import { saldoVenta, cobroEnvio } from "../lib/envio";

/**
 * Etiqueta de envío de 10×15 cm, una por bulto ("Bulto 1/2", "2/2").
 *
 * Está pensada para impresora térmica: todo en negro, sin depender del
 * color. El QR abre la venta en el sistema (uso interno: pide login).
 * No dice qué hay adentro de la caja, a propósito.
 *
 * Dos cosas separadas, para que el cadete y la agencia no se confundan:
 * - la franja del FLETE: quién paga el envío (destino / pago) y, si se cargó,
 *   cuánto cobrar de flete;
 * - el recuadro del PRODUCTO: pago, contra reembolso (con el monto) o no cobrar.
 *
 * Se dibuja oculta y solo aparece al imprimir con
 * imprimirDocumento("etiqueta", "100mm 150mm").
 */

const CSS = `
.etq-nx { width:100mm; height:150mm; background:#fff; color:#000; padding:5mm; display:flex; flex-direction:column; gap:2.4mm; overflow:hidden; box-sizing:border-box; font-family:"Helvetica Neue", Arial, sans-serif; break-after:page; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.etq-nx:last-child { break-after:auto; }
.etq-nx * { box-sizing:border-box; margin:0; padding:0; }
.etq-nx > *, .etq-nx .dest > * { flex-shrink:0; }
.etq-nx .r { display:block; font-size:6.5pt; font-weight:700; letter-spacing:.14em; text-transform:uppercase; }
.etq-nx header { display:flex; justify-content:space-between; align-items:center; padding-bottom:2mm; border-bottom:.6mm solid #000; }
.etq-nx .logo { width:36mm; height:auto; display:block; filter:grayscale(1) brightness(0); }
.etq-nx .meta { display:flex; gap:3.2mm; text-align:right; }
.etq-nx .meta b { font-size:9pt; display:block; white-space:nowrap; }
.etq-nx .destino { background:#000; color:#fff; border-radius:2mm; padding:2.2mm 3.5mm 2.4mm; }
.etq-nx .depto { font-family:"Avenir Next Condensed","Arial Narrow",Arial,sans-serif; font-weight:800; line-height:1; text-transform:uppercase; }
.etq-nx .localidad { font-size:13pt; font-weight:600; margin-top:1mm; }
.etq-nx .dest { display:flex; flex-direction:column; gap:1.2mm; min-height:0; }
.etq-nx .nombre { font-weight:800; line-height:1.05; }
.etq-nx .dir { font-size:11.5pt; line-height:1.2; white-space:pre-line; max-height:14.6mm; overflow:hidden; }
.etq-nx .datos { display:flex; gap:6mm; margin-top:.6mm; }
.etq-nx .datos b { font-size:12pt; }
.etq-nx .nota { border:.4mm solid #000; border-radius:1.6mm; padding:1.6mm 2.4mm; font-size:9.5pt; line-height:1.2; font-weight:600; max-height:14mm; overflow:hidden; }
.etq-nx .flete { margin-top:auto; border:.9mm solid #000; border-radius:1.6mm; padding:1.4mm 3mm; display:flex; align-items:center; justify-content:space-between; gap:3mm; min-height:12mm; }
.etq-nx .flete .que { font-size:17pt; font-weight:800; letter-spacing:.02em; line-height:1; }
.etq-nx .flete .quien { font-size:7.5pt; font-weight:600; margin-top:.6mm; }
.etq-nx .flete .monto { background:#000; color:#fff; border-radius:1.2mm; padding:1.2mm 2.6mm; text-align:center; }
.etq-nx .flete .monto b { font-size:15pt; font-weight:800; display:block; line-height:1; white-space:nowrap; }
.etq-nx .flete .monto .r { font-size:5.5pt; }
.etq-nx .fila { display:flex; gap:2.4mm; align-items:stretch; height:25mm; }
.etq-nx .caja { border:.4mm solid #000; border-radius:1.6mm; padding:2mm 2.4mm; display:flex; flex-direction:column; justify-content:center; }
.etq-nx .agencia { flex:0 0 24mm; overflow:hidden; }
.etq-nx .agencia b { font-weight:800; line-height:1.05; }
.etq-nx .cobro { flex:1; text-align:center; }
.etq-nx .cobro.cobrar { background:#000; color:#fff; }
.etq-nx .cobro.cobrar b { font-size:17pt; font-weight:800; }
.etq-nx .cobro.cobrar .r { font-size:6pt; letter-spacing:.1em; }
.etq-nx .cobro.nocobrar b { font-size:14pt; font-weight:800; letter-spacing:.04em; }
.etq-nx .cobro.nocobrar .r { font-size:5.5pt; letter-spacing:.06em; margin-top:.8mm; }
.etq-nx .cobro.pagado b { font-size:14pt; font-weight:800; letter-spacing:.04em; line-height:1.1; }
.etq-nx .qrbox { flex:0 0 25mm; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:1mm; }
.etq-nx .qrbox img { width:21mm; height:21mm; display:block; image-rendering:pixelated; }
.etq-nx .qrbox .r { font-size:6pt; }
.etq-nx footer { display:flex; justify-content:space-between; align-items:flex-end; border-top:.3mm solid #000; padding-top:1.8mm; font-size:7.5pt; line-height:1.3; }
.etq-nx .rem b { font-size:10pt; display:block; letter-spacing:.02em; }
.etq-nx .gracias { text-align:right; font-size:8pt; font-style:italic; }
/* Compacta: cuando hay mucho texto (dirección larga, nombre en dos líneas,
   nota) todo se achica un poco para que entre en los 150 mm sin cortar nada */
.etq-nx.compacta { gap:1.5mm; padding:4mm 5mm; }
.etq-nx.compacta header { padding-bottom:1.4mm; }
.etq-nx.compacta .destino { padding:1.4mm 3mm 1.6mm; }
.etq-nx.compacta .depto { font-size:22pt !important; }
.etq-nx.compacta .localidad { font-size:11pt; margin-top:.4mm; }
.etq-nx.compacta .dest { gap:.8mm; }
.etq-nx.compacta .nombre { font-size:14pt !important; }
.etq-nx.compacta .dir { font-size:10.5pt; max-height:13.5mm; }
.etq-nx.compacta .datos b { font-size:11pt; }
.etq-nx.compacta .nota { font-size:8.5pt; padding:1.2mm 2.2mm; max-height:13.5mm; }
.etq-nx.compacta .flete { min-height:10mm; padding:1mm 3mm; }
.etq-nx.compacta .flete .que { font-size:15pt; }
.etq-nx.compacta .flete .monto { padding:.8mm 2.4mm; }
.etq-nx.compacta .flete .monto b { font-size:13pt; }
.etq-nx.compacta .fila { height:21mm; }
.etq-nx.compacta .qrbox { flex-basis:21mm; }
.etq-nx.compacta .qrbox img { width:17mm; height:17mm; }
.etq-nx.compacta footer { padding-top:1.2mm; font-size:7pt; line-height:1.2; }
.etq-nx.compacta .rem b { font-size:9pt; }
`;

const fmt = (n) => `$ ${Number(n || 0).toLocaleString("es-UY", { maximumFractionDigits: 0 })}`;

// Los nombres largos ("Treinta y Tres") bajan de tamaño para entrar en una línea
const tamDepto = (t) => (t.length > 12 ? "28pt" : t.length > 10 ? "31pt" : "34pt");
const tamNombre = (t) => (t.length > 30 ? "14pt" : t.length > 22 ? "16pt" : "19pt");
const tamAgencia = (t) => (t.length > 8 ? "10pt" : t.length > 4 ? "14pt" : "20pt");

export default function EtiquetaEnvio({ venta }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (!venta?.id) return;
    QRCode.toDataURL(`${window.location.origin}/sale-detail?id=${venta.id}`, { margin: 0, width: 300, errorCorrectionLevel: "M" })
      .then(setQr).catch(() => setQr(""));
  }, [venta?.id]);

  if (!venta?.shipping) return null;
  const bultos = Math.max(Number(venta.ship_packages) || 1, 1);
  const saldo = saldoVenta(venta);
  const cobro = cobroEnvio(venta);
  const depto = venta.ship_department || "";
  const nombre = venta.ship_name || "";
  const agencia = venta.ship_agency || "";
  // Cuánto texto lleva (líneas aproximadas): con mucho, va la versión compacta
  const lineasDir = (venta.ship_address || "").split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 40)), 0);
  const lineasNombre = nombre.length > 24 ? 2 : 1;
  // La nota suma una línea más por el recuadro y el rótulo
  const lineasNota = venta.ship_notes ? Math.ceil(venta.ship_notes.length / 55) + 1 : 0;
  const compacta = lineasDir + lineasNombre + lineasNota + (venta.ship_locality ? 1 : 0) >= 5;
  const fecha = moment(venta.sale_date || venta.created_at || venta.createdAt).format("DD/MM/YYYY");

  return createPortal(
    <div className="doc-imprimible" data-doc="etiqueta">
      <style>{CSS}</style>
      {Array.from({ length: bultos }, (_, n) => (
        <section className={`etq-nx${compacta ? " compacta" : ""}`} key={n}>
          <header>
            <img className="logo" src="/nexor-logo-dark.svg" alt="Nexor" />
            <div className="meta">
              <div><span className="r">Venta</span><b>{venta.sale_number}</b></div>
              <div><span className="r">Fecha</span><b>{fecha}</b></div>
              <div><span className="r">Bulto</span><b>{n + 1}/{bultos}</b></div>
            </div>
          </header>
          <div className="destino">
            <div className="depto" style={{ fontSize: tamDepto(depto) }}>{depto}</div>
            {venta.ship_locality && <div className="localidad">{venta.ship_locality}</div>}
          </div>
          <div className="dest">
            <span className="r">Destinatario</span>
            <div className="nombre" style={{ fontSize: tamNombre(nombre) }}>{nombre}</div>
            <div className="dir">{venta.ship_address}</div>
            <div className="datos">
              {venta.ship_doc && <div><span className="r">Cédula / RUT</span><b>{venta.ship_doc}</b></div>}
              {venta.ship_phone && <div><span className="r">Celular</span><b>{venta.ship_phone}</b></div>}
            </div>
          </div>
          {venta.ship_notes && <div className="nota"><span className="r">Nota</span>{venta.ship_notes}</div>}
          {venta.ship_freight === "pago" ? (
            <div className="flete"><div><div className="que">FLETE PAGO</div><div className="quien">El envío lo paga Nexor</div></div></div>
          ) : (
            <div className="flete">
              <div><div className="que">FLETE DESTINO</div><div className="quien">El envío lo paga quien recibe</div></div>
              {Number(venta.ship_freight_amount) > 0 && <div className="monto"><span className="r">Cobrar flete</span><b>{fmt(venta.ship_freight_amount)}</b></div>}
            </div>
          )}
          <div className="fila">
            <div className="caja agencia"><span className="r">Agencia</span><b style={{ fontSize: tamAgencia(agencia) }}>{agencia || "—"}</b></div>
            {cobro === "reembolso" ? <div className="caja cobro cobrar"><span className="r">Producto · contra reembolso</span><b>{fmt(saldo)}</b></div>
              : cobro === "noCobrar" ? <div className="caja cobro nocobrar"><span className="r">Producto</span><b>NO COBRAR</b></div>
              : <div className="caja cobro pagado"><span className="r">Producto</span><b>PAGO</b></div>}
            <div className="qrbox">{qr && <img src={qr} alt="" />}<span className="r">Ver venta</span></div>
          </div>
          <footer>
            <div className="rem"><span className="r">Remitente</span><b>NEXOR PRIME</b>RUT 218815830012<br />Berlin 3651, Montevideo · 096 650 277</div>
            <div className="gracias">¡Gracias por<br />confiar en <b>Nexor</b>!</div>
          </footer>
        </section>
      ))}
    </div>,
    document.body
  );
}
