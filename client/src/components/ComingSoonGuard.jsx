import { useState, useEffect } from "react";
import User from "@/entities/User";
import { puedeUsuario } from "@/permissions";
import { Lock } from "lucide-react";

/**
 * Tapa una sección con el cartel de "Próximamente".
 *
 * Sirve para dos cosas distintas que se ven igual: módulos a medio terminar
 * y módulos terminados que todavía no se le habilitan a todos. Cuál de las
 * dos aplica lo decide el permiso que se le pase.
 */
export default function ComingSoonGuard({
  children,
  permiso = "verModulosEnConstruccion",
  // Un módulo ya terminado que un rol no tiene habilitado no es "próximamente"
  titulo = "Próximamente",
  mensaje = "Esta sección estará disponible pronto.",
}) {
  const [habilitado, setHabilitado] = useState(null);
  const [oculto, setOculto] = useState(false);

  useEffect(() => {
    User.me()
      .then((u) => {
        setHabilitado(puedeUsuario(u, permiso));
        // Se le ocultó a esta persona: para ella la sección todavía no existe
        setOculto(permiso === "gestionarCompras" && u?.comprasOcultas === true);
      })
      .catch(() => setHabilitado(false));
  }, [permiso]);

  if (habilitado === null) return null;
  if (habilitado) return children;

  const cartel = oculto
    ? { titulo: "Próximamente", mensaje: "Esta sección estará disponible pronto." }
    : { titulo, mensaje };

  return (
    <div className="relative min-h-[70vh]">
      <div className="blur-sm pointer-events-none select-none opacity-50">
        {children}
      </div>
      <div className="absolute inset-0 flex items-center justify-center z-10">
        <div className="bg-white/90 backdrop-blur-md border border-slate-200 rounded-2xl shadow-2xl p-10 text-center max-w-sm mx-4">
          <div className="w-16 h-16 bg-[#0D0D0F] rounded-2xl flex items-center justify-center mx-auto mb-5">
            <Lock className="h-8 w-8 text-[#CCFF00]" />
          </div>
          <h2 className="text-2xl font-bold text-slate-800 mb-2">{cartel.titulo}</h2>
          <p className="text-slate-500 text-sm">{cartel.mensaje}</p>
        </div>
      </div>
    </div>
  );
}
