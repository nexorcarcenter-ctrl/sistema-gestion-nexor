/**
 * Imprime un solo documento de la página (la garantía, la etiqueta…), con su
 * propio tamaño de hoja, sin el resto de la pantalla.
 *
 * El documento se dibuja siempre, oculto, dentro de un
 * <div className="doc-imprimible" data-doc="garantia">. Al imprimir se marca
 * el body con el documento elegido y el CSS (index.css) esconde todo lo demás.
 * Cada tipo de documento puede ir a una impresora distinta: el diálogo de
 * impresión deja elegirla.
 */
export function imprimirDocumento(doc, tamanioHoja = "A4") {
  const estilo = document.createElement("style");
  estilo.textContent = `@page { size: ${tamanioHoja}; margin: 0; }`;
  document.head.appendChild(estilo);
  document.body.dataset.imprimir = doc;
  const terminar = () => {
    delete document.body.dataset.imprimir;
    estilo.remove();
    window.removeEventListener("afterprint", terminar);
  };
  window.addEventListener("afterprint", terminar);
  window.print();
}
