import { Suspense, lazy, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { AnnouncementBar } from './components/AnnouncementBar';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { useAuth } from './lib/auth';
import { SeoHead } from './lib/seo';

// Pages chargées à la demande (un fichier JS par page)
const Home = lazy(() => import('./pages/Home'));
const Programme = lazy(() => import('./pages/Programme'));
const Circonscription = lazy(() => import('./pages/Circonscription'));
const Voter = lazy(() => import('./pages/Voter'));
const ImpotUniversel = lazy(() => import('./pages/ImpotUniversel'));
const BlogList = lazy(() => import('./pages/BlogList'));
const ArticlePage = lazy(() => import('./pages/ArticlePage'));
const ArticleEditor = lazy(() => import('./pages/ArticleEditor'));
const Soutenir = lazy(() => import('./pages/Soutenir'));
const Redaction = lazy(() => import('./pages/Redaction'));
const Members = lazy(() => import('./pages/Members'));
const MemberRequest = lazy(() => import('./pages/MemberRequest'));
const Trackers = lazy(() => import('./pages/Trackers'));
const GroupPage = lazy(() => import('./pages/GroupPage'));
const PosterEditor = lazy(() => import('./pages/PosterEditor'));
const Legal = lazy(() => import('./pages/SmallPages').then((m) => ({ default: m.Legal })));
const Login = lazy(() => import('./pages/SmallPages').then((m) => ({ default: m.Login })));
const ResetPassword = lazy(() => import('./pages/SmallPages').then((m) => ({ default: m.ResetPassword })));
const NotFound = lazy(() => import('./pages/SmallPages').then((m) => ({ default: m.NotFound })));

/** Autorise l'accès si l'utilisateur possède la permission Django donnée. */
function RequirePerm({ perm, children }: { perm: string; children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  if (!auth.isLoggedIn) {
    const next = encodeURIComponent(location.pathname + location.search + location.hash);
    return <Navigate to={`/connexion?next=${next}`} replace />;
  }
  return auth.hasPerm(perm) ? children : <Navigate to="/blog" replace />;
}

/** Réservé aux administrateur·ices (pages « Membres », « Catégories et auteurs »). */
function RequireAdmin({ allowed, children }: { allowed: (auth: ReturnType<typeof useAuth>) => boolean; children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  if (!auth.isLoggedIn) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/connexion?next=${next}`} replace />;
  }
  return allowed(auth) ? children : <Navigate to="/" replace />;
}

/**
 * Défilement à chaque navigation : en haut de la page, ou jusqu'à l'ancre (#agenda…) si l'adresse en a une.
 * La page pouvant être chargée à la demande, l'ancre est recherchée pendant un court instant.
 */
function ScrollManager() {
  const { key, hash } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current && !hash) {
      first.current = false;
      return;
    }
    first.current = false;
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    const id = decodeURIComponent(hash.slice(1));
    let tries = 0;
    let timer = 0;
    const find = () => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView();
      else if (tries++ < 40) timer = window.setTimeout(find, 50);
    };
    find();
    return () => clearTimeout(timer);
  }, [key, hash]);
  return null;
}

export function App() {
  return (
    <>
      <ScrollManager />
      <SeoHead />
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>
      <AnnouncementBar />
      <Header />
      <main id="contenu" tabIndex={-1}>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/programme" element={<Programme />} />
            <Route path="/circonscription" element={<Circonscription />} />
            {/* Page d'un groupe d'action (modifiable par ses membres) */}
            <Route path="/groupes/:slug" element={<GroupPage />} />
            {/* Éditeur d'affiche des prochains rendez-vous d'un groupe (plein écran) */}
            <Route path="/groupes/:slug/affiche" element={<PosterEditor />} />
            {/* Même éditeur, avec les rendez-vous de tous les groupes d'action et le logo de la circo 7 */}
            <Route path="/blog/affiche" element={<PosterEditor />} />
            <Route path="/inscription-listes-electorales" element={<Voter />} />
            {/* Simulateur de l'impôt universel : lié depuis le bas de la page Programme */}
            <Route path="/impot-universel" element={<ImpotUniversel />} />
            <Route path="/agenda" element={<Navigate to="/blog" replace />} />
            <Route path="/blog" element={<BlogList />} />
            <Route
              path="/blog/ecrire"
              element={
                <RequirePerm perm="blog.add_article">
                  <ArticleEditor />
                </RequirePerm>
              }
            />
            <Route
              path="/blog/:slug/modifier"
              element={
                <RequirePerm perm="blog.change_article">
                  <ArticleEditor key="edit" />
                </RequirePerm>
              }
            />
            {/* Espace rédaction : tous les articles (non public) */}
            <Route
              path="/redaction/articles"
              element={
                <RequirePerm perm="blog.review_article">
                  <Redaction />
                </RequirePerm>
              }
            />
            <Route
              path="/redaction/membres"
              element={
                <RequireAdmin allowed={(a) => a.canManageRequests}>
                  <Members />
                </RequireAdmin>
              }
            />
            <Route
              path="/redaction/trackers"
              element={
                <RequireAdmin allowed={(a) => a.canUseTrackers}>
                  <Trackers />
                </RequireAdmin>
              }
            />
            <Route
              path="/redaction/categories-auteurs"
              element={<Navigate to="/redaction/articles#categories-auteurs" replace />}
            />
            <Route path="/a-valider" element={<Navigate to="/redaction/articles?statut=a-valider" replace />} />
            <Route path="/blog/:slug" element={<ArticlePage />} />
            <Route path="/je-soutiens" element={<Soutenir />} />
            <Route path="/connexion" element={<Login />} />
            {/* Lien « nouveau mot de passe » créé par un·e admin (page Membres) */}
            <Route path="/mot-de-passe/:uid/:token" element={<ResetPassword />} />
            {/* Boutons Accepter / Refuser de l'email « Nouvelle demande d'inscription » (lien signé) */}
            <Route path="/demande/:token" element={<MemberRequest />} />
            <Route path="/mentions-legales" element={<Legal />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
