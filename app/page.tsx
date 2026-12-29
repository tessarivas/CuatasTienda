import type { Metadata } from "next";
import Image from "next/image";
import { Poppins } from "next/font/google";
import {
  ArrowUpRight,
  Clock,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from "lucide-react";
import { STORE_HOURS_LABEL, STORE_INFO } from "@/lib/store-info";
import { cn } from "@/lib/utils";
import { LandingNav } from "./_components/landing/landing-nav";
import { OpenStatus } from "./_components/landing/open-status";
import { Marquee } from "./_components/landing/marquee";
import { DocumentsGrid } from "./_components/landing/documents-grid";
import { ColectivoProducts } from "./_components/landing/colectivo-products";
import { FloatingHero } from "./_components/landing/floating-hero";
import { PricingTabs } from "./_components/landing/pricing-tabs";
import { OrdersGallery } from "./_components/landing/orders-gallery";
import { InstagramFeed } from "./_components/landing/instagram-feed";
import { AnimatedContent } from "./_components/landing/animated-content";
import { Aurora } from "./_components/landing/aurora";
import {
  CATEGORIES,
  DOT,
  ORDER_STEPS,
  PRICE_TEXT,
  STEP_NUMBER,
  money,
} from "./_components/landing/content";

// Página pública de la tienda (versión 2): vitrina, no tienda en línea. Todo
// invita a ir, llamar o escribir por WhatsApp. El panel sigue en /admin.
//
// Tipografía Poppins sólo aquí (el panel usa Inter); los colores son los
// tokens my-* de la marca.
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  // Los videos de Instagram no cargan si la petición dice de qué sitio viene,
  // y <video> no tiene referrerPolicy propio como <img>.
  referrer: "same-origin",
  title: "Cuatas Tienda · Impresiones, personalizados y colectivo en San Quintín",
  description:
    "Imprimimos actas de nacimiento, CURP, NSS y más al momento. Personalizamos playeras, sudaderas, tazas y termos con tu diseño. Productos de marcas locales y apartados con abonos.",
};

const ADDRESS = `${STORE_INFO.addressLine1}, San Quintín 22940`;
const MAP_QUERY = encodeURIComponent(
  `${STORE_INFO.addressLine1}, ${STORE_INFO.addressLine2}`,
);
const tel = (phone: string) => `tel:+52${phone.replace(/\s/g, "")}`;

const CONTAINER = "mx-auto w-full max-w-7xl px-4 md:px-8";

// "Así quedan nuestros pedidos" queda oculta hasta tener las fotos de
// trabajos entregados y las opiniones reales de clientes.
const SHOW_ORDERS_GALLERY = false;

function SectionTitle({
  title,
  subtitle,
}: {
  title: React.ReactNode;
  subtitle?: string;
}) {
  return (
    <AnimatedContent distance={40}>
      <h2 className="text-3xl leading-tight font-extrabold tracking-tight md:text-5xl">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-1 text-sm text-black/70 md:text-base">{subtitle}</p>
      )}
    </AnimatedContent>
  );
}

// Botón con contorno que abre WhatsApp, Instagram, etc.
function OutlineLink({
  href,
  icon: Icon,
  label,
  className,
}: {
  href: string;
  icon: typeof MessageCircle;
  label: string;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-black px-4 text-sm font-semibold transition-colors hover:bg-black hover:text-white",
        className,
      )}
    >
      <Icon className="h-4 w-4" />
      {label}
    </a>
  );
}

export default function LandingPage() {
  return (
    <div className={cn("bg-white text-black", poppins.className)}>
      <LandingNav />

      <main>
        {/* Portada */}
        <section id="inicio" className="relative overflow-hidden bg-black text-white">
          {/* Luz verde, dorada y roja que ondula desde abajo, detrás del texto y
              la imagen. No recibe clics. */}
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <Aurora
              colorStops={["#0b6e4d", "#eab308", "#c42424"]}
              amplitude={0.7}
              blend={0.5}
              height={0.45}
              speed={0.7}
              glow={0.6}
              direction="bottom"
              mouseInteraction={false}
            />
          </div>
          <div
            className={cn(
              CONTAINER,
              "relative grid grid-cols-1 items-center gap-8 py-12 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:py-20",
            )}
          >
            <AnimatedContent trigger="mount" distance={40} stagger={0.12}>
              <OpenStatus />
              <h1 className="mt-5 text-[2.4rem] leading-[0.95] font-extrabold tracking-tight capitalize sm:text-6xl lg:text-8xl">
                Personalizados,
                <br />
                impresiones,
                <br />y colectivo.
              </h1>
              <p className="mt-5 max-w-xl text-sm text-white/85 md:text-base">
                Imprimimos tus documentos al momento: Actas de nacimiento, CURP, NSS y más.
                Personalizamos playeras, sudaderas, tazas y termos con tu diseño. Y en el mismo
                local encuentras productos de marcas locales.
              </p>
            </AnimatedContent>
            <AnimatedContent
              trigger="mount"
              distance={60}
              scale={0.9}
              delay={0.3}
            >
              <FloatingHero />
            </AnimatedContent>
          </div>
        </section>

        <Marquee />

        {/* Personalizados: un flyer y su lista de precios por categoría. */}
        <section id="personalizados" className="scroll-mt-14 py-14 md:py-20">
          <div className={CONTAINER}>
            <SectionTitle
              title="Tú traes la idea, nosotros la imprimimos"
              subtitle="Para todos los gustos y medidas"
            />
          </div>
          <AnimatedContent
            className="mt-8 grid grid-cols-1 gap-y-10 md:grid-cols-3"
            distance={60}
            stagger={0.12}
          >
            {CATEGORIES.map((cat) => (
              <div key={cat.title}>
                <Image
                  src={cat.image}
                  alt={cat.alt}
                  width={1400}
                  height={790}
                  sizes="(min-width: 768px) 34vw, 100vw"
                  className="h-auto w-full"
                />
                <div className="px-4 pt-6 md:px-8">
                  <h3 className="text-sm font-extrabold uppercase">{cat.title}</h3>
                  <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">
                    {cat.items.map((item) => (
                      <li key={item.name}>
                        {item.name}{" "}
                        <span className={cn("font-medium italic", PRICE_TEXT[cat.color])}>
                          {item.from && "Desde "}
                          {money(item.price)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </AnimatedContent>
        </section>

        {/* Precios por cantidad */}
        <section className={cn(CONTAINER, "py-14 md:py-20")}>
          <SectionTitle
            title="Entre más pides, menos pagas"
            subtitle="Precios por docena para equipos, eventos y regalos."
          />
          <AnimatedContent className="mt-8" distance={60} delay={0.1}>
            <PricingTabs />
          </AnimatedContent>
        </section>

        {/* Trabajos entregados y opiniones */}
        {SHOW_ORDERS_GALLERY && (
          <section className={cn(CONTAINER, "py-14 md:py-20")}>
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <SectionTitle
                title="Así quedan nuestros pedidos"
                subtitle="Trabajos reales que hemos entregado, y lo que dicen quienes los recibieron."
              />
              <OutlineLink
                href={STORE_INFO.instagramUrl}
                icon={Instagram}
                label={`Ver más en ${STORE_INFO.social}`}
                className="w-full md:w-auto"
              />
            </div>
            <AnimatedContent className="mt-8" distance={60} delay={0.1}>
              <OrdersGallery />
            </AnimatedContent>
          </section>
        )}

        {/* Cómo pedir */}
        <section className={cn(CONTAINER, "py-14 md:py-20")}>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <SectionTitle title="¿Cómo pedir?" />
            <OutlineLink
              href={STORE_INFO.whatsappUrl}
              icon={MessageCircle}
              label="Cotizar mi pedido"
              className="w-full md:w-auto"
            />
          </div>
          <AnimatedContent
            className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6"
            distance={40}
            stagger={0.12}
          >
            {ORDER_STEPS.map((step, i) => (
              <div
                key={step.text}
                className="flex items-center gap-4 rounded-2xl bg-black px-6 py-5 text-sm font-extrabold text-white uppercase md:text-base"
              >
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base font-medium",
                    STEP_NUMBER[step.color],
                  )}
                >
                  {i + 1}
                </span>
                {step.text}
              </div>
            ))}
          </AnimatedContent>
        </section>

        {/* Impresiones */}
        <section
          id="impresiones"
          className={cn(CONTAINER, "scroll-mt-14 py-14 md:py-20")}
        >
          <SectionTitle
            title="Tus documentos, impresos al momento"
            subtitle="Llegas, pides y te los llevas"
          />
          <AnimatedContent className="mt-8" distance={60} delay={0.1}>
            <DocumentsGrid />
          </AnimatedContent>
        </section>

        {/* Colectivo */}
        <section id="colectivo" className="scroll-mt-14 py-14 md:py-20">
          <div className={CONTAINER}>
            <SectionTitle
              title={
                <>
                  Emprendedoras de San Quintín,
                  <br className="hidden md:block" /> en un solo lugar.
                </>
              }
            />
          </div>
          {/* Chips y fila a todo lo ancho de la pantalla. */}
          <AnimatedContent className="mt-6" distance={60} delay={0.1}>
            <ColectivoProducts />
          </AnimatedContent>
        </section>

        <InstagramFeed fontClass={poppins.className} />

        {/* Visítanos */}
        <section
          id="visitanos"
          className={cn(CONTAINER, "scroll-mt-14 py-14 md:py-20")}
        >
          <SectionTitle title="Pasa a saludar" subtitle="San Quintín, B.C." />
          <AnimatedContent
            className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_22rem]"
            distance={60}
            stagger={0.12}
          >
            <div className="relative h-72 overflow-hidden rounded-2xl border border-black/10 bg-black/5 md:h-auto md:min-h-96">
              <iframe
                title="Mapa de Cuatas Tienda"
                src={`https://www.google.com/maps?q=${MAP_QUERY}&output=embed`}
                className="absolute inset-0 h-full w-full"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${MAP_QUERY}`}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute right-3 bottom-3 left-3 inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-xs font-medium shadow-md sm:right-auto md:text-sm"
              >
                <MapPin className="h-4 w-4 shrink-0" />
                <span className="truncate">{ADDRESS}</span>
                <ArrowUpRight className="h-4 w-4 shrink-0" />
              </a>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl border border-black/10 px-6 py-5">
                <p className="flex items-center gap-2 text-base font-semibold">
                  <Clock className="h-5 w-5" />
                  Horario
                </p>
                <dl className="mt-3 divide-y divide-black/10 border-t border-black/10 text-sm">
                  <div className="flex justify-between gap-4 py-3">
                    <dt>{STORE_HOURS_LABEL.weekdays}</dt>
                    <dd className="text-black/60">
                      {STORE_HOURS_LABEL.weekdaysHours}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 pt-3">
                    <dt>{STORE_HOURS_LABEL.sunday}</dt>
                    <dd className="text-black/60">
                      {STORE_HOURS_LABEL.sundayHours}
                    </dd>
                  </div>
                </dl>
              </div>
              <ul className="divide-y divide-black/10 rounded-2xl border border-black/10 px-6 py-2 text-sm">
                {[
                  {
                    icon: MessageCircle,
                    label: `WhatsApp · ${STORE_INFO.phone}`,
                    href: STORE_INFO.whatsappUrl,
                  },
                  {
                    icon: Phone,
                    label: `Llámanos · ${STORE_INFO.callPhone}`,
                    href: tel(STORE_INFO.callPhone),
                  },
                  {
                    icon: Mail,
                    label: STORE_INFO.email,
                    href: `mailto:${STORE_INFO.email}`,
                  },
                  {
                    icon: Instagram,
                    label: STORE_INFO.social,
                    href: STORE_INFO.instagramUrl,
                  },
                ].map(({ icon: Icon, label, href }) => (
                  <li key={label}>
                    <a
                      href={href}
                      target={href.startsWith("http") ? "_blank" : undefined}
                      rel={
                        href.startsWith("http")
                          ? "noopener noreferrer"
                          : undefined
                      }
                      className="flex items-center gap-3 py-3 transition-opacity hover:opacity-70"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/5">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="truncate">{label}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </AnimatedContent>
        </section>
      </main>

      <footer className="bg-black text-white">
        <div className={cn(CONTAINER, "py-10")}>
          {/* En celular todo el pie va centrado. */}
          <div className="flex flex-col items-center gap-3 text-center text-xs text-white/80 md:flex-row md:justify-between md:text-left">
            <ul className="flex flex-wrap items-center justify-center gap-4">
              {[
                { label: "Personalizados", color: "yellow" },
                { label: "Impresiones", color: "blue" },
                { label: "Colectivo", color: "red" },
              ].map((l) => (
                <li key={l.label} className="flex items-center gap-2">
                  <span
                    className={cn("h-1.5 w-1.5 rounded-full", DOT[l.color])}
                  />
                  {l.label}
                </li>
              ))}
            </ul>
            {/* En celular un día por renglón; desde md, en una línea con punto. */}
            <p>
              <span className="block md:inline">
                {STORE_HOURS_LABEL.weekdays} {STORE_HOURS_LABEL.weekdaysHours}
              </span>
              <span className="hidden md:inline"> · </span>
              <span className="block md:inline">
                {STORE_HOURS_LABEL.sunday} {STORE_HOURS_LABEL.sundayHours}
              </span>
            </p>
          </div>

          <a
            href={STORE_INFO.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group mt-10 flex items-end justify-center gap-3 text-center md:mt-16 md:justify-start md:text-left"
          >
            <span className="text-6xl leading-none font-extrabold tracking-tighter sm:text-7xl md:text-[9rem]">
              Cotiza tu idea
            </span>
            <ArrowUpRight className="mb-2 hidden h-8 w-8 shrink-0 md:block transition-transform group-hover:translate-x-1 group-hover:-translate-y-1 md:mb-6 md:h-14 md:w-14" />
          </a>

          {/* En celular una sola línea centrada, separada con puntos. */}
          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-white/15 pt-6 text-xs text-white/70 sm:justify-between sm:gap-x-4">
            <span>Cuatas © {new Date().getFullYear()}</span>
            <span aria-hidden className="sm:hidden">·</span>
            <span>
              San Quintín, <span className="sm:hidden">B.C.</span>
              <span className="hidden sm:inline">Baja California</span>
            </span>
            <span aria-hidden className="sm:hidden">·</span>
            <a href="#inicio" className="hover:text-white">
              Volver arriba
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
