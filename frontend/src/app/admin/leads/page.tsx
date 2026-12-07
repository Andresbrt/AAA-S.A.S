"use client";
import { useCallback, useEffect, useState } from "react";
import { getAdminLeads, updateLeadStatus, type AdminLead } from "@/lib/api";
import { buildLeadWhatsAppUrl } from "@/lib/lead-whatsapp";
import { Loader2, Search, Users, Mail, Phone, Calendar, CheckCircle, AlertCircle, RotateCw, MessageCircle } from "lucide-react";
import { toast } from "sonner";

export default function AdminLeadsPage() {
  const [leads, setLeads] = useState<AdminLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadLeads = useCallback(async () => {
    try {
      const data = await getAdminLeads();
      setError(null);
      if (data && Array.isArray(data.content)) {
        setLeads(data.content);
      } else {
        setLeads([]);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Error al cargar los leads.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchLeads = () => {
    setLoading(true);
    setError(null);
    void loadLeads();
  };

  useEffect(() => {
    let active = true;
    getAdminLeads()
      .then((data) => {
        if (!active) return;
        setError(null);
        setLeads(Array.isArray(data?.content) ? data.content : []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Error al cargar los leads."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenWhatsApp = (lead: AdminLead) => {
    const url = buildLeadWhatsAppUrl(lead);
    if (!url) {
      toast.error(
        "El prospecto no tiene un número de teléfono válido para abrir WhatsApp."
      );
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleMarkContacted = async (id: string) => {
    if (updatingId) return;

    setUpdatingId(id);
    try {
      await updateLeadStatus(id, "CONTACTADO");
      toast.success("Lead marcado como contactado.");
      fetchLeads();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Error al actualizar estado del lead."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredLeads = leads.filter((lead) => {
    const matchesStatus = statusFilter === "ALL" || lead.status === statusFilter;
    if (!matchesStatus) return false;
    if (!normalizedQuery) return true;
    return (
      (lead.fullName || "").toLowerCase().includes(normalizedQuery) ||
      (lead.email || "").toLowerCase().includes(normalizedQuery) ||
      (lead.phone || "").toLowerCase().includes(normalizedQuery) ||
      (lead.projectName || "").toLowerCase().includes(normalizedQuery)
    );
  });

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-blue-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="p-6 bg-red-50 border border-red-200 rounded-2xl text-red-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-500 shrink-0" />
          <span className="text-sm font-medium">{error}</span>
        </div>
        <button
          type="button"
          onClick={fetchLeads}
          className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-medium hover:bg-red-700 transition-colors cursor-pointer shrink-0"
        >
          <RotateCw className="w-4 h-4" />
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-blue-600" />
            CRM de Leads
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Gestiona los prospectos interesados en tus proyectos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input 
              type="text" 
              aria-label="Buscar leads por nombre, correo o teléfono"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre o correo..." 
              className="pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-full sm:w-64"
            />
          </div>
          <select
            aria-label="Filtrar leads por estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-slate-200 text-slate-700 bg-white rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Todos los estados</option>
            <option value="NUEVO">Nuevo</option>
            <option value="CONTACTADO">Contactado</option>
            <option value="EN_SEGUIMIENTO">En seguimiento</option>
            <option value="REUNION_AGENDADA">Reunión agendada</option>
            <option value="CERRADO_GANADO">Cerrado ganado</option>
            <option value="CERRADO_PERDIDO">Cerrado perdido</option>
          </select>
        </div>
      </div>

      {/* Leads Table */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {filteredLeads.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center">
            <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
              <Users className="w-8 h-8 text-slate-300" />
            </div>
            <h3 className="text-lg font-medium text-slate-900">
              {leads.length === 0 ? "Bandeja Vacía" : "Sin resultados"}
            </h3>
            <p className="text-slate-500 mt-1">
              {leads.length === 0
                ? "Aún no tienes clientes interesados registrados."
                : "No se encontraron leads con los filtros seleccionados."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Prospecto</th>
                  <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Contacto</th>
                  <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Proyecto de Interés</th>
                  <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Estado</th>
                  <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/50 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold shadow-sm">
                          {lead.fullName?.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-slate-900">{lead.fullName}</p>
                          <p className="text-xs text-slate-500 flex items-center mt-0.5">
                            <Calendar className="w-3 h-3 mr-1" />
                            {new Date(lead.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="space-y-1">
                        <p className="text-sm text-slate-600 flex items-center">
                          <Mail className="w-3.5 h-3.5 mr-2 text-slate-400" />
                          {lead.email}
                        </p>
                        <p className="text-sm text-slate-600 flex items-center">
                          <Phone className="w-3.5 h-3.5 mr-2 text-slate-400" />
                          {lead.phone || 'No especificado'}
                        </p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {lead.projectName ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                          {lead.projectName}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Consulta General</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        lead.status === 'NUEVO' 
                          ? 'bg-amber-100 text-amber-700' 
                          : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {lead.status === 'NUEVO' ? 'Nuevo' : lead.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      {lead.status === 'NUEVO' ? (
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenWhatsApp(lead)}
                            className="px-3 py-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors inline-flex items-center font-medium text-xs cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5 mr-1.5" />
                            Atender
                          </button>
                          <button
                            type="button"
                            disabled={updatingId === lead.id}
                            onClick={() => handleMarkContacted(lead.id)}
                            className="px-3 py-1.5 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-lg transition-colors inline-flex items-center font-medium text-xs cursor-pointer"
                          >
                            {updatingId === lead.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                            ) : (
                              <CheckCircle className="w-3.5 h-3.5 mr-1.5" />
                            )}
                            Marcar como contactado
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          <span className="text-emerald-600 inline-flex items-center font-medium text-xs">
                            Atendido
                            <CheckCircle className="w-3.5 h-3.5 ml-1" />
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenWhatsApp(lead)}
                            className="px-2.5 py-1 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 border border-slate-200 rounded-lg transition-colors inline-flex items-center font-medium text-xs cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5 mr-1" />
                            WhatsApp
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
