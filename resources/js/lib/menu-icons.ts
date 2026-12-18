import {
    Book,
    BookOpen,
    CalendarCheck,
    CalendarDays,
    FilePenLine,
    GanttChart,
    Hospital,
    LayoutGrid,
    Link2,
    LockKeyholeOpen,
    PackageSearch,
    Puzzle,
    SmilePlus,
    UserRoundCog,
    Wallet,
    type LucideIcon,
} from 'lucide-react';

/**
 * Ikon yang boleh dipakai menu modul (field 'ikon' di module.php).
 *
 * Sengaja berupa daftar, bukan seluruh ikon lucide, supaya ukuran bundle
 * tetap kecil. Modul baru yang butuh ikon lain: tambahkan di sini.
 * Nama yang tidak terdaftar akan tampil sebagai ikon Puzzle.
 */
const IKON: Record<string, LucideIcon> = {
    Book,
    BookOpen,
    CalendarCheck,
    CalendarDays,
    FilePenLine,
    GanttChart,
    Hospital,
    LayoutGrid,
    Link2,
    LockKeyholeOpen,
    PackageSearch,
    Puzzle,
    SmilePlus,
    UserRoundCog,
    Wallet,
};

export function ikonMenu(nama?: string): LucideIcon | null {
    if (!nama) return null;
    return IKON[nama] ?? Puzzle;
}
