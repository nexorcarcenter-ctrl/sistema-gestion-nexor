import { useRef, useState } from "react";
import { ImagePlus, Trash2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/entities/base";

const LADO_MAX = 900;

// Achica la foto en el navegador antes de subirla: una foto de celular pesa
// 3-5 MB y aca alcanza con ~100 KB. Sale siempre en JPG, con fondo blanco
// (un PNG transparente quedaria negro).
export async function achicarFoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("No se pudo leer la foto. Probá con un JPG o PNG."));
      i.src = url;
    });
    const escala = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * escala);
    canvas.height = Math.round(img.naturalHeight * escala);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Aplica lo que se eligio en el formulario, despues de guardar el producto
export async function aplicarFoto(productId, foto) {
  if (!foto || !productId) return;
  if (foto.quitar) {
    await apiFetch(`/api/product-images/${productId}`, { method: "DELETE" });
  } else if (foto.dataUrl) {
    await apiFetch(`/api/product-images/${productId}`, { method: "PUT", body: JSON.stringify({ data: foto.dataUrl }) });
  }
}

/**
 * Recuadro de la foto en la ficha del producto. No sube nada: avisa con
 * onChange({ dataUrl }) o onChange({ quitar: true }) y se sube al guardar,
 * asi "Cancelar" no deja una foto cambiada.
 */
export default function ProductPhotoPicker({ actual, foto, onChange }) {
  const inputRef = useRef(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);

  const vista = foto?.quitar ? null : foto?.dataUrl || actual || null;

  const elegir = async (file) => {
    setError("");
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Eso no es una imagen.");
    setCargando(true);
    try {
      onChange({ dataUrl: await achicarFoto(file) });
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const abrir = () => inputRef.current?.click();

  return (
    <div className="flex items-center gap-4">
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => elegir(e.target.files?.[0])} />
      <button
        type="button"
        onClick={abrir}
        onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastrando(false); elegir(e.dataTransfer.files?.[0]); }}
        className={`w-28 h-28 flex-shrink-0 rounded-lg overflow-hidden flex flex-col items-center justify-center text-xs transition-colors ${
          vista ? "border border-slate-200" : "border-2 border-dashed"
        } ${arrastrando ? "border-[#E8461E] bg-[#E8461E]/5" : vista ? "" : "border-slate-300 text-slate-500 hover:border-[#E8461E] hover:text-[#E8461E]"}`}
        aria-label={vista ? "Cambiar foto" : "Agregar foto"}
      >
        {cargando ? (
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#E8461E]" />
        ) : vista ? (
          <img src={vista} alt="" className="w-full h-full object-cover" />
        ) : (
          <>
            <ImagePlus className="h-7 w-7 mb-1" />
            Agregar foto
          </>
        )}
      </button>
      <div className="space-y-2">
        {vista ? (
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={abrir}><RefreshCw className="h-3.5 w-3.5 mr-1.5" />Cambiar</Button>
            <Button type="button" variant="outline" size="sm" className="text-red-600 hover:text-red-700" onClick={() => onChange(actual ? { quitar: true } : null)}>
              <Trash2 className="h-3.5 w-3.5 mr-1.5" />Quitar
            </Button>
          </div>
        ) : (
          <p className="text-xs text-slate-500 max-w-[220px]">Tocá el recuadro para subir una foto o sacarla con el celular. En la computadora también podés arrastrarla.</p>
        )}
        {foto && <p className="text-xs text-amber-600">Se guarda al tocar Guardar.</p>}
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
    </div>
  );
}
