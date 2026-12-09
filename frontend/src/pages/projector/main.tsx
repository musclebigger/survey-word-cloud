import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../styles/base.css';
import '../../styles/stage.css';
import { Projector } from './Projector';

createRoot(document.getElementById('root')!).render(<StrictMode><Projector /></StrictMode>);
