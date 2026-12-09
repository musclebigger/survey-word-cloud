import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../styles/base.css';
import '../../styles/guest.css';
import { Guest } from './Guest';

document.body.className = 'guest';
createRoot(document.getElementById('root')!).render(<StrictMode><Guest /></StrictMode>);
