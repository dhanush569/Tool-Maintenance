'use client';
import { createClient } from '@supabase/supabase-js';

let client;

// Created lazily in the browser so the build never needs the keys.
export function sb() {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
      throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables.');
    }
    // The login session lives in sessionStorage: it survives a refresh but is
    // cleared when the tab / browser is closed, so the user must log in again.
    // The short-lived "code verifier" used by Google login and password-reset
    // links goes to localStorage, so a link opened in a NEW tab still works.
    const isVerifier = (k) => k.includes('code-verifier');
    const storage = {
      getItem: (k) => (isVerifier(k) ? window.localStorage : window.sessionStorage).getItem(k),
      setItem: (k, v) => (isVerifier(k) ? window.localStorage : window.sessionStorage).setItem(k, v),
      removeItem: (k) => (isVerifier(k) ? window.localStorage : window.sessionStorage).removeItem(k),
    };
    // remove logins saved by older versions (but keep pending verifiers)
    try {
      Object.keys(window.localStorage)
        .filter((k) => k.startsWith('sb-') && !isVerifier(k))
        .forEach((k) => window.localStorage.removeItem(k));
    } catch {}
    client = createClient(url, key, {
      auth: {
        storage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    });
  }
  return client;
}

// Call a database function; throws a readable Error on failure.
export async function rpc(fn, args) {
  const { data, error } = await sb().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

export async function must(promise) {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data;
}

export const tokenNo = (id) => 'TK-' + String(id).padStart(4, '0');

export const CLASS_LABEL = { insert: 'Insert', returnable: 'Drill / Tap / Cutter' };

export const TOOL_TYPES = ['Insert', 'Drill', 'Tap', 'Cutter', 'End mill', 'Reamer', 'Boring bar', 'Other'];

export const classForType = (type) => (type === 'Insert' ? 'insert' : 'returnable');

export const ROLE_LABEL = {
  master: 'Master',
  storekeeper: 'Active store user',
  pending: 'Pending approval',
};

// Where each role lands after login
export const homeFor = (role) => (role === 'master' ? '/master' : '/active');

// 'empty' | 'low' | 'ok'
export function level(qty, min) {
  if (qty <= 0) return 'empty';
  if (qty <= min) return 'low';
  return 'ok';
}

export const fmtDate = (d) =>
  d ? new Date(d).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';