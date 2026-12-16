import { createPortal } from "react-dom";
import moment from "moment";
import { itemsConGarantia, textoGarantia, venceGarantia } from "../lib/garantia";

/**
 * Certificado de garantía (A4). Un solo diseño para los dos casos:
 *
 * - Venta de productos: <PolizaGarantia venta={sale} items={items} />
 *   Cada producto con su plazo, copiado del producto al momento de vender.
 *
 * - Orden de servicio: <PolizaGarantia orden={order} manoDeObra={12} items={productosUsados} />
 *   Primer renglón: la instalación / mano de obra, con el plazo que elige
 *   Alexander. Abajo, los productos instalados, cada uno con el suyo.
 *
 * Se arma en el momento con los datos de la venta u orden; no se guarda aparte.
 * Por defecto se dibuja oculta y solo aparece al imprimir con
 * imprimirDocumento("garantia"). Con enLinea se dibuja en el lugar (para que
 * salga en la hoja siguiente al imprimir la orden completa).
 */

const NARANJA = "#E8461E";
const DURAZNO = "#FCD9CB";

const s = {
  hoja: { width: "210mm", minHeight: "290mm", padding: "12mm 18mm 8mm", boxSizing: "border-box", fontFamily: "Poppins, system-ui, sans-serif", color: "#111", fontSize: "9pt", lineHeight: 1.38, background: "#fff" },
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
  chico: { fontSize: "8pt", color: "#777" },
  seccion: { fontSize: "12.5pt", fontWeight: 700, margin: "3.5mm 0 1.5mm" },
  lista: { margin: 0, paddingLeft: "6mm", listStyle: "disc" },
  li: { marginBottom: "1mm" },
  pie: { marginTop: "4mm", paddingTop: "3mm", borderTop: "1px solid #e5e5e5", fontSize: "8pt", color: "#444", display: "flex", justifyContent: "space-between", gap: "6mm" },
};

const Li = ({ children }) => <li style={s.li}>{children}</li>;

export default function PolizaGarantia({ venta, orden, manoDeObra, items, enLinea = false }) {
  if (!venta && !orden) return null;
  const esServicio = !!orden;
  const conGarantia = itemsConGarantia(items);

  // Datos comunes, vengan de una venta o de una orden de servicio
  const d = esServicio
    ? {
        numero: orden.orderNumber || orden.order_number || "",
        rotuloNumero: "Orden",
        // Columnas DATE: llegan como "2026-12-16T00:00:00.000Z"; se toma solo el día
        // para que la zona horaria no lo corra al anterior
        fecha: (() => {
          const dia = orden.deliveryDate || orden.delivery_date || orden.entryDate || orden.entry_date;
          return dia ? String(dia).slice(0, 10) : orden.createdAt || orden.created_at;
        })(),
        rotuloFecha: "Fecha de entrega",
        cliente: orden.customerName || orden.customer_name || "",
        telefono: orden.customerPhone || orden.customer_phone || "",
        vehiculo: [orden.carBrand || orden.car_brand, orden.carModel || orden.car_model, orden.carPlate || orden.car_plate].filter(Boolean).join(" · "),
        servicios: (orden.servicios || []).filter(Boolean),
      }
    : {
        numero: venta.sale_number,
        rotuloNumero: "Venta",
        fecha: venta.sale_date || venta.created_at || venta.createdAt,
        rotuloFecha: "Fecha de compra",
        cliente: venta.customer_name || "",
        telefono: venta.customer_phone || "",
      };
  const fecha = moment(d.fecha);
  const mesesMano = Number(manoDeObra) || 0;

  // Renglones vacíos para completar a mano después de imprimir (un producto
  // que no tenía garantía cargada, un número de serie…)
  const renglonesAMano = conGarantia.length ? 2 : 3;
  const tdMano = { ...s.td, height: "9mm", borderTop: "1px dashed #888" };
  const gris = { ...s.td, background: "#fafafa" };

  const hoja = (
    <div style={s.hoja}>
      <div style={s.cabecera}>
        <img src="/nexor-logo-dark.svg" alt="Nexor" style={s.logo} />
        <div style={s.venta}>
          <div><b>{d.rotuloNumero} {d.numero}</b></div>
          <div>{fecha.format("DD/MM/YYYY")}</div>
        </div>
      </div>

      <h1 style={s.titulo}>Certificado de garantía</h1>
      {esServicio ? (
        <p style={s.intro}>
          Gracias por confiar en <b>Nexor</b>. Este certificado respalda el trabajo de instalación realizado en tu
          vehículo y los productos instalados, por el plazo indicado para cada uno a partir de la fecha de entrega.
        </p>
      ) : (
        <p style={s.intro}>
          Gracias por tu compra en <b>Nexor</b>. Este certificado respalda los productos detallados abajo contra
          defectos de fabricación, por el plazo indicado para cada uno a partir de la fecha de compra.
        </p>
      )}

      <div style={s.datos}>
        <div style={s.dato}><span style={s.rotulo}>Cliente:</span><b>{d.cliente}</b></div>
        <div style={s.dato}><span style={s.rotulo}>Teléfono:</span>{d.telefono}</div>
        {esServicio && <div style={s.dato}><span style={s.rotulo}>Vehículo:</span>{d.vehiculo}</div>}
        <div style={s.dato}><span style={s.rotulo}>{d.rotuloFecha}:</span>{fecha.format("DD/MM/YYYY")}</div>
        {!esServicio && <div style={s.dato}><span style={s.rotulo}>N.º de venta:</span>{d.numero}</div>}
      </div>

      <table style={s.tabla}>
        <thead>
          <tr>
            <th style={{ ...s.th, width: "48%" }}>{esServicio ? "Concepto" : "Producto"}</th>
            <th style={{ ...s.th, textAlign: "center" }}>Cant.</th>
            <th style={s.th}>Garantía</th>
            <th style={s.th}>Vence</th>
          </tr>
        </thead>
        <tbody>
          {esServicio && mesesMano > 0 && (
            <tr style={{ breakInside: "avoid" }}>
              <td style={s.td}>
                <b>Instalación / mano de obra</b>
                {d.servicios.length > 0 && <div style={s.chico}>{d.servicios.join(" · ")}</div>}
              </td>
              <td style={{ ...s.td, textAlign: "center" }}>—</td>
              <td style={s.td}>{textoGarantia(mesesMano)}</td>
              <td style={{ ...s.td, fontWeight: 600 }}>{venceGarantia(d.fecha, mesesMano).format("DD/MM/YYYY")}</td>
            </tr>
          )}
          {conGarantia.map((i, n) => (
            <tr key={n} style={{ breakInside: "avoid" }}>
              <td style={s.td}><b>{i.product_name}</b>{i.sku ? <div style={s.chico}>{i.sku}</div> : null}</td>
              <td style={{ ...s.td, textAlign: "center" }}>{i.quantity}</td>
              <td style={s.td}>{textoGarantia(i.warranty_months)}</td>
              <td style={{ ...s.td, fontWeight: 600 }}>{venceGarantia(d.fecha, i.warranty_months).format("DD/MM/YYYY")}</td>
            </tr>
          ))}
          {Array.from({ length: renglonesAMano }, (_, n) => (
            <tr key={`mano-${n}`} style={{ breakInside: "avoid" }}>
              <td style={tdMano}>{n === 0 && <span style={{ fontSize: "7pt", color: "#999" }}>Completar a mano:</span>}</td>
              <td style={tdMano} /><td style={tdMano} /><td style={tdMano} />
            </tr>
          ))}
          <tr style={{ breakInside: "avoid" }}>
            <td style={gris}><b>Protección al consumidor</b></td>
            <td style={gris} />
            <td style={gris}>5 días corridos</td>
            <td style={{ ...gris, fontSize: "8.5pt" }}>Cambio o devolución por fallas críticas de origen</td>
          </tr>
        </tbody>
      </table>

      <h2 style={s.seccion}>1. Qué cubre la garantía</h2>
      {esServicio ? (
        <ul style={s.lista}>
          <Li><b>Instalación / mano de obra:</b> corrección sin costo de cualquier inconveniente derivado de la instalación realizada por nuestro personal (conexiones, cableado, fijaciones y terminaciones).</Li>
          <Li><b>Productos instalados:</b> reparación o, si no es posible, reemplazo sin costo del producto que presente fallas de fabricación dentro de su plazo, incluidos el desmontaje y la reinstalación.</Li>
          <Li>El plazo máximo de resolución es de 30 días hábiles desde que recibimos el vehículo o el producto.</Li>
        </ul>
      ) : (
        <ul style={s.lista}>
          <Li>Reparación o, si no es posible, reemplazo sin costo del producto que presente fallas de fabricación dentro del plazo indicado.</Li>
          <Li>El diagnóstico y la mano de obra de la reparación no tienen costo.</Li>
          <Li>El plazo máximo de resolución es de 30 días hábiles desde que recibimos el producto.</Li>
        </ul>
      )}

      <h2 style={s.seccion}>2. Qué no cubre</h2>
      <ul style={s.lista}>
        <Li><b>Mal uso:</b> golpes, roturas, humedad, filtraciones o exposición a calor excesivo.</Li>
        {esServicio ? (
          <Li><b>Intervención de terceros:</b> reparaciones o modificaciones del cableado o de los productos hechas fuera de Nexor.</Li>
        ) : (
          <>
            <Li><b>Instalación incorrecta:</b> daños por conexiones mal hechas, cortocircuitos o alimentación inadecuada.</Li>
            <Li><b>Intervención de terceros:</b> aperturas, reparaciones o modificaciones del producto hechas fuera de Nexor.</Li>
          </>
        )}
        <Li><b>Alteraciones:</b> instalación de software no oficial o cambios en el sistema operativo del equipo.</Li>
        <Li>Rayones, marcas y el desgaste normal por el uso.</Li>
      </ul>

      <h2 style={s.seccion}>3. Cómo hacer un reclamo</h2>
      <ol style={{ ...s.lista, listStyle: "decimal" }}>
        <Li>Escribinos por WhatsApp al <b>096 650 277</b> con el número de {d.rotuloNumero.toLowerCase()} de este certificado.</Li>
        <Li>Presentá este certificado o el comprobante de {esServicio ? "pago" : "compra"} (físico o digital).</Li>
        {esServicio ? (
          <Li>Coordinamos la revisión del vehículo en el taller para determinar el origen de la falla.</Li>
        ) : (
          <Li>Entregá el producto con sus accesorios y, si es posible, en su caja original. Nuestro equipo técnico lo revisa para determinar el origen de la falla.</Li>
        )}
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
  );

  if (enLinea) return hoja;
  return createPortal(<div className="doc-imprimible" data-doc="garantia">{hoja}</div>, document.body);
}
