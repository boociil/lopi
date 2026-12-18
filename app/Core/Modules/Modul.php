<?php

namespace App\Core\Modules;

use Closure;

/**
 * Data satu modul, dibaca dari modules/<Nama>/module.php.
 */
final class Modul
{
    /**
     * @param  array<string, class-string>  $middleware  alias => kelas middleware
     * @param  string[]  $bergantungPada  nama modul lain yang wajib aktif
     */
    public function __construct(
        public readonly string $nama,
        public readonly string $path,
        public readonly string $deskripsi,
        public readonly bool $aktif,
        public readonly int $urutan,
        public readonly array $middleware,
        public readonly array $bergantungPada,
        public readonly ?Closure $menu,
        public readonly ?string $badge,
    ) {
    }

    public static function dariFile(string $path): self
    {
        $nama = basename($path);
        $def = require $path . '/module.php';

        if (! is_array($def)) {
            throw new \RuntimeException("modules/{$nama}/module.php harus mengembalikan array.");
        }

        return new self(
            nama: $def['nama'] ?? $nama,
            path: $path,
            deskripsi: $def['deskripsi'] ?? '',
            aktif: (bool) ($def['aktif'] ?? true),
            urutan: (int) ($def['urutan'] ?? 500),
            middleware: $def['middleware'] ?? [],
            bergantungPada: $def['bergantung_pada'] ?? [],
            menu: isset($def['menu']) ? Closure::fromCallable($def['menu']) : null,
            badge: $def['badge'] ?? null,
        );
    }

    /** File route modul (routes.php), bila ada. */
    public function fileRoute(): ?string
    {
        $file = $this->path . '/routes.php';

        return is_file($file) ? $file : null;
    }

    /** Folder migration modul (Database/migrations), bila ada. */
    public function folderMigration(): ?string
    {
        $dir = $this->path . '/Database/migrations';

        return is_dir($dir) ? $dir : null;
    }
}
