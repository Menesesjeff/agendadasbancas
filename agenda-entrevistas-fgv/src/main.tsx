import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ehPaginaCandidato, PaginaCandidato } from './components/PaginaCandidato';
import './index.css';
import { registrarServiceWorker } from './pwa';

function Raiz() {
  const [candidato, setCandidato] = useState(() => ehPaginaCandidato(window.location.hash));
  useEffect(() => {
    const aoMudar = () => setCandidato(ehPaginaCandidato(window.location.hash));
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);
  useEffect(() => {
    document.title = candidato ? 'Consulte sua banca — FGV DGPE' : 'Agenda das Bancas — FGV DGPE';
  }, [candidato]);
  return candidato ? <PaginaCandidato /> : <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Raiz />
  </StrictMode>,
);

registrarServiceWorker();
