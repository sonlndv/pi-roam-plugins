import "@earendil-works/elanor-react/elanor.min.css";
import "@earendil-works/elanor-fonts/niphra-sans.css";
import "@earendil-works/elanor-fonts/niphra-serif.css";
import "@earendil-works/elanor-fonts/niphra-mono.css";
import "./preview.css";
import { createRoot } from 'react-dom/client';
import { Gallery } from './gallery.tsx';

createRoot(document.getElementById('preview')).render(<Gallery />);
