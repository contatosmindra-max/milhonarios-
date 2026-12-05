// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

const mock = vi.hoisted(() => ({
  getSession: vi.fn(), onAuthStateChange: vi.fn(), signUp: vi.fn(), signInWithPassword: vi.fn(), signOut: vi.fn(), resend: vi.fn(), resetPasswordForEmail: vi.fn(), updateUser: vi.fn(), from: vi.fn(),
}));
vi.mock('./lib', async (importOriginal) => {
 const original = await importOriginal<typeof import('./lib')>();
 return {...original, supabase:{auth:mock, from:mock.from}};
});
const confirmed = { user: { id:'user-1', email:'atleta@example.com', email_confirmed_at:'2026-01-01T00:00:00Z' } };
beforeEach(()=>{
 window.history.replaceState({},'', '/auth/login'); sessionStorage.clear(); vi.clearAllMocks(); vi.stubGlobal('scrollTo', vi.fn());
 mock.getSession.mockResolvedValue({data:{session:null},error:null});
 mock.onAuthStateChange.mockReturnValue({data:{subscription:{unsubscribe:vi.fn()}}});
 mock.signUp.mockResolvedValue({data:{session:null},error:null});
 mock.signInWithPassword.mockResolvedValue({data:{session:confirmed},error:null});
 mock.resend.mockResolvedValue({error:null}); mock.resetPasswordForEmail.mockResolvedValue({error:null}); mock.updateUser.mockResolvedValue({error:null});
 mock.from.mockImplementation((table:string)=>({select:()=>({eq:()=>({maybeSingle:()=>Promise.resolve({data:table==='profiles'?{display_name:'Atleta',role:'player'}:null,error:null})})})}));
});
afterEach(()=>cleanup());
describe('autenticação',()=>{
 it('não libera a rota protegida sem uma sessão confirmada',async()=>{
  window.history.replaceState({},'', '/app/perfil');
  mock.getSession.mockResolvedValue({data:{session:{...confirmed,user:{...confirmed.user,email_confirmed_at:null}}},error:null});
  render(<App/>); expect(await screen.findByRole('heading',{name:/entre na plataforma/i})).toBeTruthy(); expect(screen.queryByText('Meu perfil')).toBeNull(); expect(mock.from).not.toHaveBeenCalled();
 });
 it('cadastra com o redirect oficial e oferece reenvio sem inventar confirmação',async()=>{
  const user=userEvent.setup(); render(<App/>); await user.click(await screen.findByRole('button',{name:'Criar conta'}));
  await user.type(screen.getByLabelText('Nome completo'),'Atleta'); await user.type(screen.getByLabelText('E-mail'),'atleta@example.com'); await user.type(screen.getByLabelText('Senha'),'senha-forte'); await user.click(screen.getByRole('button',{name:/criar conta/i}));
  await screen.findByRole('heading',{name:/confira seu e-mail/i}); expect(mock.signUp).toHaveBeenCalledWith(expect.objectContaining({email:'atleta@example.com',options:expect.objectContaining({data:{display_name:'Atleta',role:'player'},emailRedirectTo:expect.stringContaining('/auth/callback?flow=signup')})}));
  await user.click(screen.getByRole('button',{name:/reenviar e-mail/i})); expect(mock.resend).toHaveBeenCalledWith(expect.objectContaining({type:'signup',email:'atleta@example.com'}));
 });
 it('aceita uma sessão confirmada e carrega os dados do usuário',async()=>{
  mock.getSession.mockResolvedValue({data:{session:confirmed},error:null});
  window.history.replaceState({},'', '/app'); render(<App/>);
  expect(await screen.findByText('Seu perfil ainda não foi criado')).toBeTruthy();
  expect(mock.from).toHaveBeenCalledWith('profiles'); expect(mock.from).toHaveBeenCalledWith('athletes');
 });
 it('mostra a confirmação concluída após retorno com sessão confirmada',async()=>{
  mock.getSession.mockResolvedValue({data:{session:confirmed},error:null});
  window.history.replaceState({},'', '/auth/callback?flow=signup');render(<App/>);
  expect(await screen.findByRole('heading',{name:/e-mail confirmado/i})).toBeTruthy();
 });
 it('mostra erro compreensível para senha incorreta',async()=>{
  mock.signInWithPassword.mockResolvedValue({data:{session:null},error:{code:'invalid_credentials',message:'Invalid login credentials'}});
  const user=userEvent.setup();render(<App/>);await user.type(await screen.findByLabelText('E-mail'),'atleta@example.com');await user.type(screen.getByLabelText('Senha'),'123456');await user.click(screen.getByRole('button',{name:'Entrar'}));expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos');
 });
 it('solicita recuperação usando o redirect do Supabase',async()=>{
  const user=userEvent.setup();render(<App/>);await user.click(await screen.findByRole('button',{name:/esqueci minha senha/i}));await user.type(screen.getByLabelText('E-mail'),'atleta@example.com');await user.click(screen.getByRole('button',{name:/enviar instruções/i}));expect(mock.resetPasswordForEmail).toHaveBeenCalledWith('atleta@example.com',expect.objectContaining({redirectTo:expect.stringContaining('/auth/callback?flow=recovery')}));expect(await screen.findByRole('status')).toHaveTextContent('Se houver uma conta');
 });
 it('trata retorno de recuperação e atualiza a senha',async()=>{
  window.history.replaceState({},'', '/auth/callback?flow=recovery');mock.getSession.mockResolvedValue({data:{session:confirmed},error:null});
  const user=userEvent.setup();render(<App/>);expect(await screen.findByRole('heading',{name:/defina uma nova senha/i})).toBeTruthy();await user.type(screen.getByLabelText('Nova senha'),'senha-nova');await user.type(screen.getByLabelText('Confirmar nova senha'),'senha-nova');await user.click(screen.getByRole('button',{name:'Alterar senha'}));await waitFor(()=>expect(mock.updateUser).toHaveBeenCalledWith({password:'senha-nova'}));expect(await screen.findByRole('status')).toHaveTextContent('Senha alterada');
 });
 it('não autoriza cadastro quando Supabase devolve sessão imediata',async()=>{
  mock.signUp.mockResolvedValue({data:{session:confirmed},error:null});mock.signOut.mockResolvedValue({error:null});
  render(<App/>);fireEvent.click(await screen.findByRole('button',{name:'Criar conta'}));fireEvent.change(screen.getByLabelText('Nome completo'),{target:{value:'Atleta'}});fireEvent.change(screen.getByLabelText('E-mail'),{target:{value:'atleta@example.com'}});fireEvent.change(screen.getByLabelText('Senha'),{target:{value:'senha-forte'}});fireEvent.click(screen.getByRole('button',{name:/criar conta/i}));expect(await screen.findByRole('alert')).toHaveTextContent('não está habilitada');expect(mock.signOut).toHaveBeenCalled();
 });
});
