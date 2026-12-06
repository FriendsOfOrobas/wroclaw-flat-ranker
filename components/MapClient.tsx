'use client';
import dynamic from 'next/dynamic';
import type { Listing } from '@/lib/types';

// Leaflet touches window on import.
const FlatMap = dynamic(() => import('./FlatMap'), { ssr: false, loading: () => <p>Ładowanie mapy…</p> });
export const MapClient = ({ listings }: { listings: Listing[] }) => <FlatMap listings={listings} />;
