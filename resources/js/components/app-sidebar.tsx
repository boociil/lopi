import { NavFooter } from '@/components/nav-footer';
import { NavMain } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import type { NavGeneral, NavItem, SharedData } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import AppLogo from './app-logo';
import { useEffect, useMemo, useState } from 'react';
import { useApi } from '@/lib/API/useApi';
import { ikonMenu } from '@/lib/menu-icons';
import { kunciBadge, MENU_BADGE_EVENT, type MenuBadgeDetail } from '@/lib/menu-badge';

/**
 * Sidebar aplikasi.
 *
 * Daftar menu TIDAK ditulis di sini. Server menyusunnya dari menu inti
 * (app/Core/Menu/MenuInti.php) dan menu setiap modul aktif
 * (modules/<Nama>/module.php), sudah difilter sesuai hak akses user.
 */
export function AppSidebar() {
    const menu = usePage<SharedData>().props.menu ?? [];
    const axiosClient = useApi();

    const mainNavItems: NavGeneral[] = useMemo(
        () => menu.map((item) => ({ ...item, icon: ikonMenu(item.icon) })),
        [menu],
    );

    // Menu yang badge-nya diperbarui sendiri (punya badge_route di module.php).
    const badgeLive = useMemo(() => {
        const hasil: { href: string; route: string; interval: number }[] = [];
        const tambah = (item: Pick<NavItem, 'href' | 'badgeRoute' | 'badgeInterval'>) => {
            if (item.badgeRoute) {
                hasil.push({ href: item.href, route: item.badgeRoute, interval: item.badgeInterval ?? 180 });
            }
        };
        menu.forEach((item) => {
            tambah(item);
            item.subItems?.forEach(tambah);
        });
        return hasil;
    }, [menu]);
    // Kunci stabil agar efek tidak diulang hanya karena objek menu baru.
    const kunciBadgeLive = JSON.stringify(badgeLive);

    const footerNavItems: NavGeneral[] = [];

    const [countMenu, setCountMenu] = useState<Map<string, number>>(new Map<string, number>());
    const [countLive, setCountLive] = useState<Map<string, number>>(new Map<string, number>());

    // Badge umum dari semua modul aktif (lihat Notif_Controller).
    const fetchData = async () => {
        axiosClient.post(route('notif-count'))
            .then(function (response) {
                const countMenu_ = new Map<string, number>();
                Object.entries(response.data ?? {}).forEach(([key, value]) => {
                    countMenu_.set(key as string, value as number);
                });
                setCountMenu(countMenu_);
            })
            .catch(function (error) {
                console.log(error);
            });
    };

    useEffect(() => {
        fetchData();
        // fetch tiap 1 jam (fallback)
        const interval = setInterval(fetchData, 60 * 60 * 1000);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        const setLive = (href: string, ubah: (lama: number) => number) => {
            setCountLive((prev) => {
                const baru = new Map(prev);
                baru.set(kunciBadge(href), ubah(prev.get(kunciBadge(href)) ?? 0));
                return baru;
            });
        };

        const ambil = (badge: (typeof badgeLive)[number]) => {
            axiosClient.post(route(badge.route))
                .then((response) => {
                    const count = Number(response.data?.count ?? 0);
                    setLive(badge.href, () => (Number.isFinite(count) ? count : 0));
                })
                .catch((error) => console.log(error));
        };

        badgeLive.forEach(ambil);
        const intervals = badgeLive.map((badge) => setInterval(() => ambil(badge), badge.interval * 1000));

        // Halaman modul memanggil refreshMenuBadge() setelah ada aksi.
        const onRefresh = (event: Event) => {
            const { href, delta = 0 } = (event as CustomEvent<MenuBadgeDetail>).detail ?? {};
            const badge = badgeLive.find((b) => b.href === href);
            if (!badge) return;
            if (delta) {
                setLive(href, (lama) => Math.max(0, lama + delta));
            }
            ambil(badge);
        };
        window.addEventListener(MENU_BADGE_EVENT, onRefresh);

        return () => {
            intervals.forEach(clearInterval);
            window.removeEventListener(MENU_BADGE_EVENT, onRefresh);
        };
    }, [kunciBadgeLive]);

    const menuCount = useMemo(() => {
        const merged = new Map(countMenu);
        countLive.forEach((value, key) => merged.set(key, value));
        return merged;
    }, [countMenu, countLive]);

    return (
        <Sidebar collapsible="icon" variant="inset">
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild>
                            <Link href="/lopi/beranda" prefetch>
                                <AppLogo />
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent>
                <NavMain items={mainNavItems} countMenu={menuCount}/>
            </SidebarContent>

            <SidebarFooter>
                <NavFooter items={footerNavItems} className="mt-auto" />
                <NavUser />
            </SidebarFooter>
        </Sidebar>
    );
}
