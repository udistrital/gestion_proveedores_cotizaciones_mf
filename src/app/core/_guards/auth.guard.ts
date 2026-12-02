import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, RouterStateSnapshot } from '@angular/router';

@Injectable({
    providedIn: 'root',
})
export class AuthGuard implements CanActivate {

  constructor() { }

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot) {
    const menuInfo = localStorage.getItem('menu');
    let menuPermisos: unknown = null;
    if (menuInfo) {
      try {
        menuPermisos = JSON.parse(atob(menuInfo));
      } catch {
        return false;
      }
    }
    const fullUrl = window.location.href;
    const url = new URL(fullUrl);
    const path = url.pathname;

    // Obtener parámetros de la ruta
    const params = route.params;

    if (Array.isArray(menuPermisos)) {
      // Pasar tanto la URL como los parámetros a la función de verificación
      if (checkUrlExists(menuPermisos, path, params)) {
        return true;
      }
    }

    // this.AlertService.showErrorAlert('Error de acceso');
    return false;
  }

  canActivateChild(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean {
    return this.canActivate(route, state);
  }
}

// Recorrer el menú para verificar si la URL y los parámetros existen
function checkUrlExists(menuItems: any, targetUrl: string, params: any) {
  return menuItems.some((item: any) => {
    // Verificar la URL y los parámetros
    if (
      normalizarRutaMenu(item.Url) === normalizarRutaMenu(targetUrl)
      && checkParams(item.Params, params)
    ) {
      return true;
    }
    if (item.Opciones && item.Opciones.length > 0) {
      return checkUrlExists(item.Opciones, targetUrl, params);
    }
    return false;
  });
}

function normalizarRutaMenu(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) {
    return null;
  }

  let pathname: string;
  try {
    pathname = new URL(url.trim(), window.location.origin).pathname;
  } catch {
    return null;
  }

  const prefijo = "/gestion-proveedor";
  if (pathname === prefijo) {
    pathname = "/";
  } else if (pathname.startsWith(`${prefijo}/`)) {
    pathname = pathname.slice(prefijo.length);
  }

  if (!pathname.startsWith("/")) {
    pathname = `/${pathname}`;
  }
  pathname = pathname.replace(/\/+/g, "/");
  if (pathname.length > 1) {
    pathname = pathname.replace(/\/+$/, "");
  }

  return pathname;
}

// Verificar los parámetros de la ruta
function checkParams(expectedParams: any, actualParams: any): boolean {
  if (!expectedParams) {
    return true; // No se requieren parámetros específicos
  }
  for (let key in expectedParams) {
    if (expectedParams[key] !== actualParams[key]) {
      return false; // Un parámetro no coincide
    }
  }
  return true; // Todos los parámetros coinciden
}