"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import ResilientImage from "@/components/ResilientImage";
import {
  getCompanyAboutGallery,
  updateCompanyAboutGallery,
  uploadMedia,
  type AboutGalleryItem,
} from "@/lib/api";

interface AboutGalleryManagerProps {
  companyId: string;
}

const ACCEPTED_IMAGES = "image/jpeg,image/png,image/webp";

export default function AboutGalleryManager({ companyId }: AboutGalleryManagerProps) {
  const [items, setItems] = useState<AboutGalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const addInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!companyId) return;
    let active = true;
    getCompanyAboutGallery(companyId)
      .then((data) => {
        if (!active) return;
        setItems(Array.isArray(data) ? data : []);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg =
          err instanceof Error
            ? err.message
            : "Error al cargar la galería de Quiénes Somos";
        setError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [companyId]);

  const persistItems = async (nextItems: AboutGalleryItem[], successMessage: string) => {
    setSaving(true);
    setError(null);
    try {
      const saved = await updateCompanyAboutGallery(
        companyId,
        nextItems.map((item) => ({
          mediaFileId: item.mediaFileId,
          altText: item.altText?.trim() || null,
        }))
      );
      setItems(saved);
      toast.success(successMessage);
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Error al guardar la galería de Quiénes Somos";
      setError(msg);
      toast.error(msg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !companyId) return;
    const files = Array.from(fileList);
    setUploading(true);
    setError(null);
    try {
      const uploadedItems: AboutGalleryItem[] = [];
      for (const file of files) {
        if (!file.type.startsWith("image/")) {
          throw new Error(`El archivo "${file.name}" no es una imagen válida.`);
        }
        const media = await uploadMedia(file, "GALLERY_IMAGE", "COMPANY", companyId);
        uploadedItems.push({
          id: media.id,
          mediaFileId: media.id,
          url: media.url,
          originalName: media.originalName,
          altText: "",
          displayOrder: items.length + uploadedItems.length,
        });
      }
      const next = [...items, ...uploadedItems];
      await persistItems(
        next,
        uploadedItems.length === 1
          ? "Fotografía añadida a Quiénes Somos."
          : `${uploadedItems.length} fotografías añadidas a Quiénes Somos.`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Error al subir las fotografías.";
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      if (addInputRef.current) addInputRef.current.value = "";
    }
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setItems(next.map((item, idx) => ({ ...item, displayOrder: idx })));
  };

  const handleAltChange = (mediaFileId: string, altText: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.mediaFileId === mediaFileId ? { ...item, altText } : item
      )
    );
  };

  const triggerReplace = (mediaFileId: string) => {
    replaceTargetIdRef.current = mediaFileId;
    replaceInputRef.current?.click();
  };

  const handleReplaceFile = async (fileList: FileList | null) => {
    const targetMediaFileId = replaceTargetIdRef.current;
    if (!fileList || fileList.length === 0 || !targetMediaFileId || !companyId) return;
    const file = fileList[0];
    if (!file.type.startsWith("image/")) {
      toast.error("Selecciona un archivo de imagen válido (JPG, PNG o WebP).");
      return;
    }

    const previousItems = items;
    setReplacingId(targetMediaFileId);
    setError(null);
    try {
      const uploaded = await uploadMedia(file, "GALLERY_IMAGE", "COMPANY", companyId);
      const next = previousItems.map((item) =>
        item.mediaFileId === targetMediaFileId
          ? {
              ...item,
              mediaFileId: uploaded.id,
              url: uploaded.url,
              originalName: uploaded.originalName,
            }
          : item
      );
      const ok = await persistItems(next, "Fotografía reemplazada correctamente.");
      if (!ok) {
        setItems(previousItems);
      }
    } catch (err: unknown) {
      setItems(previousItems);
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo reemplazar la fotografía; se conservó la anterior.";
      setError(msg);
      toast.error(msg);
    } finally {
      setReplacingId(null);
      replaceTargetIdRef.current = null;
      if (replaceInputRef.current) replaceInputRef.current.value = "";
    }
  };

  const handleRetire = async (item: AboutGalleryItem) => {
    if (
      !window.confirm(
        `¿Retirar "${item.originalName}" del carrusel de Quiénes Somos? El archivo original no se eliminará permanentemente.`
      )
    ) {
      return;
    }
    const previousItems = items;
    const next = previousItems
      .filter((it) => it.mediaFileId !== item.mediaFileId)
      .map((it, idx) => ({ ...it, displayOrder: idx }));
    const ok = await persistItems(next, "Imagen retirada del carrusel.");
    if (!ok) {
      setItems(previousItems);
    }
  };

  return (
    <section
      aria-labelledby="about-gallery-heading"
      className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 xl:col-span-2"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4 mb-5">
        <div>
          <h3
            id="about-gallery-heading"
            className="text-lg font-bold text-slate-900 flex items-center gap-2"
          >
            <ImageIcon className="w-5 h-5 text-blue-600" />
            Quiénes Somos — Galería de imágenes
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            Administra las fotografías del carrusel corporativo en la sección Quiénes Somos. Retirar una imagen del carrusel no elimina el archivo permanentemente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={addInputRef}
            id="about-gallery-upload-input"
            type="file"
            accept={ACCEPTED_IMAGES}
            multiple
            className="hidden"
            onChange={(e) => handleUploadFiles(e.target.files)}
          />
          <input
            ref={replaceInputRef}
            id="about-gallery-replace-input"
            type="file"
            accept={ACCEPTED_IMAGES}
            className="hidden"
            onChange={(e) => handleReplaceFile(e.target.files)}
          />
          <button
            type="button"
            onClick={() => addInputRef.current?.click()}
            disabled={uploading || saving || !companyId}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UploadCloud className="w-4 h-4" />
            )}
            {uploading ? "Subiendo..." : "Subir fotografías"}
          </button>

          {items.length > 0 && (
            <button
              type="button"
              onClick={() => persistItems(items, "Orden y textos alternativos guardados.")}
              disabled={saving || uploading}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              Guardar galería
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-10 flex items-center justify-center text-slate-500 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          Cargando galería de Quiénes Somos...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
          <ImageIcon className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-700">
            Aún no hay fotografías asignadas a Quiénes Somos
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Sube una o varias imágenes (JPG, PNG o WebP) para activar el carrusel en la página pública.
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {items.map((item, index) => (
            <li
              key={item.mediaFileId}
              className="flex flex-col md:flex-row md:items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
            >
              <div className="relative w-full md:w-36 h-28 rounded-lg overflow-hidden bg-slate-200 shrink-0 border border-slate-200">
                <ResilientImage
                  src={item.url}
                  alt={item.altText || item.originalName}
                  fill
                  sizes="144px"
                  className="object-cover"
                />
                <span className="absolute top-1.5 left-1.5 rounded-full bg-slate-900/80 text-white text-[11px] font-bold px-2 py-0.5">
                  #{index + 1}
                </span>
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <p className="text-xs font-semibold text-slate-700 truncate">
                  {item.originalName}
                </p>
                <div>
                  <label
                    htmlFor={`about-alt-${item.mediaFileId}`}
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Texto alternativo (accesibilidad)
                  </label>
                  <input
                    id={`about-alt-${item.mediaFileId}`}
                    type="text"
                    maxLength={300}
                    value={item.altText || ""}
                    onChange={(e) => handleAltChange(item.mediaFileId, e.target.value)}
                    placeholder="Ej. Equipo de Grupo AAA en visita de obra"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleMove(index, -1)}
                  disabled={index === 0 || saving || uploading}
                  aria-label={`Subir ${item.originalName}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  Subir
                </button>
                <button
                  type="button"
                  onClick={() => handleMove(index, 1)}
                  disabled={index === items.length - 1 || saving || uploading}
                  aria-label={`Bajar ${item.originalName}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  Bajar
                </button>
                <button
                  type="button"
                  onClick={() => triggerReplace(item.mediaFileId)}
                  disabled={replacingId === item.mediaFileId || saving || uploading}
                  aria-label={`Reemplazar ${item.originalName}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-40 cursor-pointer"
                >
                  {replacingId === item.mediaFileId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Reemplazar
                </button>
                <button
                  type="button"
                  onClick={() => handleRetire(item)}
                  disabled={saving || uploading}
                  aria-label={`Retirar ${item.originalName}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Retirar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
