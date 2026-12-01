import FitnessCenterIcon from '@mui/icons-material/FitnessCenter';
import GroupsIcon from '@mui/icons-material/Groups';
import HomeIcon from '@mui/icons-material/Home';
import PaymentsIcon from '@mui/icons-material/Payments';
import PeopleIcon from '@mui/icons-material/People';
import ScheduleIcon from '@mui/icons-material/Schedule';
import SellIcon from '@mui/icons-material/Sell';
import StorefrontIcon from '@mui/icons-material/Storefront';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import type { SvgIconComponent } from '@mui/icons-material';
import type { Role } from '@/lib/session';

export interface NavItem {
  label: string;
  /** Route without basePath; static export uses trailing slashes. */
  href: string;
  icon: SvgIconComponent;
}

/** Menu of the Administrador (role `administrator`). Each entry maps to a folder under src/app/(app)/. */
export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Inicio', href: '/', icon: HomeIcon },
  { label: 'Clientes', href: '/clientes/', icon: PeopleIcon },
  { label: 'Pagos', href: '/pagos/', icon: PaymentsIcon },
  { label: 'Modalidades', href: '/modalidades/', icon: SellIcon },
  { label: 'Rutinas', href: '/rutinas/', icon: FitnessCenterIcon },
  { label: 'Clases', href: '/clases/', icon: GroupsIcon },
  { label: 'Horarios', href: '/horarios/', icon: ScheduleIcon },
  { label: 'Ingresos', href: '/ingresos/', icon: TrendingUpIcon },
  { label: 'Gimnasio', href: '/gimnasio/', icon: StorefrontIcon },
];

/**
 * Menu per role. T03 adds `customer` (the Cliente's own layout and menu) to `Role` and here, so the
 * Cliente never sees the Administrador's routes.
 */
export const NAV_ITEMS_BY_ROLE: Record<Role, NavItem[]> = {
  administrator: ADMIN_NAV_ITEMS,
};

/** True when `pathname` (from usePathname, without basePath) is inside the item's section. */
export function isActive(item: NavItem, pathname: string): boolean {
  if (item.href === '/') return pathname === '/';
  return pathname === item.href || pathname.startsWith(item.href) || `${pathname}/` === item.href;
}
