import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/**
 * Web page shell. The inline script runs before the app loads: with dark
 * mode chosen (or the phone in dark mode and no choice made) the page starts
 * dark and the pre-rendered light screen stays hidden until the app has
 * applied the theme, so launching never flashes white.
 */
const BOOT_THEME = `(function(){try{
var p=JSON.parse(localStorage.getItem('dark_mode_preference')||'null');
var d=p==='dark'||(p!=='light'&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches);
var bg=d?'#0b0f17':'#f5f6f8',r=document.documentElement;
r.style.backgroundColor=bg;r.style.colorScheme=d?'dark':'light';
if(d){r.classList.add('hf-boot-dark');setTimeout(function(){r.classList.remove('hf-boot-dark')},2500);}
var m=document.querySelector('meta[name=theme-color]');if(m)m.setAttribute('content',bg);
}catch(e){}})();`;

const BOOT_CSS = `html.hf-boot-dark,html.hf-boot-dark body{background:#0b0f17}html.hf-boot-dark #root{visibility:hidden}`;

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="theme-color" content="#f5f6f8" />
        <meta name="apple-mobile-web-app-title" content="HealthFull" />
        <link rel="manifest" href="/manifest.json" />
        <style dangerouslySetInnerHTML={{ __html: BOOT_CSS }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_THEME }} />
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
