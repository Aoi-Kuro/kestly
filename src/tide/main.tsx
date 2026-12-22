import React from 'react';
import { createRoot } from 'react-dom/client';

import { Tide } from './Tide';
import '../styles.css';
import './tide.css';

// The planner's styles lock page scrolling on wide screens; Tide scrolls as a page.
document.documentElement.classList.add('tide-page');

createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <Tide />
    </React.StrictMode>,
);
