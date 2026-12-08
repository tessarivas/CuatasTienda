"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { type Supplier } from "@/lib/data";
import { Pencil, Trash2, User } from "lucide-react";
import { toast } from "@/lib/toast";
import { defaultServicePrefix } from "@/lib/services/folio";
import { compressImage } from "@/lib/images/compress";
import { cloudinaryUrl } from "@/lib/images/cloudinary-loader";

interface EditSupplierModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier;
  // Se dispara tras guardar; la página recarga el proveedor desde la API.
  onSaved: () => void;
  // Cierra este modal y abre el diálogo de confirmación de borrado. Se delega
  // a la página para no anidar un AlertDialog dentro de este Dialog.
  onDelete: () => void;
}

export function EditSupplierModal({
  isOpen,
  onClose,
  supplier,
  onSaved,
  onDelete,
}: EditSupplierModalProps) {
  const [name, setName] = React.useState("");
  const [businessName, setBusinessName] = React.useState("");
  const [cellphone, setCellphone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [servicePrefix, setServicePrefix] = React.useState("");
  const [orderMaterials, setOrderMaterials] = React.useState(false);
  const [image, setImage] = React.useState<File | null>(null);
  const [loading, setLoading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const imagePreviewUrl = React.useMemo(
    () => (image ? URL.createObjectURL(image) : null),
    [image]
  );

  React.useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  // Preview del archivo recién elegido si hay uno; si no, el logo actual.
  const displayedLogo = imagePreviewUrl ?? supplier.logo;

  // Precarga los campos cada vez que se abre, para que cancelar y volver a
  // entrar no arrastre lo que se hubiera tecleado antes.
  React.useEffect(() => {
    if (!isOpen) return;
    setName(supplier.name ?? "");
    setBusinessName(supplier.businessName ?? "");
    setCellphone(supplier.cellphone ?? "");
    setEmail(supplier.email ?? "");
    setServicePrefix(supplier.servicePrefix ?? "");
    setOrderMaterials(!!supplier.orderMaterials);
    setImage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [isOpen, supplier]);

  const handleSubmit = async () => {
    if (!name.trim() || !businessName.trim()) {
      toast.warning("Negocio y responsable son obligatorios");
      return;
    }

    setLoading(true);
    try {
      const patchRes = await fetch(`/api/suppliers/${supplier.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          businessName: businessName.trim(),
          cellphone: cellphone.trim() || null,
          email: email.trim() || null,
          servicePrefix: servicePrefix.trim().toUpperCase() || null,
          orderMaterials,
        }),
      });

      if (!patchRes.ok) {
        const { error: message } = await patchRes.json();
        toast.error(message ?? "No se pudo guardar el negocio");
        return;
      }

      // El logo va en una petición aparte: POST multipart al mismo recurso.
      if (image) {
        const formData = new FormData();
        formData.append("file", await compressImage(image, "logo"));
        const logoRes = await fetch(`/api/suppliers/${supplier.id}`, {
          method: "POST",
          body: formData,
        });
        if (!logoRes.ok) {
          const { error: message } = await logoRes.json();
          toast.warning(
            message ??
              "El negocio se guardó, pero no se pudo subir el nuevo logo"
          );
        }
      }

      onSaved();
      onClose();
      toast.success("Negocio actualizado");
    } catch {
      toast.error("No se pudo guardar el negocio");
    } finally {
      setLoading(false);
    }
  };

  const handleTriggerFile = () => {
    fileInputRef.current?.click();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5" />
            Editar Negocio
          </DialogTitle>
          <DialogDescription>
            Actualiza los datos de {supplier.businessName}.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right">
              Negocio <span className="-ml-1 text-my-red">*</span>
            </Label>
            <Input
              value={businessName}
              placeholder="Nombre del Negocio"
              onChange={(e) => setBusinessName(e.target.value)}
              className="col-span-3"
            />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right">
              Responsable <span className="-ml-1 text-my-red">*</span>
            </Label>
            <Input
              value={name}
              placeholder="Nombre del responsable"
              onChange={(e) => setName(e.target.value)}
              className="col-span-3"
            />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right">Teléfono</Label>
            <Input
              value={cellphone}
              placeholder="Teléfono del negocio"
              onChange={(e) => setCellphone(e.target.value)}
              className="col-span-3"
            />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right">Letras del folio</Label>
            <div className="col-span-3 space-y-1">
              <Input
                value={servicePrefix}
                maxLength={4}
                placeholder={defaultServicePrefix(businessName || name)}
                onChange={(e) => setServicePrefix(e.target.value.toUpperCase())}
              />
              <p className="text-xs text-muted-foreground">
                Para los pedidos de servicio: {(servicePrefix.trim() || defaultServicePrefix(businessName || name))}-001.
                Vacío = se toman del nombre.
              </p>
            </div>
          </div>

          {/* Pedidos con prendas lisas u otro material que hay que comprar:
              el pedido pide tipo de prenda, tela, talla… y sale en la
              Lista para pedir. */}
          <div className="grid grid-cols-4 items-start gap-4">
            <span />
            <label className="col-span-3 flex cursor-pointer items-start gap-2 text-sm">
              <Checkbox
                className="mt-0.5"
                checked={orderMaterials}
                onCheckedChange={(v) => setOrderMaterials(v === true)}
              />
              <span>
                Sus pedidos llevan material a pedir
                <span className="block text-xs text-muted-foreground">
                  Prendas lisas, tazas… En el pedido se anota la prenda, tela, talla y color, y sale en la Lista para
                  pedir.
                </span>
              </span>
            </label>
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right">Email</Label>
            <Input
              type="email"
              placeholder="Correo Electrónico"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="col-span-3"
            />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right">Logo</Label>
            <div className="col-span-3">
              {/* Mismo patrón que la foto de producto: el botón vive
                  superpuesto sobre la imagen, esquina inferior derecha, en
                  vez de un botón + chip de archivo aparte. */}
              <div className="relative h-32 w-full overflow-hidden rounded-md border bg-muted/20">
                {displayedLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cloudinaryUrl(displayedLogo, 600)}
                    alt={`Logo de ${supplier.businessName}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <User className="h-10 w-10 text-muted-foreground opacity-50" />
                  </div>
                )}
                <div className="absolute inset-x-2 bottom-2 flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="cursor-pointer bg-background/90 shadow-md backdrop-blur-sm"
                    onClick={handleTriggerFile}
                  >
                    <Pencil />
                    Cambiar foto
                  </Button>
                </div>
                <Input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => setImage(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="sm:justify-between">
          <Button
            variant="destructive"
            onClick={onDelete}
            disabled={loading}
            className="cursor-pointer"
          >
            <Trash2 />
            Eliminar
          </Button>
          <div className="flex w-full gap-2 sm:w-auto">
            <Button
              variant="outline"
              onClick={onClose}
              disabled={loading}
              className="flex-1 cursor-pointer sm:flex-none"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={loading}
              className="flex-1 cursor-pointer sm:flex-none"
            >
              {loading ? "Guardando..." : "Guardar"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
