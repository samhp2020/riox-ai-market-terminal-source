import './globals.css';
import type {ReactNode} from 'react';
export const metadata={title:'RioX Terminal — Live Market Intelligence',description:'Bloomberg-style Indian market terminal with live prices, options, AI brain & portfolio'};
export default function RootLayout({children}:{children:ReactNode}){return <html lang="en" data-theme="dark"><body>{children}</body></html>}
