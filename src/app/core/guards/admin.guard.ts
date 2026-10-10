//Protege /admin autorizando de forma estricta únicamente al rol ADMIN.

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth';

/**
 * Functional Route Guard (`CanActivateFn`) que protege las rutas de administracion general (`/admin`).
 * Verifica de forma asincrona la sesion en Supabase y el rol asignado al usuario.
 * Permite el acceso unicamente si el rol es estrictamente `ADMIN`.
 * En caso contrario, redirige al `/login`, `/perfil` (si es empleado) o a la raiz `/`.
 */
export const adminGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const rol = await authService.obtenerRol();

  // Si no esta autenticado, redirige al login
  if (!rol) {
    return router.createUrlTree(['/login']);
  }

  // Si es ADMIN, autoriza el acceso completo al panel de control
  if (rol === 'ADMIN') {
    return true;
  }

  // Si es empleado, redirige a su terminal de validacion de accesos
  if (rol === 'EMPLEADO') {
    return router.createUrlTree(['/perfil']);
  }

  // Clientes regulares son redirigidos a la cartelera publica
  return router.createUrlTree(['/']);
};
