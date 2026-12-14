'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/AppShell';
import { homeFor } from '@/lib/supabase';

// No dashboard: send each user to their own home screen.
export default function Home() {
  const { profile } = useApp();
  const router = useRouter();
  useEffect(() => { router.replace(homeFor(profile.role)); }, [profile.role, router]);
  return <p className="text-slate-400">Opening…</p>;
}