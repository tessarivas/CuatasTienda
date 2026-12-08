// Material a pedir de un servicio de pedido (negocios con
// Supplier.orderMaterials, p. ej. Cuatas Personalizados): la prenda lisa o
// el material sobre el que se personaliza. Lo usan el formulario del pedido,
// el detalle/ticket y la "Lista para pedir". Sin dependencias del servidor.

export type MaterialKind = "Prenda" | "Otro";

export const GARMENTS = [
  "Camiseta",
  "Playera polo",
  "Sudadera",
  "Sudadera con gorro",
  "Blusa",
  "Esqueleto",
  "Gorra",
  "Bolsa",
];
export const FABRICS = ["Algodón", "Poliéster", "Dry fit", "Mezcla 50/50"];
export const NECKS = ["Redondo", "V", "Polo"];
export const SLEEVES = ["Corta", "Larga", "3/4", "Sin manga"];
// Corte: define cómo se escribe la talla. Infantil usa años ("4 años").
export const FITS = ["Unisex", "Dama", "Juvenil", "Infantil"];
export const SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
export const KID_SIZES = ["1 año", "2 años", "4 años", "6 años", "8 años", "10 años", "12 años"];

// Forma de ServiceOrderItemMaterial (una fila por servicio que lleva material).
export type MaterialFields = {
  kind: string | null;
  garment: string | null;
  fabric: string | null;
  neck: string | null;
  sleeve: string | null;
  fit: string | null;
  material: string | null;
  size: string | null;
  color: string | null;
};

// Talla como la dice la tienda: "L", "M de dama", "L juvenil", "4 años".
export function sizeLabel(size: string | null, fit: string | null) {
  if (!size) return null;
  if (fit === "Dama") return `${size} de dama`;
  if (fit === "Juvenil") return `${size} juvenil`;
  return size;
}

// El material en una línea, como se le pide a quien surte:
// "Camiseta algodón cuello redondo manga corta, negro, talla L juvenil".
// "Otro": el texto tal cual (+ color si lo trae). null si no hay material.
export function materialLine(m: MaterialFields | null | undefined): string | null {
  if (!m) return null;
  if (m.kind === "Prenda" && m.garment) {
    const parts = [
      m.garment,
      m.fabric?.toLowerCase(),
      m.neck && `cuello ${m.neck === "V" ? "V" : m.neck.toLowerCase()}`,
      m.sleeve && (m.sleeve === "Sin manga" ? "sin manga" : `manga ${m.sleeve.toLowerCase()}`),
    ].filter(Boolean);
    const extra = [m.color?.toLowerCase(), sizeLabel(m.size, m.fit) && `talla ${sizeLabel(m.size, m.fit)}`]
      .filter(Boolean)
      .join(", ");
    return `${parts.join(" ")}${extra ? `, ${extra}` : ""}`;
  }
  if (m.kind === "Otro" && m.material) {
    return m.color ? `${m.material}, ${m.color.toLowerCase()}` : m.material;
  }
  return null;
}
