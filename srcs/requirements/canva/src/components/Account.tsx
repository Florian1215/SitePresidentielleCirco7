import { useState } from 'react';
import { apiErrorMessage } from '../lib/api';
import { login, logout, siteUrl, useAuth } from '../lib/auth';
import { Icon, Modal, Popover, Spinner } from './ui';

/** Connexion avec le compte du site (même email, même mot de passe). */
export function LoginDialog({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Se connecter" onClose={onClose}>
      <p className="mt-0 mb-4 text-[14px] text-texte">
        Avec votre compte du site des insoumis·es de la 7e circo : vos designs sont alors enregistrés sur votre compte et
        vous les retrouvez sur tous vos appareils.
      </p>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await login(email.trim(), password);
            onDone?.();
            onClose();
          } catch (err) {
            setError(apiErrorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block">
          <span className="label">Email</span>
          <input className="field" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Mot de passe</span>
          <input className="field" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && (
          <p role="alert" className="m-0 rounded-lg bg-rose px-3 py-2 text-[13px] font-medium text-rouge-dark">
            {error}
          </p>
        )}
        <button type="submit" className="btn w-full" disabled={busy}>
          {busy && <Spinner className="h-4 w-4" />}
          Se connecter
        </button>
      </form>
      <p className="mt-4 mb-0 text-center text-[13px] text-texte">
        Pas encore de compte ?{' '}
        <a href={`${siteUrl()}/connexion`} className="font-bold text-violet">
          Demandez-en un sur le site
        </a>
      </p>
    </Modal>
  );
}

/** Compte (en haut à droite) : connexion, ou prénom avec le menu « Déconnexion ». */
export function AccountButton({ dark = true }: { dark?: boolean }) {
  const auth = useAuth();
  const [login, setLogin] = useState(false);
  const base = dark ? 'border-white/60 text-white hover:bg-white/15' : 'border-gris text-noir hover:bg-gris-clair';
  if (!auth.user) {
    return (
      <>
        <button type="button" onClick={() => setLogin(true)} className={`btn btn-sm border-2 bg-transparent ${base}`}>
          <Icon name="user" className="h-4 w-4" />
          Se connecter
        </button>
        {login && <LoginDialog onClose={() => setLogin(false)} />}
      </>
    );
  }
  const user = auth.user;
  const initials = `${user.first_name?.[0] ?? ''}${user.last_name?.[0] ?? ''}`.toUpperCase() || user.username[0]?.toUpperCase();
  return (
    <Popover
      label="Mon compte"
      align="end"
      className={`flex items-center gap-2 rounded-full border-0 bg-transparent p-0.5 pr-2 text-[13px] font-bold ${dark ? 'text-white hover:bg-white/15' : 'text-noir hover:bg-gris-clair'}`}
      panelClassName="w-[240px]"
      button={
        <>
          <span className="grid h-8 w-8 place-items-center rounded-full bg-jaune text-[13px] font-extrabold text-noir">{initials}</span>
          <span className="hidden max-w-[120px] truncate sm:inline">{user.first_name || user.username}</span>
        </>
      }
    >
      {(close) => (
        <div className="text-[14px]">
          <p className="m-0 font-bold">
            {user.first_name} {user.last_name}
          </p>
          {user.action_group && <p className="m-0 text-[12px] text-texte">{user.action_group.name}</p>}
          <hr className="my-3 border-gris" />
          <a href={siteUrl()} className="flex items-center gap-2 rounded-lg px-2 py-1.5 font-medium text-noir no-underline hover:bg-gris-clair">
            <Icon name="back" className="h-4 w-4" />
            Retour au site
          </a>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left text-[14px] font-medium text-rouge hover:bg-rose"
            onClick={async () => {
              close();
              await logout();
            }}
          >
            <Icon name="logout" className="h-4 w-4" />
            Se déconnecter
          </button>
        </div>
      )}
    </Popover>
  );
}
