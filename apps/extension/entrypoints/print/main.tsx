import React from 'react';
import ReactDOM from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './print.css';
import { PrintView } from './PrintView';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PrintView />
  </React.StrictMode>,
);
