import React from 'react';
import { createRoot } from 'react-dom/client';

import { Stats } from './Stats';
import '../styles.css';
import '../tide/tide.css';
import './palette.css';
import './stats.css';

// Scrolls as a page, like Tide.
document.documentElement.classList.add('tide-page');

createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <Stats />
    </React.StrictMode>,
);
