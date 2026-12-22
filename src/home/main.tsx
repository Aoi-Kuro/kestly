import React from 'react';
import { createRoot } from 'react-dom/client';

import { Home } from './Home';
import '../styles.css';
import './home.css';

// The builder's styles lock page scrolling on wide screens; the home page is a plain page.
document.documentElement.classList.add('home-page');

createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <Home />
    </React.StrictMode>,
);
