import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Public page (no session): the one the Administrador shares. Unlike the rest of the app, it may be indexed.
export const metadata: Metadata = {
  title: 'Xtreme Center · Cairo, Siquirres',
  description: 'Horario, clases y precios del gimnasio Xtreme Center. Escríbenos por WhatsApp.',
  robots: { index: true, follow: true },
  openGraph: {
    title: 'Xtreme Center',
    description: 'Horario, clases y precios del gimnasio Xtreme Center.',
    type: 'website',
    locale: 'es_CR',
  },
};

export default function ProfileLayout({ children }: { children: ReactNode }) {
  return children;
}
