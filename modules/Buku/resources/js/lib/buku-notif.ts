import { refreshMenuBadge } from "@/lib/menu-badge";

/**
 * Minta sidebar memuat ulang jumlah badge "Pinjaman Buku" tanpa reload halaman.
 *
 * @param delta Perubahan angka yang langsung ditampilkan (optimistic),
 *              mis. +1 saat mengajukan dan -1 saat membatalkan.
 */
export function refreshBukuNotif(delta = 0) {
    refreshMenuBadge("/lopi/buku/master", delta);
}
