//Protege el módulo de escaneo de QR y validación, permitiendo acceso a roles EMPLEADO y ADMIN.

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth';

/**
 * Functional Route Guard (`CanActivateFn`) para la terminal de operaciones del personal.
 * Protege el modulo de escaneo y validacion de accesos y confiteria.
 * Autoriza el acceso a usuarios con rol `EMPLEADO` o `ADMIN`.
 * En caso de no cumplir con el rol requerido, redirige al `/login` o a la portada `/`.
 */
export const empleadoGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const rol = await authService.obtenerRol();

  // Si no esta autenticado, redirige al login
  if (!rol) {
    return router.createUrlTree(['/login']);
  }

  // Autoriza el acceso si tiene rol operativo EMPLEADO o gerencial ADMIN
  if (rol === 'EMPLEADO' || rol === 'ADMIN') {
    return true;
  }

  // Si es un cliente regular, redirige a la portada publica
  return router.createUrlTree(['/']);
};
