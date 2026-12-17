import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { App } from './App';
import { PropostaPublica } from './paginas/PropostaPublica';
import '@fontsource-variable/inter/index.css';
import './estilos.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      {/* O link da proposta abre sem login; o resto do sistema passa pelo login. */}
      {window.location.pathname.startsWith('/p/') ? (
        <Routes>
          <Route path="/p/:token" element={<PropostaPublica />} />
        </Routes>
      ) : (
        <App />
      )}
    </BrowserRouter>
  </StrictMode>,
);
