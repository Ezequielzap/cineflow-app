//Control de autenticación general, espera la resolución inicial de sesión y redirige a /login.

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth';

/**
 * Functional Route Guard (`CanActivateFn`) de autenticacion basica.
 * Espera la resolucion de la sesion almacenada en localStorage/Supabase.
 * Permite el paso a cualquier usuario que posea una sesion valida activa,
 * o redirige a la pantalla de `/login` si no esta autenticado.
 */
export const authGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  await authService.esperarSesion();

  // Si el usuario ya esta autenticado, permite el acceso a la ruta
  if (authService.estaAutenticado()) {
    return true;
  }

  // Si no esta autenticado, redirige a la pantalla de login
  return router.createUrlTree(['/login']);
};