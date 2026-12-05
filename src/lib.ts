import { createClient } from '@supabase/supabase-js';
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = url && key ? createClient(url, key, { auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
export type Role = 'player' | 'school' | 'scout' | 'admin';
export type Athlete = { id?: string; owner_id?: string; sporting_name: string; birth_date: string; nationality: string; city: string; state: string; height_cm: string | number; weight_kg: string | number; dominant_foot: string; primary_position: string; secondary_positions: string[]; current_club: string; category: string; availability: string; history: string; guardian_consent: boolean; photo_path?: string | null };
export const blankAthlete: Athlete = { sporting_name: '', birth_date: '', nationality: 'Brasileira', city: '', state: '', height_cm: '', weight_kg: '', dominant_foot: '', primary_position: '', secondary_positions: [], current_club: '', category: '', availability: '', history: '', guardian_consent: false, photo_path: null };
export const positions = ['Goleiro', 'Zagueiro', 'Lateral', 'Volante', 'Meio-campista', 'Ponta', 'Atacante'];
export function isMinor(date: string, today = new Date()): boolean { if (!date) return false; const birth = new Date(`${date}T00:00:00`); let age = today.getFullYear() - birth.getFullYear(); if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--; return age < 18; }
export function validateAthlete(a: Athlete): string | null {
 if (!a.sporting_name.trim()) return 'Informe seu nome esportivo.';
 if (!a.birth_date || Number.isNaN(new Date(`${a.birth_date}T00:00:00`).getTime()) || new Date(`${a.birth_date}T00:00:00`) > new Date()) return 'Informe uma data de nascimento válida.';
 if (isMinor(a.birth_date) && !a.guardian_consent) return 'Para menores de 18 anos, confirme a autorização do responsável.';
 if (a.height_cm !== '' && (Number(a.height_cm) < 50 || Number(a.height_cm) > 250)) return 'Informe uma altura entre 50 e 250 cm.';
 if (a.weight_kg !== '' && (Number(a.weight_kg) < 10 || Number(a.weight_kg) > 250)) return 'Informe um peso entre 10 e 250 kg.';
 return null;
}
