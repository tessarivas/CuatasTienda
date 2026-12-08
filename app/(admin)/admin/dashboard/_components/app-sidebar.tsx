"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import { LogOut } from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
export const data = {
  navMain: [
    {
      title: "Colectivo",
      url: "/admin/dashboard/suppliers",
    },
    {
      title: "Inventario",
      url: "/admin/dashboard/inventory",
    },
    {
      title: "Apartados",
      url: "/admin/dashboard/clients",
    },
    {
      title: "Caja Registradora",
      url: "/admin/dashboard/pos",
      items: [
        { title: "Historial de Ventas", url: "/admin/dashboard/sales" },
        { title: "Corte de Caja", url: "/admin/dashboard/cash-closing" },
        { title: "Pedidos de servicio", url: "/admin/dashboard/service-orders" },
      ],
    },
    // Gastos va aparte de la Caja: también son compras con ahorros o banco,
    // no sólo lo que sale del efectivo del día.
    {
      title: "Gastos",
      url: "/admin/dashboard/expenses",
    },
    {
      title: "Mi Perfil",
      url: "/admin/dashboard/profile",
    },
  ],
};

export function AppSidebar({
   ...props
}: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname();
  const router = useRouter();
  const handleLogout = async () => {
    try {
      const response = await fetch("/api/auth", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        throw new Error("Error al cerrar sesión");
      }

      router.push("/admin/login");
    } catch (error) {
      console.error("Error al cerrar sesión:", error);
    }
  };

  return (
    <Sidebar variant="floating" {...props}>
      {/* Logo a la izquierda y, a la derecha, el botón para esconder el menú
          (antes estaba en la barra de arriba de la página). */}
      <SidebarHeader className="flex-row items-center gap-1">
        <SidebarMenu className="min-w-0 flex-1">
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <a href="/admin/dashboard">
                <Image
                  src="/LOGO_CUATAS.svg"
                  alt="Cuatas Tienda Logo"
                  width={24}
                  height={24}
                  className="rounded-lg mr-1.5"
                />
                <span className="font-medium">Cuatas Tienda</span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarTrigger className="shrink-0 cursor-pointer" />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu className="gap-2">
            {data.navMain.map((item) => (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  asChild
                  isActive={pathname.startsWith(item.url)}
                >
                  <a href={item.url} className="font-medium">
                    {item.title}
                  </a>
                </SidebarMenuButton>
                {item.items?.length ? (
                  <SidebarMenuSub className="ml-0 border-l-0 px-1.5">
                    {item.items.map((subItem) => (
                      <SidebarMenuSubItem key={subItem.title}>
                        <SidebarMenuSubButton
                          asChild
                          isActive={pathname.startsWith(subItem.url)}
                        >
                          <a href={subItem.url}>{subItem.title}</a>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                ) : null}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarGroup>
          <SidebarMenu>
            {/* Sólo "Cerrar sesión": el nombre de la cuenta (que llevaba a
                Mi Perfil) se quitó porque repetía "Mi Perfil" del menú. */}
            <SidebarMenuItem>
              <Button
                variant="ghost"
                className="w-full justify-start cursor-pointer"
                onClick={handleLogout}
              >
                <LogOut className="mr-2 size-4" />
                Cerrar sesión
              </Button>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarFooter>
    </Sidebar>
  );
}
