/**
 * Event untuk memperbarui badge menu sidebar tanpa reload halaman.
 * Dipakai oleh menu yang punya `badge_route` di module.php.
 */
export const MENU_BADGE_EVENT = 'lopi:menu-badge';

export interface MenuBadgeDetail {
    /** href menu yang badge-nya diperbarui, mis. '/lopi/buku/master'. */
    href: string;
    /** Perubahan angka yang langsung ditampilkan (optimistic), mis. +1 atau -1. */
    delta?: number;
}

export function refreshMenuBadge(href: string, delta = 0) {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent<MenuBadgeDetail>(MENU_BADGE_EVENT, { detail: { href, delta } }));
    }
}

/** Kunci badge = href dengan '/' diganti '-', sama seperti hasil /notif/count. */
export function kunciBadge(href: string) {
    return href.replaceAll('/', '-');
}
