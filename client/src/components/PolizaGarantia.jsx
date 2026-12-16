import { createPortal } from "react-dom";
import moment from "moment";
import { itemsConGarantia, textoGarantia, venceGarantia } from "../lib/garantia";

/**
 * Certificado de garantía de una venta de productos (A4).
 *
 * Es distinto de la póliza de los servicios del taller (las imágenes
 * public/garantia-3/6/12.png de ServiceOrderDetail), que sigue igual: esta
 * habla de productos comprados y trae los datos de la venta, con el plazo
 * y el vencimiento de cada producto.
 *
 * Se dibuja oculta y solo aparece al imprimir con imprimirDocumento("garantia").
 */

const NARANJA = "#E8461E";
const DURAZNO = "#FCD9CB";

const s = {
  hoja: { width: "210mm", minHeight: "297mm", padding: "12mm 18mm 8mm", boxSizing: "border-box", fontFamily: "Poppins, system-ui, sans-serif", color: "#111", fontSize: "9.5pt", lineHeight: 1.45, background: "#fff" },
  cabecera: { display: "flex", justifyContent: "space-between", alignItems: "flex-start" },
  logo: { height: "9mm" },
  venta: { textAlign: "right", fontSize: "9pt", color: "#444" },
  titulo: { fontSize: "21pt", fontWeight: 700, margin: "6mm 0 2.5mm" },
  intro: { margin: "0 0 4mm" },
  datos: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.5mm 8mm", marginBottom: "4mm", padding: "3mm 4mm", border: "1px solid #e5e5e5", borderRadius: "2.5mm" },
  dato: { display: "flex", gap: "2mm", borderBottom: "1px dotted #ccc", paddingBottom: "0.8mm", minHeight: "5mm" },
  rotulo: { color: "#666", whiteSpace: "nowrap" },
  tabla: { width: "100%", borderCollapse: "separate", borderSpacing: 0, border: "1px solid #e5e5e5", borderRadius: "2.5mm", overflow: "hidden", marginBottom: "4mm" },
  th: { background: DURAZNO, textAlign: "left", fontWeight: 600, fontStyle: "italic", padding: "2.8mm 4mm", fontSize: "9pt" },
  td: { padding: "2.8mm 4mm", borderTop: "1px solid #e5e5e5", verticalAlign: "top" },
  seccion: { fontSize: "12.5pt", fontWeight: 700, margin: "3.5mm 0 1.5mm" },
  lista: { margin: 0, paddingLeft: "6mm", listStyle: "disc" },
  pie: { marginTop: "4mm", paddingTop: "3mm", borderTop: "1px solid #e5e5e5", fontSize: "8pt", color: "#444", display: "flex", justifyContent: "space-between", gap: "6mm" },
};

export default function PolizaGarantia({ venta, items }) {
  const conGarantia = itemsConGarantia(items);
  if (!venta) return null;
  // Renglones vacíos para completar a mano después de imprimir (un producto
  // que no tenía garantía cargada, un número de serie…)
  const renglonesAMano = conGarantia.length ? 2 : 3;
  const tdMano = { ...s.td, height: "9mm", borderTop: "1px dashed #888" };
  const fecha = venta.sale_date || venta.created_at || venta.createdAt;

  return createPortal(
    <div className="doc-imprimible" data-doc="garantia">
      <div style={s.hoja}>
        <div style={s.cabecera}>
          <img src="/nexor-logo-dark.svg" alt="Nexor" style={s.logo} />
          <div style={s.venta}>
            <div><b>Venta {venta.sale_number}</b></div>
            <div>{moment(fecha).format("DD/MM/YYYY")}</div>
          </div>
        </div>

        <h1 style={s.titulo}>Certificado de garantía</h1>
        <p style={s.intro}>
          Gracias por tu compra en <b>Nexor</b>. Este certificado respalda los productos detallados abajo contra
          defectos de fabricación, por el plazo indicado para cada uno a partir de la fecha de compra.
        </p>

        <div style={s.datos}>
          <div style={s.dato}><span style={s.rotulo}>Cliente:</span><b>{venta.customer_name || ""}</b></div>
          <div style={s.dato}><span style={s.rotulo}>Teléfono:</span>{venta.customer_phone || ""}</div>
          <div style={s.dato}><span style={s.rotulo}>Fecha de compra:</span>{moment(fecha).format("DD/MM/YYYY")}</div>
          <div style={s.dato}><span style={s.rotulo}>N.º de venta:</span>{venta.sale_number}</div>
        </div>

        <table style={s.tabla}>
          <thead>
            <tr>
              <th style={{ ...s.th, width: "48%" }}>Producto</th>
              <th style={{ ...s.th, textAlign: "center" }}>Cant.</th>
              <th style={s.th}>Garantía</th>
              <th style={s.th}>Vence</th>
            </tr>
          </thead>
          <tbody>
            {conGarantia.map((i, n) => (
              <tr key={n} style={{ breakInside: "avoid" }}>
                <td style={s.td}><b>{i.product_name}</b>{i.sku ? <div style={{ fontSize: "8pt", color: "#777" }}>{i.sku}</div> : null}</td>
                <td style={{ ...s.td, textAlign: "center" }}>{i.quantity}</td>
                <td style={s.td}>{textoGarantia(i.warranty_months)}</td>
                <td style={{ ...s.td, fontWeight: 600 }}>{venceGarantia(fecha, i.warranty_months).format("DD/MM/YYYY")}</td>
              </tr>
            ))}
            {Array.from({ length: renglonesAMano }, (_, n) => (
              <tr key={`mano-${n}`} style={{ breakInside: "avoid" }}>
                <td style={tdMano}>{n === 0 && <span style={{ fontSize: "7pt", color: "#999" }}>Completar a mano:</span>}</td>
                <td style={tdMano} /><td style={tdMano} /><td style={tdMano} />
              </tr>
            ))}
            <tr style={{ breakInside: "avoid" }}>
              <td style={{ ...s.td, background: "#fafafa" }}><b>Protección al consumidor</b></td>
              <td style={{ ...s.td, background: "#fafafa" }} />
              <td style={{ ...s.td, background: "#fafafa" }}>5 días corridos</td>
              <td style={{ ...s.td, background: "#fafafa", fontSize: "8.5pt" }}>Cambio o devolución por fallas críticas de origen</td>
            </tr>
          </tbody>
        </table>

        <h2 style={s.seccion}>1. Qué cubre la garantía</h2>
        <ul style={s.lista}>
          <li style={{ marginBottom: "1mm" }}>Reparación o, si no es posible, reemplazo sin costo del producto que presente fallas de fabricación dentro del plazo indicado.</li>
          <li style={{ marginBottom: "1mm" }}>El diagnóstico y la mano de obra de la reparación no tienen costo.</li>
          <li style={{ marginBottom: "1mm" }}>El plazo máximo de resolución es de 30 días hábiles desde que recibimos el producto.</li>
        </ul>

        <h2 style={s.seccion}>2. Qué no cubre</h2>
        <ul style={s.lista}>
          <li style={{ marginBottom: "1mm" }}><b>Mal uso:</b> golpes, roturas, humedad, filtraciones o exposición a calor excesivo.</li>
          <li style={{ marginBottom: "1mm" }}><b>Instalación incorrecta:</b> daños por conexiones mal hechas, cortocircuitos o alimentación inadecuada.</li>
          <li style={{ marginBottom: "1mm" }}><b>Intervención de terceros:</b> aperturas, reparaciones o modificaciones del producto hechas fuera de Nexor.</li>
          <li style={{ marginBottom: "1mm" }}><b>Alteraciones:</b> instalación de software no oficial o cambios en el sistema operativo del equipo.</li>
          <li style={{ marginBottom: "1mm" }}>Rayones, marcas y el desgaste normal por el uso.</li>
        </ul>

        <h2 style={s.seccion}>3. Cómo hacer un reclamo</h2>
        <ol style={{ ...s.lista, listStyle: "decimal" }}>
          <li style={{ marginBottom: "1mm" }}>Escribinos por WhatsApp al <b>096 650 277</b> con el número de venta de este certificado.</li>
          <li style={{ marginBottom: "1mm" }}>Presentá este certificado o el comprobante de compra (físico o digital).</li>
          <li style={{ marginBottom: "1mm" }}>Entregá el producto con sus accesorios y, si es posible, en su caja original. Nuestro equipo técnico lo revisa para determinar el origen de la falla.</li>
        </ol>

        <div style={s.pie}>
          <div>
            <b>Horarios de atención</b><br />
            Lunes a viernes: 09:00 a 18:00 hs.<br />
            Sábados: 09:00 a 13:00 hs.
          </div>
          <div style={{ textAlign: "right" }}>
            <b style={{ color: NARANJA }}>Nexor</b> · Especialistas en instalaciones multimedia<br />
            RUT 218815830012 · Berlin 3651, Montevideo<br />
            WhatsApp 096 650 277
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
