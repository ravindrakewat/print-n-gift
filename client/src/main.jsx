import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { captureAttribution } from './utils/tracking';
import './styles/index.css';
import './styles/enquiry.css';
import './styles/storefront.css';
import './styles/billing.css';
import './styles/staff.css';
import './styles/shop.css';

// Remember the ad / campaign that brought this visitor before any redirect changes the URL.
captureAttribution();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
