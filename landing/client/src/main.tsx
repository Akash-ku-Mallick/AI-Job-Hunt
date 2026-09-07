import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from './store';
import './i18n/config';
import { applyThemeTokens } from './theme/tokens';
import App from './App';
import './index.css';

// Initialize CSS variables from tokens
applyThemeTokens();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </React.StrictMode>
);
