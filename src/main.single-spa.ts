import { enableProdMode, NgZone } from '@angular/core';

import { platformBrowser } from '@angular/platform-browser';
import { Router, NavigationStart } from '@angular/router';

import { singleSpaAngular, provideSingleSpaPlatform } from 'single-spa-angular';

import { AppModule } from './app/app.module';
import { environment } from './environments/environment';
import { singleSpaPropsSubject } from './single-spa/single-spa-props';

if (environment.production) {
  enableProdMode();
}

/*
 * pdf.js: `ng2-pdf-viewer` usa el CDN de jsDelivr si no encuentra el worker
 * en `window.pdfWorkerSrc`. Aquí apuntamos al worker publicado con el
 * microfrontend para que el parseo del PDF ocurra fuera del hilo principal.
 *
 * En desarrollo el Root y el MF viven en orígenes distintos (4200 vs 4203);
 * pdf.js envuelve el worker en un `blob:` y el CSP del Root lo bloquea, así
 * que se usa el "fake worker" (hilo principal). Es un aviso esperado en
 * local; en producción ambos comparten origen y el worker real sí se usa.
 */
(window as Window & { pdfWorkerSrc?: string }).pdfWorkerSrc =
  environment.PDF_WORKER_URL;

const lifecycles = singleSpaAngular({
  bootstrapFunction: singleSpaProps => {
    singleSpaPropsSubject.next(singleSpaProps);
    return platformBrowser(provideSingleSpaPlatform()).bootstrapModule(AppModule);
  },
  template: '<agora-gestion-personas-mf />',
  Router,
  NavigationStart,
  NgZone,
});

export const bootstrap = lifecycles.bootstrap;
export const mount = lifecycles.mount;
export const unmount = lifecycles.unmount;
