import FitnessCenterIcon from '@mui/icons-material/FitnessCenter';
import GroupsIcon from '@mui/icons-material/Groups';
import HomeIcon from '@mui/icons-material/Home';
import KeyIcon from '@mui/icons-material/Key';
import NotificationsIcon from '@mui/icons-material/Notifications';
import PaymentsIcon from '@mui/icons-material/Payments';
import PeopleIcon from '@mui/icons-material/People';
import ScheduleIcon from '@mui/icons-material/Schedule';
import SellIcon from '@mui/icons-material/Sell';
import ShareIcon from '@mui/icons-material/Share';
import StorefrontIcon from '@mui/icons-material/Storefront';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import type { SvgIconComponent } from '@mui/icons-material';
import { HOME_BY_ROLE, type Role } from '@/lib/session';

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
  { label: 'Compartir', href: '/compartir/', icon: ShareIcon },
  { label: 'Cambiar contraseña', href: '/cambiar-contrasena/', icon: KeyIcon },
];

/** Menu of the Cliente (role `customer`). Each entry maps to a folder under src/app/cliente/. */
export const CUSTOMER_NAV_ITEMS: NavItem[] = [
  { label: 'Inicio', href: '/cliente/', icon: HomeIcon },
  { label: 'Mi Rutina', href: '/cliente/rutina/', icon: FitnessCenterIcon },
  { label: 'Horarios', href: '/cliente/horarios/', icon: ScheduleIcon },
  { label: 'Mis Pagos', href: '/cliente/pagos/', icon: PaymentsIcon },
  { label: 'Notificaciones', href: '/cliente/notificaciones/', icon: NotificationsIcon },
  { label: 'Cambiar contraseña', href: '/cliente/cambiar-contrasena/', icon: KeyIcon },
];

/** Menu per role: each role has its own layout and menu, so the Cliente never sees the Administrador's routes. */
export const NAV_ITEMS_BY_ROLE: Record<Role, NavItem[]> = {
  administrator: ADMIN_NAV_ITEMS,
  customer: CUSTOMER_NAV_ITEMS,
};

const HOMES: readonly string[] = Object.values(HOME_BY_ROLE);

/** True when `pathname` (from usePathname, without basePath) is inside the item's section. */
export function isActive(item: NavItem, pathname: string): boolean {
  // A start page (`/`, `/cliente/`) is only active on itself, not on every page below it.
  if (HOMES.includes(item.href)) return pathname === item.href || `${pathname}/` === item.href;
  return pathname === item.href || pathname.startsWith(item.href) || `${pathname}/` === item.href;
}
