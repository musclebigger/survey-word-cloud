import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../styles/base.css';
import '../../styles/screen.css';
import { Screen } from './Screen';

createRoot(document.getElementById('root')!).render(<StrictMode><Screen /></StrictMode>);
