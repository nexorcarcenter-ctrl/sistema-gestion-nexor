import { useState, useEffect } from "react";
import User from "@/entities/User";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Users, Plus, Edit2, KeyRound, PowerOff, Power, ShieldCheck, User as UserIcon, Hash, Trash2 } from "lucide-react";

const CARGO_OPTIONS = ["Técnico", "Vendedor", "Administrativo", "Gerente", "otro"];

function UserFormDialog({ open, onClose, onSave, saving, error }) {
  const [form, setForm] = useState({ fullName: "", username: "", password: "", cargo: "Técnico", role: "user" });
  const update = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (open) setForm({ fullName: "", username: "", password: "", cargo: "Técnico", role: "user" });
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-[#E8461E]" />Nuevo Usuario
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Nombre completo</Label>
            <Input placeholder="Ej: Juan Pérez" value={form.fullName} onChange={e => update("fullName", e.target.value)} />
          </div>
          <div>
            <Label>Usuario</Label>
            <Input type="text" placeholder="Ej: juan" value={form.username} onChange={e => update("username", e.target.value)} />
          </div>
          <div>
            <Label>Contraseña</Label>
            <Input type="password" placeholder="Mínimo 6 caracteres" value={form.password} onChange={e => update("password", e.target.value)} />
          </div>
          <div>
            <Label>Cargo</Label>
            <select
              value={form.cargo}
              onChange={e => update("cargo", e.target.value)}
              className="w-full h-9 px-3 rounded-md border border-input bg-background text-sm"
            >
              {CARGO_OPTIONS.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <Label>Rol</Label>
            <select
              value={form.role}
              onChange={e => update("role", e.target.value)}
              className="w-full h-9 px-3 rounded-md border border-input bg-background text-sm"
            >
              <option value="user">Colaborador</option>
              <option value="gerente">Gerente</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button
              className="bg-[#E8461E] hover:bg-[#c73a15]"
              onClick={() => onSave(form)}
              disabled={saving || !form.fullName || !form.username || !form.password}
            >
              {saving ? "Creando..." : "Crear Usuario"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditUserDialog({ open, onClose, user, onSave, saving, error }) {
  const [form, setForm] = useState({ fullName: "", username: "", cargo: "", role: "user", comprasOcultas: false });
  const update = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (user) setForm({ fullName: user.fullName || "", username: user.username || "", cargo: user.cargo || "otro", role: user.role || "user", comprasOcultas: user.comprasOcultas === true });
  }, [user]);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Edit2 className="h-5 w-5 text-[#E8461E]" />Editar Usuario
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Nombre completo</Label>
            <Input value={form.fullName} onChange={e => update("fullName", e.target.value)} />
          </div>
          <div>
            <Label>Usuario</Label>
            <Input type="text" value={form.username} onChange={e => update("username", e.target.value)} />
          </div>
          <div>
            <Label>Cargo</Label>
            <select
              value={form.cargo}
              onChange={e => update("cargo", e.target.value)}
              className="w-full h-9 px-3 rounded-md border border-input bg-background text-sm"
            >
              {CARGO_OPTIONS.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <Label>Rol</Label>
            <select
              value={form.role}
              onChange={e => update("role", e.target.value)}
              className="w-full h-9 px-3 rounded-md border border-input bg-background text-sm"
            >
              <option value="user">Colaborador</option>
              <option value="gerente">Gerente</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          {form.role === "gerente" && (
            <label className="flex items-start gap-2.5 text-sm text-slate-700 bg-slate-50 rounded-lg px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[#E8461E]"
                checked={form.comprasOcultas}
                onChange={e => update("comprasOcultas", e.target.checked)}
              />
              <span>
                Compras y Proveedores en "Próximamente"
                <span className="block text-xs text-slate-500">Sigue siendo gerente para todo lo demás, pero no puede entrar a esas secciones.</span>
              </span>
            </label>
          )}
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button className="bg-[#E8461E] hover:bg-[#c73a15]" onClick={() => onSave(form)} disabled={saving || !form.fullName || !form.username}>
              {saving ? "Guardando..." : "Guardar"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ open, onClose, user, onSave, saving, error }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  useEffect(() => { if (open) { setPassword(""); setConfirm(""); } }, [open]);

  const mismatch = confirm && password !== confirm;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-[#E8461E]" />
            Cambiar Contraseña — {user?.fullName}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Nueva contraseña</Label>
            <Input type="password" placeholder="Mínimo 6 caracteres" value={password} onChange={e => setPassword(e.target.value)} />
          </div>
          <div>
            <Label>Confirmar contraseña</Label>
            <Input type="password" placeholder="Repetí la contraseña" value={confirm} onChange={e => setConfirm(e.target.value)} className={mismatch ? "border-red-400" : ""} />
            {mismatch && <p className="text-xs text-red-500 mt-1">Las contraseñas no coinciden</p>}
          </div>
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button
              className="bg-[#E8461E] hover:bg-[#c73a15]"
              onClick={() => onSave(password)}
              disabled={saving || !password || password !== confirm || password.length < 6}
            >
              {saving ? "Guardando..." : "Cambiar Contraseña"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SetPinDialog({ open, onClose, user, onSave, saving, error }) {
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");

  useEffect(() => { if (open) { setPin(""); setConfirm(""); } }, [open]);

  const mismatch = confirm && pin !== confirm;
  const invalid = pin && !/^\d{4,6}$/.test(pin);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Hash className="h-5 w-5 text-[#E8461E]" />
            PIN de Caja — {user?.fullName}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
            El PIN se usa para identificar al cajero al operar la caja. Solo vos como administrador podés setearlo.
          </p>
          <div>
            <Label>Nuevo PIN (4–6 dígitos)</Label>
            <Input
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="••••"
              value={pin}
              onChange={e => setPin(e.target.value.replace(/\D/g, ""))}
            />
            {invalid && <p className="text-xs text-red-500 mt-1">Solo números, entre 4 y 6 dígitos</p>}
          </div>
          <div>
            <Label>Confirmar PIN</Label>
            <Input
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="••••"
              value={confirm}
              onChange={e => setConfirm(e.target.value.replace(/\D/g, ""))}
              className={mismatch ? "border-red-400" : ""}
            />
            {mismatch && <p className="text-xs text-red-500 mt-1">Los PINs no coinciden</p>}
          </div>
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button
              className="bg-[#E8461E] hover:bg-[#c73a15]"
              onClick={() => onSave(pin)}
              disabled={saving || !pin || pin !== confirm || invalid}
            >
              {saving ? "Guardando..." : "Guardar PIN"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// "hace 5 min", "hoy 11:21", "ayer 18:03", "12/10 09:15"
function cuando(fecha) {
  if (!fecha) return null;
  const d = new Date(fecha);
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  const hora = d.toLocaleTimeString("es-UY", { hour: "2-digit", minute: "2-digit" });
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const ayer = new Date(hoy.getTime() - 86400000);
  if (d >= hoy) return `hoy ${hora}`;
  if (d >= ayer) return `ayer ${hora}`;
  return `${d.toLocaleDateString("es-UY", { day: "2-digit", month: "2-digit", year: d.getFullYear() === hoy.getFullYear() ? undefined : "2-digit" })} ${hora}`;
}

// Navegador y sistema, en corto: "Chrome · Windows"
function dispositivo(ua = "") {
  const nav = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  const so = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return [nav, so].filter(Boolean).join(" · ");
}

function HistorialIngresos({ user, onClose }) {
  const [ingresos, setIngresos] = useState(null);
  useEffect(() => {
    if (!user) return;
    setIngresos(null);
    User.logins(user.id).then(setIngresos).catch(() => setIngresos([]));
  }, [user]);
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Ingresos — {user?.fullName || user?.username}</DialogTitle></DialogHeader>
        {ingresos === null ? <p className="text-sm text-slate-400 py-6 text-center">Cargando…</p> : ingresos.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">Todavía no hay ingresos registrados</p>
        ) : (
          <div className="divide-y max-h-80 overflow-y-auto">
            {ingresos.map((x, i) => (
              <div key={i} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-700">{new Date(x.logged_at).toLocaleString("es-UY", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                <span className="text-xs text-slate-400">{dispositivo(x.user_agent)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-slate-400">Muestra los últimos 30 ingresos con usuario y contraseña.</p>
      </DialogContent>
    </Dialog>
  );
}

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [resetUser, setResetUser] = useState(null);
  const [pinUser, setPinUser] = useState(null);
  const [historial, setHistorial] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = () => {
    setLoading(true);
    User.listAll().then(setUsers).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (form) => {
    setSaving(true); setError("");
    try {
      await User.create(form.username, form.password, form.fullName, form.cargo, form.role);
      setShowCreate(false);
      load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (form) => {
    setSaving(true); setError("");
    try {
      await User.updateUser(editUser.id, { fullName: form.fullName, username: form.username, cargo: form.cargo, role: form.role, isActive: editUser.isActive, comprasOcultas: form.role === "gerente" && form.comprasOcultas });
      setEditUser(null);
      load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (password) => {
    setSaving(true); setError("");
    try {
      await User.resetPassword(resetUser.id, password);
      setResetUser(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (user) => {
    await User.updateUser(user.id, { fullName: user.fullName, cargo: user.cargo, isActive: !user.isActive });
    load();
  };

  const handleDelete = async (user) => {
    if (!window.confirm(`¿Eliminar a ${user.fullName || user.username}? Esta acción no se puede deshacer.`)) return;
    try {
      await User.deleteUser(user.id);
      load();
    } catch (e) {
      alert(e.message);
    }
  };

  const handleSetPin = async (pin) => {
    setSaving(true); setError("");
    try {
      await User.setPin(pinUser.id, pin);
      setPinUser(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-center py-16 text-slate-400">Cargando...</div>;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Users className="h-6 w-6 text-[#E8461E]" />Usuarios
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">{users.length} usuario(s) registrado(s)</p>
        </div>
        <Button className="bg-[#E8461E] hover:bg-[#c73a15]" onClick={() => { setError(""); setShowCreate(true); }}>
          <Plus className="h-4 w-4 mr-2" />Nuevo Usuario
        </Button>
      </div>

      <div className="space-y-3">
        {users.map(u => (
          <div key={u.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#E8461E]/10 flex items-center justify-center flex-shrink-0">
                  <UserIcon className="h-5 w-5 text-[#E8461E]" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800 truncate">{u.fullName || "—"}</p>
                  <p className="text-xs text-slate-400 truncate">{u.username}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {u.role === "admin" ? (
                  <span className="inline-flex items-center gap-1 text-[10px] bg-[#E8461E]/10 text-[#c73a15] px-2 py-0.5 rounded-full font-medium">
                    <ShieldCheck className="h-3 w-3" />Admin
                  </span>
                ) : u.role === "gerente" ? (
                  <span className="inline-flex items-center gap-1 text-[10px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-medium">
                    <ShieldCheck className="h-3 w-3" />Gerente
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-medium">
                    <UserIcon className="h-3 w-3" />Colaborador
                  </span>
                )}
                {u.isActive ? (
                  <span className="inline-flex items-center gap-1 text-[10px] bg-[#CCFF00]/20 text-[#0D0D0F] px-2 py-0.5 rounded-full font-medium">
                    <Power className="h-3 w-3 text-[#CCFF00]" />Activo
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-medium">
                    <PowerOff className="h-3 w-3" />Inactivo
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2 text-xs text-slate-500">
              <span>{u.cargo || "Sin cargo"}</span>
              {u.role === "gerente" && u.comprasOcultas && (
                <span className="text-[10px] bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full font-medium">Sin Compras ni Proveedores</span>
              )}
            </div>
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mt-1.5 text-xs">
              <span className={u.lastSeenAt ? "text-slate-600" : "text-slate-400"}>
                Último uso: <b className="font-medium">{cuando(u.lastSeenAt) || "sin registro"}</b>
              </span>
              {u.lastLoginAt && (
                <span className="text-slate-400">· último ingreso {cuando(u.lastLoginAt)} · {u.loginCount} ingreso{u.loginCount === 1 ? "" : "s"}</span>
              )}
              <button onClick={() => setHistorial(u)} className="text-[#E8461E] hover:underline">Ingresos</button>
            </div>
            {u.role !== "admin" && (
              <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-slate-100">
                <button
                  onClick={() => { setError(""); setEditUser(u); }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-[#E8461E]/10 text-slate-600 hover:text-[#c73a15] text-xs font-medium transition-colors"
                >
                  <Edit2 className="h-3 w-3" />Editar
                </button>
                <button
                  onClick={() => { setError(""); setResetUser(u); }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 text-xs font-medium transition-colors"
                >
                  <KeyRound className="h-3 w-3" />Contraseña
                </button>
                <button
                  onClick={() => { setError(""); setPinUser(u); }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-[#E8461E]/10 text-slate-600 hover:text-[#c73a15] text-xs font-medium transition-colors"
                >
                  <Hash className="h-3 w-3" />PIN
                </button>
                <button
                  onClick={() => handleToggleActive(u)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    u.isActive
                      ? "bg-slate-100 hover:bg-red-100 text-slate-600 hover:text-red-600"
                      : "bg-slate-100 hover:bg-green-100 text-slate-600 hover:text-green-700"
                  }`}
                >
                  {u.isActive ? <><PowerOff className="h-3 w-3" />Desactivar</> : <><Power className="h-3 w-3" />Activar</>}
                </button>
                <button
                  onClick={() => handleDelete(u)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-red-100 text-slate-600 hover:text-red-600 text-xs font-medium transition-colors"
                >
                  <Trash2 className="h-3 w-3" />Eliminar
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <UserFormDialog open={showCreate} onClose={() => setShowCreate(false)} onSave={handleCreate} saving={saving} error={error} />
      <EditUserDialog open={!!editUser} onClose={() => setEditUser(null)} user={editUser} onSave={handleEdit} saving={saving} error={error} />
      <ResetPasswordDialog open={!!resetUser} onClose={() => setResetUser(null)} user={resetUser} onSave={handleResetPassword} saving={saving} error={error} />
      <SetPinDialog open={!!pinUser} onClose={() => setPinUser(null)} user={pinUser} onSave={handleSetPin} saving={saving} error={error} />
      <HistorialIngresos user={historial} onClose={() => setHistorial(null)} />
    </div>
  );
}
