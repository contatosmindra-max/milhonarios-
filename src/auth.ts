import type { AuthError } from '@supabase/supabase-js';

export function authError(error: AuthError | { message: string; code?: string; status?: number }): string {
 const code = error.code || '';
 const message = error.message.toLowerCase();
 if (code === 'email_not_confirmed' || message.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar. Você pode solicitar um novo link.';
 if (code === 'invalid_credentials' || message.includes('invalid login credentials')) return 'E-mail ou senha incorretos. Confira os dados e tente novamente.';
 if (code === 'user_already_exists' || message.includes('already registered')) return 'Não foi possível criar a conta com esses dados. Tente entrar ou recuperar sua senha.';
 if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || error.status === 429) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
 if (code === 'weak_password' || message.includes('password')) return 'A senha não atende às regras de segurança. Escolha uma senha mais forte.';
 if (message.includes('email')) return 'Confira o endereço de e-mail e tente novamente.';
 return 'Não foi possível concluir a solicitação. Tente novamente mais tarde.';
}
export function callbackUrl(flow: 'signup' | 'recovery'): string {
 return `${window.location.origin}/auth/callback?flow=${flow}`;
}
