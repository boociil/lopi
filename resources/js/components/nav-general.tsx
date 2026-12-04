import {  SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem } from '@/components/ui/sidebar';
import { type NavGeneral } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { ChevronDown } from 'lucide-react';
import { Badge } from './ui/badge';
import { useEffect, useState } from 'react';


export function NavGeneralTS({ item , countMenu}: { item: NavGeneral , countMenu:  Map<string, number>}) {
    const page = usePage();

    const isBukuGroup = item.type === 'group' && item.href.startsWith('/lopi/buku');
    const currentPath = page.url.replace(/^\/lopi/, '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
    const normalizePath = (href: string) =>
        href.replace(/^\/lopi/, '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
    const isPathActive = (href: string) => {
        const target = normalizePath(href);
        if (currentPath === target) return true;
        // Halaman detail buku (/buku/{id}) tetap menandai submenu List Buku.
        if (target === '/buku' && /^\/buku\/\d+$/.test(currentPath)) return true;
        return false;
    };
    // Menu tanpa submenu tetap aktif saat berada di halaman turunannya.
    const isItemActive = (href: string) => {
        const target = normalizePath(href);
        return currentPath === target || currentPath.startsWith(`${target}/`);
    };
    const isGroupActive =
        item.type === 'group' &&
        (item.subItems?.some((subItem) => isPathActive(subItem.href)) ?? false);
    const [groupOpen, setGroupOpen] = useState(isGroupActive);

    // Buka grup otomatis saat pengguna masuk ke salah satu submenunya,
    // termasuk saat navigasi Inertia tanpa memuat ulang halaman.
    useEffect(() => {
        if (isGroupActive) {
            setGroupOpen(true);
        }
    }, [isGroupActive]);

    // Halaman Buku sering berubah datanya, jadi jangan memakai cache prefetch Inertia.
    const bolehPrefetch = (href: string) => !href.startsWith('/lopi/buku');

    if (item.type == 'item'){
         return (
            <SidebarMenuItem key={item.title}>
                <SidebarMenuButton asChild isActive={isItemActive(item.href)} tooltip={{ children: item.title }}>
                    <Link href={item.href} prefetch={bolehPrefetch(item.href)} className='flex items-center justify-between'>
                        {item.icon && <item.icon />}
                        <span className='grow'>{item.title}</span>

                        { (countMenu.has(item.href.replaceAll('/', '-')) && countMenu.get(item.href.replaceAll('/', '-')) as number > 0) &&
                             <Badge  className="h-5 min-w-5 rounded-full px-1 font-mono tabular-nums" variant="default">
                                {countMenu.get(item.href.replaceAll('/', '-'))}
                            </Badge>
                        }

                    </Link>
                </SidebarMenuButton>
            </SidebarMenuItem>
        );
    }else if(item.type == 'group'){
        return (
            <Collapsible key={item.title} asChild open={groupOpen} onOpenChange={setGroupOpen} className="group/collapsible">
                <SidebarMenuItem>
                    <CollapsibleTrigger asChild>
                        <SidebarMenuButton isActive={false} tooltip={item.title}>
                            {item.icon && <item.icon />}
                                <span>{item.title}</span>
                                <ChevronDown className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                        </SidebarMenuButton>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                        <SidebarMenuSub>
                            {item.subItems ?. map((subItem) => (
                                <SidebarMenuSubItem key={subItem.title}>
                                    <SidebarMenuSubButton
                                        asChild
                                        isActive={isPathActive(subItem.href)}
                                    >
                                        <Link href={subItem.href} prefetch={bolehPrefetch(subItem.href)} className='flex items-center justify-between'>
                                            <span>{subItem.title}</span>
                                            { (countMenu.has(subItem.href.replaceAll('/', '-')) && countMenu.get(subItem.href.replaceAll('/', '-')) as number > 0) &&
                                                <Badge
                                                    className={
                                                        isBukuGroup && subItem.href === '/lopi/buku/master'
                                                            ? "h-5 min-w-5 rounded-full border border-primary bg-white px-1 font-mono text-primary tabular-nums"
                                                            : "h-5 min-w-5 rounded-full px-1 font-mono tabular-nums"
                                                    }
                                                    variant="default"
                                                >
                                                    {countMenu.get(subItem.href.replaceAll('/', '-'))}
                                                </Badge>
                                            }
                                        </Link>

                                    </SidebarMenuSubButton>

                                </SidebarMenuSubItem>
                            ))}
                        </SidebarMenuSub>
                    </CollapsibleContent>
                </SidebarMenuItem>
            </Collapsible>
        )
    }
}
